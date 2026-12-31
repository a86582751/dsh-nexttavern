/** Real Controller/AgentLoop cold activation; no Harness, network adapter or product preset. */
import assert from 'node:assert/strict'
import path from 'node:path'
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
import {createTestDirectory, cleanupTestDirectory} from '../src/operations/test-temp.mts'

const require = createRequire(new URL('../build-tools/package.json', import.meta.url))
const load = (name: string) => import(pathToFileURL(require.resolve(`@deepseek-ai/${name}`)).href)
const {Context} = await load('cordis')
const {default: Loader} = await load('cordis-plugin-loader')
const {buildForkSeed, SessionSeq, buildSessionHeader} = await load('dsh-session')
const {default: SessionStore} = await load('dsh-session-store')
const {ArraySessionData} = await load('dsh-session-data')
const {default: PersistedSessionData} = await load('dsh-session-data-persisted')
const {default: SessionProjectionRegistry} = await load('dsh-session-projection')
const persistence = await load('dsh-session-persistence-jsonl')
const JsonlSessionPersistence = persistence.default ?? persistence
const {default: AgentRegistry, agentEvents, assembleContextFor} = await load('dsh-agent')
const {default: AgentLoop} = await load('dsh-agent-loop')
const {default: SessionQueryEngine} = await load('dsh-session-query')
const {default: TypertRegistry} = await load('dsh-typert-registry')
const {default: RemoteAccess} = await load('dsh-api-remote-access')
const {default: SystemPrompt, renderPrompt} = await load('dsh-system-prompt')
const {default: ToolRuntime} = await load('dsh-tools')
const NativeToolRegistry = await load('dsh-tool-registry-native')
const {default: LlmRuntime} = await load('dsh-llm')
const {default: LocalFileSystem} = await load('dsh-fs-local')
const {default: AgentDefaultModel} = await load('dsh-agent-default-model')
const {default: AgentPresets} = await load('dsh-agent-preset-registry')
const {default: AgentPreset} = await load('dsh-agent-preset')
const {default: SessionController} = await load('dsh-api-session-controller')
const {default: Gateway} = await load('dsh-api-gateway')

/** Use native observation/leases/projections; searching is outside this probe. */
class PointQuery extends SessionQueryEngine {
  async searchSessions() { throw Error('Search is outside the cold-activation fixture') }
  async searchEvents() { throw Error('Search is outside the cold-activation fixture') }
}

/** Explicit modules from one owned graph. Omission retains the official host. */
export interface ControllerNativeServices {
  session: {default: any; buildForkSeed: typeof buildForkSeed; SessionSeq: typeof SessionSeq}
  sessionData: {default: any}
  llm: {default: any}
  agentLoop: {default: any}
}

export async function prepareControllerHost(ctx: any, options: {
  directory: string
  Projection?: any
  Format?: any
  Persistence?: any
  compression?: 'none' | 'zstd'
  workspaces?: any[]
  deferSessionProviders?: boolean
  nativeFileUploads?: boolean
  includeRuntimeContext?: boolean
  nativeServices?: ControllerNativeServices
}) {
  const uploadResolvers = new Set<unknown>()
  let declaration: any

  async function writePreset(invalid = false) {
    const row = {id: 'persona', name: '@deepseek-ai/dsh-persona', config: {
      prefix: 'Cold probe {{provider}}/{{model}}', complete: true,
      includeRuntimeContext: options.includeRuntimeContext ?? false,
    }}
    // RC5 allows stacked personas. A missing required prefix still fails
    // during the native preset mount, after the Session has been reserved.
    const rows = invalid ? [row, {...row, id: 'invalid-persona', config: {}}] : [row]
    await declaration?.dispose()
    declaration = await ctx.plugin(AgentPreset, {id: 'probe', plugins: rows})
  }

  if (!options.deferSessionProviders) {
    await ctx.plugin(options.nativeServices?.session.default ?? SessionStore)
    await ctx.plugin(options.nativeServices?.sessionData.default ?? PersistedSessionData)
  }
  if (options.Format) await ctx.plugin(options.Format)
  await ctx.plugin(options.Projection ?? SessionProjectionRegistry)
  if (!options.deferSessionProviders) {
    await ctx.plugin(options.Persistence ?? JsonlSessionPersistence, {
      root: path.join(options.directory, 'sessions'), compression: options.compression ?? 'none',
    })
  }
  await ctx.plugin(PointQuery)
  await ctx.plugin(TypertRegistry)
  await ctx.plugin(RemoteAccess)
  await ctx.plugin(SystemPrompt, {includeHarnessIdentity: false,
    includeRuntimeContext: options.includeRuntimeContext ?? false, persona: ''})
  await ctx.plugin(ToolRuntime)
  await ctx.plugin(NativeToolRegistry)
  await ctx.plugin(options.nativeServices?.llm.default ?? LlmRuntime)
  await ctx.plugin(LocalFileSystem, {cwd: options.directory})
  await ctx.plugin(AgentRegistry)
  ctx.loader.builtins.fixtureDefaultModel = AgentDefaultModel
  await ctx.loader.create({id: 'fixture-default-model', name: 'cordis:fixtureDefaultModel',
    config: {provider: 'fixture-default', model: 'before'}})
  await ctx.loader.await()
  assert.ok(ctx.agentDefaultModel, 'fixture default model must be active')
  if (!options.deferSessionProviders) await ctx.plugin(options.nativeServices?.agentLoop.default ?? AgentLoop, {agents: []})
  await ctx.plugin(AgentPresets, {default: 'probe'})
  await writePreset()
  // Cold projection reads image policy, but this fixture must never touch
  // attachment bytes or workspace operations.
  const peripheral = (values: Record<string, unknown> = {}) => new Proxy(values, {get: (target, key) => {
    if (typeof key === 'symbol') return undefined // Cordis checks optional tracing metadata.
    if (key === 'typertRemote') return undefined // Gateway scans optional Remote service markers.
    if (Object.hasOwn(target, key)) return target[key]
    throw Error(`Unexpected peripheral access: ${key}`)
  }})
  ctx.provide('attachments', peripheral({imageLimits: {
    maxImageBytes: 1024, maxImagesPerMessage: 1, maxMessageImageBytes: 1024,
    maxImagePixels: 1024, maxImageDimension: 32, mediaTypes: ['image/png'],
  }}))
  if (options.nativeFileUploads) {
    ctx.provide('commands', peripheral({registerFileReceiptResolver: () => () => {}}))
    ctx.provide('connection', peripheral({fetch: {register: () => () => {}}}))
    const {default: FileUploads} = await load('dsh-client-file-upload')
    await ctx.plugin(FileUploads)
  } else {
    ctx.provide('fileUploads', peripheral({registerAgentResolver(resolver: unknown) {
      uploadResolvers.add(resolver)
      return () => {uploadResolvers.delete(resolver)}
    }}))
  }
  ctx.provide('workspaceRegistry', peripheral({list: () => options.workspaces ?? [],
    archivedSessionIds: [], pinnedSessionIds: []}))

  return {writePreset, uploadResolverCount: () => uploadResolvers.size,
    // Native Loader owns the volatile refs. Persistent profile edits are
    // covered separately by the configuration fixture.
    saveDefaultModel: (selection: object) => ctx.loader.update('fixture-default-model', {config: selection})}
}

export async function controllerFixture(options: {
  nativeServices?: ControllerNativeServices
  Controller?: any
  Projection?: any
  Format?: any
  Persistence?: any
  compression?: 'none' | 'zstd'
  controllerPackage?: {name: string; baseUrl: string}
  workspaces?: any[]
  nativeFileUploads?: boolean
  includeRuntimeContext?: boolean
} = {}) {
  const Controller = options.Controller ?? SessionController
  const dir = createTestDirectory('plugin-fork-controller-')
  const ctx = new Context()
  ctx.baseUrl = options.controllerPackage?.baseUrl ?? new URL('../build-tools/', import.meta.url).href
  const published: string[] = []
  const registrations: {event: string}[] = []
  let writePreset: (invalid?: boolean) => Promise<void>
  let uploadResolverCount = () => 0
  let saveDefaultModel: (selection: object) => Promise<unknown>
  let controllerFiber: any

  async function startController() {
    if (options.controllerPackage) {
      await ctx.loader.create({
        id: 'session-controller', name: options.controllerPackage.name, config: {},
      })
      await ctx.loader.await()
    } else {
      controllerFiber = await ctx.plugin(Controller, {})
    }
  }

  async function stopController() {
    if (options.controllerPackage) await ctx.loader.remove('session-controller')
    else await controllerFiber.dispose()
  }

  try {
    ctx.on('agent/created', ({agent}: any) => published.push(agent.id))
    // Observe native model-selection registration through Cordis's public event.
    ctx.on('internal/listener', (event: string) => {
      if (event !== 'agent/pre-step') return
      registrations.push({event})
    })
    await ctx.plugin(Loader)
    const preparedHost = await prepareControllerHost(ctx, {
      directory: dir,
      Projection: options.Projection,
      Format: options.Format,
      Persistence: options.Persistence,
      compression: options.compression,
      workspaces: options.workspaces,
      nativeFileUploads: options.nativeFileUploads,
      includeRuntimeContext: options.includeRuntimeContext,
      nativeServices: options.nativeServices,
    })
    writePreset = preparedHost.writePreset
    uploadResolverCount = preparedHost.uploadResolverCount
    saveDefaultModel = preparedHost.saveDefaultModel
    await ctx.plugin(Gateway)
    await startController()
    registrations.length = 0
  } catch (error) {
    try { await ctx.fiber.dispose() }
    finally { cleanupTestDirectory(dir) }
    throw error
  }

  async function stageFrom(id: string, source: any) {
    const events = source.snapshotEvents()
    const sessionModule = options.nativeServices?.session ?? {buildForkSeed, SessionSeq}
    const seed = sessionModule.buildForkSeed(events, sessionModule.SessionSeq(events.length - 1))
    // This fixture imports an in-memory source, not a stored parent prefix.
    const data = await ctx.sessionData.create(id, {
      cwd: dir, parentSession: source.id, isSeeded: true, agentPreset: 'probe',
    }, {seed, inheritedEventCount: events.length})
    try {
      const child = ctx.sessions.prepare(data, {mode: 'create'})
      await data.flush()
      assert.equal(ctx.sessions.get(id), undefined)
      return child
    } finally {await data.close()}
  }

  function createSource(id: string) {
    const header = buildSessionHeader(id, {cwd: dir, agentPreset: 'probe'})
    const data = new ArraySessionData({header, inheritedEventCount: 0, events: []}, ctx.sessionData)
    const source = ctx.sessions.prepare(data, {mode: 'create'})
    ctx.effect(() => ctx.sessions.enter(source), 'fixture source')
    ctx.sessions.announce(source)
    return source
  }

  return {ctx, dir, published, registrations, writePreset, stageFrom, createSource,
    saveDefaultModel,
    uploadResolverCount,
    stopController, startController,
    async stage(id: string, selection?: {provider: string; model: string; reasoningEffort?: string}) {
      const source = createSource(`source-${id}`)
      source.append('turn/start', {turn: 1})
      source.append('turn/end', {turn: 1, reason: {kind: 'completed'}})
      if (selection) source.append('model/selection', selection)
      return stageFrom(id, source)
    },
    async requestSelection(agent: any, afterAssembly?: () => Promise<void>) {
      const modelSelection = agent.model.current()
      assert.ok(modelSelection, 'the native loop requires a route before preparing a step')
      const assembly = await ctx.systemPrompt.assemble({...assembleContextFor(agent), modelSelection})
      await afterAssembly?.()
      const request = await agentEvents(ctx, agent).waterfall('agent/request', {
        turn: 1, step: 1, signal: new AbortController().signal,
      }, async () => modelSelection)
      return {request, prompt: renderPrompt(assembly), assembly}
    },
    async close() {
      try { await ctx.fiber.dispose() }
      finally { cleanupTestDirectory(dir) }
    },
  }
}
