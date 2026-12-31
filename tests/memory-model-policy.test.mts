import assert from 'node:assert/strict'
import type {CoreContext} from '../src/core/roleplay-core-types.ts'
import {openNativeTestPackages} from './plugin-owned-packages-fixture.mts'
import {installSchemaTestDependencies} from './mvu-schema-test-dependencies-fixture.mts'

await using dependencies = new AsyncDisposableStack()
dependencies.defer(installSchemaTestDependencies())
const native = await openNativeTestPackages(['session-format','session','session-data-persisted','llm','agent-loop','typescript-runtime'])
dependencies.defer(native.close)
const {apply:applyCore} = await import('../lib/core/roleplay-core.js')
const {apply:applyMemory,memoryNotesCadence} = await import('../lib/memory/roleplay-memory-engine.js')
const {Context} = await native.load('@deepseek-ai/cordis')
const {SessionId,default:Sessions} = await native.load('dsh-nexttavern-native-session')
const host = new Context()
dependencies.defer(() => host.fiber.dispose())
await host.plugin(Sessions)
await host.plugin((await native.load('dsh-nexttavern-session-data-persisted')).default)
await host.plugin(await native.load('dsh-nexttavern-session-format'))
await host.plugin((await native.load('@deepseek-ai/dsh-session-projection')).default)
await host.plugin((await native.load('@deepseek-ai/dsh-session-query')).SessionQueryEngine)

class Table extends Map<string,any> {
  async put(key:string, value:unknown) { this.set(key, structuredClone(value)) }
  async update(key:string, fn:(previous:any) => unknown) {
    const value = fn(structuredClone(this.get(key)))
    await this.put(key, value)
    return value
  }
}

const tables = new Map<string,Table>()
const table = (name:string) => {
  if (!tables.has(name)) tables.set(name, new Table())
  return tables.get(name)!
}
type Route = {path:string;fetch(request:Request):Promise<Response>}
type ForkPreparation = Parameters<CoreContext['sessionController']['registerOrdinaryForkPreparation']>[0]
type ChildOptions = {provider:string;model:string;reasoningEffort:string;maxTokens?:number;tavernTaskId:string}
const routes = new Map<string,Route>(), services = new Map<string,any>()
const forkPreparations = new Set<ForkPreparation>()
const session = host.sessions.create(SessionId('memory-policy-fixture'), {meta:{agentPreset:'roleplay'}})
const text = (value:string) => [{ type: 'text', text: value }]
const agent = { session, status: 'idle', options: { provider: 'fixture', model: 'main', reasoningEffort: 'high', maxTokens: 16384 }, steer() {} }
const starts: ChildOptions[] = []
let rejectChild = false
let latestFact: {evidenceSeq:number;summary:string;status:'established'}
const summary = [
  '## 1. 用户锁定的剧情事实\n无', '## 2. 主角与用户边界\n无', '## 3. 角色簿\n无', '## 4. 关系图\n无',
  '## 5. 世界规则\n无', '## 6. 时间线与剧情账本\n已记录 (seq:2)', '## 7. 当前场景快照\n无', '## 8. 核心矛盾、伏笔、未解决问题\n无',
].join('\n')
const ctx = {
  storageDomain: { async open() { return { table, close() {} } } },
  sessions: host.sessions, sessionQuery: host.sessionQuery, nexttavernMessageEdits: host.nexttavernMessageEdits,
  nexttavernMvuPlayerMarkers: host.nexttavernMvuPlayerMarkers,
  nexttavernMvuSchemaMarkers: host.nexttavernMvuSchemaMarkers,
  nexttavernAuthorChatRootMarkers: host.nexttavernAuthorChatRootMarkers,
  nexttavernAuthorInjectionCleanupMarkers: host.nexttavernAuthorInjectionCleanupMarkers,
  nexttavernAuthorInjectionDeclarationMarkers: host.nexttavernAuthorInjectionDeclarationMarkers,
  sessionController: {
    async resolveAgent(id:string) { return id === session.id ? { agent } : null },
    registerOrdinaryForkPreparation(prepare:ForkPreparation) {
      forkPreparations.add(prepare)
      return () => { forkPreparations.delete(prepare) }
    },
  },
  llm: {
    listProviders: () => [{ id: 'fixture' }],
    async listModels() { return [{ id: 'main', name: 'Main' }, { id: 'global-memory', name: 'Global' }, { id: 'session-memory', name: 'Session' }] },
    async resolveModelInfo(provider:string, id:string) {
      return { provider, id, reasoning: { efforts: [{ id: 'low' }, { id: 'high' }], defaultEffort: 'high' } }
    },
  },
  subagents: { async start(_kind:string, request:{agentOptions:ChildOptions}) {
    starts.push(structuredClone(request.agentOptions))
    if (rejectChild) throw Object.assign(new Error('provider busy'), {code:'OVERLOADED'})
    const reply = services.get('roleplay').memoryHead(session.id)?.directorNotes
      ? {deltas:[latestFact], conflicts:[]}
      : {text:summary, deltas:[], conflicts:[]}
    return { id: `memory-child-${starts.length}`, result: Promise.resolve({ stopReason: 'completed', output: text(JSON.stringify(reply)) }),
      async dispose() {} }
  } },
  tokenMeter: { measure() { return { nodes: [], surfaceTokens: 0, totalTokens: 0 } }, estimateMessage() { return 1 } },
  agentDefaultModel: { currentSelection: () => agent.options },
  systemPrompt: { variable() { return () => {} }, section() { return () => {} } },
  tools: { guard() { return () => {} }, register() { return () => {} } },
  commands: { register() { return () => {} } },
  connection: { fetch: { register(route:Route) { routes.set(route.path, route); return () => {routes.delete(route.path)} } } },
  fs: {}, logger: { info() {}, warn(message:string) { console.warn(message) } },
  effect(fn:()=>void|(()=>void)) { const dispose = fn(); if (typeof dispose === 'function') dependencies.defer(dispose) },
  on: host.on.bind(host),
  inject(names:string[], fn:(ctx:{commands:unknown})=>void) { if (names.includes('commands')) fn({ commands: this.commands }) },
  provide(name:string, value:unknown) { services.set(name, value) }, get(name:string) { return services.get(name) },
}

await applyCore(ctx, { workerProvider: 'wrong-core', workerModel: 'wrong-core-model' })
// Drive the scheduler explicitly after each policy save, independently of
// the timer normally armed by the end-of-turn notification.
const memoryConfig = { workerProvider: 'wrong-memory', workerModel: 'wrong-memory-model', autoNotesEveryTurns: 1 }
const notifications = new Context()
dependencies.defer(() => notifications.fiber.dispose())
await applyMemory({...ctx, on: notifications.on.bind(notifications)}, memoryConfig)

const save = async (scope:'global'|'session', settings:unknown) => {
  const response = await routes.get('/api/roleplay/models')!.fetch(new Request('https://fixture.test/api/roleplay/models', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sessionId: session.id, scope, settings }),
  }))
  assert.equal(response.status, 200, await response.text())
}
const notes = () => services.get('roleplay').memoryHead(session.id)?.directorNotes
const runBackground = async () => {
  const before = starts.length
  const cadence = memoryNotesCadence(session, services.get('roleplay').memoryHead(session.id), 1)
  const result = await services.get('compaction').organizeIfNeeded(agent)
  assert.equal(starts.length, before + 1, `real background notes path must dispatch one native child: ${JSON.stringify(cadence)}`)
  assert.equal(result?.changed, true, 'the selected child must publish its director notes')
  assert.equal(notes().throughSeq, latestFact.evidenceSeq)
  return starts.at(-1)!
}
const appendCompletedTurn = (turn:number) => {
  session.append('turn/start', { turn })
  session.append('user/message', { id: `user-${turn}`, role: 'user', source: { kind: 'user' }, content: text(`推进 ${turn}`) }, { surfaceOp: 'append' })
  const assistant = session.append('assistant/message', { turn, message: { id: `assistant-${turn}`, role: 'assistant',
    source:{kind:'model',provider:'fixture',model:'main'}, content: text(`结果 ${turn}`) } }, { surfaceOp: 'append' })
  latestFact = {evidenceSeq:assistant.seq, summary:`结果 ${turn}`, status:'established'}
  session.append('turn/end', { turn, reason: { kind: 'completed' } })
}

for (let turn = 1; turn <= 4; turn++) appendCompletedTurn(turn)
await save('global', { allMain: false, routes: { memory: { provider: 'fixture', model: 'global-memory', reasoningEffort: 'low' } } })
const first = await runBackground()
assert.ok(first.tavernTaskId)
assert.deepEqual(first, { provider: 'fixture', model: 'global-memory', reasoningEffort: 'low', maxTokens: undefined, tavernTaskId: first.tavernTaskId })

appendCompletedTurn(5)
await save('session', { allMain: false, routes: { memory: { provider: 'fixture', model: 'session-memory', reasoningEffort: 'low' } } })
assert.equal((await runBackground()).model, 'session-memory', 'session policy overrides global policy')

appendCompletedTurn(6)
await save('session', null)
assert.equal((await runBackground()).model, 'global-memory', 'clearing session policy restores global memory route')

appendCompletedTurn(7)
await save('global', { allMain: true, routes: { memory: { provider: 'fixture', model: 'wrong-saved-route', reasoningEffort: 'low' } } })
const allMain = await runBackground()
assert.equal(allMain.model, 'main', 'allMain ignores stale memory routes for actual background child')
assert.equal(allMain.reasoningEffort, 'high', 'allMain preserves the current main reasoning effort')

appendCompletedTurn(8)
const beforeFailure = starts.length
const lastPublished = notes().generationId
rejectChild = true
await services.get('compaction').organizeIfNeeded(agent)
const failedStarts=starts.length
assert.equal(failedStarts,beforeFailure+1)
const failedJob=table('branch').get(`tavern_job__${starts.at(-1)!.tavernTaskId}`)
assert.equal(failedJob.status,'failed')
assert.equal(failedJob.background,true)
const failedGeneration=failedJob.generation
assert.ok(failedGeneration)
const realNow=Date.now
try {
  Date.now=()=>realNow()+24*60*60*1000
  await services.get('compaction').organizeIfNeeded(agent)
  assert.equal(starts.length,failedStarts,'same frozen failed notes must not automatically create another paid call after backoff')
  assert.equal(table('branch').get(`tavern_job__${failedJob.id}`).generation,failedGeneration,'failed attempt evidence is retained')
  assert.equal(notes().generationId,lastPublished,'failure keeps the last verified notes')
  rejectChild=false
  appendCompletedTurn(9)
  Date.now=()=>realNow()+48*60*60*1000
  const recovered = await runBackground()
  assert.equal(recovered.model, 'main')
  assert.notEqual(recovered.tavernTaskId, failedJob.id)
} finally {Date.now=realNow}

const jobs = [...table('branch').values()].filter(value => value?.kind === 'memory' && value?.background)
assert.equal(jobs.length, starts.length)
assert.ok(jobs.every(job => job.execution === 'spawn'), 'background memory remains the native-spawn execution exception')
assert.ok(jobs.every(job => job.actualRoute.model !== 'wrong-memory-model' && job.actualRoute.model !== 'wrong-core-model'))
console.log('memory-model-policy=ok (real background notes honor global/session/allMain policy routes)')
