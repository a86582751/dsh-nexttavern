/** Actual branch writer. The supplied import lock serializes cooperating Core
 * writers; get/put/entries do not pretend to provide a database transaction. */
import {recordSha256} from './roleplay-data.js'
import {restoreTavernLoreSourceCounterWitnessV1} from './roleplay-tavern-lore-source.js'
import {TAVERN_LORE_EDITS_BOUNDS_V1,LoreEditFailureV1,fail,freeze,same,sessionId,requestData,
  strictData,identityOf,eventKey,rowRef,headRef,eventFrom,nextHead,receiptOf,validateFields,mutationRequestData,
  authorMetadataRequestData,operationIdData,
  materializeTavernEffectiveBookV1}
  from './roleplay-tavern-lore-edits-data.js'
import {readJournal,readJournalData,publishedData,publishedJournalData,plannedPublication,journalReferencesShaV1,readMutationOperationV1,
  readFrozenPublishedCutV1,publishedAuthorBookDataV1,publishedAuthorMetadataDataV1}
  from './roleplay-tavern-lore-edits-journal.js'
import type {LoreEditJournalV1} from './roleplay-tavern-lore-edits-journal.js'
import {createAuthorMetadataOverlayV1,isAuthorMetadataRequestV1} from './roleplay-tavern-source-author-metadata.js'
import type {TavernLoreSourceDataV1,TavernLoreContributionInputV1} from './roleplay-tavern-lore-source-types.js'
import {produceRoleplayTavernCurrentLegacyOverlayV1} from './roleplay-tavern-current-overlay.js'
import type {TavernLoreCurrentNativeOverlayV1} from './tavern-lore-plan-types.mjs'
import type {TavernLoreEditsDepsV1,TavernLoreJournalEventV2,TavernLoreJournalResultV2,
  TavernLoreEditRecoveryAnchorV1,TavernLoreEditsDataV1,TavernLoreEditRefusalV1,
  TavernLoreEditObservationV1,TavernLoreEditJournalObservationV1,TavernLoreEditResultV1,TavernLoreMutationResultV2,
  TavernLoreEditSourceDataCaptureV1,TavernLoreMutationRetryLocatorV1,TavernLoreMutationRetryResultV2,
  TavernLoreEditorSelectionV1,TavernLoreEditPageObservationV1,MvuAuthorCaptureV1,MvuEffectiveLoreSourceV1,
  MvuFrozenEffectiveLoreInputV1,TavernLoreAuthorBookSourceV1,TavernSourceJournalRequestV1,
  TavernAuthorMetadataObservationV1,TavernAuthorMetadataMutationResultV1,TavernAuthorMetadataRetryResultV1,
  TavernAuthorMetadataEventV1}
  from './roleplay-tavern-lore-edits-types.js'
export type * from './roleplay-tavern-lore-edits-types.js'
export {TAVERN_LORE_EDITS_BOUNDS_V1} from './roleplay-tavern-lore-edits-data.js'

/** Numerical Source already admitted this immutable import and its historical
 * own-session rows. Rebuild the same legacy projection and published cut;
 * neither a live Source capture nor an ancestor's current head is consulted. */
export function readFrozenMvuEffectiveBookV1(branch:Pick<TavernLoreEditsDepsV1['branch'],'get'>,
  input:MvuFrozenEffectiveLoreInputV1,cut:MvuEffectiveLoreSourceV1):Record<string,unknown>|undefined {
  const {sessionId,pointer,record,decoded,rows,worldbook}=input,owner=pointer.sourceRecordSessionId??sessionId
  const book=decoded.data.character_book as Record<string,unknown>|undefined
  const bookSha256=recordSha256(book??null),documentSha256=recordSha256(decoded.document)
  if(documentSha256!==cut.originalDocumentSha256)fail('SOURCE_IDENTITY_INVALID')
  const normalizer=record.schemaVersion===6?'nexttavern-fields-v1':record.schemaVersion===5?'tavern-fields-v2':'tavern-fields-v1'
  const importRecordRef={table:'branch' as const,key:`${owner}__import-${record.importId}`,exists:true,sha256:input.importRecordSha256}
  const activePointerRef={table:'branch' as const,key:`${sessionId}__import-active`,exists:true,sha256:recordSha256(pointer)}
  const primary={value:book??null,entries:Object.entries(book?.entries??{}).map(([entryKey,value])=>({entryKey,
    value:value as Record<string,unknown>,ref:{entryPointer:'/data/character_book/entries/'+entryKey.replace(/~/g,'~0').replace(/\//g,'~1'),
      entrySha256:recordSha256(value)}}))}
  const source:TavernLoreAuthorBookSourceV1={sessionId,original:{primary}}
  const identity={schemaVersion:1 as const,encoding:'tavern-lore-edit-original-identity-v1' as const,sessionId,
    sourceRecordSessionId:owner,importId:record.importId,rawSha256:record.rawSha256,transactionId:pointer.transactionId!,
    documentSha256,bookPointer:'/data/character_book',bookSha256}
  const byKey=new Map(rows.map(row=>[`${row.ref.table}:${row.ref.key}`,row]))
  const currentWorldbook=Object.keys(worldbook).sort().map(id=>{
    const row=byKey.get(`worldbook:${sessionId}__${id}`)!
    return {ref:{...row.ref,table:'worldbook' as const},value:row.value!}
  }),rules=byKey.get(`rules:${sessionId}__spec`)!
  const legacy=produceRoleplayTavernCurrentLegacyOverlayV1({sessionId,sourceRecordSessionId:owner,normalizer,
    rawDecoded:decoded,activeImport:record,importRecordRef,activePointer:pointer,activePointerRef,
    currentRules:{ref:{...rules.ref,table:'rules'},value:rules.value!},currentWorldbook,
    currentWorldbookMembershipSha256:recordSha256(Object.fromEntries(currentWorldbook.map(row=>[row.ref.key,row.ref.sha256])))})
  const journal=readFrozenPublishedCutV1(branch,identity,cut),published=publishedAuthorBookDataV1(source,journal,legacy.overlay)
  return materializeTavernEffectiveBookV1(source,published,legacy.overlay)
}

function refusal(error:unknown,recovery?:TavernLoreEditRecoveryAnchorV1):TavernLoreEditRefusalV1 {
  const diagnostic=error instanceof LoreEditFailureV1?error.diagnostic:{code:'STORAGE_READ_FAILED' as const}
  return freeze({schemaVersion:1,kind:'refused',authority:'none',
    diagnostics:[{...diagnostic,...(recovery?{recovery}:{})}]})
}
function pendingFailure(event:TavernLoreJournalEventV2):never {
  throw new LoreEditFailureV1({code:'PENDING_INTENT',pending:{operationId:event.request.operationId,
    payloadSha256:event.payloadSha256,eventRef:rowRef(eventKey(event.identitySha256,event.request.operationId),event)}})
}
function pendingRecovery(event:TavernLoreJournalEventV2):TavernLoreEditRecoveryAnchorV1 {
  return {phase:'head-publication',identitySha256:event.identitySha256,operationId:event.request.operationId,
    payloadSha256:event.payloadSha256,eventRef:rowRef(eventKey(event.identitySha256,event.request.operationId),event),
    baseHeadRef:headRef(event.baseHead,event.baseHeadRowSha256!=='missing'),
    nextHeadRef:headRef(nextHead(event),true)}
}
export function createRoleplayTavernLoreEditsV1(deps:TavernLoreEditsDepsV1) {
  function currentLegacyData(input:TavernLoreContributionInputV1,options:{suppressBookConstants?:boolean}={}) {
    try {return produceRoleplayTavernCurrentLegacyOverlayV1(input,options)}
    catch(error) {fail('FIELDS_INVALID',error instanceof Error&&/^[A-Z][A-Z0-9_]{0,95}$/.test(error.message)
      ?error.message:'current-legacy-overlay-unavailable')}
  }
  function captureSourceData(sid:string):TavernLoreEditSourceDataCaptureV1 {
    sessionId(sid)
    try {
      const result=deps.source.capture(sid)
      if(result.kind!=='captured-data')fail('SOURCE_UNAVAILABLE',result.kind)
      const source=result.source
      if(source.sessionId!==sid)fail('SOURCE_IDENTITY_INVALID')
      identityOf(source,deps.source)
      if(!deps.source.current(source))fail('SOURCE_CHANGED')
      return result
    }catch(error){if(error instanceof LoreEditFailureV1)throw error;fail('SOURCE_UNAVAILABLE')}
  }
  function captureSource(sid:string) {
    const authorSource=captureSourceData(sid)
    return {source:freeze(authorSource.source),authorSource,
      editorBaseOverlay:currentLegacyData(authorSource.contributionInput).overlay}
  }
  function observeAuthorMetadataData(captured:TavernLoreEditSourceDataCaptureV1,
    operationId?:string):TavernAuthorMetadataObservationV1 {
    try {
      const journal=readJournalData(deps,captured.source)
      if(journal.pending)pendingFailure(journal.pending)
      const event=operationId===undefined?undefined:journal.events.get(eventKey(journal.identitySha256,operationId))
      if(event&&event.schemaVersion!==4)fail('OPERATION_PAYLOAD_CONFLICT')
      return {schemaVersion:1,kind:'captured-data',data:publishedAuthorMetadataDataV1(captured,journal),
        ...event?{operation:receiptOf(event)}:{}}
    }catch(error){return refusal(error)}
  }
  function observe(sid:string):TavernLoreEditObservationV1 {
    try {
      const {source,editorBaseOverlay}=captureSource(sid),journal=readJournal(deps,source)
      if(journal.pending)pendingFailure(journal.pending)
      const packet=publishedData(source,journal,editorBaseOverlay)
      // Compilation/clone is synchronous, but trusted readers can still report
      // changed records. Re-read the full namespace and Source before delivery.
      const actual=readJournal(deps,source)
      if(actual.refsSha256!==journal.refsSha256||!same(actual.headRef,journal.headRef))fail('HEAD_CHANGED')
      return Object.freeze({schemaVersion:1,kind:'captured-data',...packet})
    }catch(error){return refusal(error)}
  }
  /** The actual input Owner already captured Source under the shared lock.
   * Parse its editor namespace once; no second Source capture or live callback
   * is created for this synchronous DATA supplier. */
  function observeSourceData(captured:TavernLoreEditSourceDataCaptureV1):TavernLoreEditObservationV1 {
    return observeSourceDataWithLegacyData(captured).observed
  }
  /** Same current Source/journal contract as the full editor. Pagination only
   * limits derived entry construction; it never substitutes a partial Source
   * identity or grants a stale page permission to write. */
  function observeSourcePage(captured:TavernLoreEditSourceDataCaptureV1,
    selection:TavernLoreEditorSelectionV1):TavernLoreEditPageObservationV1 {
    try {
      if(selection.kind==='page'&&(!Number.isSafeInteger(selection.cursor)||selection.cursor<0
        ||!Number.isSafeInteger(selection.limit)||selection.limit<1||selection.limit>24))fail('REQUEST_INVALID')
      const {source,legacy,journal}=sourceJournal(captured,{})
      const packet=publishedData(source,journal,legacy.overlay,selection)
      return Object.freeze({schemaVersion:1,kind:'captured-data',data:packet.data,editor:packet.editor,page:packet.page!})
    }catch(error){return refusal(error)}
  }
  function sourceJournal(captured:TavernLoreEditSourceDataCaptureV1,options:{suppressBookConstants?:boolean}) {
    if(!captured||captured.schemaVersion!==1||captured.kind!=='captured-data')fail('SOURCE_UNAVAILABLE')
    const source=captured.source
    const legacy=currentLegacyData(captured.contributionInput,options),journal=readJournalData(deps,source)
    if(journal.pending)pendingFailure(journal.pending)
    return {source,legacy,journal}
  }
  /** Import activation transfers this one published membership cut to the
   * catalog. Current reads subsequently use its registered content owner. */
  function captureAdoptionSeed(captured:TavernLoreEditSourceDataCaptureV1) {
    const {source,legacy,journal}=sourceJournal(captured,{})
    if(source.original.primary.value===null)return null
    // Adoption transfers the complete current book even before its first edit.
    const published=publishedAuthorBookDataV1(source,journal,legacy.overlay,true),
      membership=published.currentNativeMembership
    if(!membership)fail('FIELDS_INVALID')
    const {entries:_entries,...bookData}=source.original.primary.value,
      name=typeof bookData.name==='string'&&bookData.name.length?bookData.name
        :String(captured.contributionInput.rawDecoded.data.name||'Worldbook')
    return {name,seed:{kind:'membership' as const,membership,bookData:bookData as import('./tavern-mvu-initvar.js').MvuJsonObject},
      ...journal.headRef.exists?{effectiveCutRef:{key:journal.headRef.key,sha256:journal.headRef.sha256 as string}}
        :journal.inherited?{effectiveCutRef:journal.inherited.baselineRef}:{}}
  }
  /** Raw author JSON needs published fields and their provenance, without
   * building a semantic editor view or acquiring another Source reader. */
  function observeJournalDataWithLegacyData(captured:TavernLoreEditSourceDataCaptureV1,
    options:{suppressBookConstants?:boolean}={}):{
    observed:TavernLoreEditJournalObservationV1;
    legacy:ReturnType<typeof produceRoleplayTavernCurrentLegacyOverlayV1>|null
  } {
    try {
      const {source,legacy,journal}=sourceJournal(captured,options),data=publishedJournalData(source,journal,legacy.overlay)
      return {observed:freeze({schemaVersion:1,kind:'captured-data',data}),legacy}
    }catch(error){return {observed:refusal(error),legacy:null}}
  }
  /** The synchronous input Owner captures Source and its journal once. Even
   * an absent head is observed above, so the first later patch invalidates it. */
  function captureAuthorData(captured:TavernLoreEditSourceDataCaptureV1):MvuAuthorCaptureV1 {
    const {source,legacy,journal}=sourceJournal(captured,{})
    if(!journal.headRef.exists&&!journal.inherited&&legacy.overlay.entries.length===0)
      return {captured,book:source.original.primary.value??undefined}
    const data=publishedAuthorBookDataV1(source,journal,legacy.overlay)
    const book=materializeTavernEffectiveBookV1(source,data,legacy.overlay)
    const inherited=journal.inherited?{baselineRef:journal.inherited.baselineRef,slotRef:journal.inherited.slotRef}:undefined
    const base={schemaVersion:1 as const,encoding:'native-mvu-effective-lore-source-v1' as const,
      originalDocumentSha256:source.original.documentSha256}
    let effectiveLore:MvuEffectiveLoreSourceV1|undefined
    if(recordSha256(book??null)===source.original.primary.bookSha256)return {captured,book}
    if(journal.headRef.exists)effectiveLore={...base,kind:'published',head:journal.head,
      headRef:{...journal.headRef,exists:true},eventRefs:data.journalRefs,...inherited?{inherited}:{}}
    else if(inherited)effectiveLore={...base,kind:'inherited',...inherited}
    else effectiveLore={...base,kind:'legacy-rows'}
    return {captured,book,...effectiveLore?{effectiveLore}:{}}
  }
  /** Export uses the same already-resolved legacy bindings as this editor.
   * Returning resolved DATA avoids a second Source/journal/resolver capture. */
  function observeSourceDataWithLegacyData(captured:TavernLoreEditSourceDataCaptureV1,
    options:{suppressBookConstants?:boolean}={}):{
    observed:TavernLoreEditObservationV1;
    legacy:ReturnType<typeof produceRoleplayTavernCurrentLegacyOverlayV1>|null
  } {
    try {
      const {source,legacy,journal}=sourceJournal(captured,options),packet=publishedData(source,journal,legacy.overlay)
      return {observed:Object.freeze({schemaVersion:1,kind:'captured-data',...packet}),legacy}
    }catch(error){return {observed:refusal(error),legacy:null}}
  }
  /** Currency of already parsed owner DATA; raw records enter through the
   * journal/Source parsers, not through this derived-output comparison. */
  function current(data:TavernLoreEditsDataV1):boolean {
    try {
      if(!data||data.schemaVersion!==1||data.encoding!=='tavern-lore-edits-current-data-v1'
        ||data.authority!=='consumer-data-only')return false
      const {dataSha256,...body}=data
      if(recordSha256(body)!==dataSha256)return false
      const live=deps.source.captureCurrent?.(data.sessionId),captured=live?.captured??deps.source.capture(data.sessionId)
      if(captured.kind!=='captured-data')return false
      const source=captured.source,journal=readJournal(deps,source,live?.assertCurrent)
      return same(data,publishedJournalData(source,journal,currentLegacyData(captured.contributionInput).overlay))
    }catch{return false}
  }
  function observeCurrent(sid:string):{observed:TavernLoreEditObservationV1;assertCurrent():void} {
    try {
      sessionId(sid)
      const live=deps.source.captureCurrent?.(sid),captured=live?.captured??deps.source.capture(sid)
      if(captured.kind!=='captured-data')fail('SOURCE_UNAVAILABLE')
      const source=captured.source,sourceCurrent=()=>{
        if(live)live.assertCurrent()
        else if(!deps.source.current(source))fail('SOURCE_CHANGED')
      }
      sourceCurrent()
      const journal=readJournal(deps,source,sourceCurrent)
      if(journal.pending)pendingFailure(journal.pending)
      const packet=publishedData(source,journal,currentLegacyData(captured.contributionInput).overlay)
      const assertCurrent=()=>{
        sourceCurrent()
        // Full namespace replay still catches absent head, added orphan/pending
        // rows and inherited baseline changes. Overlay compilation is immutable
        // while every original journal input and Source input stays identical.
        const actual=readJournal(deps,source,sourceCurrent)
        if(actual.pending||actual.refsSha256!==journal.refsSha256||!same(actual.headRef,journal.headRef))fail('HEAD_CHANGED')
      }
      assertCurrent()
      return {observed:freeze({schemaVersion:1,kind:'captured-data',...packet}),assertCurrent}
    }catch(error){return {observed:refusal(error),assertCurrent:()=>{fail('SOURCE_CHANGED')}}}
  }
  function checkpoint(source:TavernLoreSourceDataV1,expected:LoreEditJournalV1,
    callerCurrent?:()=>boolean):LoreEditJournalV1 {
    if(callerCurrent&&!callerCurrent())fail('SOURCE_CHANGED')
    const actual=readJournal(deps,source)
    if(actual.refsSha256!==expected.refsSha256||!same(actual.headRef,expected.headRef))fail('HEAD_CHANGED')
    return actual
  }
  async function put(key:string,value:unknown,source:TavernLoreSourceDataV1,
    recovery:TavernLoreEditRecoveryAnchorV1):Promise<void> {
    try {await deps.branch.put(key,value)}
    catch {
      // A rejected/unknown put may already be durable. Never delete or rewrite
      // the intent. Attempt an actual readback but leave outcome unknown.
      let detail='readback-unavailable'
      try {
        const journal=readJournal(deps,source)
        detail=journal.pending?'prepared-intent-present':journal.events.has(recovery.eventRef.key)
          ?'published-event-present':'intent-absent'
      }catch(error){detail=error instanceof LoreEditFailureV1?error.diagnostic.code:'readback-unavailable'}
      throw new LoreEditFailureV1({code:'WRITE_UNKNOWN',detail,recovery})
    }
  }
  type SourcePublicationResult=TavernLoreJournalResultV2|TavernAuthorMetadataMutationResultV1
  async function registerPublishedMetadata(event:TavernAuthorMetadataEventV1) {
    try {await deps.authorMetadataPublished!(event)}
    catch {
      // The metadata event/head are already durable. Retain that exact event's
      // existing recovery anchor until its derived registration can finish.
      throw new LoreEditFailureV1({code:'WRITE_UNKNOWN',detail:'author-extension-registration-pending',
        recovery:{...pendingRecovery(event),phase:'readback'}})
    }
  }
  function publicationResult(event:TavernLoreJournalEventV2,source:TavernLoreSourceDataV1,journal:LoreEditJournalV1,
    editorBaseOverlay?:TavernLoreCurrentNativeOverlayV1,authorSource?:TavernLoreEditSourceDataCaptureV1):SourcePublicationResult {
    if(event.schemaVersion===4) {
      if(!authorSource)fail('SOURCE_UNAVAILABLE')
      return Object.freeze({schemaVersion:1,kind:'edited-data',receipt:receiptOf(event),
        data:publishedAuthorMetadataDataV1({...authorSource,source},journal)})
    }
    return freeze({schemaVersion:1,kind:'edited-data',receipt:receiptOf(event),
      ...publishedData(source,journal,editorBaseOverlay)})
  }
  async function lockedEdit(request:TavernSourceJournalRequestV1,
    callerCurrent?:()=>boolean,captured?:{source:TavernLoreSourceDataV1;
      editorBaseOverlay?:TavernLoreCurrentNativeOverlayV1;authorSource?:TavernLoreEditSourceDataCaptureV1;journal?:LoreEditJournalV1},
    observePublication?:import('./roleplay-tavern-lore-edits-types.js').TavernLorePublicationObserverV1):Promise<SourcePublicationResult> {
    let recovery:TavernLoreEditRecoveryAnchorV1|undefined
    try {
      if(callerCurrent&&!callerCurrent())fail('SOURCE_CHANGED')
      const selected=captured??(isAuthorMetadataRequestV1(request)
        ?(()=>{const authorSource=captureSourceData(request.sessionId);return {source:authorSource.source,authorSource}})()
        :captureSource(request.sessionId)),{source}=selected,
        editorBaseOverlay='editorBaseOverlay' in selected?selected.editorBaseOverlay:undefined,
        authorSource=selected.authorSource,
        journal=captured?.journal??readJournal(deps,source)
      const key=eventKey(journal.identitySha256,request.operationId),existing=journal.events.get(key)
      const actualOperation=deps.branch.get(key)
      if((actualOperation===undefined)!==!existing||actualOperation!==undefined
        &&!same(strictData(actualOperation,TAVERN_LORE_EDITS_BOUNDS_V1.recordBytes),existing))fail('HEAD_CHANGED')
      if(existing&&(existing.request.operationId!==request.operationId||!same(existing.request,request))) {
        fail('OPERATION_PAYLOAD_CONFLICT')
      }
      // This exact immutable intent already exists. Early Source refusals must
      // retain its manual recovery anchor rather than appear terminal to the UI.
      if(existing&&journal.pending===existing)recovery=pendingRecovery(existing)
      if(request.expectedSourceSha256!==source.sourceSha256)fail('SOURCE_CHANGED')
      if(journal.pending&&journal.pending!==existing)pendingFailure(journal.pending)
      if(existing&&journal.published.some(event=>event.request.operationId===request.operationId)) {
        checkpoint(source,journal,callerCurrent)
        if(existing.schemaVersion===4&&deps.authorMetadataPublished)await registerPublishedMetadata(existing)
        return publicationResult(existing,source,journal,editorBaseOverlay,authorSource)
      }
      if(request.expectedRevision!==journal.head.revision)fail('REVISION_MISMATCH')
      if(!('mutation' in request))validateFields(source,request)
      let event:TavernLoreJournalEventV2,prepared:LoreEditJournalV1,publication:LoreEditJournalV1
      if(existing) {
        // The only unreferenced event is this exact operation/payload. A cold
        // restart can finish the original head without appending another event.
        if(journal.pending!==existing)fail('JOURNAL_ORPHAN_CONFLICT')
        event=existing;prepared=journal
        const next=nextHead(event),refs=journal.refs.filter(ref=>ref.key!==journal.headRef.key)
        refs.push(rowRef(journal.headRef.key,next));refs.sort((a,b)=>a.key<b.key?-1:a.key>b.key?1:0)
        const metadata=createAuthorMetadataOverlayV1(journal.authorMetadataOverlay)
        metadata.accept(event.request)
        publication={...journal,head:next,headRef:headRef(next,true),published:[...journal.published,event],
          authorMetadataOverlay:metadata.data(),
          pending:null,refs,refsSha256:journalReferencesShaV1(refs,journal.inherited)}
        if(event.schemaVersion===4) {
          if(!authorSource)fail('SOURCE_UNAVAILABLE')
          publishedAuthorMetadataDataV1({...authorSource,source},publication)
        }else publishedData(source,publication,editorBaseOverlay)
      }else {
        if(journal.pending)pendingFailure(journal.pending)
        if(journal.head.revision>=TAVERN_LORE_EDITS_BOUNDS_V1.events)fail('JOURNAL_LIMIT')
        event=eventFrom(request,journal.head,journal.headRef.exists,source)
        publication=plannedPublication(source,journal,event,editorBaseOverlay)
        if(event.schemaVersion===4) {
          if(!authorSource)fail('SOURCE_UNAVAILABLE')
          publishedAuthorMetadataDataV1({...authorSource,source},publication)
        }
        const refs=[...journal.refs,rowRef(key,event)].sort((a,b)=>a.key<b.key?-1:a.key>b.key?1:0)
        prepared={...journal,events:new Map([...journal.events,[key,event] as const]),pending:event,refs,
          refsSha256:journalReferencesShaV1(refs,journal.inherited)}
      }
      recovery={phase:'intent-write',identitySha256:journal.identitySha256,operationId:request.operationId,
        payloadSha256:event.payloadSha256,eventRef:rowRef(key,event),baseHeadRef:journal.headRef,
        nextHeadRef:publication.headRef}
      checkpoint(source,journal,callerCurrent)
      const published=!existing?observePublication?.():undefined
      if(!existing) {
        if(deps.branch.get(key)!==undefined)fail('HEAD_CHANGED')
        // First write is immutable intent; readers must refuse this intermediate
        // state. Await and compare exact head AND complete journal membership.
        await put(key,event,source,recovery)
        checkpoint(source,prepared,callerCurrent)
      }
      recovery={...recovery,phase:'head-publication'}
      // An existing orphan has not crossed the post-intent checkpoint above.
      if(existing)checkpoint(source,prepared,callerCurrent)
      await put(publication.headRef.key,publication.head,source,recovery)
      recovery={...recovery,phase:'readback'}
      // Publication is already durable. Deliver its actual receipt even if the
      // caller was stopped during put; attachment continuation belongs to Core.
      const actual=checkpoint(source,publication)
      if(event.schemaVersion===4&&deps.authorMetadataPublished)await registerPublishedMetadata(event)
      const result=publicationResult(event,source,actual,editorBaseOverlay,authorSource)
      checkpoint(source,actual)
      // Failure to adopt Source for Main cannot turn this committed edit into
      // refusal. Its canonical receipt remains available to confirm/retry.
      if(result.kind==='edited-data')try {published?.(result.receipt)}catch {}
      return result
    }catch(error){return refusal(error,recovery)}
  }
  async function edit(raw:unknown):Promise<TavernLoreEditResultV1> {
    try {
      const request=freeze(requestData(raw))
      return await deps.withSourceLock(request.sessionId,()=>lockedEdit(request)) as TavernLoreEditResultV1
    }catch(error){return refusal(error)}
  }
  async function mutate(raw:unknown,callerCurrent?:()=>boolean,
    captured?:{source:TavernLoreSourceDataV1;editorBaseOverlay:TavernLoreCurrentNativeOverlayV1},
    observePublication?:import('./roleplay-tavern-lore-edits-types.js').TavernLorePublicationObserverV1):
    Promise<TavernLoreMutationResultV2> {
    try {
      const request=freeze(mutationRequestData(raw))
      return await deps.withSourceLock(request.sessionId,
        ()=>lockedEdit(request,callerCurrent,captured,observePublication)) as TavernLoreMutationResultV2
    }catch(error){return refusal(error)}
  }
  async function mutateAuthorMetadata(raw:unknown,callerCurrent?:()=>boolean,
    observePublication?:import('./roleplay-tavern-lore-edits-types.js').TavernLorePublicationObserverV1)
    :Promise<TavernAuthorMetadataMutationResultV1> {
    try {
      const request=freeze(authorMetadataRequestData(raw))
      return await deps.withSourceLock(request.sessionId,
        ()=>lockedEdit(request,callerCurrent,undefined,observePublication)) as TavernAuthorMetadataMutationResultV1
    }catch(error){return refusal(error)}
  }
  /** An explicit parent recovery selects the already parsed durable request.
   * It never reconstructs a mutation from a lost guest's DTO or new catalog. */
  function retryMutation(sid:string,operationId:string,callerCurrent:()=>boolean):Promise<TavernLoreMutationResultV2>
  function retryMutation(sid:string,operationId:string,callerCurrent:()=>boolean,
    locator:TavernLoreMutationRetryLocatorV1):Promise<TavernLoreMutationRetryResultV2>
  async function retryMutation(sid:string,operationId:string,callerCurrent:()=>boolean,
    locator?:TavernLoreMutationRetryLocatorV1):Promise<TavernLoreMutationRetryResultV2> {
    return retrySourceMutation(sid,operationId,callerCurrent,locator,false) as Promise<TavernLoreMutationRetryResultV2>
  }
  async function retryAuthorMetadata(sid:string,operationId:string,callerCurrent:()=>boolean,
    locator?:TavernLoreMutationRetryLocatorV1):Promise<TavernAuthorMetadataRetryResultV1> {
    return retrySourceMutation(sid,operationId,callerCurrent,locator,true) as Promise<TavernAuthorMetadataRetryResultV1>
  }
  async function retrySourceMutation(sid:string,operationId:string,callerCurrent:()=>boolean,
    locator:TavernLoreMutationRetryLocatorV1|undefined,metadata:boolean)
    :Promise<TavernLoreMutationRetryResultV2|TavernAuthorMetadataRetryResultV1> {
    let recovery:TavernLoreEditRecoveryAnchorV1|undefined
    try {
      return await deps.withSourceLock<TavernLoreMutationRetryResultV2|TavernAuthorMetadataRetryResultV1>(sid,async()=>{
        if(!callerCurrent())fail('SOURCE_CHANGED')
        sessionId(sid);operationIdData(operationId)
        const located=locator?readMutationOperationV1(deps,sid,operationId,locator):undefined
        if(located?.kind==='not-recorded')fail('OPERATION_NOT_RECORDED')
        if(located?.kind==='published') {
          if((located.event.schemaVersion===4)!==metadata)fail('REQUEST_INVALID')
          if(located.event.schemaVersion===4&&deps.authorMetadataPublished)await registerPublishedMetadata(located.event)
          // This is an immutable journal fact, even after a different import
          // became active. It grants no Source DATA, attachment or continuation.
          return freeze({schemaVersion:1 as const,kind:'edited-data' as const,receipt:receiptOf(located.event)})
        }
        if(located?.kind==='pending')recovery=pendingRecovery(located.event)
        const captured=metadata?(()=>{const authorSource=captureSourceData(sid);return {source:authorSource.source,authorSource}})()
          :captureSource(sid),journal=readJournal(deps,captured.source)
        if(located?.kind==='pending'&&journal.identitySha256!==located.event.identitySha256)fail('SOURCE_CHANGED')
        const event=journal.events.get(eventKey(journal.identitySha256,operationId))
        if(!event)fail(locator?'OPERATION_NOT_RECORDED':'RETRY_LOCATOR_REQUIRED')
        if(!('mutation' in event.request))fail('REQUEST_INVALID')
        if((event.schemaVersion===4)!==metadata)fail('REQUEST_INVALID')
        if(journal.pending===event)recovery=pendingRecovery(event)
        // Only Source reconstructs its projected counter rows. The old full SHA
        // must still match exactly; V2 without this witness remains exact-only.
        const source=event.schemaVersion===3||event.schemaVersion===4
          ?restoreTavernLoreSourceCounterWitnessV1(captured.source,event.sourceCounters,event.request.expectedSourceSha256)
          :captured.source
        if(!source)fail('SOURCE_CHANGED')
        return lockedEdit(event.request,callerCurrent,{...captured,source,journal}) as
          Promise<TavernLoreMutationResultV2|TavernAuthorMetadataMutationResultV1>
      })
    }catch(error){return refusal(error,recovery)}
  }
  return {observe,captureCurrentData:observe,observeSourceData,observeSourcePage,observeSourceDataWithLegacyData,
    observeJournalDataWithLegacyData,captureAuthorData,captureAdoptionSeed,current,edit,mutate,retryMutation,observeCurrent,
    observeAuthorMetadataData,mutateAuthorMetadata,retryAuthorMetadata}
}
