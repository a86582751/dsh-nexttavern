/**
 * Concrete agent-loop plugin: creates scoped ReactLoopAgents, publishes them
 * through the agent/session registries, and owns their ordered teardown.
 *
 * @module @deepseek-ai/dsh-agent-loop
 */
import type { Volatile } from '@deepseek-ai/cosmokit'

import { Context, Service } from '@deepseek-ai/cordis'
import type { FiberState } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import type {
  Agent,
  AgentFactory,
  AgentHandle,
  AgentOptions,
  AgentSetup,
  CreateAgentOptions,
  ResumeAgentOptions,
  SessionStartSource,
  CreateAgentFromDataOptions,
  ModelSelectionProjectionState,
} from '@deepseek-ai/dsh-agent'
import { modelSelectionProjectionDefinition } from '@deepseek-ai/dsh-agent'
import { SessionPreparation } from 'dsh-nexttavern-native-session'
import type { Session, SessionHeader, SessionId } from 'dsh-nexttavern-native-session'
import type {} from '@deepseek-ai/dsh-system-prompt'
import type {} from '@deepseek-ai/dsh-tools'
import type {} from '@deepseek-ai/dsh-session-projection'
import type { ProjectionHandle } from '@deepseek-ai/dsh-session-projection'
import type { SessionData } from '@deepseek-ai/dsh-session-data'
import { ReactLoopAgent, nativeInputAdmissionCapability } from './agent.js'
import type {NativeInputAdmissionAgentV2} from './input-admission.js'
import {nativeProgrammaticOpeningCapability} from './agent.js'
import type {NativeProgrammaticOpeningAgentV1} from './agent.js'
import { inboxProjectionDefinition, type InboxProjectionState } from './inbox.js'
import { DEFAULT_MAX_PARALLEL_TOOL_CALLS } from './constants.js'
import type {} from './runtime-context.js'
export {readNativeRequestMeasurementV1} from './request-budget.js'
export {createNativePublishedInputHistory} from './published-input.js'
export {inspectProgrammaticCommit} from './programmatic-commit.js'
export type {ProgrammaticCommitInput} from './programmatic-commit.js'
export type {NativeRequestMeasurementV1,RequestComponent,RequestComponents} from './request-budget.js'

/** Fiber states that cannot own or serve a new lifecycle. */
// Cordis publishes FiberState as an ambient const enum, with no runtime export.
const INACTIVE_STATES: ReadonlySet<FiberState> = new Set<FiberState>([5 /* UNLOADING */, 4 /* DISPOSED */, 3 /* FAILED */])

/** Re-throw one collected failure as itself, or several as one `AggregateError`. */
function throwCollectedFailures(failures: readonly unknown[], message: string): void {
  if (failures.length === 1) throw failures[0]
  if (failures.length > 1) throw new AggregateError(failures, message)
}

/** Factory-level ownership: live agent teardowns plus in-flight public create/resume work. */
class FactoryOwnership {
  private accepting = true
  private readonly teardown = new AbortController()
  private readonly liveAgents = new Set<() => Promise<void>>()
  private pendingWrappers = new Set<Promise<void>>()

  constructor(private readonly fiber: Context['fiber']) {}

  /** Aborts (reason: `agent loop is not active` error) when factory teardown begins. */
  get signal(): AbortSignal {
    return this.teardown.signal
  }

  isActive(): boolean {
    return this.accepting && !INACTIVE_STATES.has(this.fiber.state)
  }

  /** Track one live agent's shared teardown until it has run. */
  track(dispose: () => Promise<void>): () => void {
    this.liveAgents.add(dispose)
    return () => { this.liveAgents.delete(dispose) }
  }

  /** Join one public create/resume continuation; factory dispose awaits its settlement. */
  trackWrapper(job: Promise<unknown>): void {
    const settled = job.then(() => undefined, () => undefined)
    this.pendingWrappers.add(settled)
    const forget = () => { this.pendingWrappers.delete(settled) }
    void settled.then(forget, forget)
  }

  async dispose(): Promise<void> {
    this.accepting = false
    this.teardown.abort(new Error('agent loop is not active'))
    const settlements = await Promise.allSettled([
      ...[...this.liveAgents].map(dispose => dispose()),
      ...this.pendingWrappers,
    ])
    const failures: unknown[] = []
    for (const result of settlements) {
      if (result.status === 'rejected') failures.push(result.reason)
    }
    throwCollectedFailures(failures, 'agent loop disposal failed')
  }
}

/** Await `operation`, or throw the signal's reason as soon as it aborts. */
async function raceAbort<T>(operation: PromiseLike<T> | T, signal: AbortSignal, id: SessionId): Promise<T> {
  const toAbortError = (): Error => signal.reason instanceof Error
    ? signal.reason
    : new Error(`agent "${id}" creation aborted`, { cause: signal.reason })
  if (signal.aborted) throw toAbortError()
  const aborted = Promise.withResolvers<never>()
  const listener = (): void => { aborted.reject(toAbortError()) }
  signal.addEventListener('abort', listener, { once: true })
  try {
    return await Promise.race([Promise.resolve(operation), aborted.promise])
  } finally {
    signal.removeEventListener('abort', listener)
  }
}

/** Start an abortable operation and release a value that arrives after cancellation. */
async function raceAbortCall<T>(
  operation: () => PromiseLike<T> | T,
  signal: AbortSignal,
  id: SessionId,
  releaseAbandoned?: (value: T) => void,
): Promise<T> {
  if (signal.aborted) {
    throw signal.reason instanceof Error
      ? signal.reason
      : new Error(`agent "${id}" creation aborted`, { cause: signal.reason })
  }
  const pending = Promise.resolve().then(operation)
  try {
    return await raceAbort(pending, signal, id)
  } catch (error: unknown) {
    // oxlint-disable-next-line typescript/no-unnecessary-condition -- the signal can abort while the operation is awaited.
    if (signal.aborted && releaseAbandoned !== undefined) {
      void pending.then(releaseAbandoned, () => undefined)
    }
    throw error
  }
}

/** Reject an output-token cap that cannot be represented exactly on the request wire. */
function assertAgentOptions(options: AgentOptions): void {
  if (options.maxTokens !== undefined
    && (!Number.isSafeInteger(options.maxTokens) || options.maxTokens <= 0)) {
    throw new TypeError('agent maxTokens must be a positive safe integer')
  }
}

/** Acquired Session resources and composition inputs for one Agent initialization. */
interface AgentInitializationOptions {
  readonly session: Session
  readonly agentOptions: AgentOptions
  readonly source: SessionStartSource
  readonly data: SessionData
  readonly setup?: AgentSetup | undefined
  readonly signal?: AbortSignal | undefined
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    agentLoop: AgentLoop
  }
}

export { DEFAULT_MAX_PARALLEL_TOOL_CALLS }
export {nativeInputAdmissionCapability,assertNativeRequestMaterialSelectionV1} from './agent.js'
export {nativeProgrammaticOpeningCapability} from './agent.js'
export {nativeIsolatedInputCapability} from './agent.js'
export type {NativeIsolatedInputAgentV1} from './input-admission.js'
export type {NativeProgrammaticOpeningAgentV1,ProgrammaticAssistantGeneration,ProgrammaticAssistantGenerationResult} from './agent.js'
export type {NativeOpeningGenerationInspectionV1,NativeOpeningHistoryObservationV1,
  NativeInheritedOpeningGenerationObservationV1} from './opening-generation.js'
export {inspectNativeOpeningGenerationV1,inspectNativeOpeningGenerationObservationV1,
  inspectInheritedOpeningGenerationObservationV1,buildNativeGeneratedOpeningReceiptObservationV1} from './opening-generation.js'
export type {NativeMaterialCandidateBasisV1,NativeOpeningMaterialCandidateBasisV1,NativeMaterialCandidatePreviewV1,NativeMaterialTextDraftV1,
  NativeMaterialTextDraftStructureV1,NativeMaterialTextSurfaceV1,NativeMaterialTextOutputV1,NativeMaterialFinalTextProjectionV1,
  NativeOpeningMaterialOwnerV1,NativeOpeningMaterialInputV1,NativeOpeningMaterialPrepareInputV1,
  NativeOpeningMaterialCheckV1,NativeOpeningOwnerIdentityV1,NativeOpeningClosingInputV1,
  NativeOpeningClosingAcknowledgementV1} from './request-material-owner.js'
export type {NativeOpeningIdentityV1,NativeOpeningInvocationV1,NativeOpeningRequestAttemptV1,
  NativeGeneratedOpeningReceiptV1,NativeOpeningClosingAckV1,NativeOpeningEventRefV1} from 'dsh-nexttavern-native-session'
export {nativeOpeningRecordSha256V1,nativeOpeningInstructionSha256V1,nativeOpeningTextSha256V1,validateNativeOpeningInvocationV1,
  validateNativeOpeningRequestAttemptV1,validateNativeGeneratedOpeningReceiptV1,validateNativeOpeningClosingAckV1}
  from './opening-record-hashes.js'
export type {NativeRequestMaterialOwnerV1,NativeRequestMaterialInputV1,NativeRequestMaterialDecisionV1,
  NativeRequestMaterialOwnerV2,NativeRequestMaterialTransformV2,NativeRequestMaterialDecision,NativeRequestMaterialTransform,
  NativeMaterialMessageTextEditV2,NativeMaterialMessageTextProjectionV2,
  NativeRequestMaterialTransformV1,NativeMaterialSelectedBaseV1,NativeMaterialSelectedCaptureV2,NativeRequestMaterialPrepareInputV1,
  NativeOwnedMaterialAnchorV1,NativeOwnedMaterialAnchoredInsertionV1,
  NativeRequestMaterialPrepareDecisionV1,NativeMaterialSelectionEvidenceV1,
  NativeMaterialSelectionEventV1} from './request-material-owner.js'
export {nativeInputCanonical,nativeInputSha256,inspectNativeInboxHistory,inspectNativeClosedInputReceipts} from './input-admission.js'
export type {NativeInboxHistory} from './input-admission.js'
export {reconstructNativeRequestMaterialV1,reconstructNativeMaterialSelectedCaptureV2,
  verifyNativeRequestMaterialHistoryV1,verifyNativeSessionRequestMaterialHistoryV1,
  NativeRequestMaterialFailure,projectNativeMessageTextV2,projectNativeMaterialTextOutputsV1} from './request-material.js'
export {inspectNativeAuthorGenerationV1,inspectNativeAuthorGenerationTerminalV1} from './author-generation.js'
export type {NativeAuthorGenerationIdentityV1,NativeAuthorGenerationPlanV1,NativeAuthorGenerationCheckpointV1,
  NativeAuthorGenerationCompletionV1,NativeAuthorGenerationStreamV1,NativeAuthorGenerationOwnerV1,
  NativeAuthorGenerationTerminalV1} from './author-generation.js'
export type {NativeRequestMaterialRecordV1,NativeRequestMaterialRecordV2,NativeRequestMaterialRecord,
  NativeRequestMaterialEventV1} from './request-material.js'
export type {NativeStoryRequestPolicyV1,NativeStoryMaterialHooksV1,NativeStoryMaterialHooksV2,
  NativeStoryMaterialHooks,NativeStoryTextTransformV1} from './story-request.ts'
export type {NativeMessageProjectionV1} from 'dsh-nexttavern-native-session'
export type {NativeInputRef, NativePreparationReceiptV1, NativeInputLinkV1} from 'dsh-nexttavern-native-session'
export type {NativeInputAdmissionAgentV2, NativeInputAdmissionCapabilityV2, NativeInputAdmissionHookV2, NativeInputAdmissionHook,
  NativeInputAdmissionCheckV2, NativeDurableInputWorkReceiptV1, NativeDurableInputWorkSelector,
  NativeInputRefusalBeforeFirstStepV1,
  NativeDurableInputWorkLookup, NativeExistingInputWorkV2, NativeExistingInputWork, NativeInputProposal,
  NativeProviderFailedInputWorkV1,
  NativeInputClaim, NativeInputOwnership, NativeInputBlocked, NativeInputWakeResult} from './input-admission.js'
export type {NativeInputStopCapabilityV1, NativeInputStopNoticeV1, NativeInputStopAcknowledgementV1,
  NativeInputStopLookupV1} from './input-admission.js'
export type {NativeOwnedContinuationControlV1,NativeInputSupplementClaimV1,NativeInputSupplementV1,
  NativeInputSupplementProposalV1} from './input-admission.js'
export type {NativeCompletedInputWorkReceiptV1,NativeCompletedInputWorkAcknowledgementV1,
  NativeInputCompletionLookupV1} from './input-admission.js'

/** Agent-loop plugin configuration. */
export interface Config {
  /**
   * Maximum parallel-safe calls in flight per agent step. `1` is serial;
   * omission defaults to {@link DEFAULT_MAX_PARALLEL_TOOL_CALLS}.
   */
  maxParallelToolCalls: Volatile<number>
  /**
   * Ignored at startup. Falsy values and empty arrays are silent. Other values produce one warning per load.
   * @deprecated Create and resume Agents through `ctx.agents`.
   */
  agents?: unknown
}

const profileConfig = z.object({
  maxParallelToolCalls: z.number().step(1).min(1).default(DEFAULT_MAX_PARALLEL_TOOL_CALLS).volatile(),
  agents: z.any<unknown>().description('Deprecated and ignored. Create and resume Agents through ctx.agents.'),
})

/** Concrete agent driver service that registers its creation factory on `ctx.agents`. */
export class AgentLoop extends Service {
  static inject = ['agents', 'sessions', 'llm', 'tools', 'systemPrompt', 'sessionProjections', 'sessionData']

  /** Runtime schema for the parallel-call budget and the deprecated startup configuration. */
  static Config: z<{ maxParallelToolCalls?: number; agents?: unknown }, Config> = profileConfig

  /** Validated configuration owned by the agent-loop service. */
  readonly config: Config
  private readonly ownership: FactoryOwnership
  /** Plain holder prevents Cordis from re-tracing the factory's dependency context through a caller shadow. */
  private readonly runtime: { ctx: Context; admissionAgents: WeakSet<ReactLoopAgent> }
  /** Plain factory registered on `ctx.agents`; delegates to the loop's private creation paths. */
  private readonly factory: AgentFactory = {
    createAgent: (ownerCtx, options) => this.createAgent(ownerCtx, options),
    resume: (ownerCtx, options) => this.resume(ownerCtx, options),
    createFromData: (ownerCtx, data, options) => this.createFromData(ownerCtx, data, options),
  }
  private modelProjection!: ProjectionHandle<ModelSelectionProjectionState>
  private inboxProjection!: ProjectionHandle<InboxProjectionState>

  constructor(ctx: Context, config: Config)
  constructor(ctx: Context, { agents, maxParallelToolCalls }: ReturnType<typeof profileConfig>) {
    super(ctx, 'agentLoop')

    if (agents && (!Array.isArray(agents) || agents.length > 0)) {
      ctx.logger.warn('agent-loop.agents is deprecated and ignored. Create and resume Agents through ctx.agents.')
    }
    this.config = { maxParallelToolCalls }
    this.ownership = new FactoryOwnership(ctx.fiber)
    this.runtime = { ctx, admissionAgents: new WeakSet() }
  }

  protected async [Service.init](): Promise<void> {
    const ctx = this.runtime.ctx
    const ownership = this.ownership
    // Agent projections remain readable until teardown finishes.
    ctx.effect(() => () => ownership.dispose(), 'agentLoop.transactions()')
    this.modelProjection = await ctx.sessionProjections.register(modelSelectionProjectionDefinition)
    this.inboxProjection = await ctx.sessionProjections.register(inboxProjectionDefinition)
    ctx.effect(() => ctx.agents.setFactory(this.factory), 'agentLoop.setFactory()')
    ctx.systemPrompt.variable('provider', context => context.modelSelection?.provider ?? context.agent?.options.provider)
    ctx.systemPrompt.variable('model', context => context.modelSelection?.model ?? context.agent?.options.model)
  }

  /** Runtime consumer entry: this factory must still own the exact published
   * Agent in its original registry. Return that Agent, never a service wrapper. */
  getInputAdmissionAgent(agent: unknown): NativeInputAdmissionAgentV2 | undefined {
    const actual = nativeInputAdmissionCapability(agent)
    if (!actual || !this.ownership.isActive() || !(actual instanceof ReactLoopAgent)
      || !this.runtime.admissionAgents.has(actual)
      || this.runtime.ctx.agents.get(actual.id) !== actual) return undefined
    return actual
  }
  /** Independent opening capability on the same actual factory-owned Agent.
   * A saved invocation/receipt cannot substitute for this live registry seam. */
  getProgrammaticOpeningAgent(agent:unknown):NativeProgrammaticOpeningAgentV1|undefined {
    const actual=nativeProgrammaticOpeningCapability(agent)
    if(!actual||!this.ownership.isActive()||!(actual instanceof ReactLoopAgent)
      ||!this.runtime.admissionAgents.has(actual)||this.runtime.ctx.agents.get(actual.id)!==actual)return undefined
    return actual
  }

  /**
   * Own initialization and teardown from an acquired Session to a published Agent.
   * Registers factory teardown and caller cancellation before constructing the scope.
   * Failed initialization drains cleanup while retaining stored events and inbox input.
   * @param ownerCtx - caller context that owns the Agent lifecycle.
   * @param options - acquired Session and its data, loop options, start source, setup, and cancellation.
   * @returns the initialized Agent and its shared disposer.
   */
  private async initializeAgent(
    ownerCtx: Context,
    options: AgentInitializationOptions,
  ): Promise<AgentHandle> {
    const { session, agentOptions, source, data, setup, signal: callerSignal } = options
    const id = session.id
    const loopCtx = this.runtime.ctx

    // The caller's signal governs creation. Owner disposal and factory
    // shutdown can end the Agent's lifetime both during and after creation.
    const abort = new AbortController()
    const onCallerAbort = (): void => {
      abort.abort(callerSignal?.reason instanceof Error
        ? callerSignal.reason
        : new Error(`agent "${id}" creation aborted`, { cause: callerSignal?.reason }))
    }
    const onFactoryTeardown = (): void => { abort.abort(this.ownership.signal.reason) }
    callerSignal?.addEventListener('abort', onCallerAbort, { once: true })
    this.ownership.signal.addEventListener('abort', onFactoryTeardown, { once: true })

    let machine: ReactLoopAgent | undefined
    let detachSession: (() => void) | undefined
    let detachAgent: (() => void) | undefined
    let disposing: Promise<void> | undefined
    let publication: ReturnType<typeof Promise.withResolvers<void>> | undefined
    let ready = false
    const machineReady = Promise.withResolvers<void>()
    // Reverse teardown, memoized so every racing owner awaits one quiescence:
    // stop the machine, unwind the scope, drain and close the session's write
    // path, leave the registries, release bookkeeping.
    const teardown = (): Promise<void> => (disposing ??= (async () => {
      abort.abort(new Error(this.ownership.isActive()
        ? `agent "${id}" lifecycle disposed`
        : 'agent loop is not active'))
      callerSignal?.removeEventListener('abort', onCallerAbort)
      this.ownership.signal.removeEventListener('abort', onFactoryTeardown)
      // Teardown failures are collected, never swallowed: registry, scope,
      // and ownership cleanup always run to quiescence, then the memoized
      // disposal rejects with what failed so every racing owner observes it.
      const failures: unknown[] = []
      try {
        // Creation listeners retain the session and scope through their awaits.
        if (publication !== undefined) await publication.promise
        // Disposal IS a disposed-cause cancel followed by quiescence. New work
        // sent after this point is the sender's bug — the registries are about
        // to drop the agent, so nothing should still hold it.
        /* v8 ignore next -- Cordis effect teardown waits for synchronous setup before observing the machine slot. */
        if (machine === undefined) await machineReady.promise
        /* v8 ignore next -- setup failure untracks this disposer before resolving without a machine. */
        if (machine !== undefined) {
          this.runtime.admissionAgents.delete(machine)
          try {
            machine.cancel({ kind: 'disposed' }, { keepInbox: !ready })
          } catch (error: unknown) {
            failures.push(error)
          }
          // A failed queue write must not release resources underneath work.
          await machine.whenIdle()
        }
      } catch (error: unknown) {
        failures.push(error)
      }
      try {
        await machine?.scope.dispose()
      } catch (error: unknown) {
        failures.push(error)
      }
      // Close drains events already routed into the handle. The backend's
      // live-event listeners must stay mounted through driver shutdown to
      // receive all closing events. A failed final drain is retained here
      // rather than logged away.
      try {
        await data.close()
      } catch (error: unknown) {
        failures.push(error)
      }
      try {
        detachAgent?.()
        detachSession?.()
      } finally {
        untrack()
      }
      throwCollectedFailures(failures, `agent "${id}" disposal failed`)
    })())
    let unfollowScope: (() => Promise<void> | void) | undefined
    let unfollowOwner: () => Promise<void> | void
    const dispose = async (): Promise<void> => {
      try {
        await teardown()
      } finally {
        await Promise.all([unfollowOwner(), unfollowScope?.()])
      }
    }
    const untrack = this.ownership.track(dispose)
    try {
      assertAgentOptions(agentOptions)
      ownerCtx.fiber.assertActive()
      // Factory dispatch and resume's load barrier already require a live owner.
      /* v8 ignore next -- unreachable backstop for factory ownership */
      if (!this.ownership.isActive()) throw new Error('agent loop is not active')
      if (callerSignal?.aborted) {
        throw callerSignal.reason instanceof Error
          ? callerSignal.reason
          : new Error(`agent "${id}" creation aborted`, { cause: callerSignal.reason })
      }
      const projections = {
        modelSelection: this.modelProjection.readerFor(session),
        inbox: this.inboxProjection.readerFor(session),
      }
      unfollowOwner = ownerCtx.effect(function* () {
        const created = machine = new ReactLoopAgent(
          loopCtx, id, agentOptions, session,
          projections,
          abort.signal,
        )
        machineReady.resolve()
        // Adopt the scope on its original fiber so it cannot unload before teardown.
        // A loop already unloading during minting owns the provisional scope itself.
        if (!INACTIVE_STATES.has(loopCtx.fiber.state)) {
          unfollowScope = loopCtx.effect(function* () {
            yield created.scope.rawDispose
            yield () => teardown()
          }, `agentLoop.scope(${id})`)
        }
        yield async () => {
          abort.abort(new Error(`agent "${id}" setup aborted: owner disposed during setup`))
          try {
            await teardown()
          } finally {
            await unfollowScope?.()
          }
        }
      }, `agentLoop.lifecycle(${id})`)
    } catch (error: unknown) {
      machineReady.resolve()
      untrack()
      callerSignal?.removeEventListener('abort', onCallerAbort)
      this.ownership.signal.removeEventListener('abort', onFactoryTeardown)
      await data.close().catch((_closeError: unknown) => {
        // Initialization failure remains primary when releasing the acquired handle fails.
      })
      throw error
    }

    const assertLive = (): void => {
      if (!abort.signal.aborted) return
      // Every fused abort source carries an Error reason: onCallerAbort and
      // raceAbort wrap non-Error caller reasons, and the factory/lifecycle
      // owners abort with constructed Errors.
      /* v8 ignore next -- unreachable String() arm, see above */
      throw abort.signal.reason instanceof Error ? abort.signal.reason : new Error(String(abort.signal.reason))
    }
    try {
      /* v8 ignore next -- a synchronous effect exhausts the generator before returning */
      if (machine === undefined) throw new Error(`agent "${id}" lifecycle did not construct its driver`)
      const agent = machine
      assertLive()

      return await agent.runMaintenance(async () => {
        publication = Promise.withResolvers<void>()
        try {
          assertLive()
          // Restoration flushed recovery closers before publishing the Session.
          if (source === 'startup') await data.flush()
          assertLive()
          detachSession = agent.ctx.sessions.enter(session)
          agent.ctx.sessions.announce(session)
          assertLive()
          const setupCommit = await raceAbort(setup?.(agent.ctx, agent), abort.signal, id)
          assertLive()
          setupCommit?.commit()
          assertLive()
          // The mounted backend routes announced live events into the active
          // write handle by session id; the loop only owns the handle itself.
          detachAgent = loopCtx.agents.enter(agent)
          this.runtime.admissionAgents.add(agent)
          await loopCtx.agents.announce(agent, source, abort.signal)
          assertLive()
          // Native claim handlers register during setup or agent/created.
          // Resolve interrupted input while maintenance still blocks new turns.
          agent.restoreInterrupted()
          assertLive()
          ready = true
          callerSignal?.removeEventListener('abort', onCallerAbort)
          return { agent, dispose }
        } catch (error: unknown) {
          // Failed initialization must not release queued input into a new turn.
          agent.cancel({ kind: 'disposed' }, { keepInbox: true })
          throw error
        } finally {
          publication.resolve()
          publication = undefined
        }
      })
    } catch (error: unknown) {
      await dispose().catch((_disposeError: unknown) => {
        // Initialization failure remains primary after cleanup reaches quiescence.
      })
      throw error
    }
  }

  /**
   * Create an agent and session under one caller-supplied identity, owned by
   * the accessing fiber. Delegates to `ctx.agents.create()`. When a persistence
   * backend is mounted, the session's durable identity and any seed are stored
   * before publication.
   * @param id - shared agent/session identity.
   * @param options - concrete loop options.
   * @param meta - optional fresh-session workspace metadata.
   * @returns the published running agent.
   */
  async create(id: SessionId, options: AgentOptions = {}, meta: Pick<SessionHeader, 'cwd'> = {}): Promise<Agent> {
    return (await this.ctx.agents.create({ sessionId: id, agentOptions: options, meta })).agent
  }

  /**
   * Create an owned agent on a caller-supplied session id.
   * @param ownerCtx - caller context that structurally owns the lifecycle.
   * @param options - identities, optional live parent, session seed/metadata, loop options, setup, and cancellation.
   * @returns the published handle.
   */
  private async createAgent(ownerCtx: Context, options: CreateAgentOptions): Promise<AgentHandle> {
    const sessionId = options.sessionId
    const meta = options.meta === undefined ? undefined : { ...options.meta }
    const published = (async () => {
      // raceAbortCall closes data that finishes creating after cancellation.
      const data = options.signal === undefined
        ? await this.runtime.ctx.sessionData.create(sessionId, meta, options)
        : await raceAbortCall(
          () => this.runtime.ctx.sessionData.create(sessionId, meta, options),
          options.signal,
          sessionId,
          (abandoned) => { void abandoned.close().catch(() => {}) },
        )
      let session: Session
      /* jscpd:ignore-start -- Each creation entry closes the data it acquired and hands it to initializeAgent inline. */
      try {
        session = this.runtime.ctx.sessions.prepare(data, { mode: 'create' })
      } catch (error: unknown) {
        await data.close().catch(() => {})
        throw error
      }
      using preparation = SessionPreparation.create(session)
      /* jscpd:ignore-end */
      return await this.initializeAgent(ownerCtx, {
        session: preparation.session,
        data,
        agentOptions: options.agentOptions ?? {},
        setup: options.setup,
        signal: options.signal,
        source: 'startup',
      })
    })()
    this.ownership.trackWrapper(published)
    return published
  }

  /**
   * Create an owned agent on writable data handed over by the caller.
   * @param ownerCtx - caller context that structurally owns the lifecycle.
   * @param data - writable data that no Session was constructed from; closed on failure and at teardown.
   * @param options - mode, loop options, setup, and cancellation.
   * @returns the published handle.
   */
  private async createFromData(ownerCtx: Context, data: SessionData, options: CreateAgentFromDataOptions): Promise<AgentHandle> {
    const published = (async () => {
      let session: Session
      /* jscpd:ignore-start -- Each creation entry closes the data it acquired and hands it to initializeAgent inline. */
      try {
        session = this.runtime.ctx.sessions.prepare(data, { mode: options.mode })
        // A cancelled handover stores no resume marker; initializeAgent reports the cancellation.
        if (options.mode === 'restore' && options.signal?.aborted !== true) await data.flush()
      } catch (error: unknown) {
        await data.close().catch(() => {})
        throw error
      }
      using preparation = SessionPreparation.create(session)
      return await this.initializeAgent(ownerCtx, {
        session: preparation.session,
        data,
        agentOptions: options.agentOptions ?? {},
        setup: options.setup,
        signal: options.signal,
        source: options.mode === 'create' ? 'startup' : 'resume',
      })
      /* jscpd:ignore-end */
    })()
    this.ownership.trackWrapper(published)
    return published
  }

  /**
   * Resume an owned agent from the configured persistence service.
   * @param ownerCtx - caller context that owns load, setup, and the live lifecycle.
   * @param options - persisted identity, optional live parent, loop options, setup, and cancellation.
   * @returns the published handle.
   */
  private async resume(ownerCtx: Context, options: ResumeAgentOptions): Promise<AgentHandle> {
    const persistence = this.runtime.ctx.get('sessionPersistence')
    if (persistence === undefined) {
      throw new Error('cannot resume: session persistence is not configured (load a dsh-session-persistence backend)')
    }
    return this.resumeWith(ownerCtx, options)
  }

  /** Resume through the SessionData service after the caller has found a mounted persistence backend. */
  private resumeWith(
    ownerCtx: Context,
    options: ResumeAgentOptions,
  ): Promise<AgentHandle> {
    const id = options.resumeSessionId
    const published = (async () => {
      // The open and read may outlive their owner: race them against caller
      // cancellation, owner-fiber unload, and factory teardown so a
      // never-settling backend cannot pin the identity.
      const ownerAbort = new AbortController()
      const unfollowOwner = ownerCtx.effect(() => () => {
        ownerAbort.abort(new Error(`agent "${id}" setup aborted: owner disposed during setup`))
      }, `agentLoop.resume-load(${id})`)
      const fused = AbortSignal.any([
        ...options.signal === undefined ? [] : [options.signal],
        ownerAbort.signal,
        this.ownership.signal,
      ])
      let data: SessionData | undefined
      let preparation: SessionPreparation | undefined
      try {
        try {
          // Taking write ownership FIRST excludes a concurrent resume of the
          // same id (in this process, a live agent's handle holds the claim).
          data = await raceAbortCall(
            () => this.runtime.ctx.sessionData.open(id, { mode: 'write', signal: fused }),
            fused,
            id,
            (abandoned) => { void abandoned.close() },
          )
          // Reading the stored log, closing an interrupted final turn, and
          // storing the closers happen in SessionDataService.open (persisted
          // implementation: @deepseek-ai/dsh-session-data-persisted).
          preparation = SessionPreparation.create(this.runtime.ctx.sessions.prepare(data, { mode: 'restore' }))
          await data.flush()
        } finally {
          await unfollowOwner()
        }
        ownerCtx.fiber.assertActive()
        if (!this.ownership.isActive()) throw new Error('agent loop is not active')
        const owned = data
        data = undefined // initializeAgent owns the data through rollback and teardown.
        return await this.initializeAgent(ownerCtx, {
          session: preparation.session,
          data: owned,
          agentOptions: options.agentOptions ?? {},
          setup: options.setup,
          signal: options.signal,
          source: 'resume',
        })
      } finally {
        preparation?.[Symbol.dispose]()
        await data?.close().catch(() => {})
      }
    })()
    this.ownership.trackWrapper(published)
    return published
  }
}

export default AgentLoop
