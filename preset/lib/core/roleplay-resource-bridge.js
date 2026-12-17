// Generated from runtime/alpha3/src/core/roleplay-resource-bridge.ts; edit the TypeScript source.
import { realpathSync } from 'node:fs';
import { resolve, extname, basename } from 'node:path';
import { createTavernLibrary } from './tavern-library.js';
import { sha256, isPathWithin } from './roleplay-data.js';
import { libraryStableId, libraryArchiveName, libraryExportName as resourceName } from './tavern-library-input.js';
export const IMPORT_ARCHIVE_WARNING = '设定已保存，资源入库待重试';
// Cancelling the job stops its driver. It cannot undo the committed settings
// or the missing archive. The retry owner still checks the active pointer.
export function pendingArchiveImportId(job) {
    if (job.kind === 'card-import' && (job.status === 'failed' || job.status === 'cancelled') && !job.result?.resourceId)
        return job.result?.importId;
}
const originalMediaType = (extension) => extension === '.png' ? 'image/png' : extension === '.json' ? 'application/json'
    : extension === '.txt' ? 'text/plain' : extension === '.docx'
        ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' : 'text/markdown';
const originalDownloadIdentity = (resource, filename) => filename
    ? { ...resource, originalFilename: filename, originalContentType: originalMediaType(extname(filename).toLowerCase()) } : resource;
/** File imports use their workspace basename; library inputs use the archive's
 * name, because their physical object path is a storage identity, not a name. */
export function importedSourceName(session, sourceFile, rawSha256, library) {
    const workspace = realpathSync(session.header.cwd), sourcePath = resolve(workspace, sourceFile);
    if (!isPathWithin(resolve(workspace, 'tavern-library', 'objects'), sourcePath))
        return basename(sourcePath);
    const describe = library.describe ?? library.metadata;
    if (!describe)
        throw new Error('原件资源名称读取尚未就绪');
    const resource = describe(libraryStableId(sha256(workspace), rawSha256));
    if (resolve(resource.path) !== sourcePath)
        throw new Error('原件资源路径与导入来源不匹配');
    return resource.name;
}
/** The exporter archives its known bytes directly. The workspace file is
 * only a fallback for exports that have not reached the library yet. */
export async function archiveCardExport(library, sessionId, record, resourceName, consumer) {
    const exportId = record.exportId;
    const id = `export-${exportId}`, source = { sessionId, kind: 'card-export', exportId };
    const prior = await library.priorArchive(id, source, record.resultHash);
    // listWithPending checks every current object once. A workflow publishing
    // a recovered result has no later listing to do that on its behalf.
    if (prior)
        return consumer === 'publish' ? library.metadata(prior).id : prior;
    const migrated = await library.migrate({ id, name: resourceName(record.title ?? '角色卡'), type: 'text/markdown',
        path: record.file, source: { ...source, sha256: record.resultHash } });
    return migrated.ok ? migrated.resource.id : undefined;
}
export function createResourceBridge(deps) {
    const { T } = deps;
    const libraries = new Map();
    const libraryFor = (session) => {
        const workspace = realpathSync(session.header.cwd);
        if (!libraries.has(workspace))
            libraries.set(workspace, createTavernLibrary({ workspace, table: T.branch }));
        return libraries.get(workspace);
    };
    async function archiveImported(session, record, mode) {
        if (record.originalCardSource !== undefined)
            return originalCardResource(session, record);
        if (record.sourceEnvelope?.schemaVersion === 2) {
            const resource = libraryFor(session).archivalIdentity(record.sourceEnvelope.transportResourceId);
            if (resource.fullSha256 !== record.rawSha256 || resource.bytes !== record.sourceEnvelope.transportBytes)
                throw new Error('入库原卡来源不匹配');
            return originalDownloadIdentity(resource, typeof record.sourceFilename === 'string' ? record.sourceFilename : undefined);
        }
        const library = libraryFor(session), id = `import-${record.importId}`;
        const source = { sessionId: record.sessionId ?? session.id, kind: 'card-import', importId: record.importId };
        if (mode === 'recover') {
            const prior = await library.priorArchive(id, source, record.rawSha256);
            if (prior)
                return library.archivalIdentity(prior);
        }
        const extension = record.sourceEnvelope?.extension ?? extname(record.sourceFile ?? '').toLowerCase();
        const bytes = record.sourceEnvelope ? Buffer.from(record.sourceEnvelope.base64, 'base64') : Buffer.from(record.rawSource, 'utf8');
        if (sha256(bytes) !== record.rawSha256)
            throw new Error('入库原卡哈希不匹配');
        const filename = typeof record.sourceFilename === 'string' ? record.sourceFilename
            : record.sourceFile ? importedSourceName(session, record.sourceFile, record.rawSha256, library) : '';
        const type = originalMediaType(extension);
        const migrated = await library.migrate({ id,
            name: filename ? libraryArchiveName(filename) : resourceName('角色卡', extension || '.md'), type, bytes,
            source: { ...source, sha256: record.rawSha256 } });
        if (!migrated.ok)
            throw new Error('角色卡入库待重试');
        return originalDownloadIdentity(library.archivalIdentity(migrated.resource.id), filename);
    }
    async function originalCardResource(session, record) {
        const original = record.originalCardSource;
        if (original === undefined)
            return archiveImported(session, record);
        if (original.schemaVersion !== 1 || original.encoding !== 'nexttavern-original-card-source-v1')
            throw new Error('原上传角色卡来源版本无效');
        // A converted import's transport is its generated JSON. Its local source
        // reference alone identifies the earlier upload; never substitute transport
        // or reconstruct a PNG when that original resource is unavailable.
        let resource;
        try {
            resource = libraryFor(session).archivalIdentity(original.resourceId);
        }
        catch {
            throw new Error('原上传角色卡资源不存在，无法导出源文件');
        }
        if (resource.fullSha256 !== original.sha256 || resource.bytes !== original.bytes)
            throw new Error('原上传角色卡资源与来源记录不匹配');
        // Schema 7 is extraction of this same DOCX upload. A converted Native JSON
        // instead links an earlier upload, so its transport filename cannot apply.
        return record.schemaVersion === 7 && typeof record.sourceFilename === 'string'
            ? originalDownloadIdentity(resource, record.sourceFilename) : resource;
    }
    async function migrateResources(session) {
        const library = libraryFor(session), workspace = realpathSync(session.header.cwd);
        const branch = T.branch;
        function* candidates() {
            if (!branch.keys) {
                for (const [, value] of branch.entries())
                    yield value;
                return;
            }
            for (const key of branch.keys()) {
                const boundary = key.lastIndexOf('__');
                if (boundary < 0)
                    continue;
                const suffix = key.slice(boundary + 2);
                if (suffix.startsWith('import-') || suffix.startsWith('export-') && !suffix.startsWith('export-source-')) {
                    yield branch.get(key);
                }
            }
        }
        for (const record of candidates()) {
            // Newer imports already point at a library object. Only inline
            // originals and completed exports can require a migration on browse.
            if (record?.importId && record.status === 'active' && record.workspaceRoot === workspace
                && record.originalCardSource === undefined && record.sourceEnvelope?.schemaVersion !== 2) {
                const source = { sessionId: record.sessionId ?? session.id, kind: 'card-import', importId: record.importId };
                if (!await library.priorArchive(`import-${record.importId}`, source, record.rawSha256)) {
                    try {
                        await archiveImported(session, record);
                    }
                    catch { }
                }
            }
            if (record?.exportId && record.status === 'completed' && typeof record.file === 'string' && isPathWithin(workspace, resolve(record.file))) {
                await archiveCardExport(library, record.branchId ?? session.id, record, resourceName, 'list');
            }
        }
        return library;
    }
    return { libraryFor, resourceName, archiveImported, originalCardResource, migrateResources };
}
