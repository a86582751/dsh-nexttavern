// Generated from runtime/alpha3/compat/anydoc/src/document-reader.ts; edit the TypeScript source.
import { dshNormalizeMarkdown } from './normalize-markdown.js';
const MAX_INPUT_BYTES = 64 * 1024 * 1024;
const MAX_CACHE_CHARACTERS = 4 * 1024 * 1024;
const MAX_CACHE_ENTRIES = 8;
// The package loads its native binding on import. Keep text reads and preset
// activation independent of it, and preserve the converter's own error codes.
async function loadParser() {
    try {
        return await import('@firecrawl/anydoc');
    }
    catch (cause) {
        throw new Error(`无法加载 AnyDoc 本地解析器（${process.platform}/${process.arch}）。`
            + '请在受支持的平台上安装匹配的原生依赖并重启，或将文档另存为 UTF-8 TXT 或 Markdown 文件。', { cause });
    }
}
async function convertedMarkdown(bytes, format, convert, extension = '') {
    let resolved = format;
    if (!convert || resolved === undefined) {
        const parser = await loadParser();
        convert ??= parser.toMarkdownBytes;
        resolved ??= parser.formatFromExtension(extension);
    }
    return dshNormalizeMarkdown(await convert(bytes, resolved));
}
/** Extract the complete DOCX without a preview or the tool's paging limit. */
export function docxBytesToMarkdown(bytes, convert) {
    // Only the upload path retains an original for download. The file reader
    // already owns the single-use bytes returned by its filesystem provider.
    return convertedMarkdown(Buffer.from(bytes), 'docx', convert);
}
/** One preset's bounded cache, separated again by actual filesystem provider. */
export function createDocumentReader(convert) {
    let caches = new WeakMap();
    async function read(fs, filePath, format, cwd, signal) {
        signal.throwIfAborted();
        const target = await fs.resolve(filePath, { cwd, signal });
        const info = await fs.stat(target, signal);
        if (!info || info.type !== 'file')
            throw Error('文件不存在或不是普通文件');
        if (info.size !== undefined && info.size > MAX_INPUT_BYTES)
            throw Error('文件超过 64 MiB 读取上限');
        // Cordis contextual proxies vary across calls. Cache by provider identity,
        // without treating its opaque target/version keys as filesystem paths.
        const identity = Reflect.get(fs, Symbol.for('cordis.original')) ?? fs;
        let cache = caches.get(identity);
        if (!cache) {
            cache = new Map();
            caches.set(identity, cache);
        }
        const cached = cache.get(target.targetKey);
        if (cached?.version === info.version && cached.format === format) {
            cache.delete(target.targetKey);
            cache.set(target.targetKey, cached);
            return { target, version: info.version, markdown: cached.markdown };
        }
        const extension = /\.([^./\\]+)$/.exec(filePath)?.[1]?.toLowerCase();
        const textOnly = ['txt', 'md', 'markdown'].includes(format ?? extension ?? '');
        const bytes = await fs.readBytes(target, signal, MAX_INPUT_BYTES);
        const markdown = textOnly
            ? new TextDecoder('utf-8', { fatal: true }).decode(bytes)
            : await convertedMarkdown(bytes, format, convert, extension);
        signal.throwIfAborted();
        if (!markdown.trim())
            throw Error('文档没有可读取的文本');
        // Do not cache a mixture of versions if the source changed during conversion.
        const after = await fs.stat(target, signal);
        if (after?.version !== info.version)
            throw Error('读取期间文件发生变化，请重试');
        cache.delete(target.targetKey);
        if (markdown.length <= MAX_CACHE_CHARACTERS) {
            cache.set(target.targetKey, { version: info.version, format, markdown });
            const characters = () => [...cache.values()].reduce((sum, entry) => sum + entry.markdown.length, 0);
            while (cache.size > MAX_CACHE_ENTRIES || characters() > MAX_CACHE_CHARACTERS) {
                cache.delete(cache.keys().next().value);
            }
        }
        return { target, version: info.version, markdown };
    }
    return { read, dispose() { caches = new WeakMap(); } };
}
/** Character windows include an explicit next cursor, never a misleading preview. */
export function documentPage(markdown, offset = 0, limit = 16000) {
    if (!Number.isSafeInteger(offset) || offset < 0)
        throw Error('offset 必须是非负整数');
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 32000)
        throw Error('limit 必须是 1–32000 的整数');
    if (offset > markdown.length)
        throw Error('offset 超过文档字符总数');
    let end = Math.min(offset + limit, markdown.length);
    // Returned cursors must not cut a UTF-16 surrogate pair in two.
    if (end < markdown.length && /[\uD800-\uDBFF]/.test(markdown.charAt(end - 1)))
        end--;
    if (end === offset && offset < markdown.length)
        end = Math.min(offset + 2, markdown.length);
    return { offset, endOffset: end, totalCharacters: markdown.length,
        nextOffset: end < markdown.length ? end : null, content: markdown.slice(offset, end) };
}
