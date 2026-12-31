// Generated from runtime/alpha3/src/core/roleplay-card-workflow.ts; edit the TypeScript source.
import { randomUUID } from 'node:crypto';
import { keyOf, cloneRecord, sha256, recordSha256 } from './roleplay-data.js';
import { resolveImportSource } from './roleplay-import-record.js';
import { archiveCardExport, IMPORT_ARCHIVE_WARNING, pendingArchiveImportId } from './roleplay-resource-bridge.js';
import { resourceErrorMessage } from './tavern-library-input.js';
import { isInlinePending } from './tavern-tasks.js';
import { recordsAtPrefix } from './roleplay-storage.js';
import { assertWorkspaceSession } from './roleplay-context.js';
import { nativeCardConversionIsDeterministicV1 } from './native-card-conversion.js';
export function createCardWorkflows(deps) {
    const { T, storyBranchIsActive, modelPolicy, statusFixedContext, nativeTask, driveStructuredImport, CARD_CLASSIFICATION_GUIDE, archiveImported, libraryFor, resourceName, tavernTasks } = deps;
    const cardWorkflowKey = (id) => `tavern_cardjob__${id}`;
    const workflowDocuments = (sessionId) => recordsAtPrefix(T.branch, [keyOf(sessionId, 'import-'), keyOf(sessionId, 'export-')]);
    // UI requests and the main loop can resume the same durable job at once.
    // Keep one in-process driver per generation; a restart still resumes from storage.
    const running = new Map();
    const starting = new Map();
    // Failed terminal publication keeps its queued storage anchor. This local
    // fence prevents dispatch of only that generation; it is not restart proof.
    const failedStartGenerations = new Set();
    const generationKey = (job) => `${job.id}:${job.generation}`;
    const assertStartPublished = (job) => {
        if (failedStartGenerations.has(generationKey(job)))
            throw Error('CARD_EXPORT_START_FAILURE_UNPUBLISHED');
    };
    const withToolCallIdentity = (job, toolCallId) => {
        if (!toolCallId)
            return job.toolCallIds;
        if (job.toolCallIds?.includes(toolCallId))
            return job.toolCallIds;
        if ((job.toolCallIds?.length ?? 0) >= 16)
            throw new Error('当前导入已关联过多工具调用，请等待原调用完成后重试');
        return [...(job.toolCallIds ?? []), toolCallId];
    };
    async function withStartLock(sessionId, work) {
        const previous = starting.get(sessionId) ?? Promise.resolve();
        let release;
        const gate = new Promise(resolve => { release = resolve; });
        const queued = previous.catch(() => { }).then(() => gate);
        starting.set(sessionId, queued);
        await previous.catch(() => { });
        try {
            return await work();
        }
        finally {
            release();
            if (starting.get(sessionId) === queued)
                starting.delete(sessionId);
        }
    }
    // Listing, identity matching and status polling never own the embedded
    // card documents. Only the selected driver needs a working copy.
    function findCardWorkflow(session, id) {
        const job = T.branch.get(cardWorkflowKey(id));
        if (job?.sessionId === session.id && job.id === id)
            return job;
    }
    function* workflowRows(session, activeOnly) {
        const rows = activeOnly ? tavernTasks.activeCardWorkflowRows : tavernTasks.cardWorkflowRows;
        for (const [, value] of rows?.(session.id) ?? recordsAtPrefix(T.branch, 'tavern_cardjob__')) {
            const job = value;
            if (job?.sessionId !== session.id)
                continue;
            if (!activeOnly || ['queued', 'running', 'waiting-main'].includes(job.status))
                yield job;
        }
    }
    const cardWorkflows = (session) => [...workflowRows(session, false)];
    const activeCardWorkflows = (session) => workflowRows(session, true);
    function activeCardWorkflow(session) {
        return activeCardWorkflows(session).next().value;
    }
    function assertCardWorkflow(session, record) {
        if (!record?.workflowId)
            return;
        const job = findCardWorkflow(session, record.workflowId);
        if (!job || ['cancelled', 'stale', 'failed'].includes(job.status) || record.workflowGeneration !== job.generation || !storyBranchIsActive(session))
            throw new Error('角色卡任务授权已取消或来源已失效');
        assertStartPublished(job);
        if (job.kind === 'card-import' && record.rawSha256 !== job.source.sha256)
            throw new Error('角色卡任务来源哈希不匹配');
    }
    async function beginCardWorkflow(session, kind, sourceFile, agent, clientRequestId, toolCallId, mode = 'original', authoringOrigin, executionPolicy) {
        return withStartLock(session.id, async () => {
            if (!['card-import', 'card-export', 'card-convert'].includes(kind))
                throw new Error('角色卡任务类型无效');
            if (executionPolicy === 'independent' && kind === 'card-import')
                throw Error('独立执行策略仅用于角色卡导出或转换');
            if (clientRequestId !== undefined && (typeof clientRequestId !== 'string' || kind !== 'card-import'
                || !/^[A-Za-z0-9_-]{1,128}$/.test(clientRequestId)))
                throw new Error('角色卡请求 requestId 无效');
            if (toolCallId !== undefined && (typeof toolCallId !== 'string' || kind !== 'card-import'
                || toolCallId.length < 1 || toolCallId.length > 256))
                throw new Error('角色卡工具调用身份无效');
            const source = kind === 'card-import' ? resolveImportSource(session, sourceFile, clientRequestId ? deps.readOriginalImportFile?.(session, clientRequestId) : null) : null;
            const resourceSource = kind === 'card-convert' && sourceFile !== undefined && sourceFile !== null
                ? resolveImportSource(session, sourceFile) : null;
            const fileSha256 = resourceSource ? sha256(resourceSource.bytes) : undefined;
            if (resourceSource && !deps.captureResourceConversionSource)
                throw Error('资源角色卡转换读取器尚未就绪');
            const exportSource = resourceSource ? await deps.captureResourceConversionSource(session, resourceSource, fileSha256)
                : (kind === 'card-export' || kind === 'card-convert') && deps.captureExportStartSource
                    ? deps.captureExportStartSource(session, mode) : undefined;
            if (kind === 'card-convert' && !exportSource?.conversionSnapshot)
                throw Error('角色卡转换启动来源无效');
            if (kind === 'card-convert' || kind === 'card-export' && deps.captureExportStartSource) {
                if (!exportSource || typeof exportSource.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(exportSource.sha256)
                    || typeof exportSource.assertCurrent !== 'function')
                    throw new Error(kind === 'card-convert'
                        ? '角色卡转换启动来源无效' : '角色卡导出启动来源无效');
                exportSource.assertCurrent();
            }
            const sourceHash = source ? source.sourceSha256 ?? sha256(source.bytes) : exportSource?.sha256 ?? recordSha256(statusFixedContext(session));
            if (clientRequestId || toolCallId) {
                const jobs = cardWorkflows(session);
                const byRequest = clientRequestId ? jobs.filter(job => job.clientRequestId === clientRequestId) : [];
                const byCall = toolCallId ? jobs.filter(job => job.toolCallIds?.includes(toolCallId)) : [];
                const matches = [...new Map([...byRequest, ...byCall].map(job => [job.id, job])).values()];
                if (matches.length > 1)
                    throw new Error('角色卡请求身份重复，拒绝选择不确定任务');
                const previous = matches[0];
                if (previous) {
                    if (previous.executionPolicy !== executionPolicy)
                        throw Error('角色卡任务执行策略不同，请先完成或取消现有任务');
                    if (previous.kind !== kind || previous.source.sourceFile !== source?.sourcePath
                        || previous.source.sha256 !== sourceHash)
                        throw new Error('角色卡 requestId 已绑定不同来源');
                    if (clientRequestId && previous.clientRequestId && previous.clientRequestId !== clientRequestId)
                        throw new Error('角色卡 requestId 与工具调用身份指向不同任务');
                    const toolCallIds = withToolCallIdentity(previous, toolCallId);
                    const next = { ...cloneRecord(previous),
                        ...(clientRequestId ? { clientRequestId } : {}),
                        ...(toolCallIds ? { toolCallIds } : {}) };
                    if ((toolCallIds?.length ?? 0) !== (previous.toolCallIds?.length ?? 0)
                        || (!previous.clientRequestId && Boolean(clientRequestId))) {
                        await T.branch.put(cardWorkflowKey(previous.id), next);
                    }
                    return next;
                }
            }
            const active = activeCardWorkflow(session);
            if (active && (active.kind !== kind || kind === 'card-export' && (active.mode ?? 'organized') !== mode))
                throw new Error('当前会话已有另一项角色卡任务，请先完成或取消');
            if (active) {
                if (active.executionPolicy !== executionPolicy)
                    throw Error('角色卡任务执行策略不同，请先完成或取消现有任务');
                if (source && (active.source.sha256 !== sourceHash
                    || active.source.sourceFile !== source.sourcePath))
                    throw new Error('当前会话正在读取另一张卡，请先完成或取消');
                if ((kind === 'card-convert' || kind === 'card-export') && (active.source.sourceFile !== (resourceSource?.sourcePath ?? null)
                    || active.source.sha256 !== sourceHash || active.source.fileSha256 !== fileSha256)) {
                    throw new Error('当前角色卡任务绑定了不同来源版本，请先完成或取消');
                }
                if (clientRequestId && active.clientRequestId && active.clientRequestId !== clientRequestId)
                    throw new Error('当前会话已有不同 requestId 的导入任务，请查看现有 job');
                const next = { ...cloneRecord(active),
                    ...(clientRequestId ? { clientRequestId } : {}),
                    ...(toolCallId ? { toolCallIds: withToolCallIdentity(active, toolCallId) } : {}) };
                if ((next.toolCallIds?.length ?? 0) !== (active.toolCallIds?.length ?? 0)
                    || (!active.clientRequestId && Boolean(clientRequestId))) {
                    await T.branch.put(cardWorkflowKey(active.id), next);
                }
                return next;
            }
            const deterministic = exportSource?.conversionSnapshot ? nativeCardConversionIsDeterministicV1({
                snapshot: exportSource.conversionSnapshot, nativeAuthoring: exportSource.nativeAuthoring === true,
                classification: exportSource.conversionClassification
            })
                : kind === 'card-export' ? mode === 'original'
                    : source !== null && ['.png', '.json'].includes(source.extension);
            const selection = deterministic ? undefined : await modelPolicy.resolve(session, kind === 'card-convert' ? 'card-export' : kind, agent);
            exportSource?.assertCurrent();
            const id = randomUUID();
            const job = { schemaVersion: executionPolicy === 'independent' ? 3 : deterministic && kind === 'card-export' ? 2 : 1,
                id, kind, sessionId: session.id, branchId: session.id, generation: randomUUID(),
                ...(executionPolicy ? { executionPolicy } : {}),
                ...(kind === 'card-export' ? { mode, ...(exportSource?.document ? { exportDocument: exportSource.document } : {}) } : {}),
                ...(exportSource?.conversionSnapshot ? { conversionSnapshot: exportSource.conversionSnapshot,
                    nativeAuthoring: exportSource.nativeAuthoring, conversionClassification: exportSource.conversionClassification } : {}),
                ...(selection ? { selection, actualRoute: selection.actualRoute } : {}),
                execution: deterministic ? 'deterministic' : executionPolicy === 'independent' ? 'spawn' : selection.execution,
                ...(authoringOrigin ? { authoringOrigin } : {}),
                status: 'queued', createdAt: Date.now(), progress: { done: 0, total: 1 },
                ...(clientRequestId ? { clientRequestId } : {}),
                ...(toolCallId ? { toolCallIds: [toolCallId] } : {}),
                source: { sourceFile: source?.sourcePath ?? resourceSource?.sourcePath ?? null, sha256: sourceHash,
                    ...fileSha256 ? { fileSha256 } : {} } };
            exportSource?.assertCurrent();
            await T.branch.put(cardWorkflowKey(id), job);
            try {
                exportSource?.assertCurrent();
            }
            catch (error) {
                // An awaited write may commit after startup DATA/scope changes. Retain
                // that exact job as a terminal anchor before any driver can see it ready.
                const live = T.branch.get(cardWorkflowKey(id));
                if (live?.generation === job.generation && live.status === 'queued') {
                    try {
                        await T.branch.put(cardWorkflowKey(id), { ...live, status: 'stale', updatedAt: Date.now(),
                            error: resourceErrorMessage(error) });
                    }
                    catch (writeError) {
                        failedStartGenerations.add(generationKey(live));
                        throw writeError;
                    }
                }
                throw error;
            }
            return job;
        });
    }
    async function resumeCardWorkflows(session, agent, signal) {
        // A visible queued row is not dispatchable until its starter's post-write
        // scope check settles and publishes any necessary terminal failure anchor.
        const start = starting.get(session.id);
        if (start)
            await start;
        const job = activeCardWorkflow(session);
        if (!job)
            return;
        assertStartPublished(job);
        const runKey = generationKey(job);
        const existing = running.get(runKey);
        if (existing)
            return existing;
        const work = runCardWorkflow(session, cloneRecord(job), agent, signal);
        running.set(runKey, work);
        try {
            await work;
        }
        finally {
            if (running.get(runKey) === work)
                running.delete(runKey);
        }
    }
    function outcome(job, result) {
        if (job.kind === 'card-import' && result.importId && !result.resourceId) {
            return { ...job, status: 'failed', result, error: IMPORT_ARCHIVE_WARNING, failedAt: Date.now() };
        }
        return { ...job, status: 'completed', result, resourceId: result.resourceId, error: null, failedAt: null,
            progress: { done: 1, total: 1 }, completedAt: Date.now() };
    }
    // The settings transaction is already committed. Retrying its archive must
    // never run classification, change the active import or grant input rights.
    async function retryImportArchive(session, job, importId) {
        assertWorkspaceSession(session);
        const current = () => {
            const pointer = T.branch.get(keyOf(session.id, 'import-active'));
            const record = T.branch.get(keyOf(session.id, 'import-' + importId));
            if (!storyBranchIsActive(session) || pointer?.importId !== importId || record?.status !== 'active'
                || record.sessionId !== session.id || record.importId !== importId || record.workflowId !== job.id
                || record.workflowGeneration !== job.generation || record.rawSha256 !== job.source.sha256
                || record.activation?.transactionId !== pointer.transactionId)
                throw Error('当前角色卡已变化，请重新确认资源');
            return record;
        };
        const resource = await archiveImported(session, current()).catch(() => null);
        current();
        const next = outcome(job, { importId, resourceId: resource?.resourceId ?? resource?.id ?? null });
        await T.branch.put(cardWorkflowKey(job.id), next);
        return next;
    }
    /** Start, retry and cancel share the session's one publication queue. A
     * failed job cannot become active beside a different newly started job. */
    async function controlCardWorkflow(session, id, action) {
        return withStartLock(session.id, async () => {
            const job = findCardWorkflow(session, id);
            if (!job)
                throw Error('角色卡任务不存在');
            if (job.status === 'completed')
                return job;
            const pendingImportId = pendingArchiveImportId(job);
            if (action === 'retry') {
                const active = activeCardWorkflow(session);
                if (active && active.id !== job.id)
                    throw Error('当前会话已有另一项角色卡任务，请先完成或取消');
                if (pendingImportId)
                    return retryImportArchive(session, job, pendingImportId);
            }
            // No running generation remains after the activation receipt. Even a
            // later cancellation of the retry must preserve the published identity.
            const next = { ...job, generation: pendingImportId ? job.generation : randomUUID(), status: action === 'cancel' ? 'cancelled' : 'queued',
                error: null, failedAt: null, updatedAt: Date.now() };
            await T.branch.put(cardWorkflowKey(id), next);
            if (action === 'retry')
                for (const [key, raw] of workflowDocuments(session.id)) {
                    const record = raw;
                    if (record?.workflowId === job.id)
                        await T.branch.put(key, { ...record, workflowGeneration: next.generation });
                }
            return next;
        });
    }
    async function runCardWorkflow(session, job, agent, signal) {
        assertWorkspaceSession(session);
        const source = { workflowId: job.id, workflowType: 'card', generation: job.generation, events: [] };
        try {
            await T.branch.put(cardWorkflowKey(job.id), { ...job, status: 'running' });
            const result = job.conversionSnapshot
                ? await deps.driveNativeConversion(session, job, agent, signal)
                : job.execution === 'deterministic'
                    ? job.kind === 'card-export' ? await deps.driveStructuredExport(session, job)
                        : await driveStructuredImport(session, job, agent, signal)
                    : await nativeTask({ session, agent, kind: job.kind, format: 'workflow', selection: job.selection, source, signal, timeoutMs: 600000,
                        executionPolicy: job.executionPolicy,
                        tools: job.kind === 'card-import' ? ['rp_card_import_begin', 'rp_card_import_chunk', 'rp_card_import_stage', 'rp_card_import_finalize'] : ['rp_card_export_begin', 'rp_card_export_chunk', 'rp_card_export_finalize'],
                        system: job.kind === 'card-import'
                            ? '使用原生读卡工具处理需要语义分类的 Markdown/TXT：rp_card_import_begin → 连续rp_card_import_chunk全文审阅 → rp_card_import_stage完整分类 → rp_card_import_finalize激活。只处理任务指定文件，失败不能绕过或改源文件，不续写剧情。已存在当前任务的导入记录时续做该记录，不重新开始。完成后提交任务结果。\n' + CARD_CLASSIFICATION_GUIDE
                            : '使用原生逆向组卡：rp_card_export_begin冻结当前最新已编辑设定 → rp_card_export_chunk连续全文审阅 → rp_card_export_finalize组织完整MD并落盘。按创作语义重组，用户新增镜头语言归入叙事规则，不照搬来源字段。混合来源全文审阅后用chunk(source_id)取得行号，再用sections.source_parts拆分，每行完整恰好一次。深度组织章节、不精简，不用旧原卡覆盖编辑。已有本任务导出记录时从检查点续做，不重新开始。完成后提交任务结果。\n' + CARD_CLASSIFICATION_GUIDE,
                        user: JSON.stringify({ jobId: job.id, ...job.source }),
                        validate: async () => {
                            // Finalize owns the archive and the terminal receipt. Native task
                            // validation may run during submit or later after the driver resumes.
                            const live = findCardWorkflow(session, job.id);
                            if (job.kind === 'card-import' && live?.generation === job.generation && live.result?.importId
                                && (live.status === 'completed' || live.status === 'failed'))
                                return live.result;
                            let completed;
                            for (const [, raw] of workflowDocuments(session.id)) {
                                const record = raw;
                                if (record?.workflowId !== job.id)
                                    continue;
                                if (job.kind === 'card-import' ? record.status === 'active' && record.rawSha256 === job.source.sha256 : record.status === 'completed' && record.exportId) {
                                    completed = record;
                                    break;
                                }
                            }
                            if (!completed)
                                throw new Error('角色卡任务还没有可核验的完整结果，请继续原生工具流程');
                            if (job.kind === 'card-import' || job.executionPolicy === 'independent')
                                assertCardWorkflow(session, completed);
                            if (job.kind === 'card-import') {
                                const resource = await archiveImported(session, completed).catch(() => null);
                                return { importId: completed.importId, resourceId: resource?.id ?? resource?.resourceId ?? null };
                            }
                            const resourceId = await archiveCardExport(libraryFor(session), session.id, completed, resourceName, 'publish');
                            if (!resourceId)
                                throw new Error('角色卡导出入库待重试');
                            return { exportId: completed.exportId, file: completed.file, resourceId };
                        },
                    });
            const live = T.branch.get(cardWorkflowKey(job.id));
            if (live?.generation === job.generation && !['completed', 'cancelled', 'stale', 'failed'].includes(live.status))
                await T.branch.put(cardWorkflowKey(job.id), outcome(live, result));
        }
        catch (error) {
            const pending = job.executionPolicy !== 'independent' && isInlinePending(error);
            const live = T.branch.get(cardWorkflowKey(job.id));
            if (live?.generation === job.generation && ['queued', 'running', 'waiting-main'].includes(live.status))
                await T.branch.put(cardWorkflowKey(job.id), {
                    ...live, status: pending ? 'waiting-main' : 'failed',
                    error: pending ? null : resourceErrorMessage(error),
                    ...(pending ? {} : { failedAt: Date.now() }),
                });
            if (pending)
                throw error;
        }
    }
    async function completeCardWorkflow(session, record, result) {
        if (!record.workflowId)
            return;
        const job = findCardWorkflow(session, record.workflowId);
        if (!job || ['cancelled', 'stale', 'failed'].includes(job.status))
            throw new Error('角色卡任务已失效');
        assertStartPublished(job);
        if (job.executionPolicy === 'independent' && record.workflowGeneration !== job.generation)
            throw Error('角色卡任务授权已取消或来源已失效');
        if (job.kind === 'card-import' ? (!record.importId || record.status !== 'active' || record.rawSha256 !== job.source.sha256) : !record.exportId)
            throw new Error('角色卡任务与完成结果不匹配');
        if (job.kind === 'card-import')
            await T.branch.put(cardWorkflowKey(job.id), outcome(job, result));
        for (const task of tavernTasks.pending(session).filter(t => t.source?.workflowId === job.id)) {
            try {
                await tavernTasks.submit({ session, id: task.id, generation: task.generation, value: { finished: true } });
            }
            catch { }
        }
        if (job.kind !== 'card-import')
            await T.branch.put(cardWorkflowKey(job.id), outcome(job, result));
    }
    return { cardWorkflowKey, findCardWorkflow, cardWorkflows, activeCardWorkflow, activeCardWorkflows, assertCardWorkflow, beginCardWorkflow,
        resumeCardWorkflows, controlCardWorkflow, completeCardWorkflow };
}
