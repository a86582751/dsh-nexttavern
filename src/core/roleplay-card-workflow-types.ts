import type { ContextSession, ContextMessage } from './roleplay-context.js'
import type { TaskAgent, TaskSelection, StoredTask, TaskExecutionPolicy } from './tavern-task-types.js'
import type { ResourceRecord } from './roleplay-resource-bridge-types.js'
import type { createTavernLibrary } from './tavern-library.js'
import type {NextTavernCardExportDocument} from './nexttavern-card.js'
import type {NativeCardConversionSnapshotV1,NativeCardClassificationV1} from './native-card-conversion.js'
import type {resolveImportSource} from './roleplay-import-record.js'

export interface CardWorkflowSession extends ContextSession { header: {cwd: string; seedLength?: unknown} }
export interface CardWorkflowAgent extends TaskAgent { steer?(message: ContextMessage): unknown }
export interface CardWorkflowRecord extends ResourceRecord {
  workflowId?: string
  workflowGeneration?: string
}
export interface CardWorkflowResult extends Record<string, unknown> { importId?: string; resourceId?: unknown }
export interface NativeCardAuthoringOriginV1 {schemaVersion:1;kind:'native-authoring'}
export type CardWorkflowResourceSourceV1=ReturnType<typeof resolveImportSource>
export interface CardWorkflowExportStartSourceV1 {
  /** Complete frozen input identity, including non-classified author fields. */
  sha256:string
  document?:NextTavernCardExportDocument
  /** sourceSha256 inside this snapshot binds only the semantic classification input. */
  conversionSnapshot?:NativeCardConversionSnapshotV1
  conversionClassification?:NativeCardClassificationV1
  nativeAuthoring?:boolean
  assertCurrent():void
}
export interface CardWorkflowJob extends Record<string, unknown> {
  id: string
  kind: string
  sessionId: string
  generation: string
  status: string
  selection?: TaskSelection
  execution: TaskSelection['execution'] | 'deterministic'
  executionPolicy?: TaskExecutionPolicy
  source: {sourceFile: string | null; sha256: string;fileSha256?:string}
  clientRequestId?: string
  toolCallIds?: string[]
  result?: CardWorkflowResult
  openingRequested?: boolean
  mode?: 'original'|'organized'
  exportDocument?: NextTavernCardExportDocument
  conversionSnapshot?:NativeCardConversionSnapshotV1
  conversionClassification?:NativeCardClassificationV1
  nativeAuthoring?:boolean
  authoringOrigin?:NativeCardAuthoringOriginV1
}
export interface CardWorkflowDependencies {
  readOriginalImportFile?(session:CardWorkflowSession,requestId:string):import('./roleplay-card-attachment.js').ArchivedOriginalFile|null
  T: {
    branch: {
      get(key: string): unknown
      entries(): Iterable<[string, unknown]>
      entriesPrefix?(prefix:string|readonly string[]):Iterable<[string,unknown]>
      put(key: string, value: unknown): Promise<unknown>
    }
    opening: {get(key: string): {text?: string} | null | undefined}
  }
  storyBranchIsActive(session: CardWorkflowSession): boolean
  modelPolicy: {resolve(session: CardWorkflowSession, kind: string, agent?: CardWorkflowAgent): TaskSelection | PromiseLike<TaskSelection>}
  statusFixedContext(session: CardWorkflowSession): unknown
  /** Startup DATA fingerprint only; final export/source and Actor checks remain with their owners. */
  captureExportStartSource?(session: CardWorkflowSession,mode:'original'|'organized'):
    CardWorkflowExportStartSourceV1
  /** A frozen library file supplies its own author DATA. This must not import,
   * activate or read the current conversation's author/editor tables. */
  captureResourceConversionSource?(session:CardWorkflowSession,source:CardWorkflowResourceSourceV1,fileSha256:string):
    CardWorkflowExportStartSourceV1|PromiseLike<CardWorkflowExportStartSourceV1>
  driveNativeConversion?(session:CardWorkflowSession,job:CardWorkflowJob,
    agent?:CardWorkflowAgent,signal?:AbortSignal):Promise<CardWorkflowResult>
  nativeTask(options: {
    executionPolicy?: TaskExecutionPolicy;
    session: CardWorkflowSession; agent?: CardWorkflowAgent; kind: string; format: string; selection: TaskSelection;
    source: {workflowId: string; workflowType: string; generation: string; events: {seq: number; hash: string}[]}; signal?: AbortSignal;
    timeoutMs: number; tools: string[]; system: string; user: string; validate(): Promise<CardWorkflowResult>
  }): Promise<CardWorkflowResult>
  driveStructuredImport(session: CardWorkflowSession, job: CardWorkflowJob,
    agent?: CardWorkflowAgent, signal?: AbortSignal): Promise<CardWorkflowResult>
  driveStructuredExport(session:CardWorkflowSession,job:CardWorkflowJob):Promise<CardWorkflowResult>
  CARD_CLASSIFICATION_GUIDE: string
  archiveImported(session: CardWorkflowSession, record: CardWorkflowRecord): Promise<{id?: string; resourceId?: unknown} | null>
  libraryFor(session: CardWorkflowSession): ReturnType<typeof createTavernLibrary>
  resourceName(name: unknown, extension?: string): string
  tavernTasks: {
    activeCardWorkflowRows?(sessionId:string):Iterable<[string,unknown]>
    cardWorkflowRows?(sessionId:string):Iterable<[string,unknown]>
    pending(session: CardWorkflowSession): Pick<StoredTask, 'id' | 'generation' | 'source'>[]
    submit(options: {session: CardWorkflowSession; id: string; generation: string; value: {finished: boolean}}): Promise<unknown>
  }
}
