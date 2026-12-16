import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { Module, registerHooks } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

// Standalone integration test against an extracted Harness runtime. All writes
// use a disposable JSONL root, with no Harness process or desktop profile.
// node tests/session-storage-rc2.test.mjs <extracted dsh root> <none|zstd> [<candidate package root>]
const [hostPath, compression = 'none', candidatePath] = process.argv.slice(2)
assert(hostPath, 'Pass an extracted Harness runtime directory containing package.json and node_modules')
assert(['none', 'zstd'].includes(compression), 'Compression must be none or zstd')
const host = resolve(hostPath)
const candidate = candidatePath ? resolve(candidatePath) : undefined
const hostAnchor = pathToFileURL(join(host, 'package.json')).href
const candidateAnchor = candidate && pathToFileURL(join(candidate, 'package.json')).href
const development = fileURLToPath(new URL('../development', import.meta.url))
const local = new Map(readdirSync(development, { withFileTypes: true })
  .filter(entry => entry.isDirectory() && existsSync(join(development, entry.name, 'package.json')))
  .map(({ name }) => {
    const folder = join(development, name)
    const manifest = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'))
    return [manifest.name, { folder, manifest }]
  }))
process.env.NODE_PATH = join(host, 'node_modules')
Module._initPaths()
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'koffi' || specifier === 'zod' || specifier === 'mime-types') {
      if (candidateAnchor) return next(specifier, context)
      return next(specifier, { ...context, parentURL: new URL('../build-tools/package.json', import.meta.url).href })
    }
    if (specifier.startsWith('@deepseek-ai/')) {
      return next(specifier, { ...context, parentURL: hostAnchor })
    }
    const [name, ...subpath] = specifier.split('/')
    if (local.has(name)) {
      if (candidateAnchor) return next(specifier, { ...context, parentURL: candidateAnchor })
      const { folder, manifest } = local.get(name)
      const target = manifest.exports?.[subpath.length ? './' + subpath.join('/') : '.']
      return next(pathToFileURL(join(folder, target?.default ?? target ?? manifest.main)).href, context)
    }
    return next(specifier, context)
  },
})

const { Context } = await import('@deepseek-ai/cordis')
const { default: Store, SessionSeq, SessionLogOffset } = await import('dsh-nexttavern-native-session')
const { default: Jsonl } = await import('dsh-nexttavern-session-persistence-jsonl')
const persistenceFolder = candidate
  ? join(candidate, 'node_modules', 'dsh-nexttavern-session-persistence-jsonl')
  : join(development, 'session-persistence-jsonl')
const { generationLogPath } = await import(pathToFileURL(join(persistenceFolder, 'lib/format.js')).href)
const Format = await import('dsh-nexttavern-session-format')
const { default: Persisted } = await import('dsh-nexttavern-native-session-data-persisted')
const { default: Projections } = await import('@deepseek-ai/dsh-session-projection')
const { default: ProjectionCache } = await import('@deepseek-ai/dsh-session-projection-cache')
const { default: SessionTitles } = await import('@deepseek-ai/dsh-session-title')
const { default: Storage } = await import('@deepseek-ai/dsh-storage')
const StorageJson = await import('@deepseek-ai/dsh-storage-json')
const StorageDomain = await import('@deepseek-ai/dsh-storage-domain')
const { default: Query } = await import('@deepseek-ai/dsh-session-query')
const { default: Agents } = await import('@deepseek-ai/dsh-agent')
const { default: Prompt } = await import('@deepseek-ai/dsh-system-prompt')
const { default: Tools } = await import('@deepseek-ai/dsh-tools')
const { NativeToolRegistry } = await import('@deepseek-ai/dsh-tools/pipeline')
const { default: Llm } = await import('dsh-nexttavern-native-llm')
const { default: Loop } = await import('dsh-nexttavern-native-agent-loop')
const { SessionController } = await import('dsh-nexttavern-session-controller')
const controllerFolder = candidate
  ? join(candidate, 'node_modules', 'dsh-nexttavern-session-controller')
  : join(development, 'session-controller')
const { SessionCommandController } = await import(pathToFileURL(join(controllerFolder, 'lib/commands.js')).href)
const { ApiSessionAgentController } = await import(pathToFileURL(join(controllerFolder, 'lib/agent.js')).href)
const { ApiSessionList } = await import(pathToFileURL(join(controllerFolder, 'lib/list.js')).href)
const conversationsUrl = candidate
  ? pathToFileURL(join(candidate, 'lib/core/tavern-conversations.js'))
  : new URL('../lib/core/tavern-conversations.js', import.meta.url)
const { createArchivedConversationPurge, createConversationCatalog } = await import(conversationsUrl.href)

const root = await mkdtemp(join(tmpdir(), 'nexttavern-rc2-test-'))
const cwd = join(root, 'story')
const sourceId = 'source'
const source = { kind: 'programmatic', schemaVersion: 1, producer: 'dsh-nexttavern',
  origin: 'storage-test', operationId: 'fixture' }
let ctx
let sessionList

async function open() {
  const context = new Context()
  await context.plugin(Store)
  await context.plugin(Format)
  await context.plugin(Jsonl, { root, compression })
  await context.plugin(Persisted)
  await context.plugin(Projections)
  await context.plugin(Storage)
  await context.plugin(StorageJson, { root: join(root, 'storages') })
  await context.plugin(StorageDomain, { backend: 'json' })
  await context.plugin(ProjectionCache, { writeEveryEvents: 200, writeIntervalMs: 5000 })
  await context.plugin(Query)
  await context.plugin(Prompt, {})
  await context.plugin(Tools, {})
  context.tools.setRoot(new NativeToolRegistry())
  await context.plugin(Agents)
  await context.plugin(SessionTitles, { fallbackMaxWords: 8, fallbackMaxBytes: 64, maxTitleBytes: 256 })
  await context.plugin(Llm)
  await context.plugin(Loop, {})
  sessionList = new ApiSessionList(context)
  return context
}

async function reopen() {
  await ctx.fiber.dispose()
  ctx = await open()
}

async function publish(id, meta, seed, inheritedEventCount) {
  const live = ctx.sessions.prepare(id, { meta, seed, inheritedEventCount })
  const handle = await ctx.sessionPersistence.create(live.header, { inheritedEventCount: live.inheritedEventCount })
  let detach
  try {
    await handle.append(live.snapshotEvents())
    detach = ctx.sessions.enter(live)
    ctx.sessions.announce(live)
    return { live, detach, handle }
  } catch (error) {
    detach?.()
    await handle.close()
    throw error
  }
}

function appendStory(live) {
  const turn = 1, step = 1
  live.append('turn/start', { turn })
  live.append('step/start', { turn, step })
  live.append('assistant/message', {
    turn, step, stream: [],
    message: { id: 'programmatic', role: 'assistant', content: [{ type: 'text', text: 'fixture' }], source },
  }, { surfaceOp: 'append' })
  live.append('step/end', { turn, step })
  live.append('turn/end', { turn, reason: { kind: 'completed' } })
}

async function assertStored(id, inspect) {
  const handle = await ctx.sessionPersistence.open(id, 'read')
  try {
    inspect(await handle.read(), handle)
  } finally {
    await handle.close()
  }
}

try {
  ctx = await open()
  // Distinct saved titles in the same workspace must already be present in the first list.
  const titled = [['cold-title-a', 'First saved title'], ['cold-title-b', 'Second saved title']]
  for (const [id, title] of titled) {
    const { live, detach, handle } = await publish(id, { cwd })
    ctx.sessionTitle.rename(live, title)
    await ctx.sessionProjectionCache.write(live)
    assert.equal(sessionList.summaryFor(live).projections?.values.title, title)
    detach()
    await handle.close()
  }
  await reopen()
  const coldRows = await sessionList.list()
  for (const [id, title] of titled) {
    const row = coldRows.find(row => row.sessionId === id)
    assert.equal(row?.projections?.kind, 'cached')
    assert.equal(row.projections.values.title, title)
    assert.equal(row.agentAvailable, false)
    assert.equal(ctx.sessions.get(id), undefined)
  }

  const { live, detach, handle } = await publish(sourceId, { cwd })
  assert.equal(await ctx.sessions.flush(ctx.sessions.create('ephemeral')), false)
  appendStory(live)
  live.append('model/selection', { provider: 'fixture', model: 'late-selection' })
  assert.equal(await ctx.sessions.flush(live), true)
  const original = structuredClone(live.snapshotEvents())
  const sourceFile = generationLogPath(root, cwd, sourceId, live.header.version, compression)
  const originalBytes = await readFile(sourceFile)
  await assertStored(sourceId, ({ events }) => assert.deepEqual(events, original))
  const cut = SessionSeq(original.length - 1)
  {
    using hot = await ctx.sessionQuery.observeSession(sourceId)
    assert.equal(hot.source, 'live')
    assert.deepEqual(hot.events, original)
    const liveFork = await hot.data.fork('live-data-fork', { at: cut })
    await liveFork.close()
  }
  detach()
  await handle.close()

  // Fresh services and a new tracker read only from the JSONL artifact.
  await reopen()
  let forkEvents
  {
    using cold = await ctx.sessionQuery.observeSession(sourceId)
    assert.equal(cold.source, 'prepared')
    assert.deepEqual(cold.events, original)
    assert.deepEqual(cold.events.find(event => event.type === 'assistant/message').data.message.source, source)
    const fork = await cold.data.fork('data-fork', { at: cut, meta: { parentSession: sourceId } })
    forkEvents = fork.snapshotEvents()
    assert.equal(fork.inheritedEventCount, original.length)
    assert.deepEqual(forkEvents.slice(0, original.length), original)
    assert.equal(SessionLogOffset(original.length), cold.persistedEventCount)
    await fork.close()
  }

  await reopen()
  await assertStored('live-data-fork', ({ events }, child) => {
    assert.equal(child.header.parentSession, sourceId)
    assert.equal(child.inheritedEventCount, original.length)
    assert.deepEqual(events, forkEvents)
  })
  await assertStored('data-fork', ({ events }, child) => {
    assert.equal(child.header.parentSession, sourceId)
    assert.equal(child.inheritedEventCount, original.length)
    assert.deepEqual(events, forkEvents)
  })
  await assertStored(sourceId, ({ events }) => assert.deepEqual(events, original))
  assert.deepEqual(await readFile(sourceFile), originalBytes)

  // A malformed first batch is rejected after write ownership is acquired.
  // The failed create releases that ownership and the same ID can be retried.
  const retryId = 'data-fork-after-failure'
  const retryHeader = { ...(await ctx.sessionPersistence.stat('data-fork')).header, id: retryId }
  const retryOptions = { inheritedEventCount: original.length, parentSource: {
    sessionId: sourceId, endSeq: original.length, events: forkEvents,
  } }
  await assert.rejects(ctx.sessionPersistence.create(retryHeader, {
    ...retryOptions,
    parentSource: {
      ...retryOptions.parentSource,
      events: forkEvents.map(event => ({ ...event, seq: event.seq + 1 })),
    },
  }), /seq|contiguous/i)
  assert.equal(await ctx.sessionPersistence.stat(retryId), undefined)
  const retried = await ctx.sessionPersistence.create(retryHeader, retryOptions)
  await retried.close()
  await assertStored(retryId, ({ events }) => assert.deepEqual(events, forkEvents))

  // Read-time repairs leave a crashed writer's log untouched. A write reopen
  // appends the repair once, preserving the programmatic source and all seqs.
  const interrupted = await publish('interrupted', { cwd })
  appendStory(interrupted.live)
  interrupted.live.append('turn/start', { turn: 2 })
  interrupted.live.append('step/start', { turn: 2, step: 1 })
  assert.equal(await ctx.sessions.flush(interrupted.live), true)
  const interruptedPrefix = interrupted.live.snapshotEvents()
  interrupted.detach()
  await interrupted.handle.close()
  const preview = await ctx.sessionData.open('interrupted', { mode: 'read' })
  const repaired = preview.snapshotEvents()
  assert.deepEqual(repaired.slice(0, interruptedPrefix.length), interruptedPrefix)
  assert.deepEqual(repaired.slice(interruptedPrefix.length).map(event => event.type), ['step/end', 'turn/end'])
  await assertStored('interrupted', ({ events }) => assert.deepEqual(events, interruptedPrefix))
  for (let attempt = 0; attempt < 2; attempt++) {
    const resumed = await ctx.sessionData.open('interrupted', { mode: 'write' })
    assert.deepEqual(resumed.snapshotEvents(), repaired)
    await resumed.close()
    await assertStored('interrupted', ({ events }) => assert.deepEqual(events, repaired))
  }

  if (compression === 'none') {
    const { releasedV3SessionFormatCodec: legacy } = await import('@deepseek-ai/dsh-session-format-v2-to-v3')
    const legacyId = 'legacy-v3'
    const header = { ...live.header, id: legacyId, version: 3, delegationDepth: 0 }
    const legacyPath = generationLogPath(root, cwd, legacyId, 3, compression)
    const legacyEvents = [{ type: 'model/selection', time: 1, seq: 0,
      data: { provider: 'fixture', model: 'legacy' } }]
    const bytes = [legacy.encodeHeader(header, 0), ...legacyEvents.map(event => legacy.encodeEvent(event))]
      .map(row => JSON.stringify(row) + '\n').join('')
    await mkdir(dirname(legacyPath), { recursive: true })
    await writeFile(legacyPath, bytes)
    using legacyRead = await ctx.sessionQuery.observeSession(legacyId)
    assert.equal(legacyRead.source, 'prepared')
    assert.equal(legacyRead.header.version, 4)
    assert.deepEqual(legacyRead.events, legacyEvents)
    assert.equal(await readFile(legacyPath, 'utf8'), bytes)
    await assert.rejects(readFile(generationLogPath(root, cwd, legacyId, 4, compression)), { code: 'ENOENT' })
  }

  // Use the production controller entry points, AgentLoop and persistence.
  // The composition supplies empty options and starts no generation.
  const active = new Map()
  async function closeSession(id) {
    const own = active.get(id)
    if (own) {
      await own.dispose()
      active.delete(id)
    }
  }
  const catalog = createConversationCatalog({ read: () => undefined, write: async () => {} })
  let admitStarted = false
  const purge = createArchivedConversationPurge({
    catalog,
    admit: async () => { admitStarted = true; return { sessionIds: [] } },
    closeSession,
    purgeNative: id => ctx.sessionPersistence.purgeArchivedConversation(id),
    purgeRoleplay: async () => {},
    releaseArchive: async () => {},
  })
  const controllerCtx = {
    get: () => purge,
    get sessionQuery() { return ctx.sessionQuery },
    workspaceRegistry: { list: () => [] },
    agents: {
      async create(options) {
        const own = await ctx.agents.create(options)
        active.set(options.sessionId, own)
        return own
      },
    },
  }
  const agents = Object.assign(Object.create(ApiSessionAgentController.prototype), {
    ctx: controllerCtx,
    composeAgent: async () => ({}),
    agentOptions: () => ({}),
    presetForObservation: () => undefined,
    retainOwnedHandle: handle => handle.agent,
    resolveObservedAgent: async observation => {
      assert.equal(observation.header.parentSession, sourceId)
      assert.equal(observation.source, 'prepared')
      return { agent: { session: { id: observation.header.id } } }
    },
  })
  const controller = {
    agents,
    commands: new SessionCommandController(controllerCtx, agents, cwd),
  }
  const forkOrdinary = SessionController.prototype.fork.bind(controller)
  const forkPrepared = SessionController.prototype.forkPrepared.bind(controller)
  const forkBeforeFirst = SessionController.prototype.forkBeforeFirstPrepared.bind(controller)
  try {
    const completedCut = original.findLast(event => event.type === 'turn/end').seq
    const ordinary = await forkOrdinary({ sessionId: sourceId, atSeq: completedCut })
    await assertStored(ordinary.sessionId, ({ events }, child) => {
      assert.equal(child.header.parentSession, sourceId)
      assert.equal(child.inheritedEventCount, original.length - 1)
      assert.deepEqual(events.slice(0, child.inheritedEventCount), original.slice(0, -1))
      assert.equal(events.at(-1).type, 'session/end-seed')
    })
    let refused
    await assert.rejects(forkPrepared({ sessionId: sourceId }, async reservation => {
      refused = reservation.childSessionId
      throw Error('reservation refused')
    }), /reservation refused/)
    assert.equal(await ctx.sessionPersistence.stat(refused), undefined)

    let reservation
    const zero = await forkBeforeFirst({ sessionId: sourceId }, async draft => { reservation = draft })
    await assertStored(zero.sessionId, ({ events }, child) => {
      assert.equal(child.header.parentSession, sourceId)
      assert.equal(child.inheritedEventCount, 0)
      assert.deepEqual(events.map(event => [event.seq, event.type]), [[0, 'session/end-seed']])
    })
    assert.deepEqual(await readFile(sourceFile), originalBytes)
    // Verify the before-first retry resolves the existing child from disk.
    for (const id of active.keys()) await closeSession(id)
    await reopen()
    const retry = await forkBeforeFirst({ sessionId: sourceId, resume: reservation }, async draft => {
      assert.deepEqual(draft, reservation)
    })
    assert.deepEqual(retry, zero)

    const entered = Promise.withResolvers()
    const release = Promise.withResolvers()
    const prepared = forkPrepared({ sessionId: sourceId, atSeq: completedCut }, async draft => {
      entered.resolve(draft)
      await release.promise
    })
    const child = await entered.promise
    assert.equal(child.seedLength, original.length)
    const removing = purge.purge(sourceId)
    try {
      assert.throws(() => forkOrdinary({ sessionId: sourceId }), /permanently deleted/)
      assert.throws(() => forkBeforeFirst({ sessionId: sourceId }, async () => {}), /permanently deleted/)
      await assertStored(sourceId, ({ events }) => assert.deepEqual(events, original))
      assert.equal(admitStarted, false)
      assert.equal(await ctx.sessionPersistence.stat(child.childSessionId), undefined)
    } finally {
      release.resolve()
      await Promise.all([prepared, removing])
    }
    assert.equal(admitStarted, true)
    assert.equal(await ctx.sessionPersistence.stat(sourceId), undefined)
    await assertStored(child.childSessionId, ({ events }) => assert.deepEqual(events, forkEvents))
    for (const id of active.keys()) await closeSession(id)
    await reopen()
    for (const [id, count] of [
      [ordinary.sessionId, original.length - 1], [child.childSessionId, original.length], [zero.sessionId, 0],
    ]) {
      using observed = await ctx.sessionQuery.observeSession(id)
      assert.equal(observed.source, 'prepared')
      assert.equal(observed.header.parentSession, sourceId)
      assert.equal(observed.header.isSeeded, true)
      assert.equal(observed.inheritedEventCount, count)
      assert.deepEqual(observed.events.slice(0, count), original.slice(0, count))
      assert.deepEqual(observed.events.slice(count).map(event => [event.seq, event.type]), [[count, 'session/end-seed']])
    }
  } finally {
    for (const id of active.keys()) await closeSession(id)
  }
} finally {
  try {
    await ctx?.fiber.dispose()
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}
console.log(`Session storage, cold reopen, and branch/purge integration passed (${compression})`)
