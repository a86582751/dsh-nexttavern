// Generated from runtime/alpha3/compat/ui-chat/src/client/chat/StatsPills.tsx; edit the TypeScript source.
import { jsx as _jsx, Fragment as _Fragment, jsxs as _jsxs } from "react/jsx-runtime";
/** Composer activity and usage read independent whole-Session projections. */
import { memo } from 'react';
import { createPortal } from 'react-dom';
import { IconDatabaseOutlineRegular, IconGaugeOutlineRegular, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives/client';
import { formatTokensPerSecond } from "./message-chrome.js";
import { formatCacheHitPercent, formatExactTokens, formatTokens } from "./token-format.js";
import { useStatDialog } from "./stat-dialog.js";
import css from './StatsPills.module.css';
import dialogCss from './stat-dialog.module.css';
/**
 * Compact duration: 45.2s under a minute, 2m42s from there on.
 * @param ms - duration in milliseconds.
 * @param t - Composer translations for the active locale.
 * @returns display string.
 */
export function formatDuration(ms, t) {
    const s = ms / 1_000;
    if (s < 60)
        return t('duration.compactSeconds', { seconds: Math.round(s * 10) / 10 });
    const whole = Math.round(s);
    return t('duration.compactMinutes', {
        minutes: Math.floor(whole / 60),
        seconds: whole % 60,
    });
}
/**
 * Display-ready cache-hit share of prompt-side input over the whole durable log.
 * @param usage - the session's token-usage projection value.
 * @returns integer text when integer rounding stays below 100, otherwise the
 * minimum decimal precision that still rounds below 100; a full hit returns
 * 100, and no billed input returns null.
 */
export function cacheHitPercent(usage) {
    const denominator = billedInputTokens(usage);
    return formatCacheHitPercent(usage.cacheReadTokens, denominator);
}
/**
 * Sum the three disjoint prompt-side billing buckets.
 * @param usage - the session's token-usage projection value.
 * @returns billed input tokens.
 */
export function billedInputTokens(usage) {
    return usage.uncachedInputTokens + usage.cacheReadTokens + usage.cacheWriteTokens;
}
function exactCount(value, t) {
    return t('message.turnUsage.count', { count: formatExactTokens(value, t) });
}
/** One or two reading segments, visually joined by a separator glyph. */
function reading(first, second) {
    if (second === null)
        return { label: first, text: first };
    return {
        label: (_jsxs(_Fragment, { children: [first, _jsx("span", { className: css.sep, "aria-hidden": true, children: "\u00B7" }), second] })),
        text: `${first} · ${second}`,
    };
}
function decodeSpeed(stats, t) {
    return t('message.tokensPerSecond', {
        tps: formatTokensPerSecond(stats.decodeTokens / (stats.decodeMs / 1_000)),
    });
}
/** The full reading above a pill, only while an ellipsis cuts its label; the delay matches the dock's context meter. */
const FULL_READING_TOOLTIP = { side: 'top', portal: true, delayMs: 200, onlyWhenClipped: true };
/** A static reading: used when the pill has no dialog rows or the mode is Compact. */
function PlainPill({ stat, icon, label, text }) {
    return (_jsx("span", { className: css.anchor, "data-composer-stat": stat, children: _jsx(Tooltip, { label: text, ...FULL_READING_TOOLTIP, openOnClick: true, children: _jsxs("span", { className: css.pill, children: [icon, _jsx("span", { className: css.label, children: label })] }) }) }));
}
/**
 * A pill button opening its own portaled dialog. Each pill owns its open
 * state; useStatDialog closes it on Escape or an outside pointerdown or click,
 * so at most one dialog is open across the dock.
 */
function DialogPill({ stat, icon, label, text, title, titleValue, children }) {
    const { open, setOpen, rootRef, panelRef, anchorName } = useStatDialog();
    return (_jsxs("span", { ref: rootRef, style: { anchorName }, className: css.anchor, "data-composer-stat": stat, children: [_jsx(Tooltip, { label: text, ...FULL_READING_TOOLTIP, disabled: open, children: _jsxs("button", { type: "button", className: css.pill, "aria-haspopup": "dialog", "aria-expanded": open, "aria-label": text, onClick: () => { setOpen(!open); }, children: [icon, _jsx("span", { className: css.label, children: label })] }) }), open && createPortal(_jsxs("div", { ref: panelRef, className: dialogCss.panel, role: "dialog", "aria-label": title, style: { positionAnchor: anchorName }, children: [_jsxs("div", { className: dialogCss.title, children: [_jsxs("span", { className: dialogCss.titleLabel, children: [icon, title] }), titleValue !== undefined && _jsx("span", { className: dialogCss.titleValue, children: titleValue })] }), _jsx("div", { className: dialogCss.titleRule, "aria-hidden": true }), children] }), document.body)] }));
}
/**
 * Turn and step counts with whole-session speed, opening the time and speed
 * dialog; Compact keeps only the speed reading.
 */
export const ActivityPill = memo(function ActivityPill({ useProjection, usePerformanceUsage, t }) {
    const mode = usePerformanceUsage(value => value);
    const stats = useProjection('sessionStats');
    if (stats === undefined || stats.steps === 0)
        return null;
    const speed = stats.decodeMs > 0 ? decodeSpeed(stats, t) : null;
    const icon = _jsx(IconGaugeOutlineRegular, {});
    if (mode === 'compact') {
        if (speed === null)
            return null;
        return _jsx(PlainPill, { stat: "activity", icon: icon, ...reading(speed, null) });
    }
    const counts = t('stats.counts', { turns: stats.turns, steps: stats.steps });
    const content = { stat: 'activity', icon, ...reading(counts, speed) };
    if (stats.llmMs <= 0 && stats.toolMs <= 0 && stats.ttftSteps <= 0 && speed === null)
        return _jsx(PlainPill, { ...content });
    return (
    // The counts head the dialog, so a cut-off reading stays complete once the dialog opens.
    _jsx(DialogPill, { ...content, title: t('stats.dialog.title'), titleValue: counts, children: _jsxs("dl", { className: dialogCss.details, "data-session-stats-details": true, children: [stats.llmMs > 0 && (_jsxs(_Fragment, { children: [_jsx("dt", { children: t('stats.dialog.llmTime') }), _jsx("dd", { children: formatDuration(stats.llmMs, t) })] })), stats.toolMs > 0 && (_jsxs(_Fragment, { children: [_jsx("dt", { children: t('stats.dialog.toolTime') }), _jsx("dd", { children: formatDuration(stats.toolMs, t) })] })), stats.ttftSteps > 0 && (_jsxs(_Fragment, { children: [_jsx("dt", { children: t('stats.dialog.ttft') }), _jsx("dd", { children: formatDuration(stats.ttftMs / stats.ttftSteps, t) })] })), speed !== null && (_jsxs(_Fragment, { children: [_jsx("dt", { children: t('stats.dialog.speed') }), _jsx("dd", { children: speed })] }))] }) }));
});
/** Whole-log token total and cache hit; Compact keeps only the cache hit. */
export const UsagePill = memo(function UsagePill({ useProjection, usePerformanceUsage, t }) {
    const mode = usePerformanceUsage(value => value);
    const usage = useProjection('tokenUsage');
    // Gated on actual token activity: a session whose steps all settled without
    // billing (e.g. every request failed) shows no usage pill.
    if (usage === undefined || (billedInputTokens(usage) === 0 && usage.outputTokens === 0))
        return null;
    const cacheHit = cacheHitPercent(usage);
    const cacheHitText = cacheHit !== null ? t('stats.cacheHit', { percent: cacheHit }) : null;
    const icon = _jsx(IconDatabaseOutlineRegular, {});
    if (mode === 'compact') {
        return cacheHitText === null ? null : _jsx(PlainPill, { stat: "usage", icon: icon, ...reading(cacheHitText, null) });
    }
    // Same aggregate as the Turn pill's totalTokens: every prompt-side billing bucket plus output.
    const total = billedInputTokens(usage) + usage.outputTokens;
    const totalText = t('message.turnUsage.count', { count: formatTokens(total, t) });
    return (_jsx(DialogPill, { stat: "usage", icon: icon, ...reading(totalText, cacheHitText), title: t('stats.dialog.usageTitle'), titleValue: exactCount(total, t), children: _jsxs("dl", { className: dialogCss.details, "data-session-stats-usage": true, children: [cacheHit !== null && (_jsxs(_Fragment, { children: [_jsx("dt", { children: t('message.turnUsage.cacheHit') }), _jsx("dd", { children: `${cacheHit}%` })] })), _jsx("dt", { children: t('message.turnUsage.input') }), _jsx("dd", { children: exactCount(usage.uncachedInputTokens, t) }), _jsx("dt", { children: t('message.turnUsage.cacheRead') }), _jsx("dd", { children: exactCount(usage.cacheReadTokens, t) }), usage.cacheWriteTokens !== 0 && (_jsxs(_Fragment, { children: [_jsx("dt", { children: t('message.turnUsage.cacheWrite') }), _jsx("dd", { children: exactCount(usage.cacheWriteTokens, t) })] })), _jsx("dt", { children: t('message.turnUsage.output') }), _jsx("dd", { children: exactCount(usage.outputTokens, t) })] }) }));
});
