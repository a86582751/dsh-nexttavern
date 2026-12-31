// Generated from runtime/alpha3/src/core/roleplay-source-media.ts; edit the TypeScript source.
const object = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const pointer = (value) => value.replace(/~/g, '~0').replace(/\//g, '~1');
const assetAddresses = ['uri', 'url', 'src', 'path', 'data', 'uris', 'urls', 'sources'];
export function visitCardMedia(data, visitor) {
    const { kind, text, script } = visitor;
    const mediaTypes = kind === 'image' ? ['image', 'icon', 'background', 'portrait'] : ['audio', 'music', 'bgm'];
    const prefix = kind + '/';
    const assets = (value, position, name, hint, declared = false) => {
        if (typeof value === 'string') {
            visitor.asset(value, position, name, declared, hint);
            return;
        }
        if (Array.isArray(value)) {
            value.forEach((item, index) => assets(item, position + '/' + index, name, hint, declared));
            return;
        }
        if (!object(value) || kind === 'image' && value.purpose === 'card-cover')
            return;
        const mime = typeof value.type === 'string' && value.type.startsWith(prefix) ? value.type
            : typeof value.mime === 'string' && value.mime.startsWith(prefix) ? value.mime : undefined;
        const extension = typeof value.ext === 'string' ? visitor.extensions[value.ext.toLowerCase()] : undefined;
        const localName = typeof value.name === 'string' ? value.name : name;
        const localHint = mime ?? extension ?? hint;
        const localMedia = declared || !!localHint || mediaTypes.includes(String(value.type));
        for (const [key, item] of Object.entries(value)) {
            if (['name', 'type', 'ext', 'mime'].includes(key))
                continue;
            const address = assetAddresses.includes(key);
            assets(item, position + '/' + pointer(key), localName, address ? localHint : undefined, address && localMedia);
        }
    };
    assets(data.assets, '/data/assets');
    for (const field of ['cards', 'worldbook'])
        data[field].forEach((row, index) => text(row.content, '/data/' + field + '/' + index + '/content'));
    for (const [key, entry] of Object.entries(data.character_book?.entries ?? {})) {
        if (object(entry) && typeof entry.content === 'string')
            text(entry.content, '/data/character_book/entries/' + pointer(key) + '/content');
    }
    if (data.opening) {
        text(data.opening.text, '/data/opening/text');
        if (Array.isArray(data.opening.catalog))
            data.opening.catalog.forEach((value, index) => {
                if (object(value) && typeof value.rawText === 'string')
                    text(value.rawText, '/data/opening/catalog/' + index + '/rawText');
            });
    }
    for (const [key, value] of Object.entries(data.rules))
        if (typeof value === 'string')
            text(value, '/data/rules/' + pointer(key));
    if (data.status)
        text(data.status.text, '/data/status/text');
    const beauty = data.rules.beauty;
    if (typeof beauty?.css === 'string')
        visitor.css?.(beauty.css, '/data/rules/beauty/css');
    if (typeof beauty?.js === 'string')
        script(beauty.js, '/data/rules/beauty/js');
    const helper = object(data.extensions) && data.extensions.tavern_helper;
    const scripts = (values, position) => values.forEach((value, index) => {
        if (!object(value))
            return;
        const at = position + '/' + index;
        if (value.type === 'folder' && Array.isArray(value.scripts)) {
            scripts(value.scripts, at + '/scripts');
            return;
        }
        const content = value.content ?? value.code;
        if (typeof content === 'string')
            script(content, at + (typeof value.content === 'string' ? '/content' : '/code'));
        if (object(value.data) && typeof value.data.html === 'string')
            text(value.data.html, at + '/data/html');
    });
    if (object(helper) && Array.isArray(helper.scripts))
        scripts(helper.scripts, '/data/extensions/tavern_helper/scripts');
}
function hexDigit(code) {
    if (code >= 48 && code <= 57)
        return code - 48;
    if (code >= 65 && code <= 70)
        return code - 55;
    if (code >= 97 && code <= 102)
        return code - 87;
    return -1;
}
/** A data URI carries bytes, including %FF and %00. Compact escapes in the
 * original UTF-8 buffer, leaving literal '+' and incomplete escapes intact. */
export function decodeEmbeddedMedia(parameters, payload) {
    if (/;base64(?:;|$)/i.test(parameters))
        return Buffer.from(payload, 'base64');
    const bytes = Buffer.from(payload, 'utf8');
    let read = bytes.indexOf(37);
    if (read < 0)
        return bytes;
    let write = read;
    while (read < bytes.length) {
        if (bytes[read] === 37 && read + 2 < bytes.length) {
            const high = hexDigit(bytes[read + 1]), low = hexDigit(bytes[read + 2]);
            if (high >= 0 && low >= 0) {
                bytes[write++] = (high << 4) | low;
                read += 3;
                continue;
            }
        }
        bytes[write++] = bytes[read++];
    }
    return bytes.subarray(0, write);
}
