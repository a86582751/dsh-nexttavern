import type {ConnectionFetchRoute} from '@deepseek-ai/dsh-client-connection'
import type { CardWorkflowSession, CardWorkflowAgent } from './roleplay-card-workflow-types.js'
import type { createCardWorkflows } from './roleplay-card-workflow.js'
import type { createNovelExports } from './novel-export.js'
import type { createRoleplayTaskHost } from './roleplay-task-host.js'
import type { createResourceBridge } from './roleplay-resource-bridge.js'
import type { taskPhaseMessage } from './tavern-tasks.js'
import type { HostSession, HostAgent, MaintenanceJob, TaskHostCompaction } from './roleplay-task-host-types.js'
import type { ContextEvent } from './roleplay-context.js'
import type { StatusGeneration, StatusRecord } from './roleplay-status-types.js'
import type { CardAttachmentServices } from './roleplay-card-attachment.js'
import type {BackgroundNotesRetry,NotesWriteResult} from '../memory/memory-notes-writer.js'

export interface JobRouteAgent extends CardWorkflowAgent {
  session?: HostSession
  ctx?: MaintenanceAgent['ctx']
  steer(message: ReturnType<typeof taskPhaseMessage>): unknown
}
export interface JobRouteBody {
  sessionId?: string
  action?: string
  jobId?: string
  kind: string
  resourceId?: string
  sourceFile?: unknown
  attachment?: unknown
  requestId?: string
  mode?: 'original' | 'organized'
}
export interface BackgroundNotesJob {
  id: string
  status: 'failed' | 'completed'
  entries: number
  retryable: boolean
  failureLabel?: string
}
// Shared storage contains task, workflow and import/export records.
export interface JobRouteRecord {
  id: string
  kind: string
  status: string
  source?: {workflowId?: string}
  workflowId?: string
  clientRequestId?: string
  progress?: unknown
  execution?: unknown
  actualRoute?: unknown
  error?: unknown
  failure?: unknown
  validationFailures?: number
  resourceId?: unknown
  result?: {importId?: string; resourceId?: unknown}
  createdAt?: number
  completedAt?: number
  failedAt?: number
  updatedAt?: number
}
type CardWorkflows = ReturnType<typeof createCardWorkflows>
type TaskHost = ReturnType<typeof createRoleplayTaskHost>
type Resources = ReturnType<typeof createResourceBridge>
export interface JobRoutesDependencies {
  ctx: CardAttachmentServices & {
    get(name: 'compaction'): MaintenanceEngine | null | undefined
    effect(work: () => unknown, label: string): unknown
    connection: {fetch: {register(route: ConnectionFetchRoute): unknown}}
    sessionController: {resolveAgent(id: string): PromiseLike<{agent?: JobRouteAgent} | null | undefined>}
  }
  T: {branch: {get(key: string): unknown; entries(): Iterable<[string, unknown]>;
    entriesPrefix?(prefix:string):Iterable<[string,unknown]>;
    put(key: string, value: unknown): unknown | PromiseLike<unknown>}}
  resolveRoleplaySession(id: string | null | undefined): Promise<HostSession | null | undefined>
  novelExports: ReturnType<typeof createNovelExports<HostSession, HostAgent | undefined>>
  modelPolicy: TaskHost['modelPolicy']
  tavernTasks: TaskHost['tavernTasks']
  taskAgents: Map<string, JobRouteAgent>
  deferJobWake: TaskHost['deferJobWake']
  beginCardWorkflow: CardWorkflows['beginCardWorkflow']
  resumeCardWorkflows: CardWorkflows['resumeCardWorkflows']
  controlCardWorkflow: CardWorkflows['controlCardWorkflow']
  cardWorkflows: CardWorkflows['cardWorkflows']
  findCardWorkflow: CardWorkflows['findCardWorkflow']
  libraryFor: Resources['libraryFor']
  migrateResources: Resources['migrateResources']
  originalCardResource?(session:CardWorkflowSession):Promise<{id:string;originalFilename?:string;originalContentType?:string}>
  readOriginalSourceKind?(session:Pick<CardWorkflowSession,'id'>):'uploaded-original'|'authored-document'|undefined
  nativeCardStatus?(session:CardWorkflowSession):{state:string;reason?:string;staticReady?:boolean}
  applyNativeCardConversion?(session:CardWorkflowSession,jobId:string):Promise<unknown>
}

export interface MaintenanceAgent extends HostAgent {
  ctx?: {get?(name: 'compaction'): MaintenanceEngine | null | undefined}
}
export interface MaintenanceEngine extends TaskHostCompaction {
  isNextNotesBatch?(session: HostSession, events: BackgroundNotesRetry['events']): boolean
  compactNow?(agent: MaintenanceAgent, signal?:AbortSignal, commandId?:unknown, retry?:true|string): PromiseLike<unknown>
  organizeNow?(agent: MaintenanceAgent): unknown | PromiseLike<unknown>
  retryBackgroundNotes?(agent: HostAgent, retry:BackgroundNotesRetry): PromiseLike<NotesWriteResult>
}
export interface MaintenanceRouteJob extends MaintenanceJob {
  id: string
  startedAt: number
}
export interface MaintenanceRoutesDependencies {
  ctx: Pick<JobRoutesDependencies['ctx'], 'effect' | 'connection'> & {
    get(name: 'compaction'): MaintenanceEngine | null | undefined
    sessionController: {resolveAgent(id: string): PromiseLike<{agent?: MaintenanceAgent; error?: unknown} | null | undefined>}
  }
  resolveRoleplaySession(id: string | null | undefined): Promise<HostSession | null | undefined>
  maintenanceJobs: Map<string, MaintenanceRouteJob>
  retryableArchiveTurn?(session:HostSession):number|undefined
  latestStatusEvent(session: HostSession): ContextEvent | null | undefined
  selectedStatusGeneration?(session: HostSession, event?: ContextEvent | null): StatusGeneration
  runStatusObligation(session: HostSession, event: ContextEvent, reason: string, options: {force: boolean; agent: MaintenanceAgent}): PromiseLike<StatusRecord | null | undefined>
  selectedStatusRecord(session: HostSession): StatusRecord | null | undefined
}
