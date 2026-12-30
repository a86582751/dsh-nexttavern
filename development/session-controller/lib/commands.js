// Generated from runtime/alpha3/compat/session-controller/src/commands.ts; edit the TypeScript source.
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
/** Session commands whose activation policy is explicit at each Remote method. */
import { modelAvailable } from './catalog.js';
import { continuationProjectionDefinition } from './continuation.js';
import { CardPngIntakeError, prepareCardPngIntake } from './card-png-intake.js';
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { brandString } from '@deepseek-ai/dsh-brand';
import { AttachmentError } from '@deepseek-ai/dsh-attachment';
import { ReasoningEffortId, assistantStreamChunks, createUserMessage, freezeMessage, MessageId, } from 'dsh-nexttavern-native-llm';
import { SessionLogOffset, SessionSeq } from 'dsh-nexttavern-native-session';
import { readNativeAuthorPublicationV1 } from 'dsh-nexttavern-native-session/types';
import { SessionQueryError } from '@deepseek-ai/dsh-session-query';
import { SessionTitleInvalidError } from '@deepseek-ai/dsh-session-title';
import { canonicalClientTimeZone } from '@deepseek-ai/dsh-util-time';
import { assertNever, snapshotJsonValue } from '@deepseek-ai/dsh-util-values';
import { RemoteError, principalOf, remoteErrorOf } from '@deepseek-ai/dsh-typert-protocol';
import { ApiSessionAgentController, ApiSessionCwdConflict, ApiSessionNotFound, ApiSessionPresetConflict, ApiSessionSubagentOwnership, apiSessionSubagentOwnershipError, sessionWriteRefusal, hasApiSessionSubagentOwner, inspectApiSession, } from './agent.js';
import { forkUnavailableMessage, resolveForkBoundary } from './fork-cut.js';
function hasPromptContent(content) {
    return content.some(part => part.type !== 'text' || part.text.trim().length > 0);
}
/** Implements Session business commands delegated by the Session Controller Remote service. */
export class SessionCommandController {
    ctx;
    agents;
    defaultCwd;
    continuation;
    lifetime = new AbortController();
    async initialize() {
        this.continuation = await this.ctx.sessionProjections.register(continuationProjectionDefinition);
    }
    userSourceOperations = new Map();
    ordinaryForkPreparation;
    /** The product owner freezes its private Domain before Native publishes
     * an ordinary child. Its registration does not change the requested cut. */
    registerOrdinaryForkPreparation(prepare) {
        if (this.ordinaryForkPreparation)
            throw Error('ORDINARY_FORK_OWNER_ALREADY_REGISTERED');
        this.ordinaryForkPreparation = prepare;
        return () => {
            if (this.ordinaryForkPreparation === prepare)
                this.ordinaryForkPreparation = undefined;
        };
    }
    registerUserSourceOperation(agent, operation) {
        if (this.ctx.agents.get(agent.id) !== agent || this.userSourceOperations.has(agent))
            throw Error('USER_SOURCE_OWNER_UNAVAILABLE');
        const registration = { operation, abort: new AbortController() };
        this.userSourceOperations.set(agent, registration);
        return () => {
            if (this.userSourceOperations.get(agent) !== registration)
                return;
            this.userSourceOperations.delete(agent);
            registration.abort.abort(Error('USER_SOURCE_OWNER_DISPOSED'));
        };
    }
    disposeUserSourceOperations() {
        for (const registration of this.userSourceOperations.values())
            registration.abort.abort(Error('USER_SOURCE_OWNER_DISPOSED'));
        this.userSourceOperations.clear();
    }
    async admitUserSource(agent, content, source, isEdit, signal, publish, alreadyAccepted) {
        signal?.throwIfAborted();
        const registration = this.userSourceOperations.get(agent);
        if (!registration) {
            await publish({ content });
            return;
        }
        const currentSignal = signal ? AbortSignal.any([signal, registration.abort.signal]) : registration.abort.signal;
        let active = true, published = false, invoked = false, publication;
        try {
            await registration.operation.admit({ content, source, isEdit, signal: currentSignal, ...alreadyAccepted ? { alreadyAccepted } : {} }, result => {
                currentSignal.throwIfAborted();
                if (!active || invoked || this.userSourceOperations.get(agent) !== registration || this.ctx.agents.get(agent.id) !== agent) {
                    throw Error('USER_SOURCE_OWNER_CHANGED');
                }
                invoked = true;
                const pending = publish(result);
                if (pending) {
                    publication = Promise.resolve(pending).then(() => { published = true; });
                    return publication;
                }
                published = true;
            });
            await publication;
        }
        catch (error) {
            // A completed synchronous publication cannot be undone by a later
            // owner cleanup failure. Its durable message remains the accepted result.
            if (!published)
                throw error;
        }
        finally {
            active = false;
        }
        if (!published)
            throw Error('USER_SOURCE_PUBLICATION_MISSING');
    }
    /** Local author publication uses the same Source admission as prompt/edit,
     * but appends a canonical user without entering or waking the inbox. */
    async appendAuthorUserInput(agent, input, signal) {
        const native = this.ctx.get('agentLoop')?.getInputAdmissionAgent(agent);
        const registration = this.userSourceOperations.get(agent);
        if (!native || this.ctx.agents.get(agent.id) !== agent || !registration)
            return { kind: 'blocked', code: 'USER_SOURCE_OWNER_UNAVAILABLE' };
        const content = [{ type: 'text', text: input.text }], id = MessageId(`author-user:${input.operationId}`);
        const messageData = input.messageData === undefined ? undefined : snapshotJsonValue(input.messageData);
        if (input.messageData !== undefined && !messageData)
            return { kind: 'blocked', code: 'PUBLISHED_INPUT_MESSAGE_DATA_INVALID' };
        let accepted, result;
        const assertCurrent = () => {
            signal?.throwIfAborted();
            registration.abort.signal.throwIfAborted();
            input.assertCurrent();
            if (this.ctx.agents.get(agent.id) !== agent || this.userSourceOperations.get(agent) !== registration)
                throw Error('USER_SOURCE_OWNER_CHANGED');
        };
        const alreadyAccepted = () => {
            assertCurrent();
            const previous = native.readPublishedUserInput(input.operationId);
            if (!previous)
                return false;
            const message = previous[0], raw = message?.sourceMaterial?.rawSource ?? message?.content;
            if (previous.length !== 1 || !message || message.id !== id || raw?.length !== 1 || raw[0]?.type !== 'text' || raw[0].text !== input.text)
                throw Error('PUBLISHED_INPUT_OPERATION_CONFLICT');
            if (!isDeepStrictEqual(readNativeAuthorPublicationV1(message.source)?.messageData, messageData))
                throw Error('PUBLISHED_INPUT_OPERATION_CONFLICT');
            accepted = message;
            return true;
        };
        assertCurrent();
        await this.admitUserSource(agent, content, { kind: 'user' }, false, signal, async (prepared) => {
            assertCurrent();
            const message = accepted ? { ...accepted, source: { kind: 'user' } } :
                { id, role: 'user', source: { kind: 'user' }, content: prepared.content, ...prepared.material ? { sourceMaterial: prepared.material } : {} };
            result = await native.appendPublishedUserInput({ operationId: input.operationId, producer: input.producer, origin: input.origin,
                messages: [message], ...messageData ? { messageData } : {}, assertCurrent });
        }, alreadyAccepted);
        return result;
    }
    /**
     * @param ctx - Host context carrying Agent, model, attachment, title, and Workspace services.
     * @param agents - sole owner of create, resume, and Session-local model selection.
     * @param defaultCwd - project directory used when create names neither a Workspace nor a cwd.
     */
    constructor(ctx, agents, defaultCwd) {
        this.ctx = ctx;
        this.agents = agents;
        this.defaultCwd = defaultCwd;
        ctx.effect(() => () => { this.lifetime.abort(); }, 'sessionController.fork');
    }
    /**
     * Create or idempotently adopt one ordinary Session.
     * @param request - requested identity, location, and Agent preset.
     * @returns the Session identity and resolved preset when configured.
     */
    async create(request) {
        if (request.workspaceId !== undefined && request.cwd !== undefined) {
            throw new RemoteError('gateway/bad-request', 'session.create accepts workspaceId or cwd, not both', {});
        }
        let sessionId = request.sessionId ?? brandString(`session-${randomUUID()}`);
        let workspace;
        if (request.workspaceId !== undefined) {
            workspace = this.ctx.workspaceRegistry.get(request.workspaceId);
            if (workspace === undefined) {
                throw new RemoteError('workspace/not-found', `workspace "${request.workspaceId}" not found`, {
                    workspaceId: request.workspaceId,
                });
            }
        }
        let cwd = request.cwd ?? this.defaultCwd;
        if (workspace !== undefined)
            cwd = this.ctx.workspaceRegistry.environments.mainDirectory(workspace.defaultEnvironmentId);
        let adopted;
        try {
            if (workspace && request.sessionId !== undefined) {
                const candidate = request.sessionId;
                const blank = await this.agents.reuseWorkspaceBlank(candidate, cwd, request.agentPreset, () => workspace.sessionIds.includes(candidate) && !this.ctx.workspaceRegistry.archivedSessionIds.includes(candidate));
                if (!blank)
                    sessionId = brandString(`session-${randomUUID()}`);
                adopted = blank ?? await this.agents.ensureSession(sessionId, cwd, false, request.agentPreset);
            }
            else {
                adopted = await this.agents.ensureSession(sessionId, cwd, request.sessionId !== undefined, request.agentPreset);
            }
        }
        catch (error) {
            this.rejectCreation(sessionId, error);
        }
        if (workspace !== undefined) {
            try {
                await workspace.attachSession(sessionId);
            }
            catch (error) {
                throw new RemoteError('session/workspace-attach-failed', `session "${sessionId}" was created but could not attach to workspace "${workspace.id}": ${String(error)}`, { sessionId, workspaceId: workspace.id });
            }
        }
        const agentPreset = this.agents.presetForSession(adopted.session);
        return { sessionId, ...(agentPreset === undefined ? {} : { agentPreset }) };
    }
    /**
     * Validate and install one Session-local model selection; save the default in the background.
     * @param request - Session identity and requested model selection.
     * @returns the normalized selection installed for the Session, without waiting for default persistence.
     */
    async selectModel(request, saveDefault = true) {
        const agent = await this.resolveAgent(request.sessionId);
        return this.agents.serializeImageAdmission(agent, async () => {
            try {
                await this.requireModel(request);
                const resolved = await this.ctx.llm.resolveCallConfig({
                    provider: request.provider,
                    model: request.model,
                    ...(request.reasoningEffort === undefined
                        ? {}
                        : { reasoningEffort: ReasoningEffortId(request.reasoningEffort) }),
                });
                // A branch inherits the player's selection, not the adapter's resolved
                // default. Omission lets each subsequent request apply its own preset.
                const effort = saveDefault || request.reasoningEffort !== undefined ? resolved.reasoningEffort : undefined;
                const selected = {
                    provider: resolved.provider,
                    model: resolved.model,
                    ...(effort === undefined ? {} : { reasoningEffort: effort }),
                };
                this.agents.selectForNextRequest(agent, selected);
                if (saveDefault)
                    void this.ctx.agentDefaultModel.saveSelection(selected).catch((error) => {
                        this.ctx.logger.warn(`session-controller: model selection changed for the Session but the default was not saved: ${String(error)}`);
                    });
                return { selected: { ...selected } };
            }
            catch (error) {
                if (remoteErrorOf(error) !== undefined)
                    throw error;
                throw new RemoteError('session/model-unavailable', error instanceof Error ? error.message : String(error), { provider: request.provider, model: request.model });
            }
        });
    }
    /**
     * Normalize and append a user-owned Session title.
     * @param request - Session identity and proposed title.
     * @returns the accepted title and durable event sequence.
     */
    async rename(request) {
        const agent = await this.resolveAgent(request.sessionId);
        const titles = this.ctx.get('sessionTitle');
        if (titles === undefined) {
            throw new RemoteError('gateway/internal', 'renaming is unavailable: this deployment mounts no session-title service', {});
        }
        try {
            const accepted = titles.rename(agent.session, request.title);
            return { title: accepted.title, seq: accepted.eventSeq };
        }
        catch (error) {
            if (error instanceof SessionTitleInvalidError) {
                throw new RemoteError('session/title-invalid', error.message, { sessionId: request.sessionId });
            }
            throw new RemoteError('gateway/internal', `failed to rename session "${request.sessionId}": ${String(error)}`, {});
        }
    }
    /**
     * Create a new ordinary Session from an exact event prefix. An explicit
     * `atSeq` is the inclusive cut; an omitted value selects the latest
     * completed-turn prefix. The cut is a stored event: the interrupted-turn
     * closers a cold read appends in memory are neither selected nor inherited.
     * An open cut receives synthetic fork closers. Keep the parent for worldline navigation.
     * @param request - source Session and optional exact event boundary.
     * @returns the new Session identity.
     */
    async fork(request, beforePublish) {
        let cut;
        try {
            cut = request.atSeq === undefined ? { kind: 'latest-completed-turn' } : { kind: 'exact', seq: SessionSeq(request.atSeq) };
        }
        catch {
            throw new RemoteError('gateway/bad-request', 'atSeq must be a non-negative safe integer', {});
        }
        if (request.allowMigration === false && this.ctx.sessions.get(request.sessionId) === undefined) {
            const stored = await this.ctx.get('sessionPersistence')?.stat(request.sessionId);
            if (stored?.formatStatus === 'migration-required' && this.ctx.sessions.get(request.sessionId) === undefined) {
                throw new RemoteError('session/migration-required', 'Open the source Session to complete migration before forking', { sessionId: request.sessionId });
            }
        }
        return this.forkSession(request.sessionId, () => ({ cut }), beforePublish);
    }
    /**
     * Fork one Session into a live child: observe the source without resuming
     * it, let `plan` inspect it and choose the cut, resolve that cut over the
     * source's stored events, store the child through `ReadonlySessionData.fork`,
     * publish its Agent composed from the source's Agent preset, and attach it to
     * the Workspace the source belongs to. The source is never changed.
     * @param sessionId - source Session.
     * @param plan - inspects the observed source and returns the cut, child header fields, and setup hooks.
     * @returns the new Session identity.
     * @throws {RemoteError} `session/not-found`; whatever `plan` throws; `session/fork-unavailable` when no stored
     *   event satisfies the cut; the `agent-preset/*` refusal of the source's Agent preset, before any child is
     *   stored; `gateway/internal` when the source cannot be read, its Workspace cannot be resolved, or the child
     *   cannot be stored or published, in which case a stored child stays a complete stored Session; or
     *   `session/workspace-attach-failed`, carrying the child id, once the child is published.
     */
    async forkSession(sessionId, plan, beforePublish) {
        const env_1 = { stack: [], error: void 0, hasError: false };
        try {
            const source = __addDisposableResource(env_1, await this.observeForkSource(sessionId), false);
            const chosen = await plan(source);
            let stored;
            try {
                // A cold observation also holds the closers its read appended in memory; only stored events are fork points.
                stored = await source.data.readEvents(SessionLogOffset(0), source.persistedEventCount ?? SessionLogOffset(source.cursor + 1));
            }
            catch (error) {
                throw new RemoteError('gateway/internal', `fork source unavailable for session "${sessionId}": ${String(error)}`, {});
            }
            const boundary = resolveForkBoundary(stored, chosen.cut);
            if (boundary === undefined) {
                throw new RemoteError('session/fork-unavailable', forkUnavailableMessage(sessionId, stored, chosen.cut), { sessionId });
            }
            let cut = SessionLogOffset(boundary + 1);
            // Roleplay's prepared fork includes late edit/ownership metadata before
            // the next turn. Ordinary Remote fork retains the official boundary.
            if (beforePublish && stored[boundary]?.type === 'turn/end') {
                while (cut < stored.length && stored[cut]?.type !== 'turn/start')
                    cut = SessionLogOffset(cut + 1);
            }
            let workspace;
            try {
                workspace = await this.forkWorkspace(source.header);
            }
            catch (error) {
                throw new RemoteError('gateway/internal', `failed to resolve fork workspace for session "${sessionId}": ${String(error)}`, {});
            }
            const childId = brandString(`session-${randomUUID()}`);
            const composition = await this.agents.composeAgent(this.agents.presetForObservation(source));
            // Rejection leaves no child allocation. The caller owns reconciliation if
            // later creation or workspace attachment fails after durable reservation.
            const reservation = { sourceSessionId: source.header.id, childSessionId: childId, seedLength: cut };
            let afterCreate = undefined;
            if (beforePublish)
                await beforePublish(reservation);
            else
                afterCreate = await this.ordinaryForkPreparation?.(reservation);
            return this.publishFork(source, cut, childId, composition, workspace, afterCreate, chosen);
        }
        catch (e_1) {
            env_1.error = e_1;
            env_1.hasError = true;
        }
        finally {
            __disposeResources(env_1);
        }
    }
    /** Empty-prefix forks retain real lineage while owning every child event. */
    async forkBeforeFirstPrepared(request, beforePublish) {
        const env_2 = { stack: [], error: void 0, hasError: false };
        try {
            const source = __addDisposableResource(env_2, await this.observeForkSource(request.sessionId), false);
            const resume = request.resume;
            if (resume && (resume.sourceSessionId !== source.header.id || resume.seedLength !== 0)) {
                throw new RemoteError('session/fork-unavailable', 'reserved fork does not match its source', { sessionId: request.sessionId });
            }
            let workspace;
            if (resume) {
                workspace = resume.workspaceId === null ? undefined : this.ctx.workspaceRegistry.list().find(item => item.id === resume.workspaceId);
                if (resume.workspaceId !== null && !workspace) {
                    throw new RemoteError('session/fork-unavailable', `reserved workspace "${resume.workspaceId}" is unavailable`, { sessionId: request.sessionId });
                }
            }
            else
                workspace = await this.forkWorkspace(source.header);
            const existing = __addDisposableResource(env_2, resume ? await this.observeReservedFork(resume.childSessionId) : undefined, false);
            if (existing && (existing.header.parentSession !== source.header.id || !existing.header.isSeeded
                || existing.inheritedEventCount !== 0)) {
                throw new RemoteError('session/fork-unavailable', `reserved child "${existing.header.id}" has different lineage`, { sessionId: request.sessionId });
            }
            // An existing child keeps its own mounted preset. Only a genuinely absent
            // reserved identity may create from the source's current preset.
            const composition = existing ? undefined : await this.agents.composeAgent(this.agents.presetForObservation(source)), childId = resume?.childSessionId ?? brandString(`session-${randomUUID()}`);
            await beforePublish({ sourceSessionId: source.header.id, childSessionId: childId, seedLength: 0,
                workspaceId: workspace?.id ?? null });
            if (existing) {
                const resolved = await this.agents.resolveObservedAgent(existing);
                if ('error' in resolved)
                    throw resolved.error;
                await this.attachForkWorkspace(workspace, childId);
                return { sessionId: childId };
            }
            return this.publishFork(source, SessionLogOffset(0), childId, composition, workspace);
        }
        catch (e_2) {
            env_2.error = e_2;
            env_2.hasError = true;
        }
        finally {
            __disposeResources(env_2);
        }
    }
    async observeForkSource(sessionId) {
        try {
            return await this.ctx.sessionQuery.observeSession(sessionId);
        }
        catch (error) {
            if (error instanceof SessionQueryError && error.code === 'SESSION_QUERY_SESSION_NOT_FOUND') {
                throw new RemoteError('session/not-found', `session "${sessionId}" not found`, { sessionId });
            }
            throw new RemoteError('gateway/internal', `fork source unavailable for session "${sessionId}": ${String(error)}`, {});
        }
    }
    async observeReservedFork(sessionId) {
        try {
            return await this.ctx.sessionQuery.observeSession(sessionId);
        }
        catch (error) {
            // A read failure never authorizes another allocation at the reserved id.
            if (error instanceof SessionQueryError && error.code === 'SESSION_QUERY_SESSION_NOT_FOUND')
                return;
            throw error;
        }
    }
    async publishFork(source, cut, childId, composition, workspace, afterCreate, plan) {
        this.agents.assertAvailable(childId);
        try {
            const agents = this.ctx.agents;
            const agentOptions = this.agents.agentOptions();
            const meta = {
                parentSession: source.header.id,
                ...plan?.meta,
                ...(composition.agentPreset === undefined ? {} : { agentPreset: composition.agentPreset }),
            };
            // A zero-length prefix has no inclusive boundary. It is still a fork,
            // so creation persists its child-owned marker before the Agent enters.
            const child = cut === 0
                ? await this.ctx.sessionData.create(childId, {
                    ...meta, isSeeded: true, ...(source.header.cwd === undefined ? {} : { cwd: source.header.cwd }),
                }, { seed: [], inheritedEventCount: cut, parentSource: { sessionId: source.header.id, endSeq: cut }, signal: this.lifetime.signal })
                : await source.data.fork(childId, { at: SessionSeq(cut - 1), meta, signal: this.lifetime.signal });
            this.agents.retainOwnedHandle(await agents.createFromData(child, {
                agentOptions, signal: this.lifetime.signal,
                setup: async (agentCtx, agent) => {
                    await plan?.beforePresetMount?.(agentCtx, agent);
                    const commit = await composition.setup(agentCtx, agent);
                    await plan?.afterPresetMount?.(agentCtx, agent);
                    return commit;
                },
            }));
        }
        catch (error) {
            throw new RemoteError('gateway/internal', `failed to fork session "${source.header.id}": ${String(error)}`, {});
        }
        if (afterCreate)
            await afterCreate();
        await this.attachForkWorkspace(workspace, childId);
        return { sessionId: childId };
    }
    async attachForkWorkspace(workspace, childId) {
        if (workspace !== undefined) {
            try {
                await workspace.attachSession(childId);
            }
            catch (error) {
                throw new RemoteError('session/workspace-attach-failed', `session "${childId}" was forked but could not attach to workspace "${workspace.id}": ${String(error)}`, { sessionId: childId, workspaceId: workspace.id });
            }
        }
    }
    /**
     * Reject empty content, then admit one prompt after Agent and attachment validation.
     * @param request - Session identity, prompt content, source metadata, and delivery mode.
     * @returns acknowledgement that the Agent accepted the prompt.
     */
    async prompt(request, signal) {
        signal?.throwIfAborted();
        if (request.content.length > 0 && !hasPromptContent(request.content)) {
            throw new RemoteError('gateway/bad-request', 'prompt content must include non-whitespace text or an attachment', {});
        }
        const clientTimeZone = request.clientTimeZone === undefined
            ? undefined
            : canonicalClientTimeZone(request.clientTimeZone);
        if (request.clientTimeZone !== undefined && clientTimeZone === undefined) {
            throw new RemoteError('session/invalid-time-zone', 'clientTimeZone must be UTC or a valid IANA Area/Location name', { value: request.clientTimeZone });
        }
        const agent = await this.resolveAgent(request.sessionId);
        if (hasPromptRequest(agent, request.requestId))
            return { accepted: true };
        const principal = principalOf(this.ctx.invocation);
        const source = {
            kind: request.content.length === 0 ? 'retry' : 'user',
            rpcId: request.requestId,
            ...(clientTimeZone === undefined ? {} : { clientTimeZone }),
            ...(principal === undefined ? {} : { principal }),
        };
        if (request.content.length === 0) {
            // Retry follows the existing admitted user message and carries no new
            // user content, attachment receipts, or author-side source material.
            try {
                return await agent.runMaintenance(() => {
                    const inbox = agent.inbox;
                    if (request.mode !== 'queue' || this.continuation.stateOf(agent.session).ending === null
                        || inbox.nextTurn.length > 0 || inbox.nextStep.some(message => message.source.kind === 'user')) {
                        throw new RemoteError('session/agent-busy', 'generation continuation is unavailable', { reason: 'NO_CONTINUABLE_FAILURE_OR_PENDING_INPUT' });
                    }
                    agent.followup(createUserMessage({ content: [], source }));
                    return Promise.resolve({ accepted: true });
                });
            }
            catch (error) {
                if (remoteErrorOf(error) !== undefined)
                    throw error;
                const reason = String(error);
                throw new RemoteError('session/agent-busy', `generation continuation was not accepted: ${reason}`, { reason });
            }
        }
        const admission = resolvePromptFileReceipts(request.content, receiptId => this.ctx.fileUploads.resolve(agent, receiptId));
        const hasImage = admission.content.some(part => part.type === 'image');
        const admit = async () => {
            try {
                const env_3 = { stack: [], error: void 0, hasError: false };
                try {
                    const cards = this.agents.presetForSession(agent.session) === 'roleplay'
                        ? await prepareCardPngIntake(admission.content, this.ctx.attachments) : null;
                    if (cards?.hasImage ?? hasImage) {
                        const current = agent.model.current() ?? this.ctx.agentDefaultModel.currentSelection();
                        const model = await this.ctx.llm.resolveModelInfo(current.provider, current.model);
                        if (model.inputModalities !== undefined && !model.inputModalities.includes('image')) {
                            throw new RemoteError('session/attachment-invalid', `Model "${current.model}" does not support image input.`, { reason: 'MODEL_DOES_NOT_SUPPORT_IMAGES' });
                        }
                    }
                    const originalContent = cards ? await cards.admit() : admission.content;
                    const content = await this.ctx.attachments.admitPromptContent(originalContent);
                    if (this.ctx.agents.get(agent.id) !== agent) {
                        throw new RemoteError('session/not-found', `session "${agent.id}" was disposed during prompt admission`, { sessionId: agent.id });
                    }
                    const binding = __addDisposableResource(env_3, this.ctx.fileUploads.bindPrompt(agent, admission.receiptIds, request.requestId), false);
                    await this.admitUserSource(agent, content, source, false, signal, result => {
                        if (hasPromptRequest(agent, request.requestId))
                            return;
                        const message = createUserMessage({ content: result.content, source,
                            ...result.material ? { sourceMaterial: result.material } : {} });
                        if (request.mode === 'steer')
                            agent.steer(message);
                        else
                            agent.followup(message);
                        binding.commit();
                    }, () => hasPromptRequest(agent, request.requestId));
                }
                catch (e_3) {
                    env_3.error = e_3;
                    env_3.hasError = true;
                }
                finally {
                    __disposeResources(env_3);
                }
            }
            catch (error) {
                if (remoteErrorOf(error) !== undefined)
                    throw error;
                if (error instanceof CardPngIntakeError) {
                    throw new RemoteError('session/attachment-invalid', error.message, { reason: error.code });
                }
                if (error instanceof AttachmentError) {
                    throw new RemoteError('session/attachment-invalid', error.message, { reason: error.code });
                }
                throw new RemoteError('session/agent-busy', 'prompt rejected', { reason: String(error) });
            }
            return { accepted: true };
        };
        return hasImage ? this.agents.serializeImageAdmission(agent, admit) : admit();
    }
    async requireModel(selection) {
        if (!await modelAvailable(this.ctx, selection)) {
            throw new RemoteError('session/model-unavailable', 'Select an available model before sending a message.', { provider: selection.provider, model: selection.model });
        }
    }
    /**
     * Read one durable image after proving the Session log references it.
     * @param request - Session and attachment identities used for authorization.
     * @returns the durable attachment reference and base64-encoded bytes.
     */
    async attachment(request) {
        let source;
        try {
            source = await this.readSessionState(request.sessionId);
        }
        catch (error) {
            if (error instanceof ApiSessionNotFound) {
                throw new RemoteError('session/not-found', error.message, { sessionId: request.sessionId });
            }
            throw new RemoteError('gateway/internal', `attachment authorization unavailable for session "${request.sessionId}": ${String(error)}`, {});
        }
        const ref = referencedImage(source.events, String(request.attachment.attachmentId));
        if (ref === undefined) {
            throw new RemoteError('session/attachment-invalid', 'Image is not referenced by this session.', { reason: 'ATTACHMENT_NOT_REFERENCED' });
        }
        try {
            const stored = await this.ctx.attachments.readImage(ref);
            return {
                attachment: stored.ref,
                data: Buffer.from(stored.data).toString('base64'),
            };
        }
        catch (error) {
            if (error instanceof AttachmentError) {
                throw new RemoteError('session/attachment-invalid', error.message, { reason: error.code });
            }
            throw new RemoteError('gateway/internal', 'Unable to read image attachment.', {});
        }
    }
    /**
     * Mutate one pending Inbox occurrence, restoring an ordinary cold Agent when needed.
     * @param request - Session, queue item, and requested mutation.
     * @returns acknowledgement that the queue mutation was applied.
     */
    async updateQueue(request, signal) {
        if (request.action.kind === 'edit') {
            // oxlint-disable-next-line typescript/no-unnecessary-condition -- Remote callers can submit untyped JSON.
            if (request.action.content.some(block => block.type !== 'text')) {
                throw new RemoteError('session/attachment-invalid', 'queue edits accept text content only', { reason: 'QUEUE_EDIT_NON_TEXT' });
            }
            if (!hasPromptContent(request.action.content)) {
                throw new RemoteError('gateway/bad-request', 'queue edit content must include non-whitespace text', {});
            }
        }
        let agent = this.ctx.agents.get(request.sessionId);
        if (agent === undefined) {
            const found = await this.agents.resolveAgent(request.sessionId);
            if ('error' in found) {
                if (found.error.code !== 'session/not-found')
                    throw found.error;
                throw new RemoteError('session/queue-item-not-found', 'queued item is no longer pending', { itemId: request.itemId });
            }
            agent = found.agent;
        }
        this.assertQueueMutable(agent, request.sessionId);
        const nextTurn = agent.inbox.nextTurn.find(message => message.id === request.itemId);
        const nextStep = agent.inbox.nextStep.find(message => message.id === request.itemId);
        const located = nextTurn === undefined
            ? nextStep === undefined ? undefined : { target: 'next-step', message: nextStep }
            : { target: 'next-turn', message: nextTurn };
        if (located === undefined) {
            throw new RemoteError('session/queue-item-not-found', 'queued item is no longer pending', { itemId: request.itemId });
        }
        const { target, message } = located;
        if (request.action.kind === 'steer' && (target !== 'next-turn' || agent.status !== 'running')) {
            throw new RemoteError('session/steer-unavailable', 'current turn no longer accepts steering', { itemId: request.itemId });
        }
        switch (request.action.kind) {
            case 'edit':
                const principal = principalOf(this.ctx.invocation);
                const source = principal !== undefined && message.source.kind === 'user' && 'rpcId' in message.source
                    ? { ...message.source, principal } : message.source;
                await this.admitUserSource(agent, request.action.content, source, true, signal, result => {
                    const current = target === 'next-turn' ? agent.inbox.nextTurn : agent.inbox.nextStep;
                    if (this.ctx.agents.get(agent.id) !== agent || current.find(row => row.id === request.itemId) !== message) {
                        throw new RemoteError('session/queue-item-not-found', 'queued item changed during source preparation', { itemId: request.itemId });
                    }
                    const { sourceMaterial: _previousMaterial, ...original } = message;
                    if (!agent.inbox.replace(request.itemId, freezeMessage({ ...original, source, content: [...result.content],
                        ...result.material ? { sourceMaterial: result.material } : {} }))) {
                        throw new RemoteError('session/queue-item-not-found', 'queued item is no longer pending', { itemId: request.itemId });
                    }
                });
                break;
            case 'remove': {
                agent.inbox.remove(request.itemId);
                const source = message.source;
                if (source.kind === 'user' && 'rpcId' in source) {
                    this.ctx.fileUploads.retirePrompt(agent, source.rpcId);
                }
                break;
            }
            case 'steer':
                agent.inbox.remove(request.itemId);
                agent.steer(message);
                break;
            /* v8 ignore next 2 -- closed-union exhaustiveness guard */
            default:
                assertNever(request.action, 'queue action');
        }
        return { accepted: true };
    }
    /**
     * Wake an idle Agent to consume its already-pending inbox in original order,
     * restoring an ordinary cold Agent when needed.
     * @param request - Session whose pending inbox should resume.
     * @returns acknowledgement that queue resumption was admitted.
     */
    async resumeQueue(request) {
        let agent = this.ctx.agents.get(request.sessionId);
        if (agent === undefined) {
            const found = await this.agents.resolveAgent(request.sessionId);
            if ('error' in found)
                throw found.error;
            agent = found.agent;
        }
        this.assertQueueMutable(agent, request.sessionId);
        agent.wake();
        return { accepted: true };
    }
    /** Enforce the queue-mutation ownership fence (ordinary sessions and live own-suffix continuable children). */
    assertQueueMutable(agent, sessionId) {
        if (!hasApiSessionSubagentOwner(this.ctx, agent.session, agent))
            return;
        const snapshot = this.ctx.sessionProjections.getProjections(agent.session, ['subagent']);
        // A stopped subagent unit fails the ownership check as its own fold did.
        if ('error' in snapshot)
            throw snapshot.error;
        const identity = snapshot.values.subagent;
        if (identity?.mode !== 'continuable' || !agent.session.isOwnSeq(identity.seq)) {
            throw apiSessionSubagentOwnershipError(sessionId);
        }
    }
    /**
     * Cancel one live ordinary Agent while retaining pending inbox work.
     * @param request - Session whose active Agent turn is cancelled.
     * @returns acknowledgement that cancellation was requested.
     */
    cancel(request) {
        const agent = this.ctx.agents.get(request.sessionId);
        if (agent === undefined) {
            throw new RemoteError('session/not-found', `session "${request.sessionId}" not found (not attached)`, { sessionId: request.sessionId });
        }
        if (hasApiSessionSubagentOwner(this.ctx, agent.session, agent)) {
            throw apiSessionSubagentOwnershipError(request.sessionId);
        }
        agent.cancel({ kind: 'user' }, { keepInbox: true });
        return { accepted: true };
    }
    async resolveAgent(sessionId) {
        const found = await this.agents.resolveAgent(sessionId);
        if ('error' in found)
            throw found.error;
        return found.agent;
    }
    rejectCreation(sessionId, error) {
        if (remoteErrorOf(error) !== undefined)
            throw error;
        const refusal = sessionWriteRefusal(sessionId, error);
        if (refusal)
            throw refusal;
        if (error instanceof ApiSessionPresetConflict) {
            throw new RemoteError('agent-preset/conflict', error.message, {
                sessionId: error.sessionId,
                requestedPreset: error.requestedPreset,
                ...(error.existingPreset === undefined ? {} : { existingPreset: error.existingPreset }),
            });
        }
        if (error instanceof ApiSessionCwdConflict) {
            throw new RemoteError('session/conflict', error.message, {
                sessionId: error.sessionId,
                requestedCwd: error.requestedCwd,
                ...(error.existingCwd === undefined ? {} : { existingCwd: error.existingCwd }),
            });
        }
        if (error instanceof ApiSessionSubagentOwnership) {
            throw apiSessionSubagentOwnershipError(error.sessionId);
        }
        throw new RemoteError('gateway/internal', `failed to create session "${sessionId}": ${String(error)}`, {});
    }
    async readSessionState(sessionId) {
        const attached = this.ctx.sessions.get(sessionId);
        if (attached !== undefined) {
            // oxlint-disable-next-line typescript/no-deprecated -- Existing Session history read; migration deferred.
            return { id: attached.id, header: attached.header, events: attached.snapshotEvents() };
        }
        const inspected = await inspectApiSession(this.ctx, sessionId);
        return { id: inspected.meta.id, header: inspected.meta, events: inspected.events };
    }
    async forkWorkspace(source) {
        const workspaces = this.ctx.workspaceRegistry.list();
        const direct = workspaces.find(workspace => workspace.sessionIds.includes(source.id));
        if (direct !== undefined || source.origin !== 'subagent')
            return direct;
        const lineage = await this.ctx.sessionQuery.traceSession(source.id);
        for (const ancestor of lineage.ancestors) {
            const workspace = workspaces.find(candidate => candidate.sessionIds.includes(ancestor.header.id));
            if (workspace !== undefined)
                return workspace;
        }
        return undefined;
    }
}
function resolvePromptFileReceipts(content, stagedFile) {
    const receiptIds = new Set();
    const resolved = content.map((part) => {
        if (part.type !== 'file')
            return part;
        const attachment = stagedFile(part.receiptId);
        if (attachment === undefined) {
            throw new RemoteError('session/attachment-invalid', 'File was not uploaded for this session.', { reason: 'FILE_NOT_STAGED' });
        }
        receiptIds.add(part.receiptId);
        return attachment;
    });
    return { content: resolved, receiptIds: [...receiptIds] };
}
function hasPromptRequest(agent, requestId) {
    const inbox = agent.inbox;
    if (inbox.hasPromptRequest)
        return inbox.hasPromptRequest(requestId);
    const matches = (message) => {
        const source = message.source;
        return (source.kind === 'user' || source.kind === 'retry') && 'rpcId' in source && source.rpcId === requestId;
    };
    if (agent.inbox.nextTurn.some(matches) || agent.inbox.nextStep.some(matches))
        return true;
    // oxlint-disable-next-line typescript/no-deprecated -- Existing Session history read; migration deferred.
    return agent.session.snapshotEvents().some((event) => {
        if (event.type !== 'user/message')
            return false;
        const source = event.data.source;
        return (source.kind === 'user' || source.kind === 'retry') && 'rpcId' in source && source.rpcId === requestId;
    });
}
function imageBlockIn(content, match) {
    if (!Array.isArray(content))
        return undefined;
    for (const value of content) {
        if (typeof value !== 'object' || value === null || Array.isArray(value))
            continue;
        const block = value;
        if (block.type === 'image' && typeof block.attachment === 'object' && block.attachment !== null) {
            const ref = block.attachment;
            if (match(ref))
                return ref;
        }
    }
    return undefined;
}
/** Read only first-party declared content fields; unknown event payloads stay opaque. */
function imageInEvent(event, match) {
    const data = event.data;
    // First-party event payloads can be present without their producer plugin mounted.
    const type = event.type;
    switch (type) {
        case 'user/message':
        case 'tool/ptc-dispatch':
            return imageBlockIn(data.content, match);
        case 'system/message':
        case 'developer/message':
        case 'tool/result':
        case 'team/message/queued':
            return imageBlockIn(data.message?.content, match);
        case 'agent/inbox/spliced': {
            const messages = data.inserted;
            if (!Array.isArray(messages))
                return undefined;
            for (const message of messages) {
                if (typeof message !== 'object' || message === null || Array.isArray(message))
                    continue;
                const found = imageBlockIn(message.content, match);
                if (found !== undefined)
                    return found;
            }
            return undefined;
        }
        case 'compaction/summary':
            return imageBlockIn(data.summary, match) ?? imageBlockIn(data.rawOutput, match);
        case 'assistant/message': {
            const found = imageBlockIn(data.message?.content, match);
            if (found !== undefined)
                return found;
            break;
        }
        case 'assistant/attempt': break;
        default: return undefined;
    }
    const assistant = event;
    for (const chunk of assistantStreamChunks(assistant.data.stream, 'block-end')) {
        const found = imageBlockIn([chunk.block], match);
        if (found !== undefined)
            return found;
    }
    return undefined;
}
function referencedImage(events, attachmentId) {
    for (const event of events) {
        const found = imageInEvent(event, ref => String(ref.attachmentId) === attachmentId);
        if (found !== undefined)
            return found;
    }
    return undefined;
}
