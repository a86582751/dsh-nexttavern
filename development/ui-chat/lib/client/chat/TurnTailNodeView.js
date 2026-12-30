// Generated from runtime/alpha3/compat/ui-chat/src/client/chat/TurnTailNodeView.tsx; edit the TypeScript source.
import { jsxs as _jsxs, jsx as _jsx } from "react/jsx-runtime";
import { memo, useCallback } from 'react';
import { MessageIconActions } from "./MessageIconActions.js";
import { TurnUsagePanel } from "./TurnUsagePanel.js";
import { assistantText } from "./turn-assistant.js";
import { hasAssistantReplyContent } from "../contract/assistant-content.js";
import css from './TurnTailNodeView.module.css';
function lastContent(snapshot, turn) {
    const keys = snapshot.locations.getTurn(turn);
    for (let index = keys.length - 1; index >= 0; index--) {
        const node = snapshot.nodes.get(keys[index]);
        if (node === undefined || node.kind === 'turn-tail' || node.kind === 'turn-process')
            continue;
        return node;
    }
    return undefined;
}
/** Turn-local actions and feature tail over the Location index, independent of Assistant placement. */
export const TurnTailNodeView = memo(function TurnTailNodeView({ node, openFile, forkAt, renderSlot, t, useAccess, useChat, usePerformanceUsage, }) {
    const detailed = usePerformanceUsage(mode => mode) === 'detailed';
    const forkAllowed = useAccess('session/fork');
    const data = node.data;
    const turn = node.location.kind === 'turn' || node.location.kind === 'step'
        ? node.location.turn
        : undefined;
    const endsWithResponse = useChat((snapshot) => {
        if (snapshot.timeline.turnOrder.at(-1) !== data.turn)
            return false;
        if (data.closing !== null && turn?.data.get('turn-process')?.roleplayAnswer === true)
            return true;
        const last = lastContent(snapshot, data.turn);
        const block = last?.kind === 'assistant-step' ? last.data.blocks.findLast(candidate => (candidate.kind !== 'text' && candidate.kind !== 'reasoning') || candidate.text.trim() !== '') : undefined;
        return block !== undefined && hasAssistantReplyContent([block]);
    });
    const branchAction = useCallback(() => { forkAt(data.seq); }, [data.seq, forkAt]);
    if (turn === undefined)
        return null;
    const closing = data.closing;
    const owner = { turn, seq: closing?.presentationSeq ?? data.seq, openFile };
    const tail = renderSlot('conversation.chat.turnTail', owner);
    if (closing === null) {
        const failed = renderSlot('conversation.chat.roleplay-failure-actions', { turn: data.turn, text: '' });
        return tail === null && failed === null ? null
            : _jsxs("div", { className: css.root, "data-turn-tail": data.turn, children: [tail, failed] });
    }
    const text = assistantText(closing.blocks);
    const messageId = closing.finalNode.messageId;
    const assistantActions = messageId === undefined
        ? renderSlot('conversation.chat.roleplay-failure-actions', { turn: data.turn, text })
        : renderSlot('conversation.chat.assistant-actions', { messageId, turn: data.turn, text });
    return (_jsxs("div", { className: css.root, "data-turn-tail": data.turn, "data-actions-reveal": endsWithResponse ? 'always' : 'hover', children: [tail, _jsx(MessageIconActions, { text: text, time: closing.time, clock: "end", onBranch: forkAllowed ? branchAction : undefined, branchUnavailable: data.branchUnavailable, className: css.actions, extraActions: assistantActions, usageAction: detailed && data.tokenUsage !== undefined
                    ? _jsx(TurnUsagePanel, { usage: data.tokenUsage, t: t })
                    : null, t: t })] }));
});
