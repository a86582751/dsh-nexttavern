// Structural contracts for the native Session branch ledger. Host-owned data
// retains unknown extension fields so replacements preserve the original record.
import type { ContextSession, ContextEvent, ContextMessage } from './roleplay-context.js'
import type { StorySurfaceReplacement } from './roleplay-message-view.js'
import type {OpeningIntent,OpeningSource} from './roleplay-opening-selection.js'
import type {MvuInheritedMessageEditProtocol} from './roleplay-mvu-prefix-facts.js'
import type {TavernSourceInheritanceOwnerV1} from './roleplay-tavern-source-inheritance-types.js'
import type {SessionHistoryReader} from './session-history.js'
import type {SessionMessageProjection} from 'dsh-nexttavern-native-session/surface'
import type {MessageSourceMaterialV1} from 'dsh-nexttavern-native-llm/types'
import type {MessageEditOperationV1} from 'dsh-nexttavern-session-format'
import type {AuthorMessageEditInputV1,AuthorMessageEditResultV1,AuthorMessageEditRefV1}
  from './roleplay-author-message-edit-types.js'
export type MessageData = NonNullable<ContextEvent['data']>
export type StoryEvent = ContextEvent
export interface ReadBranchSession extends ContextSession {
  header?: NonNullable<ContextSession['header']> & {parentSession?: string}
}
export interface BranchSession extends ReadBranchSession {
  append(type: string, data: MessageData, options: { surfaceOp: StorySurfaceReplacement; sourceEventSeqs: number[] }): StoryEvent
}
type OpeningCandidateAddress = Pick<OpeningIntent,'index'|'sourcePointer'|'sourceSha256'>
export interface ForkAnchor {
  sourceSessionId: string
  sourceAssistantMessageId?: string
  sourceAssistantSeq?: number
  sourceAssistantTurn?: number
  sourceUserMessageId?: string
  sourceUserSeq?: number
  sourceTurn: number
  previousTurnEndSeq: number | null
  /** A real Native fork whose inherited event prefix is empty. */
  nativeForkBeforeFirst?: true
  expectedSeedLength?: number
  promptText: string
  recoveryOnly?: boolean
  openingOnly?: boolean
  openingSource?: {schemaVersion: 1; importId: string; normalizedSha256: string; transactionId: string;
    renderedText?: string; renderedSha256?: string; candidate?: OpeningCandidateAddress}
}
export interface PlayerTarget {
  sessionId: string
  userMessageId?: string | null
  userSeq?: number | null
  promptText?: string
  playerVariantId?: string
  playerOrdinal?: number
  playerTextRevision?: number
  playerAppliedRevision?: number
  playerEditSourceSeq?: number
  playerEditSeq?: number | null
  editedAt?: number
  projectionOnly?: boolean
}
export interface ForkMember extends PlayerTarget {
  ordinal: number
  kind: string
  playerVariantId: string
  operationId?: string
  requestId?: string
  assistantMessageId?: string | null
  assistantSeq?: number | null
  assistantEditSeq?: number
  createdAt: number
  pending: boolean
  deleted: boolean
  failed?: boolean
  failureReason?: string
  failedAt?: number
  /** Direct route home until this request has a reply or a player anchor. */
  returnSessionId?:string
  /** A descendant can return to a reply owned by an ancestor of that session. */
  returnAssistantMessageId?:string
  deletedAt?: number
  deleteResult?: {nextSessionId: string; remaining: number; deletedOrdinal: number}
  completedAt?: number
  legacyAssistantMessageId?: string | null
  legacyAssistantSeq?: number | null
  legacyPointerRepairedAt?: number
}
export interface PlayerVariant {
  text: string
  revision: number
  currentSaveRef?:import('./roleplay-worldline-player-save.js').WorldlinePlayerSaveRefV1
  updatedAt?: number
  updatedBySessionId?: string
  schemaTaskEdit?:{schemaVersion:1;options:import('./roleplay-mvu-schema-task-edit-types.js').SchemaTaskEditOptionsV1;
    targets:Record<string,{key:string;sha256:string;
      terminal?:{kind:'not-applied';reason:import('./roleplay-mvu-schema-task-edit-types.js').SchemaTaskEditNotAppliedReason}}|null>}
}
export interface ForkGroup {
  schemaVersion: number
  groupId: string
  rootSessionId: string
  anchor: ForkAnchor
  members: ForkMember[]
  playerVariants: Record<string, PlayerVariant>
  createdAt: number
  updatedAt: number
}
export interface ForkOperation extends Pick<ForkPreparationOperation,'operationId'|'carryOpeningChat'> {
  requestId?: string
  anchor: ForkAnchor
  kind: string
  promptText: string
}
/** Ordinary Native forks retain their exact prefix without an RP turn anchor. */
export interface NativeForkPreparationAnchor {
  kind:'native-fork'
  sourceSessionId:string
  expectedSeedLength:number
  openingOnly?:never
}
export interface ForkPreparationOperation {
  operationId:string
  anchor:ForkAnchor|NativeForkPreparationAnchor
  carryOpeningChat?:true
}
export interface BranchRecord extends Partial<ForkGroup> {
  kind?:ForkOperation['kind']
  childSessionId?: string
  sessionId?: string
  sourceRecordSessionId?: string
  operationId?: string
  requestId?: string
  ordinal?: number
  state?: string
  abortedAt?: number
  sourceSeq?: number
  targetSeq?: number
  editSeq?: number | null
  role?: 'user' | 'assistant'
  textSha256?: string
  userMessageId?: string
  userSeq?: number
  revision?: number
}
export interface RecordTable<T> {
  get(key: string): T | undefined
  keys?():IterableIterator<string>
  keysPrefix?(prefix:string):IterableIterator<string>
  entries(): Iterable<[string, T]>
  entriesPrefix?(prefix:string|readonly string[]):Iterable<[string,T]>
  put(key: string, value: object): Promise<unknown>
  delete(key: string): Promise<unknown>
  update(key: string, update: (current: T | undefined) => object): Promise<unknown>
}
export interface ForkLookup {
  groups: ForkGroup[]
  inheritedAssistantMessageIds?:string[]
  interruptedBranchLinks?:{sessionId:string;direction:'source'|'child';ordinal:number;pending?:boolean}[]
}
export interface BranchProjection {
  groupId: string
  currentOrdinal: number
  total: number
  members: { sessionId?: string; ordinal: number; sourceOrdinal: number; kind?: string; pending: boolean }[]
}
export interface PlayerProjection {
  userMessageId?: string
  assistantMessageId: string | null
  canTruncate?: boolean
  group: BranchProjection | null
  editConflict?:{operationId:string;requestedText:string;
    reason:import('./roleplay-mvu-schema-task-edit-types.js').SchemaTaskEditNotAppliedReason}
}
export interface SurfaceEntry { seq: number; kind: string; messageId?: string }
export interface RegistrationResult { groupId: string; ordinal: number; total: number; playerOrdinal?: number; playerTotal: number }
export interface ReplacementResult { changed: number; matched: number; replayed: boolean }
/** The format plugin owns event construction and interpretation; branch code owns effects and locks. */
export interface WorldlinePrefixProjection {
  nodes: readonly number[]
  projectedMessageAt(seq:number):ContextMessage | undefined
}
export interface WorldlineMessageEdits extends MvuInheritedMessageEditProtocol {
  append(session: BranchSession, targetSeq: number, identity: {role: 'user' | 'assistant'; messageId: string}, text: string,
    sourceMaterial?:MessageSourceMaterialV1,operation?:MessageEditOperationV1,
    patch?:import('dsh-nexttavern-session-format').MessageEditPatchV3,bodyChanged?:boolean): StoryEvent
  latest(events: readonly StoryEvent[], targetSeq: number): StoryEvent | null
  current(session: ReadBranchSession,
    events:{readonly length:number;at(seq:number):StoryEvent|undefined}): readonly StoryEvent[]
  /** Replay the complete raw [0, cut) prefix, without creating a Session. */
  projectPrefix(events:readonly StoryEvent[]):WorldlinePrefixProjection
  lookupOperation?(session:ReadBranchSession,events:{readonly length:number;at(seq:number):StoryEvent|undefined},
    operationId:string):StoryEvent|undefined
  lookupTarget?(session:ReadBranchSession,events:{readonly length:number;at(seq:number):StoryEvent|undefined},
    targetSeq:number):StoryEvent|undefined
}
export interface WorldlineAuthorEditAdmissionV1 {
  patch?:import('dsh-nexttavern-session-format').MessageEditPatchV3
  readonly input:AuthorMessageEditInputV1
  readonly operation:MessageEditOperationV1
  assertSourceCurrent():void
  complete(result:AuthorMessageEditResultV1):void
}
export interface WorldlineDependencies {
  /** Runs under the actual target admission lock, before any Native append. */
  prepareAuthorMessagePatch?(session:BranchSession,event:StoryEvent,input:AuthorMessageEditInputV1)
    :import('dsh-nexttavern-session-format').MessageEditPatchV3|undefined
  /** Reuse the message owner’s version, including opaque Native fields. */
  readMessageVersion?(session:ReadBranchSession,event:StoryEvent):string
  authorTaskEditOptions?(session:BranchSession,event:StoryEvent,operationId:string)
    :Promise<import('./roleplay-mvu-schema-task-edit-types.js').SchemaTaskEditOptionsV1|undefined>
  authorEditReference?(sessionId:string,operationId:string,editSeq:number):AuthorMessageEditRefV1|undefined
  sourceInheritance?:TavernSourceInheritanceOwnerV1
  ownsReservation?(childSessionId:string,sourceSessionId:string,operationId:string):boolean|undefined
  forkGroupOperations?(lineage:readonly string[]):readonly string[]|undefined
  forkGroupKeys?(lineage:readonly string[],load:()=>Iterable<[string,unknown]>,
    scoped?:(subjects:readonly string[])=>Iterable<[string,unknown]>|undefined,
    addressOrder?:()=>Iterable<string>):readonly string[]
  messageEdits: WorldlineMessageEdits
  flushEdits(session: BranchSession): Promise<void>
  /** Synchronous denial precedes append/fanout; durable denial follows flush. */
  checkNumericalTextEdit?(sessionId:string,targetSeq:number):Promise<void>
  prepareNumericalTextEdit?(session:BranchSession,event:StoryEvent,text:string,
    options:import('./roleplay-mvu-schema-task-edit-types.js').SchemaTaskEditOptionsV1)
    :Promise<import('./roleplay-mvu-schema-task-edit-types.js').SchemaTaskEditIntent|undefined>
  persistNumericalTextEditIntent?(intent:import('./roleplay-mvu-schema-task-edit-types.js').SchemaTaskEditIntent):Promise<void>
  appendNumericalTextEdit?(session:BranchSession,intent:import('./roleplay-mvu-schema-task-edit-types.js').SchemaTaskEditIntent,
    append:()=>StoryEvent,admit?:()=>void):Promise<{event:StoryEvent;numericalPending:boolean}>
  recoverNumericalTextEdit?(session:ReadBranchSession,admit?:()=>void)
    :Promise<import('./roleplay-mvu-schema-task-edit-types.js').SchemaTaskEditRecovery|undefined>
  recoverExistingNumericalUserEdit?(session:BranchSession,
    request:import('./roleplay-mvu-schema-task-edit-types.js').SchemaExistingUserEditRecoveryRequest,
    authorize:(edit:StoryEvent,storedOrigin?:import('./roleplay-mvu-schema-task-edit-types.js').SchemaExistingUserEditRequestOrigin)
      =>import('./roleplay-mvu-schema-task-edit-types.js').SchemaExistingUserEditRequestOrigin):Promise<{replayed:boolean}>
  beginNumericalEdit?(sessionId:string):void
  persistNumericalEdit?(sessionId:string,editSeq:number):Promise<void>
  reconcileNumericalEdit?(sessionId:string,editSeq:number):Promise<boolean>
  confirmUnchangedNumericalEdit?(sessionId:string):boolean
  safeId(value: unknown): string
  keyOf(sessionId: string, suffix: string): string
  sha256(value: unknown): string
  T: { branch: RecordTable<BranchRecord> } & Record<'cards' | 'worldbook' | 'rules' | 'opening' | 'status' | 'decision' | 'scene' | 'memory', RecordTable<Record<string, unknown>>>
  eventsOf(session: ReadBranchSession): readonly StoryEvent[]
  eventAt?(session:ReadBranchSession,seq:number):StoryEvent|undefined
  archivedMessage?(session:ReadBranchSession,seq:number):boolean|undefined
  nativeHistory?:Pick<SessionHistoryReader,'cut'>
  projections?:()=>readonly SessionMessageProjection[]
  isCompletedTurnEnd(event: StoryEvent): boolean
  surfaceEvents(session: ReadBranchSession): StoryEvent[]
  textOf(content: unknown): string
  cloneBranchRecord<T>(value: T): T
  ctx: { sessions: { get(id: string): BranchSession | undefined } }
  internalTaskSeqs(session: ReadBranchSession): Set<number>
  importActiveKey(id: string): string
  /** New versioned openings require the selection owner's actual source/native/state projection. */
  readOpeningIntent?(source:OpeningSource):OpeningIntent | null
  /** Supplied only after Core validates actual Source, completed Native facts
   * and the domain receipt. Targets expose the active import identity tuple;
   * stored schema-7 JSON cannot supply this reader or its complete proof. */
  readProgramOpeningTarget?(session:ReadBranchSession,event:StoryEvent):{
    source:Pick<OpeningSource,'importId'|'normalizedSha256'|'transactionId'|'sourceRecordSessionId'>;
    operationId:string;messageId:string;seq:number;turn:number;
    renderedText:string;renderedSha256:string;candidate?:OpeningCandidateAddress
  } | undefined
  /** Core joins current Source, Native/domain closure and the exact closing
   * ACK before fork navigation can settle its requested output. Undefined is
   * legacy; null recognizes the new protocol but denies completion. */
  readProgramOpeningSettlement?(session:ReadBranchSession,operationId:string,messageId:string):{
    messageId:string;seq:number;turn:number
  } | null | undefined
  readOpeningVariantSettlement?(session:ReadBranchSession,operationId:string):Promise<{
    messageId:string;seq:number;turn:number
  } | null>
  resolveRoleplaySession(id: string): Promise<BranchSession | null | undefined>
  withPlayerSaveTarget<T>(id:string,work:(session:BranchSession|null)=>Promise<T>):Promise<T>
  isRoleplaySession(session: BranchSession): boolean
  ensureState(id: string): { branchReady: boolean }
  ensureBranch(session: BranchSession, options?: { cadenceAnchorSeq: number; cadenceTurn: number }): Promise<unknown>
  /** Numeric readiness is independent of static inheritance readiness. */
  commitDerivedBasis?(operation: ForkOperation, child: BranchSession): Promise<void>
  durableSeq(value: unknown): number | null
  canonicalAssistantForTurn(session: ReadBranchSession, turn: number): StoryEvent | null | undefined
  surfaceEntries(session: ReadBranchSession): SurfaceEntry[]
  withDecisionMutationLock<T>(id: string, work: () => Promise<T>): Promise<T>
  normalizeDecisionRecord(value: unknown): Record<string, unknown> | null
  cloneRecord<T>(value: T): T
  provenanceSeq(value: unknown): number | null
}
