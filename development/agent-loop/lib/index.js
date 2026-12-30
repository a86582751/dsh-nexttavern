// Generated from runtime/alpha3/compat/agent-loop/src/index.ts; edit the TypeScript source.
var __addDisposableResource = (this && this.__addDisposableResource) || function (env, value, async) {
    if (value !== null && value !== void 0) {
        if (typeof value !== "object" && typeof value !== "function") throw new TypeError("Object expected.");
        var dispose, inner;
        if (async) {
            if (!Symbol.asyncDispose) throw new TypeError("Symbol.asyncDispose is not defined.");
            dispose = value[Symbol.asyncDispose];
        }
        if (dispose === void 0) {
            if (!Symbol.dispose) throw new TypeError("Symbol.dispose is not defined.");
            dispose = value[Symbol.dispose];
            if (async) inner = dispose;
        }
        if (typeof dispose !== "function") throw new TypeError("Object not disposable.");
        if (inner) dispose = function() { try { inner.call(this); } catch (e) { return Promise.reject(e); } };
        env.stack.push({ value: value, dispose: dispose, async: async });
    }
    else if (async) {
        env.stack.push({ async: true });
    }
    return value;
};
var __disposeResources = (this && this.__disposeResources) || (function (SuppressedError) {
    return function (env) {
        function fail(e) {
            env.error = env.hasError ? new SuppressedError(e, env.error, "An error was suppressed during disposal.") : e;
            env.hasError = true;
        }
        var r, s = 0;
        function next() {
            while (r = env.stack.pop()) {
                try {
                    if (!r.async && s === 1) return s = 0, env.stack.push(r), Promise.resolve().then(next);
                    if (r.dispose) {
                        var result = r.dispose.call(r.value);
                        if (r.async) return s |= 2, Promise.resolve(result).then(next, function(e) { fail(e); return next(); });
                    }
                    else s |= 1;
                }
                catch (e) {
                    fail(e);
                }
            }
            if (s === 1) return env.hasError ? Promise.reject(env.error) : Promise.resolve();
            if (env.hasError) throw env.error;
        }
        return next();
    };
})(typeof SuppressedError === "function" ? SuppressedError : function (error, suppressed, message) {
    var e = new Error(message);
    return e.name = "SuppressedError", e.error = error, e.suppressed = suppressed, e;
});
import { Context, Service } from '@deepseek-ai/cordis';
import z from '@deepseek-ai/schemastery';
import { modelSelectionProjectionDefinition } from '@deepseek-ai/dsh-agent';
import { SessionPreparation } from 'dsh-nexttavern-native-session';
import { ReactLoopAgent, nativeInputAdmissionCapability } from './agent.js';
import { nativeProgrammaticOpeningCapability } from './agent.js';
import { inboxProjectionDefinition } from './inbox.js';
import { DEFAULT_MAX_PARALLEL_TOOL_CALLS } from './constants.js';
export { readNativeRequestMeasurementV1 } from './request-budget.js';
export { createNativePublishedInputHistory } from './published-input.js';
export { inspectProgrammaticCommit } from './programmatic-commit.js';
/** Fiber states that cannot own or serve a new lifecycle. */
// Cordis publishes FiberState as an ambient const enum, with no runtime export.
const INACTIVE_STATES = new Set([5 /* UNLOADING */, 4 /* DISPOSED */, 3 /* FAILED */]);
/** Re-throw one collected failure as itself, or several as one `AggregateError`. */
function throwCollectedFailures(failures, message) {
    if (failures.length === 1)
        throw failures[0];
    if (failures.length > 1)
        throw new AggregateError(failures, message);
}
/** Factory-level ownership: live agent teardowns plus in-flight public create/resume work. */
class FactoryOwnership {
    fiber;
    accepting = true;
    teardown = new AbortController();
    liveAgents = new Set();
    pendingWrappers = new Set();
    constructor(fiber) {
        this.fiber = fiber;
    }
    /** Aborts (reason: `agent loop is not active` error) when factory teardown begins. */
    get signal() {
        return this.teardown.signal;
    }
    isActive() {
        return this.accepting && !INACTIVE_STATES.has(this.fiber.state);
    }
    /** Track one live agent's shared teardown until it has run. */
    track(dispose) {
        this.liveAgents.add(dispose);
        return () => { this.liveAgents.delete(dispose); };
    }
    /** Join one public create/resume continuation; factory dispose awaits its settlement. */
    trackWrapper(job) {
        const settled = job.then(() => undefined, () => undefined);
        this.pendingWrappers.add(settled);
        const forget = () => { this.pendingWrappers.delete(settled); };
        void settled.then(forget, forget);
    }
    async dispose() {
        this.accepting = false;
        this.teardown.abort(new Error('agent loop is not active'));
        const settlements = await Promise.allSettled([
            ...[...this.liveAgents].map(dispose => dispose()),
            ...this.pendingWrappers,
        ]);
        const failures = [];
        for (const result of settlements) {
            if (result.status === 'rejected')
                failures.push(result.reason);
        }
        throwCollectedFailures(failures, 'agent loop disposal failed');
    }
}
/** Preserve the caller's Error or retain a non-Error cancellation reason as its cause. */
function creationAborted(id, reason) {
    if (reason instanceof Error)
        return reason;
    const message = `agent "${id}" creation aborted`;
    return /* plain-error: callers expect an Error for cancellation. */ new Error(message, { cause: reason });
}
/** Await `operation`, or throw the signal's reason as soon as it aborts. */
async function raceAbort(operation, signal, id) {
    if (signal.aborted)
        throw creationAborted(id, signal.reason);
    const aborted = Promise.withResolvers();
    const listener = () => { aborted.reject(creationAborted(id, signal.reason)); };
    signal.addEventListener('abort', listener, { once: true });
    try {
        return await Promise.race([Promise.resolve(operation), aborted.promise]);
    }
    finally {
        signal.removeEventListener('abort', listener);
    }
}
/** Report a failed writer release without replacing the startup error. */
async function closeWriter(ctx, data) {
    try {
        await data.close();
    }
    catch (error) {
        ctx.logger.warn(`Failed to close Session "${data.header.id}" after Agent startup failed: ${String(error)}`);
    }
}
/** Reject an output-token cap that cannot be represented exactly on the request wire. */
function assertAgentOptions(options) {
    if (options.maxTokens !== undefined
        && (!Number.isSafeInteger(options.maxTokens) || options.maxTokens <= 0)) {
        throw new TypeError('agent maxTokens must be a positive safe integer');
    }
}
export { DEFAULT_MAX_PARALLEL_TOOL_CALLS };
export { nativeInputAdmissionCapability, assertNativeRequestMaterialSelectionV1 } from './agent.js';
export { nativeProgrammaticOpeningCapability } from './agent.js';
export { nativeIsolatedInputCapability } from './agent.js';
export { inspectNativeOpeningGenerationV1, inspectNativeOpeningGenerationObservationV1, inspectInheritedOpeningGenerationObservationV1, buildNativeGeneratedOpeningReceiptObservationV1 } from './opening-generation.js';
export { nativeOpeningRecordSha256V1, nativeOpeningInstructionSha256V1, nativeOpeningTextSha256V1, validateNativeOpeningInvocationV1, validateNativeOpeningRequestAttemptV1, validateNativeGeneratedOpeningReceiptV1, validateNativeOpeningClosingAckV1 } from './opening-record-hashes.js';
export { nativeInputCanonical, nativeInputSha256, inspectNativeInboxHistory, inspectNativeClosedInputReceipts } from './input-admission.js';
export { reconstructNativeRequestMaterialV1, reconstructNativeMaterialSelectedCaptureV2, verifyNativeRequestMaterialHistoryV1, verifyNativeSessionRequestMaterialHistoryV1, NativeRequestMaterialFailure, projectNativeMessageTextV2, projectNativeMaterialTextOutputsV1 } from './request-material.js';
export { inspectNativeAuthorGenerationV1, inspectNativeAuthorGenerationTerminalV1 } from './author-generation.js';
const profileConfig = z.object({
    maxParallelToolCalls: z.number().step(1).min(1).default(DEFAULT_MAX_PARALLEL_TOOL_CALLS).volatile(),
    agents: z.any().description('Deprecated and ignored. Create and resume Agents through ctx.agents.'),
});
/** Concrete agent driver service that registers its creation factory on `ctx.agents`. */
export class AgentLoop extends Service {
    static inject = ['agents', 'sessions', 'llm', 'tools', 'systemPrompt', 'sessionProjections', 'sessionData'];
    /** Runtime schema for the parallel-call budget and the deprecated startup configuration. */
    static Config = profileConfig;
    /** Validated configuration owned by the agent-loop service. */
    config;
    ownership;
    /** Plain holder prevents Cordis from re-tracing the factory's dependency context through a caller shadow. */
    runtime;
    factory = {
        start: (ownerCtx, request) => {
            const published = this.startAgent(ownerCtx, request);
            this.ownership.trackWrapper(published);
            return published;
        },
    };
    modelProjectionHandle;
    inboxProjectionHandle;
    constructor(ctx, { agents, maxParallelToolCalls }) {
        super(ctx, 'agentLoop');
        if (agents && (!Array.isArray(agents) || agents.length > 0)) {
            ctx.logger.warn('agent-loop.agents is deprecated and ignored. Create and resume Agents through ctx.agents.');
        }
        this.config = { maxParallelToolCalls };
        this.ownership = new FactoryOwnership(ctx.fiber);
        this.runtime = { ctx, admissionAgents: new WeakSet() };
    }
    async [Service.init]() {
        const ctx = this.runtime.ctx;
        const ownership = this.ownership;
        // Agent projections remain readable until teardown finishes.
        ctx.effect(() => () => ownership.dispose(), 'agentLoop.transactions()');
        this.modelProjectionHandle = await ctx.sessionProjections.register(modelSelectionProjectionDefinition);
        this.inboxProjectionHandle = await ctx.sessionProjections.register(inboxProjectionDefinition);
        ctx.effect(() => ctx.agents.setFactory(this.factory), 'agentLoop.setFactory()');
        ctx.systemPrompt.variable('provider', context => context.modelSelection?.provider ?? context.agent?.options.provider);
        ctx.systemPrompt.variable('model', context => context.modelSelection?.model ?? context.agent?.options.model);
    }
    /** Runtime consumer entry: this factory must still own the exact published
     * Agent in its original registry. Return that Agent, never a service wrapper. */
    getInputAdmissionAgent(agent) {
        const actual = nativeInputAdmissionCapability(agent);
        if (!actual || !this.ownership.isActive() || !(actual instanceof ReactLoopAgent)
            || !this.runtime.admissionAgents.has(actual)
            || this.runtime.ctx.agents.get(actual.id) !== actual)
            return undefined;
        return actual;
    }
    /** Independent opening capability on the same actual factory-owned Agent.
     * A saved invocation/receipt cannot substitute for this live registry seam. */
    getProgrammaticOpeningAgent(agent) {
        const actual = nativeProgrammaticOpeningCapability(agent);
        if (!actual || !this.ownership.isActive() || !(actual instanceof ReactLoopAgent)
            || !this.runtime.admissionAgents.has(actual) || this.runtime.ctx.agents.get(actual.id) !== actual)
            return undefined;
        return actual;
    }
    /**
     * Own initialization and teardown from an acquired Session to a published Agent.
     * Registers factory teardown and caller cancellation before constructing the scope.
     * Failed initialization drains cleanup while retaining stored events and inbox input.
     * @param ownerCtx - caller context that owns the Agent lifecycle.
     * @param options - acquired Session and its data, loop options, start source, setup, and cancellation.
     * @returns the initialized Agent and its shared disposer.
     */
    async initializeAgent(ownerCtx, options) {
        const { session, agentOptions, source, data, setup, signal: callerSignal } = options;
        const id = session.id;
        const loopCtx = this.runtime.ctx;
        // The caller's signal governs creation. Owner disposal and factory
        // shutdown can end the Agent's lifetime both during and after creation.
        const abort = new AbortController();
        const onCallerAbort = () => {
            abort.abort(creationAborted(id, callerSignal?.reason));
        };
        const onFactoryTeardown = () => { abort.abort(this.ownership.signal.reason); };
        callerSignal?.addEventListener('abort', onCallerAbort, { once: true });
        this.ownership.signal.addEventListener('abort', onFactoryTeardown, { once: true });
        let machine;
        let detachSession;
        let detachAgent;
        let disposing;
        let publication;
        let ready = false;
        const machineReady = Promise.withResolvers();
        // Reverse teardown, memoized so every racing owner awaits one quiescence:
        // stop the machine, unwind the scope, drain and close the session's write
        // path, leave the registries, release bookkeeping.
        const teardown = () => (disposing ??= (async () => {
            abort.abort(new Error(this.ownership.isActive()
                ? `agent "${id}" lifecycle disposed`
                : 'agent loop is not active'));
            callerSignal?.removeEventListener('abort', onCallerAbort);
            this.ownership.signal.removeEventListener('abort', onFactoryTeardown);
            // Teardown failures are collected, never swallowed: registry, scope,
            // and ownership cleanup always run to quiescence, then the memoized
            // disposal rejects with what failed so every racing owner observes it.
            const failures = [];
            try {
                // Creation listeners retain the session and scope through their awaits.
                if (publication !== undefined)
                    await publication.promise;
                // Disposal IS a disposed-cause cancel followed by quiescence. New work
                // sent after this point is the sender's bug — the registries are about
                // to drop the agent, so nothing should still hold it.
                /* v8 ignore next -- Cordis effect teardown waits for synchronous setup before observing the machine slot. */
                if (machine === undefined)
                    await machineReady.promise;
                /* v8 ignore next -- setup failure untracks this disposer before resolving without a machine. */
                if (machine !== undefined) {
                    this.runtime.admissionAgents.delete(machine);
                    try {
                        machine.cancel({ kind: 'disposed' }, { keepInbox: !ready });
                    }
                    catch (error) {
                        failures.push(error);
                    }
                    // A failed queue write must not release resources underneath work.
                    await machine.whenIdle();
                }
            }
            catch (error) {
                failures.push(error);
            }
            try {
                await machine?.scope.dispose();
            }
            catch (error) {
                failures.push(error);
            }
            // Close drains events already routed into the handle. The backend's
            // live-event listeners must stay mounted through driver shutdown to
            // receive all closing events. A failed final drain is retained here
            // rather than logged away.
            try {
                await data.close();
            }
            catch (error) {
                failures.push(error);
            }
            try {
                detachAgent?.();
                detachSession?.();
            }
            finally {
                untrack();
            }
            throwCollectedFailures(failures, `agent "${id}" disposal failed`);
        })());
        let unfollowScope;
        let unfollowOwner;
        const dispose = async () => {
            try {
                await teardown();
            }
            finally {
                await Promise.all([unfollowOwner(), unfollowScope?.()]);
            }
        };
        const untrack = this.ownership.track(dispose);
        try {
            assertAgentOptions(agentOptions);
            ownerCtx.fiber.assertActive();
            if (!this.ownership.isActive())
                throw new Error('agent loop is not active');
            if (callerSignal?.aborted)
                throw creationAborted(id, callerSignal.reason);
            const projections = {
                modelSelection: this.modelProjectionHandle.readerFor(session),
                inbox: this.inboxProjectionHandle.readerFor(session),
            };
            unfollowOwner = ownerCtx.effect(function* () {
                const created = machine = new ReactLoopAgent(loopCtx, id, agentOptions, session, projections, abort.signal);
                machineReady.resolve();
                // Adopt the scope on its original fiber so it cannot unload before teardown.
                // A loop already unloading during minting owns the provisional scope itself.
                if (!INACTIVE_STATES.has(loopCtx.fiber.state)) {
                    unfollowScope = loopCtx.effect(function* () {
                        yield created.scope.rawDispose;
                        yield () => teardown();
                    }, `agentLoop.scope(${id})`);
                }
                yield async () => {
                    abort.abort(new Error(`agent "${id}" setup aborted: owner disposed during setup`));
                    try {
                        await teardown();
                    }
                    finally {
                        await unfollowScope?.();
                    }
                };
            }, `agentLoop.lifecycle(${id})`);
        }
        catch (error) {
            machineReady.resolve();
            untrack();
            callerSignal?.removeEventListener('abort', onCallerAbort);
            this.ownership.signal.removeEventListener('abort', onFactoryTeardown);
            await closeWriter(loopCtx, data);
            throw error;
        }
        const assertLive = () => {
            if (!abort.signal.aborted)
                return;
            // Every fused abort source carries an Error reason: onCallerAbort and
            // raceAbort wrap non-Error caller reasons, and the factory/lifecycle
            // owners abort with constructed Errors.
            /* v8 ignore next -- unreachable String() arm, see above */
            throw abort.signal.reason instanceof Error ? abort.signal.reason : new Error(String(abort.signal.reason));
        };
        try {
            /* v8 ignore next -- a synchronous effect exhausts the generator before returning */
            if (machine === undefined)
                throw new Error(`agent "${id}" lifecycle did not construct its driver`);
            const agent = machine;
            assertLive();
            return await agent.runMaintenance(async () => {
                publication = Promise.withResolvers();
                try {
                    assertLive();
                    // Restoration flushed recovery closers before publishing the Session.
                    if (source === 'startup')
                        await data.flush();
                    assertLive();
                    detachSession = agent.ctx.sessions.enter(session);
                    agent.ctx.sessions.announce(session);
                    assertLive();
                    const setupCommit = await raceAbort(setup?.(agent.ctx, agent), abort.signal, id);
                    assertLive();
                    setupCommit?.commit();
                    assertLive();
                    // The mounted backend routes announced live events into the active
                    // write handle by session id; the loop only owns the handle itself.
                    detachAgent = loopCtx.agents.enter(agent);
                    this.runtime.admissionAgents.add(agent);
                    await loopCtx.agents.announce(agent, source, abort.signal);
                    assertLive();
                    // Native claim handlers register during setup or agent/created.
                    // Resolve interrupted input while maintenance still blocks new turns.
                    agent.restoreInterrupted();
                    assertLive();
                    ready = true;
                    callerSignal?.removeEventListener('abort', onCallerAbort);
                    return { agent, dispose };
                }
                catch (error) {
                    // Failed initialization must not release queued input into a new turn.
                    agent.cancel({ kind: 'disposed' }, { keepInbox: true });
                    throw error;
                }
                finally {
                    publication.resolve();
                    publication = undefined;
                }
            });
        }
        catch (error) {
            await dispose().catch((_disposeError) => {
                // Initialization failure remains primary after cleanup reaches quiescence.
            });
            throw error;
        }
    }
    /** Forward caller, owner and factory cancellation until the data service hands over a writer. */
    async acquireSessionData(ownerCtx, request) {
        const { ctx } = this.runtime;
        const { sessionId, signal } = request;
        if (request.kind === 'resume' && ctx.get('sessionPersistence') === undefined) {
            throw new Error('cannot resume: session persistence is not configured (load a dsh-session-persistence backend)');
        }
        const ownerAbort = new AbortController();
        const fused = AbortSignal.any([
            ...signal === undefined ? [] : [signal],
            ownerAbort.signal,
            this.ownership.signal,
        ]);
        let acquiring = true;
        const unfollowOwner = ownerCtx.effect(() => () => {
            if (acquiring) {
                ownerAbort.abort(/* plain-error: owner disposal cancels acquisition. */ new Error(`agent "${sessionId}" setup aborted: owner disposed during setup`));
            }
        }, 'agentLoop.acquire()');
        try {
            fused.throwIfAborted();
            if (request.kind === 'resume')
                return await ctx.sessionData.open(sessionId, { mode: 'write', signal: fused });
            return await ctx.sessionData.create(sessionId, { ...request.meta }, { signal: fused });
        }
        catch (error) {
            if (fused.aborted && error === fused.reason)
                throw creationAborted(sessionId, error);
            throw error;
        }
        finally {
            acquiring = false;
            await unfollowOwner();
        }
    }
    /** Own the writer through Session preparation, then transfer it to the Agent lifecycle. */
    async startAgent(ownerCtx, request) {
        const { ctx } = this.runtime;
        const { signal, setup, agentOptions = {} } = request;
        const resume = request.kind === 'resume';
        let data = request.kind === 'data' ? request.data : await this.acquireSessionData(ownerCtx, request);
        try {
            const env_1 = { stack: [], error: void 0, hasError: false };
            try {
                if (signal?.aborted)
                    throw creationAborted(data.header.id, signal.reason);
                const preparation = __addDisposableResource(env_1, SessionPreparation.create(ctx.sessions.prepare(data, { mode: resume ? 'restore' : 'create' })), false);
                if (resume)
                    await data.flush();
                const owned = data;
                data = undefined; // initializeAgent owns rollback and teardown from here.
                return await this.initializeAgent(ownerCtx, {
                    session: preparation.session,
                    data: owned,
                    agentOptions,
                    setup,
                    signal,
                    source: resume ? 'resume' : 'startup',
                });
            }
            catch (e_1) {
                env_1.error = e_1;
                env_1.hasError = true;
            }
            finally {
                __disposeResources(env_1);
            }
        }
        finally {
            if (data)
                await closeWriter(ctx, data);
        }
    }
}
export default AgentLoop;
