// Generated from runtime/alpha3/compat/ui-chat/src/client/chat/CommandStatusRow.tsx; edit the TypeScript source.
import { jsx as _jsx, Fragment as _Fragment, jsxs as _jsxs } from "react/jsx-runtime";
import { memo, useCallback, useMemo, useState } from 'react';
import { DisclosureRow, IconApiOutlineRegular, TextShimmer } from '@deepseek-ai/dsh-client-ui-primitives/client';
import a11yCss from './accessibility.module.css';
import css from './CommandStatusRow.module.css';
const COMMAND_ICON = _jsx(IconApiOutlineRegular, { size: 14 });
/** Render a running or settled status with optional multiline details.
 * @param props - localized labels, status, and expandable content.
 * @returns the status row.
 */
export const CommandStatusRow = memo(function CommandStatusRow({ title, state, summary, body, t }) {
    const [expanded, setExpanded] = useState(false);
    const running = state === 'running';
    const open = expanded && body !== null;
    const toggle = useCallback(() => { setExpanded(value => !value); }, []);
    const collapsedContent = useMemo(() => (_jsxs(_Fragment, { children: [_jsx("span", { className: css.separator, "data-shimmer-decoration": true, "aria-hidden": true }), _jsx("span", { className: css.summary, "data-error": state === 'error' || undefined, children: _jsx(TextShimmer, { children: summary }) })] })), [state, summary]);
    const content = useMemo(() => open
        ? _jsx("pre", { className: css.body, "data-error": state === 'error' || undefined, children: body })
        : undefined, [body, open, state]);
    return (_jsxs("div", { className: css.root, "data-variant": "others", "data-state": state, children: [state === 'running' && _jsx("span", { className: a11yCss.visuallyHidden, children: t('row.running') }), state === 'error' && _jsx("span", { className: a11yCss.visuallyHidden, children: t('row.failed') }), _jsx(DisclosureRow, { leadingClassName: css.leading, titleClassName: css.title, icon: COMMAND_ICON, title: title, running: running, open: open, expandable: body !== null, expandOnRowClick: true, keepContentWhenOpen: true, onToggle: toggle, collapsedContent: collapsedContent, children: content })] }));
});
