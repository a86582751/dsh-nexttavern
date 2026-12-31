// Generated from runtime/alpha3/compat/ui-workspace/src/client/rows/WorkspaceBrowser.tsx; edit the TypeScript source.
import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/**
 * Renders workspace browsing and search in the sidebar. Rail actions request expansion from the shell. The
 * shared picker owns the add flow and errors, and Session row actions come from registered contributions.
 * @see [Header actions](../../../README.md#header-actions)
 */
import { createElement, useCallback, useEffect, useMemo, useRef, useState, } from 'react';
import clsx from 'clsx';
import { WorkspaceDialogs } from "./WorkspaceDialogs.js";
import { AnimatedRows, HoverCardGroup, IconArchiveCheckOutlineRegular, IconArchiveOffOutlineRegular, IconArchiveOutlineRegular, IconChevronsUpDownOutlineRegular, IconClockOutlineRegular, IconCloseFillRegular, IconFlatListOutlineRegular, IconFolderCloseRegular, IconProjectAddOutlineRegular, IconQueueOutlineRegular, IconSearchOutlineRegular, IconSlidersTwoOutlineRegular, IconWorkspaceTreeOutlineRegular, Menu, Tooltip, } from '@deepseek-ai/dsh-client-ui-primitives/client';
import { workspaceDisplayTitle } from '@deepseek-ai/dsh-api-workspace-controller/default-workspace';
import { currentRowSessionId, deriveFlat, deriveGroups, deriveSearchResults, matchSessionMetadata, orderByRecency, owningGroupKey, sessionSearchIndex, owningParentFolder, pinCurrentBlank, reconcileManualOrder, sessionMemberIds, UNGROUPED_KEY, } from "../tree.js";
import { ProjectRowItem, SessionNodeItem } from "./Rows.js";
import { SearchResultItem } from "./SearchResultItem.js";
import { FLAT_SESSION_ORDER_KEY } from "../stores.js";
import { WorkspacePickFlow } from "../WorkspacePicker.js";
import css from './WorkspaceBrowser.module.css';
/** Pause between the latest keystroke and a Host content-search request. */
const SEARCH_DEBOUNCE_MS = 150;
/** `session.searchStream` wire bound, measured in JavaScript UTF-16 code units. */
const SEARCH_QUERY_MAX_CODE_UNITS = 500;
/** Non-blank Session rows visible per Workspace while no Session raises its watermark. */
const SESSION_WATERMARK_BASE = 5;
/** Highest watermark that attention-bearing Sessions raise automatically; Show more and search reveals may exceed it. */
const SESSION_WATERMARK_AUTO_MAX = 50;
const NO_PRESENTATION_GROUPS = [];
/** Show the blank row plus the first `watermark` non-blank rows, in list order. */
function watermarkRows(sessions, watermark) {
    let count = 0;
    const rows = sessions.filter((session) => {
        if (session.blank)
            return true;
        count += 1;
        return count <= watermark;
    });
    return { rows, hiddenCount: sessions.length - rows.length };
}
/**
 * Smallest watermark that covers every non-blank row within the automatic maximum that is running, has a running
 * child, awaits the user, carries an unread completion, or is current, and the reveal target at any position.
 */
function requiredWatermark(sessions, current, revealSessionId) {
    let index = 0;
    let required = 0;
    for (const session of sessions) {
        if (session.blank)
            continue;
        index += 1;
        const attention = index <= SESSION_WATERMARK_AUTO_MAX && (session.running || session.runningSubagentCount > 0 || session.pendingInteraction !== undefined
            || session.completed || session.id === current);
        if (attention || session.id === revealSessionId)
            required = index;
    }
    return required;
}
/** Raise each listed group's watermark to its requirement; returns `marks` itself when nothing rises. */
function raiseWatermarks(marks, required) {
    let raised = marks;
    for (const [key, watermark] of required) {
        if (watermark > (raised[key] ?? SESSION_WATERMARK_BASE))
            raised = { ...raised, [key]: watermark };
    }
    return raised;
}
/** Keep controlled input and RPC payload inside the session.searchStream wire contract. */
function sanitizeSearchQuery(value) {
    const withoutNul = value.replaceAll('\0', '');
    if (withoutNul.length <= SEARCH_QUERY_MAX_CODE_UNITS)
        return withoutNul;
    let end = SEARCH_QUERY_MAX_CODE_UNITS;
    const last = withoutNul.charCodeAt(end - 1);
    const next = withoutNul.charCodeAt(end);
    if (last >= 0xD800 && last <= 0xDBFF && next >= 0xDC00 && next <= 0xDFFF)
        end--;
    return withoutNul.slice(0, end);
}
/**
 * Accept the native drag at document level while a row drag is active: row
 * hover still owns the insertion marker, and releasing outside the list must
 * not be rendered as a rejected drop before dragend commits that last marker.
 */
function useNativeDragAcceptance(active) {
    useEffect(() => {
        if (!active)
            return;
        const acceptDrag = (event) => {
            event.preventDefault();
            if (event.dataTransfer !== null)
                event.dataTransfer.dropEffect = 'move';
        };
        const acceptDrop = (event) => { event.preventDefault(); };
        document.addEventListener('dragover', acceptDrag);
        document.addEventListener('drop', acceptDrop);
        return () => {
            document.removeEventListener('dragover', acceptDrag);
            document.removeEventListener('drop', acceptDrop);
        };
    }, [active]);
}
/** Grouping, ordering, and archived-filter menu; own open state so it resets with the wide chrome. */
function ViewOptionsMenu({ groupBy, orderBy, archivedFilter, onGroupPick, onOrderPick, onArchivedFilterPick, t }) {
    const [open, setOpen] = useState(false);
    const closeOptions = useCallback(() => { setOpen(false); }, []);
    const selectOption = useCallback((id) => {
        if (id === 'workspace' || id === 'workspace-tree' || id === 'flat')
            onGroupPick(id);
        else if (id === 'manual' || id === 'updated')
            onOrderPick(id);
        else if (id === 'hide-archived')
            onArchivedFilterPick('default');
        else if (id === 'show-archived')
            onArchivedFilterPick('show');
        else if (id === 'only-archived')
            onArchivedFilterPick('only');
        setOpen(false);
    }, [onArchivedFilterPick, onGroupPick, onOrderPick]);
    // Portal the list outside the clipped section header.
    return (_jsx(Menu, { open: open, onClose: closeOptions, items: [
            { type: 'label', id: 'group-by', text: t('groupBy.label') },
            { id: 'workspace', label: t('groupBy.workspace'), icon: _jsx(IconFolderCloseRegular, {}) },
            { id: 'workspace-tree', label: t('groupBy.workspaceTree'), icon: _jsx(IconWorkspaceTreeOutlineRegular, {}) },
            { id: 'flat', label: t('groupBy.flat'), icon: _jsx(IconFlatListOutlineRegular, {}) },
            { type: 'separator', id: 'order-by-separator' },
            { type: 'label', id: 'order-by', text: t('orderBy.label') },
            { id: 'manual', label: t('orderBy.manual'), icon: _jsx(IconChevronsUpDownOutlineRegular, {}) },
            { id: 'updated', label: t('orderBy.updated'), icon: _jsx(IconClockOutlineRegular, {}) },
            { type: 'separator', id: 'archived-filter-separator' },
            { type: 'label', id: 'filter-by', text: t('filterBy.label') },
            { id: 'hide-archived', label: t('viewOptions.hideArchived'), icon: _jsx(IconArchiveOffOutlineRegular, {}) },
            { id: 'show-archived', label: t('viewOptions.showArchived'), icon: _jsx(IconQueueOutlineRegular, {}) },
            { id: 'only-archived', label: t('viewOptions.onlyArchived'), icon: _jsx(IconArchiveCheckOutlineRegular, {}) },
        ], selectedIds: [
            groupBy,
            orderBy,
            { default: 'hide-archived', show: 'show-archived', only: 'only-archived' }[archivedFilter],
        ], onSelect: selectOption, align: "end", dense: true, listClassName: css.viewOptionsMenu, portal: true, anchor: (_jsx(Tooltip, { label: t('viewOptions.label'), side: "bottom", delayMs: 500, portal: true, children: _jsx("button", { type: "button", className: clsx(css.iconButton, css.wide), "aria-label": t('viewOptions.label'), onClick: () => { setOpen(v => !v); }, children: _jsx(IconSlidersTwoOutlineRegular, {}) }) })) }));
}
/** Apply a visible drop to the complete account without removing hidden members. */
function sessionDragOrder(order, rows, drag, over) {
    const source = rows.find(row => row.id === drag.sessionId);
    const target = rows.find(row => row.id === over.id);
    if (source === undefined || target === undefined || source.blank
        || source.pinned !== drag.pinned || target.pinned !== drag.pinned
        || source.id === target.id || !order.includes(source.id))
        return;
    const section = rows.filter(row => row.pinned === drag.pinned);
    const sourceIndex = section.findIndex(row => row.id === source.id);
    const withoutSource = section.filter(row => row.id !== source.id);
    const insertAt = withoutSource.findIndex(row => row.id === target.id) + (over.half === 'after' ? 1 : 0);
    if (insertAt === sourceIndex)
        return;
    const next = order.filter(id => id !== source.id);
    const targetIndex = next.indexOf(target.id);
    if (targetIndex === -1)
        return;
    next.splice(targetIndex + (over.half === 'after' ? 1 : 0), 0, source.id);
    return pinCurrentBlank(next, rows.find(row => row.blank)?.id);
}
/** Resolve an insertion side across the Workspace header, descendants, and Sessions. */
function workspaceGroupHalf(e) {
    const rect = e.currentTarget.getBoundingClientRect();
    return e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
}
/** The list-empty placeholder — a glyph over the text; the archived-only view names its filter and offers the way back. */
function EmptySessions({ rowState, onLeaveArchivedOnly, t }) {
    const archivedOnly = rowState.archivedFilter === 'only';
    return (_jsxs("div", { className: css.emptyState, "data-row-key": "empty", children: [archivedOnly ? _jsx(IconArchiveOutlineRegular, { size: 24 }) : _jsx(IconQueueOutlineRegular, { size: 24 }), _jsx("div", { children: archivedOnly ? t('empty.noneArchived') : t('empty.none') }), archivedOnly && (_jsx("button", { type: "button", className: css.emptyAction, onClick: onLeaveArchivedOnly, children: t('empty.viewOthers') }))] }));
}
/**
 * Whether one Workspace key sits inside a group root, following the nesting map.
 * @param parents - parent Workspace of each key; an absent entry ends the chain.
 * @param key - Workspace key to test.
 * @param root - group key the chain must reach.
 * @returns true when `key` is `root` or nested below it.
 */
function withinGroupOf(parents, key, root) {
    for (let owner = key; owner !== undefined; owner = parents.get(owner)) {
        if (owner === root)
            return true;
    }
    return false;
}
/** One project row of the tree, bound to the group it expands and creates Sessions in. */
function GroupProjectRow({ group, parents, dropWatermarks, setGroupExpanded, startSession, ...rest }) {
    const toggle = useCallback(() => {
        if (group.expanded)
            dropWatermarks(key => withinGroupOf(parents, key, group.key));
        setGroupExpanded(group.key, !group.expanded);
    }, [dropWatermarks, group.expanded, group.key, parents, setGroupExpanded]);
    const create = useCallback((workspaceId) => {
        setGroupExpanded(group.key, true);
        startSession(workspaceId);
    }, [group.key, setGroupExpanded, startSession]);
    return _jsx(ProjectRowItem, { ...rest, group: group, onToggle: toggle, onCreate: create });
}
/** The scrolling session tree; unmounting drops the sessions subscription and the session watermarks. */
function SessionTree({ list, useSessionStatus, startSession, open, workspaces, ungroupedSessionIds, presentationGroups, rowState, onLeaveArchivedOnly, workspaceReady, animationResetKey, usePanelInfo, useSessionAccess, useWorkspaceAccess, onSessionRenameRequest, renderSlot, renderFactorySlot, useContextMenuOpener, useContextMenu, insertWorkspaceBefore, nestWorkspaces, groupExpansion, setGroupExpanded, setSessionOrder, home, t, revealSessionId, onSessionRevealed, shortcuts, }) {
    const panelActive = usePanelInfo(info => info.activePanelId !== null);
    const statuses = useSessionStatus(s => s);
    const current = panelActive
        ? undefined
        : currentRowSessionId(list);
    const revealGroup = revealSessionId === undefined || !workspaceReady
        ? undefined
        : owningGroupKey(workspaces, revealSessionId, presentationGroups);
    const revealSession = useCallback((node) => { onSessionRevealed(node.id); }, [onSessionRevealed]);
    // Per-group raised watermarks; an absent key means the base watermark.
    const [storedWatermarks, setStoredWatermarks] = useState({});
    // Advances on user-driven watermark changes so AnimatedRows settles them; automatic raises animate.
    const [watermarkMotionKey, setWatermarkMotionKey] = useState(0);
    // Transient drag marker state; the selected mode owns the resulting order.
    const [drag, setDrag] = useState(null);
    const sessionDropCommitted = useRef(false);
    const [workspaceDrag, setWorkspaceDrag] = useState(null);
    const workspaceDropCommitted = useRef(false);
    const nativeDragActive = drag !== null || workspaceDrag !== null;
    useNativeDragAcceptance(nativeDragActive);
    const currentGroup = current === undefined || !workspaceReady
        ? undefined
        : owningGroupKey(workspaces, current, presentationGroups);
    useEffect(() => {
        if (current === undefined || currentGroup === undefined || Object.hasOwn(groupExpansion, currentGroup))
            return;
        setGroupExpanded(currentGroup, true);
    }, [current, currentGroup, setGroupExpanded, groupExpansion]);
    const parents = useMemo(() => {
        if (!nestWorkspaces)
            return new Map();
        const keysByPath = new Map(workspaces.map(workspace => [workspace.path, workspace.workspaceId]));
        const paths = [...keysByPath.keys()];
        return new Map(workspaces.map((workspace) => {
            const path = owningParentFolder(workspace.path, paths);
            return [workspace.workspaceId, path === undefined ? undefined : keysByPath.get(path)];
        }));
    }, [nestWorkspaces, workspaces]);
    const currentAncestors = useMemo(() => {
        const keys = new Set();
        for (let key = currentGroup === undefined ? undefined : parents.get(currentGroup); key !== undefined; key = parents.get(key)) {
            keys.add(key);
        }
        return keys;
    }, [currentGroup, parents]);
    const expandedGroups = useMemo(() => {
        const ancestorKeys = new Set(parents.values());
        const native = [...workspaces.map(workspace => workspace.workspaceId), UNGROUPED_KEY]
            .filter(key => groupExpansion[key] ?? ancestorKeys.has(key));
        return [...native, ...presentationGroups.filter(group => groupExpansion[group.key] ?? true).map(group => group.key)];
    }, [groupExpansion, parents, presentationGroups, workspaces]);
    const groups = useMemo(() => deriveGroups(list, workspaces, rowState, statuses, {
        expandedGroups,
        ungroupedOrder: ungroupedSessionIds,
        presentationGroups,
    }), [list, workspaces, rowState, statuses, expandedGroups, ungroupedSessionIds, presentationGroups]);
    useEffect(() => {
        for (let key = revealGroup; key !== undefined; key = parents.get(key)) {
            if (groupExpansion[key] === false || (key === revealGroup && groupExpansion[key] !== true)) {
                setGroupExpanded(key, true);
            }
        }
    }, [groupExpansion, parents, revealGroup, setGroupExpanded]);
    const baselines = new Map(groups.map(group => [group.key, Math.max(SESSION_WATERMARK_BASE, requiredWatermark(group.sessions, current, group.key === revealGroup ? revealSessionId : undefined))]));
    const foldedKeys = new Set(groups.filter(group => !group.expanded).map(group => group.key));
    const underFoldedAncestor = (key) => {
        for (let owner = parents.get(key); owner !== undefined; owner = parents.get(owner)) {
            if (foldedKeys.has(owner))
                return true;
        }
        return false;
    };
    // A group hidden by a folded ancestor keeps its own expansion and rows but must not raise its watermark.
    const requiredWatermarks = new Map([...baselines].filter(([key]) => !underFoldedAncestor(key)));
    const sessionWatermarks = raiseWatermarks(storedWatermarks, requiredWatermarks);
    // Raising during render keeps the watermark monotonic without committing a lower frame first.
    if (sessionWatermarks !== storedWatermarks)
        setStoredWatermarks(marks => raiseWatermarks(marks, requiredWatermarks));
    const dropWatermarks = useCallback((drop) => {
        if (!Object.keys(storedWatermarks).some(drop))
            return;
        setStoredWatermarks(marks => Object.fromEntries(Object.entries(marks).filter(([key]) => !drop(key))));
        setWatermarkMotionKey(key => key + 1);
    }, [storedWatermarks]);
    const now = Date.now();
    const commitSessionDrag = (activeDrag, over) => {
        if (sessionDropCommitted.current)
            return;
        sessionDropCommitted.current = true;
        setDrag(null);
        const group = groups.find(candidate => candidate.key === activeDrag.accountKey);
        if (group === undefined)
            return;
        if (over.id === activeDrag.sessionId)
            return;
        const accountSessionIds = activeDrag.accountKey === UNGROUPED_KEY
            ? ungroupedSessionIds
            : workspaces.find(workspace => workspace.workspaceId === activeDrag.accountKey)?.sessionIds;
        if (accountSessionIds === undefined)
            return;
        const renderedSessions = watermarkRows(group.sessions, sessionWatermarks[group.key] ?? SESSION_WATERMARK_BASE).rows;
        const nextOrder = sessionDragOrder(accountSessionIds, renderedSessions, activeDrag, over);
        if (nextOrder !== undefined)
            setSessionOrder(activeDrag.accountKey, nextOrder);
    };
    const commitWorkspaceDrag = (activeDrag, over) => {
        if (workspaceDropCommitted.current)
            return;
        workspaceDropCommitted.current = true;
        setWorkspaceDrag(null);
        const owner = parents.get(activeDrag.workspaceId);
        const siblings = workspaces.filter(workspace => parents.get(workspace.workspaceId) === owner);
        const rowIndex = siblings.findIndex(workspace => workspace.workspaceId === over.id);
        if (rowIndex === -1)
            return;
        const anchor = over.half === 'before' ? over.id : siblings[rowIndex + 1]?.workspaceId;
        if (anchor === activeDrag.workspaceId)
            return;
        const sourceIndex = siblings.findIndex(workspace => workspace.workspaceId === activeDrag.workspaceId);
        const anchorIndex = anchor === undefined
            ? siblings.length
            : siblings.findIndex(workspace => workspace.workspaceId === anchor);
        if (sourceIndex !== -1 && (anchorIndex === sourceIndex || anchorIndex === sourceIndex + 1))
            return;
        insertWorkspaceBefore(activeDrag.workspaceId, anchor).catch((reason) => {
            console.warn('workspace reorder rejected:', reason);
        });
    };
    const childrenByParent = useMemo(() => {
        const rendered = new Set(groups.map(group => group.key));
        const children = new Map();
        for (const group of groups) {
            // The archived-only view drops empty groups, so an ancestor may be
            // absent; nest under the nearest rendered one.
            let parent = parents.get(group.key);
            while (parent !== undefined && !rendered.has(parent))
                parent = parents.get(parent);
            const siblings = children.get(parent);
            if (siblings === undefined)
                children.set(parent, [group]);
            else
                siblings.push(group);
        }
        return children;
    }, [groups, parents]);
    const rootGroups = childrenByParent.get(undefined) ?? [];
    const workspaceDropAtListStart = rootGroups[0]?.workspaceId !== undefined
        && workspaceDrag?.over?.id === rootGroups[0].workspaceId
        && workspaceDrag.over.half === 'before';
    const empty = groups.length === 0 && list.phase === 'ready' && workspaceReady;
    const rowKeys = empty ? ['empty'] : [];
    const renderGroup = (group, depth) => {
        const workspaceId = group.workspaceId;
        const hasNativeAccount = workspaceId !== undefined || group.key === UNGROUPED_KEY;
        const children = childrenByParent.get(group.key) ?? [];
        const compatibleDrag = workspaceDrag !== null && parents.get(workspaceDrag.workspaceId) === parents.get(group.key);
        const watermark = sessionWatermarks[group.key] ?? SESSION_WATERMARK_BASE;
        const collapsed = watermarkRows(group.sessions, baselines.get(group.key) ?? SESSION_WATERMARK_BASE);
        const visible = watermarkRows(group.sessions, watermark);
        const sessionsExpanded = visible.hiddenCount === 0;
        rowKeys.push(`workspace:${group.key}`);
        const childRows = group.expanded ? children.map(child => renderGroup(child, depth + 1)) : [];
        const sessions = visible.rows;
        for (const node of sessions)
            rowKeys.push(`session:${node.id}`);
        if (collapsed.hiddenCount > 0)
            rowKeys.push(`overflow:${group.key}`);
        const workspaceMarker = workspaceId !== undefined && workspaceDrag?.over?.id === workspaceId
            ? workspaceDrag.over.half
            : null;
        const workspaceDragProps = workspaceId === undefined ? undefined : {
            start: () => {
                workspaceDropCommitted.current = false;
                setWorkspaceDrag({ workspaceId, over: null });
            },
            end: () => {
                if (workspaceDrag?.over !== null && workspaceDrag?.over !== undefined) {
                    commitWorkspaceDrag(workspaceDrag, workspaceDrag.over);
                }
                else {
                    setWorkspaceDrag(null);
                }
                workspaceDropCommitted.current = false;
            },
        };
        const hoverWorkspace = workspaceId === undefined || !compatibleDrag
            ? undefined
            : (half) => {
                setWorkspaceDrag(active => active === null
                    ? active
                    : { ...active, over: { id: workspaceId, half } });
            };
        const dropWorkspace = workspaceId === undefined || !compatibleDrag
            ? undefined
            : (half) => {
                commitWorkspaceDrag(workspaceDrag, { id: workspaceId, half });
            };
        return (
        // Group section: header, descendant Workspaces, and own Session rows. The
        // inter-group breathing room is the section's own margin
        // (WorkspaceBrowser.module.css).
        _jsxs("div", { style: { '--dsh-workspace-indent': `${depth * 12}px` }, className: clsx(css.groupSection, workspaceMarker === 'before' && css.workspaceDropBefore, workspaceMarker === 'after' && css.workspaceDropAfter), onDragOver: workspaceDrag === null
                ? undefined
                : (e) => {
                    e.preventDefault();
                    if (hoverWorkspace === undefined && parents.get(group.key) !== undefined)
                        return;
                    e.stopPropagation();
                    if (hoverWorkspace === undefined) {
                        e.dataTransfer.dropEffect = 'none';
                        if (workspaceDrag.over !== null)
                            setWorkspaceDrag({ ...workspaceDrag, over: null });
                    }
                    else {
                        e.dataTransfer.dropEffect = 'move';
                        hoverWorkspace(workspaceGroupHalf(e));
                    }
                }, onDrop: workspaceDrag === null
                ? undefined
                : (e) => {
                    e.preventDefault();
                    if (dropWorkspace === undefined && parents.get(group.key) !== undefined)
                        return;
                    e.stopPropagation();
                    if (dropWorkspace === undefined) {
                        workspaceDropCommitted.current = true;
                        setWorkspaceDrag(null);
                    }
                    else {
                        dropWorkspace(workspaceGroupHalf(e));
                    }
                }, children: [_jsx(GroupProjectRow, { newShortcut: shortcuts.find(row => row.id === 'session.new'), group: group, renderFactorySlot: renderFactorySlot, useContextMenu: useContextMenu, useContextMenuOpener: useContextMenuOpener, useWorkspaceAccess: useWorkspaceAccess, containsCurrentDescendant: currentAncestors.has(group.key), home: home, t: t, parents: parents, dropWatermarks: dropWatermarks, setGroupExpanded: setGroupExpanded, startSession: startSession, drag: workspaceDragProps }), childRows.length > 0 && (_jsx("div", { role: "group", children: childRows })), sessions.map((node) => {
                    // Session drag never leaves its browser-local account, and pinned
                    // rows reorder only within their leading pinned block.
                    const sameGroupDrag = drag !== null && drag.accountKey === group.key;
                    const compatibleTarget = sameGroupDrag && drag.pinned === node.pinned;
                    const normalizeHalf = (half) => node.blank ? 'after' : half;
                    const dragProps = {
                        start: () => {
                            sessionDropCommitted.current = false;
                            setDrag({ accountKey: group.key, sessionId: node.id, pinned: node.pinned, over: null });
                        },
                        active: compatibleTarget,
                        marker: sameGroupDrag && drag.over?.id === node.id ? drag.over.half : null,
                        hover: (half) => {
                            /* v8 ignore next -- narrowing guard: Rows gates hover on `active`, which is false while the drag state is null. */
                            setDrag(d => (d === null ? d : {
                                ...d, over: { id: node.id, half: normalizeHalf(half) },
                            }));
                        },
                        drop: (half) => {
                            /* v8 ignore next -- narrowing guard: Rows gates drop on `active`, which is false while the drag state is null. */
                            if (drag === null)
                                return;
                            commitSessionDrag(drag, { id: node.id, half: normalizeHalf(half) });
                        },
                        end: (claimed) => {
                            if (!claimed && drag?.over !== null && drag?.over !== undefined)
                                commitSessionDrag(drag, drag.over);
                            else
                                setDrag(null);
                            sessionDropCommitted.current = false;
                        },
                    };
                    return (_jsx(SessionNodeItem, { node: node, currentId: current, now: now, onOpen: open, onRenameRequest: onSessionRenameRequest, renderSlot: renderSlot, renderFactorySlot: renderFactorySlot, useContextMenu: useContextMenu, useContextMenuOpener: useContextMenuOpener, onReveal: node.id === revealSessionId && group.key === revealGroup ? revealSession : undefined, drag: hasNativeAccount ? dragProps : undefined, home: home, useSessionAccess: useSessionAccess, t: t }, node.id));
                }), collapsed.hiddenCount > 0 && (_jsx("button", { type: "button", className: css.sessionOverflowButton, "data-row-key": `overflow:${group.key}`, "aria-expanded": sessionsExpanded, onClick: () => {
                        if (sessionsExpanded) {
                            dropWatermarks(key => key === group.key);
                            return;
                        }
                        setStoredWatermarks(marks => ({
                            ...marks,
                            [group.key]: visible.hiddenCount <= SESSION_WATERMARK_BASE ? Infinity : watermark + SESSION_WATERMARK_BASE,
                        }));
                        setWatermarkMotionKey(key => key + 1);
                    }, children: sessionsExpanded
                        ? t('sessions.collapse')
                        : t('sessions.expand', { n: visible.hiddenCount }) }))] }, group.key));
    };
    const groupRows = rootGroups.map(group => renderGroup(group, 0));
    return (_jsxs(HoverCardGroup, { className: clsx(css.treeBody, css.wide), children: [workspaceDropAtListStart && _jsx("span", { className: css.listTopDropIndicator, "aria-hidden": "true" }), _jsxs(AnimatedRows, { className: clsx(css.list, workspaceDropAtListStart && css.listTopDropActive), role: "tree", label: t('section.sessions'), rowKeys: rowKeys, ready: list.phase === 'ready' && workspaceReady && !nativeDragActive, resetKey: JSON.stringify([animationResetKey, watermarkMotionKey]), children: [empty && (_jsx(EmptySessions, { rowState: rowState, onLeaveArchivedOnly: onLeaveArchivedOnly, t: t })), groupRows] })] }));
}
/** The flat "In one list" body: every session is one draggable top-level row. */
function FlatList({ list, sessionIds, rowState, onLeaveArchivedOnly, useSessionStatus, useSessionAccess, open, onSessionRenameRequest, usePanelInfo, setSessionOrder, workspaceReady, animationResetKey, revealSessionId, onSessionRevealed, renderSlot, renderFactorySlot, useContextMenuOpener, useContextMenu, home, t, }) {
    const revealSession = useCallback((node) => { onSessionRevealed(node.id); }, [onSessionRevealed]);
    const panelActive = usePanelInfo(info => info.activePanelId !== null);
    const statuses = useSessionStatus(s => s);
    const rows = useMemo(() => deriveFlat(list, sessionIds, rowState, statuses), [list, sessionIds, rowState, statuses]);
    const [drag, setDrag] = useState(null);
    const dropCommitted = useRef(false);
    useNativeDragAcceptance(drag !== null);
    const currentId = panelActive
        ? undefined
        : currentRowSessionId(list);
    const commitDrag = (activeDrag, over) => {
        if (dropCommitted.current)
            return;
        dropCommitted.current = true;
        setDrag(null);
        const nextOrder = sessionDragOrder(sessionIds, rows, activeDrag, over);
        if (nextOrder !== undefined)
            setSessionOrder(FLAT_SESSION_ORDER_KEY, nextOrder);
    };
    const now = Date.now();
    const empty = rows.length === 0 && list.phase === 'ready' && workspaceReady;
    return (_jsx(HoverCardGroup, { className: clsx(css.treeBody, css.wide), children: _jsxs(AnimatedRows, { className: clsx(css.list, css.flatList), role: "tree", label: t('section.sessions'), rowKeys: empty ? ['empty'] : rows.map(row => `session:${row.id}`), ready: list.phase === 'ready' && workspaceReady && drag === null, resetKey: animationResetKey, children: [empty && (_jsx(EmptySessions, { rowState: rowState, onLeaveArchivedOnly: onLeaveArchivedOnly, t: t })), rows.map((node) => {
                    const active = drag !== null && drag.pinned === node.pinned;
                    const normalizeHalf = (half) => node.blank ? 'after' : half;
                    return (_jsx(SessionNodeItem, { node: node, currentId: currentId, now: now, onOpen: open, onRenameRequest: onSessionRenameRequest, renderSlot: renderSlot, renderFactorySlot: renderFactorySlot, useContextMenu: useContextMenu, useContextMenuOpener: useContextMenuOpener, onReveal: node.id === revealSessionId ? revealSession : undefined, useSessionAccess: useSessionAccess, drag: {
                            start: () => {
                                dropCommitted.current = false;
                                setDrag({ accountKey: FLAT_SESSION_ORDER_KEY, sessionId: node.id, pinned: node.pinned, over: null });
                            },
                            active,
                            marker: active && drag.over?.id === node.id ? drag.over.half : null,
                            hover: (half) => {
                                setDrag(current => current === null ? current : {
                                    ...current, over: { id: node.id, half: normalizeHalf(half) },
                                });
                            },
                            drop: (half) => {
                                if (drag !== null)
                                    commitDrag(drag, { id: node.id, half: normalizeHalf(half) });
                            },
                            end: (claimed) => {
                                if (!claimed && drag?.over !== null && drag?.over !== undefined)
                                    commitDrag(drag, drag.over);
                                else
                                    setDrag(null);
                                dropCommitted.current = false;
                            },
                        }, home: home, t: t }, node.id));
                })] }) }));
}
/** Which archived Sessions the Host search returns under each sidebar archived filter. */
const ARCHIVED_SEARCH = { default: 'exclude', show: 'include', only: 'only' };
/** Flat search body: local metadata matches plus the current Host result page. */
function SearchResults({ useSessions, useSessionStatus, open, onUnarchive, workspaces, presentationGroups, metadataReady, refill, requestRefill, retrySearch, archivedSessionIds, archivedFilter, query, remote, resultLimit, showMore, usePanelInfo, useSessionAccess, renderSlot, home, t, }) {
    const panelActive = usePanelInfo(info => info.activePanelId !== null);
    const list = useSessions(s => s);
    const statuses = useSessionStatus(s => s);
    const currentRemote = remote.query === query
        ? remote
        : { query, status: 'loading', items: [], hasMore: false, complete: true };
    // The Session list republishes while replies run; each republish updates the
    // previous index so unchanged titles, labels, and ids keep their preparation.
    const [built, setBuilt] = useState(() => ({
        list, workspaces, archivedSessionIds, archivedFilter, presentationGroups,
        index: sessionSearchIndex(list, workspaces, archivedSessionIds, archivedFilter, undefined, presentationGroups),
    }));
    let index = built.index;
    if (built.list !== list || built.workspaces !== workspaces
        || built.archivedSessionIds !== archivedSessionIds || built.archivedFilter !== archivedFilter
        || built.presentationGroups !== presentationGroups) {
        index = sessionSearchIndex(list, workspaces, archivedSessionIds, archivedFilter, built.index, presentationGroups);
        setBuilt({ list, workspaces, archivedSessionIds, archivedFilter, presentationGroups, index });
    }
    const local = useMemo(() => matchSessionMetadata(index, query), [index, query]);
    const results = useMemo(() => deriveSearchResults(local, statuses, currentRemote, resultLimit), [local, statuses, currentRemote, resultLimit]);
    const missing = metadataReady ? results.missingSessionIds : undefined;
    const willRefill = missing !== undefined && missing.length > 0 && refill?.pending !== true
        && missing.some(id => !refill?.ids.has(id));
    useEffect(() => {
        if (willRefill && missing !== undefined)
            requestRefill(missing);
    }, [missing, requestRefill, willRefill]);
    const now = Date.now();
    const loading = currentRemote.status === 'loading';
    const indexing = !currentRemote.complete && (currentRemote.progress?.state ?? 'indexing') === 'indexing';
    const hasMore = results.hasMore;
    const waitingForMetadata = willRefill || (missing !== undefined && missing.length > 0 && refill?.pending === true)
        || (!metadataReady && results.items.length === 0);
    const skeleton = (loading || indexing || hasMore || waitingForMetadata) && (_jsxs("span", { className: css.skeletonRow, "aria-hidden": "true", children: [_jsx("span", { className: css.skeletonDot }), _jsxs("span", { className: css.skeletonBars, children: [_jsx("span", { className: css.skeletonBar }), _jsx("span", { className: clsx(css.skeletonBar, css.skeletonBarWide) })] })] }));
    const currentId = panelActive
        ? undefined
        : currentRowSessionId(list);
    const more = useRef(null);
    const moreShown = !loading && hasMore;
    // Scrolling the list area to its bottom reveals the next page. Only a scroll counts, so More that shows on a short
    // first page waits for an activation. Focusing More scrolls it just into view, which can reach the bottom, so no
    // scroll loads a page while More has focus; its activation does.
    useEffect(() => {
        if (!moreShown)
            return;
        const area = more.current?.closest('[data-sidebar-list-area]');
        /* v8 ignore next -- React attaches More before this effect runs, and search results render inside the list area. */
        if (area == null)
            return;
        const reachBottom = () => {
            if (area.ownerDocument.activeElement === more.current)
                return;
            if (area.scrollTop > 0 && Math.ceil(area.scrollTop + area.clientHeight) >= area.scrollHeight)
                showMore();
        };
        area.addEventListener('scroll', reachBottom, { passive: true });
        return () => { area.removeEventListener('scroll', reachBottom); };
    }, [moreShown, showMore]);
    return (_jsx("div", { className: clsx(css.treeBody, css.wide), children: _jsxs("div", { className: css.list, children: [_jsx("div", { className: css.searchTree, role: "tree", "aria-label": t('search.results.aria'), children: results.items.map(result => (_jsx(SearchResultItem, { result: result, query: query, currentId: currentId, onOpen: open, onUnarchive: onUnarchive, useSessionAccess: useSessionAccess, now: now, renderSlot: renderSlot, home: home, t: t }, result.id))) }), moreShown ? (_jsx("button", { ref: more, type: "button", className: css.searchMore, "aria-label": t('search.more'), onClick: showMore, children: _jsx("span", { className: css.skeletonPulse, children: skeleton }) })) : skeleton && (_jsxs("div", { role: "status", className: clsx(css.searchTail, css.skeletonPulse), "aria-label": t('search.pending'), children: [skeleton, results.items.length === 0 && skeleton] })), !skeleton && results.items.length === 0 && currentRemote.status === 'unavailable' && (_jsx("div", { className: css.empty, children: t('search.metadataOnly') })), currentRemote.status === 'error' && (_jsxs("div", { role: "alert", className: css.empty, children: [t('search.failed'), " ", _jsx("button", { type: "button", onClick: retrySearch, children: t('search.retry') })] })), !waitingForMetadata && missing !== undefined && missing.length > 0 && (_jsxs("div", { role: "alert", className: css.empty, children: [t('search.summaryUnavailable'), " ", _jsx("button", { type: "button", onClick: () => requestRefill(missing), children: t('search.refreshList') })] })), !skeleton && results.missingSessionIds.length === 0 && results.items.length === 0 && currentRemote.status === 'ready' && (_jsx("div", { className: css.empty, children: t('search.noMatches') }))] }) }));
}
/**
 * Render the browsing region.
 * @param props - composed slot props (shell owner share + store + injected actions).
 * @returns the region element tree.
 */
export function WorkspaceBrowser(props) {
    const occupied = props.usePresentation(value => value);
    const nativeArchivedSessionIds = props.useWorkspaces(value => value.archivedSessionIds);
    return occupied ? props.renderSlot('sidebar.workspaces.presentation', {
        browserProps: props,
        renderDefault: overrides => createElement(WorkspaceBrowserContent, { ...props, ...overrides, nativeArchivedSessionIds }),
    }) : createElement(WorkspaceBrowserContent, { ...props, nativeArchivedSessionIds });
}
function WorkspaceBrowserContent({ wide, collapsed, usePanelInfo, expandSidebar, useSectionScroller, useSessions, useSessionStatus, useSessionAccess, useWorkspaceAccess, useWorkspaces, useStore, actions, startSession, open, requestSessionRename, notifyArchivedNotOpenable, useWorkspaceActionRequest, settleWorkspaceAction, deleteWorkspace, insertWorkspaceBefore, unarchiveSession, createWorkspace, searchSessions, refreshSessionList, searchResultLimit, useDirectoryFlow, useHeaderActionCount, useHostInfo, useSearchRetryMs, useSearchRetryMaxMs, useShortcuts, useWorkspaceShortcuts, requestSearch, requestAddWorkspace, closeAddWorkspace, setDirectoryBusy, renderSlot, renderFactorySlot, useContextMenuOpener, useContextMenu, presentationGroups = NO_PRESENTATION_GROUPS, searchMembershipPending = false, onSearchItems, projectSearchItems, nativeArchivedSessionIds, t, }) {
    const home = useHostInfo(info => info.home);
    const searchRetryMs = useSearchRetryMs(ms => ms);
    const searchRetryMaxMs = useSearchRetryMaxMs(ms => ms);
    const shortcuts = useShortcuts(rows => rows);
    const searchShortcut = shortcuts.find(row => row.id === 'session.search');
    const addShortcut = shortcuts.find(row => row.id === 'workspace.add');
    const shortcutState = useWorkspaceShortcuts(state => state);
    // Ordering remains live while the rail or search replaces the list body.
    const list = useSessions(state => state);
    const storedWorkspaces = useWorkspaces(state => state.items);
    // The resolved name, not `t`, is the memo dependency: the bound seat keeps
    // its identity across a language switch.
    const defaultWorkspaceName = t('workspace.defaultName');
    const workspaces = useMemo(() => storedWorkspaces.map(workspace => ({
        ...workspace,
        title: workspaceDisplayTitle(workspace.title, defaultWorkspaceName),
    })), [storedWorkspaces, defaultWorkspaceName]);
    const workspacePhase = useWorkspaces(state => state.phase);
    const workspaceStreamState = useWorkspaces(state => state.state);
    const archivedSessionIds = useWorkspaces(state => state.archivedSessionIds);
    const pinnedSessionIds = useWorkspaces(state => state.pinnedSessionIds);
    // Live occupancy of this surface's directory-flow hole (the same source the
    // flow reads): a composition without a picking affordance can add nothing.
    const directoryFlowAvailable = useDirectoryFlow(occupied => occupied);
    // Registered header actions. The rail's header is the add button alone, so only the wide header counts them.
    const headerActionCount = useHeaderActionCount(count => count);
    const headerActions = wide ? headerActionCount : 0;
    const groupBy = useStore(s => s.groupBy);
    const orderBy = useStore(s => s.orderBy);
    // Persisted view blobs written before the archived filter existed rehydrate
    // without the field; they read as the default hide-archived view.
    const archivedFilter = useStore(s => s.archivedFilter ?? 'default');
    const nativeExpansion = useStore(s => s.groupExpansion);
    const [presentationExpansion, setPresentationExpansion] = useState({});
    const groupExpansion = useMemo(() => ({ ...nativeExpansion, ...presentationExpansion }), [nativeExpansion, presentationExpansion]);
    const setGroupExpanded = useCallback((key, expanded) => {
        if (presentationGroups.some(group => group.key === key)) {
            setPresentationExpansion(previous => ({ ...previous, [key]: expanded }));
        }
        else {
            actions.setGroupExpanded(key, expanded);
        }
    }, [actions.setGroupExpanded, presentationGroups]);
    const sessionOrderByAccount = useStore(s => s.sessionOrderByAccount);
    // Archived sessions are not openable: the row stays visible under the
    // filter but a click explains instead of navigating.
    const guardedOpen = useCallback((sessionId) => {
        if (archivedSessionIds.includes(sessionId)) {
            notifyArchivedNotOpenable();
            return;
        }
        open(sessionId);
    }, [archivedSessionIds, notifyArchivedNotOpenable, open]);
    const leaveArchivedOnly = useCallback(() => { actions.setArchivedFilter('default'); }, [actions]);
    const workspaceReady = workspacePhase === 'ready' && workspaceStreamState !== 'loading';
    const currentRowId = currentRowSessionId(list);
    const currentBlank = currentRowId !== undefined && list.byId[currentRowId]?.blank === true ? currentRowId : undefined;
    const ungroupedMemberIds = useMemo(() => {
        const accounted = new Set(workspaces.flatMap(workspace => workspace.sessionIds));
        for (const group of presentationGroups)
            for (const id of group.sessionIds)
                accounted.add(id);
        return list.ids.filter(id => list.byId[id] !== undefined && !accounted.has(id));
    }, [list.ids, list.byId, presentationGroups, workspaces]);
    const orderState = useMemo(() => ({ pinnedSessionIds, archivedSessionIds }), [archivedSessionIds, pinnedSessionIds]);
    const rowState = useMemo(() => ({ ...orderState, archivedFilter }), [orderState, archivedFilter]);
    const flatMemberIds = useMemo(() => sessionMemberIds(list), [list]);
    const orderedWorkspaces = useMemo(() => workspaces.map((workspace) => {
        const memberIds = workspace.sessionIds;
        const baseOrder = orderBy === 'updated'
            ? orderByRecency(memberIds, list.byId)
            : reconcileManualOrder(memberIds, sessionOrderByAccount[workspace.workspaceId], list.byId, orderState);
        return {
            ...workspace,
            sessionIds: pinCurrentBlank(baseOrder, currentBlank !== undefined && memberIds.includes(currentBlank) ? currentBlank : undefined),
        };
    }), [currentBlank, list.byId, orderBy, orderState, sessionOrderByAccount, workspaces]);
    const orderedUngroupedSessionIds = useMemo(() => {
        const baseOrder = orderBy === 'updated'
            ? orderByRecency(ungroupedMemberIds, list.byId)
            : reconcileManualOrder(ungroupedMemberIds, sessionOrderByAccount[UNGROUPED_KEY], list.byId, orderState);
        return pinCurrentBlank(baseOrder, currentBlank !== undefined && ungroupedMemberIds.includes(currentBlank) ? currentBlank : undefined);
    }, [currentBlank, list.byId, orderBy, orderState, sessionOrderByAccount, ungroupedMemberIds]);
    const orderedFlatSessionIds = useMemo(() => {
        const baseOrder = orderBy === 'updated'
            ? orderByRecency(flatMemberIds, list.byId)
            : reconcileManualOrder(flatMemberIds, sessionOrderByAccount[FLAT_SESSION_ORDER_KEY], list.byId, orderState);
        return pinCurrentBlank(baseOrder, currentBlank !== undefined && flatMemberIds.includes(currentBlank) ? currentBlank : undefined);
    }, [currentBlank, flatMemberIds, list.byId, orderBy, orderState, sessionOrderByAccount]);
    const orderedPresentationGroups = useMemo(() => presentationGroups.map(group => {
        const members = new Set(group.sessionIds);
        return { ...group, sessionIds: orderedFlatSessionIds.filter(id => members.has(id)) };
    }), [orderedFlatSessionIds, presentationGroups]);
    const activeSessionOrders = useMemo(() => Object.fromEntries([
        ...orderedWorkspaces.map(workspace => [workspace.workspaceId, workspace.sessionIds]),
        [UNGROUPED_KEY, orderedUngroupedSessionIds],
        [FLAT_SESSION_ORDER_KEY, orderedFlatSessionIds],
    ]), [orderedFlatSessionIds, orderedUngroupedSessionIds, orderedWorkspaces]);
    useEffect(() => {
        if (workspacePhase !== 'ready')
            return;
        actions.retainAccountKeys([
            UNGROUPED_KEY,
            FLAT_SESSION_ORDER_KEY,
            ...workspaces.map(workspace => workspace.workspaceId),
        ]);
    }, [actions.retainAccountKeys, workspacePhase, workspaces]);
    useEffect(() => {
        if (list.phase !== 'ready' || workspaceReady || orderBy !== 'manual' || currentBlank === undefined)
            return;
        // A first prompt can end blank pinning before the Workspace baseline arrives.
        // Preserve saved members until that baseline can establish departures.
        const changed = {};
        for (const [key, ids] of Object.entries(activeSessionOrders)) {
            if (key !== FLAT_SESSION_ORDER_KEY && workspacePhase !== 'ready')
                continue;
            const saved = sessionOrderByAccount[key] ?? [];
            if (ids[0] !== currentBlank || saved[0] === currentBlank)
                continue;
            changed[key] = [currentBlank, ...saved.filter(id => id !== currentBlank)];
        }
        if (Object.keys(changed).length > 0)
            actions.syncSessionOrders(changed);
    }, [
        actions.syncSessionOrders,
        activeSessionOrders,
        currentBlank,
        list.phase,
        orderBy,
        sessionOrderByAccount,
        workspacePhase,
        workspaceReady,
    ]);
    useEffect(() => {
        if (list.phase !== 'ready' || !workspaceReady || orderBy !== 'manual' || currentBlank === undefined)
            return;
        const moved = Object.entries(activeSessionOrders).some(([key, ids]) => ids[0] === currentBlank && sessionOrderByAccount[key]?.[0] !== currentBlank);
        if (moved)
            actions.syncSessionOrders(activeSessionOrders);
    }, [
        actions.syncSessionOrders,
        activeSessionOrders,
        currentBlank,
        list.phase,
        orderBy,
        sessionOrderByAccount,
        workspaceReady,
    ]);
    const saveSessionOrder = useCallback((accountKey, order) => {
        actions.setSessionOrder(accountKey, order, activeSessionOrders);
    }, [actions, activeSessionOrders]);
    // The query outlives the tree and the input (both wide-only) so collapsing
    // does not silently drop an in-progress filter.
    const [query, setQuery] = useState('');
    const [searchExpanded, setSearchExpanded] = useState(false);
    const [searchSpacingMotionEnabled, setSearchSpacingMotionEnabled] = useState(false);
    const [lastSearchRequest, setLastSearchRequest] = useState(0);
    // Search state must commit before the effect expands the shell's external store.
    if (lastSearchRequest !== shortcutState.searchRequest) {
        setLastSearchRequest(shortcutState.searchRequest);
        if (shortcutState.searchRequest !== 0) {
            setSearchExpanded(true);
            setSearchSpacingMotionEnabled(wide);
        }
    }
    // Search gestures animate spacing; entering wide layout from the rail lands at its final geometry.
    if (!wide && searchSpacingMotionEnabled)
        setSearchSpacingMotionEnabled(false);
    const changeSearchExpanded = useCallback((expanded) => {
        setSearchSpacingMotionEnabled(wide);
        setSearchExpanded(expanded);
    }, [wide]);
    const [revealSessionId, setRevealSessionId] = useState(undefined);
    const normalizedQuery = sanitizeSearchQuery(query).trim();
    const [remoteSearch, setRemoteSearch] = useState({
        query: '',
        status: 'idle',
        items: [],
        hasMore: false,
        complete: true,
    });
    const [searchAttempt, setSearchAttempt] = useState(0);
    const retrySearch = useCallback(() => { setSearchAttempt(attempt => attempt + 1); }, []);
    const [refill, setRefill] = useState();
    const requestRefill = useCallback((ids) => {
        const attempt = { ids: new Set(ids), pending: true };
        setRefill(attempt);
        const finish = () => setRefill(current => current === attempt ? { ...attempt, pending: false } : current);
        void refreshSessionList().then(finish, finish);
    }, [refreshSessionList]);
    const searchRoot = useRef(null);
    const searchInput = useRef(null);
    // The list area is this section's own vertical scroller; the sidebar hands wheel
    // scrolling over its viewport to it once the navigation has moved away.
    const { bindScrollerRef } = useSectionScroller();
    const focusSearch = useCallback(() => {
        searchInput.current?.focus({ preventScroll: true });
    }, []);
    // Section-header ＋ opens the picker menu (same popover in wide and rail
    // states; the menu anchors on this button).
    const wsPickerOpen = shortcutState.addRequested;
    const wsPlusRef = useRef(null);
    const pickFlow = useRef(null);
    // The flow below adopts a header action's directory as it adopts one of its own picks. An action that answers
    // after this region is gone finds no flow and adds nothing.
    const addWorkspace = useCallback(async (path) => await pickFlow.current?.adopt(path) ?? false, []);
    const workspaceActionRequest = useWorkspaceActionRequest(value => value);
    const openSearchResult = useCallback((sessionId) => {
        if (archivedSessionIds.includes(sessionId)) {
            notifyArchivedNotOpenable();
            return;
        }
        setRevealSessionId(sessionId);
        setQuery('');
        changeSearchExpanded(false);
        open(sessionId);
    }, [archivedSessionIds, changeSearchExpanded, notifyArchivedNotOpenable, open]);
    const acknowledgeSessionReveal = useCallback((sessionId) => {
        setRevealSessionId(current => current === sessionId ? undefined : current);
    }, []);
    useEffect(() => {
        if (normalizedQuery !== '')
            setRevealSessionId(undefined);
    }, [normalizedQuery]);
    // Search takes focus once per opening or shortcut request, including after a hidden sidebar opens for it.
    // Reopening a drawer whose search stayed expanded leaves focus where the drawer puts it.
    const searchFocusPending = useRef(false);
    useEffect(() => {
        searchFocusPending.current = searchExpanded;
    }, [searchExpanded]);
    useEffect(() => {
        if (shortcutState.searchRequest === 0)
            return;
        closeAddWorkspace();
        if (!wide || searchInput.current?.closest('[inert]')) {
            searchFocusPending.current = true;
            expandSidebar();
        }
        else
            focusSearch();
    }, [shortcutState.searchRequest, focusSearch]);
    useEffect(() => {
        if (!wide || collapsed || !searchExpanded || !searchFocusPending.current)
            return;
        searchFocusPending.current = false;
        focusSearch();
    }, [wide, collapsed, searchExpanded, focusSearch]);
    // A rail click can mount this listener during its bubble phase. Capture starts
    // with the next click, so only a subsequent outside gesture dismisses search.
    useEffect(() => {
        if (!wide || !searchExpanded)
            return;
        const onClick = (event) => {
            if (searchRoot.current?.contains(event.target) === true)
                return;
            searchInput.current?.blur();
            if (normalizedQuery !== '')
                return;
            changeSearchExpanded(false);
        };
        document.addEventListener('click', onClick, true);
        return () => { document.removeEventListener('click', onClick, true); };
    }, [normalizedQuery, wide, searchExpanded, changeSearchExpanded]);
    const archivedSearch = ARCHIVED_SEARCH[archivedFilter];
    // The Host filters archived Sessions when the search starts, so a changed archive set searches again unless
    // archived Sessions are included either way.
    const searchedArchive = archivedSearch === 'include' ? undefined : nativeArchivedSessionIds;
    const scope = useMemo(() => ({ normalizedQuery, archivedSearch, searchedArchive }), [normalizedQuery, archivedSearch, searchedArchive]);
    const [page, setPage] = useState({ scope, limit: searchResultLimit });
    if (page.scope !== scope)
        setPage({ scope, limit: searchResultLimit });
    const { before } = page;
    const showMore = useCallback(() => {
        const fetch = remoteSearch.hasMore && remoteSearch.items.length <= page.limit;
        setPage({ scope, limit: page.limit + searchResultLimit, before: fetch ? remoteSearch.items : before });
    }, [scope, page.limit, searchResultLimit, before, remoteSearch]);
    useEffect(() => {
        if (normalizedQuery === '') {
            setRefill(undefined);
            setRemoteSearch({ query: '', status: 'idle', items: [], hasMore: false, complete: true });
            return;
        }
        const controller = new AbortController();
        const base = { query: normalizedQuery };
        const expanded = before !== undefined;
        setRemoteSearch(previous => expanded
            ? { ...previous, status: 'loading' }
            : { ...base, status: 'loading', items: [], hasMore: false, complete: true });
        // Keep earlier pages in place. Refresh only the active window while indexing catches up.
        const seen = before?.map(item => item.sessionId);
        const announced = new Set(seen);
        let windowItems = [];
        const run = async (refresh) => {
            const fresh = new Map();
            let delivered = false;
            const frames = searchSessions({
                ...base, archived: archivedSearch,
                ...seen ? { expanded: true, seen } : {},
                ...refresh || expanded ? { continuation: true } : {},
            }, controller.signal);
            for await (const frame of frames) {
                if (controller.signal.aborted)
                    return true;
                if (frame.type === 'matches') {
                    for (const item of frame.items)
                        fresh.set(item.sessionId, item);
                    const added = frame.items.filter(item => !announced.has(item.sessionId));
                    if (added.length > 0) {
                        delivered = true;
                        for (const item of added)
                            announced.add(item.sessionId);
                        onSearchItems?.(added, controller.signal);
                    }
                    if (!refresh && !expanded) {
                        setRemoteSearch({ ...base, status: 'loading', items: [...fresh.values()], hasMore: false, complete: true });
                    }
                }
                else {
                    // With a disabled/completed index, local metadata can be the only match.
                    if (!refresh && !delivered)
                        onSearchItems?.([], controller.signal);
                    const retained = [];
                    for (const item of windowItems) {
                        const updated = fresh.get(item.sessionId);
                        if (updated) {
                            retained.push(updated);
                            fresh.delete(item.sessionId);
                        }
                    }
                    windowItems = [...retained, ...fresh.values()];
                    setRemoteSearch({
                        ...base, status: frame.available ? 'ready' : 'unavailable', items: [...(before ?? []), ...windowItems],
                        complete: frame.complete, progress: frame.progress, hasMore: frame.hasMore && windowItems.length > 0,
                    });
                    return frame.complete || (frame.progress !== undefined && frame.progress.state !== 'indexing');
                }
            }
            return true;
        };
        let timer = 0;
        // An incomplete search repeats only once the synced pauses arrive, which reruns this effect.
        const retry = searchRetryMs === undefined || searchRetryMaxMs === undefined
            ? undefined
            : { delay: Math.min(searchRetryMs, searchRetryMaxMs), max: searchRetryMaxMs };
        const schedule = (refresh, delay) => {
            timer = window.setTimeout(() => {
                run(refresh).then((complete) => {
                    if (complete || controller.signal.aborted || retry === undefined)
                        return;
                    schedule(true, retry.delay);
                    retry.delay = Math.min(retry.delay * 2, retry.max);
                }, () => {
                    if (controller.signal.aborted)
                        return;
                    setRemoteSearch(previous => ({
                        ...previous, status: 'error', complete: true, hasMore: false,
                    }));
                });
            }, delay);
        };
        schedule(false, expanded ? 0 : SEARCH_DEBOUNCE_MS);
        return () => {
            window.clearTimeout(timer);
            controller.abort();
        };
    }, [normalizedQuery, archivedSearch, searchedArchive, before, searchSessions, searchAttempt,
        onSearchItems, searchRetryMs, searchRetryMaxMs]);
    const presentedSearch = useMemo(() => projectSearchItems === undefined || remoteSearch.items.length === 0
        ? remoteSearch
        : { ...remoteSearch, items: projectSearchItems(remoteSearch.items) }, [projectSearchItems, remoteSearch]);
    // The search results' restore button; the row actions own the rest of the
    // Session verbs as slot entries.
    const onSessionUnarchive = useCallback((sessionId) => {
        unarchiveSession(sessionId).catch((reason) => {
            console.warn('session unarchive rejected:', reason);
        });
    }, [unarchiveSession]);
    const pickOrder = useCallback((mode) => {
        actions.setOrderBy(mode, activeSessionOrders);
    }, [actions, activeSessionOrders]);
    const renderDirectoryFlow = useCallback((owner) => renderSlot('sidebar.workspaces.directoryFlow', owner), [renderSlot]);
    const pickWorkspace = useCallback((workspaceId) => {
        closeAddWorkspace();
        startSession(workspaceId, { clearPreviousDraft: false });
    }, [closeAddWorkspace, startSession]);
    const closePicker = useCallback(() => { closeAddWorkspace(); }, [closeAddWorkspace]);
    return (_jsxs("div", { className: clsx(css.root, !wide && css.rail), children: [renderSlot('sidebar.workspaces.before', { wide }), _jsxs("div", { className: clsx(css.sectionHeader, wide && searchSpacingMotionEnabled && css.searchSpacingMotion), "data-sidebar-workspace-header": "", children: [wide && (_jsx("span", { className: clsx(css.sectionLabel, css.wide, searchExpanded && css.sectionLabelHidden), children: groupBy === 'flat' ? t('section.sessions') : t('section.workspaces') })), wide && (_jsx("div", { className: clsx(css.searchSlot, searchExpanded && css.searchSlotExpanded), children: _jsxs("div", { ref: searchRoot, className: clsx(css.search, searchExpanded && css.searchExpanded), onClick: () => {
                                closeAddWorkspace();
                                changeSearchExpanded(true);
                                focusSearch();
                            }, children: [_jsx(Tooltip, { label: t('search'), shortcutKeys: searchShortcut?.keys, side: "bottom", delayMs: 500, disabled: searchExpanded, portal: true, children: _jsx("button", { type: "button", className: css.searchButton, "aria-label": t('search.sessions.aria'), "aria-keyshortcuts": searchShortcut?.aria, "aria-expanded": searchExpanded, onClick: () => {
                                            requestSearch();
                                        }, children: _jsx(IconSearchOutlineRegular, { size: searchExpanded ? 11 : 14 }) }) }), _jsx("input", { ref: searchInput, className: css.searchInput, type: "text", placeholder: t('search.placeholder'), maxLength: SEARCH_QUERY_MAX_CODE_UNITS, value: query, tabIndex: searchExpanded ? 0 : -1, onChange: (e) => { setQuery(sanitizeSearchQuery(e.target.value)); }, onKeyDown: (e) => {
                                        if (e.key !== 'Escape')
                                            return;
                                        setQuery('');
                                        changeSearchExpanded(false);
                                    } }), searchExpanded && (_jsx("button", { type: "button", className: css.clearButton, "aria-label": t('search.clear'), onClick: (e) => {
                                        e.stopPropagation();
                                        setQuery('');
                                        changeSearchExpanded(false);
                                    }, children: _jsx(IconCloseFillRegular, {}) }))] }) })), _jsxs("div", { className: clsx(css.headerActions, wide && searchExpanded && css.headerActionsHidden), children: [wide && (_jsx(ViewOptionsMenu, { groupBy: groupBy, orderBy: orderBy, archivedFilter: archivedFilter, onGroupPick: actions.setGroupBy, onOrderPick: pickOrder, onArchivedFilterPick: actions.setArchivedFilter, t: t })), directoryFlowAvailable && (_jsx(Tooltip, { label: t('workspace.add'), shortcutKeys: addShortcut?.keys, side: "bottom", delayMs: 500, portal: true, children: _jsx("button", { ref: wsPlusRef, type: "button", className: css.iconButton, "aria-label": t('workspace.add'), "aria-keyshortcuts": addShortcut?.aria, onClick: () => {
                                        requestAddWorkspace();
                                    }, children: _jsx(IconProjectAddOutlineRegular, { size: wide ? 16 : 18 }) }) }))] }), headerActions > 0 && (_jsx("div", { className: clsx(css.headerActions, css.headerActionList, searchExpanded && css.headerActionsHidden), style: { '--workspace-header-action-count': headerActions }, children: renderSlot('sidebar.workspaces.header.action', { busy: shortcutState.directoryBusy, addWorkspace }) })), _jsx(WorkspacePickFlow, { t: t, open: wsPickerOpen, anchorRef: wsPlusRef, useWorkspaces: useWorkspaces, createWorkspace: createWorkspace, useDirectoryFlow: useDirectoryFlow, renderDirectoryFlow: renderDirectoryFlow, addOnly: true, ref: pickFlow, onBusyChange: setDirectoryBusy, side: "right", onPick: pickWorkspace, onClose: closePicker })] }), !wide && _jsx("div", { className: css.search, children: _jsx(Tooltip, { label: t('search'), shortcutKeys: searchShortcut?.keys, portal: true, children: _jsx("button", { type: "button", className: css.searchButton, "aria-label": t('search.sessions.aria'), "aria-keyshortcuts": searchShortcut?.aria, onClick: () => {
                            requestSearch();
                        }, children: _jsx(IconSearchOutlineRegular, { size: 18 }) }) }) }), _jsxs("div", { ref: wide ? bindScrollerRef : undefined, className: clsx(css.listArea, collapsed && css.collapsing), "data-sidebar-list-area": "", children: [wide && normalizedQuery !== '' && (_jsx(SearchResults, { usePanelInfo: usePanelInfo, useSessionAccess: useSessionAccess, useSessions: useSessions, useSessionStatus: useSessionStatus, open: openSearchResult, onUnarchive: onSessionUnarchive, workspaces: workspaces, archivedSessionIds: archivedSessionIds, archivedFilter: archivedFilter, query: normalizedQuery, remote: presentedSearch, presentationGroups: presentationGroups, metadataReady: list.phase === 'ready' && workspaceReady && !searchMembershipPending, refill: refill, requestRefill: requestRefill, retrySearch: retrySearch, resultLimit: page.limit, showMore: showMore, renderSlot: renderSlot, home: home, t: t })), wide && normalizedQuery === '' && (groupBy === 'flat'
                        ? (_jsx(FlatList, { useSessionAccess: useSessionAccess, usePanelInfo: usePanelInfo, list: list, sessionIds: orderedFlatSessionIds, rowState: rowState, onLeaveArchivedOnly: leaveArchivedOnly, workspaceReady: workspaceReady, animationResetKey: `${groupBy}/${orderBy}/${archivedFilter}`, useSessionStatus: useSessionStatus, open: guardedOpen, onSessionRenameRequest: requestSessionRename, renderSlot: renderSlot, renderFactorySlot: renderFactorySlot, useContextMenu: useContextMenu, useContextMenuOpener: useContextMenuOpener, setSessionOrder: saveSessionOrder, revealSessionId: revealSessionId, onSessionRevealed: acknowledgeSessionReveal, home: home, t: t }))
                        : (_jsx(SessionTree, { useSessionAccess: useSessionAccess, useWorkspaceAccess: useWorkspaceAccess, usePanelInfo: usePanelInfo, list: list, shortcuts: shortcuts, useSessionStatus: useSessionStatus, onSessionRenameRequest: requestSessionRename, renderSlot: renderSlot, renderFactorySlot: renderFactorySlot, useContextMenu: useContextMenu, useContextMenuOpener: useContextMenuOpener, workspaces: orderedWorkspaces, presentationGroups: orderedPresentationGroups, ungroupedSessionIds: orderedUngroupedSessionIds, workspaceReady: workspaceReady, nestWorkspaces: groupBy === 'workspace-tree', animationResetKey: `${groupBy}/${orderBy}/${archivedFilter}`, groupExpansion: groupExpansion, setGroupExpanded: setGroupExpanded, setSessionOrder: saveSessionOrder, rowState: rowState, onLeaveArchivedOnly: leaveArchivedOnly, startSession: startSession, open: guardedOpen, insertWorkspaceBefore: insertWorkspaceBefore, revealSessionId: revealSessionId, onSessionRevealed: acknowledgeSessionReveal, home: home, t: t })))] }), workspaceActionRequest !== null && _jsx(WorkspaceDialogs, { request: workspaceActionRequest, workspaces: workspaces, deleteWorkspace: deleteWorkspace, settleWorkspaceAction: settleWorkspaceAction, t: t }, `${workspaceActionRequest.action}/${workspaceActionRequest.workspaceId}`)] }));
}
