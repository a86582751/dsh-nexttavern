import type { ContextEvent } from './roleplay-context.js'
import type { BranchSession, WorldlineMessageEdits } from './roleplay-worldline-types.js'
import type { LoopSession, LoopAgent, LoopState, LoopCompaction, LoopPtcRuntime } from './roleplay-loop-types.js'
import type { InheritanceState, InheritanceDependencies } from './roleplay-inheritance-types.js'
import type { createTelemetry } from './tavern-telemetry.js'
import type { createRoleplayTaskHost } from './roleplay-task-host.js'
import type { AuthorTables } from './roleplay-author-context-types.js'
import type { StoryObservationServices } from './roleplay-message-view.js'
import type { PreparationCompaction } from './roleplay-preparation-types.js'
import type { CompletionCompaction } from './roleplay-completion-types.js'
import type { DecisionContext } from './roleplay-decision-types.js'
import type { JobRoutesDependencies, MaintenanceEngine } from './roleplay-job-routes-types.js'
import type { PanelRoutesDependencies } from './roleplay-panel-routes-types.js'
import type { TaskToolsDependencies } from './roleplay-task-tools-types.js'
import type { TaskHostCompaction } from './roleplay-task-host-types.js'
import type { StateContext } from './roleplay-state-types.js'

export const CORE_TYPESCRIPT = true

type ModuleDependencies = Parameters<typeof import('./roleplay-import.js').registerRoleplayImports>[0]
  | Parameters<typeof import('./card-adaptation-tools.js').registerAdaptationTools>[0]
  | Parameters<typeof import('./roleplay-worldlines.js').createRoleplayWorldlines>[0]
  | Parameters<typeof import('./roleplay-status.js').createRoleplayStatus>[0]
  | Parameters<typeof import('./roleplay-preparation.js').createRoleplayPreparation>[0]
  | Parameters<typeof import('./roleplay-completion.js').createRoleplayCompletion>[0]
  | Parameters<typeof import('./roleplay-decision.js').createRoleplayDecision>[0]
  | Parameters<typeof import('./roleplay-inheritance.js').createRoleplayInheritance>[0]
  | Parameters<typeof import('./roleplay-resource-bridge.js').createResourceBridge>[0]
  | Parameters<typeof import('./roleplay-card-workflow.js').createCardWorkflows>[0]
  | Parameters<typeof import('./roleplay-service.js').createRoleplayService>[0]
  | Parameters<typeof import('./roleplay-task-host.js').createRoleplayTaskHost>[0]
  | Parameters<typeof import('./roleplay-loop.js').registerRoleplayLoop>[0]
  | Parameters<typeof import('./roleplay-author-context.js').registerAuthorPrompts>[0]
  | Parameters<typeof import('./roleplay-author-tools.js').registerAuthorTools>[0]
  | Parameters<typeof import('./roleplay-session-actions.js').registerSessionTools>[0]
  | Parameters<typeof import('./roleplay-session-actions.js').registerSessionCommands>[0]
  | Parameters<typeof import('./roleplay-task-tools.js').registerTaskTools>[0]
  | Parameters<typeof import('./roleplay-state.js').createRoleplayState>[0]
  | Parameters<typeof import('./roleplay-diagnosis.js').registerRoleplayDiagnosis>[0]
  | Parameters<typeof import('./roleplay-authoring.js').registerCardAuthoring>[0]
  | Parameters<typeof import('./roleplay-authoring.js').registerDraftCheck>[0]
  | Parameters<typeof import('./roleplay-settings-routes.js').registerSettingsRoutes>[0]
  | Parameters<typeof import('./roleplay-telemetry-routes.js').registerTelemetryRoutes>[0]
  | Parameters<typeof import('./roleplay-job-routes.js').registerJobRoutes>[0]
  | Parameters<typeof import('./roleplay-opening-routes.js').registerOpeningRoutes>[0]
  | Parameters<typeof import('./roleplay-job-routes.js').registerMaintenanceRoute>[0]
  | Parameters<typeof import('./roleplay-branch-routes.js').registerBranchRoutes>[0]
  | Parameters<typeof import('./roleplay-panel-routes.js').registerAvatarRoute>[0]
  | Parameters<typeof import('./roleplay-panel-routes.js').registerPanelRoutes>[0]
type ContextOf<D> = D extends {ctx: infer C} ? C : never
type TablesOf<D> = D extends {T: infer T} ? T : never
type Intersection<U> = (U extends unknown ? (value: U) => void : never) extends ((value: infer I) => void) ? I : never
type ModuleContext = Intersection<ContextOf<ModuleDependencies>>
type SharedCoreContext = Omit<ModuleContext & StoryObservationServices<ContextEvent>, 'get'>
export type CoreTables = Intersection<TablesOf<ModuleDependencies>> & AuthorTables & {
  userinfo: import('./roleplay-service-types.js').ServiceTable
}
export type CoreSession = LoopSession & BranchSession
  & Pick<import('dsh-nexttavern-native-session').Session,'snapshotEvents'|'isOwnSeq'|'eventAt'>
export type CoreAgent = LoopAgent & {session: CoreSession}
export interface CoreState extends LoopState, InheritanceState {
  sessionId: string
  branchReady: boolean
  commitChain?: Promise<unknown>
  recallGeneration: number
  branches: unknown
  importPending: Map<string, Promise<unknown>>
}
type Telemetry = ReturnType<typeof createTelemetry>
type NativeTask = ReturnType<typeof createRoleplayTaskHost>['nativeTask']

// These contexts each declare one non-overloaded compaction getter.
type DecisionCompaction = NonNullable<ReturnType<DecisionContext['get']>>
type InheritanceCompaction = NonNullable<ReturnType<InheritanceDependencies['ctx']['get']>>
type JobCompaction = NonNullable<ReturnType<JobRoutesDependencies['ctx']['get']>>
type PanelCompaction = NonNullable<ReturnType<PanelRoutesDependencies['ctx']['get']>>
type TaskToolsCompaction = NonNullable<ReturnType<TaskToolsDependencies['ctx']['get']>>
type StateCompaction = NonNullable<ReturnType<StateContext['get']>>

// Core joins the consumer capabilities into one service instead of competing
// same-argument getter overloads whose selected return depends on the Program.
type CoreCompaction = PreparationCompaction & CompletionCompaction
  & DecisionCompaction & InheritanceCompaction & JobCompaction & MaintenanceEngine
  & LoopCompaction & PanelCompaction & TaskToolsCompaction & TaskHostCompaction & StateCompaction
type CoreConversationCatalog = ReturnType<typeof import('./tavern-conversations.js').createConversationCatalog>
  & {ready?: PromiseLike<unknown>}

export type CoreContext = {
  readonly profileContext?:object
  attachments:Pick<import('@deepseek-ai/dsh-attachment').AttachmentStore,'admitPromptContent'>
  nexttavernMessageEdits: WorldlineMessageEdits
  nexttavernMvuPlayerMarkers:typeof import('dsh-nexttavern-session-format/mvu-player-marker').mvuPlayerMarkers
  nexttavernMvuSchemaMarkers:typeof import('dsh-nexttavern-session-format/mvu-schema-marker').mvuSchemaMarkers
  nexttavernAuthorInjectionCleanupMarkers:typeof import('dsh-nexttavern-session-format/author-injection-cleanup').authorInjectionCleanupMarkers
  nexttavernAuthorInjectionDeclarationMarkers:typeof import('dsh-nexttavern-session-format/author-injection-cleanup').authorInjectionDeclarationMarkers
  nexttavernAuthorChatRootMarkers:typeof import('dsh-nexttavern-session-format/author-chat-marker').authorChatRootMarkers
  userQuestions: {ask(input:{agent:NonNullable<import('./roleplay-task-tools-types.js').TaskToolExecution['agent']>;signal?:AbortSignal;questions:{id:string;question:string;header?:string;detail?:string;options?:{label:string;description:string}[]}[]}):Promise<{answers:{id:string;selected:string[];custom?:string}[]}>}
  sessions: {get(id: string): CoreSession | undefined; flush(session: BranchSession): Promise<boolean>;
    readonly messageProjections:readonly import('dsh-nexttavern-native-session').SessionMessageProjection[]}
  agents?: {list(): readonly CoreAgent[]; get?(id:string):CoreAgent|undefined}
  sessionController: {
    registerOrdinaryForkPreparation(prepare:(reservation:import('./roleplay-branch-routes-types.js').ForkReservation)
      =>Promise<void|(()=>Promise<void>)>):()=>void
    forkBeforeFirstPrepared?(request:{sessionId:string;resume?:import('./roleplay-opening-variant-activation.js').OpeningVariantForkReservation},
      beforePublish:(reservation:import('./roleplay-opening-variant-activation.js').OpeningVariantForkReservation)=>Promise<void>)
      :PromiseLike<{sessionId:string}>
    resolveAgent(id: string): Promise<{agent?: CoreAgent; error?: Error} | undefined>
    withBorrowedAgent<T>(id:string,work:(result:{agent?:CoreAgent;error?:Error})=>Promise<T>):Promise<T>
    retainBorrowedAgent?(id:string):Promise<void>|undefined
    registerUserSourceOperation(agent:CoreAgent,
      operation:import('dsh-nexttavern-session-controller/types').UserSourceOperation):()=>void
    appendAuthorUserInput(agent:CoreAgent,input:import('dsh-nexttavern-session-controller/types').AuthorUserInput,
      signal?:AbortSignal):Promise<import('dsh-nexttavern-native-agent-loop/published-input').NativePublishedUserInputResultV1>
  }
  get(name:'agentLoop'):{getInputAdmissionAgent(agent:unknown):object | undefined;
    getProgrammaticOpeningAgent(agent:unknown):import('dsh-nexttavern-native-agent-loop').NativeProgrammaticOpeningAgentV1|undefined} | undefined
  get(name:'agentPresets'):{serviceFor(agent:unknown,name:'roleplay'):unknown} | undefined
  storage?: {backend:{get(name:'json'):import('dsh-nexttavern-native-storage-json').JsonStorageBackend|undefined}}
  storageDomain: {open(options: unknown): Promise<{table<K extends keyof CoreTables>(name: K): CoreTables[K]; close(): unknown}>}
  emit(name:'domain/changed',change:import('@deepseek-ai/dsh-storage-domain').DomainChanged):unknown
  sessionQuery: Parameters<typeof createTelemetry>[0]['query']
  get(name: 'roleplay'): {nativeTask: NativeTask}
  provide(name: 'roleplay', service: unknown): unknown
  on(name:'domain/changed',hook:(change:import('@deepseek-ai/dsh-storage-domain').DomainChanged)=>void,
    options:{global:boolean;prepend?:boolean}):unknown
  on(name: 'llm/stream', hook: Telemetry['observe'], options: {global: boolean}): unknown
  on(name: 'session/event', hook: (session: CoreSession, event: ContextEvent) => void, options: {global: boolean; prepend?: boolean}): unknown
  on(name: 'session/created', hook: (session: CoreSession) => void, options: {global: boolean}): unknown
  on(name: 'session/disposed', hook: (session: CoreSession) => void, options: {global: boolean}): unknown
  on(name: 'agent/created', hook: (payload: {agent: CoreAgent; signal?: AbortSignal}) => Promise<undefined>, options: {global: boolean; prepend: boolean}): unknown
  on(name:'agent/disposed',hook:(payload:{agent:CoreAgent})=>void,options:{global:boolean}):unknown
  on(name:'agent-preset/selected',hook:(sessionId:string,presetId:string)=>void,
    options:{global:boolean;prepend?:boolean}):unknown
  get(name: 'compaction'): CoreCompaction | null | undefined
  get(name: 'ptcRuntime'): LoopPtcRuntime | null | undefined
  get(name: 'tavernConversations'): CoreConversationCatalog | null | undefined
  get(name: 'tavernArchivePurge'): Pick<ReturnType<typeof import('./tavern-conversations.js').createArchivedConversationPurge>, 'withForkSource'> | undefined
  get(name: string): unknown
} & SharedCoreContext
