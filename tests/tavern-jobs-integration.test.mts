import assert from 'node:assert/strict'
import {mkdtempSync,unlinkSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {deflateSync} from 'node:zlib'
import {join} from 'node:path'
import {createTestDirectory,cleanupTestDirectory} from '../lib/operations/test-temp.mjs'
import {openNativeTestPackages} from './plugin-owned-packages-fixture.mts'
import {installSchemaTestDependencies} from './mvu-schema-test-dependencies-fixture.mts'

const packages=await openNativeTestPackages(['session-format','session','llm','agent-loop','typescript-runtime'])
await using resources=new AsyncDisposableStack()
resources.defer(packages.close)
const format=await packages.load('dsh-nexttavern-session-format')
const {Session,SessionId}=await packages.load('dsh-nexttavern-native-session')
resources.defer(installSchemaTestDependencies())
const {apply}=await import('../lib/core/roleplay-core.js')
const {createTavernLibrary}=await import('../lib/core/tavern-library.js')
const {pngCrc,decodeTavernCard,inspectTavernCardSource}=await import('../lib/core/tavern-card.js')

class Table extends Map<string,any> {
  notify:(change:object)=>void
  failPut?:((key:string,value:unknown)=>boolean)|null
  holdPut?:(key:string,value:unknown)=>Promise<void>
  loseReply?:(key:string,value:any)=>boolean
  constructor(notify:(change:object)=>void) {
    super()
    this.notify=notify
  }
  override set(key:string,value:any) {
    super.set(key,value)
    this.notify({key,operation:'put',value})
    return this
  }
  override delete(key:string) {
    const removed=super.delete(key)
    if(removed)this.notify({key,operation:'deleted'})
    return removed
  }
  async put(key, value) {
    if(this.failPut?.(key,value)){this.failPut=null;throw new Error('injected table write failure')}
    if(this.holdPut)await this.holdPut(key,value)
    this.set(key, structuredClone(value))
    if (this.loseReply?.(key,value)) {
      this.loseReply=undefined
      throw new Error('commit succeeded but its reply was lost')
    }
  }
  async update(key, update) { const value = update(structuredClone(this.get(key))); await this.put(key, value); return value }
}

const workspace = createTestDirectory('dsh-tavern-jobs-')
try {
  await using effects=new AsyncDisposableStack()
  const tables = new Map(), hooks = new Map(), tools = new Map(), routes = new Map(), services = new Map()
  const table = (name:string) => {
    if (!tables.has(name)) tables.set(name,new Table(change=>{
      for(const f of hooks.get('domain/changed')??[])f({domain:'roleplay',table:name,...change})
    }))
    return tables.get(name)
  }
  const story = Object.freeze([
    { seq: 11, role: 'user', text: '我把三只蓝瓶放到温室门前。' },
    { seq: 12, role: 'assistant', text: '“等月落再开门。”阿明递来七枚银叶。' },
    { seq: 13, role: 'user', text: '我等到铜灯熄灭。' },
    { seq: 14, role: 'assistant', text: '温室铜钥匙终于转动，雨水渗进靴子。' },
  ].map(row=>Object.freeze(row)))
  let selectedStory=story
  const text = value => [{ type: 'text', text: value }]
  const sid=SessionId('jobs-integration')
  const session=Session.create(sid,undefined,{...Session.create(sid).header,agentPreset:'roleplay',cwd:workspace})
  const liveSessions=new Map<string,typeof session>([[session.id,session]])
  // This is deliberately visible in the raw session but absent from compaction
  // evidence: export must use the selected, compacted story only.
  session.append('user/message', { id: 'management', role: 'user',
    source: { kind: 'roleplay-tasks', form: 'phase', stage: 'management' },
    content: text('不要把这条管理指令写进小说。') }, { surfaceOp: 'append' })
  const inbox = []
  const agent = { session, status: 'idle', options: { provider: 'fixture', model: 'main', reasoningEffort: 'high' }, steer: message => inbox.push(message) }
  let spawns = 0, direct = 0
  const ctx = {
    storageDomain: { async open() { return { table, close() {} } } },
    sessions: {
      get:(id:string)=>liveSessions.get(id)??null,
      messageProjections:[] as unknown[],
      registerMessageProjection(projection:unknown){this.messageProjections.push(projection)},
    },
    sessionQuery:{async observeSession(id:string){
      const observed=liveSessions.get(id)
      assert.ok(observed)
      return {source:'live',header:observed.header,cursor:observed.seq-1,inheritedEventCount:observed.inheritedEventCount,
        events:observed.snapshotEvents(),[Symbol.dispose](){}}
    }},
    sessionController: {
      registerOrdinaryForkPreparation(){return ()=>{}},
      async resolveAgent(id:string){return id===session.id?{agent}:{error:'not found'}}
    },
    llm: { async *stream() { direct++; throw new Error('direct stream is forbidden') }, listProviders: () => [], async listModels() { return [] } },
    subagents: { async start() { spawns++; throw new Error('all-main must not spawn') } }, tokenMeter: { measure() { return { nodes: [] } } },
    agentDefaultModel: { currentSelection: () => agent.options }, systemPrompt: { variable: () => () => {}, section: () => () => {} },
    tools: { register(tool) { tools.set(tool.name, tool); return () => {} } }, commands: { register() { return () => {} } },
    connection: { fetch: { register(route) { routes.set(route.path, route); return () => {} } } }, fs: {}, logger: { info() {}, warn() {} },
    effect(fn) {
      const dispose = fn()
      if (typeof dispose === 'function') effects.defer(dispose)
    },
    on(name, fn) { if (!hooks.has(name)) hooks.set(name, []); hooks.get(name).push(fn); return () => {} },
    provide(name, value) { services.set(name, value); this[name]=value },
    get(name:string) {
      return name==='compaction'?{
        storyEvidenceSnapshot:(target:unknown)=>target===session?selectedStory:[],
        storyEvidenceAt:(target:unknown,seqs:number[])=>target===session?selectedStory.filter(row=>seqs.includes(row.seq)):[],
      }:services.get(name)
    },
  }
  format.apply(ctx)
  await apply(ctx, {})
  const request = async (method, path, body) => {
    const init=body===undefined?{method}:{method,headers:{'content-type':'application/json'},body:JSON.stringify(body)}
    const response=await routes.get(path.split('?')[0]).fetch(new Request(`https://fixture.test${path}`,init))
    return { response, body: await response.json() }
  }
  const signal = new AbortController().signal
  for(const path of ['jobs','resources','resource','download']) {
    assert.equal((await request('GET',`/api/roleplay/${path}?sessionId=missing`)).response.status,404)
  }
  assert.equal((await request('POST','/api/roleplay/jobs',{sessionId:'missing',kind:'novel-export'})).response.status,404)
  for(const body of [{action:'invalid'},{kind:'invalid'},{action:'retry'},{action:'cancel'}]) {
    assert.equal((await request('POST','/api/roleplay/jobs',{sessionId:session.id,...body})).response.status,400)
  }
  const resolveAgent=ctx.sessionController.resolveAgent
  ctx.sessionController.resolveAgent=async()=>({})
  assert.equal((await request('POST','/api/roleplay/jobs',{sessionId:session.id,kind:'novel-export'})).response.status,409)
  ctx.sessionController.resolveAgent=resolveAgent
  // Telemetry routes are backed by real native stream attempts and validated
  // session ownership, independent of export workflow completion.
  const usageRequest={sessionId:session.id,provider:'fixture',model:'main'}
  const usageStream=hooks.get('llm/stream')[0](usageRequest,async function*(){
    yield {type:'usage',usage:{inputTokens:12,outputTokens:3,cacheReadTokens:8,cacheWriteTokens:0}}
    yield {type:'finish',reason:{kind:'stop'}}
  })
  for await(const _chunk of usageStream) { /* Consume the complete attempt. */ }
  const measured=await request('GET',`/api/roleplay/usage?sessionId=${session.id}&scope=all&from=0&to=${Date.now()+1}`)
  assert.equal(measured.body.totals.calls,1)
  assert.equal(measured.body.totals.cost,null)
  const priced=await request('POST','/api/roleplay/prices',{sessionId:session.id,expectedRevision:0,
    settings:{currency:'USD',rates:[{provider:'fixture',model:'main',input:1,output:2,cacheRead:.1}]}})
  assert.equal(priced.body.prices.revision,1)
  const missingRevision=await request('POST','/api/roleplay/prices',{sessionId:session.id,settings:{currency:'USD',rates:[]}})
  assert.equal(missingRevision.response.status,409,'price updates require an explicit revision')
  const fxNow=Date.now()
  await table('branch').put('tavern_exchange_rates',{schemaVersion:1,rates:{USD:1,CNY:7},rateAt:fxNow,fetchedAt:fxNow,nextUpdateAt:fxNow+86400000})
  await table('branch').put('tavern_price_catalog',{schemaVersion:1,source:'fixture',currency:'USD',unit:'per-million-tokens',fetchedAt:fxNow,entries:[
    {key:'fixture/selected',name:'Selected old',provider:'fixture',model:'selected',providerName:'Fixture',releaseDate:null,
      rates:{input:1,output:1,cacheRead:null,cacheWrite:null},tiers:[],unsupportedTiers:false},
    {key:'fixture/match-one',name:'Matching entry one',provider:'fixture',model:'match-one',providerName:'Fixture',releaseDate:null,
      rates:{input:2,output:2,cacheRead:null,cacheWrite:null},tiers:[],unsupportedTiers:false},
    {key:'fixture/selected',name:'Selected new',provider:'fixture',model:'selected',providerName:'Fixture',releaseDate:null,
      rates:{input:3,output:3,cacheRead:null,cacheWrite:null},tiers:[],unsupportedTiers:false},
    {key:'fixture/match-two',name:'Matching entry two',provider:'fixture',model:'match-two',providerName:'Fixture',releaseDate:null,
      rates:{input:4,output:4,cacheRead:null,cacheWrite:null},tiers:[],unsupportedTiers:false},
  ]})
  const catalog=await request('GET',
    `/api/roleplay/price-catalog?sessionId=${session.id}&q=matching&keys=${encodeURIComponent(JSON.stringify(['fixture/selected']))}`)
  assert.deepEqual(catalog.body.entries.map(entry=>[entry.key,entry.name]),[
    ['fixture/selected','Selected new'],['fixture/match-one','Matching entry one'],['fixture/match-two','Matching entry two'],
  ],'selected entries precede matches while duplicate keys retain their first position and last value')
  const invalidCatalogKeys=[
    '{}',
    JSON.stringify(Array.from({length:501},(_,i)=>`fixture/${i}`)),
    JSON.stringify(['fixture/ok',7]),
    JSON.stringify(['x'.repeat(801)]),
  ]
  for(const keys of invalidCatalogKeys){
    const invalid=await request('GET',`/api/roleplay/price-catalog?sessionId=${session.id}&keys=${encodeURIComponent(keys)}`)
    assert.equal(invalid.response.status,400,'invalid price-catalog key selection is rejected')
  }
  const savedCatalog=table('branch').get('tavern_price_catalog')
  await table('branch').put('tavern_price_catalog',{...savedCatalog,
    entries:Array.from({length:105},(_,i)=>({...savedCatalog.entries[0],key:`fixture/${i}`,name:`Match ${i}`}))})
  const limited=await request('GET',`/api/roleplay/price-catalog?sessionId=${session.id}&q=match&keys=${encodeURIComponent(JSON.stringify(['fixture/104']))}`)
  assert.deepEqual(limited.body.entries.map(entry=>entry.key),['fixture/104',...Array.from({length:100},(_,i)=>`fixture/${i}`)],
    'selected entries beyond the 100-match limit remain first')
  await table('branch').put('tavern_price_catalog',savedCatalog)
  const usdStats=await request('GET',`/api/roleplay/usage?sessionId=${session.id}&currency=USD&from=0&to=${Date.now()+1}`)
  const cnyStats=await request('GET',`/api/roleplay/usage?sessionId=${session.id}&currency=CNY&from=0&to=${Date.now()+1}`)
  assert.ok(Math.abs(cnyStats.body.totals.cost-usdStats.body.totals.cost*7)<1e-12)
  assert.equal(cnyStats.body.currency,'CNY');assert.equal(cnyStats.body.fx.rate,7)
  const requestRows=await request('GET',`/api/roleplay/usage-requests?sessionId=${session.id}&currency=CNY&from=0&to=${Date.now()+1}&limit=1`)
  assert.equal(requestRows.body.total,1);assert.equal(requestRows.body.rows.length,1)
  assert.equal(requestRows.body.rows[0].provider,'fixture');assert.equal(requestRows.body.rows[0].usage.inputTokens,12)
  assert.equal(requestRows.body.rows[0].cost,cnyStats.body.totals.cost)
  assert.equal((await request('GET','/api/roleplay/usage-requests?sessionId=not-roleplay')).response.status,404)
  assert.equal((await request('GET',`/api/roleplay/prices?sessionId=${session.id}`)).body.prices.currency,'USD',
    'display conversion must not rewrite saved prices')
  assert.equal((await request('GET',`/api/roleplay/usage?sessionId=${session.id}&currency=invalid`)).response.status,400)
  assert.equal((await request('POST','/api/roleplay/exchange-rate',{sessionId:'invalid',action:'sync'})).response.status,404)
  const conflict=await request('POST','/api/roleplay/prices',{sessionId:session.id,expectedRevision:0,settings:{currency:'USD',rates:[]}})
  assert.equal(conflict.response.status,409)
  assert.equal((await request('GET',`/api/roleplay/logs?sessionId=${session.id}&from=0&to=${Date.now()+1}`)).body.rows.length,1)
  assert.equal((await request('GET','/api/roleplay/usage?sessionId=not-a-roleplay-session')).response.status,404)
  const unauthorizedTelemetry=[
    ['GET','/api/roleplay/exchange-rate?sessionId=not-roleplay'],
    ['POST','/api/roleplay/exchange-rate',{sessionId:'not-roleplay',action:'sync'}],
    ['GET','/api/roleplay/price-catalog?sessionId=not-roleplay'],
    ['POST','/api/roleplay/price-catalog',{sessionId:'not-roleplay',action:'sync'}],
    ['GET','/api/roleplay/usage?sessionId=not-roleplay'],
    ['GET','/api/roleplay/usage-requests?sessionId=not-roleplay'],
    ['GET','/api/roleplay/logs?sessionId=not-roleplay'],
    ['GET','/api/roleplay/prices?sessionId=not-roleplay'],
    ['POST','/api/roleplay/prices',{sessionId:'not-roleplay',expectedRevision:0,settings:{currency:'USD',rates:[]}}],
  ]
  for(const [method,path,body] of unauthorizedTelemetry){
    const result=await request(method,path,body)
    assert.equal(result.response.status,404,`unauthorized ${method} telemetry route must return 404`)
  }
  const runPre = async (step:number) => {
    const messages=inbox.splice(0),payload={agent,turn:1,step,messages,signal}
    const enter=async()=>({kind:'enter',messages})
    const run=hooks.get('agent/pre-step').reduceRight((next,handler)=>()=>handler(payload,next),enter)
    return run()
  }
  const task = () => [...table('branch').values()].find(value => value?.kind === 'novel-export' && value.execution === 'inline' && value.status === 'queued')
  const submit = async value => {
    const job = task(); assert.ok(job, 'expected one all-main pending task')
    const material = await tools.get('rp_task_read').execute({ id: job.id }, { agent, signal })
    assert.equal(material.nextOffset, null)
    const input = JSON.parse(material.text)
    await tools.get('rp_task_submit').execute({ id: job.id, generation: job.generation, result: value(input) }, { agent, signal })
    return input
  }

  writeFileSync(join(workspace,'structured-fastpath.json'),JSON.stringify({spec:'chara_card_v3',spec_version:'3.0',
    data:{name:'Local Import',description:'A synthetic card.',extensions:{unknown:{retained:true}}}}))
  const structured = await request('POST','/api/roleplay/jobs',
    {sessionId:session.id,kind:'card-import',sourceFile:'structured-fastpath.json',requestId:'structured-1'})
  assert.equal(structured.response.status,202)
  assert.equal(structured.body.job.execution,'deterministic')
  assert.equal(structured.body.job.status,'completed',structured.body.job.error)
  assert.ok(structured.body.job.resourceId)
  assert.equal(structured.body.job.requestId,'structured-1')
  const beforeReplayInbox=inbox.length
  const sameRequest=await request('POST','/api/roleplay/jobs',
    {sessionId:session.id,kind:'card-import',sourceFile:'structured-fastpath.json',requestId:'structured-1'})
  assert.equal(sameRequest.body.job.id,structured.body.job.id,'replayed POST cannot create another import')
  assert.equal(sameRequest.body.job.resourceId,structured.body.job.resourceId)
  assert.equal(inbox.length,beforeReplayInbox,'completed replay cannot steer the model')
  assert.equal(spawns,0,'structured UI import cannot start a classification worker')
  assert.equal(direct,0,'structured UI import cannot call the model stream')
  writeFileSync(join(workspace,'tool-direct.json'),JSON.stringify({name:'Direct tool card',
    description:'The tool caller uses the programmatic driver.'}))
  const directToolArgs={source_file:'tool-direct.json',request_id:'tool-direct-1'}
  const directTool=await tools.get('rp_card_import_begin').execute(directToolArgs,{agent:{session}})
  assert.equal(directTool.ok,true,directTool.error)
  assert.equal(directTool.job.status,'completed','external tool enters the same deterministic driver')
  const toolReplay=await tools.get('rp_card_import_begin').execute(directToolArgs,{agent:{session}})
  assert.equal(toolReplay.importId,directTool.importId,'tool retry returns one durable import')
  assert.equal(toolReplay.job.id,directTool.job.id)
  assert.equal(spawns,0)
  assert.equal(direct,0,'tool import adds no classification stream')
  const structuredRecord=[...table('branch').values()].find(row=>row?.workflowId===structured.body.job.id&&row?.importId)
  assert.equal(structuredRecord?.schemaVersion,5)
  assert.equal(structuredRecord?.reviewComplete,false)
  assert.equal(structuredRecord?.fieldProof?.schemaVersion,1)
  assert.equal(structuredRecord?.assignmentProof?.kind,'deterministic-suggested')
  const repeated=await request('POST','/api/roleplay/jobs',
    {sessionId:session.id,action:'retry',jobId:structured.body.job.id})
  assert.equal(repeated.body.job.status,'completed','completed structured job remains immutable on retry')
  assert.equal([...table('branch').values()].filter(row=>row?.workflowId===structured.body.job.id&&row?.importId).length,1)
  const importLibrary=createTavernLibrary({workspace,table:table('branch')})
  const uploadedSource=await importLibrary.archive({name:'uploaded.json',type:'application/json',
    bytes:Buffer.from(JSON.stringify({name:'Uploaded',description:'A library-backed card.'})),
    source:{sessionId:session.id}})
  const uploaded=await request('POST','/api/roleplay/jobs',
    {sessionId:session.id,kind:'card-import',resourceId:uploadedSource.id})
  assert.equal(uploaded.response.status,202,JSON.stringify(uploaded.body))
  assert.equal(uploaded.body.job.status,'completed',uploaded.body.job.error)
  assert.equal(uploaded.body.job.execution,'deterministic','library upload uses the same program path')
  writeFileSync(join(workspace,'recoverable.json'),JSON.stringify({name:'Recoverable',description:'One durable source.'}))
  table('cards').failPut=()=>true
  const interrupted=await request('POST','/api/roleplay/jobs',
    {sessionId:session.id,kind:'card-import',sourceFile:'recoverable.json',requestId:'recoverable-1'})
  assert.equal(interrupted.body.job.status,'failed')
  assert.ok(interrupted.body.job.failedAt)
  const failedReplay=await request('POST','/api/roleplay/jobs',
    {sessionId:session.id,kind:'card-import',sourceFile:'recoverable.json',requestId:'recoverable-1'})
  assert.equal(failedReplay.body.job.id,interrupted.body.job.id)
  assert.equal(failedReplay.body.job.status,'failed','failed request requires explicit retry')
  assert.equal(inbox.length,beforeReplayInbox,'failed replay cannot steer the model')
  assert.equal((await request('POST','/api/roleplay/jobs',
    {sessionId:session.id,kind:'card-import',sourceFile:'structured-fastpath.json',requestId:'recoverable-1'}))
    .response.status,400,'one request identity cannot change source')
  const failedRecord=[...table('branch').values()].find(row=>row?.workflowId===interrupted.body.job.id&&row?.importId)
  assert.ok(failedRecord?.importId,'retry must retain the staged import identity')
  const recovered=await request('POST','/api/roleplay/jobs',
    {sessionId:session.id,action:'retry',jobId:interrupted.body.job.id})
  assert.equal(recovered.body.job.id,interrupted.body.job.id)
  assert.equal(recovered.body.job.status,'completed',recovered.body.job.error)
  assert.equal(recovered.body.job.failedAt,null,'successful retry clears the prior failure timestamp')
  assert.equal([...table('branch').values()].filter(row=>row?.workflowId===interrupted.body.job.id&&row?.importId).length,1)
  writeFileSync(join(workspace,'changed-source.json'),'{"name":')
  const invalid=await request('POST','/api/roleplay/jobs',
    {sessionId:session.id,kind:'card-import',sourceFile:'changed-source.json'})
  assert.equal(invalid.body.job.status,'failed')
  writeFileSync(join(workspace,'changed-source.json'),'{"name":"Changed"}')
  const changed=await request('POST','/api/roleplay/jobs',
    {sessionId:session.id,action:'retry',jobId:invalid.body.job.id})
  assert.equal(changed.body.job.id,invalid.body.job.id)
  assert.equal(changed.body.job.status,'failed')
  assert.match(changed.body.job.error,/来源在任务期间改变/)
  writeFileSync(join(workspace,'cancel-running.json'),JSON.stringify({name:'Cancelled',description:'No partial activation.'}))
  let releaseImport,enteredImport
  const heldImport=new Promise(resolve=>{releaseImport=resolve})
  const entered=new Promise(resolve=>{enteredImport=resolve})
  table('branch').holdPut=async(key,value)=>{
    if(key.startsWith(`${session.id}__import-`)&&value?.sourceFile?.endsWith('cancel-running.json')){
      enteredImport()
      await heldImport
    }
  }
  const starting=request('POST','/api/roleplay/jobs',
    {sessionId:session.id,kind:'card-import',sourceFile:'cancel-running.json'})
  await entered
  const pendingCancel=[...table('branch').values()].find(row=>row?.kind==='card-import'
    &&row?.source?.sourceFile?.endsWith('cancel-running.json'))
  assert.ok(pendingCancel)
  const cancelledImport=await request('POST','/api/roleplay/jobs',
    {sessionId:session.id,action:'cancel',jobId:pendingCancel.id})
  assert.equal(cancelledImport.body.job.status,'cancelled')
  table('branch').holdPut=null
  releaseImport()
  await starting
  assert.equal(table('branch').get(`tavern_cardjob__${pendingCancel.id}`).status,'cancelled')
  assert.ok(![...table('cards').values()].some(row=>row?.content?.includes('No partial activation.')))
  assert.equal(spawns,0)
  assert.equal(direct,0)

  // Explicit all-main overrides the legacy worker default and must never call
  // spawn or ctx.llm.stream.
  const model = await request('POST', '/api/roleplay/models', { sessionId: session.id, scope: 'session', settings: { allMain: true, routes: {} } })
  assert.equal(model.body.effective.allMain, true)
  const started = await request('POST', '/api/roleplay/jobs', { sessionId: session.id, kind: 'novel-export', mode:'organized' })
  assert.equal(started.response.status,202,JSON.stringify(started.body))
  assert.equal(started.body.job.execution, 'inline')
  const jobId = started.body.job.id

  await runPre(1)
  const plan = await submit(input => {
    assert.equal(input.kind, undefined)
    assert.match(input.user, /三只蓝瓶/)
    assert.doesNotMatch(input.user, /不要把这条管理指令/)
    const payload = JSON.parse(input.user)
    return { title: '月下温室', chapters: [{ title: '第一章', chunk_ids: payload.chunks.map(chunk => chunk.id) }] }
  })
  assert.match(plan.system, /组织章节/)
  await runPre(2)
  const edit = await submit(input => {
    const payload = JSON.parse(input.user)
    assert.match(input.user, /三只蓝瓶/)
    assert.match(input.user, /雨水渗进靴子/)
    assert.doesNotMatch(input.user, /不要把这条管理指令/)
    return { paragraphs: payload.units.map(unit => ({ source_ids: [unit.id] })) }
  })
  assert.match(edit.system, /小说段落/)
  await runPre(3)
  const listed = await request('GET', `/api/roleplay/jobs?sessionId=${session.id}`)
  const completed = listed.body.jobs.find(job => job.id === jobId)
  assert.equal(listed.body.jobs.filter(job=>job.parentJobId===jobId).length,2,
    'chapter planning and paragraph organization suffice; deterministic coverage adds no model review')
  assert.equal(completed.status, 'completed')
  assert.ok(completed.resourceId)
  const detail = await request('GET', `/api/roleplay/resource?sessionId=${session.id}&resourceId=${completed.resourceId}`)
  assert.match(detail.body.text, /三只蓝瓶/)
  assert.match(detail.body.text, /七枚银叶/)
  assert.match(detail.body.text, /雨水渗进靴子/)
  assert.doesNotMatch(detail.body.text, /不要把这条管理指令/)
  const downloadResource=(id:string,sessionId=session.id)=>routes.get('/api/roleplay/download').fetch(
    new Request(`https://fixture.test/api/roleplay/download?sessionId=${sessionId}&resourceId=${id}`))
  const download=await downloadResource(completed.resourceId)
  assert.match(download.headers.get('content-type'),/text\/markdown/)
  assert.match(download.headers.get('content-disposition'),/filename\*=UTF-8''/)
  assert.equal(download.headers.get('cache-control'),'private, no-store')
  assert.equal(download.headers.get('x-content-type-options'),'nosniff')
  assert.ok(download.headers.get('etag'))
  assert.equal(await download.text(), detail.body.text)
  const resources=await request('GET',`/api/roleplay/resources?sessionId=${session.id}`)
  assert.ok(resources.body.resources.some(r=>r.id===completed.resourceId));assert.ok(Array.isArray(resources.body.pending))
  for(const path of ['resource','download']) {
    assert.equal((await request('GET',`/api/roleplay/${path}?sessionId=${session.id}&resourceId=missing`)).response.status,404)
  }

  // A cancelled generation cannot be resurrected by a late submit; retry gets
  // a fresh generation and retains no late result from the cancelled attempt.
  const again = await request('POST', '/api/roleplay/jobs', { sessionId: session.id, kind: 'novel-export', mode:'organized' })
  assert.notEqual(again.body.job.id, jobId)
  await runPre(5)
  const late = task()
  assert.ok(late)
  await request('POST', '/api/roleplay/jobs', { sessionId: session.id, action: 'cancel', jobId: again.body.job.id })
  await assert.rejects(tools.get('rp_task_submit').execute({ id: late.id, generation: late.generation,
    result: { title: 'late', chapters: [] } }, { agent, signal }), /取消|失效/)
  const cancelled = (await request('GET', `/api/roleplay/jobs?sessionId=${session.id}`)).body.jobs.find(job => job.id === again.body.job.id)
  assert.equal(cancelled.status, 'cancelled')
  await request('POST', '/api/roleplay/jobs', { sessionId: session.id, action: 'retry', jobId: again.body.job.id })
  await runPre(6)
  const retried = task()
  assert.ok(retried)
  assert.notEqual(retried.id, late.id)
  const branch=table('branch'),selection={execution:'inline',main:agent.options,actualRoute:agent.options}
  const card=(id,status='completed',sessionId=session.id)=>({
    schemaVersion:1,id,kind:'card-export',sessionId,generation:'original',status,selection,source:{sourceFile:null,sha256:'fixture'},
    createdAt:1,execution:'inline',actualRoute:agent.options})
  const putCard=record=>branch.set('tavern_cardjob__'+record.id,record)
  const child=(id,parentId,status='completed',createdAt=1)=>({
    schemaVersion:1,id,kind:'status',sessionId:session.id,generation:'child-original',status,source:{workflowId:parentId},
    createdAt,execution:'spawn',main:agent.options,actualRoute:{provider:'fixture',model:id},
    input:{private:'not in public job'}})
  const putChild=record=>branch.set('tavern_job__'+record.id,record)
  putCard(card('finished-card'))
  const beforeCompleted=structuredClone(branch.get('tavern_cardjob__finished-card'))
  for(const action of ['cancel','retry']){
    const result=await request('POST','/api/roleplay/jobs',{sessionId:session.id,action,jobId:'finished-card'})
    assert.equal(result.response.status,200);assert.equal(result.body.job.status,'completed')
    assert.deepEqual(branch.get('tavern_cardjob__finished-card'),beforeCompleted)
  }
  putCard(card('retry-card','failed'))
  putChild(child('old-card-child','retry-card','queued'))
  const documentKey=session.id+'__export-receipt-fixture'
  branch.set(documentKey,{workflowId:'retry-card',workflowGeneration:'original',untouched:true})
  branch.set('foreign__export-receipt-fixture',{workflowId:'retry-card',workflowGeneration:'external'})
  const cancelledCard=await request('POST','/api/roleplay/jobs',{sessionId:session.id,action:'cancel',jobId:'retry-card'})
  assert.equal(cancelledCard.body.job.status,'cancelled')
  const cancelledGeneration=branch.get('tavern_cardjob__retry-card').generation
  assert.notEqual(cancelledGeneration,'original')
  assert.equal(branch.get('tavern_job__old-card-child').status,'cancelled')
  await assert.rejects(tools.get('rp_task_submit').execute({id:'old-card-child',generation:'child-original',result:{}},{agent,signal}),/取消|失效/)
  const resumedCard=await request('POST','/api/roleplay/jobs',{sessionId:session.id,action:'retry',jobId:'retry-card'})
  assert.equal(resumedCard.body.job.status,'queued')
  const resumedGeneration=branch.get('tavern_cardjob__retry-card').generation
  assert.notEqual(resumedGeneration,cancelledGeneration)
  assert.equal(branch.get(documentKey).workflowGeneration,resumedGeneration)
  assert.equal(branch.get(documentKey).untouched,true)
  assert.equal(branch.get('foreign__export-receipt-fixture').workflowGeneration,'external')

  putCard(card('projection'))
  for(const record of [child('older','projection','completed',1),
    child('tie-first','projection','completed',100),child('tie-second','projection','completed',100)])putChild(record)
  putCard(card('foreign-card','completed','foreign'))
  putChild({...child('standalone',undefined),source:{}})
  const entries=branch.entries.bind(branch)
  let scans=0
  branch.entries=()=>{scans++;return entries()}
  const readJobs=()=>request('GET',`/api/roleplay/jobs?sessionId=${session.id}`)
  const projection=await readJobs(),initialScans=scans
  assert.equal(projection.body.jobs.find(j=>j.id==='projection').actualRoute.model,'tie-first')
  assert.equal(projection.body.jobs.find(j=>j.id==='projection').execution,'spawn')
  assert.equal(projection.body.jobs.find(j=>j.id==='tie-first').parentJobId,'projection')
  assert.ok(!projection.body.jobs.some(j=>j.id==='foreign-card'))
  assert.ok(!JSON.stringify(projection.body.jobs).includes('not in public job'))
  const scoped=async query=>{
    const response=await request('GET',`/api/roleplay/jobs?sessionId=${session.id}&${query}`)
    assert.equal(response.response.status,200)
    return response.body.jobs
  }
  const parent=projection.body.jobs.find(job=>job.id==='projection')
  assert.deepEqual(await scoped('cardWorkflowId=projection'),[parent])
  assert.deepEqual(await scoped('cardWorkflowId=foreign-card'),[])
  assert.deepEqual(await scoped('cardWorkflowId=tie-first'),[])
  assert.ok(projection.body.jobs.some(job=>job.id==='standalone'))
  const workflows=await scoped('view=workflows')
  assert.deepEqual(workflows,projection.body.jobs.filter(job=>job.parentJobId||
    ['card-import','card-convert','card-export','novel-export'].includes(job.kind)))
  putChild(child('tie-first','retry-card','completed',100))
  assert.equal((await scoped('cardWorkflowId=projection'))[0].actualRoute.model,'tie-second')
  for(let i=0;i<250;i++){putCard(card('parent-'+i));putChild(child('latest-'+i,'parent-'+i))}
  scans=0
  const larger=await readJobs()
  assert.equal(scans,initialScans,'whole-table scan count must not grow with the number of parent jobs')
  assert.equal(larger.body.jobs.find(j=>j.id==='parent-249').actualRoute.model,'latest-249')
  branch.entries=entries

  const foreignNovel={...branch.get('tavern_novel__'+jobId),id:'foreign-novel',sessionId:'foreign',branchId:'foreign'}
  branch.set('tavern_novel__foreign-novel',foreignNovel)
  for(const [key,id] of [['tavern_novel__foreign-novel','foreign-novel'],['tavern_cardjob__foreign-card','foreign-card']]) {
    const outside=structuredClone(branch.get(key))
    for(const action of ['retry','cancel']) {
      const response=await request('POST','/api/roleplay/jobs',{sessionId:session.id,action,jobId:id})
      assert.equal(response.response.status,400)
      assert.deepEqual(branch.get(key),outside)
    }
  }

  // Editing the story invalidates both exports. A cancellation committed
  // while refreshing the first must survive the rest of this same GET.
  selectedStory=Object.freeze(story.slice(0,-1))
  let cancelledWhileRefreshing=false
  branch.holdPut=async(key,value)=>{
    if(key!=='tavern_novel__'+jobId||value.status!=='stale')return
    branch.holdPut=undefined
    const result=await request('POST','/api/roleplay/jobs',{
      sessionId:session.id,action:'cancel',jobId:again.body.job.id})
    assert.equal(result.response.status,200)
    assert.equal(result.body.job.status,'cancelled')
    cancelledWhileRefreshing=true
  }
  const refreshed=await scoped('view=workflows')
  assert.ok(cancelledWhileRefreshing)
  assert.equal(refreshed.find(row=>row.id===jobId).status,'stale')
  assert.equal(refreshed.find(row=>row.id===again.body.job.id).status,'cancelled')
  assert.equal(branch.get('tavern_novel__'+again.body.job.id).status,'cancelled')

  const exportOriginal=()=>request('POST','/api/roleplay/jobs',
    {sessionId:session.id,kind:'novel-export',mode:'original'})
  const listResources=async()=>(await request('GET',`/api/roleplay/resources?sessionId=${session.id}`)).body.resources
  const beforeCancel=await listResources()
  // The old queued row is still visible while this running write is
  // in flight. Submit a real cancellation of that very same export.
  let cancelling:ReturnType<typeof request>|undefined
  branch.holdPut=async(_key,value)=>{
    if(value.kind!=='novel-export'||value.status!=='running')return
    branch.holdPut=undefined
    cancelling=request('POST','/api/roleplay/jobs',{sessionId:session.id,jobId:value.id,action:'cancel'})
    await new Promise<void>(resolve=>setImmediate(resolve))
  }
  const interruptedExport=await exportOriginal()
  assert.ok(cancelling)
  const stopped=await cancelling
  assert.equal(stopped.body.job.status,'cancelled')
  assert.equal(interruptedExport.body.job.id,stopped.body.job.id)
  assert.equal(branch.get('tavern_novel__'+stopped.body.job.id).status,'cancelled')
  assert.deepEqual(await listResources(),beforeCancel,'cancelled export cannot start an archive')

  branch.loseReply=(_key,row)=>row.kind==='novel-export'&&row.status==='completed'
  const acknowledged=(await exportOriginal()).body.job
  assert.equal(branch.loseReply,undefined)
  assert.equal(acknowledged.status,'completed')
  const restored=await request('POST','/api/roleplay/jobs',{sessionId:session.id,jobId:acknowledged.id,action:'retry'})
  assert.equal(restored.body.job.resourceId,acknowledged.resourceId)
  const saved=await downloadResource(acknowledged.resourceId)
  assert.match(await saved.text(),/三只蓝瓶/)
  assert.equal((await listResources()).length,beforeCancel.length+1)

  // The bytes already reached the library when the task file was busy.
  // A later terminal write can link them only while the same source is live.
  const finalWrite=(_key:string,row:any)=>row.kind==='novel-export'&&row.status==='completed'
  branch.failPut=finalWrite
  const busy=(await exportOriginal()).body.job
  assert.equal(busy.status,'completed')
  assert.equal(busy.resourceId,acknowledged.resourceId)
  assert.equal((await listResources()).length,beforeCancel.length+1)
  const selectedBeforeEdit=selectedStory
  branch.failPut=(key,row)=>{
    if(!finalWrite(key,row))return false
    selectedStory=Object.freeze(selectedStory.slice(0,-1))
    return true
  }
  const edited=(await exportOriginal()).body.job
  assert.equal(edited.status,'stale')
  assert.equal(edited.resourceId,null)
  selectedStory=selectedBeforeEdit

  const foreignWorkspace=mkdtempSync(join(workspace,'foreign-'))
  const foreignId=SessionId('foreign')
  const foreignSession=Session.create(foreignId,undefined,{...Session.create(foreignId).header,agentPreset:'roleplay',cwd:foreignWorkspace})
  const foreignLibrary=createTavernLibrary({workspace:foreignWorkspace,table:branch})
  const foreignResource=await foreignLibrary.archive({name:'foreign.md',type:'text/markdown',bytes:Buffer.from('foreign resource'),
    source:{sessionId:'foreign'}})
  liveSessions.set(foreignSession.id,foreignSession)
  for(const path of ['resource','download']){
    assert.equal((await request('GET',`/api/roleplay/${path}?sessionId=${session.id}&resourceId=${foreignResource.id}`)).response.status,404)
  }
  const foreignRead=await request('GET',`/api/roleplay/resource?sessionId=foreign&resourceId=${foreignResource.id}`)
  assert.equal(foreignRead.response.status,200);assert.equal(foreignRead.body.text,'foreign resource')
  const foreignDownload=await downloadResource(foreignResource.id,foreignSession.id)
  assert.equal(foreignDownload.status,200)
  assert.equal(await foreignDownload.text(),'foreign resource')
  liveSessions.delete(foreignSession.id)
  const localLibrary=createTavernLibrary({workspace,table:branch})
  const chunk=(type,data=Buffer.alloc(0))=>{
    const header=Buffer.alloc(4),body=Buffer.concat([Buffer.from(type),data]),crc=Buffer.alloc(4)
    header.writeUInt32BE(data.length);crc.writeUInt32BE(pngCrc(body));return Buffer.concat([header,body,crc])
  }
  const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(1,0);ihdr.writeUInt32BE(1,4);ihdr[8]=8;ihdr[9]=6
  const payload={spec:'chara_card_v2',spec_version:'2.0',data:{name:'Route PNG',description:'Complete card text'}}
  const png=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',Buffer.from([0])),
    chunk('tEXt',Buffer.from('chara\0'+Buffer.from(JSON.stringify(payload)).toString('base64'))),chunk('IEND')])
  const pngResource=await localLibrary.archive({name:'card.png',type:'image/png',bytes:png,source:{sessionId:session.id}})
  const pngRead=await request('GET',`/api/roleplay/resource?sessionId=${session.id}&resourceId=${pngResource.id}`)
  assert.equal(pngRead.response.status,200);assert.deepEqual(JSON.parse(pngRead.body.text),payload.data)
  assert.deepEqual(pngRead.body.resource,localLibrary.metadata(pngResource.id))
  assert.deepEqual(Object.keys(pngRead.body).sort(),['ok','resource','text'])
  const pngDownload=await downloadResource(pngResource.id)
  assert.equal(pngDownload.headers.get('content-type'),'image/png');assert.deepEqual(Buffer.from(await pngDownload.arrayBuffer()),png)
  const preview=async(id:string)=>request('GET',`/api/roleplay/resource?sessionId=${session.id}&resourceId=${id}`)
  for(const [type,bytes] of [
    ['application/octet-stream',Buffer.from('binary')],['text/plain',Buffer.from([255,254])],
  ] as const) {
    const item=await localLibrary.archive({name:'sample.data',type,bytes,source:{sessionId:session.id}})
    const detail=await preview(item.id)
    assert.equal(detail.response.status,200)
    assert.deepEqual(detail.body,{ok:true,resource:localLibrary.metadata(item.id)})
  }
  const artwork=Buffer.concat([png.subarray(0,8),chunk('IHDR',ihdr),
    chunk('IDAT',deflateSync(Buffer.from([0,10,20,30,255]))),chunk('IEND')])
  const portrait=await localLibrary.archive({name:'portrait.png',type:'image/png',bytes:artwork,
    source:{sessionId:session.id,kind:'source-media-v1'}})
  const plain=await preview(portrait.id)
  assert.equal(plain.response.status,200)
  assert.deepEqual(plain.body,{ok:true,resource:localLibrary.metadata(portrait.id)})
  assert.deepEqual(Buffer.from(await (await downloadResource(portrait.id)).arrayBuffer()),artwork)
  assert.throws(()=>inspectTavernCardSource(artwork,'.png'),/chara/)
  assert.throws(()=>decodeTavernCard(artwork,'.png'),/chara/)
  const changedPng=Buffer.from(png)
  changedPng[19]=changedPng[19]!^1
  writeFileSync(pngRead.body.resource.path,changedPng)
  assert.equal((await preview(pngResource.id)).response.status,404)
  writeFileSync(pngRead.body.resource.path,png)
  const restoredPng=await preview(pngResource.id)
  assert.equal(restoredPng.response.status,200)
  // Rewriting the same bytes restores the card with the file's current modification time.
  assert.deepEqual(restoredPng.body,{...pngRead.body,resource:localLibrary.metadata(pngResource.id)})
  const invalidCard=await localLibrary.archive({name:'invalid.png',type:'image/png',bytes:changedPng,source:{sessionId:session.id}})
  assert.equal((await preview(invalidCard.id)).response.status,404,'preview still checks the PNG container')
  assert.deepEqual(Buffer.from(await (await downloadResource(invalidCard.id)).arrayBuffer()),changedPng)

  const listing=async()=>(await request('GET',`/api/roleplay/resources?sessionId=${session.id}`)).body
  // A change confined to the final short block must hide the track too.
  const trackBytes=Buffer.alloc(1_048_731,97)
  const track=await localLibrary.archive({name:'music.mp3',type:'audio/mpeg',bytes:trackBytes,
    source:{sessionId:session.id,kind:'source-media-v1'}})
  const music=async()=>(await request('GET',`/api/roleplay/resources?sessionId=${session.id}&kind=audio`)).body
  const songs=localLibrary.list().filter(item=>item.type.startsWith('audio/'))
  const tracks=songs.map(({id,name,type})=>({id,name,type}))
  assert.ok(tracks.some(song=>song.id===track.id))
  assert.deepEqual(await music(),{ok:true,resources:tracks})
  const savedTrack=localLibrary.describe(track.id)
  const damagedTrack=Buffer.from(trackBytes)
  damagedTrack[damagedTrack.length-1]=98
  writeFileSync(savedTrack.path,damagedTrack)
  assert.deepEqual((await music()).resources,tracks.filter(song=>song.id!==track.id))
  writeFileSync(savedTrack.path,trackBytes)
  assert.deepEqual((await music()).resources,tracks)
  // The ordinary exporter archives from memory. Its workspace copy can be
  // moved before the first browse, or after a failed attempt queued a retry.
  const already='already-archived',removed=join(workspace,'moved-before-browse.md')
  const exportBytes=Buffer.from('Already in the library')
  const digest=createHash('sha256').update(exportBytes).digest('hex')
  const directSource={sessionId:session.id,kind:'card-export',exportId:already}
  await branch.put(session.id+'__export-'+already,{status:'completed',branchId:session.id,
    exportId:already,file:removed,resultHash:digest})
  const directInput={name:'already.md',type:'text/markdown',bytes:exportBytes}
  const other=await localLibrary.archive({...directInput,source:{...directSource,sessionId:'another-session'}})
  const pendingDirect=(row:any)=>row.source?.exportId===already
  assert.ok((await listing()).pending.some(pendingDirect),'content from another session cannot satisfy this export')
  const archived=await localLibrary.archive({...directInput,source:directSource})
  assert.equal(archived.id,other.id)
  const repaired=await listing()
  assert.equal(repaired.pending.some(pendingDirect),false,'a matching archived source clears the earlier migration failure')
  assert.equal(repaired.resources.find((row:any)=>row.id===archived.id).sources.length,2)
  assert.deepEqual(await listing(),repaired)
  assert.equal((await preview(archived.id)).body.text,exportBytes.toString())
  const shared=localLibrary.describe(archived.id)
  writeFileSync(shared.path,Buffer.alloc(exportBytes.length,0))
  const broken=(await listing()).pending.find((row:any)=>row.resourceId===shared.id)
  assert.deepEqual(broken.sources,shared.sources,'a damaged shared object retains both session origins')
  writeFileSync(shared.path,exportBytes)

  const exportId='self-immutable-export',file=join(workspace,'exported.md'),original='历史归档的原文'
  const resultHash=createHash('sha256').update(original).digest('hex')
  await branch.put(session.id+'__export-'+exportId,{status:'completed',branchId:session.id,exportId,file,resultHash})
  writeFileSync(file,'已经改动的内容')
  const replaced=await listing()
  const belongs=(row:any)=>row.source?.exportId===exportId
  assert.equal(replaced.resources.filter(belongs).length,0,'do not attribute edited files to the original export')
  assert.equal(replaced.pending.filter(belongs).length,1)
  writeFileSync(file,original)
  const migrated=await listing(),archivedExport=migrated.resources.find(belongs)
  assert.equal(migrated.pending.filter(belongs).length,0)
  assert.equal(archivedExport.fullSha256,resultHash)
  unlinkSync(file)
  assert.deepEqual(await listing(),migrated,'removing the export workspace copy cannot invalidate a completed archive')
  assert.equal((await preview(archivedExport.id)).body.text,original)
  writeFileSync(archivedExport.path,'已经改动的内容')
  const damaged=await listing()
  assert.equal(damaged.resources.filter(belongs).length,0)
  assert.ok(damaged.pending.some((row:any)=>row.resourceId===archivedExport.id))
  assert.equal((await preview(archivedExport.id)).response.status,404,'a migration receipt cannot vouch for current bytes')
  writeFileSync(archivedExport.path,original)
  assert.equal((await preview(archivedExport.id)).body.text,original)

  // Disk failures and parser excerpts must never become user-facing path or body disclosures.
  unlinkSync(shared.path)
  const missingResource=(await listing()).pending.find((row:any)=>row.resourceId===shared.id)
  assert.equal(missingResource.reason,'资源文件缺失，请恢复原件后重试')
  const postJob=(body:any)=>request('POST','/api/roleplay/jobs',{sessionId:session.id,...body})
  const missingJob=await postJob({kind:'card-import',resourceId:shared.id})
  assert.equal(missingJob.response.status,400)
  assert.equal(missingJob.body.error,missingResource.reason)
  writeFileSync(shared.path,exportBytes)
  const invalidJson=await routes.get('/api/roleplay/jobs').fetch(new Request('https://fixture.test/api/roleplay/jobs',
    {method:'POST',body:'{"sessionId":unavailable-private-marker}'}))
  assert.equal(invalidJson.status,400)
  assert.equal((await invalidJson.json()).error,'内容格式无效，请检查输入')

  assert.equal((await postJob({action:'cancel',jobId:'retry-card'})).body.job.status,'cancelled')
  const failArchive=()=>{branch.failPut=(key:string)=>key.startsWith('tavern_library_resource__')}
  const archiveJob=async(requestId:string,fail:boolean)=>{
    const sourceFile=requestId+'.json'
    writeFileSync(join(workspace,sourceFile),JSON.stringify({name:requestId,description:'Archive '+requestId}))
    if(fail)failArchive()
    const body={kind:'card-import',sourceFile,requestId}
    const response=await postJob(body)
    assert.ok(response.body.ok,response.body.error)
    const first=response.body.job
    if(fail) {
      assert.equal(first.status,'failed')
      assert.ok(first.failedAt)
      assert.equal(first.archiveWarning,'设定已保存，资源入库待重试')
      assert.equal(first.error,first.archiveWarning)
      const replay=(await postJob(body)).body.job
      assert.equal(replay.id,first.id)
      assert.equal(replay.status,'failed')
    } else assert.equal(first.status,'completed')
    unlinkSync(join(workspace,sourceFile))
    return first
  }
  const inboxBeforeArchive=inbox.length
  const archiveFailure=await archiveJob('archive-retry',true)
  const pointerKey=session.id+'__import-active'
  const activePointer=structuredClone(branch.get(pointerKey))
  const activeKey=session.id+'__import-'+activePointer.importId
  const activated=structuredClone(branch.get(activeKey))
  assert.equal(activated.status,'active')
  const controlArchive=(action:string)=>postJob({action,jobId:archiveFailure.id})
  ctx.sessionController.resolveAgent=async()=>({})
  assert.equal((await postJob({action:'retry',jobId:'retry-card'})).response.status,409,
    'a regular retry still requires a live agent')
  failArchive()
  assert.equal((await controlArchive('retry')).body.job.archiveWarning,archiveFailure.archiveWarning)
  const pausedArchive=(await controlArchive('cancel')).body.job
  assert.equal(pausedArchive.status,'cancelled')
  assert.equal(pausedArchive.archiveWarning,archiveFailure.archiveWarning)
  const lookup=await request('GET',`/api/roleplay/jobs?sessionId=${session.id}&cardWorkflowId=${archiveFailure.id}`)
  assert.deepEqual(lookup.body.jobs.map((job:any)=>[job.id,job.status,job.archiveWarning]),
    [[archiveFailure.id,'cancelled',archiveFailure.archiveWarning]])
  const retriedArchive=(await controlArchive('retry')).body.job
  assert.equal(retriedArchive.status,'completed')
  assert.equal((await controlArchive('retry')).body.job.resourceId,retriedArchive.resourceId,
    'a lost archive response can be confirmed after the agent stops')
  ctx.sessionController.resolveAgent=resolveAgent
  assert.equal(retriedArchive.failedAt,null)
  assert.equal(retriedArchive.error,null)
  assert.equal((await (await downloadResource(retriedArchive.resourceId)).json()).name,'archive-retry')
  assert.deepEqual(branch.get(activeKey),activated)
  assert.deepEqual(branch.get(pointerKey),activePointer)

  const superseded=await archiveJob('archive-superseded',true)
  await archiveJob('archive-replacement',false)
  const replacementPointer=structuredClone(branch.get(pointerKey))
  const refusedArchive=await postJob({action:'retry',jobId:superseded.id})
  assert.equal(refusedArchive.response.status,400)
  assert.match(refusedArchive.body.error,/当前角色卡已变化/)
  assert.deepEqual(branch.get(pointerKey),replacementPointer)
  assert.equal(inbox.length,inboxBeforeArchive)

  assert.equal(spawns, 0); assert.equal(direct, 0)
  console.log('tavern-jobs-integration=ok (all-main jobs, compacted story, native task handoff, archive download)')
} finally {
  cleanupTestDirectory(workspace)
}
