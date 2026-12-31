/** Owner of Core permissions over actual Native input work. The detached
 * row registry explains complete writer output; it grants no execution right.
 * No input queue, model classification or Source lock belongs here. */
import {createHash, randomUUID} from 'node:crypto'
import {createRoleplayInputContinuation} from './roleplay-input-continuation.js'
import {createRoleplayInputCompletion,readInputCompletion,inputCompletionKey} from './roleplay-input-completion.js'
import {createRoleplayInputMaterialOwnerV1} from './roleplay-input-material.js'
import {recordSha256} from './roleplay-data.js'
import {readColdNonNumericalInputBranchRowFactsV1} from './roleplay-input-cold-row-facts.js'
import type {ColdInputMaterialHistoryV1,ColdNonNumericalInputBranchRowFactV1}
  from './roleplay-input-cold-row-facts.js'
export type {ColdInputMaterialHistoryV1,ColdNonNumericalInputBranchRowFactV1}
  from './roleplay-input-cold-row-facts.js'
import type {RoleplayInputMaterialDependenciesV1,RoleplayInputMaterialScopeV1,
  RoleplayInputMaterialScopeInputV1,RoleplayPhaseAStageV1} from './roleplay-input-material.js'
import type {Session as NativeSession, SessionEvent} from 'dsh-nexttavern-native-session'
import {sessionHistoryCut} from './session-history.js'
import type {DomainChanged} from '@deepseek-ai/dsh-storage-domain'
import type {InputCompletionProcessor,InputCompletionScope,InputCompletionRecord} from './roleplay-input-completion.js'
import type {MvuStateTerminalIntent} from './roleplay-mvu-state.js'
import type {OwnedContinuationResult} from './roleplay-input-continuation.js'
import type {NativePersonaReceiptV1} from './roleplay-native-persona-types.js'
import type {TavernLoreEditReceiptV1,TavernLoreMutationReceiptV2} from './roleplay-tavern-lore-edits-types.js'
import type {taskPhaseMessage} from './tavern-task-context.js'
import type {NativeInputAdmissionAgentV2, NativeInputAdmissionHookV2, NativeInputAdmissionCheckV2,
  NativeDurableInputWorkReceiptV1,NativeCompletedInputWorkReceiptV1, NativeInputRefusalBeforeFirstStepV1, NativeInputRef, NativePreparationReceiptV1,
  NativeInputStopNoticeV1, NativeInputBlocked, NativeInputLinkV1, NativeProviderFailedInputWorkV1}
  from 'dsh-nexttavern-native-agent-loop'

export interface InputClosingView {
  agent:NativeInputAdmissionAgentV2
  session:NativeInputAdmissionAgentV2['session']
  signal:AbortSignal
  scope:InputCompletionScope
  current():boolean
}
/** Successfully checked historical DATA, never a publisher credential. Its
 * actual completion owner revokes it on changes to the exact consumed facts. */
export interface InputConsumedDataProof {
  current():boolean
  dispose():void
}
export type CaptureInputConsumedDataProof=(scope:InputCompletionScope,plan:InputCompletionRecord['plan'],
  settlement:unknown,onInvalidate:()=>void)=>InputConsumedDataProof|undefined

export const ROLEPLAY_INPUT_NAMESPACE = 'nexttavern.roleplay.input.v2'
/** Diagnostic identity of the current actual Native refs, never replay authority. */
export interface RoleplayInputRecoveryDiagnosticV1 {
  schemaVersion:1
  revision:string
  preparationId:string
  receiptGeneration:number
  attemptGeneration:number
  refs:readonly NativeInputRef[]
  startSeq?:number
  status:'created'|'active'|'stopped'|'unknown'
  sourceKind:InputSourceObservation['kind']
  stop:{status:'terminal'|'unknown';code:string|null}|null
}
export interface InputPreparationTable {
  get(key: string): unknown
  versionOf?(key: string, value: unknown): object | undefined
  put(key: string, value: Record<string, unknown>): Promise<unknown>
  entries(exactPrefix?:string): Iterable<[string, unknown]>
  entriesPrefix?(prefix:string|readonly string[]):Iterable<[string,unknown]>
}
/** Exact explanatory output of this process's real input writer. These rows
 * grant no claim, dispatch, readiness, Source currency or execution right. */
export interface OwnedNonNumericalInputBranchRowFactV1 {
  readonly key:string
  readonly value:Readonly<Record<string,unknown>>
  readonly sha256:string
  readonly kind:'input-work'|'input-current'|'input-stop'|'input-material-snapshot'|'input-material-plan'|'input-material-journal'
  readonly phase:'writing'|'written'
}
export type InputHeadRef = {kind: 'numerical-head' | 'schema-head' | 'plain-absence' | 'prompt-template-only-domain'
  | 'inherited-prompt-domain' | 'prompt-program-domain' | 'prompt-program-inherited-domain'; sha256: string}
export type InputObservation =
  | {kind: 'legacy'; sourceSha256: string; reason: string}
  | {kind: 'management'; sourceSha256: string; reason: string}
  | {kind: 'story'; sourceSha256: string; headRef?: InputHeadRef; absenceScopeRef?: InputHeadRef}
export type InputSourceObservation = InputObservation
export interface InputPreparationSnapshotRef {
  key: string
  sha256: string
}
export interface InputTransitionProof {
  callId: string
  playerRef: NativeInputRef
  sourceProofSha256: string
  channel: 'chat-attachment' | 'workspace'
  requestId: string
  sourceSha256: string
  rawSourceSha256: string
}
export interface InputTransitionJob {
  jobId: string
  jobGeneration: string
  requestId: string
  rawSourceSha256: string
}
export interface InputLegacyMergeReference {
  schemaVersion:1
  kind:'semantic-merge-source'
  importId:string
  normalizedSha256:string
}
export interface InputTransitionActivationProof {
  importId: string
  transactionId: string
  oldPointerSha256: string
  writeDigests: Readonly<Record<string, string>>
}
export interface InputTransitionActivation extends InputTransitionActivationProof {
  sourceSha256: string
}
export interface InputPreparationCurrency {
  schemaVersion: 2
  preparationId: string
  credentialSha256: string
  receiptGeneration: number
  attemptGeneration: number
  source: InputSourceObservation
  snapshot?: InputPreparationSnapshotRef
}
export interface RoleplayInputStep {
  /** Opaque hot authority; reconstructed JSON is never an accepted step. */
  readonly currency: InputPreparationCurrency
  readonly kind: InputSourceObservation['kind'] | 'maintenance'
}
export type RoleplayInputSourceDataReceiptV1=NativePersonaReceiptV1|TavernLoreEditReceiptV1|TavernLoreMutationReceiptV2
  |import('./roleplay-author-worldbook-types.js').AuthorWorldbookReceiptV1
  |import('./community-preset-types.js').CommunityAuthorPresetReceiptV1
export interface RoleplayInputSourceDataOriginV1 {
  readonly invocationId:string
  readonly programSha256:string
  readonly realmId:string
  readonly groupId:string
}
interface InputSourceDataPublicationV1 {
  readonly from:InputSourceObservation
  readonly to:InputSourceObservation
  readonly origin:RoleplayInputSourceDataOriginV1
  readonly receipt:RoleplayInputSourceDataReceiptV1
}
/** Hot handoff between the actual generation and its canonical DATA writers.
 * Neither the guest nor a stored receipt can reconstruct this window. */
export interface RoleplayInputSourceDataWindowV1 {
  begin(origin:RoleplayInputSourceDataOriginV1):{
    publish(to:InputSourceObservation,receipt:RoleplayInputSourceDataReceiptV1):void
    reject():void
  }|undefined
  accept():Promise<boolean>
}
export interface RoleplayInputTransitionReservation {
  readonly reservationId: string
  readonly preparationId: string
  readonly proof: InputTransitionProof
}
export type InputSnapshotBinding = InputPreparationCurrency
export type InputStep = RoleplayInputStep
export interface InputView {
  preparationId: string
  receiptGeneration: number
  kind: InputObservation['kind'] | 'maintenance'
  status: Work['status']
  checkpoint?: NativeDurableInputWorkReceiptV1
  attemptGeneration: number
  currency?: InputPreparationCurrency
  prepared: boolean
  refs: readonly NativeInputRef[]
}
/** Detached facts of the real stored Native work, not a recovered claim or
 * closing permission. The Native checkpoint selects its exact original row. */
export interface RoleplaySchemaStoryWorkV1 {
  readonly sessionId:string
  readonly workKey:string
  readonly currency:InputPreparationCurrency
  readonly refs:readonly NativeInputRef[]
  readonly checkpoint:NativeDurableInputWorkReceiptV1
}
/** Captured only from the live binder's actual Native turn. The work member
 * describes its inputs; current() retains the private execution permission. */
export interface RoleplaySchemaStoryExecutionOwnerV1 {
  readonly session:NativeSession
  readonly work:RoleplaySchemaStoryWorkV1
  readonly signal:AbortSignal
  current():boolean
}
export interface RoleplayNewInputWorkV1 {
  readonly sessionId:string
  readonly preparationId:string
  readonly credentialSha256:string
  readonly receiptGeneration:number
  readonly refs:readonly NativeInputRef[]
  readonly source:InputSourceObservation
}
export type InputTransitionResult = {kind: 'acknowledged'} | {kind: 'unknown'; code: string}
export interface RoleplayInputTransitionLease {
  readonly reservationId: string
  reserve(proof: InputTransitionProof): Promise<void>
  bindJob(job: InputTransitionJob): Promise<void>
  prepareActivation(proof: InputTransitionActivationProof): Promise<void>
  delegateLegacy(proof: InputTransitionProof,merge?:InputLegacyMergeReference): Promise<void>
  commit(activation: InputTransitionActivation): Promise<InputTransitionResult>
  checkActivation(): void
  getActivationProof(): InputTransitionActivationProof | undefined
  isLegacy(): boolean
  rejectSource(code?: string): Promise<void>
  fail(code: string): Promise<unknown>
}
export interface RoleplayInputBinding {
  beginStep(input: {turn: number; step: number; signal: AbortSignal; legacyPreparationId?: string}): Promise<RoleplayInputStep>
  checkCurrency(step: RoleplayInputStep): {kind: 'allow'} | {kind: 'blocked'; code: string}
  completeWithoutRequest(step: RoleplayInputStep): void
  prepare(step: RoleplayInputStep, snapshot?: InputPreparationSnapshotRef): Promise<InputPreparationCurrency>
  /** Stage data for the exact hot step; this never marks the Work prepared. */
  stagePhaseA(step:RoleplayInputStep,candidate:RoleplayPhaseAStageV1):boolean
  checkSnapshot(currency: InputPreparationCurrency): {kind: 'allow'} | {kind: 'blocked'; code: string}
  checkAttempt(currency: InputPreparationCurrency): {kind: 'allow'} | {kind: 'blocked'; code: string}
  persistedCurrency(): InputPreparationCurrency | undefined
  currentStep(): RoleplayInputStep | undefined
  captureSchemaStoryExecutionOwner(turn:number,signal:AbortSignal):RoleplaySchemaStoryExecutionOwnerV1|undefined
  withCurrentMaterial?<T>(step:RoleplayInputStep,
    read:(material:import('./roleplay-tavern-prompt-types.js').TavernRenderedAuthorMaterialV1)=>T):T|undefined
  releaseMaterialStep?(turn:number,step:number):void
  /** Actual checked claim Source before pre-step, not step/provider readiness. */
  readClaimedInputSource(): InputSourceObservation | undefined
  /** Already checked Native maintenance input; assembly does not create authority. */
  readClaimedMaintenanceInput(): ClaimedMaintenanceInput | undefined
  readClaimedMessages():NativeInputAdmissionCheckV2['claim']['messages']|undefined
  existingTransition(): {lease: RoleplayInputTransitionLease; proof: InputTransitionProof;
    legacyRecord?:InputLegacyMergeReference} | undefined
  originalMessages(step: RoleplayInputStep): NativeInputAdmissionCheckV2['claim']['messages']
  steerOwnedContinuation(message:ReturnType<typeof taskPhaseMessage>,turn:number):OwnedContinuationResult
  checkHistoricalTaskCurrency(currency: InputPreparationCurrency): {kind: 'allow'} | {kind: 'blocked'; code: string}
  checkHistoricalSnapshot(currency: InputPreparationCurrency): {kind: 'allow'} | {kind: 'blocked'; code: string}
  historicalCurrency(currency: InputPreparationCurrency): InputPreparationCurrency | undefined
  beginTransition(step: RoleplayInputStep, actualCall: {callId: string; playerRef: NativeInputRef}): RoleplayInputTransitionLease
  commitTransition(reservation: RoleplayInputTransitionReservation, activation: InputTransitionActivation): Promise<InputTransitionResult>
  current(): InputView | undefined
  dispose(): void
}
export interface ClaimedMaintenanceInput {
  readonly turn:number
  readonly messages:NativeInputAdmissionCheckV2['claim']['messages']
}
export interface InputTransitionState {
  reservation: RoleplayInputTransitionReservation
  from: InputSourceObservation
  status: 'revoked' | 'reserved' | 'job-bound' | 'activation-prepared' | 'committed' | 'legacy-delegated' | 'source-rejected' | 'unknown'
  job?: InputTransitionJob
  legacyRecord?:InputLegacyMergeReference
  activationProof?: InputTransitionActivationProof
  activation?: InputTransitionActivation
  to?: InputSourceObservation
}
type Transition=InputTransitionState
interface UnclaimedInputRefusal {
  schemaVersion:1
  kind:'unclaimed-native-refusal'
  code:string
  refsSha256:string
  throughSeq:number
  historyPrefixSha256:string
  proofSha256:string
}
interface ClaimedInputRefusal {
  schemaVersion:1
  kind:'claimed-native-refusal'
  native:NativeInputRefusalBeforeFirstStepV1
}
interface Work extends Record<string, unknown> {
  schemaVersion: 2
  namespace: typeof ROLEPLAY_INPUT_NAMESPACE
  sessionId: string
  branchId: string
  preparationId: string
  receiptGeneration: number
  refs: readonly NativeInputRef[]
  credentialSha256: string
  preparation: NativePreparationReceiptV1
  status: 'created' | 'active' | 'stopped' | 'unknown'
  source: InputSourceObservation
  sourceDataSuccessors?:{schemaVersion:1;encoding:'native-input-source-data-successors-v1';
    publications:readonly InputSourceDataPublicationV1[]}
  attemptGeneration: number
  attempt?: {turn: number; step: number; prepared: boolean; legacyPreparationId?: string;
    snapshot?: InputPreparationSnapshotRef}
  checkpoint?: NativeDurableInputWorkReceiptV1
  /** Frozen at creation, before Native claim/checkpoint. Cold admission must
   * not reinterpret an unfinished numerical work as an ordinary input. */
  terminalRequired?:true
  /** A live admission refused before any Native claim. Missing checkpoint
   * alone is never evidence of this disposition. */
  unclaimedRefusal?:UnclaimedInputRefusal
  claimedRefusal?:ClaimedInputRefusal
  providerFailure?:NativeProviderFailedInputWorkV1
  transition?: Transition
  stop?: {status: 'terminal' | 'unknown'; notice?: NativeInputStopNoticeV1; code?: string}
}
const canonical = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (value && typeof value === 'object') return `{${Object.keys(value).sort()
    .filter(key => (value as Record<string, unknown>)[key] !== undefined)
    .map(key => `${JSON.stringify(key)}:${canonical((value as Record<string, unknown>)[key])}`).join(',')}}`
  return JSON.stringify(value) ?? 'null'
}
const digest = (value: unknown) => createHash('sha256').update(canonical(value)).digest('hex')
const equal = (a: unknown, b: unknown) => canonical(a) === canonical(b)
const clone = <T>(value: T): T => structuredClone(value)
const prefix = (sessionId: string) => `${sessionId}__native-input-v2-`
const workKey = (sessionId: string, refs: readonly NativeInputRef[]) => `${prefix(sessionId)}work-${digest(refs)}`
const currentKey = (sessionId: string) => `${prefix(sessionId)}current`
const blocked = (code: string) => ({kind: 'blocked' as const, code})
const allowed = {kind: 'allow' as const}
type AdmissionDecision=Awaited<ReturnType<NativeInputAdmissionHookV2['admit']>>
function fail(code: string): never {throw new Error(code)}
const sha = (value: string) => /^[a-f0-9]{64}$/.test(value)
const boundedId = (value: string) => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(value)
// Match the import transaction's existing CAS encoding for an absent record.
const recordDigest = (value: string) => value === 'missing' || sha(value)
/** A complete writer-owned row includes its own keys, even keys whose values
 * do not change JSON SHA. Read descriptors so accessors are never invoked. */
function sameOwnedRowData(actual:unknown,expected:unknown):boolean {
  if(Object.is(actual,expected))return true
  if(!actual||!expected||typeof actual!=='object'||typeof expected!=='object')return false
  if(Array.isArray(actual)!==Array.isArray(expected))return false
  if(!Array.isArray(actual)&&![Object.prototype,null].includes(Object.getPrototypeOf(actual)))return false
  const actualKeys=Reflect.ownKeys(actual),expectedKeys=Reflect.ownKeys(expected)
  if(actualKeys.length!==expectedKeys.length)return false
  const actualDescriptors=Object.getOwnPropertyDescriptors(actual),expectedDescriptors=Object.getOwnPropertyDescriptors(expected)
  return expectedKeys.every(key=>{
    if(typeof key!=='string')return false
    const left=actualDescriptors[key],right=expectedDescriptors[key]
    return !!left&&!!right&&'value' in left&&'value' in right&&left.enumerable===right.enumerable
      &&sameOwnedRowData(left.value,right.value)
  })
}
function freezeOwnedRowData<T>(value:T):T {
  if(value&&typeof value==='object') {
    for(const child of Object.values(value))freezeOwnedRowData(child)
    Object.freeze(value)
  }
  return value
}
/** Classification of the already captured typed observation, never a live
 * Source read or a replacement for observeExact/currency/terminal checks. */
function nonNumericalSource(source:InputSourceObservation):boolean {
  if(!sha(source.sourceSha256))return false
  if(source.kind==='legacy'||source.kind==='management') {
    return typeof source.reason==='string'&&source.reason.length>0
      &&Object.keys(source).every(key=>['kind','sourceSha256','reason'].includes(key))
  }
  const absence=source.absenceScopeRef
  return source.kind==='story'&&source.headRef===undefined&&!!absence&&sha(absence.sha256)
    &&['plain-absence','prompt-template-only-domain','inherited-prompt-domain','prompt-program-domain',
      'prompt-program-inherited-domain'].includes(absence.kind)
    &&Object.keys(source).every(key=>['kind','sourceSha256','headRef','absenceScopeRef'].includes(key))
    &&Object.keys(absence).length===2&&Object.keys(absence).every(key=>['kind','sha256'].includes(key))
}
const identityOf = (work: Work) => ({schemaVersion: 2, namespace: work.namespace, sessionId: work.sessionId,
  branchId: work.branchId, preparationId: work.preparationId, receiptGeneration: work.receiptGeneration, refs: work.refs,
  ...(work.terminalRequired?{terminalRequired:true}:{})})
const currencyOfStored=(work:Work):InputPreparationCurrency=>({schemaVersion:2,
  preparationId:work.preparationId,credentialSha256:work.credentialSha256,receiptGeneration:work.receiptGeneration,
  attemptGeneration:work.attemptGeneration,source:clone(work.source),
  ...(work.attempt?.snapshot?{snapshot:clone(work.attempt.snapshot)}:{})})
const refusalSeal=(work:Work,proof:Omit<UnclaimedInputRefusal,'proofSha256'>)=>digest({
  preparationId:work.preparationId,credentialSha256:work.credentialSha256,...proof})
const validRefusal=(work:Work):boolean=>{
  const proof=work.unclaimedRefusal
  if(!proof)return false
  const {proofSha256,...payload}=proof
  return proof.schemaVersion===1&&proof.kind==='unclaimed-native-refusal'
    &&typeof proof.code==='string'&&/^[A-Z][A-Z0-9_]{0,63}$/.test(proof.code)
    &&proof.refsSha256===digest(work.refs)&&Number.isSafeInteger(proof.throughSeq)&&proof.throughSeq>=0
    &&sha(proof.historyPrefixSha256)&&proofSha256===refusalSeal(work,payload)
}
const archivedProviderFailure=(work:Work):boolean=>{
  const failure=work.providerFailure
  return !!failure&&work.terminalRequired===true&&work.status==='stopped'&&work.stop?.status==='terminal'
    &&!work.transition&&failure.schemaVersion===1&&!!work.checkpoint&&equal(failure.checkpoint,work.checkpoint)
    &&Number.isSafeInteger(failure.turnEndSeq)&&failure.turnEndSeq>failure.checkpoint.firstStepStartSeq
    &&sha(failure.turnEndSha256)
}
// A crash can leave the prepared work at "created" after Native flushed
// the refusal. Only an exact closed Native claim can retire either shape.
const mayRetireClaimedRefusal=(work:Work)=>work.terminalRequired&&!work.unclaimedRefusal&&!work.checkpoint&&!work.transition
  &&(work.status==='unknown'||work.status==='created')
const mayRetireClosedProviderFailure=(work:Work):work is Work&{checkpoint:NativeDurableInputWorkReceiptV1}=>
  work.terminalRequired===true&&!!work.checkpoint&&!work.providerFailure&&!work.transition
  &&(work.status==='unknown'&&work.stop?.code==='INPUT_COMPLETION_TURN_NOT_COMPLETED'
    ||work.status==='stopped'&&work.stop?.status==='terminal')
const isWork = (value: unknown, sessionId: string): value is Work => {
  const row = value as Work | undefined
  return !!row && row.schemaVersion === 2 && row.namespace === ROLEPLAY_INPUT_NAMESPACE
    && row.sessionId === sessionId && row.branchId === sessionId && typeof row.preparationId === 'string'
    && Number.isSafeInteger(row.receiptGeneration) && row.receiptGeneration > 0 && Array.isArray(row.refs)
    && row.refs.length > 0 && row.refs.every(ref => ref.sessionId === sessionId && sha(ref.messageSha256))
    && (row.terminalRequired===undefined||row.terminalRequired===true)
    && (row.sourceDataSuccessors===undefined||row.sourceDataSuccessors.schemaVersion===1
      &&row.sourceDataSuccessors.encoding==='native-input-source-data-successors-v1'
      &&Array.isArray(row.sourceDataSuccessors.publications))
    && (row.unclaimedRefusal===undefined||validRefusal(row))
    && (row.claimedRefusal===undefined||row.claimedRefusal.schemaVersion===1
      &&row.claimedRefusal.kind==='claimed-native-refusal')
    && (row.providerFailure===undefined||archivedProviderFailure(row))
    && row.credentialSha256 === digest(identityOf(row))
    && equal(row.preparation, {schemaVersion: 1, namespace: ROLEPLAY_INPUT_NAMESPACE,
      preparationKeySha256: digest({sessionId, preparationId: row.preparationId}), credentialSha256: row.credentialSha256})
}

export function createRoleplayInputPreparation<Session extends {id: string}>({table, observe, onError,completion,
  awaitMutationBarrier,mutationBlockCode,onMutationStop,preflightObservation,onClosingRelease,material,
  sessionForRowFacts,readColdMaterialHistory,readFacts,readDataInventory=read=>read(),
  onNewWork,onSourceDataSuccessor,onCheckpoint,onCompletedWork,observesCompletedWork,observeDomainChanges,captureConsumedProof}: {
  table: InputPreparationTable
  /** Only the actual new-Work path calls this, before its first durable save.
   * A restored or already pending Work never acquires a newer contract. */
  onNewWork?(work:RoleplayNewInputWorkV1):Promise<void>
  /** The same unprepared Native work has accepted its actual writer chain.
   * Dependent admissions update before the new opaque step is installed. */
  onSourceDataSuccessor?(work:RoleplayNewInputWorkV1,from:InputSourceObservation):Promise<void>
  onCheckpoint?(work:RoleplayNewInputWorkV1,receipt:NativeDurableInputWorkReceiptV1):Promise<void>
  onCompletedWork?(work:RoleplayNewInputWorkV1,receipt:NativeCompletedInputWorkReceiptV1):Promise<void>
  observesCompletedWork?(session:Session):boolean
  /** Trusted synchronous actual Source/head observation; never model intent. */
  observe(session: Session): InputSourceObservation | {kind:'blocked';code:string}
  /** Historical schema execution is verified outside this writer FIFO. The
   * following synchronous observation still checks the private view currency. */
  preflightObservation?(session:Session,signal:AbortSignal):Promise<void>
  onClosingRelease?(lease:object):void
  onError?(error: unknown): void
  completion?:InputCompletionProcessor
  /** Actual Core owner tracks durable row reads and Native history edits. */
  readFacts?<T>(sessionId:string,purpose:string,read:()=>T):T
  /** Index discovery belongs to this Domain-feed owner. Consumers capture
   * their exact completed records after the index has been refreshed. */
  readDataInventory?<T>(read:()=>T):T
  /** Actual same-domain durable row publications. The listener only marks
   * affected DATA dirty; the next admission read performs all validation. */
  observeDomainChanges?(listener:(change:DomainChanged)=>void):()=>void
  /** Returns only successfully checked, currently valid closed DATA. Exact
   * dependency invalidation synchronously calls onInvalidate; ordinary Native
   * append and current Source/head replacement do not recreate that history.
   * dispose ends this subscription. Absence retains the full original check. */
  captureConsumedProof?:CaptureInputConsumedDataProof
  /** Trusted program producer for the same actual Native v2 registration.
   * Author payloads, restored records and management tasks cannot select it. */
  material?:RoleplayInputMaterialDependenciesV1
  /** Root's actual Session owner lookup and Source-free material capture.
   * These explain historical local data; they cannot recreate a binder. */
  sessionForRowFacts?(sessionId:string):NativeSession|undefined
  readColdMaterialHistory?(session:NativeSession):ColdInputMaterialHistoryV1
  /** Await outside the owner FIFO/Source lock before admitting any new work. */
  awaitMutationBarrier?(session:Session,signal:AbortSignal):Promise<void>
  /** Only MVU_PLAYER_BUSY denotes a waitable live lease. Every other code is
   * a refusal, including durable pending/unknown facts; a barrier cannot heal it. */
  mutationBlockCode?(session:Session):string|undefined
  /** Actual Native stop revokes the manual lease before any awaited write. */
  onMutationStop?(session:Session,notice:NativeInputStopNoticeV1):void
}) {
  type LiveBinding=RoleplayInputBinding&{
    pendingRefusal(work:Work):string|undefined
    preTurnRefusal(requestId:string):string|undefined
  }
  const owners = new WeakMap<object, LiveBinding>()
  const closingViews=new WeakMap<object,InputClosingView>()
  // The input owner admits one Native Schema publication per session. Only
  // its lifetime is shared. Background titles must never hold up the story.
  const schemaPublications=new WeakMap<object,Promise<void>>()
  function beginSchemaPublication(session:object) {
    const {promise,resolve}=Promise.withResolvers<void>()
    schemaPublications.set(session,promise)
    return ()=>{
      if(schemaPublications.get(session)===promise)schemaPublications.delete(session)
      resolve()
    }
  }
  const leases = new Map<string, RoleplayInputTransitionLease>()
  const reservationLeases = new Map<string, RoleplayInputTransitionLease>()
  const sessionOwners = new Map<string, NativeInputAdmissionAgentV2>()
  const liveRevocations=new Map<string,Set<string>>()
  const terminalOwners=new Map<string,ReturnType<typeof createRoleplayInputCompletion>>()
  // Only the actual binding and durable Domain feed own this inventory.
  // Indexed rows are immutable DATA; no current pointer or detached snapshot
  // can register a claim, acknowledge a write or manufacture a closed proof.
  type ClosedRecord=NonNullable<ReturnType<typeof readInputCompletion>>
  interface TerminalWork {
    gate:TerminalGate
    key:string
    work:Work
    rows:Set<string>
    closed?:ClosedRecord
    proof?:InputConsumedDataProof
    structural:boolean
  }
  interface TerminalGate {
    agent:NativeInputAdmissionAgentV2 & {session:Session}
    session:Session
    initialized:boolean
    dirty:Set<string>
    works:Map<string,TerminalWork>
    workRefs:Map<string,Set<string>>
    workPreparations:Map<string,Set<string>>
    stops:Map<string,Set<string>>
    stopRefs:Map<string,Set<string>>
    unknownStops:Set<string>
    generations:Map<number,number>
    latestGeneration:number
    unknownWorks:Set<TerminalWork>
    malformed:Set<string>
    structural:Set<TerminalWork>
    consumed:Set<TerminalWork>
  }
  const terminalGates=new Map<string,TerminalGate>()
  const terminalRowReaders=new Map<string,Set<TerminalWork>>()
  const rowAddress=(table:string,key:string)=>table+'\0'+key
  interface ConsumedScopeFact {
    scope:InputCompletionScope
    session:Session
    agent:object
    dirty:boolean
    rows:readonly string[]
    listeners:Set<()=>void>
    current():boolean
    onInvalidated(notify:()=>void):()=>void
  }
  const consumedScopes=new Map<string,ConsumedScopeFact>()
  const consumedScopeRows=new Map<string,Set<ConsumedScopeFact>>()
  const invalidateConsumedScope=(fact:ConsumedScopeFact)=>{
    if(fact.dirty)return
    fact.dirty=true
    for(const row of fact.rows) {
      const readers=consumedScopeRows.get(row)
      readers?.delete(fact)
      if(!readers?.size)consumedScopeRows.delete(row)
    }
    for(const notify of fact.listeners)notify()
    fact.listeners.clear()
  }
  const invalidateConsumedScopes=(sid:string,preparations?:ReadonlySet<string>)=>{
    for(const [key,fact] of consumedScopes)if(fact.session.id===sid
      &&(!preparations||preparations.has(fact.scope.currency.preparationId))) {
      invalidateConsumedScope(fact);consumedScopes.delete(key)
    }
  }
  const forgetTerminalRows=(entry:TerminalWork)=>{
    entry.proof?.dispose();entry.proof=undefined
    for(const row of entry.rows) {
      const readers=terminalRowReaders.get(row)
      readers?.delete(entry)
      if(!readers?.size)terminalRowReaders.delete(row)
    }
    entry.rows.clear()
  }
  const watchTerminalRow=(entry:TerminalWork,table:string,key:string)=>{
    const row=rowAddress(table,key)
    entry.rows.add(row)
    let readers=terminalRowReaders.get(row)
    if(!readers)terminalRowReaders.set(row,readers=new Set())
    readers.add(entry)
  }
  const releaseTerminalGate=(sid:string)=>{
    invalidateConsumedScopes(sid)
    const gate=terminalGates.get(sid)
    if(!gate)return
    for(const entry of gate.works.values())forgetTerminalRows(entry)
    gate.works.clear();gate.workRefs.clear();gate.workPreparations.clear();gate.stops.clear();gate.stopRefs.clear()
    gate.dirty.clear();gate.malformed.clear();gate.unknownStops.clear();gate.unknownWorks.clear()
    gate.generations.clear();gate.structural.clear();gate.consumed.clear()
    terminalGates.delete(sid)
  }
  const unobserveDomain=observeDomainChanges?.(change=>{
    // Domain publishes only durable changes. Notifications never validate a
    // result, acknowledge a write or reopen a Native terminal transaction.
    for(const entry of terminalRowReaders.get(rowAddress(change.table,change.key))??[]) {
      entry.gate.dirty.add(entry.key)
    }
    for(const fact of consumedScopeRows.get(rowAddress(change.table,change.key))??[])invalidateConsumedScope(fact)
    if(change.table!=='branch')return
    const split=change.key.indexOf('__')
    if(split<1)return
    const sid=change.key.slice(0,split),gate=terminalGates.get(sid)
    // A late stop can invalidate the historical claim before its Work update
    // lands. New ordinary Work/head rows do not affect closed scope facts.
    if(change.key.startsWith(`${prefix(sid)}stop-`))invalidateConsumedScopes(sid)
    if(gate&&(change.key.startsWith(`${prefix(sid)}work-`)||change.key.startsWith(`${prefix(sid)}stop-`))) {
      gate.dirty.add(change.key)
    }
  })
  // Weak keys preserve actual Session identity across this binder's disposal.
  // Values contain detached data only; no Agent, Work closure or live checker.
  type OwnedRows={sessionId:string;rows:Map<string,OwnedNonNumericalInputBranchRowFactV1>;
    writtenPreimages:Map<string,OwnedNonNumericalInputBranchRowFactV1>}
  let ownedRows=new WeakMap<object,OwnedRows>(),ownedRowsDisposed=false
  const rowsFor=(session:Session):OwnedRows=>{
    let found=ownedRows.get(session)
    if(!found){found={sessionId:session.id,rows:new Map(),writtenPreimages:new Map()};ownedRows.set(session,found)}
    if(found.sessionId!==session.id)fail('INPUT_OWNED_ROW_SESSION_CHANGED')
    return found
  }
  const actualOwnedRow=(row:OwnedNonNumericalInputBranchRowFactV1):boolean=>{
    const actual=table.get(row.key)
    // The private writer row owns its digest; equality preserves the live edit check.
    return actual!==undefined&&actual!==null&&sameOwnedRowData(actual,row.value)
  }
  const registerPendingRow=(session:Session,row:OwnedNonNumericalInputBranchRowFactV1):void=>{
    const known=rowsFor(session),previous=known.rows.get(row.key)
    // An awaited put can still expose the previous confirmed bytes. Preserve
    // that DATA provenance until this exact pending write is confirmed.
    if(previous?.phase==='written')known.writtenPreimages.set(row.key,previous)
    known.rows.set(row.key,row)
  }
  const registerWriting=(session:Session,key:string,value:Record<string,unknown>,
    kind:OwnedNonNumericalInputBranchRowFactV1['kind']):OwnedNonNumericalInputBranchRowFactV1|undefined=>{
    if(ownedRowsDisposed)return
    const detached=freezeOwnedRowData(clone(value)),row=Object.freeze({key,value:detached,
      sha256:recordSha256(detached),kind,phase:'writing' as const})
    registerPendingRow(session,row)
    return row
  }
  const registerWritten=(session:Session,row:OwnedNonNumericalInputBranchRowFactV1|undefined):void=>{
    if(ownedRowsDisposed||!row||!actualOwnedRow(row))return
    const known=rowsFor(session),rows=known.rows,previous=rows.get(row.key)
    if(previous!==row)return
    rows.set(row.key,Object.freeze({...row,phase:'written' as const}))
    known.writtenPreimages.delete(row.key)
  }
  // A single writer orders this owner's records. It never invokes Source work
  // or waits Agent idle while holding this chain.
  let writes: Promise<unknown> = Promise.resolve()
  const enqueue = <T>(operation: () => Promise<T>): Promise<T> => {
    const next = writes.then(operation)
    writes = next.catch(() => {})
    return next
  }
  const report = (error: unknown) => {try {onError?.(error)} catch { /* Reporting cannot restore authority. */ }}
  const mutationCode=(session:Session)=>{
    try {return mutationBlockCode?.(session)}
    catch(error) {report(error);return 'INPUT_MUTATION_GATE_UNKNOWN'}
  }
  const waitForMutation=Symbol('owner-admission-mutation-wait')
  const inventory = (sid: string) => {
    const works:Work[]=[],stops:unknown[]=[]
    let malformed=false
    const prefixes=[`${prefix(sid)}work-`,`${prefix(sid)}stop-`]
    for(const [key,value] of table.entriesPrefix?.(prefixes)??table.entries()) {
      if(key.startsWith(`${prefix(sid)}work-`)) {
        if(isWork(value,sid))works.push(clone(value))
        else malformed=true
      }else if(key.startsWith(`${prefix(sid)}stop-`))stops.push(value)
    }
    return {works,stops,malformed}
  }
  const records = (sid: string): Work[] => inventory(sid).works
  const readCompletion=(sid:string,id:string)=>readFacts
    ?readFacts(sid,`input-completion:${id}`,()=>readInputCompletion(table,sid,id))
    :readInputCompletion(table,sid,id)
  const consumedCompletion=(sid:string,id:string,closed:NonNullable<ReturnType<typeof readCompletion>>)=>{
    // Schema consumption also checks its current private view. Only the
    // deterministic numerical result belongs to this historical DATA owner.
    if(!readFacts||closed.plan.kind!=='numerical') {
      return completion!.verifyConsumed(closed.scope,closed.plan,closed.settlement)
    }
    return readFacts(sid,`input-consumed:${id}`,()=>{
      const actual=readCompletion(sid,id)
      return !!actual&&actual.status==='settled'
        &&completion!.verifyConsumed(actual.scope,actual.plan,actual.settlement)
    })
  }
  const observeExact = (session: Session) => {
    const result = clone(observe(session))
    if(result.kind==='blocked')return result
    if (!sha(result.sourceSha256) || !['legacy', 'management', 'story'].includes(result.kind)
      || result.kind === 'story' && (!result.headRef && !result.absenceScopeRef
        || !!result.headRef && !!result.absenceScopeRef
        || !sha((result.headRef ?? result.absenceScopeRef)!.sha256)
        || !!result.headRef&&!['numerical-head','schema-head'].includes(result.headRef.kind)
        || !!result.absenceScopeRef&&!['plain-absence','prompt-template-only-domain','inherited-prompt-domain','prompt-program-domain',
          'prompt-program-inherited-domain']
          .includes(result.absenceScopeRef.kind))
      || result.kind !== 'story' && !result.reason) fail('INPUT_SOURCE_OBSERVATION_INVALID')
    return result
  }
  /** Check actual Native facts, including canceled refs that might otherwise
   * hide a prior claim. A crash between work creation and this proof stays
   * unresolved; cold recovery cannot infer permission from missing rows. */
  const unclaimedFacts=(agent:NativeInputAdmissionAgentV2 & {session:Session},work:Work)=>{
    if(work.checkpoint||work.attempt||work.transition||work.attemptGeneration!==0)return undefined
    const events=agent.session.snapshotEvents()
    let previous=-1
    for(const event of events) {
      const seq=Number(event.seq)
      if(!Number.isSafeInteger(seq)||seq<=previous)return undefined
      previous=seq
      if(event.type==='turn/start'&&event.data.nativeInputLink) {
        const link=event.data.nativeInputLink as NativeInputLinkV1
        if(!Array.isArray(link.refs)||!link.preparation)return undefined
        if(equal(link.preparation,work.preparation)
          ||link.refs.some(ref=>work.refs.some(owned=>equal(ref,owned))))return undefined
      }
    }
    if(previous<Math.max(...work.refs.map(ref=>ref.insertSeq)))return undefined
    for(const ref of work.refs) {
      const ownership=agent.lookupInputOwnership(ref)
      if(ownership.status==='cancelled') {
        // Native also reports a claimed, aborted old turn as canceled. Only an
        // actual inbox deletion with no closed claim reason proves no claim.
        const canceled=events.find(event=>Number(event.seq)===ownership.cancelSeq)
        if(ownership.closedReason||canceled?.type!=='agent/inbox/spliced'
          ||canceled.data.outcome!=='canceled')return undefined
      } else if(ownership.status!=='pending')return undefined
    }
    return {events,throughSeq:previous}
  }
  const verifyUnclaimedRefusal=(sid:string,work:Work)=>{
    if(!validRefusal(work))return false
    const agent=sessionOwners.get(sid) as NativeInputAdmissionAgentV2 & {session:Session}|undefined
    if(!agent)return false
    const facts=unclaimedFacts(agent,work),proof=work.unclaimedRefusal!
    if(!facts||proof.throughSeq>facts.throughSeq)return false
    const history=facts.events.filter(event=>Number(event.seq)<=proof.throughSeq)
    return Number(history.at(-1)?.seq)===proof.throughSeq&&digest(history)===proof.historyPrefixSha256
  }
  /** Separate from physical numerical/Source observation. In particular our
   * own pending terminal must not make an in-flight snapshot self-stale. This
   * read-only gate is also available to deterministic management diagnostics. */
  const readFullTerminalAdmissionGate=(sid:string,known?:Work[],verifyConsumed=true)=>{
    if(!completion)return allowed
    try {
      const scanned=known?undefined:inventory(sid)
      if(scanned?.malformed) {
        return blocked('INPUT_STORED_WORK_UNKNOWN')
      }
      for(const work of known??scanned!.works)if(work.terminalRequired) {
        if(verifyUnclaimedRefusal(sid,work))continue
        if(work.providerFailure)continue
        // The sole writer already archived the exact Native refusal. Later
        // gates consume its terminal disposition, without reopening history.
        if(work.claimedRefusal&&work.status==='stopped'&&work.stop?.status==='terminal'
          &&!work.checkpoint&&!work.transition)continue
        const closed=readCompletion(sid,work.preparationId)
        if(!closed||closed.status!=='settled'||work.stop||work.status!=='active'
          ||!equal(closed.scope.currency,currencyOfStored(work))||!equal(closed.scope.receipt.checkpoint,work.checkpoint)
          ||!equal(closed.scope.transition,work.transition)
          // Consumed facts verify their actual closed prefix themselves. A
          // later editorial revision must not recreate old publisher rights.
          ||verifyConsumed&&!consumedCompletion(sid,work.preparationId,closed)) {
          return blocked('INPUT_PREVIOUS_TERMINAL_UNRESOLVED')
        }
      }
      return allowed
    } catch {return blocked('INPUT_PREVIOUS_TERMINAL_UNKNOWN')}
  }
  const addRef=(index:Map<string,Set<string>>,ref:string,key:string)=>{
    let keys=index.get(ref)
    if(!keys)index.set(ref,keys=new Set())
    keys.add(key)
  }
  const removeRef=(index:Map<string,Set<string>>,ref:string,key:string)=>{
    const keys=index.get(ref)
    keys?.delete(key)
    if(!keys?.size)index.delete(ref)
  }
  const refreshInputRows=(gate:TerminalGate)=>readDataInventory(()=>{
    const sid=gate.session.id
    if(!gate.initialized) {
      // The index subscribes to Domain changes itself. Enrolling its work
      // prefix in a historical consumer would let future inputs revoke it.
      const workPrefix=`${prefix(sid)}work-`,stopPrefix=`${prefix(sid)}stop-`
      const rows=table.entriesPrefix?.([workPrefix,stopPrefix])??table.entries(prefix(sid))
      for(const [key] of rows)if(key.startsWith(workPrefix)||key.startsWith(stopPrefix))gate.dirty.add(key)
      gate.initialized=true
    }
    for(const key of gate.dirty) {
      if(key.startsWith(`${prefix(sid)}stop-`)) {
        for(const ref of gate.stops.get(key)??[])removeRef(gate.stopRefs,ref,key)
        gate.stops.delete(key);gate.unknownStops.delete(key)
        const raw=table.get(key) as {refs?:NativeInputRef[];notice?:NativeInputStopNoticeV1}|undefined
        if(raw===undefined)continue
        if(!Array.isArray(raw?.refs)||raw.notice?.refsCode&&!raw.refs.length) {
          gate.unknownStops.add(key)
          continue
        }
        const refs=new Set(raw.refs.map(ref=>canonical(ref)))
        gate.stops.set(key,refs)
        for(const ref of refs)addRef(gate.stopRefs,ref,key)
        continue
      }
      const raw=table.get(key),work=raw!==undefined&&isWork(raw,sid)?raw:undefined,
        prior=gate.works.get(key),sameGeneration=!!prior&&prior.work.receiptGeneration===work?.receiptGeneration
      if(prior) {
        forgetTerminalRows(prior)
        gate.structural.delete(prior);gate.consumed.delete(prior);gate.unknownWorks.delete(prior);gate.works.delete(key)
        for(const ref of prior.work.refs)removeRef(gate.workRefs,canonical(ref),key)
        removeRef(gate.workPreparations,canonical(prior.work.preparation),key)
        if(!sameGeneration) {
          const generation=prior.work.receiptGeneration,count=gate.generations.get(generation)!-1
          if(count)gate.generations.set(generation,count)
          else {
            gate.generations.delete(generation)
            if(generation===gate.latestGeneration) {
              gate.latestGeneration=0
              for(const candidate of gate.generations.keys())gate.latestGeneration=Math.max(gate.latestGeneration,candidate)
            }
          }
        }
      }
      gate.malformed.delete(key)
      if(raw===undefined)continue
      if(!work){gate.malformed.add(key);continue}
      const entry:TerminalWork={gate,key,work,rows:new Set(),structural:false}
      gate.works.set(key,entry)
      for(const ref of work.refs)addRef(gate.workRefs,canonical(ref),key)
      addRef(gate.workPreparations,canonical(work.preparation),key)
      if(!sameGeneration)gate.generations.set(work.receiptGeneration,(gate.generations.get(work.receiptGeneration)??0)+1)
      gate.latestGeneration=Math.max(gate.latestGeneration,work.receiptGeneration)
      if(mayRetireClaimedRefusal(work)||mayRetireClosedProviderFailure(work))gate.unknownWorks.add(entry)
      if(work.terminalRequired){gate.structural.add(entry);gate.consumed.add(entry)}
    }
    gate.dirty.clear()
  })
  const readTerminalAdmissionGate=(sid:string,known?:Work[],verifyConsumed=true)=>{
    if(!completion)return allowed
    const gate=terminalGates.get(sid)
    if(!gate||gate.agent!==sessionOwners.get(sid)||gate.agent.session!==gate.session
      ||sessionForRowFacts&&(sessionForRowFacts(sid) as object|undefined)!==gate.session) {
      return readFullTerminalAdmissionGate(sid,known,verifyConsumed)
    }
    try {
      refreshInputRows(gate)
      if(gate.malformed.size)return blocked('INPUT_STORED_WORK_UNKNOWN')
      const candidates=verifyConsumed?gate.consumed:gate.structural
      for(const entry of candidates) {
        const {work}=entry
        // An unclaimed proof still asks Native whether those refs acquired a
        // claim. Keep it in the small unresolved set until that disposition
        // has an immutable Native owner; it is never cached as permission.
        if(verifyUnclaimedRefusal(sid,work))continue
        if(work.providerFailure||work.claimedRefusal&&work.status==='stopped'&&work.stop?.status==='terminal'
          &&!work.checkpoint&&!work.transition) {
          gate.structural.delete(entry);gate.consumed.delete(entry)
          continue
        }
        if(liveRevocations.get(sid)?.has(work.preparationId))return blocked('INPUT_PREVIOUS_TERMINAL_UNRESOLVED')
        if(!entry.structural) {
          const closed=readCompletion(sid,work.preparationId)
          if(!closed||closed.status!=='settled'||work.stop||work.status!=='active'
            ||!equal(closed.scope.currency,currencyOfStored(work))||!equal(closed.scope.receipt.checkpoint,work.checkpoint)
            ||!equal(closed.scope.transition,work.transition))return blocked('INPUT_PREVIOUS_TERMINAL_UNRESOLVED')
          entry.closed=closed;entry.structural=true
          watchTerminalRow(entry,'branch',inputCompletionKey(sid,work.preparationId))
          gate.structural.delete(entry)
        }
        if(!verifyConsumed)continue
        const closed=entry.closed!
        entry.proof?.dispose();entry.proof=undefined
        const proof=captureConsumedProof?.(closed.scope,closed.plan,closed.settlement,
          ()=>{gate.consumed.add(entry)})
        if(proof) {
          if(!proof.current()){proof.dispose();return blocked('INPUT_PREVIOUS_TERMINAL_UNRESOLVED')}
          entry.proof=proof
          // Only the actual completion owner's invalidation subscription can
          // remove this Work from later checks. A guessed list of event keys
          // cannot stand in for its full transitive consumed DATA contract.
          gate.consumed.delete(entry)
        }else if(!consumedCompletion(sid,work.preparationId,closed))return blocked('INPUT_PREVIOUS_TERMINAL_UNRESOLVED')
      }
      return allowed
    } catch {return blocked('INPUT_PREVIOUS_TERMINAL_UNKNOWN')}
  }
  const verifyConsumedScopeData=(scope:InputCompletionScope,terminal?:ClosedRecord):boolean=>{
    try {
      const sid=scope.receipt.checkpoint.sessionId,row=terminal??readCompletion(sid,scope.currency.preparationId)
      const refs=scope.receipt.checkpoint.refs,work=table.get(workKey(sid,refs))
      if(!row||row.status!=='settled'||!equal(row.scope,scope)||!isWork(work,sid)
        ||work.preparationId!==scope.currency.preparationId||!equal(work.refs,refs))return false
      if(liveRevocations.get(sid)?.has(work.preparationId))return false
      const gate=terminalGates.get(sid)
      if(gate&&gate.agent===sessionOwners.get(sid)&&gate.agent.session===gate.session
        &&(!sessionForRowFacts||(sessionForRowFacts(sid) as object|undefined)===gate.session)) {
        refreshInputRows(gate)
        if(gate.unknownStops.size||refs.some(ref=>gate.stopRefs.has(canonical(ref))))return false
      }else for(const [recordKey,value] of table.entriesPrefix?.(`${prefix(sid)}stop-`)??table.entries(`${prefix(sid)}stop-`)) {
        if(!recordKey.startsWith(`${prefix(sid)}stop-`))continue
        const tombstone=value as {refs?:NativeInputRef[];notice?:NativeInputStopNoticeV1}
        if(!Array.isArray(tombstone.refs)||tombstone.notice?.refsCode&&!tombstone.refs.length
          ||tombstone.refs.some(ref=>work.refs.some(owned=>equal(ref,owned))))return false
      }
      return work.terminalRequired===true&&work.status==='active'&&!work.stop
        &&equal(currencyOfStored(work),scope.currency)&&equal(work.checkpoint,scope.receipt.checkpoint)
        &&equal(work.refs,scope.receipt.checkpoint.refs)&&equal(work.transition,scope.transition)
    }catch{return false}
  }
  const captureConsumedScopeProof=(scope:InputCompletionScope,onVerified?:(row:ClosedRecord)=>void)=>{
    const sid=scope.receipt.checkpoint.sessionId,gate=terminalGates.get(sid)
    if(!observeDomainChanges||!gate||gate.agent!==sessionOwners.get(sid)||gate.agent.session!==gate.session
      ||sessionForRowFacts&&(sessionForRowFacts(sid) as object|undefined)!==gate.session)return
    const key=workKey(sid,scope.receipt.checkpoint.refs),previous=consumedScopes.get(key)
    if(previous?.current()&&equal(previous.scope,scope))return previous
    if(previous)invalidateConsumedScope(previous)
    const terminal=readInputCompletion(table,sid,scope.currency.preparationId)
    if(!terminal||!verifyConsumedScopeData(scope,terminal))return
    const rows=[rowAddress('branch',key),rowAddress('branch',inputCompletionKey(sid,scope.currency.preparationId))]
    const fact:ConsumedScopeFact={scope,session:gate.session,agent:gate.agent,dirty:false,rows,listeners:new Set(),
      current:()=>!fact.dirty&&sessionOwners.get(sid)===fact.agent
        &&(!sessionForRowFacts||(sessionForRowFacts(sid) as object|undefined)===fact.session),
      onInvalidated(notify){fact.listeners.add(notify);return ()=>{fact.listeners.delete(notify)}}}
    consumedScopes.set(key,fact)
    for(const row of rows) {
      let readers=consumedScopeRows.get(row)
      if(!readers)consumedScopeRows.set(row,readers=new Set())
      readers.add(fact)
    }
    // Let the immediate Story fold consume this detached read. Retaining it
    // on the proof would pin a second full plan for every settled turn.
    onVerified?.(terminal)
    return fact
  }

  /** Caller must obtain this exact Agent from its owning Native factory. No
   * duck-typed service wrapper or brand lookup after disposal is accepted. */
  function bind(agent: NativeInputAdmissionAgentV2 & {session: Session}): RoleplayInputBinding {
    const cached = owners.get(agent)
    if (cached) return cached
    const actualSession=agent.session,sid=actualSession.id
    if (sessionOwners.has(sid)) fail('INPUT_SESSION_ALREADY_BOUND')
    sessionOwners.set(sid, agent)
    const inputIndex:TerminalGate|undefined=observeDomainChanges?{agent,session:actualSession,initialized:false,
      dirty:new Set(),works:new Map(),workRefs:new Map(),workPreparations:new Map(),stops:new Map(),stopRefs:new Map(),unknownStops:new Set(),
      generations:new Map(),latestGeneration:0,unknownWorks:new Set(),malformed:new Set(),structural:new Set(),consumed:new Set()}:undefined
    if(inputIndex)terminalGates.set(sid,inputIndex)
    // A remounted owner cannot know whether old pending refs lost a stop ACK.
    // A durable retry splice by itself is no exception. Only the live Native
    // button request can authorize that exact, still unclaimed proposal.
    let boundSeq = -1
    for (const event of agent.session.snapshotEvents()) boundSeq = Math.max(boundSeq, Number(event.seq))
    let live = true, hot: Work | undefined, claim: NativeInputAdmissionCheckV2['claim'] | undefined
    let preTurnBlock:NativeInputBlocked|undefined
    let claimedMaintenance:ClaimedMaintenanceInput|undefined
    let revoked = false
    let currentStep: RoleplayInputStep | undefined
    let currentLease: RoleplayInputTransitionLease | undefined
    const steps = new WeakMap<RoleplayInputStep, {work: Work; generation: number; signal: AbortSignal;generationOwner:object}>()
    const reservations = new WeakMap<RoleplayInputTransitionReservation, {work: Work; step: RoleplayInputStep}>()
    const lifecycle = new Map<string, {identity: unknown; receipt: NativeDurableInputWorkReceiptV1}>()
    const pendingRevocations = new Set<string>()
    const ownedWorkObjects=new WeakSet<Work>()
    liveRevocations.set(sid,pendingRevocations)
    const key = (work: Work) => workKey(sid, work.refs)
    const durable = (work: Work) => table.get(key(work))
    const sameDurable = (work: Work) => equal(durable(work), work)
    const checkpointAssociation = (receipt: NativeDurableInputWorkReceiptV1): boolean => {
      const events = agent.session.snapshotEvents()
      // Native validates contiguous seqs on seed/read and appends frozen events.
      // Only this checkpoint's start and first-step interval establish its link.
      const start = events[receipt.startSeq], firstStep = events[receipt.firstStepStartSeq]
      const marker = (start?.type === 'turn/start' ? start.data.nativeInputLink : undefined) as NativeInputLinkV1 | undefined
      if (!Number.isSafeInteger(receipt.startSeq) || receipt.startSeq < 0
        || !Number.isSafeInteger(receipt.firstStepStartSeq) || receipt.firstStepStartSeq >= events.length
        || receipt.startSeq >= receipt.firstStepStartSeq) return false
      for (let seq = receipt.startSeq + 1; seq < receipt.firstStepStartSeq; seq++) {
        if (events[seq]?.type === 'step/start' || events[seq]?.type === 'turn/end') return false
      }
      return receipt.schemaVersion === 1 && receipt.sessionId === sid && !!marker && marker.mode === 'claim'
        && receipt.workSha256 === digest({schemaVersion: 1, encoding: 'native-input-work-v1', sessionId: sid,
          preparation: receipt.preparation, refs: receipt.refs})
        && start?.seq === receipt.startSeq && start.type === 'turn/start' && start.data.turn === receipt.actualTurn
        && marker.workSha256 === receipt.workSha256 && equal(marker.preparation, receipt.preparation)
        && equal(marker.refs, receipt.refs)
        && firstStep?.seq === receipt.firstStepStartSeq && firstStep.type === 'step/start'
        && firstStep.data.turn === receipt.actualTurn && firstStep.data.step === 1
    }
    const knownNonNumericalWork=(work:Work):boolean=>{
      if(ownedRowsDisposed||work.terminalRequired!==undefined||!nonNumericalSource(work.source)
        ||agent.session!==actualSession||work.sessionId!==sid||work.branchId!==sid)return false
      if(Object.keys(work).some(name=>!['schemaVersion','namespace','sessionId','branchId','preparationId',
        'receiptGeneration','refs','credentialSha256','preparation','status','source','attemptGeneration','attempt',
        'checkpoint','terminalRequired','unclaimedRefusal','transition','stop','sourceDataSuccessors'].includes(name)))return false
      if(ownedWorkObjects.has(work))return true
      const previous=ownedRows.get(actualSession)?.rows.get(key(work))
      // A stop may update a detached older work. Only this writer's complete
      // preimage, not an isWork/prefix match, supplies its row provenance.
      return !!previous&&previous.kind==='input-work'&&actualOwnedRow(previous)
        &&equal(identityOf(work),identityOf(previous.value as Work))
    }
    const save = async (work: Work) => {
      const value=clone(work),fact=knownNonNumericalWork(work)
        ?registerWriting(actualSession,key(work),value,'input-work'):undefined
      await table.put(key(work),value)
      registerWritten(actualSession,fact)
      if (!sameDurable(work)) fail('INPUT_WRITE_UNCONFIRMED')
    }
    const refuseUnclaimed=async(work:Work,code:string)=>{
      // This runs inside the live admit operation, before it can return allow.
      // Read back the owned write first; failed/ambiguous storage stays closed.
      try {
        const stored=durable(work)
        // stop revokes the hot object synchronously while its durable save is
        // queued after this admission. Permit exactly that known delta, not an
        // arbitrary replacement of the owned record or an absent first write.
        const knownStopDelta=isWork(stored,sid)&&stored.status==='created'&&!stored.stop
          &&!!work.stop&&pendingRevocations.has(work.preparationId)
          &&['stopped','unknown'].includes(work.status)
          &&equal({...stored,status:undefined,stop:undefined},{...work,status:undefined,stop:undefined})
        if(work.terminalRequired&&(sameDurable(work)||knownStopDelta)) {
          const facts=unclaimedFacts(agent,work)
          if(facts) {
            const proof:Omit<UnclaimedInputRefusal,'proofSha256'>={schemaVersion:1,
              kind:'unclaimed-native-refusal',code,refsSha256:digest(work.refs),throughSeq:facts.throughSeq,
              historyPrefixSha256:digest(facts.events)}
            work.unclaimedRefusal={...proof,proofSha256:refusalSeal(work,proof)}
            await save(work)
          }
        }
      } catch(error) {report(error)}
      return blocked(code)
    }
    const currencyOf = (work: Work): InputPreparationCurrency => ({schemaVersion: 2,
      preparationId: work.preparationId, credentialSha256: work.credentialSha256, receiptGeneration: work.receiptGeneration,
      attemptGeneration: work.attemptGeneration, source: clone(work.source),
      ...(work.attempt?.snapshot ? {snapshot: clone(work.attempt.snapshot)} : {})})
    const historical = (currency: InputPreparationCurrency): {work?: Work; code?: string} => {
      const mutation=mutationCode(agent.session)
      if(mutation)return {code:mutation}
      const proof = lifecycle.get(currency.preparationId)
      if (!live || !proof || pendingRevocations.has(currency.preparationId)) return {code: 'HISTORICAL_STOP_STATE_UNKNOWN'}
      const matches = records(sid).filter(work => work.preparationId === currency.preparationId)
      if (matches.length !== 1) return {code: 'HISTORICAL_WORK_UNKNOWN'}
      const work = matches[0]!
      const base = currencyOf(work), {snapshot: ignored, ...suppliedBase} = currency
      const {snapshot: storedSnapshot, ...storedBase} = base
      void ignored; void storedSnapshot
      if (!equal(identityOf(work), proof.identity) || !equal(suppliedBase, storedBase)
        || !equal(work.checkpoint, proof.receipt) || work.status !== 'active' || !work.attempt?.prepared
        || work.source.kind !== 'story' || work.transition || work.stop || !equal(observeExact(agent.session), work.source)) {
        return {code: 'HISTORICAL_CURRENCY_CHANGED'}
      }
      if ([...(table.entriesPrefix?.(`${prefix(sid)}stop-`)??table.entries())].some(([recordKey, value]) => {
        if (!recordKey.startsWith(`${prefix(sid)}stop-`)) return false
        const row = value as {refs?: NativeInputRef[]; notice?: NativeInputStopNoticeV1}
        return !Array.isArray(row.refs) || row.notice?.refsCode && !row.refs.length
          || row.refs.some(ref => work.refs.some(owned => equal(ref, owned)))
      })) return {code: 'HISTORICAL_STOP_STATE_UNKNOWN'}
      const receipt = proof.receipt, events = agent.session.snapshotEvents(), inherited = agent.session.inheritedEventCount
      const startIndex = events.findIndex(event => Number(event.seq) === receipt.startSeq)
      const ends = events.filter(event => event.type === 'turn/end' && event.data.turn === receipt.actualTurn)
      if (!Number.isSafeInteger(inherited) || inherited < 0 || startIndex < inherited || !checkpointAssociation(receipt)
        || ends.length !== 1 || ends[0]?.type !== 'turn/end' || ends[0].data.reason.kind !== 'completed'
        || Number(ends[0].seq) <= receipt.firstStepStartSeq) return {code: 'HISTORICAL_NATIVE_ASSOCIATION_UNKNOWN'}
      let removed = 0, previous = receipt.startSeq
      for (const seq of receipt.claimSpliceSeqs) {
        const event = events.find(row => Number(row.seq) === seq)
        if (seq <= previous || seq >= receipt.firstStepStartSeq || event?.type !== 'agent/inbox/spliced'
          || event.data.outcome === 'canceled' || event.data.inserted.length || event.data.start !== 0
          || !event.data.removedCount) return {code: 'HISTORICAL_CLAIM_UNKNOWN'}
        removed += event.data.removedCount; previous = seq
      }
      if (removed !== work.refs.length) return {code: 'HISTORICAL_CLAIM_UNKNOWN'}
      for (const ref of work.refs) {
        const input = agent.lookupInputOwnership(ref)
        const insertIndex = events.findIndex(event => Number(event.seq) === ref.insertSeq)
        if (insertIndex < inherited || input.status !== 'admitted' || input.turn !== receipt.actualTurn
          || input.userSeq <= receipt.firstStepStartSeq && input.published === undefined
          || input.userSeq >= Number(ends[0].seq)) {
          return {code: 'HISTORICAL_INPUT_ADMISSION_UNKNOWN'}
        }
      }
      return {work}
    }
    const baseIdentityCurrency = (work: Work): string | undefined => {
      if (!live || revoked || hot !== work || work.stop || ['stopped', 'unknown'].includes(work.status)) return 'INPUT_PERMISSION_REVOKED'
      return undefined
    }
    // Data readers need these original owner facts on every call. This path
    // never observes Source and does not grant admission or dispatch rights.
    const baseFactsCurrency = (work: Work): string | undefined => {
      const identityCode=baseIdentityCurrency(work)
      if(identityCode)return identityCode
      const mutation=mutationCode(agent.session)
      if(mutation)return mutation
      if (!sameDurable(work)) return 'INPUT_WORK_CHANGED'
      const pointer = table.get(currentKey(sid)) as {preparationId?: string; credentialSha256?: string} | undefined
      if (pointer?.preparationId !== work.preparationId || pointer.credentialSha256 !== work.credentialSha256) return 'INPUT_CURRENT_CHANGED'
      return undefined
    }
    const baseCurrency = (work: Work): string | undefined => {
      const factsCode=baseFactsCurrency(work)
      if(factsCode)return factsCode
      const actualSource = observeExact(agent.session)
      if(actualSource.kind==='blocked')return actualSource.code
      const legacyCompatibility = work.source.kind === 'legacy' && actualSource.kind === 'legacy'
      const boundedManagement = (work.source.kind === 'management' || work.transition?.status === 'committed')
        && actualSource.sourceSha256 === work.source.sourceSha256
      if (!legacyCompatibility && !boundedManagement && !equal(actualSource, work.source)) {
        return 'INPUT_SOURCE_CHANGED'
      }
      return undefined
    }
    const stepIdentityCurrency = (step: RoleplayInputStep): string | undefined => {
      const entry = steps.get(step)
      if (!entry || currentStep !== step || entry.work !== hot || entry.generation !== hot?.attemptGeneration
        || entry.signal.aborted) return 'INPUT_ATTEMPT_CHANGED'
      return baseIdentityCurrency(entry.work)
    }
    const stepCurrencyUsing = (step: RoleplayInputStep,baseCheck:(work:Work)=>string|undefined):string|undefined => {
      const identityCode=stepIdentityCurrency(step)
      return identityCode??baseCheck(steps.get(step)!.work)
    }
    const stepCurrency=(step:RoleplayInputStep)=>stepCurrencyUsing(step,baseCurrency)
    const terminalStored=(scope:InputCompletionScope):string|undefined=>{
      const mutation=mutationCode(agent.session)
      if(mutation)return mutation
      const work=hot,pointer=table.get(currentKey(sid)) as {preparationId?:string;credentialSha256?:string}|undefined
      if(!live||revoked||!work||work.status!=='active'||work.stop||pendingRevocations.has(work.preparationId)
        ||!work.terminalRequired||!sameDurable(work)||!equal(currencyOf(work),scope.currency)
        ||!equal(work.checkpoint,scope.receipt.checkpoint)||!checkpointAssociation(scope.receipt.checkpoint)
        ||pointer?.preparationId!==work.preparationId||pointer.credentialSha256!==work.credentialSha256) {
        return 'INPUT_TERMINAL_STORED_WORK_CHANGED'
      }
      return undefined
    }
    let closingGeneration=0
    let finishSchemaPublication:(()=>void)|undefined
    const closingOwner={
      begin(scope:InputCompletionScope,signal?:AbortSignal):object {
        if(!signal||signal.aborted||terminalStored(scope))fail('INPUT_CLOSING_OWNER_UNPROVEN')
        const actual=agent.lookupInputCompletion(),admittedGeneration=closingGeneration
        if(actual.status!=='pending'||!equal(actual.receipt,scope.receipt))fail('INPUT_CLOSING_OWNER_UNPROVEN')
        const lease=Object.freeze({}),session=agent.session
        const view:InputClosingView={agent,session,signal,scope:clone(scope),current:()=>{
          const completionNow=agent.lookupInputCompletion()
          return live&&!revoked&&!signal.aborted&&closingGeneration===admittedGeneration
            &&agent.session===session&&sessionOwners.get(sid)===agent&&owners.get(agent)===binding
            &&!terminalStored(scope)&&completionNow.status==='pending'&&equal(completionNow.receipt,scope.receipt)
        }}
        if(hot?.source.kind==='story'&&hot.source.headRef?.kind==='schema-head') {
          finishSchemaPublication=beginSchemaPublication(session)
        }
        closingViews.set(lease,view)
        return lease
      },
      current(lease:object,scope:InputCompletionScope):boolean {
        const view=closingViews.get(lease)
        return !!view&&equal(view.scope,scope)&&view.current()
      },
      release(lease:object):void {
        closingViews.delete(lease)
        finishSchemaPublication?.()
        finishSchemaPublication=undefined
        onClosingRelease?.(lease)
      },
      revoke():void {closingGeneration++},
    }
    const terminal=completion?createRoleplayInputCompletion({sessionId:sid,table,enqueue,
      processor:completion,closing:closingOwner,
      current:()=>hot?.checkpoint&&hot.terminalRequired&&hot.attempt?.prepared&&!hot.stop&&!revoked&&live
        &&!mutationCode(agent.session)
        ? {currency:currencyOf(hot),checkpoint:hot.checkpoint,
          ...(hot.transition?{transition:clone(hot.transition) as unknown as Record<string,unknown>}:{})}:undefined,
      checkOriginal:()=>!hot?'INPUT_NO_CURRENT_CLAIM':baseCurrency(hot),checkStored:terminalStored,
      nativeCurrent:receipt=>{
        const found=agent.lookupInputCompletion()
        return found.status==='pending'&&equal(found.receipt,receipt)&&equal(found.checkpoint,receipt.checkpoint)
      },
    }):undefined
    if(terminal)terminalOwners.set(sid,terminal)
    const continuation = createRoleplayInputContinuation({
      current:()=>hot?.checkpoint&&hot.attempt?.prepared&&hot.attempt.snapshot&&!hot.transition
        ? {currency:currencyOf(hot),checkpoint:hot.checkpoint}:undefined,
      checkCurrent:()=>!hot||!currentStep||stepCurrency(currentStep)||hot.source.kind!=='story'
        ||!hot.checkpoint||!hot.attempt?.prepared||!hot.attempt.snapshot||hot.transition
        ? 'INPUT_CONTINUATION_SCOPE_INVALID':undefined,
    })
    const stop = (notice: NativeInputStopNoticeV1) => {
      claimedMaintenance=undefined
      try {onMutationStop?.(agent.session,notice)} catch(error) {report(error)}
      if (notice.refsCode) for (const preparationId of lifecycle.keys()) pendingRevocations.add(preparationId)
      for (const [preparationId, proof] of lifecycle) {
        if (notice.preparation && equal(proof.receipt.preparation, notice.preparation)
          || notice.refs.some(ref => proof.receipt.refs.some(owned => equal(ref, owned)))) pendingRevocations.add(preparationId)
      }
      // An unrelated idle stop has no historical selector. Do not mutate old
      // completed input based solely on the stale current pointer.
      const matchesHot = !!hot && !hot.providerFailure && (notice.refsCode || continuation.ownsRefs(notice.refs)
        || notice.preparation && equal(hot.preparation, notice.preparation)
        || notice.refs.some(ref => hot!.refs.some(owned => equal(ref, owned))))
      if (hot && matchesHot) {
        terminal?.revoke()
        continuation.close()
        revoked = true
        hot.stop = {status: notice.refsCode ? 'unknown' : 'terminal', notice: clone(notice), ...(notice.refsCode ? {code: notice.refsCode} : {})}
        hot.status = notice.refsCode ? 'unknown' : 'stopped'
      }
      let readFailed = false, readError: unknown, targets: Work[] = []
      try {
        if(inputIndex) {
          refreshInputRows(inputIndex)
          const keys=notice.preparation?inputIndex.workPreparations.get(canonical(notice.preparation))??new Set<string>()
            :new Set(notice.refs.flatMap(ref=>[...inputIndex.workRefs.get(canonical(ref))??[]]))
          targets=[...keys].map(key=>clone(inputIndex.works.get(key)!.work))
        }else targets=records(sid).filter(work=>notice.preparation?equal(work.preparation,notice.preparation)
          :notice.refs.some(ref=>work.refs.some(owned=>equal(ref,owned))))
      }
      catch (error) {readFailed = true; readError = error}
      if (hot && matchesHot && !targets.some(work => work.preparationId === hot!.preparationId)) targets.push(hot)
      if (notice.refsCode || readFailed) for (const preparationId of lifecycle.keys()) pendingRevocations.add(preparationId)
      for (const target of targets) pendingRevocations.add(target.preparationId)
      invalidateConsumedScopes(sid,pendingRevocations)
      const terminalGate=terminalGates.get(sid)
      if(terminalGate)for(const entry of terminalGate.works.values()) {
        if(pendingRevocations.has(entry.work.preparationId))terminalGate.dirty.add(entry.key)
      }
      if (readFailed) report(readError)
      const effectiveRefs = clone(notice.refs.length ? notice.refs : matchesHot ? hot!.refs : [])
      const unknownCode = notice.refsCode ?? (readFailed ? 'INPUT_STOP_READ_UNKNOWN' : undefined)
      const materialSettled=matchesHot?materialOwner?.stop():undefined
      // Resource quiescence precedes the FIFO stop record. Never wait for a
      // preparation from inside its own write queue or acknowledge it early.
      return (async()=>{
        await materialSettled
        return enqueue(async () => {
        try {
          if (notice.refs.length || notice.refsCode) {
            const tombstoneKey = `${prefix(sid)}stop-${digest({stopNonce: notice.stopNonce, stopSequence: notice.stopSequence})}`
            const tombstone = {schemaVersion: 2, namespace: ROLEPLAY_INPUT_NAMESPACE, sessionId: sid,
              refs: effectiveRefs, notice: clone(notice), status: unknownCode ? 'unknown' : 'terminal'}
            const knownTargets=targets.length>0&&targets.every(knownNonNumericalWork)
              &&effectiveRefs.length>0&&effectiveRefs.every(ref=>targets.some(work=>work.refs.some(owned=>equal(ref,owned))))
            const fact=knownTargets?registerWriting(actualSession,tombstoneKey,tombstone,'input-stop'):undefined
            await table.put(tombstoneKey, tombstone)
            registerWritten(actualSession,fact)
            if (!equal(table.get(tombstoneKey), tombstone)) fail('INPUT_STOP_WRITE_UNKNOWN')
          }
          for (const target of targets) {
            const row = durable(target)
            const saved = isWork(row,sid) ? row : undefined
            if(saved?.providerFailure)continue
            const work = hot?.preparationId === target.preparationId ? hot : saved ? clone(saved) : target
            work.stop = {status: unknownCode ? 'unknown' : 'terminal', notice: clone(notice), ...(unknownCode ? {code: unknownCode} : {})}
            work.status = unknownCode ? 'unknown' : 'stopped'
            await save(work)
          }
          return {schemaVersion: 1 as const, stopSequence: notice.stopSequence, stopNonce: notice.stopNonce,
            ...(unknownCode ? {kind: 'unknown' as const, code: unknownCode} : {kind: 'acknowledged' as const})}
        } catch (error) {
          revoked = targets.length > 0 || revoked
          report(error)
          return {schemaVersion: 1 as const, stopSequence: notice.stopSequence, stopNonce: notice.stopNonce,
            kind: 'unknown' as const, code: 'INPUT_STOP_WRITE_UNKNOWN'}
        }
        })
      })()
    }
    const onBlocked = (notice: NativeInputBlocked) => {
      if(notice.stage==='proposal'&&notice.refs.length)preTurnBlock=notice
      if (!hot||hot.providerFailure||!continuation.ownsRefs(notice.refs)
        &&!notice.refs.some(ref => hot!.refs.some(owned => equal(ref, owned)))) return
      continuation.close()
      claimedMaintenance=undefined
      terminal?.revoke()
      revoked = true
      pendingRevocations.add(hot.preparationId)
      invalidateConsumedScopes(sid,pendingRevocations)
      hot.status = 'unknown'
      hot.stop ??= {status: 'unknown', code: notice.code}
      const target = hot
      void enqueue(async()=>{
        const saved=durable(target)
        if(isWork(saved,sid)&&saved.providerFailure)return
        if(notice.refusal)archiveClaimedRefusal(target,notice.refusal)
        await save(target)
      }).catch(report)
    }
    function archiveClaimedRefusal(work:Work,facts:NativeInputRefusalBeforeFirstStepV1):boolean {
      if(!mayRetireClaimedRefusal(work)
        ||facts.sessionId!==sid||!equal(facts.preparation,work.preparation)||!equal(facts.refs,work.refs))return false
      work.claimedRefusal={schemaVersion:1,kind:'claimed-native-refusal',native:clone(facts)}
      work.status='stopped'
      work.stop={...work.stop,status:'terminal'}
      return true
    }
    async function archiveProviderFailure(work:Work,receipt:NativeProviderFailedInputWorkV1):Promise<boolean> {
      if(!work.terminalRequired||work.transition||!work.checkpoint||!equal(receipt.checkpoint,work.checkpoint)
        ||readCompletion(sid,work.preparationId)||!sameDurable(work))return false
      const retired:Work={...work,status:'stopped',stop:{status:'terminal',code:'INPUT_PROVIDER_FAILED'},
        providerFailure:clone(receipt)}
      await save(retired)
      if(hot===work&&live&&!revoked) {
        continuation.close()
        claimedMaintenance=undefined
        terminal?.revoke()
        revoked=true
      }
      Object.assign(work,retired)
      return true
    }
    type MaterialInput=RoleplayInputMaterialScopeInputV1
    const phaseACandidates=new WeakMap<RoleplayInputStep,RoleplayPhaseAStageV1>()
    const sourceDataWindows=new WeakMap<RoleplayInputStep,RoleplayInputSourceDataWindowV1>()
    function sourceDataWindow(token:RoleplayInputStep,stage:RoleplayPhaseAStageV1):RoleplayInputSourceDataWindowV1 {
      const existing=sourceDataWindows.get(token)
      if(existing)return existing
      const entry=steps.get(token)!,work=entry.work,publications:InputSourceDataPublicationV1[]=[]
      let rejected=false,accepted=false
      const tail=()=>publications.at(-1)?.to??token.currency.source
      const assertOwner=()=>{
        const code=stepIdentityCurrency(token)??baseFactsCurrency(work)
        if(code)fail(code)
        if(work.attempt?.prepared||phaseACandidates.get(token)!==stage)fail('INPUT_SOURCE_DATA_PHASE_CHANGED')
      }
      const window:RoleplayInputSourceDataWindowV1={
        begin(origin) {
          try {assertOwner()
            if(accepted||rejected||!equal(observeExact(agent.session),tail())) {
              rejected=true;return undefined
            }
            const from=clone(tail())
            let settled=false
            return {
              publish(to,receipt) {
                if(settled)return
                settled=true
                try {assertOwner()
                  if(rejected||!equal(tail(),from)||to.kind!=='story'
                    ||!equal(observeExact(agent.session),to)) {rejected=true;return}
                  if(!equal(from,to))publications.push({from,to:clone(to),origin:clone(origin),receipt})
                }catch {rejected=true}
              },reject(){settled=true;rejected=true},
            }
          }catch {rejected=true;return undefined}
        },
        accept:()=>enqueue(async()=>{
          assertOwner()
          if(rejected)fail('INPUT_SOURCE_DATA_PUBLICATION_CHANGED')
          if(!publications.length)return false
          const to=tail()
          if(!equal(observeExact(agent.session),to))fail('INPUT_SOURCE_CHANGED')
          // Revoke the old opaque step before the durable write. An unknown
          // save cannot leave the old scope able to dispatch against new DATA.
          currentStep=undefined
          phaseACandidates.delete(token)
          const from=work.source
          work.source=clone(to)
          work.sourceDataSuccessors={schemaVersion:1,encoding:'native-input-source-data-successors-v1',
            publications:[...work.sourceDataSuccessors?.publications??[],...publications]}
          await save(work)
          await onSourceDataSuccessor?.({sessionId:sid,preparationId:work.preparationId,
            credentialSha256:work.credentialSha256,receiptGeneration:work.receiptGeneration,
            refs:work.refs,source:work.source},from)
          const code=baseCurrency(work)
          if(code||entry.signal.aborted)fail(code??'INPUT_PERMISSION_REVOKED')
          const next:RoleplayInputStep=Object.freeze({kind:token.kind,currency:Object.freeze(currencyOf(work))})
          steps.set(next,entry);currentStep=next;accepted=true
          await stage.rebuild(next)
          const rebuilt=stepCurrency(next)
          if(rebuilt)fail(rebuilt)
          phaseACandidates.set(next,stage)
          return true
        }),
      }
      sourceDataWindows.set(token,window)
      return window
    }
    function materialOriginal(input:MaterialInput,candidate=false) {
      const work=hot,token=currentStep,entry=token&&steps.get(token)
      if(!work||!token||!entry||entry.work!==work) {
        fail('INPUT_MATERIAL_ORIGINAL_OWNER_UNPROVEN')
      }
      // Reuse the original Native-input joins for both guards. These compare
      // the actual input against this binder; Native still owns its private
      // selected capability, claim/checkpoint, dispatch and closing checks.
      const stage=candidate?phaseACandidates.get(token):undefined
      const assertOriginalInput=()=>{
        if(!work.attempt||!stage&&!work.attempt.prepared||!claim||input.admission.identity!==work
          ||!equal(input.admission.preparation,work.preparation)||!equal(input.admission.claim,claim)
          ||!equal(claim.refs,work.refs)
          ||input.admission.receipt!==undefined&&!equal(input.admission.receipt,work.checkpoint)) {
          fail('INPUT_MATERIAL_ORIGINAL_OWNER_UNPROVEN')
        }
        if('turn' in input&&(input.turn!==work.attempt.turn||input.step!==work.attempt.step)
          ||'signal' in input&&input.signal!==entry.signal)fail('INPUT_MATERIAL_ORIGINAL_STEP_UNPROVEN')
      }
      assertOriginalInput()
      if(!work.attempt)fail('INPUT_MATERIAL_ORIGINAL_OWNER_UNPROVEN')
      const currency=stage?clone(token.currency):currencyOf(work),turn=work.attempt.turn,step=work.attempt.step
      const assertIdentity=()=>{
        const code=stepIdentityCurrency(token)
        if(code)fail(code)
        const actualCurrency=currencyOf(work),{snapshot:_snapshot,...candidateCurrency}=actualCurrency
        if(hot!==work||currentStep!==token||steps.get(token)!==entry||entry.signal.aborted
          ||agent.session!==actualSession||sessionOwners.get(sid)!==agent||owners.get(agent)!==binding
          ||!equal(currency,stage?candidateCurrency:actualCurrency)||!stage&&!work.attempt?.prepared
          ||work.attempt?.turn!==turn||work.attempt?.step!==step)fail('INPUT_MATERIAL_ORIGINAL_OWNER_CHANGED')
        assertOriginalInput()
      }
      return {work,token,entry,currency,turn,step,assertIdentity,stage}
    }
    const materialOwner=material?createRoleplayInputMaterialOwnerV1(material,{table,enqueue,
      registerNonNumericalBranchRow(input,scope,row) {
        if(ownedRowsDisposed)return
        if(scope.session!==actualSession)fail('INPUT_OWNED_ROW_SESSION_CHANGED')
        if(row.phase==='written') {
          const previous=ownedRows.get(actualSession)?.rows.get(row.key)
          // Numeric or unregistered writers provide no fact. Missing data
          // cannot be converted into ownership by a successful later write.
          if(!previous)return
          if(previous.phase!=='writing'||previous.kind!==row.kind||previous.sha256!==row.sha256) {
            fail('INPUT_OWNED_ROW_PENDING_CHANGED')
          }
          // The original material writer has just checked this exact put's
          // readback. Registering its immutable DTO is not a second hash gate.
          const known=rowsFor(actualSession)
          known.rows.set(row.key,Object.freeze({...previous,phase:'written' as const}))
          known.writtenPreimages.delete(row.key)
          return
        }
        const original=materialOriginal(input)
        original.assertIdentity()
        if(scope.stepToken!==original.token||!equal(scope.currency,original.currency))fail('INPUT_OWNED_ROW_STEP_CHANGED')
        if(!knownNonNumericalWork(original.work))return
        registerPendingRow(actualSession,Object.freeze({key:row.key,value:row.value,
          sha256:row.sha256,kind:row.kind,phase:'writing' as const}))
      },
      scope(input,candidate=false):RoleplayInputMaterialScopeV1 {
        const {work,token,entry,currency,turn,step,assertIdentity,stage}=materialOriginal(input,candidate)
        const assertCurrent=()=>{
          const code=stepCurrency(token)
          if(code)fail(code)
          assertIdentity()
        }
        const assertOwnerFactsCurrent=()=>{
          const code=mutationCode(actualSession)
          if(code)fail(code)
          assertIdentity()
        }
        assertOwnerFactsCurrent()
        return {session:agent.session as NativeSession,stepToken:token,generationOwner:entry.generationOwner,currency:clone(currency),
          preparation:clone(work.preparation),originalInputRefs:clone(work.refs),turn,step,
          signal:entry.signal,assertCurrent,assertOwnerFactsCurrent,
          ...(stage?{phaseA:stage,sourceData:sourceDataWindow(token,stage)}:{}),
          outputRows:[{table:'branch',key:workKey(sid,work.refs)},{table:'branch',key:currentKey(sid)},
            ...stage?.current().outputRows??[]]}
      },
    }):undefined
    const hook: NativeInputAdmissionHookV2 = {
      schemaVersion: 2,
      onContinuationControl:control=>continuation.setControl(control),
      recognizeSupplement:input=>continuation.recognize(input),
      async admit(proposal, signal, existing) {
        preTurnBlock=undefined
        if (!live || signal.aborted || existing) return blocked(existing ? 'INPUT_COLD_RECOVERY_DISABLED' : 'INPUT_PERMISSION_REVOKED')
        if (!proposal.refs.length || proposal.refs.some(ref => ref.sessionId !== sid)) return blocked('INPUT_REFS_INVALID')
        if (!Number.isSafeInteger(boundSeq) || proposal.refs.some(ref => ref.insertSeq <= boundSeq)
          && !agent.isExplicitPublishedRetry?.(proposal)) return blocked('INPUT_PREEXISTING_REFS_UNKNOWN')
        const enter=()=>enqueue(async ():Promise<AdmissionDecision|typeof waitForMutation> => {
          if (!live || signal.aborted) return blocked('INPUT_PERMISSION_REVOKED')
          const mutation=mutationCode(agent.session)
          if(mutation)return awaitMutationBarrier&&mutation==='MVU_PLAYER_BUSY'
            ?waitForMutation:blocked(mutation)
          // The observed owner builds once from real rows and consumes only
          // later dirty addresses. Detached/legacy readers retain the full
          // inventory path; neither path trusts the lossy current pointer.
          if(inputIndex)refreshInputRows(inputIndex)
          const scanned=inputIndex?undefined:inventory(sid),previous=scanned?.works
          if(inputIndex?inputIndex.malformed.size:scanned!.malformed)return blocked('INPUT_STORED_WORK_UNKNOWN')
          const stopped=inputIndex?inputIndex.unknownStops.size>0
            ||proposal.refs.some(ref=>inputIndex.stopRefs.has(canonical(ref))):scanned!.stops.some(value=>{
            const row = value as {refs?: NativeInputRef[]; notice?: NativeInputStopNoticeV1}
            return !Array.isArray(row?.refs) || row.notice?.refsCode && !row.refs.length
              || row.refs.some(ref => proposal.refs.some(item => equal(ref, item)))
          })
          if (stopped) return blocked('INPUT_STOPPED_REFS')
          const reused=inputIndex?proposal.refs.some(ref=>inputIndex.workRefs.has(canonical(ref)))
            :previous!.some(work=>work.refs.some(ref=>proposal.refs.some(item=>equal(ref,item))))
          if (table.get(workKey(sid, proposal.refs)) || reused) {
            return blocked('INPUT_EXISTING_WORK_UNKNOWN')
          }
          // Only explicit fresh insertions reach this FIFO. An interrupted
          // before-first-step work may now have a durable Native refusal, even
          // when Core Phase A already saved its prepared attempt/snapshot.
          const uncertain=inputIndex?[...inputIndex.unknownWorks].map(entry=>clone(entry.work)):previous!
          for(const work of uncertain)if(mayRetireClaimedRefusal(work)) {
            const lookup=agent.lookupDurableInputWork({preparation:work.preparation,refs:work.refs})
            if(lookup.status==='refused-before-first-step'&&archiveClaimedRefusal(work,lookup.refusal)) {
              await save(work)
            }
          }
          for(const work of uncertain)if(mayRetireClosedProviderFailure(work)) {
            // Older builds kept this definite provider failure as an unknown
            // owner row, which a subsequent Stop may have marked stopped.
            const failure=agent.lookupProviderFailedInputWork?.(work.checkpoint)
            if(failure)await archiveProviderFailure(work,failure)
          }
          const terminalGate=readTerminalAdmissionGate(sid,previous)
          if(terminalGate.kind==='blocked')return terminalGate
          const actualSource = observeExact(agent.session)
          if(actualSource.kind==='blocked')return blocked(actualSource.code)
          // The fixed installed Harness may still advertise admission v2
          // without completed-work support. Fail before acquiring numerical
          // input authority rather than silently omitting its terminal gate.
          if(completion&&actualSource.kind==='story'&&actualSource.headRef
            &&typeof agent.lookupInputCompletion!=='function')return blocked('INPUT_COMPLETION_CAPABILITY_MISSING')
          const inputSource: InputObservation = actualSource.kind !== 'legacy'
            && !proposal.messages.some(message => message.source?.kind === 'user')
            ? {kind: 'management', sourceSha256: actualSource.sourceSha256, reason: 'INTERNAL_NATIVE_INPUT'} : actualSource
          const terminalRequired=completion&&inputSource.kind==='story'&&inputSource.headRef?true:undefined
          const identity = {schemaVersion: 2 as const, namespace: ROLEPLAY_INPUT_NAMESPACE, sessionId: sid,
            branchId: sid, preparationId: randomUUID(), receiptGeneration:(inputIndex?inputIndex.latestGeneration:
              Math.max(0,...previous!.map(work=>work.receiptGeneration)))+1,
            refs: clone(proposal.refs),...(terminalRequired?{terminalRequired:true as const}:{})} as const
          const credentialSha256 = digest(identity)
          const work: Work = {...identity, credentialSha256, preparation: {schemaVersion: 1,
            namespace: ROLEPLAY_INPUT_NAMESPACE, preparationKeySha256: digest({sessionId: sid, preparationId: identity.preparationId}),
            credentialSha256}, status: 'created', source: inputSource, attemptGeneration: 0}
          ownedWorkObjects.add(work)
          continuation.close()
          hot = work; revoked = false; claim = undefined; claimedMaintenance = undefined
          currentStep = undefined; currentLease = undefined
          try {
            await onNewWork?.(work)
            await save(work)
            if (signal.aborted || revoked || !live) return refuseUnclaimed(work,'INPUT_PERMISSION_REVOKED')
            const current={schemaVersion: 2, preparationId: work.preparationId, credentialSha256},
              fact=knownNonNumericalWork(work)?registerWriting(actualSession,currentKey(sid),current,'input-current'):undefined
            await table.put(currentKey(sid),current)
            registerWritten(actualSession,fact)
            if (signal.aborted || revoked || baseCurrency(work)) return refuseUnclaimed(work,'INPUT_PERMISSION_REVOKED')
            return {kind: 'allow' as const, identity: work, preparation: clone(work.preparation),
              ...(work.source.kind==='story'?{ownedContinuations:true as const}:{}),
              ...(work.terminalRequired?{completedWorkRequired:true as const}:{})}
          } catch (error) {revoked = true; report(error); return refuseUnclaimed(work,'INPUT_CREATION_WRITE_UNKNOWN')}
        })
        // Preserve the original direct FIFO path when the callbacks are absent.
        // In that case the private wait result is unreachable.
        if(!awaitMutationBarrier&&!mutationBlockCode&&!preflightObservation)return enter() as Promise<AdmissionDecision>
        for(;;) {
          if(!live||signal.aborted)return blocked('INPUT_PERMISSION_REVOKED')
          const initialMutation=mutationCode(agent.session)
          if(initialMutation&&(!awaitMutationBarrier||initialMutation!=='MVU_PLAYER_BUSY'))return blocked(initialMutation)
          if(awaitMutationBarrier) {
            try {await awaitMutationBarrier(agent.session,signal)}
            catch(error) {
              report(error)
              return blocked(signal.aborted?'INPUT_PERMISSION_REVOKED':'INPUT_MUTATION_BARRIER_UNKNOWN')
            }
          }
          if(!live||signal.aborted)return blocked('INPUT_PERMISSION_REVOKED')
          if(preflightObservation) {
            try {await preflightObservation(agent.session,signal)}
            catch(error) {report(error);return blocked(signal.aborted?'INPUT_PERMISSION_REVOKED':'INPUT_PREFLIGHT_UNPROVEN')}
          }
          if(!live||signal.aborted)return blocked('INPUT_PERMISSION_REVOKED')
          const result=await enter()
          if(result!==waitForMutation)return result
          // A newer lease can appear while admission waits for the FIFO. Leave
          // that queue completely before awaiting/re-reading the current lease.
        }
      },
      check(input) {
        claimedMaintenance=undefined
        if (!hot || input.identity !== hot || !equal(input.preparation, hot.preparation)
          || !equal(input.claim.refs, hot.refs) || !equal(input.claim.proposal, input.proposal)) return blocked('INPUT_IDENTITY_CHANGED')
        const code = baseCurrency(hot)
        if (code) {continuation.close();return blocked(code)}
        if (input.supplement) {
          if (!hot.checkpoint || !equal(input.supplement.parent,hot.checkpoint)) return blocked('INPUT_CONTINUATION_PARENT_CHANGED')
          const result=continuation.check(input.supplement)
          if(result.kind==='blocked')return result
        }
        claim = input.claim
        // Native invokes check before Core pre-step and before its first flush.
        // This is preparation authority, not provider readiness.
        if (input.receipt && (!equal(input.receipt, hot.checkpoint) || !hot.attempt?.prepared
          || hot.attempt.turn !== input.claim.turn)) return blocked('INPUT_NOT_PREPARED')
        const messages=input.supplement
          ? input.supplement.claims.flatMap(owned=>owned.claim.messages) : input.claim.messages
        const internal=messages.length>0&&messages.every(message=>{
          const source=message.source as unknown as Record<string,unknown>
          return source.kind==='roleplay-tasks'&&source.form==='phase'&&source.stage==='management'
        })
        if(input.supplement||internal)claimedMaintenance={turn:input.claim.turn,messages}
        return allowed
      },
      async checkpoint(receipt, signal) {
        const work = hot
        if (!work || signal.aborted || !claim || !equal(receipt.preparation, work.preparation)
          || !equal(receipt.refs, work.refs) || receipt.actualTurn !== claim.turn
          || !equal(receipt.claimSpliceSeqs, claim.spliceSeqs)) return blocked('INPUT_CHECKPOINT_INVALID')
        // Native's public durable lookup intentionally requires a closed latest
        // turn. Its checkpoint callback instead supplies the flushed live
        // association; match actual events without inventing a turn or seq.
        if (!checkpointAssociation(receipt)) return blocked('INPUT_CHECKPOINT_UNPROVEN')
        return enqueue(async () => {
          const code = baseCurrency(work)
          if (signal.aborted || code || !work.attempt?.prepared) return blocked(code ?? 'INPUT_NOT_PREPARED')
          work.checkpoint = clone(receipt); work.status = 'active'
          try {await save(work)} catch (error) {revoked = true; report(error); return blocked('INPUT_CHECKPOINT_WRITE_UNKNOWN')}
          if (signal.aborted || revoked || baseCurrency(work)) return blocked('INPUT_PERMISSION_REVOKED')
          lifecycle.set(work.preparationId, {identity: clone(identityOf(work)), receipt: clone(receipt)})
          await onCheckpoint?.(work,receipt)
          return allowed
        })
      },
      onStop: stop,
      onBlocked,
      ...materialOwner?{requestMaterial:materialOwner.requestMaterial}:{},
      ...(terminal?{completedWork:terminal.complete,
        providerFailedWork:(receipt:NativeProviderFailedInputWorkV1)=>enqueue(async()=>{
          const work=hot
          return !!work&&live&&(work.status==='active'||mayRetireClosedProviderFailure(work))
            &&archiveProviderFailure(work,receipt)
        })}:{}),
      ...(onCompletedWork?{onCompletedWork:async(receipt:NativeCompletedInputWorkReceiptV1)=>{
        const work=hot
        if(work&&work.source.kind==='story'&&work.checkpoint&&equal(work.checkpoint,receipt.checkpoint))
          await onCompletedWork(work,receipt)
      },observesCompletedWork:()=>observesCompletedWork?.(agent.session)!==false}:{}),
    }
    const unregister = agent.registerInputAdmission(hook)
    const currentOpenClaim=()=>{
      try {
        const work=hot
        if(!live||revoked||!work||!claim||work.transition||continuation.isMaintenance()
          ||!equal(claim.refs,work.refs))return undefined
        // A closed claim is not a current assembly source, even while Native
        // still retains its original frozen messages for recovery.
        const events=agent.session.snapshotEvents(),index=events.findLastIndex(event=>event.type==='turn/start'),
          start=events[index]
        if(start?.type!=='turn/start'||start.data.turn!==claim.turn
          ||events.slice(index+1).some(event=>event.type==='turn/end')||baseCurrency(work))return undefined
        return claim
      }catch{return undefined}
    }
    const binding: LiveBinding = {
      preTurnRefusal(requestId) {
        if(!live||!preTurnBlock)return undefined
        // Editing a queued prompt replaces its insertion ref, but preserves the
        // message and RPC identities. This reports a stopped request only.
        // Native still owns the exact ref needed to admit or cancel input.
        const matches=(message:typeof agent.inbox.nextTurn[number])=>{
          const source=message.source
          return source.kind==='user'&&'rpcId' in source&&source.rpcId===requestId
        }
        const message=agent.inbox.nextTurn.find(matches)??agent.inbox.nextStep.find(matches)
        return message&&preTurnBlock.refs.some(ref=>ref.messageId===message.id)?preTurnBlock.code:undefined
      },
      // Native reports a refused turn at idle, just before the queued Domain
      // publication. A status read in that gap still belongs to this attempt.
      pendingRefusal(work) {
        return revoked&&hot?.preparationId===work.preparationId&&hot.attemptGeneration===work.attemptGeneration
          ?hot.stop?.code:undefined
      },
      async beginStep({turn, step, signal, legacyPreparationId}: {
        turn: number; step: number; signal: AbortSignal; legacyPreparationId?: string
      }): Promise<RoleplayInputStep> {
        const work = hot
        if (!work || !claim || claim.turn !== turn || signal.aborted || !Number.isSafeInteger(step) || step < 1) fail('INPUT_NO_CURRENT_CLAIM')
        return enqueue(async () => {
          const code = baseCurrency(work)
          if (code || signal.aborted) fail(code ?? 'INPUT_PERMISSION_REVOKED')
          const continuesAttempt = work.attempt?.turn === turn && step > work.attempt.step && work.attempt.prepared
          if (continuesAttempt) work.attempt = {...work.attempt!, step}
          else {
            work.attemptGeneration++
            work.attempt = {turn, step, prepared: false, ...(legacyPreparationId ? {legacyPreparationId} : {})}
          }
          await save(work)
          if (baseCurrency(work) || signal.aborted) fail('INPUT_PERMISSION_REVOKED')
          const token: RoleplayInputStep = Object.freeze({kind: continuation.isMaintenance() ? 'maintenance'
            : work.transition?.status === 'legacy-delegated' ? 'legacy'
            : work.transition ? 'management' : work.source.kind, currency: Object.freeze({schemaVersion: 2 as const,
            preparationId: work.preparationId, credentialSha256: work.credentialSha256,
            receiptGeneration: work.receiptGeneration, attemptGeneration: work.attemptGeneration, source: clone(work.source)})})
          steps.set(token, {work, generation: work.attemptGeneration, signal,generationOwner:{}})
          currentStep = token
          return token
        })
      },
      checkCurrency(step: RoleplayInputStep) {const code = stepCurrency(step); return code ? blocked(code) : allowed},
      completeWithoutRequest(step: RoleplayInputStep) {
        const code = stepCurrency(step)
        if (code) fail(code)
        const work = steps.get(step)!.work
        agent.completeInputWithoutRequest(work, {turn: work.attempt!.turn, step: work.attempt!.step})
      },
      stagePhaseA(step,candidate) {
        if(!materialOwner||step.kind!=='story')return false
        const code=stepCurrency(step)
        if(code)fail(code)
        phaseACandidates.set(step,candidate)
        return true
      },
      async prepare(step: RoleplayInputStep, snapshot?: InputPreparationSnapshotRef) {
        return enqueue(async () => {
          const code = stepCurrency(step)
          if (code) fail(code)
          const work = steps.get(step)!.work
          const story = work.source.kind === 'story' && !work.transition
          if (story && (!snapshot || !sha(snapshot.sha256) || !snapshot.key)) fail('INPUT_STORY_SNAPSHOT_MISSING')
          if (!story && snapshot) fail('INPUT_MANAGEMENT_SNAPSHOT_FORBIDDEN')
          // beginStep already persisted this owned continuation with the same
          // prepared snapshot. Admission below still checks the current Work.
          if (step.kind === 'maintenance' && work.attempt?.prepared && equal(snapshot, work.attempt.snapshot)) {
            return {...clone(step.currency), ...(snapshot ? {snapshot: clone(snapshot)} : {})}
          }
          work.attempt = {...work.attempt!, prepared: true, ...(snapshot ? {snapshot: clone(snapshot)} : {})}
          if (!story) delete work.attempt.snapshot
          await save(work)
          if (stepCurrency(step)) fail('INPUT_PERMISSION_REVOKED')
          return {...clone(step.currency), ...(snapshot ? {snapshot: clone(snapshot)} : {})}
        })
      },
      checkSnapshot(currency: InputPreparationCurrency) {
        if (!hot || baseCurrency(hot) || !hot.checkpoint || !hot.attempt?.prepared
          || !equal(currency, {schemaVersion: 2, preparationId: hot.preparationId, credentialSha256: hot.credentialSha256,
            receiptGeneration: hot.receiptGeneration, attemptGeneration: hot.attemptGeneration, source: hot.source,
            ...(hot.attempt.snapshot ? {snapshot: hot.attempt.snapshot} : {})})) return blocked('INPUT_SNAPSHOT_STALE')
        return hot.source.kind === 'story' && !hot.transition ? allowed : blocked('INPUT_STORY_AUTHORITY_ABSENT')
      },
      checkAttempt(currency: InputPreparationCurrency) {
        const current = binding.persistedCurrency()
        if (hot?.transition && currency.source.kind === 'story') return blocked('INPUT_STORY_AUTHORITY_ABSENT')
        if (!hot || baseCurrency(hot) || !current || currency.schemaVersion !== 2 || currency.preparationId !== current.preparationId
          || currency.credentialSha256 !== current.credentialSha256 || currency.receiptGeneration !== current.receiptGeneration
          || currency.attemptGeneration !== current.attemptGeneration || !equal(currency.source, current.source)) {
          return blocked('INPUT_ATTEMPT_CHANGED')
        }
        return allowed
      },
      checkHistoricalTaskCurrency(currency: InputPreparationCurrency) {
        const result = historical(currency)
        return result.code ? blocked(result.code) : allowed
      },
      checkHistoricalSnapshot(currency: InputPreparationCurrency) {
        const result = historical(currency)
        return result.code ? blocked(result.code) : equal(currency, currencyOf(result.work!)) && !!result.work!.attempt?.snapshot
          ? allowed : blocked('HISTORICAL_SNAPSHOT_CHANGED')
      },
      historicalCurrency(currency: InputPreparationCurrency) {
        const result = historical(currency)
        return result.work ? currencyOf(result.work) : undefined
      },
      persistedCurrency() {
        if (!hot || !hot.attempt || baseCurrency(hot)) return undefined
        return currencyOf(hot)
      },
      currentStep() {return currentStep && !stepCurrency(currentStep) ? currentStep : undefined},
      captureSchemaStoryExecutionOwner(turn,signal) {
        const work=hot,entry=currentStep&&steps.get(currentStep)
        if(!work||!entry||entry.work!==work||entry.signal!==signal
          ||entry.generation!==work.attemptGeneration||work.attempt?.turn!==turn
          ||!work.attempt.prepared||!work.checkpoint||work.checkpoint.actualTurn!==turn
          ||work.source.kind!=='story'||work.source.headRef?.kind!=='schema-head'||work.transition)return undefined
        const currency=currencyOf(work),checkpoint=clone(work.checkpoint)
        const current=()=>{
          const latest=currentStep&&steps.get(currentStep)
          // Inline maintenance replaces the step token while retaining this
          // Work, attempt and Native turn signal. A later turn cannot borrow it.
          return !signal.aborted&&agent.status==='running'&&agent.session===actualSession
            &&sessionOwners.get(sid)===agent&&owners.get(agent)===binding
            &&latest?.work===work&&latest.signal===signal&&latest.generation===currency.attemptGeneration
            &&work.status==='active'&&work.attempt?.prepared===true&&work.attempt.turn===turn&&!work.transition
            &&!baseFactsCurrency(work)&&equal(currencyOf(work),currency)&&equal(work.checkpoint,checkpoint)
        }
        // Mint against the published Source once. During schema dispatch its
        // owner checks Source/frame and published head directly, while this
        // callback retains Native Work authority across its own pending rows.
        if(!current()||baseCurrency(work)||!checkpointAssociation(checkpoint))return undefined
        return Object.freeze({session:actualSession,signal,current,work:Object.freeze({sessionId:sid,
          workKey:key(work),currency:clone(currency),refs:clone(work.refs),checkpoint:clone(checkpoint)})})
      },
      withCurrentMaterial(step,read) {return materialOwner?.withCurrent(step,read)},
      releaseMaterialStep(turn,step) {materialOwner?.releaseStep(turn,step)},
      readClaimedMaintenanceInput() {return claimedMaintenance},
      readClaimedInputSource() {
        return currentOpenClaim()?clone(hot!.source):undefined
      },
      readClaimedMessages(){return currentOpenClaim()?.messages},
      existingTransition() {
        return hot?.transition && currentLease && !baseCurrency(hot)
          ? {lease: currentLease, proof: clone(hot.transition.reservation.proof),
            ...(hot.transition.status==='legacy-delegated'&&hot.transition.legacyRecord
              ?{legacyRecord:clone(hot.transition.legacyRecord)}:{})} : undefined
      },
      originalMessages(step: RoleplayInputStep) {
        const code = stepCurrency(step)
        if (code || !claim || !equal(claim.refs, hot?.refs)) fail(code ?? 'INPUT_NO_CURRENT_CLAIM')
        return claim.messages
      },
      steerOwnedContinuation(message,turn) {
        return continuation.steer(message as unknown as Parameters<typeof continuation.steer>[0],turn)
      },
      /** Root supplies a verified actual open Native call before its first await. */
      beginTransition(step: RoleplayInputStep, actualCall: {callId: string; playerRef: NativeInputRef}) {
        const code = stepCurrency(step)
        if (code) fail(code)
        if(step.kind==='maintenance')fail('INPUT_MAINTENANCE_TRANSITION_FORBIDDEN')
        continuation.close()
        const work = steps.get(step)!.work
        if (work.transition || !work.refs.some(ref => equal(ref, actualCall.playerRef)) || !actualCall.callId) fail('INPUT_TRANSITION_INVALID')
        const partialProof: InputTransitionProof = {...clone(actualCall), sourceProofSha256: '', channel: 'chat-attachment', requestId: '',
          sourceSha256: work.source.sourceSha256, rawSourceSha256: ''}
        const reservation = Object.freeze({reservationId: randomUUID(), preparationId: work.preparationId, proof: partialProof})
        work.transition = {reservation, from: clone(work.source), status: 'revoked'}
        work.attempt = {...work.attempt!, prepared: false}
        delete work.attempt.snapshot
        reservations.set(reservation, {work, step})
        const assertLease = () => {
          const mutation=mutationCode(agent.session)
          if(mutation)fail(mutation)
          if (hot !== work || revoked || !live || work.stop || steps.get(step)!.signal.aborted) fail('INPUT_PERMISSION_REVOKED')
        }
        const assertLegacyLease = () => {
          const mutation=mutationCode(agent.session)
          if(mutation)fail(mutation)
          if (!live || work.stop || steps.get(step)!.signal.aborted || observeExact(agent.session).kind !== 'legacy') {
            fail('INPUT_LEGACY_PERMISSION_REVOKED')
          }
        }
        const persist = async () => {
          try {await save(work)} catch (error) {revoked = true; report(error); fail('INPUT_TRANSITION_WRITE_UNKNOWN')}
          assertLease()
        }
        // Persist revocation even if source resolution fails before reserve.
        const revokedWrite = enqueue(persist)
        void revokedWrite.catch(report)
        const lease: RoleplayInputTransitionLease = {
          reservationId: reservation.reservationId,
          async reserve(proof: InputTransitionProof) {
            await revokedWrite
            return enqueue(async () => {
              assertLease()
              if (work.transition!.status !== 'revoked') {
                if (!equal(work.transition!.reservation.proof, proof)) fail('INPUT_SECOND_TRANSITION_REJECTED')
                return
              }
              if (proof.callId !== actualCall.callId
                || !equal(proof.playerRef, actualCall.playerRef) || !sha(proof.sourceProofSha256)
                || !['chat-attachment', 'workspace'].includes(proof.channel)
                || !sha(proof.rawSourceSha256) || !proof.requestId
                || proof.sourceSha256 !== work.source.sourceSha256) fail('INPUT_TRANSITION_INVALID')
              work.transition!.reservation = {...reservation, proof: clone(proof)}
              work.transition!.status = 'reserved'
              await persist()
              reservationLeases.set(reservation.reservationId, lease)
            })
          },
          bindJob(job: InputTransitionJob) {
            return enqueue(async () => {
              assertLease()
              if (work.transition!.status !== 'reserved') {
                if (!equal(work.transition!.job, job)) fail('INPUT_TRANSITION_JOB_INVALID')
                return
              }
              if (!job.jobId || !boundedId(job.jobGeneration)
                || job.requestId !== work.transition!.reservation.proof.requestId
                || job.rawSourceSha256 !== work.transition!.reservation.proof.rawSourceSha256) fail('INPUT_TRANSITION_JOB_INVALID')
              work.transition!.job = clone(job); work.transition!.status = 'job-bound'
              await persist()
              leases.set(`${sid}:${job.jobId}:${job.jobGeneration}`, lease)
            })
          },
          prepareActivation(proof: InputTransitionActivationProof) {
            return enqueue(async () => {
              if (work.transition!.status === 'legacy-delegated') {assertLegacyLease(); return}
              assertLease()
              // Copy the declared reservation fields only. A caller may pass
              // an activation DTO that additionally carries the future Source;
              // that mutable observation is never part of this prepared proof.
              const preparedProof: InputTransitionActivationProof = {importId: proof.importId,
                transactionId: proof.transactionId, oldPointerSha256: proof.oldPointerSha256,
                writeDigests: clone(proof.writeDigests)}
              if (['activation-prepared', 'committed'].includes(work.transition!.status)) {
                if (!equal(work.transition!.activationProof, preparedProof)) fail('INPUT_SECOND_TRANSITION_REJECTED')
                return
              }
              if (work.transition!.status !== 'job-bound' || !proof.importId || !proof.transactionId
                || !recordDigest(proof.oldPointerSha256) || !Object.keys(proof.writeDigests).length
                || Object.values(proof.writeDigests).some(value => !recordDigest(value))) fail('INPUT_ACTIVATION_INVALID')
              work.transition!.activationProof = preparedProof; work.transition!.status = 'activation-prepared'
              await persist()
            })
          },
          checkActivation() {
            if (work.transition!.status === 'legacy-delegated') {assertLegacyLease(); return}
            assertLease()
            if (!['activation-prepared', 'committed'].includes(work.transition!.status)
              || !work.transition!.job || !work.transition!.activationProof) fail('INPUT_ACTIVATION_UNPROVEN')
          },
          getActivationProof() {return clone(work.transition?.activationProof)},
          isLegacy() {return work.transition?.status === 'legacy-delegated'},
          rejectSource(code = 'IMPORT_SOURCE_REJECTED') {
            return enqueue(async () => {
              assertLease()
              const transition = work.transition!
              if (!['revoked', 'reserved'].includes(transition.status) || transition.job || transition.activationProof
                || !equal(observeExact(agent.session), transition.from) || !/^[A-Z][A-Z0-9_]{0,63}$/.test(code)) {
                fail('INPUT_SOURCE_REJECTION_UNPROVEN')
              }
              transition.status = 'source-rejected'
              work.source = {kind: 'management', sourceSha256: transition.from.sourceSha256, reason: code}
              work.attempt = {...work.attempt!, prepared: true}
              delete work.attempt.snapshot
              await persist()
            })
          },
          delegateLegacy(proof: InputTransitionProof,merge?:InputLegacyMergeReference) {
            return enqueue(async () => {
              assertLease()
              const transition = work.transition!, actual = observeExact(agent.session)
              if (!['reserved', 'job-bound'].includes(transition.status) || !equal(proof, transition.reservation.proof)
                || actual.kind !== 'legacy' || actual.reason !== 'LEGACY_SEMANTIC_IMPORT') fail('INPUT_LEGACY_DELEGATION_INVALID')
              if(merge&&(transition.job||merge.schemaVersion!==1||merge.kind!=='semantic-merge-source'
                ||!boundedId(merge.importId)||!sha(merge.normalizedSha256)))fail('INPUT_LEGACY_DELEGATION_INVALID')
              if(!transition.job&&!merge)fail('INPUT_LEGACY_HANDOFF_MISSING')
              if(merge)transition.legacyRecord=clone(merge)
              transition.status = 'legacy-delegated'
              work.source = actual
              work.attempt = {...work.attempt!, prepared: true}
              await persist()
            })
          },
          commit(activation: InputTransitionActivation) {return binding.commitTransition(reservation, activation)},
          fail(code: string) {
            revoked = true; work.status = 'unknown'; work.stop ??= {status: 'unknown', code}
            return enqueue(() => save(work)).catch(report)
          },
        }
        currentLease = lease
        return lease
      },
      commitTransition(reservation: RoleplayInputTransitionReservation, activation: InputTransitionActivation) {
        const entry = reservations.get(reservation)
        return enqueue(async () => {
          if (!entry || !sha(activation.sourceSha256) || !equal(entry.work.transition?.activationProof,
            {importId: activation.importId, transactionId: activation.transactionId,
              oldPointerSha256: activation.oldPointerSha256, writeDigests: activation.writeDigests})) {
            return {kind: 'unknown' as const, code: 'INPUT_ACTIVATION_INVALID'}
          }
          const work = entry.work, transition = work.transition!
          if (transition.status === 'committed') {
            return equal(transition.activation, activation) && !work.stop && !revoked ? {kind: 'acknowledged' as const}
              : {kind: 'unknown' as const, code: 'INPUT_SECOND_TRANSITION_REJECTED'}
          }
          // Persist the nested transition through its owning work record.
          // A local transition view is not the writer's durable snapshot.
          work.transition = {...transition, activation: clone(activation)}
          if (hot !== work || !live || entry && steps.get(entry.step)?.signal.aborted) {
            work.stop ??= {status: 'unknown', code: 'INPUT_PERMISSION_REVOKED'}
            work.status = work.stop.status === 'terminal' ? 'stopped' : 'unknown'
          }
          let actual: InputSourceObservation
          try {
            const observed=observeExact(agent.session)
            if(observed.kind==='blocked')fail(observed.code)
            actual=observed
            if (actual.sourceSha256 !== activation.sourceSha256) fail('INPUT_ACTIVATION_SOURCE_MISMATCH')
          } catch (error) {
            revoked = true; work.status = 'unknown'; work.transition = {...work.transition, status: 'unknown'}
            work.stop ??= {status: 'unknown', code: 'INPUT_ACTIVATION_SOURCE_UNKNOWN'}
            report(error)
            try {await save(work)} catch (writeError) {report(writeError)}
            return {kind: 'unknown' as const, code: 'INPUT_ACTIVATION_SOURCE_UNKNOWN'}
          }
          work.transition = {...work.transition, status: 'committed', to: clone(actual)}
          work.source = {kind: 'management', sourceSha256: actual.sourceSha256, reason: 'import-transition-ack'}
          // ACK observation must still track actual Source/head, rather than
          // claiming the synthetic management reason is the actual observation.
          work.attempt = {...work.attempt!, prepared: !work.stop && !revoked}
          try {await save(work)} catch (error) {
            revoked = true; work.status = 'unknown'; work.stop ??= {status: 'unknown', code: 'INPUT_TRANSITION_WRITE_UNKNOWN'}
            report(error); return {kind: 'unknown' as const, code: 'INPUT_TRANSITION_WRITE_UNKNOWN'}
          }
          return work.stop || revoked ? {kind: 'unknown' as const, code: 'INPUT_PERMISSION_REVOKED'} : {kind: 'acknowledged' as const}
        })
      },
      current() {
        if (!hot) return undefined
        return {preparationId: hot.preparationId, receiptGeneration: hot.receiptGeneration,
          kind: continuation.isMaintenance() ? 'maintenance' as const : hot.transition?.status === 'legacy-delegated'
            ? 'legacy' as const : hot.transition ? 'management' as const : hot.source.kind,
          status: hot.status, checkpoint: clone(hot.checkpoint), attemptGeneration: hot.attemptGeneration,
          prepared: hot.attempt?.prepared === true, refs: clone(hot.refs), currency: binding.persistedCurrency()}
      },
      dispose() {
        if(!live)return
        live=false
        claimedMaintenance=undefined
        materialOwner?.dispose()
        terminal?.dispose()
        if(terminalOwners.get(sid)===terminal)terminalOwners.delete(sid)
        revoked = true; continuation.close(); currentStep = undefined; unregister(); owners.delete(agent)
        if (hot?.transition) reservationLeases.delete(hot.transition.reservation.reservationId)
        if (sessionOwners.get(sid) === agent) sessionOwners.delete(sid)
        if(terminalGates.get(sid)?.agent===agent)releaseTerminalGate(sid)
        if(liveRevocations.get(sid)===pendingRevocations)liveRevocations.delete(sid)
        for (const leaseKey of leases.keys()) if (leaseKey.startsWith(`${sid}:`)) leases.delete(leaseKey)
      },
    }
    owners.set(agent, binding)
    return binding
  }
  // The terminal writer may have committed its unknown result before
  // onBlocked could persist the matching Work notice. Reuse the completion
  // owner's current row, never a timeout or the latest inbox item.
  function interruptedStoryTerminal(sessionId:string,work:Work) {
    if(work.status!=='active'||work.stop||!work.terminalRequired||work.source.kind!=='story'||!work.checkpoint)return
    // A settled or pending record can include the full original frame. A
    // status poll should not decode it merely to discover that it is healthy.
    const row=table.get(inputCompletionKey(sessionId,work.preparationId)) as ClosedRecord|undefined
    if(row?.status!=='unknown')return
    const terminal=readCompletion(sessionId,work.preparationId)
    if(terminal?.status==='unknown'&&equal(terminal.scope.currency,currencyOfStored(work))
      &&equal(terminal.scope.receipt.checkpoint,work.checkpoint))return terminal
  }
  const api = {
    bind,beginSchemaPublication,
    schemaPublication:(session:object)=>schemaPublications.get(session),
    readRecoveryDiagnostic(sessionId:string):RoleplayInputRecoveryDiagnosticV1|null {
      const pointer=table.get(currentKey(sessionId)) as {preparationId?:string;credentialSha256?:string}|undefined
      if(!pointer)return null
      const workPrefix=`${prefix(sessionId)}work-`
      let selected:Work|undefined
      // The pointer contains no refs/work key. Match its actual identity in
      // raw inventory before validating or detaching any work; unrelated
      // history is neither diagnostic input nor a reason to clone every row.
      for(const [key,value] of table.entriesPrefix?.(workPrefix)??table.entries(workPrefix)) {
        if(!key.startsWith(workPrefix))continue
        const row=value as Partial<Work>|null|undefined
        if(!row||row.preparationId!==pointer.preparationId||row.credentialSha256!==pointer.credentialSha256
          ||!isWork(row,sessionId))continue
        if(selected)fail('INPUT_RECOVERY_CURRENT_UNKNOWN')
        selected=row
      }
      if(!selected)fail('INPUT_RECOVERY_CURRENT_UNKNOWN')
      const work=clone(selected)
      // An older pre-step exception closed the turn with no refusal receipt.
      // Report the unresolved attempt for a clean fork only. Never turn a
      // missing receipt into permission to write on the original branch.
      const terminal=interruptedStoryTerminal(sessionId,work)
      let status:Work['status']=terminal?'unknown':work.status
      if(status==='created'&&work.terminalRequired&&work.attempt){
        const session=sessionForRowFacts?.(sessionId)
        if(session){
          const cut=sessionHistoryCut<SessionEvent>(session)
          for(let seq=cut.length-1;seq>=0;seq--){
            const event=cut.at(seq)
            if(event?.type==='turn/start')break
            if(event?.type!=='turn/end')continue
            if(event.data.turn===work.attempt.turn&&event.data.reason.kind==='error')status='unknown'
            break
          }
        }
      }
      const revision=recordSha256(terminal?{work,terminal:terminal.recordSha256}:work)
      return {schemaVersion:1,revision,preparationId:work.preparationId,
        receiptGeneration:work.receiptGeneration,attemptGeneration:work.attemptGeneration,
        refs:work.refs,status,sourceKind:work.source.kind,
        ...work.checkpoint?{startSeq:work.checkpoint.startSeq}:{},
        stop:work.stop?{status:work.stop.status,code:work.stop.code??null}
          :terminal?{status:'unknown',code:terminal.code??null}:null}
    },
    /** The live proposal refusal belongs to the current Session, not its durable work. */
    readPreTurnRefusal(session:{id:string},requestId:string) {
      const agent=sessionOwners.get(session.id)
      return agent&&agent.session===session?owners.get(agent)?.preTurnRefusal(requestId):undefined
    },
    /** Exact Native refs address the admitted work; diagnostics never grant a lease. */
    readDiagnostic(sessionId:string,refs:readonly NativeInputRef[]|undefined) {
      if(!refs)return null
      const work=table.get(workKey(sessionId,refs)) as Work|undefined
      if(!work)return null
      const agent=!work.stop&&sessionOwners.get(sessionId)
      const pending=agent?owners.get(agent)?.pendingRefusal(work):undefined
      const terminal=pending?undefined:interruptedStoryTerminal(sessionId,work)
      const code=pending??terminal?.code
      return {status:pending||terminal?'unknown':work.status,sourceKind:work.source.kind,preparationId:work.preparationId,
        completedWorkRequired:work.terminalRequired===true,
        attemptGeneration:work.attemptGeneration,sourceSha256:work.source.sourceSha256,
        stop:work.stop?{status:work.stop.status,code:work.stop.code??null}
          :pending||terminal?{status:'unknown',code:code??null}:null}
    },
    readSchemaStoryWork(sessionId:string,checkpoint:NativeDurableInputWorkReceiptV1):RoleplaySchemaStoryWorkV1|undefined {
      if(checkpoint.sessionId!==sessionId)return undefined
      const recordKey=workKey(sessionId,checkpoint.refs),work=table.get(recordKey)
      if(!isWork(work,sessionId)||work.transition||work.source.kind!=='story'
        ||work.source.headRef?.kind!=='schema-head'||!work.attempt?.snapshot
        ||!equal(work.checkpoint,checkpoint))return undefined
      return {sessionId,workKey:recordKey,currency:currencyOfStored(work),refs:work.refs,checkpoint}
    },
    /** Source-free provenance only. No scope/current, ledger, Agent lookup or
     * mutation gate runs here; stopped/disposed binders never regain rights. */
    readOwnedNonNumericalBranchRowFacts(session:Session):readonly OwnedNonNumericalInputBranchRowFactV1[] {
      if(ownedRowsDisposed||!session||typeof session!=='object')return Object.freeze([])
      const known=ownedRows.get(session)
      if(!known)return Object.freeze([])
      if(session.id!==known.sessionId)fail('INPUT_OWNED_ROW_SESSION_CHANGED')
      const result:OwnedNonNumericalInputBranchRowFactV1[]=[]
      for(const row of known.rows.values()) {
        const actual=table.get(row.key)
        if(actual===undefined||actual===null)continue
        if(sameOwnedRowData(actual,row.value)) {result.push(row);continue}
        const previous=row.phase==='writing'?known.writtenPreimages.get(row.key):undefined
        if(!previous||!sameOwnedRowData(actual,previous.value)) {
          fail('INPUT_OWNED_ROW_CHANGED')
        }
        result.push(previous)
      }
      return Object.freeze(result)
    },
    /** Historical typed facts have a separate evidence type. Never register
     * them as this process's writer facts or use them to admit/recover work. */
    readColdNonNumericalBranchRowFacts(session:Session):readonly ColdNonNumericalInputBranchRowFactV1[] {
      if(ownedRowsDisposed)fail('INPUT_COLD_OWNER_DISPOSED')
      if(!sessionForRowFacts||!readColdMaterialHistory)fail('INPUT_COLD_OWNER_NOT_CONFIGURED')
      const actual=sessionForRowFacts(session.id)
      if(!actual||(actual as object)!==(session as object))fail('INPUT_COLD_SESSION_INVALID')
      return readColdNonNumericalInputBranchRowFactsV1(actual,{table,namespace:ROLEPLAY_INPUT_NAMESPACE,
        prefix,workKey,currentKey,digest,isWork,
        ownedRowKeys:new Set(ownedRows.get(actual)?.rows.keys()??[]),
        currencyOfStored:value=>currencyOfStored(value as Work),
        nonNumericalSource:value=>nonNumericalSource(value as InputSourceObservation),
        sessionForRowFacts,readColdMaterialHistory,
        assertNotDisposed:()=>{if(ownedRowsDisposed)fail('INPUT_COLD_OWNER_DISPOSED')},
      })
    },
    /** Root calls this once at Core disposal. Per-Agent disposal intentionally
     * retains only exact explanatory data for its actual Session object. */
    disposeOwnedNonNumericalBranchRowFacts():void {
      ownedRowsDisposed=true;ownedRows=new WeakMap()
      unobserveDomain?.()
      for(const sid of terminalGates.keys())releaseTerminalGate(sid)
    },
    /** Select and validate the actual closing lease. A returned view is current
     * at this synchronous boundary; retained views recheck after an await. */
    readClosingView(lease:object,scope:InputCompletionScope):InputClosingView|undefined {
      const view=closingViews.get(lease)
      return view&&equal(view.scope,scope)&&view.current()?view:undefined
    },
    readTerminalAdmissionGate:(sessionId:string)=>readTerminalAdmissionGate(sessionId),
    /** Idle task recovery needs known durable refusals before it can enqueue
     * another wake. A settled ledger without a hot schema view is not a known
     * refusal, and absence of refusal grants no Source or Native permission. */
    readTaskRecoveryBlockCode(sessionId:string):string|undefined {
      const gate=readTerminalAdmissionGate(sessionId,undefined,false)
      return gate.kind==='blocked'?gate.code:undefined
    },
    /** Historical consumption still needs the exact original work ledger. A
     * late Native stop cannot be hidden by an already written settled row. */
    verifyConsumedScope(scope:InputCompletionScope):boolean {
      return verifyConsumedScopeData(scope)
    },
    captureConsumedScopeProof,
    checkTerminalPermission(token:object,intent:MvuStateTerminalIntent):boolean {
      return terminalOwners.get(intent.sessionId)?.checkPermission(token,intent)===true
    },
    /** Stored intent is a factual association, not a cold permission token. */
    verifyTerminalIntent(intent:MvuStateTerminalIntent):boolean {
      try {
        const row=readCompletion(intent.sessionId,intent.preparationId)
        if(!row||row.plan.kind!=='numerical'||!equal(row.plan.intent,intent))return false
        const refs=row.scope.receipt.checkpoint.refs,work=table.get(workKey(intent.sessionId,refs))
        if(!isWork(work,intent.sessionId)||work.preparationId!==intent.preparationId)return false
        return work.terminalRequired===true&&equal(work.checkpoint,row.scope.receipt.checkpoint)
          &&equal(currencyOfStored(work),row.scope.currency)&&equal(work.refs,row.scope.receipt.checkpoint.refs)
          &&completion?.verifyStored(row.scope,intent)===true
      } catch {return false}
    },
    /** Driver inherits the actual chat reservation through exact job identity.
     * Cold handles can only record an already proven activation; they cannot
     * prepare a new switch, authorize ACK/story, wake or repeat the input. */
    transitionForJob(sessionId: string, jobId: string, jobGeneration: string): RoleplayInputTransitionLease | undefined {
      const hotLease = leases.get(`${sessionId}:${jobId}:${jobGeneration}`)
      if (hotLease) return hotLease
      const matches = records(sessionId).filter(work => work.transition?.job?.jobId === jobId
        && work.transition.job.jobGeneration === jobGeneration)
      if (matches.length !== 1) return undefined
      const initial = matches[0]!, reservationId = initial.transition!.reservation.reservationId
      const unavailable = () => Promise.reject(new Error('INPUT_COLD_TRANSITION_UNKNOWN'))
      return {
        reservationId,
        reserve: unavailable,
        bindJob: unavailable,
        prepareActivation: unavailable,
        delegateLegacy: unavailable,
        checkActivation() {fail('INPUT_COLD_TRANSITION_UNKNOWN')},
        getActivationProof() {return clone(initial.transition?.activationProof)},
        isLegacy() {return initial.transition?.status === 'legacy-delegated'},
        rejectSource: unavailable,
        fail(code) {
          return enqueue(async () => {
            const value = table.get(workKey(sessionId, initial.refs))
            if (!isWork(value, sessionId)) fail('INPUT_COLD_WORK_UNKNOWN')
            const work = clone(value)
            work.status = 'unknown'; work.stop ??= {status: 'unknown', code}
            await table.put(workKey(sessionId, work.refs), work)
          }).catch(report)
        },
        commit(activation) {
          return enqueue(async () => {
            const value = table.get(workKey(sessionId, initial.refs))
            if (!isWork(value, sessionId)) return {kind: 'unknown' as const, code: 'INPUT_COLD_WORK_UNKNOWN'}
            const work = clone(value), transition = work.transition
            if (!transition || transition.reservation.reservationId !== reservationId
              || !equal(transition.activationProof, {importId: activation.importId, transactionId: activation.transactionId,
                oldPointerSha256: activation.oldPointerSha256, writeDigests: activation.writeDigests})
              || !sha(activation.sourceSha256) || transition.activation && !equal(transition.activation, activation)) {
              return {kind: 'unknown' as const, code: 'INPUT_COLD_ACTIVATION_UNPROVEN'}
            }
            transition.activation = clone(activation); transition.status = 'committed'
            work.status = 'unknown'; work.stop ??= {status: 'unknown', code: 'INPUT_COLD_AUTHORITY_ABSENT'}
            try {
              await table.put(workKey(sessionId, work.refs), work)
              if (!equal(table.get(workKey(sessionId, work.refs)), work)) fail('INPUT_WRITE_UNCONFIRMED')
            } catch (error) {report(error); return {kind: 'unknown' as const, code: 'INPUT_TRANSITION_WRITE_UNKNOWN'}}
            return {kind: 'unknown' as const, code: 'INPUT_COLD_AUTHORITY_ABSENT'}
          })
        },
      }
    },
    transitionForRequest(sessionId: string, requestId: string, rawSourceSha256: string): RoleplayInputTransitionLease | undefined {
      const matches = records(sessionId).filter(work => work.transition?.reservation.proof.requestId === requestId
        && work.transition.reservation.proof.rawSourceSha256 === rawSourceSha256)
      if (matches.length !== 1) return undefined
      const transition = matches[0]!.transition!
      const hotLease = reservationLeases.get(transition.reservation.reservationId)
      if (hotLease) return hotLease
      return transition.job ? api.transitionForJob(sessionId, transition.job.jobId, transition.job.jobGeneration) : undefined
    },
  }
  return api
}
