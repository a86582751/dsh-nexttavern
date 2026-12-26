import {AUTHOR_NATIVE_MVU_HOOK_EVENTS} from '../core/author-native-mvu-hook-types.js'
import {AUTHOR_NATIVE_HELPER_COMPAT_VERSION} from '../core/author-native-origin.js'
import type {AuthorDomScene} from './author-dom-scene.js'
import type {RoleplayExtensionFailureV1} from '../core/roleplay-extension-types.js'
import {HELPER_NATIVE_SDK_GLOBALS,READER_NATIVE_RESOURCE_CSP,READER_SCENE_BOOTSTRAP_SLOT,
  type AuthorPersonaFrame} from '../core/reader-native-parent-realm.js'
import {createReaderDocumentLayoutRealm,type ReaderDocumentLayoutConfig} from '../core/tavern-author-reader-document-layout.js'
import {legacyLorebookEntriesV1} from '../core/tavern-named-worldbook-data.js'
import {createAuthorNativeMvuApi} from './author-native-mvu-sdk.js'
import {createAuthorNativeMvuTrialEvents} from './author-native-mvu-trial.js'
import {createAuthorNativeEventOwner} from './author-native-events.js'
import {createAuthorNativeScriptButtonCatalog,type AuthorNativeButtonScriptV1} from './author-native-script-buttons.js'
import {createAuthorNativeMvuHookGraph} from '../core/author-native-mvu-hook-graph.js'
import {createAuthorNativeMessageReads,createAuthorNativeMessageVariables} from '../core/author-native-message-variables.js'
import {createAuthorNativeCurrentRegex,createAuthorNativeFormatterV1} from '../core/author-native-current-regex.js'
import {TAVERN_PROMPT_TRANSFORM_LIMITS_V1} from '../core/tavern-prompt-transform-types.mjs'
import {communityDefaultPresetDataV1} from '../core/community-preset-types.js'
import type {CommunityAuthorPresetCatalogV1,CommunityPresetDataV1} from '../core/community-preset-types.js'
import type {AuthorCharacterLibraryPacketV1} from '../core/roleplay-author-character-library.js'
import type {AuthorNativeLibraryReadV1} from '../core/author-native-helper-types.js'
import {createAuthorNativeVariableWriters} from '../core/author-native-variable-writers.js'
import {createAuthorNativeGenerationApi} from '../core/author-native-generation-api.js'
import {createAuthorNativeCommandLanguageV1} from '../core/author-native-commands.js'
import type {AuthorNativeProgramV1} from '../core/author-native-program.mjs'
import type {AuthorNativeHelperSnapshotV1,AuthorNativeHelperRealmBindingV1,AuthorNativeHelperHostV1,
  AuthorNativeHelperFrameOptionsV1,AuthorNativeHelperFrameControllerV1,AuthorNativeHelperResourceV1,
  AuthorNativeHelperGenerationCallbackV1,AuthorNativeHelperGenerationInvocationV1,
  AuthorNativeHelperGenerationResultV1,AuthorNativeHelperMvuHookResultV1,
  AuthorNativeSelfScriptV1} from '../core/author-native-helper-types.js'
import type {AuthorNativeMvuHookRequest,AuthorNativeMvuHookDiagnostic} from '../core/author-native-mvu-hook-types.js'

/** Both serialized guests address only their own frame's notification handles. */
export function installAuthorToastr(realm:{toastr?:unknown},send:(data:object)=>void,current:()=>boolean):void {
  if(realm.toastr!=null)return
  let nextId=0
  const notify=(level:string)=>(message:unknown,title?:unknown)=>{
    if(!current())return
    const id=++nextId
    send({op:'toast',id,level,title:String(title??'').slice(0,200),message:String(message??'').slice(0,2000)})
    return id
  }
  const remove=(id?:number)=>{if(current())send({op:'toast-remove',id})}
  realm.toastr={info:notify('info'),success:notify('success'),warning:notify('warning'),error:notify('error'),clear:remove,remove}
}

/** Serialized into the child before unmodified Source scripts. All asynchronous
 * code in this window shares one principal; script locations are DATA only. */
export function authorNativeHelperBootstrap(initial:AuthorNativeHelperSnapshotV1,initialReadScope:string,
  channel:string,realmId:string,resource:AuthorNativeHelperResourceV1,
  scripts:readonly {readonly javascript:string}[],libraries:readonly {readonly javascript:string}[],
  createLayout:typeof createReaderDocumentLayoutRealm,layoutConfig:ReaderDocumentLayoutConfig,
  importModule:(url:string)=>Promise<unknown>,createMvu:typeof createAuthorNativeMvuApi,
  createEvents:typeof createAuthorNativeEventOwner,createButtons:typeof createAuthorNativeScriptButtonCatalog,
  buttonScripts:readonly AuthorNativeButtonScriptV1[],createMessageReads:typeof createAuthorNativeMessageReads,
  createMessageVariables:typeof createAuthorNativeMessageVariables,
  createCurrentRegex:typeof createAuthorNativeCurrentRegex,createVariableWriters:typeof createAuthorNativeVariableWriters,
  routeEvents=false,createHookGraph?:typeof createAuthorNativeMvuHookGraph,
  initialPresetLibrary?:CommunityAuthorPresetCatalogV1,defaultPreset?:CommunityPresetDataV1,
  createFormatter?:typeof createAuthorNativeFormatterV1,formatterLimits?:typeof TAVERN_PROMPT_TRANSFORM_LIMITS_V1,
  initialCharacterLibrary?:AuthorCharacterLibraryPacketV1,createGeneration?:typeof createAuthorNativeGenerationApi,
  createCommands?:typeof createAuthorNativeCommandLanguageV1,
  createTrialEvents?:typeof createAuthorNativeMvuTrialEvents,
  hookEvents:typeof AUTHOR_NATIVE_MVU_HOOK_EVENTS=AUTHOR_NATIVE_MVU_HOOK_EVENTS,
  helperVersion?:string,legacyLorebookEntries?:typeof legacyLorebookEntriesV1,
  installToastr?:typeof installAuthorToastr,initialPort?:MessagePort):void {
  parent.dispatchEvent(new CustomEvent('nexttavern-author-realm-ready',{detail:window.frameElement}))
  const realm=window as any,clone=(value:any)=>value===undefined?undefined:structuredClone(value)
  let snapshot=initial,scope=initialReadScope,active=true,sequence=0,sourceLoaded=false
  const idlePresetBarrier=Promise.resolve()
  let presetLibrary=initialPresetLibrary,pendingLoadedName:string|undefined,presetBarrier=idlePresetBarrier
  const trackPresetBarrier=(barrier:Promise<void>)=>{
    presetBarrier=barrier
    void barrier.then(()=>{if(presetBarrier===barrier)presetBarrier=idlePresetBarrier},()=>{})
  }
  let characterLibrary=initialCharacterLibrary
  const libraryReads=new Map<string,AuthorNativeLibraryReadV1>()
  const recordLibraryRead=(read:AuthorNativeLibraryReadV1)=>libraryReads.set(JSON.stringify(read),read)
  const presetRead=(selector:string,operation:Extract<AuthorNativeLibraryReadV1,{kind:'preset'}>['operation'])=>{
    if(presetLibrary)recordLibraryRead({kind:'preset',revision:presetLibrary.revision,selector,operation})
  }
  const characterRead=(selector:string,operation:'regex'|'bindings')=>{
    if(characterLibrary)recordLibraryRead({kind:'character',epoch:characterLibrary.epoch,selector,operation})
  }
  let messageVariables:ReturnType<typeof createMessageVariables>|undefined
  const messageData=()=>messageVariables??=createMessageVariables(snapshot,snapshot.numerical)
  let avatarStyle:HTMLStyleElement|undefined,userAvatar:string|null|undefined,charAvatar:string|null|undefined
  const updateAvatarStyles=()=>{
    const paths=snapshot.avatarPaths
    const userChanged=paths?.user!==userAvatar
    if(!userChanged&&paths?.character===charAvatar)return false
    userAvatar=paths?.user;charAvatar=paths?.character
    avatarStyle??=document.head.appendChild(document.createElement('style'))
    const background=(uri:string|null|undefined)=>uri?'url('+JSON.stringify(uri)+')':'none'
    avatarStyle.textContent=paths?'.user_avatar,.user-avatar{background-image:'+background(userAvatar)+'}'
      +'.char_avatar,.char-avatar{background-image:'+background(charAvatar)+'}':''
    return userChanged
  }
  updateAvatarStyles()
  let port:MessagePort|undefined
  const sourceUrls:string[]=[]
  let layout:ReturnType<typeof createReaderDocumentLayoutRealm>|undefined,layoutRevision=0
  const layoutWrites=new Map<number,{resolve():void;reject(error:Error):void}>()
  const frame=window.frameElement as HTMLIFrameElement
  let ownHeight=frame.style.height
  const height=async(value:number)=>{
    const id=++sequence
    ownHeight=`${Math.ceil(value)}px`;frame.style.height=ownHeight
    await new Promise<void>((resolve,reject)=>{
      layoutWrites.set(id,{resolve,reject});send({op:'layout-height',id,revision:layoutRevision,height:value})
    })
  }
  const frameChanges=new MutationObserver(records=>{
    if(records.some(record=>record.attributeName==='height')||frame.style.height!==ownHeight){
      // An explicit author frame size pauses automatic sizing until an
      // explicit Auto/Fit retry, following the shared Reader layout policy.
      layout?.pause();void height(frame.getBoundingClientRect().height).catch(error=>{if(active)report(error)})
    }
  })
  frameChanges.observe(frame,{attributes:true,attributeFilter:['style','height']})
  const queued:object[]=[],pending=new Map<number,{resolve(value:any):void;reject(error:Error):void}>()
  const messageReads=createMessageReads(initialReadScope,'AUTHOR_NATIVE_MIXED_READ_BASIS')
  // A committed value can survive loss of the parent's current read scope.
  // Track the snapshot actually adopted with that reply, rather than its value's optional snapshot.
  const repliesWithSnapshot=new WeakMap<object,{readScope:string;numerical:typeof snapshot.numerical}|undefined>()
  let invocation:{id:string;effects:any[];callbackId:string}|undefined
  let mutableHook:{diagnostics:AuthorNativeMvuHookDiagnostic[];callbackId:string}|undefined
  const send=(message:object)=>{if(port)port.postMessage(message);else queued.push(message)}
  const dispatchRequest=(operation:string,payload:unknown,readScope:string,operationId:string):Promise<any>=>new Promise((resolve,reject)=>{
    if(!active){reject(Error('AUTHOR_NATIVE_BINDING_REVOKED'));return}
    const id=++sequence;pending.set(id,{resolve,reject})
    try {send({op:'request',id,request:{operationId,operation,payload,readScope}})}
    catch(error){pending.delete(id);reject(error)}
  })
  const request=(operation:string,payload:unknown,readScope=scope,operationId:string=crypto.randomUUID()):Promise<any>=>
    presetBarrier.then(()=>dispatchRequest(operation,payload,readScope,operationId))
  const filters=new Map<string,Function>()
  const retireFilters=(ids:readonly string[])=>{for(const id of ids)filters.delete(id)}
  const mutatePrompts=(mutation:unknown)=>{
    const operationId=crypto.randomUUID()
    const work=request('mutate-prompts',{resource,mutation,libraryReads:[...libraryReads.values()]},scope,operationId)
      .then(reply=>retireFilters(reply?.retiredFilterCallbackIds??[]))
    void work.catch(report)
    return operationId
  }
  const available=(value:any)=>value?.kind==='available'?value.variables:{}
  const sharedCapture=(options:any)=>{
    const type=options.type??'chat',scopes=snapshot.sharedScopes,extensions=scopes?.extensions,
      capture=type==='extension'
        ?extensions&&Object.hasOwn(extensions,options.extension_id)?extensions[options.extension_id]:undefined
        :scopes?.[type as 'global'|'character'|'preset']
    if(!capture)throw Error('AUTHOR_NATIVE_VARIABLE_SCOPE_UNAVAILABLE')
    return capture
  }
  const variables=(options:any={type:'chat'})=>{
    const type=options.type??'chat'
    if(type==='chat'){
      const base=available(snapshot.scopeFrame.scopes.chat),retained=snapshot.ordinaryChat.replaceOrdinary
        ?Object.hasOwn(base,'stat_data')?{stat_data:base.stat_data}:{}:base
      const result={...clone(retained),...clone(snapshot.ordinaryChat.values)}
      for(const key of snapshot.ordinaryChat.deletedKeys??[])delete result[key]
      return result
    }
    if(type==='global')return clone(snapshot.preparedSharedScopes?.global?.values??sharedCapture(options).values)
    if(type==='character'||type==='preset'||type==='extension')return clone(sharedCapture(options).values)
    if(type==='script'){
      const address=selfScript()
      if(address.variables===undefined)throw Error('AUTHOR_NATIVE_SCRIPT_VARIABLES_UNAVAILABLE')
      return clone(address.variables)
    }
    if(type==='message'){
      const {message,values}=messageData().resolve(options)
      return clone(projectMessageVariables(message,values))
    }
    throw Error('AUTHOR_NATIVE_VARIABLE_SCOPE_UNAVAILABLE')
  }
  async function writeVariables(operation:string,payload:unknown,from=scope,operationId?:string) {
    const result=await request(operation,payload,from,operationId),basis=repliesWithSnapshot.get(result)
    // Helper publishes the snapshot before the ACK on the same port.
    if(basis&&basis.readScope===scope)messageReads.afterVariableWrite(from,scope,result)
    return result
  }
  const getChatMessages=(range:any='0-{{lastMessageId}}',options:any={})=>{
    const rows=snapshot.messages,last=rows.length-1
    const position=(id:string)=>{const n=Number(id.replaceAll('{{lastMessageId}}',String(last)))
      return n<0?rows.length+n:n}
    const match=String(range).match(/^(-?\d+|\{\{lastMessageId\}\})(?:-(-?\d+|\{\{lastMessageId\}\}))?$/)
    const start=match?position(match[1]!):0,end=match?position(match[2]??match[1]!):-1
    const result=rows.filter(row=>!!match&&row.index>=Math.min(start,end)&&row.index<=Math.max(start,end)
      &&(options.hide_state==='hidden'?row.is_hidden===true:options.hide_state==='unhidden'?row.is_hidden!==true:true)
      &&(!options.role||options.role==='all'||row.role===options.role))
      .map(row=>clone(messageData().chatMessage(row,options.include_swipes===true)))
    messageReads.remember(result,scope)
    return result
  }
  const setChatMessages=(rows:any[],options:any={})=>{
    const {readScope,selectionOnly}=messageReads.basis(rows)
    return request('set-chat-messages',{rows,refresh:options.refresh??'affected',selectionOnly},readScope).then(result=>{
      if(result.kind==='refused'||result.kind==='unknown')throw Error(result.code)
      return result
    })
  }
  const createChatMessages=async(rows:unknown,options:unknown={})=>{
    await awaitMessageVariableWrites()
    const step=messageData().planCreateChatMessages(rows,options,snapshot.readRevision)
    const result=await request('execute-commands',{command:'',step,pipe:''})
    if(result.kind!=='executed')throw Object.assign(Error(result.code),{result})
  }
  const variableWriters=createVariableWriters((options:any)=>{
    const type=options.type??'chat',readScope=scope
    if(!['chat','message','script','global','character','preset','extension'].includes(type))throw Error('AUTHOR_NATIVE_VARIABLE_SCOPE_UNAVAILABLE')
    const messageSelector=type==='message'?{type:'message' as const,message_id:options.message_id??'latest'}:undefined
    const selector=messageSelector??(type==='script'?{type:'script' as const}
      :type==='extension'?{type:'extension' as const,extension_id:options.extension_id}:type==='chat'?undefined:{type})
    const message=messageSelector?messageData().captureUpdate(messageSelector,projectMessageVariables):undefined
    const current=message?clone(message.current)
      :['global','character','preset','extension'].includes(type)?clone(sharedCapture(options).values):variables(options)
    const replaceNumerical=type==='chat'?captureChatVariableReplacement()
      :message?captureMessageVariableReplacement(message):undefined
    return {variables:current,commit:(next:any)=>{
      const nextVariables=message?.forTarget?message.forTarget(next):next
      return replaceNumerical?.(nextVariables)
        ||writeVariables('mutate-author-namespace',{nextVariables,...selector?{selector}:{}},readScope)
    }}
  },()=>realm._)
  function report(error:unknown):void {
    const code=error instanceof Error?error.message:String(error)
    mutableHook?.diagnostics.push({code,realmId,callbackId:mutableHook.callbackId})
    send({op:'diagnostic',code})
  }
  const events=createEvents<AuthorNativeHelperGenerationCallbackV1>({
    create:(event,once)=>({callbackId:crypto.randomUUID(),realmId,resource,event,once,makeFirst:false,order:0}),
    positioned:(previous,position)=>{
      const registration={...previous,makeFirst:position==='first',order:++sequence}
      void request('generation-listener-add',{registration}).catch(report)
      return registration
    },
    removed:registration=>{if(active)void request('generation-listener-remove',{callbackId:registration.callbackId}).catch(report)},
    beforeInvoke:registration=>{
      if(invocation)invocation.callbackId=registration.callbackId
      if(mutableHook)mutableHook.callbackId=registration.callbackId
    },report,
  })
  const trialEvents=createTrialEvents?.(createHookGraph!,events.registrations,events.request,hookEvents)
  const emit=async(event:string,args:readonly unknown[],callbackIds?:readonly string[])=>{
    const invoked=await events.emit(event,args,callbackIds?registration=>callbackIds.includes(registration.callbackId):undefined)
    return invoked.map(registration=>registration.callbackId)
  }
  const books=()=>snapshot.worldbook as any
  const generation=createGeneration!({realmId,current:()=>active,beforeStart:()=>awaitMessageVariableWrites(),
    request:(operation,payload,operationId)=>['stop-author-generation','stop-all-author-generations','generation-release',
      'author-generation-next','invoke-author-generation-filter','author-generation-filter-result'].includes(operation)
      ?dispatchRequest(operation,payload,scope,operationId):request(operation,payload,scope,operationId),filters,
    emit:(event,args)=>routeEvents?request('emit-event',{event,args}):emit(event,args)})
  const loadedBooks=new Map<string,any>()
  const staleBookSnapshots=new Set<string>()
  function adoptSnapshot(next:AuthorNativeHelperSnapshotV1,readScope:string) {
    // Replacing the capture retires the parsed messages immediately. Keep
    // current-book overrides only while the same read scope still owns them.
    if(readScope!==scope){loadedBooks.clear();staleBookSnapshots.clear()}
    messageVariables=undefined
    const previousPersonas=snapshot.personas
    snapshot=next
    scope=readScope
    const userAvatarChanged=updateAvatarStyles()
    if(userAvatarChanged||previousPersonas?.dataSha256!==next.personas?.dataSha256)refreshPersonaList()
  }
  const invalidateBook=(name:string)=>{
    loadedBooks.delete(name)
    staleBookSnapshots.add(name)
  }
  const book=async(name:string,requireMembership=false)=>{
    await presetBarrier
    const data=books(),stale=staleBookSnapshots.has(name)
    if(!stale&&!data?.names.includes(name))throw Error('AUTHOR_NATIVE_WORLDBOOK_UNAVAILABLE')
    const frozen=stale?undefined:loadedBooks.get(name)??data?.books.find((value:any)=>value.name===name)
    if(frozen?.entries&&(!requireMembership||frozen.membership))return frozen
    const originalScope=scope,value=await request('worldbook-read',{name,expectedDataSha256:data.dataSha256},originalScope)
    if(scope!==originalScope)throw Error('AUTHOR_NATIVE_READ_BASIS_CHANGED')
    loadedBooks.set(name,value);staleBookSnapshots.delete(name)
    return value
  }
  const bookBasis=(value:any)=>({dataSha256:books()?.dataSha256,readScope:scope,
    target:{bookId:value.address.bookId,contentRef:value.content,metadataRef:value.metadata}})
  const dataReads=new WeakMap<object,ReturnType<typeof bookBasis>|null>()
  const capturedBook=async(name:string)=>{
    await presetBarrier
    const originalScope=scope,value=await book(name)
    if(scope!==originalScope)throw Error('AUTHOR_NATIVE_READ_BASIS_CHANGED')
    return {value,basis:bookBasis(value)}
  }
  const readBook=async(name:string)=>{
    const {value,basis}=await capturedBook(name),entries=clone(value.entries)
    dataReads.set(entries,basis)
    for(const entry of entries)dataReads.set(entry,basis)
    return entries
  }
  const mutateBook=async(name:string,mutation:any,basis:ReturnType<typeof bookBasis>)=>{
    const reply=await request('worldbook-mutate',{
      name,mutation,expectedDataSha256:basis.dataSha256,target:basis.target},basis.readScope)
    if(reply.result.kind==='refused') {
      const code=reply.result.diagnostics[0]?.code??'AUTHOR_WORLDBOOK_MUTATION_REFUSED'
      if(code==='AUTHOR_WORLDBOOK_STALE_BASE')invalidateBook(name)
      throw Error(code)
    }
    if(reply.readError||!reply.worldbookReadCurrent&&!repliesWithSnapshot.has(reply))invalidateBook(name)
    if(reply.readError)throw Error(reply.readError.code,{cause:{result:reply.result,readError:reply.readError}})
    let currentBasis:ReturnType<typeof bookBasis>|null=null
    if(reply.worldbookReadCurrent&&reply.target&&reply.worldbook) {
      staleBookSnapshots.delete(name)
      const actual={name,address:{bookId:reply.target.bookId},content:reply.target.contentRef,
        metadata:reply.target.metadataRef,entries:reply.worldbook}
      loadedBooks.set(name,actual)
      currentBasis=bookBasis(actual)
    }
    // Operation outcomes describe the accepted event. A later shared-book
    // version can be a current read while those historical rows stay stale.
    const event=reply.result.receipt?.event,content=reply.target?.contentRef
    const outcomeBasis=currentBasis&&event?.key===content?.key&&event?.sha256===content?.sha256?currentBasis:null
    for(const [rows,read] of [[reply.worldbook,currentBasis],[reply.new_entries,outcomeBasis],
      [reply.deleted_entries,outcomeBasis]])if(rows) {
      dataReads.set(rows,read)
      for(const entry of rows)dataReads.set(entry,read)
    }
    return reply
  }
  const retainedBookBasis=(entries:unknown[])=>{
    const captured=dataReads.get(entries)
    if(captured===null)throw Error('AUTHOR_NATIVE_READ_BASIS_CHANGED')
    if(captured)return captured
    let basis:ReturnType<typeof bookBasis>|undefined
    for(const entry of entries){
      const read=entry&&typeof entry==='object'?dataReads.get(entry):undefined
      if(read===null)throw Error('AUTHOR_NATIVE_READ_BASIS_CHANGED')
      if(!read)continue
      if(basis&&(read.dataSha256!==basis.dataSha256||read.readScope!==basis.readScope
        ||read.target.bookId!==basis.target.bookId))
        throw Error('AUTHOR_NATIVE_MIXED_READ_BASIS')
      basis=read
    }
    return basis
  }
  const manageBooks=async(mutation:any,basis?:{dataSha256:string;readScope:string})=>{
    await presetBarrier
    const captured=basis??{dataSha256:books()?.dataSha256,readScope:scope}
    const reply=await request('worldbook-manage',{mutation,expectedDataSha256:captured.dataSha256},captured.readScope)
    if(reply.result.kind==='refused')throw Error(reply.result.diagnostics[0]?.code??'AUTHOR_WORLDBOOK_MUTATION_REFUSED')
    if(reply.readError||!repliesWithSnapshot.has(reply))invalidateBook(mutation.name)
    if(reply.readError)throw Error(reply.readError.code,{cause:{result:reply.result,readError:reply.readError}})
    return reply
  }
  const currentCharacter=(selector:string)=>{
    if(selector!=='current')throw Error('AUTHOR_NATIVE_CURRENT_CHARACTER_REQUIRED')
  }
  const currentChat=(selector:string)=>{
    if(selector!=='current')throw Error('AUTHOR_NATIVE_CURRENT_CHAT_REQUIRED')
  }
  const bindBooks=async(kind:'profile'|'character'|'chat',names:any)=>{
    await presetBarrier
    const data=books(),binding=data?.bindings.find((value:any)=>value.owner.kind===kind)
    if(!binding)throw Error('AUTHOR_NATIVE_WORLDBOOK_BINDING_UNAVAILABLE')
    const catalog=new Map<string,string>(data.catalog.books.map((value:any)=>[value.name,value.address.bookId])),
      id=(name:string)=>{
        const bookId=catalog.get(name)
        if(bookId===undefined)throw Error('AUTHOR_NATIVE_WORLDBOOK_UNAVAILABLE')
        return bookId
      }
    let selection:any
    if(kind==='profile')selection={kind,enabled:names.map(id)}
    else if(kind==='character')selection={kind,primary:names.primary===null?null:id(names.primary),
      additional:names.additional.map(id)}
    else selection={kind,bookId:id(names)}
    await manageBooks({kind:'bind-books',target:{owner:binding.owner,head:binding.head},selection})
  }
  const personas=()=>snapshot.personas as any
  const personaReads=new WeakMap<object,string>()
  const personaId=(id='current')=>id==='current'?personas()?.selectedId:id
  const personaFrame=window.frameElement as AuthorPersonaFrame|null
  async function selectPersona(id:string) {
    const basis=snapshot.personas
    if(!basis||id===basis.selectedId)return
    const reply=await request('persona-mutate',{expectedDataSha256:basis.dataSha256,mutation:{kind:'select',id}})
    if(reply.result.kind==='refused')throw Error(reply.result.code)
    // A committed receipt can outlive its Source. Announce only the actual
    // selection visible in the successor, never a speculative button state.
    if(reply.result.receipt.changed&&personaId()===id)await api.eventEmit(api.event_types.PERSONA_CHANGED,id)
  }
  function refreshPersonaList() {
    const list=personaFrame?.nextTavernPersonaList
    if(!list)return
    const doc=list.ownerDocument,data=snapshot.personas
    const rows=data?.profiles.map(profile=>{
      const row=doc.createElement('div'),avatar=doc.createElement('div'),name=doc.createElement('span')
      row.className='avatar-container'
      row.dataset.avatarId=avatar.dataset.avatarId=profile.avatar_id
      const selected=profile.avatar_id===data.selectedId
      row.classList.toggle('selected',selected)
      row.classList.toggle('default_persona',profile.is_default)
      avatar.className='avatar'
      if(selected&&snapshot.avatarPaths?.user){
        const image=doc.createElement('img')
        image.src=snapshot.avatarPaths.user
        image.alt=profile.name
        avatar.append(image)
      }
      name.className='ch_name'
      name.textContent=profile.name
      row.append(avatar,name)
      return row
    })??[]
    list.replaceChildren(...rows)
    list.onclick=event=>{
      const id=(event.target as Element).closest<HTMLElement>('.avatar-container')?.dataset.avatarId
      if(id)void selectPersona(id).catch(report)
    }
  }
  const selfScript=()=>{
    const address=snapshot.context?.script as any
    if(!address||typeof address.identity!=='string')throw Error('AUTHOR_NATIVE_SCRIPT_ADDRESS_UNAVAILABLE')
    return address
  }
  const buttonCatalog=createButtons(buttonScripts)
  let buttonBasis=initial.scriptButtons
  let pendingButtonWrites=0,lastButtonOperationId:string|undefined
  const pendingInfos=new Map<string,string>()
  const getScriptInfo=():string=>{
    const address=snapshot.context?.script as AuthorNativeSelfScriptV1|undefined
    if(!active||!address)return ''
    const script=buttonBasis?.scripts.find(script=>script.identity===undefined
      ?script.scriptId===address.id:script.identity===address.identity)
    return [...pendingInfos.values()].at(-1)??script?.info??''
  }
  const replaceScriptInfo=(info:string):void=>{
    if(!active||!snapshot.context?.script)return
    if(typeof info!=='string')throw Error('AUTHOR_SCRIPT_INFO_INVALID')
    const prior=getScriptInfo()
    if(prior===info)return
    const basis=buttonBasis
    if(!basis)throw Error('AUTHOR_SCRIPT_INFO_WRITE_UNAVAILABLE')
    const operationId=crypto.randomUUID(),previousOperationId=lastButtonOperationId
    pendingInfos.set(operationId,info)
    lastButtonOperationId=operationId
    void request('replace-script-info',{info,expectedSourceSha256:basis.sourceSha256,
      expectedRevision:basis.revision,previousOperationId,
      ...basis.identitySha256?{basis:{identitySha256:basis.identitySha256,info:prior}}:{}},scope,operationId).then(result=>{
      if(result.kind!=='edited-data')throw Error(result.diagnostics?.[0]?.code??'AUTHOR_SCRIPT_INFO_SAVE_FAILED')
    }).catch(report).finally(()=>{pendingInfos.delete(operationId)})
  }
  const acceptButtons=(value?:AuthorNativeHelperSnapshotV1['scriptButtons'])=>{
    if(value)buttonBasis=value
    if(!pendingButtonWrites&&buttonBasis)buttonCatalog.acceptSnapshot(buttonBasis)
  }
  acceptButtons()
  type ScriptButtons=readonly {name:string;visible:boolean}[]
  const scriptButtonsArgument=(input:ScriptButtons|string,buttons?:ScriptButtons)=>{
    if(typeof input!=='string')return input
    // Match the same identity checked by the Source metadata writer.
    if(input!==selfScript().id)throw Error('AUTHOR_NATIVE_SCRIPT_ADDRESS_UNAVAILABLE')
    return buttons!
  }
  const replaceButtons=(buttons:ScriptButtons,captured?:{before:ScriptButtons,basis:typeof buttonBasis,
    previousOperationId:string|undefined}):void=>{
    if(!active)return
    const current=buttonCatalog.getScriptButtons(selfScript().id)
    if(current.length===buttons.length&&current.every((button,index)=>button.name===buttons[index]!.name
      &&button.visible===buttons[index]!.visible))return
    const basis=captured?captured.basis:buttonBasis
    if(!basis)throw Error('AUTHOR_SCRIPT_BUTTON_WRITE_UNAVAILABLE')
    const next=buttons.map(button=>({name:button.name,visible:button.visible})),operationId=crypto.randomUUID(),
      previousOperationId=captured?captured.previousOperationId:lastButtonOperationId
    buttonCatalog.replaceScriptButtons(selfScript().id,next)
    pendingButtonWrites++;lastButtonOperationId=operationId
    void request('replace-script-buttons',{buttons:next,expectedSourceSha256:basis.sourceSha256,
      expectedRevision:basis.revision,previousOperationId,
      ...basis.identitySha256?{basis:{identitySha256:basis.identitySha256,buttons:captured?.before??current}}:{}},scope,operationId).then(result=>{
      if(result.kind!=='edited-data')throw Error(result.diagnostics?.[0]?.code??'AUTHOR_SCRIPT_BUTTON_SAVE_FAILED')
    }).catch(report).finally(()=>{pendingButtonWrites--;acceptButtons()})
  }
  const updateButtons=(updater:Function):any=>{
    const before=buttonCatalog.getScriptButtons(selfScript().id),
      captured={before,basis:buttonBasis,previousOperationId:lastButtonOperationId}
    const result=updater(before.map(button=>({...button})))
    if(result&&typeof result.then==='function')return result.then((buttons:any)=>{replaceButtons(buttons,captured);return buttons})
    replaceButtons(result,captured);return result
  }
  const currentPreset=()=>{
    const value=snapshot.readonlyPreset
    if(value?.kind!=='available')throw Error('AUTHOR_NATIVE_CURRENT_PRESET_UNAVAILABLE')
    return value
  }
  const library=()=>{
    if(!presetLibrary)throw Error('AUTHOR_NATIVE_PRESET_LIBRARY_UNAVAILABLE')
    return presetLibrary
  }
  const savedPreset=(name:string)=>library().presets.find(row=>row.name===name)
  const presetTarget=(name:string)=>{
    if(name==='in_use')return {kind:'in-use',conversationId:library().conversationId}
    const saved=savedPreset(name)
    if(!saved)throw Error('AUTHOR_NATIVE_PRESET_SELECTOR_UNSUPPORTED')
    return {kind:'saved',presetId:saved.presetId}
  }
  const readPreset=(name:string,operation:'value'|'regex'='value')=>{
    presetRead(name==='in_use'&&pendingLoadedName?pendingLoadedName:name,operation)
    if(presetLibrary){
      let value:CommunityPresetDataV1|undefined
      if(name==='in_use')value=pendingLoadedName?savedPreset(pendingLoadedName)?.data:library().current.data
      else value=savedPreset(name)?.data
      if(!value)throw Error('AUTHOR_NATIVE_PRESET_SELECTOR_UNSUPPORTED')
      return clone(value)
    }
    const value=currentPreset()
    if(name!=='in_use'&&name!==value.loadedName)throw Error('AUTHOR_NATIVE_PRESET_SELECTOR_UNSUPPORTED')
    return clone(value.preset)
  }
  const submitPreset=(payload:any,operationId:string)=>dispatchRequest('preset-manage',payload,scope,operationId).then(result=>{
    if(result?.kind==='refused')throw Error(result.code)
    return result
  })
  const managePreset=(command:any,expectedRevision:number)=>{
    const payload=clone({command,expectedRevision}),operationId=crypto.randomUUID()
    const work=presetBarrier.then(()=>submitPreset(payload,operationId))
    trackPresetBarrier(work.then(()=>{}))
    return work
  }
  const presetCommand=async(build:()=>any)=>{
    await presetBarrier
    const revision=library().revision
    return managePreset(build(),revision)
  }
  const replacePreset=async(name:string,data:any)=>{
    await presetBarrier
    const target=presetTarget(name),revision=library().revision
    return managePreset({kind:'replace',target,data},revision)
  }
  const updatePreset=async(name:string,updater:Function,explicitSettings?:readonly string[])=>{
    await presetBarrier
    const target=presetTarget(name),revision=library().revision,value=readPreset(name)
    const next=await updater(value)
    const result=await managePreset({kind:'replace',target,data:next,...explicitSettings?.length?{explicitSettings}:{}},revision)
    return clone(result.data)
  }
  const presetRegexes=(options:any)=>{
    if(options.type==='global'){presetRead('', 'global-regex');return clone(library().globalRegexes)}
    if(options.type==='preset')return clone(readPreset(options.name??'in_use','regex').extensions.regex_scripts??[])
    throw Error('AUTHOR_NATIVE_REGEX_SELECTOR_UNSUPPORTED')
  }
  const fillRegexNames=(rules:any[])=>{
    for(const rule of rules)if(rule.script_name==='')rule.script_name='未命名-'+rule.id
    return rules
  }
  const regexCommand=(rules:any[],options:any)=>{
    fillRegexNames(rules)
    if(options.type==='global')return {kind:'replace-global-regexes',rules}
    if(options.type==='preset')return {kind:'replace-preset-regexes',target:presetTarget(options.name??'in_use'),rules}
    throw Error('AUTHOR_NATIVE_REGEX_SELECTOR_UNSUPPORTED')
  }
  const namedCharacter=(name:string)=>{
    if(!characterLibrary)throw Error('AUTHOR_NATIVE_CHARACTER_LIBRARY_UNAVAILABLE')
    const key=name.toLowerCase(),entry=characterLibrary.entries.find(row=>
      row.descriptor.name.toLowerCase()===key||row.descriptor.avatar?.toLowerCase()===key)
    if(!entry)throw Error('AUTHOR_NATIVE_CHARACTER_SELECTOR_UNSUPPORTED')
    return entry
  }
  const currentRegexes=createCurrentRegex(()=>({...snapshot,characterLibrary,
    ...presetLibrary?{tavernRegexes:{...snapshot.tavernRegexes,global:library().globalRegexes}}:{}}))
  const readRegexes=(options:any={})=>{
    if(options.type==='character'&&options.name!==undefined&&options.name!=='current')
      characterRead(options.name,'regex')
    if(presetLibrary&&options.type==='preset')return presetRegexes(options)
    if(options.type==='global'||options.type===undefined&&(options.scope??'all')!=='character')presetRead('','global-regex')
    return currentRegexes(options)
  }
  const characterRegexBasis=(options:any)=>{
    const name=options.name??'current'
    if(name==='current'){
      const current=snapshot.tavernRegexes?.character,metadata=current?.metadata
      if(!current||!metadata)throw Error('AUTHOR_NATIVE_CHARACTER_METADATA_UNAVAILABLE')
      return {target:metadata.registration,ownerSessionId:metadata.registration.locator.ownerSessionId,
        identitySha256:metadata.identitySha256,expectedSourceSha256:metadata.sourceSha256,
        expectedRevision:metadata.revision,rules:clone(current.rules)}
    }
    characterRead(name,'regex')
    const entry=namedCharacter(name)
    return {epoch:characterLibrary!.epoch,target:entry.registration,ownerSessionId:entry.registration.locator.ownerSessionId,
      identitySha256:entry.regex.identitySha256,
      expectedRevision:entry.regex.revision,rules:clone(entry.regex.rules)}
  }
  const acceptCharacterWrite=(value:any)=>{
    if(value?.kind==='refused')throw Error(value.diagnostics?.[0]?.code??value.code??'AUTHOR_NATIVE_CHARACTER_WRITE_REFUSED')
    return value
  }
  const replaceCharacterRegexes=(basis:ReturnType<typeof characterRegexBasis>,rules:any[])=>
    request('character-regex-replace',{...basis,rules:fillRegexNames(clone(rules))}).then(acceptCharacterWrite)
  let formatter:ReturnType<typeof createAuthorNativeFormatterV1>|undefined
  const format=(...args:Parameters<ReturnType<typeof createAuthorNativeFormatterV1>>)=>{
    if(!active)throw Error('AUTHOR_NATIVE_BINDING_REVOKED')
    if(!formatter){
      const kernel=realm.__nextTavernPromptTextKernelV1
      if(!kernel||!createFormatter||!formatterLimits)throw Error('AUTHOR_NATIVE_FORMATTER_UNAVAILABLE')
      formatter=createFormatter(context=>{
        const captured=snapshot.formatter
        if(!captured)return {}
        const row=context?.depth===null||context?.depth===undefined
          ?snapshot.messages.findLast(message=>message.variables.kind==='available'||messageData().forMessage(message).capture?.exists)
          :snapshot.messages[snapshot.messages.length-context.depth-1]
        const data=messageData().forMessage(row),message=row?{scope:'message' as const,ownerId:row.ownerSessionId+':'+row.messageId,
          versionSha256:kernel.recordSha256({messageVersionSha256:row.messageVersionSha256,ordinaryRoot:data.capture?.root??null}),
          values:data.values,valuesSha256:kernel.recordSha256(data.values)}:null
        return {formatter:{...captured,macros:{...captured.macros,
          variableScopes:{...captured.macros.variableScopes,message,
            ...snapshot.preparedSharedScopes?.global?{global:snapshot.preparedSharedScopes.global}:{}}}}}
      },kernel,formatterLimits,(type,key)=>{
        const values=variables({type})
        const value=values[key]
        return {value:value===undefined?'':typeof value==='string'?value:JSON.stringify(value)}
      })
    }
    return formatter(...args)
  }
  const setChatMessage=(fields:Parameters<ReturnType<typeof createAuthorNativeMessageVariables>['legacySetChatMessage']>[0],
    messageId:number,options:Parameters<ReturnType<typeof createAuthorNativeMessageVariables>['legacySetChatMessage']>[2]={})=>{
    const data=messageData()
    const update=data.legacySetChatMessage(fields,messageId,options,(text,index)=>
      data.substitudeMacros(text,format,index,realm.__nextTavernPromptTextKernelV1))
    messageReads.bind(update.rows,scope)
    return setChatMessages(update.rows,{refresh:update.refresh})
  }
  const POPUP_TYPE=Object.freeze({TEXT:1,CONFIRM:2,INPUT:3,DISPLAY:4,CROP:5})
  const POPUP_RESULT=Object.freeze({AFFIRMATIVE:1,NEGATIVE:0,CANCELLED:null,
    CUSTOM1:1001,CUSTOM2:1002,CUSTOM3:1003,CUSTOM4:1004,CUSTOM5:1005,CUSTOM6:1006,CUSTOM7:1007,CUSTOM8:1008,CUSTOM9:1009})
  const callGenericPopup=async(content:unknown,type:number,_inputValue='',options:any={})=>{
    if(type!==POPUP_TYPE.CONFIRM)throw Error('AUTHOR_NATIVE_POPUP_TYPE_UNSUPPORTED')
    if(typeof content!=='string'||!options||typeof options!=='object')throw Error('AUTHOR_NATIVE_POPUP_INPUT_UNSUPPORTED')
    if(options.customInputs||options.onClosing||options.onClose||options.onOpen)
      throw Error('AUTHOR_NATIVE_POPUP_INPUT_UNSUPPORTED')
    const {leftAlign,okButton,cancelButton,allowEscapeClose,defaultResult}=options
    const customButtons=(options.customButtons??[]).map((button:any,index:number)=>{
      if(typeof button==='string')return {text:button,result:index+2}
      if(!button||typeof button.text!=='string'||button.action
        ||button.result!==null&&!Number.isFinite(button.result))throw Error('AUTHOR_NATIVE_POPUP_INPUT_UNSUPPORTED')
      return {text:button.text,result:button.result,appendAtEnd:button.appendAtEnd===true}
    })
    return request('confirm-popup',{content,leftAlign,okButton,cancelButton,allowEscapeClose,defaultResult,customButtons})
  }
  const popup={POPUP_TYPE,POPUP_RESULT,callGenericPopup}
  const getCurrentChatId=()=>snapshot.context?.chatId
  const getContext=()=>{
    const captured=scope
    return messageData().contextView(rows=>{
      messageReads.bind(rows,captured)
      return setChatMessages(rows)
    },{getCurrentChatId,setChatMessage,...popup,eventSource})
  }
  const api:any={getVariables:variables,getAllVariables:()=>Object.assign({},variables({type:'global'}),
    variables({type:'character'}),variables({type:'script'}),variables()),getChatMessages,setChatMessages,setChatMessage,createChatMessages,
    getContext,getTavernHelperVersion:()=>helperVersion,
    getPresetNames:()=>{presetRead('','names');return clone(library().names)},
    getLoadedPresetName:()=>{presetRead(pendingLoadedName??'in_use','loaded')
      return pendingLoadedName??(presetLibrary?library().loaded?.name??'':currentPreset().loadedName)},
    getPreset:readPreset,default_preset:clone(defaultPreset),
    isPresetSystemPrompt:(prompt:any)=>['main','nsfw','jailbreak','enhanceDefinitions'].includes(prompt.id),
    isPresetPlaceholderPrompt:(prompt:any)=>['worldInfoBefore','personaDescription','charDescription','charPersonality',
      'scenario','worldInfoAfter','dialogueExamples','chatHistory'].includes(prompt.id),
    isPresetNormalPrompt:(prompt:any)=>!api.isPresetSystemPrompt(prompt)&&!api.isPresetPlaceholderPrompt(prompt),
    loadPreset:(name:string)=>{
      if(name==='in_use')return false
      const saved=savedPreset(name)
      if(!saved)return false
      pendingLoadedName=name
      const previous=presetBarrier,operationId=crypto.randomUUID()
      const work=previous.then(()=>submitPreset({
        command:{kind:'load',presetId:saved.presetId,name},expectedRevision:library().revision},operationId))
      trackPresetBarrier(work.then(()=>{if(pendingLoadedName===name)pendingLoadedName=undefined},error=>{
        pendingLoadedName=undefined;throw error}))
      void presetBarrier.catch(report)
      return true
    },
    createPreset:async(name:string,data?:any)=>(await presetCommand(()=>({kind:'create',name,data}))).value,
    createOrReplacePreset:async(name:string,data?:any)=>(await presetCommand(()=>({kind:'create-or-replace',name,data}))).value,
    deletePreset:async(name:string)=>(await presetCommand(()=>({kind:'delete',name,presetId:savedPreset(name)?.presetId??null}))).value,
    renamePreset:async(name:string,newName:string)=>(await presetCommand(()=>({kind:'rename',name,newName,
      presetId:savedPreset(name)?.presetId??null}))).value,
    replacePreset:async(name:string,data:any)=>{await replacePreset(name,data)},
    updatePresetWith:(name:string,updater:Function)=>updatePreset(name,updater),
    setPreset:(name:string,data:any)=>{
      const settings=clone(data.settings??{}),keys=Object.keys(settings).filter(key=>settings[key]!==undefined)
      return updatePreset(name,(current:any)=>({
        prompts:data.prompts??current.prompts,prompts_unused:data.prompts_unused??current.prompts_unused,
        settings:realm._.defaultsDeep({},settings,current.settings),
        extensions:realm._.defaultsDeep({},clone(data.extensions??{}),current.extensions)}),keys)
    },
    isCharacterTavernRegexesEnabled:()=>messageData().isCharacterTavernRegexesEnabled(),
    getTavernRegexes:readRegexes,
    replaceTavernRegexes:async(rules:any[],options:any)=>{
      if(options.type==='character')await replaceCharacterRegexes(characterRegexBasis(options),rules)
      else await presetCommand(()=>regexCommand(rules,options))
    },
    updateTavernRegexesWith:async(updater:Function,options:any)=>{
      await presetBarrier
      if(options.type==='character'){
        const basis=characterRegexBasis(options),next=await updater(clone(basis.rules))
        await replaceCharacterRegexes(basis,next)
        return next
      }
      const revision=library().revision,command=regexCommand([],options),next=await updater(presetRegexes(options))
      await managePreset({...command,rules:fillRegexNames(next)},revision)
      return next
    },
    formatAsTavernRegexedString:format,
    substitudeMacros:(text:string)=>messageData().substitudeMacros(text,format),
    getLastMessageId:()=>snapshot.messages.length-1,
    ...Object.fromEntries(Object.entries(variableWriters).map(([name,write])=>[name,(...args:any[])=>
      presetBarrier===idlePresetBarrier?(write as Function)(...args):presetBarrier.then(()=>(write as Function)(...args))])),
    eventOn:events.on,eventOnce:events.once,eventMakeFirst:events.makeFirst,eventMakeLast:events.makeLast,
    eventRemoveListener:events.remove,eventClearEvent:events.clearEvent,eventClearListener:events.clearListener,
    eventClearAll:events.clearAll,eventEmit:async(event:string,...args:any[])=>{
      if(!active)return
      if(!routeEvents){await emit(event,args);return}
      await request('emit-event',{event,args})
    },
    eventEmitAndWait:(event:string,...args:any[])=>{
      events.emitAndWait(event,args)
      if(!active||!routeEvents)return
      void request('emit-event',{event,args,excludeSelf:true}).catch(report)
    },errorCatched:(fn:Function)=>(...args:any[])=>fn(...args),
    generate:generation.generate,generateRaw:generation.generateRaw,
    placeholder_prompt_default_order:generation.placeholder_prompt_default_order,
    builtin_prompt_default_order:generation.builtin_prompt_default_order,
    stopGenerationById:generation.stopGenerationById,stopAllGeneration:generation.stopAllGeneration,
    triggerSlash:async(command:string)=>{
      if(createCommands) {
        const language=createCommands(),operationId=crypto.randomUUID(),pipeline=language.parse(command),
          result=await language.execute(pipeline,operationId,{
            assertCurrent(){if(!active)throw Error('AUTHOR_NATIVE_BINDING_REVOKED')},
            release:async()=>{await request('command-release',{},scope,operationId)},
            readVariable:(type,key)=>variables({type})[key],
            async writeVariable(type,key,value,stepId){
              const current=type==='global'?clone(sharedCapture({type}).values):variables({type})
              await writeVariables('mutate-author-namespace',{nextVariables:{...current,[key]:value},
                ...type==='global'?{selector:{type}}:{}},scope,stepId)
            },
            input:(text,defaultValue,stepId)=>request('command-input',{text,defaultValue},scope,stepId),
            echo:async(text,stepId)=>{await request('command-echo',{text},scope,stepId)},
            remote:(step,original,pipe)=>request('execute-commands',{command:'',step,pipe},scope,original),
          })
        if(result.kind!=='executed')throw Object.assign(Error(result.code),{result})
        return result.pipe
      }
      const result=await request('execute-commands',{command})
      if(result.kind!=='executed')throw Object.assign(Error(result.code),{result})
      return result.pipe
    },
    getResource:(address:string)=>request('resource-read',{resource:address}),
    getScriptId:()=>selfScript().id,getScriptInfo,replaceScriptInfo,
    getButtonEvent:(name:string)=>buttonCatalog.getButtonEvent(selfScript().id,name),
    eventOnButton:(name:string,listener:Function)=>{events.on(api.getButtonEvent(name),listener)},
    getScriptButtons:()=>buttonCatalog.getScriptButtons(selfScript().id),
    replaceScriptButtons:(input:ScriptButtons|string,buttons?:ScriptButtons)=>replaceButtons(scriptButtonsArgument(input,buttons)),
    updateScriptButtonsWith:updateButtons,
    appendInexistentScriptButtons:(input:ScriptButtons|string,buttons?:ScriptButtons)=>{
      updateButtons((existing:ScriptButtons)=>[...existing,
        ...scriptButtonsArgument(input,buttons).filter(button=>!existing.some(row=>row.name===button.name))])
    },
    getAllEnabledScriptButtons:buttonCatalog.getAllEnabledScriptButtons,
    getScriptData:(identity?:string)=>{
      const address=identity===undefined?selfScript():undefined
      const script=address&&{identity:address.identity,descriptorSha256:address.descriptorSha256,
        sourceSnapshotSha256:address.sourceSnapshotSha256,originalOrdinal:address.originalOrdinal}
      return request('resource-read',{resource:address?{kind:'self-script-data',script}:{kind:'script-data',identity}})
    },
    getWorldbookNames:()=>clone(books()?.names??[]),
    getGlobalWorldbookNames:()=>clone(books()?.globalNames??[]),
    getCharWorldbookNames:(selector='current')=>{
      if(selector!==undefined&&selector!=='current'){
        characterRead(selector,'bindings')
        const selection=namedCharacter(selector).binding.selection
        if(selection.kind!=='character')throw Error('AUTHOR_NATIVE_CHARACTER_BINDING_UNAVAILABLE')
        const name=(id:string|null)=>id===null?null:characterLibrary!.catalog.names.find(book=>book.bookId===id)?.name??null
        return {primary:name(selection.primary),additional:selection.additional.flatMap(id=>{
          const value=name(id);return value===null?[]:[value]
        })}
      }
      currentCharacter(selector)
      return clone(books()?.characterNames??{primary:null,additional:[]})
    },
    getChatWorldbookName:(selector:string)=>{currentChat(selector);return books()?.chatName??null},
    rebindGlobalWorldbooks:async(names:string[])=>bindBooks('profile',names),
    rebindCharWorldbooks:async(selector:string,names:{primary:string|null;additional:string[]})=>{
      if(selector!==undefined&&selector!=='current'){
        characterRead(selector,'bindings')
        const entry=namedCharacter(selector),epoch=characterLibrary!.epoch,
          bookId=(name:string)=>{
            const book=characterLibrary!.catalog.names.find(book=>book.name===name)
            if(!book)throw Error('AUTHOR_NATIVE_WORLDBOOK_UNAVAILABLE')
            return book.bookId
          },selection={kind:'character',primary:names.primary===null?null:bookId(names.primary),additional:names.additional.map(bookId)}
        await request('named-character-worldbook-bind',{epoch,target:entry.registration,
          ownerSessionId:entry.registration.locator.ownerSessionId,expectedHead:entry.binding.head,selection})
          .then(acceptCharacterWrite)
        return
      }
      currentCharacter(selector);await bindBooks('character',names)
    },
    rebindChatWorldbook:async(selector:string,name:string)=>{currentChat(selector);await bindBooks('chat',name)},
    getCurrentCharPrimaryLorebook:()=>books()?.primaryName??null,
    getWorldbook:async(name:string)=>readBook(name),
    getLorebookEntries:async(name:string,options?:Parameters<typeof legacyLorebookEntriesV1>[1])=>
      legacyLorebookEntries!(await book(name,true),options),
    createWorldbook:async(name:string,entries:unknown[]=[])=>{
      await presetBarrier
      if(books()?.names.includes(name))return false
      await manageBooks({kind:'create-book',name,entries})
      return true
    },
    createOrReplaceWorldbook:async(name:string,entries:unknown[]=[])=>{
      await presetBarrier
      if(!books()?.names.includes(name)) {
        await manageBooks({kind:'create-book',name,entries})
        return true
      }
      const basis=retainedBookBasis(entries)??(await capturedBook(name)).basis
      await mutateBook(name,{kind:'replace-worldbook',entries},basis)
      return false
    },
    deleteWorldbook:async(name:string)=>{
      await presetBarrier
      if(!books()?.names.includes(name))return false
      const {basis}=await capturedBook(name)
      await manageBooks({kind:'delete-book',name,target:basis.target},basis)
      return true
    },
    replaceWorldbook:async(name:string,entries:unknown[])=>{
      const basis=retainedBookBasis(entries)??(await capturedBook(name)).basis
      await mutateBook(name,{kind:'replace-worldbook',entries},basis)
    },
    updateWorldbookWith:async(name:string,updater:Function)=>{
      const current=await readBook(name),basis=dataReads.get(current)!,entries=await updater(current)
      return (await mutateBook(name,{kind:'replace-worldbook',entries},basis)).worldbook
    },createWorldbookEntries:async(name:string,entries:unknown[])=>{
      const {basis}=await capturedBook(name),reply=await mutateBook(name,{kind:'create-entries',entries},basis)
      return {worldbook:reply.worldbook,new_entries:reply.new_entries}
    },
    deleteWorldbookEntries:async(name:string,predicate:Function)=>{
      const current=await readBook(name),uids=current.filter(predicate).map((row:any)=>row.uid)
      // No membership change to publish. Keep the live read available to
      // author sequences that immediately create a replacement entry.
      if(!uids.length)return {worldbook:current,deleted_entries:[]}
      const reply=await mutateBook(name,{kind:'delete-entries',uids},dataReads.get(current)!)
      return {worldbook:reply.worldbook,deleted_entries:reply.deleted_entries}
    },
    getPersonaIds:()=>personas()?.profiles.map((row:any)=>row.avatar_id)??[],
    getPersonaNames:()=>personas()?.profiles.map((row:any)=>row.name)??[],
    getCurrentPersonaName:()=>snapshot.personas?.profiles.find(profile=>profile.avatar_id===personaId())?.name??null,
    getCurrentPersonaId:()=>personaId(),getPersona:(id:string)=>{
      const persona=clone(personas()?.profiles.find((row:any)=>row.avatar_id===personaId(id)))
      if(persona)personaReads.set(persona,personas().dataSha256)
      return persona
    },
    createPersona:async(name:string,persona:unknown={})=>{
      await presetBarrier
      const reply=await request('persona-mutate',{
        expectedDataSha256:personas()?.dataSha256,mutation:{kind:'create',name,persona}})
      if(reply.result.kind==='refused')throw Error(reply.result.code)
      return reply.result.receipt.result
    },
    replacePersona:async(id:string,persona:unknown)=>{
      await presetBarrier
      const basis=persona&&typeof persona==='object'?personaReads.get(persona):undefined
      const reply=await request('persona-mutate',{
        expectedDataSha256:basis??personas()?.dataSha256,
        mutation:{kind:'replace',id:personaId(id),persona}})
      if(reply.result.kind==='refused')throw Error(reply.result.code)
    },
    injectPrompts:(prompts:any[],options:any={})=>{
      const rows=prompts.map(prompt=>{
        const {filter}=prompt
        if(filter!==undefined&&filter!==null&&typeof filter!=='function')throw Error('AUTHOR_NATIVE_INJECTION_FILTER_INVALID')
        const filterCallbackId=filter?crypto.randomUUID():undefined
        if(filterCallbackId)filters.set(filterCallbackId,filter)
        return {id:prompt.id??crypto.randomUUID(),position:prompt.position==='none'?'none':'in_chat',
          depth:prompt.depth??0,role:prompt.role??'system',content:prompt.content??'',should_scan:prompt.should_scan??false,
          ...filterCallbackId?{filterCallbackId}:{}}
      })
      const registrationOperationId=mutatePrompts({kind:'register',prompts:rows,once:options.once===true})
      let deleted=false
      return {uninject(){
        if(deleted)return
        deleted=true
        mutatePrompts({kind:'remove-ids',ids:rows.map(row=>row.id),registrationOperationId})
      }}
    },uninjectPrompts:(ids:string[])=>{
      mutatePrompts({kind:'remove-ids',ids:clone(ids)})
    },
  }
  api.nextTavern={get templateEjsAvailable(){return snapshot.templateEjs===true},
    getMvuAnalysis:()=>clone(snapshot.context?.nextTavernMvuAnalysis),
    flushPresetWrites:()=>presetBarrier,getNumericalState:()=>clone(snapshot.numerical),
    replaceNumericalValues:(values:unknown,expected:unknown)=>writeVariables('numerical-replace',{values,expected}),
    getComposer:()=>request('composer',{action:'get'}),setComposer:(value:string)=>request('composer',{action:'set',value})}
  const {captureChatVariableReplacement,captureMessageVariableReplacement,projectMessageVariables,awaitMessageVariableWrites,
    ...mvu}=createMvu({snapshot:()=>snapshot,readScope:()=>scope,variables,
    messageData,current:()=>active,
    parse:(message,oldData)=>request('parse-mvu-message',{message,oldData,trialId:crypto.randomUUID()}),
    replace:async(value,readScope)=>{
      const result=await writeVariables('numerical-replace',value,readScope),readBasis=repliesWithSnapshot.get(result)
      return readBasis?{...result,readBasis}:result
    }},hookEvents)
  api.Mvu=mvu
  api.waitGlobalInitialized=async(name:string)=>{
    if(!Object.hasOwn(realm,name))throw Error('AUTHOR_NATIVE_GLOBAL_UNAVAILABLE')
    // Product libraries and the Mvu facade are installed before Source runs.
    // Their presence does not grant numerical read/write permission.
  }
  api.event_types=api.tavern_events={...clone(snapshot.context?.eventTypes??{}),GENERATION_STOPPED:'generation_stopped'}
  // ST's context and Helper subscriptions share their callbacks and ordering.
  const eventSource={on:events.on,once:events.once,removeListener:events.remove,makeFirst:events.makeFirst,
    makeLast:events.makeLast,emit:api.eventEmit,emitAndWait:api.eventEmitAndWait}
  if(personaFrame){personaFrame.refreshPersonaList=refreshPersonaList;refreshPersonaList()}
  api.iframe_events={GENERATION_REQUESTED:'js_generation_requested',GENERATION_STARTED:'js_generation_started',
    GENERATION_BEFORE_END:'js_generation_before_end',GENERATION_ENDED:'js_generation_ended',
    STREAM_TOKEN_RECEIVED_FULLY:'js_stream_token_received_fully',STREAM_TOKEN_RECEIVED_INCREMENTALLY:'js_stream_token_received_incrementally',
    REASONING_TOKEN_RECEIVED_FULLY:'js_reasoning_token_received_fully',REASONING_TOKEN_RECEIVED_INCREMENTALLY:'js_reasoning_token_received_incrementally'}
  Object.assign(realm,api)
  realm.TavernHelper=api
  const tavern={configurable:true,enumerable:true,get:()=>messageData().tavernFacade(getContext)}
  Object.defineProperty(api,'SillyTavern',tavern)
  Object.defineProperty(realm,'SillyTavern',tavern)
  async function loadSource():Promise<void> {
    layout=createLayout(document,layoutConfig,height)
    // Helper Source is a module in TavernHelper. Each descriptor therefore has
    // its own lexical scope even when this permission group shares a window.
    // Blob payloads preserve raw strings and HTML closing delimiters verbatim.
    // The packaged classic libraries are already present. Install them in
    // order in this realm before starting the author's module graph.
    for(const library of libraries){
      const element=document.createElement('script')
      element.textContent=library.javascript
      document.head.appendChild(element)
    }
    installToastr?.(realm,send,()=>active)
    for(const source of scripts){
      if(!active)return
      const url=URL.createObjectURL(new Blob([source.javascript],{type:'text/javascript'}));sourceUrls.push(url)
      // import() resolves after module evaluation, including top-level await;
      // a mere bridge connection or script fetch is not Source readiness.
      await importModule(url)
    }
    await presetBarrier
    if(active){sourceLoaded=true;send({op:'source-ready'})}
  }
  const receive=async(data:any)=>{
    if(data.op==='layout-height-ack'){
      const write=layoutWrites.get(data.id);layoutWrites.delete(data.id)
      if(data.error)write?.reject(Error(data.error));else write?.resolve()
    }else if(data.op==='layout-config'){
      layoutRevision=data.revision;layoutConfig=data.config;layout?.update(layoutConfig,data.explicit)
    }else if(data.op==='reply'){
      const entry=pending.get(data.id);pending.delete(data.id)
      if(data.error){entry?.reject(Error(data.error));send({op:'ack-observed',id:data.id})}
      else {if(data.reply.presetLibrary)presetLibrary=data.reply.presetLibrary
        if(data.reply.characterLibrary)characterLibrary=data.reply.characterLibrary
        if(data.reply.snapshot){
          adoptSnapshot(data.reply.snapshot,data.reply.readScope??scope)
          acceptButtons(snapshot.scriptButtons)}
        if((data.currentSnapshot||data.reply.snapshot)&&data.reply.value&&typeof data.reply.value==='object')
          repliesWithSnapshot.set(data.reply.value,data.reply.readScope===undefined?undefined:
            {readScope:data.reply.readScope,numerical:snapshot.numerical})
        entry?.resolve(data.reply.value);send({op:'ack-observed',id:data.id})}
    }else if(data.op==='preset-library'){presetLibrary=data.catalog}
    else if(data.op==='character-library'){characterLibrary=data.packet}
    else if(data.op==='snapshot'){
      adoptSnapshot(data.snapshot,data.readScope)
      acceptButtons(data.snapshot.scriptButtons)
    }
    else if(data.op==='event'){
      await presetBarrier
      if(data.requested){
        if(data.event==='js_generation_requested'){
          generation.beginRequested(data.operationId);data.args[2]=generation.decode(data.args[2])
        }
        await events.request(data.event,data.args)
        if(data.event==='js_generation_requested')data.args[2]=generation.encode(data.args[2],data.args[0],data.operationId,true)
      }
      else await emit(data.event,data.args,data.callbackId?[data.callbackId]:undefined)
      if(data.id)send({op:'control-reply',id:data.id,value:data.args})
    }
    else if(data.op==='generation-cancel')generation.stopLocal(data.operationId)
    else if(data.op==='generation-invoke-filter'){
      const accepted=await generation.invokeFilter(data.callbackId,data.operationId)
      send({op:'control-reply',id:data.id,value:{accepted}})
    }
    else if(data.op==='generation-release-filters')generation.releaseFilters(data.operationId,data.ids)
    else if(data.op==='mvu-trial-interests')send({op:'control-reply',id:data.id,value:trialEvents?.interests()??[]})
    else if(data.op==='mvu-trial-hook'){
      if(!trialEvents)throw Error('AUTHOR_NATIVE_MVU_TRIAL_UNAVAILABLE')
      const graph=await trialEvents.invoke(data.stage,data.graph)
      send({op:'control-reply',id:data.id,value:graph})
    }
    else if(data.op==='callbacks')send({op:'control-reply',id:data.id,value:events.registrations()})
    else if(data.op==='library-reads')send({op:'control-reply',id:data.id,value:{libraryReads:[...libraryReads.values()],
      ...presetLibrary?{presetRevision:presetLibrary.revision}:{},...characterLibrary?{characterEpoch:characterLibrary.epoch}:{}}})
    else if(data.op==='flush-preset'){
      try {await presetBarrier;send({op:'control-reply',id:data.id})}
      catch(error){send({op:'control-reply',id:data.id,error:error instanceof Error?error.message:String(error)})}
    }
    else if(data.op==='invoke'){
      const input=data.invocation as AuthorNativeHelperGenerationInvocationV1
      if(invocation||mutableHook)throw Error('AUTHOR_NATIVE_GENERATION_BUSY')
      if(input.snapshot)adoptSnapshot(input.snapshot,input.readScope??scope)
      invocation={id:input.invocationId,effects:[],callbackId:''}
      try {const callbackIds=await emit(input.event,input.args,input.callbackIds)
        send({op:'control-reply',id:data.id,value:{invocationId:input.invocationId,
          callbackIds,effects:invocation.effects,libraryReads:[...libraryReads.values()]}})
      }finally{invocation=undefined}
    }else if(data.op==='invoke-filter'){
      const input=data.invocation,callback=filters.get(input.filterCallbackId)
      try {
        if(!callback)throw Error('AUTHOR_NATIVE_INJECTION_FILTER_RETIRED')
        const accepted=await callback()
        if(typeof accepted!=='boolean')throw Error('AUTHOR_NATIVE_INJECTION_FILTER_INVALID_RESULT')
        send({op:'control-reply',id:data.id,value:{accepted,libraryReads:[...libraryReads.values()]}})
      }catch(error){send({op:'control-reply',id:data.id,error:error instanceof Error?error.message:String(error)})}
    }else if(data.op==='retire-filters'){retireFilters(data.ids)
    }else if(data.op==='invoke-mvu-hook'){
      if(invocation||mutableHook)throw Error('AUTHOR_NATIVE_GENERATION_BUSY')
      const input=data.invocation as {invocationId:string;request:AuthorNativeMvuHookRequest;callbackIds:readonly string[]},
        payload=input.request.payload as any,stage=input.request.stage
      const event=hookEvents[stage]
      const writes=new Set<string>(),owners=new WeakMap<object,Set<string>>(),roots=new WeakSet<object>(),
        proxies=new WeakMap<object,any>(),originals=new WeakMap<object,any>(),overlayOwners=new WeakMap<object,Set<string>>()
      const readView=payload.readVariables?.appliedWrites?.kind==='replace'?undefined:payload.readVariables,
        shadow=new Set<string>(readView?.appliedWrites?.keys??[]),deleted=new Set<string>(readView?.deletedKeys??[])
      let overlayRoot:Record<string,any>|undefined
      let replaced=false
      const object=(value:any):value is Record<string,any>=>value!==null&&typeof value==='object'
      const unwrap=(value:any):any=>object(value)?originals.get(value)??value:value
      const link=(value:any,key:string,index=owners):void=>{
        const raw=unwrap(value)
        if(!object(raw))return
        let keys=index.get(raw)
        if(!keys){keys=new Set();index.set(raw,keys)}
        if(keys.has(key))return
        keys.add(key)
        for(const child of Object.values(raw))link(child,key,index)
      }
      const root=(value:any):any=>{
        const raw=unwrap(value)
        if(object(raw)&&!roots.has(raw)){
          roots.add(raw)
          for(const key of Object.keys(raw))link(raw[key],key)
        }
        return wrap(raw)
      }
      function changed(raw:object,key:PropertyKey,value?:any):void {
        // The ordinary object joins the canonical graph only after an author
        // mutates it. Shared descendants promote every owning top-level key.
        if(!replaced&&overlayRoot)for(const owner of overlayOwners.get(raw)??[]){
          if(shadow.has(owner))continue
          Reflect.set(overlayRoot,owner,readView.values[owner],overlayRoot)
          shadow.add(owner);writes.add(owner);link(readView.values[owner],owner)
        }
        if(roots.has(raw)&&typeof key==='string'){shadow.add(key);writes.add(key);link(value,key)}
        for(const owner of owners.get(raw)??[]){writes.add(owner);link(value,owner)}
      }
      function overlaid(raw:object,key:PropertyKey):key is string {
        return raw===overlayRoot&&!replaced&&typeof key==='string'&&!shadow.has(key)
          &&(deleted.has(key)||Object.hasOwn(readView.values,key))
      }
      function wrap(value:any):any {
        const raw=unwrap(value)
        if(!object(raw))return raw
        let proxy=proxies.get(raw)
        if(proxy)return proxy
        proxy=new Proxy(raw,{
          get(target,key){
            if(overlaid(target,key))return deleted.has(key)?undefined:wrap(readView.values[key])
            const value=Reflect.get(target,key,target),descriptor=Reflect.getOwnPropertyDescriptor(target,key)
            // Proxy invariants require the exact value of a frozen data slot.
            if(descriptor?.configurable===false&&descriptor.writable===false)return value
            return wrap(value)
          },
          getOwnPropertyDescriptor(target,key){
            if(overlaid(target,key))return deleted.has(key)?undefined:
              {value:wrap(readView.values[key]),writable:true,enumerable:true,configurable:true}
            const descriptor=Reflect.getOwnPropertyDescriptor(target,key)
            if(!descriptor||!('value' in descriptor)
              ||descriptor.configurable===false&&descriptor.writable===false)return descriptor
            return {...descriptor,value:wrap(descriptor.value)}
          },
          has(target,key){return overlaid(target,key)?!deleted.has(key):Reflect.has(target,key)},
          ownKeys(target){
            if(target!==overlayRoot||replaced)return Reflect.ownKeys(target)
            const keys=new Set(Reflect.ownKeys(target))
            for(const key of Object.keys(readView.values))if(!shadow.has(key))keys.add(key)
            for(const key of deleted)if(!shadow.has(key))keys.delete(key)
            return [...keys]
          },
          set(target,key,value){
            const plain=unwrap(value),accepted=Reflect.set(target,key,plain,target)
            if(accepted)changed(target,key,plain)
            return accepted
          },
          deleteProperty(target,key){
            const accepted=Reflect.deleteProperty(target,key)
            if(accepted)changed(target,key)
            return accepted
          },
          defineProperty(target,key,descriptor){
            const next='value' in descriptor?{...descriptor,value:unwrap(descriptor.value)}:descriptor,
              accepted=Reflect.defineProperty(target,key,next)
            if(accepted)changed(target,key,'value' in next?next.value:undefined)
            return accepted
          },
        })
        proxies.set(raw,proxy);originals.set(proxy,raw)
        return proxy
      }
      // Tracking owns no cloned baseline. Only result containers containing
      // retained proxy references need materializing for MessagePort transport.
      const transported=new WeakMap<object,any>()
      function plain(value:any):any {
        const raw=unwrap(value)
        if(!object(raw))return raw
        if(transported.has(raw))return transported.get(raw)
        let copy:any=raw
        transported.set(raw,raw)
        for(const key of Object.keys(raw)){
          const child=raw[key],next=plain(child)
          if(next===child)continue
          if(copy===raw){copy=Array.isArray(raw)?raw.slice():{...raw};transported.set(raw,copy)}
          copy[key]=next
        }
        return copy
      }
      const graph=payload.graph?createHookGraph!():undefined,graphRoots=graph?.materialize(payload.graph)
      const canonical=graphRoots?graphRoots[0]:stage==='before-message-update'?payload.context.variables:payload.variables
      if(readView){
        overlayRoot=canonical
        for(const key of Object.keys(readView.values))if(!shadow.has(key)&&!deleted.has(key)){
          link(readView.values[key],key,overlayOwners)
        }
      }
      const variables=root(canonical)
      const context=stage==='before-message-update'?new Proxy(payload.context,{
        get(target,key){return key==='variables'?root(target.variables):Reflect.get(target,key,target)},
        set(target,key,value){
          const accepted=Reflect.set(target,key,unwrap(value),target)
          if(accepted&&key==='variables'){replaced=true;root(target.variables)}
          return accepted
        },
        defineProperty(target,key,descriptor){
          const next='value' in descriptor?{...descriptor,value:unwrap(descriptor.value)}:descriptor,
            accepted=Reflect.defineProperty(target,key,next)
          if(accepted&&key==='variables'){replaced=true;root(target.variables)}
          return accepted
        },
        deleteProperty(target,key){const accepted=Reflect.deleteProperty(target,key)
          if(accepted&&key==='variables')replaced=true
          return accepted},
      }):undefined
      const args=stage==='initialized'?[variables,graphRoots![1]]
        :graphRoots?wrap(graphRoots[2]):stage==='command-parsed'?[variables,payload.commands,payload.message_content]
        :stage==='update-ended'?[variables,payload.variables_before_update]:[context]
      mutableHook={diagnostics:[],callbackId:''}
      try {
        const callbackIds=await emit(event,args,input.callbackIds),output=graph&&graphRoots
          ?{graph:graph.capture(graphRoots,unwrap)}:stage==='command-parsed'
          ?{variables:payload.variables,commands:payload.commands}:stage==='update-ended'
            ?{variables:payload.variables}:{context:payload.context}
        send({op:'control-reply',id:data.id,value:{invocationId:input.invocationId,callbackIds,
          result:{stage,output:graph?output:plain(output),diagnostics:mutableHook.diagnostics,
            contextWrites:replaced?{schemaVersion:1,kind:'replace'}:{schemaVersion:1,kind:'keys',keys:[...writes]}}}})
      }finally{mutableHook=undefined}
    }
  }
  const connectPort=(connection:MessagePort)=>{
    port=connection
    port.onmessage=event=>void receive(event.data).catch(error=>{
      if(event.data.id)send({op:'control-reply',id:event.data.id,error:error instanceof Error?error.message:String(error)})
      else report(error)
    });port.start()
    for(const message of queued)port.postMessage(message)
    queued.length=0;send({op:'bridge-ready'})
    void loadSource().catch(error=>send({op:'source-error',code:error instanceof Error?error.message:String(error)}))
  }
  const connect=(event:MessageEvent)=>{
    if(port||event.data?.op!=='connect'||event.data.channel!==channel||!event.ports[0])return
    removeEventListener('message',connect)
    connectPort(event.ports[0])
  }
  if(!initialPort)addEventListener('message',connect)
  addEventListener('error',(event:ErrorEvent)=>{
    if(active&&sourceLoaded&&event.error)send({op:'diagnostic',code:event.message,line:event.lineno,column:event.colno})
  })
  addEventListener('pagehide',()=>{generation.dispose();active=false;port?.close();removeEventListener('message',connect)
    if(personaFrame?.nextTavernPersonaList)personaFrame.nextTavernPersonaList.onclick=null
    if(personaFrame)delete personaFrame.refreshPersonaList
    layout?.dispose();frameChanges.disconnect()
    for(const write of layoutWrites.values())write.reject(Error('AUTHOR_NATIVE_BINDING_REVOKED'))
    layoutWrites.clear()
    for(const entry of pending.values())entry.reject(Error('AUTHOR_NATIVE_BINDING_REVOKED'))
    pending.clear();events.dispose();filters.clear();queued.length=0
    for(const url of sourceUrls)URL.revokeObjectURL(url)
    sourceUrls.length=0},{once:true})
  if(initialPort)connectPort(initialPort)
}

type HelperInitialData={
  snapshot:AuthorNativeHelperSnapshotV1
  presetLibrary?:CommunityAuthorPresetCatalogV1
  characterLibrary?:AuthorCharacterLibraryPacketV1
}

/** The private DATA port is transferred alongside the live bridge. Its queued
 * message is cloned by the browser directly into this realm before Source runs. */
function receiveHelperInitialData(channel:string,start:(data:HelperInitialData,port:MessagePort)=>void):void {
  const connect=(event:MessageEvent)=>{
    if(event.source!==parent||event.data?.op!=='connect'||event.data.channel!==channel)return
    const [bridge,initial]=event.ports
    if(!bridge||!initial)return
    removeEventListener('message',connect)
    initial.onmessage=({data})=>{
      initial.close()
      start(data,bridge)
    }
  }
  addEventListener('message',connect)
}

const json=(value:unknown)=>JSON.stringify(value).replaceAll('<','\\u003c')
// Each realm parses its own packet. Share only the escaped HTML argument for
// the immutable packet the attachment delivers to all its Helper realms.
const characterLibraryHtml=new WeakMap<AuthorCharacterLibraryPacketV1,string>()
function characterLibraryArgument(packet:AuthorCharacterLibraryPacketV1|undefined):string {
  if(!packet)return 'undefined'
  const retained=characterLibraryHtml.get(packet)
  if(retained!==undefined)return retained
  const argument=json(packet)
  characterLibraryHtml.set(packet,argument)
  return argument
}
export function authorNativeHelperHtml(program:AuthorNativeProgramV1,binding:AuthorNativeHelperRealmBindingV1,
  snapshot:AuthorNativeHelperSnapshotV1,readScope:string,channel:string,resource:AuthorNativeHelperResourceV1,
  libraries:readonly {readonly javascript:string}[]|null=[],layoutConfig:ReaderDocumentLayoutConfig={mode:'auto',viewportHeight:600},
  routeEvents=false,presetLibrary?:CommunityAuthorPresetCatalogV1,characterLibrary?:AuthorCharacterLibraryPacketV1,
  sceneTopOffsets?:Readonly<Record<number,readonly number[]>>,useInitialDataPort=false):string {
  const scripts=program.scripts.filter(row=>row.enabled&&row.realmId===binding.realmId).map(row=>{
    const offsets=sceneTopOffsets?.[row.originalOrdinal]
    if(!offsets)return {javascript:row.javascript}
    const parts:string[]=[]
    let cursor=0
    for(const start of offsets){parts.push(row.javascript.slice(cursor,start),'parent');cursor=start+3}
    parts.push(row.javascript.slice(cursor))
    return {javascript:parts.join('')}
  })
  const bootstrapSlot='window.frameElement['+json(READER_SCENE_BOOTSTRAP_SLOT)+']'
  const libraryArgument=libraries===null
    ?'(()=>{const sources='+bootstrapSlot+';delete '+bootstrapSlot+';return sources.map(javascript=>({javascript}))})()'
    :json(libraries)
  const snapshotArgument=useInitialDataPort?'data.snapshot':json(snapshot)
  const presetArgument=useInitialDataPort?'data.presetLibrary':presetLibrary?json(presetLibrary):'undefined'
  const characterArgument=useInitialDataPort?'data.characterLibrary':characterLibraryArgument(characterLibrary)
  // Read the fixed libraries before the parent clears its temporary slot on load.
  const bootstrapStart=useInitialDataPort
    ?'(()=>{const helperLibraries='+libraryArgument+';('+receiveHelperInitialData.toString()+')('+json(channel)+',(data,bridge)=>{'
    :''
  const bootstrapEnd=useInitialDataPort?',bridge)})})()':')'
  return '<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="'
    +READER_NATIVE_RESOURCE_CSP+'"><meta name="referrer" content="no-referrer"><style>body{margin:0}</style>'
    // The editor already uses the author display order. Expose its SillyTavern
    // control in this Helper document for scripts that select that order.
    +'<select id="world_info_sort_order" hidden><option value="13" data-rule="custom">Custom</option></select>'
    +'<script>'+bootstrapStart+'('+authorNativeHelperBootstrap.toString()+')('+snapshotArgument+','
    +[readScope,channel,binding.realmId,resource,scripts].map(json).join(',')
    +','+(useInitialDataPort?'helperLibraries':libraryArgument)+',('+createReaderDocumentLayoutRealm.toString()+'),'+json(layoutConfig)
    // Keep this native JS import expression at the HTML serialization boundary.
    // TypeScript rewrites variable imports using a module-scoped helper; that
    // helper is absent from the independently serialized child bootstrap.
    +',url=>import(url),('+createAuthorNativeMvuApi.toString()+'),('+createAuthorNativeEventOwner.toString()+'),('
    +createAuthorNativeScriptButtonCatalog.toString()+'),'+json(program.scripts.map(
      ({scriptId,identity,realmId,enabled,button,name})=>({scriptId,identity,realmId,enabled,button,name})))
    +',('+createAuthorNativeMessageReads.toString()+'),('+createAuthorNativeMessageVariables.toString()+'),('
    +createAuthorNativeCurrentRegex.toString()+'),('
    +createAuthorNativeVariableWriters.toString()+'),'+json(routeEvents)+',('+createAuthorNativeMvuHookGraph.toString()+'),'
    +presetArgument+','+json(communityDefaultPresetDataV1())+',('
    +createAuthorNativeFormatterV1.toString()+'),'+json(TAVERN_PROMPT_TRANSFORM_LIMITS_V1)+','
    +characterArgument+',('+createAuthorNativeGenerationApi.toString()+'),('
    +createAuthorNativeCommandLanguageV1.toString()+'),('+createAuthorNativeMvuTrialEvents.toString()+'),'
    +json(AUTHOR_NATIVE_MVU_HOOK_EVENTS)+','+json(AUTHOR_NATIVE_HELPER_COMPAT_VERSION)
    +',('+legacyLorebookEntriesV1.toString()+'),('+installAuthorToastr.toString()+')'+bootstrapEnd+'</script>'
}

// A pending opening can mount its whole session inside an invisible element.
// Only the layout belongs to the visible document. Handles and timers stay
// with the originating frame, even if other frames reuse the same IDs.
const authorToastRegions=new WeakMap<Document,HTMLDivElement>()
const authorToastColors=new Map([['success','#17633f'],['info','#23577b'],['warning','#80541d'],['error','#942f3a']])
export function createAuthorToasts(doc:Document){
  const view=doc.defaultView!
  const notices=new Map<number,{node:HTMLDivElement;timer:number}>()
  function remove(id?:number):void {
    if(id===undefined)return clear()
    const notice=notices.get(id)
    if(!notice)return
    view.clearTimeout(notice.timer)
    notice.node.remove()
    notices.delete(id)
    const region=authorToastRegions.get(doc)
    if(region&&!region.childElementCount){
      region.remove()
      authorToastRegions.delete(doc)
    }
  }
  function clear(){for(const id of notices.keys())remove(id)}
  function show({level,id,title,message}:{level:string;id:number;title:string;message:string}){
    const color=authorToastColors.get(level)
    if(!color||!Number.isSafeInteger(id)||typeof title!=='string'||typeof message!=='string')return
    remove(id)
    if(notices.size>=4)remove(notices.keys().next().value!)
    let region=authorToastRegions.get(doc)
    if(!region){
      region=doc.createElement('div')
      region.className='nexttavern-author-toasts'
      region.style.cssText='position:fixed;inset:1rem 1rem auto auto;z-index:10000;pointer-events:none;display:grid;gap:.5rem;'
        +'max-width:min(24rem,calc(100vw - 2rem));max-height:calc(100vh - 2rem);overflow:hidden'
      doc.body.appendChild(region)
      authorToastRegions.set(doc,region)
    }
    const node=doc.createElement('div')
    node.setAttribute('role',level==='error'?'alert':'status')
    node.style.cssText='padding:.65rem .9rem;border-radius:.4rem;color:white;white-space:pre-wrap;overflow-wrap:anywhere;max-height:20vh;overflow:hidden'
    node.style.backgroundColor=color
    node.textContent=[title,message].filter(Boolean).join('\n')
    region.appendChild(node)
    notices.set(id,{node,timer:view.setTimeout(()=>remove(id),5000)})
  }
  return {show,remove,clear}
}

export function createAuthorNativeHelperFrame(outer:HTMLElement,program:AuthorNativeProgramV1,
  binding:AuthorNativeHelperRealmBindingV1,initial:{snapshot:AuthorNativeHelperSnapshotV1;readScope:string},
  host:AuthorNativeHelperHostV1,options:AuthorNativeHelperFrameOptionsV1&{scene?:AuthorDomScene;
    sceneTopOffsets?:Readonly<Record<number,readonly number[]>>;
    reportExtensionFailure?(failure:RoleplayExtensionFailureV1):void}):AuthorNativeHelperFrameControllerV1 {
  const view=outer.ownerDocument.defaultView!,frame=options.scene?undefined:outer.ownerDocument.createElement('iframe')
  const channel=crypto.randomUUID(),ports=new view.MessageChannel(),abort=new AbortController()
  let active=true,ready=false,sequence=0,lostAcknowledgement=false
  let resolveStarted!:()=>void,rejectStarted!:(error:Error)=>void,resolveDisposed!:()=>void
  let snapshot=initial.snapshot,readScope=initial.readScope,layoutRevision=0,presetLibrary=options.presetLibrary
  let mounted:typeof initial|undefined
  let characterLibrary=options.characterLibrary
  const layoutConfig=()=>options.documentLayout?.get()??{mode:'auto' as const,viewportHeight:view.innerHeight}
  const started=new Promise<void>((yes,no)=>{resolveStarted=yes;rejectStarted=no});void started.catch(()=>{})
  const disposed=new Promise<void>(yes=>{resolveDisposed=yes})
  const controls=new Map<number,{resolve(value:any):void;reject(error:Error):void}>()
  let eventEndpoint:ReturnType<NonNullable<AuthorNativeHelperFrameOptionsV1['eventRoute']>['register']>|undefined
  const sourceWork=new Map<number,{context?:'read'|'edit';wait?:PromiseWithResolvers<void>}>()
  const finishWork=(id:number,unobserved=false)=>{
    const row=sourceWork.get(id)
    if(!row)return
    lostAcknowledgement ||= unobserved&&row.context!=='read'
    sourceWork.delete(id)
    row.wait?.resolve()
  }
  const send=(message:object)=>ports.port1.postMessage(message)
  const publishSnapshot=()=>{
    send({op:'snapshot',snapshot,readScope})
    mounted={snapshot,readScope}
  }
  const current=()=>active&&options.current()
  let toasts:ReturnType<typeof createAuthorToasts>|undefined
  const reportFailure=(code:string,impact:RoleplayExtensionFailureV1['impact'],location?:{line?:number;column?:number})=>{
    if(impact==='partial'&&['AUTHOR_GENERATION_CANCELLED','AUTHOR_NATIVE_INVOCATION_ABORTED','ABORTED'].includes(code))return
    if(code==='AUTHOR_NATIVE_BINDING_REVOKED')impact='story-paused'
    const scripts=program.scripts.filter(script=>script.realmId===binding.realmId&&script.enabled)
    const script=scripts.length===1?scripts[0]:undefined
    options.reportExtensionFailure?.({schemaVersion:1,sessionId:options.attachment?.sessionId??snapshot.basis?.sessionId??'',
      id:binding.realmId+':'+code,extension:'author-script',code,phase:ready?'callback':'startup',
      sourceRevision:program.programSha256,impact,sourcePointer:script?.pointer,scriptIdentity:script?.identity,reason:code,...location})
  }
  ports.port1.onmessage=event=>{
    if(!current())return
    const data=event.data
    if(data.op==='parent-ready'){
      mounted={snapshot,readScope}
      const helperLibraryBootstrap=data.helperLibraryBootstrap===true
      const initialData=data.helperDataBootstrap===true?new view.MessageChannel():undefined
      initialData?.port1.postMessage({snapshot:mounted.snapshot,presetLibrary,characterLibrary} satisfies HelperInitialData)
      const mount={op:'mount',html:authorNativeHelperHtml(program,binding,mounted.snapshot,mounted.readScope,channel,
      options.resource,helperLibraryBootstrap?null:options.libraries,layoutConfig(),!!options.eventRoute,presetLibrary,characterLibrary,
      options.scene?options.sceneTopOffsets:undefined,!!initialData),
      ...(helperLibraryBootstrap?{helperLibraryBootstrap}:{}),
      libraries:options.libraries?.map(row=>row.javascript)??[],messageIndex:0,
      sdkGlobals:HELPER_NATIVE_SDK_GLOBALS}
      if(initialData){
        ports.port1.postMessage({...mount,helperInitialPort:initialData.port2},[initialData.port2])
        initialData.port1.close()
      }else send(mount)
    }
    else if(data.op==='parent-error'){reportFailure(data.code,'story-paused');rejectStarted(Error(data.code));options.failed?.(data.code)}
    else if(data.op==='bridge-ready'){
      eventEndpoint=options.eventRoute?.register((event,args,requested,operationId)=>new Promise<readonly unknown[]>((resolve,reject)=>{
        const id=++sequence;controls.set(id,{resolve,reject});send({op:'event',id,event,args,requested,operationId})
      }),current,{realmId:binding.realmId,attachment:options.attachment,async invokeFilter(callbackId,operationId,consumer){
        await control('flush-preset',{},abort.signal)
        const result=await control('generation-invoke-filter',{callbackId,operationId,consumer},abort.signal) as {accepted:boolean}
        return result.accepted
      },async trialInterests(){
        return await control('mvu-trial-interests',{},abort.signal) as readonly import('../core/tavern-mvu-update-protocol-v1.js').Mvu196HookStage[]
      },async invokeTrialHook(stage,graph){
        return await control('mvu-trial-hook',{stage,graph},abort.signal) as import('../core/author-native-mvu-hook-graph.js').AuthorNativeMvuHookGraphV1
      },async captureLibraryReads(){
        const result=await control('library-reads',{}) as {libraryReads:readonly AuthorNativeLibraryReadV1[]}
        return result.libraryReads
      },retireFilters:(operationId,ids)=>send({op:'generation-release-filters',operationId,ids}),
      cancel:operationId=>send({op:'generation-cancel',operationId})},'helper')
    }
    else if(data.op==='source-ready'){
      ready=true;resolveStarted()
      if(mounted?.snapshot!==snapshot||mounted.readScope!==readScope)publishSnapshot()
      send({op:'layout-config',revision:layoutRevision,config:layoutConfig()})}
    else if(data.op==='source-error'){reportFailure(data.code,'story-paused');rejectStarted(Error(data.code));options.failed?.(data.code)}
    else if(data.op==='toast')(toasts??=createAuthorToasts(outer.ownerDocument)).show(data)
    else if(data.op==='toast-remove')toasts?.remove(data.id)
    else if(data.op==='layout-height'){
      if(data.revision!==layoutRevision){send({op:'layout-height-ack',id:data.id,error:'AUTHOR_NATIVE_LAYOUT_SUPERSEDED'});return}
      if(frame)frame.style.height=`${Math.ceil(data.height)}px`
      view.requestAnimationFrame(()=>{if(current())send({op:'layout-height-ack',id:data.id})})
    }else if(data.op==='control-reply'){
      const entry=controls.get(data.id);controls.delete(data.id)
      if(data.error)entry?.reject(Error(data.error));else entry?.resolve(data.value)
    }else if(data.op==='ack-observed')finishWork(data.id)
    else if(data.op==='request'){
      if(data.request.operation==='generation-requested'){
        const args=data.request.payload.args,delivery=eventEndpoint?eventEndpoint.transform('js_generation_requested',args,data.request.operationId):
          new Promise<readonly unknown[]>((resolve,reject)=>{
            const id=++sequence;controls.set(id,{resolve,reject});send({op:'event',id,event:'js_generation_requested',args,
              requested:true,operationId:data.request.operationId})
          })
        void delivery.then(value=>{if(current())send({op:'reply',id:data.id,reply:{value}})},error=>{
          if(current())send({op:'reply',id:data.id,error:error instanceof Error?error.message:String(error)})
        })
        return
      }
      if(data.request.operation==='emit-event'){
        const {event,args,excludeSelf}=data.request.payload
        const delivery=eventEndpoint?eventEndpoint.emit(event,args,excludeSelf)
          :excludeSelf?Promise.resolve():new Promise<void>((resolve,reject)=>{
            const id=++sequence;controls.set(id,{resolve:()=>resolve(),reject});send({op:'event',id,event,args})
          })
        void delivery.then(()=>{if(current())send({op:'reply',id:data.id,reply:{}})},error=>{
          if(current())send({op:'reply',id:data.id,error:error instanceof Error?error.message:String(error)})
        })
        return
      }
      // The binding is captured by Main; no child realm or group field is used.
      // A book read can start a chain of edits before an opening is forked.
      const sourceWorkStarted=(context?:'read'|'edit')=>{sourceWork.set(data.id,{context})}
      void host.request(binding,data.request,abort.signal,sourceWorkStarted).then(reply=>{
        if(!current()){finishWork(data.id,true);return}
        // Publication and ACK use the same ordered port. Only elide the exact
        // view already delivered under this scope, never a matching revision alone.
        if(ready&&reply.snapshot&&mounted?.snapshot===reply.snapshot&&mounted.readScope===reply.readScope){
          const {snapshot:_,...receipt}=reply
          send({op:'reply',id:data.id,reply:receipt,currentSnapshot:true})
        }else{
          if(reply.snapshot)mounted=undefined
          send({op:'reply',id:data.id,reply})
        }
      },error=>{
        if(current())send({op:'reply',id:data.id,error:error instanceof Error?error.message:String(error)})
        else finishWork(data.id,true)
      })
    }else if(data.op==='diagnostic')reportFailure(data.code,'partial',{line:data.line,column:data.column})
  }
  ports.port1.start()
  if(frame){frame.setAttribute('credentialless','');frame.sandbox.add('allow-scripts','allow-same-origin')}
  const unsubscribeLayout=options.documentLayout?.subscribe(explicit=>{
    layoutRevision++;if(current())send({op:'layout-config',revision:layoutRevision,config:layoutConfig(),explicit})
  })
  if(frame){frame.title='作者原生助手';frame.style.cssText='display:block;width:100%;height:1px;border:0'}
  const parent=new URL(options.parentOrigin);parent.hash=new URLSearchParams({channel}).toString()
  frame?.addEventListener('load',()=>{if(current())frame.contentWindow!.postMessage({op:'connect-parent',channel},
    parent.origin,[ports.port2])},{once:true})
  const sceneChild=options.scene?.mount({id:'helper:'+binding.realmId,kind:'helper',channel,port:ports.port2})
  if(frame){frame.src=parent.href;outer.appendChild(frame)}
  const control=async(op:string,payload:object,signal?:AbortSignal):Promise<any>=>{
    await started
    if(!current()||signal?.aborted)throw Error('AUTHOR_NATIVE_BINDING_REVOKED')
    return new Promise((resolve,reject)=>{
      const id=++sequence
      const cancelled=()=>{controls.delete(id);reject(Error('AUTHOR_NATIVE_INVOCATION_ABORTED'))}
      controls.set(id,{resolve:value=>{signal?.removeEventListener('abort',cancelled);resolve(value)},
        reject:error=>{signal?.removeEventListener('abort',cancelled);reject(error)}})
      signal?.addEventListener('abort',cancelled,{once:true});send({op,id,...payload})
    })
  }
  return {started,disposed,hardTermination:'unavailable',
    cancelGeneration:operationId=>{if(current())send({op:'generation-cancel',operationId})},
    updatePresetLibrary(catalog){presetLibrary=catalog;if(current())send({op:'preset-library',catalog})},
    updateCharacterLibrary(packet){characterLibrary=packet;if(current())send({op:'character-library',packet})},
    captureLibraryReads:()=>control('library-reads',{}) as ReturnType<AuthorNativeHelperFrameControllerV1['captureLibraryReads']>,
    updateSnapshot(value,scope){snapshot=value;readScope=scope;if(current()&&ready)publishSnapshot()},
    dispatchEvent(event,args,_resource,callbackId){if(current())send({op:'event',event,args,callbackId})},
    async waitForAdmittedSourceWrites(phase){
      await control('flush-preset',{})
      const work:Promise<void>[]=[]
      for(const row of sourceWork.values()){
        if(phase?row.context:row.context!=='read'){
          row.wait??=Promise.withResolvers<void>()
          work.push(row.wait.promise)
        }
      }
      if(work.length)await Promise.all(work)
      if(lostAcknowledgement)throw Error('AUTHOR_NATIVE_ACK_UNOBSERVED')
      return work.length>0
    },
    generationCallbacks:()=>control('callbacks',{}) as Promise<readonly AuthorNativeHelperGenerationCallbackV1[]>,
    async invokeGeneration(invocation,signal){await control('flush-preset',{},signal)
      if(invocation.snapshot)mounted=undefined
      return control('invoke',{invocation},signal) as Promise<AuthorNativeHelperGenerationResultV1>},
    async invokeFilter(invocation,signal){await control('flush-preset',{},signal)
      return control('invoke-filter',{invocation},signal) as ReturnType<AuthorNativeHelperFrameControllerV1['invokeFilter']>},
    retireFilterCallbacks:ids=>{if(current())send({op:'retire-filters',ids})},
    async invokeMvuHook(invocation,signal){await control('flush-preset',{},signal)
      return control('invoke-mvu-hook',{invocation},signal) as Promise<AuthorNativeHelperMvuHookResultV1>},
    dispose(){
      if(!active)return
      active=false
      toasts?.clear()
      eventEndpoint?.dispose();abort.abort();unsubscribeLayout?.()
      ports.port1.close();ports.port2.close();sceneChild?.dispose();frame?.remove()
      rejectStarted(Error('AUTHOR_NATIVE_BINDING_REVOKED'))
      for(const entry of controls.values())entry.reject(Error('AUTHOR_NATIVE_BINDING_REVOKED'))
      controls.clear()
      for(const id of sourceWork.keys())finishWork(id,true)
      resolveDisposed()}}
}
