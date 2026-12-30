// Generated from runtime/alpha3/compat/ui-chat/src/client/chat/text-selection.ts; edit the TypeScript source.
/** DOM selection validation and Markdown / detail-text extraction, independent of business actions. */
const ATOMIC_VISUAL_TAGS = new Set(['CANVAS', 'HR', 'IFRAME', 'IMG', 'SVG', 'VIDEO']);
const USER_BOUNDARY_SELECTOR = [
    '[data-message-bubble]',
    '[data-chat-flow-kind="user"]',
    '[data-chat-flow-kind="steering"]',
    '[data-chat-flow-kind="command-input"]',
    '[data-chat-flow-kind="question-reply"]',
    '[data-command-input]',
    '[data-question-reply]',
    '[data-pending-steering]',
    '[data-submission-echo]',
].join(', ');
const LIVE_STREAMING_SELECTOR = [
    '[data-streaming]',
    '[data-running]',
    '[data-state="running"]',
    '[data-state="preparing"]',
    '[data-retry-row][data-active]',
].join(', ');
const SIMPLE_DETAIL_SELECTOR = [
    '[data-variant="think"]',
    '[data-step-process-body]',
    '[data-turn-trigger]',
    '[data-chat-flow-kind="tool-call"]',
    '[data-chat-flow-kind="context"]',
    '[data-chat-flow-kind="system-prompt"]',
    '[data-chat-flow-kind="command"]',
    '[data-chat-flow-kind="model-retry"]',
    '[data-chat-flow-kind="turn-error"]',
    '[data-chat-flow-kind="unknown"]',
].join(', ');
function elementOf(node) {
    return node.nodeType === 1 ? node : node.parentElement;
}
function isVisibleElement(element, view) {
    return view === null || view.getComputedStyle(element).visibility !== 'hidden';
}
function isNonOverridableHiddenElement(element, view) {
    if (element.matches('[hidden], [inert], .sr-only, .katex-mathml'))
        return true;
    if (element.getAttribute('aria-hidden') === 'true' && !element.matches('.katex-html'))
        return true;
    if (view === null)
        return false;
    return view.getComputedStyle(element).display === 'none';
}
function isHiddenOrUnselectableElement(element) {
    const view = element.ownerDocument.defaultView;
    if (!isVisibleElement(element, view))
        return true;
    let userSelectResolved = false;
    for (let cursor = element; cursor !== null; cursor = cursor.parentElement) {
        if (cursor.hasAttribute('data-text-interaction-exclude') || isNonOverridableHiddenElement(cursor, view)) {
            return true;
        }
        if (!userSelectResolved && view !== null) {
            const { userSelect } = view.getComputedStyle(cursor);
            if (userSelect === 'none')
                return true;
            if (userSelect === 'text' || userSelect === 'all' || userSelect === 'contain') {
                userSelectResolved = true;
            }
        }
    }
    return false;
}
function isHiddenOrUnselectableText(node) {
    const parent = node.parentElement;
    /* v8 ignore if -- Text nodes walked under a container always have an Element parent. */
    if (parent === null)
        return true;
    return isHiddenOrUnselectableElement(parent);
}
function rangeOverlapsNode(doc, range, node) {
    const nodeRange = doc.createRange();
    nodeRange.selectNode(node);
    return range.compareBoundaryPoints(Range.START_TO_END, nodeRange) > 0
        && range.compareBoundaryPoints(Range.END_TO_START, nodeRange) < 0;
}
function preservesLineBreaks(element) {
    if (element.closest('pre') !== null)
        return true;
    const view = element.ownerDocument.defaultView;
    if (view === null)
        return false;
    const { whiteSpace } = view.getComputedStyle(element);
    return whiteSpace === 'pre' || whiteSpace === 'pre-wrap' || whiteSpace === 'pre-line' || whiteSpace === 'break-spaces';
}
function isElementFullyWrapped(element, range) {
    const nodeRange = element.ownerDocument.createRange();
    nodeRange.selectNode(element);
    return range.compareBoundaryPoints(Range.START_TO_START, nodeRange) <= 0
        && range.compareBoundaryPoints(Range.END_TO_END, nodeRange) >= 0;
}
function isAtomicVisualElement(element, range) {
    if (isHiddenOrUnselectableElement(element))
        return false;
    if ((element.classList.contains('katex') || element.classList.contains('katex-display'))
        && isElementFullyWrapped(element, range)) {
        return true;
    }
    const tag = element.tagName.toUpperCase();
    if (!ATOMIC_VISUAL_TAGS.has(tag))
        return false;
    return tag === 'IMG' || tag === 'HR' || element.closest('button, a') === null;
}
function isInDetailScope(element, root) {
    for (let cursor = element; cursor !== null && root.contains(cursor); cursor = cursor.parentElement) {
        if (cursor.matches(SIMPLE_DETAIL_SELECTOR))
            return true;
        if (cursor.hasAttribute('data-open') && cursor.firstElementChild?.hasAttribute('data-disclosure-header') === true) {
            return true;
        }
        if (cursor === root)
            break;
    }
    return false;
}
function turnOf(element, root) {
    for (let cursor = element; cursor !== null && root.contains(cursor); cursor = cursor.parentElement) {
        const turn = cursor.getAttribute('data-chat-turn');
        if (turn !== null)
            return turn === '' ? null : turn;
        if (cursor === root)
            break;
    }
    return null;
}
function normalizeDetailText(raw) {
    const normalized = raw.replace(/\r\n?/gu, '\n').replace(/^\n+|\n+$/gu, '');
    return normalized.trim() === '' ? null : normalized;
}
function sameStartBoundary(targetContainer, targetOffset, ep) {
    if (ep.leaf === targetContainer)
        return true;
    for (let cursor = ep.leaf;;) {
        const parent = cursor.parentNode;
        if (parent === null || parent.firstChild !== cursor)
            return false;
        if (parent === targetContainer)
            return targetOffset === 0;
        cursor = parent;
    }
}
function sameEndBoundary(targetContainer, targetOffset, ep) {
    if (ep.leaf === targetContainer)
        return true;
    for (let cursor = ep.leaf;;) {
        const parent = cursor.parentNode;
        if (parent === null || parent.lastChild !== cursor)
            return false;
        if (parent === targetContainer)
            return targetOffset === parent.childNodes.length;
        cursor = parent;
    }
}
function detailLeafAllowed(element, root, turn) {
    if (turnOf(element, root) !== turn)
        return false;
    if (element.closest(LIVE_STREAMING_SELECTOR) !== null)
        return false;
    return isInDetailScope(element, root);
}
function selectionWalkRoot(container, range, mode) {
    const common = mode.kind === 'source' ? elementOf(range.commonAncestorContainer) : null;
    if (common === null)
        return container;
    // A TreeWalker skips its root. Keep nested sources and atomic endpoints visible to the original walk.
    for (let node = common; node !== null && node !== container; node = node.parentElement) {
        if (node.hasAttribute('data-text-interaction-source') || ATOMIC_VISUAL_TAGS.has(node.tagName.toUpperCase())
            || node.matches('.katex, .katex-display'))
            return container;
    }
    return common;
}
function trimSelectableRange(container, range, mode) {
    if (range.collapsed)
        return null;
    const doc = container.ownerDocument;
    const view = doc.defaultView;
    let first;
    let last;
    const walker = doc.createTreeWalker(selectionWalkRoot(container, range, mode), 5, {
        acceptNode(node) {
            if (!rangeOverlapsNode(doc, range, node))
                return 2;
            if (node.nodeType === 1) {
                const element = node;
                if ((mode.kind === 'source' && element.hasAttribute('data-text-interaction-source'))
                    || element.hasAttribute('data-text-interaction-exclude')
                    || isNonOverridableHiddenElement(element, view)) {
                    return 2;
                }
            }
            return 1;
        },
    });
    for (let current = walker.nextNode(); current !== null; current = walker.nextNode()) {
        if (current.nodeType === 1) {
            const element = current;
            if (!isAtomicVisualElement(element, range))
                continue;
            if (mode.kind === 'detail' && !detailLeafAllowed(element, mode.root, mode.turn))
                return null;
            const parent = element.parentNode;
            /* v8 ignore if -- Elements walked inside `container` always have a parent node. */
            if (parent === null)
                continue;
            const index = Array.prototype.indexOf.call(parent.childNodes, element);
            first ??= { setContainer: parent, setOffset: index, leaf: element };
            last = { setContainer: parent, setOffset: index + 1, leaf: element };
            continue;
        }
        const text = current;
        const parent = text.parentElement;
        /* v8 ignore if -- Text nodes walked inside `container` always have an Element parent. */
        if (parent === null)
            continue;
        if (isHiddenOrUnselectableElement(parent))
            continue;
        const start = range.startContainer === text ? range.startOffset : 0;
        const end = range.endContainer === text ? range.endOffset : text.data.length;
        /* v8 ignore if -- `rangeOverlapsNode` guarantees `start < end` for accepted text nodes. */
        if (start >= end)
            continue;
        if (text.data.slice(start, end).trim() === '' && !preservesLineBreaks(parent))
            continue;
        if (mode.kind === 'detail' && !detailLeafAllowed(parent, mode.root, mode.turn))
            return null;
        first ??= { setContainer: text, setOffset: start, leaf: text };
        last = { setContainer: text, setOffset: end, leaf: text };
    }
    if (first === undefined || last === undefined)
        return null;
    const trimmed = range.cloneRange();
    if (!sameStartBoundary(range.startContainer, range.startOffset, first)) {
        trimmed.setStart(first.setContainer, first.setOffset);
    }
    if (!sameEndBoundary(range.endContainer, range.endOffset, last)) {
        trimmed.setEnd(last.setContainer, last.setOffset);
    }
    return trimmed;
}
function sourceOf(node) {
    return elementOf(node)?.closest('[data-text-interaction-source]') ?? null;
}
function isEnabledSource(root, container) {
    if (!root.contains(container))
        return false;
    const view = container.ownerDocument.defaultView;
    if (!isVisibleElement(container, view))
        return false;
    for (let cursor = container; cursor !== null; cursor = cursor.parentElement) {
        if (cursor.hasAttribute('data-text-interaction-exclude') || isNonOverridableHiddenElement(cursor, view)) {
            return false;
        }
    }
    return true;
}
function isAssistantProseSource(source) {
    return !source.hasAttribute('data-message-bubble')
        && source.closest('[data-variant="think"]') === null
        && source.parentElement?.closest('[data-text-interaction-source]') === null;
}
/**
 * Intersect a selection range with one participating source element.
 * @param range - full selection range across one or more sources.
 * @param source - participating `[data-text-interaction-source]` root.
 * @returns sub-range confined to `source`.
 */
export function sliceRangeToSource(range, source) {
    const sliced = source.ownerDocument.createRange();
    sliced.selectNodeContents(source);
    if (source.contains(range.startContainer)) {
        sliced.setStart(range.startContainer, range.startOffset);
    }
    if (source.contains(range.endContainer)) {
        sliced.setEnd(range.endContainer, range.endOffset);
    }
    return sliced;
}
function selectedProseSlice(range, source, readMarkdown) {
    if (!rangeOverlapsNode(source.ownerDocument, range, source))
        return null;
    const sliced = sliceRangeToSource(range, source);
    if (sliced.collapsed)
        return null;
    const markdown = readMarkdown(source, sliced);
    return markdown === null ? null : { source, range: sliced, markdown };
}
function rangeHasSelectableContent(container, range) {
    return trimSelectableRange(container, range, { kind: 'any' }) !== null;
}
function tailHasVisibleContent(root, container, tail, readMarkdown) {
    for (const candidate of root.querySelectorAll('[data-text-interaction-source]')) {
        if (candidate !== container && !container.contains(candidate)
            && isEnabledSource(root, candidate) && selectedProseSlice(tail, candidate, readMarkdown) !== null) {
            return true;
        }
    }
    const doc = container.ownerDocument;
    for (const visual of tail.commonAncestorContainer.querySelectorAll('img, hr')) {
        if (rangeOverlapsNode(doc, tail, visual) && !isHiddenOrUnselectableElement(visual))
            return true;
    }
    if (tail.toString().trim() === '')
        return false;
    const walker = doc.createTreeWalker(tail.commonAncestorContainer, 4);
    let startCursor = container;
    while (startCursor.lastChild !== null)
        startCursor = startCursor.lastChild;
    walker.currentNode = startCursor;
    for (let current = walker.nextNode(); current !== null; current = walker.nextNode()) {
        const text = current;
        const nodeRange = doc.createRange();
        nodeRange.selectNode(text);
        if (tail.compareBoundaryPoints(Range.START_TO_END, nodeRange) <= 0)
            break;
        const end = tail.endContainer === text ? tail.endOffset : text.data.length;
        if (text.data.slice(0, end).trim() === '')
            continue;
        if (!isHiddenOrUnselectableText(text))
            return true;
    }
    return false;
}
/**
 * Clamp a paragraph selection when it adds no visible content past `container`.
 * Paragraph (triple-click) selection of a block's last line often ends at the next element.
 */
function endInContainer(root, range, container, readMarkdown) {
    const doc = container.ownerDocument;
    const containerEnd = doc.createRange();
    containerEnd.selectNodeContents(container);
    if (range.compareBoundaryPoints(Range.END_TO_END, containerEnd) <= 0)
        return range;
    const tail = range.cloneRange();
    tail.setStart(container, container.childNodes.length);
    const clamped = range.cloneRange();
    clamped.setEnd(container, container.childNodes.length);
    if (clamped.collapsed || tailHasVisibleContent(root, container, tail, readMarkdown))
        return null;
    return clamped;
}
function clampAtUserBoundaries(root, range) {
    const doc = root.ownerDocument;
    const view = doc.defaultView;
    const clamped = range.cloneRange();
    for (const userRow of root.querySelectorAll(USER_BOUNDARY_SELECTOR)) {
        if (isNonOverridableHiddenElement(userRow, view) || !rangeOverlapsNode(doc, clamped, userRow))
            continue;
        if (!userRow.contains(clamped.endContainer)) {
            if (!isHiddenOrUnselectableElement(userRow) || rangeHasSelectableContent(userRow, sliceRangeToSource(clamped, userRow))) {
                return null;
            }
            continue;
        }
        const prefix = doc.createRange();
        prefix.selectNodeContents(userRow);
        prefix.setEnd(clamped.endContainer, clamped.endOffset);
        if (rangeHasSelectableContent(userRow, prefix))
            return null;
        clamped.setEndBefore(userRow);
        if (clamped.collapsed)
            return null;
    }
    return clamped;
}
function lastTurnElement(root, turn) {
    if (root.getAttribute('data-chat-turn') === turn)
        return root;
    let last = null;
    for (const candidate of root.querySelectorAll('[data-chat-turn]')) {
        if (candidate.getAttribute('data-chat-turn') !== turn || candidate.matches(USER_BOUNDARY_SELECTOR))
            continue;
        if (candidate.parentElement !== null && turnOf(candidate.parentElement, root) === turn)
            continue;
        last = candidate;
    }
    return last;
}
/** Only the first synchronous text read may reuse the slices. Cloned interactions and later reads use the live DOM. */
class ProseSelection {
    range;
    mode = 'markdown';
    source;
    sources;
    #slices;
    constructor(range, first, rest) {
        this.range = range;
        this.source = first.source;
        this.sources = [first.source, ...rest.map(slice => slice.source)];
        this.#slices = [first, ...rest];
    }
    takeSlices() {
        const slices = this.#slices;
        this.#slices = [];
        return slices;
    }
}
/**
 * Return the ordered non-empty tuple of participating source elements for a selection.
 * @param selection - validated single-source or same-Turn selection.
 * @returns ordered participating source roots.
 */
export function selectionSources(selection) {
    return selection.sources ?? [selection.source];
}
function readSingleSourceSelection(root, source, selected, selection, readMarkdown) {
    const single = endInContainer(root, selected, source, readMarkdown);
    if (single === null || sourceOf(single.endContainer) !== source)
        return null;
    const trimmed = trimSelectableRange(source, single, { kind: 'source' });
    if (trimmed === null)
        return null;
    if (source.closest('[data-variant="think"]') !== null) {
        if (source.closest(LIVE_STREAMING_SELECTOR) !== null)
            return null;
        const detailText = normalizeDetailText(selection.toString());
        return detailText === null ? null : { mode: 'detail', source, sources: [source], range: trimmed, detailText };
    }
    return { mode: 'markdown', source, sources: [source], range: trimmed };
}
/**
 * Find a noncollapsed selection inside one User message bubble or one Assistant Turn:
 * - User message bubbles only admit selections confined to that single bubble.
 * - Within a single Assistant Turn (never crossing User rows or Turn boundaries):
 *   1. When touching ≥1 settled Assistant prose block, extract only Assistant prose Markdown (skipping details).
 *   2. When wholly inside settled detail blocks, extract layout-preserving plain text via `selection.toString()`.
 * @param root - mounted Chat interaction area.
 * @param selection - browser selection in that area's document.
 * @param readMarkdown - renderer for the current area.
 * @returns the validated selection descriptor, or null across roles, turns, or streaming rows.
 */
export function readTextSelection(root, selection, readMarkdown) {
    if (selection === null || selection.rangeCount !== 1 || selection.isCollapsed)
        return null;
    const selected = selection.getRangeAt(0);
    const startElement = elementOf(selected.startContainer);
    if (startElement === null || !root.contains(startElement))
        return null;
    if (startElement.closest(USER_BOUNDARY_SELECTOR) !== null) {
        const startSource = sourceOf(selected.startContainer);
        if (startSource === null || !startSource.hasAttribute('data-message-bubble') || !isEnabledSource(root, startSource)) {
            return null;
        }
        return readSingleSourceSelection(root, startSource, selected, selection, readMarkdown);
    }
    const turn = turnOf(startElement, root);
    if (turn === null) {
        const startSource = sourceOf(selected.startContainer);
        if (startSource === null || !isEnabledSource(root, startSource))
            return null;
        return readSingleSourceSelection(root, startSource, selected, selection, readMarkdown);
    }
    const turnTailElement = lastTurnElement(root, turn);
    /* v8 ignore if -- `turnOf(startElement, root)` outside `USER_BOUNDARY_SELECTOR` guarantees a matching Turn element. */
    if (turnTailElement === null)
        return null;
    const withinTurn = endInContainer(root, selected, turnTailElement, readMarkdown);
    if (withinTurn === null || !root.contains(withinTurn.endContainer))
        return null;
    const bounded = clampAtUserBoundaries(root, withinTurn);
    if (bounded === null)
        return null;
    const slices = [];
    for (const candidate of root.querySelectorAll('[data-text-interaction-source]')) {
        if (!isEnabledSource(root, candidate) || !isAssistantProseSource(candidate) || turnOf(candidate, root) !== turn)
            continue;
        const slice = selectedProseSlice(bounded, candidate, readMarkdown);
        if (slice !== null)
            slices.push(slice);
    }
    const [first, ...rest] = slices;
    if (first !== undefined) {
        for (const streaming of root.querySelectorAll('[data-streaming]')) {
            if (rangeOverlapsNode(root.ownerDocument, bounded, streaming)
                && rangeHasSelectableContent(streaming, sliceRangeToSource(bounded, streaming))) {
                return null;
            }
        }
        const last = rest.at(-1) ?? first;
        const rawStartSource = sourceOf(bounded.startContainer);
        const rawEndSource = sourceOf(bounded.endContainer);
        if ((rawStartSource !== null && first.source.contains(rawStartSource) && rawStartSource !== first.source)
            || (rawEndSource !== null && last.source.contains(rawEndSource) && rawEndSource !== last.source)) {
            return null;
        }
        const firstTrimmed = trimSelectableRange(first.source, first.range, { kind: 'source' });
        const lastTrimmed = first === last
            ? firstTrimmed
            : trimSelectableRange(last.source, last.range, { kind: 'source' });
        if (firstTrimmed === null || lastTrimmed === null)
            return null;
        const proseRange = bounded.cloneRange();
        proseRange.setStart(firstTrimmed.startContainer, firstTrimmed.startOffset);
        proseRange.setEnd(lastTrimmed.endContainer, lastTrimmed.endOffset);
        return new ProseSelection(proseRange, first, rest);
    }
    const trimmedDetail = trimSelectableRange(root, bounded, { kind: 'detail', root, turn });
    if (trimmedDetail === null)
        return null;
    const detailText = normalizeDetailText(selection.toString());
    if (detailText === null)
        return null;
    const detailAnchor = elementOf(trimmedDetail.commonAncestorContainer);
    /* v8 ignore if -- Trimmed endpoints inside `root` always have an Element common ancestor. */
    if (detailAnchor === null)
        return null;
    return {
        mode: 'detail',
        source: detailAnchor,
        sources: [detailAnchor],
        range: trimmedDetail,
        detailText,
    };
}
function sliceMarkdown(source, range, slice, readMarkdown) {
    // Trimming away unselectable content can change either endpoint of a participating source.
    if (slice !== undefined && slice.range.startContainer === range.startContainer && slice.range.startOffset === range.startOffset
        && slice.range.endContainer === range.endContainer && slice.range.endOffset === range.endOffset) {
        return slice.markdown;
    }
    return readMarkdown(source, range);
}
/**
 * Serialize selected DOM content: restored GFM + TeX Markdown for User bubbles and Assistant prose,
 * or layout-preserving `selection.toString()` plain text for pure detail-block selections.
 * @param selection - validated selection descriptor obtained through readTextSelection.
 * @param readMarkdown - renderer for the current area.
 * @returns serialized text; empty or excluded selections return null.
 */
export function selectedText(selection, readMarkdown) {
    if (selection.mode === 'detail') {
        return selection.detailText ?? null;
    }
    const sources = selectionSources(selection);
    const slices = selection instanceof ProseSelection ? selection.takeSlices() : undefined;
    if (sources.length === 1) {
        return sliceMarkdown(selection.source, selection.range, slices?.[0], readMarkdown);
    }
    const parts = [];
    for (const [index, source] of sources.entries()) {
        const markdown = sliceMarkdown(source, sliceRangeToSource(selection.range, source), slices?.[index], readMarkdown);
        if (markdown !== null)
            parts.push(markdown);
    }
    return parts.length === 0 ? null : parts.join('\n\n');
}
