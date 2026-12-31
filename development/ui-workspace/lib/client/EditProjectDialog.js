// Generated from runtime/alpha3/compat/ui-workspace/src/client/EditProjectDialog.tsx; edit the TypeScript source.
import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
/**
 * The Edit workspace dialog, answered from one pending request: a Workspace's name
 * and its folders. The folders are the resources of the environment the
 * Workspace owns, the main folder first. Saving writes a changed name to the
 * Workspace and a changed list to that environment.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState, } from 'react';
import { Button, IconCloseOutlineRegular, IconFolderCloseRegular, IconPlusOutlineRegular, IconWarningTriangleOutlineRegular, Modal, Tooltip, } from '@deepseek-ai/dsh-client-ui-primitives/client';
import { workspaceDisplayTitle } from '@deepseek-ai/dsh-api-workspace-controller/default-workspace';
import { abbreviateHomePath, pathPartsOf } from '@deepseek-ai/dsh-util-workspace-path';
import css from './EditProjectDialog.module.css';
const ROOT = /^(?:[/\\]|[A-Za-z]:[/\\])$/;
/**
 * The kind of a refused save, chosen by the Host's failure code. The class
 * identity check goes by name: client plugin bundles do not share
 * error-class identity.
 */
function failureOf(reason) {
    const code = reason instanceof Error && reason.name === 'WorkspaceCommandError'
        ? reason.rpcError.code
        : undefined;
    if (code === 'workspace/environment-resources-invalid')
        return { kind: 'foldersInvalid' };
    if (code === 'workspace/not-found' || code === 'workspace/environment-not-found')
        return { kind: 'gone' };
    return { kind: 'saveFailed' };
}
/**
 * The words of the error line. A refused folder list points at the rows marked unavailable when the Host
 * reported one of the listed folders so.
 */
function errorText(error, anyUnavailable, t) {
    if (error.kind === 'pick')
        return error.message;
    if (error.kind === 'foldersInvalid' && anyUnavailable)
        return t('project.error.foldersUnavailable');
    return t(`project.error.${error.kind}`);
}
/** A folder as its name and its parent folder, with the account home shown as `~`. */
function folderParts(path, home) {
    const { directory, name } = pathPartsOf(abbreviateHomePath(path, home));
    return { name, parent: ROOT.test(directory) ? directory : directory.replace(/[/\\]+$/, '') };
}
/** One list of resources as text: every resource's kind and path, in order. NUL occurs in neither. */
function resourceListKey(resources) {
    return resources.map(resource => `${resource.kind}\0${resource.path}`).join('\0');
}
/** Whether two resource lists hold the same resources in the same order. */
function sameResources(left, right) {
    return resourceListKey(left) === resourceListKey(right);
}
/**
 * Render the Edit workspace dialog of the Workspace the pending request names.
 * @param props - the pending request, the list and access hooks, the write, and the locale seat.
 * @returns the dialog, or null while nothing is asked for or the asked-for Workspace is not listed.
 */
export function EditProjectDialog(props) {
    const workspaceId = props.useEditProjectRequest(value => value);
    const project = props.useWorkspaces(snapshot => snapshot.items.find(item => item.workspaceId === workspaceId));
    // A Workspace deleted while its dialog is open leaves nothing to edit.
    if (project === undefined)
        return null;
    // The key remounts the form per Workspace, so one Workspace's draft never seeds the next.
    return _jsx(ProjectForm, { ...props, project: project }, project.workspaceId);
}
/** One folder of the Workspace being edited, with its place in the list. */
function FolderRow({ path, home, main, sole, editable, unavailable, busy, onMakeMain, onRemove, t }) {
    const { name, parent } = folderParts(path, home);
    const makeMain = useCallback(() => { onMakeMain(path); }, [onMakeMain, path]);
    const remove = useCallback(() => { onRemove(path); }, [onRemove, path]);
    return (_jsxs("li", { className: css.folderRow, "data-project-folder": "", "data-unavailable": unavailable ? '' : undefined, children: [_jsx("span", { className: css.folderIcon, "aria-hidden": "true", children: unavailable ? _jsx(IconWarningTriangleOutlineRegular, { size: 16 }) : _jsx(IconFolderCloseRegular, { size: 16 }) }), _jsxs("span", { className: css.folder, title: path, children: [_jsx("span", { className: css.folderName, children: name }), unavailable
                        ? _jsx("span", { className: css.unavailable, title: t('project.folder.unavailableReason'), children: t('project.folder.unavailable') })
                        : parent !== '' && _jsx("span", { className: css.folderParent, children: parent })] }), main && !sole && _jsx("span", { className: css.mainTag, children: t('project.folder.main') }), !main && editable && (_jsx(Button, { size: "sm", disabled: busy || unavailable, onClick: makeMain, children: t('project.folder.makeMain') })), editable && (_jsx(Tooltip, { label: t('project.folder.remove', { name }), side: "bottom", delayMs: 500, portal: true, children: _jsx(Button, { size: "sm", className: css.removeFolder, "aria-label": t('project.folder.remove', { name }), disabled: busy || sole, onClick: remove, children: _jsx(IconCloseOutlineRegular, { size: 14 }) }) }))] }));
}
/** The name field and the folder list of one Workspace, with the save that writes what changed. */
function ProjectForm({ project, useEnvironments, useHostInfo, useDirectoryFlow, useUnavailableDirectories, useRemoteAccess, renderSlot, saveProject, settleEditProject, checkFolders, t, }) {
    const savedResources = useEnvironments(list => list.find(row => row.environmentId === project.defaultEnvironmentId)?.resources);
    const home = useHostInfo(info => info.home);
    const flowAvailable = useDirectoryFlow(occupied => occupied);
    // The write names an environment and no Workspace, so the Host decides it on the global resource.
    const mayChangeFolders = useRemoteAccess('workspace/updateEnvironment');
    // An environment the list does not hold yet has no folder list to replace; the Workspace's main folder stands for it.
    const foldersEditable = mayChangeFolders && savedResources !== undefined;
    const listedFolders = useMemo(() => savedResources ?? [{ kind: 'dir', path: project.path }], [savedResources, project.path]);
    const shownTitle = workspaceDisplayTitle(project.title, t('workspace.defaultName'));
    // The name follows the Workspace until the first name edit, so a rename from elsewhere is shown and never written back.
    const [editedName, setEditedName] = useState(null);
    const draft = editedName ?? shownTitle;
    // The list follows the environment until the first folder edit. A stored resource keeps its kind through an
    // edit; a directory is the only kind, and another kind fails the `path` reads below at compile time.
    const [editedFolders, setEditedFolders] = useState(null);
    const folders = editedFolders ?? listedFolders;
    const [flowOpen, setFlowOpen] = useState(false);
    // An occupant that unloads mid-interaction leaves nobody to cancel: an open flow over an empty hole withdraws.
    useEffect(() => {
        if (flowOpen && !flowAvailable)
            setFlowOpen(false);
    }, [flowOpen, flowAvailable]);
    const unavailable = useUnavailableDirectories(paths => paths);
    // The check names no Workspace either, so the Host decides it on the global resource.
    const mayCheckFolders = useRemoteAccess('workspace/checkResources');
    // The Host watches no folder: the saved ones are checked as the dialog opens, when their list changes, and
    // whenever the window comes back to the front.
    useEffect(() => {
        if (!mayCheckFolders)
            return undefined;
        const check = () => { checkFolders(listedFolders); };
        check();
        window.addEventListener('focus', check);
        return () => { window.removeEventListener('focus', check); };
    }, [checkFolders, listedFolders, mayCheckFolders]);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState(null);
    const composing = useRef(false);
    const foldersLabelId = useId();
    const trimmed = draft.trim();
    // An untouched field shows the localized label of an automatically titled Workspace, so either spelling is the title it has.
    const titleChanged = trimmed !== project.title && trimmed !== shownTitle;
    const foldersChanged = !sameResources(folders, listedFolders);
    const blocked = saving || trimmed === '';
    const close = useCallback(() => {
        if (!saving)
            settleEditProject();
    }, [saving, settleEditProject]);
    const save = useCallback(() => {
        if (blocked)
            return;
        if (!titleChanged && !foldersChanged) {
            settleEditProject();
            return;
        }
        setSaving(true);
        setError(null);
        saveProject(project, {
            ...titleChanged ? { title: trimmed } : {},
            ...foldersChanged ? { resources: folders } : {},
        }).then(settleEditProject, (reason) => {
            const failure = failureOf(reason);
            setSaving(false);
            setError(failure);
            // A refused list names a folder the Host does not have: the check marks which, also one this dialog added.
            if (failure.kind === 'foldersInvalid' && mayCheckFolders)
                checkFolders(folders);
        });
    }, [blocked, checkFolders, folders, foldersChanged, mayCheckFolders, project, saveProject, settleEditProject, titleChanged, trimmed]);
    const selectName = useCallback((event) => { event.target.select(); }, []);
    const changeName = useCallback((event) => {
        setEditedName(event.target.value);
        setError(null);
    }, []);
    const startComposition = useCallback(() => { composing.current = true; }, []);
    const endComposition = useCallback(() => { composing.current = false; }, []);
    const saveOnEnter = useCallback((event) => {
        // Enter that confirms an input-method candidate is not a save.
        if (event.key !== 'Enter' || composing.current)
            return;
        event.preventDefault();
        save();
    }, [save]);
    const changeFolders = useCallback((next) => {
        setEditedFolders(next);
        setError(null);
    }, []);
    const makeMain = useCallback((path) => {
        changeFolders([...folders.filter(other => other.path === path), ...folders.filter(other => other.path !== path)]);
    }, [changeFolders, folders]);
    const removeFolder = useCallback((path) => {
        changeFolders(folders.filter(other => other.path !== path));
    }, [changeFolders, folders]);
    const openFlow = useCallback(() => { setFlowOpen(true); }, []);
    const addPicked = useCallback((path) => {
        setFlowOpen(false);
        setError(null);
        // A folder picked twice is listed once. The Add folder entry adds a directory, so it names the kind.
        if (!folders.some(other => other.path === path))
            setEditedFolders([...folders, { kind: 'dir', path }]);
    }, [folders]);
    const cancelFlow = useCallback(() => { setFlowOpen(false); }, []);
    const failFlow = useCallback((message) => {
        setFlowOpen(false);
        setError({ kind: 'pick', message });
    }, []);
    const flowOwner = useMemo(() => ({
        open: flowOpen, busy: false, onPicked: addPicked, onCancel: cancelFlow, onError: failFlow,
    }), [addPicked, cancelFlow, failFlow, flowOpen]);
    return (_jsxs(_Fragment, { children: [_jsxs(Modal, { open: true, onClose: close, closeLabel: t('close'), className: css.dialog, title: t('project.edit.title'), footer: (_jsxs(_Fragment, { children: [_jsx(Button, { variant: "outline", disabled: saving, onClick: close, children: t('cancel') }), _jsx(Button, { variant: "primary", disabled: blocked, onClick: save, children: t('save') })] })), children: [_jsx("input", { className: css.nameInput, value: draft, "aria-label": t('field.workspaceName'), "data-modal-autofocus": true, disabled: saving, onFocus: selectName, onChange: changeName, onCompositionStart: startComposition, onCompositionEnd: endComposition, onKeyDown: saveOnEnter }), _jsx("div", { className: css.fieldLabel, id: foldersLabelId, children: t('project.field.folders') }), _jsxs("div", { className: css.folderList, children: [_jsx("ul", { className: css.folders, "aria-labelledby": foldersLabelId, children: folders.map(({ path }, index) => (_jsx(FolderRow, { path: path, home: home, main: index === 0, sole: folders.length === 1, editable: foldersEditable, unavailable: unavailable.has(path), busy: saving, onMakeMain: makeMain, onRemove: removeFolder, t: t }, path))) }), foldersEditable && flowAvailable && (_jsxs("button", { type: "button", className: css.addFolder, disabled: saving || flowOpen, onClick: openFlow, children: [_jsx(IconPlusOutlineRegular, { size: 14 }), t('project.folder.add')] }))] }), foldersEditable && _jsx("p", { className: css.hint, children: t('project.field.foldersHint') }), error !== null && (_jsx("div", { className: css.error, role: "alert", children: errorText(error, folders.some(folder => unavailable.has(folder.path)), t) }))] }), renderSlot('workspace.dialogs.directoryFlow', flowOwner)] }));
}
