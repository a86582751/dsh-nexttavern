// Generated from runtime/alpha3/compat/ui-chat/src/client/chat/MessageIconActions.tsx; edit the TypeScript source.
import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
// Shared IconActions chrome for user and assistant messages: copy
// live, optional branch wiring, and an optional date-aware clock.
import { useId } from 'react';
import { IconBranchOutlineRegular, IconCheckOutlineRegular, IconCopyOutlineRegular, Tooltip, useClipboardCopy, } from '@deepseek-ai/dsh-client-ui-primitives/client';
import { formatMessageClock } from "./message-chrome.js";
import { useCalendarDay } from "./use-calendar-day.js";
import css from './MessageIconActions.module.css';
/**
 * Copy / branch (/ clock) IconActions row shared by user and assistant chrome.
 * @param props - Copy text, event time, clock side, branch callback, className.
 * @returns The actions row element.
 */
export function MessageIconActions({ text, time, clock, onBranch, branchUnavailable = false, className, extraActions, usageAction, t, }) {
    const day = useCalendarDay();
    const reasonId = useId();
    const { copied, onCopy } = useClipboardCopy(text);
    const clockEl = time === undefined ? null : (_jsx("span", { className: clock === 'start' ? css.timeStart : css.timeEnd, children: formatMessageClock(time, t, day) }));
    return (_jsxs("div", { className: className === undefined ? css.actions : `${css.actions} ${className}`, "data-clock": clock, children: [clock === 'start' ? clockEl : null, _jsx(Tooltip, { label: copied ? t('copied') : t('copy'), side: "bottom", children: _jsx("button", { type: "button", className: css.action, "aria-label": copied ? t('copied') : t('copy'), onClick: onCopy, children: copied ? _jsx(IconCheckOutlineRegular, {}) : _jsx(IconCopyOutlineRegular, {}) }) }), extraActions, onBranch !== undefined && (_jsx(Tooltip, { label: branchUnavailable ? t('message.branchUnavailable') : t('message.branch'), side: "bottom", openOnClick: branchUnavailable, children: _jsx("button", { type: "button", className: css.action, "aria-label": t('message.branch'), "aria-disabled": branchUnavailable || undefined, "aria-describedby": branchUnavailable ? reasonId : undefined, "data-unavailable": branchUnavailable || undefined, onClick: branchUnavailable ? undefined : onBranch, children: _jsx(IconBranchOutlineRegular, {}) }) })), onBranch !== undefined && branchUnavailable && (_jsx("span", { id: reasonId, className: css.visuallyHidden, children: t('message.branchUnavailable') })), clock === 'end'
                ? _jsxs("span", { className: css.endInfo, children: [usageAction, clockEl] })
                : usageAction] }));
}
