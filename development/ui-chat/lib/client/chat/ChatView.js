// Generated from runtime/alpha3/compat/ui-chat/src/client/chat/ChatView.tsx; edit the TypeScript source.
import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
// An enclosing `[data-conversation-scroll]` owns scrolling when present;
// otherwise this view owns it. Each row subscribes to one stable node key.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, FenceCodeBlock, IconChevronDownOutlineRegular, MarkdownDelegateProvider, Modal, } from '@deepseek-ai/dsh-client-ui-primitives/client';
import { isAtOrOutside } from "../contract/group-tree.js";
import { markdownLabels } from "../markdown-labels.js";
import { TurnNavigator } from "./TurnNavigator.js";
import { ChatAside } from "./ChatAside.js";
import { mergeTurnRailItems } from "./turn-rail-items.js";
import { useTextInteraction } from "./text-interaction.js";
import { useChatScroll } from "./use-chat-scroll.js";
import { fileMediaUrl, resolveWorkingDirectory, resolveWorkspacePath, sessionFileAddress, } from '@deepseek-ai/dsh-util-workspace-path';
import css from './ChatView.module.css';
/** Host/OS refusal text for the file-open dialog; empty throws keep a locale fallback. */
function openFailureMessage(error, fallback) {
    const message = error instanceof Error ? error.message : String(error);
    return message === '' ? fallback : message;
}
/**
 * Durable input identities suppress matching echoes in the same render.
 * The last input's Turn also distinguishes an empty opening control from
 * one whose human input or trigger notice is already present.
 */
function observedInputs(order, nodes) {
    const observed = new Set();
    let lastInputTurn;
    for (const key of order) {
        const node = nodes.get(key);
        if (node === undefined || !isAtOrOutside(node, 'input'))
            continue;
        if (node.location.kind === 'turn' || node.location.kind === 'step')
            lastInputTurn = node.location.turn.turn;
        const data = node.data;
        const source = typeof data === 'object' && data !== null && 'source' in data ? data.source : undefined;
        if (typeof source === 'object' && source !== null && 'kind' in source && source.kind === 'user'
            && 'rpcId' in source && typeof source.rpcId === 'string')
            observed.add(source.rpcId);
    }
    return { rpcIds: observed, lastInputTurn };
}
/** How long fold transitions stay enabled after a Turn stops running. */
const MOTION_TAIL_MS = 800;
/**
 * The chat view slot entry: pure component over the composed props; each
 * ordered business Node crosses the keyed renderer seat.
 */
export function ChatView({ useSession, useChat, useConversation, renderSlot, sessionId, openFile, openExternalLink, resolveFilePath, openView, useContextMenu, loadOlder, consumeOlder, loadThrough, loadImage, inspectCall, inspectRequest, chatScroll, forkAt, usePresentation, useProjection, useInteractionIds, dispatchInteraction, t, fileDrag, }) {
    const { getTriggerProps } = useContextMenu();
    const execHost = useProjection('workingDirectoryHost') ?? undefined;
    const hostId = execHost?.id;
    const getMarkdownTriggerProps = useCallback((target) => getTriggerProps(() => {
        const hostField = hostId === undefined ? {} : { hostId };
        switch (target.kind) {
            case 'file': return { kind: 'file', value: { sessionId, path: resolveFilePath(target.path), ...hostField,
                    ...(target.line === undefined ? {} : { line: target.line }) } };
            case 'url': return { kind: 'url', value: { sessionId, url: target.url } };
            case 'image': return { kind: 'image', value: { sessionId, url: target.url, ...hostField,
                    ...(target.name === undefined ? {} : { name: target.name }),
                    ...(target.mediaType === undefined ? {} : { mediaType: target.mediaType }),
                    ...(target.path === undefined ? {} : { path: resolveFilePath(target.path) }) } };
        }
    }), [getTriggerProps, hostId, resolveFilePath, sessionId]);
    const order = useChat(s => s.order);
    const groupedEntries = useConversation(snapshot => snapshot.views.grouped('chat')?.entries);
    const entries = useMemo(() => groupedEntries
        ?? order.map(key => ({ kind: 'node', key: key })), [groupedEntries, order]);
    const nodeStore = useChat(s => s.nodes);
    // A folded Conversation withholds inherited history: the Chat requests no older pages and shows no history control.
    const inheritedFolded = useConversation(snapshot => snapshot.inheritedHistoryFolded === true);
    const hasMore = useSession(s => s.hasMore) && !inheritedFolded;
    const deferCompletedTurns = usePresentation(policy => policy.collapseTiming === 'next-input');
    const transcriptView = usePresentation(policy => policy.mode);
    // The rail's items are accumulated in the Chat snapshot, so this selector is
    // both the data and its change signal: the array identity moves only when a
    // Turn enters, leaves, or changes its preview.
    const turnNavigationItems = useChat(s => s.navigation.items());
    // Host-computed whole-log outline; the merge is view-layer only (the
    // conversation snapshot never carries projection values). A folded
    // Conversation keeps the whole-log outline out: it points into the withheld history.
    const turnOutline = useProjection('turnOutline');
    const railItems = useMemo(() => mergeTurnRailItems(turnNavigationItems, inheritedFolded ? undefined : turnOutline), [turnNavigationItems, turnOutline, inheritedFolded]);
    const inbox = useProjection('inbox');
    // Original project directory: path summaries display relative to it.
    const cwd = useSession(s => s.cwd);
    const projectedCwd = useProjection('workingDirectory');
    // The directory the Session works in now: a relative image target resolves from it, as a relative link does.
    const directory = execHost?.cwd ?? resolveWorkingDirectory(projectedCwd, cwd);
    const fileImages = useMemo(() => ({
        fileDrag,
        resolve: (path) => fileMediaUrl(document.baseURI, resolveWorkspacePath(directory, path)),
        resourceAddress: (path) => sessionFileAddress(sessionId, resolveWorkspacePath(directory, path), hostId),
        labels: {
            open: t('image.open'), loading: t('image.loading'), failed: t('image.failed'),
            dialog: t('image.dialog'), close: t('image.close'),
        },
    }), [directory, hostId, t, fileDrag, sessionId]);
    const codeLabels = useMemo(() => markdownLabels(t).code, [t]);
    // Every fence in the flow dispatches by language; the content is the plain
    // code block, so a language without a layer renders as code without diff rows.
    const renderCode = useCallback((fence) => renderSlot('conversation.chat.markdown.fence', fence, {
        entryKey: fence.lang,
        children: (_jsx(FenceCodeBlock, { lang: fence.lang, code: fence.code, streaming: fence.streaming, labels: codeLabels, diff: false })),
    }), [renderSlot, codeLabels]);
    const running = useSession(s => s.running);
    // Fold transitions run while a Turn is live, while an input is pending, and briefly after settling.
    const [motionTail, setMotionTail] = useState(false);
    useEffect(() => {
        if (!deferCompletedTurns) {
            setMotionTail(false);
            return;
        }
        if (running) {
            setMotionTail(true);
            return;
        }
        const timer = setTimeout(() => { setMotionTail(false); }, MOTION_TAIL_MS);
        return () => { clearTimeout(timer); };
    }, [running, deferCompletedTurns]);
    const openState = useSession(s => s.openState);
    const openError = useSession(s => s.openError);
    const loadingOlder = useSession(s => s.loadingOlder);
    const historyLoadStatus = useSession(s => s.historyLoadStatus);
    const historyWasPartial = useSession(s => s.historyWasPartial);
    const [fileOpenError, setFileOpenError] = useState(null);
    const [fileOpenBusy, setFileOpenBusy] = useState(false);
    // Close/retry must ignore a settlement that started before the latest
    // gesture; otherwise a cancelled in-flight refusal reopens the dialog.
    const fileOpenRequest = useRef(0);
    const requestOpenFile = useCallback((path, options) => {
        const id = ++fileOpenRequest.current;
        setFileOpenBusy(true);
        void (options === undefined ? openFile(path) : openFile(path, options)).then(() => {
            if (id !== fileOpenRequest.current)
                return;
            setFileOpenError(null);
            setFileOpenBusy(false);
        }, (error) => {
            if (id !== fileOpenRequest.current)
                return;
            setFileOpenError({
                path,
                message: openFailureMessage(error, t('fileOpen.unknown')),
            });
            setFileOpenBusy(false);
        });
    }, [openFile, t]);
    const closeFileOpenError = useCallback(() => {
        fileOpenRequest.current += 1;
        setFileOpenError(null);
        setFileOpenBusy(false);
    }, []);
    const retryFileOpen = useCallback(() => {
        if (fileOpenError !== null)
            requestOpenFile(fileOpenError.path);
    }, [fileOpenError, requestOpenFile]);
    const inboxSteering = useMemo(() => inbox?.['next-step'].filter(message => message.source.kind === 'user') ?? [], [inbox]);
    const pendingSubmissions = useSession(s => s.pendingSubmissions);
    // Submission echoes still awaiting their durable counterpart. `order` is the
    // recompute trigger: durable user material always arrives as an append, and
    // every append replaces the order array.
    const [visibleSubmissions, lastInputTurn] = useMemo(() => {
        if (pendingSubmissions.length === 0)
            return [pendingSubmissions, undefined];
        const observed = observedInputs(order, nodeStore);
        return [pendingSubmissions.filter(submission => (submission.placement !== 'queued' && !observed.rpcIds.has(submission.requestId))), observed.lastInputTurn];
    }, [pendingSubmissions, order, nodeStore]);
    const pendingInputs = useMemo(() => {
        const local = new Map(visibleSubmissions.map(submission => [submission.requestId, submission]));
        // Admitted local identities outlive their bubbles until the Inbox claim watermark.
        const localIds = new Set(pendingSubmissions.filter(submission => submission.placement !== 'queued')
            .map(submission => submission.requestId));
        const pending = inboxSteering.flatMap((item) => {
            const source = item.source;
            if (source.kind !== 'user' || !('rpcId' in source))
                return [item];
            const submission = local.get(source.rpcId);
            if (submission === undefined)
                return localIds.has(source.rpcId) ? [] : [item];
            local.delete(source.rpcId);
            return [submission];
        });
        return [...pending, ...local.values()];
    }, [inboxSteering, pendingSubmissions, visibleSubmissions]);
    const deferCollapse = deferCompletedTurns
        && !pendingInputs.some(item => 'requestId' in item && item.placement === 'transcript');
    const firstKey = order[0];
    const firstSeq = firstKey === undefined ? null : nodeStore.get(firstKey)?.anchorSeq ?? null;
    const lastKey = order.at(-1) ?? null;
    const latestSteering = pendingInputs.findLast(item => 'source' in item);
    const steeringId = latestSteering?.source.kind === 'user' && 'rpcId' in latestSteering.source
        ? latestSteering.source.rpcId : latestSteering?.id ?? null;
    const scroll = useChatScroll({
        isOpen: openState === 'open',
        order, firstSeq, lastKey, running, loadingOlder, historyLoadStatus, hasMore, chatScroll,
        loadOlder, consumeOlder, loadThrough, deferCompletedTurns,
        lastIsUser: lastKey !== null && nodeStore.get(lastKey)?.kind === 'user',
        steeringId,
        submissionId: visibleSubmissions.at(-1)?.requestId ?? null,
        submissionSteers: visibleSubmissions.at(-1)?.placement === 'steering',
        loadedTurns: turnNavigationItems,
        transcriptView,
    });
    const { listRef } = scroll;
    const focusTranscript = useCallback(() => { listRef.current?.focus({ preventScroll: true }); }, [listRef]);
    const interactionSurfaceRef = useRef(null);
    const interactionIds = useInteractionIds(ids => ids);
    const textInteraction = useTextInteraction(scroll.columnRef, interactionSurfaceRef, dispatchInteraction, interactionIds);
    const flowContext = useMemo(() => ({ motion: scroll.motion }), [scroll.motion]);
    return (_jsxs("div", { className: css.frame, children: [scroll.initialized && (_jsx(TurnNavigator, { items: railItems, activeTurn: scroll.activeTurn, busyTurn: scroll.busyTurn, onNavigate: scroll.navigateToTurn, onHiddenBlur: focusTranscript, t: t })), _jsx(ChatAside, { renderSlot: renderSlot }), _jsx("div", { className: css.root, "data-chat-following-tail": scroll.followingTail ? '' : undefined, children: _jsxs("div", { ref: listRef, className: css.scroll, tabIndex: -1, children: [_jsxs("div", { ref: scroll.columnRef, className: css.column, "data-chat-flow": "", "data-chat-motion": deferCompletedTurns && scroll.initialized
                                && (running || motionTail || pendingInputs.length > 0) ? '' : undefined, children: [openState === 'loading' && _jsx("div", { className: css.hint, children: t('chat.loadingHistory') }), openState === 'error' && openError !== null && (_jsx("div", { className: css.openError, children: t('chat.loadError', { message: openError.message, code: openError.code }) })), !inheritedFolded && (hasMore || historyWasPartial) && (_jsx("div", { className: css.older, ref: scroll.historyEdgeRef, "data-chat-history": historyLoadStatus, children: _jsx("button", { type: "button", disabled: !hasMore, onClick: scroll.loadEarlier, children: [
                                            ['more', t('chat.loadOlder')],
                                            ['loading', t('chat.loadingOlder')],
                                            ['processing', t('chat.processingOlder')],
                                            ['error', t('chat.retryOlder')],
                                            ['start', t('chat.historyStart')],
                                        ].map(([state, label]) => {
                                            const current = !hasMore ? 'start' : loadingOlder ? 'loading'
                                                : historyLoadStatus === 'error' ? 'error'
                                                    : scroll.historyInputHeld ? 'more'
                                                        : scroll.historyProcessing ? 'processing' : 'more';
                                            return _jsx("span", { "aria-hidden": state !== current, className: state === current ? undefined : css.historyHidden, children: label }, state);
                                        }) }) })), _jsx(MarkdownDelegateProvider, { selectionRef: textInteraction.selectionRef, getTriggerProps: getMarkdownTriggerProps, openFile: requestOpenFile, openExternalLink: openExternalLink, fileImages: fileImages, renderCode: renderCode, children: renderSlot('conversation.chat.flow', {
                                        entries, pendingInputs, lastInputTurn, deferCollapse,
                                        cwd, openFile: requestOpenFile, inspectCall, inspectRequest, forkAt, loadImage,
                                    }, { hookContext: flowContext }) }), renderSlot('conversation.chat.roleplay-progress', { hasNativePending: pendingInputs.length > 0, openView }), _jsx("div", { ref: interactionSurfaceRef, className: css.textInteraction, "data-text-interaction-surface": "", "aria-hidden": textInteraction.active === null, children: textInteraction.active !== null && renderSlot('conversation.chat.text-interaction', {
                                        trigger: textInteraction.active.trigger, readText: textInteraction.readText,
                                        dismiss: textInteraction.dismiss, clearSelection: textInteraction.clearSelection,
                                    }, { entryKey: textInteraction.active.id }) })] }), _jsx("div", { className: css.turnSpacer, "data-chat-turn-spacer": true, "aria-hidden": "true" })] }) }), !scroll.followingTail && (_jsx("div", { className: css.toBottomSlot, children: _jsx("button", { type: "button", className: css.toBottom, "aria-label": t('chat.toBottom'), onClick: scroll.returnToBottom, children: _jsx(IconChevronDownOutlineRegular, { size: 16 }) }) })), fileOpenError !== null && (_jsx(FileOpenErrorDialog, { message: fileOpenError.message, busy: fileOpenBusy, onClose: closeFileOpenError, onRetry: retryFileOpen, t: t }))] }));
}
/** In-page Host open-path refusal: the wire reason plus a retry of the same path. */
function FileOpenErrorDialog({ message, busy, onClose, onRetry, t, }) {
    return (_jsx(Modal, { open: true, onClose: onClose, closeLabel: t('close'), title: t('fileOpen.title'), description: message, footer: (_jsxs(_Fragment, { children: [_jsx(Button, { variant: "outline", className: css.modalAction, onClick: onClose, children: t('cancel') }), _jsx(Button, { variant: "primary", className: css.modalAction, disabled: busy, onClick: onRetry, children: t('retry') })] })) }));
}
