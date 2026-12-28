import assert from 'node:assert/strict'
import {after} from 'node:test'
import {installSchemaTestDependencies} from './mvu-schema-test-dependencies-fixture.mts'

after(installSchemaTestDependencies())
const {createStatusSurface}=await import('../lib/ui/status-surface.js')
const {createRoleplayActions}=await import('../lib/ui/session-actions.js')
const {createActivityComponents}=await import('../lib/ui/activity-view.js')
const {createRoleplayStateStore}=await import('../lib/ui/state-store.js')
const {fetchRoleplayText}=await import('../lib/ui/panel-state.js')

{
  const saved=globalThis.fetch
  let reads=0
  try {
    globalThis.fetch=async url=>{
      assert.equal(url,'/api/roleplay/state?sessionId=child&view=display')
      if(++reads===1)return {ok:true,status:200,text:()=>new Promise(()=>{})}
      return {ok:true,status:200,text:async()=>'{"ok":true,"sessionId":"child","preset":"roleplay"}'}
    }
    const store=createRoleplayStateStore({isRoleplaySession:()=>true,
      fetchRoleplayText:url=>fetchRoleplayText(url,20)})
    const [reader,panel]=await Promise.all([store.fetchState('child',true),store.fetchState('child',true)])
    assert.equal(reader.sessionId,'child')
    assert.equal(panel,reader)
    assert.equal(reads,2,'the Reader and the panel share one immediate recovery of a stalled state body')
  }finally{globalThis.fetch=saved}
}

// Run the actual overlay hooks and seat against a minimal browser surface.
const windowEvents=new EventTarget(),documentEvents=new EventTarget(),storage=new Map()
globalThis.window=Object.assign(windowEvents,{innerWidth:1200,innerHeight:800})
globalThis.localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)}
const parent={insertBefore(node){node.parentElement=this},getBoundingClientRect:()=>({})}
const conversation={dataset:{conversationSession:'a'}}
const editor={isConnected:true,closest:selector=>selector==='[data-composer-card]'?parent:
  selector==='[data-conversation-session]'?conversation:null,getClientRects:()=>[{}],parentElement:parent}
globalThis.document=Object.assign(documentEvents,{hidden:false,body:{classList:{toggle(){},remove(){}}},querySelectorAll:()=>[editor],createElement:()=>({content:{querySelectorAll:()=>[]},setAttribute(){},remove(){this.parentElement=null}})})
globalThis.MutationObserver=class {observe(){} disconnect(){}}
const savedInterval=globalThis.setInterval,savedClear=globalThis.clearInterval
const timers=new Map();let timerId=0
globalThis.setInterval=(fn,ms)=>{timers.set(++timerId,{fn,ms});return timerId}
globalThis.clearInterval=id=>timers.delete(id)
function hooks(){
  const cells=[];let index=0,pending=[],dirty=false,component,props,tree
  const same=(a,b)=>a&&b&&a.length===b.length&&a.every((v,i)=>Object.is(v,b[i]))
  const React={
    createElement:(type,props,...children)=>({type,props:{...props,children}}),Fragment:'fragment',
    useState(initial){const id=index++;if(!cells[id])cells[id]={value:typeof initial==='function'?initial():initial};return [cells[id].value,next=>{const value=typeof next==='function'?next(cells[id].value):next;if(!Object.is(value,cells[id].value)){cells[id].value=value;dirty=true}}]},
    useRef(value){const id=index++;return cells[id]??= {current:value}},
    useMemo(factory,deps){const id=index++;if(!same(cells[id]?.deps,deps))cells[id]={deps,value:factory()};return cells[id].value},
    useEffect(fn,deps){const id=index++,old=cells[id];if(!same(old?.deps,deps)){pending.push(()=>{old?.cleanup?.();cells[id]={deps,cleanup:fn()}})}},
  }
  React.useCallback=(callback,deps)=>React.useMemo(()=>callback,deps)
  React.useSyncExternalStore=(subscribe,getSnapshot)=>{
    const [,update]=React.useState(0)
    React.useEffect(()=>subscribe(()=>update(value=>value+1)),[subscribe])
    return getSnapshot()
  }
  React.useLayoutEffect=React.useEffect
  const render=()=>{index=0;dirty=false;tree=component(props);const work=pending;pending=[];work.forEach(fn=>fn())}
  return {React,get tree(){return tree},mount(fn,p){component=fn;props=p;render()},async flush(){for(let i=0;i<20;i++){await Promise.resolve();if(dirty)render()}},render,unmount(){cells.forEach(cell=>cell?.cleanup?.())}}
}
async function fixture(initial={},openNativeBranch=async()=>assert.fail('unexpected branch navigation')){
  const runner=hooks(),toasts=[],maintenance=[];let sid='a',reads=0,seat=null,activity={sessionId:'a',stage:'story',running:true,storySeq:1},hold=false,release
  conversation.dataset.conversationSession=sid
  let data={ok:true,sessionId:'a',preset:'roleplay',decision:{seq:1,options:[{label:'Go'}]},...initial}
  const store=createRoleplayStateStore({isRoleplaySession:()=>true,fetchRoleplayText:async()=>{reads++;const reply={response:{ok:true,status:200},raw:JSON.stringify(data)};if(hold){hold=false;return new Promise(resolve=>{release=()=>resolve(reply)})}return reply}})
  globalThis.fetch=async url=>{
    assert.equal(url,'/api/roleplay/activity?sessionId='+sid)
    const raw=JSON.stringify({schemaVersion:1,observedAt:Date.now(),...activity})
    return {ok:true,text:async()=>raw}
  }
  const {useTavernActivity}=createActivityComponents({React:runner.React,isRoleplaySession:()=>true,
    peekState:store.peekState,invalidateState:store.invalidateState})
  const surface=createStatusSurface({React:runner.React,createRoot:()=>({render:node=>{seat=node},unmount(){}}),resolveActiveSessionId:()=>sid,isRoleplaySession:()=>true,
    useTavernActivity,BackgroundNotesBanner:()=>null,...store,applyImmersive(){},readImmersive:()=>false,
    runMaintenance:async(...args)=>{maintenance.push(args)},
    openNativeBranch,toast:message=>toasts.push(message)})
  // Exercise the overlay publisher and the native input dock with the same
  // session props. The host keeps the composer mounted across view changes.
  const mounted=props=>runner.React.createElement(runner.React.Fragment,null,
    surface.StatusOverlay(props),surface.InterruptedBranchNavigation(props))
  runner.mount(mounted,{sessionId:sid});await runner.flush()
  return {...runner,toasts,maintenance,numericalSeat:surface.numericalSeat,get tree(){return runner.tree},get reads(){return reads},get seat(){return seat},
    update(patch,scope='full'){data={...data,...patch};store.invalidateState(sid,scope)},
    switchSession(next,patch){sid=next;conversation.dataset.conversationSession=sid
      data={ok:true,sessionId:sid,preset:'roleplay',...patch};activity={sessionId:sid};runner.mount(mounted,{sessionId:sid})},
    oldRead(){hold=true;void store.fetchState('a',true);return ()=>release()},
    async advance(ending='completed'){
      data={...data,decision:{seq:2,options:[{label:'Next'}]}}
      activity={...activity,stage:'done',running:false,storySeq:2,ending}
      await [...timers.values()].find(timer=>timer.ms===3000).fn()
    },
    close(){runner.unmount();surface.decisionSeat.dispose()}}
}
const originalWorker=globalThis.Worker,originalFetch=globalThis.fetch,requests=[]
globalThis.Worker=class {
  constructor(){queueMicrotask(()=>this.onmessage?.({data:{ready:true}}))}
  postMessage(task){requests.push({worker:this,task,reply:outputs=>this.onmessage?.({data:{ok:true,value:{outputs}}}),
    fail:()=>this.onmessage?.({data:{ok:false}})})}
  terminate(){this.stopped=true}
}
const children=node=>node?.props?.children??[]
const findClass=(node,name)=>Array.isArray(node)?node.flatMap(value=>findClass(value,name)):
  node&&typeof node==='object'?[...(node.props?.className?.split(' ').includes(name)?[node]:[]),...findClass(children(node),name)]:[]
const text=node=>Array.isArray(node)?node.map(text).join(''):node&&typeof node==='object'?text(children(node)):String(node??'')
const panel=value=>({panel:{title:'{{user}}',fields:[{label:'Position',value}]}})
try {
  {
    const opened=[]
    const dock=await fixture({decision:null},async target=>{
      opened.push(target)
      if(opened.length===1)throw Error('selection refused')
    })
    const links=()=>findClass(dock.tree,'dsh-rp-btn').filter(node=>node.type==='button')
    assert.deepEqual(links(),[])
    dock.update({interruptedBranchLinks:[{direction:'source',sessionId:'original',ordinal:2}]},'display')
    await dock.flush()
    assert.deepEqual(links().map(text),['返回原世界线'])
    assert.match(text(dock.tree),/原请求未生成回复/)
    assert.match(text(dock.tree),/重新生成.*续写会保留/)
    window.dispatchEvent(new Event('dsh-roleplay-view-activated'));await dock.flush()
    assert.deepEqual(links().map(text),['返回原世界线'])
    assert.deepEqual(opened,[],'reading the recovery notice never changes branch')
    const reads=dock.reads
    links()[0].props.onClick();await dock.flush()
    assert.match(dock.toasts.at(-1),/切换失败.*重试/)
    assert.equal(links()[0].props.disabled,false)
    links()[0].props.onClick();await dock.flush()
    assert.deepEqual(opened,[{sessionId:'original'},{sessionId:'original'}])
    assert.equal(dock.reads,reads,'navigation itself does not fetch state')
    const first={direction:'child',sessionId:'a',ordinal:2},second={direction:'child',sessionId:'b',ordinal:2}
    dock.switchSession('original',{interruptedBranchLinks:[first,second]})
    assert.deepEqual(links(),[],'the previous branch is absent while the new session loads')
    await dock.flush()
    assert.match(text(dock.tree),/曾中断的分支（2）/)
    assert.deepEqual(links().map(text),['查看分支 1（第 2 版）','查看分支 2（第 2 版）'])
    links()[1].props.onClick();await dock.flush()
    assert.deepEqual(opened.at(-1),{sessionId:'b'})
    dock.update({interruptedBranchLinks:[first]});await dock.flush()
    assert.deepEqual(links().map(text),['查看曾中断的第 2 版'])
    const waiting={...second,pending:true}
    dock.update({interruptedBranchLinks:[waiting]});await dock.flush()
    assert.deepEqual(links().map(text),['查看待确认的第 2 版'])
    assert.match(text(dock.tree),/原请求结果尚未确定/)
    assert.doesNotMatch(text(dock.tree),/曾中断|未生成回复|重新生成/)
    dock.update({interruptedBranchLinks:[first,waiting]},'display');await dock.flush()
    assert.match(text(dock.tree),/待确认 1 · 曾中断 1/)
    assert.deepEqual(links().map(text),['查看分支 1（第 2 版，曾中断）','查看分支 2（第 2 版，待确认）'])
    assert.equal(opened.length,3,'pending and interrupted links never open on refresh')
    links()[1].props.onClick();await dock.flush()
    assert.deepEqual(opened[3],{sessionId:'b'})
    dock.switchSession('pending-child',{interruptedBranchLinks:[
      {direction:'source',sessionId:'original',ordinal:2,pending:true}]})
    await dock.flush()
    assert.deepEqual(links().map(text),['返回原世界线'])
    assert.match(text(dock.tree),/原请求结果尚未确定/)
    assert.doesNotMatch(text(dock.tree),/曾中断|未生成回复|重新生成/)
    assert.equal(opened.length,4)
    links()[0].props.onClick();await dock.flush()
    assert.deepEqual(opened[4],{sessionId:'original'})
    dock.update({interruptedBranchLinks:undefined});await dock.flush()
    assert.deepEqual(links(),[])
    dock.close()
  }
  for(const lateResult of ['success','failure']){
    const branches={interruptedBranchLinks:[
      {direction:'child',sessionId:'b',ordinal:2},{direction:'child',sessionId:'c',ordinal:3}]}
    const pending=[],opened=[],catalogs=[],requests=[]
    const success=id=>JSON.stringify({ok:true,conversations:{schemaVersion:1,
      conversations:{root:{activeSessionId:id}},worldlines:{[id]:{conversationId:'root',status:'ready'}}}})
    const actions=createRoleplayActions({
      resolveActiveSessionId:()=>'a',isRoleplaySession:()=>true,
      openSession:id=>opened.push(id),acceptConversations:value=>catalogs.push(value.conversations.root.activeSessionId),
      fetch:async (url,init)=>{
        assert.equal(url,'/api/roleplay/branch')
        requests.push(JSON.parse(init.body))
        const reply=Promise.withResolvers()
        pending.push(reply)
        return {ok:true,status:200,text:()=>reply.promise}
      },
    })
    const dock=await fixture(branches,actions.openNativeBranch)
    const buttons=()=>findClass(dock.tree,'dsh-rp-btn').filter(node=>node.type==='button')
    buttons()[0].props.onClick();await dock.flush()
    dock.update(branches,'display');await dock.flush()
    assert.deepEqual(buttons().map(text),['查看分支 1（第 2 版）','查看分支 2（第 3 版）'])
    assert.ok(buttons().every(node=>node.props.disabled),'refresh preserves the pending selection')
    dock.switchSession('b',{interruptedBranchLinks:[{direction:'source',sessionId:'a',ordinal:2}]})
    await dock.flush()
    assert.equal(buttons()[0].props.disabled,false,'the new session can navigate immediately')
    dock.switchSession('a',branches);await dock.flush()
    assert.equal(buttons()[1].props.disabled,false,'returning to the same session starts a new selection')
    buttons()[1].props.onClick();await dock.flush()
    if(lateResult==='success')pending[0].resolve(success('b'))
    else pending[0].reject(Error('old selection failed'))
    await dock.flush()
    assert.deepEqual(catalogs,[],'a late worldline selection cannot redirect the sidebar')
    assert.deepEqual(opened,[],'the old visit cannot pull the player back after A → B → A')
    assert.deepEqual(dock.toasts,[],'an earlier visit cannot report a failure on the current one')
    assert.equal(buttons()[1].props.disabled,true,'late completion cannot release a newer switch')
    dock.update(branches,'display');await dock.flush()
    pending[1].resolve(success('c'));await dock.flush()
    assert.deepEqual(requests,[{action:'select-worldline',sessionId:'b'},{action:'select-worldline',sessionId:'c'}])
    assert.deepEqual(catalogs,['c'])
    assert.deepEqual(opened,['c'],'an ordinary display refresh keeps the active click valid')
    assert.equal(buttons()[1].props.disabled,false)
    dock.close()
  }
  const f=await fixture()
  assert.equal(f.seat.props.decision.seq,1)
  const release=f.oldRead()
  await f.advance();await f.flush();release();await f.flush()
  assert.equal(f.seat.props.decision.seq,2,'completion must refresh after another component releases a stale shared request')
  assert.equal(f.seat.props.decision.seq,2,'completed activity must update the decision immediately, without waiting for the 30-second timer')
  f.seat.props.onDismiss();await f.flush();assert.equal(f.seat,null)
  window.dispatchEvent(new Event('dsh-roleplay-view-activated'));await f.flush()
  assert.equal(f.seat?.props.decision.seq,2,'switching conversation views must restore a dismissed decision immediately')
  assert.equal(f.seat.props.decisionMinimized,true)
  window.dispatchEvent(new Event('dsh-roleplay-decision-toggle'));await f.flush()
  assert.equal(f.seat?.props.decisionMinimized,false,'first click expands the minimized decision')
  window.dispatchEvent(new Event('dsh-roleplay-decision-toggle'));await f.flush();assert.equal(f.seat,null)
  window.dispatchEvent(new Event('dsh-roleplay-decision-toggle'));await f.flush();assert.equal(f.seat?.props.decision.seq,2)
  assert.equal(f.seat.props.decisionMinimized,false,'a dismissed decision reopens expanded')
  f.switchSession('b',{decision:{seq:2,options:[{label:'Another'}]}});await f.flush()
  assert.equal(f.seat?.props.decisionMinimized,true,'another session starts minimized even at the same sequence')
  f.seat.props.onDismiss();await f.flush();f.close()
  const question={seq:3,source:'tool',question:'接下来去哪？',options:[]}
  const free=await fixture({decision:question})
  assert.equal(free.seat.props.decision.question,question.question)
  window.dispatchEvent(new Event('dsh-roleplay-decision-toggle'));await free.flush()
  assert.equal(free.seat.props.decisionMinimized,false)
  assert.deepEqual(free.seat.props.decision.options,[])
  free.update({decision:{...question,answered:true}});await free.flush()
  assert.equal(free.seat,null)
  free.close()
  for(const decision of [{options:[]},{...question,question:' '},{...question,superseded:true},
    {options:[{label:'Old'}],superseded:true},{options:[{label:'Taken'}],answered:true}]){
    const unavailable=await fixture({decision:{seq:1,...decision}})
    window.dispatchEvent(new Event('dsh-roleplay-decision-toggle'));await unavailable.flush()
    assert.equal(unavailable.seat,null)
    assert.deepEqual(unavailable.toasts,['当前没有可显示的决策选项'])
    unavailable.close()
  }
  storage.set('dsh-roleplay-ui.decisionDismissed.a','999')
  const reopened=await fixture();assert.equal(reopened.seat?.props.decision.seq,1,'reload ignores obsolete persistent dismissal records');reopened.close()
  storage.set('dsh-roleplay-ui.statusCollapsed','0')
  const schema=await fixture({statusGeneration:{kind:'schema-maintenance'},
    numericalState:{kind:'schema-ready'}})
  assert(!JSON.stringify(schema.tree).includes('刷新状态栏'),
    'schema maintenance must not offer an unsupported narrative rebuild')
  assert(!JSON.stringify(schema.tree).includes('schema-ready'),'the status bar does not embed numerical state')
  schema.numericalSeat.open(true);await schema.flush()
  assert(JSON.stringify(schema.tree).includes('dsh-rp-values-panel'),'values open in an independent window')
  assert(JSON.stringify(schema.tree).includes('schema-ready'),'the independent window receives current values')
  schema.update({numericalState:{kind:'schema-ready',values:{hp:17}}},'display');await schema.flush()
  assert.match(JSON.stringify(schema.tree),/"hp":17/,'an open values window follows a display-only variable change')
  schema.numericalSeat.open(false);await schema.flush()
  assert(!JSON.stringify(schema.tree).includes('schema-ready'),'closing values leaves the narrative status mounted')
  schema.close()
  const legacy=await fixture()
  assert(JSON.stringify(legacy.tree).includes('刷新状态栏'),'legacy narrative rebuild remains available')
  legacy.close()
  const failed=await fixture({statusPanel:panel('Old position'),statusGeneration:{state:'failed'}})
  assert.match(text(failed.tree),/本轮状态栏未更新/)
  assert.match(text(failed.tree),/Old position/,'the previous panel stays readable')
  const refresh=()=>findClass(failed.tree,'dsh-rp-status-option')[0]
  assert.match(text(refresh()),/刷新状态栏.*调用模型/)
  assert.equal(refresh().props.disabled,true,'a live turn owns its status')
  await failed.advance()
  await failed.flush()
  assert.deepEqual(failed.maintenance,[],'reading a failed panel never requests a rebuild')
  assert.equal(refresh().props.disabled,false)
  await refresh().props.onClick()
  await failed.flush()
  assert.deepEqual(failed.maintenance,[['a','status-rebuild']])
  failed.update({statusGeneration:{state:'completed'},statusPanel:panel('New position')})
  await failed.flush()
  assert.match(text(failed.tree),/New position/)
  assert.equal(refresh(),undefined)
  failed.update({statusGeneration:{state:'stale'}})
  await failed.flush()
  assert.match(text(refresh()),/刷新状态栏/,'a different selected source requires an explicit rebuild')
  failed.close()
  for(const ending of ['error','aborted']){
    const interrupted=await fixture({statusPanel:panel('Prior'),statusGeneration:{state:'waiting-main',source:{assistantSeq:2}}})
    await interrupted.advance(ending)
    await interrupted.flush()
    assert.match(text(interrupted.tree),/本轮状态栏未更新/)
    interrupted.update({statusGeneration:{state:'waiting-main',source:{assistantSeq:1}}})
    await interrupted.flush()
    assert.doesNotMatch(text(interrupted.tree),/本轮状态栏未更新/,'a different turn cannot mark this panel as failed')
    interrupted.close()
  }
  const projected=await fixture({userinfo:{name:'Alice'},statusPanel:panel('first'),statusSpec:{regexRules:[{match:'first',replace:'FIRST'}]}})
  const first=requests.at(-1)
  assert.equal(text(findClass(projected.tree,'dsh-rp-status-title')[0]),'Alice','pending projection shows the current user')
  first.reply(['Alice finished','FIRST']);await projected.flush()
  assert.match(text(projected.tree),/FIRST/)
  projected.update({decision:{seq:9,options:[{label:'Different decision'}]}});await projected.flush()
  assert.equal(requests.at(-1),first,'unrelated state refresh reuses the completed status projection')
  assert.match(text(projected.tree),/FIRST/)
  projected.update({statusPanel:panel('second')});await projected.flush()
  const second=requests.at(-1)
  assert.match(text(projected.tree),/second/,'a changed panel renders its current text while replacement is pending')
  assert.doesNotMatch(text(projected.tree),/FIRST|Alice finished/)
  projected.update({userinfo:{name:'Bob'}});await projected.flush()
  const bob=requests.at(-1)
  second.reply(['late Alice','late second']);await projected.flush()
  assert.equal(text(findClass(projected.tree,'dsh-rp-status-title')[0]),'Bob','late old-user output is discarded')
  assert.doesNotMatch(text(projected.tree),/late/)
  bob.reply(['Bob finished','SECOND']);await projected.flush()
  assert.match(text(projected.tree),/SECOND/)
  projected.update({statusSpec:{regexRules:[{match:'second',replace:'CHANGED'}]}});await projected.flush()
  const changedRule=requests.at(-1)
  assert.doesNotMatch(text(projected.tree),/SECOND|Bob finished/,'new rules do not reuse the old completed projection')
  projected.switchSession('b',{userinfo:{name:'Carol'},statusPanel:panel('new session'),statusSpec:{regexRules:[{match:'session',replace:'SESSION'}]}})
  assert.match(text(projected.tree),/状态栏更新中/,'session switch drops the old panel during loading')
  changedRule.reply(['late Bob','late branch']);await projected.flush()
  const carol=requests.at(-1)
  assert.equal(text(findClass(projected.tree,'dsh-rp-status-title')[0]),'Carol')
  assert.doesNotMatch(text(projected.tree),/late Bob|late branch/)
  carol.fail();await projected.flush()
  assert.match(text(projected.tree),/new session/,'Worker failure keeps the current state visible')
  assert.match(text(projected.tree),/状态栏美化暂不可用/)
  projected.update({statusSpec:{regexRules:[]},userinfo:{name:'Dana'}});await projected.flush()
  assert.equal(text(findClass(projected.tree,'dsh-rp-status-title')[0]),'Dana','rule-free user variables render directly')
  assert.equal(requests.at(-1),carol,'rule-free rendering does not enqueue a Worker task')
  assert.doesNotMatch(text(projected.tree),/美化暂不可用/)
  projected.update({statusSpec:{regexRules:[{match:'new',replace:'NEW'}]}});await projected.flush()
  const closing=requests.at(-1)
  projected.close();const closedTree=projected.tree
  closing.reply(['late closed','late closed']);await projected.flush()
  assert.equal(projected.tree,closedTree,'unmounted owners do not accept late Worker replies')
  assert.equal(closing.worker.stopped,true,'unmount releases an active status Worker')
  const author=await fixture({statusPanel:{html:'<p>old</p>',title:'old title',options:[{label:'old'}],fields:[{label:'field',value:'old value'}]},statusSpec:{regexRules:[{match:'old',replace:'beautified'}]}})
  const oldJob=requests.at(-1)
  assert.deepEqual(oldJob.task.texts,['old title','old value','old','<p>old</p>'],
    'status packet keeps title, field, option and HTML as independent strings')
  author.update({statusPanel:{html:'<p>new</p>',options:[{label:'new'}]}});await author.flush()
  assert.equal(oldJob.worker.stopped,true,'a new HTML panel cancels the previous author task')
  requests.at(-1).reply(['new title beauty','new option beauty','<p>new HTML beauty</p>']);await author.flush()
  oldJob.reply(['stale title','stale field','stale option','<p>stale HTML beauty</p>']);await author.flush()
  assert.equal(text(findClass(author.tree,'dsh-rp-status-title')[0]),'new title beauty')
  assert(JSON.stringify(author.tree).includes('<p>new HTML beauty</p>'),'HTML uses its packet index after the option')
  assert(!JSON.stringify(author.tree).includes('stale HTML beauty'),'a late result cannot overwrite the current HTML panel')
  author.update({statusPanel:{html:'<p>fallback</p>'}});await author.flush()
  requests.at(-1).fail();await author.flush()
  assert(JSON.stringify(author.tree).includes('<p>fallback</p>'),'worker failure leaves the current HTML panel readable')
  author.update({statusPanel:{html:'<p>closing</p>'}});await author.flush()
  const closingAuthor=requests.at(-1);author.close()
  assert.equal(closingAuthor.worker.stopped,true,'unmount cancels pending HTML author work')
  console.log('status-surface-refresh=ok (completion refresh, view restore, toggle, reload)')
} finally {globalThis.setInterval=savedInterval;globalThis.clearInterval=savedClear;globalThis.Worker=originalWorker;globalThis.fetch=originalFetch}
