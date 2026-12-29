/** Consumed schema story facts over an actual inherited Native prefix.
 * This reader owns no live permission and neither executes author code nor
 * writes/reconciles state. Core separately verifies lineage and full journals. */
import {isDeepStrictEqual} from 'node:util'
import {recordSha256,sha256} from './roleplay-data.js'
import {sessionRecordPrefixSha256} from './session-history.js'
import {readInputCompletion,inputCompletionKey,schemaCompletionRef} from './roleplay-input-completion.js'
import {ROLEPLAY_INPUT_NAMESPACE} from './roleplay-input-preparation.js'
import {mvuSchemaStoryStartKey,sealMvuSchemaStoryStart,validateMvuSchemaStoryStart} from './roleplay-mvu-schema-story-start.js'
import type {MvuSchemaStoryStartV1} from './roleplay-mvu-schema-story-start.js'
import {nativeInputSha256,inspectNativeOpeningGenerationObservationV1} from 'dsh-nexttavern-native-agent-loop'
import {inputSnapshotReferenceCurrent} from './roleplay-preparation.js'
import {verifyInheritedCompletedFact} from './roleplay-mvu-prefix-facts.js'
import {validateMvuSchemaStoryEvent,validateMvuSchemaStoryPlan,validateMvuSchemaStorySettlement,
  validateMvuSchemaStoryHead,mvuSchemaStoryEventKey,mvuSchemaStoryEventId,mvuSchemaStorySettlementKey} from './roleplay-mvu-schema-story-types.js'
import {freezeMvuSchemaOpeningData,verifyMvuSchemaOpeningFacts,validateSchemaOpeningRootFacts}
  from './roleplay-mvu-schema-opening-types.js'
import type {InputCompletionRecord} from './roleplay-input-completion.js'
import type {InputPreparationCurrency,InputPreparationSnapshotRef} from './roleplay-input-preparation.js'
import type {MvuInheritedPrefixEvent,MvuInheritedCompletedFactDeps} from './roleplay-mvu-prefix-facts.js'
import type {MvuSchemaStoryPlan,MvuSchemaStoryEventV2,MvuSchemaStorySettlementV2} from './roleplay-mvu-schema-story-types.js'
import type {OpeningIntentV5,SchemaOpeningRootFacts} from './roleplay-mvu-schema-opening-types.js'
import type {SessionEvent} from 'dsh-nexttavern-native-session'
import type {SessionMessageProjection} from 'dsh-nexttavern-native-session/surface'
import type {StoryEvent,WorldlineMessageEdits} from './roleplay-worldline-types.js'
import type {NativeInputRef,NativePreparationReceiptV1,NativeDurableInputWorkReceiptV1}
  from 'dsh-nexttavern-native-agent-loop'

export interface MvuSchemaInheritedStoryRequest {
  ownerSessionId:string
  /** Original owner's actual inheritance boundary, not the child's seed cut. */
  ownerInheritedEventCount:number
  events:readonly MvuInheritedPrefixEvent[]
  eventKey:string
  event:MvuSchemaStoryEventV2
}
export interface MvuSchemaInheritedStoryPlanRequest {
  ownerSessionId:string
  ownerInheritedEventCount:number
  events:readonly MvuInheritedPrefixEvent[]
  plan:MvuSchemaStoryPlan
}
export interface MvuSchemaInheritedStoryDeps extends MvuInheritedCompletedFactDeps {
  branch:{get(key:string):unknown;entries(exactPrefix?:string):Iterable<[string,unknown]>;
    entriesPrefix?(prefix:string):Iterable<[string,unknown]>}
  status:{get(key:string):unknown}
}
export interface MvuSchemaInheritedStoryWork {
  schemaVersion:2
  namespace:typeof ROLEPLAY_INPUT_NAMESPACE
  sessionId:string
  branchId:string
  preparationId:string
  receiptGeneration:number
  refs:readonly NativeInputRef[]
  credentialSha256:string
  preparation:NativePreparationReceiptV1
  status:'active'
  source:InputPreparationCurrency['source']
  attemptGeneration:number
  attempt:{turn:number;step:number;prepared:true;legacyPreparationId?:string;snapshot:InputPreparationSnapshotRef}
  checkpoint:NativeDurableInputWorkReceiptV1
  terminalRequired:true
}
export interface MvuSchemaInheritedStoryRowRef {key:string;sha256:string}
export interface MvuSchemaInheritedStoryPlanFacts {
  plan:MvuSchemaStoryPlan
  terminal:InputCompletionRecord
  work:MvuSchemaInheritedStoryWork
  snapshot:Readonly<Record<string,unknown>>
  phaseB:Readonly<Record<string,unknown>>
  refs:Readonly<Record<'terminal'|'work'|'snapshot'|'phaseB',MvuSchemaInheritedStoryRowRef>>
}
/** A failed publication may revoke the live work after its real Native turn
 * completed. This recorded state proves no owner permission or publication. */
export type MvuSchemaUnpublishedStoryRecordedWork=MvuSchemaInheritedStoryWork
  |(Omit<MvuSchemaInheritedStoryWork,'status'>&{
    status:'unknown'
    stop:{status:'unknown';code:string}
  })
export interface MvuSchemaUnpublishedStoryPlanFacts extends Omit<MvuSchemaInheritedStoryPlanFacts,'work'> {
  work:MvuSchemaUnpublishedStoryRecordedWork
}
export interface MvuSchemaInheritedStoryFacts {
  event:MvuSchemaStoryEventV2
  terminal:InputCompletionRecord
  settlement:MvuSchemaStorySettlementV2
  work:MvuSchemaInheritedStoryWork
  snapshot:Readonly<Record<string,unknown>>
  phaseB:Readonly<Record<string,unknown>>
  refs:Readonly<Record<'event'|'terminal'|'settlement'|'work'|'snapshot'|'phaseB',MvuSchemaInheritedStoryRowRef>>
}
const code='SCHEMA_INHERITED_STORY_FACT_UNPROVEN'
function fail():never {throw Error(code)}
const integer=(value:unknown,min=0):value is number=>typeof value==='number'&&Number.isSafeInteger(value)
  &&value>=min&&!Object.is(value,-0)
const hash=(value:unknown):value is string=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value)
const id=(value:unknown):value is string=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(value)
const object=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value)
const same=(left:unknown,right:unknown)=>recordSha256(left)===recordSha256(right)
function exact(value:unknown,required:readonly string[],optional:readonly string[]=[]):asserts value is Record<string,unknown> {
  if(!object(value)||required.some(key=>!Object.hasOwn(value,key))
    ||Object.keys(value).some(key=>!required.includes(key)&&!optional.includes(key)))fail()
  const prototype=Object.getPrototypeOf(value),descriptors=Object.getOwnPropertyDescriptors(value)
  if(![Object.prototype,null].includes(prototype)||Object.getOwnPropertySymbols(value).length
    ||Object.values(descriptors).some(descriptor=>!('value' in descriptor)||!descriptor.enumerable))fail()
}
/** Native events retain undefined fields. Inspect descriptors before reads or
 * hashing. Outer task/terminal rows add nesting around individually validated
 * schema records; their independent story/opening bounds remain unchanged. */
function inspect(input:unknown):void {
  let nodes=0,bytes=0
  const ancestors=new Set<object>()
  function visit(value:unknown,depth:number):void {
    if(++nodes>131072||depth>72)fail()
    if(value===null||value===undefined||typeof value==='boolean')return
    if(typeof value==='number') {if(!Number.isFinite(value)||Math.abs(value)>Number.MAX_SAFE_INTEGER)fail();return}
    if(typeof value==='string') {bytes+=Buffer.byteLength(value,'utf8');if(bytes>16777216)fail();return}
    if(!value||typeof value!=='object'||ancestors.has(value))fail()
    const array=Array.isArray(value),prototype=Object.getPrototypeOf(value)
    if((array?prototype!==Array.prototype:![Object.prototype,null].includes(prototype))
      ||Object.getOwnPropertySymbols(value).length)fail()
    const descriptors=Object.getOwnPropertyDescriptors(value),names=Object.keys(descriptors)
    const length=array?descriptors.length?.value:undefined
    if(array&&(!integer(length)||length>100000||names.length!==length+1))fail()
    ancestors.add(value)
    for(const name of names) {
      if(array&&name==='length')continue
      const descriptor=descriptors[name]!
      if(!('value' in descriptor)||!descriptor.enumerable||['__proto__','constructor','prototype'].includes(name)
        ||array&&(!/^(0|[1-9][0-9]*)$/.test(name)||Number(name)>=length))fail()
      bytes+=Buffer.byteLength(name,'utf8');if(bytes>16777216)fail()
      visit(descriptor.value,depth+1)
    }
    ancestors.delete(value)
  }
  visit(input,0)
}
function frozen<T>(input:T):T {
  const copy=structuredClone(input)
  function freeze(value:unknown):void {
    if(value&&typeof value==='object') {for(const child of Object.values(value))freeze(child);Object.freeze(value)}
  }
  freeze(copy);return copy
}
function read(table:{get(key:string):unknown},key:string):unknown {
  const row=table.get(key);inspect(row)
  if(row===undefined)fail()
  return row
}
function validateRefs(value:unknown,sid:string):asserts value is readonly NativeInputRef[] {
  if(!Array.isArray(value)||!value.length||value.length>64)fail()
  const ids=new Set<string>()
  for(const ref of value) {
    exact(ref,['sessionId','insertSeq','messageId','messageSha256'])
    if(ref.sessionId!==sid||!integer(ref.insertSeq)||typeof ref.messageId!=='string'||!ref.messageId.length
      ||ref.messageId.length>1024||/[\u0000-\u001f\u007f-\u009f]/.test(ref.messageId)
      ||!hash(ref.messageSha256)||ids.has(ref.messageId))fail()
    ids.add(ref.messageId)
  }
}
type StoryPlanReadMode='inherited'|'unpublished-tail'|'start'
function workFacts(input:unknown,sid:string,terminal:InputCompletionRecord|undefined,
  mode:StoryPlanReadMode):MvuSchemaUnpublishedStoryRecordedWork {
  exact(input,['schemaVersion','namespace','sessionId','branchId','preparationId','receiptGeneration','refs',
    'credentialSha256','preparation','status','source','attemptGeneration','attempt','checkpoint','terminalRequired'],
  ['stop','transition','unclaimedRefusal'])
  validateRefs(input.refs,sid)
  if(input.schemaVersion!==2||input.namespace!==ROLEPLAY_INPUT_NAMESPACE||input.sessionId!==sid||input.branchId!==sid
    ||!id(input.preparationId)||!integer(input.receiptGeneration,1)||!integer(input.attemptGeneration,1)
    ||input.terminalRequired!==true
    ||input.transition!==undefined||input.unclaimedRefusal!==undefined)fail()
  if(input.status!=='active'||input.stop!==undefined) {
    // Only the unpublished reader accepts this exact post-completion failure.
    // A stop notice, tombstone or unrelated code cannot stand in for its
    // separately proven completed Native receipt and matching terminal row.
    if(mode!=='unpublished-tail'||input.status!=='unknown'||terminal?.status!=='unknown')fail()
    exact(input.stop,['status','code'])
    if(input.stop.status!=='unknown'||typeof input.stop.code!=='string'
      ||!/^[A-Z][A-Z0-9_]{0,63}$/.test(input.stop.code)||input.stop.code!==terminal.code)fail()
  }
  const identity={schemaVersion:2,namespace:ROLEPLAY_INPUT_NAMESPACE,sessionId:sid,branchId:sid,
    preparationId:input.preparationId,receiptGeneration:input.receiptGeneration,refs:input.refs,terminalRequired:true}
  if(!hash(input.credentialSha256)||input.credentialSha256!==recordSha256(identity)
    ||!same(input.preparation,{schemaVersion:1,namespace:ROLEPLAY_INPUT_NAMESPACE,
      preparationKeySha256:recordSha256({sessionId:sid,preparationId:input.preparationId}),
      credentialSha256:input.credentialSha256}))fail()
  exact(input.preparation,['schemaVersion','namespace','preparationKeySha256','credentialSha256'])
  exact(input.source,['kind','sourceSha256','headRef'])
  exact(input.source.headRef,['kind','sha256'])
  exact(input.checkpoint,['schemaVersion','sessionId','workSha256','preparation','refs','actualTurn',
    'startSeq','firstStepStartSeq','claimSpliceSeqs'])
  exact(input.attempt,['turn','step','prepared','snapshot'],['legacyPreparationId'])
  exact(input.attempt.snapshot,['key','sha256'])
  if(!integer(input.attempt.turn,1)||!integer(input.attempt.step,1)||input.attempt.prepared!==true
    ||input.attempt.legacyPreparationId!==undefined&&!id(input.attempt.legacyPreparationId)
    ||typeof input.attempt.snapshot.key!=='string'||!hash(input.attempt.snapshot.sha256))fail()
  return input as unknown as MvuSchemaUnpublishedStoryRecordedWork
}

/** This running prefix establishes an accepted computation's provenance. It
 * returns the previous published basis and grants no continuation permission. */
export function readMvuSchemaStoryStartFacts(startInput:MvuSchemaStoryStartV1,
  request:{ownerSessionId:string;ownerInheritedEventCount:number;events:readonly MvuInheritedPrefixEvent[]},
  deps:Pick<MvuSchemaInheritedStoryDeps,'branch'|'readProjectedCanonical'>) {
  const start=validateMvuSchemaStoryStart(startInput),sid=request.ownerSessionId,{events}=request,
    captured=start.work,currency=captured.currency,checkpoint=captured.checkpoint,
    key=mvuSchemaStoryStartKey(sid,currency.preparationId,start.canonical.seq),raw=deps.branch.get(key)
  if(!same(raw,start)||captured.sessionId!==sid||start.initialCut.nativeCut>events.length)fail()
  const work=workFacts(read(deps.branch,captured.workKey),sid,undefined,'start'),
    expectedCurrency:InputPreparationCurrency={schemaVersion:2,preparationId:work.preparationId,
      credentialSha256:work.credentialSha256,receiptGeneration:work.receiptGeneration,
      attemptGeneration:work.attemptGeneration,source:work.source,snapshot:work.attempt.snapshot}
  if(!same(expectedCurrency,currency)||!same(work.checkpoint,checkpoint)||!same(work.refs,captured.refs)
    ||!same(work.preparation,checkpoint.preparation)||work.attempt.turn!==checkpoint.actualTurn
    ||work.source.kind!=='story'||work.source.headRef?.sha256!==start.base.stateSnapshotSha256)fail()
  const beginning=events[checkpoint.startSeq],step=events[checkpoint.firstStepStartSeq],
    beginningData=beginning?.data,stepData=step?.data
  if(!object(beginningData)||!object(stepData))fail()
  const link=beginningData.nativeInputLink as {mode?:string;preparation?:unknown;refs?:unknown;workSha256?:string}|undefined
  if(checkpoint.startSeq<request.ownerInheritedEventCount||beginning?.type!=='turn/start'
    ||beginningData.turn!==checkpoint.actualTurn||step?.type!=='step/start'
    ||stepData.turn!==checkpoint.actualTurn||stepData.step!==1
    ||checkpoint.startSeq>=checkpoint.firstStepStartSeq||checkpoint.firstStepStartSeq>=start.canonical.seq
    ||link?.mode!=='claim'||!same(link.preparation,checkpoint.preparation)||!same(link.refs,checkpoint.refs)
    ||link.workSha256!==checkpoint.workSha256
    ||checkpoint.workSha256!==nativeInputSha256({schemaVersion:1,encoding:'native-input-work-v1',
      sessionId:sid,preparation:checkpoint.preparation,refs:checkpoint.refs}))fail()
  for(let seq=checkpoint.startSeq+1;seq<checkpoint.firstStepStartSeq;seq++)
    if(events[seq]?.type==='step/start'||events[seq]?.type==='turn/end')fail()
  const snapshot=read(deps.branch,currency.snapshot!.key) as Record<string,unknown>
  if(!inputSnapshotReferenceCurrent({get:key=>key===currency.snapshot!.key?snapshot:undefined},sid,currency)
    ||snapshot.branchId!==sid||snapshot.turnId!==checkpoint.actualTurn||!same(snapshot.numericalState,start.base))fail()
  const canonical=deps.readProjectedCanonical(events.slice(0,start.initialCut.nativeCut),checkpoint.actualTurn)
  if(!same(canonical,{seq:start.canonical.seq,messageId:start.canonical.messageId,
    versionSha256:start.canonical.versionSha256,narrative:start.canonical.narrative}))fail()
  return {start,work:structuredClone(work),snapshot:structuredClone(snapshot)}
}

/** A terminal may retain its settlement when the final owner ACK is lost.
 * Validate this embedded descriptor without treating it as a published event
 * or a writable head; complete publication still requires the reader below. */
function terminalSettlement(input:unknown,plan:MvuSchemaStoryPlan):void {
  exact(input,['schemaVersion','encoding','sessionId','sourceSha256','planSha256','completedReceiptSha256',
    'outcome','event','result','settlementSha256'])
  const event=input.event,result=input.result
  exact(event,['key','sha256'])
  exact(result,['head','headSha256','revision','valuesSha256','contextSha256','frontier'])
  const frontier=result.frontier
  exact(frontier,['nativeCut','tailSha256','frontierSha256'])
  const {settlementSha256,...body}=input
  const eventId=mvuSchemaStoryEventId(plan.planSha256)
  const head=validateMvuSchemaStoryHead(result.head as never)
  if(input.schemaVersion!==2||input.encoding!=='native-mvu-schema-story-settlement-v2'
    ||input.sessionId!==plan.base.sessionId||input.sourceSha256!==plan.base.sourceSha256
    ||input.planSha256!==plan.planSha256||input.completedReceiptSha256!==recordSha256(plan.scope.receipt)
    ||!['accepted','refused','no-update'].includes(input.outcome as string)
    ||event.key!==mvuSchemaStoryEventKey(plan.base.sessionId,eventId)||!hash(event.sha256)
    ||!hash(settlementSha256)||settlementSha256!==recordSha256(body)
    ||result.headSha256!==recordSha256(head)||result.revision!==head.revision
    ||!hash(result.valuesSha256)||!hash(result.contextSha256)
    ||!integer(frontier.nativeCut)||!hash(frontier.tailSha256)||!hash(frontier.frontierSha256))fail()
  if(input.outcome==='accepted') {
    if(head.encoding!=='native-mvu-schema-story-head-v2'||head.sessionId!==plan.base.sessionId
      ||head.sourceSha256!==plan.base.sourceSha256||!same(head.root,plan.base.root)
      ||head.revision!==plan.base.revision+1||head.eventId!==eventId||head.eventSha256!==event.sha256
      ||head.planSha256!==plan.planSha256||head.valuesSha256!==result.valuesSha256)fail()
  } else if(!same(head,plan.base.currentHead)||result.valuesSha256!==plan.base.valuesSha256)fail()
}

/** Resolve each address when consumed so the reader retains its proof order. */
export function schemaInheritedStoryInputKeys(plan:MvuSchemaStoryPlan):{
  terminal:string;work:string;snapshot:string;phaseB:string;executionStart?:string
} {
  const sid=plan.base.sessionId,{currency,receipt}=plan.scope,checkpoint=receipt.checkpoint
  return {
    get terminal(){return inputCompletionKey(sid,currency.preparationId)},
    get work(){return `${sid}__native-input-v2-work-${recordSha256(checkpoint.refs)}`},
    get snapshot(){return currency.snapshot!.key},
    get phaseB(){return `${sid}__phaseb-${checkpoint.actualTurn}`},
    ...(plan.schemaVersion===13&&plan.executionStart?{executionStart:plan.executionStart.key}:{}),
  }
}

export function schemaInheritedStoryStopRows(sid:string,branch:MvuSchemaInheritedStoryDeps['branch']) {
  const prefix=`${sid}__native-input-v2-stop-`
  return [...branch.entriesPrefix?.(prefix)??branch.entries(prefix)].filter(([key])=>key.startsWith(prefix))
}

export function schemaInheritedStoryPhaseCurrent(value:unknown,plan:MvuSchemaStoryPlan):value is Record<string,unknown> {
  return object(value)&&value.state==='completed'&&value.sessionId===plan.base.sessionId
    &&value.turnId===plan.scope.receipt.checkpoint.actualTurn&&value.assistantSeq===plan.canonical.seq
}

function readStoryPlanFacts(request:MvuSchemaInheritedStoryPlanRequest,
  deps:MvuSchemaInheritedStoryDeps,mode:'inherited',parsedPlan:MvuSchemaStoryPlan):Pick<MvuSchemaInheritedStoryPlanFacts,'terminal'>
function readStoryPlanFacts(request:MvuSchemaInheritedStoryPlanRequest,
  deps:MvuSchemaInheritedStoryDeps,mode:'inherited'):MvuSchemaInheritedStoryPlanFacts
function readStoryPlanFacts(request:MvuSchemaInheritedStoryPlanRequest,
  deps:MvuSchemaInheritedStoryDeps,mode:'unpublished-tail'):MvuSchemaUnpublishedStoryPlanFacts
function readStoryPlanFacts(request:MvuSchemaInheritedStoryPlanRequest,
  deps:MvuSchemaInheritedStoryDeps,mode:StoryPlanReadMode,parsedPlan?:MvuSchemaStoryPlan):
  MvuSchemaUnpublishedStoryPlanFacts|Pick<MvuSchemaInheritedStoryPlanFacts,'terminal'> {
  try {
    exact(request,['ownerSessionId','ownerInheritedEventCount','events','plan'])
    // Native owns the history data; this reader checks the consumed records and
    // their exact sequence/receipt relationships without a second input budget.
    const sid=request.ownerSessionId,events=request.events
    if(!id(sid)||!integer(request.ownerInheritedEventCount)||!Array.isArray(events)
      ||request.ownerInheritedEventCount>events.length||events.length>100000)fail()
    // The validated event already owns this plan's pure DATA grammar. Public
    // raw-plan readers still enter the complete parser here.
    const plan=parsedPlan??validateMvuSchemaStoryPlan(request.plan)
    const {scope}=plan,{currency,receipt}=scope,checkpoint=receipt.checkpoint
    if(plan.base.sessionId!==sid||checkpoint.sessionId!==sid||receipt.turnEndSeq>=events.length
      ||plan.initialCut.nativeCut>events.length
      ||plan.initialCut.nativePrefixSha256!==sessionRecordPrefixSha256(events,plan.initialCut.nativeCut))fail()
    const inputKeys=schemaInheritedStoryInputKeys(plan)
    const terminalKey=inputKeys.terminal,rawTerminal=read(deps.branch,terminalKey)
    exact(rawTerminal,['schemaVersion','encoding','sessionId','scope','plan','status','recordSha256'],['settlement','code'])
    const terminal=readInputCompletion({get:key=>key===terminalKey?rawTerminal:undefined},sid,currency.preparationId)
    if(!terminal||!same(terminal.scope,scope))fail()
    if(terminal.plan.kind==='schema-reference') {
      if(!same(terminal.plan,schemaCompletionRef(plan)))fail()
    } else {
      // Legacy and unresolved terminals still own an inline plan.
      if(terminal.plan.kind!=='schema-numerical'||terminal.plan.plan?.planSha256!==plan.planSha256)fail()
      exact(terminal.plan,['kind','plan'])
    }
    if(terminal.status==='pending') {
      if(Object.hasOwn(rawTerminal,'code')||Object.hasOwn(rawTerminal,'settlement'))fail()
    } else if(terminal.status==='settled') {
      if(Object.hasOwn(rawTerminal,'code')||!Object.hasOwn(rawTerminal,'settlement'))fail()
      // Published-history callers compare against the validated settlement row.
      if(!parsedPlan)terminalSettlement(terminal.settlement,plan)
    } else {
      if(typeof terminal.code!=='string'||!/^[A-Z][A-Z0-9_]{0,63}$/.test(terminal.code))fail()
      if(Object.hasOwn(rawTerminal,'settlement'))terminalSettlement(terminal.settlement,plan)
    }
    const workKey=inputKeys.work
    const work=workFacts(read(deps.branch,workKey),sid,terminal,mode)
    const expectedCurrency:InputPreparationCurrency={schemaVersion:2,preparationId:work.preparationId,
      credentialSha256:work.credentialSha256,receiptGeneration:work.receiptGeneration,
      attemptGeneration:work.attemptGeneration,source:work.source,snapshot:work.attempt.snapshot}
    if(!same(expectedCurrency,currency)||!same(work.checkpoint,checkpoint)||!same(work.refs,checkpoint.refs)
      ||!same(work.preparation,checkpoint.preparation)||work.attempt.turn!==checkpoint.actualTurn
      ||work.source.kind!=='story'||work.source.sourceSha256!==plan.base.sourceSha256
      ||work.source.headRef?.kind!=='schema-head'||work.source.headRef.sha256!==plan.base.stateSnapshotSha256)fail()
    // Native admission owns work/ref uniqueness. This reader consumes the
    // exact original work above and durable stops that can revoke it.
    for(const [,row] of schemaInheritedStoryStopRows(sid,deps.branch)) {
      inspect(row)
      if(!object(row)||!Array.isArray(row.refs))fail()
      if(row.refs.some(ref=>work.refs.some(owned=>same(ref,owned)))
        ||object(row.notice)&&object(row.notice.preparation)&&same(row.notice.preparation,work.preparation))fail()
    }
    const snapshotKey=inputKeys.snapshot,snapshot=read(deps.branch,snapshotKey) as Record<string,unknown>
    if(!inputSnapshotReferenceCurrent({get:key=>key===snapshotKey?snapshot:undefined},sid,currency))fail()
    if(snapshot.branchId!==sid||snapshot.turnId!==checkpoint.actualTurn
      ||!same(snapshot.numericalState,plan.base))fail()
    if(plan.schemaVersion===13&&plan.executionStart) {
      const {schemaVersion:_version,encoding:_encoding,scope:_scope,candidate:_candidate,planSha256:_hash,
        executionStart,maintenance,randomSeed,selectors,...execution}=plan
      // The published plan already validated the entire execution frame. Rebuild
      // its original start with the observed work and compare the stored row once.
      const start=sealMvuSchemaStoryStart({...execution,work:{sessionId:sid,workKey,currency,
        refs:work.refs,checkpoint}})
      if(executionStart.key!==mvuSchemaStoryStartKey(sid,currency.preparationId,plan.canonical.seq)
        ||executionStart.sha256!==start.startSha256||randomSeed!==start.randomSeed
        ||!isDeepStrictEqual(selectors,start.selectors)||!isDeepStrictEqual(maintenance?.basis.prepared.start,executionStart)
        ||!isDeepStrictEqual(read(deps.branch,executionStart.key),start))fail()
    }
    const phaseKey=inputKeys.phaseB,phaseB=read(deps.branch,phaseKey)
    if(!schemaInheritedStoryPhaseCurrent(phaseB,plan))fail()
    const canonical=deps.readProjectedCanonical(events.slice(0,receipt.turnEndSeq+1),checkpoint.actualTurn)
    inspect(canonical)
    if(!canonical)fail()
    const projected=frozen(canonical),{narrative:_narrative,...nativeCanonical}=plan.canonical
    if(!same(projected,{seq:plan.canonical.seq,messageId:plan.canonical.messageId,
      versionSha256:plan.canonical.versionSha256,narrative:plan.canonical.narrative})
      ||!verifyInheritedCompletedFact({ownerSessionId:sid,ownerInheritedEventCount:request.ownerInheritedEventCount,
        events,receipt,canonical:nativeCanonical},
      {readProjectedCanonical:()=>projected,editProtocol:deps.editProtocol}))fail()
    // Replaying an already published story only consumes its settlement.
    // The standalone plan readers still publish evidence for their callers.
    if(parsedPlan)return {terminal}
    const refs={terminal:{key:terminalKey,sha256:recordSha256(rawTerminal)},
      work:{key:workKey,sha256:recordSha256(work)},snapshot:{key:snapshotKey,sha256:currency.snapshot.sha256},
      phaseB:{key:phaseKey,sha256:recordSha256(phaseB)}}
    return frozen({plan,terminal,work,snapshot,phaseB,refs})
  } catch {return fail()}
}

/** Durable preparation and actual completed Native work prove recorded inputs.
 * This inherited/publication contract still requires active work without a
 * stop, even when its recorded terminal plan is pending or unknown. */
export function readMvuSchemaInheritedStoryPlanFacts(request:MvuSchemaInheritedStoryPlanRequest,
  deps:MvuSchemaInheritedStoryDeps):MvuSchemaInheritedStoryPlanFacts {
  return readStoryPlanFacts(request,deps,'inherited')
}

/** Read-only unpublished history additionally recognizes the exact unknown
 * publication failure. All Source, checkpoint, row and real Native completion
 * proofs remain required; neither this result nor its code restores an owner. */
export function readMvuSchemaUnpublishedStoryPlanFacts(request:MvuSchemaInheritedStoryPlanRequest,
  deps:MvuSchemaInheritedStoryDeps):MvuSchemaUnpublishedStoryPlanFacts {
  return readStoryPlanFacts(request,deps,'unpublished-tail')
}

export function readMvuSchemaInheritedStoryFacts(request:MvuSchemaInheritedStoryRequest,
  deps:MvuSchemaInheritedStoryDeps):Pick<MvuSchemaInheritedStoryFacts,'event'|'terminal'|'settlement'> {
  try {
    exact(request,['ownerSessionId','ownerInheritedEventCount','events','eventKey','event'])
    const event=validateMvuSchemaStoryEvent(request.event),sid=request.ownerSessionId
    if(event.sessionId!==sid||request.eventKey!==mvuSchemaStoryEventKey(sid,event.eventId)
      ||event.frontier.nativeCut>request.events.length)fail()
    const facts=readStoryPlanFacts({ownerSessionId:sid,
      ownerInheritedEventCount:request.ownerInheritedEventCount,events:request.events,plan:event.plan},deps,'inherited',event.plan)
    const settlementKey=mvuSchemaStorySettlementKey(sid,event.plan.planSha256)
    const settlement=validateMvuSchemaStorySettlement(read(deps.status,settlementKey) as MvuSchemaStorySettlementV2,event)
    const settlementSha256=recordSha256(settlement)
    if(facts.terminal.status!=='settled'||recordSha256(facts.terminal.settlement)!==settlementSha256)fail()
    return {event,terminal:facts.terminal,settlement}
  } catch {return fail()}
}

export interface MvuSchemaInheritedOpeningRequest extends SchemaOpeningRootFacts {
  events:readonly MvuInheritedPrefixEvent[]
}
/** Original program opening in this exact frozen prefix. Original Source and
 * author execution are verified separately; projected edits cannot stand in
 * for its one immutable Native append receipt. */
export function verifyMvuSchemaInheritedOpeningFacts(request:MvuSchemaInheritedOpeningRequest,
  deps:{projectPrefix:WorldlineMessageEdits['projectPrefix'];projections?:readonly SessionMessageProjection[]}):boolean {
  try {
    exact(request,['intent','preparation','plan','native','event','head','events'])
    const {events,...rootInput}=request,root=validateSchemaOpeningRootFacts(rootInput),{intent,event,head}=root
    // Native owns the transcript. The opening receipt covers its own turn;
    // later narrative has no descriptor-size limit and can only retire it by edit.
    if(!Array.isArray(events))return false
    if(event.native.kind==='generated') {
      const native=event.native,birth=request.preparation.birth
      if(birth.kind!=='generated'||!deps.projections)return false
      const checked=inspectNativeOpeningGenerationObservationV1({id:intent.sessionId,
        inheritedEventCount:birth.basis.branch.inheritedEventCount,events:events as readonly SessionEvent[]},
      birth.owner.identity,deps.projections),domain=(intent as unknown as {domainReceipt?:unknown}).domainReceipt
      return checked.kind==='complete'&&!!checked.receiptEvent&&!!checked.closingAck
        &&same(checked.receipt,native.receipt)&&checked.closingAck.data.ownerReceiptSha256===recordSha256(domain)
        &&!deps.projectPrefix(events as readonly StoryEvent[]).projectedMessageAt(native.canonical.seq)
    }
    if(!verifyMvuSchemaOpeningFacts(intent as OpeningIntentV5,event,head))return false
    const receipt=event.native.receipt,identity=event.plan.identity
    if(receipt.flushed!==true||receipt.sessionId!==identity.sessionId||receipt.turnEndSeq>=events.length)return false
    const start=events[receipt.turnStartSeq],body=events[receipt.assistantSeq],end=events[receipt.turnEndSeq]
    if(start?.seq!==receipt.turnStartSeq||body?.seq!==receipt.assistantSeq||end?.seq!==receipt.turnEndSeq
      ||!object(start.data)||!object(body.data)||!object(end.data))return false
    const message=body.data.message
    const marker={schemaVersion:1,operationId:identity.operationId,messageId:identity.messageId,
      producer:'dsh-nexttavern',origin:`card-opening:${identity.source.importId}`,textSha256:identity.renderedSha256}
    const source={kind:'programmatic',schemaVersion:1,producer:'dsh-nexttavern',
      origin:`card-opening:${identity.source.importId}`,operationId:identity.operationId}
    if(start.type!=='turn/start'||!same(start.data.programmatic,marker)||start.data.turn!==receipt.turn
      ||body.type!=='assistant/message'||body.data.turn!==receipt.turn||body.data.step!==1
      ||!object(message)||message.id!==identity.messageId||message.role!=='assistant'||!same(message.source,source)
      ||!same(message.content,[{type:'text',text:intent.renderedText}])||sha256(intent.renderedText)!==identity.renderedSha256
      ||!same(body.data.stream,[])||recordSha256(body)!==receipt.messageVersion.eventSha256
      ||end.type!=='turn/end'||end.data.turn!==receipt.turn||!same(end.data.reason,{kind:'completed'}))return false
    const span=events.slice(start.seq,end.seq+1)
    const stepStarts=span.filter(row=>row.type==='step/start'),stepEnds=span.filter(row=>row.type==='step/end')
    if(stepStarts.length!==1||stepEnds.length!==1)return false
    const stepStart=stepStarts[0]!,stepEnd=stepEnds[0]!
    if(!object(stepStart.data)||!object(stepEnd.data)
      ||!(start.seq<stepStart.seq&&stepStart.seq<body.seq&&body.seq<stepEnd.seq&&stepEnd.seq<end.seq)
      ||stepStart.data.turn!==receipt.turn||stepEnd.data.turn!==receipt.turn
      ||stepStart.data.step!==1||stepEnd.data.step!==1
      ||span.filter(row=>row.type==='turn/start').length!==1||span.filter(row=>row.type==='turn/end').length!==1
      ||span.filter(row=>row.type==='assistant/message').length!==1
      ||span.some(row=>!['turn/start','step/start','system/message','assistant/message','step/end','turn/end'].includes(row.type)))return false
    // Prove the original completed copy at its own Native cut. Later context
    // replacement can retire it from Main without changing that receipt;
    // visibility does not decide whether the retained opening was edited.
    const projected=deps.projectPrefix(events.slice(0,receipt.turnEndSeq+1) as readonly StoryEvent[])
    return !projected.projectedMessageAt(body.seq)
      &&!events.some(row=>row.type==='roleplay/message-edit'&&object(row.data)
        &&(row.data.targetSeq===body.seq||row.data.messageId===identity.messageId))
  } catch {return false}
}
