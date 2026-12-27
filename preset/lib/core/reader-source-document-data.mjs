// Generated from runtime/alpha3/src/core/reader-source-document-data.mts; edit the TypeScript source.
/** Source/DATA slots only. No CSS analysis, JS capability gate or page compiler. */
import { Parser, defaultTreeAdapter as base, parseFragment, serialize } from 'parse5';
import { readSourceCssComments, fitsReaderStyle } from './roleplay-reader-style-parser.mjs';
import { READER_ALLOWED_TAGS, READER_SAFE_ATTRIBUTES, displayAttributeAllowed } from './tavern-display-html.js';
import ts from 'dsh-nexttavern-typescript-runtime';
import { sha256 } from './roleplay-data.js';
const htmlNamespace = 'http://www.w3.org/1999/xhtml', svgNamespace = 'http://www.w3.org/2000/svg', xlinkNamespace = 'http://www.w3.org/1999/xlink';
const classicMimes = new Set(['text/javascript', 'application/javascript', 'text/ecmascript', 'application/ecmascript',
    'application/x-javascript', 'application/x-ecmascript', 'text/javascript1.0', 'text/javascript1.1',
    'text/javascript1.2', 'text/javascript1.3', 'text/javascript1.4', 'text/javascript1.5', 'text/jscript', 'text/livescript',
    'text/x-javascript', 'text/x-ecmascript']);
function scriptMode(node) {
    const type = node.attrs.find(value => value.name === 'type')?.value.trim().toLowerCase();
    if (type === 'module')
        return 'module';
    if (type === 'application/json' && node.namespaceURI === htmlNamespace)
        return 'json';
    if (type)
        return classicMimes.has(type) ? 'classic' : 'data';
    const language = node.attrs.find(value => value.name === 'language')?.value.trim().toLowerCase();
    return !language || classicMimes.has('text/' + language) ? 'classic' : 'data';
}
function parseSourceData(html, captureFences = false) {
    const elements = [], texts = [];
    // Creation order, rather than repaired DOM order, is the existing script ordinal.
    const adapter = { ...base,
        createElement(tag, namespace, attrs) { const node = base.createElement(tag, namespace, attrs); elements.push(node); return node; },
        insertText(parent, value) {
            const previous = parent.childNodes.at(-1);
            if (previous && base.isTextNode(previous))
                previous.value += value;
            else {
                const node = base.createTextNode(value);
                texts.push(node);
                base.appendChild(parent, node);
            }
        },
        insertTextBefore(parent, value, reference) {
            const previous = parent.childNodes[parent.childNodes.indexOf(reference) - 1];
            if (previous && base.isTextNode(previous))
                previous.value += value;
            else {
                const node = base.createTextNode(value);
                texts.push(node);
                base.insertBefore(parent, node, reference);
            }
        },
    };
    const parser = new Parser({ treeAdapter: adapter, sourceCodeLocationInfo: true, scriptingEnabled: true });
    parser.tokenizer.write(html, true);
    const scripts = [], activeText = new Set(), rawText = [];
    for (const node of elements) {
        if (node.tagName !== 'script' && node.tagName !== 'style')
            continue;
        const children = node.childNodes.filter(base.isTextNode);
        for (const child of children)
            activeText.add(child);
        const span = node.sourceCodeLocation;
        const bodySpan = { start: span.startTag?.endOffset ?? span.startOffset, end: span.endTag?.startOffset ?? span.endOffset };
        rawText.push(bodySpan);
        if (node.tagName === 'script') {
            scripts.push({ inlineOrdinal: scripts.length, mode: scriptMode(node), javascript: children.map(child => child.value).join(''),
                bodySpan });
        }
    }
    const hasSourceMarkup = elements.some(node => node.sourceCodeLocation != null)
        || parser.document.childNodes.some(base.isDocumentTypeNode);
    const ordinaryTexts = texts.filter(node => !activeText.has(node));
    const fenceText = captureFences ? ordinaryTexts.filter(node => {
        let parent = node.parentNode;
        while (parent && base.isElementNode(parent)) {
            if (parent.tagName !== 'html' && parent.tagName !== 'body')
                return false;
            parent = parent.parentNode;
        }
        return parent === parser.document && node.sourceCodeLocation != null;
    }).map(node => ({ start: node.sourceCodeLocation.startOffset, end: node.sourceCodeLocation.endOffset })) : [];
    return { document: parser.document, scripts, elements, texts: ordinaryTexts, hasSourceMarkup, fenceText, rawText,
        markupOffsets: captureFences ? elements.flatMap(node => node.sourceCodeLocation ? [node.sourceCodeLocation.startOffset] : []) : [] };
}
// Only Source elements the prose renderer can actually display may share the
// message. Explicit documents, isolated controls, stylesheets and resources
// keep their original document owner, including scriptless media.
function isReaderProse(parsed) {
    if (parsed.document.childNodes.some(base.isDocumentTypeNode))
        return false;
    for (const element of parsed.elements) {
        const location = element.sourceCodeLocation;
        if (!location)
            continue; // parse5's implicit html/head/body, not authored roots
        const tag = element.tagName;
        if (element.namespaceURI !== htmlNamespace || !READER_ALLOWED_TAGS.has(tag.toUpperCase()))
            return false;
        if (tag === 'button' || tag === 'a' || tag === 'details' || tag === 'summary' || tag === 'pre')
            return false;
        // An unclosed wrapper must not absorb the rest of the message.
        if (!location.endTag && tag !== 'br' && tag !== 'hr' && tag !== 'wbr')
            return false;
        for (const { name, value } of element.attrs) {
            if (!displayAttributeAllowed(name, READER_SAFE_ATTRIBUTES))
                return false;
            // Dynamic selectors and CSS retain the document's own style scope.
            // DATA in labels and data-* fields remains visible to author scripts.
            if (value.includes('\ufffc') && (name === 'style' || name === 'class' || name === 'id' || name === 'role'))
                return false;
            if (name === 'style' && !fitsReaderStyle(value))
                return false;
        }
    }
    return true;
}
/** Some authored regex replacements transport a whole HTML page as encoded
 * code. Only the Source carrier owns that page; ordinary code examples and
 * pre elements inside an existing document retain their literal semantics. */
function sourceCodeDocument(parsed) {
    const explicitRoot = (value) => value.document.childNodes.some(base.isDocumentTypeNode)
        || value.elements.some(node => node.tagName === 'html' && node.sourceCodeLocation != null);
    if (explicitRoot(parsed))
        return;
    const children = (node) => node.childNodes.filter(child => !base.isTextNode(child) || child.value.trim() !== '');
    const body = parsed.elements.find(node => node.tagName === 'body'), outer = body && children(body);
    if (outer?.length !== 1 || !base.isElementNode(outer[0]) || outer[0].tagName !== 'pre')
        return;
    const content = children(outer[0]), code = content[0];
    if (content.length !== 1 || !code || !base.isElementNode(code) || code.tagName !== 'code'
        || !code.childNodes.every(base.isTextNode))
        return;
    const html = code.childNodes.map(node => node.value).join('');
    return explicitRoot(parseSourceData(html)) ? html : undefined;
}
/** Fence delimiters belong to Source text outside authored elements. Browser
 * script/style text and literal code examples keep their original characters. */
function htmlFenceLines(source, parsed) {
    const removed = [];
    if (!parsed.fenceText.length)
        return removed;
    let opening;
    for (const line of source.matchAll(/^[ ]{0,3}(`{3,}|~{3,})([^\r\n]*)(?:\r?\n|$)/gm)) {
        const start = line.index, end = start + line[0].length;
        if (!parsed.fenceText.some(span => start >= span.start && end <= span.end))
            continue;
        const info = line[2].trim();
        if (!opening) {
            if (line[1][0] === '`' && info.includes('`'))
                continue;
            opening = { delimiter: line[1], html: !info || info.toLowerCase() === 'html', start, end };
        }
        else if (!info && line[1][0] === opening.delimiter[0] && line[1].length >= opening.delimiter.length) {
            if (opening.html && parsed.markupOffsets.some(offset => offset >= opening.end && offset < start))
                removed.push({ start: opening.start, end: opening.end }, { start, end });
            opening = undefined;
        }
    }
    return removed;
}
function removeFenceLines(html, lines) {
    for (const line of [...lines].reverse())
        html = html.slice(0, line.start) + html.slice(line.end);
    return html;
}
function macroStringExpression(node) {
    const parent = node.parent;
    if ('name' in parent && parent.name === node || 'moduleSpecifier' in parent && parent.moduleSpecifier === node
        || ts.isTaggedTemplateExpression(parent) || ts.isExternalModuleReference(parent) || ts.isImportAttribute(parent))
        return false;
    if (ts.isExpressionStatement(parent)) {
        const block = parent.parent;
        if (ts.isSourceFile(block) || ts.isBlock(block) || ts.isModuleBlock(block)) {
            for (const statement of block.statements) {
                if (statement === parent)
                    return false;
                if (!ts.isExpressionStatement(statement) || !ts.isStringLiteral(statement.expression))
                    break;
            }
        }
    }
    return true;
}
function sourceCommentRanges(file) {
    const ranges = new Map();
    const visit = (node) => {
        for (const range of ts.getLeadingCommentRanges(file.text, node.pos) ?? [])
            ranges.set(range.pos, range);
        for (const range of ts.getTrailingCommentRanges(file.text, node.end) ?? [])
            ranges.set(range.pos, range);
        ts.forEachChild(node, visit);
    };
    visit(file);
    return ranges.values();
}
const escapeScriptData = (text) => text.replaceAll('<', '\\u003c');
const escape = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const proseContainers = new Set(['article', 'aside', 'blockquote', 'body', 'div', 'main', 'section']);
const proseElements = new Set(['p', 'br', 'b', 'em', 'i', 's', 'small', 'strong', 'sub', 'sup', 'u']);
const literalContainers = new Set(['code', 'pre', 'listing', 'plaintext', 'xmp']);
function acceptsProse(node, document) {
    let parent = node.parentNode;
    if (!parent || !base.isElementNode(parent) || parent.namespaceURI !== htmlNamespace || !proseContainers.has(parent.tagName))
        return false;
    while (parent && base.isElementNode(parent)) {
        if (literalContainers.has(parent.tagName))
            return false;
        parent = parent.parentNode;
    }
    return parent === document;
}
// Paragraph formatting is display DATA. Only attribute-free paragraphs and
// inline text formatting can supply elements to a prose slot.
function capturedProse(text) {
    if (!/<p[\t\n\f\r ]*>/i.test(text))
        return;
    const fragment = parseFragment(text, { sourceCodeLocationInfo: true }), pending = [...fragment.childNodes];
    const tags = [];
    if (!pending.some(node => base.isElementNode(node) && node.tagName === 'p'))
        return;
    while (pending.length) {
        const node = pending.pop();
        if (base.isTextNode(node))
            continue;
        if (!base.isElementNode(node) || node.namespaceURI !== htmlNamespace || node.attrs.length || !proseElements.has(node.tagName))
            return;
        const { startTag, endTag } = node.sourceCodeLocation ?? {};
        if (!startTag || text[startTag.startOffset + 1] === '/')
            return;
        tags.push(startTag);
        if (endTag)
            tags.push(endTag);
        for (const child of node.childNodes)
            pending.push(child);
    }
    // HTML recovery may discard unmatched tags. Preserve those as literal DATA
    // instead of silently dropping them during serialization.
    const unparsedTag = /<[!/?a-z]/i;
    let cursor = 0;
    for (const tag of tags.sort((a, b) => a.startOffset - b.startOffset)) {
        if (unparsedTag.test(text.slice(cursor, tag.startOffset)))
            return;
        cursor = tag.endOffset;
    }
    if (unparsedTag.test(text.slice(cursor)))
        return;
    return serialize(fragment);
}
const escapeAttributeData = (text) => text.replace(/[&"'`=<>\s]/g, character => '&#' + character.codePointAt(0) + ';');
function scriptDependencyAttribute(element, attribute) {
    if (element.tagName !== 'script')
        return false;
    if (element.namespaceURI === htmlNamespace)
        return !attribute.namespace && attribute.name === 'src';
    return element.namespaceURI === svgNamespace && attribute.name === 'href'
        && (!attribute.namespace || attribute.namespace === xlinkNamespace);
}
function executableAttributeData(element, attribute, value) {
    const { name, namespace } = attribute, tag = element.tagName, html = element.namespaceURI === htmlNamespace;
    if (scriptDependencyAttribute(element, attribute) || html && tag === 'iframe' && !namespace && name === 'srcdoc')
        return true;
    const navigation = html && !namespace && (name === 'href' && (tag === 'a' || tag === 'area')
        || name === 'src' && (tag === 'iframe' || tag === 'frame') || name === 'action' && tag === 'form'
        || name === 'formaction' && (tag === 'button' || tag === 'input'))
        || element.namespaceURI === svgNamespace && tag === 'a' && name === 'href' && (!namespace || namespace === xlinkNamespace);
    if (!navigation)
        return false;
    try {
        return new URL(value, 'https://reader.invalid/').protocol === 'javascript:';
    }
    catch {
        return false;
    }
}
function connectedSourceElements(document) {
    const elements = [], pending = [...document.childNodes].reverse();
    while (pending.length) {
        const node = pending.pop();
        if (!base.isElementNode(node))
            continue;
        elements.push(node);
        // Template content has a separate fragment, outside this connected tree.
        for (let index = node.childNodes.length - 1; index >= 0; index--)
            pending.push(node.childNodes[index]);
    }
    return elements;
}
function programUrlDependsOnBase(value) {
    if (!value.trim())
        return false;
    try {
        new URL(value);
        return false;
    }
    catch {
        return true;
    }
}
// The marked DOM contains only literal Source and numbered DATA slots.
// Alternating different macros in an identical slot does not change its layout.
const sourceText = (part) => part.kind === 'literal' ? part.text : '';
function markSource(parts) {
    // Keep the Source layout only. No captured text or expanded macro value
    // survives in the layout, even when a row later fails admission.
    const slots = parts.map(part => ({ kind: part.kind, text: sourceText(part) }));
    const prefix = '\ue000reader-' + sha256(slots.map(slot => slot.text).join('')) + '-';
    const markedParts = slots.map((slot, index) => slot.kind === 'literal' ? slot.text : prefix + index + '\ue001');
    const marked = markedParts.join(''), span = readerSourceHtmlSpan(marked), body = marked.slice(span.start, span.end);
    const parsed = parseSourceData(body, /^[ ]{0,3}(?:`{3,}|~{3,})(?:html)?[ \t]*\r?$/im.test(body));
    return { slots, prefix, markedParts, span, body, parsed, transported: sourceCodeDocument(parsed) };
}
function matchesSource(layout, parts) {
    return layout.slots.length === parts.length && layout.slots.every((slot, index) => {
        const part = parts[index];
        return slot.kind === part.kind && slot.text === sourceText(part);
    });
}
/** One replacement in one compile. The last marked DOM is read-only and
 * never reaches the longer-lived Source inventory or a browser program. */
export function createReaderSourceCaptureV1(original) {
    const slot = {};
    return (parts) => captureReaderSourceDocumentV1(parts, original, slot);
}
/** Repeated formatting across a visible batch has one DATA layout per
 * template. Discard these marked DOMs with the display, never the registry. */
export function createReaderProseCaptureV1() {
    const layouts = new Map();
    return (source, parts) => {
        if (!source.narrative)
            return;
        let layout = layouts.get(source);
        if (!layout) {
            layout = {};
            layouts.set(source, layout);
        }
        try {
            // The regular Reader recognizes named escaped tags and backslash
            // escapes. Numeric entities keep already captured HTML DATA literal.
            const { html } = captureReaderSourceDocumentV1(parts, source, layout);
            return html.replace(/&lt;/gi, '&#60;').replaceAll('\\', '&#92;');
        }
        catch (error) {
            // The document compiler owns diagnostics for an unsupported DATA slot.
            if (!(error instanceof Error) || !error.message.startsWith('READER_REGEX_DOCUMENT_'))
                throw error;
        }
    };
}
function captureReaderSourceDocumentV1(parts, original, slot) {
    const scriptData = new Map();
    if (parts.every(part => part.kind === 'literal')) {
        const html = parts.map(part => part.text).join('');
        if (original?.template === html)
            return original.document;
        if (/^[ ]{0,3}(?:`{3,}|~{3,})(?:html)?[ \t]*\r?$/im.test(html))
            return captureReaderSourceTemplateV1(html).document;
        return { html, displaySpan: readerSourceHtmlSpan(html), scriptData, scripts: [] };
    }
    const layout = slot.last && matchesSource(slot.last, parts) ? slot.last : markSource(parts);
    slot.last = layout;
    const { prefix, markedParts, span, body, parsed, transported } = layout, pattern = new RegExp(prefix + '(\\d+)\ue001', 'g');
    if (transported !== undefined) {
        // Reuse the existing DATA markers through the transport decode. The
        // ordinary Source parser then decides their text/attribute/JS contexts.
        const decoded = [];
        let cursor = 0;
        for (const match of transported.matchAll(pattern)) {
            if (match.index > cursor)
                decoded.push({ kind: 'literal', text: transported.slice(cursor, match.index) });
            decoded.push(parts[Number(match[1])]);
            cursor = match.index + match[0].length;
        }
        if (cursor < transported.length)
            decoded.push({ kind: 'literal', text: transported.slice(cursor) });
        // Keep the decoded layout with its outer Source only. Every row still
        // supplies fresh captures and is checked in its actual inner context.
        return captureReaderSourceDocumentV1(decoded, undefined, layout.decoded ??= {});
    }
    if (!parsed.hasSourceMarkup)
        throw Error('READER_REGEX_DOCUMENT_SOURCE_SPAN_UNAVAILABLE');
    const attributeData = [], attributeChecks = new Set();
    let baseData, baseProgramData;
    const occurrences = parts.map(() => 0), textParts = new Set(), attributeParts = new Set(), styleTrivia = new Set(), emptyUnquotedParts = new Set(), proseParts = new Set();
    for (const node of parsed.texts)
        for (const match of node.value.matchAll(pattern)) {
            const index = Number(match[1]);
            occurrences[index] = occurrences[index] + 1;
            textParts.add(index);
            if (parts[index].kind === 'capture' && node.value.trim() === match[0] && acceptsProse(node, parsed.document))
                proseParts.add(index);
        }
    for (const element of parsed.elements)
        for (const attribute of element.attrs) {
            if (!attribute.value.includes(prefix))
                continue;
            const matches = [...attribute.value.matchAll(pattern)], value = attribute.value.replace(pattern, (_marker, index) => parts[Number(index)].text), executable = executableAttributeData(element, attribute, value);
            if (element.namespaceURI === htmlNamespace && element.tagName === 'base' && !attribute.namespace && attribute.name === 'href')
                (baseData ??= []).push({ element, partIndex: Number(matches[0][1]) });
            for (const match of matches) {
                const index = Number(match[1]), part = parts[index];
                // HTML attribute encoding preserves the DOM value. Script dependencies
                // and directly interpreted browser programs retain Source ownership.
                if (executable)
                    throw Error(part.kind === 'macro'
                        ? 'READER_REGEX_DOCUMENT_MACRO_CONTEXT_UNSUPPORTED' : 'READER_REGEX_DOCUMENT_CAPTURE_CONTEXT_UNSUPPORTED');
                if (!attribute.namespace && attribute.name.startsWith('on')) {
                    const key = element.namespaceURI + '|' + element.tagName + '|' + attribute.name + '|' + part.kind;
                    if (!attributeChecks.has(key)) {
                        attributeChecks.add(key);
                        attributeData.push({ namespaceURI: element.namespaceURI, tagName: element.tagName, name: attribute.name,
                            failureCode: part.kind === 'macro' ? 'READER_REGEX_DOCUMENT_MACRO_CONTEXT_UNSUPPORTED'
                                : 'READER_REGEX_DOCUMENT_CAPTURE_CONTEXT_UNSUPPORTED' });
                    }
                }
                // Formatting reconstruction can copy one authored attribute into several
                // DOM elements. Its unique Source marker still denotes one DATA slot.
                if (!attributeParts.has(index))
                    occurrences[index] = occurrences[index] + 1;
                attributeParts.add(index);
            }
            if (value === '') {
                // Locations retain tokenizer names before parse5 adjusts SVG casing.
                const name = (attribute.prefix ? attribute.prefix + ':' : '') + attribute.name, location = element.sourceCodeLocation?.attrs?.[name.toLowerCase()], authored = location ? body.slice(location.startOffset, location.endOffset) : undefined, quote = authored?.slice(authored.indexOf('=') + 1).trimStart()[0];
                // An empty unquoted token would consume the next Source attribute.
                if (authored && quote !== '"' && quote !== "'")
                    emptyUnquotedParts.add(Number(matches[0][1]));
            }
        }
    if (baseData) {
        const connected = connectedSourceElements(parsed.document), effectiveBase = connected.find(element => element.namespaceURI === htmlNamespace && element.tagName === 'base'
            && element.attrs.some(attribute => !attribute.namespace && attribute.name === 'href')), selected = baseData.find(row => row.element === effectiveBase);
        if (selected)
            for (const element of connected) {
                // Parser-prepared scripts preceding this base retain their earlier URL.
                if (element.tagName !== 'script' || element.sourceCodeLocation.startOffset < effectiveBase.sourceCodeLocation.startOffset)
                    continue;
                const mode = scriptMode(element);
                if (mode === 'data' || mode === 'json' || mode === 'classic' && element.namespaceURI === htmlNamespace
                    && element.attrs.some(attribute => !attribute.namespace && attribute.name === 'nomodule'))
                    continue;
                const dependency = element.attrs.find(attribute => scriptDependencyAttribute(element, attribute));
                if (dependency) {
                    if (programUrlDependsOnBase(dependency.value))
                        throw Error(parts[selected.partIndex].kind === 'macro'
                            ? 'READER_REGEX_DOCUMENT_MACRO_CONTEXT_UNSUPPORTED' : 'READER_REGEX_DOCUMENT_CAPTURE_CONTEXT_UNSUPPORTED');
                }
                else {
                    const location = element.sourceCodeLocation;
                    baseProgramData ??= { partIndex: selected.partIndex, bodyStarts: new Set() };
                    baseProgramData.bodyStarts.add(location.startTag?.endOffset ?? location.startOffset);
                }
            }
    }
    for (const script of parsed.scripts) {
        if (script.mode === 'json') {
            // A complete JSON payload belongs to the author element's text, never
            // the HTML tokenizer. Escape raw-text delimiters without reserializing it.
            const match = script.javascript.matchAll(pattern).next().value;
            if (match?.[0] === script.javascript.trim()) {
                const index = Number(match[1]);
                occurrences[index] = occurrences[index] + 1;
                scriptData.set(script.inlineOrdinal, [{ start: match.index, end: match.index + match[0].length,
                        text: escapeScriptData(parts[index].text) }]);
            }
            continue;
        }
        const hasData = script.mode !== 'data' && script.javascript.includes(prefix), basePartIndex = baseProgramData?.bodyStarts.has(script.bodySpan.start) ? baseProgramData.partIndex : undefined;
        if (!hasData && basePartIndex === undefined)
            continue;
        const file = ts.createSourceFile('reader-macro-slots.js', script.javascript, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
        const slots = [];
        const visit = (node) => {
            if (basePartIndex !== undefined) {
                let specifier;
                if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node))
                    specifier = node.moduleSpecifier;
                else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword)
                    specifier = node.arguments[0];
                while (specifier && ts.isParenthesizedExpression(specifier))
                    specifier = specifier.expression;
                // Explicit DATA consumption retains the macro-string execution path.
                if (specifier && ts.isStringLiteralLike(specifier) && !specifier.text.includes(prefix)
                    && (specifier.text.startsWith('/') || specifier.text.startsWith('./') || specifier.text.startsWith('../')))
                    throw Error(parts[basePartIndex].kind === 'macro'
                        ? 'READER_REGEX_DOCUMENT_MACRO_CONTEXT_UNSUPPORTED' : 'READER_REGEX_DOCUMENT_CAPTURE_CONTEXT_UNSUPPORTED');
            }
            if (hasData && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) && node.text.includes(prefix)) {
                const expression = macroStringExpression(node);
                const value = node.text.replace(pattern, (_marker, indexText) => {
                    const index = Number(indexText), part = parts[index];
                    if (!expression)
                        throw Error(part.kind === 'macro' ? 'READER_REGEX_DOCUMENT_MACRO_CONTEXT_UNSUPPORTED'
                            : 'READER_REGEX_DOCUMENT_CAPTURE_CONTEXT_UNSUPPORTED');
                    occurrences[index] = occurrences[index] + 1;
                    return part.text;
                });
                slots.push({ start: node.getStart(file), end: node.end, text: escapeScriptData(JSON.stringify(value)) });
            }
            else
                ts.forEachChild(node, visit);
        };
        visit(file);
        if (hasData && [...script.javascript.matchAll(pattern)].some(match => !occurrences[Number(match[1])])) {
            // Replacements inside lexical trivia are unused. Omitting their text
            // keeps multiline captures and delimiters from leaving the comment.
            for (const { pos, end } of sourceCommentRanges(file))
                for (const match of script.javascript.slice(pos, end).matchAll(pattern)) {
                    const index = Number(match[1]), start = pos + match.index;
                    occurrences[index] = occurrences[index] + 1;
                    slots.push({ start, end: start + match[0].length, text: '' });
                }
        }
        if (slots.length)
            scriptData.set(script.inlineOrdinal, slots);
    }
    for (const element of parsed.elements) {
        if (element.tagName !== 'style')
            continue;
        const css = element.childNodes.filter(base.isTextNode).map(node => node.value).join('');
        if (!css.includes(prefix))
            continue;
        // A description in a CSS comment has no runtime consumer. CSS tokenization
        // distinguishes it from comment-like text in strings and unquoted URLs.
        readSourceCssComments(css, comment => {
            for (const match of comment.matchAll(pattern)) {
                const index = Number(match[1]);
                occurrences[index] = occurrences[index] + 1;
                styleTrivia.add(index);
            }
        });
    }
    for (const [index, part] of parts.entries())
        if (part.kind !== 'literal' && occurrences[index] !== 1)
            throw Error(part.kind === 'macro' ? 'READER_REGEX_DOCUMENT_MACRO_CONTEXT_UNSUPPORTED'
                : 'READER_REGEX_DOCUMENT_CAPTURE_CONTEXT_UNSUPPORTED');
    const finalParts = parts.map((part, index) => {
        if (part.kind === 'literal')
            return part.text;
        if (styleTrivia.has(index))
            return '';
        if (textParts.has(index))
            return (proseParts.has(index) ? capturedProse(part.text) : undefined) ?? escape(part.text);
        if (emptyUnquotedParts.has(index))
            return '""';
        if (attributeParts.has(index))
            return escapeAttributeData(part.text);
        return markedParts[index];
    });
    // Text DATA changes raw HTML length. Translate the already parsed body spans;
    // JS string offsets stay in parse5's cooked (CRLF-normalized) script text.
    const translate = (offset) => {
        let previous = 0, delta = 0;
        for (let index = 0; index < parts.length; index++) {
            const end = previous + markedParts[index].length;
            if (offset < end)
                return offset + delta;
            delta += finalParts[index].length - markedParts[index].length;
            previous = end;
        }
        return offset + delta;
    };
    const removed = htmlFenceLines(body, parsed).map(line => ({
        start: translate(span.start + line.start), end: translate(span.start + line.end)
    }));
    const html = removeFenceLines(finalParts.join(''), removed), displaySpan = readerSourceHtmlSpan(html);
    const displayed = (offset) => {
        const raw = translate(offset);
        return raw - removed.reduce((length, line) => length + (line.end <= raw ? line.end - line.start : 0), 0) - displaySpan.start;
    };
    const scripts = parsed.scripts.map(script => ({ ...script, bodySpan: {
            start: displayed(span.start + script.bodySpan.start), end: displayed(span.start + script.bodySpan.end)
        } }));
    return { html, displaySpan, scriptData, scripts, ...attributeData.length ? { attributeData } : {} };
}
/** Bind actual pure producer outputs once. All pages from one phase share its
 * captured read facts through the enclosing program, avoiding repeated lore
 * dependencies in each document origin. */
export function bindReaderWorldbookDocumentsV1(source, projections) {
    const producers = [], documents = [];
    for (const { result, isEdit } of projections) {
        if (!result.fragments.length)
            continue;
        const { text: _programText, ...program } = result.program, { activations: _activations, injections: _injections, ordinaryWrites: _writes, ...output } = result.output, producerIndex = producers.length, target = result.target;
        producers.push({ engine: result.engine, program, output });
        for (const fragment of result.fragments)
            documents.push({ html: fragment.html, origin: {
                    schemaVersion: 1, encoding: 'reader-worldbook-document-origin-v1', kind: 'worldbook-render', source,
                    message: { seq: target.seq, messageId: target.messageId, messageVersionSha256: target.messageVersionSha256,
                        depth: target.depth, isEdit }, target, phase: result.phase, entry: fragment.entry,
                    executionResourceSha256: fragment.executionResourceSha256, disposition: fragment.disposition, producerIndex,
                    htmlSha256: fragment.renderedSha256, htmlUtf8Bytes: Buffer.byteLength(fragment.html, 'utf8'),
                    htmlUtf16Length: fragment.html.length
                } });
    }
    return { schemaVersion: 1, encoding: 'reader-worldbook-document-input-v1', source, producers, documents };
}
/** Authored replacements can reuse their compact Source facts for this
 * captured registry. Other layouts are scoped to just one display, so
 * generated variants cannot accumulate across messages or source edits. */
export class ReaderSourceTemplatesV1 {
    #originals = new Map();
    constructor(rules) {
        for (const rule of rules)
            this.#originals.set(rule.replacement, undefined);
    }
    forDisplay() {
        const projected = new Map();
        return (template) => {
            const index = this.#originals.has(template) ? this.#originals : projected;
            let fact = index.get(template);
            if (!fact) {
                fact = captureReaderSourceTemplateV1(template);
                index.set(template, fact);
            }
            return fact;
        };
    }
}
/** One Source parse owns both admission identity and its literal display.
 * Callers retain this fact alongside their existing replacement inventory. */
export function captureReaderSourceTemplateV1(template) {
    const span = readerSourceHtmlSpan(template), body = template.slice(span.start, span.end), parsed = parseSourceData(body, /^[ ]{0,3}(?:`{3,}|~{3,})(?:html)?[ \t]*\r?$/im.test(body)), transported = sourceCodeDocument(parsed), removed = htmlFenceLines(body, parsed).map(line => ({ start: span.start + line.start, end: span.start + line.end })), html = transported ?? removeFenceLines(template, removed);
    return { template, htmlSpan: parsed.hasSourceMarkup ? span : undefined,
        narrative: parsed.hasSourceMarkup && !removed.length && transported === undefined
            && !template.slice(0, span.start).trim() && isReaderProse(parsed),
        rawText: parsed.rawText.map(range => ({ start: span.start + range.start, end: span.start + range.end })),
        document: { html, displaySpan: readerSourceHtmlSpan(html), scriptData: new Map(), scripts: [] } };
}
function readerSourceHtmlSpan(template) {
    let start = template.length - template.trimStart().length, end = template.trimEnd().length;
    const outer = template.slice(start, end), fence = outer.match(/^(`{3,}|~{3,})(?:html)?[ \t]*\r?\n([\s\S]*?)\r?\n\1$/i);
    if (fence) {
        start += outer.indexOf('\n') + 1;
        end = start + fence[2].length;
        const body = template.slice(start, end);
        start += body.length - body.trimStart().length;
        end -= body.length - body.trimEnd().length;
    }
    return { start, end };
}
