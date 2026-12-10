// Generated from runtime/alpha3/src/core/roleplay-import-record.ts; edit the TypeScript source.
// Frozen import evidence and source-span validation. No table writes, workflow
// state or import locks live here; validation remains usable by export/readback.
import { sha256, cloneRecord, stableJson, recordSha256 } from './roleplay-data.js';
import { readCardSource, stageExternalCardSource, decodeTavernCard, readTavernExecutionCard, inspectTavernCardDocument, projectTavernCard, projectTavernCardCompact, compileTavernFieldCoverage, compileTavernExtensionInventory, compileTavernExtensionInventoryV1, compileTavernExtensionInventoryV3, compileTavernExtensionBindingsV1, compileTavernCardAgentSourceIndexV1, compileTavernCapabilityReport, compileTavernCapabilityReportV1 } from './tavern-card.js';
import { extname } from 'node:path';
import { projectNextTavernCard } from './nexttavern-card.js';
export const IMPORT_NORMALIZER = 'utf8-lf+anydoc-deescape-v2';
export const NEXTTAVERN_IMPORT_NORMALIZER = 'nexttavern-fields-v1';
export function textImportFormat(record) {
    if (record.normalizer !== IMPORT_NORMALIZER)
        return undefined;
    if (record.schemaVersion === 3)
        return 'text';
    if (record.schemaVersion === 7)
        return 'docx';
}
/** Follow a portable reference that identifies the import but has no owner ID. */
export function findArchivedImportRecord(table, importId, normalizedSourceSha256) {
    const suffix = '__import-' + importId;
    function* candidates() {
        if (table.keys) {
            for (const key of table.keys())
                if (key.endsWith(suffix))
                    yield table.get(key);
        }
        else {
            for (const [key, value] of table.entries())
                if (key.endsWith(suffix))
                    yield value;
        }
    }
    for (const value of candidates()) {
        const record = value;
        if (record?.importId === importId && record.normalizedSha256 === normalizedSourceSha256
            && typeof record.normalizedSource === 'string')
            return record;
    }
}
/** Decode execution data without reading the inert transport archive. */
export function readStructuredImportDataV1(record, transportBytes) {
    const envelope = record.sourceEnvelope;
    if (!envelope)
        throw new Error('结构化导入缺少执行原件');
    const bytes = envelope.schemaVersion === 1 ? transportBytes ?? Buffer.from(envelope.base64, 'base64') : undefined;
    const decoded = envelope.schemaVersion === 2 ? readTavernExecutionCard(record.rawSource) : decodeTavernCard(bytes, envelope.extension);
    return { decoded, provenance: { transportSha256: record.rawSha256, transportBytes: record.sourceBytes,
            transportResourceId: envelope.schemaVersion === 2 ? envelope.transportResourceId : null,
            executionSha256: decoded.sourceSha256, executionBytes: bytes?.length ?? Buffer.byteLength(record.rawSource, 'utf8') } };
}
/** The import publisher establishes that this document matches the upload.
 * Metadata views consume the saved document without decoding the transport. */
export function readPublishedStructuredImportDataV1(rawSource, envelope) {
    return { schemaVersion: 1, ...inspectTavernCardDocument(JSON.parse(rawSource)), format: envelope.format,
        sourceSha256: envelope.schemaVersion === 2 ? envelope.executionSha256 : envelope.sourceSha256 };
}
const IMPORT_SOURCE_EXTENSIONS = new Set(['.md', '.markdown', '.txt', '.docx', '.png', '.json']);
export function stageWorkspaceImportPath(cwd, path, authorize) {
    return stageExternalCardSource(cwd, path, () => {
        if (!IMPORT_SOURCE_EXTENSIONS.has(extname(path).toLowerCase()))
            throw new Error('工作区外的原件必须使用支持的角色卡格式');
        return authorize();
    });
}
// Hard limits protect the storage domain and the synchronous line/span
// coverage pass from a malformed or adversarial tool payload.  These are
// deliberately generous for long-form RP cards and reject rather than
// silently truncate author material.
export const IMPORT_LIMITS = Object.freeze({
    maxBytes: 20000000,
    maxChars: 5000000,
    maxLines: 1000000,
    maxAssignments: 4096,
    maxSpansPerAssignment: 256,
    maxTotalSpans: 16384,
    maxNameChars: 512,
    maxMetadataChars: 16384,
    maxListItems: 256,
    maxListItemChars: 512,
    maxTotalMetadataChars: 2000000,
    maxTotalListItems: 16384,
    maxReferencedChars: 40000000,
});
export const resolveImportSource = (session, requestedPath, originalFile) => {
    const cwd = String(session?.header?.cwd ?? '').trim();
    if (!cwd)
        throw new Error('当前会话缺少 cwd，无法验证角色卡来源路径');
    const source = readCardSource(cwd, requestedPath);
    const sourceSha256 = originalFile ? sha256(source.bytes) : undefined;
    if (originalFile && (originalFile.sourceFile !== source.sourcePath || originalFile.file.bytes !== source.bytes.length
        || originalFile.file.attachmentId !== `sha256:${sourceSha256}`))
        throw new Error('上传原件身份与导入来源不匹配');
    const extension = originalFile ? extname(originalFile.file.name).toLowerCase() : source.extension;
    if (!IMPORT_SOURCE_EXTENSIONS.has(extension))
        throw new Error('source_file 必须是 .md/.markdown/.txt/.docx 或酒馆 .png/.json 文件');
    return { ...source, extension, sourceSha256, ...originalFile ? { sourceFilename: originalFile.file.name } : {} };
};
const computeLineStarts = (normalizedSource) => {
    const starts = [0];
    for (let index = 0; index < normalizedSource.length; index++) {
        if (normalizedSource.charCodeAt(index) === 10 && index + 1 < normalizedSource.length)
            starts.push(index + 1);
    }
    return starts;
};
const lineStartsOf = (record) => {
    if (Array.isArray(record.lineStarts) && record.lineStarts.length === record.lineCount)
        return record.lineStarts;
    return computeLineStarts(String(record.normalizedSource ?? ''));
};
export const projectStructuredImport = (record, decoded) => {
    if (record.schemaVersion === 4 && record.normalizer === 'tavern-fields-v1')
        return projectTavernCard(decoded);
    if (record.schemaVersion === 5 && record.normalizer === 'tavern-fields-v2')
        return projectTavernCardCompact(decoded);
    if (record.schemaVersion === 6 && record.normalizer === NEXTTAVERN_IMPORT_NORMALIZER)
        return projectNextTavernCard(decoded, undefined, false);
    throw new Error('结构化导入投影版本不匹配');
};
export const INDEPENDENT_AUTHOR_CORE_V1 = Object.freeze({ schemaVersion: 1, kind: 'independent-author-core' });
/** Rule writes retain field intent even when a saved value equals its import
 * projection. Later saves of another field must not erase that author intent. */
export function authorRuleEditV1(previous, fields, source, seq, repairId) {
    const prior = previous.editedFrom;
    return { sha256: recordSha256(previous), source, seq, ...repairId ? { repairId } : {},
        ruleFields: [...new Set([...(prior?.ruleFields ?? []), ...fields])] };
}
export const hasIndependentAuthorCoreV1 = (rules) => {
    const marker = rules.coreOwnership;
    return marker?.schemaVersion === 1 && marker.kind === 'independent-author-core';
};
/** The state owner supplies its active import; this is a text projection, not
 * another Source or activation audit. Historical edited mixtures stay intact. */
export function readAuthorCoreDataV1(record, rules, decoded, independentCore) {
    const text = String(rules.core ?? '');
    if (hasIndependentAuthorCoreV1(rules) || record?.sourceEnvelope?.format === 'json-nexttavern-v1')
        return { kind: 'independent-author', text };
    if (!record?.sourceEnvelope)
        return { kind: 'independent-author', text };
    const spans = record.assignments.filter(item => item.target === 'core-setting').flatMap(item => item.sourceSpans)
        .sort((left, right) => left.startLine - right.startLine);
    if (spanText(record, spans) !== text)
        return { kind: 'legacy-edited-unsplit', text };
    const source = decoded ?? readStructuredImportDataV1(record).decoded;
    return { kind: 'legacy-projection', text: independentCore ? independentCore() : projectIndependentAuthorCore(record, source) };
}
function projectIndependentAuthorCore(record, source) {
    const prefix = projectStructuredImport(record, { ...source, data: { ...source.data, character_book: { entries: [] } } });
    const independent = prefix.assignments.filter(item => item.target === 'core-setting').flatMap(item => item.sourceSpans);
    return spanText(record, independent);
}
export const assertImportRecordIntegrity = (record, onDecoded) => {
    let structuredDecoded;
    let projection;
    let structuredData;
    let transportBytes;
    if (!record || typeof record !== 'object')
        throw new Error('导入记录损坏或不存在');
    const structured = (record.schemaVersion === 4 && record.normalizer === 'tavern-fields-v1')
        || (record.schemaVersion === 5 && record.normalizer === 'tavern-fields-v2')
        || (record.schemaVersion === 6 && record.normalizer === NEXTTAVERN_IMPORT_NORMALIZER);
    const textFormat = textImportFormat(record), extracted = textFormat === 'docx';
    if (!structured && !textFormat) {
        throw new Error('导入记录版本或规范化器不匹配；请从不可变 raw source 重新 begin');
    }
    const normalizedSource = record.normalizedSource;
    if (typeof normalizedSource !== 'string' || !normalizedSource.length)
        throw new Error('导入记录缺少规范化原文');
    if (normalizedSource.length > IMPORT_LIMITS.maxChars)
        throw new Error('导入原文超过字符上限');
    const expectedLines = normalizedSource.split('\n');
    if (normalizedSource.endsWith('\n'))
        expectedLines.pop();
    const expectedLineCount = expectedLines.length;
    if (!Number.isSafeInteger(record.lineCount) || record.lineCount !== expectedLineCount || record.lineCount < 1
        || record.lineCount > IMPORT_LIMITS.maxLines) {
        throw new Error('导入记录行数元数据不一致');
    }
    if (sha256(normalizedSource) !== String(record.normalizedSha256 ?? ''))
        throw new Error('归档原文 SHA-256 校验失败');
    if (!structured && record.rawSource !== undefined && typeof record.rawSource === 'string' && record.rawSha256 !== undefined
        && sha256(record.rawSource) !== String(extracted ? record.extractedSource?.sha256 : record.rawSha256))
        throw new Error('原始来源 SHA-256 校验失败');
    if (typeof record.rawSource !== 'string'
        || Number(record.rawChars) !== record.rawSource.length
        || (!structured && Number(extracted ? record.extractedSource?.bytes : record.sourceBytes) !== Buffer.byteLength(record.rawSource, 'utf8'))
        || Number(record.normalizedChars) !== normalizedSource.length) {
        throw new Error('导入记录字符数或字节数元数据不一致');
    }
    if (extracted && (record.extractedSource?.schemaVersion !== 1 || record.extractedSource.encoding !== 'docx-markdown-v1'
        || record.originalCardSource?.schemaVersion !== 1 || record.originalCardSource.encoding !== 'nexttavern-original-card-source-v1'
        || record.originalCardSource.sha256 !== record.rawSha256 || record.originalCardSource.bytes !== record.sourceBytes))
        throw new Error('DOCX 提取文本缺少对应上传原件');
    if (structured) {
        const envelope = record.sourceEnvelope;
        if (!envelope)
            throw new Error('结构化原件归档无效');
        if (record.schemaVersion === 6) {
            if (envelope.schemaVersion !== 2 || envelope.extension !== '.json' || envelope.format !== 'json-nexttavern-v1'
                || envelope.transportSha256 !== record.rawSha256 || envelope.transportBytes !== record.sourceBytes
                || !envelope.transportResourceId)
                throw new Error('原生执行资料与原件来源不一致');
        }
        else {
            if (envelope.schemaVersion !== 1 || typeof envelope.base64 !== 'string' || envelope.base64.length > 27000000)
                throw new Error('结构化原件归档无效');
            transportBytes = Buffer.from(envelope.base64, 'base64');
            if (transportBytes.toString('base64') !== envelope.base64 || transportBytes.length !== record.sourceBytes)
                throw new Error('结构化原件哈希或大小校验失败');
        }
        structuredData = readStructuredImportDataV1(record, transportBytes);
        const { decoded, provenance } = structuredData;
        structuredDecoded = decoded;
        if (decoded.format !== envelope.format || (envelope.schemaVersion === 2
            ? provenance.executionSha256 !== envelope.executionSha256 || provenance.executionBytes !== envelope.executionBytes
                || Object.keys(decoded.document.archive).length !== 0
            : decoded.sourceSha256 !== envelope.sourceSha256 || record.rawSha256 !== envelope.sourceSha256))
            throw new Error('结构化原件格式或来源证据不一致');
        projection = projectStructuredImport(record, decoded);
        if (JSON.stringify(decoded.document, null, 2) !== record.rawSource
            || projection.text !== normalizedSource)
            throw new Error('结构化原件与投影不一致');
        if (record.fieldProof !== undefined) {
            if (![5, 6].includes(record.schemaVersion)
                || stableJson(compileTavernFieldCoverage(decoded)) !== stableJson(record.fieldProof))
                throw new Error('结构化字段覆盖证明与原件不一致');
        }
        if (record.extensionInventory !== undefined) {
            const inventory = record.extensionInventory;
            const expected = inventory.schemaVersion === 1 ? compileTavernExtensionInventoryV1(decoded)
                : inventory.schemaVersion === 2 ? compileTavernExtensionInventory(decoded) : null;
            if (![5, 6].includes(record.schemaVersion)
                || expected === null || stableJson(expected) !== stableJson(inventory))
                throw new Error('结构化扩展能力清单与原件不一致');
        }
        if (record.extensionDeclarations !== undefined) {
            if (![5, 6].includes(record.schemaVersion) || record.extensionDeclarations.schemaVersion !== 3
                || stableJson(compileTavernExtensionInventoryV3(decoded)) !== stableJson(record.extensionDeclarations))
                throw new Error('结构化扩展声明证明与原件不一致');
        }
        if (record.capabilityReport !== undefined) {
            const version = record.capabilityReport.schemaVersion;
            const expected = version === 1 ? compileTavernCapabilityReportV1(decoded)
                : version === 2 ? compileTavernCapabilityReport(decoded) : undefined;
            if (![5, 6].includes(record.schemaVersion) || !expected
                || stableJson(expected) !== stableJson(record.capabilityReport))
                throw new Error('结构化能力报告与原件不一致');
        }
    }
    const expectedStarts = computeLineStarts(normalizedSource);
    if (!Array.isArray(record.lineStarts) || record.lineStarts.length !== expectedStarts.length
        || record.lineStarts.some((value, index) => Number(value) !== expectedStarts[index])) {
        throw new Error('导入记录行起始偏移元数据不一致');
    }
    if (!Array.isArray(record.lines) || record.lines.length !== expectedLineCount)
        throw new Error('导入记录行内容元数据不一致');
    if (record.lines.some((line, index) => line !== expectedLines[index]))
        throw new Error('导入记录行内容与规范化原文不一致');
    if (record.assignmentProof !== undefined)
        assertStagedAssignmentProof(record, projection);
    onDecoded?.(structuredDecoded, structuredData, projection);
    return true;
};
// Activation adds a materialization hash to each assignment. The deterministic
// stage proof covers the original classification and remains stable afterward.
export const deterministicAssignmentHash = (assignments) => sha256(stableJson(assignments.map(({ materializedSha256: _materialized, ...staged }) => staged)));
export const assertDeterministicAssignmentProof = (record, decodedInput, projection) => {
    const decoded = decodedInput ?? readStructuredImportDataV1(record).decoded;
    if (stableJson(compileTavernFieldCoverage(decoded)) !== stableJson(record.fieldProof))
        throw new Error('程序字段映射证明与原件不一致');
    return assertStagedAssignmentProof(record, projection ?? projectStructuredImport(record, decoded));
};
// Integrity already owns field coverage. Only the staged mapping and its
// versioned source binding remain to be proved against that accepted projection.
const assertStagedAssignmentProof = (record, projection) => {
    const proof = record.assignmentProof;
    if (!(record.schemaVersion === 5 && record.normalizer === 'tavern-fields-v2'
        || record.schemaVersion === 6 && record.normalizer === NEXTTAVERN_IMPORT_NORMALIZER)
        || !record.fieldProof || proof?.schemaVersion !== 1 || proof.kind !== 'deterministic-suggested'
        || !record.sourceEnvelope || proof.sourceSha256 !== record.rawSha256
        || proof.normalizedSha256 !== record.normalizedSha256
        || proof.stagedSha256 !== deterministicAssignmentHash(record.assignments ?? []))
        throw new Error('程序字段映射证明缺失或与 staging 不一致');
    if (proof.suggestedSha256 !== sha256(stableJson(projection.assignments)))
        throw new Error('程序字段映射证明与原件不一致');
    return true;
};
export const assertAssignmentBudget = (assignments) => {
    if (!Array.isArray(assignments) || assignments.length > IMPORT_LIMITS.maxAssignments) {
        throw new Error(`assignment 数量超过上限 ${IMPORT_LIMITS.maxAssignments}`);
    }
    let totalSpans = 0;
    let totalMetadataChars = 0;
    let totalListItems = 0;
    for (const [index, assignment] of assignments.entries()) {
        if (!assignment || typeof assignment !== 'object')
            throw new Error(`assignment ${index + 1} 不是对象`);
        const spans = assignment.sourceSpans;
        if (!Array.isArray(spans) || spans.length === 0 || spans.length > IMPORT_LIMITS.maxSpansPerAssignment) {
            throw new Error(`assignment ${index + 1} 的 sourceSpans 数量无效（上限 ${IMPORT_LIMITS.maxSpansPerAssignment}）`);
        }
        totalSpans += spans.length;
        if (totalSpans > IMPORT_LIMITS.maxTotalSpans)
            throw new Error(`sourceSpans 总数超过上限 ${IMPORT_LIMITS.maxTotalSpans}`);
        for (const field of ['id', 'name', 'kind', 'merge_group', 'reuse_reason']) {
            const limit = field === 'name' || field === 'id' || field === 'kind'
                ? IMPORT_LIMITS.maxNameChars
                : IMPORT_LIMITS.maxMetadataChars;
            if (assignment[field] !== undefined && String(assignment[field]).length > limit) {
                throw new Error(`assignment ${index + 1} 的 ${field} 过长`);
            }
            totalMetadataChars += assignment[field] === undefined ? 0 : String(assignment[field]).length;
        }
        for (const field of ['aliases', 'keywords', 'triggers']) {
            if (assignment[field] !== undefined) {
                if (!Array.isArray(assignment[field]) || assignment[field].length > IMPORT_LIMITS.maxListItems) {
                    throw new Error(`assignment ${index + 1} 的 ${field} 数量超过上限`);
                }
                if (assignment[field].some((value) => String(value).length > IMPORT_LIMITS.maxListItemChars)) {
                    throw new Error(`assignment ${index + 1} 的 ${field} 项过长`);
                }
                totalListItems += assignment[field].length;
                totalMetadataChars += assignment[field].reduce((sum, value) => sum + String(value).length, 0);
            }
        }
        if (totalListItems > IMPORT_LIMITS.maxTotalListItems) {
            throw new Error(`assignment 列表项总数超过上限 ${IMPORT_LIMITS.maxTotalListItems}`);
        }
        if (totalMetadataChars > IMPORT_LIMITS.maxTotalMetadataChars) {
            throw new Error(`assignment 元数据总字符数超过上限 ${IMPORT_LIMITS.maxTotalMetadataChars}`);
        }
    }
    return true;
};
export const assertReviewProof = (record) => {
    if (record.reviewComplete !== true || record.nextReadCursor !== null) {
        throw new Error(`全文尚未连续审阅完成；下一块 cursor=${record.nextReadCursor}`);
    }
    const ranges = Array.isArray(record.readRanges) ? record.readRanges : [];
    if (!ranges.length)
        throw new Error('全文审阅证明缺失');
    if (ranges.length > Math.ceil(record.lineCount / 20))
        throw new Error('全文审阅证明范围数量异常');
    let next = 1;
    for (const range of ranges) {
        const start = Number(range?.startLine);
        const end = Number(range?.endLine);
        if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end)
            || start !== next || end < start || end > record.lineCount
            || String(range?.sourceSha256 ?? '') !== String(record.normalizedSha256)) {
            throw new Error('全文审阅证明不连续或来源哈希不一致');
        }
        next = end + 1;
    }
    if (next !== record.lineCount + 1)
        throw new Error('全文审阅证明未覆盖至文件末尾');
    return true;
};
const normalizeSourceSpan = (span, lineCount) => {
    const startLine = Number(span?.startLine);
    const endLine = Number(span?.endLine);
    if (!Number.isSafeInteger(startLine) || !Number.isSafeInteger(endLine) || startLine < 1 || endLine < startLine || endLine > lineCount) {
        throw new Error(`非法 sourceSpan: ${String(span?.startLine)}-${String(span?.endLine)}（有效行号 1-${lineCount}）`);
    }
    return {
        startLine, endLine
    };
};
export const normalizeSourceSpans = (spans, lineCount) => {
    const normalized = (spans ?? [])
        .map((span) => normalizeSourceSpan(span, lineCount))
        .sort((left, right) => left.startLine - right.startLine || left.endLine - right.endLine);
    for (let index = 1; index < normalized.length; index++) {
        if (normalized[index].startLine <= normalized[index - 1].endLine) {
            throw new Error(`同一 assignment 内 sourceSpans 重叠：${normalized[index - 1].startLine}-${normalized[index - 1].endLine} 与 ${normalized[index].startLine}-${normalized[index].endLine}`);
        }
    }
    return normalized;
};
const spanFragments = (record, spans) => {
    const starts = lineStartsOf(record);
    return spans.map((span) => {
        const startOffset = starts[span.startLine - 1];
        const endOffset = span.endLine < record.lineCount ? starts[span.endLine] : record.normalizedSource.length;
        const text = record.normalizedSource.slice(startOffset, endOffset);
        return {
            startLine: span.startLine,
            endLine: span.endLine,
            startOffset,
            endOffset,
            chars: text.length,
            sha256: sha256(text),
            text,
        };
    });
};
// Concatenate exact source fragments without inventing separator text. Each
// non-final line fragment already owns its terminating LF.
export const spanText = (record, spans) => spanFragments(record, spans).map((fragment) => fragment.text).join('');
export const assertReferenceBudget = (record, assignments) => {
    const starts = lineStartsOf(record);
    let referencedChars = 0;
    for (const assignment of assignments) {
        for (const rawSpan of assignment.sourceSpans ?? []) {
            const span = normalizeSourceSpan(rawSpan, record.lineCount);
            const startOffset = starts[span.startLine - 1];
            const endOffset = span.endLine < record.lineCount ? starts[span.endLine] : record.normalizedSource.length;
            referencedChars += endOffset - startOffset;
            if (referencedChars > IMPORT_LIMITS.maxReferencedChars) {
                throw new Error(`sourceSpans 引用正文总量超过上限 ${IMPORT_LIMITS.maxReferencedChars} 字符（含 secondary 复用）`);
            }
        }
    }
    return referencedChars;
};
export const sourceDescriptor = (record, assignment) => ({
    schemaVersion: 1,
    importId: record.importId,
    target: assignment.target,
    sourceSpans: cloneRecord(assignment.sourceSpans),
    fragments: spanFragments(record, assignment.sourceSpans).map(({ text: _text, ...fragment }) => fragment),
    sourceSha256: assignment.sourceSha256,
    normalizedSourceSha256: record.normalizedSha256,
    ...(record.sourceEnvelope ? {
        originalSourceSha256: record.rawSha256, format: record.sourceEnvelope.format
    } : {}),
    exactCopy: true,
    secondary: assignment.secondary === true,
    ...(assignment.reuse_reason ? {
        reuseReason: assignment.reuse_reason
    } : {}),
});
const rangesOf = (lines) => {
    const ranges = [];
    for (const line of lines) {
        const last = ranges.at(-1);
        if (last && last.endLine + 1 === line)
            last.endLine = line;
        else
            ranges.push({
                startLine: line, endLine: line
            });
    }
    return ranges;
};
export const importCoverage = (record, assignments = record.assignments ?? []) => {
    if (!record || typeof record.normalizedSource !== 'string'
        || !Number.isSafeInteger(record.lineCount)
        || record.lineCount < 1 || record.lineCount > IMPORT_LIMITS.maxLines
        || record.normalizedSource.length > IMPORT_LIMITS.maxChars) {
        throw new Error('导入记录超出覆盖率计算边界');
    }
    assertAssignmentBudget(assignments);
    // A Map<line, Set<assignment>> made deliberately overlapping spans
    // O(assignments * lines) and could freeze the single Node event loop.  A
    // difference array preserves the exact same ownership semantics in
    // O(lines + spans), with bounded memory from maxLines.
    const ownershipDelta = new Int32Array(record.lineCount + 2);
    for (const assignment of assignments) {
        if (assignment.secondary === true)
            continue;
        for (const rawSpan of assignment.sourceSpans ?? []) {
            const span = normalizeSourceSpan(rawSpan, record.lineCount);
            ownershipDelta[span.startLine] += 1;
            ownershipDelta[span.endLine + 1] -= 1;
        }
    }
    const starts = lineStartsOf(record);
    const lineChars = (line) => {
        const startOffset = starts[line - 1];
        const endOffset = line < record.lineCount ? starts[line] : record.normalizedSource.length;
        return endOffset - startOffset;
    };
    const uncovered = [];
    const overlaps = [];
    const totalChars = record.normalizedSource.length;
    let coveredChars = 0;
    let ownership = 0;
    for (let line = 1; line <= record.lineCount; line++) {
        ownership += ownershipDelta[line];
        if (ownership === 0)
            uncovered.push(line);
        else if (ownership > 1)
            overlaps.push(line);
        else
            coveredChars += lineChars(line);
    }
    return {
        sourceLines: record.lineCount,
        coveredLines: record.lineCount - uncovered.length - overlaps.length,
        sourceChars: totalChars,
        coveredChars,
        coverage: totalChars === 0 ? 1 : coveredChars / totalChars,
        uncovered,
        overlaps,
        uncoveredRanges: rangesOf(uncovered),
        overlapRanges: rangesOf(overlaps),
    };
};
const assignmentIdentity = (assignment) => {
    if (assignment.target === 'card')
        return `card:${assignment.kind === 'user' ? 'user' : assignment.id}`;
    if (assignment.target === 'worldbook')
        return `worldbook:${assignment.id}`;
    return null;
};
export const validateAssignmentIdentities = (assignments) => {
    const seen = new Map();
    for (const assignment of assignments) {
        const identity = assignmentIdentity(assignment);
        if (!identity)
            continue;
        const previous = seen.get(identity);
        if (!previous) {
            seen.set(identity, assignment);
            continue;
        }
        const mergeGroup = String(assignment.merge_group ?? '');
        if (!mergeGroup || mergeGroup !== String(previous.merge_group ?? '')) {
            throw new Error(`重复导入目标 ${identity}；请把离散范围合并到同一 assignment.sourceSpans，或为确需合并的条目设置相同 merge_group`);
        }
    }
};
// Static document derivations belong to Import, not to a durable active record.
// Rules and assignment coverage remain live: edits must show up on the next GET.
const summaryDocuments = new WeakMap();
export const importOriginalSourceKind = (record) => record.authoringOrigin?.kind === 'native-authoring' ? 'authored-document' : 'uploaded-original';
export const importSummary = (record, authorRules, decodedInput) => {
    let authorCoreData;
    let extensionBindings;
    let cardAgentSourceIndex;
    // The import owner already accepted this document and its transport identity.
    // A UI summary projects the saved document without auditing the PNG again.
    const envelope = record.sourceEnvelope;
    let decoded;
    if (envelope) {
        const sourceSha256 = envelope.schemaVersion === 2 ? envelope.executionSha256 : envelope.sourceSha256;
        let derived = summaryDocuments.get(record);
        if (!derived || derived.rawSource !== record.rawSource || derived.format !== envelope.format
            || derived.schemaVersion !== record.schemaVersion || derived.normalizer !== record.normalizer
            || derived.normalizedSource !== record.normalizedSource
            || derived.sourceSha256 !== sourceSha256) {
            // Summary consumes author DATA only. Holding the caller's PNG decoder
            // object here would also retain its unused, potentially large avatar.
            decoded = decodedInput ? { schemaVersion: decodedInput.schemaVersion, format: decodedInput.format,
                sourceSha256: decodedInput.sourceSha256, document: decodedInput.document, data: decodedInput.data }
                : readPublishedStructuredImportDataV1(record.rawSource, envelope);
            derived = { rawSource: record.rawSource, format: envelope.format, sourceSha256, decoded,
                schemaVersion: record.schemaVersion, normalizer: record.normalizer, normalizedSource: record.normalizedSource,
                extensionBindings: compileTavernExtensionBindingsV1(decoded),
                cardAgentSourceIndex: compileTavernCardAgentSourceIndexV1(decoded),
                capabilityReport: decodedInput && record.capabilityReport?.schemaVersion === 2
                    ? record.capabilityReport : compileTavernCapabilityReport(decoded) };
            summaryDocuments.set(record, derived);
        }
        decoded = derived.decoded;
        extensionBindings = derived.extensionBindings;
        cardAgentSourceIndex = derived.cardAgentSourceIndex;
    }
    if (authorRules)
        authorCoreData = readAuthorCoreDataV1(record, authorRules, decoded, decoded ? () => {
            const derived = summaryDocuments.get(record);
            return derived.independentCore ??= projectIndependentAuthorCore(record, decoded);
        } : undefined);
    const coverage = importCoverage(record);
    const extensionEntries = record.extensionInventory?.entries ?? [];
    const declarationEntries = record.extensionDeclarations?.entries ?? [];
    const capabilityReport = decoded ? summaryDocuments.get(record).capabilityReport : record.capabilityReport;
    const capabilityEntries = capabilityReport?.entries ?? [];
    const extensionCounts = { unexecuted: 0, 'requires-optional-analysis': 0,
        'requires-review': 0, 'archive-only': 0, 'unexpected-shape': 0, 'inactive-empty': 0 };
    for (const entry of extensionEntries)
        extensionCounts[entry.status]++;
    const visibleExtensions = extensionEntries.slice(0, 64).map(entry => {
        if (entry.detail?.kind !== 'variable-groups')
            return entry;
        const groups = entry.detail.groups;
        // The durable proof keeps every field, while tool responses stay bounded.
        return { ...entry, detail: { schemaVersion: entry.detail.schemaVersion, kind: entry.detail.kind,
                groupCount: groups.length, fieldCount: groups.reduce((sum, group) => sum + group.fields.length, 0),
                groups: groups.slice(0, 8).map(group => ({ sourcePointer: group.sourcePointer,
                    nameSha256: group.nameSha256, fieldCount: group.fields.length })),
                omittedGroups: Math.max(0, groups.length - 8) } };
    });
    return {
        ...(authorCoreData ? { authorCoreData } : {}),
        ...(extensionBindings ? { extensionBindings } : {}),
        ...(cardAgentSourceIndex ? { cardAgentSourceIndex } : {}),
        importId: record.importId,
        sourceFile: record.sourceFile,
        ...(record.sourceFilename ? { sourceFilename: record.sourceFilename } : {}),
        originalSourceKind: importOriginalSourceKind(record),
        mode: record.mode ?? 'replace',
        status: record.status,
        rawSha256: record.rawSha256,
        normalizedSha256: record.normalizedSha256,
        rawChars: record.rawChars,
        normalizedChars: record.normalizedChars,
        lineCount: record.lineCount,
        reviewComplete: record.reviewComplete === true,
        nextReadCursor: record.nextReadCursor ?? null,
        assignmentCount: (record.assignments ?? []).length,
        coverage: coverage.coverage,
        coveredLines: coverage.coveredLines,
        sourceLines: coverage.sourceLines,
        coveredChars: coverage.coveredChars,
        sourceChars: coverage.sourceChars,
        createdAt: record.createdAt,
        activatedAt: record.activatedAt ?? null,
        ...(record.extensionInventory ? { extensionInventory: {
                schemaVersion: record.extensionInventory.schemaVersion,
                total: extensionEntries.length,
                counts: extensionCounts,
                entries: visibleExtensions,
                omitted: Math.max(0, extensionEntries.length - 64),
            } } : {}),
        ...(record.extensionDeclarations ? { extensionDeclarations: {
                schemaVersion: record.extensionDeclarations.schemaVersion,
                total: declarationEntries.length,
                entries: declarationEntries.map(entry => ({ key: entry.key, sourcePointer: entry.sourcePointer,
                    status: entry.status, reason: entry.reason,
                    detailKind: entry.detail.kind,
                    referenceCount: Array.isArray(entry.detail.references) ? entry.detail.references.length : 0,
                    triggerCount: Array.isArray(entry.detail.triggers) ? entry.detail.triggers.length : 0 })),
            } } : {}),
        ...(capabilityReport ? { capabilityReport: {
                schemaVersion: capabilityReport.schemaVersion,
                total: capabilityEntries.length,
                counts: capabilityReport.counts,
                ...('evidence' in capabilityReport ? { evidence: capabilityReport.evidence } : {}),
                entries: capabilityEntries.slice(0, 64),
                omitted: Math.max(0, capabilityEntries.length - 64),
            } } : {}),
        ...(record.sourceEnvelope
            ? {
                format: record.sourceEnvelope.format, suggestedMapping: true,
                warnings: record.sourceEnvelope.warnings
            } : {}),
    };
};
