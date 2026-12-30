// Generated from runtime/alpha3/compat/ui-workspace/src/client/index.ts; edit the TypeScript source.
/**
 * Registers workspace browsing and selection in the sidebar, conversation and reusable picker.
 * Built-in actions use context menus. External React entries keep the Session menu slot.
 * @see [Session row actions](../../README.md#session-row-actions)
 */
import { IconEditOutlineRegular, IconTrashOutlineRegular, IconPinFillRegular, IconPinOutlineRegular, IconUnarchiveOutlineRegular, IconArchiveOutlineRegular, IconBranchOutlineRegular, IconCopyOutlineRegular, IconMailReadOutlineRegular, IconMailUnreadOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client';
import { SessionMenu } from "./session-actions/SessionMenu.js";
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store';
import { writeClipboard } from '@deepseek-ai/dsh-client-ui-primitives/client';
import { menuOpenStateFactory, } from "./contract/slots.js";
import { EditProjectDialog } from "./EditProjectDialog.js";
import { createWorkspaceShortcutControls, installWorkspaceShortcuts } from "./shortcuts.js";
import { UiWorkspaceService } from "./navigation.js";
import { createWorkspaceViewStore } from "./stores.js";
import { WorkspaceBrowser } from "./rows/WorkspaceBrowser.js";
import { ArchivedSessionDeleteDialog, ArchiveSessionRowButton, SessionArchiveConfirmDialog } from "./session-actions/ArchiveSession.js";
import { derive } from "./session-actions/derived.js";
import { registerSessionMenus } from "./session-actions/context-menus.js";
import { PinSessionRowButton } from "./session-actions/PinSession.js";
import { SessionRenameDialog } from "./session-actions/RenameSession.js";
import { RowActionToast } from "./session-actions/RowActionToast.js";
import { registerToasts } from "./toast/register.js";
import { WorkspacePicker, WorkspacePickerFactory } from "./WorkspacePicker.js";
import { en, ja, es, fr, de, ru, pt, zh } from "./locales.js";
/** Dictionary namespace owned by this plugin. */
const NS = 'workspace';
async function deleteArchivedSession(remote, sessionId) {
    try {
        const result = await remote.session.purgeArchivedConversation({ sessionId });
        if (!result.ok)
            return { ok: false, error: result.error.message };
        return { ok: true };
    }
    catch {
        return { ok: false };
    }
}
/**
 * Required services (cordis fiber inject). The target slots are declared by
 * the ui-sidebar / ui-conversation applies, whose activation order relative
 * to this one is NOT constrained: dsh.client.inject edges are informational
 * (loading/prefetch metadata, never apply sequencing) and neither owner
 * provides a waitable service. apply therefore depends on each slot
 * declaration through `slots.inject()` instead of assuming order.
 * `uiSession:sessionStatus` provides the `useSessionStatus` hook the browser rows render with, so the plugin unloads
 * and reloads with it.
 */
export const inject = ['contextMenus',
    'slots', 'sessions', 'workspaces', 'locale', 'remote', 'remote:directoryPicker', 'layout', 'shortcuts', 'remoteAccess',
    'uiSession', 'uiSession:sessionStatus', 'remote:session',
];
/**
 * Register the browser and picker once their slot declarations are on the
 * ledger. Inject factories return plain callbacks; data reads use the
 * framework's global hooks.
 * @param ctx - client root context.
 * @param config - Host-synced navigation configuration.
 */
export function apply(ctx, config) {
    const sessions = ctx.get('sessions');
    const workspaces = ctx.get('workspaces');
    // One viewing-store instance, created here as ui-layout does for its layout
    // store: the browser declares the handle, and the UiWorkspace service writes
    // view order through the same instance the renderer hands the browser.
    const viewHandle = createWorkspaceViewStore();
    const viewInstance = viewHandle.create();
    const viewStore = { ...viewHandle, create: () => viewInstance };
    const rowToast = createSnapshotStore(null);
    let toastSeq = 0;
    const notify = (toast) => { rowToast.set({ ...toast, seq: ++toastSeq }); };
    // The Edit workspace dialog answers one request at a time; a later request replaces an open one.
    const editProjectRequest = createSnapshotStore(null);
    const requestProjectEdit = (workspaceId) => {
        if (!ctx.remoteAccess.source('workspace', workspaceId, 'workspace/rename').getSnapshot())
            return;
        editProjectRequest.set(workspaceId);
    };
    const uiWorkspace = new UiWorkspaceService(ctx, ctx.remote.directoryPicker, workspaces, sessions, viewInstance.actions, notify, config.recentViewLimit, requestProjectEdit);
    ctx.slots.provideRoot({
        hooks: { workspaces: workspaces.list },
        keyedHooks: {
            workspaceAccess: (workspaceId, action) => action === undefined
                ? undefined
                : ctx.remoteAccess.source('workspace', workspaceId, action),
        },
    });
    ctx.effect(() => ctx.locale.register(NS, { zh, en, ja, es, fr, de, ru, pt }), 'ui-workspace: dictionaries');
    const shortcutControls = createWorkspaceShortcutControls();
    const searchSessions = (request, signal) => sessions.searchStream(request, signal);
    // Stable per-surface occupancy sources (the renderer's hook cache keys by
    // source identity): true while the surface's directory-flow hole is filled.
    const flowSource = (hole) => ({
        getSnapshot: () => ctx.slots.entries(hole).length > 0,
        subscribe: listener => ctx.slots.subscribe(hole, listener),
    });
    const browserFlowSource = flowSource('sidebar.workspaces.directoryFlow');
    const presentationSource = flowSource('sidebar.workspaces.presentation');
    // The header renders its action list, and makes room for it, only while the list holds an entry.
    const headerActionCount = {
        getSnapshot: () => ctx.slots.entries('sidebar.workspaces.header.action').length,
        subscribe: listener => ctx.slots.subscribe('sidebar.workspaces.header.action', listener),
    };
    const hostInfo = {
        getSnapshot: () => ctx.remote.$host,
        subscribe: listener => ctx.on('connection/reset', listener),
    };
    const pickerFlowSource = flowSource('conversation.hero.workspace.directoryFlow');
    const factoryFlowSource = flowSource('workspace.picker.directoryFlow');
    const dialogsFlowSource = flowSource('workspace.dialogs.directoryFlow');
    const openSession = (sessionId) => {
        uiWorkspace.openSession(sessionId);
    };
    // Registry-global sets as Sets, rebuilt only when the Workspace snapshot changes.
    const pinnedSet = derive(workspaces.list, snapshot => new Set(snapshot.pinnedSessionIds));
    const archivedSet = derive(workspaces.list, snapshot => new Set(snapshot.archivedSessionIds));
    const markSession = (sessionId, unread) => {
        ctx.uiSession.sessionStatus.mark(sessionId, unread).catch(() => { notify({ kind: 'readingFailed' }); });
    };
    // Plugin-private facts the row actions and their overlay surfaces share:
    // the pending rename request and the notice on display. Each business
    // writes through its own injected callback and the surface reads through
    // its bound hook.
    const renameRequest = derive(shortcutControls.state, state => state.renameTarget);
    const archiveRequest = createSnapshotStore(null);
    const archivedSessionDeleteRequest = createSnapshotStore(null);
    const requestArchivedSessionDelete = (sessionId, displayTitle) => {
        if (archivedSessionDeleteRequest.getSnapshot() === null) {
            archivedSessionDeleteRequest.set({ sessionId, displayTitle, status: 'confirm' });
        }
    };
    const archivedSessionDeleteDialogInjected = () => ({
        hooks: { archivedSessionDeleteRequest },
        cancelArchivedSessionDelete: () => {
            if (archivedSessionDeleteRequest.getSnapshot()?.status !== 'deleting')
                archivedSessionDeleteRequest.set(null);
        },
        confirmArchivedSessionDelete: async () => {
            const request = archivedSessionDeleteRequest.getSnapshot();
            if (request === null || request.status === 'deleting')
                return;
            const { sessionId, displayTitle } = request;
            archivedSessionDeleteRequest.set({ sessionId, displayTitle, status: 'deleting' });
            const result = await deleteArchivedSession(ctx.remote, sessionId);
            archivedSessionDeleteRequest.set(result.ok ? null : { sessionId, displayTitle, status: 'error', error: result.error });
        },
    });
    const requestSessionRename = shortcutControls.rename;
    const unarchiveSession = (sessionId) => {
        uiWorkspace.unarchiveSession(sessionId).catch((reason) => {
            console.warn('session unarchive rejected:', reason);
        });
    };
    const renameSession = async (sessionId, title) => {
        const result = await sessions.using(sessionId, { source: 'workspaceOperation' }, reference => reference.binding.session.rename(title));
        if (!result.ok)
            throw new Error(result.error.message);
    };
    const pinInjected = () => ({
        hooks: { pinned: pinnedSet, archived: archivedSet },
        // Pin failures surface as a notice: nothing else on the surface moves, so
        // a silent failure would read as a dead action.
        pinSession: (sessionId) => {
            uiWorkspace.pinSession(sessionId).catch(() => { notify({ kind: 'pinFailed' }); });
        },
        unpinSession: (sessionId) => {
            uiWorkspace.unpinSession(sessionId).catch(() => { notify({ kind: 'unpinFailed' }); });
        },
    });
    ctx.on('workspace/archive-followup-failed', (sessionId, text) => {
        if (archivedSet.getSnapshot().has(sessionId))
            notify({ kind: 'archived', sessionId, message: text, tone: 'warning' });
    });
    ctx.on('workspace/archive-followup-settled', (sessionId) => {
        if (archivedSet.getSnapshot().has(sessionId))
            notify({ kind: 'archived', sessionId });
    });
    const archiveNotice = async (sessionId, kind) => {
        let message;
        try {
            message = await ctx.waterfall('workspace/archive-notice', sessionId, () => Promise.resolve(undefined));
        }
        catch (error) {
            console.warn('session archive notice unavailable:', error);
        }
        notify({ kind, sessionId, ...message === undefined ? {} : { message: message.text, tone: message.tone } });
    };
    const archiveInjected = () => ({
        hooks: { archived: archivedSet },
        // Archive preserves the log and the account position, so a quiet Session
        // needs no confirmation; the notice offers undo and the archived filter.
        // The Host's refusal for running work is the one case that asks first:
        // the confirmation names that work and offers to stop it.
        archiveSession: (sessionId) => {
            uiWorkspace.archiveSession(sessionId).then(() => archiveNotice(sessionId, 'archived')).catch((reason) => {
                const activity = activeSessionRefusal(reason);
                if (activity === undefined) {
                    console.warn('session archive rejected:', reason);
                    return;
                }
                const displayTitle = sessions.list.getSnapshot().byId[sessionId]?.displayTitle ?? sessionId;
                archiveRequest.set({ sessionId, displayTitle, activity });
            });
        },
        unarchiveSession,
    });
    installWorkspaceShortcuts(ctx, uiWorkspace, shortcutControls, archiveInjected().archiveSession, (reason) => { notify({ kind: 'shortcutForkFailed', reason }); }, markSession);
    const archiveConfirmInjected = () => ({
        hooks: { archiveRequest },
        settleSessionArchive: () => { archiveRequest.set(null); },
        stopAndArchiveSession: async (sessionId) => {
            await uiWorkspace.archiveSession(sessionId, { stopActivity: true });
            await archiveNotice(sessionId, 'stoppedAndArchived');
        },
    });
    const forkInjected = () => ({
        forkSession: (sessionId) => {
            uiWorkspace.forkSession(sessionId, (childId) => {
                ctx.get('productAnalytics')?.track('branch_session_click', { session_id: childId, parent_session_id: sessionId, click_position: 'sidebar' });
            }, { allowMigration: false }).catch((error) => {
                if (error instanceof Error && error.name === 'SessionForkError'
                    && error.rpcError.code === 'session/migration-required') {
                    notify({ kind: 'forkRequiresOpen', sessionId });
                }
            });
        },
    });
    const sessionIdInjected = () => ({
        copySessionId: async (sessionId) => {
            const copied = await writeClipboard(sessionId);
            notify({ kind: copied ? 'sessionIdCopied' : 'sessionIdCopyFailed' });
        },
    });
    const renameInjected = () => ({ requestSessionRename });
    const renameDialogInjected = () => ({
        hooks: { renameRequest },
        settleSessionRename: shortcutControls.closeRename,
        renameSession,
    });
    const toastActions = {
        undoArchive: unarchiveSession,
        showArchived: () => { viewInstance.actions.setArchivedFilter('show'); },
        openForkSource: (sessionId) => {
            if (workspaces.list.getSnapshot().archivedSessionIds.includes(sessionId)) {
                notify({ kind: 'archivedNotOpenable' });
                return;
            }
            openSession(sessionId);
        },
    };
    registerToasts(ctx, viewStore, toastActions);
    const rowToastInjected = () => ({
        hooks: { toast: rowToast },
        dismissToast: () => { rowToast.set(null); },
    });
    const workspaceActionRequest = createSnapshotStore(null);
    const requestWorkspaceDelete = (workspaceId, displayTitle) => {
        const workspace = workspaces.list.getSnapshot().items.find(row => row.workspaceId === workspaceId);
        if (workspace === undefined || !ctx.remoteAccess.source('workspace', workspaceId, 'workspace/delete').getSnapshot())
            return;
        workspaceActionRequest.set({ action: 'delete', workspaceId, displayTitle });
    };
    const editProjectInjected = () => ({
        hooks: {
            editProjectRequest, directoryFlow: dialogsFlowSource, hostInfo,
            environments: workspaces.environments, unavailableDirectories: workspaces.unavailableDirectories,
        },
        settleEditProject: () => { editProjectRequest.set(null); },
        checkFolders: (resources) => { void workspaces.checkResources(resources); },
        saveProject: async ({ workspaceId, defaultEnvironmentId }, change) => {
            if (change.title !== undefined)
                await workspaces.rename(workspaceId, change.title);
            if (change.resources === undefined)
                return;
            await workspaces.updateEnvironment(defaultEnvironmentId, change.resources);
            // A blank Session stays in the folder it was created in, so the New Session page moves to the main folder.
            uiWorkspace.realignBlank(workspaceId);
        },
    });
    ctx.slots.inject('contextMenu.icon', function* () {
        for (const [key, Icon] of Object.entries({
            'workspace.rename': IconEditOutlineRegular, 'workspace.delete': IconTrashOutlineRegular,
            'workspace.pin': IconPinOutlineRegular, 'workspace.unpin': IconPinFillRegular,
            'workspace.archive': IconArchiveOutlineRegular, 'workspace.unarchive': IconUnarchiveOutlineRegular,
            'workspace.fork': IconBranchOutlineRegular, 'workspace.copy': IconCopyOutlineRegular,
            'workspace.markRead': IconMailReadOutlineRegular, 'workspace.markUnread': IconMailUnreadOutlineRegular,
        }))
            yield ctx.slots.register({ name: 'contextMenu.icon', key }, Icon);
    });
    ctx.effect(() => ctx.contextMenus.register({
        id: 'workspace.edit', target: 'workspace', order: 100,
        resolve: ({ workspaceId }) => ctx.remoteAccess.source('workspace', workspaceId, 'workspace/rename').getSnapshot()
            ? [{ id: 'edit', label: ctx.locale.bind(NS)('project.edit'), icon: { key: 'workspace.rename' }, run: () => { requestProjectEdit(workspaceId); } }] : [],
    }), 'workspace: edit project menu action');
    ctx.effect(() => ctx.contextMenus.register({
        id: 'workspace.delete', target: 'workspace', order: 300,
        resolve: ({ workspaceId, displayTitle }) => ctx.remoteAccess.source('workspace', workspaceId, 'workspace/delete').getSnapshot()
            ? [{ id: 'delete', label: ctx.locale.bind(NS)('delete.workspace'), icon: { key: 'workspace.delete' }, danger: true, separatorBefore: true,
                    run: () => { requestWorkspaceDelete(workspaceId, displayTitle); } }] : [],
    }), 'workspace: delete menu action');
    // Archives every unarchived Session of the Workspace regardless of the current
    // list filter; a Host refusal for running work archives none of them.
    const archiveAllSessions = (workspaceId) => {
        uiWorkspace.archiveAllSessions(workspaceId).then((archived) => {
            notify({ kind: 'workspaceSessionsArchived', count: archived.length });
            if (archived.length > 0)
                ctx.emit('workspace/sessions-archived', archived);
        }).catch((reason) => {
            // Client plugin bundles do not share error-class identity, so the check goes by name.
            const failure = reason instanceof Error && reason.name === 'WorkspaceArchiveError'
                ? reason.rpcError
                : undefined;
            if (failure?.code === 'workspace/sessions-active') {
                notify({ kind: 'workspaceSessionsActive', count: failure.details.sessions.length });
                return;
            }
            console.warn('workspace sessions archive rejected:', reason);
            notify({ kind: 'workspaceSessionsArchiveFailed' });
        });
    };
    ctx.effect(() => ctx.contextMenus.register({
        id: 'workspace.archiveAllSessions', target: 'workspace', order: 250,
        resolve: ({ workspaceId }) => {
            if (!ctx.remoteAccess.source('workspace', workspaceId, 'workspace/archiveAllSessions').getSnapshot())
                return [];
            const snapshot = workspaces.list.getSnapshot();
            const archived = new Set(snapshot.archivedSessionIds);
            const members = snapshot.items.find(row => row.workspaceId === workspaceId)?.sessionIds ?? [];
            return [{ id: 'archiveAllSessions', label: ctx.locale.bind(NS)('menu.archiveAllSessions'),
                    icon: { key: 'workspace.archive' }, disabled: members.every(id => archived.has(id)),
                    run: () => { archiveAllSessions(workspaceId); } }];
        },
    }), 'workspace: archive sessions menu action');
    const browserInjected = () => ({
        settleWorkspaceAction: () => { workspaceActionRequest.set(null); },
        // Explicit group actions keep their target; unscoped New Session inherits
        // the current Session Workspace before the recent-Workspace fallback.
        startSession: (workspaceId, options) => { uiWorkspace.startSession(workspaceId, options); },
        open: openSession,
        searchSessions,
        refreshSessionList: () => sessions.refresh(),
        searchResultLimit: sessions.searchResultLimit,
        requestSessionRename,
        notifyArchivedNotOpenable: () => { notify({ kind: 'archivedNotOpenable' }); },
        deleteWorkspace: async (workspaceId) => { await workspaces.delete(workspaceId); },
        insertWorkspaceBefore: async (workspaceId, beforeWorkspaceId) => {
            await workspaces.insertBefore(workspaceId, beforeWorkspaceId);
        },
        unarchiveSession: async (sessionId) => { await uiWorkspace.unarchiveSession(sessionId); },
        createWorkspace: input => workspaces.create(input),
        requestSearch: shortcutControls.search,
        requestAddWorkspace: shortcutControls.add,
        closeAddWorkspace: shortcutControls.closeAdd,
        setDirectoryBusy: shortcutControls.directoryBusy,
        hooks: { workspaceActionRequest, contextMenuOpener: ctx.contextMenus.opener, directoryFlow: browserFlowSource, hostInfo,
            headerActionCount, presentation: presentationSource,
            searchRetryMs: config.searchRetryMs, searchRetryMaxMs: config.searchRetryMaxMs,
            workspaceShortcuts: shortcutControls.state, shortcuts: ctx.shortcuts.catalog },
    });
    const pickerInjected = (directoryFlow) => () => ({
        createWorkspace: input => workspaces.create(input),
        hooks: { directoryFlow },
    });
    // Each registration declares its owned children in the same call; slot
    // injection follows both the owner and declaration HMR lifetimes.
    ctx.slots.inject('sidebar.workspaces', () => ctx.slots.register({
        name: 'sidebar.workspaces',
        children: {
            'sidebar.workspaces.directoryFlow': { kind: 'single', scope: 'root' },
            'sidebar.workspaces.header.action': { kind: 'list', scope: 'root' },
            'sidebar.workspaces.before': { kind: 'list', scope: 'root' },
            'sidebar.workspaces.presentation': { kind: 'single', scope: 'root' },
            'sidebar.workspaces.session.row.action': { kind: 'list', scope: 'root' },
            'sidebar.session.row.leading': { kind: 'list', scope: 'root', inline: true },
            'sidebar.session.row.trailing': { kind: 'list', scope: 'root', inline: true },
            'sidebar.session.row.hover': { kind: 'list', scope: 'root' },
        },
        store: viewStore,
        inject: browserInjected,
        locale: NS,
    }, WorkspaceBrowser));
    ctx.slots.inject('contextMenu.content', () => ctx.slots.register({
        name: 'contextMenu.content', key: 'session',
        children: { 'sidebar.workspaces.session.menu.item': {
                kind: 'list', scope: 'root', inject: { hooks: { menuOpenState: menuOpenStateFactory, shortcuts: ctx.shortcuts.catalog } },
            } },
    }, SessionMenu));
    registerSessionMenus(ctx, {
        ...pinInjected(), ...archiveInjected(), ...renameInjected(), ...forkInjected(), ...sessionIdInjected(),
        markSession, requestArchivedSessionDelete,
    });
    ctx.slots.inject('sidebar.workspaces.session.row.action', function* () {
        yield ctx.slots.register({ name: 'sidebar.workspaces.session.row.action', id: 'archive', order: 100, locale: NS, inject: archiveInjected }, ArchiveSessionRowButton);
        yield ctx.slots.register({ name: 'sidebar.workspaces.session.row.action', id: 'pin', order: 200, locale: NS, inject: pinInjected }, PinSessionRowButton);
    });
    // The surfaces the actions raise live in the frame-wide layer: they must
    // outlive the row menu the action sat in.
    ctx.slots.inject('shell.overlay', function* () {
        yield ctx.slots.register({
            name: 'shell.overlay', id: 'workspace.session-rename', locale: NS, inject: renameDialogInjected,
        }, SessionRenameDialog);
        yield ctx.slots.register({
            name: 'shell.overlay', id: 'workspace.session-archive', locale: NS, inject: archiveConfirmInjected,
        }, SessionArchiveConfirmDialog);
        yield ctx.slots.register({
            name: 'shell.overlay', id: 'workspace.delete-archived-session', locale: NS, inject: archivedSessionDeleteDialogInjected,
        }, ArchivedSessionDeleteDialog);
        yield ctx.slots.register({
            name: 'shell.overlay', id: 'workspace.row-toast', inject: rowToastInjected,
            children: { 'workspace.toast': { kind: 'keyed', scope: 'root' } },
        }, RowActionToast);
        yield ctx.slots.register({
            name: 'shell.overlay', id: 'workspace.edit-project', locale: NS, inject: editProjectInjected,
            children: { 'workspace.dialogs.directoryFlow': { kind: 'single', scope: 'root' } },
        }, EditProjectDialog);
    });
    ctx.slots.inject('conversation.hero.workspace', () => ctx.slots.register({
        name: 'conversation.hero.workspace',
        children: { 'conversation.hero.workspace.directoryFlow': { kind: 'single', scope: 'root' } },
        inject: pickerInjected(pickerFlowSource),
        locale: NS,
    }, WorkspacePicker));
    // The reusable picker depends on no other declaration, so the definition
    // and its directory-flow hole live for this plugin's lifetime.
    ctx.slots.registerFactory({
        name: 'workspace.picker',
        scope: 'root',
        children: { 'workspace.picker.directoryFlow': { kind: 'single', scope: 'root' } },
        inject: pickerInjected(factoryFlowSource),
        locale: NS,
    }, WorkspacePickerFactory);
}
/**
 * The activity a Host `workspace/session-active` refusal reported, or nothing
 * for any other failure. The class identity check goes by name: client plugin
 * bundles do not share error-class identity.
 */
function activeSessionRefusal(reason) {
    if (!(reason instanceof Error) || reason.name !== 'WorkspaceArchiveError')
        return undefined;
    const { rpcError } = reason;
    return rpcError.code === 'workspace/session-active' ? rpcError.details.activity : undefined;
}
