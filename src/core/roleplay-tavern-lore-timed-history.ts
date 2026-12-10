/** Native request/material is the append-only publication of activation timing.
 * Core rows explain that event; a cold read never acquires dispatch permission. */
import {nativeInputSha256} from 'dsh-nexttavern-native-agent-loop'
import {recordSha256} from './roleplay-data.js'
import {captureRoleplayTavernMaterialHistoryV1,isTavernHistoryTextOnlyMaterialV1} from './roleplay-tavern-material-history.js'
import {tavernLoreConsumerSourceV1} from './tavern-lore-compiler.mjs'
import type {TavernLoreSourceDataV1} from './roleplay-tavern-lore-source-types.js'
import type {TavernLoreCatalogBookSourceReferenceV1,TavernLoreEntryPlanV1,TavernLoreImportSourceReferenceV1}
  from './tavern-lore-plan-types.mjs'
import type {TavernLoreBranchTimedInputV1,TavernLoreEvaluatorInputV1,
  TavernLoreEvaluationPlanV1,TavernLoreTimedActionV1} from './tavern-lore-evaluator-types.mjs'

export const TAVERN_NATIVE_TIMED_PUBLICATION_POLICY_V1=Object.freeze({schemaVersion:1,
  encoding:'native-material-lore-timing-publication-policy-v1',
  publication:'first-actual-required-Native-material-event-for-one-bound-Core-plan',
  providerFailure:'published-timing-survives-interrupted-provider-attempt',
  retry:'same-plan-ref-zero-additional-timed-actions',
  source:'immutable-session-import-book-identity; semantic-pin-clears-edited-controls',
  storage:'no-second-table-head-write; actual-Native-event-plus-exact-Core-row-refs',
  authority:'historical-consumer-data-only; current-Native-and-Source-owner-required-separately'})
interface Dependencies {
  readonly sessionId:string
  readonly history:ReturnType<typeof captureRoleplayTavernMaterialHistoryV1>
  readonly source:TavernLoreSourceDataV1
  readonly assertOwnerCurrent:()=>void
}
type Interval=TavernLoreBranchTimedInputV1['intervals'][number]
const object=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value)
function fail(code:string):never {throw Error(code)}
const same=(left:unknown,right:unknown)=>recordSha256(left)===recordSha256(right)
function freeze<T>(value:T):T {
  if(value&&typeof value==='object'){for(const child of Object.values(value))freeze(child);Object.freeze(value)}
  return value
}
type HistoricalCompilerSource=Pick<TavernLoreImportSourceReferenceV1,
  'ownerSessionId'|'sourceRecordSessionId'|'importId'|'rawSourceSha256'|'importRecordSha256'
  |'sourceSnapshotSha256'|'documentSha256'|'bookPointer'|'bookValueSha256'>
type HistoricalTimedEntry=Pick<TavernLoreEntryPlanV1,'entryId'|'sourcePointer'|'sourceKey'|'rawEntrySha256'|'upstreamUid'|'bookId'>
  &{readonly currentNativeMember?:Pick<NonNullable<TavernLoreEntryPlanV1['currentNativeMember']>,'identity'>}
const identity=(source:HistoricalCompilerSource)=>({
  sessionId:source.ownerSessionId,sourceRecordSessionId:source.sourceRecordSessionId,importId:source.importId,
  rawSha256:source.rawSourceSha256,documentSha256:source.documentSha256,
  bookPointer:source.bookPointer,bookSha256:source.bookValueSha256})

export function summarizeTavernPublishedSourceV1(source:TavernLoreSourceDataV1,currentIdentitySha256:string) {
  const {encoding:_encoding,original,current,...facts}=source,{primary,...originalFacts}=original,
    {rows,...currentFacts}=current
  return {...facts,encoding:'native-tavern-published-source-summary-v1' as const,currentIdentitySha256,
    original:{...originalFacts,primary:primary.binding==='proven-absence'?primary:{
      binding:primary.binding,bookPointer:primary.bookPointer,bookSha256:primary.bookSha256,entryCount:primary.entries.length}},
    current:{...currentFacts,rowCount:rows.length}}
}

export interface TavernPublishedLoreInputV1 extends Omit<TavernLoreEvaluatorInputV1,'encoding'|'compilation'> {
  readonly encoding:'native-tavern-published-lore-input-v1'
  readonly compilation:{
    readonly source:HistoricalCompilerSource
    readonly planSha256:string
    readonly sourceReferenceSha256:string
    readonly entryCount:number
    readonly boundBooks?:readonly TavernLoreCatalogBookSourceReferenceV1[]
    readonly timedEntries:readonly HistoricalTimedEntry[]
  }
  readonly overflowRequested?:{readonly entries:number;readonly tokens:number|null}
}
export type TavernStoredLoreInputV1=TavernLoreEvaluatorInputV1|TavernPublishedLoreInputV1

export function summarizeTavernPublishedLoreV1(input:TavernLoreEvaluatorInputV1,plan:TavernLoreEvaluationPlanV1,
  lookupEntry:(entryId:string)=>TavernLoreEntryPlanV1|undefined,
  overflowRequested:TavernPublishedLoreInputV1['overflowRequested']):TavernPublishedLoreInputV1 {
  const {encoding:_encoding,compilation,...data}=input,
    {ownerSessionId,sourceRecordSessionId,importId,rawSourceSha256,importRecordSha256,
      sourceSnapshotSha256,documentSha256,bookPointer,bookValueSha256}=tavernLoreConsumerSourceV1(compilation.plan.source),
    boundBooks=compilation.plan.boundBooks?.flatMap(({plan})=>
      plan.source.encoding==='author-worldbook-source-reference-v1'?[plan.source]:[]),
    timedIds=new Set(plan.timedProposal.actions.flatMap(action=>action.after?[action.entryId]:[])),
    timedEntries=[...timedIds].flatMap(id=>{
      const entry=lookupEntry(id)
      if(!entry)return []
      const {entryId,sourcePointer,sourceKey,rawEntrySha256,upstreamUid,bookId,currentNativeMember}=entry
      return [{
        entryId,sourcePointer,sourceKey,rawEntrySha256,upstreamUid,
        ...bookId&&currentNativeMember?{bookId,currentNativeMember:{identity:currentNativeMember.identity}}:{}}]
    })
  return {...data,encoding:'native-tavern-published-lore-input-v1',
    compilation:{planSha256:compilation.plan.planSha256,sourceReferenceSha256:compilation.plan.sourceReferenceSha256,
      source:{ownerSessionId,sourceRecordSessionId,importId,rawSourceSha256,importRecordSha256,sourceSnapshotSha256,
        documentSha256,bookPointer,bookValueSha256},entryCount:compilation.plan.entries.length,
      ...boundBooks?{boundBooks}:{},timedEntries},
    ...overflowRequested?{overflowRequested}:{}}
}

export type TavernTimedPublicationV1=ReturnType<typeof captureRoleplayTavernMaterialHistoryV1>['publications'][number]
/** Read timing data from the original Native-bound Core publication. */
export function readTavernTimedPublicationV1(publication:TavernTimedPublicationV1,ownerSessionId:string) {
  const {event,snapshot:{payload:snapshotPayload},plan:{payload:planPayload}}=publication
  if(event.type!=='request/material')fail('INPUT_MATERIAL_TIMED_TAVERN_RECORD_UNAVAILABLE')
  if(!object(planPayload.promptPlan)||!object(snapshotPayload.tavernEvaluationInput))
    fail('INPUT_MATERIAL_TIMED_TAVERN_RECORD_UNAVAILABLE')
  const input=snapshotPayload.tavernEvaluationInput as unknown as TavernStoredLoreInputV1,
    plan=planPayload.promptPlan.tavernEvaluationPlan as TavernLoreEvaluationPlanV1|undefined
  if(!object(plan)||plan.schemaVersion!==1||plan.encoding!=='owned-st-lore-evaluation-plan-v1'
    ||plan.authority!=='consumer-data-only')fail('INPUT_MATERIAL_TIMED_TAVERN_RECORD_UNAVAILABLE')
  // Material history verifies both exact rows, their Native owner and their
  // bindings. The evaluator published the compilation and actions together.
  const snapshot=input.snapshot
  if(input.schemaVersion!==1||plan.sessionId!==ownerSessionId||plan.branchId!==ownerSessionId
    ||plan.snapshotSha256!==snapshot.snapshotSha256
    ||snapshot.sessionId!==ownerSessionId||snapshot.attemptId!==plan.attemptId)
    fail('INPUT_MATERIAL_TIMED_PLAN_BINDING_INVALID')
  let source:HistoricalCompilerSource,entries:readonly HistoricalTimedEntry[]
  if(input.encoding==='native-tavern-published-lore-input-v1'){
    const compilation=input.compilation
    if(plan.compilerPlanSha256!==compilation.planSha256||plan.sourceReferenceSha256!==compilation.sourceReferenceSha256)
      fail('INPUT_MATERIAL_TIMED_PLAN_BINDING_INVALID')
    source=compilation.source;entries=compilation.timedEntries
  }else {
    const compilation=input.compilation
    if(input.encoding!=='owned-st-lore-evaluator-input-v1'||compilation?.kind!=='compiled'
      ||plan.compilerPlanSha256!==compilation.plan.planSha256||plan.sourceReferenceSha256!==compilation.plan.sourceReferenceSha256)
      fail('INPUT_MATERIAL_TIMED_PLAN_BINDING_INVALID')
    source=tavernLoreConsumerSourceV1(compilation.plan.source);entries=compilation.plan.entries
  }
  return {publication,source,entries,snapshot,plan,sourceIdentity:identity(source),
    planKey:`${publication.material.plan.key}:${publication.material.plan.sha256}`,
    attemptKey:`${ownerSessionId}:${plan.attemptId}:${publication.material.step}`}
}
export function replayTavernTimedPublicationV1(read:ReturnType<typeof readTavernTimedPublicationV1>,
  revision:number,intervals:readonly Interval[]) {
  const {snapshot,plan}=read,timed=snapshot.timed,proposal=plan.timedProposal,
    sid=plan.sessionId
  if(timed.branchId!==sid||timed.revision!==revision||!same(timed.intervals,intervals)
    ||proposal.schemaVersion!==1||proposal.encoding!=='owned-st-timed-proposals-v1'||proposal.branchId!==sid
    ||proposal.baseRevision!==revision||proposal.baseSha256!==snapshot.timedSha256||proposal.chatIndex!==timed.chatIndex
    ||!Array.isArray(proposal.actions)||proposal.actions.length>8192)
    fail('INPUT_MATERIAL_TIMED_BASE_CHANGED')
  // The Native-bound producer plan owns the selected entries and final timed
  // actions. Cold recovery applies their before/after chain through the same
  // interval owner, without reevaluating old activation or feedback programs.
  return proposal.actions
}
export function applyTavernTimedActionV1(intervals:Map<string,Interval>,action:TavernLoreTimedActionV1):void {
  const key=`${action.entryId}:${action.effect}`,before=intervals.get(key)??null
  if(!['set','clear'].includes(action.kind)||!['sticky','cooldown'].includes(action.effect)
    ||!same(before,action.before)||action.kind==='clear'&&action.after!==null
    ||action.kind==='set'&&(!action.after||action.after.entryId!==action.entryId
      ||action.after.rawEntrySha256!==action.rawEntrySha256||action.after.entrySemanticSha256!==action.entrySemanticSha256
      ||action.after.kind!==action.effect))fail('INPUT_MATERIAL_TIMED_ACTION_INVALID')
  if(action.after)intervals.set(key,action.after);else intervals.delete(key)
  if(intervals.size>4096)fail('INPUT_MATERIAL_TIMED_INTERVAL_LIMIT')
}

export function captureRoleplayTavernTimedHistoryV1(deps:Dependencies,chatIndex:number) {
  deps.assertOwnerCurrent()
  if(!Number.isSafeInteger(chatIndex)||chatIndex<0)fail('INPUT_MATERIAL_TIMED_CHAT_INDEX_INVALID')
  const {history}=deps,{prefixLength,prefixSha256,coreRefs}=history.evidence,
    seenPlans=new Set<string>(),
    seenAttempts=new Map<string,string>(),intervals=new Map<string,Interval>(),publications:unknown[]=[]
  let revision=0
  const actualIdentity={sessionId:deps.sessionId,sourceRecordSessionId:deps.source.sourceRecordSessionId,
    importId:deps.source.original.activePointer.importId,rawSha256:deps.source.original.rawSha256,
    documentSha256:deps.source.original.documentSha256,bookPointer:deps.source.original.primary.bookPointer,
    bookSha256:deps.source.original.primary.bookSha256}
  for(const publication of history.publications) {
    if(isTavernHistoryTextOnlyMaterialV1(publication)
      ||publication.snapshot.encoding==='core-author-generation-material-record-v1')continue
    const read=readTavernTimedPublicationV1(publication,deps.sessionId),{event}=publication
    if(!same(read.sourceIdentity,actualIdentity))continue
    if(seenPlans.has(read.planKey))continue
    seenPlans.add(read.planKey)
    const prior=seenAttempts.get(read.attemptKey)
    if(prior&&prior!==read.planKey)fail('INPUT_MATERIAL_TIMED_ATTEMPT_PLAN_CONFLICT')
    seenAttempts.set(read.attemptKey,read.planKey)
    for(const action of replayTavernTimedPublicationV1(read,revision,[...intervals.values()]))
      applyTavernTimedActionV1(intervals,action)
    revision++
    publications.push({seq:event.seq,materialSha256:nativeInputSha256(event),snapshot:publication.material.snapshot,
      plan:publication.material.plan,attemptId:read.plan.attemptId,revision})
  }
  const timed:TavernLoreBranchTimedInputV1=freeze({schemaVersion:1,encoding:'owned-st-branch-timed-input-v1',
    branchId:deps.sessionId,revision,chatIndex,intervals:[...intervals.values()]})
  const assertCurrent=()=>{
    deps.assertOwnerCurrent()
    history.assertCurrent()
  }
  assertCurrent()
  return {timed,assertCurrent,evidence:freeze({schemaVersion:1,encoding:'native-material-lore-timed-read-v1',
    authority:'consumer-data-only',policy:TAVERN_NATIVE_TIMED_PUBLICATION_POLICY_V1,
    sessionId:deps.sessionId,prefixLength,prefixSha256,sourceIdentity:actualIdentity,publications,
    coreRefs,timedSha256:recordSha256(timed)})}
}
