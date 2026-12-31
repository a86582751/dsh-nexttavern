import assert from 'node:assert/strict'
import fs from 'node:fs'
import {registerHooks} from 'node:module'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
import { createRoleplayActions } from '../lib/ui/session-actions.js'
import { installSchemaTestDependencies } from './mvu-schema-test-dependencies-fixture.mts'
import { resolveConversationExecution } from '../lib/ui/conversation-projection.js'
import { createConversationPresentation } from '../lib/ui/conversation-presentation.js'
const source=['../lib/ui/client.js','../lib/ui/conversation-presentation.js'].map(file=>fs.readFileSync(new URL(file,import.meta.url),'utf8')).join('\n')
const defaults={resolveActiveSessionId:()=>null,isRoleplaySession:()=>false,
  wakeSessionForState:async()=>true,invalidateState:()=>{},acceptConversations:()=>{},loadConversations:async()=>{},toast:()=>{},
  sessionsService:{},wait:async()=>{}}
for(const target of [undefined,null,{view:'chat'},{draft:17,view:'chat'},{draft:'保留目标分支未发送草稿',view:'chat'}]){
  const saved=new Map([['dsh.conversation.source',JSON.stringify({draft:'不要复制源草稿',view:'roleplay-reader',viewRequest:{view:'chat'}})]])
  if(target!==undefined)saved.set('dsh.conversation.target',JSON.stringify(target))
  let opened=false
  const actions=createRoleplayActions({...defaults,
    storage:{getItem:key=>saved.get(key)??null,setItem:(key,value)=>saved.set(key,value)},
    resolveActiveSessionId:()=> 'target', isRoleplaySession:()=>true,
    fetch:async(url,options)=>{const body=JSON.parse(options.body);assert.equal(body.action,'select-worldline');assert.equal(body.sessionId,'target');return {ok:true,text:async()=>'{"ok":true}'}},
    acceptConversations:()=>{},
    openSession(id){
      const value=JSON.parse(saved.get(`dsh.conversation.${id}`))
      // Native alpha.3 SessionInputShell.setDraft calls text.replace directly.
      assert.equal(typeof value.draft,'string','view transfer must initialize the native conversation draft before opening a fresh branch')
      value.draft.replace(/placeholder/g,'')
      opened=true
    },
  })
  await actions.openSessionPreservingView('target','source')
  assert.ok(opened)
  const value=JSON.parse(saved.get('dsh.conversation.target'))
  assert.equal(value.draft,typeof target?.draft==='string'?target.draft:'')
  assert.equal(value.view,'roleplay-reader')
  assert.equal(value.viewRequest,null)
}
console.log('conversation-view-state=ok (new/partial store, target draft preserved, source draft excluded)')

// Bootstrap can run before the session catalog knows the active id. The
// incomplete records previously written by view transfer still need repair.
{
  const saved=new Map([['dsh.conversation.target',JSON.stringify({view:'roleplay-reader',viewRequest:null})]])
  createRoleplayActions({...defaults,
    storage:{getItem:key=>saved.get(key)??null,setItem:(key,value)=>saved.set(key,value),
      get length(){return saved.size},key:index=>[...saved.keys()][index]},
    resolveActiveSessionId:()=>null,isRoleplaySession:()=>false,sessionsService:{},
  })
  assert.equal(JSON.parse(saved.get('dsh.conversation.target')).draft,'','startup repair must not depend on an already loaded active-session catalog')
}

// Draft/view remain local to the browser, but a refreshed worldline always
// follows the server's durable active selection rather than tab storage.
{
  const catalog = { schemaVersion:1, worldlines:{oldTab:{conversationId:'root',status:'ready'},serverCurrent:{conversationId:'root',status:'ready'}}, conversations:{root:{activeSessionId:'serverCurrent'}} }
  const staleSessionStorage = { activeSessionIdByConversation:{root:'oldTab'} }
  assert.equal(resolveConversationExecution('root',catalog,staleSessionStorage),'serverCurrent','refresh ignores a stale tab-private worldline choice')
  assert.doesNotMatch(source,/sessionStorage|dsh\.tavern\.worldline-selection/,'worldline selection is not persisted in browser storage')
  assert.match(source,/browserProps\.open\(active\)/,'catalog readiness reconciles a stale native current session to the server selection')
}

function actionHarness(handler, options={}) {
  const calls=[],events=[],waits=[]
  let time=1000
  const binding={session:{getSnapshot:()=>({running:!!options.running}),
    projections:{faceOf:()=>({getSnapshot:()=>({selected:{provider:'p',model:'m',reasoningEffort:'high'}})})},
    beginSubmission:body=>{events.push(['begin',body]);return {requestId:'request',abandon:()=>events.push(['abandon'])}},
    prompt:async(...args)=>{events.push(['prompt',...args]);return options.prompt?options.prompt():{ok:true,value:{}}}}}
  const controller=createRoleplayActions({...defaults,
    resolveActiveSessionId:()=> 'source',isRoleplaySession:()=>true,
    now:()=>time,wait:async ms=>{waits.push(ms);time+=ms},
    storage:{length:0,key:()=>null,getItem:()=>null,setItem:()=>{}},
    openSession:id=>events.push(['open',id]),
    sessionsService:{async using(id,options,operation){
      assert.equal(options.source,'nexttavernAction')
      events.push(['retain',id])
      try {return await operation({binding})} finally {events.push(['release',id])}
    },refresh:async()=>events.push(['refresh'])},
    remoteSession:{selectModel:async data=>{events.push(['model',data]);return {ok:true,value:{}}}},
    wakeSessionForState:async id=>{events.push(['wake',id]);return true},
    invalidateState:id=>events.push(['invalidate',id]),loadConversations:async()=>events.push(['catalog']),
    acceptConversations:data=>events.push(['accept',data]),
    fetch:async(url,init)=>{
      const body=JSON.parse(init.body);calls.push(body)
      const result=await handler(body,calls,url)
      if(result instanceof Error)throw result
      const status=result?.http??200
      const raw=result?.raw??JSON.stringify(result??{ok:true})
      return {ok:status>=200&&status<300,status,text:async()=>raw,json:async()=>JSON.parse(raw)}
    }})
  return {controller,calls,events,waits}
}
const registration={operationId:'operation',childSessionId:'child',requestId:'request',promptText:'story'}
for(const failure of [
  {protocolFailure:{code:'REQUEST_MATERIAL_ROLE_POSITION_REJECTED',requestDispatched:true,recovery:'clean-worldline',
    reason:'System messages must be first'}},
  {incompleteTurnRecovery:{code:'INPUT_COMPLETION_TURN_NOT_COMPLETED',attemptId:'partial-input'}},
  {ending:'completed',storySeq:42,incompleteTurnRecovery:{code:'INPUT_TERMINAL_WRITE_UNCONFIRMED',attemptId:'unsettled-story'},
    pendingPlayer:{messageId:'retained-action',text:'The input that generated the retained Story.'}},
  {presetFailure:{code:'COMMUNITY_PRESET_STOP_UNSUPPORTED',requestDispatched:false},pendingPlayer:{text:'Player action'}},
  {inputFailure:{code:'STORY_ARCHIVE_INTERRUPTED',requestDispatched:false,archive:{status:'failed',turnStartSeq:9}},
    stage:'paused',pendingPlayer:{messageId:'archive-player',text:'Save this action.',attachmentCount:0}},
  {inputFailure:{code:'PROMPT_TRANSFORM_LIMIT',requestDispatched:false},stage:'paused',
    pendingPlayer:{messageId:'unsent-player',text:'Keep my original action.\nSecond line.',attachmentCount:1}},
  {inputFailure:{code:'TEMPLATE_PARENT_TIMEOUT',requestDispatched:false},stage:'paused',
    pendingPlayer:{messageId:'template-player',text:'A fresh start.',attachmentCount:0}},
  {inputFailure:{code:'AUTHOR_HOST_HISTORY_UNAVAILABLE',requestDispatched:false},stage:'paused',
    pendingPlayer:{messageId:'historical-player',text:'Wait for the next train.',attachmentCount:0}},
  {inputFailure:{code:'AUTHOR_HOST_HISTORY_UNAVAILABLE',requestDispatched:false},retryPublishedTurn:16,stage:'paused'},
  {inputFailure:{code:'TEMPLATE_PARENT_TIMEOUT',requestDispatched:false},retryPublishedTurn:12,stage:'paused'},
  {presetFailure:{code:'COMMUNITY_PRESET_STOP_UNSUPPORTED',requestDispatched:false},retryPublishedTurn:13},
  {readerRequired:true,retryPublishedTurn:14,stage:'paused'},
  {inputFailure:{code:'TEMPLATE_PARENT_TIMEOUT',requestDispatched:false},retryPublishedTurn:null,stage:'paused'},
  {inputFailure:{code:'STORY_ARCHIVE_INTERRUPTED',requestDispatched:false,archive:{status:'failed',turnStartSeq:9}},
    stage:'paused',retryPublishedTurn:15},
]){
  const closeDependencies=installSchemaTestDependencies()
  let createActivityComponents
  try {({createActivityComponents}=await import('../lib/ui/activity-view.js'))}
  finally {closeDependencies()}
  let preparedOnServer=false
  const h=actionHarness((body,_calls,url)=>{
    if(body.action==='retry-published-input'){
      assert.equal(url,'/api/roleplay/activity')
      if(body.turnStartSeq===12&&_calls.length===1)return {http:409,ok:false,error:'保存结果尚未确认'}
      return {ok:true}
    }
    if(body.action==='retry-archive'){
      assert.equal(body.turnStartSeq,9)
      assert.equal(body.sessionId,'source')
      return {ok:true,job:{id:'archive',kind:'retry-archive',state:'running'}}
    }
    if(body.action==='current-clean-branch-status')return preparedOnServer
      ?{ok:true,status:'ready',childSessionId:'clean-child'}:{ok:true,status:null}
    if(body.action==='inspect-clean-branch')return {ok:true,operationId:'clean-operation',revision:'observed'}
    if(body.action==='prepare-clean-branch'){
      preparedOnServer=true
      return {ok:true,status:'ready',childSessionId:'clean-child'}
    }
    assert.equal(body.action,'select-worldline')
    assert.equal(body.sessionId,'clean-child')
    return {ok:true}
  })
  const state=[],effects=[]
  let hook=0
  const React={createElement:(type,props,...children)=>({type,props,children}),useEffect:effect=>effects.push(effect),
    useRef:current=>({current}),useCallback:callback=>callback,useSyncExternalStore:(_subscribe,read)=>read(),
    useState:value=>{const index=hook++;if(!(index in state))state[index]=value
      return [state[index],next=>{state[index]=typeof next==='function'?next(state[index]):next}]}}
  const activity={sessionId:'source',running:false,...failure}
  const {ActivityBanner,DeferredPlayerInput}=createActivityComponents({React,isRoleplaySession:()=>true,peekState:()=>({activity}),
    retryStoryArchive:h.controller.retryStoryArchive,
    retryPublishedInput:h.controller.retryPublishedInput,
    prepareCleanWorldline:h.controller.prepareCleanWorldline,
    readCleanWorldline:h.controller.readCleanWorldline,
    openPreparedWorldline:h.controller.openSessionPreservingView})
  const renderBanner=()=>{
    hook=0
    return ActivityBanner({activity,awaitingActivity:failure.ending==='completed'})
  }
  const button=label=>renderBanner().children.find(node=>node?.props?.className==='rp-protocol-failure-actions').children
    .find(node=>node?.type==='button'&&node.children.includes(label))
  if(failure.retryPublishedTurn!==undefined) {
    const label='用原消息继续生成'
    if(activity.inputFailure?.archive){
      assert.equal(button(label),undefined)
      assert.ok(button('重试剧情归档'))
      activity.inputFailure.archive.status='completed'
    }
    const banner=renderBanner(),inline=DeferredPlayerInput({sessionId:'source'})
    assert.ok(inline.children.some(node=>node?.type===ActivityBanner))
    assert.match(JSON.stringify(banner),/原消息已在对话中/)
    assert.doesNotMatch(JSON.stringify(banner),/手动发送|手动重发|复制保留/)
    if(failure.retryPublishedTurn===null){
      assert.equal(button(label),undefined)
      assert.match(JSON.stringify(banner),/当前无法/)
      assert.equal(h.calls.length,0)
      continue
    }
    if(failure.inputFailure?.code==='AUTHOR_HOST_HISTORY_UNAVAILABLE')
      assert.match(JSON.stringify(banner),/作者执行环境.*支持这份存档的酒馆版本.*原消息已在对话中/)
    if(activity.presetFailure)assert.ok(button('切换主模型渠道'))
    if(activity.readerRequired){
      hook=0
      const fromChat=ActivityBanner({activity,openReader:()=>{}})
      assert.match(JSON.stringify(fromChat),/打开酒馆/)
      assert.doesNotMatch(JSON.stringify(fromChat),/用原消息继续生成/)
    }
    assert.equal(h.calls.length,0)
    const request=button(label).props.onClick()
    assert.equal(button('正在继续…').props.disabled,true)
    await request
    assert.deepEqual(h.calls,[{sessionId:'source',action:'retry-published-input',turnStartSeq:failure.retryPublishedTurn}])
    assert.deepEqual(h.events.map(row=>row[0]),['retain','release'],'no new prompt or draft is submitted')
    if(failure.retryPublishedTurn===12){
      assert.match(JSON.stringify(renderBanner()),/保存结果尚未确认/)
      assert.equal(button(label).props.disabled,false)
      await button(label).props.onClick()
      assert.doesNotMatch(JSON.stringify(renderBanner()),/保存结果尚未确认/)
      assert.deepEqual(h.calls[1],h.calls[0])
    }
    continue
  }
  if(failure.inputFailure) {
    const banner=renderBanner(),inline=DeferredPlayerInput({sessionId:'source'})
    assert.equal(banner.props.role,'alert')
    if(failure.inputFailure.archive){
      assert.match(JSON.stringify(banner),/剧情归档.*本轮主剧情请求尚未发出/)
      await button('重试剧情归档').props.onClick()
      assert.deepEqual(h.calls,[{sessionId:'source',action:'retry-archive',turnStartSeq:9}])
      Object.assign(activity.inputFailure,{archive:{status:'running',turnStartSeq:9}})
      assert.equal(button('归档中…').props.disabled,true)
      Object.assign(activity.inputFailure,{archive:{status:'completed',turnStartSeq:9}})
      assert.equal(button('重试剧情归档'),undefined)
      assert.match(JSON.stringify(renderBanner()),/归档已完成.*手动/)
    }else if(failure.inputFailure.code==='AUTHOR_HOST_HISTORY_UNAVAILABLE'){
      assert.match(JSON.stringify(banner),/作者执行环境.*本轮主剧情请求尚未发出.*仍可查看旧剧情.*手动发送/)
    }else if(failure.inputFailure.code==='TEMPLATE_PARENT_TIMEOUT'){
      assert.match(JSON.stringify(banner),/主剧情准备失败.*本轮主剧情请求尚未发出.*TEMPLATE_PARENT_TIMEOUT/)
      assert.equal(button('打开预设'),undefined)
    }else assert.match(JSON.stringify(banner),/提示词处理超出限制.*本轮主剧情请求尚未发出.*PROMPT_TRANSFORM_LIMIT.*添加附件/)
    assert.ok(inline.children.some(node=>node?.type===ActivityBanner),'ordinary chat also mounts the refusal banner')
    const bubble=inline.children.find(node=>node?.props?.className==='rp-pending-player')
    assert.equal(bubble.children[0].children[0],failure.pendingPlayer.text)
    assert.equal(button('切换主模型渠道'),undefined)
    assert.equal(button('准备干净世界线'),undefined)
    const copied=[],previous=Object.getOwnPropertyDescriptor(globalThis,'navigator')
    Object.defineProperty(globalThis,'navigator',{configurable:true,value:{clipboard:{writeText:async text=>copied.push(text)}}})
    try {await button('复制保留的文字输入').props.onClick()}
    finally {
      if(previous)Object.defineProperty(globalThis,'navigator',previous)
      else Reflect.deleteProperty(globalThis,'navigator')
    }
    assert.deepEqual(copied,[failure.pendingPlayer.text])
    for(const effect of effects)effect()
    if(failure.inputFailure.archive)assert.doesNotMatch(JSON.stringify(bubble),/手动重新发送/)
    assert.deepEqual(h.calls.map(call=>call.action),failure.inputFailure.archive?['retry-archive']:[],
      'only an explicit retry can issue a request and it never creates a branch or resends')
    continue
  }
  if(failure.presetFailure) {
    assert.ok(button('打开预设'))
    assert.ok(button('切换主模型渠道'))
    assert.ok(button('复制保留的文字输入'))
    assert.equal(button('准备干净世界线'),undefined)
    for(const effect of effects)effect()
    assert.equal(h.calls.length,0,'a local preset refusal never creates a new branch or resends input')
    continue
  }
  if(failure.ending==='completed'){
    const banner=JSON.stringify(renderBanner())
    assert.match(banner,/正文已保留.*结算结果尚未确认/)
    assert.match(banner,/排队的输入.*留在原世界线.*不会自动重发/)
    assert.doesNotMatch(banner,/没有生成可用的剧情正文/)
    assert.ok(button('复制保留的文字输入'))
  }
  assert.equal(Boolean(button('切换主模型渠道')),Boolean(failure.protocolFailure))
  assert.equal(button('切换到新世界线'),undefined)
  await button('准备干净世界线').props.onClick()
  assert.ok(!h.events.some(event=>event[0]==='open'))
  assert.ok(button('切换到新世界线'),'recovery presents a direct navigation button when the child is ready')
  state.length=0
  effects.length=0
  assert.equal(button('切换到新世界线'),undefined)
  for(const effect of effects)effect()
  await new Promise(resolve=>setImmediate(resolve))
  assert.ok(button('切换到新世界线'),'a remounted card reads the same child from the server')
  assert.equal(h.calls.filter(body=>body.action==='prepare-clean-branch').length,1)
  await button('切换到新世界线').props.onClick()
  assert.deepEqual(h.events.filter(event=>event[0]==='open'),[['open','clean-child']])
  assert.ok(!h.events.some(event=>event[0]==='prompt'||event[0]==='begin'),'opening never resends a pending input')
}
{
  let attempts=0
  const h=actionHarness(body=>{
    if(body.action==='inspect-clean-branch')return {ok:true,operationId:'held',revision:'known'}
    if(body.action==='clean-branch-status')return {ok:true,status:'prepared',childSessionId:'held-child'}
    assert.equal(body.action,'prepare-clean-branch')
    assert.equal(body.operationId,'held')
    return ++attempts===1?{http:409,ok:false,error:'CLEAN_BRANCH_CHILD_UNAVAILABLE'}:
      {ok:true,status:'ready',childSessionId:'held-child'}
  })
  await assert.rejects(h.controller.prepareCleanWorldline('source'),error=>error.operationStateUnknown===true)
  assert.deepEqual(await h.controller.prepareCleanWorldline('source'),{childSessionId:'held-child'})
  assert.equal(h.calls.filter(body=>body.action==='inspect-clean-branch').length,1)
}
{
  let inspections=0
  const h=actionHarness(body=>{
    if(body.action==='inspect-clean-branch')return {ok:true,operationId:`attempt-${++inspections}`,revision:'observed'}
    if(body.action==='clean-branch-status')return {ok:true,status:'prepared',childSessionId:'old-child'}
    assert.equal(body.action,'prepare-clean-branch')
    return body.operationId==='attempt-1'?{http:409,ok:false,error:'CLEAN_BRANCH_CHILD_UNAVAILABLE'}:
      {ok:true,status:'ready',childSessionId:'new-child'}
  })
  await assert.rejects(h.controller.prepareCleanWorldline('source','source:first'),error=>error.operationStateUnknown===true)
  assert.deepEqual(await h.controller.prepareCleanWorldline('source','source:second'),{childSessionId:'new-child'})
  assert.equal(inspections,2,'a newer failed input uses a fresh inspection in the same parent session')
}
{
  let preparations=0
  const h=actionHarness(body=>{
    if(body.action==='inspect-clean-branch')return {ok:true,operationId:'clean-operation',revision:'observed-revision'}
    assert.equal(body.action,'prepare-clean-branch')
    assert.equal(body.operationId,'clean-operation');assert.equal(body.expectedRevision,'observed-revision')
    if(++preparations===1)return Error('committed response was lost')
    return {ok:true,status:'ready',childSessionId:'clean-child',requiresPlayerInput:true,conversations:{schemaVersion:1}}
  })
  assert.deepEqual(await h.controller.prepareCleanWorldline('source'),{childSessionId:'clean-child'})
  assert.equal(h.calls.filter(body=>body.action==='inspect-clean-branch').length,1)
  assert.equal(preparations,2,'lost responses retry the same deterministic preparation')
  assert.ok(h.events.some(event=>event[0]==='catalog'))
  assert.ok(!h.events.some(event=>['prompt','begin','open','model'].includes(event[0])),
    'preparing a clean worldline never selects it, sends input or changes a model')
}
{
  let attempts=0,confirmed=false
  const h=actionHarness(body=>{
    if(body.action==='inspect-clean-branch')return {ok:true,operationId:'retained-operation',revision:'retained-revision'}
    assert.equal(body.operationId,'retained-operation')
    if(body.action==='clean-branch-status')return {ok:true,status:'prepared',childSessionId:'retained-child'}
    assert.equal(body.action,'prepare-clean-branch');assert.equal(body.expectedRevision,'retained-revision')
    attempts++
    return confirmed?{ok:true,status:'ready',childSessionId:'retained-child'}:{http:500,ok:false,error:'CLEAN_BRANCH_MODEL_FLUSH_FAILED'}
  })
  await assert.rejects(h.controller.prepareCleanWorldline('source'),error=>
    error.operationStateUnknown===true&&/重试同一操作.*原输入仍保留/.test(error.message))
  assert.equal(attempts,4)
  confirmed=true
  assert.deepEqual(await h.controller.prepareCleanWorldline('source'),{childSessionId:'retained-child'})
  assert.equal(h.calls.filter(body=>body.action==='inspect-clean-branch').length,1,
    'a later button retry resumes the retained child instead of reserving another operation')
}
{
  const h=actionHarness(body=>body.action==='inspect-clean-branch'
    ?{ok:true,operationId:'lost-ready',revision:'same-revision'}
    :body.action==='clean-branch-status'?{ok:true,status:'ready',childSessionId:'already-ready'}:Error('all write acknowledgements lost'))
  assert.deepEqual(await h.controller.prepareCleanWorldline('source'),{childSessionId:'already-ready'})
  assert.equal(h.calls.filter(body=>body.action==='prepare-clean-branch').length,4)
  assert.equal(h.calls.at(-1).action,'clean-branch-status','the existing status read recovers committed readiness')
}
{
  let inspections=0,canPrepare=false
  const h=actionHarness(body=>{
    if(body.action==='inspect-clean-branch')return {ok:true,operationId:`terminal-${++inspections}`,revision:'current'}
    if(body.action==='clean-branch-status')return {ok:false,status:'failed',childSessionId:'failed-child',error:'世界线操作已经失效，请重新发起'}
    return canPrepare?{ok:true,status:'ready',childSessionId:'new-child'}:{http:500,ok:false,error:'write failed'}
  })
  await assert.rejects(h.controller.prepareCleanWorldline('source'),error=>
    !error.operationStateUnknown&&/操作已经失效/.test(error.message))
  canPrepare=true
  assert.deepEqual(await h.controller.prepareCleanWorldline('source'),{childSessionId:'new-child'})
  assert.equal(inspections,2,'an explicitly failed operation permits a new player-requested preparation')
}
{
  const h=actionHarness(()=>({http:409,ok:false,error:'CLEAN_BRANCH_COMPLETED_BOUNDARY_MISSING'}))
  await assert.rejects(h.controller.prepareCleanWorldline('source'),/尚无已完成回合.*新建对话/)
  assert.equal(h.calls.length,1,'a missing clean boundary is a business result, not a retry')
}
{
  const calls=[]
  const actions=createRoleplayActions({...defaults,
    sessionsService:{using:async(id,options,fn)=>fn({binding:{}}),refresh:async()=>{throw Error('catalog temporarily unavailable')}},
    fetch:async(url,init)=>{
      const body=JSON.parse(init.body);calls.push(body)
      return {ok:true,status:200,text:async()=>JSON.stringify(body.action==='inspect-clean-branch'
        ?{ok:true,operationId:'ready-before-refresh',revision:'current'}
        :{ok:true,status:'ready',childSessionId:'prepared-child'})}
    }
  })
  const result=await actions.prepareCleanWorldline('source')
  assert.equal(result.childSessionId,'prepared-child')
  assert.match(result.refreshWarning,/已准备.*列表刷新失败/)
  assert.equal(calls.filter(body=>body.action==='prepare-clean-branch').length,1,'refresh failure cannot turn a committed preparation into a new mutation')
}
{
  const h=actionHarness((body,calls)=>calls.length===1?{http:404,raw:'Not mounted'}:{ok:true})
  await h.controller.branchRequest({action:'register',...registration})
  assert.equal(h.calls.length,2)
  assert.deepEqual(h.calls[0],h.calls[1],'route retry repeats the exact idempotent request')
  assert.deepEqual(h.waits,[220])
  assert.deepEqual(h.events,[['wake','child']])
}
for(const status of [404,409]) {
  const h=actionHarness(()=>({http:status,ok:false,error:'durable failure'}))
  await assert.rejects(h.controller.registerBranchOperation(registration),error=>error.status===status&&error.payload.error==='durable failure')
  assert.equal(h.calls.length,1,'JSON business errors must not retry')
}
for(const recovered of [true,false]) {
  const h=actionHarness(body=>body.action==='register'?Error('lost response'):{ok:true,status:'pending',registered:recovered})
  if(recovered)assert.equal((await h.controller.registerBranchOperation(registration)).recovered,true)
  else await assert.rejects(h.controller.registerBranchOperation(registration),error=>error.operationStateUnknown===true)
  assert.equal(h.calls.filter(b=>b.action==='register').length,5)
  for(const body of h.calls.slice(0,5))assert.deepEqual(body,{action:'register',...registration})
  assert.equal(h.calls.at(-1).action,'operation-status')
}
{
  const h=actionHarness((body,calls)=>calls.length<3?Error('temporary'):({ok:true,status:'completed'}))
  assert.equal((await h.controller.waitForBranchOperation('operation')).status,'completed')
  assert.deepEqual(h.waits,[900,900])
  const grace=actionHarness(()=>({ok:true,status:'pending',registered:true,requestAccepted:false}))
  await assert.rejects(grace.controller.waitForBranchOperation('operation',10000,{requireRequestAdmission:true,admissionGraceMs:1800}),error=>error.safeToAbort===true)
  const unknown=actionHarness(()=>({ok:true,status:'pending'}))
  await assert.rejects(unknown.controller.waitForBranchOperation('operation',1800),error=>!error.safeToAbort&&/超时/.test(error.message))
}
function branchReply(body) {
  if(body.action==='prepare')return {ok:true,operationId:'operation',promptText:'original'}
  if(body.action==='create-worldline')return {ok:true,childSessionId:'child'}
  if(body.action==='generation-requirement')return {ok:true,kind:'generation-requirement',requiresReader:false}
  if(body.action==='operation-status')return {ok:true,status:'completed'}
  return {ok:true}
}
{
  const h=actionHarness(branchReply)
  assert.equal(await h.controller.forkAndPrompt({sourceSessionId:'source',messageId:'message',kind:'player-edit',editedText:' edited '}),'child')
  const register=h.calls.find(b=>b.action==='register')
  assert.deepEqual(register,{action:'register',...registration,promptText:'edited'})
  const prompt=h.events.find(e=>e[0]==='prompt')
  assert.deepEqual(prompt,['prompt',[{type:'text',text:'edited'}],'queue',undefined,'request'])
  assert.equal(h.calls.some(b=>b.action==='abort'),false)
  assert.equal(h.events.some(e=>e[0]==='abandon'),false)
  assert.deepEqual(h.events.filter(e=>e[0]==='open'),[['open','child']])
  assert.deepEqual(h.events.filter(e=>e[0]==='retain'||e[0]==='release'),
    [['retain','source'],['retain','child'],['release','child'],['release','source']])
  assert.deepEqual(h.events.find(e=>e[0]==='begin')[1],{mode:'queue',text:'edited',attachments:[]})
  assert.deepEqual(h.calls.find(body=>body.selection),{sessionId:'child',
    selection:{provider:'p',model:'m',reasoningEffort:'high'}},'branch inheritance uses the Session-local owner')
  assert.equal(h.events.some(event=>event[0]==='model'),false,'branch creation never calls the account-default-saving remote method')
}
for(const response of ['lost','rejected']) {
  const h=actionHarness(branchReply,{prompt:async()=>{if(response==='lost')throw Error('transport');return {ok:false,error:{code:'DENIED',message:'rejected'}}}})
  if(response==='lost')assert.equal(await h.controller.forkAndPrompt({sourceSessionId:'source',kind:'regenerate'}),'child')
  else await assert.rejects(h.controller.forkAndPrompt({sourceSessionId:'source',kind:'regenerate'}),/DENIED/)
  assert.equal(h.calls.some(b=>b.action==='abort'),response==='rejected','transport loss alone cannot abort a committed prompt')
  assert.deepEqual(h.events.filter(e=>e[0]==='release'),[['release','child'],['release','source']])
}
{
  let aborted=false
  const h=actionHarness(body=>{
    if(body.action==='operation-status')return aborted?{ok:true,status:'completed'}:{ok:true,status:'pending',registered:true,requestAccepted:false}
    if(body.action==='abort'){aborted=true;return {ok:true,alreadyAccepted:true}}
    return branchReply(body)
  },{prompt:async()=>{throw Error('transport')}})
  assert.equal(await h.controller.forkAndPrompt({sourceSessionId:'source',kind:'regenerate'}),'child')
  assert.equal(aborted,true)
  assert.equal(h.events.some(e=>e[0]==='abandon'),false,'acceptance racing with abort preserves the native submission')
}
{
  const h=actionHarness(body=>body.action==='register'?Error('offline'):body.action==='operation-status'?{ok:true,status:'pending',registered:false}:branchReply(body))
  await assert.rejects(h.controller.forkAndPrompt({sourceSessionId:'source',kind:'regenerate'}),error=>error.operationStateUnknown===true)
  assert.equal(h.calls.some(b=>b.action==='abort'),false,'unknown registration must preserve the worldline')
  assert.deepEqual(h.events.filter(e=>e[0]==='open'),[])
}
{
  const h=actionHarness(branchReply)
  assert.equal(await h.controller.forkWithoutUserTurn({sourceSessionId:'source',messageId:'message'}),'child')
  assert.equal(h.events.some(e=>e[0]==='prompt'||e[0]==='begin'),false,'deleting a turn does not generate a new prompt')
  assert.equal(h.calls.find(b=>b.action==='register').promptText,'')
  const active=actionHarness(branchReply,{running:true})
  await assert.rejects(active.controller.forkAndPrompt({sourceSessionId:'source',kind:'regenerate'}),/当前一轮/)
  assert.equal(active.calls.some(b=>b.action==='create-worldline'),false)
  assert.deepEqual(active.events.filter(e=>e[0]==='release'),[['release','source']])
}
for(const changed of [true,false]) {
  const h=actionHarness((body,calls)=>({ok:true,job:{id:changed&&calls.length>1?'other':'job',kind:'notes',
    state:calls.length===1?'running':'completed'}}))
  if(changed)await assert.rejects(h.controller.runMaintenance('source','notes'),/状态已变化/)
  else assert.equal((await h.controller.runMaintenance('source','notes')).state,'completed')
  assert.equal(h.events.some(e=>e[0]==='invalidate'),!changed)
}
for(const [requested,active] of [['notes','status-rebuild'],['status-rebuild','notes']]) {
  const h=actionHarness(()=>({ok:true,job:{id:'other',kind:active,state:'running'}}))
  await assert.rejects(h.controller.runMaintenance('source',requested),/请稍后再试/)
  assert.equal(h.events.some(e=>e[0]==='invalidate'),false,'a different maintenance job is not our completion')
}
console.log('conversation-actions=ok (idempotent registration, admission recovery, abort race, draft transfer, maintenance)')

// Exercise the shipped Workspace action and Client Session owner with the
// actual Cordis event. Only the remote fork and rename outcomes are controlled.
{
  const {ownedPackages}=await import('./plugin-owned-packages-fixture.mts')
  const packages=await ownedPackages(['session-controller','ui-workspace'])
  const {Context}=await packages.load('@deepseek-ai/cordis')
  const ctx=new Context()
  // Workspace tree's emitted empty import references a browser-only entry.
  // That type-only edge needs no runtime module in this Node fixture.
  const hook=registerHooks({resolve:(name,context,next)=>next(
    name==='@deepseek-ai/dsh-api-session-controller/client'&&context.parentURL?.endsWith('/client/tree.js')
      ?'data:text/javascript,export%20{}':name,context)})
  try {
    const loadComponent=(name,entry)=>import(pathToFileURL(path.join(
      path.dirname(packages.require.resolve(name+'/package.json')),entry)).href)
    const {ClientSessions}=await loadComponent('dsh-nexttavern-session-controller','lib/client/sessions/service.js')
    const {UiWorkspaceService}=await loadComponent('dsh-nexttavern-ui-workspace','lib/client/navigation.js')
    const {visibleSessionIds}=await loadComponent('dsh-nexttavern-ui-workspace','lib/client/tree.js')
    const renameStarted=Promise.withResolvers(),renameReply=Promise.withResolvers()
    const sessions=new ClientSessions(ctx,{session:{
      migrateLegacySession:async ({sessionId})=>{
        assert.equal(sessionId,'missing','only an unlisted address needs an inspection')
        return {ok:true,value:{status:'current'}}
      },
      fork:async ({sessionId,atSeq})=>{
        if(sessionId==='source')return {ok:true,value:{sessionId:'child'}}
        if(sessionId==='ordinary')return {ok:true,value:{sessionId:atSeq===undefined?'plain-child':'early-child'}}
        return {ok:false,error:{code:'session/no-completed-turn',message:'No completed turn'}}
      },
      rename:async (request)=>{renameStarted.resolve(request);return renameReply.promise},
    }})
    sessions.handleSessionAdded({sessionId:'source',cwd:'D:/fixture',running:false,blank:false,formatStatus:'current',
      agentAvailable:true,updatedAt:1,projections:{kind:'cached',values:{title:'Original'}}})
    await Promise.resolve()
    const constant=value=>({subscribe:()=>()=>{},getSnapshot:()=>value})
    ctx.provide('uiSession',{sessionStatus:constant(new Map())})
    const workspace=new UiWorkspaceService(ctx,{},{
      list:constant({phase:'pending',items:[],archivedSessionIds:[],pinnedSessionIds:[]}),
    },sessions,{},()=>{},constant(0),()=>{})
    const visible=()=>visibleSessionIds(sessions.list.getSnapshot(),[],'show')
    const children=[]
    const stop=ctx.on('session-controller/client-forked',childId=>{
      assert.ok(sessions.list.getSnapshot().ids.includes(childId))
      children.push(childId)
    })
    const attempt=workspace.forkSession('source')
    const rename=await Promise.race([renameStarted.promise,attempt.then(()=>undefined)])
    assert.deepEqual(rename,{sessionId:'child',title:'Original (1)'})
    assert.deepEqual(children,['child'])
    assert.ok(visible().includes('child'),'an acknowledged completed turn already has a visible Workspace row')
    renameReply.resolve({ok:false,error:{code:'session/title-rejected',message:'Fixture rename refused'}})
    await assert.rejects(attempt,/fork child rename failed/)
    assert.ok(visible().includes('child'),'the Workspace row remains visible after rename refusal')
    await assert.rejects(workspace.forkSession('missing'),/session\/no-completed-turn/)
    assert.deepEqual(children,['child'])
    stop()
    sessions.handleSessionAdded({sessionId:'ordinary',cwd:'D:/fixture',running:false,formatStatus:'current',
      blank:false,agentAvailable:true,updatedAt:1})
    await Promise.resolve() // The manager publishes its list in a microtask before the row can be clicked.
    await workspace.forkSession('ordinary')
    assert.ok(visible().includes('plain-child'),'Workspace works without a sidebar listener')
    await sessions.fork({sessionId:'ordinary',atSeq:0})
    assert.ok(sessions.list.getSnapshot().ids.includes('early-child'),'the exact cut is addressable after ACK')
    assert.ok(!visible().includes('early-child'),'an explicit cut before the first turn remains a hidden blank row')

    const savedSelection='dsh.sessions.current'
    const originalStorage=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
    const storage=new Map()
    Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
      getItem:key=>storage.get(key)??null,
      setItem:(key,value)=>storage.set(key,value),
    }})
    try {
      const legacy={id:'legacy-blank',cwd:'D:/fixture',blank:true,formatStatus:'migration-required'}
      const current={...legacy,id:'current-blank',formatStatus:'current'}
      const workspaceState={phase:'ready',archivedSessionIds:[],pinnedSessionIds:[],items:[
        {workspaceId:'fixture',path:legacy.cwd,sessionIds:[legacy.id,current.id]},
      ]}
      for(const confirmed of [true,false]) {
        storage.set(savedSelection,JSON.stringify({sessionId:legacy.id}))
        const navigationCtx=new Context(),opened=[],inspected=[],created=[]
        navigationCtx.provide('uiSession',{sessionStatus:constant(new Map())})
        navigationCtx.provide('layout',{beginNavigation:()=>new AbortController().signal,selectPanel:()=>{}})
        const decision=Promise.withResolvers()
        try {
          const navigation=new UiWorkspaceService(navigationCtx,{},{
            list:constant(workspaceState),environments:constant([]),
          },{
            list:constant({phase:'ready',ids:[legacy.id,current.id],byId:{[legacy.id]:legacy,[current.id]:current}}),
            prepareOpen:id=>{inspected.push(id);return decision.promise},
            retain:id=>{opened.push(id);return {sessionId:id,release:()=>{}}},
            subagentAddress:()=>undefined,
            refreshProjections:async()=>{},
            create:async request=>{created.push(request);return current.id},
          },{},()=>{},constant(0),()=>{})
          await new Promise(resolve=>setImmediate(resolve))
          assert.deepEqual(inspected,[legacy.id],'startup asks about the saved old-format Session')
          assert.deepEqual(opened,[],'startup waits for migration consent before retaining')
          decision.resolve(confirmed)
          await new Promise(resolve=>setImmediate(resolve))
          assert.deepEqual(opened,confirmed?[legacy.id]:[],'accepting retains the saved Session and cancel leaves it unopened')
          assert.deepEqual(created,[],'restoring an explicit old-format selection never creates a replacement')
          assert.deepEqual(JSON.parse(storage.get(savedSelection)),{sessionId:legacy.id})
          assert.equal(await navigation.connectWorkspace('fixture'),current.id)
          assert.deepEqual(created,[{workspaceId:'fixture',sessionId:current.id}],
            'starting a new Session skips the first, old-format blank and reuses the current blank')
        } finally {
          await navigationCtx.fiber.dispose()
        }
      }
    } finally {
      if(originalStorage)Object.defineProperty(globalThis,'localStorage',originalStorage)
      else Reflect.deleteProperty(globalThis,'localStorage')
    }
  }finally {
    hook.deregister()
    try {await ctx.fiber.dispose()} finally {packages.close()}
  }
}
console.log('ordinary-fork=ok (workspace dispatch, durable child before failed rename, fork refusal)')

// Exercise the extracted catalog through the same factory used by apply.
// Timers are deterministic; no real browser, network or polling delay is needed.
{
  const originals = Object.fromEntries(['fetch','window','document','setTimeout','clearTimeout','setInterval','clearInterval'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]))
  const originalNow = Date.now
  const timers = new Map(), refs = [], effects = []
  let timerId = 0, now = 20000, fetches = 0, notifications = 0, refIndex = 0, effectIndex = 0, snapshot, unsubscribe
  const surface = () => {
    const listeners = new Map()
    return {
      hidden: false, listeners,
      addEventListener(name, listener) { listeners.set(name, listener) },
      removeEventListener(name, listener) { if (listeners.get(name) === listener) listeners.delete(name) },
    }
  }
  const windowStub = surface(), documentStub = surface()
  const catalog = revision => ({ schemaVersion:1, ok:true, revision, worldlines:{}, conversations:{} })
  let httpCatalog = catalog(1)
  let native = { ids:['root'], current:null }
  const React = {
    useCallback: callback => callback,
    useMemo: calculate => calculate(),
    useSyncExternalStore(subscribe, getSnapshot) { snapshot = getSnapshot; unsubscribe ??= subscribe(() => {notifications++}); return getSnapshot() },
    useRef(value) { const index=refIndex++; return refs[index] ??= { current:value } },
    useEffect(setup, dependencies) {
      const index=effectIndex++, prior=effects[index]
      if (!prior || dependencies.some((value, i) => value !== prior.dependencies[i])) {
        prior?.cleanup?.()
        effects[index] = { dependencies, cleanup:setup() }
      }
    },
    createElement: (type, props, ...children) => ({ type, props, children }),
  }
  try {
    globalThis.window=windowStub; globalThis.document=documentStub
    globalThis.fetch=async () => { fetches++; return { ok:true, json:async()=>httpCatalog } }
    Date.now=()=>now
    globalThis.setTimeout=(run, delay)=>{ const id=++timerId; timers.set(id,{run,delay,interval:false}); return id }
    globalThis.setInterval=(run, delay)=>{ const id=++timerId; timers.set(id,{run,delay,interval:true}); return id }
    globalThis.clearTimeout=globalThis.clearInterval=id=>timers.delete(id)
    const presentation=createConversationPresentation({React,sessionsService:{list:{getSnapshot:()=>native}},toast:()=>{},errorMessage:String})
    await Promise.all([presentation.loadConversations(),presentation.loadConversations()])
    assert.equal(fetches,1,'concurrent catalog reads share the in-flight request')
    const currentCatalog = {...catalog(4),conversations:{root:{activeSessionId:'selected'}}}
    presentation.acceptConversations(currentCatalog, ['root','selected'])
    const stale = {...catalog(1),sideChatSessionIds:['new-side']}
    httpCatalog = stale
    const render=()=>{
      refIndex=0; effectIndex=0
      return presentation.TavernWorkspacePresentation({browserProps:{useSessions:select=>select(native),useWorkspaces:select=>select({}),open:()=>{},forkSession:()=>{},searchSessions:async()=>({})},renderDefault:props=>props})
    }
    const flush=()=>new Promise(resolve=>setImmediate(resolve))
    render(); await flush()
    assert.equal(snapshot().value,currentCatalog,'a late older response preserves the selected worldline catalog')
    assert.deepEqual(snapshot().knownIds,['root','selected'],'a late older response preserves the newer native ID snapshot')
    assert.deepEqual(render().presentationGroups[0].sessionIds,['new-side'],'a committed side Session groups even when returned with an older worldline revision')
    assert.equal(notifications,1,'new side membership invalidates the sidebar')
    presentation.acceptConversations(stale)
    assert.equal(notifications,1,'a duplicate side membership does not invalidate the sidebar')
    const afterInitial=fetches
    for (let i=0;i<3;i++) { now+=100; native={...native,ids:[...native.ids,String(i)]}; render() }
    assert.equal(fetches,afterInitial)
    const trailing=[...timers.entries()].filter(([,timer])=>!timer.interval)
    assert.equal(trailing.length,1,'native list bursts leave exactly one trailing catalog read')
    now=30000; timers.delete(trailing[0][0]); trailing[0][1].run(); await flush()
    assert.equal(fetches,afterInitial+1)
    windowStub.listeners.get('focus')(); await flush()
    assert.equal(fetches,afterInitial+2,'focus reads immediately')
    documentStub.hidden=true; documentStub.listeners.get('visibilitychange')(); await flush()
    assert.equal(fetches,afterInitial+2,'hidden documents do not poll')
    documentStub.hidden=false; documentStub.listeners.get('visibilitychange')(); await flush()
    assert.equal(fetches,afterInitial+3,'becoming visible reads immediately')

    // A real Native sidebar row may exist before the catalog's next read. Only
    // the Workspace action's confirmed child can bypass that wait.
    httpCatalog=currentCatalog
    await presentation.loadConversations()
    const inFlightResponse=Promise.withResolvers(), beforeForkReads=fetches
    globalThis.fetch=async()=>{ fetches++; return {ok:true,json:()=>inFlightResponse.promise} }
    const inFlight=presentation.loadConversations()
    native={...native,ids:[...native.ids,'ordinary-child','second-child','pending-worldline'],byId:{
      root:{updatedAt:1},'ordinary-child':{updatedAt:2,parentSessionId:'root'},
      'second-child':{updatedAt:3,parentSessionId:'root'},'pending-worldline':{updatedAt:4,parentSessionId:'root'},
    }}
    const visibleIds=()=>render().useSessions(state=>state.ids)
    assert.deepEqual(visibleIds(),['root'])
    const beforeForkNotifications=notifications
    presentation.recordOrdinaryFork('ordinary-child')
    presentation.recordOrdinaryFork('ordinary-child')
    presentation.recordOrdinaryFork('second-child')
    await Promise.resolve()
    assert.deepEqual(visibleIds(),['root','ordinary-child','second-child'])
    assert.equal(notifications,beforeForkNotifications+1,'one batch of fork acknowledgements updates the sidebar once')
    assert.equal(fetches,beforeForkReads+1,'the acknowledged row appears before the pending catalog response')
    inFlightResponse.resolve(currentCatalog)
    await inFlight
    assert.deepEqual(visibleIds(),['root','ordinary-child','second-child'],
      'a catalog request started earlier cannot hide the confirmed rows')
    assert.equal(notifications,beforeForkNotifications+1,'accepting the same catalog does not repeat the batch notification')

    const cold=createConversationPresentation({React,sessionsService:{list:{getSnapshot:()=>native}},toast:()=>{},errorMessage:String})
    const reloadCatalog={...currentCatalog,worldlines:{'pending-worldline':{conversationId:'root',status:'ready'}}}
    globalThis.fetch=async()=>({ok:true,json:async()=>reloadCatalog})
    await cold.loadConversations()
    const reloaded=cold.TavernWorkspacePresentation({browserProps:{useSessions:select=>select(native),useWorkspaces:select=>select({}),
      open:()=>{},forkSession:()=>{},searchSessions:async()=>({})},renderDefault:props=>props})
    assert.deepEqual(reloaded.useSessions(state=>state.ids),['root','ordinary-child','second-child'],
      'cold projection needs only the ordinary Native rows')
    native={...native,ids:native.ids.filter(id=>id!=='ordinary-child'&&id!=='second-child')}
    assert.deepEqual(visibleIds(),['root'],'the Native list still owns which rows exist')

    now+=100; native={...native,ids:[...native.ids,'cleanup']}; render()
    for (const effect of effects) effect.cleanup?.()
    unsubscribe()
    assert.equal(timers.size,0,'unmount clears both polling and trailing timers')
    assert.equal(windowStub.listeners.size,0)
    assert.equal(documentStub.listeners.size,0)
  } finally {
    for (const effect of effects) effect.cleanup?.()
    Date.now=originalNow
    for (const [key, descriptor] of Object.entries(originals)) {
      if (descriptor) Object.defineProperty(globalThis,key,descriptor)
      else delete globalThis[key]
    }
  }
  console.log('conversation-catalog=ok (dedup, revision, trailing refresh, focus/visibility, cleanup)')
}
