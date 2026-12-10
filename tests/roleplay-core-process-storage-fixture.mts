/** Explicitly selected JSON storage in a small locked-peer test graph. No Harness boot,
 * profile mutation, replacement backend, or persisted Native authority lives here. */
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {createRequire} from 'node:module'
import {lstat, mkdir, readFile, readdir, realpath, writeFile} from 'node:fs/promises'
import path from 'node:path'
import {fileURLToPath, pathToFileURL} from 'node:url'
import buildToolLock from '../build-tools/package-lock.json' with {type: 'json'}

export interface StorageJsonPin {
  schemaVersion: 1
  encoding: 'selected-json-storage-fixture-pin-v1'
  name: '@deepseek-ai/dsh-storage-json' | 'dsh-nexttavern-native-storage-json'
  version: string
  sourcePackageRoot: string
  files: readonly {path: string; sha256: string; bytes: number}[]
  descriptorSha256: string
}
export interface ProcessFixtureCloseReport {
  state: 'open' | 'closing' | 'closed' | 'failed'
  flushedSessions: {sessionId: string; flushed: boolean}[]
  contextClosed: boolean
  domainClosed?: boolean
  backendClosed?: boolean
}
const hash = (bytes: Uint8Array | string) => createHash('sha256').update(bytes).digest('hex')
const equalPath = (left: string, right: string) => process.platform === 'win32'
  ? left.toLowerCase() === right.toLowerCase() : left === right
// An isolated Source snapshot still uses the maintenance repository's fixed
// test storage and the one installed Harness, rather than deriving a second home.
const fixtureRepo = process.env.NEXTTAVERN_FIXTURE_REPO_ROOT
  ?? fileURLToPath(new URL('../../../', import.meta.url))

/** Own a direct child of test-temp or the fixed native test home. A quality
 * run can nest its scope under the fixed D root. Child processes never delete
 * a scope owned by their orchestrator. */
export async function processFixtureDataRoot(input: string): Promise<string> {
  assert.ok(path.isAbsolute(input), 'process dataRoot must be a real absolute path')
  const fixedRoot = await realpath(path.join(fixtureRepo, 'artifacts/test-temp'))
  const configuredRoot = process.env.DSH_TEST_TMPDIR
  if(configuredRoot)assert.ok(path.isAbsolute(configuredRoot),'orchestrator test-temp scope must be absolute')
  const root = configuredRoot?await realpath(configuredRoot):fixedRoot
  const relativeRoot = path.relative(fixedRoot,root)
  assert.ok(!path.isAbsolute(relativeRoot)&&relativeRoot!=='..'&&!relativeRoot.startsWith('..'+path.sep),
    'orchestrator test-temp scope must remain under the fixed repository root')
  const actual = await realpath(input)
  assert.equal((await lstat(input)).isSymbolicLink(), false, 'dataRoot must not be a junction')
  if(!equalPath(path.dirname(actual),root)) {
    const nativeRoot=await realpath(path.resolve(fixtureRepo,'../dsh-public-access/artifacts/auth-native'))
    assert.ok(equalPath(path.dirname(actual),nativeRoot),'dataRoot must be an owned direct test-temp or fixed native scope')
  }
  assert.match(path.basename(actual), /^roleplay-core-process-[a-zA-Z0-9_-]+$/)
  if (process.platform === 'win32') assert.match(path.parse(actual).root, /^d:\\$/i)
  return actual
}

/** Copy only the selected adapter metadata/lib, binding its peer imports to
 * the fixture's existing graph. Installed means the fixed Harness package path;
 * neither selection modifies or executes the Harness. */
export async function copyStorageJsonPackage(installed: string,
  selection: 'installed' | 'maintained' = 'installed'): Promise<StorageJsonPin> {
  const source = await realpath(selection === 'maintained'
    ? path.join(fixtureRepo, 'runtime/alpha3/compat/storage-json')
    : path.resolve(fixtureRepo,
      '../dsh-public-access/artifacts/auth-native/harness/node_modules/@deepseek-ai/dsh-storage-json'))
  const metadataBytes = await readFile(path.join(source, 'package.json'))
  const metadata = JSON.parse(metadataBytes.toString('utf8'))
  const selected = selection === 'maintained'
    ? {name: 'dsh-nexttavern-native-storage-json', version: '0.3.0-dev.1'} as const
    : {name: '@deepseek-ai/dsh-storage-json',
      version: buildToolLock.packages['node_modules/@deepseek-ai/dsh-storage-json'].version} as const
  assert.equal(metadata.name, selected.name)
  assert.equal(metadata.version, selected.version)
  const captured: {path: string; bytes: Buffer}[] = [{path: 'package.json', bytes: metadataBytes}]
  async function collect(relative: string) {
    for (const entry of (await readdir(path.join(source, relative), {withFileTypes: true})).sort((a,b)=>a.name.localeCompare(b.name))) {
      assert.equal(entry.isSymbolicLink(), false, 'selected JSON package lib must not link another package')
      const child = `${relative}/${entry.name}`
      if (entry.isDirectory()) await collect(child)
      else {
        assert.equal(entry.isFile(), true)
        captured.push({path: child, bytes: await readFile(path.join(source, child))})
      }
    }
  }
  await collect('lib')
  assert.ok(captured.length <= 200 && captured.reduce((sum,file)=>sum+file.bytes.length,0) <= 4_000_000)
  for (const file of captured) {
    const target = path.join(installed, file.path)
    await mkdir(path.dirname(target), {recursive: true})
    await writeFile(target, file.bytes)
    assert.equal(hash(await readFile(target)), hash(file.bytes), 'copied adapter must retain exact package bytes')
    assert.equal(hash(await readFile(path.join(source, file.path))), hash(file.bytes), 'readonly dependency changed during pinning')
  }
  const files = captured.map(file=>Object.freeze({path:file.path,sha256:hash(file.bytes),bytes:file.bytes.length}))
  const descriptor = {schemaVersion:1 as const,encoding:'selected-json-storage-fixture-pin-v1' as const,
    ...selected,sourcePackageRoot:source,files}
  return Object.freeze({...descriptor,files:Object.freeze(files),descriptorSha256:hash(JSON.stringify(descriptor))})
}

interface PackageGraph {
  require: Pick<NodeRequire, 'resolve'>
  load(name: string): Promise<any>
  storageJsonPin?: StorageJsonPin
}
/** All plugin code is loaded through the same graph that created Context and
 * Native Agents. Equal version strings alone do not prove peer identity. */
export async function installProcessStorage(ctx: any, graph: PackageGraph, dataRoot: string) {
  assert.ok(graph.storageJsonPin, 'real process storage requires its exact selected adapter pin')
  const cordisFile = await realpath(graph.require.resolve('@deepseek-ai/cordis'))
  const storageFile = await realpath(graph.require.resolve('@deepseek-ai/dsh-storage'))
  const moduleUrls: Record<string,string> = {cordis:pathToFileURL(cordisFile).href,storage:pathToFileURL(storageFile).href}
  const jsonPackage = graph.storageJsonPin.name
  for (const name of ['@deepseek-ai/dsh-storage', '@deepseek-ai/dsh-storage-domain', jsonPackage]) {
    const entry = graph.require.resolve(name)
    const peers = createRequire(entry)
    assert.equal(equalPath(await realpath(peers.resolve('@deepseek-ai/cordis')), cordisFile), true,
      `${name} must share the fixture Cordis instance`)
    if (name !== '@deepseek-ai/dsh-storage') assert.equal(equalPath(await realpath(peers.resolve('@deepseek-ai/dsh-storage')),storageFile),true)
    moduleUrls[name.replace('@deepseek-ai/', '')] = pathToFileURL(await realpath(entry)).href
  }
  const [Cordis, Storage, Json, Domain] = await Promise.all([
    graph.load('@deepseek-ai/cordis'), graph.load('@deepseek-ai/dsh-storage'),
    graph.load(jsonPackage), graph.load('@deepseek-ai/dsh-storage-domain'),
  ])
  assert.ok(ctx instanceof Cordis.Context, 'storage and caller must share the actual Context constructor')
  await ctx.plugin(Storage.default)
  await ctx.plugin(Json, {root:path.join(dataRoot,'storages')})
  await ctx.plugin(Domain, {backend:'json'})
  const facility = ctx.get('storageDomain'), backend = ctx.storage.backend.get('json')
  assert.ok(facility instanceof Domain.DomainFacility)
  assert.ok(backend instanceof Json.JsonStorageBackend)
  let scopedRoleplay:any
  const openScoped=backend.openScopedDomain
  if(openScoped)backend.openScopedDomain=function(this:any,spec:any,onChanged:any) {
    return Reflect.apply(openScoped,this,[spec,onChanged]).then((domain:any)=>{
      if(spec.name==='roleplay'&&spec.readUnleased)scopedRoleplay=domain
      return domain
    })
  }
  return {
    moduleUrls:Object.freeze(moduleUrls),
    table(name: string) {
      const domain = scopedRoleplay??facility.get('roleplay')
      assert.ok(domain, 'Core must have opened the real roleplay domain')
      const table = domain.table(name)
      assert.equal(table instanceof Map, false, 'a Map cannot stand in for production storage')
      return table
    },
    closed() {return {domainClosed:facility.get('roleplay')===undefined,backendClosed:backend.closed===true}},
  }
}
