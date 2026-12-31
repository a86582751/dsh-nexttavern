// Generated from runtime/alpha3/compat/session-controller/src/client/sessions/service.ts; edit the TypeScript source.
import { SessionSeq } from 'dsh-nexttavern-native-session/types';
import { workspaceTitleOf } from '@deepseek-ai/dsh-util-workspace-path';
import { SESSION_SEARCH_RESULT_LIMIT } from '../../types.js';
import { createSnapshotStore, notifySubscribers, } from '@deepseek-ai/dsh-client-store';
import { createScope, scopeIdentityOf, scopeOf as scopeTagOf } from '../scope.js';
import { EMPTY_RETAIN_INFO, heldFacets, shiftRetention } from './facets.js';
import { SessionManager } from './manager.js';
/** Structured session-create failure. */
export class SessionCreateError extends Error {
    rpcError;
    requestedSessionId;
    name = 'SessionCreateError';
    /**
     * @param rpcError - Host business or folded transport error.
     * @param requestedSessionId - caller-preallocated id used for later stream/list reconciliation.
     */
    constructor(rpcError, requestedSessionId) {
        super(`session create failed: ${rpcError.code}: ${rpcError.message}`);
        this.rpcError = rpcError;
        this.requestedSessionId = requestedSessionId;
    }
}
/** Structured session-fork failure. */
export class SessionForkError extends Error {
    rpcError;
    sourceSessionId;
    name = 'SessionForkError';
    /**
     * @param rpcError - Host business or folded transport error.
     * @param sourceSessionId - the session the fork was cut from.
     */
    constructor(rpcError, sourceSessionId) {
        super(`session fork failed: ${rpcError.code}: ${rpcError.message}`);
        this.rpcError = rpcError;
        this.sourceSessionId = sourceSessionId;
    }
}
// Scope primitives live in ../scope.ts (the client mirror of host
// dsh-scope, keyed by Agent identity); re-exported here so existing
// consumers keep their import site.
export { scopeOf } from '../scope.js';
/**
 * Display title projection: durable title, project directory basename, then
 * the raw id.
 */
function displayTitleOf(title, cwd, id) {
    if (title !== undefined)
        return title;
    if (cwd !== undefined && cwd !== '') {
        const base = workspaceTitleOf(cwd);
        if (base !== '')
            return base;
    }
    return id;
}
/**
 * Increment the fork number until the candidate is not taken.
 * @param title - source session's durable title.
 * @param taken - durable titles of Host-listed sessions.
 * @returns the title assigned to the fork child.
 */
function increasedForkTitle(title, taken) {
    let next = incrementedTitle(title);
    while (taken.has(next))
        next = incrementedTitle(next);
    return next;
}
/**
 * Increment a trailing fork number while preserving its half-width or
 * full-width parentheses; an unnumbered title starts with ` (1)`.
 * @param title - title to increment.
 * @returns the title with the next fork number.
 */
function incrementedTitle(title) {
    const ascii = /^(.*?)\((\d+)\)$/u.exec(title);
    if (ascii?.[1] !== undefined && ascii[2] !== undefined) {
        return `${ascii[1]}(${BigInt(ascii[2]) + 1n})`;
    }
    const fullWidth = /^(.*?)（(\d+)）$/u.exec(title);
    if (fullWidth?.[1] !== undefined && fullWidth[2] !== undefined) {
        return `${fullWidth[1]}（${BigInt(fullWidth[2]) + 1n}）`;
    }
    return `${title} (1)`;
}
/**
 * Drop what no remaining reference keeps: the connection when none keeps it, otherwise the older window pages
 * when no facet computes over them any longer.
 */
function releaseConnectionWork(session, before, after) {
    if ((before.connectionCount ?? 0) > 0 && after.connectionCount === undefined) {
        void session.disconnect();
        return;
    }
    if (before.retainedFacets !== undefined && after.retainedFacets === undefined)
        session.bufferOlder();
}
/** A cancelled waiter releases only its own reference, not the shared opening. */
async function waitForOpen(opening, signal) {
    if (signal === undefined)
        return opening;
    const aborted = Promise.withResolvers();
    const onAbort = () => { aborted.reject(signal.reason); };
    signal.addEventListener('abort', onAbort, { once: true });
    try {
        if (signal.aborted)
            onAbort();
        await Promise.race([opening, aborted.promise]);
    }
    finally {
        signal.removeEventListener('abort', onAbort);
    }
}
class ClientSessionReference {
    sessionId;
    record;
    releaseReference;
    released = new AbortController();
    readiness = Promise.withResolvers();
    ready = this.readiness.promise;
    constructor(sessionId, record, releaseReference) {
        this.sessionId = sessionId;
        this.record = record;
        this.releaseReference = releaseReference;
        void this.ready.catch(() => { });
    }
    get binding() {
        if (this.record === undefined || !this.record.live)
            throw new Error(`Session reference "${this.sessionId}" is released`);
        return this.record.binding;
    }
    attachOpening(opening, signal) {
        const waitSignal = signal === undefined
            ? this.released.signal
            : AbortSignal.any([this.released.signal, signal]);
        void waitForOpen(opening, waitSignal).then(() => {
            try {
                waitSignal.throwIfAborted();
                this.readiness.resolve(this.binding);
            }
            catch (error) {
                this.readiness.reject(error);
            }
        }, (error) => { this.readiness.reject(error); });
    }
    release() {
        const reason = new Error(`Session reference "${this.sessionId}" is released`);
        const release = this.releaseReference;
        this.released.abort(reason);
        this.readiness.reject(reason);
        this.record = undefined;
        this.releaseReference = undefined;
        release?.();
    }
    [Symbol.dispose]() {
        this.release();
    }
}
/** Host catalog and local reference allocator; view selection remains outside the Controller. */
export class ClientSessions {
    rootCtx;
    remote;
    /**
     * The first `session.searchStream` page size, re-exposed for presentation
     * plugins as injected data. Not per-connection state: the Host requests at
     * most this many hits for that page, so every transport (fixture included)
     * reports the same number.
     */
    searchResultLimit = SESSION_SEARCH_RESULT_LIMIT;
    /** Catalog metadata and local reference-source projection. */
    list;
    /** The object-layer instance cluster and frame dispatch entry. */
    manager;
    scopes = new Map();
    /** Stable per-id sources retained for the Client root lifetime, including across generation replacement. */
    retainObservers = new Map();
    scopeDrops = new Set();
    closed = false;
    /**
     * @param ctx - client root context (scope fibers mount under it).
     * @param remote - generated Remote namespaces shared with every Session.
     */
    constructor(rootCtx, remote) {
        this.rootCtx = rootCtx;
        this.remote = remote;
        this.manager = new SessionManager(remote);
        this.list = createSnapshotStore({
            ids: [], byId: {}, phase: 'pending', pullState: 'idle', projectionsBySession: {},
        });
        const disposeManagerProjection = this.manager.subscribe(() => { this.projectList(); });
        rootCtx.effect(() => async () => {
            this.closed = true;
            disposeManagerProjection();
            const scopes = [...this.scopes];
            this.scopes.clear();
            for (const [, record] of scopes) {
                record.live = false;
                record.session.unbindScope();
            }
            const managerDisposal = this.manager.dispose();
            for (const [id, record] of scopes) {
                this.startScopeDrop(id, record);
                this.publishRetention(id);
            }
            await this.drainScopeDrops();
            await managerDisposal;
        }, 'session-controller.client.sessions');
        rootCtx.reflect.provide('sessions', this, undefined);
    }
    /** Current rows open synchronously. An address absent from the list needs a read-only inspection. */
    prepareOpen(sessionId, signal) {
        const row = this.list.getSnapshot().byId[sessionId];
        if (row?.formatStatus === 'current')
            return true;
        return this.prepareLegacySession(sessionId, row?.displayTitle ?? sessionId, signal);
    }
    async prepareLegacySession(sessionId, title, signal) {
        const inspected = await this.remote.session.migrateLegacySession({ sessionId }, signal);
        if (signal.aborted || this.closed)
            return false;
        if (!inspected.ok)
            throw new Error(inspected.error.message);
        if (inspected.value.status === 'current')
            return true;
        // A cancelled selection has no Session reference, so its views cannot trigger activation via REST.
        const confirmed = globalThis.confirm(`“${title}”使用旧版会话格式。\n\n确定后会在原文件旁生成新版存档，保留原文件。之后的进度只写入新版。\n取消将保留当前界面，不迁移这个存档。`);
        if (!confirmed || signal.aborted || this.closed)
            return false;
        const migrated = await this.remote.session.migrateLegacySession({
            sessionId, expectedRevision: inspected.value.revision,
        }, signal);
        if (signal.aborted || this.closed)
            return false;
        if (!migrated.ok) {
            const { error } = migrated;
            if (error.code === 'remote-access/denied')
                throw new Error('请让宿主所有者确认并迁移此存档。');
            if (error.code === 'session/migration-failed' && error.details.reason === 'source-changed') {
                throw new Error('确认期间旧档发生变化，请重新打开并确认。');
            }
            throw new Error(`旧档迁移未完成，请重新打开会话。\n${error.message}`);
        }
        if (migrated.value.status !== 'current')
            throw new Error('旧档已变化，请重新打开并确认。');
        void this.refresh();
        return true;
    }
    retain(target, options) {
        const { source, signal, facets } = options;
        const connected = options.connection !== false;
        signal?.throwIfAborted();
        if (this.closed)
            throw new Error('Session Controller is disposed');
        const id = this.manager.resolveTarget(target);
        const reference = this.retainScope(id, source, heldFacets(facets), connected);
        try {
            reference.attachOpening(connected ? this.manager.get(id).open() : Promise.resolve(), signal);
            return reference;
        }
        catch (error) {
            reference.release();
            throw error;
        }
    }
    async using(target, options, operation) {
        const reference = this.retain(target, options);
        try {
            await reference.ready;
            return await operation(reference);
        }
        finally {
            reference.release();
        }
    }
    retainInfo(id) {
        let observer = this.retainObservers.get(id);
        if (observer === undefined) {
            const listeners = new Set();
            observer = {
                listeners,
                published: this.retentionSnapshot(id),
                source: {
                    getSnapshot: () => this.retentionSnapshot(id),
                    subscribe: (listener) => {
                        listeners.add(listener);
                        return () => { listeners.delete(listener); };
                    },
                },
            };
            this.retainObservers.set(id, observer);
        }
        return observer.source;
    }
    /**
     * Resolve an already discovered direct-parent address without opening it.
     * Feature plugins use this to avoid Agent-bound RPCs in persisted child views.
     * @param id - possible addressed child id.
     * @returns A retained, catalog-derived, or unknown-mode listed address, without retaining a new selection or scope.
     */
    subagentAddress(id) {
        return this.manager.subagentAddress(id);
    }
    /**
     * Read projections without starting migration; retry failed or migration-deferred reads.
     * @param sessionId - Session to inspect without opening its conversation.
     */
    refreshProjections(sessionId) {
        return this.manager.refreshProjections(sessionId);
    }
    /**
     * Refresh the real Session baseline, reusing an in-flight pull.
     * @returns completion of the current or newly started baseline pull.
     */
    refresh() {
        return this.manager.refreshList();
    }
    /**
     * Stream ranked content search hits from the Host's index. Results stay request-local; the
     * list snapshot remains the metadata authority.
     * @param request - search text, archived-Session choice, and follow-up `expanded`, `seen`, and `continuation` options.
     * @param signal - cancellation for a superseded search.
     * @returns `matches` batches followed by one `done` frame.
     */
    searchStream(request, signal) {
        return this.manager.searchStream(request, signal);
    }
    /**
     * Apply one Session Controller live-control frame.
     * @param frame - baseline or live control replacement.
     */
    handleControlFrame(frame) {
        this.manager.handleControlFrame(frame);
    }
    /**
     * Apply one remotely forwarded Session-list addition.
     * @param summary - current Host summary for the added Session.
     */
    handleSessionAdded(summary) {
        this.manager.handleSessionAdded(summary);
    }
    /**
     * Apply one remotely forwarded Session removal.
     * @param sessionId - removed Session identity.
     */
    handleSessionRemoved(sessionId) {
        this.manager.handleSessionRemoved(sessionId);
    }
    /**
     * Apply one remotely forwarded running-state change.
     * @param args - Session identity and current Agent running state.
     */
    handleSessionStatus(...args) {
        this.manager.handleSessionStatus(...args);
    }
    /**
     * Apply one remotely forwarded list-activity change.
     * @param args - Session identity and durable activity timestamp.
     */
    handleSessionActivity(...args) {
        this.manager.handleSessionActivity(...args);
    }
    /**
     * Apply one remotely forwarded Agent failure.
     * @param args - Session identity and caller-visible failure description.
     */
    handleSessionError(...args) {
        this.manager.handleSessionError(...args);
    }
    /** Rebuild the Session baseline and every opened window after connection. */
    handleConnected() {
        this.manager.handleConnected();
    }
    /**
     * Create a Host Session and publish its catalog row before resolving.
     * Callers retain the returned identity before borrowing its binding.
     * @param opts - target workspace or directory, an optional blank Session to reuse, and an optional Agent preset.
     * @returns the created or reused session id.
     * @throws {SessionCreateError} with the requested id.
     */
    async create(opts = {}) {
        const result = await this.manager.create(opts);
        if (!result.ok)
            throw new SessionCreateError(result.error, opts.sessionId);
        this.projectList();
        return result.value.sessionId;
    }
    /**
     * Fork a session from an exact inclusive prefix of the source (same
     * synchronous-addressability guarantee as {@link ClientSessions.create}:
     * on resolution the child is catalogued and may be explicitly retained).
     * @param opts - source session id, the optional exact inclusive boundary
     *   seq (a real event seq the caller already knows; a cut inside an open
     *   turn is balanced Host-side with synthetic closers, and omission selects
     *   the latest completed-turn prefix), and whether to increment an
     *   inherited durable title, skipping numbers Host-listed titles already use,
     *   before resolving, plus permission to start source migration.
     *   `onCreated` also observes a child published before Workspace attachment failed.
     * @returns the child session id.
     * @throws {SessionForkError} with the source id.
     * @throws {Error} when a requested child-title rename fails after creation.
     */
    async fork(opts) {
        const sourceTitle = opts.increaseTitle
            ? this.list.getSnapshot().byId[opts.sessionId]?.title
            : undefined;
        const result = await this.manager.fork({
            sessionId: opts.sessionId,
            ...(opts.atSeq === undefined ? {} : { atSeq: SessionSeq(opts.atSeq) }),
            allowMigration: opts.allowMigration ?? false,
        });
        if (!result.ok) {
            // A Workspace attachment failure still published the child, so the caller can open it.
            if (result.error.code === 'session/workspace-attach-failed') {
                this.projectList();
                this.rootCtx.emit('session-controller/client-forked', result.error.details.sessionId);
                opts.onCreated?.(result.error.details.sessionId);
            }
            throw new SessionForkError(result.error, opts.sessionId);
        }
        this.projectList();
        const childId = result.value.sessionId;
        this.rootCtx.emit('session-controller/client-forked', childId);
        opts.onCreated?.(childId);
        if (sourceTitle !== undefined) {
            const list = this.list.getSnapshot();
            const taken = new Set(list.ids.flatMap(id => list.byId[id]?.title ?? []));
            const renamed = await this.manager.rename(childId, increasedForkTitle(sourceTitle, taken));
            if (!renamed.ok)
                throw new Error(`fork child rename failed: ${renamed.error.code}: ${renamed.error.message}`);
        }
        return childId;
    }
    /**
     * Borrow an already-retained Agent-scoped Context.
     * @param id - session id (the agent identity — 1:1 same axis).
     * @returns the scoped Context, or undefined without a retained generation.
     */
    scope(id) {
        return this.scopes.get(id)?.ctx;
    }
    /**
     * Retain a validated Gateway identity synchronously, without history or catalog I/O.
     * @param id - Host-projected Session identity, possibly not yet catalogued.
     * @returns a Gateway-source reference owned by the invocation.
     */
    retainAgentScope(id) {
        if (this.closed)
            throw new Error('Session Controller is disposed');
        return this.retainScope(id, 'gateway', [], false);
    }
    /**
     * Read the Agent scope tag off a context. Service-method boundary: fetch
     * bundles must reach scope resolution through ctx.sessions — a cross-bundle
     * value import of the standalone helper would inline a second module
     * instance whose private tag Symbol never matches.
     * @param ctx - any client context.
     * @returns the session id, or undefined on root contexts.
     */
    scopeOf(ctx) {
        return scopeTagOf(ctx);
    }
    /**
     * Resolve the business Session behind an Agent-scoped context — the one
     * hop every scoped consumer (event listeners, per-session controllers)
     * takes from ctx-space into object-space (the client mirror of host
     * `agent.session`). Same service-method boundary as
     * {@link ClientSessions.scopeOf}.
     * @param ctx - an Agent-scoped context.
     * @returns the matching live Session, or undefined for an untagged or ended generation.
     */
    sessionOf(ctx) {
        const id = scopeTagOf(ctx);
        if (id === undefined)
            return undefined;
        const record = this.scopes.get(id);
        return record !== undefined && scopeIdentityOf(record.ctx) === scopeIdentityOf(ctx)
            ? record.binding.session
            : undefined;
    }
    /**
     * Borrow an already-retained binding without extending its lifetime.
     * @param id - Session identity.
     * @returns the live binding, or undefined without a retained generation.
     */
    binding(id) {
        return this.scopes.get(id)?.binding;
    }
    retainScope(id, source, facets, connected) {
        const record = this.scopes.get(id) ?? this.materializeScope(id);
        const use = { source, facets, connected };
        record.retention = shiftRetention(record.retention, use, 1);
        const reference = new ClientSessionReference(id, record, () => {
            if (!record.live)
                return;
            const before = record.retention;
            record.retention = shiftRetention(before, use, -1);
            if (record.retention.referenceCount === 0) {
                this.retireScope(id, record);
                return;
            }
            this.publishRetention(id);
            releaseConnectionWork(record.session, before, record.retention);
        });
        if (this.list.getSnapshot().byId[id] === undefined && this.manager.subagentAddress(id) !== undefined) {
            this.projectList();
        }
        this.publishRetention(id);
        return reference;
    }
    retentionSnapshot(id) {
        return this.scopes.get(id)?.retention ?? EMPTY_RETAIN_INFO;
    }
    publishRetention(id) {
        const state = this.list.getSnapshot();
        const row = state.byId[id];
        const retainedBy = this.retentionSnapshot(id).retainedBy;
        if (row !== undefined && row.retainedBy !== retainedBy) {
            this.list.set({ ...state, byId: { ...state.byId, [id]: { ...row, retainedBy } } });
        }
        const observer = this.retainObservers.get(id);
        const snapshot = this.retentionSnapshot(id);
        if (observer === undefined || observer.published === snapshot)
            return;
        observer.published = snapshot;
        notifySubscribers(observer.listeners, '[session-controller] reference sources');
    }
    retireScope(id, record, disposeFiber = true) {
        if (!record.live)
            return;
        record.live = false;
        if (this.scopes.get(id) === record)
            this.scopes.delete(id);
        record.session.unbindScope();
        const sessionDisposal = this.manager.drop(id, record.session);
        this.projectList();
        this.publishRetention(id);
        this.startScopeDrop(id, record, disposeFiber, sessionDisposal);
    }
    /** Materialize one scope after its caller establishes that the id may be addressed. */
    materializeScope(id) {
        const { fiber, ctx } = createScope(this.rootCtx, id);
        const session = this.manager.get(id);
        session.handleDirectory(this.list.getSnapshot().byId[id]?.cwd);
        // The Session owns its scoped dispatch point (host Agent.loopCtx mirror);
        // mint and bind are one step so a live scope record implies a bound actx.
        session.bindScope(ctx);
        const binding = { sessionId: id, session, eventSource: session.eventSource, ctx };
        const record = {
            fiber,
            ctx,
            binding,
            session,
            retention: EMPTY_RETAIN_INFO,
            live: true,
        };
        this.scopes.set(id, record);
        ctx.effect(() => () => { this.retireScope(id, record, false); }, 'session-controller: exact generation');
        return record;
    }
    /** Project the manager's list snapshot into the store (title derivation is display-only). */
    projectList() {
        const previousById = this.list.getSnapshot().byId;
        const { items, phase, state: pullState, projectionsBySession, } = this.manager.getListSnapshot();
        const ids = [];
        const byId = {};
        for (const entry of items) {
            ids.push(entry.sessionId);
            byId[entry.sessionId] = {
                id: entry.sessionId,
                displayTitle: displayTitleOf(entry.title, entry.cwd, entry.sessionId),
                running: entry.running,
                retainedBy: this.retentionSnapshot(entry.sessionId).retainedBy,
                blank: entry.blank,
                updatedAt: entry.updatedAt,
                formatStatus: entry.formatStatus,
                ...(entry.projectionValues === undefined
                    ? {}
                    : { projectionValues: entry.projectionValues }),
                ...(entry.title !== undefined ? { title: entry.title } : {}),
                ...(entry.cwd !== undefined ? { cwd: entry.cwd } : {}),
                ...(entry.parentSessionId !== undefined ? { parentId: entry.parentSessionId } : {}),
                ...(entry.origin !== undefined ? { origin: entry.origin } : {}),
            };
        }
        for (const [parentId, projection] of Object.entries(projectionsBySession)) {
            for (const child of projection.values.subagentCatalog ?? []) {
                if (child.mode === 'external')
                    continue;
                const childId = child.id;
                const summary = byId[childId];
                const projectionValues = summary?.projectionValues ?? this.manager.projectionValues(childId);
                const projectedTitle = projectionValues?.title;
                const title = typeof projectedTitle === 'string' && projectedTitle !== '' ? projectedTitle : undefined;
                const displayTitle = title ?? child.label ?? childId;
                if (summary === undefined) {
                    byId[childId] = {
                        id: childId, displayTitle, parentId: parentId,
                        origin: 'subagent', running: this.scopes.get(childId)?.session.getSnapshot().running ?? false, blank: false, updatedAt: 0,
                        retainedBy: this.retentionSnapshot(childId).retainedBy,
                        ...(projectionValues === undefined ? {} : { projectionValues }),
                        ...(title === undefined ? {} : { title }),
                    };
                }
                else if (summary.displayTitle !== displayTitle || summary.projectionValues !== projectionValues) {
                    byId[childId] = {
                        ...summary,
                        displayTitle,
                        ...(projectionValues === undefined ? {} : { projectionValues }),
                    };
                }
            }
        }
        for (const [id, record] of this.scopes) {
            const row = byId[id];
            if (row !== undefined) {
                record.session.handleDirectory(row.cwd);
                continue;
            }
            const address = this.manager.subagentAddress(id);
            if (address === undefined)
                continue;
            const previous = previousById[id];
            const snapshot = record.session.getSnapshot();
            const projectionValues = this.manager.projectionValues(id);
            const projectedTitle = projectionValues?.title;
            const title = typeof projectedTitle === 'string' && projectedTitle !== '' ? projectedTitle : previous?.title;
            byId[id] = {
                ...(previous ?? { id, displayTitle: id, updatedAt: 0 }),
                running: snapshot.running,
                retainedBy: record.retention.retainedBy,
                blank: snapshot.blank,
                parentId: address.parentSessionId,
                origin: 'subagent',
                ...(projectionValues === undefined ? {} : { projectionValues }),
                ...(title === undefined ? {} : { title, displayTitle: title }),
            };
        }
        this.list.set({ ids, byId, phase, pullState, projectionsBySession });
    }
    startScopeDrop(id, record, disposeFiber = true, sessionDisposal = this.manager.drop(id, record.session)) {
        const drop = this.dropScope(record, disposeFiber, sessionDisposal);
        this.scopeDrops.add(drop);
        void drop.then(() => { this.scopeDrops.delete(drop); }, () => { this.scopeDrops.delete(drop); });
    }
    async drainScopeDrops() {
        while (this.scopeDrops.size > 0) {
            await Promise.allSettled([...this.scopeDrops]);
        }
    }
    /** Await the already-withdrawn Session and scoped cleanup to quiescence. */
    async dropScope(record, disposeFiber, sessionDisposal) {
        await Promise.allSettled([sessionDisposal, ...disposeFiber ? [record.fiber.dispose()] : []]);
    }
}
