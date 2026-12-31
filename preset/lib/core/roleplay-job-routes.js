// Generated from runtime/alpha3/src/core/roleplay-job-routes.ts; edit the TypeScript source.
import { randomUUID } from 'node:crypto';
import { taskPhaseMessage, taskValidationFailure, isInlinePending } from './tavern-tasks.js';
import { ownerRetryHint, storedTaskFailure } from './tavern-task-support.js';
import { previewTavernPng } from './tavern-card.js';
import { libraryContentDisposition, resourceErrorMessage } from './tavern-library-input.js';
import { IMPORT_ARCHIVE_WARNING, pendingArchiveImportId } from './roleplay-resource-bridge.js';
import { createCardAttachmentSources, createMusicAttachmentSources, UploadReceiptUnavailable } from './roleplay-card-attachment.js';
import { jsonResponse } from './roleplay-state.js';
import { assertWorkspaceSession } from './roleplay-context.js';
import { assertSteeringAgent } from './roleplay-task-tools.js';
export function registerJobRoutes({ ctx, T, resolveRoleplaySession, novelExports, modelPolicy, beginCardWorkflow, resumeCardWorkflows, controlCardWorkflow, cardWorkflows, findCardWorkflow, tavernTasks, taskAgents, deferJobWake, libraryFor, migrateResources, originalCardResource, readOriginalSourceKind, nativeCardStatus, applyNativeCardConversion }) {
    const attachmentSources = createCardAttachmentSources({ T, libraryFor,
        fileUploads: ctx.fileUploads, attachments: ctx.attachments });
    const musicSources = createMusicAttachmentSources({ T, libraryFor,
        fileUploads: ctx.fileUploads, attachments: ctx.attachments });
    const latestChildJobs = (rows) => {
        const latest = new Map();
        for (const raw of rows) {
            const child = raw, parentId = child.source?.workflowId, previous = latest.get(parentId);
            if (!parentId)
                continue;
            if (!previous || (child.createdAt ?? 0) - (previous.createdAt ?? 0) > 0)
                latest.set(parentId, child);
        }
        return latest;
    };
    const publicJob = (raw, children) => {
        const job = raw;
        const child = job.source?.workflowId ? null : children?.get(job.id);
        const retryHint = ownerRetryHint(job);
        return { id: job.id, parentJobId: job.source?.workflowId ?? null, kind: job.kind, status: job.status, progress: job.progress,
            execution: child?.execution ?? job.execution, actualRoute: child?.actualRoute ?? job.actualRoute,
            error: job.error ?? null, failure: taskValidationFailure(job) ?? job.failure ?? null, validationFailures: job.validationFailures ?? 0,
            ...(retryHint ? { retryable: false, retryHint } : {}),
            ...(pendingArchiveImportId(job) ? { archiveWarning: IMPORT_ARCHIVE_WARNING } : {}),
            requestId: job.clientRequestId ?? null,
            resourceId: job.resourceId ?? job.result?.resourceId ?? null, createdAt: job.createdAt, completedAt: job.completedAt ?? null,
            failedAt: job.failedAt === undefined && job.status === 'failed' ? job.updatedAt ?? null : job.failedAt ?? null };
    };
    function workflowResponse(session, job) {
        return publicJob(job, latestChildJobs(tavernTasks.jobRows(session, { workflowId: job.id })));
    }
    async function backgroundNotesJobs(session) {
        const latest = tavernTasks.latestBackgroundNotes(session);
        // A running replacement must not reveal an older failed batch as actionable.
        if (!latest || latest.status !== 'failed' && latest.status !== 'completed')
            return [];
        const events = latest.source?.events;
        if (!events?.length)
            return [];
        const row = { id: latest.id, status: latest.status, entries: events.length, retryable: false };
        if (latest.status === 'failed')
            row.failureLabel = storedTaskFailure(latest).label;
        else if (latest.result == null)
            return [row];
        // The reader resumes the session before TaskHost necessarily sees its
        // agent. Share that owner so the source lookup can also read the archive.
        let agent = taskAgents.get(session.id);
        if (agent?.session !== session) {
            agent = (await ctx.sessionController.resolveAgent(session.id))?.agent;
            if (agent?.session !== session)
                return [row];
            taskAgents.set(session.id, agent);
        }
        const engine = agent.ctx?.get?.('compaction') ?? ctx.get('compaction');
        row.retryable = !!engine?.retryBackgroundNotes && !!engine.isNextNotesBatch?.(session, events)
            && await tavernTasks.sourceCurrent(session, latest);
        return [row];
    }
    function wakeJob(session, agent, { id, generation }, prompt, kind) {
        const message = taskPhaseMessage('management', prompt, kind ? { jobId: id, jobKind: kind } : {});
        // Keep the HTTP and in-turn tool paths non-blocking. Retain only the
        // identity of the request, never its source document or task payload.
        if (agent.status !== 'running' || !agent.whenIdle)
            return void agent.steer(message);
        void deferJobWake(session, agent, message, () => {
            // The active turn may consume the task. Retry and cancellation replace
            // its generation. Only the owning store selects the current row.
            const job = kind === 'novel-export' ? novelExports.find(session, id)
                : kind ? findCardWorkflow(session, id) : tavernTasks.contextJob(session, id);
            return !!job && job.generation === generation && ['queued', 'running', 'waiting-main'].includes(job.status);
        });
    }
    async function startExportJob(session, kind, agent, sourceFile, requestId, mode = 'original') {
        assertWorkspaceSession(session);
        assertSteeringAgent(agent);
        const job = kind === 'novel-export' ? await novelExports.begin(session, mode === 'organized' ? await modelPolicy.resolve(session, kind, agent) : undefined, { mode })
            : await beginCardWorkflow(session, kind, sourceFile, agent, requestId, undefined, mode);
        if (!['queued', 'running', 'waiting-main'].includes(job.status))
            return job;
        if (job.execution === 'deterministic') {
            if (kind === 'novel-export')
                return novelExports.drive(session, job.id, agent);
            await resumeCardWorkflows(session, agent);
            return findCardWorkflow(session, job.id) ?? job;
        }
        wakeJob(session, agent, job, '请完成酒馆管理中刚启动的任务。不要续写剧情。', kind);
        return job;
    }
    ctx.effect(() => ctx.connection.fetch.register({ requestBody: 'buffered', path: '/api/roleplay/jobs', methods: ['GET', 'POST'], fetch: async (request) => {
            try {
                const url = new URL(request.url), body = request.method === 'POST' ? await request.json() : null;
                const session = await resolveRoleplaySession(body?.sessionId ?? url.searchParams.get('sessionId'));
                if (!session)
                    return jsonResponse(404, { ok: false, error: '角色扮演会话不存在' });
                if (!body) {
                    const workflowId = url.searchParams.get('cardWorkflowId');
                    if (workflowId !== null) {
                        const card = findCardWorkflow(session, workflowId);
                        const jobs = card ? [workflowResponse(session, card)] : [];
                        return jsonResponse(200, { ok: true, jobs });
                    }
                    const view = url.searchParams.get('view');
                    if (view === 'background-notes')
                        return jsonResponse(200, { ok: true, jobs: await backgroundNotesJobs(session) });
                    const tasks = tavernTasks.jobRows(session, view === 'workflows' ? 'workflows' : undefined);
                    const jobs = [...cardWorkflows(session), ...await novelExports.refresh(session), ...tasks];
                    const children = latestChildJobs(tasks);
                    return jsonResponse(200, { ok: true, jobs: jobs.map(job => publicJob(job, children)),
                        originalSourceKind: readOriginalSourceKind?.(session) });
                }
                const action = body.action;
                if (action !== undefined && action !== 'retry' && action !== 'cancel')
                    throw new Error('未知任务操作');
                const retryTask = action === 'retry' ? tavernTasks.contextJob(session, body.jobId) : undefined;
                // A management turn cannot reopen the original Story's closing lease.
                // Reject before retry replaces its generation or resolves a new Agent.
                if (retryTask) {
                    const hint = ownerRetryHint(retryTask);
                    if (hint)
                        return jsonResponse(409, { ok: false, error: hint });
                }
                const novel = action ? novelExports.find(session, body.jobId) : undefined;
                const card = action && !novel ? findCardWorkflow(session, body.jobId) : undefined;
                // Cancellation and a published import receipt never drive another turn.
                // The workflow owner checks the current activation under its start lock.
                const confirmedImport = card?.kind === 'card-import' && card.result?.importId;
                let agent;
                if (action !== 'cancel' && !confirmedImport) {
                    const found = await ctx.sessionController.resolveAgent(session.id);
                    agent = found?.agent;
                    if (!agent)
                        return jsonResponse(409, { ok: false, error: '当前会话代理尚未就绪' });
                    taskAgents.set(session.id, agent);
                }
                if (action) {
                    let job;
                    if (novel)
                        job = await novelExports[action](session, body.jobId);
                    else if (card) {
                        const controlled = await controlCardWorkflow(session, card.id, action);
                        if (controlled.status === 'completed' || controlled.status === 'failed')
                            return jsonResponse(200, { ok: true, job: workflowResponse(session, controlled) });
                        job = controlled;
                    }
                    else if (retryTask?.kind === 'memory' && retryTask.input?.taskStage === 'background-notes') {
                        const completed = retryTask.status === 'completed';
                        if (!completed && retryTask.status !== 'failed')
                            return jsonResponse(409, { ok: false, error: '只有失败的后台笔记任务可以重试。' });
                        // Completion precedes the notes write. Let the writer recover its
                        // saved result, but never run a newer batch on behalf of this id.
                        try {
                            const engine = agent?.ctx?.get?.('compaction') ?? ctx.get('compaction');
                            if (!engine?.retryBackgroundNotes)
                                return jsonResponse(409, { ok: false, error: '导演笔记服务尚未就绪' });
                            const events = retryTask.source?.events;
                            if (!events?.length)
                                return jsonResponse(409, { ok: false, error: '该批笔记缺少原始剧情来源，无法重试。' });
                            const result = await engine.retryBackgroundNotes(agent, { id: retryTask.id, events });
                            if (!result.changed && !(completed && result.reason === 'already-covered' && await tavernTasks.sourceCurrent(session, retryTask)))
                                return jsonResponse(409, { ok: false, code: 'BACKGROUND_NOTES_SOURCE_CHANGED', error: '后台笔记来源已变化，请从当前剧情重新整理。' });
                        }
                        catch (error) {
                            if (error?.code === 'BACKGROUND_NOTES_SOURCE_CHANGED')
                                return jsonResponse(409, { ok: false, code: 'BACKGROUND_NOTES_SOURCE_CHANGED', error: error.message });
                            const current = tavernTasks.contextJob(session, retryTask.id);
                            if (current?.status !== 'failed' || current.generation === retryTask.generation)
                                throw error;
                            return jsonResponse(400, { ok: false, code: 'BACKGROUND_NOTES_RETRY_FAILED',
                                error: storedTaskFailure(current).label });
                        }
                        return jsonResponse(200, { ok: true, job: publicJob(tavernTasks.contextJob(session, retryTask.id)) });
                    }
                    else if (retryTask?.kind === 'memory' && retryTask.input?.taskStage === 'compaction') {
                        // Do not revoke or requeue a paid child before Native can actually
                        // take the maintenance lease. Only the exact task can retry below.
                        if (retryTask.status !== 'completed') {
                            if (retryTask.status !== 'failed')
                                return jsonResponse(409, { ok: false, error: '只有失败的归档任务可以重试。' });
                            const engine = agent?.ctx?.get?.('compaction') ?? ctx.get('compaction');
                            if (!engine?.compactNow)
                                return jsonResponse(409, { ok: false, error: '剧情归档服务尚未就绪' });
                            const archived = await engine.compactNow(agent, undefined, undefined, retryTask.id);
                            if (!archived)
                                throw Error('当前分支没有可归档的剧情。');
                        }
                        return jsonResponse(200, { ok: true, job: workflowResponse(session, tavernTasks.contextJob(session, retryTask.id)) });
                    }
                    else
                        job = await tavernTasks[action](session, body.jobId);
                    if (novel || card)
                        for (const task of tavernTasks.jobRows(session, { workflowId: job.id })) {
                            if (!['completed', 'cancelled', 'stale'].includes(task.status))
                                await tavernTasks.cancel(session, task.id);
                        }
                    if (action === 'retry' && novel?.execution === 'deterministic') {
                        job = await novelExports.drive(session, novel.id, agent);
                    }
                    else if (action === 'retry' && card?.execution === 'deterministic') {
                        await resumeCardWorkflows(session, agent);
                        job = findCardWorkflow(session, card.id);
                    }
                    else if (action === 'retry') {
                        if (job.status !== 'completed')
                            wakeJob(session, agent, job, '继续尚未完成的酒馆任务。', novel ? 'novel-export' : card?.kind);
                    }
                    return jsonResponse(200, { ok: true, job: workflowResponse(session, job) });
                }
                if (!['novel-export', 'card-export', 'card-import', 'card-convert'].includes(body.kind))
                    throw new Error('未知任务用途');
                if (body.mode !== undefined && body.mode !== 'original' && body.mode !== 'organized')
                    throw new Error('未知导出模式');
                assertWorkspaceSession(session);
                let sourceFile = body.resourceId ? libraryFor(session).metadata(body.resourceId).path : body.sourceFile;
                if (body.attachment !== undefined) {
                    if (body.kind !== 'card-import' || body.resourceId !== undefined || body.sourceFile !== undefined) {
                        throw new Error('附件导入不能同时指定其他来源或任务用途');
                    }
                    const materialized = await attachmentSources.materialize(session, agent, body.attachment, body.requestId);
                    sourceFile = materialized.sourceFile;
                }
                const job = await startExportJob(session, body.kind, agent, sourceFile, body.requestId, body.mode);
                return jsonResponse(202, { ok: true, job: workflowResponse(session, job) });
            }
            catch (error) {
                if (error instanceof UploadReceiptUnavailable)
                    return jsonResponse(410, { ok: false, code: error.code, error: error.message });
                return jsonResponse(400, { ok: false, error: resourceErrorMessage(error) });
            }
        } }), 'roleplay: persistent jobs route');
    ctx.effect(() => ctx.connection.fetch.register({ requestBody: 'buffered', path: '/api/roleplay/card-conversion',
        methods: ['GET', 'POST'], fetch: async (request) => {
            try {
                const body = request.method === 'POST' ? await request.json() : null;
                const session = await resolveRoleplaySession(body?.sessionId ?? new URL(request.url).searchParams.get('sessionId'));
                if (!session)
                    return jsonResponse(404, { ok: false, error: '角色扮演会话不存在' });
                assertWorkspaceSession(session);
                if (body) {
                    if (typeof body.jobId !== 'string' || !applyNativeCardConversion)
                        throw Error('转换任务不存在');
                    await applyNativeCardConversion(session, body.jobId);
                }
                return jsonResponse(200, { ok: true, capability: nativeCardStatus?.(session) });
            }
            catch (error) {
                return jsonResponse(400, { ok: false, error: resourceErrorMessage(error) });
            }
        } }), 'roleplay: native card conversion binding');
    ctx.effect(() => ctx.connection.fetch.register({ requestBody: 'buffered',
        path: '/api/roleplay/music', methods: ['POST'], fetch: async (request) => {
            try {
                const body = await request.json();
                const session = await resolveRoleplaySession(body.sessionId);
                if (!session)
                    return jsonResponse(404, { ok: false, error: '角色扮演会话不存在' });
                assertWorkspaceSession(session);
                const found = await ctx.sessionController.resolveAgent(session.id);
                if (!found?.agent)
                    return jsonResponse(409, { ok: false, error: '当前会话代理尚未就绪' });
                const { resourceId } = await musicSources.materialize(session, found.agent, body.attachment, body.requestId);
                return jsonResponse(200, { ok: true, resource: libraryFor(session).metadata(resourceId) });
            }
            catch (error) {
                return jsonResponse(400, { ok: false, error: resourceErrorMessage(error) });
            }
        },
    }), 'roleplay: explicit music upload route');
    const resourceRoutes = [
        ['/api/roleplay/card-source', async (session) => {
                if (!originalCardResource)
                    throw Error('当前版本尚未提供源文件导出');
                const resource = await originalCardResource(session);
                const response = libraryFor(session).openDownload(resource.id);
                if (resource.originalFilename)
                    response.headers.set('content-disposition', libraryContentDisposition(resource.originalFilename));
                if (resource.originalContentType)
                    response.headers.set('content-type', resource.originalContentType);
                return response;
            }],
        ['/api/roleplay/resources', async (session, url) => {
                if (url.searchParams.get('kind') === 'audio') {
                    // Music is archived directly. Card migration and non-audio integrity
                    // checks belong to the full library, never to the track selector.
                    const { resources } = await libraryFor(session).browse('audio');
                    return jsonResponse(200, { ok: true, resources: resources.map(({ id, name, type }) => ({ id, name, type })) });
                }
                const lib = await migrateResources(session);
                return jsonResponse(200, { ok: true, ...await lib.browse() });
            }],
        ['/api/roleplay/resource', async (session, url) => {
                const preview = libraryFor(session).preview(url.searchParams.get('resourceId'));
                const text = preview.png ? JSON.stringify(previewTavernPng(preview.png), null, 2) : preview.text;
                return jsonResponse(200, { ok: true, resource: preview.resource, text });
            }],
        ['/api/roleplay/download', async (session, url) => libraryFor(session).openDownload(url.searchParams.get('resourceId'))],
    ];
    for (const [path, handler] of resourceRoutes)
        ctx.effect(() => ctx.connection.fetch.register({ requestBody: 'buffered', path, methods: ['GET'], fetch: async (request) => {
                try {
                    const url = new URL(request.url), session = await resolveRoleplaySession(url.searchParams.get('sessionId'));
                    if (!session)
                        return jsonResponse(404, { ok: false, error: '角色扮演会话不存在' });
                    assertWorkspaceSession(session);
                    return await handler(session, url);
                }
                catch {
                    return jsonResponse(404, { ok: false, error: '资源不存在、损坏或不属于当前工作区' });
                }
            } }), `roleplay: resource route ${path}`);
    return { startExportJob };
}
export function registerMaintenanceRoute({ ctx, resolveRoleplaySession, maintenanceJobs, retryableArchiveTurn, latestStatusEvent, selectedStatusGeneration, runStatusObligation, selectedStatusRecord }) {
    ctx.effect(() => ctx.connection.fetch.register({ requestBody: 'buffered',
        path: '/api/roleplay/maintenance', methods: ['POST'],
        fetch: async (request) => {
            try {
                const body = await request.json();
                const session = await resolveRoleplaySession(body.sessionId);
                if (!session)
                    return jsonResponse(404, { ok: false, error: '角色扮演会话不存在' });
                if (body.action === 'status')
                    return jsonResponse(200, { ok: true, job: maintenanceJobs.get(session.id) ?? null });
                const statusEvent = body.action === 'status-rebuild' ? latestStatusEvent(session) : undefined;
                if (body.action === 'status-rebuild' && selectedStatusGeneration?.(session, statusEvent ?? null)?.kind === 'schema-maintenance') {
                    return jsonResponse(409, { ok: false, error: '不需要重新生成叙事状态栏，当前变量由schema面板提供' });
                }
                const active = maintenanceJobs.get(session.id);
                if (active?.state === 'running' || active?.state === 'waiting-main')
                    return jsonResponse(200, { ok: true, job: active });
                const found = await ctx.sessionController.resolveAgent(session.id);
                // Two windows may enter before either agent lookup resolves. Join the
                // job that won that interval, even if it already finished (e.g. no new story).
                const started = maintenanceJobs.get(session.id);
                if (started && started !== active)
                    return jsonResponse(200, { ok: true, job: started });
                if (!found?.agent || 'error' in found)
                    return jsonResponse(404, { ok: false, error: '会话尚未就绪' });
                const agent = found.agent;
                if (found.agent.status === 'running')
                    return jsonResponse(409, { ok: false, error: '请等待当前剧情生成结束' });
                const kind = body.action === 'retry-archive' ? 'retry-archive' : body.action === 'status-rebuild' ? 'status-rebuild' : 'notes';
                if (kind === 'retry-archive' && (body.turnStartSeq === undefined || retryableArchiveTurn?.(session) !== body.turnStartSeq))
                    return jsonResponse(409, { ok: false, error: '归档状态已变化，请返回当前世界线检查。' });
                const job = { id: randomUUID(), kind, state: 'running', startedAt: Date.now() };
                if (kind === 'retry-archive')
                    job.atSeq = body.turnStartSeq;
                maintenanceJobs.set(session.id, job);
                Promise.resolve().then(async () => {
                    if (kind === 'retry-archive') {
                        const engine = agent.ctx?.get?.('compaction') ?? ctx.get('compaction');
                        if (!engine?.compactNow)
                            throw Error('剧情归档服务尚未就绪');
                        const checkpoint = await engine.compactNow(agent, undefined, undefined, true);
                        if (!checkpoint)
                            throw Error('当前分支没有可归档的剧情，请检查记忆设置。');
                    }
                    else if (kind === 'notes') {
                        const engine = agent.ctx?.get?.('compaction') ?? ctx.get('compaction');
                        if (!engine?.organizeNow)
                            throw new Error('导演笔记服务尚未就绪');
                        job.result = await engine.organizeNow(agent);
                    }
                    else {
                        const event = statusEvent;
                        if (!event)
                            throw new Error('当前分支缺少已完成正文');
                        job.atSeq = event.seq;
                        const result = await runStatusObligation(session, event, 'maintenance', { force: true, agent });
                        if (result?.state === 'waiting-main') {
                            job.state = 'waiting-main';
                            return;
                        }
                        if (result?.state !== 'completed' || result.publicationState !== 'published' ||
                            selectedStatusRecord(session)?.provenance?.triggerId !== result.trigger.id) {
                            throw new Error('状态栏生成或发布未完成，请重试');
                        }
                        job.result = { triggerId: result.trigger.id, atSeq: event.seq };
                    }
                    job.state = 'completed';
                }).catch(error => {
                    const pending = isInlinePending(error);
                    job.state = pending ? 'waiting-main' : 'failed';
                    job.error = pending ? null : String(error?.message ?? error);
                }).finally(() => {
                    if (job.state !== 'waiting-main')
                        job.finishedAt = Date.now();
                });
                return jsonResponse(202, { ok: true, job });
            }
            catch (error) {
                return jsonResponse(500, { ok: false, error: String(error?.message ?? error) });
            }
        },
    }), 'roleplay: explicit maintenance jobs');
}
