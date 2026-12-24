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
/** Await `operation`, or throw the signal's reason as soon as it aborts. */
async function raceAbort(operation, signal, id) {
    const toAbortError = () => signal.reason instanceof Error
        ? signal.reason
        : new Error(`agent "${id}" creation aborted`, { cause: signal.reason });
    if (signal.aborted)
        throw toAbortError();
    const aborted = Promise.withResolvers();
    const listener = () => { aborted.reject(toAbortError()); };
    signal.addEventListener('abort', listener, { once: true });
    try {
        return await Promise.race([Promise.resolve(operation), aborted.promise]);
    }
    finally {
        signal.removeEventListener('abort', listener);
    }
}
/** Start an abortable operation and release a value that arrives after cancellation. */
async function raceAbortCall(operation, signal, id, releaseAbandoned) {
    if (signal.aborted) {
        throw signal.reason instanceof Error
            ? signal.reason
            : new Error(`agent "${id}" creation aborted`, { cause: signal.reason });
    }
    const pending = Promise.resolve().then(operation);
    try {
        return await raceAbort(pending, signal, id);
    }
    catch (error) {
        // oxlint-disable-next-line typescript/no-unnecessary-condition -- the signal can abort while the operation is awaited.
        if (signal.aborted && releaseAbandoned !== undefined) {
            void pending.then(releaseAbandoned, () => undefined);
        }
        throw error;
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
    /** Plain factory registered on `ctx.agents`; delegates to the loop's private creation paths. */
    factory = {
        createAgent: (ownerCtx, options) => this.createAgent(ownerCtx, options),
        resume: (ownerCtx, options) => this.resume(ownerCtx, options),
        createFromData: (ownerCtx, data, options) => this.createFromData(ownerCtx, data, options),
    };
    modelProjection;
    inboxProjection;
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
        this.modelProjection = await ctx.sessionProjections.register(modelSelectionProjectionDefinition);
        this.inboxProjection = await ctx.sessionProjections.register(inboxProjectionDefinition);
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
            abort.abort(callerSignal?.reason instanceof Error
                ? callerSignal.reason
                : new Error(`agent "${id}" creation aborted`, { cause: callerSignal?.reason }));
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
            // Factory dispatch and resume's load barrier already require a live owner.
            /* v8 ignore next -- unreachable backstop for factory ownership */
            if (!this.ownership.isActive())
                throw new Error('agent loop is not active');
            if (callerSignal?.aborted) {
                throw callerSignal.reason instanceof Error
                    ? callerSignal.reason
                    : new Error(`agent "${id}" creation aborted`, { cause: callerSignal.reason });
            }
            const projections = {
                modelSelection: this.modelProjection.readerFor(session),
                inbox: this.inboxProjection.readerFor(session),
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
            await data.close().catch((_closeError) => {
                // Initialization failure remains primary when releasing the acquired handle fails.
            });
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
    async create(id, options = {}, meta = {}) {
        return (await this.ctx.agents.create({ sessionId: id, agentOptions: options, meta })).agent;
    }
    /**
     * Create an owned agent on a caller-supplied session id.
     * @param ownerCtx - caller context that structurally owns the lifecycle.
     * @param options - identities, optional live parent, session seed/metadata, loop options, setup, and cancellation.
     * @returns the published handle.
     */
    async createAgent(ownerCtx, options) {
        const sessionId = options.sessionId;
        const meta = options.meta === undefined ? undefined : { ...options.meta };
        const published = (async () => {
            const env_1 = { stack: [], error: void 0, hasError: false };
            try {
                // raceAbortCall closes data that finishes creating after cancellation.
                const data = options.signal === undefined
                    ? await this.runtime.ctx.sessionData.create(sessionId, meta, options)
                    : await raceAbortCall(() => this.runtime.ctx.sessionData.create(sessionId, meta, options), options.signal, sessionId, (abandoned) => { void abandoned.close().catch(() => { }); });
                let session;
                /* jscpd:ignore-start -- Each creation entry closes the data it acquired and hands it to initializeAgent inline. */
                try {
                    session = this.runtime.ctx.sessions.prepare(data, { mode: 'create' });
                }
                catch (error) {
                    await data.close().catch(() => { });
                    throw error;
                }
                const preparation = __addDisposableResource(env_1, SessionPreparation.create(session)
                /* jscpd:ignore-end */
                , false);
                /* jscpd:ignore-end */
                return await this.initializeAgent(ownerCtx, {
                    session: preparation.session,
                    data,
                    agentOptions: options.agentOptions ?? {},
                    setup: options.setup,
                    signal: options.signal,
                    source: 'startup',
                });
            }
            catch (e_1) {
                env_1.error = e_1;
                env_1.hasError = true;
            }
            finally {
                __disposeResources(env_1);
            }
        })();
        this.ownership.trackWrapper(published);
        return published;
    }
    /**
     * Create an owned agent on writable data handed over by the caller.
     * @param ownerCtx - caller context that structurally owns the lifecycle.
     * @param data - writable data that no Session was constructed from; closed on failure and at teardown.
     * @param options - mode, loop options, setup, and cancellation.
     * @returns the published handle.
     */
    async createFromData(ownerCtx, data, options) {
        const published = (async () => {
            const env_2 = { stack: [], error: void 0, hasError: false };
            try {
                let session;
                /* jscpd:ignore-start -- Each creation entry closes the data it acquired and hands it to initializeAgent inline. */
                try {
                    session = this.runtime.ctx.sessions.prepare(data, { mode: options.mode });
                    // A cancelled handover stores no resume marker; initializeAgent reports the cancellation.
                    if (options.mode === 'restore' && options.signal?.aborted !== true)
                        await data.flush();
                }
                catch (error) {
                    await data.close().catch(() => { });
                    throw error;
                }
                const preparation = __addDisposableResource(env_2, SessionPreparation.create(session), false);
                return await this.initializeAgent(ownerCtx, {
                    session: preparation.session,
                    data,
                    agentOptions: options.agentOptions ?? {},
                    setup: options.setup,
                    signal: options.signal,
                    source: options.mode === 'create' ? 'startup' : 'resume',
                });
            }
            catch (e_2) {
                env_2.error = e_2;
                env_2.hasError = true;
            }
            finally {
                __disposeResources(env_2);
            }
        })();
        this.ownership.trackWrapper(published);
        return published;
    }
    /**
     * Resume an owned agent from the configured persistence service.
     * @param ownerCtx - caller context that owns load, setup, and the live lifecycle.
     * @param options - persisted identity, optional live parent, loop options, setup, and cancellation.
     * @returns the published handle.
     */
    async resume(ownerCtx, options) {
        const persistence = this.runtime.ctx.get('sessionPersistence');
        if (persistence === undefined) {
            throw new Error('cannot resume: session persistence is not configured (load a dsh-session-persistence backend)');
        }
        return this.resumeWith(ownerCtx, options);
    }
    /** Resume through the SessionData service after the caller has found a mounted persistence backend. */
    resumeWith(ownerCtx, options) {
        const id = options.resumeSessionId;
        const published = (async () => {
            // The open and read may outlive their owner: race them against caller
            // cancellation, owner-fiber unload, and factory teardown so a
            // never-settling backend cannot pin the identity.
            const ownerAbort = new AbortController();
            const unfollowOwner = ownerCtx.effect(() => () => {
                ownerAbort.abort(new Error(`agent "${id}" setup aborted: owner disposed during setup`));
            }, `agentLoop.resume-load(${id})`);
            const fused = AbortSignal.any([
                ...options.signal === undefined ? [] : [options.signal],
                ownerAbort.signal,
                this.ownership.signal,
            ]);
            let data;
            let preparation;
            try {
                try {
                    // Taking write ownership FIRST excludes a concurrent resume of the
                    // same id (in this process, a live agent's handle holds the claim).
                    data = await raceAbortCall(() => this.runtime.ctx.sessionData.open(id, { mode: 'write', signal: fused }), fused, id, (abandoned) => { void abandoned.close(); });
                    // Reading the stored log, closing an interrupted final turn, and
                    // storing the closers happen in SessionDataService.open (persisted
                    // implementation: @deepseek-ai/dsh-session-data-persisted).
                    preparation = SessionPreparation.create(this.runtime.ctx.sessions.prepare(data, { mode: 'restore' }));
                    await data.flush();
                }
                finally {
                    await unfollowOwner();
                }
                ownerCtx.fiber.assertActive();
                if (!this.ownership.isActive())
                    throw new Error('agent loop is not active');
                const owned = data;
                data = undefined; // initializeAgent owns the data through rollback and teardown.
                return await this.initializeAgent(ownerCtx, {
                    session: preparation.session,
                    data: owned,
                    agentOptions: options.agentOptions ?? {},
                    setup: options.setup,
                    signal: options.signal,
                    source: 'resume',
                });
            }
            finally {
                preparation?.[Symbol.dispose]();
                await data?.close().catch(() => { });
            }
        })();
        this.ownership.trackWrapper(published);
        return published;
    }
}
export default AgentLoop;
