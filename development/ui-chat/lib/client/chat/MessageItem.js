// Generated from runtime/alpha3/compat/ui-chat/src/client/chat/MessageItem.tsx; edit the TypeScript source.
import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { DisclosureRow, IconBranchOutlineRegular, IconWarningOutlineRegular, IconWifiOffOutlineRegular, IconWifiOutlineRegular, InspectButton, JsonBlock, StateDot, } from '@deepseek-ai/dsh-client-ui-primitives/client';
import { CommandStatusRow } from "./CommandStatusRow.js";
import { CompactionItem } from "./CompactionItem.js";
import { ContextInjectionRow } from "./ContextInjectionRow.js";
import { MessageIconActions } from "./MessageIconActions.js";
import a11yCss from './accessibility.module.css';
import css from './MessageItem.module.css';
const EMPTY_TEXT_FACTS = {};
function contentParts(content) {
    const texts = [];
    const attachments = [];
    const rest = [];
    for (const block of content) {
        const b = block;
        if (b.type === 'text' && typeof b.text === 'string')
            texts.push(b.text);
        else if (b.type === 'image' && b.attachment !== undefined) {
            attachments.push({ type: 'image', image: { attachment: b.attachment } });
        }
        else if (b.type === 'file' && b.attachment !== undefined) {
            attachments.push({ type: 'file', file: b.attachment });
        }
        else
            rest.push(block);
    }
    return { text: texts.join(''), attachments, rest };
}
function retrySeconds(milliseconds) {
    return Math.max(1, Math.ceil(milliseconds / 1_000));
}
function failureMessage(message, code, t) {
    if (code === 'ACCOUNT_SIGNED_OUT')
        return t('message.failure.accountSignedOut');
    if (code === 'INTERRUPTED')
        return t('message.failure.interrupted');
    if (code === 'ACCOUNT_SIGN_IN_REQUIRED')
        return t('message.failure.accountSignInRequired');
    if (code === 'QUOTA' || code === 'ACCOUNT_QUOTA')
        return t('message.failure.quota');
    return code === 'AUTH' ? t('message.failure.auth') : message;
}
/** The retry glyph: an empty model answer is a warning; other failures read as connection trouble. */
function retryIcon(node, failed) {
    if (node.failure.code === 'EMPTY_RESPONSE')
        return _jsx(IconWarningOutlineRegular, {});
    return failed ? _jsx(IconWifiOffOutlineRegular, {}) : _jsx(IconWifiOutlineRegular, {});
}
function ModelRetryItem({ node, active, inFlight, failed, grouped, inspect, t }) {
    const [open, setOpen] = useState(false);
    const toggle = useCallback(() => { setOpen(value => !value); }, []);
    // Anchor the host-scheduled delay to this browser's first render of the
    // retry node. Host event time and Date.now() may belong to different clocks.
    const deadline = useMemo(() => Date.now() + node.delayMs, [node.delayMs, node.seq]);
    const scheduledSeconds = retrySeconds(node.delayMs);
    const maximum = node.mode === 'normal' ? node.maxRetries : '∞';
    const [countdown, setCountdown] = useState(() => ({
        deadline,
        seconds: retrySeconds(deadline - Date.now()),
    }));
    const remainingSeconds = countdown.deadline === deadline
        ? countdown.seconds
        : retrySeconds(deadline - Date.now());
    useEffect(() => {
        if (!active)
            return;
        const updateCountdown = () => {
            const next = retrySeconds(deadline - Date.now());
            setCountdown(current => (current.deadline === deadline && current.seconds === next
                ? current
                : { deadline, seconds: next }));
            return next;
        };
        if (updateCountdown() === 1)
            return;
        const timer = window.setInterval(() => {
            if (updateCountdown() === 1)
                window.clearInterval(timer);
        }, 250);
        return () => { window.clearInterval(timer); };
    }, [active, deadline]);
    // The row keeps one retrying state from the delay through the in-flight request, so the label and
    // shimmer do not flip to the settled text for the frames between two attempts.
    const retrying = active || inFlight;
    const label = retrying
        ? t('message.retry.active')
        : node.retryState === 'cancelled'
            ? t('message.retry.cancelled')
            : node.retryState === 'started'
                ? t('message.retry.started')
                : t('message.retry.scheduled');
    const seconds = active ? remainingSeconds : scheduledSeconds;
    const status = t('message.retry.status', { label, retry: node.retry, maximum, seconds });
    const title = t('message.retry.title', { label, retry: node.retry, maximum });
    const remaining = t('message.retry.countdown', { seconds });
    return (_jsxs("div", { className: grouped ? css.retryBesideGroups : undefined, "data-retry-row": true, "data-inspect-scope": true, "data-active": retrying || undefined, "data-failed": failed || undefined, children: [_jsx("span", { className: a11yCss.visuallyHidden, role: "status", "aria-atomic": "true", children: status }), _jsxs(DisclosureRow, { icon: retryIcon(node, failed), title: title, rowClassName: css.retryRow, leadingClassName: css.retryLeading, titleClassName: css.retryTitle, running: retrying, open: open, expandable: true, expandOnRowClick: true, keepContentWhenOpen: true, onToggle: toggle, collapsedContent: _jsxs(_Fragment, { children: [_jsx("span", { className: css.retrySeparator, "data-shimmer-decoration": true, "aria-hidden": true }), _jsx("span", { className: css.retryProgress, children: remaining })] }), children: [_jsxs("div", { className: css.retryDetails, children: [_jsxs("div", { children: [_jsx("span", { className: css.retryDetailLabel, children: t('message.retry.delay') }), t('duration.milliseconds', { milliseconds: Math.round(node.delayMs) })] }), _jsxs("div", { children: [_jsx("span", { className: css.retryDetailLabel, children: t('message.retry.failure') }), failureMessage(node.failure.message, node.failure.code, t)] })] }), inspect !== undefined && _jsx(InspectButton, { label: t('message.retry.inspect'), onClick: inspect })] })] }));
}
/** Persistent, turn-positioned feedback for a terminal failure. */
function TurnErrorItem({ node, t }) {
    return (_jsxs("div", { className: css.turnErrorRow, role: "status", children: [_jsx(StateDot, { state: "error", className: css.turnErrorDot }), _jsxs("div", { className: css.turnErrorCopy, children: [_jsx("span", { className: css.turnErrorTitle, children: node.code === 'ACCOUNT_SIGNED_OUT' || node.code === 'INTERRUPTED' ? t('message.taskStopped') : t('message.turnError') }), _jsx("span", { className: css.turnErrorMessage, children: failureMessage(node.message, node.code, t) })] }), node.code !== undefined && node.code !== 'INTERRUPTED' && _jsx("code", { className: css.turnErrorCode, children: node.code })] }));
}
/** Persistent, turn-positioned notice for a turn ended at the output-token cap. */
function TurnMaxTokensItem({ t }) {
    return (_jsxs("div", { className: css.turnErrorRow, role: "status", children: [_jsx(StateDot, { state: "warning", className: css.turnErrorDot }), _jsxs("div", { className: css.turnErrorCopy, children: [_jsx("span", { className: css.maxTokensTitle, children: t('message.maxTokens') }), _jsx("span", { className: css.turnErrorMessage, children: t('message.maxTokens.hint') })] })] }));
}
/** Pending and local-echo rows carry no durable source for the seat to elect. */
const UNDECORATED_ROW = { kind: 'user', data: { source: null } };
/** Occupant used by rows that do not own the message-source seat. */
const NO_MESSAGE_SOURCE = () => null;
/** Right-aligned bubble shared by user and steering rows. */
function UserStyleBubble({ node, renderSlotChain, content, loadImage, renderFactorySlot, actions, pending = false, echo = false, referenceLabels, skillNames, previewAttachments, facts: inputFacts = EMPTY_TEXT_FACTS, interactive = false, }) {
    const parts = useMemo(() => contentParts(content), [content]);
    const prepared = useMemo(() => ({
        text: parts.text,
        attachments: previewAttachments ?? parts.attachments,
        extraBlocks: parts.rest,
        ...(referenceLabels === undefined ? {} : { referenceLabels }),
    }), [parts, previewAttachments, referenceLabels]);
    const facts = useMemo(() => ({
        ...inputFacts,
        ...(referenceLabels === undefined ? {} : { sessionLabels: referenceLabels }),
        ...(skillNames === undefined ? {} : { skillNames }),
    }), [inputFacts, referenceLabels, skillNames]);
    return (_jsxs("div", { className: css.userRow, "data-pending-steering": pending || undefined, "data-submission-echo": echo || undefined, children: [renderSlotChain('conversation.chat.user.before', { source: node.data.source, kind: node.kind }, { fallback: null }), renderFactorySlot('conversation.chat.user.content', {
                content: prepared,
                loadImage,
                facts,
                interactive,
            }), actions?.(prepared.text)] }));
}
/**
 * Render one Host-authoritative pending steering item with the same visual
 * language as its eventual durable transcript node.
 * @param props - pending content, authorized image loader, and Factory/locale seats.
 * @returns the pending steering bubble.
 */
export function PendingSteeringBubble({ content, loadImage, renderFactorySlot, t }) {
    const renderActions = useCallback((text) => (_jsx(MessageIconActions, { text: text, clock: "start", className: css.actions, t: t })), [t]);
    return (_jsx(UserStyleBubble, { node: UNDECORATED_ROW, renderSlotChain: NO_MESSAGE_SOURCE, content: content, renderFactorySlot: renderFactorySlot, loadImage: loadImage, pending: true, actions: renderActions }));
}
/**
 * Render one local transcript or steering submission echo with the same
 * visual language and surface marker as the Host occurrence that replaces
 * it: draft text plus object-URL previews, visible from the submit click
 * until the durable `user/message` or steering occurrence renders.
 * @param props - the pending submission, authorized image loader, and render seats.
 * @returns the echoed user bubble.
 */
export function PendingSubmissionBubble({ submission, loadImage, renderFactorySlot, t }) {
    const content = useMemo(() => (submission.text === '' ? [] : [{ type: 'text', text: submission.text }]), [submission.text]);
    const previewAttachments = useMemo(() => submission.attachments.map(attachment => attachment.type === 'image'
        ? {
            type: 'image',
            image: {
                preview: {
                    url: attachment.value.previewUrl,
                    ...(attachment.value.name === undefined ? {} : { name: attachment.value.name }),
                    ...(attachment.value.width === undefined ? {} : { width: attachment.value.width }),
                    ...(attachment.value.height === undefined ? {} : { height: attachment.value.height }),
                },
            },
        }
        : { type: 'file', file: attachment.value }), [submission.attachments]);
    const renderActions = useCallback((text) => (_jsx(MessageIconActions, { text: text, time: submission.time, clock: "start", className: css.actions, t: t })), [submission.time, t]);
    return (_jsx(UserStyleBubble, { node: UNDECORATED_ROW, renderSlotChain: NO_MESSAGE_SOURCE, content: content, previewAttachments: previewAttachments, renderFactorySlot: renderFactorySlot, loadImage: loadImage, pending: submission.placement === 'steering', echo: true, actions: renderActions }));
}
/**
 * Official user and admitted-steering keyed Chat renderer.
 *
 * Renders the durable-message chain seat directly above the bubble. The seat is
 * declared by the `user` registration alone, so a steering row renders the same
 * bubble without asking for it.
 */
export const UserMessageNodeView = memo(function UserMessageNodeView({ node, renderFactorySlot, loadImage, renderSlotChain, renderSlot, t, }) {
    const data = node.data;
    const renderActions = useCallback((text) => (_jsx(MessageIconActions, { text: text, time: data.time, clock: "start", className: css.actions, extraActions: node.kind === 'user' && data.messageId !== undefined
            ? renderSlot('conversation.chat.user-actions', { messageId: data.messageId, seq: data.seq, text })
            : null, t: t })), [data, node.kind, renderSlot, t]);
    return (_jsx(UserStyleBubble, { node: node, renderSlotChain: renderSlotChain, content: data.content, interactive: true, renderFactorySlot: renderFactorySlot, loadImage: loadImage, ...data.referenceLabels === undefined ? {} : { referenceLabels: data.referenceLabels }, ...data.skillNames === undefined ? {} : { skillNames: data.skillNames }, actions: renderActions }));
});
/** Injected-context keyed Chat renderer. */
export const ContextMessageNodeView = memo(function ContextMessageNodeView({ node, t }) {
    const data = node.data;
    return (_jsx(ContextInjectionRow, { content: data.content, source: data.source, producer: data.producer, form: data.form, t: t }));
});
/** Automatic compaction keyed Chat renderer. */
export const CompactionNodeView = memo(function CompactionNodeView({ node, openCompaction, useCompactionPreview, t, }) {
    const available = useCompactionPreview(value => value);
    const data = node.data;
    if (data.kind === 'compaction-progress') {
        const title = t('message.compaction.commandTitle');
        if (data.status === 'running')
            return _jsx(CommandStatusRow, { title: title, state: "running", summary: t('message.compaction.running'), body: null, t: t });
        const error = data.status === 'interrupted' ? t('message.taskStopped') : data.error;
        return _jsx(CommandStatusRow, { title: title, state: error === undefined ? 'ok' : 'error', summary: error ?? t('command.done'), body: error?.includes('\n') ? error : null, t: t });
    }
    return _jsx(CompactionItem, { node: data, openCompaction: available ? openCompaction : undefined, t: t });
});
/**
 * Divider between a forked Session's inherited history and its own messages. A rewind child draws none: it
 * takes its source's place, so the inherited history is this conversation's own.
 */
export const InheritedHistoryNodeView = memo(function InheritedHistoryNodeView({ sessionId, useSessions, t }) {
    const origin = useSessions(s => s.byId[sessionId]?.origin);
    if (origin === 'rewind')
        return null;
    return (_jsxs("div", { className: css.inheritedHistoryRow, role: "separator", "aria-label": t('message.inheritedHistory'), children: [_jsx("span", { className: css.inheritedHistoryLine, "aria-hidden": true }), _jsxs("span", { className: css.inheritedHistoryCaption, "aria-hidden": true, children: [_jsx(IconBranchOutlineRegular, { className: css.inheritedHistoryIcon }), _jsx("span", { className: css.inheritedHistoryLabel, children: t('message.inheritedHistory') })] }), _jsx("span", { className: css.inheritedHistoryLine, "aria-hidden": true })] }));
});
/** Correlated retry-chain keyed Chat renderer. */
export const RetryNodeView = memo(function RetryNodeView({ node, inspectRequest, stepRunsGrouped, t }) {
    const { current, failed, inFlight } = node.data;
    const inspect = useMemo(() => inspectRequest === undefined
        ? undefined
        : () => { inspectRequest(current.turn, current.step); }, [inspectRequest, current.turn, current.step]);
    return _jsx(ModelRetryItem, { node: current, active: current.retryState === 'scheduled', inFlight: inFlight, failed: failed, grouped: stepRunsGrouped === true, inspect: inspect, t: t });
});
/** Terminal turn-error keyed Chat renderer. */
export const TurnErrorNodeView = memo(function TurnErrorNodeView({ node, t }) {
    return _jsx(TurnErrorItem, { node: node.data, t: t });
});
/** Max-tokens turn-end notice keyed Chat renderer. */
export const TurnMaxTokensNodeView = memo(function TurnMaxTokensNodeView({ t }) {
    return _jsx(TurnMaxTokensItem, { t: t });
});
/** Explicit unknown-surface keyed Chat renderer. */
export const UnknownNodeView = memo(function UnknownNodeView({ node, t }) {
    const data = node.data;
    const truncatedLabel = useCallback((total) => t('json.truncated', { total }), [t]);
    return (_jsx("div", { className: css.contextRow, children: _jsx(JsonBlock, { label: t('message.unknownSurface', { type: data.type }), payload: data.data, truncatedLabel: truncatedLabel }) }));
});
