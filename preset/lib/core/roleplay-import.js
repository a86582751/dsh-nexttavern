// Generated from runtime/alpha3/src/core/roleplay-import.ts; edit the TypeScript source.
import { IMPORT_NORMALIZER, IMPORT_LIMITS, resolveImportSource, stageWorkspaceImportPath, assertImportRecordIntegrity, assertAssignmentBudget, assertReviewProof, normalizeSourceSpans, spanText, assertReferenceBudget, sourceDescriptor, importCoverage, validateAssignmentIdentities, importSummary, projectStructuredImport, deterministicAssignmentHash, NEXTTAVERN_IMPORT_NORMALIZER, readStructuredImportDataV1, findArchivedImportRecord, } from './roleplay-import-record.js';
import { recordsAtPrefix } from './roleplay-storage.js';
import { resourceErrorMessage as errorMessage, libraryArchiveName } from './tavern-library-input.js';
import { randomUUID } from 'node:crypto';
import { resolve, extname } from 'node:path';
import { IMPORT_ARCHIVE_WARNING, importedSourceName } from './roleplay-resource-bridge.js';
import { keyOf, safeId, sha256, stableJson, cloneRecord, recordSha256, deescapeMarkdown, stableImportId, } from './roleplay-data.js';
import { lastSeq, eventsOf } from './roleplay-context.js';
import { readCardSource, decodeTavernCard, inspectTavernCardSource, prepareNextTavernExecutionCard, projectTavernCardCompact, compileTavernFieldCoverage, compileTavernExtensionInventory, compileTavernExtensionInventoryV3, compileTavernCapabilityReport, fenceCardContent } from './tavern-card.js';
import { registerCardExport } from './card-export.js';
import { cardCodeBlocks, statusTemplateDiagnostics } from '../status-template.js';
import { isInlinePending } from './tavern-tasks.js';
import { chatCardSelector } from './roleplay-chat-card-source.js';
import { runRoleplaySourceLockedV1 } from './roleplay-source-lock.js';
import { isNextTavernCardDocument, portableNextTavernAuthorFields, readNativeNextTavernAuthorExtensionV1 } from './nexttavern-card.js';
export function importActiveKey(sessionId) {
    return keyOf(sessionId, 'import-active');
}
/** A source is active only when its pointer and durable activation record agree. */
export function activeOpeningSource(branch, sessionId) {
    const pointer = branch.get(importActiveKey(sessionId));
    if (!pointer || !/^[a-zA-Z0-9_-]{1,64}$/.test(String(pointer.importId ?? ''))
        || !/^[a-f0-9]{64}$/.test(String(pointer.normalizedSha256 ?? ''))
        || typeof pointer.transactionId !== 'string' || !pointer.transactionId)
        return null;
    const owner = pointer.sourceRecordSessionId ?? sessionId;
    const record = branch.get(keyOf(owner, `import-${pointer.importId}`));
    if (record?.status !== 'active' || record.importId !== pointer.importId
        || record.normalizedSha256 !== pointer.normalizedSha256
        || record.activation?.transactionId !== pointer.transactionId)
        return null;
    return { importId: pointer.importId, normalizedSha256: pointer.normalizedSha256,
        transactionId: pointer.transactionId, sourceRecordSessionId: owner };
}
/** Match an archive receipt to this activation, including after cancellation.
 * The record owner still decides whether the activation is current. */
export function activatedImportJob(record, job) {
    if (job?.kind === 'card-import' && job.id === record.workflowId && job.sessionId === record.sessionId
        && job.generation === record.workflowGeneration && job.source.sha256 === record.rawSha256
        && job.result?.importId === record.importId)
        return job;
}
function archiveReceipt(resourceId) {
    return resourceId ? { resourceId } : { resourceId: null, archiveWarning: IMPORT_ARCHIVE_WARNING, activationCommitted: true };
}
export function registerRoleplayImports(deps) {
    const { ctx, T, CARD_CLASSIFICATION_GUIDE, activeCardWorkflow, assertCardWorkflow, beginCardWorkflow, resumeCardWorkflows, cardWorkflowKey, libraryFor, resourceName, completeCardWorkflow, ensureBranch, RULE_TEXT_FIELDS, ensureState, simpleTool, sessionOf, RULE_IMPORT_FIELDS, archiveImported, } = deps;
    const importHandlers = new Map();
    const readImportSource = (session, path, requestId) => resolveImportSource(session, path, requestId ? deps.readOriginalImportFile?.(session, requestId) : null);
    // Only the in-process structured driver can bypass its own outer dispatch.
    // An external tool call must never wait on the driver that called it.
    const structuredDriverExecs = new WeakSet();
    const importTool = (name, description, parameters, execute) => {
        const handler = async (args, actualExec) => {
            let exec = actualExec;
            if (structuredDriverExecs.has(exec))
                return execute(args, exec);
            if (name !== 'rp_card_import_begin' && !deps.resolveCurrentCardImport)
                return execute(args, exec);
            const session = await sessionOf(exec);
            const owned = deps.resolveCurrentCardImport?.(session, exec);
            if (owned)
                exec = { ...exec, ownedCardImport: owned };
            if (name !== 'rp_card_import_begin') {
                return execute(args, exec);
            }
            let chatAttachment = args.chat_attachment !== undefined;
            if (chatAttachment && (args.source_file !== undefined || args.request_id !== undefined || args.mode === 'merge')) {
                return { ok: false, error: '聊天附件不能同时指定路径、请求标识或 merge；请直接说明要导入的文件' };
            }
            if (chatAttachment && !deps.resolveChatCardSource)
                return { ok: false, error: '当前会话的聊天原件读取尚未就绪' };
            let enteredWorkflow = false;
            try {
                if (owned) {
                    if (chatAttachment || args.mode === 'merge' || args.request_id !== undefined && args.request_id !== owned.job.clientRequestId) {
                        throw Error('CARD_IMPORT_TASK_ARGUMENTS_MISMATCH');
                    }
                    const source = readImportSource(session, String(args.source_file ?? '').trim(), owned.job.clientRequestId);
                    if (source.sourcePath !== owned.job.source.sourceFile || (source.sourceSha256 ?? sha256(source.bytes)) !== owned.job.source.sha256) {
                        throw Error('CARD_IMPORT_TASK_SOURCE_MISMATCH');
                    }
                    // This exact task already owns its workflow and frozen source. Keep
                    // its resolved bytes in this call only; do not create a chat lease,
                    // second workflow identity or select another active task in the handler.
                    exec = { ...exec, ownedCardImport: { ...owned, source } };
                    enteredWorkflow = true;
                    return await execute(args, exec);
                }
                // Core revokes the current story capability synchronously before source
                // resolution's first await; the structured driver inherits that lease.
                const lease = deps.inputTransition?.begin(session, exec, args);
                const requestedPath = String(args.source_file ?? '').trim();
                const alias = !chatAttachment && args.request_id === undefined && args.mode !== 'merge' && deps.resolveChatCardSource
                    ? lease?.chatPathAlias?.(requestedPath) : undefined;
                chatAttachment ||= alias !== undefined;
                if (!chatAttachment) {
                    let internalArgs = args;
                    if (lease?.reserveWorkspace) {
                        const sourcePath = lease.authorizeExternalSource
                            ? stageWorkspaceImportPath(session.header.cwd, requestedPath, () => lease.authorizeExternalSource(requestedPath)) : requestedPath;
                        const source = readImportSource(session, sourcePath, args.request_id);
                        const requestId = await lease.reserveWorkspace({ sourceFile: source.sourcePath, sourceBytes: source.bytes.length,
                            // Input settlement proves the physical file; admission owns its parsing format.
                            sourceMtimeMs: source.sourceMtimeMs, extension: extname(source.sourcePath).toLowerCase(),
                            rawSha256: source.sourceSha256 ?? sha256(source.bytes) });
                        internalArgs = { ...args, source_file: sourcePath,
                            ...(args.mode !== 'merge' ? { request_id: args.request_id ?? requestId } : {}) };
                        if (['.png', '.json'].includes(source.extension))
                            inspectTavernCardSource(source.bytes, source.extension);
                    }
                    enteredWorkflow = true;
                    return await execute(internalArgs, exec);
                }
                const selected = alias ? { name: alias.name } : chatCardSelector(args.chat_attachment);
                const source = await deps.resolveChatCardSource(session, exec, selected, alias);
                await lease?.reserve(source);
                if (lease) {
                    const original = readImportSource(session, source.sourceFile, source.requestId);
                    if (['.png', '.json'].includes(original.extension))
                        inspectTavernCardSource(original.bytes, original.extension);
                }
                // The owned resolver durably freezes the authorized native message/ref
                // before a job can start. The existing driver then owns parse/activation.
                const { chat_attachment: omitted, ...rest } = args;
                void omitted;
                enteredWorkflow = true;
                const result = await execute({ ...rest, source_file: source.sourceFile, request_id: source.requestId }, exec);
                return { ...result, cardImport: source.cardImport };
            }
            catch (error) {
                if (!enteredWorkflow) {
                    try {
                        await deps.inputTransition?.sourceRejected?.(session, exec, 'IMPORT_SOURCE_REJECTED');
                    }
                    catch {
                        return { ok: false, inputPermissionUnknown: true, error: String(errorMessage(error)) };
                    }
                }
                if (!chatAttachment && enteredWorkflow)
                    throw error;
                return { ok: false, error: String(errorMessage(error)) };
            }
        };
        importHandlers.set(name, handler);
        return simpleTool(name, description, parameters, handler);
    };
    const importRecordKey = (sessionId, importId) => keyOf(sessionId, `import-${safeId(importId)}`);
    const assertOwnedImportRecord = (exec, record) => {
        const owned = exec.ownedCardImport;
        if (!owned)
            return;
        if (record.workflowId !== owned.job.id || record.workflowGeneration !== owned.job.generation
            || record.rawSha256 !== owned.job.source.sha256)
            throw Error('CARD_IMPORT_TASK_RECORD_MISMATCH');
    };
    const assertImportWorkflow = (session, record, exec) => {
        assertCardWorkflow(session, record);
        exec.ownedCardImport?.assertCurrent();
    };
    const activeImportForWorkflow = (sessionId, job) => {
        const pointer = T.branch.get(importActiveKey(sessionId));
        if (!pointer)
            return null;
        const record = T.branch.get(importRecordKey(sessionId, pointer.importId));
        return record?.sessionId === sessionId && record.workflowId === job.id && record.status === 'active'
            && record.workflowGeneration === job.generation && pointer.importId === record.importId
            && (!pointer.normalizedSha256 || pointer.normalizedSha256 === record.normalizedSha256)
            ? { record, pointer } : null;
    };
    const commitInputActivation = async (session, record, pointer, transaction) => {
        try {
            await deps.afterSourceActivated?.(session, record, pointer);
            if (!deps.inputTransition)
                return null;
            const result = await deps.inputTransition.commitActivation(session, record, pointer, transaction);
            return result.kind === 'acknowledged' ? null : { ok: false, activationCommitted: true, inputPermissionUnknown: true,
                code: result.code, error: '角色卡设定已保存，但本轮输入权限确认未完成；请重新发送后续操作。' };
        }
        catch {
            // Source is already active. A lost owner response must never enter the
            // import transaction's rollback path or be reported as an ACK success.
            return { ok: false, activationCommitted: true, inputPermissionUnknown: true, code: 'INPUT_ACTIVATION_ACK_UNKNOWN',
                error: '角色卡设定已保存，但本轮输入权限确认未完成；请重新发送后续操作。' };
        }
    };
    const replayArchive = async (session, record) => {
        if (record.workflowId) {
            const job = activatedImportJob(record, T.branch.get(cardWorkflowKey(record.workflowId)));
            // Interrupted drivers may still have to publish their first receipt.
            // Replaying a terminal receipt never starts an implicit job retry.
            return job ? archiveReceipt(job.result.resourceId) : {};
        }
        // A direct finalize has no job. Recover from the library's own receipt.
        const resource = await archiveImported(session, record, 'recover').catch(() => null);
        return archiveReceipt(resource?.resourceId ?? resource?.id);
    };
    const activationReply = async (session, job) => {
        if (job.status === 'failed' && !job.result?.importId) {
            return { ok: false, job, error: String(job.error ?? '角色卡任务失败，请从任务列表重试') };
        }
        const active = activeImportForWorkflow(session.id, job);
        if (!active)
            return { ok: false, stale: true,
                error: '该导入任务已完成，但其角色卡已被后续导入替换；如需重新导入，请发起新的工具调用' };
        const permission = await commitInputActivation(session, active.record, active.pointer);
        return { ...importSummary(active.record), job, resumed: true,
            ...archiveReceipt(job.result?.resourceId ?? job.resourceId),
            ...(permission ?? { ok: true }) };
    };
    registerCardExport(ctx, {
        simpleTool,
        sessionOf,
        table: T.branch,
        lock: (...args) => withImportLock(...args),
        classificationGuide: CARD_CLASSIFICATION_GUIDE,
        workflowOf: session => {
            const job = activeCardWorkflow(session);
            return job?.kind === 'card-export' ? job.id : undefined;
        },
        workflowGeneration: session => activeCardWorkflow(session)?.generation,
        assertWorkflow: assertCardWorkflow,
        beforeBegin: async (session, exec) => {
            if (Number(exec.agent?.options?.subagentDepth) > 0 || eventsOf(exec.agent?.session).some(e => e.type === 'subagent/descriptor'))
                return null;
            const job = await beginCardWorkflow(session, 'card-export', null, exec.agent, undefined, undefined, 'organized');
            if (job.execution === 'spawn') {
                try {
                    await resumeCardWorkflows(session, exec.agent, exec.signal);
                }
                catch (error) {
                    if (!isInlinePending(error))
                        throw error;
                }
                return {
                    ok: true, job: T.branch.get(cardWorkflowKey(job.id)), pending: true
                };
            }
            return null;
        },
        onCompleted: async (session, record, markdown) => {
            assertCardWorkflow(session, record);
            const resource = await libraryFor(session).archive({
                name: resourceName(record.title ?? '角色卡'),
                type: 'text/markdown',
                bytes: Buffer.from(markdown, 'utf8'),
                source: {
                    sessionId: session.id, kind: 'card-export', exportId: record.exportId
                }
            });
            assertCardWorkflow(session, record);
            await completeCardWorkflow(session, record, {
                exportId: record.exportId, file: record.file, resourceId: resource.id
            });
            return resource;
        },
        collect: async (session) => {
            await ensureBranch(session);
            const pointer = T.branch.get(importActiveKey(session.id));
            const original = (pointer?.importId
                ? T.branch.get(importRecordKey(pointer.sourceRecordSessionId ?? session.id, pointer.importId))
                : null);
            const currentLore = deps.readCurrentLoreExport?.(session);
            if (currentLore?.kind === 'blocked')
                throw new Error(`当前结构化世界书的来源或编辑尚不能确认（${currentLore.code}）；请恢复当前世界线后重试导出`);
            const lore = currentLore?.kind === 'ready' ? currentLore : undefined;
            const skipWorldbookKeys = new Set(lore?.skipWorldbookKeys ?? []);
            const selectedOpening = deps.readNativeOpeningExport?.(session);
            if (selectedOpening?.kind === 'blocked') {
                throw new Error(`选定开场的 Native 来源或正文尚不能确认（${selectedOpening.code}）；请恢复当前开场后重试导出`);
            }
            const prefix = `${session.id}__`, material = [...lore?.materials ?? []];
            for (const [tableName, table, field] of [['cards', T.cards, 'content'], ['worldbook', T.worldbook, 'content']]) {
                for (const [key, record] of [...recordsAtPrefix(table, prefix)].sort(([a], [b]) => a.localeCompare(b, 'en'))) {
                    if (!record)
                        continue;
                    if (tableName === 'worldbook' && skipWorldbookKeys.has(key))
                        continue;
                    const { content, ...metadata } = record;
                    const source = {
                        table: tableName, key, sha256: sha256(stableJson(record))
                    };
                    material.push({
                        label: `${tableName}: ${record.name ?? record.id}`,
                        text: String(record[field] ?? ''),
                        source
                    });
                    material.push({
                        label: `${tableName} 条目属性与来源: ${record.id}`,
                        text: '```json\n' + stableJson(metadata) + '\n```',
                        source
                    });
                }
            }
            if (selectedOpening?.kind === 'ready') {
                material.push({ label: '选定 Native 开场正文', text: selectedOpening.text, source: selectedOpening.source });
            }
            for (const [tableName, table, id] of [['rules', T.rules, 'spec'], ['status', T.status, 'spec'], ['opening', T.opening, 'scene']]) {
                const record = table.get(keyOf(session.id, id));
                if (!record)
                    continue;
                const source = {
                    table: tableName, key: keyOf(session.id, id), sha256: sha256(stableJson(record))
                }, metadata = {
                    ...record
                };
                for (const field of (tableName === 'rules' ? RULE_TEXT_FIELDS : ['text'])) {
                    // The scene still supplies catalog metadata. Its default prose is
                    // superseded only by a proved current Native opening, even if an
                    // edit made that selected text empty. Pending/deleted reads above
                    // refuse export instead of silently reviving the default scene.
                    if (record[field] && !(tableName === 'opening' && selectedOpening?.kind === 'ready')
                        && !(tableName === 'rules' && field === 'core' && lore?.skipRulesCore))
                        material.push({
                            label: `${tableName}: ${field}`, text: String(record[field]), source
                        });
                    delete metadata[field];
                }
                if (metadata.beauty) {
                    for (const field of ['css', 'js'])
                        if (metadata.beauty[field])
                            material.push({
                                label: `正文美化 ${field}`,
                                text: '```' + field + '\n' + metadata.beauty[field] + '\n```',
                                source
                            });
                    const { css, js, ...beauty } = metadata.beauty;
                    metadata.beauty = beauty;
                }
                material.push({
                    label: tableName === 'opening' && selectedOpening?.kind === 'ready'
                        ? 'opening 默认目录属性与来源（所选正文另列）' : `${tableName} 属性与来源`,
                    text: '```json\n' + stableJson(metadata) + '\n```', source
                });
            }
            const structuredOriginals = new Map(original?.sourceEnvelope ? [[original.importId, original]] : []);
            // Export referenced appendices from every merged import, including an
            // inherited source record. Do not silently drop unclassified MD text.
            for (const ref of T.rules.get(keyOf(session.id, 'spec'))?.sources?.archiveOnly ?? []) {
                const record = findArchivedImportRecord(T.branch, ref.importId, ref.normalizedSourceSha256);
                if (!record)
                    throw new Error('附加资料来源缺失；请恢复原始导入记录后重试导出');
                assertImportRecordIntegrity(record);
                const text = spanText(record, normalizeSourceSpans(ref.sourceSpans, record.lineCount));
                if (sha256(text) !== ref.sourceSha256)
                    throw new Error('附加资料来源哈希变化，不能完整导出');
                // Structured originals are represented by current fields plus extras,
                // so the old raw document cannot masquerade as current edited content.
                if (record.sourceEnvelope) {
                    structuredOriginals.set(record.importId, record);
                    if (text.startsWith('## 完整结构化原件（只归档，不注入剧情）'))
                        continue;
                }
                if (text.trim())
                    material.push({
                        label: `附加资料（原文保留）: ${ref.name ?? ref.importId}`, text, source: ref
                    });
            }
            for (const original of structuredOriginals.values()) {
                const decoded = readStructuredImportDataV1(original).decoded;
                const extras = {
                    ...decoded.data
                };
                for (const field of [
                    'name',
                    'description',
                    'personality',
                    'scenario',
                    'first_mes',
                    'mes_example',
                    'system_prompt',
                    'post_history_instructions',
                    'character_book'
                ])
                    delete extras[field];
                if (decoded.data.character_book) {
                    const { entries, ...bookSettings } = decoded.data.character_book;
                    extras.character_book_settings = bookSettings;
                    extras.character_book_entry_metadata = Object.values(entries ?? {}).map(({ content, ...metadata }) => metadata);
                }
                if (decoded.document !== decoded.data) {
                    const { data, ...wrapper } = decoded.document;
                    extras.wrapper_fields = wrapper;
                }
                material.push({
                    label: '原件附加字段与世界书 metadata（归档来源；不作为当前编辑）',
                    text: '> 原件附加字段与世界书 metadata（归档来源；不作为当前编辑）\n\n'
                        + '```json\n' + stableJson(extras) + '\n```',
                    source: {
                        importId: original.importId, rawSha256: original.rawSha256
                    }
                });
            }
            return material;
        }
    });
    const importTableByName = {
        branch: T.branch,
        cards: T.cards,
        worldbook: T.worldbook,
        rules: T.rules,
        status: T.status,
        opening: T.opening,
    };
    const withImportLock = async (sessionId, _importId, task, signal) => {
        const state = ensureState(sessionId);
        // All imports of one Session mutate the same material tables and active
        // pointer.  Locking by importId permits two different finalizes to
        // interleave and lets either rollback erase the other's writes.
        return runRoleplaySourceLockedV1(state.importPending, task, signal);
    };
    // Non-prompt read APIs cannot hold the material lock while composing their
    // response, but they must at least wait for an in-flight activation to leave
    // the committing state. Phase A itself acquires withImportLock and therefore
    // must not call this helper from inside that critical section.
    const awaitImportBarrier = async (sessionId) => {
        const pending = ensureState(sessionId).importPending.get('__session__');
        if (pending)
            await pending;
    };
    const parseRegexRules = (sourceText) => {
        const raw = String(sourceText ?? '').trim();
        const fenced = [...raw.matchAll(/```(?:json|javascript|js)?\s*\n([\s\S]*?)```/gi)]
            .map((match) => match[1].trim());
        const candidates = [...fenced, raw];
        let parsed;
        let parseError;
        for (const candidate of candidates) {
            try {
                parsed = JSON.parse(candidate);
                break;
            }
            catch (error) {
                parseError = error;
            }
        }
        if (parsed === undefined) {
            throw new Error(`beauty-regex 来源必须是原卡中的 JSON/JSON fenced code：${errorMessage(parseError)}`);
        }
        const wrapped = parsed;
        const list = Array.isArray(parsed) ? parsed : Array.isArray(wrapped?.regexRules) ? wrapped.regexRules : [parsed];
        if (!list.length || list.length > 200)
            throw new Error('beauty-regex 必须包含 1-200 条规则');
        return list.map((value, index) => {
            const rule = value;
            const match = typeof rule?.match === 'string' ? rule.match : '';
            if (typeof rule?.replace !== 'string')
                throw new Error(`beauty-regex 第 ${index + 1} 条缺少字符串 replace`);
            const replace = rule.replace;
            if (!match)
                throw new Error(`beauty-regex 第 ${index + 1} 条缺少 match`);
            if (match.length > 4096 || replace.length > 65536)
                throw new Error(`beauty-regex 第 ${index + 1} 条过长`);
            try {
                new RegExp(match, 'g');
            }
            catch (error) {
                throw new Error(`beauty-regex 第 ${index + 1} 条不是合法 JavaScript 正则：${String(errorMessage(error))}`);
            }
            return {
                match, replace
            };
        });
    };
    const restoreImportTransaction = async (sessionId, key, record) => {
        const transaction = record?.transaction;
        if (!transaction || !Array.isArray(transaction.writes)
            || transaction.writes.length > IMPORT_LIMITS.maxAssignments * 4) {
            throw new Error('导入处于 committing/recovery-required，但缺少可恢复事务日志');
        }
        const failures = [];
        for (const item of [...transaction.writes].reverse()) {
            if (!item || typeof item.key !== 'string' || typeof item.tableName !== 'string') {
                failures.push('事务日志包含无效写入项');
                continue;
            }
            const table = importTableByName[item.tableName];
            if (!table) {
                failures.push(`未知表 ${item.tableName}`);
                continue;
            }
            try {
                const before = table.get(item.key);
                const beforeDigest = recordSha256(before);
                const prevDigest = item.prevExists ? recordSha256(item.prev) : 'missing';
                // Only undo our own value.  If another writer changed this key after
                // the partial activation, fail closed instead of destroying it.
                if (beforeDigest !== prevDigest && beforeDigest !== item.nextSha256) {
                    failures.push(`${item.tableName}:${item.key} 已被其他写入修改，拒绝破坏性回滚`);
                    continue;
                }
                if (beforeDigest !== prevDigest) {
                    if (item.prevExists)
                        await table.put(item.key, cloneRecord(item.prev));
                    else
                        await table.delete(item.key);
                }
                const actual = table.get(item.key);
                const restored = item.prevExists
                    ? recordSha256(actual) === recordSha256(item.prev)
                    : actual === undefined;
                if (!restored)
                    failures.push(`${item.tableName}:${item.key} 恢复后校验失败`);
            }
            catch (error) {
                failures.push(`${item.tableName}:${item.key}: ${String(errorMessage(error))}`);
            }
        }
        try {
            const pointerKey = importActiveKey(sessionId);
            const currentPointer = T.branch.get(pointerKey);
            const beforeDigest = recordSha256(currentPointer);
            const prevDigest = transaction.activePointerPrevExists
                ? recordSha256(transaction.activePointerPrev)
                : 'missing';
            const ownedByTransaction = currentPointer?.transactionId === transaction.transactionId;
            if (beforeDigest !== prevDigest && !ownedByTransaction) {
                failures.push('active pointer 已被其他事务修改，拒绝破坏性回滚');
            }
            else if (beforeDigest !== prevDigest) {
                if (transaction.activePointerPrevExists) {
                    await T.branch.put(pointerKey, cloneRecord(transaction.activePointerPrev));
                }
                else {
                    await T.branch.delete(pointerKey);
                }
            }
            const actualPointer = T.branch.get(pointerKey);
            const pointerRestored = transaction.activePointerPrevExists
                ? recordSha256(actualPointer) === recordSha256(transaction.activePointerPrev)
                : actualPointer === undefined;
            if (!pointerRestored)
                failures.push('active pointer 恢复后校验失败');
        }
        catch (error) {
            failures.push(`active pointer: ${String(errorMessage(error))}`);
        }
        const staging = cloneRecord(record);
        staging.status = 'staging';
        staging.recoveredAt = Date.now();
        delete staging.transaction;
        delete staging.recoveryErrors;
        if (!failures.length) {
            try {
                await T.branch.put(key, staging);
                if (recordSha256(T.branch.get(key)) !== recordSha256(staging))
                    failures.push('staging import record 恢复后校验失败');
            }
            catch (error) {
                failures.push(`staging import record: ${String(errorMessage(error))}`);
            }
        }
        if (failures.length) {
            const failed = {
                ...staging, status: 'recovery-required', transaction, recoveryErrors: failures
            };
            try {
                await T.branch.put(key, failed);
            }
            catch {
            }
            throw new Error(`角色卡导入回滚不完整，禁止继续激活：${failures.join('; ')}`);
        }
        return staging;
    };
    ctx.effect(() => ctx.tools.register(importTool('rp_card_import_begin', '导入玩家聊天附件用 chat_attachment:{}，多个附件按自然文件名 name 选择。附件即使显示宿主保存路径，仍使用 chat_attachment。source_file 用于工作区文件或玩家在当前文字请求中明确给出的外部绝对路径。两种来源互斥。PNG/JSON 由程序映射、校验、归档与激活。上传本身不授权导入，不使用图片预览或猜路径。显式 merge 和 Markdown/TXT 保留分页审阅与手动 stage/finalize。返回任务及来源证明。', {
        type: 'object',
        properties: {
            source_file: {
                type: 'string'
            },
            chat_attachment: {
                type: 'object', properties: { name: { type: 'string', description: '玩家自然说明的附件文件名；仅一个原件时省略' } },
                additionalProperties: false,
            },
            mode: {
                type: 'string', enum: ['replace', 'merge'], description: '完整新卡默认 replace；仅明确导入补充包时使用 merge'
            },
            request_id: {
                type: 'string', description: '同一 PNG/JSON 导入操作的稳定请求标识；重试原样复用'
            },
        },
        oneOf: [{ required: ['source_file'] }, { required: ['chat_attachment'] }],
        additionalProperties: false,
    }, async (args, exec) => {
        const session = await sessionOf(exec);
        const requestedPath = String(args.source_file ?? '').trim();
        if (!requestedPath)
            return {
                ok: false, error: 'source_file 不能为空'
            };
        if (args.request_id !== undefined && typeof args.request_id !== 'string')
            return { ok: false, error: 'request_id 必须是字符串' };
        if (args.mode === 'merge' && args.request_id !== undefined)
            return { ok: false, error: 'merge 手动导入不接受程序任务 request_id' };
        await deps.beforeWrite?.(exec);
        if (exec.ownedCardImport) {
            const job = exec.ownedCardImport.job;
            assertCardWorkflow(session, { workflowId: job.id, workflowGeneration: job.generation,
                rawSha256: job.source.sha256 });
            exec.ownedCardImport.assertCurrent();
        }
        if (!exec.ownedCardImport && args.mode !== 'merge'
            && !eventsOf(exec.agent?.session).some(e => e.type === 'subagent/descriptor')) {
            let job;
            try {
                job = await beginCardWorkflow(session, 'card-import', requestedPath, exec.agent, args.request_id, exec.callId);
                if (!structuredDriverExecs.has(exec))
                    await deps.inputTransition?.bindJob(session, exec, job);
            }
            catch (error) {
                return {
                    ok: false,
                    error: errorMessage(error)
                };
            }
            if (job.status === 'completed' || job.status === 'failed') {
                return activationReply(session, job);
            }
            if (job.execution === 'spawn') {
                try {
                    await resumeCardWorkflows(session, exec.agent, exec.signal);
                }
                catch (error) {
                    if (!isInlinePending(error))
                        throw error;
                }
                return {
                    ok: true, job: T.branch.get(cardWorkflowKey(job.id)), pending: true
                };
            }
            if (job.execution === 'deterministic' && !structuredDriverExecs.has(exec)) {
                try {
                    await resumeCardWorkflows(session, exec.agent, exec.signal);
                }
                catch (error) {
                    if (!isInlinePending(error))
                        throw error;
                }
                const live = T.branch.get(cardWorkflowKey(job.id));
                if (live?.status === 'completed' || live?.status === 'failed')
                    return activationReply(session, live);
                const pending = live?.status === 'waiting-main';
                return { ok: pending, job: live ?? job, pending };
            }
        }
        const workflow = exec.ownedCardImport?.job ?? activeCardWorkflow(session);
        if (workflow?.kind === 'card-import' && resolve(session.header.cwd, requestedPath) !== workflow.source.sourceFile)
            return {
                ok: false, error: '任务只能读取已冻结的角色卡文件'
            };
        const imports = T.branch.entriesPrefix?.(keyOf(session.id, 'import-'));
        const resumed = workflow ? [...(imports ?? T.branch.entries())].map(([, v]) => v)
            .find(v => v?.sessionId === session.id && v.workflowId === workflow.id && v.importId) : null;
        if (resumed) {
            assertOwnedImportRecord(exec, resumed);
            if (!structuredDriverExecs.has(exec))
                await deps.inputTransition?.bindLegacyRecord?.(session, exec, resumed);
            if (resumed.status === 'active') {
                const pointer = T.branch.get(importActiveKey(session.id));
                if (pointer?.importId === resumed.importId) {
                    const permission = await commitInputActivation(session, resumed, pointer);
                    if (permission)
                        return { ...importSummary(resumed), resumed: true, ...permission };
                }
            }
            return {
                ok: true, ...importSummary(resumed), resumed: true
            };
        }
        let source;
        try {
            source = exec.ownedCardImport?.source ?? readImportSource(session, requestedPath, workflow?.kind === 'card-import' ? workflow.clientRequestId : args.request_id);
        }
        catch (error) {
            return {
                ok: false, error: String(errorMessage(error))
            };
        }
        if (source.sourceBytes > IMPORT_LIMITS.maxBytes)
            return {
                ok: false, error: `角色卡超过 ${IMPORT_LIMITS.maxBytes.toLocaleString()} 字节，拒绝静默截断；请先拆成多个来源文件`
            };
        // Read bytes first so the recorded byte count describes exactly the
        // archived source, not a possibly changed file observed by stat().
        const rawBytes = source.bytes;
        if (rawBytes.length > IMPORT_LIMITS.maxBytes)
            return {
                ok: false, error: `角色卡超过 ${IMPORT_LIMITS.maxBytes.toLocaleString()} 字节，拒绝静默截断；请先拆成多个来源文件`
            };
        let decoded, projected, executionRawSource;
        let nativeTransport;
        try {
            if (['.png', '.json'].includes(source.extension)) {
                decoded = decodeTavernCard(rawBytes, source.extension);
                if (decoded.format === 'json-nexttavern-v1' || readNativeNextTavernAuthorExtensionV1(decoded.document)) {
                    nativeTransport = decoded;
                    const execution = prepareNextTavernExecutionCard(decoded);
                    decoded = execution.decoded;
                    executionRawSource = execution.rawSource;
                    projected = projectStructuredImport({ schemaVersion: 6, normalizer: NEXTTAVERN_IMPORT_NORMALIZER }, decoded);
                }
                else
                    projected = projectTavernCardCompact(decoded);
            }
        }
        catch (error) {
            return {
                ok: false, error: errorMessage(error)
            };
        }
        const docx = source.extension === '.docx';
        const rawSha256 = nativeTransport?.sourceSha256 ?? decoded?.sourceSha256 ?? source.sourceSha256 ?? sha256(rawBytes);
        const rawSource = docx ? await (await import('dsh-nexttavern-anydoc/document-reader')).docxBytesToMarkdown(rawBytes)
            : executionRawSource ?? (decoded ? JSON.stringify(decoded.document, null, 2) : rawBytes.toString('utf8'));
        if (!decoded && !docx && !Buffer.from(rawSource, 'utf8').equals(rawBytes))
            return {
                ok: false, error: '角色卡不是有效 UTF-8；拒绝以替换字符损坏原文'
            };
        if (!decoded && rawSource.length > IMPORT_LIMITS.maxChars)
            return {
                ok: false, error: `角色卡超过 ${IMPORT_LIMITS.maxChars.toLocaleString()} 字符，拒绝静默截断；请先拆成多个来源文件`
            };
        const normalizedSource = projected?.text ?? deescapeMarkdown(rawSource).replace(/\r\n?/g, '\n');
        if (normalizedSource.length > IMPORT_LIMITS.maxChars)
            return {
                ok: false, error: '角色卡投影超过字符上限；拒绝静默截断'
            };
        if (!normalizedSource.trim())
            return {
                ok: false, error: '角色卡规范化后没有任何有效内容，拒绝创建空导入'
            };
        const importId = randomUUID();
        const splitLines = normalizedSource.split('\n');
        const lineCount = splitLines.length - (normalizedSource.endsWith('\n') ? 1 : 0);
        if (lineCount < 1 || lineCount > IMPORT_LIMITS.maxLines)
            return {
                ok: false, error: `角色卡行数超过上限 ${IMPORT_LIMITS.maxLines.toLocaleString()}`
            };
        const lines = splitLines.slice(0, lineCount);
        const lineStarts = [];
        let offset = 0;
        for (let index = 0; index < lineCount; index++) {
            lineStarts.push(offset);
            offset += lines[index].length + (index < lineCount - 1 || normalizedSource.endsWith('\n') ? 1 : 0);
        }
        const headings = lines
            .map((line, index) => ({
            line: index + 1, text: line.trim()
        }))
            .filter((entry) => /^(?:#{1,6}\s+|={2,}.+={2,}$|【.+】$)/.test(entry.text))
            .slice(0, 200);
        // Complete transport commits before its reference becomes visible.
        // Runtime Source reads the execution JSON without touching this file.
        const sourceFilename = source.sourceFilename ?? importedSourceName(session, source.sourcePath, rawSha256, libraryFor(session));
        const transportResource = nativeTransport ? await libraryFor(session).archive({
            name: libraryArchiveName(sourceFilename), type: 'application/json', bytes: rawBytes,
            source: { sessionId: session.id, kind: 'card-import', importId, sha256: rawSha256 }
        }) : undefined;
        if (nativeTransport && !transportResource?.id)
            throw new Error('原生角色卡原件归档未完成');
        const docxResource = docx ? await libraryFor(session).archive({
            name: libraryArchiveName(sourceFilename),
            type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', bytes: rawBytes,
            source: { sessionId: session.id, kind: 'card-import', importId, sha256: rawSha256 }
        }) : undefined;
        const record = {
            schemaVersion: docx ? 7 : nativeTransport ? 6 : decoded ? 5 : 3,
            ...(docxResource ? { originalCardSource: { schemaVersion: 1, encoding: 'nexttavern-original-card-source-v1',
                    resourceId: docxResource.id, sha256: rawSha256, bytes: rawBytes.length },
                extractedSource: { schemaVersion: 1, encoding: 'docx-markdown-v1',
                    sha256: sha256(rawSource), bytes: Buffer.byteLength(rawSource, 'utf8') } } : {}),
            importId,
            workflowId: workflow?.id,
            workflowGeneration: workflow?.generation,
            ...(workflow?.authoringOrigin ? { authoringOrigin: workflow.authoringOrigin } : {}),
            sessionId: session.id,
            sourceFile: source.sourcePath,
            sourceFilename,
            workspaceRoot: source.workspaceRoot,
            sourceBytes: rawBytes.length,
            sourceMtimeMs: source.sourceMtimeMs,
            normalizer: nativeTransport ? NEXTTAVERN_IMPORT_NORMALIZER : decoded ? 'tavern-fields-v2' : IMPORT_NORMALIZER,
            ...(decoded ? { fieldProof: compileTavernFieldCoverage(decoded) } : {}),
            ...(decoded ? { extensionInventory: compileTavernExtensionInventory(decoded) } : {}),
            ...(decoded ? { extensionDeclarations: compileTavernExtensionInventoryV3(decoded) } : {}),
            ...(decoded ? { capabilityReport: compileTavernCapabilityReport(decoded) } : {}),
            ...(decoded
                ? {
                    sourceEnvelope: nativeTransport ? {
                        schemaVersion: 2, extension: '.json', format: 'json-nexttavern-v1',
                        executionSha256: decoded.sourceSha256, executionBytes: Buffer.byteLength(rawSource, 'utf8'),
                        transportSha256: rawSha256, transportBytes: rawBytes.length,
                        transportResourceId: transportResource.id, warnings: projected.warnings,
                    } : {
                        schemaVersion: 1,
                        extension: source.extension,
                        format: decoded.format,
                        base64: rawBytes.toString('base64'),
                        sourceSha256: decoded.sourceSha256,
                        warnings: projected.warnings
                    }
                } : {}),
            mode: args.mode === 'merge' ? 'merge' : 'replace',
            rawSource,
            normalizedSource,
            lines,
            lineStarts,
            rawSha256,
            normalizedSha256: sha256(normalizedSource),
            rawChars: rawSource.length,
            normalizedChars: normalizedSource.length,
            lineCount,
            headings,
            assignments: [],
            readRanges: [],
            nextReadCursor: 1,
            reviewComplete: false,
            status: 'staging',
            createdAt: Date.now(),
        };
        await T.branch.put(importRecordKey(session.id, importId), record);
        if (!structuredDriverExecs.has(exec))
            await deps.inputTransition?.bindLegacyRecord?.(session, exec, record);
        return {
            ok: true, ...importSummary(record, undefined, decoded), headings, nextCursor: 1
        };
    })), 'roleplay: tool rp_card_import_begin');
    ctx.effect(() => ctx.tools.register(importTool('rp_card_import_chunk', '按行分页读取已归档角色卡原文。Markdown/TXT 或自定义语义分类须严格按 nextCursor 从 1 连续读到 null；结构化卡的程序建议映射无需模拟全文审阅。', {
        type: 'object',
        properties: {
            import_id: {
                type: 'string'
            },
            cursor: {
                type: 'number'
            },
            max_lines: {
                type: 'number'
            },
        },
        required: ['import_id', 'cursor'],
        additionalProperties: false,
    }, async (args, exec) => {
        const session = await sessionOf(exec);
        return withImportLock(session.id, args.import_id, async () => {
            const key = importRecordKey(session.id, args.import_id);
            const record = T.branch.get(key);
            if (!record)
                return {
                    ok: false, error: 'import_id 不存在'
                };
            exec.ownedCardImport?.assertCurrent();
            assertOwnedImportRecord(exec, record);
            try {
                assertImportRecordIntegrity(record);
            }
            catch (error) {
                return {
                    ok: false, recoveryRequired: true, error: String(errorMessage(error))
                };
            }
            if (!['staging', 'active'].includes(record.status)) {
                return {
                    ok: false, error: `import 当前状态为 ${String(record.status)}，必须先完成恢复`
                };
            }
            const start = Math.floor(Number(args.cursor));
            if (!Number.isSafeInteger(start) || start < 1 || start > record.lineCount) {
                return {
                    ok: false, error: `cursor 必须是 1-${record.lineCount} 的整数`
                };
            }
            const maxLines = Math.min(300, Math.max(20, Math.floor(Number(args.max_lines) || 160)));
            const end = Math.min(record.lineCount, start + maxLines - 1);
            const priorRead = (record.readRanges ?? []).find((range) => range.startLine === start && range.endLine === end);
            const historicalRetry = record.status === 'staging' && record.reviewComplete !== true && start !== record.nextReadCursor && priorRead;
            if (record.status === 'staging' && record.reviewComplete !== true && start !== record.nextReadCursor && !historicalRetry) {
                return {
                    ok: false, error: `首次审阅不得跳页；下一块必须从 cursor=${record.nextReadCursor} 开始`
                };
            }
            const responseNextCursor = historicalRetry
                ? record.nextReadCursor
                : end < record.lineCount ? end + 1 : null;
            let saved = record;
            if (record.status === 'staging' && record.reviewComplete !== true && !historicalRetry) {
                saved = cloneRecord(record);
                saved.readRanges = [
                    ...(record.readRanges ?? []),
                    {
                        startLine: start, endLine: end, sourceSha256: record.normalizedSha256, readAt: Date.now()
                    }
                ];
                saved.nextReadCursor = responseNextCursor;
                saved.reviewComplete = responseNextCursor === null;
                saved.updatedAt = Date.now();
                await T.branch.put(key, saved);
            }
            const numberedText = record.lines
                .slice(start - 1, end)
                .map((line, index) => `${start + index}\t${line}`)
                .join('\n');
            return {
                ok: true,
                importId: record.importId,
                startLine: start,
                endLine: end,
                numberedText: fenceCardContent(numberedText, 'source'),
                nextCursor: responseNextCursor,
                reviewComplete: saved.reviewComplete === true,
                normalizedSha256: record.normalizedSha256,
            };
        });
    })), 'roleplay: tool rp_card_import_chunk');
    const IMPORT_TARGETS = new Set([
        'card',
        'worldbook',
        'status',
        'core-setting',
        'plot-guidance',
        'rule-narrative',
        'rule-reply',
        'rule-style',
        'opening',
        'beauty-css',
        'beauty-js',
        'beauty-regex',
        'archive-only',
    ]);
    ctx.effect(() => ctx.tools.register(importTool('rp_card_import_stage', '提交角色卡分类元数据与原文行跨度。schema-v5 结构化卡的 use_suggested 使用程序字段证明；Markdown/TXT 和自定义映射须先读完全文。resource_title 可为资源库指定易辨认的主题名称；这不是修改角色名字。禁止传 content/正则正文，后端只从 sourceSpans 原样物化。可分批追加，纠错时 replace_all=true。\n' + CARD_CLASSIFICATION_GUIDE, {
        type: 'object',
        properties: {
            import_id: {
                type: 'string'
            },
            resource_title: {
                type: 'string', maxLength: 90, description: 'LLM 读完后给整本书起的主题名称，不含扩展名；仅影响资源显示和下载文件名，原卡字节与人设不变。'
            },
            replace_all: {
                type: 'boolean'
            },
            use_suggested: {
                type: 'boolean', description: '仅当 PNG/JSON 完整审阅确认字段分类符合语义时设 true；字段混合多个模块时用 assignments 细分完整原文跨度。'
            },
            assignments: {
                type: 'array',
                items: {
                    type: 'object',
                    properties: {
                        target: {
                            type: 'string',
                            enum: [...IMPORT_TARGETS],
                            description: '人物用 card；常驻世界基础、核心威胁和长期矛盾用 core-setting；路线、触发条件与可能结局用 plot-guidance（不是已发生剧情）；被动可查的地点/势力/概念条目用 worldbook；状态模板用 status；叙事/回复/文风要求与完整写作样本分别用 rule-narrative/rule-reply/rule-style；开场用 opening；美化用 beauty-css/beauty-js/beauty-regex；其余原文用 archive-only。不得把完整样本压缩为风格关键词。'
                        },
                        id: {
                            type: 'string'
                        },
                        name: {
                            type: 'string'
                        },
                        kind: {
                            type: 'string'
                        },
                        locked: {
                            type: 'boolean'
                        },
                        secondary: {
                            type: 'boolean'
                        },
                        aliases: {
                            type: 'array',
                            items: {
                                type: 'string'
                            }
                        },
                        keywords: {
                            type: 'array',
                            items: {
                                type: 'string'
                            }
                        },
                        triggers: {
                            type: 'array',
                            items: {
                                type: 'string'
                            }
                        },
                        priority: {
                            type: 'number'
                        },
                        token_budget: {
                            type: 'number'
                        },
                        always_on: {
                            type: 'boolean'
                        },
                        order: {
                            type: 'number'
                        },
                        merge_group: {
                            type: 'string'
                        },
                        reuse_reason: {
                            type: 'string'
                        },
                        sourceSpans: {
                            type: 'array',
                            items: {
                                type: 'object',
                                properties: {
                                    startLine: {
                                        type: 'number'
                                    },
                                    endLine: {
                                        type: 'number'
                                    }
                                },
                                required: ['startLine', 'endLine'],
                                additionalProperties: false
                            }
                        },
                    },
                    required: ['target', 'sourceSpans'],
                    additionalProperties: false,
                },
            },
        },
        required: ['import_id'],
        additionalProperties: false,
    }, async (args, exec) => {
        const session = await sessionOf(exec);
        return withImportLock(session.id, args.import_id, async () => {
            const key = importRecordKey(session.id, args.import_id);
            const record = T.branch.get(key);
            if (!record || record.status !== 'staging')
                return {
                    ok: false, error: 'import_id 不存在或已结束 staging'
                };
            exec.ownedCardImport?.assertCurrent();
            assertOwnedImportRecord(exec, record);
            let stagedProjection;
            try {
                assertImportRecordIntegrity(record, (_decoded, _data, projection) => { stagedProjection = projection; });
            }
            catch (error) {
                return {
                    ok: false, recoveryRequired: true, error: String(errorMessage(error))
                };
            }
            const deterministicSuggested = (record.schemaVersion === 5 && record.normalizer === 'tavern-fields-v2'
                || record.schemaVersion === 6 && record.normalizer === NEXTTAVERN_IMPORT_NORMALIZER) && record.fieldProof !== undefined
                && args.use_suggested === true;
            try {
                if (!deterministicSuggested)
                    assertReviewProof(record);
            }
            catch (error) {
                return {
                    ok: false, error: String(errorMessage(error))
                };
            }
            const incoming = [];
            try {
                let suggestedSha256;
                if (args.use_suggested === true) {
                    if (!record.sourceEnvelope)
                        throw new Error('只有结构化 PNG/JSON 原件支持建议映射');
                    const suggested = stagedProjection.assignments;
                    if (deterministicSuggested)
                        suggestedSha256 = sha256(stableJson(suggested));
                    args = {
                        ...args, replace_all: true, assignments: suggested
                    };
                }
                if (!Array.isArray(args.assignments))
                    throw new Error('assignments 必须是数组');
                // Validate aggregate payload size before slicing/hashing spans;
                // otherwise thousands of repeated whole-card secondary spans can
                // monopolize the process even though their count is bounded.
                assertAssignmentBudget(args.assignments);
                assertReferenceBudget(record, args.assignments);
                for (const raw of args.assignments ?? []) {
                    const target = String(raw.target ?? '');
                    if (!IMPORT_TARGETS.has(target))
                        return {
                            ok: false, error: `未知 target: ${target}`
                        };
                    const sourceSpans = normalizeSourceSpans(raw.sourceSpans, record.lineCount);
                    if (!sourceSpans.length)
                        return {
                            ok: false, error: `${target} 缺少 sourceSpans`
                        };
                    const secondary = raw.secondary === true;
                    const reuseReason = String(raw.reuse_reason ?? '').trim();
                    if (secondary && target === 'archive-only')
                        return {
                            ok: false, error: 'archive-only 不能标记为 secondary'
                        };
                    if (secondary && !reuseReason)
                        return {
                            ok: false, error: `${target} 的 secondary 复用必须填写 reuse_reason`
                        };
                    let id;
                    let kind = raw.kind === undefined ? undefined : String(raw.kind);
                    if (target === 'card') {
                        kind = kind === 'user' ? 'user' : 'npc';
                        id = kind === 'user' ? 'user' : stableImportId(raw.id ?? raw.name);
                    }
                    else if (target === 'worldbook') {
                        id = stableImportId(raw.id ?? raw.name);
                    }
                    else if (raw.id !== undefined) {
                        id = stableImportId(raw.id);
                    }
                    const finiteNumber = (value, fallback, minimum, maximum) => {
                        const parsed = Number(value);
                        return Number.isFinite(parsed) ? Math.min(maximum, Math.max(minimum, parsed)) : fallback;
                    };
                    const assignment = {
                        target,
                        ...(id ? {
                            id
                        } : {}),
                        ...(raw.name === undefined ? {} : {
                            name: String(raw.name).trim()
                        }),
                        ...(kind === undefined ? {} : {
                            kind
                        }),
                        locked: raw.locked === true,
                        secondary,
                        ...(reuseReason ? {
                            reuse_reason: reuseReason
                        } : {}),
                        ...(raw.merge_group === undefined ? {} : {
                            merge_group: String(raw.merge_group).trim()
                        }),
                        aliases: Array.isArray(raw.aliases) ? raw.aliases.map(String) : [],
                        keywords: Array.isArray(raw.keywords) ? raw.keywords.map(String) : [],
                        triggers: Array.isArray(raw.triggers) ? raw.triggers.map(String) : [],
                        priority: finiteNumber(raw.priority, 0, -1000000, 1000000),
                        token_budget: finiteNumber(raw.token_budget, 0, 0, 10000000),
                        always_on: raw.always_on === true,
                        order: finiteNumber(raw.order, sourceSpans[0].startLine, -1000000000, 1000000000),
                        sourceSpans,
                        sourceSha256: sha256(spanText(record, sourceSpans)),
                        stagedAt: Date.now(),
                    };
                    incoming.push(assignment);
                }
                const assignments = args.replace_all === true ? incoming : [...(record.assignments ?? []), ...incoming];
                assertAssignmentBudget(assignments);
                assertReferenceBudget(record, assignments);
                validateAssignmentIdentities(assignments);
                const resourceTitle = args.resource_title === undefined ? record.resourceTitle : String(args.resource_title).normalize('NFC').trim();
                if (args.resource_title !== undefined && (!resourceTitle || resourceTitle.length > 90))
                    throw new Error('资源主题名称需为 1 至 90 字符');
                const next = {
                    ...cloneRecord(record),
                    assignments,
                    assignmentProof: deterministicSuggested ? {
                        schemaVersion: 1, kind: 'deterministic-suggested',
                        sourceSha256: record.rawSha256, normalizedSha256: record.normalizedSha256,
                        suggestedSha256: suggestedSha256, stagedSha256: deterministicAssignmentHash(assignments),
                    } : undefined,
                    ...(resourceTitle ? {
                        resourceTitle
                    } : {}),
                    updatedAt: Date.now()
                };
                await T.branch.put(key, next);
                const coverage = importCoverage(next);
                return {
                    ok: true,
                    importId: next.importId,
                    assignmentCount: next.assignments.length,
                    coverage: coverage.coverage,
                    coveredLines: coverage.coveredLines,
                    sourceLines: coverage.sourceLines,
                    coveredChars: coverage.coveredChars,
                    sourceChars: coverage.sourceChars,
                    uncoveredRanges: coverage.uncoveredRanges.slice(0, 40),
                    overlapRanges: coverage.overlapRanges.slice(0, 40),
                };
            }
            catch (error) {
                return {
                    ok: false, error: String(errorMessage(error))
                };
            }
        });
    })), 'roleplay: tool rp_card_import_stage');
    ctx.effect(() => ctx.tools.register(importTool('rp_card_import_finalize', '校验连续全文审阅或版本化程序字段证明，并确认投影字符 100% 已分类后以回滚日志激活；遗漏、重叠、跨度哈希变化或写后校验失败都会拒绝提交。', {
        type: 'object',
        properties: {
            import_id: {
                type: 'string'
            },
            expected_sha256: {
                type: 'string'
            },
        },
        required: ['import_id', 'expected_sha256'],
        additionalProperties: false,
    }, async (args, exec) => {
        const session = await sessionOf(exec);
        return withImportLock(session.id, args.import_id, async () => {
            const key = importRecordKey(session.id, args.import_id);
            let record = T.branch.get(key);
            if (!record)
                return {
                    ok: false, error: 'import_id 不存在'
                };
            exec.ownedCardImport?.assertCurrent();
            assertOwnedImportRecord(exec, record);
            let checkedDecoded;
            let checkedProjection;
            try {
                assertImportRecordIntegrity(record, (decoded, _data, projection) => {
                    checkedDecoded = decoded;
                    checkedProjection = projection;
                });
            }
            catch (error) {
                return {
                    ok: false, recoveryRequired: true, error: String(errorMessage(error))
                };
            }
            if (record.status === 'active') {
                if (String(args.expected_sha256).toLowerCase() !== String(record.normalizedSha256).toLowerCase()) {
                    return {
                        ok: false, error: 'import_id 已激活，但 expected_sha256 不匹配'
                    };
                }
                const pointer = T.branch.get(importActiveKey(session.id));
                if (pointer?.importId !== record.importId) {
                    return {
                        ok: true,
                        idempotent: true,
                        current: false,
                        ...importSummary(record, undefined, checkedDecoded),
                        ...(record.activation?.summary ?? {})
                    };
                }
                if (!record.activation || typeof record.activation.transactionId !== 'string'
                    || !Array.isArray(record.activation.writeDigests) || record.activation.writeDigests.length === 0) {
                    return {
                        ok: false, recoveryRequired: true, error: 'active import record 缺少完整激活证明'
                    };
                }
                if (pointer?.normalizedSha256 !== record.normalizedSha256
                    || pointer?.transactionId !== record.activation.transactionId) {
                    return {
                        ok: false, recoveryRequired: true, error: '活动导入指针与 active import record 不一致'
                    };
                }
                try {
                    assertAssignmentBudget(record.assignments ?? []);
                    assertReferenceBudget(record, record.assignments ?? []);
                    validateAssignmentIdentities(record.assignments ?? []);
                    for (const assignment of record.assignments ?? []) {
                        const normalized = normalizeSourceSpans(assignment.sourceSpans, record.lineCount);
                        if (stableJson(normalized) !== stableJson(assignment.sourceSpans))
                            throw new Error('active sourceSpans 非规范');
                        const digest = sha256(spanText(record, normalized));
                        if (digest !== assignment.sourceSha256 || digest !== assignment.materializedSha256) {
                            throw new Error(`${assignment.target} 的 active 来源哈希不一致`);
                        }
                    }
                }
                catch (error) {
                    return {
                        ok: false, recoveryRequired: true, error: String(errorMessage(error))
                    };
                }
                const currentCoverage = importCoverage(record);
                const currentCoverageSha256 = recordSha256(currentCoverage);
                if (pointer?.coverageSha256 !== currentCoverageSha256
                    || (record.coverage !== undefined && recordSha256(record.coverage) !== currentCoverageSha256)) {
                    return {
                        ok: false, recoveryRequired: true, error: '活动导入覆盖率证明与当前 assignments 不一致'
                    };
                }
                for (const digest of record.activation.writeDigests) {
                    const table = importTableByName[digest.tableName];
                    if (!table || recordSha256(table.get(digest.key)) !== digest.sha256) {
                        return {
                            ok: false,
                            recoveryRequired: true,
                            error: `已激活材料校验失败：${digest.tableName}:${digest.key}`
                        };
                    }
                }
                const permission = await commitInputActivation(session, record, pointer);
                return {
                    idempotent: true, current: true,
                    ...importSummary(record, undefined, checkedDecoded),
                    ...(record.activation.summary ?? {}),
                    ...await replayArchive(session, record),
                    ...(permission ?? { ok: true })
                };
            }
            if (record.status === 'committing' || record.status === 'recovery-required') {
                try {
                    record = await restoreImportTransaction(session.id, key, record);
                    assertImportRecordIntegrity(record, (decoded, _data, projection) => {
                        checkedDecoded = decoded;
                        checkedProjection = projection;
                    });
                }
                catch (error) {
                    return {
                        ok: false, recoveryRequired: true, error: String(errorMessage(error))
                    };
                }
            }
            if (record.status !== 'staging')
                return {
                    ok: false, error: `import 当前状态为 ${String(record.status)}，不能激活`
                };
            try {
                assertAssignmentBudget(record.assignments ?? []);
                assertReferenceBudget(record, record.assignments ?? []);
                // Re-normalize from the durable record at the commit boundary;
                // a hand-edited/corrupt record must never reach spanText().
                for (const assignment of record.assignments ?? []) {
                    const normalized = normalizeSourceSpans(assignment.sourceSpans, record.lineCount);
                    if (stableJson(normalized) !== stableJson(assignment.sourceSpans)) {
                        throw new Error('sourceSpans 未按规范排序或包含重复跨度');
                    }
                }
            }
            catch (error) {
                return {
                    ok: false, recoveryRequired: true, error: String(errorMessage(error))
                };
            }
            try {
                if (!record.assignmentProof)
                    assertReviewProof(record);
            }
            catch (error) {
                return {
                    ok: false, recoveryRequired: true, error: String(errorMessage(error))
                };
            }
            if (String(args.expected_sha256).toLowerCase() !== String(record.normalizedSha256).toLowerCase()) {
                return {
                    ok: false, error: '来源 SHA-256 不匹配，拒绝对变化后的原卡提交旧分类'
                };
            }
            if (!(record.assignments ?? []).some((assignment) => assignment.target !== 'archive-only')) {
                return {
                    ok: false, error: '全部原文均被归入 archive-only；至少需要一个可用角色卡/世界书/规则/开场栏目'
                };
            }
            try {
                validateAssignmentIdentities(record.assignments ?? []);
                for (const assignment of record.assignments ?? []) {
                    const materializedSha256 = sha256(spanText(record, assignment.sourceSpans));
                    if (materializedSha256 !== assignment.sourceSha256) {
                        return {
                            ok: false, error: `${assignment.target} 的 sourceSpans 哈希已变化，拒绝激活`
                        };
                    }
                }
            }
            catch (error) {
                return {
                    ok: false, error: String(errorMessage(error))
                };
            }
            const coverage = importCoverage(record);
            if (coverage.uncovered.length || coverage.overlaps.length || coverage.coveredChars !== coverage.sourceChars) {
                return {
                    ok: false,
                    error: `导入覆盖率 ${(coverage.coverage * 100).toFixed(2)}%，未达到原文字符 100%`,
                    uncoveredRanges: coverage.uncoveredRanges.slice(0, 200),
                    overlapRanges: coverage.overlapRanges.slice(0, 200),
                    coveredChars: coverage.coveredChars,
                    sourceChars: coverage.sourceChars,
                };
            }
            // Materialize in source order. `order` is descriptive metadata and
            // must not let the model rearrange the author's paragraphs inside
            // a card/rule/status/opening assembled from multiple assignments.
            const assignments = [...record.assignments]
                .sort((left, right) => left.sourceSpans[0].startLine - right.sourceSpans[0].startLine || Number(left.order) - Number(right.order));
            const cards = new Map();
            const worldbook = new Map();
            const rules = Object.fromEntries(RULE_TEXT_FIELDS.map(field => [field, []]));
            const ruleSources = Object.fromEntries(RULE_TEXT_FIELDS.map(field => [field, []]));
            const status = [];
            const statusSources = [];
            const opening = [];
            const openingSources = [];
            const archiveSources = [];
            const beauty = {
                css: [], js: [], regexRules: [], sources: []
            };
            const structuredDecoded = checkedDecoded;
            const tavernProjection = checkedProjection ?? null;
            const portable = structuredDecoded && isNextTavernCardDocument(structuredDecoded.document)
                ? structuredDecoded.document.data : undefined;
            const portableCardsById = new Map(portable?.cards.map((row, index) => [
                row.kind === 'user' ? 'user' : `${tavernProjection.cardId}-card-${index}`, row
            ]));
            const portableWorldbookById = new Map(portable?.worldbook.map((row, index) => [
                `${tavernProjection.cardId}-worldbook-${index}`, row
            ]));
            const tavernWorldbookById = new Map();
            for (const entry of tavernProjection?.worldbook ?? []) {
                if (!tavernWorldbookById.has(entry.id))
                    tavernWorldbookById.set(entry.id, entry);
            }
            try {
                for (const assignment of assignments) {
                    const content = spanText(record, assignment.sourceSpans);
                    const source = sourceDescriptor(record, assignment);
                    if (assignment.target === 'card') {
                        const id = assignment.kind === 'user' ? 'user' : assignment.id;
                        const list = cards.get(id) ?? [];
                        list.push({
                            ...assignment, content, source
                        });
                        cards.set(id, list);
                    }
                    else if (assignment.target === 'worldbook') {
                        const list = worldbook.get(assignment.id) ?? [];
                        list.push({
                            ...assignment, content, source
                        });
                        worldbook.set(assignment.id, list);
                    }
                    else if (assignment.target === 'status') {
                        status.push({
                            ...assignment, content
                        });
                        statusSources.push(source);
                    }
                    else if (RULE_IMPORT_FIELDS[assignment.target]) {
                        const field = RULE_IMPORT_FIELDS[assignment.target];
                        rules[field].push({
                            ...assignment, content
                        });
                        ruleSources[field].push(source);
                    }
                    else if (assignment.target === 'opening') {
                        opening.push({
                            ...assignment, content
                        });
                        openingSources.push(source);
                    }
                    else if (assignment.target === 'beauty-css') {
                        const cssSyntax = content.replace(/\/\*[\s\S]*?\*\/|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'/g, '');
                        if (/<\/?(?:section|div|article|aside|main|table|details|span|p|body|html|svg|script)\b[^>]*>/i.test(cssSyntax))
                            throw new Error('beauty-css 包含 HTML 结构。状态栏模板及配套 CSS 必须归入 status；请调整 sourceSpans 分类后重新 finalize，原文不能改写。');
                        beauty.css.push({
                            ...assignment, content
                        });
                        beauty.sources.push({
                            kind: 'css', ...source
                        });
                    }
                    else if (assignment.target === 'beauty-js') {
                        beauty.js.push({
                            ...assignment, content
                        });
                        beauty.sources.push({
                            kind: 'js', ...source
                        });
                    }
                    else if (assignment.target === 'beauty-regex') {
                        const parsed = parseRegexRules(content);
                        beauty.regexRules.push(...parsed.map((rule) => ({
                            ...rule, source
                        })));
                        beauty.sources.push({
                            kind: 'regex', ...source
                        });
                    }
                    else if (assignment.target === 'archive-only') {
                        archiveSources.push({
                            ...source,
                            ...(assignment.name ? {
                                name: assignment.name
                            } : {})
                        });
                    }
                }
            }
            catch (error) {
                return {
                    ok: false, error: String(errorMessage(error))
                };
            }
            const writes = [];
            const writeKeys = new Set();
            const addWrite = (tableName, entryKey, next) => {
                if (portable) {
                    const rowId = entryKey.slice(session.id.length + 2);
                    const fields = tableName === 'cards' ? portableCardsById.get(rowId)
                        : tableName === 'worldbook' ? portableWorldbookById.get(rowId)
                            : tableName === 'rules' ? portable.rules : tableName === 'status' && rowId === 'spec' ? portable.status
                                : tableName === 'opening' ? portable.opening : undefined;
                    if (fields) {
                        const author = portableNextTavernAuthorFields(fields);
                        const materialized = next;
                        if (record.mode === 'merge' && materialized) {
                            // The transaction owns merged bodies and local receipts.
                            // Portable metadata fills author fields, never rewinds the
                            // result to the incoming fragment or its foreign sources.
                            const mergedFields = tableName === 'cards' ? ['content', 'locked']
                                : tableName === 'worldbook' ? ['content', 'aliases', 'keywords', 'triggers', 'priority', 'tokenBudget', 'alwaysOn', 'locked']
                                    : tableName === 'rules' ? RULE_TEXT_FIELDS
                                        : tableName === 'status' ? ['text', 'templateHtml'] : ['text'];
                            for (const field of mergedFields)
                                delete author[field];
                            if (tableName === 'rules' && author.beauty)
                                author.beauty = {
                                    ...author.beauty,
                                    ...materialized.beauty
                                };
                        }
                        if (tableName === 'rules' && author.beauty && record.mode !== 'merge')
                            author.beauty = {
                                ...author.beauty,
                                sources: materialized?.beauty?.sources ?? []
                            };
                        next = { ...materialized, ...author };
                    }
                }
                const table = importTableByName[tableName];
                const identity = `${tableName}:${entryKey}`;
                if (!table || writeKeys.has(identity))
                    throw new Error(`重复事务写目标：${identity}`);
                writeKeys.add(identity);
                writes.push({
                    tableName,
                    table,
                    key: entryKey,
                    prev: cloneRecord(table.get(entryKey)),
                    next: cloneRecord(next),
                });
            };
            // An assignment may itself contain multiple non-contiguous spans.
            // Sorting assignments by their first span is insufficient when
            // another assignment is interleaved between two of those spans;
            // flatten and sort every fragment so the materialized text always
            // follows the author's source order.
            const joinImported = (parts) => parts
                .flatMap((part, partIndex) => {
                if (typeof part === 'string')
                    return [
                        {
                            startLine: partIndex, endLine: partIndex, text: part
                        }
                    ];
                return (part?.sourceSpans ?? []).map((span, spanIndex) => ({
                    startLine: span.startLine,
                    endLine: span.endLine,
                    partIndex,
                    spanIndex,
                    text: spanText(record, [span]),
                }));
            })
                .sort((left, right) => left.startLine - right.startLine || left.endLine - right.endLine || Number(left.partIndex) - Number(right.partIndex)
                || Number(left.spanIndex) - Number(right.spanIndex))
                .map((part) => part.text)
                .join('');
            const mergeText = (previous, added) => {
                const before = String(previous ?? '');
                const after = String(added ?? '');
                if (!before)
                    return after;
                if (!after)
                    return before;
                return `${before}${before.endsWith('\n') || after.startsWith('\n') ? '' : '\n'}${after}`;
            };
            const mergeUniqueStrings = (...groups) => [
                ...new Set(groups.flat().filter((value) => value !== undefined
                    && value !== null).map(String))
            ];
            const atSeq = lastSeq(session);
            const replaceMode = record.mode !== 'merge';
            if (portable) {
                // Empty author bodies still describe real rows. The portable
                // document, rather than invented source text, owns their fields.
                portable.cards.forEach((row, index) => {
                    const id = row.kind === 'user' ? 'user' : `${tavernProjection.cardId}-card-${index}`;
                    if (!cards.has(id))
                        cards.set(id, []);
                });
                portable.worldbook.forEach((_, index) => {
                    const id = `${tavernProjection.cardId}-worldbook-${index}`;
                    if (!worldbook.has(id))
                        worldbook.set(id, []);
                });
            }
            try {
                for (const [id, pieces] of cards) {
                    const entryKey = keyOf(session.id, id);
                    const prev = cloneRecord(T.cards.get(entryKey));
                    const importedContent = joinImported(pieces);
                    const importedSources = pieces.map((piece) => piece.source);
                    addWrite('cards', entryKey, {
                        schemaVersion: 1,
                        ...(replaceMode ? {} : prev ?? {}),
                        id,
                        name: String(pieces[0]?.name || prev?.name || id),
                        kind: pieces[0]?.kind === 'user' ? 'user' : 'npc',
                        content: replaceMode ? importedContent : mergeText(prev?.content, importedContent),
                        locked: (!replaceMode && prev?.locked === true) || pieces.some((piece) => piece.locked === true),
                        version: (Number(prev?.version) || 0) + 1,
                        updatedAtSeq: atSeq,
                        importId: record.importId,
                        sources: replaceMode ? importedSources : [...(prev?.sources ?? []), ...importedSources],
                        // In merge mode the new fragment is source-verified, but it
                        // cannot retroactively certify pre-existing agent-authored
                        // text that had no source provenance.
                        verified: replaceMode || !prev || prev.verified === true,
                    });
                }
                for (const [id, pieces] of worldbook) {
                    const entryKey = keyOf(session.id, id);
                    const prev = cloneRecord(T.worldbook.get(entryKey));
                    const first = pieces[0] ?? {};
                    const importedContent = joinImported(pieces);
                    const importedSources = pieces.map((piece) => piece.source);
                    const tavernEntry = tavernWorldbookById.get(id);
                    addWrite('worldbook', entryKey, {
                        schemaVersion: 1,
                        ...(replaceMode ? {} : prev ?? {}),
                        id,
                        kind: first.kind || prev?.kind || 'term',
                        name: String(first.name || prev?.name || id),
                        aliases: mergeUniqueStrings(replaceMode ? [] : prev?.aliases ?? [], pieces.flatMap((piece) => piece.aliases ?? [])),
                        keywords: mergeUniqueStrings(replaceMode ? [] : prev?.keywords ?? [], pieces.flatMap((piece) => piece.keywords ?? [])),
                        triggers: mergeUniqueStrings(replaceMode ? [] : prev?.triggers ?? [], pieces.flatMap((piece) => piece.triggers ?? [])),
                        priority: Math.max(replaceMode ? 0 : Number(prev?.priority) || 0, ...pieces.map((piece) => Number(piece.priority) || 0)),
                        tokenBudget: Math.max(replaceMode ? 0 : Number(prev?.tokenBudget) || 0, ...pieces.map((piece) => Number(piece.token_budget) || 0), 400),
                        alwaysOn: (!replaceMode && prev?.alwaysOn === true) || pieces.some((piece) => piece.always_on === true),
                        content: replaceMode ? importedContent : mergeText(prev?.content, importedContent),
                        locked: (!replaceMode && prev?.locked === true) || pieces.some((piece) => piece.locked === true),
                        version: (Number(prev?.version) || 0) + 1,
                        updatedAtSeq: atSeq,
                        importId: record.importId,
                        sources: replaceMode ? importedSources : [...(prev?.sources ?? []), ...importedSources],
                        ...(tavernEntry
                            ? {
                                enabled: tavernEntry.enabled,
                                tavern: tavernEntry,
                            } : {}),
                        verified: replaceMode || !prev || prev.verified === true,
                    });
                }
                if (replaceMode) {
                    const prefix = `${session.id}__`;
                    for (const [existingKey, existing] of recordsAtPrefix(T.cards, prefix)) {
                        if (!existing)
                            continue;
                        if (!cards.has(existingKey.slice(prefix.length)))
                            addWrite('cards', existingKey, undefined);
                    }
                    for (const [existingKey, existing] of recordsAtPrefix(T.worldbook, prefix)) {
                        if (!existing)
                            continue;
                        if (!worldbook.has(existingKey.slice(prefix.length)))
                            addWrite('worldbook', existingKey, undefined);
                    }
                }
                const previousRules = cloneRecord(T.rules.get(keyOf(session.id, 'spec')));
                const previousBeauty = previousRules?.beauty ?? {};
                const { sources: _foreignBeautySources, ...portableBeauty } = portable?.rules.beauty ?? {};
                // Native author regex entries remain open DATA. Only the array
                // container is required by merge; Reader owns executable rules.
                if (portable?.rules.beauty?.regexRules !== undefined
                    && !Array.isArray(portable.rules.beauty.regexRules))
                    throw new Error('Native beauty.regexRules 必须是数组；原件已保留，请修正该字段后重新导入');
                if (!replaceMode && previousBeauty.regexRules !== undefined && !Array.isArray(previousBeauty.regexRules))
                    throw new Error('当前 beauty.regexRules 不是数组，无法合并；请在编辑界面修正后重试，原记录未改写');
                const newRuleText = Object.fromEntries(RULE_TEXT_FIELDS.map(field => [field, joinImported(rules[field])]));
                const nextBeauty = {
                    ...(replaceMode ? {} : previousBeauty),
                    ...portableBeauty,
                    regexRules: replaceMode
                        ? portable?.rules.beauty?.regexRules ?? beauty.regexRules
                        : [...(previousBeauty.regexRules ?? []), ...(portable?.rules.beauty?.regexRules ?? beauty.regexRules)],
                    css: replaceMode ? joinImported(beauty.css) : mergeText(previousBeauty.css, joinImported(beauty.css)),
                    js: replaceMode ? joinImported(beauty.js) : mergeText(previousBeauty.js, joinImported(beauty.js)),
                    sources: replaceMode
                        ? beauty.sources
                        : [...(previousBeauty.sources ?? []), ...beauty.sources],
                };
                const previousRuleSources = previousRules?.sources ?? {};
                const nextRules = {
                    schemaVersion: 1,
                    ...(replaceMode ? {} : previousRules ?? {}),
                    ...Object.fromEntries(RULE_TEXT_FIELDS.filter(field => replaceMode || newRuleText[field]).map(field => [field, replaceMode ? newRuleText[field] : mergeText(previousRules?.[field], newRuleText[field])])),
                    beauty: nextBeauty,
                    sources: {
                        ...Object.fromEntries(RULE_TEXT_FIELDS.map(field => [
                            field,
                            replaceMode ? ruleSources[field] : [...(previousRuleSources[field] ?? []), ...ruleSources[field]]
                        ])),
                        archiveOnly: replaceMode ? archiveSources : [...(previousRuleSources.archiveOnly ?? []), ...archiveSources],
                    },
                    importId: record.importId,
                    verified: replaceMode || !previousRules || previousRules.verified === true,
                    updatedAt: Date.now(),
                    updatedAtSeq: atSeq,
                };
                addWrite('rules', keyOf(session.id, 'spec'), nextRules);
                const previousStatus = cloneRecord(T.status.get(keyOf(session.id, 'spec')));
                const importedStatus = joinImported(status);
                if (importedStatus || portable?.status) {
                    const headings = [...record.normalizedSource.matchAll(/^(#{1,6})[ \t]+(.+)$/gm)];
                    for (let index = 0; index < headings.length; index++) {
                        const heading = headings[index];
                        if (!/(?:状态栏|\bstatus(?:\s+(?:panel|bar))?\b)/i.test(heading[2]))
                            continue;
                        const end = headings.slice(index + 1).find(row => row[1].length <= heading[1].length)?.index ?? record.normalizedSource.length;
                        const assets = cardCodeBlocks(record.normalizedSource.slice(heading.index, end)).blocks;
                        for (const asset of assets)
                            if (asset.language === 'css' && asset.code.trim() && !importedStatus.includes(asset.code.trim())) {
                                throw new Error('状态栏章节的配套 CSS 未归入 status；请补齐 status 的 sourceSpans，不要将它仅归入 beauty-css 或 archive-only。');
                            }
                    }
                    // Source spans stay verbatim. Validate the assembled render assets
                    // before committing any writes; prose-only legacy rules remain valid.
                    if (/<\/?[a-z][^>]*>|^ {0,3}(?:`{3,}|~{3,})(?:html|css)\b/im.test(importedStatus)) {
                        const rendering = statusTemplateDiagnostics(importedStatus);
                        if (!rendering.renderable)
                            throw new Error(rendering.errors.join('；') + '；请补齐 status 的来源跨度，不要改写原卡。');
                    }
                    addWrite('status', keyOf(session.id, 'spec'), {
                        ...(replaceMode ? {} : previousStatus ?? {}),
                        text: replaceMode ? importedStatus : mergeText(previousStatus?.text, importedStatus),
                        templateHtml: replaceMode ? importedStatus
                            : mergeText(previousStatus?.templateHtml, portable?.status?.templateHtml ?? importedStatus),
                        sources: replaceMode ? statusSources : [...(previousStatus?.sources ?? []), ...statusSources],
                        importId: record.importId,
                        verified: replaceMode || !previousStatus || previousStatus.verified === true,
                        updatedAt: Date.now(),
                        updatedAtSeq: atSeq,
                    });
                }
                else if (replaceMode && previousStatus) {
                    addWrite('status', keyOf(session.id, 'spec'), undefined);
                }
                const previousPanel = cloneRecord(T.status.get(keyOf(session.id, 'panel')));
                if (replaceMode && previousPanel)
                    addWrite('status', keyOf(session.id, 'panel'), undefined);
                const previousOpening = cloneRecord(T.opening.get(keyOf(session.id, 'scene')));
                const importedOpening = joinImported(opening);
                if (importedOpening || portable?.opening) {
                    addWrite('opening', keyOf(session.id, 'scene'), {
                        ...(replaceMode ? {} : previousOpening ?? {}),
                        text: replaceMode ? importedOpening : mergeText(previousOpening?.text, importedOpening),
                        sources: replaceMode ? openingSources : [...(previousOpening?.sources ?? []), ...openingSources],
                        importId: record.importId,
                        verified: replaceMode || !previousOpening || previousOpening.verified === true,
                        updatedAt: Date.now(),
                        updatedAtSeq: atSeq,
                    });
                }
                else if (replaceMode && previousOpening) {
                    addWrite('opening', keyOf(session.id, 'scene'), undefined);
                }
                if (portable?.settings) {
                    const settingsKey = keyOf(session.id, 'settings');
                    const previousSettings = replaceMode ? {} : cloneRecord(T.branch.get(settingsKey)) ?? {};
                    addWrite('branch', settingsKey, { ...previousSettings, schemaVersion: 1,
                        ...portableNextTavernAuthorFields(portable.settings) });
                }
                const activeKey = importActiveKey(session.id);
                const activePointerPrev = cloneRecord(T.branch.get(activeKey));
                const transactionId = randomUUID();
                const transaction = {
                    transactionId,
                    preparedAt: Date.now(),
                    activePointerPrevExists: activePointerPrev !== undefined,
                    activePointerPrev,
                    writes: writes.map((write) => ({
                        tableName: write.tableName,
                        key: write.key,
                        prevExists: write.prev !== undefined,
                        prev: cloneRecord(write.prev),
                        nextSha256: recordSha256(write.next),
                    })),
                };
                const committingRecord = {
                    ...cloneRecord(record), status: 'committing', transaction
                };
                try {
                    await deps.inputTransition?.prepareActivation(session, record, transaction);
                    deps.inputTransition?.checkActivation?.(session, record);
                    await T.branch.put(key, committingRecord);
                }
                catch (error) {
                    return {
                        ok: false, error: `无法建立导入事务日志：${String(errorMessage(error))}`
                    };
                }
                try {
                    for (const write of writes) {
                        assertImportWorkflow(session, record, exec);
                        deps.inputTransition?.checkActivation?.(session, record);
                        const expectedPrev = recordSha256(write.prev);
                        const actualPrev = recordSha256(write.table.get(write.key));
                        if (actualPrev !== expectedPrev) {
                            throw new Error(`并发修改冲突：${write.tableName}:${write.key} 已不再等于事务快照，拒绝覆盖`);
                        }
                        if (write.next === undefined)
                            await write.table.delete(write.key);
                        else
                            await write.table.put(write.key, cloneRecord(write.next));
                        deps.inputTransition?.checkActivation?.(session, record);
                    }
                    const failedWrite = writes.find((write, index) => recordSha256(write.table.get(write.key)) !== transaction.writes[index].nextSha256);
                    if (failedWrite)
                        throw new Error(`写后校验失败：${failedWrite.tableName}:${failedWrite.key}`);
                    assertImportWorkflow(session, record, exec);
                    const activatedAt = Date.now();
                    const activationSummary = {
                        cards: [...cards.keys()],
                        worldbook: [...worldbook.keys()],
                        rules: Object.fromEntries(Object.entries(rules).map(([name, value]) => [name, value.length])),
                        status: status.length > 0,
                        opening: opening.length > 0,
                        archiveOnly: archiveSources.length,
                        beauty: {
                            cssChars: nextBeauty.css.length,
                            jsChars: nextBeauty.js.length,
                            regexRules: nextBeauty.regexRules.length
                        },
                    };
                    const activePointer = {
                        importId: record.importId,
                        transactionId,
                        normalizedSha256: record.normalizedSha256,
                        coverageSha256: recordSha256(coverage),
                        activatedAt,
                    };
                    if (recordSha256(T.branch.get(activeKey)) !== recordSha256(activePointerPrev)) {
                        throw new Error('active pointer 在事务期间被其他写入修改，拒绝覆盖');
                    }
                    deps.inputTransition?.checkActivation?.(session, record);
                    await T.branch.put(activeKey, activePointer);
                    if (recordSha256(T.branch.get(activeKey)) !== recordSha256(activePointer)) {
                        throw new Error('active pointer 写后校验失败');
                    }
                    const activeRecord = {
                        ...cloneRecord(record),
                        status: 'active',
                        assignments: record.assignments.map((assignment) => ({
                            ...cloneRecord(assignment),
                            materializedSha256: sha256(spanText(record, assignment.sourceSpans)),
                        })),
                        coverage,
                        archiveSources,
                        activatedAt,
                        activation: {
                            transactionId,
                            writeDigests: transaction.writes.map((write) => ({
                                tableName: write.tableName, key: write.key, sha256: write.nextSha256
                            })),
                            summary: activationSummary,
                        },
                    };
                    await T.branch.put(key, activeRecord);
                    if (recordSha256(T.branch.get(key)) !== recordSha256(activeRecord)) {
                        throw new Error('active import record 写后校验失败');
                    }
                    assertImportWorkflow(session, activeRecord, exec);
                    // A missing archive must not roll back active settings. Workflow jobs
                    // persist the failure, and direct callers need the same distinction.
                    const resource = await archiveImported(session, activeRecord).catch(() => null);
                    const resourceId = resource?.resourceId ?? resource?.id ?? null;
                    assertImportWorkflow(session, activeRecord, exec);
                    await completeCardWorkflow(session, activeRecord, { importId: activeRecord.importId, resourceId });
                    const permission = await commitInputActivation(session, activeRecord, activePointer, transaction);
                    return {
                        ...importSummary(activeRecord, undefined, structuredDecoded),
                        ...activationSummary, ...archiveReceipt(resourceId),
                        ...(permission ?? { ok: true })
                    };
                }
                catch (error) {
                    try {
                        try {
                            await T.branch.put(key, committingRecord);
                        }
                        catch {
                        }
                        await restoreImportTransaction(session.id, key, committingRecord);
                        return {
                            ok: false,
                            rolledBack: true,
                            error: `激活失败，已完整恢复激活前状态：${String(errorMessage(error))}`,
                        };
                    }
                    catch (rollbackError) {
                        return {
                            ok: false,
                            recoveryRequired: true,
                            error: `激活失败且自动回滚不完整：${String(errorMessage(rollbackError))}`,
                        };
                    }
                }
            }
            catch (error) {
                return {
                    ok: false, error: String(errorMessage(error))
                };
            }
        });
    })), 'roleplay: tool rp_card_import_finalize');
    const driveStructuredImport = async (session, job, agent, signal) => {
        if (job.kind !== 'card-import' || job.execution !== 'deterministic' || !job.source.sourceFile)
            throw new Error('程序导入任务类型或来源无效');
        const current = () => {
            if (signal?.aborted)
                throw new Error('程序导入已取消');
            const live = T.branch.get(cardWorkflowKey(job.id));
            if (!live || live.generation !== job.generation || ['cancelled', 'stale', 'failed'].includes(live.status))
                throw new Error('程序导入任务授权已失效');
            const source = readCardSource(session.header.cwd, job.source.sourceFile);
            if (sha256(source.bytes) !== job.source.sha256)
                throw new Error('角色卡来源在任务期间改变');
        };
        const exec = { agent: { session }, signal };
        structuredDriverExecs.add(exec);
        const invoke = async (name, args) => {
            const handler = importHandlers.get(name);
            if (!handler)
                throw new Error(`程序导入工具未注册：${name}`);
            const result = await handler(args, exec);
            if (result && typeof result === 'object' && result.activationCommitted === true
                && result.inputPermissionUnknown === true)
                return result;
            if (!result || typeof result !== 'object' || result.ok !== true)
                throw new Error(String(result?.error ?? `${name} 执行失败`));
            return result;
        };
        current();
        const begun = await invoke('rp_card_import_begin', { source_file: job.source.sourceFile });
        const importId = String(begun.importId ?? '');
        const expectedSha256 = String(begun.normalizedSha256 ?? '');
        if (!importId || !expectedSha256)
            throw new Error('程序导入缺少持久记录身份');
        const record = T.branch.get(importRecordKey(session.id, importId));
        if (!record || record.workflowId !== job.id || record.workflowGeneration !== job.generation)
            throw new Error('程序导入记录与任务 generation 不匹配');
        if (record.status === 'staging') {
            current();
            await invoke('rp_card_import_stage', { import_id: importId, use_suggested: true });
        }
        current();
        const finalized = await invoke('rp_card_import_finalize', {
            import_id: importId, expected_sha256: expectedSha256,
        });
        const live = T.branch.get(cardWorkflowKey(job.id));
        if (live?.status === 'completed' || finalized.archiveWarning) {
            // Finalize already committed the activation even when the archive is
            // pending. Recover an uncertain ACK without re-entering a terminal job.
            if (finalized.inputPermissionUnknown === true) {
                const active = T.branch.get(importRecordKey(session.id, importId));
                await commitInputActivation(session, active, T.branch.get(importActiveKey(session.id)));
            }
            return { importId, resourceId: finalized.resourceId };
        }
        const active = T.branch.get(importRecordKey(session.id, importId));
        if (!active || active.status !== 'active')
            throw new Error('程序导入未取得可恢复的 active 记录');
        assertCardWorkflow(session, active);
        const resource = await archiveImported(session, active).catch(() => null);
        const resourceId = resource?.resourceId ?? resource?.id ?? null;
        await completeCardWorkflow(session, active, { importId, resourceId });
        await commitInputActivation(session, active, T.branch.get(importActiveKey(session.id)));
        return { importId, resourceId };
    };
    return {
        importRecordKey, spanText, withImportLock, awaitImportBarrier, importSummary,
        assertImportRecordIntegrity, driveStructuredImport,
    };
}
