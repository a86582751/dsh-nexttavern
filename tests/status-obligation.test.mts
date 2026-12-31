import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import {openNativeTestPackages} from './plugin-owned-packages-fixture.mts'
import {installSchemaTestDependencies} from './mvu-schema-test-dependencies-fixture.mts'
import {createTestDirectory,cleanupTestDirectory} from '../lib/operations/test-temp.mjs'
const recoveryOnly = process.argv.includes('--status-recovery-only')
await using dependencies=new AsyncDisposableStack()
let format,workspace:string
if(!recoveryOnly) {
  workspace=createTestDirectory('status-obligation-')
  dependencies.defer(()=>cleanupTestDirectory(workspace))
  const native=await openNativeTestPackages(['session-format','session','llm','agent-loop','typescript-runtime'])
  dependencies.defer(native.close)
  format=await native.load('dsh-nexttavern-session-format')
}
dependencies.defer(installSchemaTestDependencies())
const { apply } = recoveryOnly ? {} : await import('../lib/core/roleplay-core.js')
const {ensureSessionHistory}=await import('../lib/core/session-history.js')

// Exercise the registered runtime hooks, tools and HTTP projection. No Phase-A
// snapshot is supplied: status must survive missing preparation and restarts.
class Table extends Map {
  notify=(change:unknown)=>{}
  writes = []
  fail = null
  async put(key, value) {
    if (this.fail?.(key, value)) throw new Error('injected storage failure')
    const copy = structuredClone(value)
    this.set(key, copy)
    this.writes.push({ key, value: copy })
    this.notify({key,operation:'put',value:copy})
  }
  async update(key, fn) { await this.put(key, fn(structuredClone(this.get(key)))); return this.get(key) }
  delete(key) {
    const deleted=super.delete(key)
    if(deleted)this.notify({key,operation:'deleted'})
    return deleted
  }
}
const text = value => [{ type: 'text', text: value }]
const html = '<style>.author-status{color:plum}</style><section class="author-status">位置：庭院</section>'
const spec = { text: '保留作者布局，按本轮正文更新位置', templateHtml: html }
const panel = { title: '本轮状态', html, fields: [{ label: '位置', value: '庭院' }] }
const drain = async () => { await new Promise(resolve=>setImmediate(resolve));await new Promise(resolve=>setImmediate(resolve)) }
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r }); return { promise, resolve } }

async function bench({ tables = new Map(), result = () => panel, otherResult = () => { throw new Error('unavailable memory worker') } } = {}) {
  const table=name=>{
    let storage=tables.get(name)
    if(!storage)tables.set(name,storage=new Table())
    storage.notify=change=>{
      for(const accept of hooks.get('domain/changed')??[])accept({domain:'roleplay',table:name,...change})
    }
    return storage
  }
  const hooks = new Map(), tools = new Map(), routes = new Map(), services = new Map(), sessions = new Map(), sections = new Map()
  const cleanups = [], calls = []
  const ctx = {
    storageDomain: { async open() { return { table, close() {} } } },
    sessions:{get:id=>sessions.get(id),messageProjections:[],registerMessageProjection(p){this.messageProjections.push(p)}},
    sessionQuery:{async observeSession(id){
      const s=sessions.get(id)
      return {source:'live',header:s.header,cursor:s.seq-1,inheritedEventCount:s.inheritedEventCount??0,
        events:s.snapshotEvents(),[Symbol.dispose](){}}
    }},
    sessionController:{registerOrdinaryForkPreparation(){return ()=>{}},
      async resolveAgent(id){return {agent:{session:sessions.get(id),status:'idle'}}}},
    subagents: { async start(name, request) {
      assert.equal(name, 'spawn')
      assert.equal(request.agentOptions.provider, 'fixture-worker')
      assert.equal(request.agentOptions.model, 'fixture-worker')
      const payload = JSON.parse(request.prompt[0].text)
      // Parent and signal are live handles outside the subagent payload.
      const {parent,signal,...payloadOptions}=request
      if(payload.tasks) {
        const results=[],failures=[]
        await Promise.all(payload.tasks.map(async task=>{
          const native={system:task.system,user:task.user,request:structuredClone(payloadOptions)}
          calls.push(native)
          try {results.push({taskId:task.taskId,generation:task.generation,value:await (task.system.includes('状态栏渲染生成器')?result(native):otherResult(native))})}
          catch(error){failures.push({taskId:task.taskId,generation:task.generation,failure:{message:error.message}})}
        }))
        return {id:`native-${calls.length}`,result:Promise.resolve({stopReason:'completed',structured:{results,failures}}),async dispose(){}}
      }
      const native = { system: payload.system, user: payload.user, request: structuredClone(payloadOptions) }
      calls.push(native)
      const value = await (payload.system.includes('状态栏渲染生成器') ? result(native) : otherResult(native))
      return { id: `native-${calls.length}`, result: Promise.resolve({ stopReason: 'completed', structured: value, output: [{ type: 'text', text: JSON.stringify(value) }] }), async dispose() {} }
    } },
    tokenMeter: { measure() { return { nodes: [] } } },
    agentDefaultModel: { currentSelection() { return { provider: 'fixture-main', model: 'fixture-main' } } },
    systemPrompt: { variable() { return () => {} }, section(section) { sections.set(section.name,section); return () => {} } },
    tools: { register(tool) { tools.set(tool.name, tool); return () => {} } },
    commands: { register() { return () => {} } },
    connection: { fetch: { register(route) { routes.set(route.path, route); return () => {} } } },
    logger: { info() {}, warn() {} }, fs: {},
    effect(fn) { const cleanup = fn(); if (typeof cleanup === 'function') cleanups.push(cleanup) },
    on(name, fn) { if (!hooks.has(name)) hooks.set(name, []); hooks.get(name).push(fn); return () => {} },
    provide(name, value) { services.set(name,value); this[name]=value }, get: name => services.get(name),
  }
  format.apply(ctx)
  await apply(ctx, { statusRetryMs: 60_000, workerProvider: 'fixture-worker', workerModel: 'fixture-worker' })
  // This synthetic event feed exercises the public history owner. Tests
  // below can inject an edited prefix or an interrupted publication.
  const session={id:'status-fixture',header:{id:'status-fixture',agentPreset:'roleplay',cwd:workspace},records:[],surface:{nodes:[]},seq:0,
    inheritedEventCount:0,eventAt(seq:number){return this.records[seq]},snapshotEvents(){return this.records.slice()}}
  sessions.set(session.id, session)
  session.append=function(type,data,surfaceOp) {
    const event={seq:this.seq++,type,data,surfaceOp,
      ...(surfaceOp?.op==='replace'?{sourceEventSeqs:[surfaceOp.startSeq]}:{})}
    this.records.push(event)
    if(surfaceOp==='append')this.surface.nodes.push(event.seq)
    return event
  }
  const append=session.append.bind(session)
  await ensureSessionHistory(session)
  const begin = (turn = 1) => {
    append('turn/start', { turn })
    append('user/message', { id: `u${turn}`, source: { kind: 'user' }, content: text(`走入庭院 ${turn}`) }, 'append')
  }
  const finish = (turn = 1, kind = 'completed') => {
    append('assistant/message', { turn, message: { id: `a${turn}`, content: text(`庭院剧情 ${turn}`) } }, 'append')
    return append('turn/end', { turn, reason: { kind } })
  }
  const emit=async(name,...args)=>{
    await ensureSessionHistory(name==='session/event'?args[0]:args[0].agent.session)
    for(const fn of hooks.get(name)??[])await fn(...args)
    await drain()
  }
  const state = async () => {
    const response = await routes.get('/api/roleplay/state').fetch(new Request(`https://fixture.test/api/roleplay/state?sessionId=${session.id}`))
    assert.equal(response.status, 200)
    return response.json()
  }
  const dispose = () => cleanups.reverse().forEach(fn => fn())
  await table('status').put(`${session.id}__spec`, spec)
  return { table, tables, sessions, session, append, begin, finish, emit, state, dispose, tools, routes, calls, sections,
    current: () => table('status').get(`${session.id}__panel`),
    generations: () => [...table('status').values()].filter(v => v.trigger?.kind === 'turn-end'),
  }
}

if (!recoveryOnly) {
// Suggestions remain structured for decision reuse, never in fallback status HTML.
{
  const options=[{label:'沿路前进',heart:true}]
  const b=await bench({result:()=>({fields:[{label:'位置',value:'庭院'}],options})})
  try {
    await b.table('status').put(`${b.session.id}__spec`,{text:'显示当前位置'})
    b.begin();await b.emit('session/event',b.session,b.finish())
    assert.match(b.current().panel.html,/庭院/)
    assert.doesNotMatch(b.current().panel.html,/沿路前进|下一步/)
    assert.equal(b.current().panel.options[0].label,options[0].label)
    assert.equal(b.calls.length,1,'display separation adds no generation call')
    assert.ok(b.calls[0].system.includes('行动建议只在独立决策卡展示'))
  } finally {b.dispose()}
}

// Imported Markdown layout/CSS assets are restored by code before publication.
{
  const css='.author-grid{display:grid;gap:10px}'
  const template='## Status\nRules stay in the card.\n```html\n<section class="author-grid">⟦位置⟧</section>\n```\n```css\n'+css+'\n```'
  const submitted='<section class="author-grid">庭院</section>'
  const b=await bench({result:()=>({html:submitted,fields:[{label:'位置',value:'庭院'}]})})
  try {
    await b.table('status').put(`${b.session.id}__spec`,{text:template,templateHtml:template})
    b.begin();await b.emit('session/event',b.session,b.finish())
    assert.equal(b.current().panel.html,'<style>'+css+'</style>'+submitted,'static CSS comes from the imported snapshot even when the model only returns settled HTML')
    assert.equal(b.current().panel.templateHtml,template,'stored source fences remain byte-identical')
    assert.equal(b.calls.length,1,'asset restoration must not retry or invoke a model')
    assert.equal(b.generations().at(-1).state,'completed')
  } finally {b.dispose()}
}

// An old author action area may be empty without failing the template contract.
{
  const template='<section class="facts"><p>⟦位置⟧</p><div class="rp-status__acts"><span class="actsTitle">可以试试</span><ol><li>⟦行动A⟧</li></ol></div></section>'
  const submitted=template.replace('⟦位置⟧','庭院').replace('可以试试','').replace('⟦行动A⟧','')
  const b=await bench({result:()=>({html:submitted,fields:[{label:'位置',value:'庭院'}],options:[{label:'沿路前进'}]})})
  try {
    await b.table('status').put(`${b.session.id}__spec`,{text:'旧卡要求状态栏输出行动建议',templateHtml:template})
    b.begin();await b.emit('session/event',b.session,b.finish())
    assert.equal(b.current().panel.html,submitted)
    assert.equal(b.current().panel.templateHtml,template,'preserve imported author source')
    assert.equal(b.calls.length,1,'empty action content requires no validation retry')
    assert.ok(b.calls[0].system.includes('保留原有结构与属性但清空该区标题和内容'))
  } finally {b.dispose()}
}

// Delimiter/quote normalization is allowed; changing static style or removing
// the author hook remains a validation failure with a useful field path.
for(const [replacement,valid] of [['--v:{{好感}}',true],['--v:62',true],['color:red',false],['--v:62;color:red',false]]) {
  const template='<section class="meter"><i style="--v:⟦好感⟧"></i></section>'
  const submitted=`<section class='meter'><i style='${replacement}'></i></section>`
  const b=await bench({result:()=>({html:submitted,fields:[{label:'好感',value:'62'}]})})
  try {
    await b.table('status').put(`${b.session.id}__spec`,{text:'好感',templateHtml:template})
    b.begin();await b.emit('session/event',b.session,b.finish())
    if(valid)assert.equal(b.current()?.panel.html,submitted)
    else {
      assert.equal(b.current(),undefined)
      const pending=[...b.table('branch').values()].find(value=>value?.kind==='status')
      assert.equal(pending.failure.schemaVersion,1)
      assert.equal(pending.failure.code,'STATUS_TEMPLATE_MISMATCH')
      assert.equal(pending.failure.issues[0].path,'html.attributes[1].style')
      const read=await b.tools.get('rp_task_read').execute({id:pending.id},{agent:{session:b.session}})
      assert.deepEqual(read.failure,pending.failure)
      assert.equal(read.remainingValidationAttempts,2)
      for(let i=0;i<2;i++)await assert.rejects(b.tools.get('rp_task_submit').execute({id:pending.id,generation:pending.generation,result:{html:submitted}},{agent:{session:b.session}}),/html.attributes\[1\].style/)
      const diagnostic=await b.tools.get('rp_diagnose').execute({},{agent:{session:b.session}})
      const failed=diagnostic.jobs.find(job=>job.id===pending.id)
      assert.equal(failed.status,'failed');assert.equal(failed.errorCode,'STATUS_TEMPLATE_MISMATCH')
      assert.equal(failed.validationFailures,3);assert.ok(failed.failedAt);assert.equal(failed.completedAt,null)
      assert.deepEqual(failed.failure,pending.failure)
      const response=await b.routes.get('/api/roleplay/jobs').fetch(new Request(`https://fixture/api/roleplay/jobs?sessionId=${b.session.id}`))
      const api=(await response.json()).jobs.find(job=>job.id===pending.id)
      assert.deepEqual(api.failure,failed.failure);assert.ok(api.failedAt)
      assert.ok(!JSON.stringify(failed).includes(submitted),'diagnostic must not include author HTML')
    }
  } finally {b.dispose()}
}

// Legacy diagnostic projection derives a known code without rewriting history.
{
  const b=await bench()
  try {
    const legacy={schemaVersion:1,id:'legacy-status',sessionId:b.session.id,kind:'status',status:'failed',
      error:'状态结果没有保留作者模板',validationFailures:3,createdAt:100,updatedAt:200,execution:'inline',actualRoute:{provider:'fixture',model:'main'}}
    await b.table('branch').put('tavern_job__legacy-status',legacy)
    const diagnostic=await b.tools.get('rp_diagnose').execute({},{agent:{session:b.session}})
    assert.equal(diagnostic.jobs[0].errorCode,'STATUS_TEMPLATE_MISMATCH')
    assert.equal(diagnostic.jobs[0].failedAt,new Date(200).toISOString())
    assert.equal(diagnostic.jobs[0].execution,'inline')
    assert.deepEqual(diagnostic.jobs[0].requested,{...legacy.actualRoute,reasoningEffort:null})
    assert.deepEqual(b.table('branch').get('tavern_job__legacy-status'),legacy)
  } finally {b.dispose()}
}

// Filled style slots are dynamic values, not changes to the author layout.
for (const slot of ['{{好感}}','⟦好感⟧']) {
  const template=`<style>.meter{height:4px}</style><section class="meter"><i style="--v:${slot}"></i><span>${slot}</span></section>`
  const filled=template.replaceAll(slot,'62')
  const b=await bench({result:()=>({html:filled,fields:[{label:'好感',value:'62'}]})})
  try {
    await b.table('status').put(`${b.session.id}__spec`,{text:'好感 {{好感}}',templateHtml:template})
    const section=b.sections.get('roleplay:rules').text({agent:{session:b.session}})
    b.begin(); await b.emit('session/event',b.session,b.finish())
    assert.equal(b.current()?.panel.html,filled,'filled dynamic inline style must be accepted')
    assert.ok(!section.includes('{{好感}}'),'registered system section must protect author slots')
    assert.equal(b.current().panel.templateHtml,template,'stored author source stays byte-identical')
    assert.equal(b.calls.length,1,'valid status requires no fallback call')
  } finally {b.dispose()}
}

function makeChild(parent,id,inheritedEventCount=parent.seq) {
  return {...parent,id,inheritedEventCount,header:{...parent.header,id,isSeeded:true,parentSession:parent.id},
    records:structuredClone(parent.records),surface:structuredClone(parent.surface)}
}
// Native explicit clones carry the same proven story prefix, but storage rows
// must acquire the child's ownership before the selected-state reader uses them.
for (const legacyReady of [false, true]) {
  const b=await bench()
  try {
    await b.table('cards').put(`${b.session.id}__npc`,{name:'管理员',content:'值守庭院'})
    b.begin(); await b.emit('session/event',b.session,b.finish())
    const parentRecord=structuredClone(b.current()), count=b.calls.length
    const child=makeChild(b.session,'status-clone-'+legacyReady)
    b.sessions.set(child.id,child)
    if(legacyReady) {
      await b.table('branch').put(`${child.id}__meta`,{inheritanceState:'ready',inheritedFrom:b.session.id,inheritedAtSeedLength:b.session.seq})
      await b.table('status').put(`${child.id}__spec`,spec)
      await b.table('status').put(`${child.id}__panel`,parentRecord)
      await b.table('cards').put(`${child.id}__npc`,b.table('cards').get(`${b.session.id}__npc`))
    }
      const response=await b.routes.get('/api/roleplay/state').fetch(new Request(`https://fixture.test/api/roleplay/state?sessionId=${child.id}`))
      const state=await response.json()
      assert.equal(state.statusPanel?.sessionId,child.id,'cloned status must be visible under child ownership')
    assert.deepEqual(state.statusPanel.panel,parentRecord.panel)
    assert.deepEqual(b.current(),parentRecord,'parent state is immutable')
    assert.equal(b.calls.length,count,'state inheritance does not regenerate status')
    const add=child.append.bind(child)
    add('turn/start',{turn:2})
    add('user/message',{id:'clone-user-2',source:{kind:'user'},content:text('查看门锁')},'append')
    add('assistant/message',{turn:2,message:{id:'clone-answer-2',content:text('门锁完好')}},'append')
    await b.emit('session/event',child,add('turn/end',{turn:2,reason:{kind:'completed'}}))
    const request=b.calls.at(-1).user
    const context=JSON.parse(request.match(/当前分支状态依据、已提交前置状态及待结算剧情：[\s\S]*?<rp-content:[a-f0-9]{36,64}>\n([^\n]+)/)[1])
    assert.deepEqual(context.previousStatus,parentRecord.panel,'next child turn reuses the inherited checkpoint')
    assert.deepEqual(context.selectedStorySinceStatus.map(e=>e.text),['查看门锁','门锁完好'],'no full-history replay after cloning')
  } finally {b.dispose()}
}

for(const invalid of ['edited-prefix','outside-seed']) {
  const b=await bench()
  try {
    b.begin();await b.emit('session/event',b.session,b.finish())
    const child=makeChild(b.session,'status-clone-'+invalid,invalid==='outside-seed'?2:b.session.seq)
    if(invalid==='edited-prefix')child.records[1].data.content=text('修改过的行动')
    b.sessions.set(child.id,child)
    const response=await b.routes.get('/api/roleplay/state').fetch(new Request(`https://fixture.test/api/roleplay/state?sessionId=${child.id}`))
    const state=await response.json()
    if(invalid==='edited-prefix') {
      assert.equal(state.ok,false)
      assert.equal(state.error,'DERIVED_ANCESTRY_PREFIX_CHANGED')
      assert.equal(state.statusPanel,undefined)
    }else assert.equal(state.statusPanel,null,'post-fork state cannot be inherited')
  }finally{b.dispose()}
}

// Editing can invalidate the current panel without changing earlier completed
// status checkpoints. Recover accumulated state instead of resetting to the
// initial author template on the next ordinary action.
for (const removeCheckpoints of [false, true]) {
  const b = await bench({ result: () => ({ ...panel, fields: [{label:'供能',value:'3/3'}] }) })
  try {
    b.begin(); await b.emit('session/event', b.session, b.finish())
    if (removeCheckpoints) b.table('status').clear()
    else await b.table('status').put(`${b.session.id}__panel`, { ...b.current(), stale: true })
    b.begin(2); await b.emit('session/event', b.session, b.finish(2))
    const request = b.calls.at(-1).user
    const context = JSON.parse(request.match(/当前分支状态依据、已提交前置状态及待结算剧情：[\s\S]*?<rp-content:[a-f0-9]{36,64}>\n([^\n]+)/)[1])
    if (!removeCheckpoints) {
      assert.equal(context.previousStatus?.fields?.[0]?.value, '3/3', 'an invalidated current pointer must recover the earlier durable status checkpoint')
      assert.equal(context.previousStatusSource.assistantSeq, 2)
    } else {
      assert.ok(context.selectedStorySinceStatus?.some(entry => entry.text === '庭院剧情 1'), 'without a valid prior status, reconstruct from selected story evidence rather than initial values')
    }
    assert.match(b.current().provenance.storyContextHash, /^[a-f0-9]{64}$/)
  } finally { b.dispose() }
}

// A checkpoint whose own turn is unchanged is still stale when an earlier
// selected action was edited. The cumulative history hash must reject it.
{
  const b = await bench()
  try {
    b.begin(); await b.emit('session/event', b.session, b.finish())
    b.begin(2); await b.emit('session/event', b.session, b.finish(2))
    b.session.records[1].data.content = text('旧行动已改为留在门外')
    b.begin(3); await b.emit('session/event', b.session, b.finish(3))
    const request=b.calls.at(-1).user
    const context=JSON.parse(request.match(/当前分支状态依据、已提交前置状态及待结算剧情：[\s\S]*?<rp-content:[a-f0-9]{36,64}>\n([^\n]+)/)[1])
    assert.equal(context.previousStatus,null,'an unchanged later turn cannot validate accumulated state from edited earlier history')
    assert.equal(context.selectedStorySinceStatus[0].text,'旧行动已改为留在门外')
  } finally { b.dispose() }
}

// A later edit invalidates only the covered suffix. Surviving turn rows
// remain usable even when the materialized panel did not get published.
{
  const b=await bench({result:()=>({...panel,fields:[{label:'供能',value:String(b.calls.length)}]})})
  try {
    for(const turn of [1,2,3,4]){
      b.begin(turn)
      await b.emit('session/event',b.session,b.finish(turn))
    }
    b.session.records[9].data.content=text('第三轮改到院外等候')
    b.table('status').delete(b.session.id+'__panel')
    b.begin(5)
    await b.emit('session/event',b.session,b.finish(5))
    const selected=b.calls.at(-1).user.split('\n').find(line=>line.startsWith('{"fixedAuthorModules"'))
    const context=JSON.parse(selected)
    assert.equal(context.previousStatusSource.assistantSeq,6)
    assert.equal(context.previousStatus.fields[0].value,'2')
    assert.deepEqual(context.selectedStorySinceStatus.map(row=>row.text),
      ['第三轮改到院外等候','庭院剧情 3','走入庭院 4','庭院剧情 4','走入庭院 5','庭院剧情 5'])
    assert.equal(b.calls.length,5)
    assert.equal(b.current().atSeq,18)
  } finally {b.dispose()}
}

// Older checkpoints can be recovered only across the same branch's original
// append-only prefix. A later replacement is never evidence for that prefix.
{
  const b=await bench({result:()=>({...panel,fields:[{label:'熔丝',value:'0'}]})})
  try {
    b.begin(); await b.emit('session/event',b.session,b.finish())
    for(const [key,value] of b.table('status')) {
      if(value.result?.provenance) delete value.result.provenance.historyHash
      if(value.provenance) delete value.provenance.historyHash
    }
    await b.table('status').put(`${b.session.id}__panel`,{...b.current(),stale:true})
    b.begin(2); await b.emit('session/event',b.session,b.finish(2))
    const request=b.calls.at(-1).user
    const context=JSON.parse(request.match(/当前分支状态依据、已提交前置状态及待结算剧情：[\s\S]*?<rp-content:[a-f0-9]{36,64}>\n([^\n]+)/)[1])
    assert.equal(context.previousStatus?.fields?.[0]?.value,'0','same-branch unchanged legacy prefix must retain known cumulative inventory')
    assert.equal(context.previousStatusSource.validation,'original-append-prefix')
    assert.equal(b.current().provenance.previousStatusSource.validation,'original-append-prefix')
    for(const value of b.table('status').values()) {
      if(value.result?.provenance) delete value.result.provenance.historyHash
      if(value.provenance) delete value.provenance.historyHash
    }
    const replacement=b.append('user/message',{id:'u1',source:{kind:'user'},content:text('早期行动改为不使用熔丝')},
      {op:'replace',startSeq:1,endSeq:1})
    b.session.surface.nodes=b.session.surface.nodes.map(seq=>seq===1?replacement.seq:seq)
    b.begin(3); await b.emit('session/event',b.session,b.finish(3))
    const changed=JSON.parse(b.calls.at(-1).user.match(/当前分支状态依据、已提交前置状态及待结算剧情：[\s\S]*?<rp-content:[a-f0-9]{36,64}>\n([^\n]+)/)[1])
    assert.equal(changed.previousStatus,null,'legacy checkpoint cannot survive a replacement in its cumulative prefix')
  } finally {b.dispose()}
}

// Native branch deletion preserves the surface. A late worker must respect
// the durable tombstone even though its old text/seq hashes still match.
{
  const pending = deferred()
  const b = await bench({ result: () => pending.promise })
  try {
    b.begin(); const end = b.finish()
    await b.table('branch').put('fork-group-delete-race', {
      schemaVersion: 2, groupId: 'delete-race',
      anchor: { sourceSessionId: b.session.id, sourceAssistantMessageId: 'a1' },
      members: [
        { sessionId: 'surviving-sibling', assistantMessageId: 'other', ordinal: 1, deleted: false },
        { sessionId: b.session.id, assistantMessageId: 'a1', ordinal: 2, deleted: false },
      ],
    })
    const hash = createHash('sha256').update('a1').digest('hex').slice(0, 24)
    await b.table('branch').put(`${b.session.id}__fork-anchor-${hash}`, { groupId: 'delete-race' })
    await b.emit('session/event', b.session, end)
    assert.equal(b.calls.length, 1)
    const audit = JSON.stringify(b.session.records)
    const response = await b.routes.get('/api/roleplay/branch').fetch(new Request('https://fixture.test/api/roleplay/branch', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'delete', sessionId: b.session.id, messageId: 'a1' }),
    }))
    assert.equal(response.status, 200)
    assert.equal((await response.json()).nextSessionId, 'surviving-sibling')
    pending.resolve(panel)
    await drain()
    assert.equal(JSON.stringify(b.session.records), audit, 'delete retains the authoritative audit')
    assert.equal(b.current(), undefined, 'late status result must not publish into a deleted branch whose surface was retained')
  } finally { pending.resolve(panel); b.dispose() }
}

// Missing model tool call and missing Phase-A snapshot still produce a durable
// result; duplicate session/event and idle delivery converge without extra LLM.
{
  const b = await bench()
  try {
    b.begin(); const end = b.finish()
    await b.emit('session/event', b.session, end)
    assert.ok(b.current(), 'a completed turn without rp_status_set must generate status without a Phase-A snapshot')
    assert.equal(b.current().panel.html, html)
    assert.equal(b.current().schemaVersion, 1)
    assert.equal(b.current().sessionId, b.session.id)
    assert.equal(b.current().branchId, b.session.id)
    assert.match(b.current().provenance.sourceHash, /^[a-f0-9]{64}$/)
    assert.deepEqual(b.current().provenance.sourceSeqs, [1, 2])
    const before = b.calls.length
    await b.emit('session/event', b.session, end)
    await b.emit('agent/status', { agent: { session: b.session }, status: 'idle' })
    assert.equal(b.calls.length, before, 'duplicate triggers must not regenerate')
    assert.equal(b.generations().length, 1)
    assert.equal(b.generations()[0].state, 'completed')
    assert.equal(b.generations()[0].schemaVersion, 1)
    assert.equal(b.generations()[0].source.branchId, b.session.id)
    assert.equal(b.generations()[0].source.assistantSeq, 2)
    assert.equal(b.generations()[0].publicationState, 'published')
    assert.equal((await b.state()).statusGeneration.trigger.id, b.current().provenance.triggerId)
  } finally { b.dispose() }
}

// State accounting rules can live in imported worldbook/card/rule modules,
// not just the HTML/status spec. Preserve the complete selected-branch rules.
{
  const b = await bench()
  try {
    await b.table('status').put(`${b.session.id}__spec`, {text:html,templateHtml:html})
    await b.table('cards').put(`${b.session.id}__user`, {content:'FULL_AUTHOR_TEXT',sources:[{original:'AUDIT_ONLY_DUPLICATE'}]})
    b.begin(); await b.emit('session/event', b.session, b.finish())
    const prompt=b.calls[0].user
    assert.equal(prompt.split(html).length-1,1,'identical status text/template is sent once')
    assert.ok(prompt.includes('FULL_AUTHOR_TEXT'),'legacy persona conditions are retained until explicitly classified')
    assert.ok(!prompt.includes('AUDIT_ONLY_DUPLICATE'),'archival provenance is fenced in storage, not duplicated into generation')
    assert.match(b.current().provenance.fixedContextHash,/^[a-f0-9]{64}$/)
  } finally { b.dispose() }
}
{
  const b = await bench()
  try {
    const longRule = `取料完成：疲劳14，信任23。${'固定世界规则。'.repeat(2000)}不得把未选择的后续路线当成已发生。`
    await b.table('worldbook').put(`${b.session.id}__route`, { id:'route',name:'固定规则',keywords:[],content: longRule, alwaysOn:true })
    await b.table('worldbook').put(`${b.session.id}__passive`, {id:'passive',name:'遥远国家',keywords:['遥远国家'],content:'UNQUERIED_PASSIVE_LORE'})
    await b.table('worldbook').put(`${b.session.id}__courtyard`, {id:'courtyard',name:'庭院',keywords:['庭院'],content:'COURTYARD_ACCOUNTING_FACT'})
    await b.table('cards').put(`${b.session.id}__user`, { content: '钥匙使用后仍保留一把' })
    await b.table('rules').put(`${b.session.id}__spec`, { narrative: '只结算正文实际完成的行为' })
    await b.table('worldbook').put('sibling__route', { content: 'SIBLING_SECRET_RULE' })
    b.begin(); await b.emit('session/event', b.session, b.finish())
    const prompt = JSON.stringify(b.calls[0])
    assert.ok(prompt.includes(longRule), 'status worker must receive complete fixed worldbook rules, including long tails')
    assert.ok(prompt.includes('钥匙使用后仍保留一把'))
    assert.ok(!prompt.includes('只结算正文实际完成的行为'),'creative method is not a status extraction input')
    assert.ok(prompt.includes('走入庭院 1'), 'status worker must receive selected user action as source evidence')
    assert.ok(!prompt.includes('SIBLING_SECRET_RULE'))
    assert.ok(!prompt.includes('UNQUERIED_PASSIVE_LORE'),'status worker cannot copy the passive database wholesale')
    assert.ok(prompt.includes('COURTYARD_ACCOUNTING_FACT'),'status worker queries facts relevant to the committed action')
    assert.match(b.current().provenance.fixedContextHash, /^[a-f0-9]{64}$/)
  } finally { b.dispose() }
}

{
  const b=await bench()
  try {
    await b.table('rules').put(`${b.session.id}__spec`,{core:'电荷上限为100，油瓶使用后消耗一瓶。',plot:'FUTURE_ROUTE_TEXT',style:'STYLE_EXAMPLE_TEXT',beautyCss:'.NOVEL_BEAUTY{color:red}',reply:'REPLY_METHOD_TEXT'})
    await b.table('cards').put(`${b.session.id}__npc`,{content:'UNRELATED_BIOGRAPHY\n\n钥匙使用后仍保留一把。'})
    b.begin(); await b.emit('session/event',b.session,b.finish())
    const prompt=b.calls[0].user
    for(const value of ['FUTURE_ROUTE_TEXT','STYLE_EXAMPLE_TEXT','NOVEL_BEAUTY','REPLY_METHOD_TEXT'])assert.ok(!prompt.includes(value),value)
    assert.ok(prompt.includes('电荷上限为100，油瓶使用后消耗一瓶。'))
    assert.ok(prompt.includes('钥匙使用后仍保留一把。'))
    assert.equal(prompt.split('庭院剧情 1').length-1,1,'current story is sent exactly once')
    assert.ok(!prompt.includes('selectedHistoryHash'),'internal validation hashes stay out of model input')
  } finally {b.dispose()}
}

// A fixed source can change with or without a prompt change (passive lore).
// Fence the old result and settle once under the new source in both cases.
for(const alwaysOn of [true,false]) {
  const pending = deferred()
  let ready = false
  const b = await bench({ result: () => ready ? panel : pending.promise })
  try {
    await b.table('worldbook').put(`${b.session.id}__route`, { id:'route',name:'远方',keywords:['高原'],alwaysOn,content: 'old rule' })
    b.begin(); const end = b.finish()
    await b.emit('session/event', b.session, end)
    await b.table('worldbook').put(`${b.session.id}__route`, { id:'route',name:'远方',keywords:['高原'],alwaysOn,content: 'new rule' })
    pending.resolve(panel); await drain()
    assert.equal(b.current(), undefined, 'old rule snapshot cannot publish after a rule edit')
    ready = true
    await b.emit('session/event', b.session, end)
    assert.ok(b.current())
    const hash = b.current().provenance.fixedContextHash
    await b.table('worldbook').put(`${b.session.id}__route`, { id:'route',name:'远方',keywords:['高原'],alwaysOn,content: 'newest rule' })
    await b.emit('session/event', b.session, end)
    assert.notEqual(b.current().provenance.fixedContextHash, hash, 'completed result must refresh when fixed rules change')
    assert.equal(b.calls.length,3,'one worker for each admitted version, without an intermediate stale retry')
    assert.equal(b.calls[2].user.includes('newest rule'),alwaysOn)
    assert.equal(b.generations().at(-1).state,'completed')
  } finally { pending.resolve(panel); await drain(); b.dispose() }
}

// Restored legacy durable inputs remain readable after tool retirement.
{
  const b = await bench()
  try {
    await b.table('branch').put(`tavern_policy__${b.session.id}`, {schemaVersion:1,revision:1,allMain:true,routes:{}})
    b.begin()
    assert.equal(b.tools.has('rp_status_set'),false)
    await b.table('status').put(b.session.id+'__input-1', {
      schemaVersion:1,sessionId:b.session.id,branchId:b.session.id,turnId:1,userSeq:1,
      userHash:createHash('sha256').update('走入庭院 1').digest('hex'),panel,
      provenance:{actualRoute:{provider:'fixture-main',model:'fixture-main'},execution:'inline',inputKind:'tool'}
    })
    await b.emit('session/event', b.session, b.finish())
    assert.equal(b.current().panel.html, html)
    assert.equal(b.current().provenance.inputKind, 'tool')
    assert.equal(b.calls.length, 0)
    assert.equal(b.generations().length, 1)
  } finally { b.dispose() }
}

// An actual prepared turn can publish status while Phase B remains pending.
// Release the blocked workers only after the assertion, so this tests ordering
// rather than merely checking that a status-related function exists.
{
  const memory = deferred()
  const b = await bench({ otherResult: request =>
    /正史记录员|连续性检查员/.test(request.system) ? memory.promise : {} })
  try {
    b.begin()
    const messages = [{ id: 'u1', role: 'user', source: { kind: 'user' }, content: text('走入庭院 1') }]
    await b.emit('agent/pre-step', { agent: { session: b.session }, messages, turn: 1, step: 1 }, async () => ({ kind: 'enter', messages }))
    await b.emit('session/event', b.session, b.finish())
    assert.ok(b.calls.some(request => request.system.includes('正史记录员')), 'prepared fixture must actually start Phase B')
    assert.equal(b.table('branch').get(`${b.session.id}__phaseb-1`).state, 'running')
    assert.equal(b.current().panel.html, html, 'status publishes before memory workers resolve')
    memory.resolve({ deltas: [], conflicts: [] }); await drain()
    assert.equal(b.table('branch').get(`${b.session.id}__phaseb-1`).state, 'completed')
  } finally { memory.resolve({}); await drain(); b.dispose() }
}

// Static author styling is program-owned: omission or model edits do not
// justify another model request when the dynamic HTML structure is intact.
for (const returnedHtml of [html.replace('plum','black'),html.replace(/<style>[\s\S]*?<\/style>/,'')])
{
  const b = await bench({ result: () => ({ ...panel, html: returnedHtml }) })
  try {
    b.begin(); await b.emit('session/event', b.session, b.finish())
    assert.equal(b.current()?.panel.html, html,'program restores exact author stylesheet')
    assert.equal(b.calls.length, 1, 'static CSS repair does not invoke a model')
    assert.equal(b.generations()[0].state,'completed')
  } finally { b.dispose() }
}

{
 const first=deferred(),second=deferred()
 const b=await bench({result:r=>r.user.includes('庭院剧情 2')?second.promise:first.promise})
 try {
  b.begin(1);await b.emit('session/event',b.session,b.finish(1))
  b.begin(2);await b.emit('session/event',b.session,b.finish(2))
  first.resolve(panel);await drain()
  second.resolve(panel);await drain()
  assert.equal(b.current()?.turnId,2,'older status completing first cannot invalidate the newer frozen input basis')
  await b.emit('agent/status',{agent:{session:b.session},status:'idle'})
  assert.equal(b.calls.length,2,'recovery must reuse completed status despite a newer available historical baseline')
 } finally {first.resolve(panel);second.resolve(panel);b.dispose()}
}

// A failed durable result write must not leak a panel. Retry commits one result.
{
  const b = await bench()
  try {
    b.begin(); const end = b.finish()
    b.table('status').fail = (_key, value) => value.state === 'completed'
    await b.emit('session/event', b.session, end)
    assert.equal(b.current(), undefined)
    assert.equal(b.generations()[0].state, 'retry')
    b.table('status').fail = null
    await b.emit('session/event', b.session, end)
    const writes = b.table('status').writes
    assert.ok(writes.findIndex(write => write.value.state === 'completed') < writes.findIndex(write => write.key.endsWith('__panel')))
    assert.equal(b.current().panel.html, html)
  } finally { b.dispose() }
}
// Cold-reader recovery backfills only the latest visible legacy turn, without
// launching one paid worker for every old chapter in an existing session.
{
 const b=await bench()
 try {
  b.begin(1);b.finish(1);b.begin(2)
  await b.state();await drain()
  assert.equal(b.calls.length,0,'opening the panel during a new story must not start a separate historical status settlement')
  await b.emit('session/event',b.session,b.finish(2))
  assert.equal(b.calls.length,1,'the latest completed story settles the unprocessed selected prefix once')
  assert.equal(b.current().turnId,2)
 } finally {b.dispose()}
}
{
  const b = await bench()
  try {
    b.begin(1); b.finish(1); b.begin(2); b.finish(2)
    await b.state(); await drain()
    assert.equal(b.current().turnId, 2)
    assert.equal(b.calls.length, 1)
  } finally { b.dispose() }
}

// A fields-only worker may not silently replace an intact author's template
// with fallback CSS. Failure remains retryable, and success clears the error.
{
  let valid = false
  const b = await bench({ result: () => valid ? panel : { fields: panel.fields } })
  try {
    b.begin(); const end = b.finish()
    await b.emit('session/event', b.session, end)
    assert.equal(b.current(), undefined)
    assert.equal(b.generations()[0].state, 'waiting-main')
    const pending = [...b.table('branch').values()].find(value => value?.kind === 'status' && value.status === 'queued')
    assert.ok(pending, 'failed dedicated worker must leave a readable native task')
    const source = await b.tools.get('rp_task_read').execute({ id: pending.id, offset: 0, maxChars: 100000 }, { agent: { session: b.session } })
    assert.equal(source.id, pending.id, 'main-loop fixture reads the queued native task by its durable id')
    assert.equal(source.generation, pending.generation)
    await b.tools.get('rp_task_submit').execute({ id: pending.id, generation: pending.generation, result: panel }, { agent: { session: b.session } })
    await b.emit('agent/status', { agent: { session: b.session }, status: 'idle' })
    assert.equal(b.current().panel.html, html)
    assert.equal(b.calls.length, 1, 'main-loop recovery must not spawn the main model again')
    valid = true
    await b.emit('session/event', b.session, end)
    assert.equal(b.current().panel.html, html)
    assert.equal(b.generations()[0].state, 'completed')
    assert.equal(b.generations()[0].error, null)
    assert.equal(b.generations()[0].attempt, 2)
  } finally { b.dispose() }
}

// Commit a result before publishing the current-panel pointer. Retry a failed
// pointer write (including restart) from that result, without another worker.
{
  const b = await bench()
  let restored
  try {
    b.begin(); const end = b.finish()
    b.table('status').fail = key => key.endsWith('__panel')
    await b.emit('session/event', b.session, end)
    assert.equal(b.current(), undefined)
    assert.equal(b.generations()[0].state, 'completed')
    assert.equal(b.generations()[0].result.panel.html, html)
    b.table('status').fail = null
    b.dispose()
    restored = await bench({ tables: b.tables })
    restored.session.records=structuredClone(b.session.records)
    restored.session.surface=structuredClone(b.session.surface)
    restored.session.seq=b.session.seq
    await ensureSessionHistory(restored.session)
    await restored.emit('agent/status', { agent: { session: restored.session }, status: 'idle' })
    assert.equal(restored.current().panel.html, html)
    assert.equal(restored.calls.length, 0, 'restart reuses the committed result')
  } finally { if (restored) restored.dispose(); else b.dispose() }
}

// Changing the selected surface while the worker is in flight fences both
// the durable result and its publication. Audit history remains untouched.
{
  const gate = deferred()
  const b = await bench({ result: () => gate.promise })
  try {
    b.begin(); const end = b.finish()
    await b.emit('session/event', b.session, end)
    const audit = structuredClone(b.session.records)
    b.session.surface.nodes = [1]
    gate.resolve(panel); await drain()
    assert.equal(b.current(), undefined)
    assert.equal(b.generations()[0].state, 'stale')
    assert.deepEqual(b.session.records, audit)
  } finally { b.dispose() }
}

// The idle compatibility path drains every completed turn, even with no live
// snapshots, and faster newer workers cannot be overwritten by older results.
{
  const first = deferred()
  const b = await bench({ result: request => JSON.parse(request.user.match(/当前分支状态依据、已提交前置状态及待结算剧情：[\s\S]*?<rp-content:[a-f0-9]{36,64}>\n([^\n]+)/)[1]).selectedStorySinceStatus.at(-1).text === '庭院剧情 1' ? first.promise : panel })
  try {
    await b.emit('agent/status', { agent: { session: b.session }, status: 'running' })
    b.begin(1); b.finish(1); b.begin(2); b.finish(2)
    await b.emit('agent/status', { agent: { session: b.session }, status: 'idle' })
    assert.equal(b.current().turnId, 2)
    first.resolve(panel); await drain()
    assert.equal(b.current().turnId, 2)
    assert.equal(b.generations().filter(v => v.state === 'completed').length, 2)
  } finally { b.dispose() }
}

// Explicit defaults are permitted only without a usable author template.
for (const templateHtml of ['', '<style>broken CSS']) {
  const b = await bench({ result: () => ({ fields: panel.fields }) })
  try {
    await b.table('status').put(`${b.session.id}__spec`, { text: '显示位置', templateHtml })
    b.begin(); await b.emit('session/event', b.session, b.finish())
    assert.match(b.current().panel.html, /庭院/)
    assert.equal(b.current().provenance.templateKind, templateHtml ? 'damaged' : 'missing')
  } finally { b.dispose() }
}

// Scene inputs must be at or before the status source turn. Later scene
// commits cannot leak backwards when queued workers run in a different order.
for (const sceneSeq of [1, 99]) {
  const b = await bench()
  try {
    b.begin(); const end = b.finish()
    await b.table('scene').put(`${b.session.id}__current`, { place: 'SCENE_EVIDENCE', updatedAtSeq: sceneSeq, sessionId: b.session.id })
    await b.emit('session/event', b.session, end)
    const prompt = b.calls.find(request => request.system.includes('状态栏渲染生成器')).user
    assert.equal(prompt.includes('SCENE_EVIDENCE'), sceneSeq === 1)
  } finally { b.dispose() }
}

// Reads must fence already-published records after a selected user is removed,
// not just reject workers which happened to be in flight during the mutation.
{
  const b = await bench()
  try {
    b.begin(); await b.emit('session/event', b.session, b.finish())
    assert.ok(b.current())
    b.session.surface.nodes = [2]
    const state = await b.state()
    assert.equal(state.statusPanel, null)
    assert.equal(state.statusGeneration.state, 'stale')
  } finally { b.dispose() }
}

// Maintenance shares the transaction, and cannot report success because an
// earlier result with the same trigger id still exists after publication fails.
{
  let title = 'before'
  const b = await bench({ result: () => ({ ...panel, title }) })
  const maintenance = async action => (await b.routes.get('/api/roleplay/maintenance').fetch(new Request('https://fixture.test/api/roleplay/maintenance', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sessionId: b.session.id, action }),
  }))).json()
  try {
    b.begin(); await b.emit('session/event', b.session, b.finish())
    title = 'after'
    b.table('status').fail = key => key.endsWith('__panel')
    await maintenance('status-rebuild'); await drain()
    assert.equal((await maintenance('status')).job.state, 'failed')
    assert.equal(b.current().panel.title, 'before')
    b.table('status').fail = null
    await b.emit('agent/status', { agent: { session: b.session }, status: 'idle' })
    assert.equal(b.current().panel.title, 'after')
    assert.equal(b.calls.length, 2, 'publication retry reuses the maintenance result')
  } finally { b.dispose() }
}

{
  const b = await bench()
  try {
    b.begin(); await b.emit('session/event', b.session, b.finish(1, 'error'))
    await b.emit('agent/status', { agent: { session: b.session }, status: 'idle' })
    assert.equal(b.current(), undefined)
    assert.equal(b.calls.length, 0)
  } finally { b.dispose() }
}
console.log('status-obligation=ok (native hooks, tool input, author template, retries, restart, branch fence, publication order)')

// Each later completed turn must replace the prior superseded decision. The
// first turn alone cannot detect an update callback that keeps answered cards.
{
  const b = await bench({ otherResult: () => ({}) })
  try {
    await b.table('branch').put(`tavern_policy__${b.session.id}`, {schemaVersion:1,revision:1,allMain:false,routes:{decision:{provider:'fixture-main',model:'fixture-main'}}})
    for (const turn of [1, 2]) {
      await b.emit('agent/status', { agent: { session: b.session }, status: 'running' })
      b.begin(turn)
      const messages = [{ id: `u${turn}`, role: 'user', source: { kind: 'user' }, content: text(`走入庭院 ${turn}`) }]
      await b.emit('agent/pre-step', { agent: { session: b.session }, messages, turn, step: 1 }, async () => ({ kind: 'enter', messages }))
      const user=b.session.records.findLast(e=>e.type==='user/message')
      await b.table('status').put(b.session.id+'__input-'+turn, {schemaVersion:1,sessionId:b.session.id,branchId:b.session.id,turnId:turn,userSeq:user.seq,userHash:createHash('sha256').update(user.data.message?.content?.[0]?.text??user.data.content?.[0]?.text??'').digest('hex'),panel:{...panel,options:[{label:'行动 '+turn}]},provenance:{actualRoute:{provider:'fixture-main',model:'fixture-main'},execution:'inline',inputKind:'tool'}})
      await b.emit('session/event', b.session, b.finish(turn))
      const decision = b.table('decision').get(`${b.session.id}__current`)
      assert.equal(decision.turnId, turn, 'a superseded earlier decision must not block a new turn')
      assert.equal(decision.answered, false)
      assert.equal(decision.options[0].label, `行动 ${turn}`)
    }
  } finally { b.dispose() }
}
console.log('decision-turn-publication=ok (later turn replaces superseded decision)')
}
{
  // Exercise the actual status transaction at its existing dependency boundary.
  // Model execution and storage failures are fixture inputs; Native permissions,
  // full Core hooks and Session ownership are qualified by the Native caller.
  const { installMvuNativeDataTestDependencies } = await import('./mvu-native-data-test-dependencies-fixture.mts')
  const releaseNativeDataDependencies = await installMvuNativeDataTestDependencies()
  try {
  const { createRoleplayStatus } = await import('../lib/core/roleplay-status.js')
  const { createRoleplayMvuSchemaMaintenance } = await import('../lib/core/roleplay-mvu-schema-maintenance.js')
  const { mvuSchemaMaintenanceBasisKey } = await import('../lib/core/roleplay-mvu-schema-maintenance-types.js')
  const { taskCancellation } = await import('../lib/core/roleplay-decision.js')
  const { InlinePending } = await import('../lib/core/tavern-tasks.js')
  function statusBench({ tables, session, result = () => panel, resolveSelection, schemaMaintenance } = {}) {
    const T = tables ?? Object.fromEntries(['status','branch','scene','cards','worldbook','rules'].map(name => [name,new Table()]))
    const currentSession = session ?? {id:'status-recovery',header:{agentPreset:'roleplay'},events:[],surface:{nodes:[]},seq:0}
    if (!T.status.has(`${currentSession.id}__spec`)) T.status.set(`${currentSession.id}__spec`,structuredClone(spec))
    const cleanups=[], calls=[]
    const selection={execution:'spawn',main:{provider:'fixture',model:'main'},actualRoute:{provider:'fixture',model:'status'}}
    const owner=createRoleplayStatus({
      ctx:{get(){},effect(fn){cleanups.push(fn())}},T,
      cfg:{statusRetryMs:60000},DEFAULT_CONFIG:{statusWorkerTimeoutMs:60000},STATUS_SYSTEM:'fixture status',
      cloneBranchRecord:structuredClone,storyBranchIsActive:()=>true,taskCancellation,schemaMaintenance,
      ensureBranch:async()=>{},modelPolicy:{resolve:()=>resolveSelection?resolveSelection(selection):selection},
      sameModelRoute:(a,b)=>a?.provider===b.provider&&a?.model===b.model,
      retrieveWorldbook:async()=>({text:''}),resolveRoute:session=>({session}),
      llmJson:async(_ctx,_route,options)=>{
        calls.push(options)
        options.onAdmission(null)
        const value=options.validate(await result(options,calls.length))
        options.onResult({id:`fixture-status-${calls.length}`,generation:1,actualRoute:selection.actualRoute,execution:'spawn'})
        return value
      },importRecordKey:(id,importId)=>`${id}__import-${importId}`,spanText:()=>'',
    })
    const append=(type,data,surfaceOp)=>{
      const event={seq:currentSession.seq++,type,data,surfaceOp}
      currentSession.events.push(event)
      if(surfaceOp==='append')currentSession.surface.nodes.push(event.seq)
      return event
    }
    const begin=turn=>{append('turn/start',{turn});append('user/message',{id:`u${turn}`,source:{kind:'user'},content:text(`行动 ${turn}`)},'append')}
    const finish=turn=>{
      const event=append('assistant/message',{turn,message:{id:`a${turn}`,content:text(`剧情 ${turn}`)}},'append')
      append('turn/end',{turn,reason:{kind:'completed'}})
      return event
    }
    return {T,session:currentSession,owner,calls,begin,finish,
      panel:()=>owner.selectedStatusRecord(currentSession),
      records:()=>[...T.status.values()].filter(value=>value.trigger?.kind==='turn-end'),
      recover:(admitRecovery,via='agent/idle')=>Promise.all(owner.recoverStatusObligations(currentSession,via,undefined,admitRecovery)),
      dispose:()=>cleanups.reverse().forEach(fn=>fn?.())}
  }
  // A reopened schema story is already owned by numerical maintenance. A
  // missing legacy row at the same address must never start legacy recovery.
  {
    const schemaRows=new Table()
    const schema=createRoleplayMvuSchemaMaintenance({table:schemaRows,work:()=>undefined})
    const b=statusBench({schemaMaintenance:schema.handles})
    try {
      const routeReads=[]
      for(const turn of [1,2]) {
        b.begin(turn)
        const event=b.finish(turn)
        schemaRows.set(mvuSchemaMaintenanceBasisKey(b.session.id,event.seq),{turn,canonical:{seq:event.seq}})
      }
      await b.recover(()=>{routeReads.push('source');return true},'session-resume')
      assert.deepEqual(routeReads,[],'a settled schema story must not require legacy source admission')
      assert.equal(b.calls.length,0)
      assert.deepEqual(b.records(),[])
    } finally {b.dispose()}
  }
  // A genuinely missing legacy row still needs current Source permission.
  {
    const b=statusBench()
    try {
      b.begin(1);b.finish(1)
      let checks=0
      await b.recover(()=>{checks++;return false},'session-resume')
      assert.equal(checks,1)
      assert.equal(b.calls.length,0,'management-only input cannot start recovery over old prose')
      assert.equal(b.panel(),null)
      await b.recover(()=>{checks++;return true},'session-resume')
      assert.equal(checks,2)
      assert.equal(b.calls.length,1)
      assert.equal(b.panel().turnId,1)
      await b.recover(()=>{checks++;return true},'session-resume')
      assert.equal(checks,2,'a matching published result needs no new source admission')
      assert.equal(b.calls.length,1)
    } finally {b.dispose()}
  }
  // An earlier pending task must stay untouched once a newer panel settles
  // the prefix. Both durable results come from the real transaction.
  {
    const b=statusBench({result:(_options,call)=>{if(call===1)throw new InlinePending('historical');return panel}})
    try {
      b.begin(1);await b.owner.runStatusObligation(b.session,b.finish(1),'session/event')
      const historical=structuredClone(b.records()[0])
      assert.equal(historical.state,'waiting-main')
      b.owner.statusRunStartSeq.set(b.session.id,b.session.seq-1)
      b.begin(2);await b.owner.runStatusObligation(b.session,b.finish(2),'session/event')
      const current=structuredClone(b.panel())
      assert.equal(current.turnId,2)
      await b.recover()
      assert.equal(b.calls.length,2,'idle must not restart a historical pending worker')
      assert.deepEqual(b.records().find(row=>row.trigger.id===historical.trigger.id),historical)
      assert.deepEqual(b.panel(),current)
    } finally {b.dispose()}
  }
  // Cold recovery settles only the latest completed turn. While a new Story
  // is running, it waits for that Story rather than backfilling the old tail.
  {
    const b=statusBench()
    try {
      b.begin(1);b.finish(1);b.begin(2)
      await b.recover();assert.equal(b.calls.length,0)
      b.finish(2);await b.recover()
      assert.equal(b.calls.length,1);assert.equal(b.panel().turnId,2)
    } finally {b.dispose()}
  }
  // Latest pending work remains recoverable on idle.
  {
    const b=statusBench({result:(_options,call)=>{if(call===1)throw new InlinePending('latest');return panel}})
    try {
      b.begin(1);await b.owner.runStatusObligation(b.session,b.finish(1),'session/event')
      assert.equal(b.records()[0].state,'waiting-main')
      await b.recover()
      assert.equal(b.calls.length,2);assert.equal(b.panel().turnId,1)
    } finally {b.dispose()}
  }
  // Cold reads and idle may recover the original obligation, but an edited
  // Source cannot turn either completed or pending work into a new generation.
  for (const changed of ['latest','earlier']) for (const pending of [false,true]) {
    const b=statusBench({result:()=>{if(pending)throw new InlinePending('edited-source');return panel}})
    let restored
    try {
      let earlier
      if(changed==='earlier'){b.begin(1);earlier=b.finish(1)}
      const turn=earlier?2:1
      b.begin(turn)
      const event=b.finish(turn)
      await b.owner.runStatusObligation(b.session,event,'session/event')
      const original=structuredClone(b.records()[0])
      assert.equal(original.state,pending?'waiting-main':'completed')
      const previousPanel=structuredClone(b.panel())
      const edited=earlier??event
      edited.data.message.content=text('修改后的剧情 1')
      b.dispose()
      restored=statusBench({tables:b.T,session:b.session})
      const writes=b.T.status.writes.length
      await Promise.all(restored.owner.recoverStatusObligations(restored.session,'session-resume'))
      await restored.recover()
      assert.equal(restored.calls.length,0,'Source drift cannot admit a replacement status task during recovery')
      if(changed==='latest') {
        assert.equal(restored.panel(),null,'the old result cannot publish for edited prose')
        assert.equal(restored.owner.selectedStatusGeneration(restored.session).state,'stale')
      }else {
        // This fixture changes raw history without the real edit owner's
        // panel retirement; recovery must leave that separate owner untouched.
        assert.deepEqual(restored.panel(),previousPanel)
      }
      assert.deepEqual(restored.records()[0],original,'the old obligation and pending generation stay available')
      assert.equal(b.T.status.writes.length,writes,'recovery preserves the old durable facts')

      await restored.owner.runStatusObligation(restored.session,event,'explicit-rebuild',{force:true})
      assert.equal(restored.calls.length,1,'explicit rebuilding may settle the edited Source')
      assert.equal(restored.panel().turnId,turn)
      assert.equal(restored.owner.selectedStatusGeneration(restored.session).state,'completed')

      await b.T.status.delete(`${restored.session.id}__spec`)
      restored.begin(turn+1)
      await restored.owner.runStatusObligation(restored.session,restored.finish(turn+1),'session/event')
      assert.equal(restored.calls.length,2,'a new Story retains ordinary default status generation')
      assert.equal(restored.panel().turnId,turn+1)
    } finally {if(restored)restored.dispose();else b.dispose()}
  }
  // An idle-only compatibility feed still drains both turns from this run,
  // and the later result keeps the panel when the earlier worker finishes last.
  {
    const first=deferred(),b=statusBench({result:(_options,call)=>call===1?first.promise:panel})
    try {
      b.owner.statusRunStartSeq.set(b.session.id,-1)
      b.begin(1);b.finish(1);b.begin(2);b.finish(2)
      const jobs=b.owner.recoverStatusObligations(b.session,'agent/idle')
      await jobs[1];assert.equal(b.panel().turnId,2)
      first.resolve(panel);await jobs[0]
      assert.equal(b.calls.length,2);assert.equal(b.panel().turnId,2)
      assert.equal(b.records().filter(row=>row.state==='completed').length,2)
    } finally {first.resolve(panel);b.dispose()}
  }
  // Restart retries a failed panel pointer from the durable completed result,
  // keeping model execution at zero for the replay.
  {
    const b=statusBench();let restored
    try {
      b.T.status.fail=key=>key.endsWith('__panel')
      b.begin(1);await b.owner.runStatusObligation(b.session,b.finish(1),'session/event')
      assert.equal(b.records()[0].state,'completed');assert.equal(b.panel(),null)
      b.T.status.fail=null;b.dispose()
      restored=statusBench({tables:b.T,session:b.session})
      let admissions=0
      await restored.recover(()=>{admissions++;return true},'session-resume')
      assert.equal(admissions,1,'a completed result still needs its missing panel pointer published')
      assert.equal(restored.calls.length,0);assert.equal(restored.panel().turnId,1)
    } finally {if(restored)restored.dispose();else b.dispose()}
  }
  // A route-resolution failure happens before any semantic input or model
  // request exists. Its minimal retry record still needs a first admission.
  {
    const b=statusBench({resolveSelection:()=>{throw Error('fixture-model-selection-unavailable')}})
    let restored
    try {
      b.begin(1);await b.owner.runStatusObligation(b.session,b.finish(1),'session/event')
      const pending=b.records()[0]
      assert.equal(pending.state,'retry');assert.equal(pending.inputBasis,undefined)
      assert.equal(b.calls.length,0)
      b.dispose();restored=statusBench({tables:b.T,session:b.session})
      await Promise.all(restored.owner.recoverStatusObligations(restored.session,'session-resume'))
      assert.equal(restored.calls.length,1,'a pre-admission failure remains recoverable after restart')
      assert.equal(restored.records()[0].state,'completed');assert.equal(restored.panel().turnId,1)
    } finally {if(restored)restored.dispose();else b.dispose()}
  }
  console.log('status-recovery=ok (12 cases: schema-owned and missing legacy, historical pending, cold latest, current pending, latest/earlier edit completed/pending, multi-turn idle, pointer restart, pre-admission restart)')
  } finally {
    releaseNativeDataDependencies()
  }
}
