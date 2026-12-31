/** Small generated-package fixtures sharing the locked host peers; never a Harness install. */
import {cp, lstat, mkdir, readFile, readdir, symlink} from 'node:fs/promises'
import {existsSync,readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {createRequire,registerHooks} from 'node:module'
import {fileURLToPath, pathToFileURL} from 'node:url'
import path from 'node:path'
import {createTestDirectory, cleanupTestDirectory} from '../src/operations/test-temp.mts'
import {copyStorageJsonPackage, type StorageJsonPin} from './roleplay-core-process-storage-fixture.mts'
import type {Context} from '@deepseek-ai/cordis'

/** Reuse the rc.5 working-directory service required by the official subagent manager. */
export async function mountNativeWorkingDirectory(ctx:Context,packages:Awaited<ReturnType<typeof ownedPackages>>,
  directory:string) {
  if(!ctx.get('fs'))await ctx.plugin((await packages.load('@deepseek-ai/dsh-fs-local')).default,{cwd:directory})
  const {default:WorkingDirectory}=await packages.load('@deepseek-ai/dsh-working-directory')
  await ctx.plugin(WorkingDirectory,{defaultDirectory:directory})
}

// Public development sources use the manifest's development/ package layout;
// maintenance sources retain compat/. Neither layout is a Harness installation.
const packageRoot = existsSync(new URL('../development/', import.meta.url)) ? '../development/' : '../development/'

/** Mount maintained packages at their real names, including their Native peers.
 * Official Host packages stay available under their own names for shared ABI. */
async function copyMaintainedPackage(directory: string, unit: string): Promise<string> {
  if (!/^[a-z]+(?:-[a-z]+)*$/.test(unit)) throw Error('Invalid owned package unit')
  const source = fileURLToPath(new URL(`${packageRoot}${unit}/`, import.meta.url))
  const metadata = JSON.parse(await readFile(path.join(source, 'package.json'), 'utf8'))
  if (metadata.name !== `dsh-nexttavern-${unit}` && metadata.name !== `dsh-nexttavern-native-${unit}`) {
    throw Error('Owned package identity differs')
  }
  const installed = path.join(directory, 'node_modules', metadata.name)
  if (existsSync(installed)) return metadata.name
  await mkdir(installed)
  await cp(path.join(source, 'package.json'), path.join(installed, 'package.json'))
  await cp(path.join(source, 'lib'), path.join(installed, 'lib'), {recursive: true})
  if (unit === 'typescript-runtime') {
    // The compiler owner resolves and checks its own physical compiler entry.
    const nested = path.join(installed, 'node_modules')
    const host = createRequire(new URL('../build-tools/package.json', import.meta.url))
    await mkdir(nested)
    await symlink(path.dirname(host.resolve('typescript/package.json')), path.join(nested, 'typescript'), 'junction')
  }
  for (const name of Object.keys({...metadata.dependencies, ...metadata.peerDependencies})) {
    if (!name.startsWith('dsh-nexttavern-native-')) continue
    const directoryName = name.slice('dsh-nexttavern-'.length)
    const peerUnit = existsSync(new URL(`${packageRoot}${directoryName}/package.json`, import.meta.url))
      ? directoryName : directoryName.slice('native-'.length)
    await copyMaintainedPackage(directory, peerUnit)
  }
  return metadata.name
}

export async function ownedPackages(units: readonly string[], extraPeers: readonly string[] = [],
  options: {localSession?: boolean; storageJson?: boolean | 'maintained'; physicalPeers?: readonly string[]} = {}) {
  if (options.storageJson && !options.localSession) throw Error('Selected JSON fixture needs the isolated locked peer scope')
  const directory = createTestDirectory('owned-compat-packages-')
  const modules = path.join(directory, 'node_modules')
  const peers = fileURLToPath(new URL('../build-tools/node_modules/', import.meta.url))
  const hostRequire = createRequire(new URL('../build-tools/package.json', import.meta.url))
  const physicalPeerPins: {name:string;version:string;packageSha256:string;physical:true}[] = []
  try {
    let storageJsonPin: StorageJsonPin | undefined
    await mkdir(modules)
    for (const unit of units) await copyMaintainedPackage(directory, unit)
    if (options.localSession) {
      const scope = path.join(modules, '@deepseek-ai')
      const lockedScope = path.join(peers, '@deepseek-ai')
      await mkdir(scope)
      for (const name of await readdir(lockedScope)) {
        if (options.storageJson === true && name === 'dsh-storage-json') continue
        await symlink(path.join(lockedScope, name), path.join(scope, name), 'junction')
      }
      if (options.storageJson) storageJsonPin = await copyStorageJsonPackage(options.storageJson === 'maintained'
        ? path.join(modules, 'dsh-nexttavern-native-storage-json') : path.join(scope, 'dsh-storage-json'),
        options.storageJson === 'maintained' ? 'maintained' : 'installed')
      await copyMaintainedPackage(directory, 'session')
      await copyMaintainedPackage(directory, 'session-data-persisted')
    } else {
      await symlink(path.join(peers, '@deepseek-ai'), path.join(modules, '@deepseek-ai'), 'junction')
    }
    await symlink(path.dirname(hostRequire.resolve('zod/package.json')), path.join(modules, 'zod'), 'junction')
    // Browser client factories require their real host peers immediately. Keep
    // this opt-in graph physical and lock-bound so NODE_PATH cannot conceal a
    // missing dependency; existing fixtures retain their shared-peer behavior.
    const physicalNames = new Set<string>()
    const lock = options.physicalPeers?.length
      ? JSON.parse(await readFile(new URL('../build-tools/package-lock.json', import.meta.url), 'utf8')) : undefined
    async function copyPhysicalPeer(name:string) {
      if (physicalNames.has(name)) return
      if (!/^(?:@[a-z0-9-]+\/)?[a-z][a-z0-9-]*$/.test(name)) throw Error('Invalid physical fixture peer')
      if (name.startsWith('@deepseek-ai/') || name === 'zod' || extraPeers.includes(name)) {
        throw Error('Physical host peer overlaps the existing owned graph')
      }
      const source = path.join(peers, name)
      const info = await lstat(source)
      if (!info.isDirectory() || info.isSymbolicLink()) {
        throw Error(`Physical fixture peer is not an ordinary locked directory: ${name}`)
      }
      const bytes = await readFile(path.join(source, 'package.json'))
      const metadata = JSON.parse(bytes.toString('utf8'))
      if (metadata.name !== name || metadata.version !== lock.packages[`node_modules/${name}`]?.version) {
        throw Error(`Physical fixture peer differs from its package lock: ${name}`)
      }
      physicalNames.add(name)
      await cp(source, path.join(modules, name), {recursive:true, errorOnExist:true, force:false})
      physicalPeerPins.push({name, version:metadata.version,
        packageSha256:createHash('sha256').update(bytes).digest('hex'), physical:true})
      for (const dependency of Object.keys(metadata.dependencies ?? {}).sort()) await copyPhysicalPeer(dependency)
    }
    for (const name of options.physicalPeers ?? []) await copyPhysicalPeer(name)
    for (const name of extraPeers) {
      if (!/^[a-z][a-z0-9-]*$/.test(name)) throw Error('Invalid extra fixture peer')
      await symlink(path.join(peers, name), path.join(modules, name), 'junction')
    }
    const require = createRequire(path.join(directory, 'package.json'))
    return {
      directory, require, storageJsonPin, physicalPeerPins:Object.freeze(physicalPeerPins),
      load: (name: string) => import(pathToFileURL(require.resolve(name)).href),
      close: () => cleanupTestDirectory(directory),
    }
  } catch (error) {
    cleanupTestDirectory(directory)
    throw error
  }
}

/** Add the real private peer without replacing any official Host package. */
export async function mountMaintainedPeer(
  packages: {directory: string}, name: string,
): Promise<void> {
  await copyMaintainedPackage(packages.directory, name)
}

/** Resolve generated consumers against the same maintained packages used by
 * package tests. Install before importing those consumers and close at teardown. */
export async function installOwnedNativeTestDependencies(units:readonly string[], readerLibraries=false) {
  const fixture=await openNativeTestPackages(units,readerLibraries)
  return fixture.close
}

export async function openNativeTestPackages(units:readonly string[], readerLibraries=false, extraPeers: readonly string[] = []) {
  const packages=await ownedPackages(units, extraPeers)
  const generated=new URL('../',new URL('../lib/core/roleplay-data.js',import.meta.url)).href
  const libraryImporter=new URL('../lib/ui/reader-native-document-libraries.js',import.meta.url).href
  // Match build-client's Source/Public mapping selection. Text imports carry
  // the registered product bytes rather than a second test asset catalog.
  const packageDirectory=fileURLToPath(new URL('../',import.meta.url))
  const publicMapping=path.join(packageDirectory,'tools/check-map.json')
  const root=existsSync(publicMapping)?packageDirectory:path.resolve(packageDirectory,'../..')
  const mappingFile=existsSync(publicMapping)?publicMapping:path.join(root,'release/source-manifest.json')
  const textModules=new Map<string,string>()
  let plan:any
  let textImports:Record<string,string>|undefined
  const hooks=registerHooks({resolve(specifier,context,next) {
    if(context.parentURL?.startsWith(generated)&&(specifier.startsWith('dsh-nexttavern-native-')
      ||specifier==='dsh-nexttavern-typescript-runtime'
      ||specifier==='dsh-nexttavern-session-format'||specifier.startsWith('dsh-nexttavern-session-format/'))) {
      return {url:pathToFileURL(packages.require.resolve(specifier)).href,shortCircuit:true}
    }
    if(readerLibraries&&context.parentURL===libraryImporter) {
      if(!textImports) {
        plan=JSON.parse(readFileSync(mappingFile,'utf8'))
        textImports=plan.builds.find((row:any)=>row.browser?.textArtifactImports)?.browser.textArtifactImports
      }
      let url=textModules.get(specifier)
      const artifactId=textImports?.[specifier]
      if(!url&&artifactId) {
        const artifact=plan.artifacts.find((row:any)=>row.id===artifactId)
        const text=readFileSync(path.join(root,artifact.source),'utf8')
        url='data:text/javascript;base64,'+Buffer.from('export default '+JSON.stringify(text)).toString('base64')
        textModules.set(specifier,url)
      }
      if(url)return {url,shortCircuit:true}
    }
    return next(specifier,context)
  }})
  return {load:packages.load,close(){hooks.deregister();packages.close()}}
}
