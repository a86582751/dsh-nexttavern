import assert from 'node:assert/strict'
import {createManagementPanels} from '../lib/ui/management-panels.js'
import {createCardImportPanel} from '../lib/ui/card-import-panel.js'
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject}}
function hooks(){
  const cells=[];let index=0,pending=[],dirty=false,component,props,seat
  const same=(a,b)=>a&&b&&a.length===b.length&&a.every((v,i)=>Object.is(v,b[i]))
  const React={createElement:(type,props,...children)=>({type,props:{...props,children}}),Fragment:'fragment',
    useState(initial){const id=index++;cells[id]??={value:typeof initial==='function'?initial():initial};return [cells[id].value,next=>{cells[id].value=typeof next==='function'?next(cells[id].value):next;dirty=true}]},
    useRef(value){const id=index++;return cells[id]??={current:value}},
    useCallback(fn,deps){const id=index++;if(!same(cells[id]?.deps,deps))cells[id]={deps,value:fn};return cells[id].value},
    useEffect(fn,deps){const id=index++,old=cells[id];if(!same(old?.deps,deps))pending.push(()=>{old?.cleanup?.();cells[id]={deps,cleanup:fn()}})}}
  const render=()=>{index=0;dirty=false;seat=component(props);const work=pending;pending=[];work.forEach(fn=>fn())}
  return {React,mount(fn,p){component=fn;props=p;render()},get seat(){return seat},async flush(){for(let i=0;i<50;i++){await Promise.resolve();if(dirty)render()}},unmount(){cells.forEach(c=>c?.cleanup?.())}}
}
const nodes=(node,out=[])=>{if(Array.isArray(node))node.forEach(n=>nodes(n,out));else if(node!=null){out.push(node);if(typeof node==='object')nodes(node.props.children,out)}return out}
const text=node=>nodes(node).filter(n=>typeof n==='string').join('')
const button=(r,label)=>nodes(r.seat).find(n=>n?.type==='button'&&text(n)===label)
function controls(node,disabled=false,out=[]){if(Array.isArray(node))node.forEach(n=>controls(n,disabled,out));else if(node&&typeof node==='object'){const blocked=disabled||!!node.props.disabled;if(['input','select','textarea','button'].includes(node.type))out.push({node,disabled:blocked});controls(node.props.children,disabled||(node.type==='fieldset'&&blocked),out)}return out}
function panels(r,jsonFetch,drafts=new Map(),options={}){return createManagementPanels({React:r.React,jsonFetch,sessionDrafts:drafts,toast(){},confirmWithDialog:async()=>true,btn:(label,onClick,extra)=>r.React.createElement('button',{onClick,...extra},label),...options})}
const modelReply={catalog:[],main:{provider:'p',model:'main'},global:{revision:1},session:{revision:1},effective:{}}
{
 const r=hooks(), destinations=[]
 r.mount(panels(r,async()=>({})).AdvancedPanel,{navigate:tab=>destinations.push(tab),openImages(){},openMusic(){}})
 button(r,'世界书语义检索').props.onClick()
 assert.deepEqual(destinations,['worldbook-retrieval'])
}
{
 const ruby=hooks(),drafts=new Map(),posts=[]
 const otherDraft={dirty:true,baseRevision:1,settings:{allMain:false,routes:{memory:{provider:'p',model:'unsaved'}}}}
 drafts.set('story:models-session',otherDraft)
 let saved={revision:1,allMain:false,routes:{memory:{provider:'p',model:'persisted'},'ruby-analysis':null}}
 const catalog=[{provider:'p',model:'ruby',reasoning:{efforts:[{id:'low',name:'低'}]}}]
 const fetch=async(_,init)=>{
   if(init){const body=JSON.parse(init.body);posts.push(body);saved={...saved,revision:2,routes:{...saved.routes,[body.purpose]:body.route}}}
   return {...modelReply,catalog,session:saved,effective:saved,purposes:[{id:'ruby-analysis',label:'RUBY'}]}
 }
 const p=panels(ruby,fetch,drafts)
 ruby.mount(p.ModelPanel,{sessionId:'story',purpose:'ruby-analysis'})
 await ruby.flush()
 nodes(ruby.seat).find(n=>n?.props?.['aria-label']==='RUBY模型').props.onChange({target:{value:'p\u0000ruby'}})
 await ruby.flush()
 nodes(ruby.seat).find(n=>n?.props?.['aria-label']==='RUBY思考等级').props.onChange({target:{value:'low'}})
 await ruby.flush();await button(ruby,'保存 RUBY 模型').props.onClick();await ruby.flush()
 assert.deepEqual(posts,[{sessionId:'story',scope:'session',purpose:'ruby-analysis',route:{provider:'p',model:'ruby',reasoningEffort:'low'},expectedRevision:1}])
 assert.equal(saved.routes.memory.model,'persisted')
 assert.equal(drafts.get('story:models-session'),otherDraft,'Ruby save leaves whole-model draft untouched')
 assert.equal(drafts.has('story:models-purpose-ruby-analysis'),false)
 ruby.unmount()
}
const importResource={id:'a'.repeat(64),name:'Synthetic private card name',path:'private/card.json',
  type:'application/json',bytes:20,text:'SYNTHETIC_PRIVATE_CARD_TEXT'}
for(const allMain of [false,true]){
 const r=hooks(),drafts=new Map();let revision=1,posts=0
 const p=panels(r,async(_,init)=>{
   if(init){posts++;revision=2;throw Object.assign(Error('配置已更新'),{status:409})}
   return {...modelReply,purposes:[{id:'ruby-analysis',label:'RUBY'}],catalog:[{provider:'p',model:'ruby'}],
     session:{revision,allMain,routes:{}},effective:{allMain,routes:{'ruby-analysis':{provider:'p',model:'saved'}}}}
 },drafts)
 r.mount(p.ModelPanel,{sessionId:'story',purpose:'ruby-analysis'});await r.flush()
 const choice=()=>nodes(r.seat).find(n=>n?.props?.['aria-label']==='RUBY模型')
 if(allMain){
   assert.equal(choice().props.disabled,true)
   assert.equal(button(r,'保存 RUBY 模型').props.disabled,true)
   assert.match(text(r.seat),/统一跟随主模型/)
 }else{
   choice().props.onChange({target:{value:'p\u0000ruby'}});await r.flush()
   await button(r,'保存 RUBY 模型').props.onClick();await r.flush()
   assert.equal(posts,1)
   assert.equal(choice().props.value,'p\u0000ruby','conflict refresh preserves the independent draft')
   assert.match(text(r.seat),/当前生效模型 saved/)
   assert.ok(drafts.get('story:models-purpose-ruby-analysis').dirty)
 }
 r.unmount()
}
{
 const full=hooks(),ruby=hooks();let active=full.React,reads=0,revision=1
 const sharedReact=new Proxy({}, {get:(_target,key)=>active[key]})
 const fetch=async(_url,init)=>{
   if(init)revision++
   else reads++
   return {...modelReply,session:{revision,allMain:false,routes:{}},effective:{allMain:false,routes:{}},
     purposes:[{id:'ruby-analysis',label:'RUBY'}]}
 }
 const p=panels(full,fetch,new Map(),{React:sharedReact})
 full.mount(props=>{active=full.React;return p.ModelPanel(props)},{sessionId:'story'})
 await full.flush()
 ruby.mount(props=>{active=ruby.React;return p.ModelPanel(props)},{sessionId:'story',purpose:'ruby-analysis'})
 await ruby.flush();const before=reads
 await button(ruby,'保存 RUBY 模型').props.onClick();await ruby.flush();await full.flush()
 assert.equal(reads,before+2,'a purpose save refreshes both mounted policy consumers')
 full.unmount();ruby.unmount()
}
const memoryStorage=()=>{const records=new Map();return {records,
  getItem:key=>records.get(key)??null,setItem:(key,value)=>records.set(key,value),removeItem:key=>records.delete(key)}}
const importKey=(sessionId,resourceId)=>`dsh.nexttavern.card-import.v1.${encodeURIComponent(JSON.stringify([sessionId,resourceId]))}`
const listResponse=resources=>({ok:true,text:async()=>JSON.stringify({resources})})
async function resourcePanel(jsonFetch,storage,sessionId='story',messages=[],handoff={}){
  const r=hooks(),p=panels(r,jsonFetch,new Map(),{importRequestStorage:storage,toast:message=>messages.push(message)})
  r.mount(p.ResourcesPanel,{sessionId,...handoff});await r.flush();return r
}
const clickImport=async r=>{await button(r,'载入当前').props.onClick();await r.flush()}
const importFetch=onPost=>async(url,init)=>url==='/api/roleplay/jobs'
  ?onPost(JSON.parse(init.body)):url.includes('/openings')?{candidates:[]}:{cardImport:null}
{
  const r=hooks(),selections=[],switching=deferred()
  const a={provider:'channel-a',model:'same-model'},b={provider:'channel-b',model:'same-model'}
  let reads=0
  const p=panels(r,async()=>{
    if(++reads>1)throw Object.assign(Error('catalog refresh unavailable'),{status:400})
    return {...modelReply,main:a,catalog:[a,b]}
  },new Map(),{selectMainModel:async(sessionId,route)=>{selections.push({sessionId,route});await switching.promise}})
  r.mount(p.ModelPanel,{sessionId:'story'});await r.flush()
  nodes(r.seat).find(n=>n?.props?.['aria-label']==='当前对话主模型').props.onChange({target:{value:'channel-b\u0000same-model'}})
  await r.flush()
  assert.match(text(r.seat),/还没切换.*切换当前对话主模型/)
  assert.match(text(r.seat),/上次确认的主模型为 same-model · channel-a/,'a pending same-name choice keeps the active channel visible')
  assert.equal(selections.length,0)
  const pending=button(r,'切换当前对话主模型').props.onClick();await r.flush()
  assert.equal(selections.length,1)
  assert.match(text(r.seat),/正在切换当前对话主模型/)
  assert.doesNotMatch(text(r.seat),/还没切换/)
  assert.equal(r.seat.props.disabled,true)
  switching.resolve();await pending;await r.flush()
  assert.match(text(r.seat),/主模型已切换，但模型目录刷新失败/,'a failed catalog read must not deny a confirmed model selection')
  assert.equal(button(r,'切换当前对话主模型').props.disabled,true,'the confirmed selection remains selected after a failed refresh')
  r.unmount()
}
for(const fault of [
  {error:Object.assign(Error('model unavailable'),{status:400,code:'session/model-unavailable'}),known:true},
  {error:Object.assign(Error('provider directory unavailable'),{status:503}),known:false},
  {error:TypeError('fetch failed'),known:false},
  {error:SyntaxError('unreadable response'),known:false},
]){
  const r=hooks(),a={provider:'channel-a',model:'same-model'},b={provider:'channel-b',model:'same-model'}
  const p=panels(r,async()=>({...modelReply,main:a,catalog:[a,b]}),new Map(),{
    selectMainModel:async()=>{throw fault.error},
  })
  r.mount(p.ModelPanel,{sessionId:'story'});await r.flush()
  const choice=()=>nodes(r.seat).find(n=>n?.props?.['aria-label']==='当前对话主模型')
  choice().props.onChange({target:{value:'channel-b\u0000same-model'}})
  await r.flush();await button(r,'切换当前对话主模型').props.onClick();await r.flush()
  if(fault.known){
    assert.match(text(r.seat),/主模型切换失败：model unavailable/,'a definite server refusal is shown as a failed choice')
    assert.doesNotMatch(text(r.seat),/无法确认主模型切换结果/)
  }else{
    assert.match(text(r.seat),/无法确认主模型切换结果/,'network, server and unreadable replies preserve the unknown outcome')
    assert.doesNotMatch(text(r.seat),/主模型切换失败：/)
  }
  assert.equal(choice().props.value,'channel-b\u0000same-model','the requested choice remains available for correction or verification')
  assert.equal(button(r,'切换当前对话主模型').props.disabled,false)
  r.unmount()
}
{
  const r=hooks(),selections=[],requests=[]
  const ordinary={provider:'relay-messages',model:'deepseek-flash',label:'DeepSeek Flash',
    requestMaterialText:{schemaVersion:1,user:'role-and-position',assistant:'unsupported',systemAtDepth:'unsupported'}}
  const compatible={provider:'relay-chat',model:'deepseek-flash',label:'DeepSeek Flash',
    requestMaterialText:{schemaVersion:1,user:'role-and-position',assistant:'role-and-position',systemAtDepth:'role-and-position'}}
  let main=ordinary
  const p=panels(r,async(url,init)=>{requests.push({url,init});return {...modelReply,main,catalog:[ordinary,compatible]}},new Map(),{
    selectMainModel:async(sessionId,route)=>{selections.push({sessionId,route});main=compatible}
  })
  r.mount(p.ModelPanel,{sessionId:'story'});await r.flush()
  assert.match(text(r.seat),/渠道是否接受由实际响应决定/)
  const choose=nodes(r.seat).find(n=>n?.type==='select'&&n.props['aria-label']==='当前对话主模型')
  assert.ok(choose,'the roleplay panel can choose the actual main route without YAML')
  choose.props.onChange({target:{value:'relay-chat\u0000deepseek-flash'}});await r.flush()
  assert.deepEqual(selections,[],'choosing a route does not silently dispatch or save it')
  await button(r,'切换当前对话主模型').props.onClick();await r.flush()
  assert.deepEqual(selections,[{sessionId:'story',route:{provider:'relay-chat',model:'deepseek-flash'}}])
  assert.doesNotMatch(text(r.seat),/不支持.*消息的位置插入|已确认支持全部角色/)
  assert.match(text(r.seat),/切换.*不会自动发送或重发/)
  assert.ok(requests.every(({init})=>!init),'main selection uses the host selection operation, not auxiliary-purpose policy')
  r.unmount()
}
{
  const r=hooks(),post=deferred(),drafts=new Map(),authorRoute={provider:'p',model:'author-saved',reasoningEffort:'high'}
  const reply={...modelReply,purposes:[{id:'author-dialog',label:'作者对话'}],
    catalog:[{provider:'p',model:'author-saved'},{provider:'p',model:'author-next'}],
    session:{revision:1,allMain:false,routes:{'author-dialog':authorRoute}}}
  let submitted
  const p=panels(r,async(_,init)=>{
    if(!init)return reply
    submitted=JSON.parse(init.body);return post.promise
  },drafts)
  r.mount(p.ModelPanel,{sessionId:'story'});await r.flush()
  const authorRow=()=>nodes(r.seat).find(n=>n?.type==='div'&&n.props.className==='dsh-rp-item'&&n.props.key==='author-dialog')
  assert.ok(authorRow(),'the actual ModelPanel renders the server-provided Author purpose')
  assert.ok(text(authorRow()).includes('作者对话'))
  const allMain=()=>nodes(r.seat).find(n=>n?.type==='input')
  allMain().props.onChange({target:{checked:true}});await r.flush()
  assert.deepEqual(drafts.get('story:models-session').settings.routes['author-dialog'],authorRoute,
    'changing all-main preserves the saved Author route and reasoning effort')
  allMain().props.onChange({target:{checked:false}});await r.flush()
  const authorSelect=nodes(authorRow()).find(n=>n?.type==='select'&&n.props.value==='p\u0000author-saved')
  assert.ok(authorSelect,'the Author model control starts from the saved server route')
  authorSelect.props.onChange({target:{value:'p\u0000author-next'}});await r.flush()
  allMain().props.onChange({target:{checked:true}});await r.flush()
  const saved=button(r,'保存辅助任务路由').props.onClick();await r.flush()
  assert.deepEqual(submitted.settings.routes['author-dialog'],{provider:'p',model:'author-next'},
    'saving sends the edited Author route through the actual panel POST')
  assert.equal(submitted.settings.allMain,true);assert.equal(submitted.expectedRevision,1)
  assert(controls(r.seat).every(c=>c.disabled),'model saving locks scope, routes and input controls')
  const later={dirty:true,settings:{allMain:false},baseRevision:1};drafts.set('story:models-session',later)
  post.resolve({...reply,session:{revision:2,allMain:true,routes:submitted.settings.routes}});await saved;await r.flush()
  assert.equal(drafts.get('story:models-session'),later,'a reopened panel draft survives the former save')
  assert(!r.seat.props.disabled);r.unmount()
}
const originalFetch=globalThis.fetch,originalSetInterval=globalThis.setInterval,
  originalClearInterval=globalThis.clearInterval,originalDocument=globalThis.document
try{
  {
    globalThis.document={}
    globalThis.fetch=async()=>listResponse([importResource])
    const storage=memoryStorage(),requests=[],messages=[],completedJobs=new Map()
    const jsonFetch=importFetch(request=>{
      requests.push(request)
      const record=JSON.parse(storage.getItem(importKey(request.sessionId,request.resourceId)))
      assert.equal(record.requestId,request.requestId,'identity must be durable before the POST')
      assert.deepEqual(Object.keys(record).sort(),['createdAt','requestId','resourceId','schemaVersion','sessionId'])
      assert.equal(record.schemaVersion,1);assert(Number.isFinite(record.createdAt)&&record.createdAt>=0)
      const saved=JSON.stringify(record)
      for(const privateValue of [importResource.name,importResource.path,importResource.text])assert(!saved.includes(privateValue))
      if(!completedJobs.has(request.requestId))completedJobs.set(request.requestId,{status:'completed',requestId:request.requestId})
      if(requests.length<=2)throw Error('lost completed response')
      return {job:completedJobs.get(request.requestId)}
    })
    const r=await resourcePanel(jsonFetch,storage,'story',messages)
    await clickImport(r);await clickImport(r)
    assert.equal(requests[0].requestId,requests[1].requestId,'same mount retries retain identity')
    r.unmount()
    const fresh=await resourcePanel(jsonFetch,storage,'story',messages)
    await clickImport(fresh)
    assert.equal(requests.length,3)
    assert.equal(completedJobs.size,1,'UI retries consult one simulated completed server receipt')
    assert.equal(requests[0].requestId,requests[2].requestId,
      'lost completed response must reuse one client request identity after remount')
    assert.equal(requests[0].resourceId,importResource.id)
    assert.equal(storage.records.size,0,'matching completed receipt clears the index')
    assert.equal(messages.at(-1),'原导入任务已完成，请核对当前角色卡和开场')
    await clickImport(fresh)
    assert.notEqual(requests[3].requestId,requests[0].requestId,'explicit import after completed receipt creates a new identity')
    assert.equal(messages.at(-1),'角色卡已导入，请选择开场')
    fresh.unmount()
  }
  {
    const descriptor=Object.getOwnPropertyDescriptor(globalThis,'localStorage'),storage=memoryStorage(),requests=[]
    let unreadable=true
    try{
      Object.defineProperty(globalThis,'localStorage',{configurable:true,get(){if(unreadable)throw Error('blocked');return storage}})
      const jsonFetch=importFetch(request=>{requests.push(request);return {job:{status:'running'}}})
      const r=await resourcePanel(jsonFetch,undefined);await clickImport(r)
      assert.equal(requests.length,0,'default localStorage access failures also block admission')
      unreadable=false;await clickImport(r);r.unmount()
      const fresh=await resourcePanel(jsonFetch,undefined);await clickImport(fresh);fresh.unmount()
      assert.equal(requests[0].requestId,requests[1].requestId,'default browser storage survives a new panel factory')
    }finally{
      if(descriptor)Object.defineProperty(globalThis,'localStorage',descriptor)
      else delete globalThis.localStorage
    }
  }
  {
    const storage=memoryStorage(),requests=[],messages=[]
    const receipts=[{status:'failed',error:'controlled failure'},{status:'unknown'},{status:'running'},
      {status:'completed',requestId:'wrong-request'}, {status:'completed'},null]
    const jsonFetch=importFetch(request=>{
      requests.push(request);const job=receipts.shift()
      return job===null?{}:{job}
    })
    for(let i=0;i<6;i++){
      const r=await resourcePanel(jsonFetch,storage,'story',messages);await clickImport(r);r.unmount()
      assert.equal(storage.records.size,1,'failed, unknown and untrusted completed replies retain recovery identity')
    }
    assert(requests.every(request=>request.requestId===requests[0].requestId))
    assert(messages.some(message=>message.includes('回执与原请求标识不一致')))
    assert(messages.some(message=>message.includes('状态无法确认')))
  }
  {
    const key=importKey('story',importResource.id),messages=[];let posts=0
    const noPost=importFetch(()=>{posts++;return {}})
    for(const failure of ['read','write','bad-json','unknown-schema','invalid-time','invalid-request','oversized-record']){
      const storage=memoryStorage()
      if(failure==='read')storage.getItem=()=>{throw Error('storage unavailable')}
      if(failure==='write')storage.setItem=()=>{throw Error('storage full')}
      if(failure==='bad-json')storage.records.set(key,'{broken')
      if(failure==='oversized-record')storage.records.set(key,' '.repeat(2049))
      if(failure==='unknown-schema'||failure==='invalid-time')storage.records.set(key,JSON.stringify({
        schemaVersion:failure==='unknown-schema'?2:1,sessionId:'story',resourceId:importResource.id,
        requestId:'existing-request',createdAt:failure==='invalid-time'?-1:1}))
      if(failure==='invalid-request')storage.records.set(key,JSON.stringify({schemaVersion:1,sessionId:'story',
        resourceId:importResource.id,requestId:'invalid request!',createdAt:1}))
      const before=storage.records.get(key)
      const r=await resourcePanel(noPost,storage,'story',messages);await clickImport(r);r.unmount()
      assert.equal(posts,0,`${failure} must prevent POST instead of replacing the recovery identity`)
      assert.equal(storage.records.get(key),before,'invalid or unreadable index is preserved')
    }
    assert(messages.some(message=>message.includes('浏览器站点存储')))
    assert(messages.some(message=>message.includes('版本不支持')))
    const storage=memoryStorage(),attempted=[]
    storage.setItem=(key,value)=>{attempted.push(JSON.parse(value).requestId);if(attempted.length===1)throw Error('full');storage.records.set(key,value)}
    const r=await resourcePanel(noPost,storage);await clickImport(r);assert.equal(posts,0)
    await clickImport(r);assert.equal(posts,1);assert.equal(attempted[0],attempted[1],'a failed write retains its preflight identity for retry');r.unmount()
  }
  {
    const storage=memoryStorage(),requests=[]
    const jsonFetch=importFetch(request=>{requests.push(request);return {job:{status:'running'}}})
    for(const [sessionId,resourceId] of [['story:one',importResource.id],['story:two',importResource.id],['story:one','b'.repeat(64)]]){
      globalThis.fetch=async()=>listResponse([{...importResource,id:resourceId}])
      const r=await resourcePanel(jsonFetch,storage,sessionId);await clickImport(r);r.unmount()
      assert(storage.records.has(importKey(sessionId,resourceId)))
    }
    assert.equal(new Set(requests.map(request=>request.requestId)).size,3,'session and content identity isolate operations')
    assert.equal(storage.records.size,3)
  }
  {
    globalThis.fetch=async()=>listResponse([importResource])
    const storage=memoryStorage(),requests=[],first=deferred(),opening=deferred(),messages=[]
    let handedOff=0,checks=0
    const jsonFetch=importFetch(request=>{requests.push(request);return first.promise})
    const r=await resourcePanel(jsonFetch,storage,'story',messages,{
      prepareImportedOpening:()=>++checks===1?opening.promise:Promise.resolve(),onImported:()=>handedOff++})
    const click=button(r,'载入当前').props.onClick
    const firstPost=click(),secondPost=click();await r.flush()
    await secondPost
    assert.equal(requests.length,1,'double click submits once while the progress control remains focusable')
    assert.equal(button(r,'载入当前').props['aria-disabled'],true)
    assert.equal(button(r,'载入当前').props.disabled,undefined)
    assert(nodes(r.seat).some(node=>node?.type==='progress'&&node.props.value===undefined))
    assert(text(r.seat).includes('正在载入角色卡…'))
    first.resolve({job:{status:'completed',requestId:requests[0].requestId}});await r.flush()
    assert.equal(storage.records.size,0)
    assert.equal(handedOff,0,'the resource panel remains while the opening handoff is pending')
    assert(text(r.seat).includes('正在准备开场…'))
    opening.reject(Error('controlled session refresh failure'));await firstPost;await r.flush()
    assert(nodes(r.seat).some(node=>node?.props?.role==='alert'&&text(node).includes('controlled session refresh failure')))
    assert.equal(handedOff,0)
    await button(r,'重试读取开场').props.onClick();await r.flush()
    assert.equal(checks,2)
    assert.equal(requests.length,1,'opening retry must not submit the completed import again')
    assert.equal(handedOff,1)
    assert(!nodes(r.seat).some(node=>node?.type==='progress'))
    r.unmount()
  }
  {
    const storage=memoryStorage(),requests=[],status=deferred(),savedSetTimeout=globalThis.setTimeout
    let handedOff=0,polls=0
    const jsonFetch=async(url,init)=>{
      if(url.startsWith('/api/roleplay/jobs?')){polls++;return status.promise}
      const request=JSON.parse(init.body);requests.push(request)
      return requests.length===1?{job:{id:'library-job',status:'queued',requestId:request.requestId}}
        :{job:{id:'library-job',status:'completed',requestId:requests[0].requestId}}
    }
    const r=await resourcePanel(jsonFetch,storage,'story',[],{onImported:()=>handedOff++})
    globalThis.setTimeout=(fn,ms,...args)=>ms===3000?queueMicrotask(fn):savedSetTimeout(fn,ms,...args)
    try {
      const pending=button(r,'载入当前').props.onClick();await r.flush()
      assert(text(r.seat).includes('角色卡载入任务排队中…'))
      assert.equal(polls,1)
      status.resolve({jobs:[{id:'library-job',status:'failed',requestId:requests[0].requestId,error:'controlled job failure'}]})
      await pending;await r.flush()
      assert(nodes(r.seat).some(node=>node?.props?.role==='alert'&&text(node).includes('controlled job failure')))
      assert.equal(handedOff,0)
      await button(r,'重试载入').props.onClick();await r.flush()
      assert.deepEqual(requests[1],{sessionId:'story',action:'retry',jobId:'library-job'})
      assert.equal(handedOff,1)
      assert.equal(storage.records.size,0)
    }finally{globalThis.setTimeout=savedSetTimeout;r.unmount()}
  }
  {
    const r=hooks(),report={schemaVersion:2,total:4,omitted:0,
      counts:{interpreted:4,'preserved-unexecuted':0,'missing-external-resource':0,'requires-optional-analysis':0},
      evidence:{originalSaved:'not-assessed',callableCapabilities:'not-assessed',
        resourceAvailability:'declarations-only',originalGameplay:'not-assessed'},entries:[
        {sourcePointer:'/data/rules',status:'interpreted',reason:'native-author-projection'},
        {sourcePointer:'/data/worldbook',status:'interpreted',reason:'passive-material-projection'},
        {sourcePointer:'/data/cards',status:'interpreted',reason:'native-author-projection'},
        {sourcePointer:'/data/compatibility/sillytavernMacroFields',status:'interpreted',reason:'structured-projection'}]}
    const Panel=createCardImportPanel({React:r.React,toast(){},
      fetchState:async()=>({cardImport:{capabilityReport:report}}),jsonFetch:async()=>({candidates:[]})})
    r.mount(Panel,{sessionId:'native'});await r.flush()
    const displayed=text(r.seat)
    for(const label of ['作者规则','被动资料','人物资料','原始宏字段','不等同于自动触发的世界书',
      '已读取原生作者字段，不代表相关脚本已运行','不代表原卡玩法已验证',
      '原件保存：本报告未评估保存结果','可调用能力：本报告未评估运行与调用结果',
      '未验证实际资源可用性','原卡玩法：本报告未评估'])assert(displayed.includes(label),label)
    assert(!displayed.includes('该声明尚待核对'),'known Native projection reasons have useful descriptions')
    assert(!displayed.includes('已验证原卡玩法'))
    r.unmount()
  }
  for(const [kind,label,description] of [
    ['uploaded-original','下载上传原件','上传原件保留最初上传的文件名与字节'],
    ['authored-document','导出作者文档','作者文档来自互动写卡，不是上传原件'],
    [undefined,'导出源文档','源文档来源尚未确认'],
  ]) {
    const r=hooks(),p=panels(r,async()=>({jobs:[],originalSourceKind:kind}))
    r.mount(p.ExportPanel,{sessionId:'source-kind'});await r.flush()
    assert(nodes(r.seat).some(node=>node?.type==='a'&&text(node)===label),label)
    assert(text(r.seat).includes(description))
    assert(text(r.seat).includes('包含当前已保存设定的派生导出'))
    assert(!text(r.seat).includes('导出上传源文件'))
    r.unmount()
  }
  {
    let tick,kind='uploaded-original',reads=0
    const savedSetInterval=globalThis.setInterval,savedClearInterval=globalThis.clearInterval
    globalThis.setInterval=fn=>(tick=fn,1);globalThis.clearInterval=()=>{}
    const r=hooks(),p=panels(r,async url=>{
      assert(url.startsWith('/api/roleplay/jobs?'),'source kind uses the existing jobs read')
      reads++;return {jobs:[],originalSourceKind:kind}
    })
    try {
      r.mount(p.ExportPanel,{sessionId:'changing-source'});await r.flush()
      assert(nodes(r.seat).some(node=>node?.type==='a'&&text(node)==='下载上传原件'))
      kind='authored-document';tick();await r.flush()
      assert(nodes(r.seat).some(node=>node?.type==='a'&&text(node)==='导出作者文档'))
      assert.equal(reads,2,'one jobs read per existing refresh also updates source kind')
    } finally {
      r.unmount();globalThis.setInterval=savedSetInterval;globalThis.clearInterval=savedClearInterval
    }
  }
  {
    globalThis.fetch=async()=>listResponse([importResource])
    const storage=memoryStorage(),requests=[],first=deferred(),second=deferred(),messages=[]
    const jsonFetch=importFetch(request=>{
      requests.push(request)
      return requests.length===1?first.promise:requests.length===2?second.promise:{job:{status:'running'}}
    })
    const old=await resourcePanel(jsonFetch,storage,'story',messages),oldPost=button(old,'载入当前').props.onClick()
    await old.flush();old.unmount()
    const fresh=await resourcePanel(jsonFetch,storage,'story',messages),freshPost=button(fresh,'载入当前').props.onClick()
    await fresh.flush();assert.equal(requests[0].requestId,requests[1].requestId)
    second.resolve({job:{status:'completed',requestId:requests[1].requestId}});await freshPost;await fresh.flush()
    await clickImport(fresh)
    assert.notEqual(requests[2].requestId,requests[0].requestId)
    const messagesBeforeOldReply=messages.slice()
    first.resolve({job:{status:'completed',requestId:requests[0].requestId}});await oldPost
    assert.equal(JSON.parse(storage.getItem(importKey('story',importResource.id))).requestId,requests[2].requestId,
      'late completed reply must not clear the newer import identity')
    assert.deepEqual(messages,messagesBeforeOldReply,'a closed panel must not surface a stale import result');fresh.unmount()
  }
  {
    const storage=memoryStorage(),requests=[],messages=[];let refuseClear=true
    storage.removeItem=key=>{if(refuseClear)throw Error('clear unavailable');storage.records.delete(key)}
    const jsonFetch=importFetch(request=>{requests.push(request);return {job:{status:'completed',requestId:request.requestId}}})
    const r=await resourcePanel(jsonFetch,storage,'story',messages);await clickImport(r);r.unmount()
    assert.equal(storage.records.size,1)
    assert.equal(messages.at(-1),'角色卡导入：原导入任务已完成，但无法清除恢复标识；请检查浏览器站点存储，之后可再次点击确认同一任务',
      'completed import with a cleanup error must not be described as an import failure')
    refuseClear=false
    const fresh=await resourcePanel(jsonFetch,storage);await clickImport(fresh);fresh.unmount()
    assert.equal(requests[0].requestId,requests[1].requestId);assert.equal(storage.records.size,0)
  }
  {
    globalThis.fetch=async()=>({ok:true,text:async()=>JSON.stringify({resources:[]})})
    const r=hooks(),report={total:4,omitted:0,counts:{interpreted:1,'preserved-unexecuted':1,
      'missing-external-resource':1,'requires-optional-analysis':1},entries:[
      {sourcePointer:'/data/name',status:'interpreted',reason:'structured-projection'},
      {sourcePointer:'/data/extensions/example',status:'preserved-unexecuted',reason:'extension-runtime-not-wired'},
      {sourcePointer:'/data/assets/0',status:'missing-external-resource',reason:'external-asset-not-bundled'},
      {sourcePointer:'/data/extensions/analysis',status:'requires-optional-analysis',reason:'optional-analysis-not-run'}]}
    const CardImportPanel=createCardImportPanel({React:r.React,toast(){},
      fetchState:async()=>({cardImport:{capabilityReport:report}}),jsonFetch:async()=>({candidates:[]})})
    r.mount(CardImportPanel,{sessionId:'story'});await r.flush()
    const displayed=text(r.seat)
    const capabilities=nodes(r.seat).filter(node=>node?.props?.['data-capability'])
    assert.equal(capabilities.length,4)
    for(const label of ['已整理为角色资料','导入时保留，未运行','缺少外部资源','需要可选分析']) {
      const capability=capabilities.find(node=>text(node).includes(label))
      assert(capability,`capability status ${label} is visible`)
      assert.equal(nodes(capability).find(node=>node?.type==='strong').props.children[0],1)
    }
    assert(displayed.includes('媒体资源缺少外部资源 · 卡内未附带资源；外部地址尚未验证'))
    assert(!displayed.includes('URL 已验证'))
    r.unmount()
  }
  const first=deferred(),second=deferred();let fetchCalls=0
  globalThis.fetch=async()=>fetchCalls++===0?first.promise:second.promise
  const a=deferred(),b=deferred(),r=hooks(),p=panels(r,async url=>url.includes('resourceId=a')?a.promise:b.promise)
  r.mount(p.ResourcesPanel,{sessionId:'old'});await r.flush()
  r.mount(p.ResourcesPanel,{sessionId:'new'});await r.flush()
  const response=resources=>({ok:true,text:async()=>JSON.stringify({resources})})
  second.resolve(response([{id:'a',name:'A',path:'a'},{id:'b',name:'B',path:'b'}]));await r.flush()
  first.resolve(response([{id:'old',name:'OLD',path:'old'}]));await r.flush();assert(!text(r.seat).includes('OLD'))
  const view=nodes(r.seat).filter(n=>n?.type==='button'&&text(n)==='查看')
  const pa=view[0].props.onClick(),pb=view[1].props.onClick()
  b.resolve({text:'NEW_PREVIEW'});await pb;await r.flush();a.resolve({text:'OLD_PREVIEW'});await pa;await r.flush()
  assert(text(r.seat).includes('NEW_PREVIEW'));assert(!text(r.seat).includes('OLD_PREVIEW'));r.unmount()
  let tick;globalThis.setInterval=fn=>(tick=fn,1);globalThis.clearInterval=()=>{}
  const old=deferred(),fresh=deferred();let gets=0;const e=hooks(),ep=panels(e,async(_,init)=>init?{}:gets++===0?old.promise:fresh.promise)
  e.mount(ep.ExportPanel,{sessionId:'story'});await e.flush();tick();assert.equal(gets,1,'slow polls must not overlap or starve every response')
  const started=button(e,'导出小说原文').props.onClick();await e.flush()
  fresh.resolve({jobs:[{id:'j',kind:'novel-export',status:'completed',resourceId:'file'}]});await started;await e.flush()
  old.resolve({jobs:[{id:'j',kind:'novel-export',status:'running'}]});await e.flush()
  assert(text(e.seat).includes('下载文件'),'late jobs response must not erase completed download');e.unmount()
  const retry=deferred(),rr=hooks();let posts=0
  const rp=panels(rr,async(_,init)=>{if(init){posts++;return retry.promise}return {jobs:[{id:'retry-job',kind:'novel-export',status:'failed'}]}})
  rr.mount(rp.ExportPanel,{sessionId:'story'});await rr.flush();const click=button(rr,'重试').props.onClick
  const request=click();click();await rr.flush();assert.equal(posts,1,'double retry must not duplicate a paid job steering request');assert.equal(button(rr,'重试').props.disabled,true)
  retry.resolve({});await request;await rr.flush();assert.equal(button(rr,'重试').props.disabled,false);rr.unmount()
}finally{globalThis.fetch=originalFetch;globalThis.setInterval=originalSetInterval;
  globalThis.clearInterval=originalClearInterval;globalThis.document=originalDocument}
console.log('management-panels-ui=ok (durable import identity/reload/receipt/storage failures, save locks, stale responses and export polling)')
