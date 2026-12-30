// Generated from runtime/alpha3/compat/ui-workspace/src/client/navigation.ts; edit the TypeScript source.
/** Workspace archive and directory UI capability. */
import { Service } from '@deepseek-ai/cordis';
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store';
import { pinOrderAccounts, pinOrderSource } from "./pin-order.js";
import { RecentSessionViews } from "./recent-views.js";
/** Structured directory failure exposed to directory UI consumers. */
export class DirectoryBrowseError extends Error {
    rpcError;
    name = 'DirectoryBrowseError';
    /** @param rpcError - Host directory business failure. */
    constructor(rpcError) {
        super(`directory browse failed: ${rpcError.code}: ${rpcError.message}`);
        this.rpcError = rpcError;
    }
}
/** Implements Workspace archive and directory UI operations. */
class UiWorkspaceService extends Service {
    directoryPicker;
    workspaces;
    sessions;
    view;
    notify;
    openEditProject;
    /** The latest in-flight connection per Workspace; a request joins it only when both name the same preset. */
    connecting = new Map();
    lifetime = new AbortController();
    selection = createSnapshotStore({}, { persist: { name: 'dsh.sessions.current' } });
    mainReference;
    recentViews;
    restorationNavigation;
    /**
     * @param ctx - Client root Context.
     * @param directoryPicker - the directory-picking Remote namespace.
     * @param workspaces - pure Workspace Controller.
     * @param sessions - pure Session Controller.
     * @param view - the browser's viewing-store write set (one instance shared with its registration).
     * @param notify - show one notice through the Workspace notice channel.
     * @param recentViewLimit - Host-synced count of recently viewed Sessions needing no attention kept
     * besides the main-view Session; absent until a value arrives, and followed while it changes.
     * @param openEditProject - ask the plugin's dialog entry for one Workspace's Edit workspace dialog.
     */
    constructor(ctx, directoryPicker, workspaces, sessions, view, notify, recentViewLimit, openEditProject) {
        super(ctx, 'uiWorkspace');
        this.directoryPicker = directoryPicker;
        this.workspaces = workspaces;
        this.sessions = sessions;
        this.view = view;
        this.notify = notify;
        this.openEditProject = openEditProject;
        this.recentViews = new RecentSessionViews(sessions, workspaces, ctx.uiSession.sessionStatus, recentViewLimit);
        ctx.effect(() => {
            const stop = this.watchNavigation();
            const stopRecentViews = this.recentViews.start();
            return () => {
                stop();
                this.lifetime.abort();
                const reference = this.mainReference;
                this.mainReference = undefined;
                reference?.release();
                stopRecentViews();
            };
        }, 'ui-workspace: Workspace navigation policy');
    }
    connectWorkspace(workspaceId, options = {}) {
        return this.connectBlank(workspaceId, options);
    }
    editProject(workspaceId) {
        this.openEditProject(workspaceId);
    }
    /**
     * Keep the New Session page in a Workspace's main folder after its folder list changed. A blank
     * Session's directory is fixed when it is created, so while the main view shows a blank member of the
     * Workspace that was created in another directory, the page opens the Workspace's blank Session for
     * the main folder, under the preset listed for the Session it replaces.
     * @param workspaceId - Workspace whose environment got another folder list.
     */
    realignBlank(workspaceId) {
        const current = this.mainReference?.sessionId;
        const summary = current === undefined ? undefined : this.sessions.list.getSnapshot().byId[current];
        const workspace = this.workspaces.list.getSnapshot().items.find(item => item.workspaceId === workspaceId);
        if (summary === undefined || !summary.blank || workspace?.sessionIds.includes(summary.id) !== true)
            return;
        if (summary.cwd === this.mainFolder(workspace))
            return;
        const listed = summary.projectionValues?.agentPreset;
        void this.openWorkspace(workspaceId, undefined, typeof listed === 'string' ? { agentPreset: listed } : {})
            .catch((reason) => { console.warn('new session realignment failed:', reason); });
    }
    /**
     * @returns the directory a new Session of the Workspace starts in: the main folder of its environment
     * as the environment list holds it, which a folder change reaches before the Workspace row does, or
     * the Workspace row's path while that list does not hold the environment.
     */
    mainFolder(workspace) {
        const environment = this.workspaces.environments.getSnapshot().find(row => row.environmentId === workspace.defaultEnvironmentId);
        return environment?.resources[0]?.path ?? workspace.path;
    }
    /**
     * @param reuse - preset for the reused or created blank.
     */
    async connectBlank(workspaceId, reuse) {
        const workspace = this.workspaces.list.getSnapshot().items
            .find(item => item.workspaceId === workspaceId);
        if (workspace === undefined) {
            throw new Error(`uiWorkspace.connectWorkspace: unknown workspace ${workspaceId}`);
        }
        const inflight = this.connecting.get(workspaceId);
        if (inflight !== undefined && inflight.agentPreset === reuse.agentPreset)
            return inflight.attempt;
        const attempt = this.createInWorkspace(workspace, reuse).finally(() => {
            if (this.connecting.get(workspaceId)?.attempt === attempt)
                this.connecting.delete(workspaceId);
        });
        this.connecting.set(workspaceId, { agentPreset: reuse.agentPreset, attempt });
        return attempt;
    }
    /**
     * Name the first reusable member blank created in the Workspace's main folder; a requested preset also
     * skips blanks listing another preset.
     */
    createInWorkspace(workspace, options) {
        const archived = this.workspaces.list.getSnapshot().archivedSessionIds;
        const sessions = this.sessions.list.getSnapshot();
        const start = this.mainFolder(workspace);
        const blank = sessions.ids.find((id) => {
            const summary = sessions.byId[id];
            const listed = summary?.projectionValues?.agentPreset;
            return summary !== undefined && summary.formatStatus !== 'migration-required' && summary.blank && summary.cwd === start
                && workspace.sessionIds.includes(id) && !archived.includes(id)
                && (options.agentPreset === undefined || typeof listed !== 'string' || listed === options.agentPreset);
        });
        return this.createNamed({
            workspaceId: workspace.workspaceId,
            ...(blank === undefined ? {} : { sessionId: blank }),
            ...(options.agentPreset === undefined ? {} : { agentPreset: options.agentPreset }),
        });
    }
    /**
     * Create through the Host. A named blank the Host declined may still read as
     * blank from stale cached list metadata, which hides it from the Session tree;
     * its projections are reloaded so the row reflects its log.
     */
    async createNamed(request) {
        const sessionId = await this.sessions.create(request);
        const named = request.sessionId;
        if (named !== undefined && named !== sessionId) {
            void this.sessions.refreshProjections(named).catch((reason) => {
                console.warn('declined blank Session projection reload failed:', reason);
            });
        }
        return sessionId;
    }
    /**
     * Only a current-format blank reaches this path. Refresh projections that
     * may lag the log after an unclean exit, then reopen under the recorded
     * preset or fall back to the Host default. A saved migration selection
     * goes through prepareOpen instead, so cancellation retains the old row.
     */
    async restoreBlank(workspaceId, sessionId) {
        await this.sessions.refreshProjections(sessionId);
        const recorded = this.sessions.list.getSnapshot().byId[sessionId]?.projectionValues?.agentPreset;
        const request = { workspaceId, sessionId };
        if (typeof recorded !== 'string')
            return this.createNamed(request);
        try {
            return await this.createNamed({ ...request, agentPreset: recorded });
        }
        catch (error) {
            const code = sessionCreateErrorOf(error)?.rpcError.code;
            if (code !== 'agent-preset/not-found' && code !== 'agent-preset/invalid')
                throw error;
            return this.createNamed(request);
        }
    }
    openSession(target) {
        const navigation = AbortSignal.any([this.ctx.layout.beginNavigation(), this.lifetime.signal]);
        void this.replaceMain(target, navigation, 'reveal');
    }
    openWorkspace(workspaceId, beforeOpen, options = {}) {
        return this.openWorkspaceSession(workspaceId, beforeOpen, options);
    }
    async openWorkspaceSession(workspaceId, beforeOpen, reuse) {
        const navigation = AbortSignal.any([this.ctx.layout.beginNavigation(), this.lifetime.signal]);
        let sessionId;
        try {
            sessionId = await this.connectBlank(workspaceId, reuse);
        }
        catch (error) {
            // Reported here, not in connectWorkspace: startup restoration calls that
            // directly and stays console-only.
            if (!navigation.aborted)
                this.notify({ kind: 'createFailed', message: creationFailureMessage(error) });
            throw error;
        }
        if (navigation.aborted)
            return;
        await this.replaceMain(sessionId, navigation, 'reveal', beforeOpen);
    }
    async forkSession(sessionId, onCreated, options) {
        if (!await this.sessions.prepareOpen(sessionId, this.lifetime.signal)) {
            throw new Error('The Session could not be prepared for branching');
        }
        return this.sessions.fork({
            sessionId,
            increaseTitle: true,
            onCreated: (childId) => {
                onCreated?.(childId);
                this.placeFork(childId, sessionId);
            },
            ...options?.allowMigration === undefined ? {} : { allowMigration: options.allowMigration },
            ...options?.atSeq === undefined ? {} : { atSeq: options.atSeq },
        });
    }
    /**
     * Save a Manual fork child directly above its source in each order that lists the source:
     * the source's group or Ungrouped, and the flat list. An order that already saves the child keeps
     * its position. Owner disposal or a pending Workspace list suppresses the write.
     */
    placeFork(childId, sourceId) {
        const { items, pinnedSessionIds, archivedSessionIds, phase } = this.workspaces.list.getSnapshot();
        if (this.lifetime.signal.aborted || phase !== 'ready')
            return;
        this.view.placeForkOrder(childId, sourceId, pinOrderAccounts(items, sourceId), pinOrderSource(items, this.sessions.list.getSnapshot(), { pinnedSessionIds, archivedSessionIds }));
    }
    startSession(workspaceId, options) {
        const { agentPreset, ...draft } = options ?? {};
        const draftOptions = options === undefined ? undefined : draft;
        const initializeDraft = draftOptions !== undefined && (draftOptions.prompt !== undefined
            || (draftOptions.whenDraftExists ?? (draftOptions.clearPreviousDraft === true ? 'replace' : 'keep')) === 'replace');
        const workspace = this.workspaces.list.getSnapshot();
        const sessions = this.sessions.list.getSnapshot();
        const current = this.mainReference?.sessionId;
        const currentWorkspaceId = current === undefined
            ? undefined
            : workspace.items.find(item => item.sessionIds.includes(current))?.workspaceId;
        const recent = workspace.phase === 'ready' && sessions.phase === 'ready'
            ? recentWorkspace(workspace.items, sessions.byId)
            : undefined;
        const target = workspaceId ?? currentWorkspaceId ?? recent;
        if (target === undefined) {
            if (initializeDraft) {
                this.notify({ kind: 'createFailed', message: this.ctx.locale.bind('workspace')('draft.workspaceRequired') });
                return;
            }
            this.clearMain();
            return;
        }
        const opening = this.openWorkspace(target, initializeDraft ? (id) => {
            const binding = this.sessions.binding(id);
            if (binding === undefined)
                this.draftPreparationFailed();
            this.prepareDraft(binding, draftOptions);
        } : undefined, agentPreset === undefined ? {} : { agentPreset });
        void opening.catch((reason) => { console.warn('new session failed:', reason); });
    }
    prepareDraft(binding, options) {
        const conversation = this.ctx.get('conversation');
        if (conversation === undefined)
            this.draftPreparationFailed();
        if (conversation.input.requestDraftInitialization(binding, options) === 'blocked')
            this.draftPreparationFailed();
    }
    draftPreparationFailed() {
        const message = this.ctx.locale.bind('workspace')('draft.initializationFailed');
        this.notify({ kind: 'createFailed', message });
        throw new Error(message);
    }
    async archiveSession(sessionId, options = {}) {
        await this.workspaces.archiveSession(sessionId, options);
        if (this.mainReference?.sessionId === sessionId)
            this.clearMain();
    }
    async unarchiveSession(sessionId) {
        await this.workspaces.unarchiveSession(sessionId);
    }
    async archiveAllSessions(workspaceId) {
        const archived = await this.workspaces.archiveAllSessions(workspaceId);
        const current = this.mainReference?.sessionId;
        if (current !== undefined && archived.includes(current))
            this.clearMain();
        return archived;
    }
    async pinSession(sessionId) {
        await this.workspaces.pinSession(sessionId);
        const { items, pinnedSessionIds, archivedSessionIds } = this.workspaces.list.getSnapshot();
        this.view.pinSessionOrder(sessionId, pinOrderAccounts(items, sessionId), pinOrderSource(items, this.sessions.list.getSnapshot(), { pinnedSessionIds, archivedSessionIds }));
    }
    async unpinSession(sessionId) {
        await this.workspaces.unpinSession(sessionId);
    }
    async pickDirectory() {
        const result = await this.directoryPicker.pick();
        if (!result.ok)
            throw new Error(`directory picker failed: ${result.error.message}`);
        return result.value;
    }
    async listDirectory(path, signal) {
        const result = await this.directoryPicker.list(path, signal);
        if (!result.ok)
            throw new DirectoryBrowseError(result.error);
        return result.value;
    }
    async createDirectory(path, name) {
        const result = await this.directoryPicker.createDirectory(path, name);
        if (!result.ok)
            throw new DirectoryBrowseError(result.error);
        return result.value;
    }
    whenAccess(workspaceId, action, callback) {
        // `ctx.get` traces the service to the caller's Context, which then owns the controller.
        const access = this.ctx.get('remoteAccess');
        /* v8 ignore next -- this plugin injects remoteAccess, so the service is active while uiWorkspace is reachable. */
        if (access === undefined)
            throw new Error('ui-workspace: whenAccess requires the remoteAccess service');
        return access.whenResourceAccess('workspace', workspaceId, action, callback);
    }
    watchNavigation() {
        let initial = 'waiting';
        const reconcile = () => {
            if (this.lifetime.signal.aborted)
                return;
            if (this.clearArchivedCurrent())
                return;
            if (initial !== 'waiting' || this.restorationNavigation?.aborted === true)
                return;
            const workspace = this.workspaces.list.getSnapshot();
            const sessions = this.sessions.list.getSnapshot();
            if (workspace.phase !== 'ready' || sessions.phase !== 'ready')
                return;
            if (this.mainReference !== undefined) {
                initial = 'done';
                return;
            }
            initial = 'connecting';
            void this.restoreSelection(workspace, sessions).then(() => { initial = 'done'; }, (reason) => {
                if (this.lifetime.signal.aborted)
                    return;
                initial = 'waiting';
                console.warn('initial Session restoration failed:', reason);
            });
        };
        const disposeWorkspaces = this.workspaces.list.subscribe(reconcile);
        const disposeSessions = this.sessions.list.subscribe(reconcile);
        reconcile();
        return () => {
            this.lifetime.abort();
            disposeSessions();
            disposeWorkspaces();
        };
    }
    async restoreSelection(workspaces, sessions) {
        const saved = this.selection.getSnapshot();
        const navigation = AbortSignal.any([this.ctx.layout.beginNavigation(), this.lifetime.signal]);
        this.restorationNavigation = navigation;
        if (saved.subagentAddress !== undefined) {
            await this.replaceMain(saved.subagentAddress, navigation, 'preserve');
            return;
        }
        const summary = saved.sessionId === undefined ? undefined : sessions.byId[saved.sessionId];
        const workspace = summary === undefined ? undefined
            : workspaces.items.find(item => item.sessionIds.includes(summary.id));
        if (summary !== undefined && (!summary.blank || workspace === undefined || summary.formatStatus === 'migration-required')) {
            await this.replaceMain(summary.id, navigation, 'preserve');
            return;
        }
        let sessionId;
        if (summary !== undefined && workspace !== undefined && summary.cwd === this.mainFolder(workspace)
            && !workspaces.archivedSessionIds.includes(summary.id)) {
            sessionId = await this.restoreBlank(workspace.workspaceId, summary.id);
        }
        let target = workspace?.workspaceId ?? recentWorkspace(workspaces.items, sessions.byId);
        if (target === undefined && workspaces.items.length === 0 && sessions.ids.length === 0) {
            const prepared = await this.initializeDefaultWorkspace(navigation);
            if (navigation.aborted)
                return;
            target = prepared?.workspaceId;
        }
        if (sessionId === undefined && target !== undefined)
            sessionId = await this.connectWorkspace(target);
        if (sessionId !== undefined && !navigation.aborted) {
            await this.replaceMain(sessionId, navigation, 'preserve');
        }
    }
    async initializeDefaultWorkspace(signal) {
        try {
            return await this.workspaces.initializeDefault(signal);
        }
        catch (_error) {
            if (!signal.aborted)
                this.notify({ kind: 'defaultWorkspaceFailed' });
            return undefined;
        }
    }
    /** @returns true when an archived current selection was cleared. */
    clearArchivedCurrent() {
        const current = this.mainReference?.sessionId;
        if (current === undefined
            || !this.workspaces.list.getSnapshot().archivedSessionIds.includes(current))
            return false;
        this.clearMain();
        return true;
    }
    clearMain() {
        const previous = this.mainReference;
        this.mainReference = undefined;
        this.selection.set({});
        this.recentViews.show(undefined);
        previous?.release();
        this.ctx.layout.selectPanel(null);
    }
    async replaceMain(target, signal, panel, beforeOpen) {
        if (signal.aborted)
            return;
        const sessionId = typeof target === 'string' ? target : target.childSessionId;
        try {
            const ready = this.sessions.prepareOpen(sessionId, signal);
            if (ready !== true && !await ready)
                return;
        }
        catch (error) {
            if (!signal.aborted)
                this.notify({ kind: 'openFailed', message: creationFailureMessage(error) });
            return;
        }
        if (signal.aborted)
            return;
        const reference = this.sessions.retain(target, { source: 'mainView', facets: { conversation: true } });
        try {
            signal.throwIfAborted();
            beforeOpen?.(reference.sessionId);
            if (signal.aborted) {
                reference.release();
                return;
            }
            const subagentAddress = typeof target === 'string'
                ? this.sessions.subagentAddress(reference.sessionId)
                : target;
            this.selection.set({
                sessionId: reference.sessionId,
                ...(subagentAddress === undefined ? {} : { subagentAddress }),
            });
        }
        catch (error) {
            reference.release();
            throw error;
        }
        const previous = this.mainReference;
        this.mainReference = reference;
        // Both main references are held here, so the previous Session moves to the recent views without a gap.
        this.recentViews.show(reference.sessionId);
        previous?.release();
        if (panel === 'reveal')
            this.ctx.layout.selectPanel(null);
    }
}
/**
 * `error` as the Session Controller's creation failure, or undefined when it
 * is not one. Client plugin bundles do not share error-class identity, so the
 * name decides.
 */
function sessionCreateErrorOf(error) {
    return error instanceof Error && error.name === 'SessionCreateError' ? error : undefined;
}
/**
 * The words a failed Session creation is reported in: a Host refusal keeps its
 * stable code and message; any other failure keeps its own message.
 */
function creationFailureMessage(error) {
    const refused = sessionCreateErrorOf(error);
    if (refused !== undefined)
        return `${refused.rpcError.code}: ${refused.rpcError.message}`;
    return error instanceof Error ? error.message : String(error);
}
/** Stable tie-breaking follows Host Workspace order. */
function recentWorkspace(workspaces, sessions) {
    let selected;
    let selectedTime = Number.NEGATIVE_INFINITY;
    for (const workspace of workspaces) {
        let latest = Number.NEGATIVE_INFINITY;
        for (const sessionId of workspace.sessionIds) {
            const session = sessions[sessionId];
            if (session !== undefined)
                latest = Math.max(latest, session.updatedAt);
        }
        if (latest === Number.NEGATIVE_INFINITY)
            latest = Date.parse(workspace.createdAt);
        if (selected === undefined || latest > selectedTime) {
            selected = workspace.workspaceId;
            selectedTime = latest;
        }
    }
    return selected;
}
export { UiWorkspaceService };
