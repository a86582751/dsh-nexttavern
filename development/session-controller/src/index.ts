import type {BeforeForkPublish,BeforeFirstForkPublish,ForkBeforeFirstRequest,OrdinaryForkPreparation} from './fork-reservation.js'
/** Session Remote owner: cold reads, explicit Agent commands, and live control state. */

import type { Agent } from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-fs'
import { Context, Service } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { errorChain } from 'dsh-nexttavern-native-llm'
import type {} from '@deepseek-ai/dsh-client-file-upload'
import type { SessionId } from 'dsh-nexttavern-native-session'
import type { SessionInspection } from '@deepseek-ai/dsh-session-persistence'
import { type SessionObservation } from '@deepseek-ai/dsh-session-query'
import { principalOf, Remote, RemoteError, TypertRemoteService, type TypertResourceResolveInput } from '@deepseek-ai/dsh-typert-protocol'
import type {} from '@deepseek-ai/dsh-api-remote-access'
import {
  ApiSessionAgentController,
  inspectApiSession,
  type ApiSessionAgentResult,
} from './agent.js'
import { SessionCommandController, type ForkPlanner } from './commands.js'
import { SessionControlController } from './control.js'
import { HistoryController } from './history/controller.js'
import { StateController } from './state/controller.js'
import { WebController } from './web/controller.js'
import { ApiSessionList } from './list.js'
import { SessionSkillCatalog } from '@deepseek-ai/dsh-api-session-controller'
import { SessionMediaReferences } from './media-references.js'
import { ArchivedSessionGate } from './archived-session-gate.js'
import type {
  SessionAddress,
  SessionAttachmentRequest,
  SessionAttachmentValue,
  SessionCancelRequest,
  SessionCancelValue,
  SessionControlFrame,
  SessionCreateRequest,
  SessionCreateValue,
  SessionFollowFrame,
  SessionFollowRequest,
  SessionForkRequest,
  SessionForkValue,
  SessionListRequest,
  SessionListValue,
  SessionEventsPage, SessionPageRequest, SessionEventFrame, SessionObserveEventRequest,
  SessionProjectionFrame, SessionStateRequest, SessionState, SessionWaitRequest, SessionWaitValue,
  SessionPromptRequest,
  SessionPromptValue,
  SessionMigrateLegacySessionRequest,
  SessionMigrateLegacySessionValue,
  SessionPurgeArchivedConversationRequest,
  SessionPurgeArchivedConversationValue,
  TavernArchivePurgeService,
  SessionRenameRequest,
  SessionRenameValue,
  SessionResumeQueueRequest,
  SessionResumeQueueValue,
  SessionSearchFrame,
  SessionSearchStreamRequest,
  SessionSelectModelRequest,
  SessionSelectModelValue,
  SessionProjectionsRequest,
  SessionProjectionsValue,
  SessionUpdateQueueRequest,
  SessionUpdateQueueValue,
  UserSourceOperation,
  AuthorUserInput,
} from './types.js'

export type * from './types.js'
export type {BeforeForkPublish,ForkReservation,BeforeFirstForkPublish,ForkBeforeFirstRequest,
  ForkBeforeFirstReservation,OrdinaryForkPreparation} from './fork-reservation.js'
export { ApiSessionNotFound } from './agent.js'
export { SessionSkillCatalog } from '@deepseek-ai/dsh-api-session-controller'
export type { ForkPlan, ForkPlanner, ForkSetupHook } from './commands.js'
export type { ForkCut } from './fork-cut.js'

const archivePurgeRefusals = new Set([
  'ARCHIVE_PURGE_NOT_ARCHIVED',
  'ARCHIVE_PURGE_UNAVAILABLE',
  'ARCHIVE_PURGE_EXTERNAL_SOURCE',
  'ARCHIVE_PURGE_BUSY',
])

// Session Remotes use the same request resource rule as the official controller.
function resolveSessionResource({ args, parameters }: TypertResourceResolveInput): SessionId | undefined {
  const direct = parameters.find(parameter => parameter.name === 'sessionId' || parameter.wire === 'sessionId')
  if (direct) return args[direct.wire] as SessionId | undefined
  for (const parameter of parameters) {
    const request = args[parameter.wire] as { sessionId?: SessionId; address?: SessionAddress } | undefined
    if (!request || typeof request !== 'object') continue
    const { sessionId, address } = request
    if (sessionId === undefined && address === undefined) continue
    if (sessionId !== undefined && address !== undefined) throw Error('Session resource request supplies both sessionId and address')
    if (address) return address.kind === 'session' ? address.sessionId : address.childSessionId
    return sessionId
  }
  return undefined
}

export interface Config {
  readonly nativeOpen?: never
  readonly listWorkSliceMs?: number
  /** Maximum hits requested per expanded continuation window in `session/searchStream`. Defaults to 100. */
  readonly searchExpandedLimit?: number
}

/** Deployment policy after schema defaults have been applied. */
type ResolvedConfig = Config & {
  readonly listWorkSliceMs: number
  readonly searchExpandedLimit: number
}

/** Host service backing the generated `ctx.remote.session` namespace. */
export class SessionController extends TypertRemoteService {
  static inject = [
    // Create/resume must not race registration of required edit interpreters.
    'nexttavernMessageEdits',
    'agentDefaultModel',
    'agents',
    'attachments',
    'fileUploads',
    'fs',
    'llm',
    'remoteAccess',
    'sessions',
    'sessionData',
    'sessionProjections',
    'sessionQuery',
    'typert',
    'typertGateway',
    'workspaceRegistry',
  ]

  static Config: z<Config, ResolvedConfig> = z.object({
    nativeOpen: z.never().description('Moved to the workspace-files plugin configuration.'),
    listWorkSliceMs: z.natural().min(1).default(16),
    searchExpandedLimit: z.natural().min(1).max(1_000).default(100),
  })

  private historyController!: HistoryController
  private stateController!: StateController
  private webController!: WebController

  private agents!: ApiSessionAgentController
  private commands!: SessionCommandController
  private controlState!: SessionControlController
  private listState!: ApiSessionList
  private readonly listWorkSliceMs: number
  private readonly searchExpandedLimit: number
  private readonly promotions = new Set<Promise<void>>()

  /**
   * @param ctx - Host context containing the Session capability assembly.
   */
  constructor(ctx: Context, config: Config) {
    super(ctx, 'sessionController', { namespace: 'session' })
    const resolved = SessionController.Config(config)
    this.listWorkSliceMs = resolved.listWorkSliceMs
    this.searchExpandedLimit = resolved.searchExpandedLimit
  }

  protected async [Service.init](): Promise<void> {
    const ctx = this.ctx
    ctx.typert.resources.register('session', { resolve: resolveSessionResource })
    this.agents = new ApiSessionAgentController(ctx)
    this.commands = new SessionCommandController(ctx, this.agents, process.cwd())
    ctx.effect(()=>()=>this.commands.disposeUserSourceOperations(),'session-controller: user Source owners')
    // Cordis 4.0.3 wraps function-valued service properties on reads. The native
    // resolver disposer compares callback identity, so it must close over the
    // service receiver itself rather than that tracing proxy. Registration has
    // no context-dependent work; this Controller still owns the effect lifetime.
    const fileUploads: Context['fileUploads'] = Reflect.get(ctx.fileUploads, Symbol.for('cordis.original')) ?? ctx.fileUploads
    ctx.effect(() => fileUploads.registerAgentResolver(async (sessionId) => {
      const result = await this.agents.resolveAgent(sessionId)
      if ('error' in result) throw result.error
      return result.agent
    }), 'session-controller: file-upload Agent resolver')
    this.controlState = new SessionControlController(ctx)
    // Registered before history so reverse-order teardown closes every
    // follower before waiting for already-admitted promotions.
    ctx.effect(() => async () => {
      await Promise.allSettled([...this.promotions])
    }, 'session-controller.promotions')
    this.historyController = new HistoryController(ctx)
    this.stateController = new StateController(ctx, this.historyController)
    this.webController = new WebController(ctx, this.historyController, (observation) => { this.promote(observation) })
    this.listState = new ApiSessionList(ctx, this.listWorkSliceMs, this.searchExpandedLimit)
    await this.commands.initialize()
    ctx.fiber.assertActive()
    await this.listState.initialize()
    ctx.fiber.assertActive()
    ctx.plugin(SessionMediaReferences)
    ctx.plugin(SessionSkillCatalog)
    // An archived Session, or a subagent descendant of one, runs no model step
    // until it is restored; what it still runs is stopped by the owners that
    // answer the Workspace registry's archive-admission events.
    ctx.plugin(ArchivedSessionGate)

    ctx.on('session/created', (session) => {
      ctx.emit('api-session/added', this.listState.summaryFor(session))
    })
    ctx.on('session/disposed', (session) => {
      ctx.emit('api-session/removed', session.id)
    })
    const publishAgentAvailability = ({ agent }: { agent: Agent }): undefined => {
      if (ctx.sessions.get(agent.id) === agent.session) {
        ctx.emit('api-session/added', this.listState.summaryFor(agent.session))
      }
    }
    ctx.on('agent/created', publishAgentAvailability)
    ctx.on('agent/disposed', publishAgentAvailability)
    ctx.on('agent/status', ({ agent, status }) => {
      ctx.emit('api-session/status', agent.id, status === 'running')
    })
    ctx.on('agent/error', ({ agent, error }) => {
      ctx.emit('api-session/error', agent.id, errorChain(error))
    })
    ctx.on('session/event', (session, event) => {
      if (event.type !== 'user/message' || event.data.source.kind !== 'user') return
      ctx.emit('api-session/activity', session.id, event.time)
    })
  }

  private promote(observation: SessionObservation): void {
    const sessionId = observation.header.id
    const task = (async () => {
      using ownedObservation = observation
      const result = await this.agents.resolveObservedAgent(ownedObservation)
      if ('error' in result) this.ctx.emit('api-session/error', sessionId, result.error.message)
    })().catch((error: unknown) => {
      this.ctx.logger.error(`session-controller: background activation for "${sessionId}" failed: ${errorChain(error)}`)
    })
    this.promotions.add(task)
    void task.finally(() => { this.promotions.delete(task) })
  }

  /**
   * Resolve or resume one ordinary Session for another Host API domain.
   * @param sessionId - Session identity whose Agent owns the operation.
   * @returns the live Agent or the stable Session-domain failure.
   */
  resolveAgent(sessionId: SessionId): Promise<ApiSessionAgentResult> {
    return this.agents.resolveAgent(sessionId)
  }

  withBorrowedAgent<Result>(sessionId: SessionId,
    work: (result: ApiSessionAgentResult) => Promise<Result>): Promise<Result> {
    return this.agents.withBorrowedAgent(sessionId, work)
  }

  retainBorrowedAgent(sessionId: SessionId): Promise<void> | undefined {
    return this.agents.retainBorrowedAgent(sessionId)
  }

  /**
   * Inspect one attached or persisted Session without activating its Agent.
   * @param sessionId - durable Session identity.
   * @param signal - optional caller cancellation for persistence reads.
   * @returns the current attached state or persisted header and event prefix.
   */
  inspect(
    sessionId: SessionId,
    signal?: AbortSignal,
  ): Promise<SessionInspection> {
    const attached = this.ctx.sessions.get(sessionId)
    if (attached !== undefined) {
      return Promise.resolve({
        meta: attached.header,
        inheritedEventCount: attached.inheritedEventCount,
        // oxlint-disable-next-line typescript/no-deprecated -- Existing Session history read; migration deferred.
        events: attached.snapshotEvents(),
      })
    }
    return inspectApiSession(this.ctx, sessionId, signal)
  }

  /**
   * Read all visible Session rows without resuming an Agent.
   * @param _request - reserved empty list request.
   * @param signal - cancellation for persistence reads.
   * @returns visible Session summaries ordered by activity.
   */
  @Remote('list')
  async list(_request: SessionListRequest, signal: AbortSignal): Promise<SessionListValue> {
    const items = await this.listState.list(signal)
    return { items: items.filter(item => this.ctx.remoteAccess.allows({ kind: 'session', id: item.sessionId })) }
  }

  /**
   * Restrict ranking to the caller's session grants before applying any limit.
   * A grant can be revoked while the index is working, so delivery still
   * checks the current invocation.
   * @param request - search text, archived-Session choice, and follow-up `expanded`, `seen`, and `continuation` options.
   * @param signal - cancellation owned by the Remote stream carrier.
   * @returns authorized `matches` batches followed by one `done` frame.
   */
  @Remote({ mode: 'stream' })
  async *searchStream(request: SessionSearchStreamRequest, signal: AbortSignal): AsyncIterable<SessionSearchFrame> {
    const principal = principalOf(this.ctx.invocation)
    const access = principal && this.ctx.remoteAccess.snapshotFor(principal)
    const scope = access && !access.owner
      ? access.grants.flatMap(({ resource, actions }) =>
        resource.kind === 'session' && actions.includes('session/searchStream') ? [resource.id] : [])
      : undefined
    for await (const frame of this.listState.searchStream(request, signal, scope)) {
      if (frame.type === 'done') {
        yield frame
        return
      }
      const items = frame.items.filter(item => this.ctx.remoteAccess.allows({ kind: 'session', id: item.sessionId }))
      if (items.length > 0) yield { type: 'matches', items }
    }
  }

  /**
   * Create or idempotently adopt one ordinary Session.
   * @param request - requested identity, location, and Agent preset.
   * @returns the Session identity and resolved preset when configured.
   */
  @Remote('create')
  create(request: SessionCreateRequest): Promise<SessionCreateValue> {
    return this.commands.create(request)
  }

  /**
   * Select one Session-local model after explicitly resuming the Session; save the default in the background.
   * @param request - Session identity and requested model selection.
   * @returns the normalized selection installed for the Session, without waiting for default persistence.
   */
  @Remote('selectModel')
  selectModel(request: SessionSelectModelRequest): Promise<SessionSelectModelValue> {
    return this.commands.selectModel(request)
  }

  /** Select a model for this Session without changing the default used by other conversations. */
  selectModelForSession(request: SessionSelectModelRequest): Promise<SessionSelectModelValue> {
    return this.commands.selectModel(request, false)
  }

  /**
   * Rename one Session after explicitly resuming it.
   * @param request - Session identity and proposed title.
   * @returns the accepted title and durable event sequence.
   */
  @Remote('rename')
  rename(request: SessionRenameRequest): Promise<SessionRenameValue> {
    return this.commands.rename(request)
  }

  /** Inspect the selected artifact without a resume. Only the owner can publish
   * a verified current generation for the exact revision they accepted. */
  @Remote('migrateLegacySession')
  async migrateLegacySession(
    request: SessionMigrateLegacySessionRequest,
    signal: AbortSignal,
  ): Promise<SessionMigrateLegacySessionValue> {
    const {sessionId, expectedRevision} = request
    if (expectedRevision !== undefined && this.ctx.invocation?.peer.principal.kind !== 'owner') {
      throw new RemoteError('remote-access/denied', 'Only the Host owner can migrate a conversation.', {
        action: 'session/migrateLegacySession', reason: 'no-allow',
      })
    }
    this.agents.assertAvailable(sessionId)
    const storage = this.ctx.get('sessionPersistence') as {
      migrateLegacySession?(id: SessionId, expectedRevision?: string, signal?: AbortSignal): Promise<SessionMigrateLegacySessionValue>
    } | undefined
    if (!storage?.migrateLegacySession) {
      throw new RemoteError('session/migration-failed', 'Session migration is unavailable.', {sessionId, reason: 'unavailable'})
    }
    try {
      return await storage.migrateLegacySession(sessionId, expectedRevision, signal)
    } catch (error) {
      signal.throwIfAborted()
      if (error instanceof Error && error.name === 'SessionPersistenceNotFoundError') {
        throw new RemoteError('session/not-found', 'The conversation was not found.', {sessionId})
      }
      const changed = error instanceof Error && error.name === 'JsonlGenerationSourceChangedError'
      throw new RemoteError('session/migration-failed', 'Session migration did not finish.',
        changed ? {sessionId, reason: 'source-changed'} : {sessionId}, {cause: error})
    }
  }

  /** Permanently delete the archived conversation selected by its member ID. */
  @Remote('purgeArchivedConversation')
  async purgeArchivedConversation(
    request: SessionPurgeArchivedConversationRequest,
  ): Promise<SessionPurgeArchivedConversationValue> {
    if (this.ctx.invocation?.peer.principal.kind !== 'owner') {
      throw new RemoteError('remote-access/denied', 'Only the Host owner can permanently delete a conversation.', {
        action: 'session/purgeArchivedConversation',
        reason: 'no-allow',
      })
    }
    const purge = this.ctx.get('tavernArchivePurge') as TavernArchivePurgeService | undefined
    if (!purge) throw new RemoteError('session/purge-unavailable', 'Permanent conversation deletion is unavailable.', {})
    try {
      await purge.purge(request.sessionId)
    } catch (error) {
      const reason = error instanceof Error && archivePurgeRefusals.has(error.message)
        ? error.message : undefined
      throw new RemoteError('session/purge-failed', 'Permanent conversation deletion did not finish.',
        reason === undefined ? {} : {reason}, {cause: error})
    }
    return {ok: true}
  }

  /** Release this controller's exact Agent before the backend takes the write lease. */
  closeForArchivedPurge(sessionId: SessionId): Promise<void> {
    return this.agents.closeForArchivedPurge(sessionId)
  }

  /** Cold Sessions never emit session/disposed. The next list is read from
   * the persisted corpus, while this notification removes the current row. */
  publishArchivedPurgeRemoval(sessionId: SessionId): void {
    this.ctx.emit('api-session/removed', sessionId)
  }

  /**
   * Fork one cold-readable exact event prefix into a new Session. An omitted
   * boundary selects the latest completed-turn prefix; an open cut receives
   * synthetic fork closers.
   * @param request - source Session, optional exact inclusive event boundary, and migration preflight choice.
   * @returns the new Session identity.
   */
  @Remote('fork')
  fork(request: SessionForkRequest): Promise<SessionForkValue> {
    return this.agents.withForkSource(request.sessionId, () => this.commands.fork(request))
  }

  /** Local product preparation, retaining the ordinary Native event cut. */
  registerOrdinaryForkPreparation(prepare:OrdinaryForkPreparation):()=>void {
    return this.commands.registerOrdinaryForkPreparation(prepare)
  }

  /** Reserve lineage before native publication; deliberately not a Remote endpoint. */
  forkPrepared(request: SessionForkRequest, beforePublish: BeforeForkPublish): Promise<SessionForkValue> {
    if (typeof beforePublish !== 'function') throw new TypeError('forkPrepared requires a reservation callback')
    return this.agents.withForkSource(request.sessionId, () => this.commands.fork(request, beforePublish))
  }

  /** Reserve a genuine zero-inherited fork and retain its identity on Host retry. */
  forkBeforeFirstPrepared(request: ForkBeforeFirstRequest, beforePublish: BeforeFirstForkPublish): Promise<SessionForkValue> {
    if (typeof beforePublish !== 'function') throw new TypeError('forkBeforeFirstPrepared requires a reservation callback')
    return this.agents.withForkSource(request.sessionId, () => this.commands.forkBeforeFirstPrepared(request, beforePublish))
  }

  /**
   * Fork one Session into a live child for another Host API domain: observe the
   * source without resuming it, let `plan` choose the cut, child header fields,
   * and setup hooks, store the child, publish its Agent composed from the
   * source's Agent preset, and attach it to the source's Workspace.
   * @param sessionId - source Session.
   * @param plan - inspects the observed source and returns its fork; a refusal is thrown as a `RemoteError`.
   * @returns the new Session identity.
   * @throws {RemoteError} `session/not-found`, whatever `plan` throws, `session/fork-unavailable` when no stored
   *   event satisfies the cut, the `agent-preset/*` refusal of the source's Agent preset, `gateway/internal`, or
   *   `session/workspace-attach-failed` once the child is published.
   */
  forkSession(sessionId: SessionId, plan: ForkPlanner): Promise<SessionForkValue> {
    return this.agents.withForkSource(sessionId, () => this.commands.forkSession(sessionId, plan))
  }

  /**
   * Admit one prompt after explicitly resuming its Session.
   * @param request - Session identity, prompt content, source metadata, and delivery mode.
   * @param signal - caller cancellation before prompt admission begins.
   * @returns acknowledgement that the Agent accepted the prompt.
   */
  @Remote('prompt')
  prompt(request: SessionPromptRequest, signal: AbortSignal): Promise<SessionPromptValue> {
    signal.throwIfAborted()
    return this.commands.prompt(request,signal)
  }

  /** Register the actual Agent's Source owner. Its binder retains the disposer. */
  registerUserSourceOperation(agent:Agent,operation:UserSourceOperation):()=>void {
    return this.commands.registerUserSourceOperation(agent,operation)
  }

  /** Local author capability; remote callers cannot nominate a publisher. */
  appendAuthorUserInput(agent:Agent,input:AuthorUserInput,signal?:AbortSignal) {
    return this.commands.appendAuthorUserInput(agent,input,signal)
  }

  /**
   * Read one image proven reachable from the addressed Session log.
   * @param request - Session and attachment identities used for authorization.
   * @returns the durable attachment reference and base64-encoded bytes.
   */
  @Remote('attachment')
  attachment(request: SessionAttachmentRequest): Promise<SessionAttachmentValue> {
    return this.commands.attachment(request)
  }

  /**
   * Mutate one still-pending queue occurrence, resuming a cold Agent first.
   * @param request - Session, queue item, and requested mutation.
   * @returns acknowledgement that the queue mutation was applied.
   */
  @Remote('updateQueue')
  updateQueue(request: SessionUpdateQueueRequest,signal?:AbortSignal): Promise<SessionUpdateQueueValue> {
    return this.commands.updateQueue(request,signal)
  }

  /**
   * Wake an idle Agent to consume its already-pending inbox in original order, resuming a cold Agent first.
   * @param request - target Session.
   * @returns acknowledgement that queue resumption was admitted.
   */
  @Remote('resumeQueue')
  resumeQueue(request: SessionResumeQueueRequest): Promise<SessionResumeQueueValue> {
    return this.commands.resumeQueue(request)
  }

  /**
   * Cancel one active Agent turn without dropping its pending inbox.
   * @param request - Session whose active Agent turn is cancelled.
   * @returns acknowledgement that cancellation was requested.
   */
  @Remote('cancel')
  cancel(request: SessionCancelRequest): SessionCancelValue {
    return this.commands.cancel(request)
  }

  /**
   * Read one cold-safe, message-aligned Session history page.
   * @param request - durable address, optional fixed cut, backward cursor, and page budget.
   * @param signal - cancellation for persistence reads.
   * @returns one chronological page with its inclusive cursor.
   */
  @Remote
  events(request: SessionPageRequest, signal: AbortSignal): Promise<SessionEventsPage> {
    return this.historyController.events(request, signal)
  }

  /**
   * Subscribe to Session events without reading a snapshot.
   * @param request - Session address.
   * @param signal - subscription cancellation.
   * @returns readiness and subsequent events, without a snapshot.
   */
  @Remote({ mode: 'stream' })
  observeEvent(request: SessionObserveEventRequest, signal: AbortSignal): AsyncIterable<SessionEventFrame> {
    return this.historyController.observeEvent(request, signal)
  }

  /**
   * Subscribe to Session projection changes.
   * @param request - target Session.
   * @param signal - subscription cancellation.
   * @returns readiness followed by one projection change frame per driven event.
   */
  @Remote({ mode: 'stream' })
  observeProjections(request: SessionProjectionsRequest, signal: AbortSignal): AsyncIterable<SessionProjectionFrame> {
    return this.historyController.observeProjections(request, signal)
  }

  /**
   * Read passive Session state.
   * @param request - target Session.
   * @param signal - read cancellation.
   * @returns current passive state.
   */
  @Remote
  state(request: SessionStateRequest, signal: AbortSignal): Promise<SessionState> {
    return this.stateController.state(request, signal)
  }

  /**
   * Subscribe to complete Session state replacements.
   * @param request - target Session.
   * @param signal - subscription cancellation.
   * @returns complete passive state replacements.
   */
  @Remote({ mode: 'stream' })
  observeState(request: SessionStateRequest, signal: AbortSignal): AsyncIterable<SessionState> {
    return this.stateController.observeState(request, signal)
  }

  /**
   * Wait for Session quiescence or pending input with bounded assistant output.
   * @param request - Session, wait bounds and output window.
   * @param signal - caller cancellation.
   * @returns stopping state and bounded assistant output.
   */
  @Remote
  wait(request: SessionWaitRequest, signal: AbortSignal): Promise<SessionWaitValue> {
    return this.stateController.wait(request, signal)
  }

  /**
   * Follow one Session log from its opening or resume cursor.
   * @param request - durable address and last committed sequence already held by the caller.
   * @param signal - cancellation owned by the Remote stream carrier.
   * @returns a complete opening snapshot followed by gap-free durable event
   *   frames and optional cursorless assistant-stream frames.
   */
  @Remote({ mode: 'stream' })
  follow(request: SessionFollowRequest, signal: AbortSignal): AsyncIterable<SessionFollowFrame> {
    return this.webController.follow(request, signal)
  }

  /**
   * Read exact projections, returning cached hints only when migration is required.
   * @param request - Session whose current values are required.
   * @param signal - cancellation for the Session read.
   * @returns a sequenced baseline, cached hints when migration is deferred, or null when absent.
   */
  @Remote('projections')
  projections(request: SessionProjectionsRequest, signal: AbortSignal): Promise<SessionProjectionsValue> {
    return this.historyController.projections(request, signal)
  }

  /**
   * Stream a complete live-control baseline followed by replacement frames.
   * @param signal - cancellation owned by the Remote stream carrier.
   * @returns one complete baseline followed by live replacement frames.
   */
  @Remote({ mode: 'stream' })
  async *control(signal: AbortSignal): AsyncIterable<SessionControlFrame> {
    for await (const frame of this.controlState.control(signal)) {
      if (frame.type === 'baseline') {
        const projections = Object.fromEntries(Object.entries(frame.value.projections)
          .filter(([id]) => this.ctx.remoteAccess.allows({ kind: 'session', id: id as SessionId })))
        yield { type: 'baseline', value: { ...frame.value, projections } }
      } else if (this.ctx.remoteAccess.allows({ kind: 'session', id: frame.sessionId })) {
        yield frame
      }
    }
  }


}

export default SessionController
