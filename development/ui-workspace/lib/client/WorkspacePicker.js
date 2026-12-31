// Generated from runtime/alpha3/compat/ui-workspace/src/client/WorkspacePicker.tsx; edit the TypeScript source.
import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { Button, IconFolderCloseRegular, IconPlusOutlineRegular, Menu, Modal, } from '@deepseek-ai/dsh-client-ui-primitives/client';
import { workspaceDisplayTitle } from '@deepseek-ai/dsh-api-workspace-controller/default-workspace';
import { TextSearchIndex } from '@deepseek-ai/dsh-util-text-search';
import { distinguishingPathSuffixes } from "./path-suffix.js";
import css from './WorkspacePicker.module.css';
const ADD_WORKSPACE = '::add-workspace';
const VISIBLE_WORKSPACE_ROWS = 6;
/**
 * Render the pick menu plus the adoption error dialog.
 * @param props - owner-controlled flow props.
 * @returns menu + dialog elements.
 */
export function WorkspacePickFlow({ t, open, anchorRef, useWorkspaces, createWorkspace, useDirectoryFlow, renderDirectoryFlow, onPick, onClose, addOnly = false, onBusyChange, side = 'bottom', selectedId, ref, }) {
    // Without an owner-provided anchor, the menu remains hidden.
    const absentAnchor = useRef(null);
    const workspaceSnapshot = useWorkspaces(state => state);
    const workspaces = workspaceSnapshot.items;
    const showSearch = !addOnly && workspaces.length > 1;
    const [query, setQuery] = useState('');
    if ((!open || !showSearch) && query !== '')
        setQuery('');
    const [errorOpen, setErrorOpen] = useState(false);
    const [modalError, setModalError] = useState(null);
    // "Choose again" reopens the directory flow, so only a failure of that flow offers it.
    const [errorRetryable, setErrorRetryable] = useState(true);
    const [flowOpen, setFlowOpen] = useState(false);
    const [pickingFolder, setPickingFolder] = useState(false);
    // One picking interaction at a time: while the flow is open (native chooser
    // pending, browse dialog up) or its pick is being adopted, every other
    // menu action stays disabled — a late outcome must not race a concurrent
    // selection or adoption.
    const flowBusy = flowOpen || pickingFolder;
    useEffect(() => { onBusyChange?.(flowBusy); }, [flowBusy, onBusyChange]);
    // Set with the request itself: a second request can arrive before the render that shows the first as busy.
    const adopting = useRef(false);
    // The occupied hole gates the picking affordance: with no composed flow the
    // entry simply is not there (the seam's documented no-flow default). The
    // framework-bound hook keeps occupancy live: flow plugins activate (and
    // HMR-reload) independently of this menu's renders.
    const flowAvailable = useDirectoryFlow(occupied => occupied);
    // An occupant that unloads mid-interaction leaves nobody to cancel: an
    // open flow over an empty hole withdraws so the menu actions come back.
    // flowOpen is a dependency because the flow can also OPEN over an already
    // empty hole (Choose again after the occupant unloaded with the error
    // dialog up) — that transition must snap back too, not just occupancy loss.
    useEffect(() => {
        if (flowOpen && !flowAvailable)
            setFlowOpen(false);
    }, [flowOpen, flowAvailable]);
    const addEntries = flowAvailable
        ? [{ id: ADD_WORKSPACE, label: t('menu.addWorkspace'), icon: _jsx(IconPlusOutlineRegular, { size: 16 }), disabled: flowBusy }]
        : [];
    // With workspaces listed, the add action pins below the scroll region
    // (divider + always visible); otherwise it IS the menu.
    const pinAdd = !addOnly && workspaces.length > 0;
    // The resolved name, not `t`, is the memo dependency: the bound seat keeps
    // its identity across a language switch.
    const defaultWorkspaceName = t('workspace.defaultName');
    const listed = useMemo(() => {
        if (!pinAdd)
            return [];
        const rows = workspaces.map(workspace => ({
            id: workspace.workspaceId,
            title: workspaceDisplayTitle(workspace.title, defaultWorkspaceName),
            path: workspace.path,
        }));
        const suffixes = distinguishingPathSuffixes(rows);
        return rows.map(row => ({ ...row, suffix: suffixes.get(row.id) }));
    }, [pinAdd, workspaces, defaultWorkspaceName]);
    const searchIndex = useMemo(() => open && showSearch
        ? new TextSearchIndex(listed, ({ title, path }) => ({ fuzzy: [title], substring: [path] }))
        : undefined, [open, showSearch, listed]);
    const matching = searchIndex?.search(query) ?? listed;
    const items = pinAdd
        ? matching.map(({ id, title, path, suffix }) => ({
            id,
            // The title gives way first, so the suffix that tells the rows apart
            // stays visible; the native tooltip carries the full path.
            label: suffix === undefined
                ? title
                : (_jsxs("span", { className: css.disambiguated, title: path, children: [_jsx("span", { className: css.title, children: title }), ' ', _jsx("span", { className: css.pathSuffix, children: suffix })] })),
            icon: _jsx(IconFolderCloseRegular, { size: 16 }),
            disabled: flowBusy,
        }))
        : addEntries;
    // Nothing listed and nothing to add with (a composition that mounts this
    // package without any directory-picker): an empty popover would claim a
    // choice that does not exist, so the anchor gesture shows nothing at all.
    const menuIsEmpty = !pinAdd && addEntries.length === 0;
    const closeModal = useCallback(() => {
        setErrorOpen(false);
        setModalError(null);
    }, []);
    /**
     * Adopt a directory, busy until the Host answers; a failure lands in the folder-error dialog, where Choose again
     * reopens the flow when the flow picked the directory.
     */
    const adoptDirectory = (path, pickedInFlow) => {
        adopting.current = true;
        setPickingFolder(true);
        return createWorkspace({ path }).then((workspace) => {
            setFlowOpen(false);
            onPick(workspace.workspaceId);
            return true;
        }).catch((reason) => {
            setModalError(reason instanceof Error ? reason.message : String(reason));
            setErrorRetryable(pickedInFlow);
            setFlowOpen(false);
            setErrorOpen(true);
            return false;
        }).finally(() => {
            adopting.current = false;
            setPickingFolder(false);
        });
    };
    useImperativeHandle(ref, () => ({
        adopt: path => flowOpen || adopting.current ? Promise.resolve(false) : adoptDirectory(path, false),
    }));
    const openDirectoryFlow = useCallback(() => {
        onClose();
        setErrorOpen(false);
        setModalError(null);
        setFlowOpen(true);
    }, [onClose]);
    // Only skip the menu when adding is the sole option. Wait for the first list result before treating
    // an empty workspace list as final, except on an add-only surface.
    const listSettled = addOnly || workspaceSnapshot.phase === 'ready';
    const addIsTheOnlyEntry = !pinAdd && listSettled && addEntries.length === 1;
    // `flowBusy` gates this exactly as it disables the equivalent menu entry: a
    // pick still being adopted owns the surface until it settles.
    useEffect(() => {
        if (open && addIsTheOnlyEntry && !flowBusy)
            openDirectoryFlow();
    }, [open, addIsTheOnlyEntry, flowBusy, openDirectoryFlow]);
    /** Owner side of the flow conversation: adopt keeps the flow open (busy) until the Host answers. */
    const flowOwner = {
        open: flowOpen,
        busy: pickingFolder,
        onPicked: (path) => { void adoptDirectory(path, true); },
        onCancel: () => { setFlowOpen(false); },
        onError: (message) => {
            setFlowOpen(false);
            setModalError(message);
            setErrorRetryable(true);
            setErrorOpen(true);
        },
    };
    const handleSelect = useCallback((id) => {
        if (id === ADD_WORKSPACE) {
            openDirectoryFlow();
            return;
        }
        onPick(id);
    }, [onPick, openDirectoryFlow]);
    return (_jsxs(_Fragment, { children: [_jsx(Menu, { open: open && !addIsTheOnlyEntry && !menuIsEmpty, anchor: null, items: items, ...pinAdd ? { footer: addEntries } : {}, search: showSearch ? {
                    label: t('picker.search'),
                    value: query,
                    onChange: setQuery,
                    emptyMessage: t('picker.noResults'),
                    skipAutoFocusOnTouch: true,
                } : undefined, maxVisibleRows: pinAdd ? VISIBLE_WORKSPACE_ROWS : undefined, selectedId: selectedId, onSelect: handleSelect, onClose: onClose, side: side, portal: true, anchorRef: anchorRef ?? absentAnchor }), open && !addIsTheOnlyEntry && !menuIsEmpty && workspaceSnapshot.phase === 'pending' && _jsx("div", { className: css.menuStatus, role: "status", children: t('picker.loading') }), renderDirectoryFlow(flowOwner), _jsx(Modal, { open: errorOpen, onClose: closeModal, closeLabel: t('close'), title: t('folderError.title'), footer: (_jsxs(_Fragment, { children: [_jsx(Button, { variant: "outline", className: css.modalAction, onClick: closeModal, children: t('cancel') }), errorRetryable && (_jsx(Button, { variant: "primary", className: css.modalAction, disabled: !flowAvailable, onClick: openDirectoryFlow, children: t('folderError.retry') }))] })), children: _jsx("div", { className: css.modalError, role: "alert", children: modalError }) })] }));
}
function surfaceFlow({ t, open, anchorRef, useWorkspaces, createWorkspace, useDirectoryFlow, selectedId, onPick, onClose }, renderDirectoryFlow) {
    return (_jsx(WorkspacePickFlow, { t: t, open: open, anchorRef: anchorRef, useWorkspaces: useWorkspaces, createWorkspace: createWorkspace, useDirectoryFlow: useDirectoryFlow, renderDirectoryFlow: renderDirectoryFlow, selectedId: selectedId, onPick: onPick, onClose: onClose }));
}
/**
 * The conversation empty-state registration: adapts the owner share to the
 * core flow (all state and semantics live in the flow / the owner).
 * @param props - empty-state slot props (owner share + injected creation callback).
 * @returns the flow element.
 */
export function WorkspacePicker(props) {
    const { renderSlot } = props;
    return surfaceFlow(props, owner => renderSlot('conversation.hero.workspace.directoryFlow', owner));
}
/**
 * The `workspace.picker` Factory definition: the same flow for another
 * plugin's surface, under the Factory's own directory-flow hole.
 * @param props - caller input, injected creation share, and the locale seat.
 * @returns the flow element.
 */
export function WorkspacePickerFactory(props) {
    const { renderSlot } = props;
    return surfaceFlow(props, owner => renderSlot('workspace.picker.directoryFlow', owner));
}
