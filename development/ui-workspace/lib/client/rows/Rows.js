// Generated from runtime/alpha3/compat/ui-workspace/src/client/rows/Rows.tsx; edit the TypeScript source.
import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
/**
 * Renders Session and workspace rows (Figma 14:3080). Use the same captured actions for menu buttons and
 * right-click. Suppress hover cards while the corresponding menu is open.
 * @see [Hover cards](../../../README.md#hover-cards)
 */
import { useCallback, useEffect, useId, useRef } from 'react';
import clsx from 'clsx';
import { HoverCard, IconArchiveOutlineRegular, MarqueeText, IconFolderCloseRegular, IconFolderOpenRegular, IconNewChatOutlineRegular, IconPinFillRegular, IconTriangleRightFillRegular, relativeTime, StateDot, Tooltip, useHoverMarquee, useRowDragPreview, } from '@deepseek-ai/dsh-client-ui-primitives/client';
import { abbreviateHomePath } from '@deepseek-ai/dsh-util-workspace-path';
import css from './Rows.module.css';
/** Sidebar-owned layout values needed by row copies mounted outside the sidebar. */
const DRAG_PREVIEW_PROPERTIES = [
    '--dsh-sidebar-row-padding',
    '--dsh-sidebar-label-gap',
    '--dsh-sidebar-paint-inset',
];
/** Drag data type carrying a dragged Session row's id. */
const SESSION_DRAG_TYPE = 'application/x-dsh-session';
/** Row display title: blank rows show the localized New Session label. */
function displayTitle(node, t) {
    return node.blank ? t('session.new') : (node.title || t('session.untitled'));
}
/** Localized compact relative time ("刚刚"/"5分钟" in zh, "now"/"5min" in en). */
function timeLabel(updatedAt, now, t) {
    const { unit, n } = relativeTime(updatedAt, now);
    return unit === 'now' ? t('time.now') : t(`time.${unit}`, { n });
}
/** Hover-card variant: distances wrap in the ago template; the now bucket stays bare (no "now ago"). */
function hoverTimeLabel(updatedAt, now, t) {
    const { unit, n } = relativeTime(updatedAt, now);
    return unit === 'now' ? t('time.now') : t('time.ago', { t: t(`time.${unit}`, { n }) });
}
/**
 * Absolute creation time through the dictionary's date template (the message
 * clock pattern): `toLocaleString` would follow the browser language, not the
 * app locale, and produce mixed-language text after a switch.
 */
function createdLabel(createdAt, t) {
    const d = new Date(createdAt);
    const pad2 = (v) => String(v).padStart(2, '0');
    const date = t('date.ymd', { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate() });
    return t('hover.created', { time: `${date} ${pad2(d.getHours())}:${pad2(d.getMinutes())}` });
}
/** Hover-card body: workspace title, display directory path, absolute creation time. */
function WorkspaceHoverContent({ label, cwd, createdAt, t }) {
    return (_jsxs("div", { className: css.hoverContent, children: [_jsx("div", { className: css.hoverTitle, children: label }), _jsx("div", { className: css.hoverPath, children: cwd }), _jsx("div", { className: css.hoverTime, children: createdLabel(createdAt, t) })] }));
}
/** Pointer-position half of a row (insert line above or below). */
function rowHalf(e) {
    const rect = e.currentTarget.getBoundingClientRect();
    return e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
}
/**
 * Project (workspace) header row: folder + title;
 * hover reveals the chevron and, on a real Workspace, the create button;
 * dwelling on a real Workspace shows its hover card. The ungrouped bucket
 * has neither, because it has no backing Workspace to start a Session in.
 * `containsCurrent` arrives on the node (derivation fact, no renderer scan).
 * Create and drag follow the Workspace access snapshot. Menu providers own
 * their access checks; the ungrouped bucket has no Workspace menu.
 * @param props.group - derived group node.
 * @param props.containsCurrentDescendant - highlight an ancestor even when its subtree is collapsed.
 * @param props.onToggle - expand/collapse the group.
 * @param props.onCreate - start a frontend Session inside the given Workspace.
 * @param props.drag - optional workspace-row drag wiring.
 * @param props.home - host account home for POSIX hover-path abbreviation.
 * @param props.t - the browser root's locale seat.
 * @returns the row element.
 */
export function ProjectRowItem(props) {
    const workspaceId = props.group.workspaceId;
    return workspaceId === undefined
        ? _jsx(UngroupedProjectRow, { ...props })
        : _jsx(WorkspaceProjectRow, { ...props, workspaceId: workspaceId });
}
/** The ungrouped bucket's header: no backing Workspace to start a Session in or reorder. */
function UngroupedProjectRow(props) {
    return _jsx(ProjectRow, { ...props, actions: { reorder: false } });
}
/** A real Workspace's header: every action asks that Workspace's resource. */
function WorkspaceProjectRow({ workspaceId, ...props }) {
    const { useWorkspaceAccess } = props;
    const create = useWorkspaceAccess(workspaceId, 'session/create');
    const actions = {
        create: create ? () => { props.onCreate(workspaceId); } : undefined,
        reorder: useWorkspaceAccess(workspaceId, 'workspace/insertBefore'),
    };
    return _jsx(ProjectRow, { ...props, actions: actions });
}
function ProjectRow({ group, containsCurrentDescendant = false, onToggle, drag: offeredDrag, home, newShortcut, t, actions, renderFactorySlot, useContextMenuOpener, useContextMenu, }) {
    const { getTriggerProps } = useContextMenu();
    const drag = actions.reorder ? offeredDrag : undefined;
    const create = actions.create;
    const row = group;
    // The ungrouped bucket has no workspace title: its label is dictionary copy.
    const label = row.key === '' ? t('group.ungrouped') : row.label;
    const active = containsCurrentDescendant || (group.expanded && group.containsCurrent);
    // The row's gesture and its button share one opener id, so a menu for the
    // same Workspace opened elsewhere leaves this row unchanged.
    const menuOpener = useId();
    const menuOpen = useContextMenuOpener(opener => opener === menuOpener);
    const dragPreview = useRowDragPreview(css.dragPreview, DRAG_PREVIEW_PROPERTIES);
    const workspaceMenuTarget = row.workspaceId !== undefined && row.cwd !== undefined
        ? { workspaceId: row.workspaceId, path: row.cwd } : undefined;
    const ownRow = (_jsxs("div", { className: clsx(css.projectRow, menuOpen && css.menuOpen), "data-row-key": `workspace:${group.key}`, role: "treeitem", "aria-expanded": row.expanded, onClick: onToggle, ...getTriggerProps(workspaceMenuTarget === undefined
            ? undefined
            : { kind: 'workspace', value: { ...workspaceMenuTarget, displayTitle: label } }, undefined, menuOpener), draggable: drag !== undefined, onDragStart: drag === undefined
            ? undefined
            : (e) => {
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', row.key);
                drag.start();
                dragPreview.start(e);
            }, onDragEnd: () => { if (dragPreview.clear())
            drag?.end(); }, children: [_jsx("span", { className: clsx(css.slot, css.folder, active && css.folderActive), children: row.expanded ? _jsx(IconFolderOpenRegular, {}) : _jsx(IconFolderCloseRegular, {}) }), _jsx("span", { className: clsx(css.slot, css.chevron), children: _jsx(IconTriangleRightFillRegular, { className: clsx(css.arrow, row.expanded && css.arrowOpen) }) }), _jsx("span", { className: css.projectText, children: _jsx("span", { className: css.title, children: label }) }), _jsxs("span", { className: css.rowActions, children: [workspaceMenuTarget !== undefined && (renderFactorySlot('contextMenu.button', {
                        target: { kind: 'workspace', value: { ...workspaceMenuTarget, displayTitle: label } },
                        label: t('actions.workspace.aria', { name: label }),
                        size: 'row',
                        opener: menuOpener,
                    })), create !== undefined && (_jsx(Tooltip, { label: t('actions.newSession'), shortcutKeys: newShortcut?.keys, side: "bottom", align: "end", delayMs: 500, portal: true, children: _jsx("button", { type: "button", className: css.iconButton, "aria-keyshortcuts": newShortcut?.aria, "aria-label": t('actions.newSession.aria', { name: label }), onClick: (e) => { e.stopPropagation(); create(); }, children: _jsx(IconNewChatOutlineRegular, { size: 14 }) }) }))] })] }));
    // The ungrouped bucket has no backing Workspace: no card to show.
    if (row.createdAt === undefined)
        return ownRow;
    return (_jsx(HoverCard, { anchor: ownRow, content: _jsx(WorkspaceHoverContent, { label: row.label, cwd: row.cwd === undefined ? undefined : abbreviateHomePath(row.cwd, home), createdAt: row.createdAt, t: t }), openDelayMs: 800, grouped: true, disabled: menuOpen, copyText: row.cwd, copyLabel: t('copy'), copiedLabel: t('hover.copied') }));
}
/* v8 ignore next 3 -- closed-union backstop; only reached if the status is forged */
function assertNever(value) {
    throw new Error(`unknown pending interaction: ${String(value)}`);
}
/**
 * Session status presentation; pending interaction is primary and live activity
 * outranks completion reminders.
 */
export function sessionStatuses(node, t) {
    const subagents = node.runningSubagentCount === 0
        ? undefined
        : {
            state: 'ongoing',
            label: t(node.runningSubagentCount === 1
                ? 'status.subagentsRunning.one'
                : 'status.subagentsRunning.other', { n: node.runningSubagentCount }),
        };
    let pending;
    switch (node.pendingInteraction) {
        case 'approval':
            pending = {
                state: 'warning',
                label: t('status.waitingApproval'),
                trailingLabel: t('status.compact.approval'),
            };
            break;
        case 'plan-review':
            pending = {
                state: 'warning',
                label: t('status.planReview'),
                trailingLabel: t('status.compact.planReview'),
            };
            break;
        case 'question':
            pending = {
                state: 'warning',
                label: t('status.waitingAnswer'),
                trailingLabel: t('status.compact.answer'),
            };
            break;
        case undefined: break;
        /* v8 ignore next -- closed PendingInteractionStatus union */
        default: return assertNever(node.pendingInteraction);
    }
    const completion = node.failed
        ? { state: 'error', label: t('status.failed') }
        : { state: 'done', label: t('status.unread') };
    const unread = node.completed ? [completion] : [];
    if (pending !== undefined)
        return subagents === undefined ? [pending, ...unread] : [pending, subagents, ...unread];
    if (node.running) {
        const primary = { state: 'ongoing', label: t('status.running') };
        return subagents === undefined ? [primary, ...unread] : [primary, subagents, ...unread];
    }
    if (subagents !== undefined)
        return [subagents, ...unread];
    if (node.completed)
        return [completion];
    return [{ state: 'idle', label: t('status.idle') }];
}
/** Primary status dot plus every status's screen-reader label, shared by the search and session rows. */
export function SessionStatusDots({ statuses }) {
    return (_jsxs(_Fragment, { children: [_jsx(StateDot, { state: statuses[0].state }), statuses.map(status => (_jsx("span", { className: css.visuallyHidden, children: status.label }, status.label)))] }));
}
/** Non-interactive pinned-row marker; the enclosing row remains the only action. */
function PinnedIndicator({ t }) {
    const label = t('row.pinned');
    return (_jsx("span", { className: css.pinIndicator, role: "img", "aria-label": label, title: label, children: _jsx(IconPinFillRegular, { size: 14 }) }));
}
/**
 * Hover-card body: full title, display working directory, relative time, the Session's own scheduled-task
 * section, and every relevant live status. The task section sits above the
 * status lines so they stay the card's trailing status line.
 */
export function SessionHoverContent({ node, cwd, now, renderSlot, t }) {
    // Archived rows show live activity but suppress idle and unread reminders.
    const statuses = sessionStatuses(node.archived ? { ...node, completed: false } : node, t)
        .filter(status => !(node.archived && status.state === 'idle'));
    return (_jsxs("div", { className: css.hoverContent, children: [_jsx("div", { className: css.hoverTitle, children: displayTitle(node, t) }), cwd !== undefined && _jsx("div", { className: css.hoverPath, children: cwd }), !node.blank && _jsx("div", { className: css.hoverTime, children: hoverTimeLabel(node.updatedAt, now, t) }), renderSlot('sidebar.session.row.hover', { sessionId: node.id }), statuses.map(status => (_jsxs("div", { className: css.hoverStatus, children: [_jsx(StateDot, { state: status.state }), _jsx("span", { children: status.label })] }, status.label))), node.archived && (_jsxs("div", { className: clsx(css.hoverStatus, css.hoverArchived), children: [_jsx(IconArchiveOutlineRegular, { size: 14 }), _jsx("span", { children: t('row.archived') })] }))] }));
}
/**
 * One top-level 32px session row: leading 16px cell (status dot, or the
 * leading seat while the row's primary state is idle), title, relative time or
 * compact pending label, and the row actions menu. A row that owns a state dot
 * keeps that cell and renders no seat, so an ambient automation mark never
 * appears beside the row's own state dot. An archived row keeps the cell blank:
 * neither marker renders there, and its live status stays on the hover card.
 * The row accepts Tab focus and opens with unmodified Enter or Space; descendant controls
 * handle their own activation without opening the row.
 * @param props.node - derived session node.
 * @param props.currentId - selected session id (row highlight).
 * @param props.now - epoch ms for relative-time formatting.
 * @param props.onOpen - open a session by id.
 * @param props.onRenameRequest - open the rename dialog from a title double-click (id + current title);
 * called only after a single press on the title since the window last lost focus.
 * @param props.renderSlot - child-seat renderer for the row's action lists
 * (`sidebar.workspaces.session.menu.item` / `sidebar.workspaces.session.row.action`),
 * its leading and trailing decorations, and its hover-card section.
 * @param props.onReveal - scroll the given row into view after search navigation, then acknowledge it.
 * @param props.drag - optional row-drag target wiring; blank rows, and rows whose access excludes
 * `workspace/insertSessionBefore`, cannot start a drag.
 * @param props.home - host account home for POSIX hover-path abbreviation.
 * @param props.useSessionAccess - the browser root's Session access Hook; the title double-click
 * renames only while it allows `session/rename`.
 * @param props.t - the browser root's locale seat.
 * @returns the session row.
 */
export function SessionNodeItem({ node, currentId, now, onOpen, onRenameRequest, renderSlot, renderFactorySlot, useContextMenuOpener, useContextMenu, onReveal, drag, home, useSessionAccess, t, }) {
    const { getTriggerProps } = useContextMenu();
    const row = node;
    const title = displayTitle(node, t);
    const selected = node.id === currentId;
    const statuses = sessionStatuses(node, t);
    const primaryStatus = statuses[0];
    const showStatus = primaryStatus.state !== 'idle';
    // Archived rows hold their in-place grayed slot, so manual reorder cannot
    // move them. Pinned rows drag within the pinned block: the browser gates
    // their drop targets to fellow pinned rows.
    const renamable = useSessionAccess(node.id, 'session/rename');
    const reorderable = useSessionAccess(node.id, 'workspace/insertSessionBefore');
    const draggable = !row.blank && !row.archived;
    const reorderDraggable = draggable && drag !== undefined && reorderable;
    // The row's gesture and its button share one opener id, so the conversation
    // title's menu for the same Session leaves this row unchanged.
    const menuOpener = useId();
    const menuOpen = useContextMenuOpener(opener => opener === menuOpener);
    const dragPreview = useRowDragPreview(css.dragPreview, DRAG_PREVIEW_PROPERTIES);
    const rowRef = useRef(null);
    const titleRef = useRef(null);
    // A browser or desktop shell may withhold the click that activates the window, and the next
    // click then arrives with detail 2 and fires dblclick, so rename requires a
    // detail-1 press on this title since the window last lost focus.
    const renameArmed = useRef(false);
    const disarmRename = useRef(() => { renameArmed.current = false; }).current;
    const marquee = useHoverMarquee(titleRef, { hold: menuOpen });
    useEffect(() => {
        if (onReveal === undefined)
            return;
        rowRef.current?.scrollIntoView({ block: 'nearest' });
        onReveal(node);
    }, [node, onReveal]);
    const armRename = useCallback((e) => {
        if (e.detail !== 1)
            return;
        renameArmed.current = true;
        // One shared function and options: repeated presses add one listener.
        window.addEventListener('blur', disarmRename, { once: true });
    }, [disarmRename]);
    const requestRename = useCallback((e) => {
        e.stopPropagation();
        if (!renameArmed.current)
            return;
        renameArmed.current = false;
        onRenameRequest(node.id, row.title);
    }, [node.id, onRenameRequest, row.title]);
    const ownRow = (_jsxs("div", { ref: rowRef, "data-row-key": `session:${node.id}`, className: clsx(css.sessionRow, selected && css.selected, menuOpen && css.menuOpen, row.archived && css.archived, drag?.marker === 'before' && css.dropBefore, drag?.marker === 'after' && css.dropAfter), role: "treeitem", "aria-selected": selected, "aria-description": row.archived ? t('toast.archivedNotOpenable') : undefined, tabIndex: 0, onClick: () => { onOpen(node.id); }, ...getTriggerProps(row.blank ? undefined : { kind: 'session', value: { sessionId: node.id, displayTitle: row.title } }, { onKeyDown: (event) => {
                if (event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' '))
                    return;
                if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
                    return;
                event.preventDefault();
                onOpen(node.id);
            } }, menuOpener), onPointerEnter: marquee.onPointerEnter, onPointerLeave: marquee.onPointerLeave, draggable: draggable, onDragStart: !draggable
            ? undefined
            : (e) => {
                e.dataTransfer.effectAllowed = reorderDraggable ? 'copyMove' : 'copy';
                e.dataTransfer.setData(SESSION_DRAG_TYPE, node.id);
                if (reorderDraggable) {
                    e.dataTransfer.setData('text/plain', node.id);
                    drag.start();
                }
                dragPreview.start(e);
            }, onDragEnd: (e) => { if (dragPreview.clear())
            drag?.end(e.dataTransfer.dropEffect === 'copy'); }, onDragOver: drag === undefined
            ? undefined
            : (e) => {
                if (!drag.active)
                    return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                drag.hover(rowHalf(e));
            }, onDrop: drag === undefined
            ? undefined
            : (e) => {
                if (!drag.active)
                    return;
                e.preventDefault();
                drag.drop(rowHalf(e));
            }, children: [_jsx("span", { className: css.slot, children: !row.archived && !row.blank && (showStatus
                    ? _jsx(SessionStatusDots, { statuses: statuses })
                    : renderSlot('sidebar.session.row.leading', { sessionId: node.id })) }), _jsx(MarqueeText, { ref: titleRef, className: css.title, onMouseDown: armRename, onDoubleClick: row.blank || !renamable ? undefined : requestRename, children: title }), !row.blank && (_jsxs("span", { className: css.rowResting, children: [_jsx("span", { className: clsx(css.time, primaryStatus.trailingLabel === undefined && css.timestamp), "aria-hidden": primaryStatus.trailingLabel === undefined ? undefined : true, children: primaryStatus.trailingLabel ?? timeLabel(row.updatedAt, now, t) }), renderSlot('sidebar.session.row.trailing', { sessionId: node.id }), row.pinned && !row.archived && _jsx(PinnedIndicator, { t: t })] })), !row.blank && (_jsxs("span", { className: css.rowActions, onClick: (e) => { e.stopPropagation(); }, children: [renderFactorySlot('contextMenu.button', {
                        target: { kind: 'session', value: { sessionId: node.id, displayTitle: row.title } },
                        label: t('actions.session.aria', { name: title }),
                        size: 'row',
                        opener: menuOpener,
                    }), _jsx("span", { className: css.rowQuickActions, children: renderSlot('sidebar.workspaces.session.row.action', { sessionId: node.id, displayTitle: row.title }) })] }))] }));
    return (_jsx(HoverCard, { anchor: ownRow, content: _jsx(SessionHoverContent, { node: node, cwd: row.cwd === undefined ? undefined : abbreviateHomePath(row.cwd, home), now: now, renderSlot: renderSlot, t: t }), openDelayMs: 800, grouped: true, disabled: menuOpen || drag?.active === true, copyText: row.blank || row.title === '' ? undefined : row.title, copyLabel: t('copy'), copiedLabel: t('hover.copied') }));
}
