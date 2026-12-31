// Generated from runtime/alpha3/compat/ui-chat/src/client/chat/SystemPromptRow.tsx; edit the TypeScript source.
import { jsx as _jsx, Fragment as _Fragment, jsxs as _jsxs } from "react/jsx-runtime";
import { memo, useCallback, useState } from 'react';
import { DisclosureRow, IconBrowseOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client';
import { OpaqueBody, SystemSectionsBody } from "./ContextBody.js";
import css from './ContextInjectionRow.module.css';
/**
 * Render one complete system prompt as a collapsed disclosure whose expanded
 * body is the same opaque context chrome: 141px code-block scrollport and
 * model-facing text with its real line breaks. An in-history update uses the
 * same row under its own title; one carrying section metadata names its sources
 * beside the title and splits the body by source.
 * @param props - Prompt text, whether it is an update, its section reading, and the locale seat.
 * @returns The system-prompt disclosure row.
 */
export function SystemPromptRow({ text, update = false, message, t }) {
    const [open, setOpen] = useState(false);
    const toggleOpen = useCallback(() => { setOpen(value => !value); }, []);
    const names = message?.changes.map(change => change.name) ?? [];
    // Up to two sources are named in the row; more are counted.
    const summary = names.length > 2 ? t('message.systemPromptSections', { count: names.length }) : names.join(', ');
    return (_jsx(DisclosureRow, { className: css.root, icon: _jsx(IconBrowseOutlineRegular, { size: 14 }), chevronClassName: css.chevron, title: t(update ? 'message.systemPromptUpdate' : 'message.systemPrompt'), collapsedContent: summary === '' ? undefined : (_jsxs(_Fragment, { children: [_jsx("span", { className: css.sep, "aria-hidden": true }), _jsx("span", { className: css.summary, "data-system-sources": true, children: summary })] })), keepContentWhenOpen: true, open: open, expandable: true, expandOnRowClick: true, onToggle: toggleOpen, children: _jsx("div", { className: css.body, "data-system-prompt-body": true, children: message === undefined
                ? _jsx(OpaqueBody, { content: [{ type: 'text', text }], source: null, t: t })
                : _jsx(SystemSectionsBody, { message: message, t: t }) }) }));
}
/** System-prompt keyed Chat renderer. */
export const SystemPromptNodeView = memo(function SystemPromptNodeView({ node, t, }) {
    return _jsx(SystemPromptRow, { text: node.data.text, update: node.data.update === true, message: node.data.message, t: t });
});
