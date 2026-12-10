import type {ConnectionFetchRoute} from '@deepseek-ai/dsh-client-connection'
import type { HostSession, HostAgent } from './roleplay-task-host-types.js'
import type { createRoleplayTaskHost } from './roleplay-task-host.js'
import type { createRoleplayPreparation } from './roleplay-preparation.js'
import type {RequestMaterialTextCapabilityV1} from 'dsh-nexttavern-native-llm'
import type {TavernWorldbookBudgetStats} from './roleplay-tavern-content.js'

export interface ReasoningInfo {
  efforts?: {id: string; name?: string; description?: string}[]
  defaultEffort?: string
}
export interface SettingsRouteBody<Revision = number | null> {
  sessionId?: string
  scope: string
  settings?: Record<string, unknown> & {routes?: Record<string, {provider: string; model: string; reasoningEffort?: unknown} | null>}
  expectedRevision?: Revision
  purpose?: string
  route?: {provider:string;model:string;reasoningEffort?:string}|null
  [key: string]: unknown
}
type TaskHost = ReturnType<typeof createRoleplayTaskHost>
export interface SettingsRoutesDependencies {
  ctx: {
    effect(work: () => unknown, label: string): unknown
    connection: {fetch: {register(route: ConnectionFetchRoute): unknown}}
    llm: {
      resolveModelInfo?(provider: string, model: string): PromiseLike<{
        reasoning?: ReasoningInfo; requestMaterialText?: RequestMaterialTextCapabilityV1
      }>
      listProviders?(): {id: string}[]
      listModels(provider: string): PromiseLike<{id: string; name?: string}[]>
    }
    get(name: 'tavernConversations'): {ready?: PromiseLike<unknown>} | null | undefined
    agentDefaultModel: {currentSelection(): unknown}
    sessionController: {
      selectModelForSession(request:{sessionId:string;provider:string;model:string;reasoningEffort?:string}):PromiseLike<unknown>
    }
  }
  T: {branch: {get(key: string): unknown; put(key: string, value: unknown): unknown | PromiseLike<unknown>}}
  resolveRoleplaySession(id: string | null | undefined): Promise<HostSession | null | undefined>
  worldbookBudgetStats?(session:HostSession):TavernWorldbookBudgetStats
  /** Core guards the captured Session while holding its existing Source lock. */
  mutateSource?<Result>(session: HostSession, work: () => Promise<Result>,signal?:AbortSignal): Promise<Result>
  modelPolicy: TaskHost['modelPolicy']
  mvuAnalysis?:ReturnType<typeof import('./roleplay-mvu-analysis.js').createRoleplayMvuAnalysis>
  ensureBranch(session: HostSession): Promise<unknown>
  taskAgents: Map<string, HostAgent>
  characterCluster: TaskHost['characterCluster']
  characterRoster: TaskHost['characterRoster']
  characterSettingsChanged?(session:HostSession):Promise<void>
  nativeCardCapability?(session:HostSession):{state:string;reason?:string;staticReady:boolean}
  memorySettingFields: readonly string[]
  memorySettingsPolicy: ReturnType<typeof createRoleplayPreparation>['memorySettingsPolicy']
  svc: {setSettings(id: string, patch: Record<string, number | null>): Promise<unknown>}
  narrativePresets: ReturnType<typeof import('./narrative-presets.js').createNarrativePresets>
}
