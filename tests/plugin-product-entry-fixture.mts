/** Real alpha.7 Include and product entry; tiny providers, never a Harness install. */
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import {createRequire} from 'node:module'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {fileURLToPath, pathToFileURL} from 'node:url'
import {createTestDirectory, cleanupTestDirectory} from '../src/operations/test-temp.mts'

const require = createRequire(new URL('../build-tools/package.json', import.meta.url))
const load = (name: string) => import(pathToFileURL(require.resolve(name)).href)
const {Context} = await load('@deepseek-ai/cordis')
const {default: Loader} = await load('@deepseek-ai/cordis-plugin-loader')
const {ClientModuleRegistry} = await load('@deepseek-ai/dsh-client-modules')
const api = await load('@deepseek-ai/dsh-app-boot')

export function causedBy(expected: string) {
  const visit = (error: unknown): boolean => {
    if (!(error instanceof Error)) return false
    return error.message.includes(expected) || visit(error.cause)
      || (error instanceof AggregateError && error.errors.some(visit))
  }
  return visit
}

export async function nativeCase(title: string, testUrl: string) {
  if (process.execArgv.includes('--expose-internals')) return false
  const env = {...process.env}
  delete env.NODE_TEST_CONTEXT
  const {stdout} = await promisify(execFile)(process.execPath, [
    '--expose-internals', '--test', '--test-reporter=tap', '--test-name-pattern=^' + title,
    fileURLToPath(testUrl),
  ], {env, timeout: 25000, maxBuffer: 1024 * 1024})
  assert.match(stdout, /^# pass 1$/m)
  return true
}

interface FixtureOptions {
  disabled?: boolean; fail?: boolean; slowRelease?: boolean; failingAddon?: boolean; missingOwned?: boolean
  settings?: boolean
  pendingNestedAddon?: boolean
  lateNativeDependency?: true | 'import'
  hostMode?: 'active' | 'failed' | 'pending'
  inventory?: 'valid' | 'mismatch'
  prepareAddons?: (productRoot: string, profileRoot: string) => Promise<{
    rows: {id: string; name: string; config?: object; disabled?: boolean}[]
    peers?: Record<string, string>
    initialize(ctx: any): Promise<void>
  }>
  prepareProvider?: (productRoot: string, profileRoot: string) => Promise<{
    original: string; replacement: string; config: object; initialize(ctx: any): Promise<void>
    id?: string
    additional?: {id: string; original: string; replacement: string; config: object}[]
    addons?: {id: string; name: string; disabled?: boolean}[]
  }>
}

export async function fixture(options: FixtureOptions = {}) {
  const root = createTestDirectory('product-entry-')
  try {return await prepareFixture(root, options)}
  catch (error) {
    if (fs.existsSync(root)) cleanupTestDirectory(root)
    throw error
  }
}

async function prepareFixture(root: string, options: FixtureOptions) {
  const home = path.join(root, 'home'), dir = path.join(home, 'profiles/web')
  const installAnchor = path.join(root, 'installation/package.json')
  const write = (file: string, value: unknown) => {
    fs.mkdirSync(path.dirname(file), {recursive: true})
    fs.writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value)+'\n')
  }
  const productDir = path.join(dir, 'node_modules/dsh-nexttavern')
  const ownedName = options.inventory ? 'dsh-nexttavern-fixture-provider' : 'fixture-owned-provider'
  write(path.join(productDir, 'package.json'), {name: 'dsh-nexttavern', version: '0.0.0-fixture',
    ...(options.inventory ? {bundleDependencies: [ownedName], dependencies:{[ownedName]:'0.0.0-fixture'}} : {}),
    type: 'module', exports: {'.': './lib/operations/nexttavern-entry.mjs',
      './entry-policy': './lib/operations/nexttavern-entry-policy.mjs',
      ...(options.hostMode ? {'./host':'./host.mjs','./client':'./client.js'} : {})},
    dsh: {bundle: {patch: './patch.json'}, ...(options.hostMode ? {client:{platform:'web',inject:[]}} : {})}})
  if(options.hostMode) {
    write(path.join(productDir,'client.js'), 'window.__ModuleLoader__.load({id:"dsh-nexttavern",factory:()=>({})});')
    write(path.join(productDir,'host.mjs'), `
      export const inject=${JSON.stringify([options.hostMode==='pending' ? 'missingHostService' : 'entryProbe'])};
      export function apply(ctx) {
        if (ctx.entryProbe.owner !== 'owned') throw Error('host must mount after owned providers');
        if (${options.hostMode==='failed'}) throw Error('host registration failed');
        ctx.effect(()=>ctx.productProbe.acquire('host',{service:'hostRoutes'}));
      }`)
  }
  const modules = [
    ['nexttavern-entry', new URL('../lib/operations/nexttavern-entry.mjs', import.meta.url)],
    ['nexttavern-entry-policy', new URL('../lib/operations/nexttavern-entry-policy.mjs', import.meta.url)],
    ['nexttavern-settings-bridge', new URL('../lib/operations/nexttavern-settings-bridge.mjs', import.meta.url)],
    ['nexttavern-profile-plan', new URL('../lib/operations/nexttavern-profile-plan.mjs', import.meta.url)],
    ['nexttavern-lifecycle', new URL('../lib/operations/nexttavern-lifecycle.mjs', import.meta.url)],
    ['bundled-package-bootstrap', new URL('../lib/operations/bundled-package-bootstrap.mjs', import.meta.url)],
    ['released-component-types', new URL('../lib/operations/released-component-types.mjs', import.meta.url)],
    ['nexttavern-package-preparation', new URL('../lib/operations/nexttavern-package-preparation.mjs', import.meta.url)],
    ['nexttavern-market', new URL('../lib/operations/nexttavern-market.mjs', import.meta.url)],
    ['protected-packages', new URL('../lib/operations/protected-packages.mjs', import.meta.url)],
    ['public-transaction', new URL('../lib/operations/public-transaction.mjs', import.meta.url)],
  ] as const
  for (const [name, source] of modules) {
    write(path.join(productDir, 'lib/operations', name+'.mjs'),
      fs.readFileSync(source, 'utf8'))
  }
  // Reuse one actual peer graph. Do not install/copy a Harness into a test fixture.
  const peers = path.join(productDir, 'node_modules/@deepseek-ai')
  fs.mkdirSync(path.dirname(peers), {recursive:true})
  fs.symlinkSync(path.resolve(fileURLToPath(new URL('../build-tools/node_modules/@deepseek-ai', import.meta.url))),
    peers, process.platform === 'win32' ? 'junction' : 'dir')
  fs.symlinkSync(path.resolve(fileURLToPath(new URL('../build-tools/node_modules/@deepseek-ai', import.meta.url))),
    path.join(dir,'node_modules/@deepseek-ai'), process.platform === 'win32' ? 'junction' : 'dir')
  const policy = await import(pathToFileURL(path.join(productDir, 'lib/operations/nexttavern-entry-policy.mjs')).href)
  const custom = await options.prepareProvider?.(productDir, dir)
  const productAddons = await options.prepareAddons?.(productDir, dir)
  if (productAddons?.peers) {
    const metadata = JSON.parse(fs.readFileSync(path.join(productDir, 'package.json'), 'utf8'))
    write(path.join(productDir, 'package.json'), {...metadata, peerDependencies: productAddons.peers})
  }
  const active = new Map<string, string>()
  const changes: string[] = []
  const attempts: {owner: string; value: unknown}[] = []
  const releaseEntered = Promise.withResolvers<void>()
  const releaseGate = Promise.withResolvers<void>()
  const ownedReady = Promise.withResolvers<void>()
  const packages: string[] = []
  if (custom) packages.push(...[custom, ...(custom.additional ?? [])].map(row=>fileURLToPath(row.original)))
  function provider(name: string, owner: string) {
    const pkg = path.join(owner === 'owned' && !options.missingOwned ? productDir : dir, 'node_modules', name)
    const host = path.join(pkg, 'index.mjs')
    const client = path.join(pkg, 'client.js')
    const metadata = path.join(pkg, 'package.json')
    write(metadata, {name, type: 'module', version: '0.0.0-fixture',
      exports: {'.': './index.mjs', './client': './client.js', './package.json':'./package.json'},
      dsh: {client: {platform: 'web', inject: []}}})
    const self = JSON.stringify(owner)
    // The settings fixture gives the provider the shape a replaced package
    // really has: a Config schema whose live field is volatile, so the official
    // settings service can publish the namespace and write through Loader.
    write(host, options.settings ? `import z from '@deepseek-ai/schemastery';
      export const Config = z.object({service: z.string().default('entryProbe'),
        value: z.string().default('original').volatile(),
        routes: z.dict(z.object({models: z.array(z.object({id:z.string(), contextWindow:z.number().default(65536)}))})).default({}).volatile()});
      export function apply(ctx, config) {
        const read = () => typeof config.value?.get === 'function' ? config.value.get() : config.value;
        ctx.productProbe.attempt(${self}, read());
        if (${self} === 'owned' && (ctx.productProbe.fail || read() === 'reject')) throw Error('owned provider failed');
        ctx.effect(() => ctx.productProbe.acquire(${self}, {...config, value: read()}));
        ctx.provide(config.service, {owner:${self}, get value(){return read()}});
        ctx.provide(config.service + 'Routes', () => config.routes.get());
      }` : `export default function(ctx,config) {
      ctx.productProbe.attempt(${self}, config.value);
      if (${self} === 'owned' && (ctx.productProbe.fail || config.value === 'reject')) throw Error('owned provider failed');
      ctx.effect(() => ctx.productProbe.acquire(${self}, config));
      ctx.provide(config.service, {owner:${self}, value:config.value});
    }`)
    write(client, `window.__ModuleLoader__.load({id:${JSON.stringify(name)},factory:()=>({})});`)
    packages.push(metadata, host, client)
    return pathToFileURL(host).href
  }
  const original = custom?.original ?? provider('fixture-official-provider', 'official')
  if (!custom) provider(ownedName, 'owned')
  const replacement = custom?.replacement ?? ownedName
  if (options.inventory) {
    const directory = path.join(productDir, 'node_modules', ownedName)
    const files = fs.readdirSync(directory).map(file => ({
      path: file, sha256: createHash('sha256').update(fs.readFileSync(path.join(directory, file))).digest('hex'),
    }))
    write(path.join(productDir, 'nexttavern.dependencies.json'), {
      schemaVersion: 1, productVersion: options.inventory === 'valid' ? '0.0.0-fixture' : 'wrong-version',
      packages: [{name: ownedName, version: '0.0.0-fixture', files}],
    })
  }
  const lateNative = path.join(dir, 'late-native.mjs')
  const lateConsumer = path.join(productDir, 'late-consumer.mjs')
  if (options.lateNativeDependency) {
    write(lateNative, `import {setTimeout} from 'node:timers/promises';
      ${options.lateNativeDependency==='import'?'await setTimeout(120);':''}
      export const inject=['entryProbe'];
      export async function apply(ctx) {
        ${options.lateNativeDependency===true?'await setTimeout(20);':''}
        ctx.provide('lateNativeService', {ready:true});
      }`)
    write(lateConsumer, `export const inject=['lateNativeService'];
      export function apply(ctx) {ctx.provide('lateConsumer', ctx.lateNativeService)}`)
  }
  const providers = [{id:custom?.id ?? 'meter',original,replacement,
    config:custom?.config ?? {service:'entryProbe',value:'original'}}, ...(custom?.additional ?? [])]
  const addon = path.join(productDir, 'failing-addon.mjs')
  write(addon, 'export default async function(ctx) {await ctx.productProbe.ownedReady; throw Error("addon failed") }')
  const nestedAddon=path.join(productDir,'nested-addon.mjs')
  if(options.pendingNestedAddon) {
    write(path.join(productDir,'pending-child.mjs'),"export const inject=['missingNestedService']; export function apply() {}")
    write(nestedAddon, `import {Service} from '@deepseek-ai/cordis';
      import {EntryTree} from '@deepseek-ai/cordis-plugin-loader';
      export default class Nested extends EntryTree {
        async *[Service.init]() {
          yield ()=>this.root.stop();
          await this.root.update([{id:'waiting',name:new URL('./pending-child.mjs',import.meta.url).href}]);
          await this.await();
        }
      }`)
  }
  write(installAnchor, {private: true})
  const manifest = path.join(dir, 'package.json')
  write(manifest, {private: true, dsh: {profile: {bundles: ['fixture-base','dsh-nexttavern']}}})
  write(path.join(dir, 'node_modules/fixture-base/package.json'), {name: 'fixture-base',
    dsh: {bundle: {patch: './patch.json'}}})
  write(path.join(dir, 'node_modules/fixture-base/patch.json'), [{insert: [
    ...(options.settings ? [{id:'config-editor',name:'cordis:fixture-editor'},
      {id:'settings',name:'cordis:fixture-settings'}] : []),
    ...providers.map(row=>({
      id:row.id,name:row.original,disabled:options.disabled ?? false,config:row.config,
    })),
    ...(options.lateNativeDependency ? [{id:'late-native',name:pathToFileURL(lateNative).href}] : [])]}])
  write(path.join(productDir, 'patch.json'), [
    ...providers.map(row=>({id:row.id,name:row.original,disabled:{__jsExpr:policy.providerDisabledExpression}})),
    {insert: [{id: 'nexttavern', name: pathToFileURL(path.join(productDir, 'lib/operations/nexttavern-entry.mjs')).href,
      config: {providers: providers.map(({config,...row})=>row),
        ...(options.hostMode ? {host:'dsh-nexttavern/host'} : {}),
        addons: options.failingAddon ? [{id:'addon',name:pathToFileURL(addon).href}]
          : options.pendingNestedAddon ? [{id:'nested',name:pathToFileURL(nestedAddon).href}]
            : [...(custom?.addons ?? []), ...(productAddons?.rows ?? []),
              ...(options.lateNativeDependency ? [{id:'late-consumer',name:pathToFileURL(lateConsumer).href}] : [])]}}]},
  ])
  const patchPath = path.join(dir, 'cordis.patch.yml')
  write(patchPath, [])
  const configFile = path.join(dir, 'cordis.json')
  write(configFile, [])
  const context = {name: 'web', dir, home, installAnchor, cwd: root, patchPath,
    startedBundles: ['fixture-base','dsh-nexttavern'], overlayPaths: [], telemetryDisabledEnv: undefined}
  const ctx = new Context()
  ctx.baseUrl = pathToFileURL(dir+path.sep).href
  ctx.provide('profileContext', context)
  ctx.provide('productProbe', {fail: options.fail, ownedReady: ownedReady.promise,
    attempt(owner: string, value: unknown) {attempts.push({owner, value})},
    acquire(owner: string, config: {service: string}) {
    assert.equal(active.has(config.service), false, 'duplicate provider')
    active.set(config.service, owner)
    changes.push('start:'+owner)
    if (owner === 'owned') ownedReady.resolve()
    return async () => {
      if (owner === 'owned' && options.slowRelease) {
        releaseEntered.resolve()
        await releaseGate.promise
      }
      active.delete(config.service)
      changes.push('stop:'+owner)
    }
  }})
  const before = packages.map(file => fs.readFileSync(file,'utf8'))
  const close = async () => {
    releaseGate.resolve()
    try {
      await ctx.get('loader')?.root.stop()
      await ctx.fiber.dispose()
      assert.equal(active.size, 0)
      assert.deepEqual(packages.map(file=>fs.readFileSync(file,'utf8')), before)
    } finally {cleanupTestDirectory(root)}
  }
  try {
    await ctx.plugin(Loader)
    if (options.settings) {
      const {default: ConfigEditor} = await load('@deepseek-ai/dsh-config-editor')
      const {default: Settings} = await load('@deepseek-ai/dsh-settings')
      Object.assign(ctx.loader.builtins, {'fixture-editor': ConfigEditor, 'fixture-settings': Settings})
    }
    await custom?.initialize(ctx)
    await productAddons?.initialize(ctx)
    ctx.provide('webServer', {register: () => () => {}})
    await api.mountRootInclude(ctx, configFile, api.readProfilePatches('fixture', context))
    // alpha.7 mounts asynchronously; match boot's settlement and activation
    // audit instead of treating entry creation as completed startup.
    await ctx.loader.await()
    await api.auditStartupEntries(ctx, 'fixture')
    // Boot tolerates optional entry failures. Product admission explicitly
    // requires the requested product to be active, as manager enablement does.
    const productEntry = [...ctx.loader.entries()].find(entry => entry.options.id === 'nexttavern')
    await productEntry?.fiber?.await()
    assert.equal(productEntry?.fiber?.state, 2, 'requested product must be ACTIVE')
    await ctx.plugin(ClientModuleRegistry)
    return {ctx, active, changes, attempts, original, before, releaseEntered, releaseGate,
      productDir, profileManifest:manifest, patchPath,
      profileRows: () => api.loadOptionalPatches('fixture', patchPath) ?? [],
      graph: () => ctx.clientModules.graph().entries.map((entry: {id: string}) => entry.id),
      async update(patches: unknown[], selected = true) {
        write(manifest, {private: true, dsh: {profile: {bundles: ['fixture-base', ...(selected ? ['dsh-nexttavern'] : [])]}}})
        write(patchPath, patches)
        await api.reconcileProfilePatches(ctx, api.readProfilePatches('fixture', context))
      }, close}
  } catch (error) {await close(); throw error}
}
