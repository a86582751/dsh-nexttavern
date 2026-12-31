// Generated from runtime/alpha3/src/core/tavern-display-html.ts; edit the TypeScript source.
const activeTags = new Set(['SCRIPT', 'IFRAME', 'OBJECT', 'EMBED', 'APPLET', 'META', 'BASE', 'LINK']);
// Source projection and the browser sanitizer must agree on which ordinary
// message elements survive in the Reader. Interactive pages keep their own DOM.
export const READER_ALLOWED_TAGS = new Set([
    'A', 'ARTICLE', 'ASIDE', 'B', 'BLOCKQUOTE', 'BR', 'BUTTON', 'CAPTION', 'CITE', 'CODE',
    'DD', 'DETAILS', 'DIV', 'DL', 'DT', 'EM', 'FIGCAPTION', 'FIGURE', 'FOOTER', 'H1',
    'H2', 'H3', 'H4', 'H5', 'H6', 'HEADER', 'HR', 'I', 'KBD', 'LI',
    'MAIN', 'MARK', 'OL', 'NAV', 'P', 'PRE', 'Q', 'RP', 'RT', 'RUBY',
    'S', 'SAMP', 'SECTION', 'SMALL', 'SPAN', 'STRONG', 'SUB', 'SUMMARY', 'SUP', 'TABLE',
    'TBODY', 'TD', 'TFOOT', 'TH', 'THEAD', 'TIME', 'TR', 'U', 'UL', 'VAR',
    'WBR',
]);
export const READER_SAFE_ATTRIBUTES = new Set([
    'class', 'colspan', 'dir', 'id', 'lang', 'open', 'role', 'rowspan', 'style', 'title',
]);
export function displayAttributeAllowed(name, attributes) {
    return attributes.has(name) || name.startsWith('aria-') || name.startsWith('data-');
}
const READER_BLOCKED_STYLE_PROPERTIES = new Set([
    'behavior', 'bottom', 'clip', 'clip-path', 'content', 'cursor', 'inset', 'inset-block', 'inset-inline',
    'left', 'mask', 'mask-image', '-moz-binding', 'pointer-events', 'right', 'src', 'top', 'z-index',
]);
export function readerStyleAllowed(name, value) {
    return !READER_BLOCKED_STYLE_PROPERTIES.has(name)
        && (name !== 'position' || /^(?:static|relative)$/i.test(value.trim()))
        && !/(?:url|image-set|expression|javascript|vbscript|@import)\(/i.test(value.replace(/\s+/g, ''));
}
/** The attribute entry and innerHTML entry use the same active-content rule.
 * A native DOM callback is installed by the listener owner, never an on* string. */
export function cleanDisplayAttribute(element, name, value, policy) {
    name = name.toLowerCase();
    const allowed = displayAttributeAllowed(name, policy.safeAttributes);
    if (!allowed || name.startsWith('on') || name === 'srcdoc')
        return null;
    if (name === 'href' || name === 'src' || name === 'xlink:href' || name === 'action' || name === 'formaction') {
        return policy.urlAttribute?.(element, name, value) ?? null;
    }
    if (name === 'style')
        return policy.styleAttribute(value) || null;
    return value;
}
export function sanitizeDisplayTree(root, policy) {
    for (const element of Array.from(root.querySelectorAll('*'))) {
        if (!element.parentNode)
            continue;
        const tag = policy.tagCase === 'upper' ? element.tagName.toUpperCase() : element.tagName;
        if (tag === 'STYLE' && policy.styleText) {
            const clean = policy.styleText(element.textContent ?? '');
            if (clean === null) {
                element.remove();
                continue;
            }
            if (element.textContent !== clean)
                element.textContent = clean;
            for (const attribute of Array.from(element.attributes))
                element.removeAttribute(attribute.name);
            continue;
        }
        if (policy.rejectActiveTags && activeTags.has(element.tagName.toUpperCase()) || policy.dropTags.has(tag)) {
            element.remove();
            continue;
        }
        if (!policy.allowedTags.has(tag)) {
            const parent = element.parentNode;
            while (element.firstChild)
                parent.insertBefore(element.firstChild, element);
            element.remove();
            continue;
        }
        for (const attribute of Array.from(element.attributes)) {
            const clean = cleanDisplayAttribute(element, attribute.name, attribute.value, policy);
            if (clean === null)
                element.removeAttribute(attribute.name);
            else if (clean !== attribute.value)
                element.setAttribute(attribute.name, clean);
        }
        // Display owners choose whether a real form submit is part of their API.
        if (tag === 'BUTTON' && !policy.safeAttributes.has('type'))
            element.setAttribute('type', 'button');
    }
}
