/** Profile-owned append-only publication. A single owner lock serializes its
 * intent/head pair. An unknown acknowledgement leaves the immutable intent
 * available by operation ID so a retry can finish or recover its receipt. */
import {recordSha256} from './roleplay-data.js'
import {cloneRoleplayTavernLoreDataV1} from './roleplay-tavern-lore-data.js'
import {withTavernLock} from './tavern-task-support.js'
import {readAuthorProfileIdentityV1} from './roleplay-author-profile.js'
import type {AuthorWorldbookDependenciesV1,AuthorWorldbookRefV1,AuthorWorldbookReceiptV1,
  AuthorWorldbookWriterV1,AuthorWorldbookWriteAddressV1} from './roleplay-author-worldbook-types.js'

/** The published event's position, retained without its retired payload. */
export interface AuthorWorldbookRetiredLinkV1 {
  readonly ref:AuthorWorldbookRefV1
  readonly previous:AuthorWorldbookRefV1|null
  readonly revision:number
}
interface Retirement {
  readonly previous:AuthorWorldbookRefV1|null
  readonly links:readonly AuthorWorldbookRetiredLinkV1[]
}
export interface AuthorWorldbookEventV1<Payload> {
  readonly schemaVersion:1
  readonly encoding:'author-worldbook-event-v1'
  readonly owner:AuthorWorldbookWriteAddressV1
  readonly operationId:string
  readonly inputSha256:string
  readonly previous:AuthorWorldbookRefV1|null
  readonly revision:number
  readonly payload:Payload
  readonly retirement?:Retirement
  readonly sha256:string
}
type FoldEvent<Payload>=Pick<AuthorWorldbookEventV1<Payload>,'previous'|'revision'|'payload'>
interface DirectoryEntry<Payload> extends FoldEvent<Payload> {
  readonly schemaVersion:1
  readonly encoding:'author-worldbook-catalog-directory-entry-v1'
  readonly ref:AuthorWorldbookRefV1
}
interface Head {
  readonly schemaVersion:1
  readonly encoding:'author-worldbook-head-v1'
  readonly owner:AuthorWorldbookWriteAddressV1
  readonly event:AuthorWorldbookRefV1
}
interface AcceptedHead<Payload> {
  readonly schemaVersion:2
  readonly encoding:'author-worldbook-head-v2'
  readonly owner:AuthorWorldbookWriteAddressV1
  readonly published:AuthorWorldbookRefV1|null
  readonly pending?:AuthorWorldbookEventV1<Payload>
  readonly latestRetirement?:AuthorWorldbookRefV1
}
interface Publication {
  readonly revision:number
  readonly subject?:string
  readonly previousRef:AuthorWorldbookRefV1|null
  readonly ref:AuthorWorldbookRefV1
  readonly previous:Publication|null
}
interface Index<State> {
  readonly head:AuthorWorldbookRefV1|null
  readonly revision:number
  readonly state:State
  readonly publication:Publication|null
}
interface CommitInput<State,Payload> {
  readonly expectedHead?:AuthorWorldbookRefV1|null
  readonly operationId:string
  readonly input:unknown
  readonly plan:(state:State)=>Payload
  readonly retire?:readonly AuthorWorldbookRetiredLinkV1[]
  readonly beforeRepublish?:(event:AuthorWorldbookEventV1<Payload>)=>void
}
export class AuthorWorldbookHeadChangedBeforeWriteV1 extends Error {
  constructor() {super('AUTHOR_WORLDBOOK_HEAD_CHANGED')}
}
const frozen=new WeakSet<object>()
export function pendingAuthorWorldbookRetirementLinksV1(table:AuthorWorldbookDependenciesV1['table'],headKey:string) {
  const head=table.get(headKey) as AcceptedHead<unknown>|undefined
  return head?.pending?.retirement?.links
}
export function freezeAuthorWorldbookDataV1<T>(value:T):T {
  if(value&&typeof value==='object'&&!frozen.has(value)) {
    for(const child of Object.values(value))freezeAuthorWorldbookDataV1(child)
    Object.freeze(value)
    frozen.add(value)
  }
  return value
}
export function sameAuthorWorldbookRefV1(left:AuthorWorldbookRefV1|null,right:AuthorWorldbookRefV1|null):boolean {
  return left===right||!!left&&!!right&&left.key===right.key&&left.sha256===right.sha256
}
export function authorWorldbookHeadKeyV1(namespace:string):string {
  return `author-worldbook-v1-head_${namespace}`
}
export function authorWorldbookCatalogDirectoryKeyV1(eventKey:string):string {
  return `author-worldbook-v1-directory_${eventKey.slice('author-worldbook-v1-event_'.length)}`
}
export class AuthorWorldbookWriteUnknownV1 extends Error {
  constructor(readonly owner:AuthorWorldbookWriteAddressV1,readonly operationId:string,
    readonly event:AuthorWorldbookRefV1) {super('AUTHOR_WORLDBOOK_WRITE_UNKNOWN')}
}
export function createAuthorWorldbookJournalV1<State,FoldPayload,Payload extends FoldPayload=FoldPayload>(
  deps:AuthorWorldbookDependenciesV1,
  actualOwner:AuthorWorldbookWriteAddressV1,initial:()=>State,
  apply:(state:State,payload:FoldPayload,ref:AuthorWorldbookRefV1)=>State,
  beforePublish?:()=>void|PromiseLike<void>,completionWriter?:AuthorWorldbookWriterV1,
  historySubject?:(payload:FoldPayload)=>string|undefined,
  projectDirectory?:(payload:Payload)=>FoldPayload|undefined) {
  const owner=freezeAuthorWorldbookDataV1(cloneRoleplayTavernLoreDataV1(actualOwner))
  const namespace=recordSha256(owner),headKey=authorWorldbookHeadKeyV1(namespace),
    operationKey=(operationId:string)=>`author-worldbook-v1-event_${recordSha256({owner,operationId})}`
  const empty:Index<State>={head:null,revision:0,state:freezeAuthorWorldbookDataV1(initial()),publication:null}
  let index=empty
  const historical=new Map<string,Index<State>>()
  const published=new Map<number,string>()
  const retired=new Map<string,AuthorWorldbookRetiredLinkV1>()
  const missingDirectory=projectDirectory?new Map<string,DirectoryEntry<FoldPayload>>():undefined
  let backfillScheduled=false
  let latestRetirement:AuthorWorldbookRefV1|null=null
  const canRetire=!!completionWriter&&owner.kind==='catalog'
  function assertProfile() {
    if(readAuthorProfileIdentityV1(deps.table)?.profileId!==deps.profile.profileId)
      throw Error('AUTHOR_PROFILE_IDENTITY_CHANGED')
  }
  function assertEventRetained(key:string) {
    if(retired.has(key))throw Error('AUTHOR_WORLDBOOK_EVENT_RETIRED')
  }
  function eventAt(ref:AuthorWorldbookRefV1):AuthorWorldbookEventV1<Payload> {
    if(canRetire)currentAcceptedHead()
    assertEventRetained(ref.key)
    return readEvent(ref)
  }
  function readEvent(ref:AuthorWorldbookRefV1):AuthorWorldbookEventV1<Payload> {
    const raw=deps.table.get(ref.key)
    return parseEvent(raw,ref)
  }
  function parseEvent(raw:unknown,ref:AuthorWorldbookRefV1):AuthorWorldbookEventV1<Payload> {
    return freezeAuthorWorldbookDataV1(eventData(raw,ref))
  }
  function eventData(raw:unknown,ref:AuthorWorldbookRefV1):AuthorWorldbookEventV1<Payload> {
    if(!raw||typeof raw!=='object')throw Error('AUTHOR_WORLDBOOK_HISTORY_MISSING')
    // Only this journal writes these immutable JSON rows. Admission detached
    // the input and recorded its digest before publishing the head.
    const event=raw as AuthorWorldbookEventV1<Payload>
    if(event.schemaVersion!==1||event.encoding!=='author-worldbook-event-v1'
      ||recordSha256(event.owner)!==namespace||event.sha256!==ref.sha256
      ||operationKey(event.operationId)!==ref.key)throw Error('AUTHOR_WORLDBOOK_RECORD_INVALID')
    return event
  }
  function directoryEntry(event:AuthorWorldbookEventV1<Payload>,ref:AuthorWorldbookRefV1)
    :DirectoryEntry<FoldPayload>|undefined {
    const payload=projectDirectory?.(event.payload)
    if(payload===undefined)return
    return {schemaVersion:1,encoding:'author-worldbook-catalog-directory-entry-v1',ref,
      previous:event.previous,revision:event.revision,payload}
  }
  function readDirectory(ref:AuthorWorldbookRefV1):DirectoryEntry<FoldPayload>|undefined {
    if(!projectDirectory)return
    const row=deps.table.get(authorWorldbookCatalogDirectoryKeyV1(ref.key)) as DirectoryEntry<FoldPayload>|undefined
    if(row?.schemaVersion===1&&row.encoding==='author-worldbook-catalog-directory-entry-v1'
      &&sameAuthorWorldbookRefV1(row.ref,ref))return row
  }
  function readFoldEvent(ref:AuthorWorldbookRefV1,fromPublished:boolean):FoldEvent<FoldPayload> {
    // Content replay is a private synchronous fold. Only publication links
    // and its final state escape. Explicit event reads still seal the whole row.
    if(owner.kind==='book') {
      const event=eventData(deps.table.get(ref.key),ref)
      freezeAuthorWorldbookDataV1(event.previous)
      return event
    }
    const directory=readDirectory(ref)
    if(directory)return directory
    const event=readEvent(ref)
    const projection=directoryEntry(event,ref)
    if(projection&&fromPublished)missingDirectory?.set(ref.key,projection)
    return projection??event
  }
  function head():AuthorWorldbookRefV1|null {
    if(completionWriter)return currentAcceptedHead().published
    assertProfile()
    const raw=deps.table.get(headKey) as Head|undefined
    if(raw===undefined)return null
    if(raw.schemaVersion!==1||raw.encoding!=='author-worldbook-head-v1'
      ||recordSha256(raw.owner)!==namespace)throw Error('AUTHOR_WORLDBOOK_RECORD_INVALID')
    return raw.event
  }
  function acceptedHead():AcceptedHead<Payload> {
    assertProfile()
    const raw=deps.table.get(headKey) as AcceptedHead<Payload>|undefined
    if(raw===undefined)return {schemaVersion:2,encoding:'author-worldbook-head-v2',owner,published:null}
    if(raw.schemaVersion!==2||raw.encoding!=='author-worldbook-head-v2'||recordSha256(raw.owner)!==namespace)
      throw Error('AUTHOR_WORLDBOOK_RECORD_INVALID')
    if(raw.pending)return {...raw,pending:parseEvent(raw.pending,
      {key:operationKey(raw.pending.operationId),sha256:raw.pending.sha256})}
    return raw
  }
  function advanceRetirements(ref:AuthorWorldbookRefV1|null,newlyPublished?:Retirement) {
    if(sameAuthorWorldbookRefV1(ref,latestRetirement))return
    // A cold reader loads these small records before walking the published
    // chain, so folding survivors never requires reading a purged event body.
    const additions:Retirement[]=[]
    for(let cursor=ref;!sameAuthorWorldbookRefV1(cursor,latestRetirement);) {
      if(!cursor)throw Error('AUTHOR_WORLDBOOK_HISTORY_INVALID')
      const retirement=newlyPublished??readEvent(cursor).retirement
      if(!retirement)throw Error('AUTHOR_WORLDBOOK_HISTORY_INVALID')
      additions.push(retirement)
      cursor=retirement.previous
      newlyPublished=undefined
    }
    for(const {links} of additions)for(const link of links) {
      retired.set(link.ref.key,link)
      missingDirectory?.delete(link.ref.key)
    }
    latestRetirement=ref
    index=empty
    historical.clear()
    published.clear()
  }
  function currentAcceptedHead() {
    const head=acceptedHead()
    advanceRetirements(head.latestRetirement??null)
    return head
  }
  function append(base:Index<State>,event:FoldEvent<FoldPayload>,ref:AuthorWorldbookRefV1) {
    if(event.revision!==base.revision+1)throw Error('AUTHOR_WORLDBOOK_HISTORY_INVALID')
    return {head:ref,revision:event.revision,state:apply(base.state,event.payload,ref),
      publication:{revision:event.revision,subject:historySubject?.(event.payload),previousRef:event.previous,
        ref,previous:base.publication}}
  }
  function resolveAt(ref:AuthorWorldbookRefV1|null,retain:boolean,
    retiring?:ReadonlyMap<string,AuthorWorldbookRetiredLinkV1>):Index<State> {
    const suffix:({event:FoldEvent<FoldPayload>;ref:AuthorWorldbookRefV1}|AuthorWorldbookRetiredLinkV1)[]=[]
    let cursor=ref,base:Index<State>|undefined
    while(cursor) {
      if(!retiring) {
        if(sameAuthorWorldbookRefV1(cursor,index.head)) {base=index;break}
        const cached=historical.get(cursor.sha256)
        if(cached&&sameAuthorWorldbookRefV1(cursor,cached.head)) {base=cached;break}
      }
      const link=retiring?.get(cursor.key)??retired.get(cursor.key)
      if(link) {
        if(!sameAuthorWorldbookRefV1(cursor,link.ref))throw Error('AUTHOR_WORLDBOOK_HISTORY_INVALID')
        suffix.push(link)
        cursor=link.previous
      }else {
        const event=readFoldEvent(cursor,!retain)
        suffix.push({event,ref:cursor})
        cursor=event.previous
      }
    }
    base??=empty
    while(suffix.length) {
      const item=suffix.pop()!
      if('event' in item)base=append(base,item.event,item.ref)
      else {
        if(item.revision!==base.revision+1)throw Error('AUTHOR_WORLDBOOK_HISTORY_INVALID')
        base={...base,head:item.ref,revision:item.revision}
      }
    }
    freezeAuthorWorldbookDataV1(base.state)
    // Retain full DATA only for a root explicitly requested by a frozen
    // consumer. Normal advancement retains a lightweight publication chain.
    if(retain&&ref)historical.set(ref.sha256,base)
    return base
  }
  function adopt(next:Index<State>) {
    let cursor=next.publication
    while(cursor&&published.get(cursor.revision)!==cursor.ref.sha256) {
      published.set(cursor.revision,cursor.ref.sha256)
      cursor=cursor.previous
    }
    index=next
    return index
  }
  function capture() {return adopt(resolveAt(head(),false))}
  function resolve(ref:AuthorWorldbookRefV1|null) {
    if(canRetire)currentAcceptedHead()
    if(ref)assertEventRetained(ref.key)
    return resolveAt(ref,true)
  }
  function publishedHistory() {
    const history:{ref:AuthorWorldbookRefV1;event:AuthorWorldbookEventV1<Payload>}[]=[]
    for(let cursor=capture().publication;cursor;cursor=cursor.previous)
      history.push({ref:cursor.ref,event:readEvent(cursor.ref)})
    return history
  }
  function publishedLinks(subjects:ReadonlySet<string>):AuthorWorldbookRetiredLinkV1[] {
    const links:AuthorWorldbookRetiredLinkV1[]=[]
    for(let cursor=capture().publication;cursor;cursor=cursor.previous) {
      if(cursor.subject!==undefined&&subjects.has(cursor.subject))
        links.push({ref:cursor.ref,previous:cursor.previousRef,revision:cursor.revision})
    }
    return links
  }
  const isPublished=(current:Index<State>,event:AuthorWorldbookEventV1<Payload>)=>
    event.revision<=current.revision&&published.get(event.revision)===event.sha256
  function receipt(event:AuthorWorldbookEventV1<Payload>,kind:'committed'|'replayed'):AuthorWorldbookReceiptV1 {
    return freezeAuthorWorldbookDataV1({schemaVersion:1,kind,owner,operationId:event.operationId,
      event:{key:operationKey(event.operationId),sha256:event.sha256},revision:event.revision})
  }
  async function assertWriter(writer:AuthorWorldbookWriterV1) {
    assertProfile()
    if(!writer.owns(owner)||!await writer.isCurrent())throw Error('AUTHOR_WORLDBOOK_WRITER_REVOKED')
  }
  async function writeDirectory(row:DirectoryEntry<FoldPayload>,writer:AuthorWorldbookWriterV1):Promise<boolean> {
    const key=authorWorldbookCatalogDirectoryKeyV1(row.ref.key)
    try {
      if(readDirectory(row.ref))return true
      await assertWriter(writer)
      const release=writer.beforeWrite?.({key,value:row})
      try {await deps.table.put(key,row)}
      finally {release?.()}
      return true
    }catch {
      // A directory row is rebuildable. Losing its ACK must not block the
      // original catalog publication or grant authority to an unpublished row.
      try {return readDirectory(row.ref)!==undefined}
      catch {return false}
    }
  }
  function scheduleDirectoryBackfill() {
    const writer=completionWriter,missing=missingDirectory
    if(!writer||!missing?.size||backfillScheduled)return
    backfillScheduled=true
    setImmediate(()=>{
      void withTavernLock(deps.table,headKey,async()=>{
        // Retirement by another catalog instance uses this same lock. Drop
        // those links before writing any directory entries found by an old read.
        currentAcceptedHead()
        let written=0
        for(const [key,row] of missing) {
          if(!await writeDirectory(row,writer))return false
          missing.delete(key)
          if(++written===8)break
        }
        return missing.size>0
      }).then(more=>{
        backfillScheduled=false
        if(more)scheduleDirectoryBackfill()
      },()=>{backfillScheduled=false})
    })
  }
  async function put(key:string,value:object,event:AuthorWorldbookEventV1<Payload>,writer:AuthorWorldbookWriterV1) {
    const release=writer.beforeWrite?.({key,value})
    try {
      deps.beforePersistentWrite?.(owner)
      await deps.table.put(key,value)
    }
    catch {throw new AuthorWorldbookWriteUnknownV1(owner,event.operationId,
      {key:operationKey(event.operationId),sha256:event.sha256})}
    finally {release?.()}
  }
  function acceptedValueMatches(key:string,value:object,event:AuthorWorldbookEventV1<Payload>):boolean {
    try {
      if(key!==headKey)return readEvent({key,sha256:event.sha256}).sha256===event.sha256
      const actual=acceptedHead(),expected=value as AcceptedHead<Payload>
      return sameAuthorWorldbookRefV1(actual.published,expected.published)
        &&sameAuthorWorldbookRefV1(actual.latestRetirement??null,expected.latestRetirement??null)
        &&actual.pending?.sha256===expected.pending?.sha256
    }catch{return false}
  }
  async function putAccepted(key:string,value:object,event:AuthorWorldbookEventV1<Payload>,writer:AuthorWorldbookWriterV1) {
    await assertWriter(writer)
    const release=writer.beforeWrite?.({key,value})
    try {
      try {
        deps.beforePersistentWrite?.(owner)
        await deps.table.put(key,value)
      }catch {
        // A lost acknowledgement can follow a durable put. The same journal
        // readers establish its event/head identity for both outcomes.
      }
      if(!acceptedValueMatches(key,value,event))throw new AuthorWorldbookWriteUnknownV1(
        owner,event.operationId,{key:operationKey(event.operationId),sha256:event.sha256})
    }finally{release?.()}
  }
  function prepareAccepted(current:Index<State>,event:AuthorWorldbookEventV1<Payload>,
    ref:AuthorWorldbookRefV1) {
    const base=event.retirement
      ?resolveAt(event.previous,false,new Map(event.retirement.links.map(link=>[link.ref.key,link])))
      :current
    const next=append(base,event,ref)
    freezeAuthorWorldbookDataV1(next.state)
    return next
  }
  function acceptedValue(published:AuthorWorldbookRefV1|null,retirement:AuthorWorldbookRefV1|null,
    pending?:AuthorWorldbookEventV1<Payload>):AcceptedHead<Payload> {
    return {schemaVersion:2,encoding:'author-worldbook-head-v2',owner,published,
      ...(retirement?{latestRetirement:retirement}:{}),...(pending?{pending}:{})}
  }
  async function finishAccepted(prepared?:Index<State>) {
    const accepted=acceptedHead(),event=accepted.pending
    if(!event)return
    const writer=completionWriter!
    await assertWriter(writer)
    advanceRetirements(accepted.latestRetirement??null)
    const current=adopt(resolveAt(accepted.published,false))
    if(!sameAuthorWorldbookRefV1(event.previous,current.head)||event.revision!==current.revision+1)
      throw Error('AUTHOR_WORLDBOOK_HISTORY_INVALID')
    const key=operationKey(event.operationId),ref={key,sha256:event.sha256},stored=deps.table.get(key)
    if(stored===undefined)await putAccepted(key,event,event,writer)
    else parseEvent(stored,ref)
    const next=prepared??prepareAccepted(current,event,ref)
    const retirement=event.retirement?ref:latestRetirement
    const projection=directoryEntry(event,ref)
    const projected=projection===undefined||await writeDirectory(projection,writer)
    await putAccepted(headKey,acceptedValue(ref,retirement),event,writer)
    advanceRetirements(retirement,event.retirement)
    adopt(next)
    if(projection&&!projected)missingDirectory?.set(ref.key,projection)
    scheduleDirectoryBackfill()
    return {receipt:receipt(event,'committed'),event,index}
  }
  async function commitAccepted(input:CommitInput<State,Payload>,writer:AuthorWorldbookWriterV1) {
    return withTavernLock(deps.table,headKey,async()=>{
      await assertWriter(completionWriter!)
      await finishAccepted()
      const current=capture(),key=operationKey(input.operationId),inputSha256=recordSha256(input.input)
      if(!input.operationId)throw Error('AUTHOR_WORLDBOOK_OPERATION_ID_REQUIRED')
      assertEventRetained(key)
      const raw=deps.table.get(key)
      if(raw!==undefined) {
        const event=parseEvent(raw,{key,sha256:(raw as AuthorWorldbookEventV1<Payload>).sha256})
        if(event.inputSha256!==inputSha256)throw Error('AUTHOR_WORLDBOOK_OPERATION_CONFLICT')
        if(!isPublished(current,event))throw Error('AUTHOR_WORLDBOOK_HISTORY_INVALID')
        return {receipt:receipt(event,'replayed'),event,index:current}
      }
      await assertWriter(writer)
      if(input.expectedHead!==undefined&&!sameAuthorWorldbookRefV1(current.head,input.expectedHead))
        throw Error('AUTHOR_WORLDBOOK_HEAD_CHANGED')
      const retire=input.retire
      if(retire?.length)for(const link of retire) {
        assertEventRetained(link.ref.key)
        const event=readEvent(link.ref)
        if(event.retirement||!isPublished(current,event)||event.revision!==link.revision
          ||!sameAuthorWorldbookRefV1(event.previous,link.previous))throw Error('AUTHOR_WORLDBOOK_RETIREMENT_INVALID')
      }
      const body={schemaVersion:1 as const,encoding:'author-worldbook-event-v1' as const,owner,
        operationId:input.operationId,inputSha256,previous:current.head,revision:current.revision+1,
        payload:cloneRoleplayTavernLoreDataV1(input.plan(current.state)),
        ...(retire?.length?{retirement:{previous:latestRetirement,links:cloneRoleplayTavernLoreDataV1(retire)}}:{})},
        event=freezeAuthorWorldbookDataV1({...body,sha256:recordSha256(body)}),ref={key,sha256:event.sha256}
      // Validate the planned payload before this head accepts it. A pending
      // event can then finish without re-running a retired Source admission.
      const next=prepareAccepted(current,event,ref)
      await beforePublish?.()
      await assertWriter(writer)
      await assertWriter(completionWriter!)
      await putAccepted(headKey,acceptedValue(current.head,latestRetirement,event),event,writer)
      return (await finishAccepted(next))!
    })
  }
  async function commit(input:CommitInput<State,Payload>,writer:AuthorWorldbookWriterV1) {
    if(input.retire?.length&&!canRetire)throw Error('AUTHOR_WORLDBOOK_RETIREMENT_INVALID')
    if(completionWriter)return commitAccepted(input,writer)
    return withTavernLock(deps.table,headKey,async()=>{
      await assertWriter(writer)
      const current=capture(),key=operationKey(input.operationId),inputSha256=recordSha256(input.input)
      if(!input.operationId)throw Error('AUTHOR_WORLDBOOK_OPERATION_ID_REQUIRED')
      const raw=deps.table.get(key)
      let event:AuthorWorldbookEventV1<Payload>
      if(raw!==undefined) {
        event=eventAt({key,sha256:(raw as AuthorWorldbookEventV1<Payload>).sha256})
        if(event.inputSha256!==inputSha256)throw Error('AUTHOR_WORLDBOOK_OPERATION_CONFLICT')
        if(isPublished(current,event))return {receipt:receipt(event,'replayed'),event,index:current}
        if(!sameAuthorWorldbookRefV1(event.previous,current.head))throw Error('AUTHOR_WORLDBOOK_HEAD_CHANGED')
      }else {
        if(input.expectedHead!==undefined&&!sameAuthorWorldbookRefV1(current.head,input.expectedHead))
          throw new AuthorWorldbookHeadChangedBeforeWriteV1()
        const body={schemaVersion:1 as const,encoding:'author-worldbook-event-v1' as const,owner,
          operationId:input.operationId,inputSha256,previous:current.head,revision:current.revision+1,
          payload:cloneRoleplayTavernLoreDataV1(input.plan(current.state))}
        event=freezeAuthorWorldbookDataV1({...body,sha256:recordSha256(body)})
        await assertWriter(writer)
        if(!sameAuthorWorldbookRefV1(head(),current.head))throw new AuthorWorldbookHeadChangedBeforeWriteV1()
        await put(key,event,event,writer)
      }
      try {
        await assertWriter(writer)
        if(!sameAuthorWorldbookRefV1(head(),current.head))throw Error('AUTHOR_WORLDBOOK_HEAD_CHANGED')
        await beforePublish?.()
        if(raw!==undefined)input.beforeRepublish?.(event)
        const ref={key,sha256:event.sha256}
        // Validate/fold before publishing. A planner failure leaves the old head
        // authoritative and never exposes a malformed partially applied book.
        const next=resolveAt(ref,false)
        await assertWriter(writer)
        await put(headKey,{schemaVersion:1,encoding:'author-worldbook-head-v1',owner,event:ref},event,writer)
        if(!sameAuthorWorldbookRefV1(head(),ref))throw Error('AUTHOR_WORLDBOOK_HEAD_CHANGED')
        adopt(next)
        return {receipt:receipt(event,'committed'),event,index}
      }catch(error) {
        if(!(error instanceof Error)||error.message!=='AUTHOR_WORLDBOOK_WRITER_REVOKED')throw error
        // The immutable operation already exists. Preserve its recovery anchor
        // when the live writer is revoked before its head can publish.
        throw new AuthorWorldbookWriteUnknownV1(owner,event.operationId,{key,sha256:event.sha256})
      }
    })
  }
  async function retry(operationId:string,writer:AuthorWorldbookWriterV1,
    beforeFirstPublish?:(event:AuthorWorldbookEventV1<Payload>)=>void|PromiseLike<void>) {
    if(completionWriter)return withTavernLock(deps.table,headKey,async()=>{
      await assertWriter(completionWriter)
      await finishAccepted()
      const event=operation(operationId),current=capture()
      if(!isPublished(current,event))throw Error('AUTHOR_WORLDBOOK_HISTORY_INVALID')
      return {receipt:receipt(event,'replayed'),event,index:current}
    })
    const raw=deps.table.get(operationKey(operationId)) as AuthorWorldbookEventV1<Payload>|undefined
    if(!raw)throw Error('AUTHOR_WORLDBOOK_OPERATION_NOT_RECORDED')
    const event=eventAt({key:operationKey(operationId),sha256:raw.sha256})
    // The durable input hash is reused without inventing a fresh caller input.
    return withTavernLock(deps.table,headKey,async()=>{
      await assertWriter(writer)
      const current=capture()
      if(isPublished(current,event))return {receipt:receipt(event,'replayed'),event,index:current}
      if(!sameAuthorWorldbookRefV1(current.head,event.previous))throw Error('AUTHOR_WORLDBOOK_HEAD_CHANGED')
      const ref={key:operationKey(operationId),sha256:event.sha256},next=resolveAt(ref,false)
      await assertWriter(writer)
      if(!sameAuthorWorldbookRefV1(head(),current.head))throw Error('AUTHOR_WORLDBOOK_HEAD_CHANGED')
      await beforePublish?.()
      await beforeFirstPublish?.(event)
      await assertWriter(writer)
      await put(headKey,{schemaVersion:1,encoding:'author-worldbook-head-v1',owner,event:ref},event,writer)
      if(!sameAuthorWorldbookRefV1(head(),ref))throw Error('AUTHOR_WORLDBOOK_HEAD_CHANGED')
      adopt(next)
      return {receipt:receipt(event,'committed'),event,index}
    })
  }
  /** Core operations involving this content owner and the catalog take the
   * content lock first, then the catalog lock. No path takes the reverse order. */
  function withLock<T>(work:()=>T|PromiseLike<T>):Promise<T> {return withTavernLock(deps.table,headKey,work)}
  function operation(operationId:string) {
    const key=operationKey(operationId)
    if(completionWriter) {
      const pending=currentAcceptedHead().pending
      assertEventRetained(key)
      if(pending?.operationId===operationId)return pending
    }
    const raw=deps.table.get(key) as AuthorWorldbookEventV1<Payload>|undefined
    if(!raw)throw Error('AUTHOR_WORLDBOOK_OPERATION_NOT_RECORDED')
    return parseEvent(raw,{key,sha256:raw.sha256})
  }
  const finishPending=()=>withTavernLock(deps.table,headKey,async()=>{
    if(!completionWriter)return
    await assertWriter(completionWriter)
    return finishAccepted()
  })
  function publishedReceipt(operationId:string,input?:unknown):AuthorWorldbookReceiptV1|undefined {
    const event=operation(operationId),current=capture()
    if(input!==undefined&&recordSha256(input)!==event.inputSha256)throw Error('AUTHOR_WORLDBOOK_OPERATION_CONFLICT')
    return isPublished(current,event)?receipt(event,'replayed'):undefined
  }
  return {capture,resolve,commit,retry,eventAt,withLock,operation,finishPending,publishedReceipt,publishedHistory,publishedLinks}
}
