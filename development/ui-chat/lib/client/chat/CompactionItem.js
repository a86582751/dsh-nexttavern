// Generated from runtime/alpha3/compat/ui-chat/src/client/chat/CompactionItem.tsx; edit the TypeScript source.
import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
// The marker stays at the checkpoint position and opens the associated summary.
import { memo, useEffect, useRef, useState } from 'react';
import { IconApiOutlineRegular, IconChevronRightOutlineRegular, Tooltip, } from '@deepseek-ai/dsh-client-ui-primitives/client';
import a11yCss from './accessibility.module.css';
import css from './MessageItem.module.css';
/**
 * Renders the model-history compaction marker.
 * @param props - the marker node off the snapshot cache and the Sidebar opener.
 * @returns the marker row; disabled while no Sidebar tab type opens checkpoints.
 */
export const CompactionItem = memo(function CompactionItem({ node, openCompaction, title, fallbackSummary, t, }) {
    const summarySeq = node.summaryEventSeq;
    const available = openCompaction !== undefined && summarySeq !== null;
    const pending = useRef(null);
    const [opening, setOpening] = useState(false);
    const [failure, setFailure] = useState(null);
    useEffect(() => {
        pending.current = null;
        setOpening(false);
        setFailure(null);
        return () => { pending.current?.abort(); };
    }, [node.seq, summarySeq, openCompaction]);
    const open = async () => {
        if (!available || pending.current !== null)
            return;
        const controller = new AbortController();
        pending.current = controller;
        setOpening(true);
        setFailure(null);
        try {
            const result = await openCompaction(summarySeq, controller.signal);
            if (!controller.signal.aborted)
                setFailure(result);
        }
        catch (error) {
            if (!controller.signal.aborted)
                setFailure(error instanceof Error ? error.message : String(error));
        }
        finally {
            if (pending.current === controller)
                pending.current = null;
            if (!controller.signal.aborted)
                setOpening(false);
        }
    };
    const summary = node.shadowedItemCount !== null && node.shadowedTokenCount !== null
        ? t('message.compaction.completed', {
            items: node.shadowedItemCount,
            tokens: node.shadowedTokenCount,
        })
        : fallbackSummary ?? t('message.compaction.landed');
    const action = t('message.compaction.open');
    return (_jsxs("div", { className: css.compactionRow, children: [_jsx(Tooltip, { label: action, side: "top", portal: true, delayMs: 200, disabled: !available, children: _jsxs("button", { type: "button", className: css.compactionButton, disabled: !available || opening, "aria-busy": opening, "data-compaction-seq": node.seq, onClick: () => { void open(); }, children: [_jsxs("span", { className: css.compactionLeading, "aria-hidden": true, children: [_jsx("span", { className: css.compactionContextIcon, "data-compaction-icon": "context", children: _jsx(IconApiOutlineRegular, {}) }), _jsx("span", { className: css.compactionOpenIcon, "data-compaction-icon": "open", children: _jsx(IconChevronRightOutlineRegular, {}) })] }), _jsx("span", { className: css.compactionTitle, children: title ?? t('message.compaction') }), _jsx("span", { className: css.compactionSep, "aria-hidden": true }), _jsx("span", { className: css.compactionSummary, children: summary }), available && _jsx("span", { className: a11yCss.visuallyHidden, children: action })] }) }), failure !== null && _jsx("p", { role: "alert", children: failure })] }));
});
