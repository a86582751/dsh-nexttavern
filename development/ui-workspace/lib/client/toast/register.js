// Generated from runtime/alpha3/compat/ui-workspace/src/client/toast/register.ts; edit the TypeScript source.
import { assertNever } from '@deepseek-ai/dsh-util-values';
import { ArchiveToastEntry, ToastEntry, WorkspaceToast } from "./Toast.js";
/** Register notice presentations with their business-owned display fields and actions.
 * @param ctx - Workspace plugin context.
 * @param viewStore - Viewing store, read only by archive notices.
 * @param actions - Archive and source-opening callbacks.
 */
export function registerToasts(ctx, viewStore, actions) {
    // One mapping serves every archive notice: a single Session offers undo, while a Workspace
    // archive reports only its count because each Session is restored individually.
    const archiveInjected = () => ({
        display: (notice, t, dismiss) => {
            switch (notice.kind) {
                case 'archived':
                case 'stoppedAndArchived':
                    return {
                        text: notice.message ?? t(`toast.${notice.kind}`), tone: notice.tone ?? 'success', holdMs: 6000,
                        actions: [{ label: t('toast.archivedUndo'), onClick: () => { dismiss(); actions.undoArchive(notice.sessionId); } }],
                    };
                case 'workspaceSessionsArchived':
                    return {
                        text: t(notice.count === 1 ? 'toast.workspaceSessionsArchived.one' : 'toast.workspaceSessionsArchived.other', { n: notice.count }),
                        tone: 'success', holdMs: 6000,
                    };
                /* v8 ignore next 2 -- closed-union backstop. */
                default:
                    return assertNever(notice, 'archive notice');
            }
        },
        filterAction: (notice, t, dismiss) => ({
            prefix: t(notice.kind === 'workspaceSessionsArchived' ? 'toast.workspaceSessionsArchivedFilter' : 'toast.archivedOr'),
            label: t('toast.archivedFilter'),
            onClick: () => { dismiss(); actions.showArchived(); },
        }),
    });
    ctx.slots.registerFactory({ name: 'workspace.toast.content', scope: 'root' }, WorkspaceToast);
    ctx.slots.inject('workspace.toast', function* () {
        yield ctx.slots.register({
            name: 'workspace.toast', key: 'readingFailed', locale: 'workspace',
            inject: () => ({
                display: (_notice, t) => ({ text: t('toast.readingFailed'), tone: 'warning' }),
            }),
        }, (ToastEntry));
        yield ctx.slots.register({
            name: 'workspace.toast', key: 'sessionIdCopied', locale: 'workspace',
            inject: () => ({
                display: (_notice, t) => ({ text: t('toast.sessionIdCopied'), tone: 'success' }),
            }),
        }, (ToastEntry));
        yield ctx.slots.register({
            name: 'workspace.toast', key: 'sessionIdCopyFailed', locale: 'workspace',
            inject: () => ({
                display: (_notice, t) => ({ text: t('toast.sessionIdCopyFailed'), tone: 'warning' }),
            }),
        }, (ToastEntry));
        yield ctx.slots.register({
            name: 'workspace.toast', key: 'pinFailed', locale: 'workspace',
            inject: () => ({
                display: (_notice, t) => ({ text: t('toast.pinFailed'), tone: 'warning' }),
            }),
        }, (ToastEntry));
        yield ctx.slots.register({
            name: 'workspace.toast', key: 'unpinFailed', locale: 'workspace',
            inject: () => ({
                display: (_notice, t) => ({ text: t('toast.unpinFailed'), tone: 'warning' }),
            }),
        }, (ToastEntry));
        yield ctx.slots.register({
            name: 'workspace.toast', key: 'archivedNotOpenable', locale: 'workspace',
            inject: () => ({
                display: (_notice, t) => ({ text: t('toast.archivedNotOpenable'), tone: 'warning' }),
            }),
        }, (ToastEntry));
        yield ctx.slots.register({
            name: 'workspace.toast', key: 'defaultWorkspaceFailed', locale: 'workspace',
            inject: () => ({
                display: (_notice, t) => ({ text: t('defaultWorkspace.failed'), tone: 'warning' }),
            }),
        }, (ToastEntry));
        yield ctx.slots.register({
            name: 'workspace.toast', key: 'shortcutForkFailed', locale: 'workspace',
            inject: () => ({
                display: (notice, t) => ({
                    text: t(notice.reason === 'unavailable' ? 'shortcut.noCompletedTurn' : 'shortcut.forkFailed'), tone: 'plain',
                }),
            }),
        }, (ToastEntry));
        yield ctx.slots.register({
            name: 'workspace.toast', key: 'createFailed', locale: 'workspace',
            inject: () => ({
                display: (notice, t) => ({ text: t('toast.createFailed', { message: notice.message }), tone: 'warning', holdMs: 6000 }),
            }),
        }, (ToastEntry));
        yield ctx.slots.register({
            name: 'workspace.toast', key: 'openFailed', locale: 'workspace',
            inject: () => ({
                display: (notice, t) => ({ text: t('toast.openFailed', { message: notice.message }), tone: 'warning', holdMs: 6000 }),
            }),
        }, (ToastEntry));
        yield ctx.slots.register({
            name: 'workspace.toast', key: 'forkRequiresOpen', locale: 'workspace',
            inject: () => ({
                display: (notice, t, dismiss) => ({
                    text: t('toast.forkRequiresOpen'), tone: 'warning', holdMs: 6000,
                    actions: [{ label: t('toast.openForkSource'), onClick: () => { dismiss(); actions.openForkSource(notice.sessionId); } }],
                }),
            }),
        }, (ToastEntry));
        for (const key of ['archived', 'stoppedAndArchived', 'workspaceSessionsArchived']) {
            yield ctx.slots.register({
                name: 'workspace.toast', key, locale: 'workspace', store: viewStore, inject: archiveInjected,
            }, ArchiveToastEntry);
        }
        yield ctx.slots.register({
            name: 'workspace.toast', key: 'workspaceSessionsActive', locale: 'workspace',
            inject: () => ({
                display: (notice, t) => ({
                    text: t(notice.count === 1 ? 'toast.workspaceSessionsActive.one' : 'toast.workspaceSessionsActive.other', { n: notice.count }),
                    tone: 'warning', holdMs: 6000,
                }),
            }),
        }, (ToastEntry));
        yield ctx.slots.register({
            name: 'workspace.toast', key: 'workspaceSessionsArchiveFailed', locale: 'workspace',
            inject: () => ({
                display: (_notice, t) => ({ text: t('toast.workspaceSessionsArchiveFailed'), tone: 'warning' }),
            }),
        }, (ToastEntry));
    });
}
