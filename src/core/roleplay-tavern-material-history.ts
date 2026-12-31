/** Read the exact Core records bound by real Native material events once.
 * These historical facts grant no new step, claim, Source or dispatch rights. */
import {nativeInputSha256,verifyNativeRequestMaterialHistoryV1,verifyNativeSessionRequestMaterialHistoryV1,
  validateNativeOpeningInvocationV1,validateNativeOpeningRequestAttemptV1} from 'dsh-nexttavern-native-agent-loop'
import type {NativeRequestMaterialEventV1,NativeRequestMaterialTransformV1} from 'dsh-nexttavern-native-agent-loop'
import type {Session,SessionEvent,SessionMessageProjection,SessionSeq} from 'dsh-nexttavern-native-session'
import type {createRoleplayInputStateOwner,RoleplayInputStateRead} from './roleplay-input-state.js'
import {publishedRecordSha256} from './roleplay-input-state.js'
import {readRoleplayStorySnapshotBodyV1,restoreRoleplayStorySnapshotV1,roleplayStorySnapshotBodyRefV1,
  roleplayMaterialPreparationJournalOwnerV1} from './roleplay-input-material.js'
import {sessionNativeInputPrefixSha256,type SessionHistoryCut} from './session-history.js'
import {createHash,type Hash} from 'node:crypto'
import {recordSha256,stableJson} from './roleplay-data.js'
import {cloneRoleplayTavernLoreDataV1} from './roleplay-tavern-lore-data.js'
import type {TavernSourceMaterialPublicationV1} from './roleplay-tavern-source-inheritance-types.js'
import type {CommunityExecutionRecord} from './community-preset-execution.js'
import {MAINTENANCE_WORLDBOOK,type TavernNativeFinalLoreTextV1} from './roleplay-tavern-layout.js'
import {MAINTENANCE_BOOK_MIN_CHARS,sameMaintenanceBookPlacement,
  type MaintenanceWorldbookSelection} from './tavern-task-worldbook.js'
import type {TavernLoreEntryPlanV1} from './tavern-lore-plan-types.mjs'
import type {TavernLoreEvaluationPlanV1} from './tavern-lore-evaluator-types.mjs'
import type {TavernPublishedAuthorProseV1} from './roleplay-tavern-prompt-types.js'
import {roleplayOpeningMaterialKeysV1} from './roleplay-opening-material.js'
import type {RoleplayOpeningMaterialRecordV1,RoleplayOpeningMaterialDataRefV1} from './roleplay-opening-material.js'
import {programOpeningInputKeyV1,validateProgramOpeningSeedV1,
  validateProgramOpeningInputV1} from './roleplay-program-opening-records.js'
import {assertAuthorGenerationEffects} from 'dsh-nexttavern-session-format'
import type {AuthorGenerationEffectsAcceptedV1,AuthorGenerationEffectsSettledV1} from 'dsh-nexttavern-session-format'

export interface TavernMaterialHistoryDependenciesV1 {
  readonly sessionId:string
  readonly events:()=>readonly SessionEvent[]
  readonly projections:()=>readonly SessionMessageProjection[]
  readonly table:{get(key:string):unknown;versionOf?(key:string,value:unknown):object|undefined}
  readonly assertOwnerCurrent:()=>void
  readonly inputState?:Pick<ReturnType<typeof createRoleplayInputStateOwner>,'captureClosedHistoricalFacts'|'nativeHistory'>
  readonly session?:Session
  readonly nativeCut?:SessionHistoryCut<SessionEvent>
}
export interface TavernBoundPlayerCoreMaterialRowV1 extends Readonly<Record<string,unknown>> {
  readonly schemaVersion:1
  readonly encoding:'core-input-material-record-v1'
  readonly authority:'consumer-data-only'
  readonly sessionId:string
  readonly branchId:string
  readonly kind:'snapshot'|'plan'
  readonly turn:number
  readonly step:number
  readonly currency:Readonly<Record<string,unknown>>
  readonly payload:Readonly<Record<string,unknown>>
}
/** Opening records preserve their own Native identity/seed/input contract.
 * No old player currency, branch preparation or admission is synthesized. */
export interface TavernBoundAuthorCoreMaterialRowV1 extends Readonly<Record<string,unknown>> {
  readonly schemaVersion:1
  readonly encoding:'core-author-generation-material-record-v1'
  readonly authority:'consumer-data-only'
  readonly sessionId:string
  readonly branchId:string
  readonly operationId:string
  readonly kind:'snapshot'|'plan'
  readonly payload:Readonly<Record<string,unknown>>
}
export type TavernBoundCoreMaterialRowV1=TavernBoundPlayerCoreMaterialRowV1|RoleplayOpeningMaterialRecordV1
  |TavernBoundAuthorCoreMaterialRowV1
type AcceptedEffectsEvent=SessionEvent<'roleplay/author-generation-effects'>&{readonly data:AuthorGenerationEffectsAcceptedV1}
type SettledEffectsEvent=SessionEvent<'roleplay/author-generation-effects'>&{readonly data:AuthorGenerationEffectsSettledV1}
interface MaterialOrigin {
  readonly event:NativeRequestMaterialEventV1|SettledEffectsEvent
  readonly material:{readonly snapshot:{readonly key:string;readonly sha256:string};
    readonly plan:{readonly key:string;readonly sha256:string};readonly turn:number;readonly step:number}
  readonly auxiliary?:{readonly accepted:AcceptedEffectsEvent}
}
function fail(code:string):never {throw Error(code)}
const object=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value)
function freeze<T>(value:T):T {
  if(value&&typeof value==='object'){for(const child of Object.values(value))freeze(child);Object.freeze(value)}
  return value
}
interface MaterialReadBudgetV1 {
  bytes:number
  rows:Map<string,TavernBoundCoreMaterialRowV1>
  inputs:Map<string,{readonly sha256:string;readonly value:unknown;readonly bytes:number}>
  decodedInputs?:ReadonlyMap<string,{readonly sha256:string;readonly value:unknown;readonly bytes:number}>
  invocations:Map<number,ReturnType<typeof validateNativeOpeningInvocationV1>>
  openingInputs:Map<string,OpeningInputPairV1>
}
interface OpeningInputPairV1 {
  readonly seed:ReturnType<typeof validateProgramOpeningSeedV1>
  readonly input:ReturnType<typeof validateProgramOpeningInputV1>
}
const budgetV1=(shared?:MaterialReadBudgetV1):MaterialReadBudgetV1=>({bytes:0,rows:new Map(),inputs:new Map(),
  ...(shared?{decodedInputs:shared.inputs}:{}),invocations:shared?.invocations??new Map(),
  openingInputs:shared?.openingInputs??new Map()})
const projectionIdentities=new WeakMap<SessionMessageProjection,number>()
let nextProjectionIdentity=0
/** Purpose identity only: definition replacement cannot reuse an older
 * interpretation even when this cut has no model-visible projection yet. */
export function tavernMaterialProjectionIdentityV1(projections:readonly SessionMessageProjection[]):string {
  return projections.map(projection=>{
    let id=projectionIdentities.get(projection)
    if(id===undefined){id=++nextProjectionIdentity;projectionIdentities.set(projection,id)}
    return id
  }).join(',')
}
/** Exact canonical array digest at one actual Native cut. This retains the
 * existing SHA encoding; append creates a new cut rather than a hash chain. */
export function tavernMaterialNativePrefixSha256V1(
  deps:Pick<TavernMaterialHistoryDependenciesV1,'nativeCut'>,events:readonly SessionEvent[],cut=events.length):string {
  // Only the accepted Native owner can reuse its exact input canonical stream.
  // Detached/loaded views keep the original Native encoder, including undefined.
  return deps.nativeCut?.nativeInputPrefixSha256(cut)??sessionNativeInputPrefixSha256(events,cut)
    ??nativeInputSha256(cut===events.length?events:events.slice(0,cut))
}
type MaterialEvents=readonly SessionEvent[]|SessionHistoryCut<SessionEvent>
const materialEventArray=(events:MaterialEvents):readonly SessionEvent[]=>
  'materialize' in events?events.materialize():events
function verifyMaterials(deps:TavernMaterialHistoryDependenciesV1,events:MaterialEvents,
  projections:readonly SessionMessageProjection[],materials:readonly NativeRequestMaterialEventV1[]):void {
  if(deps.session&&deps.nativeCut?.source==='native') {
    verifyNativeSessionRequestMaterialHistoryV1({session:deps.session,endExclusive:events.length,projections,
      materials:materials.map(event=>({seq:Number(event.seq),expectedHeaderSha256:event.data.header.sha256}))})
    return
  }
  verifyNativeRequestMaterialHistoryV1({events:materialEventArray(events),projections,session:deps.session,
    materials:materials.map(materialEvent=>({materialEvent,expectedHeaderSha256:materialEvent.data.header.sha256}))})
}
const sameNative=(left:unknown,right:unknown)=>nativeInputSha256(left)===nativeInputSha256(right)
const positive=(value:unknown):value is number=>typeof value==='number'&&Number.isSafeInteger(value)&&value>0
const hash=(value:unknown):value is string=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value)
function exact(value:unknown,keys:readonly string[]):asserts value is Record<string,unknown> {
  if(!object(value)||Object.keys(value).length!==keys.length||keys.some(key=>!Object.hasOwn(value,key)))
    fail('INPUT_MATERIAL_HISTORY_OPENING_SCHEMA_INVALID')
}
function openingDataRef(value:unknown):asserts value is RoleplayOpeningMaterialDataRefV1 {
  exact(value,['key','sha256'])
  if(typeof value['key']!=='string'||!hash(value['sha256']))fail('INPUT_MATERIAL_HISTORY_OPENING_REF_INVALID')
}
function rememberReference(references:Map<string,string>,ref:{key:string;sha256:string}):void {
  const previous=references.get(ref.key)
  if(previous&&previous!==ref.sha256)fail('INPUT_MATERIAL_HISTORY_CORE_REF_CONFLICT')
  references.set(ref.key,ref.sha256)
}
function charge(budget:MaterialReadBudgetV1,value:unknown):number {
  const bytes=Buffer.byteLength(JSON.stringify(value),'utf8')
  budget.bytes+=bytes
  if(budget.bytes>67_108_864)fail('INPUT_MATERIAL_HISTORY_CORE_BUDGET')
  return bytes
}
function materialRowDigest(table:TavernMaterialHistoryDependenciesV1['table'],key:string,value:unknown):string {
  return publishedRecordSha256(value,table.versionOf?.(key,value))
}
function readOpeningInput(deps:Pick<TavernMaterialHistoryDependenciesV1,'table'>,
  ref:RoleplayOpeningMaterialDataRefV1,budget:MaterialReadBudgetV1):unknown {
  const raw=deps.table.get(ref.key)
  if(materialRowDigest(deps.table,ref.key,raw)!==ref.sha256)fail('INPUT_MATERIAL_HISTORY_OPENING_INPUT_CHANGED')
  const previous=budget.inputs.get(ref.key)
  if(previous) {
    if(previous.sha256!==ref.sha256)fail('INPUT_MATERIAL_HISTORY_CORE_REF_CONFLICT')
    return previous.value
  }
  if(budget.inputs.size>=8192)fail('INPUT_MATERIAL_HISTORY_CORE_BUDGET')
  const decoded=budget.decodedInputs?.get(ref.key)
  if(decoded) {
    if(decoded.sha256!==ref.sha256)fail('INPUT_MATERIAL_HISTORY_CORE_REF_CONFLICT')
    budget.bytes+=decoded.bytes
    if(budget.bytes>67_108_864)fail('INPUT_MATERIAL_HISTORY_CORE_BUDGET')
    budget.inputs.set(ref.key,decoded)
    return decoded.value
  }
  const value=freeze(cloneRoleplayTavernLoreDataV1(raw,16_777_216,{nodes:131072,depth:66}))
  const bytes=charge(budget,value)
  budget.inputs.set(ref.key,{sha256:ref.sha256,value,bytes})
  return value
}
function assertOpeningInputsCurrent(deps:Pick<TavernMaterialHistoryDependenciesV1,'table'>,
  budget:MaterialReadBudgetV1):void {
  // Timed producers define coreRefs as snapshot/plan refs. Preserve that
  // catalog, while separately guarding all exact immutable seed/input rows.
  for(const [key,ref] of budget.inputs)if(materialRowDigest(deps.table,key,deps.table.get(key))!==ref.sha256)
    fail('INPUT_MATERIAL_HISTORY_OPENING_INPUT_CHANGED')
}
function decodeOpeningInvocation(deps:TavernMaterialHistoryDependenciesV1,event:SessionEvent<'opening/invocation'>) {
  const compute=()=>validateNativeOpeningInvocationV1(event.data)
  return deps.inputState?.captureClosedHistoricalFacts(deps.sessionId,`tavern-opening-invocation:${event.seq}`,compute).data??compute()
}
function openingInvocation(deps:TavernMaterialHistoryDependenciesV1,row:RoleplayOpeningMaterialRecordV1,events:readonly SessionEvent[],
  event:NativeRequestMaterialEventV1,budget:MaterialReadBudgetV1) {
  exact(row.nativeOwner,['kind','identity','invocationRef'])
  exact(row.nativeOwner.invocationRef,['seq','sha256'])
  const ref=row.nativeOwner.invocationRef,seq=ref.seq,actual=events[seq]
  if(!Number.isSafeInteger(seq)||seq<0||seq>=event.seq||!hash(ref.sha256)
    ||actual?.type!=='opening/invocation'||Number(actual.seq)!==seq||nativeInputSha256(actual)!==ref.sha256)
    fail('INPUT_MATERIAL_HISTORY_OPENING_INVOCATION_UNPROVEN')
  let invocation=budget.invocations.get(seq)
  if(!invocation) {
    invocation=decodeOpeningInvocation(deps,actual)
    if(invocation.prefix.eventCount!==seq||tavernMaterialNativePrefixSha256V1(deps,events,seq)!==invocation.prefix.sha256)
      fail('INPUT_MATERIAL_HISTORY_OPENING_INVOCATION_PREFIX_CHANGED')
    // A historical cut may end before completion. The complete capture's
    // invocation catalog checks later ambiguity separately from this prefix.
    budget.invocations.set(seq,invocation)
  }
  if(row.nativeOwner.kind!=='programmatic-opening'||!sameNative(row.identity,invocation.identity)
    ||!sameNative(row.nativeOwner.identity,invocation.identity)||invocation.identity.sessionId!==row.sessionId
    ||invocation.expectedTurn!==row.turn||!sameNative(invocation.identity.intentRef,row.seedRef))
    fail('INPUT_MATERIAL_HISTORY_OPENING_IDENTITY_CHANGED')
  return {invocation,seq}
}
function openingPublicationPrefix(deps:TavernMaterialHistoryDependenciesV1,row:RoleplayOpeningMaterialRecordV1,events:readonly SessionEvent[],
  event:NativeRequestMaterialEventV1,budget:MaterialReadBudgetV1):void {
  const {seq}=openingInvocation(deps,row,events,event,budget),prefix=events.slice(seq+1,Number(event.seq)+1),
    starts=prefix.filter(value=>value.type==='turn/start'),
    stepStarts=prefix.filter(value=>value.type==='step/start'),stepEnds=prefix.filter(value=>value.type==='step/end')
  if(starts.length!==1||starts[0]!.data.turn!==row.turn||Object.keys(starts[0]!.data).length!==1
    ||prefix.some(value=>value.type==='turn/end'||value.type==='user/message'||value.type==='opening/invocation'
      ||value.type==='opening/generated-receipt'||value.type==='opening/closing-ack')
    ||row.step>256||stepStarts.length!==row.step||stepEnds.length!==row.step-1)
    fail('INPUT_MATERIAL_HISTORY_OPENING_STEP_UNPROVEN')
  for(let index=0;index<stepStarts.length;index++) {
    const start=stepStarts[index]!,end=stepEnds[index]
    if(start.data.turn!==row.turn||start.data.step!==index+1||start.seq<=starts[0]!.seq
      ||index>0&&start.seq<=stepEnds[index-1]!.seq
      ||end&&(end.data.turn!==row.turn||end.data.step!==index+1||end.seq<=start.seq))
      fail('INPUT_MATERIAL_HISTORY_OPENING_STEP_UNPROVEN')
  }
  let requestCount=0
  for(let stepIndex=0;stepIndex<stepStarts.length;stepIndex++) {
    const step=stepIndex+1,start=stepStarts[stepIndex]!,end=stepEnds[stepIndex],
      local=events.slice(Number(start.seq)+1,end?Number(end.seq):Number(event.seq)+1),
      attempts=local.filter(value=>value.type==='opening/request-attempt'),
      materials=local.filter(value=>value.type==='request/material')
    if(!attempts.length||attempts.length!==materials.length||!end&&materials.at(-1)!==event)
      fail('INPUT_MATERIAL_HISTORY_OPENING_ATTEMPT_UNPROVEN')
    let assemblySha256:string|undefined
    for(let index=0;index<attempts.length;index++) {
      if(++requestCount>256)fail('INPUT_MATERIAL_HISTORY_OPENING_ATTEMPT_LIMIT')
      const attemptEvent=attempts[index]!,
        attempt=validateNativeOpeningRequestAttemptV1(attemptEvent.data),material=materials[index]!
      if(attempt.turn!==row.turn||attempt.step!==step||attempt.attempt!==index+1
        ||!sameNative(attempt.invocationRef,row.nativeOwner.invocationRef)||attemptEvent.seq>=material.seq
        ||index>0&&attemptEvent.seq<=materials[index-1]!.seq
        ||material.data.turn!==row.turn||material.data.step!==step
        ||assemblySha256!==undefined&&attempt.assemblySha256!==assemblySha256)
        fail('INPUT_MATERIAL_HISTORY_OPENING_ATTEMPT_CHANGED')
      assemblySha256=attempt.assemblySha256
    }
  }
}
function verifyOpeningRows(deps:TavernMaterialHistoryDependenciesV1,
  event:NativeRequestMaterialEventV1,snapshot:RoleplayOpeningMaterialRecordV1,plan:RoleplayOpeningMaterialRecordV1,
  events:readonly SessionEvent[],budget:MaterialReadBudgetV1):void {
  for(const field of ['identity','seedRef','inputRef','nativeOwner'] as const) {
    if(!sameNative(snapshot[field],plan[field]))fail('INPUT_MATERIAL_HISTORY_OPENING_BINDING_CHANGED')
  }
  openingDataRef(snapshot.seedRef);openingDataRef(snapshot.inputRef)
  const keys=roleplayOpeningMaterialKeysV1(snapshot.sessionId,snapshot.seedRef,snapshot.turn,snapshot.step)
  if(event.data.snapshot.key!==keys.snapshot||event.data.plan.key!==keys.plan)
    fail('INPUT_MATERIAL_HISTORY_OPENING_KEY_CHANGED')
  const rawSeed=readOpeningInput(deps,snapshot.seedRef,budget),
    pairKey=JSON.stringify([snapshot.seedRef.key,snapshot.seedRef.sha256,snapshot.inputRef.key,snapshot.inputRef.sha256])
  let pair=budget.openingInputs.get(pairKey)
  if(!pair) {
    const seed=validateProgramOpeningSeedV1(rawSeed),
      input=validateProgramOpeningInputV1(readOpeningInput(deps,snapshot.inputRef,budget),seed)
    pair={seed,input};budget.openingInputs.set(pairKey,pair)
  }else {
    // Every publication still reads both exact references. Only their pure
    // parsing is shared within this budget, never Native/current checks.
    readOpeningInput(deps,snapshot.inputRef,budget)
  }
  const {seed,input}=pair
  if(seed.production!=='generated-opening'||seed.sessionId!==snapshot.sessionId
    ||snapshot.inputRef.key!==programOpeningInputKeyV1(seed.sessionId,seed.operationId)
    ||seed.operationId!==snapshot.identity.operationId||seed.requestedMessageId!==snapshot.identity.messageId
    ||seed.instructionSha256!==snapshot.identity.instructionSha256||input.instruction!==snapshot.identity.instruction
    ||!sameNative(input.seedRef,snapshot.seedRef))fail('INPUT_MATERIAL_HISTORY_OPENING_INPUT_IDENTITY_CHANGED')
  exact(plan.payload,['promptPlan','nativeTransform','nativeTransformSha256'])
  if(!object(plan.payload.promptPlan)||!object(plan.payload.nativeTransform)
    ||nativeInputSha256(plan.payload.nativeTransform)!==plan.payload.nativeTransformSha256)
    fail('INPUT_MATERIAL_HISTORY_OPENING_TRANSFORM_CHANGED')
  openingPublicationPrefix(deps,snapshot,events,event,budget)
}
function readPublication(deps:TavernMaterialHistoryDependenciesV1,
  origin:MaterialOrigin,ownerSessionId:string,references:Map<string,string>,budget:MaterialReadBudgetV1,
  events:MaterialEvents) {
  const {event,material,auxiliary}=origin,
    opening=material.snapshot.key.startsWith(`${ownerSessionId}__program-opening-material-`),
    author=material.snapshot.key.startsWith(`${ownerSessionId}__author-generation-`),
    prefix=opening?`${ownerSessionId}__program-opening-material-`
      :author?`${ownerSessionId}__author-generation-`:`${ownerSessionId}__tavern-prompt-v1-`
  const read=(ref:{key:string;sha256:string},kind:'snapshot'|'plan')=>{
    if(!ref.key.startsWith(prefix))fail('INPUT_MATERIAL_HISTORY_CORE_OWNER_UNPROVEN')
    const raw=deps.table.get(ref.key)
    if(materialRowDigest(deps.table,ref.key,raw)!==ref.sha256)fail('INPUT_MATERIAL_HISTORY_CORE_ROW_CHANGED')
    // Native binds this published derived record by its full digest. Source
    // budgets belong to its producer, not to the repeated explanatory layout.
    const priorRow=budget.rows.get(ref.key),row=priorRow??raw
    if(!object(row)||row.schemaVersion!==1||row.authority!=='consumer-data-only'||row.sessionId!==ownerSessionId
      ||row.kind!==kind||!author&&(row.turn!==material.turn||row.step!==material.step)
      ||!object(row.payload))
      fail('INPUT_MATERIAL_HISTORY_CORE_SCHEMA_INVALID')
    if(opening) {
      exact(row,['schemaVersion','encoding','authority','sessionId','identity','seedRef',
        'inputRef','nativeOwner','turn','step','kind','payload'])
      if(row.encoding!=='core-program-opening-material-record-v1'||!positive(row.turn)||!positive(row.step)
        ||!object(row.identity)||!object(row.nativeOwner)||!object(row.seedRef)||!object(row.inputRef))
        fail('INPUT_MATERIAL_HISTORY_OPENING_SCHEMA_INVALID')
    }else if(author) {
      // Auxiliary material is frozen before its actual no-user child exists.
      // Native V3 binds the root owner and operation at request acceptance.
      const identity=auxiliary?.accepted.data.identity??(event.type==='request/material'&&event.data.schemaVersion===3
        ?event.data.owner:undefined)
      if(row.encoding!=='core-author-generation-material-record-v1'||row.branchId!==ownerSessionId
        ||identity?.kind!=='author-generation'||identity.rootSessionId!==ownerSessionId
        ||row.operationId!==identity.operationId)
        fail('INPUT_MATERIAL_HISTORY_CORE_OWNER_UNPROVEN')
    }else if(row.encoding!=='core-input-material-record-v1'||row.branchId!==ownerSessionId
      ||!object(row.currency)||row.currency.schemaVersion!==2)fail('INPUT_MATERIAL_HISTORY_CORE_SCHEMA_INVALID')
    rememberReference(references,ref)
    const result=row as unknown as TavernBoundCoreMaterialRowV1
    if(!priorRow)budget.rows.set(ref.key,result)
    return result
  }
  const snapshot=read(material.snapshot,'snapshot'),plan=read(material.plan,'plan')
  if(opening){
    if(event.type!=='request/material')fail('INPUT_MATERIAL_HISTORY_CORE_OWNER_UNPROVEN')
    verifyOpeningRows(deps,event,snapshot as RoleplayOpeningMaterialRecordV1,
      plan as RoleplayOpeningMaterialRecordV1,materialEventArray(events),budget)
  }
  else for(const field of author?['operationId']:['currency','preparation','originalInputRefs']) {
    if(recordSha256(snapshot[field])!==recordSha256(plan[field]))fail('INPUT_MATERIAL_HISTORY_CORE_BINDING_CHANGED')
  }
  return {...origin,snapshot,plan}
}
const coreOwner=(key:string)=>/^([a-zA-Z0-9_-]{1,128})__(?:tavern-prompt-v1-|program-opening-material-|author-generation-)/.exec(key)?.[1]
const ownsCoreKey=(key:string,sid:string)=>key.startsWith(`${sid}__tavern-prompt-v1-`)
  ||key.startsWith(`${sid}__program-opening-material-`)
  ||key.startsWith(`${sid}__author-generation-`)
interface MaterialEventIndex {
  length:number
  openings:SessionEvent<'opening/invocation'>[]
  publications:MaterialOrigin[]
  maintenanceBooks:NativeRequestMaterialEventV1[]
  accepted:Map<number,{readonly event:AcceptedEffectsEvent;readonly sha256:string}>
}
const materialEventIndexes=new WeakMap<object,MaterialEventIndex>()
function indexMaterials(cut:SessionHistoryCut<SessionEvent>|undefined,events:MaterialEvents) {
  const native=cut?.source==='native'
  let index=native?materialEventIndexes.get(cut.owner):undefined
  if(!index){index={length:0,openings:[],publications:[],maintenanceBooks:[],accepted:new Map()}
    if(native)materialEventIndexes.set(cut.owner,index)}
  const append=(event:SessionEvent)=>{
    if(event.type==='request/material'){
      index!.publications.push({event,material:event.data})
      // The maintenance layout emits one anchored document. Retain a pointer
      // to its Native publication, never a second copy of the rendered text.
      if(event.data.placements[0]?.contributionRef===MAINTENANCE_WORLDBOOK)index!.maintenanceBooks.push(event)
    }else if(event.type==='opening/invocation')index!.openings.push(event)
    else if(event.type==='roleplay/author-generation-effects'){
      assertAuthorGenerationEffects(event.data)
      if(event.data.kind==='accepted')index!.accepted.set(Number(event.seq),{
        event:event as AcceptedEffectsEvent,sha256:nativeInputSha256(event)})
      else if(event.data.kind==='settled'){
        const accepted=index!.accepted.get(event.data.acceptedRef.seq)
        if(!accepted||accepted.event.seq>=event.seq||accepted.sha256!==event.data.acceptedRef.sha256
          ||accepted.event.data.rootSessionId!==event.data.rootSessionId)
          fail('INPUT_MATERIAL_HISTORY_AUXILIARY_ACCEPTANCE_CHANGED')
        if(accepted.event.data.effects==='readonly')return
        const data=accepted.event.data
        index!.publications.push({event:event as SettledEffectsEvent,
          material:{snapshot:data.snapshotRef,plan:data.planRef,turn:data.checkpoint.turn,step:data.checkpoint.step},
          auxiliary:{accepted:accepted.event}})
      }
    }
  }
  if(native){
    if(index.length<cut.length){cut.forEachRange(index.length,cut.length,append);index.length=cut.length}
  }else {
    for(const event of materialEventArray(events))append(event)
    index.length=events.length
  }
  return index
}
function prefixLength<E>(rows:readonly E[],seq:(row:E)=>number,length:number) {
  let start=0,end=rows.length
  while(start<end){const middle=(start+end)>>>1;if(seq(rows[middle]!)<length)start=middle+1;else end=middle}
  return start
}
export function latestMaintenanceWorldbook(history:SessionHistoryCut<SessionEvent>|undefined) {
  if(!history||history.source!=='native')return
  const books=indexMaterials(history,history).maintenanceBooks
  return books[prefixLength(books,row=>row.seq,history.length)-1]?.data
}
export function previousMaintenanceWorldbookTarget(history:SessionHistoryCut<SessionEvent>|undefined,text:string) {
  const last=latestMaintenanceWorldbook(history)
  if(!last||!sameMaintenanceBookPlacement(last.delta.insertions[0]!.renderedText,text))return
  return last.base.messages[last.placements[0]!.baseIndex-1]
}
function materialEvents(deps:Pick<TavernMaterialHistoryDependenciesV1,'nativeCut'>,events:MaterialEvents) {
  const index=indexMaterials(deps.nativeCut,events)
  function prefix<E>(rows:readonly E[],seq:(row:E)=>number):readonly E[] {
    const start=prefixLength(rows,seq,events.length)
    return start===rows.length?rows:rows.slice(0,start)
  }
  return {openings:prefix(index.openings,row=>row.seq),
    publications:prefix(index.publications,row=>row.event.seq)}
}
type MaterialPublication=ReturnType<typeof readPublication>
export type TavernRegistryMaterialPublicationV1=MaterialOrigin&{
  readonly snapshot:Pick<TavernBoundCoreMaterialRowV1,'sessionId'|'payload'>
  readonly plan:Pick<TavernBoundCoreMaterialRowV1,'payload'>
}
interface MaterialCatalogRows {
  readonly publications:readonly TavernRegistryMaterialPublicationV1[]
  fullPublications?:WeakRef<readonly MaterialPublication[]>
}
interface MaterialPublicationView<P extends TavernRegistryMaterialPublicationV1> {
  readonly kind:'full'|'registry'
  project(publication:MaterialPublication):P
  fromFacts(deps:TavernMaterialHistoryDependenciesV1,publication:TavernRegistryMaterialPublicationV1):P
  rows(catalog:MaterialCatalogRows,deps:TavernMaterialHistoryDependenciesV1):readonly P[]
}
const fullMaterialView:MaterialPublicationView<MaterialPublication>={kind:'full',project:publication=>publication,
  fromFacts:fullMaterialPublication,
  rows(catalog,deps) {
    const cached=catalog.fullPublications?.deref()
    if(cached?.length===catalog.publications.length&&cached.every(fullSnapshotCurrent))return cached
    const rows=Object.freeze(catalog.publications.map(publication=>fullMaterialPublication(deps,publication)))
    catalog.fullPublications=new WeakRef(rows)
    return rows
  }}
const registryMaterialView:MaterialPublicationView<TavernRegistryMaterialPublicationV1>={kind:'registry',
  rows:catalog=>catalog.publications,
  fromFacts:(_deps,publication)=>publication,
  project({event,material,auxiliary,snapshot,plan}) {
    const promptPlan=plan.payload.promptPlan
    return Object.freeze({event,material,...auxiliary?{auxiliary}:{},
      snapshot:Object.freeze({sessionId:snapshot.sessionId,payload:Object.freeze({injections:snapshot.payload.injections})}),
      plan:Object.freeze({payload:Object.freeze({promptPlan:Object.freeze({
        injectionTransactionSha256:(promptPlan as Readonly<Record<string,unknown>>|undefined)?.injectionTransactionSha256,
      })})}),
    })
  }}

const fullMaterialSources=new WeakMap<TavernRegistryMaterialPublicationV1,WeakRef<MaterialPublication>>()
const fullSnapshotReads=new WeakMap<TavernRegistryMaterialPublicationV1,{
  current():boolean;assertCurrent():void
}>()
const fullSnapshotCurrent=(publication:TavernRegistryMaterialPublicationV1)=>fullSnapshotReads.get(publication)?.current()!==false
function restorePublication(deps:TavernMaterialHistoryDependenciesV1,publication:MaterialPublication):MaterialPublication {
  const {snapshot,material}=publication,key=material.snapshot.key,ref=roleplayStorySnapshotBodyRefV1(key,snapshot)
  if(!ref)return publication
  const restore=()=>restoreRoleplayStorySnapshotV1(deps.table,key,snapshot)
  let restored:TavernBoundCoreMaterialRowV1|undefined
  const read=deps.inputState?.captureClosedHistoricalFacts(deps.sessionId,
    `tavern-material-full:${ref.key}:${ref.sha256}`,()=>{
      restored=restore()
      // The dependency owns currentness. The full consumer owns the bytes.
      return null
    }),full=Object.freeze({...publication,snapshot:restored??restore()})
  if(read)fullSnapshotReads.set(full,read)
  else {
    const assertCurrent=()=>{readRoleplayStorySnapshotBodyV1(deps.table,ref.key,
      roleplayMaterialPreparationJournalOwnerV1(snapshot),ref.sha256)}
    fullSnapshotReads.set(full,{assertCurrent,current(){try{assertCurrent();return true}catch{return false}}})
  }
  return full
}
function fullMaterialPublication(deps:TavernMaterialHistoryDependenciesV1,publication:TavernRegistryMaterialPublicationV1) {
  let source=fullMaterialSources.get(publication)?.deref()
  if(source&&!fullSnapshotCurrent(source))source=undefined
  if(!source) {
    // The checked publication owns these addresses even after its weak rows expire.
    const {event,material,auxiliary}=publication,
      snapshot=deps.table.get(material.snapshot.key) as TavernBoundCoreMaterialRowV1|undefined,
      plan=deps.table.get(material.plan.key) as TavernBoundCoreMaterialRowV1|undefined
    if(!snapshot||!plan)fail('INPUT_MATERIAL_HISTORY_CORE_ROW_CHANGED')
    source=Object.freeze({event,material,...auxiliary?{auxiliary}:{},snapshot,plan})
  }else if(!source.snapshot.snapshotBody)return source
  const full=restorePublication(deps,source)
  fullMaterialSources.set(publication,new WeakRef(full))
  return full
}

function openingInvocationSeq({snapshot}:MaterialPublication):number|undefined {
  if(snapshot.encoding==='core-program-opening-material-record-v1')
    return (snapshot as RoleplayOpeningMaterialRecordV1).nativeOwner.invocationRef.seq
}

interface CapturedPublication<P extends TavernRegistryMaterialPublicationV1> {
  readonly publication:P
  readonly openingSeq:number|undefined
}
interface PublicationFacts extends CapturedPublication<TavernRegistryMaterialPublicationV1> {
  readonly references:readonly (readonly [string,string])[]
  readonly inputs:readonly {readonly key:string;readonly value:unknown;readonly sha256:string;readonly bytes:number}[]
}
function capturePublication<P extends TavernRegistryMaterialPublicationV1>(
  deps:TavernMaterialHistoryDependenciesV1,origin:MaterialOrigin,owner:string,
  references:Map<string,string>,budget:MaterialReadBudgetV1,events:MaterialEvents,
  projections:readonly SessionMessageProjection[],reads:RoleplayInputStateRead<PublicationFacts>[],
  view:MaterialPublicationView<P>):CapturedPublication<P> {
  const {event}=origin
  if(!deps.inputState){
    const full=readPublication(deps,origin,owner,references,budget,events)
    if(view.kind==='registry')budget.rows.clear()
    return {publication:view.project(view.kind==='full'?restorePublication(deps,full):full),openingSeq:openingInvocationSeq(full)}
  }
  const read=deps.inputState.captureClosedHistoricalFacts(deps.sessionId,
    `tavern-material-publication:${tavernMaterialProjectionIdentityV1(projections)}:${owner}:${event.seq}`,()=>{
      if(event.type==='request/material')verifyMaterials(deps,events,projections,[event])
      const local=budgetV1(budget),refs=new Map<string,string>(),
        full=Object.freeze(readPublication(deps,origin,owner,refs,local,events)),publication=registryMaterialView.project(full)
      fullMaterialSources.set(publication,new WeakRef(full))
      return Object.freeze({publication,openingSeq:openingInvocationSeq(full),references:Object.freeze([...refs]),
        inputs:Object.freeze([...local.inputs].map(([key,input])=>Object.freeze({key,...input})))})
    })
  reads.push(read)
  const facts=read.data
  for(const [key,sha256] of facts.references)rememberReference(references,{key,sha256})
  for(const input of facts.inputs){
    const previous=budget.inputs.get(input.key)
    if(previous&&previous.sha256!==input.sha256)fail('INPUT_MATERIAL_HISTORY_CORE_REF_CONFLICT')
    if(!previous){
      budget.inputs.set(input.key,{sha256:input.sha256,value:input.value,bytes:input.bytes});budget.bytes+=input.bytes
    }
  }
  if(budget.bytes>67_108_864)fail('INPUT_MATERIAL_HISTORY_CORE_BUDGET')
  return {publication:view.fromFacts(deps,facts.publication),openingSeq:facts.openingSeq}
}
/** One exact published request, selected by its actual Native event. A Story
 * maintenance consumer does not need a catalog of every historical request. */
export function captureRoleplayTavernMaterialPublicationV1(deps:TavernMaterialHistoryDependenciesV1,
  ref:TavernSourceMaterialPublicationV1) {
  deps.assertOwnerCurrent()
  const nativeCut=deps.nativeCut??(deps.session?deps.inputState?.nativeHistory?.cut?.<SessionEvent>(deps.session):undefined)
  if(nativeCut)deps={...deps,nativeCut}
  const events=deps.events(),event=events[ref.nativeSeq]
  if(ref.ownerSessionId!==deps.sessionId)fail('INPUT_MATERIAL_HISTORY_CORE_REF_CONFLICT')
  const origin=publicationFromReference(ref,event,events)
  if(!origin) {
    fail('INPUT_MATERIAL_HISTORY_CORE_REF_CONFLICT')
  }
  const reads:RoleplayInputStateRead<PublicationFacts>[]=[],references=new Map<string,string>()
  const {publication}=capturePublication(deps,origin,ref.ownerSessionId,references,budgetV1(),events,
    [...deps.projections()],reads,fullMaterialView)
  deps.assertOwnerCurrent()
  return publication
}
/** Consume only rendered contributions from this exact publication. Original
 * author partitions can include deliberately suppressed legacy lore; selected
 * messages and their history projections are not author-contribution inputs. */
export function collectRoleplayTavernPublishedAuthorMaterialV1(
  publication:ReturnType<typeof captureRoleplayTavernMaterialPublicationV1>,deps:TavernMaterialHistoryDependenciesV1) {
  if(isTavernHistoryTextOnlyMaterialV1(publication)) {
    const inherited=publication.snapshot.payload.authorMaterial as TavernSourceMaterialPublicationV1|undefined
    if(!inherited||inherited.nativeSeq>=publication.event.seq)fail('SCHEMA_MAINTENANCE_AUTHOR_MATERIAL_UNAVAILABLE')
    publication=captureRoleplayTavernMaterialPublicationV1(deps,inherited)
    if(isTavernHistoryTextOnlyMaterialV1(publication))fail('SCHEMA_MAINTENANCE_AUTHOR_MATERIAL_UNAVAILABLE')
  }
  const transform=publication.plan.payload.nativeTransform as Pick<NativeRequestMaterialTransformV1,
    'sections'|'insertions'|'anchoredInsertions'>|undefined,
    prompt=publication.plan.payload.promptPlan as MaintenanceWorldbookSelection&{finalLore?:readonly TavernNativeFinalLoreTextV1[];
      community?:CommunityExecutionRecord;cardProse?:TavernPublishedAuthorProseV1}|undefined,
    audit=publication.snapshot.payload.injectionAudit as {consumers?:readonly {
      consumer:'scan'|'chat';results:readonly {registrationSha256:string;accepted:boolean}[]
    }[]}|undefined
  if(!transform?.sections||!prompt?.finalLore)fail('SCHEMA_MAINTENANCE_MATERIAL_UNSUPPORTED')
  const sections=new Set(['roleplay:cards','roleplay:rules','roleplay:examples','roleplay:community-preset']),
    authorGroups=transform.sections.filter(section=>sections.has(section.name))
      .map(section=>({id:section.name,text:section.replacementText})),
    authoredRefs=new Map<string,string|null>(),loreMarkers=new Set(['worldInfoBefore','worldInfoAfter'])
  // The producer's prompt catalog omits chatHistory and generated Advice or
  // history wrappers. An arbitrary community-* insertion is not enough.
  for(const row of prompt.community?.prompts??[]) {
    // Import identifies these two marker names exactly; their pure lore is
    // already supplied by finalLore. Card/example markers remain authored DATA.
    if(row.role!=='system'&&!loreMarkers.has(row.identifier)){
      authoredRefs.set('community-'+row.identifier,row.fixedSlot?row.sha256:null)
    }
  }
  for(const cut of audit?.consumers??[])if(cut.consumer==='chat') {
    for(const row of cut.results)if(row.accepted)authoredRefs.set('inject-'+row.registrationSha256,null)
  }
  const literalPrompts:number[]=[]
  for(const row of [...transform.insertions,...(transform.anchoredInsertions??[])]) {
    const original=authoredRefs.get(row.contributionRef)
    if(original===undefined)continue
    // A merged insertion can still match its Native source digest. Require
    // the single unconditioned prompt's own rendering as well.
    if(original===row.renderedSha256&&row.sourceSha256===row.renderedSha256){
      literalPrompts.push(authorGroups.length)
    }
    authorGroups.push({id:row.contributionRef,text:row.renderedText})
  }
  const author={authorGroups,cardProse:prompt.cardProse,finalLore:prompt.finalLore,
    ...literalPrompts.length?{literalPrompts}:{},
    ...prompt.recurringLore?{recurringLore:prompt.recurringLore}:{},
    ...prompt.recurringKeywordStart!==undefined?{recurringKeywordStart:prompt.recurringKeywordStart}:{},
    ...prompt.recurringCommunity?{recurringCommunity:true as const}:{}},
    evaluation=publication.snapshot.payload.tavernEvaluationInput as
      Pick<import('./tavern-lore-evaluator-types.mjs').TavernLoreEvaluatorInputV1,'snapshot'>|undefined
  if(evaluation?.snapshot.mvuAnalysis?.channel!=='narrative')return author
  const source=publication.snapshot.payload.source as {sourceSha256:string}|undefined,
    edits=publication.snapshot.payload.edits as {dataSha256:string}|undefined,
    original=publication.snapshot.payload.originalAuthor as {dataSha256:string}|undefined,
    analysis=publication.snapshot.payload.mvuAnalysisBasis as {communityFingerprint:string|null}|undefined
  if(!source||!edits||!original||!analysis)fail('MVU_ANALYSIS_MATERIAL_UNAVAILABLE')
  return {...author,analysisSource:{sourceSha256:source.sourceSha256,editsSha256:edits.dataSha256,
    lorePlanSha256:evaluation.snapshot.compilerPlanSha256,originalAuthorSha256:original.dataSha256,
    communityFingerprint:analysis.communityFingerprint}}
}

/** Native-only text projections belong to the common publication history, but
 * they did not execute author programs, evaluate lore or advance its timing. */
export function isTavernHistoryTextOnlyMaterialV1(publication:ReturnType<typeof readPublication>):boolean {
  return publication.snapshot.payload.encoding==='native-settled-story-text-capture-v1'
}
type PublishedLorePlan={
  readonly finalLore:readonly TavernNativeFinalLoreTextV1[]
  readonly tavernEvaluationPlan?:TavernLoreEvaluationPlanV1
}
type RecurringLore=(row:TavernNativeFinalLoreTextV1,
  source:Pick<TavernLoreEntryPlanV1,'ordinal'|'rawEntrySha256'>,largeSlot?:number)=>boolean

/** Compare at most two distinct Story turns. One unchanged transition
 * can follow a refused numerical edit of a live template. */
function recentStoryLore(sequence:TavernMaterialPublicationSequenceV1,sessionId?:string,turn?:number) {
  const plans:{plan:PublishedLorePlan;sections?:NativeRequestMaterialTransformV1['sections']}[]=[]
  for(let i=sequence.length-1;plans.length<2;i--){
    // Only exhausting the cut without an earlier Story permits a parent seed.
    // An opening or a missing plan is a boundary even when no plan was read.
    if(i<0)return plans
    const row=sequence.at(i)!
    // Source effects from generateRaw share the journal, not the Story sequence.
    if(row.auxiliary||isTavernHistoryTextOnlyMaterialV1(row))continue
    if(row.snapshot.encoding!=='core-input-material-record-v1')break
    // Local entry IDs are owner-specific. An inherited catalog is already
    // limited to the selected Native prefix. Each plan there resolves its own
    // IDs by source ordinal and original digest before comparing outputs.
    if(sessionId!==undefined&&row.snapshot.sessionId!==sessionId)break
    if(row.snapshot.turn===turn)continue
    const plan=row.plan.payload.promptPlan as PublishedLorePlan|undefined
    if(!plan?.finalLore?.length)return
    const transform=row.plan.payload.nativeTransform as Pick<NativeRequestMaterialTransformV1,'sections'>|undefined
    plans.push({plan,sections:transform?.sections})
    turn=row.snapshot.turn
  }
  if(plans.length)return plans
}

export function recentPublishedLoreV1(sequence:TavernMaterialPublicationSequenceV1,sessionId:string,turn:number,
  inherited?:TavernMaterialPublicationSequenceV1) {
  const own=recentStoryLore(sequence,sessionId,turn)
  if(!own)return
  const plans=own.length?own:inherited&&recentStoryLore(inherited)
  if(!plans?.length||(!own.length&&plans.length!==2))return
  // A newly activated item can shift every following position. Resolve
  // output by its published ID, never by the current final lore index.
  const history=plans.map(({plan})=>{
    const outputs=new Map<string,string>(),large:string[]=[]
    for(const row of plan.finalLore){
      outputs.set(row.entryId,row.outputSha256)
      if(row.text.length>=MAINTENANCE_BOOK_MIN_CHARS)large.push(row.entryId)
    }
    return {outputs,large,decisions:plan.tavernEvaluationPlan?.decisions}
  })
  const sameLargeCount=(count:number)=>history.every(prior=>prior.large.length===count)
  const matches:RecurringLore=(row,source,largeSlot)=>{
    for(const prior of history){
      let id=row.entryId
      if(!own.length){
        // A fork rebuilds IDs. The inherited plan's decision connects the
        // same source ordinal and original bytes to its own rendered output.
        const decision=prior.decisions?.[source.ordinal]
        if(!decision||decision.rawEntrySha256!==source.rawEntrySha256)return false
        id=decision.entryId
      }
      if(largeSlot!==undefined&&prior.large[largeSlot]!==id)return false
      if(prior.outputs.get(id)!==row.outputSha256)return false
    }
    return true
  }
  // A system marker can embed lore together with macros and separators.
  // Compare that entire delivered section, never just its matching ranges.
  const sameCommunity=(text:string)=>{
    return plans.every(({sections})=>sections?.find(row=>row.name==='roleplay:community-preset')?.replacementText===text)
  }
  return {matches,sameCommunity,sameLargeCount}
}

function assertOpeningCatalog(deps:TavernMaterialHistoryDependenciesV1,
  openings:readonly number[],index:ReturnType<typeof materialEvents>):void {
  if(!openings.length)return
  const invocations=new Map<number,ReturnType<typeof validateNativeOpeningInvocationV1>>(),
    operations=new Map<string,number>(),messages=new Map<string,number>()
  for(const event of index.openings){
    const invocation=decodeOpeningInvocation(deps,event)
    invocations.set(Number(event.seq),invocation)
    const {operationId,messageId}=invocation.identity
    operations.set(operationId,(operations.get(operationId)??0)+1)
    messages.set(messageId,(messages.get(messageId)??0)+1)
  }
  // A later invocation may make an old publication ambiguous. That is a new
  // catalog fact, so a cached old publication never silences this comparison.
  for(const seq of openings){
    const invocation=invocations.get(seq)
    if(!invocation||operations.get(invocation.identity.operationId)!==1||messages.get(invocation.identity.messageId)!==1)
      fail('INPUT_MATERIAL_HISTORY_OPENING_INVOCATION_AMBIGUOUS')
  }
}
function assertPrefixCurrent(deps:TavernMaterialHistoryDependenciesV1,events:readonly SessionEvent[],sha256:string,
  code:string):void {
  if(deps.inputState&&deps.session){
    // The actual Session owns this immutable contiguous prefix. Its current
    // surface getter keeps used projection definitions live across reuse.
    deps.session.surface.contentGeneration
    if(Number(deps.session.seq)<events.length||events.length>0
      &&deps.session.eventAt((events.length-1) as SessionSeq)!==events.at(-1))fail(code)
    return
  }
  const current=deps.events()
  if(current.length<events.length||nativeInputSha256(current.slice(0,events.length))!==sha256)fail(code)
}
export interface TavernMaterialPublicationSequenceV1<P extends TavernRegistryMaterialPublicationV1=MaterialPublication> {
  readonly owner:object
  readonly length:number
  at(index:number):P|undefined
  range(start?:number,end?:number):IterableIterator<P>
  current():boolean
  assertCurrent():void
}
function publicationSequence<P extends TavernRegistryMaterialPublicationV1>(
  owner:object,rows:readonly P[],length:number,assertCurrent:()=>void):TavernMaterialPublicationSequenceV1<P> {
  return Object.freeze({owner,length,
    at(index:number){return Number.isSafeInteger(index)&&index>=0&&index<length?rows[index]:undefined},
    *range(start=0,end=length){
      if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<start||end>length)
        throw RangeError('Material publication range is outside this cut')
      for(let index=start;index<end;index++)yield rows[index]!
    },
    current(){try{assertCurrent();return true}catch{return false}},assertCurrent})
}
interface NativeMaterialCatalog extends MaterialCatalogRows {
  readonly owner:object
  readonly purpose:string
  readonly publications:TavernRegistryMaterialPublicationV1[]
  readonly references:Map<string,string>
  readonly referenceRows:{key:string;sha256:string}[]
  readonly referenceDigest:Hash
  readonly budget:MaterialReadBudgetV1
  readonly operations:Map<string,number>
  readonly messages:Map<string,number>
  readonly publishedOperations:Set<string>
  readonly publishedMessages:Set<string>
  publicationsRead:number
  openings:number
  nativeLength:number
  read?:RoleplayInputStateRead<unknown>
}
const nativeMaterialCatalogs=new WeakMap<object,WeakMap<object,WeakMap<object,Map<string,NativeMaterialCatalog>>>>()
let nextMaterialCatalog=0
function captureNativeMaterialHistory<P extends TavernRegistryMaterialPublicationV1>(
  deps:TavernMaterialHistoryDependenciesV1,completePrefix:boolean,cut:SessionHistoryCut<SessionEvent>,
  projections:readonly SessionMessageProjection[],view:MaterialPublicationView<P>) {
  const inputState=deps.inputState!,projectionIdentity=tavernMaterialProjectionIdentityV1(projections)
  let inputs=nativeMaterialCatalogs.get(cut.owner)
  if(!inputs){inputs=new WeakMap();nativeMaterialCatalogs.set(cut.owner,inputs)}
  let tables=inputs.get(inputState)
  if(!tables){tables=new WeakMap();inputs.set(inputState,tables)}
  let scopes=tables.get(deps.table)
  if(!scopes){scopes=new Map();tables.set(deps.table,scopes)}
  const key=`${deps.sessionId}:${completePrefix?'all':'own'}:${projectionIdentity}`
  let catalog=scopes.get(key)
  // The checked compact catalog is the sole owner for both views. A Registry
  // handle never shares the full consumer's array or keeps its rows live.
  if(!catalog||catalog.nativeLength>cut.length||!catalog.read?.current()){
    catalog={owner:Object.freeze({}),purpose:`tavern-material-catalog:${++nextMaterialCatalog}`,
      publications:[],references:new Map(),referenceRows:[],referenceDigest:createHash('sha256').update('['),
      budget:budgetV1(),operations:new Map(),messages:new Map(),
      publishedOperations:new Set(),publishedMessages:new Set(),publicationsRead:0,openings:0,nativeLength:0}
    scopes.set(key,catalog)
  }
  const actual=catalog,index=materialEvents(deps,cut),previous=actual.read,
    changed=!previous||index.publications.length!==actual.publicationsRead||index.openings.length!==actual.openings
  if(changed)try{
    actual.read=inputState.captureClosedHistoricalFacts(deps.sessionId,
      `${actual.purpose}:${index.publications.length}:${index.openings.length}`,()=>{
        // This dependency retains the exact previously consumed Domain rows.
        // Native appends add only their new publication facts to the closure.
        previous?.assertCurrent()
        let hasOpeningPublication=actual.publishedOperations.size>0
        for(let position=actual.publicationsRead;!hasOpeningPublication&&position<index.publications.length;position++){
          const origin=index.publications[position]!,owner=coreOwner(origin.material.snapshot.key)
          hasOpeningPublication=!!owner&&(completePrefix||owner===deps.sessionId)
            &&origin.material.snapshot.key.startsWith(`${owner}__program-opening-material-`)
        }
        // Unreferenced opening events did not belong to the old catalog's
        // grammar. Interpret them only once an actual opening publication uses it.
        const openingStart=actual.publishedOperations.size?actual.openings:0
        for(let position=openingStart;hasOpeningPublication&&position<index.openings.length;position++){
          const invocation=decodeOpeningInvocation(deps,index.openings[position]!),{operationId,messageId}=invocation.identity,
            operationCount=(actual.operations.get(operationId)??0)+1,messageCount=(actual.messages.get(messageId)??0)+1
          actual.operations.set(operationId,operationCount);actual.messages.set(messageId,messageCount)
          if(operationCount!==1&&actual.publishedOperations.has(operationId)
            ||messageCount!==1&&actual.publishedMessages.has(messageId))
            fail('INPUT_MATERIAL_HISTORY_OPENING_INVOCATION_AMBIGUOUS')
        }
        for(let position=actual.publicationsRead;position<index.publications.length;position++){
          const origin=index.publications[position]!,
            owner=completePrefix?coreOwner(origin.material.snapshot.key):deps.sessionId,
            planOwner=completePrefix?coreOwner(origin.material.plan.key):deps.sessionId,
            ownsSnapshot=completePrefix?!!owner:ownsCoreKey(origin.material.snapshot.key,deps.sessionId),
            ownsPlan=completePrefix?!!planOwner:ownsCoreKey(origin.material.plan.key,deps.sessionId)
          if(ownsSnapshot!==ownsPlan||owner!==planOwner)fail('INPUT_MATERIAL_HISTORY_CORE_OWNER_UNPROVEN')
          if(!ownsPlan)continue
          if(actual.publications.length>=4096)fail('INPUT_MATERIAL_HISTORY_LIMIT')
          const references=new Map<string,string>(),reads:RoleplayInputStateRead<PublicationFacts>[]=[],
            {publication,openingSeq}=capturePublication(deps,origin,owner!,references,actual.budget,cut,projections,reads,
              registryMaterialView)
          for(const [refKey,sha256] of references){
            if(!actual.references.has(refKey)){
              const ref={key:refKey,sha256}
              if(actual.referenceRows.length)actual.referenceDigest.update(',')
              actual.referenceDigest.update(stableJson(ref)!, 'utf8');actual.referenceRows.push(ref)
            }
            rememberReference(actual.references,{key:refKey,sha256})
          }
          if(openingSeq!==undefined){
            const invocation=actual.budget.invocations.get(openingSeq)
              ??decodeOpeningInvocation(deps,cut.at(openingSeq)! as SessionEvent<'opening/invocation'>),
              {operationId,messageId}=invocation.identity
            if(actual.operations.get(operationId)!==1||actual.messages.get(messageId)!==1)
              fail('INPUT_MATERIAL_HISTORY_OPENING_INVOCATION_AMBIGUOUS')
            actual.publishedOperations.add(operationId);actual.publishedMessages.add(messageId)
          }
          actual.publications.push(publication)
        }
        return null
      })
    actual.publicationsRead=index.publications.length;actual.openings=index.openings.length
  }catch(error){scopes.delete(key);throw error}
  actual.nativeLength=cut.length
  const read=actual.read!
  read.assertCurrent()
  const rows=view.rows(actual,deps),length=rows.length,referenceCount=actual.referenceRows.length,
    prefixSha256=cut.nativeInputPrefixSha256()??nativeInputSha256(cut.materialize()),
    assertCurrent=()=>{
      deps.assertOwnerCurrent()
      const current=deps.inputState!.nativeHistory?.cut?.<SessionEvent>(deps.session!),definitions=deps.projections()
      if(current&&(current.owner!==cut.owner||current.length<cut.length)
        ||!current&&(Number(deps.session!.seq)<cut.length||cut.length>0
          &&deps.session!.eventAt((cut.length-1) as SessionSeq)!==cut.at(cut.length-1))
        ||definitions.length!==projections.length
        ||definitions.some((definition,position)=>definition!==projections[position]))fail('INPUT_MATERIAL_HISTORY_CHANGED')
      read.assertCurrent()
      if(view.kind==='full')for(const row of rows)fullSnapshotReads.get(row)?.assertCurrent()
    },sequence=publicationSequence(actual.owner,rows,length,assertCurrent)
  let publications:readonly P[]|undefined,coreRefs:readonly {key:string;sha256:string}[]|undefined
  const evidence=Object.freeze({schemaVersion:1,encoding:'native-bound-Core-material-history-v1',
    authority:'consumer-data-only',sessionId:deps.sessionId,prefixLength:cut.length,prefixSha256,
    get coreRefs(){return coreRefs??=freeze(actual.referenceRows.slice(0,referenceCount).map(ref=>({...ref})))}})
  const evidenceSummary=Object.freeze({schemaVersion:1,encoding:evidence.encoding,authority:evidence.authority,
    sessionId:deps.sessionId,prefixLength:cut.length,prefixSha256,coreRefsCount:referenceCount,
    coreRefsSha256:actual.referenceDigest.copy().update(']').digest('hex')})
  return {get events(){return cut.materialize()},nativeCut:cut,publicationSequence:sequence,evidenceSummary,
    get publications(){return publications??=Object.freeze(rows.slice(0,length))},assertCurrent,evidence}
}
function captureMaterialHistory<P extends TavernRegistryMaterialPublicationV1>(deps:TavernMaterialHistoryDependenciesV1,
  completePrefix:boolean,view:MaterialPublicationView<P>) {
  deps.assertOwnerCurrent()
  const nativeCut=deps.nativeCut??(deps.session?deps.inputState?.nativeHistory?.cut?.<SessionEvent>(deps.session):undefined)
  if(nativeCut)deps={...deps,nativeCut}
  if(nativeCut?.source==='native'&&deps.inputState&&deps.session)
    return captureNativeMaterialHistory(deps,completePrefix,nativeCut,[...deps.projections()],view)
  const events=deps.events(),prefixLength=events.length,
    prefixSha256=tavernMaterialNativePrefixSha256V1(deps,events),
    projections=[...deps.projections()],references=new Map<string,string>(),budget=budgetV1(),
    publications:P[]=[],openings:number[]=[],
    selected:{origin:MaterialOrigin;owner:string}[]=[],reads:RoleplayInputStateRead<PublicationFacts>[]=[]
  const index=materialEvents(deps,events)
  for(const origin of index.publications) {
    const owner=completePrefix?coreOwner(origin.material.snapshot.key):deps.sessionId,
      planOwner=completePrefix?coreOwner(origin.material.plan.key):deps.sessionId,
      ownsSnapshot=completePrefix?!!owner:ownsCoreKey(origin.material.snapshot.key,deps.sessionId),
      ownsPlan=completePrefix?!!planOwner:ownsCoreKey(origin.material.plan.key,deps.sessionId)
    if(ownsSnapshot!==ownsPlan)fail('INPUT_MATERIAL_HISTORY_CORE_OWNER_UNPROVEN')
    if(!ownsPlan)continue
    if(owner!==planOwner)fail('INPUT_MATERIAL_HISTORY_CORE_OWNER_UNPROVEN')
    if(selected.length>=4096)fail('INPUT_MATERIAL_HISTORY_LIMIT')
    selected.push({origin,owner:owner!})
  }
  if(!deps.inputState)verifyMaterials(deps,events,projections,selected.flatMap(({origin})=>
    origin.event.type==='request/material'?[origin.event]:[]))
  for(const {origin,owner} of selected){
    const {publication,openingSeq}=capturePublication(deps,origin,owner,references,budget,events,projections,reads,view)
    publications.push(publication)
    if(openingSeq!==undefined)openings.push(openingSeq)
  }
  assertOpeningCatalog(deps,openings,index)
  const assertCurrent=()=>{
    deps.assertOwnerCurrent()
    const actualProjections=deps.projections()
    // Own Native appends may extend this prefix during retry. Native's real
    // selected capability checks those additions; old bytes stay immutable.
    assertPrefixCurrent(deps,events,prefixSha256,'INPUT_MATERIAL_HISTORY_CHANGED')
    if(actualProjections.length!==projections.length||actualProjections.some((item,index)=>item!==projections[index]))
      fail('INPUT_MATERIAL_HISTORY_CHANGED')
    if(deps.inputState)for(const read of reads)read.assertCurrent()
    else {
      for(const [key,sha256] of references)if(materialRowDigest(deps.table,key,deps.table.get(key))!==sha256)
        fail('INPUT_MATERIAL_HISTORY_CORE_ROW_CHANGED')
      assertOpeningInputsCurrent(deps,budget)
    }
    if(view.kind==='full')for(const row of publications)fullSnapshotReads.get(row)?.assertCurrent()
  }
  const coreRefs=[...references].map(([key,sha256])=>({key,sha256}))
  return {events:nativeCut?events:deps.inputState&&deps.session?Object.freeze([...events]):freeze([...events]),
    ...(nativeCut?{nativeCut}:{}),
    publications:Object.freeze(publications.map(row=>Object.freeze(row))),
    publicationSequence:publicationSequence(Object.freeze({}),publications,publications.length,assertCurrent),assertCurrent,
    evidenceSummary:freeze({schemaVersion:1,encoding:'native-bound-Core-material-history-v1',authority:'consumer-data-only',
      sessionId:deps.sessionId,prefixLength,prefixSha256,coreRefsCount:coreRefs.length,coreRefsSha256:recordSha256(coreRefs)}),evidence:freeze({schemaVersion:1,
    encoding:'native-bound-Core-material-history-v1',authority:'consumer-data-only',sessionId:deps.sessionId,
    prefixLength,prefixSha256,coreRefs})}
}
export const captureRoleplayTavernMaterialHistoryV1=(deps:TavernMaterialHistoryDependenciesV1)=>
  captureMaterialHistory(deps,false,fullMaterialView)
/** Registry folds committed effects and Reader regex without owning request bodies. */
export const captureRoleplayTavernRegistryHistoryV1=(deps:TavernMaterialHistoryDependenciesV1)=>
  captureMaterialHistory(deps,false,registryMaterialView)
/** Maintenance needs the previous publication only. The checked Registry
 * already owns its order, references and lifetime. Expand just that row. */
export function captureLatestTavernMaterialV1(deps:TavernMaterialHistoryDependenciesV1) {
  const catalog=captureRoleplayTavernRegistryHistoryV1(deps),sequence=catalog.publicationSequence,
    last=sequence.at(sequence.length-1),previous=last?fullMaterialPublication(deps,last):undefined,
    snapshot=previous&&fullSnapshotReads.get(previous)
  return {previous,assertCurrent(){catalog.assertCurrent();snapshot?.assertCurrent()}}
}
/** Full factual history at one Native cut, including selected parent rows. */
export const captureRoleplayTavernMaterialPrefixV1=(deps:TavernMaterialHistoryDependenciesV1)=>
  captureMaterialHistory(deps,true,fullMaterialView)
/** Forks and private memory need the original owner and references at this
 * exact cut. Keep parent publications out of the live injection registry.
 * Archive retention and timing still read the payloads they consume. */
export function captureTavernMaterialPrefixRefsV1(deps:TavernMaterialHistoryDependenciesV1) {
  return tavernMaterialPublicationRefsV1(captureMaterialHistory(deps,true,registryMaterialView))
}
export function tavernMaterialPublicationRefsV1(history:Pick<MaterialCatalogRows,'publications'>)
  :readonly TavernSourceMaterialPublicationV1[] {
  return freeze(history.publications.map(tavernMaterialPublicationRefV1))
}
export function tavernMaterialPublicationRefV1({event,material,snapshot,auxiliary}:TavernRegistryMaterialPublicationV1)
  :TavernSourceMaterialPublicationV1 {
  const ref={ownerSessionId:snapshot.sessionId,nativeSeq:Number(event.seq),nativeEventSha256:nativeInputSha256(event),
    snapshotRef:material.snapshot,planRef:material.plan,nativeRecordSha256:nativeInputSha256(event.data)}
  return auxiliary&&event.type==='roleplay/author-generation-effects'
    ?{...ref,kind:'author-generation-effects',acceptedRef:event.data.acceptedRef}:ref
}
function publicationFromReference(ref:TavernSourceMaterialPublicationV1,event:SessionEvent|undefined,
  events:readonly SessionEvent[]):MaterialOrigin|undefined {
  if(!event||nativeInputSha256(event)!==ref.nativeEventSha256
    ||nativeInputSha256(event.data)!==ref.nativeRecordSha256)return
  let origin:MaterialOrigin
  if(ref.kind==='author-generation-effects'){
    if(event.type!=='roleplay/author-generation-effects')return
    assertAuthorGenerationEffects(event.data)
    if(event.data.kind!=='settled'||!sameNative(event.data.acceptedRef,ref.acceptedRef))return
    const accepted=events[ref.acceptedRef.seq]
    if(!accepted||accepted.seq>=event.seq||accepted.type!=='roleplay/author-generation-effects'
      ||nativeInputSha256(accepted)!==ref.acceptedRef.sha256)return
    assertAuthorGenerationEffects(accepted.data)
    if(accepted.data.kind!=='accepted'||accepted.data.effects!=='source'
      ||accepted.data.rootSessionId!==event.data.rootSessionId||accepted.data.rootSessionId!==ref.ownerSessionId)return
    const data=accepted.data
    origin={event:event as SettledEffectsEvent,material:{snapshot:data.snapshotRef,plan:data.planRef,
      turn:data.checkpoint.turn,step:data.checkpoint.step},auxiliary:{accepted:accepted as AcceptedEffectsEvent}}
  }else {
    if(event.type!=='request/material')return
    origin={event,material:event.data}
  }
  return sameNative(origin.material.snapshot,ref.snapshotRef)&&sameNative(origin.material.plan,ref.planRef)?origin:undefined
}
type InheritedMaterialDependencies=TavernMaterialHistoryDependenciesV1&{
  readonly inheritedEventCount:number;readonly publications:readonly TavernSourceMaterialPublicationV1[]}
function inheritedMaterialCut(deps:InheritedMaterialDependencies) {
  const actualEvents=deps.events(),cut=deps.inheritedEventCount
  if(!Number.isSafeInteger(cut)||cut<0||cut>actualEvents.length||deps.publications.length>4096)
    fail('INPUT_MATERIAL_HISTORY_INHERITED_CUT_INVALID')
  return {deps,actualEvents,cut,events:actualEvents.slice(0,cut),projections:[...deps.projections()]}
}

function readInheritedCatalog<P extends TavernRegistryMaterialPublicationV1>(
  {deps,events,cut,projections}:ReturnType<typeof inheritedMaterialCut>,view:MaterialPublicationView<P>) {
  const references=new Map<string,string>(),budget=budgetV1(),
    publications:P[]=[],openings:number[]=[],seen=new Set<number>(),
    selected:{origin:MaterialOrigin;owner:string}[]=[],reads:RoleplayInputStateRead<PublicationFacts>[]=[]
  let previousNativeSeq=-1
  for(const original of deps.publications) {
    const ref=cloneRoleplayTavernLoreDataV1(original,8192)
    if(!Number.isSafeInteger(ref.nativeSeq)||ref.nativeSeq<=previousNativeSeq||ref.nativeSeq>=cut||seen.has(ref.nativeSeq)
      ||typeof ref.ownerSessionId!=='string'||!/^[a-zA-Z0-9_-]{1,128}$/.test(ref.ownerSessionId)
      ||ref.ownerSessionId===deps.sessionId)fail('INPUT_MATERIAL_HISTORY_INHERITED_REF_INVALID')
    seen.add(ref.nativeSeq)
    previousNativeSeq=ref.nativeSeq
    const origin=publicationFromReference(ref,events[ref.nativeSeq],events)
    if(!origin)fail('INPUT_MATERIAL_HISTORY_INHERITED_REF_CHANGED')
    selected.push({origin,owner:ref.ownerSessionId})
  }
  if(!deps.inputState)verifyMaterials(deps,events,projections,selected.flatMap(({origin})=>
    origin.event.type==='request/material'?[origin.event]:[]))
  for(const {origin,owner} of selected){
    const {publication,openingSeq}=capturePublication(deps,origin,owner,references,budget,events,projections,reads,view)
    publications.push(publication)
    if(openingSeq!==undefined)openings.push(openingSeq)
  }
  const index=materialEvents(deps,events)
  assertOpeningCatalog(deps,openings,index)
  for(const origin of index.publications) {
    const sourceOwner=coreOwner(origin.material.snapshot.key),planOwner=coreOwner(origin.material.plan.key)
    if(!!sourceOwner!==!!planOwner||sourceOwner!==planOwner||sourceOwner&&!seen.has(Number(origin.event.seq)))
      fail('INPUT_MATERIAL_HISTORY_INHERITED_CATALOG_INCOMPLETE')
  }
  return {publications,references,budget,reads}
}
function captureInheritedMaterialHistory<P extends TavernRegistryMaterialPublicationV1>(
  deps:InheritedMaterialDependencies,view:MaterialPublicationView<P>) {
  const scope=inheritedMaterialCut(deps),{events,cut,projections}=scope
  const prefixSha256=tavernMaterialNativePrefixSha256V1(deps,scope.actualEvents,cut)
  const {publications,references,budget,reads}=readInheritedCatalog(scope,view)
  const assertCurrent=()=>{
    deps.assertOwnerCurrent()
    const currentProjections=deps.projections()
    assertPrefixCurrent(deps,events,prefixSha256,'INPUT_MATERIAL_HISTORY_INHERITED_CHANGED')
    if(currentProjections.length!==projections.length||currentProjections.some((value,index)=>value!==projections[index]))
      fail('INPUT_MATERIAL_HISTORY_INHERITED_CHANGED')
    if(deps.inputState)for(const read of reads)read.assertCurrent()
    else {
      for(const [key,sha256] of references)if(materialRowDigest(deps.table,key,deps.table.get(key))!==sha256)
        fail('INPUT_MATERIAL_HISTORY_CORE_ROW_CHANGED')
      assertOpeningInputsCurrent(deps,budget)
    }
    if(view.kind==='full')for(const row of publications)fullSnapshotReads.get(row)?.assertCurrent()
  }
  return {events:deps.inputState&&deps.session?Object.freeze(events):freeze(events),
    publications:Object.freeze(publications.map(row=>Object.freeze(row))),
    publicationSequence:publicationSequence(Object.freeze({}),publications,publications.length,assertCurrent),assertCurrent,evidence:freeze({schemaVersion:1,
    encoding:'native-inherited-Core-material-history-v1',authority:'consumer-data-only',sessionId:deps.sessionId,
    prefixLength:cut,prefixSha256,coreRefs:[...references].map(([key,sha256])=>({key,sha256}))})}
}
const immutableInheritedCatalogs=new WeakSet<object>()
const inheritedCatalogReads=new WeakMap<object,WeakMap<object,MaterialCatalogRows&{
  readonly nativeOwner:object;readonly table:object;readonly key:string;readonly purpose:string
  readonly read:RoleplayInputStateRead<ReturnType<typeof captureInheritedMaterialHistory>>
}>>()
function immutableInheritedCatalog(refs:readonly TavernSourceMaterialPublicationV1[]):boolean {
  if(immutableInheritedCatalogs.has(refs))return true
  // Caller-owned mutable descriptors retain the ordinary validating path.
  // Only the complete immutable ref DATA can address a retained closed fact.
  if(!Object.isFrozen(refs)||refs.some(ref=>!Object.isFrozen(ref)
    ||!Object.isFrozen(ref.snapshotRef)||!Object.isFrozen(ref.planRef)
    ||ref.kind==='author-generation-effects'&&!Object.isFrozen(ref.acceptedRef)))return false
  immutableInheritedCatalogs.add(refs);return true
}
function inheritedMaterialHistory<P extends TavernRegistryMaterialPublicationV1>(
  deps:InheritedMaterialDependencies,view:MaterialPublicationView<P>) {
  deps.assertOwnerCurrent()
  const cut=deps.nativeCut??(deps.session?deps.inputState?.nativeHistory?.cut?.<SessionEvent>(deps.session):undefined)
  if(!deps.inputState||!deps.session||cut?.source!=='native'||!immutableInheritedCatalog(deps.publications))
    return captureInheritedMaterialHistory(cut?{...deps,nativeCut:cut}:deps,view)
  const inputState=deps.inputState,projections=[...deps.projections()],
    key=`${deps.sessionId}:${deps.inheritedEventCount}:${tavernMaterialProjectionIdentityV1(projections)}`
  let catalogs=inheritedCatalogReads.get(inputState)
  if(!catalogs){catalogs=new WeakMap();inheritedCatalogReads.set(inputState,catalogs)}
  let retained=catalogs.get(deps.publications)
  if(!retained||retained.nativeOwner!==cut.owner||retained.table!==deps.table||retained.key!==key||!retained.read.current()){
    const purpose=`tavern-inherited-material-catalog:${++nextMaterialCatalog}`,
      read=inputState.captureClosedHistoricalFacts(deps.sessionId,purpose,
        ()=>captureInheritedMaterialHistory({...deps,nativeCut:cut},registryMaterialView))
    retained={nativeOwner:cut.owner,table:deps.table,key,purpose,read,publications:read.data.publications}
    catalogs.set(deps.publications,retained)
  }
  const read=retained.read,history=read.data
  read.assertCurrent()
  const publications=view.rows(retained,deps),assertCurrent=()=>{
    deps.assertOwnerCurrent()
    const current=inputState.nativeHistory?.cut?.<SessionEvent>(deps.session!),definitions=deps.projections()
    if(current&&(current.owner!==cut.owner||current.length<deps.inheritedEventCount)
      ||!current&&(Number(deps.session!.seq)<deps.inheritedEventCount||deps.inheritedEventCount>0
        &&deps.session!.eventAt((deps.inheritedEventCount-1) as SessionSeq)!==cut.at(deps.inheritedEventCount-1))
      ||definitions.length!==projections.length||definitions.some((definition,index)=>definition!==projections[index]))
      fail('INPUT_MATERIAL_HISTORY_INHERITED_CHANGED')
    read.assertCurrent()
    if(view.kind==='full')for(const row of publications)fullSnapshotReads.get(row)?.assertCurrent()
  }
  return {events:history.events,publications,evidence:history.evidence,assertCurrent,
    publicationSequence:publicationSequence(history.publicationSequence.owner,publications,publications.length,assertCurrent)}
}

/** Source closure needs the committed references and their Native catalog.
 * Only the consumer of historical timing expands each split snapshot body. */
export function assertTavernInheritedPublicationsV1(deps:InheritedMaterialDependencies):void {
  if(!deps.session) {
    // A detached ancestor supplies a closed cut. Its caller only consumes the
    // assertion, never a reusable live read or a second prefix receipt.
    deps.assertOwnerCurrent()
    readInheritedCatalog(inheritedMaterialCut(deps),registryMaterialView)
    return
  }
  inheritedMaterialHistory(deps,registryMaterialView)
}
export const captureRoleplayTavernInheritedMaterialHistoryV1=(deps:InheritedMaterialDependencies)=>
  inheritedMaterialHistory(deps,fullMaterialView)
