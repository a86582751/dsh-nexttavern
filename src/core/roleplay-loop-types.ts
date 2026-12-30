import type { ContextEvent, ContextMessage, ContextSession,ContextStoryEntryReader } from './roleplay-context.js'
import type { StorySurfaceOp } from './roleplay-message-view.js'
import type { TaskMessage } from './tavern-task-context.js'
import type { HostAgent, HostSession } from './roleplay-task-host-types.js'
import type { createRoleplayTaskHost } from './roleplay-task-host.js'
import type { CompletionSnapshot, CompletionState } from './roleplay-completion-types.js'
import type { DecisionJob, DecisionRecord } from './roleplay-decision-types.js'
import type { PreparationTable,PhaseACandidate } from './roleplay-preparation-types.js'
import type { createRoleplayStatus } from './roleplay-status.js'
import type {RoleplayInputBinding,InputPreparationCurrency} from './roleplay-input-preparation.js'
import type {PhaseABranchRowFactsWriterV1} from './roleplay-phase-a-row-facts.js'
import type {ForkLookup} from './roleplay-worldline-types.js'
import type {TaskSubmissionBindings} from './roleplay-task-tools-types.js'
import type {GenerateOptions,FinishReason,ResolvedRetryPolicy,StreamChunk} from 'dsh-nexttavern-native-llm'
import type {RequestFinishAction} from '@deepseek-ai/dsh-agent'
import type {ObjectJsonSchema,ToolDefinition} from '@deepseek-ai/dsh-tools'
import type {SessionMessageProjection} from 'dsh-nexttavern-native-session/surface'

export interface LoopSession extends HostSession {
  append(type: string, data: TaskMessage, options: {
    surfaceOp: StorySurfaceOp
    sourceEventSeqs?: number[]
  }): ContextEvent
}
export interface LoopAgent extends HostAgent {
  session: LoopSession
  steer: NonNullable<HostAgent['steer']>
  readonly inbox:{readonly hasPending:boolean}
  readonly programmaticGeneration?: {operationId: string} | null
  cancel?(cause:{kind:'hook';reason:string},options:{keepInbox:true}):void
}
export interface LoopPayload {
  agent: LoopAgent
  turn: number
  step: number
  messages: readonly ContextMessage[]
  signal?: AbortSignal
}
// Pinned alpha.3 agent PreStepDecision; keep request-series metadata intact.
export type StepDecision = {kind: 'enter'; messages: readonly ContextMessage[]; startsRequestSeries?: true;
  systemSections?: readonly string[]; [key: string]: unknown}
  | {kind: 'reject'; [key: string]: unknown}
export interface LoopPreparation extends Record<string, unknown> {
  inputPreparation?: InputPreparationCurrency
  schemaVersion: 1
  id: string
  sessionId: string
  branchId: string
  turn: number
  messages: readonly ContextMessage[]
  status: string
  createdAt: number
  sourceHash: string
}
export interface LoopState extends CompletionState {lastPreparedTurn: number}
export interface PromptPart {name: string; [key: string]: unknown}
export interface PromptPresentation {
  contexts: PromptPart[]
  sections: PromptPart[]
  [key: string]: unknown
}
type StepToolProjection = (definition:ToolDefinition)=>ToolDefinition|{description:string;parameters:ObjectJsonSchema & ToolDefinition['parameters']}|undefined
/** Fields consumed from the pinned native assistant stream contract. */
export type LoopAssistantStreamFrame =
  | {type:'start';attemptId:string;turn:number;step:number}
  | {type:'chunk';attemptId:string;chunk:{type:string}}
  | {type:'end';attemptId:string}
export interface LoopCompaction {
  finishTurn?(agent: LoopAgent, signal?: AbortSignal): PromiseLike<unknown>
}
export interface LoopPtcRuntime { readonly language: string }
export interface LoopContext {
  on(name:'llm/stream',hook:(options:GenerateOptions,next:()=>AsyncIterable<StreamChunk>)=>AsyncIterable<StreamChunk>,options:{global:boolean}):unknown
  on(name:'agent/request',hook:(payload:{agent:LoopAgent;turn:number;step:number;signal:AbortSignal},next:()=>Promise<unknown>)=>Promise<unknown>):unknown
  on(name:'agent/request-finish',hook:(payload:{agent:LoopAgent;turn:number;step:number;signal:AbortSignal;
    reason:FinishReason;retryPolicy:ResolvedRetryPolicy|undefined},next:()=>Promise<RequestFinishAction>)=>Promise<RequestFinishAction>,
    options:{prepend:true}):unknown
  on(name:'agent/assistant-stream',hook:(payload:{agent:LoopAgent;frame:LoopAssistantStreamFrame})=>void,options:{global:true}):unknown
  on(name:'nexttavern/request-first-output',hook:(payload:{agent:LoopAgent;attemptId:string})=>void,options:{global:true}):unknown
  on(name:'session/event',hook:(session:ContextSession,event:ContextEvent)=>void,options:{global:true}):unknown
  on(name: 'nexttavern/project-step-tools', hook: (agent:LoopAgent)=>StepToolProjection|undefined): unknown
  on(name: 'system-prompt/assemble', hook: (assembly: PromptPresentation,
    context: {agent?: LoopAgent; toolStep?: {declarations:readonly ToolDefinition[]}},
    next: () => Promise<PromptPresentation>) => Promise<PromptPresentation>): unknown
  on(name: 'agent/pre-step', hook: (payload: LoopPayload, next: () => Promise<StepDecision>) => Promise<StepDecision>): unknown
  on(name: 'agent/turn-stopping', hook: (payload: {agent?: LoopAgent; turn: number; signal?: AbortSignal}) => Promise<void>): unknown
  effect(work: () => unknown, label: string): unknown
  tools: {
    guard?(hook: (execution: {agent?: LoopAgent; name: string; arguments?:unknown}) => string | undefined): unknown
  }
  logger?: {warn?(message: string): void; info?(message:string):void}
  get(name: 'compaction'): LoopCompaction | null | undefined
}
type TaskHost = ReturnType<typeof createRoleplayTaskHost>
export interface LoopDependencies {
  nativeOwnerForSeq?(session:HostSession,seq:number):string
  ownsStoryMemoryCompletion?(sessionId:string):boolean
  storyEntryReader?:ContextStoryEntryReader
  previousWorldbook?(session:HostSession):string|undefined
  statusStory?(session:HostSession,turn:number,seqs:readonly number[]):ReturnType<ContextStoryEntryReader['surfaceEntriesAt']>|undefined
  projections?():readonly SessionMessageProjection[]
  submissionBindings:TaskSubmissionBindings
  /** Same actual Core Phase-A writer registry as preparation/inheritance. */
  rowFacts?:PhaseABranchRowFactsWriterV1
  inputBinding?(agent:LoopAgent):RoleplayInputBinding | undefined
  programOpeningOwner?(agent:LoopAgent,turn?:number):boolean
  inputSnapshotCurrent?(session:LoopSession,snapshot:CompletionSnapshot):boolean
  authorContext?(session:HostSession):{revision:string;parts:{section:string;name:string;text:string;renderedText:string}[]}
  adaptationScope?(session:LoopSession):string
  importPromptCheckpoint?(session:LoopSession):{importId:string;normalizedSha256:string;opening:string;openingChoicePending?:boolean}|null
  ctx: LoopContext
  T: {branch: PreparationTable & {
    entries(): Iterable<[string, Record<string, unknown>]>
    entriesPrefix?(prefix:string|readonly string[]):Iterable<[string,Record<string,unknown>]>
  }; decision: PreparationTable<DecisionRecord>}
  tavernTasks: TaskHost['tavernTasks']
  clusterJob: TaskHost['clusterJob']
  clusterPhase: TaskHost['clusterPhase']
  characterCluster: TaskHost['characterCluster']
  characterRoster: TaskHost['characterRoster']
  taskAgents: Map<string, HostAgent>
  isRoleplaySession(session: ContextSession | null | undefined): boolean
  activeCardWorkflow(session: LoopSession): {kind: string; id?: string} | null | undefined
  ensureState(id: string): LoopState
  withDecisionMutationLock<T>(id: string, work: () => Promise<T>): Promise<T>
  normalizeDecisionRecord(value: DecisionRecord | null | undefined): DecisionRecord | null
  resumeStatusMaintenance: TaskHost['resumeStatusMaintenance']
  resumeMemoryWork: TaskHost['resumeMemoryWork']
  resumeCardWorkflows(session: LoopSession, agent: LoopAgent, signal?: AbortSignal): Promise<unknown>
  resumeNovelExports(session: LoopSession, agent: LoopAgent, signal?: AbortSignal): Promise<unknown>
  withImportLock<T>(id: string, key: string, work: () => Promise<T>): Promise<T>
  ensureBranch(session:LoopSession):Promise<void>
  reconcileCanonicalPlayerVariants(session:LoopSession,index?:ForkLookup):Promise<unknown>
  buildForkLookupIndex(session:LoopSession):ForkLookup
  buildPhaseA(session: LoopSession, payload: LoopPayload, state: LoopState): Promise<readonly ContextMessage[]>
  buildPhaseACandidate(session:LoopSession,payload:LoopPayload,state:LoopState):Promise<PhaseACandidate>
  storyWindowSettings(session: LoopSession): {tail: number}
  /** First-output deadline per model request; omitted keeps the 90-second default. */
  firstResponseTimeoutMs?: number
  runStatusObligation(session:import('./roleplay-status-types.js').StatusSession,
    event:import('./roleplay-status-types.js').StatusEvent|null|undefined,via?:string,
    options?:import('./roleplay-status-types.js').StatusRunOptions):
    ReturnType<ReturnType<typeof createRoleplayStatus>['runStatusObligation']>|import('./roleplay-mvu-schema-maintenance.js').MvuSchemaMaintenanceJob
  publishTurnDecision(session: LoopSession, event: ContextEvent, snapshot: CompletionSnapshot, narrative: string, signal?: AbortSignal): DecisionJob
  runPhaseBC(session: LoopSession, event: ContextEvent, state: LoopState, snapshot: CompletionSnapshot, signal?: AbortSignal): Promise<unknown>
}
