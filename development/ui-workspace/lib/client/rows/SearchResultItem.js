// Generated from runtime/alpha3/compat/ui-workspace/src/client/rows/SearchResultItem.tsx; edit the TypeScript source.
import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import clsx from 'clsx';
import { HoverCard, IconUnarchiveOutlineRegular, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives/client';
import { abbreviateHomePath } from '@deepseek-ai/dsh-util-workspace-path';
import { PHRASE_GAP } from "../tree.js";
import { SessionHoverContent, SessionStatusDots, sessionStatuses } from "./Rows.js";
import css from './Rows.module.css';
/**
 * One flat search result: the title plus either a content excerpt with its
 * matches marked or, for a title, Workspace, or id match, the Workspace label.
 * Search navigation opens the session only; it does not address an
 * event inside the conversation. Archived rows carry a hover unarchive
 * button, because search is where the filter surfaces them for recovery.
 * @param props.result - merged local/content search row.
 * @param props.query - current search text; its terms are marked in the title and the Workspace label.
 * @param props.currentId - selected session id.
 * @param props.onOpen - open the selected session.
 * @param props.onUnarchive - unarchive an archived result row.
 * @param props.useSessionAccess - the browser root's Session access Hook; the restore control
 * appears only while the snapshot allows `workspace/unarchiveSession` for that Session.
 * @param props.now - clock for the hover card's relative time.
 * @param props.renderSlot - renders the hover card's Session section, as on list rows.
 * @param props.home - Host account home; POSIX home-rooted hover paths display as `~`.
 * @param props.t - Workspace-browser translation seat.
 * @returns the result row with the same hover card as its list row.
 */
export function SearchResultItem({ result, query, currentId, onOpen, onUnarchive, useSessionAccess, now, renderSlot, home, t, }) {
    const selected = result.id === currentId;
    const canUnarchive = useSessionAccess(result.id, 'workspace/unarchiveSession');
    const statuses = sessionStatuses(result, t);
    const primaryStatus = statuses[0];
    const title = plainTitle(result.title);
    const workspace = result.workspace || t('group.ungrouped');
    // A title match is marked in the title, so its excerpt would repeat it.
    const excerpt = result.field === 'title' ? undefined : result.snippet;
    const ownRow = (_jsxs("div", { className: clsx(css.searchResultRow, selected && css.selected, result.archived && css.archived), role: "treeitem", "aria-selected": selected, "aria-description": result.archived ? t('toast.archivedNotOpenable') : undefined, onClick: () => { onOpen(result.id); }, children: [_jsxs("span", { className: css.searchResultHeading, children: [_jsx("span", { className: css.slot, children: !result.archived && primaryStatus.state !== 'idle' && (_jsx(SessionStatusDots, { statuses: statuses })) }), _jsx("span", { className: css.searchResultTitle, children: title === '' ? t('session.untitled') : markedText(title, queryRanges(title, query)) }), result.archived && canUnarchive && (_jsx("span", { className: css.rowActions, children: _jsx(Tooltip, { label: t('actions.unarchive'), side: "bottom", align: "end", delayMs: 500, portal: true, children: _jsx("button", { type: "button", className: css.iconButton, "aria-label": t('menu.unarchiveSession'), onClick: (e) => { e.stopPropagation(); onUnarchive(result.id); }, children: _jsx(IconUnarchiveOutlineRegular, { size: 14 }) }) }) }))] }), _jsx("span", { className: css.searchResultMeta, children: excerpt === undefined
                    ? _jsx("span", { className: css.searchResultWorkspace, children: markedText(workspace, queryRanges(workspace, query)) })
                    : _jsx("span", { className: css.searchResultSnippet, children: highlightedSnippet(excerpt, result.highlights ?? [], result.field) }) })] }));
    return (_jsx(HoverCard, { anchor: ownRow, content: _jsx(SessionHoverContent, { node: result, cwd: result.cwd === undefined ? undefined : abbreviateHomePath(result.cwd, home), now: now, renderSlot: renderSlot, t: t }), openDelayMs: 800, grouped: true, copyText: result.title === '' ? undefined : result.title, copyLabel: t('copy'), copiedLabel: t('hover.copied') }));
}
/** Characters kept before the leading match when a snippet starts earlier, so the match stays inside the two-line excerpt. */
const SNIPPET_LEAD_CHARS = 16;
const NON_WORD = /^[^\p{L}\p{N}\p{M}_]*$/u;
/**
 * Start of the longest run of marks that touch or sit at most {@link PHRASE_GAP} non-word characters apart, so the
 * excerpt opens on the matched phrase rather than on an earlier stray occurrence of one term.
 */
function leadingMatch(text, ranges) {
    let best = { start: ranges[0]?.start ?? 0, length: 0 };
    let run = best;
    let previousEnd = -Infinity;
    for (const { start, end } of ranges) {
        const joins = start - previousEnd <= PHRASE_GAP && NON_WORD.test(text.slice(previousEnd, start));
        run = joins ? { start: run.start, length: run.length + end - start } : { start, length: end - start };
        if (run.length > best.length)
            best = run;
        previousEnd = end;
    }
    return best.start;
}
/**
 * Title text without a leading Markdown heading, quote, or list marker, which a first-prompt title can start with.
 * Other characters stay as typed, so a title still shows every word a name match can mark.
 * @param title - stored Session title.
 * @returns the title without its leading marker.
 */
function plainTitle(title) {
    return title.replace(/^\s*(?:#{1,6}\s+|>\s*|[-*+]\s+)/u, '').trim();
}
/**
 * Ranges of `text` that contain a term of the search text, ignoring case. A term matched only by folding,
 * such as `strasse` in `Straße`, or only as a fuzzy subsequence, is not marked.
 * @param text - displayed text.
 * @param query - search text; quotes are ignored and each whitespace-separated term is marked.
 * @returns ascending, non-overlapping UTF-16 `[start, end)` ranges.
 */
function queryRanges(text, query) {
    const lower = text.toLowerCase();
    // Lowercasing that changes the length, as for `İ`, would misplace every later range.
    if (lower.length !== text.length)
        return [];
    const found = [];
    for (const term of query.replaceAll('"', ' ').toLowerCase().split(/\s+/u)) {
        if (term === '')
            continue;
        for (let at = lower.indexOf(term); at !== -1; at = lower.indexOf(term, at + 1))
            found.push({ start: at, end: at + term.length });
    }
    found.sort((left, right) => left.start - right.start || right.end - left.end);
    const merged = [];
    for (const range of found) {
        const last = merged.at(-1);
        if (last !== undefined && range.start <= last.end)
            last.end = Math.max(last.end, range.end);
        else
            merged.push({ ...range });
    }
    return merged;
}
/**
 * Text with the given ranges in `mark` elements.
 * @param text - displayed text.
 * @param ranges - ascending, non-overlapping UTF-16 `[start, end)` ranges of `text`.
 * @returns text runs with each range in a `mark` element.
 */
function markedText(text, ranges) {
    const parts = [];
    let cursor = 0;
    for (const { start, end } of ranges) {
        if (start > cursor)
            parts.push(text.slice(cursor, start));
        parts.push(_jsx("mark", { className: css.searchHighlight, children: text.slice(start, end) }, start));
        cursor = end;
    }
    if (cursor < text.length)
        parts.push(text.slice(cursor));
    return parts;
}
/** Characters that JSON escape sequences in a stored tool argument stand for. */
const JSON_ESCAPES = { '"': '"', '\\': '\\', '/': '/' };
/** Displayed text of one escape sequence or whitespace run of a stored excerpt. */
function displayedUnit(source) {
    if (source.startsWith('\\u'))
        return String.fromCharCode(Number.parseInt(source.slice(2), 16));
    const escaped = source.length === 2 && source.startsWith('\\') ? JSON_ESCAPES[source[1]] : undefined;
    return escaped ?? ' ';
}
/**
 * Excerpt text as a reader expects it: runs of whitespace become one space, and in tool-call text, which the index
 * stores as JSON arguments, JSON escape sequences become the characters they stand for. Other fields store plain text,
 * so a backslash there is shown as written. The whole excerpt is converted at once, so an escape is decoded even
 * when a matched range starts or ends inside it.
 * @param text - stored excerpt.
 * @param field - Session text the excerpt comes from.
 * @returns the displayed text and the offset map from the stored excerpt to it.
 */
function readable(text, field) {
    const units = field === 'tool-call' ? /(?:\s|\\[nrt])+|\\(?:u[0-9a-fA-F]{4}|["\\/])/gu : /\s+/gu;
    let shown = '';
    const from = [];
    const to = [];
    let cursor = 0;
    const copy = (until) => {
        for (; cursor < until; cursor += 1) {
            from.push(shown.length);
            to.push(shown.length);
            shown += text[cursor];
        }
    };
    for (const unit of text.matchAll(units)) {
        copy(unit.index);
        const source = unit[0];
        const start = shown.length;
        shown += displayedUnit(source);
        from.push(start);
        to.push(start);
        for (let index = 1; index < source.length; index += 1) {
            from.push(start);
            to.push(shown.length);
        }
        cursor = unit.index + source.length;
    }
    copy(text.length);
    from.push(shown.length);
    to.push(shown.length);
    return { text: shown, from, to };
}
/**
 * Render a content excerpt with its matched ranges marked. Ranges that overlap an earlier one or
 * fall outside the text are skipped. A long lead before the longest run of adjacent matches is cut to its
 * last `SNIPPET_LEAD_CHARS` UTF-16 units, starting on a whole character, after an ellipsis so the two-line
 * excerpt shows the match. The excerpt is shown through
 * {@link readable}, and each matched range is moved to the displayed text through its offset map.
 * @param snippet - plain-text excerpt.
 * @param highlights - ascending UTF-16 `[start, end)` ranges of `snippet`.
 * @param field - Session text the excerpt comes from; it decides whether JSON escapes are decoded.
 * @returns text runs with each match in a `mark` element.
 */
function highlightedSnippet(snippet, highlights, field) {
    const shown = readable(snippet, field);
    const ranges = highlights.flatMap(({ start, end }) => end <= start || end > snippet.length
        ? []
        : [{ start: shown.from[start], end: shown.to[end] }]);
    const first = leadingMatch(shown.text, ranges);
    let cursor = first > SNIPPET_LEAD_CHARS ? first - SNIPPET_LEAD_CHARS : 0;
    // The lead starts on a whole code point: a cut between the halves of a surrogate pair moves back one unit.
    const unit = shown.text.charCodeAt(cursor);
    if (cursor > 0 && unit >= 0xDC00 && unit <= 0xDFFF)
        cursor -= 1;
    const parts = cursor === 0 ? [] : ['…'];
    for (const { start, end } of ranges) {
        if (start < cursor || end <= start)
            continue;
        if (start > cursor)
            parts.push(shown.text.slice(cursor, start));
        parts.push(_jsx("mark", { className: css.searchHighlight, children: shown.text.slice(start, end) }, start));
        cursor = end;
    }
    if (cursor < shown.text.length)
        parts.push(shown.text.slice(cursor));
    return parts;
}
