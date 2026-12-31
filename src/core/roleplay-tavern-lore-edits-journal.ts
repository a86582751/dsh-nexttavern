/** Complete cold-reader ownership. Only a valid head publishes immutable events;
 * full namespace membership is retained to catch pending/orphan writes. */
import {recordSha256} from './roleplay-data.js'
import {compileTavernLoreBookV1,resolveTavernLoreContentTextV1} from './tavern-lore-compiler.mjs'
import {ST_LORE_ENTRY_DEFAULTS_V1} from './tavern-lore-fixed-profile.mjs'
import {composeRoleplayTavernCurrentOverlayV1} from './roleplay-tavern-current-overlay.js'
import {foldTavernLorePublishedMembershipV2} from './roleplay-tavern-lore-membership.js'
import {createAuthorMetadataOverlayV1,isAuthorMetadataRequestV1,materializeAuthorMetadataExtensionsV1}
  from './roleplay-tavern-source-author-metadata.js'
import type {TavernAuthorMetadataOverlayV1} from './roleplay-tavern-source-author-metadata.js'
import {validateFrozenSourceEditBaselineV1,validateInheritanceEditSlotV1}
  from './roleplay-tavern-source-edit-baseline.js'
import {tavernSourceEditSlotKeyV1} from './roleplay-tavern-source-inheritance-data.js'
import type {TavernSourceEditBaselineV1,TavernSourceInheritanceRefV1}
  from './roleplay-tavern-source-inheritance-types.js'
import {TAVERN_LORE_EDITS_BOUNDS_V1,fail,freeze,strictData,same,identityOf,namespace,headKey,eventKey,
  rowRef,headRef,genesis,parseHead,parseEvent,nextHead,validateFields,compilerInput,LoreEditFailureV1,object,mutationRetryLocatorDataV1}
  from './roleplay-tavern-lore-edits-data.js'
import type {EditAccumulationV1} from './roleplay-tavern-lore-edits-data.js'
import type {TavernLoreSourceDataV1} from './roleplay-tavern-lore-source-types.js'
import type {TavernLoreCurrentNativeOverlayV1,TavernLoreSemanticEntryV1}
  from './tavern-lore-plan-types.mjs'
import type {MvuJsonObject} from './tavern-mvu-initvar.js'
import type {TavernLoreEditsDepsV1,TavernLoreEditIdentityV1,TavernLoreEditHeadV1,TavernLoreJournalEventV2,
  TavernLoreEditRefV1,TavernLoreEditHeadRefV1,TavernLoreEditsDataV1,TavernLoreEditEditorDataV1,TavernLoreMutationRetryLocatorV1,
  TavernLoreEditorSelectionV1,TavernLoreAuthorBookSourceV1,MvuEffectiveLoreSourceV1,TavernLoreJournalRequestV2,
  TavernLoreEditSourceDataCaptureV1,TavernAuthorMetadataDataV1}
  from './roleplay-tavern-lore-edits-types.js'

export interface LoreEditJournalV1 {
  readonly identity:TavernLoreEditIdentityV1
  readonly identitySha256:string
  readonly head:TavernLoreEditHeadV1
  readonly headRef:TavernLoreEditHeadRefV1
  readonly events:ReadonlyMap<string,TavernLoreJournalEventV2>
  readonly published:readonly TavernLoreJournalEventV2[]
  readonly pending:TavernLoreJournalEventV2|null
  readonly refs:readonly TavernLoreEditRefV1[]
  readonly refsSha256:string
  readonly authorMetadataOverlay?:TavernAuthorMetadataOverlayV1
  readonly inherited?:{readonly baseline:TavernSourceEditBaselineV1;
    readonly baselineRef:TavernSourceInheritanceRefV1;readonly slotRef:TavernSourceInheritanceRefV1}
}
export const journalReferencesShaV1=(refs:readonly TavernLoreEditRefV1[],inherited?:LoreEditJournalV1['inherited'])=>
  recordSha256(inherited?{local:refs,inherited:{baselineRef:inherited.baselineRef,slotRef:inherited.slotRef,
    baselineSha256:inherited.baseline.baselineSha256}}:refs)

/** The same exact published-chain fold serves live Source and receipt lookup.
 * Only the live writer additionally needs full membership and Source fields. */
function readPublishedChainV1(identity:TavernLoreEditIdentityV1,head:TavernLoreEditHeadV1,
  readEvent:(key:string)=>TavernLoreJournalEventV2|undefined,
  onPublished?:(event:TavernLoreJournalEventV2)=>void):{
    published:TavernLoreJournalEventV2[];seen:Set<string>} {
  const reversed:TavernLoreJournalEventV2[]=[],seen=new Set<string>()
  let link=head.lastEvent
  while(link) {
    if(seen.has(link.key)||reversed.length>=TAVERN_LORE_EDITS_BOUNDS_V1.events)fail('JOURNAL_CHAIN_INVALID')
    seen.add(link.key)
    const event=readEvent(link.key)
    if(!event)fail('JOURNAL_MISSING_EVENT')
    if(link.sha256!==recordSha256(event))fail('JOURNAL_HASH_INVALID')
    reversed.push(event);link=event.baseHead.lastEvent
  }
  const published=reversed.reverse()
  let expected=genesis(identity)
  for(const event of published) {
    if(!same(event.baseHead,expected)
      ||event.baseHeadRowSha256!==(expected.revision===0?'missing':recordSha256(expected)))fail('JOURNAL_CHAIN_INVALID')
    expected=nextHead(event)
    onPublished?.(event)
  }
  if(!same(expected,head)||published.length!==head.revision)fail('JOURNAL_CHAIN_INVALID')
  return {published,seen}
}


export type LoreMutationOperationLookupV1={readonly kind:'not-recorded'}|{
  readonly kind:'published'|'pending';readonly event:Exclude<TavernLoreJournalEventV2,{schemaVersion:1}>}
/** Read only the explicitly addressed operation and its actual published chain.
 * No Source from another import is substituted, and no namespace discovery runs. */
export function readMutationOperationV1(deps:Pick<TavernLoreEditsDepsV1,'branch'>,sid:string,
  operationId:string,locator:TavernLoreMutationRetryLocatorV1):LoreMutationOperationLookupV1 {
  const address=mutationRetryLocatorDataV1(locator,operationId),key=eventKey(address.identitySha256,operationId),
    rawEvent=deps.branch.get(key),rawHead=deps.branch.get(headKey(address.identitySha256))
  if(rawEvent===undefined&&rawHead===undefined) {
    // A prior canonical event reference proves an intent once existed. Absence
    // now is missing evidence, never permission to erase that recovery record.
    if(address.eventRef)fail('JOURNAL_MISSING_EVENT')
    return {kind:'not-recorded'}
  }
  const rawIdentity=(rawEvent??rawHead)
  if(!object(rawIdentity)||!object(rawIdentity.identity))fail('JOURNAL_SCHEMA_INVALID')
  const identity=rawIdentity.identity as unknown as TavernLoreEditIdentityV1
  if(identity.sessionId!==sid||recordSha256(identity)!==address.identitySha256)fail('JOURNAL_IDENTITY_MISMATCH')
  const head=rawHead===undefined?genesis(identity):parseHead(rawHead,identity),events=new Map<string,TavernLoreJournalEventV2>()
  const target=rawEvent===undefined?undefined:parseEvent(rawEvent,key,identity)
  if(target)events.set(key,target)
  if(address.eventRef) {
    if(!target)fail('JOURNAL_MISSING_EVENT')
    if(recordSha256(target)!==address.eventRef.sha256)fail('JOURNAL_HASH_INVALID')
  }
  if(target?.schemaVersion===1)fail('REQUEST_INVALID')
  // This exact immutable intent is still based on the actual head. Returning
  // its recovery address needs no reparse of the historical Source or prefix.
  if(target&&same(target.baseHead,head)&&target.baseHeadRowSha256===headRef(head,rawHead!==undefined).sha256
    &&target.revision===head.revision+1)return {kind:'pending',event:target}
  const {seen}=readPublishedChainV1(identity,head,eventKey=>{
    const cached=events.get(eventKey)
    if(cached)return cached
    const raw=deps.branch.get(eventKey)
    if(raw===undefined)return undefined
    const event=parseEvent(raw,eventKey,identity)
    events.set(eventKey,event)
    return event
  })
  if(!target)return {kind:'not-recorded'}
  if(seen.has(key))return {kind:'published',event:target}
  fail('JOURNAL_ORPHAN_CONFLICT')
}

/** Existing live consumers retain the Source checkpoint after the complete
 * namespace parser. Owned synchronous input capture uses that parser directly. */
export function readJournal(deps:TavernLoreEditsDepsV1,source:TavernLoreSourceDataV1,
  assertCapturedSourceCurrent?:()=>void):LoreEditJournalV1 {
  const journal=readJournalData(deps,source)
  if(assertCapturedSourceCurrent)assertCapturedSourceCurrent()
  else if(!deps.source.current(source))fail('SOURCE_CHANGED')
  return journal
}
/** Read and validate the actual whole edit namespace once. Source currency
 * belongs to the surrounding input Owner or the live wrapper above. */
export function readJournalData(deps:Pick<TavernLoreEditsDepsV1,'branch'>&Partial<Pick<TavernLoreEditsDepsV1,'source'>>,
  source:TavernLoreSourceDataV1):LoreEditJournalV1 {
  const identity=identityOf(source,deps.source),identitySha256=recordSha256(identity)
  const metadata=createAuthorMetadataOverlayV1(),acceptMetadata=(event:TavernLoreJournalEventV2)=>metadata.accept(event.request)
  let inherited:LoreEditJournalV1['inherited']
  if(source.inheritance) {
    try {
      const {editBaselineRef:baselineRef,editBaselineSlotRef:slotRef,preparedRef}=source.inheritance,
        baselineRaw=deps.branch.get(baselineRef.key),slotRaw=deps.branch.get(slotRef.key)
      if(source.inheritance.childSessionId!==source.sessionId||slotRef.key!==tavernSourceEditSlotKeyV1(identitySha256)
        ||recordSha256(baselineRaw)!==baselineRef.sha256||recordSha256(slotRaw)!==slotRef.sha256)
        fail('JOURNAL_INHERITANCE_INVALID')
      const baseline=validateFrozenSourceEditBaselineV1(baselineRaw,acceptMetadata),slot=validateInheritanceEditSlotV1(slotRaw)
      if(baseline.childSessionId!==source.sessionId||!same(baseline.preparedRef,preparedRef)
        ||!same(slot.identity,identity)||slot.identitySha256!==identitySha256
        ||!same(slot.preparedRef,preparedRef)||!same(slot.baselineRef,baselineRef))fail('JOURNAL_INHERITANCE_INVALID')
      inherited={baseline,baselineRef,slotRef}
    }catch {fail('JOURNAL_INHERITANCE_INVALID')}
  }
  const journal=readJournalNamespaceV1(deps,identity,identitySha256,acceptMetadata,source,inherited)
  return {...journal,identity,identitySha256,refsSha256:journalReferencesShaV1(journal.refs,inherited),
    authorMetadataOverlay:metadata.data(),...(inherited?{inherited}:{})}
}

function readJournalNamespaceV1(deps:Pick<TavernLoreEditsDepsV1,'branch'>,identity:TavernLoreEditIdentityV1,
  identitySha256:string,acceptMetadata:(event:TavernLoreJournalEventV2)=>void,
  source?:TavernLoreSourceDataV1,inherited?:LoreEditJournalV1['inherited']):
    Pick<LoreEditJournalV1,'head'|'headRef'|'events'|'published'|'pending'|'refs'> {
  const prefix=namespace(identitySha256),headAddress=headKey(identitySha256)
  const values=new Map<string,unknown>(),refs:TavernLoreEditRefV1[]=[]
  let bytes=0,seenInheritedSlot=false
  try {
    // The prefix declares membership to the central read Owner. Iteration and
    // this parser's filtering/order stay identical for ordinary table adapters.
    for(const [key,raw] of deps.branch.entriesPrefix?.(prefix)??deps.branch.entries(prefix)) {
      if(typeof key!=='string')fail('STORAGE_READ_FAILED')
      if(!key.startsWith(prefix))continue
      if(inherited&&key===inherited.slotRef.key) {
        if(seenInheritedSlot)fail('JOURNAL_INHERITANCE_INVALID')
        seenInheritedSlot=true
        if(recordSha256(raw)!==inherited.slotRef.sha256
          ||recordSha256(deps.branch.get(key))!==inherited.slotRef.sha256)fail('JOURNAL_INHERITANCE_INVALID')
        continue
      }
      if(values.has(key))fail('JOURNAL_ORPHAN_CONFLICT')
      if(values.size>=TAVERN_LORE_EDITS_BOUNDS_V1.events+1)fail('JOURNAL_LIMIT')
      const value=source?strictData(raw,TAVERN_LORE_EDITS_BOUNDS_V1.recordBytes):raw
      if(source) {
        bytes+=Buffer.byteLength(JSON.stringify(value),'utf8')
        if(bytes>TAVERN_LORE_EDITS_BOUNDS_V1.journalBytes)fail('JOURNAL_LIMIT')
      }
      if(key!==headAddress&&!/^event__[a-f0-9]{64}$/.test(key.slice(prefix.length))) {
        fail('JOURNAL_SCHEMA_INVALID')
      }
      if(source) {
        const actual=deps.branch.get(key),sha256=recordSha256(value)
        if(actual===undefined||sha256!==recordSha256(strictData(actual,TAVERN_LORE_EDITS_BOUNDS_V1.recordBytes)))
          fail('HEAD_CHANGED')
        refs.push({key,sha256})
      }
      values.set(key,value)
    }
    if(inherited&&!seenInheritedSlot)fail('JOURNAL_INHERITANCE_INVALID')
    if(source) {
      // A writer must never publish a fresh genesis over a head the inventory missed.
      const actual=deps.branch.get(headAddress)
      if((actual===undefined)!==!values.has(headAddress)
        ||actual!==undefined&&!same(strictData(actual,TAVERN_LORE_EDITS_BOUNDS_V1.recordBytes),
          values.get(headAddress)))fail('HEAD_CHANGED')
    }
  }catch(error) {
    if(error instanceof LoreEditFailureV1)throw error
    fail('STORAGE_READ_FAILED')
  }
  // Charge complete journal shape/nodes once, not just individual records.
  strictData([...values],TAVERN_LORE_EDITS_BOUNDS_V1.journalBytes)
  refs.sort((a,b)=>a.key<b.key?-1:a.key>b.key?1:0)
  const rawHead=values.get(headAddress),exists=rawHead!==undefined
  const head=exists?parseHead(rawHead,identity):genesis(identity)
  if(exists&&head.revision===0)fail('JOURNAL_CHAIN_INVALID')
  const events=new Map<string,TavernLoreJournalEventV2>()
  for(const [key,value] of values)if(key!==headAddress) {
    const event=parseEvent(value,key,identity)
    if(source&&event.schemaVersion===1)validateFields(source,event.request)
    events.set(key,event)
  }
  const {published,seen}=readPublishedChainV1(identity,head,key=>events.get(key),acceptMetadata)
  const extras=[...events].filter(([key])=>!seen.has(key)).map(([,event])=>event)
  if(extras.length>1)fail('JOURNAL_ORPHAN_CONFLICT')
  const pending=extras[0]??null
  const ref=headRef(head,exists)
  if(pending&&(!same(pending.baseHead,head)||pending.baseHeadRowSha256!==ref.sha256
    ||pending.revision!==head.revision+1))fail('JOURNAL_ORPHAN_CONFLICT')
  return {head,headRef:ref,events,published,pending,refs:freeze(refs)}
}
/** Validate the exact planned namespace and consumer envelope before intent
 * append. These are prospective hashes, never returned as live publication. */
export function plannedPublication(source:TavernLoreSourceDataV1,journal:LoreEditJournalV1,event:TavernLoreJournalEventV2,
  editorBaseOverlay?:TavernLoreCurrentNativeOverlayV1)
  :LoreEditJournalV1 {
  const key=eventKey(event.identitySha256,event.request.operationId),events=new Map(journal.events)
  if(events.has(key)||events.size>=TAVERN_LORE_EDITS_BOUNDS_V1.events)fail('JOURNAL_LIMIT')
  events.set(key,event)
  const head=nextHead(event),values=[...events].map(([eventKey,event])=>[eventKey,event] as const)
  strictData([[headKey(head.identitySha256),head],...values],TAVERN_LORE_EDITS_BOUNDS_V1.journalBytes)
  const refs=[rowRef(headKey(head.identitySha256),head),...values.map(([key,value])=>rowRef(key,value))]
    .sort((a,b)=>a.key<b.key?-1:a.key>b.key?1:0)
  const metadata=createAuthorMetadataOverlayV1(journal.authorMetadataOverlay)
  metadata.accept(event.request)
  const result={...journal,head,headRef:headRef(head,true),events,published:[...journal.published,event],
    authorMetadataOverlay:metadata.data(),
    pending:null,refs,refsSha256:journalReferencesShaV1(refs,journal.inherited)}
  if(!isAuthorMetadataRequestV1(event.request))publishedData(source,result,editorBaseOverlay)
  return result
}
/** Published journal fields are author DATA. Reading them does not need the
 * semantic editor plan, which has its own compiler output contract. */
export function publishedJournalData(source:TavernLoreSourceDataV1,journal:LoreEditJournalV1,
  legacy?:TavernLoreCurrentNativeOverlayV1):TavernLoreEditsDataV1 {
  const {overlay,currentNativeMembership,journalRefs,journalSha256}=publishedAuthorBookDataV1(source,journal,legacy)
  const body={schemaVersion:1 as const,encoding:'tavern-lore-edits-current-data-v1' as const,
    authority:'consumer-data-only' as const,sessionId:source.sessionId,source,identity:journal.identity,
    identitySha256:journal.identitySha256,revision:journal.head.revision,head:journal.head,
    headRef:journal.headRef,journalRefs,journalSha256,overlay,
    ...(journal.authorMetadataOverlay&&(journal.authorMetadataOverlay.extensions.length
      ||journal.authorMetadataOverlay.regexScripts!==undefined)?{authorMetadataOverlay:journal.authorMetadataOverlay}:{}),
    ...(currentNativeMembership?{currentNativeMembership}:{}),...journal.inherited?{inheritance:{
      baselineRef:journal.inherited.baselineRef,slotRef:journal.inherited.slotRef,
      baselineSha256:journal.inherited.baseline.baselineSha256,
      effectiveOverlaySha256:recordSha256(journal.inherited.baseline.effectiveOverlay)}}:{}}
  return freeze({...body,dataSha256:recordSha256(body)})
}
/** Both live capture and frozen cuts use this exact fields/membership fold. */
export function publishedAuthorBookDataV1(source:TavernLoreAuthorBookSourceV1,journal:LoreEditJournalV1,
  legacy?:TavernLoreCurrentNativeOverlayV1,includeUnchangedMembership=false) {
  if(journal.pending)fail('PENDING_INTENT')
  const edited=new Map<string,EditAccumulationV1>()
  for(const event of journal.published) {
    const {request}=event
    if('mutation' in request)continue
    const previous=edited.get(request.rawEntryPointer)
    const ref=rowRef(eventKey(event.identitySha256,request.operationId),event)
    edited.set(request.rawEntryPointer,{rawEntrySha256:request.rawEntrySha256,
      fields:{...previous?.fields,...request.fields},events:[...(previous?.events??[]),ref]})
  }
  const journalRefs=journal.refs.filter(row=>row.key!==journal.headRef.key),journalSha256=recordSha256(journalRefs)
  const entries:TavernLoreCurrentNativeOverlayV1['entries'][number][]=[]
  for(const [rawEntryPointer,row] of [...edited].sort(([a],[b])=>a<b?-1:a>b?1:0)) {
    const ref={schemaVersion:1,encoding:'tavern-lore-edit-origin-ref-v1',table:'branch',
      sessionId:source.sessionId,identitySha256:journal.identitySha256,revision:journal.head.revision,
      headRef:journal.headRef,journalSha256,eventRefs:row.events}
    entries.push({rawEntryPointer,rawEntrySha256:row.rawEntrySha256,fields:row.fields,
      origin:{kind:'append-only-lore-overlay',ref:ref as unknown as MvuJsonObject,refSha256:recordSha256(ref)}})
  }
  const inheritedEntries=journal.inherited?.baseline.effectiveOverlay.entries??[],
    effective=new Map(inheritedEntries.map(entry=>[entry.rawEntryPointer,entry]))
  for(const entry of entries) {
    const prior=effective.get(entry.rawEntryPointer)
    if(!prior){effective.set(entry.rawEntryPointer,entry);continue}
    if(prior.rawEntrySha256!==entry.rawEntrySha256)fail('JOURNAL_INHERITANCE_INVALID')
    const ref={schemaVersion:1,encoding:'native-tavern-inherited-then-local-edit-origin-v1',
      baselineRef:journal.inherited!.baselineRef,slotRef:journal.inherited!.slotRef,
      inherited:prior.origin,local:entry.origin}
    effective.set(entry.rawEntryPointer,{...entry,fields:{...prior.fields,...entry.fields},
      origin:{kind:'append-only-lore-overlay',ref:ref as unknown as MvuJsonObject,refSha256:recordSha256(ref)}})
  }
  const overlay:TavernLoreCurrentNativeOverlayV1={schemaVersion:1,
    encoding:'st-character-book-current-native-overlay-v1',entries:journal.inherited
      ?[...effective].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([,entry])=>entry):entries}
  const allRows=[...(journal.inherited?.baseline.layers.flatMap(layer=>layer.events.map(row=>({
    eventRef:row.ref,request:row.value.request})))??[]),...journal.published.map(event=>({
      eventRef:rowRef(eventKey(event.identitySha256,event.request.operationId),event),request:event.request}))]
  const rows=allRows.filter((row):row is {eventRef:TavernLoreEditRefV1;request:TavernLoreJournalRequestV2}=>
    !isAuthorMetadataRequestV1(row.request))
  let currentNativeMembership:ReturnType<typeof foldTavernLorePublishedMembershipV2>
  try {currentNativeMembership=foldTavernLorePublishedMembershipV2(source,rows,legacy,includeUnchangedMembership)}
  catch(error) {fail(error instanceof Error&&error.message==='TAVERN_LORE_MEMBER_TARGET_MISSING'
    ?'ENTRY_LINK_INVALID':'FIELDS_INVALID',error instanceof Error?error.message:undefined)}
  return {overlay,currentNativeMembership,journalRefs,journalSha256}
}
/** Reconstruct only this persisted publication. Today's namespace/head cannot
 * supply evidence for an older epoch or change its captured author book. */
export function readFrozenPublishedCutV1(branch:Pick<TavernLoreEditsDepsV1['branch'],'get'>,
  identity:TavernLoreEditIdentityV1,cut:MvuEffectiveLoreSourceV1):LoreEditJournalV1 {
  const identitySha256=recordSha256(identity),inheritedRefs=cut.kind==='inherited'?cut
    :cut.kind==='published'?cut.inherited:undefined
  const metadata=createAuthorMetadataOverlayV1(),acceptMetadata=(event:TavernLoreJournalEventV2)=>metadata.accept(event.request)
  let inherited:LoreEditJournalV1['inherited']
  if(inheritedRefs) {
    const {baselineRef,slotRef}=inheritedRefs,baselineRaw=branch.get(baselineRef.key),slotRaw=branch.get(slotRef.key)
    if(recordSha256(baselineRaw)!==baselineRef.sha256||recordSha256(slotRaw)!==slotRef.sha256
      ||slotRef.key!==tavernSourceEditSlotKeyV1(identitySha256))fail('JOURNAL_INHERITANCE_INVALID')
    const baseline=validateFrozenSourceEditBaselineV1(baselineRaw,acceptMetadata),slot=validateInheritanceEditSlotV1(slotRaw)
    if(baseline.childSessionId!==identity.sessionId||!same(slot.identity,identity)
      ||slot.identitySha256!==identitySha256||!same(slot.preparedRef,baseline.preparedRef)
      ||!same(slot.baselineRef,baselineRef))fail('JOURNAL_INHERITANCE_INVALID')
    inherited={baseline,baselineRef,slotRef}
  }
  const head=cut.kind==='published'?parseHead(cut.head,identity):genesis(identity)
  const actualHeadRef=headRef(head,cut.kind==='published')
  if(cut.kind==='published'&&(head.revision===0||!same(cut.headRef,actualHeadRef)))fail('JOURNAL_CHAIN_INVALID')
  const refs=cut.kind==='published'?cut.eventRefs:[],events=new Map<string,TavernLoreJournalEventV2>()
  for(const ref of refs) {
    if(events.has(ref.key))fail('JOURNAL_ORPHAN_CONFLICT')
    const raw=branch.get(ref.key)
    if(raw===undefined)fail('JOURNAL_MISSING_EVENT')
    if(recordSha256(raw)!==ref.sha256)fail('JOURNAL_HASH_INVALID')
    events.set(ref.key,parseEvent(raw,ref.key,identity))
  }
  const {published,seen}=readPublishedChainV1(identity,head,key=>events.get(key),acceptMetadata)
  if(seen.size!==events.size)fail('JOURNAL_ORPHAN_CONFLICT')
  return {identity,identitySha256,head,headRef:actualHeadRef,events,published,pending:null,refs,
    refsSha256:journalReferencesShaV1(refs,inherited),authorMetadataOverlay:metadata.data(),
    ...inherited?{inherited}:{}}
}
type CharacterLibraryMetadataV1=Pick<TavernAuthorMetadataDataV1,
  'identity'|'identitySha256'|'revision'|'head'|'headRef'|'extensions'>

/** Read the publication of the exact original import addressed by the library. */
export function readCharacterLibraryMetadataV1(deps:Pick<TavernLoreEditsDepsV1,'branch'>,
  identity:TavernLoreEditIdentityV1,baseExtensions:unknown):CharacterLibraryMetadataV1 {
  const identitySha256=recordSha256(identity),metadata=createAuthorMetadataOverlayV1()
  const journal=readJournalNamespaceV1(deps,identity,identitySha256,event=>metadata.accept(event.request))
  return projectPublishedAuthorMetadataV1(baseExtensions,{...journal,identity,identitySha256,
    authorMetadataOverlay:metadata.data()})
}

function projectPublishedAuthorMetadataV1(original:unknown,journal:Pick<LoreEditJournalV1,
  'identity'|'identitySha256'|'head'|'headRef'|'pending'|'authorMetadataOverlay'>):CharacterLibraryMetadataV1 {
  if(journal.pending)fail('PENDING_INTENT')
  let extensions:Readonly<Record<string,unknown>>|undefined
  try {extensions=materializeAuthorMetadataExtensionsV1(original,journal.authorMetadataOverlay??createAuthorMetadataOverlayV1().data())}
  catch(error){fail('FIELDS_INVALID',error instanceof Error?error.message:undefined)}
  return Object.freeze({identity:journal.identity,identitySha256:journal.identitySha256,
    revision:journal.head.revision,head:journal.head,headRef:journal.headRef,extensions})
}

export function publishedAuthorMetadataDataV1(captured:TavernLoreEditSourceDataCaptureV1,journal:LoreEditJournalV1)
  :TavernAuthorMetadataDataV1 {
  const source=captured.source
  return Object.freeze({schemaVersion:1,encoding:'tavern-author-metadata-current-data-v1',authority:'consumer-data-only',
    sessionId:source.sessionId,source,...projectPublishedAuthorMetadataV1(captured.contributionInput.rawDecoded.data.extensions,journal)})
}
export function publishedData(source:TavernLoreSourceDataV1,journal:LoreEditJournalV1,
  editorBaseOverlay?:TavernLoreCurrentNativeOverlayV1,selection?:TavernLoreEditorSelectionV1)
  :{data:TavernLoreEditsDataV1;editor:TavernLoreEditEditorDataV1;page?:{total:number;nextCursor:number|null}} {
  const data=publishedJournalData(source,journal,editorBaseOverlay)
  // Only the editor view includes actual pre-existing legacy differences.
  // The journal data/encodings remain append-only fields, so the prompt owner
  // applies its own same baseline exactly once and retains original receipts.
  const editorOverlay=editorBaseOverlay?composeRoleplayTavernCurrentOverlayV1(editorBaseOverlay,data.overlay):data.overlay,
    compiled=compileTavernLoreBookV1(compilerInput(source,editorOverlay,data.currentNativeMembership))
  if(compiled.kind!=='compiled')fail('FIELDS_INVALID',compiled.diagnostics[0]?.code)
  // The complete compiler plan still owns Source and semantic identities.
  // Consumers requesting a page only resolve and construct those entries;
  // editing a single member must not build every other member's editor view.
  const all=compiled.plan.entries,entry=selection?.kind==='entry'
    ?all.find(row=>row.entryId===selection.entryId):undefined
  const selected=selection?.kind==='page'?all.slice(selection.cursor,selection.cursor+selection.limit)
    :selection?.kind==='entry'?(entry?[entry]:[]):all
  const editor:TavernLoreEditEditorDataV1={authority:'consumer-data-only',sessionId:source.sessionId,
    sourceSha256:source.sourceSha256,dataSha256:data.dataSha256,revision:journal.head.revision,
    entries:selected.map(entry=>({entryId:entry.entryId,rawEntryPointer:entry.sourcePointer,
      rawEntrySha256:entry.rawEntrySha256,disposition:entry.disposition,
      semantic:{...ST_LORE_ENTRY_DEFAULTS_V1,displayIndex:entry.ordinal,...entry.semanticOverrides} as TavernLoreSemanticEntryV1,
      contentText:resolveTavernLoreContentTextV1(compiled.plan,`${entry.sourcePointer}/content`).text,
      fieldSources:entry.fieldSources,diagnosticCodes:entry.diagnosticIndexes.map(index=>compiled.diagnostics[index]!.code),
      ...(entry.currentNativeMember?{currentNativeMember:entry.currentNativeMember}:{})}))}
  // These are owner outputs. Raw requests, journal records and compiler inputs
  // keep their admission budgets; combining their results is not another input.
  // publishedJournalData already deeply froze data. Freeze only the newly
  // constructed view instead of walking that complete Source again.
  return Object.freeze({data,editor:freeze(editor),...(selection?{page:Object.freeze({total:all.length,
    nextCursor:selection.kind==='page'&&selection.cursor+selected.length<all.length
      ?selection.cursor+selected.length:null})}:{})})
}
