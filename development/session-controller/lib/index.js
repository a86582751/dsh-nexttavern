// Generated from runtime/alpha3/compat/session-controller/src/index.ts; edit the TypeScript source.
var __runInitializers = (this && this.__runInitializers) || function (thisArg, initializers, value) {
    var useValue = arguments.length > 2;
    for (var i = 0; i < initializers.length; i++) {
        value = useValue ? initializers[i].call(thisArg, value) : initializers[i].call(thisArg);
    }
    return useValue ? value : void 0;
};
var __esDecorate = (this && this.__esDecorate) || function (ctor, descriptorIn, decorators, contextIn, initializers, extraInitializers) {
    function accept(f) { if (f !== void 0 && typeof f !== "function") throw new TypeError("Function expected"); return f; }
    var kind = contextIn.kind, key = kind === "getter" ? "get" : kind === "setter" ? "set" : "value";
    var target = !descriptorIn && ctor ? contextIn["static"] ? ctor : ctor.prototype : null;
    var descriptor = descriptorIn || (target ? Object.getOwnPropertyDescriptor(target, contextIn.name) : {});
    var _, done = false;
    for (var i = decorators.length - 1; i >= 0; i--) {
        var context = {};
        for (var p in contextIn) context[p] = p === "access" ? {} : contextIn[p];
        for (var p in contextIn.access) context.access[p] = contextIn.access[p];
        context.addInitializer = function (f) { if (done) throw new TypeError("Cannot add initializers after decoration has completed"); extraInitializers.push(accept(f || null)); };
        var result = (0, decorators[i])(kind === "accessor" ? { get: descriptor.get, set: descriptor.set } : descriptor[key], context);
        if (kind === "accessor") {
            if (result === void 0) continue;
            if (result === null || typeof result !== "object") throw new TypeError("Object expected");
            if (_ = accept(result.get)) descriptor.get = _;
            if (_ = accept(result.set)) descriptor.set = _;
            if (_ = accept(result.init)) initializers.unshift(_);
        }
        else if (_ = accept(result)) {
            if (kind === "field") initializers.unshift(_);
            else descriptor[key] = _;
        }
    }
    if (target) Object.defineProperty(target, contextIn.name, descriptor);
    done = true;
};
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
import { errorChain } from 'dsh-nexttavern-native-llm';
import {} from '@deepseek-ai/dsh-session-query';
import { principalOf, Remote, RemoteError, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol';
import { ApiSessionAgentController, inspectApiSession, } from './agent.js';
import { SessionCommandController } from './commands.js';
import { SessionControlController } from './control.js';
import { HistoryController } from './history/controller.js';
import { StateController } from './state/controller.js';
import { WebController } from './web/controller.js';
import { ApiSessionList } from './list.js';
import { SessionSkillCatalog } from '@deepseek-ai/dsh-api-session-controller';
import { SessionMediaReferences } from './media-references.js';
import { ArchivedSessionGate } from './archived-session-gate.js';
export { ApiSessionNotFound } from './agent.js';
export { SessionSkillCatalog } from '@deepseek-ai/dsh-api-session-controller';
const archivePurgeRefusals = new Set([
    'ARCHIVE_PURGE_NOT_ARCHIVED',
    'ARCHIVE_PURGE_UNAVAILABLE',
    'ARCHIVE_PURGE_EXTERNAL_SOURCE',
    'ARCHIVE_PURGE_BUSY',
]);
// Session Remotes use the same request resource rule as the official controller.
function resolveSessionResource({ args, parameters }) {
    const direct = parameters.find(parameter => parameter.name === 'sessionId' || parameter.wire === 'sessionId');
    if (direct)
        return args[direct.wire];
    for (const parameter of parameters) {
        const request = args[parameter.wire];
        if (!request || typeof request !== 'object')
            continue;
        const { sessionId, address } = request;
        if (sessionId === undefined && address === undefined)
            continue;
        if (sessionId !== undefined && address !== undefined)
            throw Error('Session resource request supplies both sessionId and address');
        if (address)
            return address.kind === 'session' ? address.sessionId : address.childSessionId;
        return sessionId;
    }
    return undefined;
}
/** Host service backing the generated `ctx.remote.session` namespace. */
let SessionController = (() => {
    let _classSuper = TypertRemoteService;
    let _instanceExtraInitializers = [];
    let _list_decorators;
    let _searchStream_decorators;
    let _create_decorators;
    let _selectModel_decorators;
    let _rename_decorators;
    let _migrateLegacySession_decorators;
    let _purgeArchivedConversation_decorators;
    let _fork_decorators;
    let _prompt_decorators;
    let _attachment_decorators;
    let _updateQueue_decorators;
    let _resumeQueue_decorators;
    let _cancel_decorators;
    let _events_decorators;
    let _observeEvent_decorators;
    let _observeProjections_decorators;
    let _state_decorators;
    let _observeState_decorators;
    let _wait_decorators;
    let _follow_decorators;
    let _projections_decorators;
    let _control_decorators;
    return class SessionController extends _classSuper {
        static {
            const _metadata = typeof Symbol === "function" && Symbol.metadata ? Object.create(_classSuper[Symbol.metadata] ?? null) : void 0;
            _list_decorators = [Remote('list')];
            _searchStream_decorators = [Remote({ mode: 'stream' })];
            _create_decorators = [Remote('create')];
            _selectModel_decorators = [Remote('selectModel')];
            _rename_decorators = [Remote('rename')];
            _migrateLegacySession_decorators = [Remote('migrateLegacySession')];
            _purgeArchivedConversation_decorators = [Remote('purgeArchivedConversation')];
            _fork_decorators = [Remote('fork')];
            _prompt_decorators = [Remote('prompt')];
            _attachment_decorators = [Remote('attachment')];
            _updateQueue_decorators = [Remote('updateQueue')];
            _resumeQueue_decorators = [Remote('resumeQueue')];
            _cancel_decorators = [Remote('cancel')];
            _events_decorators = [Remote];
            _observeEvent_decorators = [Remote({ mode: 'stream' })];
            _observeProjections_decorators = [Remote({ mode: 'stream' })];
            _state_decorators = [Remote];
            _observeState_decorators = [Remote({ mode: 'stream' })];
            _wait_decorators = [Remote];
            _follow_decorators = [Remote({ mode: 'stream' })];
            _projections_decorators = [Remote('projections')];
            _control_decorators = [Remote({ mode: 'stream' })];
            __esDecorate(this, null, _list_decorators, { kind: "method", name: "list", static: false, private: false, access: { has: obj => "list" in obj, get: obj => obj.list }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _searchStream_decorators, { kind: "method", name: "searchStream", static: false, private: false, access: { has: obj => "searchStream" in obj, get: obj => obj.searchStream }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _create_decorators, { kind: "method", name: "create", static: false, private: false, access: { has: obj => "create" in obj, get: obj => obj.create }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _selectModel_decorators, { kind: "method", name: "selectModel", static: false, private: false, access: { has: obj => "selectModel" in obj, get: obj => obj.selectModel }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _rename_decorators, { kind: "method", name: "rename", static: false, private: false, access: { has: obj => "rename" in obj, get: obj => obj.rename }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _migrateLegacySession_decorators, { kind: "method", name: "migrateLegacySession", static: false, private: false, access: { has: obj => "migrateLegacySession" in obj, get: obj => obj.migrateLegacySession }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _purgeArchivedConversation_decorators, { kind: "method", name: "purgeArchivedConversation", static: false, private: false, access: { has: obj => "purgeArchivedConversation" in obj, get: obj => obj.purgeArchivedConversation }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _fork_decorators, { kind: "method", name: "fork", static: false, private: false, access: { has: obj => "fork" in obj, get: obj => obj.fork }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _prompt_decorators, { kind: "method", name: "prompt", static: false, private: false, access: { has: obj => "prompt" in obj, get: obj => obj.prompt }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _attachment_decorators, { kind: "method", name: "attachment", static: false, private: false, access: { has: obj => "attachment" in obj, get: obj => obj.attachment }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _updateQueue_decorators, { kind: "method", name: "updateQueue", static: false, private: false, access: { has: obj => "updateQueue" in obj, get: obj => obj.updateQueue }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _resumeQueue_decorators, { kind: "method", name: "resumeQueue", static: false, private: false, access: { has: obj => "resumeQueue" in obj, get: obj => obj.resumeQueue }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _cancel_decorators, { kind: "method", name: "cancel", static: false, private: false, access: { has: obj => "cancel" in obj, get: obj => obj.cancel }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _events_decorators, { kind: "method", name: "events", static: false, private: false, access: { has: obj => "events" in obj, get: obj => obj.events }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _observeEvent_decorators, { kind: "method", name: "observeEvent", static: false, private: false, access: { has: obj => "observeEvent" in obj, get: obj => obj.observeEvent }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _observeProjections_decorators, { kind: "method", name: "observeProjections", static: false, private: false, access: { has: obj => "observeProjections" in obj, get: obj => obj.observeProjections }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _state_decorators, { kind: "method", name: "state", static: false, private: false, access: { has: obj => "state" in obj, get: obj => obj.state }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _observeState_decorators, { kind: "method", name: "observeState", static: false, private: false, access: { has: obj => "observeState" in obj, get: obj => obj.observeState }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _wait_decorators, { kind: "method", name: "wait", static: false, private: false, access: { has: obj => "wait" in obj, get: obj => obj.wait }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _follow_decorators, { kind: "method", name: "follow", static: false, private: false, access: { has: obj => "follow" in obj, get: obj => obj.follow }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _projections_decorators, { kind: "method", name: "projections", static: false, private: false, access: { has: obj => "projections" in obj, get: obj => obj.projections }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _control_decorators, { kind: "method", name: "control", static: false, private: false, access: { has: obj => "control" in obj, get: obj => obj.control }, metadata: _metadata }, null, _instanceExtraInitializers);
            if (_metadata) Object.defineProperty(this, Symbol.metadata, { enumerable: true, configurable: true, writable: true, value: _metadata });
        }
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
        ];
        static Config = z.object({
            nativeOpen: z.never().description('Moved to the workspace-files plugin configuration.'),
            listWorkSliceMs: z.natural().min(1).default(16),
            searchExpandedLimit: z.natural().min(1).max(1_000).default(100),
        });
        historyController = __runInitializers(this, _instanceExtraInitializers);
        stateController;
        webController;
        agents;
        commands;
        controlState;
        listState;
        listWorkSliceMs;
        searchExpandedLimit;
        promotions = new Set();
        /**
         * @param ctx - Host context containing the Session capability assembly.
         */
        constructor(ctx, config) {
            super(ctx, 'sessionController', { namespace: 'session' });
            const resolved = SessionController.Config(config);
            this.listWorkSliceMs = resolved.listWorkSliceMs;
            this.searchExpandedLimit = resolved.searchExpandedLimit;
        }
        async [Service.init]() {
            const ctx = this.ctx;
            ctx.typert.resources.register('session', { resolve: resolveSessionResource });
            this.agents = new ApiSessionAgentController(ctx);
            this.commands = new SessionCommandController(ctx, this.agents, process.cwd());
            ctx.effect(() => () => this.commands.disposeUserSourceOperations(), 'session-controller: user Source owners');
            // Cordis 4.0.3 wraps function-valued service properties on reads. The native
            // resolver disposer compares callback identity, so it must close over the
            // service receiver itself rather than that tracing proxy. Registration has
            // no context-dependent work; this Controller still owns the effect lifetime.
            const fileUploads = Reflect.get(ctx.fileUploads, Symbol.for('cordis.original')) ?? ctx.fileUploads;
            ctx.effect(() => fileUploads.registerAgentResolver(async (sessionId) => {
                const result = await this.agents.resolveAgent(sessionId);
                if ('error' in result)
                    throw result.error;
                return result.agent;
            }), 'session-controller: file-upload Agent resolver');
            this.controlState = new SessionControlController(ctx);
            // Registered before history so reverse-order teardown closes every
            // follower before waiting for already-admitted promotions.
            ctx.effect(() => async () => {
                await Promise.allSettled([...this.promotions]);
            }, 'session-controller.promotions');
            this.historyController = new HistoryController(ctx);
            this.stateController = new StateController(ctx, this.historyController);
            this.webController = new WebController(ctx, this.historyController, (observation) => { this.promote(observation); });
            this.listState = new ApiSessionList(ctx, this.listWorkSliceMs, this.searchExpandedLimit);
            await this.commands.initialize();
            ctx.fiber.assertActive();
            await this.listState.initialize();
            ctx.fiber.assertActive();
            ctx.plugin(SessionMediaReferences);
            ctx.plugin(SessionSkillCatalog);
            // An archived Session, or a subagent descendant of one, runs no model step
            // until it is restored; what it still runs is stopped by the owners that
            // answer the Workspace registry's archive-admission events.
            ctx.plugin(ArchivedSessionGate);
            ctx.on('session/created', (session) => {
                ctx.emit('api-session/added', this.listState.summaryFor(session));
            });
            ctx.on('session/disposed', (session) => {
                ctx.emit('api-session/removed', session.id);
            });
            const publishAgentAvailability = ({ agent }) => {
                if (ctx.sessions.get(agent.id) === agent.session) {
                    ctx.emit('api-session/added', this.listState.summaryFor(agent.session));
                }
            };
            ctx.on('agent/created', publishAgentAvailability);
            ctx.on('agent/disposed', publishAgentAvailability);
            ctx.on('agent/status', ({ agent, status }) => {
                ctx.emit('api-session/status', agent.id, status === 'running');
            });
            ctx.on('agent/error', ({ agent, error }) => {
                ctx.emit('api-session/error', agent.id, errorChain(error));
            });
            ctx.on('session/event', (session, event) => {
                if (event.type !== 'user/message' || event.data.source.kind !== 'user')
                    return;
                ctx.emit('api-session/activity', session.id, event.time);
            });
        }
        promote(observation) {
            const sessionId = observation.header.id;
            const task = (async () => {
                const env_1 = { stack: [], error: void 0, hasError: false };
                try {
                    const ownedObservation = __addDisposableResource(env_1, observation, false);
                    const result = await this.agents.resolveObservedAgent(ownedObservation);
                    if ('error' in result)
                        this.ctx.emit('api-session/error', sessionId, result.error.message);
                }
                catch (e_1) {
                    env_1.error = e_1;
                    env_1.hasError = true;
                }
                finally {
                    __disposeResources(env_1);
                }
            })().catch((error) => {
                this.ctx.logger.error(`session-controller: background activation for "${sessionId}" failed: ${errorChain(error)}`);
            });
            this.promotions.add(task);
            void task.finally(() => { this.promotions.delete(task); });
        }
        /**
         * Resolve or resume one ordinary Session for another Host API domain.
         * @param sessionId - Session identity whose Agent owns the operation.
         * @returns the live Agent or the stable Session-domain failure.
         */
        resolveAgent(sessionId) {
            return this.agents.resolveAgent(sessionId);
        }
        withBorrowedAgent(sessionId, work) {
            return this.agents.withBorrowedAgent(sessionId, work);
        }
        retainBorrowedAgent(sessionId) {
            return this.agents.retainBorrowedAgent(sessionId);
        }
        /**
         * Inspect one attached or persisted Session without activating its Agent.
         * @param sessionId - durable Session identity.
         * @param signal - optional caller cancellation for persistence reads.
         * @returns the current attached state or persisted header and event prefix.
         */
        inspect(sessionId, signal) {
            const attached = this.ctx.sessions.get(sessionId);
            if (attached !== undefined) {
                return Promise.resolve({
                    meta: attached.header,
                    inheritedEventCount: attached.inheritedEventCount,
                    // oxlint-disable-next-line typescript/no-deprecated -- Existing Session history read; migration deferred.
                    events: attached.snapshotEvents(),
                });
            }
            return inspectApiSession(this.ctx, sessionId, signal);
        }
        /**
         * Read all visible Session rows without resuming an Agent.
         * @param _request - reserved empty list request.
         * @param signal - cancellation for persistence reads.
         * @returns visible Session summaries ordered by activity.
         */
        async list(_request, signal) {
            const items = await this.listState.list(signal);
            return { items: items.filter(item => this.ctx.remoteAccess.allows({ kind: 'session', id: item.sessionId })) };
        }
        /**
         * Restrict ranking to the caller's session grants before applying any limit.
         * A grant can be revoked while the index is working, so delivery still
         * checks the current invocation.
         * @param request - search text, archived-Session choice, and follow-up `expanded`, `seen`, and `continuation` options.
         * @param signal - cancellation owned by the Remote stream carrier.
         * @returns authorized `matches` batches followed by one `done` frame.
         */
        async *searchStream(request, signal) {
            const principal = principalOf(this.ctx.invocation);
            const access = principal && this.ctx.remoteAccess.snapshotFor(principal);
            const scope = access && !access.owner
                ? access.grants.flatMap(({ resource, actions }) => resource.kind === 'session' && actions.includes('session/searchStream') ? [resource.id] : [])
                : undefined;
            for await (const frame of this.listState.searchStream(request, signal, scope)) {
                if (frame.type === 'done') {
                    yield frame;
                    return;
                }
                const items = frame.items.filter(item => this.ctx.remoteAccess.allows({ kind: 'session', id: item.sessionId }));
                if (items.length > 0)
                    yield { type: 'matches', items };
            }
        }
        /**
         * Create or idempotently adopt one ordinary Session.
         * @param request - requested identity, location, and Agent preset.
         * @returns the Session identity and resolved preset when configured.
         */
        create(request) {
            return this.commands.create(request);
        }
        /**
         * Select one Session-local model after explicitly resuming the Session; save the default in the background.
         * @param request - Session identity and requested model selection.
         * @returns the normalized selection installed for the Session, without waiting for default persistence.
         */
        selectModel(request) {
            return this.commands.selectModel(request);
        }
        /** Select a model for this Session without changing the default used by other conversations. */
        selectModelForSession(request) {
            return this.commands.selectModel(request, false);
        }
        /**
         * Rename one Session after explicitly resuming it.
         * @param request - Session identity and proposed title.
         * @returns the accepted title and durable event sequence.
         */
        rename(request) {
            return this.commands.rename(request);
        }
        /** Inspect the selected artifact without a resume. Only the owner can publish
         * a verified current generation for the exact revision they accepted. */
        async migrateLegacySession(request, signal) {
            const { sessionId, expectedRevision } = request;
            if (expectedRevision !== undefined && this.ctx.invocation?.peer.principal.kind !== 'owner') {
                throw new RemoteError('remote-access/denied', 'Only the Host owner can migrate a conversation.', {
                    action: 'session/migrateLegacySession', reason: 'no-allow',
                });
            }
            this.agents.assertAvailable(sessionId);
            const storage = this.ctx.get('sessionPersistence');
            if (!storage?.migrateLegacySession) {
                throw new RemoteError('session/migration-failed', 'Session migration is unavailable.', { sessionId, reason: 'unavailable' });
            }
            try {
                return await storage.migrateLegacySession(sessionId, expectedRevision, signal);
            }
            catch (error) {
                signal.throwIfAborted();
                if (error instanceof Error && error.name === 'SessionPersistenceNotFoundError') {
                    throw new RemoteError('session/not-found', 'The conversation was not found.', { sessionId });
                }
                const changed = error instanceof Error && error.name === 'JsonlGenerationSourceChangedError';
                throw new RemoteError('session/migration-failed', 'Session migration did not finish.', changed ? { sessionId, reason: 'source-changed' } : { sessionId }, { cause: error });
            }
        }
        /** Permanently delete the archived conversation selected by its member ID. */
        async purgeArchivedConversation(request) {
            if (this.ctx.invocation?.peer.principal.kind !== 'owner') {
                throw new RemoteError('remote-access/denied', 'Only the Host owner can permanently delete a conversation.', {
                    action: 'session/purgeArchivedConversation',
                    reason: 'no-allow',
                });
            }
            const purge = this.ctx.get('tavernArchivePurge');
            if (!purge)
                throw new RemoteError('session/purge-unavailable', 'Permanent conversation deletion is unavailable.', {});
            try {
                await purge.purge(request.sessionId);
            }
            catch (error) {
                const reason = error instanceof Error && archivePurgeRefusals.has(error.message)
                    ? error.message : undefined;
                throw new RemoteError('session/purge-failed', 'Permanent conversation deletion did not finish.', reason === undefined ? {} : { reason }, { cause: error });
            }
            return { ok: true };
        }
        /** Release this controller's exact Agent before the backend takes the write lease. */
        closeForArchivedPurge(sessionId) {
            return this.agents.closeForArchivedPurge(sessionId);
        }
        /** Cold Sessions never emit session/disposed. The next list is read from
         * the persisted corpus, while this notification removes the current row. */
        publishArchivedPurgeRemoval(sessionId) {
            this.ctx.emit('api-session/removed', sessionId);
        }
        /**
         * Fork one cold-readable exact event prefix into a new Session. An omitted
         * boundary selects the latest completed-turn prefix; an open cut receives
         * synthetic fork closers.
         * @param request - source Session, optional exact inclusive event boundary, and migration preflight choice.
         * @returns the new Session identity.
         */
        fork(request) {
            return this.agents.withForkSource(request.sessionId, () => this.commands.fork(request));
        }
        /** Local product preparation, retaining the ordinary Native event cut. */
        registerOrdinaryForkPreparation(prepare) {
            return this.commands.registerOrdinaryForkPreparation(prepare);
        }
        /** Reserve lineage before native publication; deliberately not a Remote endpoint. */
        forkPrepared(request, beforePublish) {
            if (typeof beforePublish !== 'function')
                throw new TypeError('forkPrepared requires a reservation callback');
            return this.agents.withForkSource(request.sessionId, () => this.commands.fork(request, beforePublish));
        }
        /** Reserve a genuine zero-inherited fork and retain its identity on Host retry. */
        forkBeforeFirstPrepared(request, beforePublish) {
            if (typeof beforePublish !== 'function')
                throw new TypeError('forkBeforeFirstPrepared requires a reservation callback');
            return this.agents.withForkSource(request.sessionId, () => this.commands.forkBeforeFirstPrepared(request, beforePublish));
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
        forkSession(sessionId, plan) {
            return this.agents.withForkSource(sessionId, () => this.commands.forkSession(sessionId, plan));
        }
        /**
         * Admit one prompt after explicitly resuming its Session.
         * @param request - Session identity, prompt content, source metadata, and delivery mode.
         * @param signal - caller cancellation before prompt admission begins.
         * @returns acknowledgement that the Agent accepted the prompt.
         */
        prompt(request, signal) {
            signal.throwIfAborted();
            return this.commands.prompt(request, signal);
        }
        /** Register the actual Agent's Source owner. Its binder retains the disposer. */
        registerUserSourceOperation(agent, operation) {
            return this.commands.registerUserSourceOperation(agent, operation);
        }
        /** Local author capability; remote callers cannot nominate a publisher. */
        appendAuthorUserInput(agent, input, signal) {
            return this.commands.appendAuthorUserInput(agent, input, signal);
        }
        /**
         * Read one image proven reachable from the addressed Session log.
         * @param request - Session and attachment identities used for authorization.
         * @returns the durable attachment reference and base64-encoded bytes.
         */
        attachment(request) {
            return this.commands.attachment(request);
        }
        /**
         * Mutate one still-pending queue occurrence, resuming a cold Agent first.
         * @param request - Session, queue item, and requested mutation.
         * @returns acknowledgement that the queue mutation was applied.
         */
        updateQueue(request, signal) {
            return this.commands.updateQueue(request, signal);
        }
        /**
         * Wake an idle Agent to consume its already-pending inbox in original order, resuming a cold Agent first.
         * @param request - target Session.
         * @returns acknowledgement that queue resumption was admitted.
         */
        resumeQueue(request) {
            return this.commands.resumeQueue(request);
        }
        /**
         * Cancel one active Agent turn without dropping its pending inbox.
         * @param request - Session whose active Agent turn is cancelled.
         * @returns acknowledgement that cancellation was requested.
         */
        cancel(request) {
            return this.commands.cancel(request);
        }
        /**
         * Read one cold-safe, message-aligned Session history page.
         * @param request - durable address, optional fixed cut, backward cursor, and page budget.
         * @param signal - cancellation for persistence reads.
         * @returns one chronological page with its inclusive cursor.
         */
        events(request, signal) {
            return this.historyController.events(request, signal);
        }
        /**
         * Subscribe to Session events without reading a snapshot.
         * @param request - Session address.
         * @param signal - subscription cancellation.
         * @returns readiness and subsequent events, without a snapshot.
         */
        observeEvent(request, signal) {
            return this.historyController.observeEvent(request, signal);
        }
        /**
         * Subscribe to Session projection changes.
         * @param request - target Session.
         * @param signal - subscription cancellation.
         * @returns readiness followed by one projection change frame per driven event.
         */
        observeProjections(request, signal) {
            return this.historyController.observeProjections(request, signal);
        }
        /**
         * Read passive Session state.
         * @param request - target Session.
         * @param signal - read cancellation.
         * @returns current passive state.
         */
        state(request, signal) {
            return this.stateController.state(request, signal);
        }
        /**
         * Subscribe to complete Session state replacements.
         * @param request - target Session.
         * @param signal - subscription cancellation.
         * @returns complete passive state replacements.
         */
        observeState(request, signal) {
            return this.stateController.observeState(request, signal);
        }
        /**
         * Wait for Session quiescence or pending input with bounded assistant output.
         * @param request - Session, wait bounds and output window.
         * @param signal - caller cancellation.
         * @returns stopping state and bounded assistant output.
         */
        wait(request, signal) {
            return this.stateController.wait(request, signal);
        }
        /**
         * Follow one Session log from its opening or resume cursor.
         * @param request - durable address and last committed sequence already held by the caller.
         * @param signal - cancellation owned by the Remote stream carrier.
         * @returns a complete opening snapshot followed by gap-free durable event
         *   frames and optional cursorless assistant-stream frames.
         */
        follow(request, signal) {
            return this.webController.follow(request, signal);
        }
        /**
         * Read exact projections, returning cached hints only when migration is required.
         * @param request - Session whose current values are required.
         * @param signal - cancellation for the Session read.
         * @returns a sequenced baseline, cached hints when migration is deferred, or null when absent.
         */
        projections(request, signal) {
            return this.historyController.projections(request, signal);
        }
        /**
         * Stream a complete live-control baseline followed by replacement frames.
         * @param signal - cancellation owned by the Remote stream carrier.
         * @returns one complete baseline followed by live replacement frames.
         */
        async *control(signal) {
            for await (const frame of this.controlState.control(signal)) {
                if (frame.type === 'baseline') {
                    const projections = Object.fromEntries(Object.entries(frame.value.projections)
                        .filter(([id]) => this.ctx.remoteAccess.allows({ kind: 'session', id: id })));
                    yield { type: 'baseline', value: { ...frame.value, projections } };
                }
                else if (this.ctx.remoteAccess.allows({ kind: 'session', id: frame.sessionId })) {
                    yield frame;
                }
            }
        }
    };
})();
export { SessionController };
export default SessionController;
