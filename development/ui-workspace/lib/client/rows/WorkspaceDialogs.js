// Generated from runtime/alpha3/compat/ui-workspace/src/client/rows/WorkspaceDialogs.tsx; edit the TypeScript source.
import { jsx as _jsx, Fragment as _Fragment, jsxs as _jsxs } from "react/jsx-runtime";
/** Workspace removal dialog, keyed by its captured request. */
import { useCallback, useEffect, useState } from 'react';
import { Button, Modal } from '@deepseek-ai/dsh-client-ui-primitives/client';
import css from './WorkspaceBrowser.module.css';
/** @param props - captured request, current Workspace list, and the deletion. @returns the confirmation dialog. */
export function WorkspaceDialogs({ request, workspaces, deleteWorkspace, settleWorkspaceAction, t }) {
    const [deleting, setDeleting] = useState(false);
    const [deleteCommittedId, setDeleteCommittedId] = useState(null);
    const [deleteError, setDeleteError] = useState(null);
    useEffect(() => {
        if (deleteCommittedId === null
            || workspaces.some(workspace => workspace.workspaceId === deleteCommittedId))
            return;
        setDeleting(false);
        setDeleteCommittedId(null);
        settleWorkspaceAction();
    }, [deleteCommittedId, workspaces, settleWorkspaceAction]);
    const closeDelete = useCallback(() => {
        if (deleting)
            return;
        settleWorkspaceAction();
        setDeleteError(null);
    }, [deleting, settleWorkspaceAction]);
    const confirmDelete = useCallback(() => {
        /* v8 ignore next -- the button is disabled while deleting. */
        if (deleting)
            return;
        setDeleting(true);
        setDeleteCommittedId(null);
        setDeleteError(null);
        deleteWorkspace(request.workspaceId).then(() => {
            // Keep the confirmation pending until this component has rendered the
            // committed list projection without the deleted id. Closing earlier
            // exposes one stale React frame to the next Create Workspace gesture.
            setDeleteCommittedId(request.workspaceId);
        }).catch((reason) => {
            setDeleting(false);
            setDeleteError(reason instanceof Error ? reason.message : String(reason));
        });
    }, [request.workspaceId, deleteWorkspace, deleting]);
    return (_jsxs(Modal, { open: true, onClose: closeDelete, closeLabel: t('close'), tone: "warning", title: t('delete.workspace'), description: t('delete.desc', { name: request.displayTitle }), footer: (_jsxs(_Fragment, { children: [_jsx(Button, { variant: "outline", disabled: deleting, onClick: closeDelete, children: t('cancel') }), _jsx(Button, { variant: "outline", className: css.deleteAction, disabled: deleting, onClick: confirmDelete, children: t('delete') })] })), children: [deleting && _jsx("div", { className: css.deleteStatus, role: "status", children: t('delete.pending') }), deleteError !== null && _jsx("div", { className: css.renameError, role: "alert", children: deleteError })] }));
}
