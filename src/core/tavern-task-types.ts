import {decodeTaskRecord} from './tavern-task-primitives.js'
import type {AuthorDialogPromptV1,AuthorDialogNativeCompletionV1} from './roleplay-author-dialog.js'
import type {OwnedAuthorDialogActivationV1} from 'dsh-nexttavern-native-subagent'
import type {OwnedRubyTaskActivationV1,OwnedRubyTaskOwnerV1,OwnedRubyTaskMessageV1}
  from 'dsh-nexttavern-native-subagent'
import type {NativeCompletedInputWorkReceiptV1,NativeDurableInputWorkReceiptV1,NativeInputStopNoticeV1}
  from 'dsh-nexttavern-native-agent-loop'

export interface RubyTaskNativeCompletionV1 {
  readonly schemaVersion:1
  readonly encoding:'native-ruby-task-completion-v1'
  readonly taskId:string
  readonly generation:string
  readonly childSessionId:string
  readonly promptPlanSha256:string
  readonly resultSha256:string
  readonly nativeCompletedWork:NativeCompletedInputWorkReceiptV1
}
export interface RubyTaskSpecV1 extends Pick<OwnedRubyTaskActivationV1,
  'temperature'|'topP'|'topK'|'presencePenalty'|'frequencyPenalty'|'reasoningEffort'> {
  readonly promptPlanSha256:string
  readonly orderedMessages:readonly OwnedRubyTaskMessageV1[]
  readonly mainInputMessageIndex?:number
  /** Called only after the actual durable Tavern job owns id/generation. */
  createOwner(job:TaskJob):OwnedRubyTaskOwnerV1
}

export interface TaskSession {id: string}
export interface TaskAgent {session?: TaskSession; options?: {subagentDepth?: unknown; provider?: string; model?: string; reasoningEffort?: unknown}}
export interface TaskRoute {provider: string; model: string; reasoningEffort?: unknown}
export type TaskStatus = 'queued' | 'running' | 'waiting-main' | 'completed' | 'failed' | 'cancelled' | 'stale'
export type TaskExecutionPolicy = 'independent'
export interface StoredTask {
  authorExecution?:{readonly childSessionId:string;readonly messageId:string}
  authorNativeCheckpoint?:Omit<import('dsh-nexttavern-native-agent-loop').NativeAuthorGenerationCheckpointV1,'signal'|'current'>
  authorNativeResult?:import('dsh-nexttavern-native-agent-loop').NativeAuthorGenerationCompletionV1
  authorNativeTerminal?:import('dsh-nexttavern-native-agent-loop').NativeAuthorGenerationTerminalV1
  authorEffects?:import('dsh-nexttavern-session-format').AuthorGenerationEffectsProgressV1
  authorEffectsTerminalRef?:import('dsh-nexttavern-session-format').AuthorGenerationEffectsRefV1
  authorDialogCompletion?:AuthorDialogNativeCompletionV1
  rubyTaskCompletion?:RubyTaskNativeCompletionV1
  rubyNativeCompletedWork?:{readonly generation:string;readonly receipt:NativeCompletedInputWorkReceiptV1}
  rubyNativeCheckpoint?:{readonly generation:string;readonly receipt:NativeDurableInputWorkReceiptV1}
  rubyNativeStop?:{readonly generation:string;readonly notice:NativeInputStopNoticeV1}
  schemaVersion: 1 | 2
  id: string
  sessionId: string
  kind: string
  status: TaskStatus
  branchId?: string
  execution?: 'inline' | 'spawn'
  executionPolicy?: TaskExecutionPolicy
  generation?: string
  main?: TaskRoute
  actualRoute?: TaskRoute
  source?: unknown
  sourceHash?: string
  input?: Record<string, unknown>
  promptContext?: import('./tavern-task-context.js').MaintenancePromptContext
  allowedTools?: string[]
  generationOptions?: {maxTokens?: number}
  background?: boolean
  createdAt?: number
  updatedAt?: number
  result?: unknown
  error?: string | null
  failure?: unknown
  validationFailures?: number
  /** A schema proposal is one explicit result, never an automatic repair loop. */
  validationFailurePolicy?:'terminal'
  fallbackToMain?:false
  [key: string]: unknown
}
export interface TaskJob extends StoredTask {
  generation: string
  execution: 'inline' | 'spawn'
  main: TaskRoute
  actualRoute: TaskRoute
  input: Record<string, unknown>
}
export interface TaskSelection {
  execution: 'inline' | 'spawn'
  main: TaskRoute
  actualRoute: TaskRoute
  policyRevision?: unknown
}
export interface TaskSpec<S, A> {
  executionPolicy?: TaskExecutionPolicy
  /** Only the actual Author dialog owner supplies this frozen plan. */
  authorDialog?:AuthorDialogPromptV1
  authorOwner?:{
    current():boolean
    checkpoint(input:import('./roleplay-task-host-types.js').AuthorDialogCheckpointV1)
      :Promise<void|import('dsh-nexttavern-session-format').AuthorGenerationEffectsReceiptV1>
    terminal?(input:import('dsh-nexttavern-native-agent-loop').NativeAuthorGenerationTerminalV1,signal:AbortSignal)
      :Promise<void|import('dsh-nexttavern-session-format').AuthorGenerationEffectsRefV1>
    stream?(input:import('dsh-nexttavern-native-agent-loop').NativeAuthorGenerationStreamV1):void
  }
  rubyTask?:RubyTaskSpecV1
  session: S
  agent?: A
  kind: string
  source: unknown
  input: Record<string, unknown>
  signal?: AbortSignal
  promptContext?: import('./tavern-task-context.js').MaintenancePromptContext
  tools?: string[]
  format?: string
  background?: boolean
  /** Setting repair uses its current snapshot. Director notes require the exact job id. */
  retryBackground?: boolean|string
  /** Explicit retry of the current archive (true) or a specific frozen task (id). */
  retryCompaction?: true|string
  requestKey?: unknown
  /** Expand the owned template when a notes dispatch is actually admitted. */
  renderSystem?(frozen: string): string
  maxTokens?: number
  timeoutMs?: number
  selection?: TaskSelection
  validationFailurePolicy?:'terminal'
  fallbackToMain?:false
  validate?(value: unknown): unknown | PromiseLike<unknown>
  onAdmission?(job: TaskJob): unknown | PromiseLike<unknown>
  onResult?(job: TaskJob): unknown | PromiseLike<unknown>
}
export interface TaskResult {
  stopReason: string
  output?: {type: string; text?: string}[]
  structured?: unknown
}
export interface TaskChild {
  id: string
  result: PromiseLike<TaskResult>
  dispose(): unknown
  localAgent?: {session?: {events?: {type: string; data?: {reason?: unknown}}[]}}
}
export interface TavernTaskLocatorV1 {
  readonly schemaVersion:1
  readonly encoding:'tavern-task-locator-v1'
  readonly children?:readonly string[]
}
/** The locator only narrows a query. Task ownership and activity always come
 * from the exact authoritative job body. */
export function taskRecordOwner(value:unknown):string|undefined {
  const row=taskObject(value),owner=row?.sessionId??row?.branchId
  return typeof owner==='string'&&owner?owner:undefined
}
export function taskLocatorChildren(value:unknown):readonly string[] {
  const row=taskObject(value)
  return row?.schemaVersion===1&&row.encoding==='tavern-task-locator-v1'&&Array.isArray(row.children)
    ?row.children.filter((child):child is string=>typeof child==='string'&&child.length>0):[]
}
export interface TavernTaskRecordTable {
  get(key:string):unknown
  entries():Iterable<[string,unknown]>
  entriesPrefix?(prefix:string|readonly string[]):Iterable<[string,unknown]>
  keys?():IterableIterator<string>
  keysPrefix?(prefix:string):IterableIterator<string>
  put(key:string,value:unknown):unknown|PromiseLike<unknown>
}
export interface TaskOptions<S, A> {
  auxiliaryInstructions?(session:S,kind:string):string|undefined
  table:TavernTaskRecordTable
  recoverTaskLocator?(key:string,value:unknown):void
  /** Actual Domain row changes, including writes by other owners. */
  observeRecords?(observe:(change:import('@deepseek-ai/dsh-storage-domain').DomainChanged)=>void):()=>void
  inspectAuthorGeneration?(job:TaskJob):Promise<{
    completion?:import('dsh-nexttavern-native-agent-loop').NativeAuthorGenerationCompletionV1;
    terminal?:import('dsh-nexttavern-native-agent-loop').NativeAuthorGenerationTerminalV1}|undefined>
  policy: {resolve(session: S, kind: string, agent?: A): TaskSelection | PromiseLike<TaskSelection>}
  subagents?: {start(mode: 'spawn', request: {
    parent?: A
    signal: AbortSignal
    agentOptions: TaskRoute & {tavernTaskId: string; maxTokens?: number}
    maxDepth: 1
    toolFilter: {allow: string[]}
    label: string
    persona?: string
    isolatedSystem?: string
    prompt: {type: 'text'; text: string}[]
    activation?:OwnedAuthorDialogActivationV1
    authorOwner?:import('dsh-nexttavern-native-agent-loop').NativeAuthorGenerationOwnerV1
    rubyActivation?:OwnedRubyTaskActivationV1
    rubyOwner?:OwnedRubyTaskOwnerV1
  }, parentPublication?: (session:object)=>Promise<void>|undefined): TaskChild | PromiseLike<TaskChild>}
  isCurrent?(session: S, job: StoredTask): boolean | PromiseLike<boolean>
  isHistoricalResultCurrent?(session:S,job:StoredTask):boolean | PromiseLike<boolean>
  canPublishResult?(session:S,job:StoredTask,fromNativeResult:boolean):boolean | PromiseLike<boolean>
}
export interface Admission<S, A> {
  job: TaskJob
  spec: TaskSpec<S, A>
  generation: string
  ready: boolean
  promise: Promise<unknown>
  resolve(value: unknown): void
  reject(reason?: unknown): void
  readyForDispatch(): void
}
export interface Batch<S, A> {key: string; session: S; items: Map<string, Admission<S, A>>; scheduled: boolean; running: boolean}
export interface SharedBatch<S, A> {session: S; items: Admission<S, A>[]; expiry: Promise<void> | null}
export interface TaskControl<S, A> {generation: string; controller: AbortController; batch?: SharedBatch<S, A>}

export const taskObject = (value: unknown): Record<string, unknown> | undefined =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined

export interface TelemetryRoute {
  provider?: unknown
  model?: unknown
  reasoningEffort?: unknown
}

/** Historical usage needs card and novel workflows and branchId-only records
 * that cannot execute as a current Tavern task. */
export interface TelemetryJob {
  id: string
  sessionId?: string
  branchId?: string
  childSessionId?: string
  childSessionIds?: string[]
  kind: string
  status: string
  createdAt: number
  startedAt?: number | null
  completedAt?: number | null
  failedAt?: number | null
  generation?: string
  input?: {taskStage?: string; character?: {name?: string; id?: string}}
  actualRoute?: TelemetryRoute
  error?: unknown
  failure?: {category?: string}
  progress?: unknown
  fallback?: {
    from?: TelemetryRoute
    to?: TelemetryRoute
    at?: unknown
    reason?: string
    failure?: {category?: string; code?: unknown; status?: unknown}
  }
}

export function isTelemetryJob(value: unknown): value is TelemetryJob {
  const row=taskObject(value)
  if(!row||!['id','kind','status'].every(key=>typeof row[key]==='string')
    ||typeof row.createdAt!=='number'||!Number.isFinite(row.createdAt))return false
  if(['sessionId','branchId','childSessionId','generation'].some(key=>row[key]!==undefined&&typeof row[key]!=='string')
    ||['startedAt','completedAt','failedAt'].some(key=>row[key]!=null&&(typeof row[key]!=='number'||!Number.isFinite(row[key]))))return false
  if(row.childSessionIds!==undefined
    &&(!Array.isArray(row.childSessionIds)||!row.childSessionIds.every(id=>typeof id==='string')))return false
  if(row.input!==undefined) {
    const input=taskObject(row.input)
    if(!input)return false
    if(input.character!==undefined) {
      const character=taskObject(input.character)
      if(!character||['name','id'].some(key=>character[key]!==undefined&&typeof character[key]!=='string'))return false
    }
  }
  if(row.actualRoute!==undefined&&!taskObject(row.actualRoute))return false
  if(row.fallback!==undefined) {
    const fallback=taskObject(row.fallback)
    if(!fallback||['from','to','failure'].some(key=>fallback[key]!==undefined&&!taskObject(fallback[key]))
      ||fallback.reason!==undefined&&typeof fallback.reason!=='string')return false
    const failure=taskObject(fallback.failure)
    if(failure?.category!==undefined&&typeof failure.category!=='string')return false
  }
  return true
}

const isRoute = (value: unknown): value is TaskRoute => {
  const route=taskObject(value)
  return !!route && typeof route.provider==='string' && typeof route.model==='string'
}
export function storedTask(value: unknown): StoredTask | null {
  const record=decodeTaskRecord(value)
  if(!record)return null
  for(const key of ['generation','sourceHash'])if(record[key]!==undefined&&typeof record[key]!=='string')return null
  for(const key of ['createdAt','updatedAt','validationFailures'])if(record[key]!==undefined&&typeof record[key]!=='number')return null
  if(record.error!=null&&typeof record.error!=='string')return null
  if(record.background!==undefined&&typeof record.background!=='boolean')return null
  if(record.validationFailurePolicy!==undefined&&record.validationFailurePolicy!=='terminal')return null
  if(record.fallbackToMain!==undefined&&record.fallbackToMain!==false)return null
  if(record.input!==undefined&&!taskObject(record.input))return null
  for(const key of ['main','actualRoute'])if(record[key]!==undefined&&!isRoute(record[key]))return null
  if(record.allowedTools!==undefined&&(!Array.isArray(record.allowedTools)||!record.allowedTools.every(value=>typeof value==='string')))return null
  if(record.generationOptions!==undefined) {
    const options=taskObject(record.generationOptions)
    if(!options || (options.maxTokens!==undefined&&typeof options.maxTokens!=='number'))return null
  }
  if(record.execution!==undefined&&record.execution!=='inline'&&record.execution!=='spawn')return null
  return record as StoredTask
}
export function executableTask(value: unknown): TaskJob | null {
  const record=storedTask(value)
  return record && typeof record.generation==='string' && record.execution!==undefined && record.main && record.actualRoute && record.input ? record as TaskJob : null
}
