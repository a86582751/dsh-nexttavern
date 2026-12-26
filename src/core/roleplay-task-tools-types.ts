import type { HostAgent, HostSession } from './roleplay-task-host-types.js'
import type { createRoleplayTaskHost } from './roleplay-task-host.js'
import type { CharacterInputSource } from './character-cluster-projection.js'
import type { TaskMessage } from './tavern-task-context.js'
import type { RoleplayInputBinding } from './roleplay-input-preparation.js'

export interface TaskToolExecution {
  readonly callId?:string
  readonly rootCallId?:string
  concludeTurn?():void
  agent?: HostAgent
  signal?: AbortSignal
  deferContext?(message: TaskMessage): unknown
}
export type TaskSubmitArguments = {kind:string;result:unknown}
  | {id:string;generation:string;result:unknown}
export type TaskReadArguments = ({kind:string}|{id:string}) & {offset?:number;maxChars?:number}
export type TaskSubmissionBindings=ReturnType<typeof import('./roleplay-task-tools.js').createTaskSubmissionBindings>
export interface TaskToolArguments extends Record<string, unknown> {
  id?: string
  generation?: string
  offset?: number
  maxChars?: number
  action?: string
  kind?: 'agreements'
  scope?: string
  limit?: number
  character_ids?: string[]
  mode?: 'original'|'organized'
}
export interface TaskToolRecord extends Record<string, unknown> {
  sessionId?: string
  status?: string
  generation?: string
  turn?: number
  childSessionId?: string
  text?: unknown
  source?: {workflowType?: string; workflowId: string; generation?: string}
}
export interface TaskToolTable {
  get(key: string): TaskToolRecord | null | undefined
  entries(): Iterable<[string, TaskToolRecord]>
  put(key: string, value: unknown): unknown | PromiseLike<unknown>
}
type TaskHost = ReturnType<typeof createRoleplayTaskHost>
export interface TaskToolsDependencies {
  submissionBindings:TaskSubmissionBindings
  inputBinding?(agent:HostAgent):Pick<RoleplayInputBinding,'steerOwnedContinuation'>|undefined
  ctx: {
    effect(work: () => unknown, label: string): unknown
    tools: {register(tool: unknown): unknown}
    get(name: 'compaction'): {
      history?(session: HostSession, args: TaskToolArguments): unknown
      historyRead(session: HostSession, args: TaskToolArguments): unknown
      directorNotes?(session: HostSession): {text?: string} | null | undefined
    } | null | undefined
  }
  T: {branch: TaskToolTable; rules: TaskToolTable}
  clusterJob: TaskHost['clusterJob']
  resolveRoleplaySession(id: string | undefined): Promise<HostSession | null | undefined>
  storyBranchIsActive(session: HostSession): boolean
  characterCluster: TaskHost['characterCluster']
  cardWorkflowKey(id: string): string
  isRoleplaySession(session: HostSession | null | undefined): boolean
  ensureBranch(session: HostSession): Promise<unknown>
  ensureSourceActivationBranch?(session:HostSession):Promise<unknown>
  tavernTasks: TaskHost['tavernTasks']
  startExportJob(session: HostSession, kind: 'novel-export'|'card-export', agent?: HostAgent,
    sourceFile?:unknown,requestId?:string,mode?:'original'|'organized'): Promise<{id: string}>
  activeCardWorkflow(session: HostSession): unknown
  characterRoster(session: HostSession): {id?: string; name?: unknown; content: unknown}[]
  contextWindowKey(id: string): string
  clusterLoreVisible(session: HostSession, record: TaskToolRecord): boolean
  /** Raw structured personas cannot bypass their Native rendering owner. */
  assertClusterSource?(session:HostSession):void
  clusterCore?(session:HostSession):string
}
