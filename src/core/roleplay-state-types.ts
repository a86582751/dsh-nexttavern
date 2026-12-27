import type {ConnectionFetchRoute} from '@deepseek-ai/dsh-client-connection'
import type { ContextSession, ContextPreparation } from './roleplay-context.js'
import type { BranchSession } from './roleplay-worldline-types.js'
import type { createRoleplayWorldlines } from './roleplay-worldlines.js'
import type { createRoleplayTaskHost } from './roleplay-task-host.js'
import type { createRoleplayStatus } from './roleplay-status.js'
import type { InheritanceSession, TruncationBoundaryCarry } from './roleplay-inheritance-types.js'
import type { ImportRecord } from './roleplay-import-types.js'
import type {ReaderDisplayMessageRef,ReaderDisplayResponse,ReaderRenderHtmlRequestV1,ReaderRenderHtmlReplyV1,
  ReaderRenderPhaseBindingV1} from './roleplay-reader-display.js'
import type {ReaderNativeBeautySourceV1,ReaderNativeBeautyExecutionV1} from './reader-native-beauty-types.js'
import type {ReaderRegexDocumentRequestV1,ReaderRegexDocumentReplyV1} from './reader-regex-document-types.mjs'
import type {MvuStateObservation} from './roleplay-mvu-player-types.js'

export type StateSession = ContextSession & BranchSession
export interface StateRecord extends Record<string, unknown> {
  sourceRecordSessionId?: string
  importId?: string
  anchors?: Record<string, {entries?: {turn?: number; seq?: number}[]}>
  modules?: Record<string, unknown>
}
export interface StateTable {
  get(key: string): StateRecord | null | undefined
  versionOf?(key: string, value: unknown): object | undefined
  entries(): Iterable<[string, StateRecord]>
  entriesPrefix?(prefix:string):Iterable<[string, StateRecord]>
}
export interface StateContext {
  effect(work: () => unknown, label: string): unknown
  connection: {fetch: {register(route: ConnectionFetchRoute): unknown}}
  get(name: 'compaction'): {directorNotes?(session: StateSession): unknown} | null | undefined
  logger?: {warn?(message: string): void}
}
type Worldlines = ReturnType<typeof createRoleplayWorldlines>
type Status = ReturnType<typeof createRoleplayStatus>
type StateWorldlines = Pick<Worldlines, 'buildForkLookupIndex' | 'reconcileCanonicalPlayerVariants' | 'nativeBranchGroupsFor' | 'nativePlayerGroupsFor' | 'assistantMessageId' | 'userForkContext' | 'locatePlayerRecoveryTarget' | 'failedForkMembership' | 'isRecoverySourceMember' | 'backfillRecoverySourceMember' | 'deletedBranchMessageIdsFor'>
export interface StateDependencies extends StateWorldlines {
  archivedMessage?(session:StateSession,seq:number):boolean|undefined
  inputState:Pick<import('./roleplay-input-state.js').RoleplayInputStateOwner,'captureClosedHistoricalFacts'>
  ctx: StateContext
  T: Record<'cards' | 'worldbook' | 'memory' | 'branch' | 'status' | 'rules' | 'opening' | 'scene' | 'drafts' | 'decision', StateTable>
  awaitImportBarrier(id: string): Promise<unknown>
  ensureBranch(session: StateSession): Promise<unknown>
  carryTruncationBoundary(session: InheritanceSession): Promise<TruncationBoundaryCarry | null>
  statusRecoveredSessions: Set<string>
  recoverStatusObligations: Status['recoverStatusObligations']
  selectedStatusRecord: Status['selectedStatusRecord']
  selectedStatusGeneration: Status['selectedStatusGeneration']
  latestStatusEvent: Status['latestStatusEvent']
  normalizeDecisionRecord: Status['normalizeDecisionRecord']
  importRecordKey(id: string, importId: unknown): string
  importSummary(record: ImportRecord,authorRules?:Record<string,unknown>):Record<string,unknown>
    &{authorCoreData?:{kind:string;text:string}}
  chatImportProjection?(session:StateSession,record:Pick<ImportRecord,
    'importId'|'sessionId'|'status'|'workflowId'|'workflowGeneration'|'rawSha256'|'activation'>):Record<string,unknown> | null
  numericalState?(sessionId:string):import('./roleplay-mvu-player-types.js').MvuStateObservation
    |Promise<import('./roleplay-mvu-player-types.js').MvuStateObservation>
  taskArtifact?(sessionId:string,canonicalSeq:number):{sha256:string;kind:'patch'|'unchanged'|'cleared';operationCount:number}|undefined
  readerDisplay?(session:StateSession,messages:readonly ReaderDisplayMessageRef[],signal:AbortSignal):Promise<ReaderDisplayResponse>
  readerRenderHtml?(request:ReaderRenderHtmlRequestV1,signal:AbortSignal):Promise<ReaderRenderHtmlReplyV1>
  readerReleasePhase?(binding:ReaderRenderPhaseBindingV1):Promise<void>
  readerBeauty?(source:ReaderNativeBeautySourceV1):Promise<ReaderNativeBeautyExecutionV1>
  readerDocument?(request:ReaderRegexDocumentRequestV1,signal:AbortSignal):Promise<ReaderRegexDocumentReplyV1>
  communityPresets?(sessionId:string):{fingerprint:string;presetId:string|null;name:string|null;regexes:number}
  getMaintenanceJob?(sessionId:string):import('./roleplay-task-host-types.js').MaintenanceJob|undefined
  readInputDiagnostic?:ReturnType<typeof import('./roleplay-input-preparation.js').createRoleplayInputPreparation>['readDiagnostic']
  canRetryPublishedInput?(session:StateSession,turnStartSeq:number):boolean
  retryPublishedInput?(session:StateSession,turnStartSeq:number,signal:AbortSignal):
    ReturnType<import('dsh-nexttavern-native-agent-loop').NativeInputAdmissionAgentV2['triggerPublishedInput']>
  extensionFailures?(session:StateSession):readonly import('./roleplay-extension-types.js').RoleplayExtensionFailureV1[]
  preparationRecordKey(id: string): string
  tavernTasks: ReturnType<typeof createRoleplayTaskHost>['tavernTasks']
  contextProjection(session:StateSession,numericalState:MvuStateObservation|null,includeReaderDisplay:boolean):{
    memory:unknown
    directorNotes:unknown
    displayContext:string|null
    schemaStory?:boolean
  }
  contextWindowFor(session: StateSession): Record<string, unknown> | null | undefined
  cloneContextWindow<T extends object>(record: T | null | undefined): T | null
  userValues(id: string): {name: string; gender: string}
  svc: {branchLineage(session: StateSession): unknown}
  resolveRoleplaySession(id: string | null): Promise<StateSession | null | undefined>
}
export type StatePreparation = ContextPreparation | null | undefined
export interface FailedTurnGroup {
  groupId: string
  currentOrdinal: number
  total: number
  members: {sessionId: string; ordinal: number; sourceOrdinal: number; kind: string; pending: boolean; failed: boolean}[]
}
