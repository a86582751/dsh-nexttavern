// Generated from runtime/alpha3/src/core/roleplay-loop.ts; edit the TypeScript source.
import { randomUUID } from 'node:crypto';
import { INVALID_TOOL_ARGUMENTS_CODE } from 'dsh-nexttavern-native-llm';
import { ensureSessionHistory } from './session-history.js';
import { StoryMemoryPreparationError } from './roleplay-preparation-types.js';
import { residentAuthorSections } from './roleplay-author-contributions.js';
import { createTaskRetirement, maintenanceSettingAccess, provenImportPreludeAssistants } from './tavern-task-retirement.js';
import { admitsTaskTool, currentTurnManagesCard, createTaskActivityCursor, createTaskHistoryClassification, inlineTaskDelivery, inlineTaskEnvelope, taskProjectionEvents, taskStoryOrigin, unansweredInlineReminder } from './tavern-task-context.js';
import { createAdaptationStore } from './card-adaptation.js';
import { keyOf, cloneRecord, recordSha256, textOf } from './roleplay-data.js';
import { eventsOf, surfaceEvents, surfaceEntries, retireRoleplayContexts, retainRoleplayWindowContinuity, canonicalAssistantForTurn } from './roleplay-context.js';
import { CHARACTER_PERSONA } from './character-cluster.js';
import { tavernTaskToolBoundary, inlineTaskInstruction, taskPhaseMessage, isInlinePending, inlineTaskMessages, internalTaskSeqs } from './tavern-tasks.js';
import { cloneRoleplayTavernLoreDataV1 } from './roleplay-tavern-lore-data.js';
import { legacyTaskSubmitDescription, legacyTaskSubmitParameters } from './roleplay-task-tools.js';
// RC5 and the on-demand CUA provider use the same section for both tool
// modes. The host owns its content, skill discovery and fallback to full text.
const computerUse = ['cua', 'cua_run_code'];
const backgroundJobs = ['job_kill', 'job_list', 'job_output'];
// Preserve file import, writing, the skill loader and roleplay entries.
const hostWorkTools = new Set([
    'bash', 'pwsh', 'apply_patch', 'edit', 'glob', 'grep', 'load_workspace_dependencies',
    ...backgroundJobs, 'web_fetch', 'web_search',
    'interrupt_agent', 'list_agents', 'send_message', 'subagent', 'wait_agent',
]);
const hostSurfaceSections = new Set(['harness:source', 'app:web-surface', 'ui:deliverable-file-references']);
/** Bound silence at the native request boundary without changing adapter
 * options, retrying a paid call or discarding queued player input. */
export function createFirstResponseWatchdog(timeoutMs = 90000) {
    const pending = new Map();
    const clear = (id) => { const item = pending.get(id); if (!item)
        return; clearTimeout(item.timer); item.signal.removeEventListener('abort', item.abort); pending.delete(id); };
    return {
        begin(agent, turn, step, signal) {
            const id = agent.session.id;
            clear(id);
            if (signal.aborted)
                return;
            const abort = () => clear(id);
            const item = { turn, step, signal, abort, timer: setTimeout(() => {
                    if (pending.get(id) !== item || signal.aborted)
                        return;
                    clear(id);
                    agent.cancel({ kind: 'hook', reason: `模型请求 ${timeoutMs / 1000} 秒未返回正文、推理或工具输出，已停止等待；可重试。观察起点为开始消费原生模型流，不代表 HTTP 已发出。turn=${turn}, step=${step}` }, { keepInbox: true });
                }, timeoutMs) };
            pending.set(id, item);
            signal.addEventListener('abort', abort, { once: true });
        },
        observe(session, event) {
            const item = pending.get(session.id);
            if (!item || Number(event.data?.turn) !== item.turn)
                return;
            if (event.type === 'turn/end' || (Number(event.data?.step) === item.step && (event.type === 'step/end' || event.type === 'assistant/message')))
                clear(session.id);
        },
        observeStream(session, frame) {
            const item = pending.get(session.id);
            if (!item)
                return;
            // Only the stream start carries the turn and step that own this attempt.
            if (frame.type === 'start') {
                if (frame.turn === item.turn && frame.step === item.step)
                    item.attemptId = frame.attemptId;
            }
            else if (frame.attemptId === item.attemptId && (frame.type === 'end'
                || frame.type === 'chunk' && frame.chunk.type === 'finish'))
                clear(session.id);
        },
        observeFirstOutput(session, attemptId) {
            if (pending.get(session.id)?.attemptId === attemptId)
                clear(session.id);
        },
        dispose() { for (const id of pending.keys())
            clear(id); },
    };
}
export function registerRoleplayLoop({ ctx, T, tavernTasks, clusterJob, isRoleplaySession, characterCluster, activeCardWorkflow, taskAgents, ensureState, clusterPhase, withDecisionMutationLock, normalizeDecisionRecord, resumeStatusMaintenance, resumeMemoryWork, resumeCardWorkflows, resumeNovelExports, withImportLock, ensureBranch, buildPhaseA, buildPhaseACandidate, reconcileCanonicalPlayerVariants, buildForkLookupIndex, characterRoster, storyWindowSettings, runStatusObligation, publishTurnDecision, runPhaseBC, adaptationScope, importPromptCheckpoint, authorContext, inputBinding, inputSnapshotCurrent, programOpeningOwner, rowFacts, firstResponseTimeoutMs, submissionBindings, projections, storyEntryReader, ownsStoryMemoryCompletion, nativeOwnerForSeq, previousWorldbook, statusStory, }) {
    const retirement = createTaskRetirement({ internalTaskSeqs, inlineTaskEnvelope,
        createClassification: createTaskHistoryClassification, ...projections ? { projections } : {} });
    const retirePriorTasks = (session, turn) => retirement.retireSettledInlineContexts(session, turn, (id, ownerId) => tavernTasks.contextJob({ id: ownerId }, id), seq => nativeOwnerForSeq?.(session, seq));
    const workflows = (session) => {
        const existing = retirement.workflows(session);
        if (existing)
            return existing;
        const cursor = createTaskActivityCursor();
        for (const event of taskProjectionEvents(session))
            cursor.advance(event);
        return cursor.workflows;
    };
    const preparationRecordKey = (sid) => keyOf(sid, 'task-preparation');
    const handledImportPrompts = new Map();
    const firstResponse = createFirstResponseWatchdog(firstResponseTimeoutMs);
    ctx.effect(() => () => firstResponse.dispose(), 'roleplay: first model output deadline');
    const requestSignals = new WeakMap();
    ctx.on('agent/request', async (payload, next) => {
        const config = await next(), agent = payload.agent;
        await ensureSessionHistory(agent.session, payload.signal);
        if (isRoleplaySession(agent.session) && !(Number(agent.options?.subagentDepth) > 0)) {
            const binding = inputBinding?.(agent);
            submissionBindings.begin(payload, binding?.readClaimedMaintenanceInput()?.messages ?? binding?.readClaimedMessages());
            requestSignals.set(agent.session, { agent, turn: payload.turn, step: payload.step, signal: payload.signal });
        }
        return config;
    });
    ctx.on('agent/request-finish', async (payload, next) => {
        const { agent, turn, step, signal, reason, retryPolicy } = payload;
        if (reason.kind !== 'error' && reason.kind !== 'aborted')
            return next();
        const { failure } = reason;
        if (failure.code !== INVALID_TOOL_ARGUMENTS_CODE || retryPolicy?.mode !== 'normal' || !retryPolicy.maxRetries
            || retryPolicy.retryableCodes.includes(failure.code))
            return next();
        const request = requestSignals.get(agent.session), binding = inputBinding?.(agent);
        if (signal.aborted || request?.agent !== agent || request.signal !== signal || request.turn !== turn || request.step !== step
            || binding?.currentStep()?.kind !== 'maintenance' || binding.readClaimedMaintenanceInput()?.turn !== turn)
            return next();
        // An existing provider policy owns its retry count. Supply one fallback
        // only when the owned maintenance request needs this additional code.
        payload.retryPolicy = { ...retryPolicy, maxRetries: 1, retryableCodes: [...retryPolicy.retryableCodes, failure.code] };
        try {
            return await next();
        }
        finally {
            payload.retryPolicy = retryPolicy;
        }
    }, { prepend: true });
    ctx.on('llm/stream', (options, next) => {
        const request = submissionBindings.capture(options);
        const stream = next();
        if (!request)
            return stream;
        return (async function* () {
            for await (const chunk of stream) {
                // Settle the dispatched generations before Native ends the turn and
                // its idle handlers can recover unfinished obligations.
                if (chunk.type === 'finish' && chunk.reason.kind === 'error') {
                    await tavernTasks.rejectInlineRequest(request.session, request.tasks, chunk.reason.failure);
                }
                yield chunk;
            }
        })();
    }, { global: true });
    ctx.on('agent/assistant-stream', ({ agent, frame }) => {
        const request = requestSignals.get(agent.session);
        if (request?.agent !== agent)
            return;
        if (frame.type === 'start') {
            if (frame.turn !== request.turn || frame.step !== request.step || !agent.cancel)
                return;
            firstResponse.begin({ session: agent.session, cancel: agent.cancel.bind(agent) }, frame.turn, frame.step, request.signal);
        }
        firstResponse.observeStream(agent.session, frame);
    }, { global: true });
    ctx.on('nexttavern/request-first-output', ({ agent, attemptId }) => {
        if (requestSignals.get(agent.session)?.agent === agent)
            firstResponse.observeFirstOutput(agent.session, attemptId);
    }, { global: true });
    ctx.on('session/event', (session, event) => {
        const ended = submissionBindings.observe(session, event);
        firstResponse.observe(session, event);
        // Only an actually dispatched management request can finish a rebuild.
        if (ended)
            void resumeStatusMaintenance(ended.session, ended.agent, ended.tasks)
                .catch(() => ctx.logger?.warn?.('roleplay: failed to close status maintenance'));
    }, { global: true });
    const authorPrompts = new WeakMap();
    const currentTurn = (session) => {
        if (storyEntryReader)
            return storyEntryReader.currentTurn(session);
        const events = eventsOf(session);
        for (let i = events.length - 1; i >= 0; i--)
            if (events[i]?.type === 'turn/start')
                return events[i]?.data?.turn;
        return undefined;
    };
    const residentContext = (session) => (publishedAuthor) => {
        const cached = authorPrompts.get(session), turn = currentTurn(session);
        if (turn === undefined || !cached || cached.turn !== turn)
            return [];
        // A maintenance reference names current author text that the model has
        // already seen in this turn. The sent sections own the latter fact.
        // Schema jobs already carry the rendered author material. A passive read
        // cannot reconstruct it and would reject dynamic supplemental lore.
        const author = !publishedAuthor && cached.sections.length && authorContext ? authorContext(session).parts.filter(part => cached.sections.some(section => section.name === part.section && section.text.includes(part.renderedText))) : [];
        // General string substitution is limited to the latest turn. A status
        // rebuild resolves older canonical replies separately by their exact seq.
        const story = (storyEntryReader?.surfaceEntriesForTurn(session, turn)
            ?? surfaceEntries(session).filter(entry => entry.turn === turn))
            .map(entry => ({ name: `本轮${entry.kind === 'assistant' ? '正文' : '玩家输入'} seq=${entry.seq}`, text: entry.text }));
        return [...author, ...story];
    };
    const importSteps = ['rp_card_import_chunk', 'rp_card_import_stage', 'rp_card_import_finalize'];
    const exportSteps = ['rp_card_export_chunk', 'rp_card_export_finalize'];
    const researchSteps = ['rp_source_read', 'rp_source_note', 'rp_source_notes', 'rp_source_search',
        'rp_source_index', 'rp_source_research', 'rp_source_finish'];
    const adaptationStore = createAdaptationStore(T.branch);
    const bounded = (kind, allowed) => ({ kind, allows: name => allowed.has(name) });
    const currentPhase = (session) => {
        const events = eventsOf(session);
        for (let index = events.length - 1; index >= 0; index--) {
            const event = events[index];
            if (event.type === 'turn/start' || event.type === 'turn/end')
                break;
            const source = event.type === 'user/message' ? event.data?.source : null;
            if (source?.kind === 'roleplay-tasks' && source.form === 'phase')
                return String(source.stage);
        }
        return undefined;
    };
    const toolBoundary = (agent) => {
        if (clusterJob(agent))
            return bounded('cluster', new Set(['rp_history']));
        const task = tavernTaskToolBoundary(T.branch, agent);
        if (task)
            return bounded('task', task);
        const session = agent?.session;
        if (!session || !isRoleplaySession(session))
            return undefined;
        const workflow = activeCardWorkflow(session);
        let importing = workflow?.kind === 'card-import', exporting = workflow?.kind === 'card-export';
        // Legacy manual sources keep their existing current-branch recovery path.
        // A record owned by a stopped job never reopens that job's capabilities.
        const manualPrefixes = [keyOf(session.id, 'import-'), keyOf(session.id, 'export-')];
        for (const [key, record] of T.branch.entriesPrefix?.(manualPrefixes) ?? T.branch.entries()) {
            if (record.workflowId)
                continue;
            if (record.sessionId === session.id && key === keyOf(session.id, `import-${record.importId}`)
                && ['staging', 'committing', 'recovery-required'].includes(String(record.status)))
                importing = true;
            if (record.branchId === session.id && key === keyOf(session.id, `export-${record.exportId}`)
                && ['reviewing', 'committing'].includes(String(record.status)))
                exporting = true;
        }
        const binding = inputBinding?.(agent), view = binding?.current();
        const claimed = binding?.readClaimedMessages();
        // Native claims before assembly; its owned continuation and original
        // source metadata are available before pre-step publishes a phase message.
        let phase = view?.kind === 'maintenance' ? 'after-story' : undefined;
        if (!phase && claimed) {
            if (claimed.length && claimed.every(message => message.source?.kind === 'roleplay-tasks' && message.source.form === 'phase'))
                phase = String(claimed.at(-1).source?.stage);
        }
        else if (!phase)
            phase = currentPhase(session);
        let playerManagement = false;
        const step = phase === 'management' && view?.kind === 'management' ? binding?.currentStep() : undefined;
        if (binding && step) {
            try {
                playerManagement = binding.originalMessages(step).some(message => message.source.kind === 'user');
            }
            catch { /* Preserve the existing internal-management boundary when its Native claim is unavailable. */ }
        }
        if (phase && !['story', 'character-cast'].includes(phase) && !playerManagement) {
            const allowed = new Set(['rp_task_read', 'rp_task_submit']);
            for (const job of tavernTasks.pending(session))
                for (const name of job.allowedTools ?? []) {
                    if (admitsTaskTool(name))
                        allowed.add(name);
                }
            if (phase === 'after-story')
                allowed.add('rp_setting');
            if (importing)
                for (const name of ['rp_card_import_begin', ...importSteps])
                    allowed.add(name);
            if (exporting)
                for (const name of ['rp_card_export_begin', ...exportSteps])
                    allowed.add(name);
            const transition = view?.kind === 'legacy' ? binding?.existingTransition() : undefined;
            let legacyImportId;
            if (transition?.legacyRecord) {
                try {
                    transition.lease.checkActivation();
                    legacyImportId = transition.legacyRecord.importId;
                    for (const name of importSteps)
                        allowed.add(name);
                }
                catch { /* A stopped lease cannot create a maintenance import exception. */ }
            }
            return { ...bounded('maintenance', allowed), phase, ...legacyImportId ? { legacyImportId } : {} };
        }
        const hidden = new Set(['rp_status_set', 'rp_setting_evidence', ...importSteps, ...exportSteps, ...researchSteps, 'rp_source_close']);
        if (!characterCluster.read(session).enabled)
            hidden.add('rp_character_cast');
        if (importing)
            for (const name of importSteps)
                hidden.delete(name);
        if (exporting)
            for (const name of exportSteps)
                hidden.delete(name);
        // The Native task projection already follows append-only authoring and
        // research transitions. Only raw, unowned history needs the full fold.
        const work = workflows(session);
        if (work.adapting) {
            hidden.delete('rp_source_close');
            const progress = adaptationStore.selectedProgress(adaptationScope?.(session) ?? session.id);
            if (progress)
                for (const name of researchSteps)
                    hidden.delete(name);
        }
        const storyInput = view ? view.kind === 'story' : phase === 'story' || phase === 'character-cast';
        const narrative = storyInput && !workflow && !importing && !exporting && !work.adapting && !work.authoringThisTurn;
        if (storyInput)
            for (const name of computerUse)
                hidden.add(name);
        return { kind: 'main', phase: narrative ? 'story' : undefined,
            allows: name => !hidden.has(name) && (!narrative || !hostWorkTools.has(name)) };
    };
    // The PTC runtime calls registered handlers directly. Keep the explicit
    // variant, too, so it enforces the same identity that its SDK declares.
    const legacySubmission = { description: legacyTaskSubmitDescription, parameters: legacyTaskSubmitParameters };
    ctx.on('nexttavern/project-step-tools', agent => {
        if (!agent.session)
            return;
        const boundary = toolBoundary(agent);
        const maintenance = inputBinding?.(agent)?.readClaimedMaintenanceInput();
        if (!boundary && !maintenance)
            return;
        const bound = maintenance && submissionBindings.toolsFor(agent, maintenance);
        return tool => {
            if (boundary && !boundary.allows(tool.name))
                return;
            if (tool.name === 'rp_task_submit')
                return bound?.submit ?? legacySubmission;
            if (tool.name === 'rp_task_read' && bound)
                return bound.read;
            return tool;
        };
    });
    ctx.on('system-prompt/assemble', async (_assembly, context, next) => {
        await ensureSessionHistory(context.agent?.session);
        const assembly = await next();
        const agent = context.agent, boundary = toolBoundary(agent);
        if (!boundary || !agent)
            return assembly;
        const declared = context.toolStep?.declarations;
        const ptc = declared?.some(entry => entry.name === 'run_code') === true;
        const writing = boundary.phase === 'story', settling = boundary.phase === 'after-story';
        const focused = writing || settling;
        // RC5 refreshContext restores required providers before a plain request.
        // Keep required identity and policy stable across story and maintenance.
        const contexts = focused ? assembly.contexts.filter(section => !hostSurfaceSections.has(section.name) && section.name !== 'tool:subagent:depth')
            : assembly.contexts;
        const projected = { ...assembly, contexts, sections: assembly.sections.filter(section => {
                if (section.name === 'tools:sdk' || section.name === 'tools:ptc-only')
                    return ptc;
                // These host sections are not named after their individual tool.
                if (section.name === 'computer-use:dsh-cua')
                    return computerUse.some(boundary.allows);
                if (section.name === 'tool:jobs')
                    return backgroundJobs.some(boundary.allows);
                if (focused && section.name === 'roleplay:card-workflows')
                    return settling && (boundary.allows('rp_card_import_chunk') || boundary.allows('rp_card_export_chunk'));
                if (settling && (section.name === 'roleplay:style-policy' || section.name === 'context:file-reference'
                    || section.name === 'deployment:persona-prefix'))
                    return false;
                if ((writing || boundary.kind !== 'main') && hostSurfaceSections.has(section.name))
                    return false;
                return !section.name.startsWith('tool:') || boundary.allows(section.name.slice(5));
            }) };
        if (boundary.kind === 'cluster')
            return { ...projected, contexts: projected.contexts.filter(s => /^(sandbox|approval):/.test(s.name)),
                sections: [{ name: 'roleplay:character-persona', order: 0, text: CHARACTER_PERSONA }, ...projected.sections.filter(s => s.name === 'tool:rp_history'
                        || s.name === 'tools:sdk' || s.name === 'tools:ptc-only' || /^(sandbox|approval):/.test(s.name) || s.name === 'harness:identity')] };
        if (settling)
            projected.sections.push({ name: 'roleplay:maintenance', order: 1000,
                text: '当前只处理待办，不续写故事。使用当前工具接口提交结果。任务资料中的输出格式只约束提交参数，普通消息不会写入任务。' });
        if (boundary.kind === 'main') {
            // Also strip stale catalogs supplied by cached/restored tool surfaces.
            if (!isRoleplaySession(context.agent?.session))
                return assembly;
            const session = context.agent?.session;
            if (session && authorContext) {
                const sections = assembly.sections.flatMap(section => (section.name === residentAuthorSections.cards || section.name === residentAuthorSections.rules)
                    && typeof section.text === 'string' && section.text.length ? [{ name: section.name, text: section.text }] : []);
                authorPrompts.set(session, { turn: currentTurn(session), sections });
            }
            return projected;
        }
        // Native toolFilter leaves own-scope tool instructions in the prompt even
        // when their schemas are removed. Keep guidance for actual end capabilities;
        // PTC remains only their transport. Preserve task and security context.
        return projected;
    });
    ctx.effect(() => ctx.tools.guard?.(execution => {
        if (execution.name === 'rp_status_set')
            return '旧状态工具已停用；正文完成后由系统自动维护状态栏，不要重试或改用其他写入工具。';
        const boundary = toolBoundary(execution.agent);
        if (!boundary)
            return;
        // The host owns existence and native/PTC collapse of this reserved
        // transport; each actual SDK sub-dispatch still passes this guard.
        const transport = execution.name === 'run_code';
        if (!transport && !boundary.allows(execution.name))
            return '当前阶段尚未开放该工具。使用已提供的导入、导出或研究入口开始流程；维护任务仅使用其指定工具。';
        if (boundary.kind !== 'maintenance')
            return;
        // The main writer may hand off a discovered defect after publishing prose.
        // Inline maintenance must still not synchronously rewrite author settings.
        const settingArgs = execution.arguments;
        if (boundary.phase === 'after-story' && execution.name === 'rp_setting' && settingArgs && typeof settingArgs === 'object'
            && maintenanceSettingAccess(settingArgs.action))
            return;
        if (execution.name === 'rp_setting')
            return '正文后的维护只允许读取设定、提交修补任务和查看结果。';
        const args = execution.arguments;
        if (boundary.legacyImportId && importSteps.includes(execution.name) && args?.import_id !== boundary.legacyImportId)
            return '当前维护只允许继续其实际绑定的导入来源。';
    }), 'roleplay: maintenance tool boundary');
    const taskOptions = (session, afterStoryTurn) => ({
        sessionId: session.id, resident: residentContext(session),
        previousWorldbook: afterStoryTurn === undefined ? undefined : () => previousWorldbook?.(session),
        statusStory: afterStoryTurn === undefined ? undefined : (seqs) => statusStory?.(session, afterStoryTurn, seqs),
        directorNotes: afterStoryTurn === undefined ? undefined : () => storyEntryReader?.directorNotesForTurn(session, afterStoryTurn),
        numericalSnapshot: afterStoryTurn === undefined ? undefined : () => storyEntryReader?.numericalSnapshotForTurn(session, afterStoryTurn)
    });
    const taskInstruction = (session, pending = tavernTasks.pending(session), afterStoryTurn) => inlineTaskInstruction(pending, taskOptions(session, afterStoryTurn));
    ctx.on('agent/pre-step', async (payload, next) => {
        const session = payload?.agent?.session;
        await ensureSessionHistory(session, payload.signal);
        if (!session || !isRoleplaySession(session) || Number(payload.agent?.options?.subagentDepth) > 0)
            return next();
        taskAgents.set(session.id, payload.agent);
        const programmaticGeneration = !!payload.agent.programmaticGeneration;
        const programmaticOpening = programmaticGeneration && payload.step === 1;
        const input = programmaticGeneration ? undefined : inputBinding?.(payload.agent);
        let inputStep = input ? await input.beginStep({ turn: payload.turn, step: payload.step,
            signal: payload.signal ?? AbortSignal.abort('Native step signal missing') }) : undefined;
        const assertInput = () => {
            if (!input || !inputStep)
                return;
            const result = input.checkCurrency(inputStep);
            if (result.kind === 'blocked')
                throw new Error(result.code);
        };
        const imported = importPromptCheckpoint?.(session);
        if (payload.step > 1 && imported && handledImportPrompts.get(session.id) !== imported.importId) {
            retirement.retireCompletedTaskContexts(session, payload.turn, imported);
            handledImportPrompts.set(session.id, imported.importId);
        }
        const researchOwner = adaptationScope?.(session) ?? session.id;
        retirement.retireCoarseResearchReads(session, researchOwner);
        retirement.retireAdaptationReads(session, createAdaptationStore(T.branch).checkpoints(researchOwner, session.id));
        const st = ensureState(session.id);
        if (input && inputStep?.kind === 'management') {
            // A manual rebuild may follow a failed turn without a player message.
            // Keep its old calls in history, out of the new submission prompt.
            if (payload.step === 1)
                retirePriorTasks(session, payload.turn);
            // The durable phase is interpreted by canonical story/state/memory
            // readers. A model may still emit readable raw chat text in this scope.
            retireRoleplayContexts(session, payload.turn, [], { retireNumerical: true });
            const decision = await next();
            assertInput();
            if (decision.kind !== 'enter')
                return decision;
            await input.prepare(inputStep);
            assertInput();
            const original = input.originalMessages(inputStep);
            const internal = original.length > 0 && original.every(message => message.source?.kind === 'roleplay-tasks'
                && message.source.form === 'phase' && message.source.stage === 'management');
            if (internal) {
                const nominated = original.flatMap(message => {
                    const tasks = inlineTaskEnvelope(textOf(message.content));
                    return Array.isArray(tasks) ? tasks : [];
                });
                // A stale wake may finish without a request only before its first
                // step. After a tool submission the owning workflow must publish the
                // result and let Native finish the already-running turn.
                const liveTask = ({ id, generation }) => {
                    const job = tavernTasks.contextJob(session, id);
                    return job && job.generation === generation && (job.status === 'queued' || job.status === 'running') ? job : undefined;
                };
                const kickoff = (message) => !!message.source?.jobId
                    && ['card-import', 'card-export', 'card-convert', 'novel-export'].includes(String(message.source.jobKind));
                const workflowWake = original.some(kickoff);
                const first = payload.step === 1;
                if (first && !workflowWake && nominated.length && !nominated.some(liveTask)) {
                    input.completeWithoutRequest(inputStep);
                    return { ...decision, messages: [] };
                }
                let workflowPending = false;
                if (workflowWake) {
                    // HTTP only queues the owner. Register its real task/validator before
                    // the first request, then resume it after submission to publish output.
                    try {
                        await resumeCardWorkflows(session, payload.agent, payload.signal);
                        await resumeNovelExports(session, payload.agent, payload.signal);
                    }
                    catch (error) {
                        if (!isInlinePending(error))
                            throw error;
                        workflowPending = true;
                    }
                }
                // A manual save can land between two source reads of the same
                // workflow. Reconcile notes before publishing the next task set.
                let retired;
                try {
                    if (!workflowPending)
                        await resumeStatusMaintenance(session, payload.agent);
                    retired = await resumeMemoryWork(session, payload.agent, payload.signal, workflowPending ? payload.turn : undefined);
                }
                catch (error) {
                    if (!isInlinePending(error))
                        throw error;
                }
                // A cancel can retire the last workflow child while notes settle.
                // Only the live rows can supply the next maintenance instruction.
                const workflowTasks = workflowPending ? tavernTasks.pending(session) : undefined;
                if (workflowTasks?.length) {
                    assertInput();
                    return { ...decision, messages: inlineTaskMessages(session, 'management', workflowTasks, { resident: residentContext(session) }) };
                }
                if (first && nominated.length && (workflowWake || retired && nominated.some(task => task.id === retired))) {
                    assertInput();
                    // The workflow settled above. Preserve only live nominations from
                    // this claim. Other inbox items keep their own running turns.
                    const remaining = nominated.map(liveTask).filter(job => job !== undefined);
                    if (remaining.length)
                        return { ...decision, messages: inlineTaskMessages(session, 'management', remaining, { force: true, resident: residentContext(session) }) };
                    input.completeWithoutRequest(inputStep);
                    return { ...decision, messages: [] };
                }
                // Cancellation can land after steer but before the first claim.
                // A settled kickoff has no work for the model. Keep the ordinary
                // driver if another input arrived while the workflow was running.
                const settledKickoff = first && original.every(kickoff)
                    && !activeCardWorkflow(session) && !(workflowTasks ?? tavernTasks.pending(session)).length
                    && !payload.agent.inbox.hasPending;
                if (settledKickoff) {
                    assertInput();
                    input.completeWithoutRequest(inputStep);
                    return { ...decision, messages: [] };
                }
                // The owning task host already supplied its complete actual envelope.
                // Replacing it with player-management prose loses the queued task
                // input and causes idle wake/retry loops. Never grant this exception
                // to a player message or reconstruct an envelope from guessed ids.
                const originalIds = new Set(original.map(message => message.id));
                return { ...decision, messages: decision.messages.filter(message => message.source?.kind !== 'roleplay-context'
                        && (message.source?.kind !== 'roleplay-tasks' || originalIds.has(message.id))) };
            }
            return { ...decision, messages: [taskPhaseMessage('management', '当前只开放角色卡导入、开场选择及会话管理。按玩家请求调用实际工具并说明结果；本轮回复不作为剧情、状态或记忆事实。'),
                    ...decision.messages.filter(message => message.source?.kind !== 'roleplay-context' && message.source?.kind !== 'roleplay-tasks')] };
        }
        if (input && inputStep?.kind === 'maintenance') {
            // A failed tool result normally invites another model step. A terminal
            // schema submission has already exhausted the only task in this request.
            // Keep the Native tool error and story anchor, without paying for a reply
            // that cannot repair the stored generation.
            const prior = submissionBindings.previousAfterStoryTask(payload);
            if (prior?.kind === 'schema-maintenance') {
                const job = tavernTasks.contextJob(session, prior.id);
                if (job?.generation === prior.generation && job.status === 'failed')
                    throw Error('SCHEMA_MAINTENANCE_TASK_FAILED');
            }
            // Native has claimed only this owner's after-story envelope. Keep that
            // actual envelope and the original immutable snapshot; do not rebuild
            // Phase A or append the player's original claim for a second time.
            await input.prepare(inputStep, input.persistedCurrency()?.snapshot);
            assertInput();
            const decision = await next();
            assertInput();
            return decision;
        }
        // Preserve old records for diagnostics, but never resume superseded
        // per-turn semantic preparation after upgrading to direct notes.
        for (const job of tavernTasks.active(session)) {
            if (job.kind !== 'memory' || job.input?.taskStage || !['queued', 'running'].includes(job.status))
                continue;
            const system = String(job.input?.system ?? '');
            if (system.includes('场景状态分析器') || system.includes('记忆提取器')) {
                await tavernTasks.cancel(session, job.id);
            }
        }
        if (clusterPhase(session)?.stage === 'character-cast' && !characterCluster.read(session).enabled) {
            const decision = await next();
            return decision?.kind === 'enter' ? { ...decision, messages: [taskPhaseMessage('story', '玩家已关闭角色集群，现在按通常方式创作正文。未完成的人物推演不是剧情事实。'), ...decision.messages] } : decision;
        }
        let preparation = T.branch.get(preparationRecordKey(session.id));
        if (preparation?.sessionId !== session.id || preparation.turn !== payload.turn)
            preparation = null;
        const hasUser = programmaticOpening || payload.messages.some(m => m.role === 'user' && m.source?.kind === 'user');
        if (hasUser && payload.step === 1) {
            if (!tavernTasks.pending(session).length) {
                retirement.retireCompletedTaskContexts(session, payload.turn);
            }
            else
                retirement.retireDeliveredDraft(session, payload.turn);
            await withDecisionMutationLock(session.id, async () => {
                const key = keyOf(session.id, 'current'), decision = normalizeDecisionRecord(T.decision.get(key));
                if (decision && decision.answered !== true && decision.superseded !== true)
                    await T.decision.put(key, { ...decision, answered: true, superseded: true, supersededAt: Date.now(), supersededReason: 'player-input' });
            });
            preparation = { schemaVersion: 1, id: inputStep?.currency.preparationId ?? randomUUID(), sessionId: session.id, branchId: session.id, turn: payload.turn,
                messages: inputStep?.kind === 'story' ? [] : cloneRecord(payload.messages),
                ...(inputStep?.kind === 'story' ? { inputPreparation: inputStep.currency } : {}),
                status: 'preparing', createdAt: Date.now(), sourceHash: recordSha256(payload.messages) };
            const stored = rowFacts ? cloneRoleplayTavernLoreDataV1(preparation, 16_777_216, { nodes: 131072, depth: 66 }) : preparation, key = preparationRecordKey(session.id), written = rowFacts?.beforeWrite(session, key, 'task-preparation', stored);
            await T.branch.put(key, stored);
            written?.readback();
            if (rowFacts)
                assertInput();
        }
        await tavernTasks.invalidate(session);
        if (hasUser && payload.step === 1) {
            retirePriorTasks(session, payload.turn);
            retirement.retireUsedStoryReads(session, payload.turn);
        }
        try {
            await resumeStatusMaintenance(session, payload.agent);
            await resumeMemoryWork(session, payload.agent, payload.signal);
            await resumeCardWorkflows(session, payload.agent, payload.signal);
            await resumeNovelExports(session, payload.agent, payload.signal);
        }
        catch (error) {
            if (isInlinePending(error) && !programmaticOpening) {
                if (input && inputStep)
                    await input.prepare(inputStep);
                return { kind: 'enter', messages: inlineTaskMessages(session, 'management', tavernTasks.pending(session), { resident: residentContext(session) }) };
            }
            throw error;
        }
        assertInput();
        if (!preparation || preparation.status !== 'preparing') {
            const decision = await next();
            assertInput();
            if (input && inputStep) {
                const snapshot = inputStep.kind === 'story' ? input.persistedCurrency()?.snapshot : undefined;
                await input.prepare(inputStep, snapshot);
            }
            return decision;
        }
        // A deferred stage returns immediately; the main loop is never awaited by
        // its own pre-step handler. The original player message is appended once,
        // only when preparation has committed successfully.
        try {
            // Cold inheritance may replay Source writes and publish its ready marker.
            // Finish that owner before Phase A takes the same Session's Source FIFO.
            await ensureBranch(session);
            // Edit recovery takes the fork lock before Source FIFO. It must finish
            // before Phase A takes that FIFO; otherwise its numerical persistence
            // waits behind the Phase A operation that is awaiting this same recovery.
            await reconcileCanonicalPlayerVariants(session);
            assertInput();
            return await withImportLock(session.id, '__phase-a__', async () => {
                let decision;
                decision = await next();
                if (decision?.kind !== 'enter')
                    return decision;
                // Resumed preparations may contain last turn's injected context. Keep
                // only the original conversation input, never replay transient lore.
                assertInput();
                // Native owns and checks the exact original claim. This cast adapts its
                // stricter source union to the legacy Core dictionary view, without edits.
                const originalMessages = (inputStep?.kind === 'story'
                    ? input.originalMessages(inputStep) : preparation.messages)
                    .filter(m => m.source?.kind !== 'roleplay-context' && m.source?.kind !== 'roleplay-tasks');
                const staged = { ...payload, messages: cloneRecord(originalMessages), ...(inputStep?.kind === 'story'
                        ? { inputPreparation: inputStep.currency, assertInputCurrent: assertInput } : {}) };
                let candidate = await buildPhaseACandidate(session, staged, st);
                const commit = async () => {
                    assertInput();
                    await candidate.commit();
                    if (input && inputStep)
                        await input.prepare(inputStep, candidate.reference);
                    assertInput();
                    const key = preparationRecordKey(session.id), completed = { ...preparation, status: 'completed', completedAt: Date.now() }, stored = rowFacts ? cloneRoleplayTavernLoreDataV1(completed, 16_777_216, { nodes: 131072, depth: 66 }) : completed, written = rowFacts?.beforeWrite(session, key, 'task-preparation', stored);
                    await T.branch.put(key, stored);
                    written?.readback();
                    if (rowFacts)
                        assertInput();
                };
                const researching = workflows(session).adaptingAt(payload.turn);
                const needsCast = !programmaticOpening && !researching && characterCluster.read(session).enabled
                    && characterRoster(session).length > 0 && !activeCardWorkflow(session);
                // Native uses these phase messages as selection and story anchors.
                // Keep the boundaries nonempty for ordered Chat roles. The preset
                // owns the ordinary writing rules once, outside growing history.
                let instruction = '【玩家回合】';
                if (needsCast)
                    instruction = '本轮角色集群准备：现在还没有进入正文。请根据随后玩家输入选择预计出场的主要人物，先调用 rp_character_cast（无人出场时传空数组）。程序已备好人物上下文，禁止手工搬运。等待角色建议返回及程序的正文阶段通知后再开始写故事，不把选角说明写成正文。如果玩家要求读卡、写卡、管理或诊断，直接执行对应工具，不推演角色。';
                else if (researching)
                    instruction = '当前仍在长文本改编创作。按玩家要求继续阅读、问卷或写卡；用 rp_source_status/notes 恢复独立研究资料。尚未进入角色扮演，不把原著或草稿当作已发生剧情。用户要求停止改编回到原卡时调用 rp_source_close。';
                else if (programmaticOpening)
                    instruction = '现在进入正常正文阶段。先写完整的剧情正文，并按本轮卡片的格式要求保留作者指定的显示标记、状态栏和变量块。先前维护指令与工具结果仅是历史后台记录，不是待办或剧情；不要重复执行或复述。当前状态和笔记以随后最新锚点为准；以下是玩家原始输入。';
                const restore = taskPhaseMessage(needsCast ? 'character-cast' : 'story', instruction);
                const originalIds = new Set(originalMessages.map(m => m.id));
                const messagesForCandidate = () => {
                    const messages = candidate.snapshot.contextWindow.rollover
                        ? retainRoleplayWindowContinuity(session, decision.messages, candidate.continuityTailTokens) : decision.messages;
                    const remaining = messages.filter(m => !originalIds.has(m.id) && m.source?.kind !== 'roleplay-tasks' && m.source?.kind !== 'roleplay-context');
                    return { remaining, messages: [restore, ...candidate.anchors, ...originalMessages, ...remaining] };
                };
                const retirePrepared = () => retireRoleplayContexts(session, payload.turn, candidate.anchors, { completePhaseA: true });
                if (input && inputStep?.kind === 'story' && input.stagePhaseA(inputStep, {
                    current: () => candidate, messages: () => messagesForCandidate().messages,
                    rebuild: step => withImportLock(session.id, '__phase-a-source-data__', async () => {
                        inputStep = step;
                        staged.inputPreparation = step.currency;
                        preparation = { ...preparation, inputPreparation: step.currency };
                        candidate = await buildPhaseACandidate(session, staged, st);
                        retirePrepared();
                        assertInput();
                    }),
                    checkpoint: options => withImportLock(session.id, '__phase-a-checkpoint__', async () => {
                        candidate = await candidate.checkpoint(options);
                        retirePrepared();
                        assertInput();
                    }), commit: () => withImportLock(session.id, '__phase-a-commit__', commit),
                })) {
                    retirePrepared();
                    return { ...decision, messages: messagesForCandidate().messages };
                }
                // Legacy and no-material domains keep the original Phase-A lifecycle.
                if (candidate.needsCheckpoint)
                    candidate = await candidate.checkpoint();
                await commit();
                retirePrepared();
                const { remaining, messages } = messagesForCandidate();
                if (programmaticOpening) {
                    return { ...decision, messages: remaining,
                        systemSections: [...(decision.systemSections ?? []), textOf(restore.content),
                            ...candidate.anchors.map(message => textOf(message.content))] };
                }
                return { ...decision, messages };
            });
        }
        catch (error) {
            st.lastPreparedTurn = -1;
            if (isInlinePending(error) && !programmaticOpening) {
                if (input && inputStep)
                    await input.prepare(inputStep);
                return { kind: 'enter', messages: inlineTaskMessages(session, 'prepare', tavernTasks.pending(session), { resident: residentContext(session) }) };
            }
            if (error instanceof StoryMemoryPreparationError && payload.step === 1 && inputStep?.kind === 'story') {
                ctx.logger?.warn?.('roleplay: memory preparation interrupted: ' + error.message);
                return { kind: 'reject', inputRefusal: 'STORY_MEMORY_PREPARATION_FAILED' };
            }
            // Fail closed: a missing prerequisite cannot admit unprepared prose.
            throw error;
        }
    });
    ctx.on('agent/turn-stopping', async ({ agent, turn, signal }) => {
        const session = agent?.session;
        await ensureSessionHistory(session, signal);
        if (!session || !isRoleplaySession(session) || Number(agent.options?.subagentDepth) > 0)
            return;
        // This Native owner closes the original opening body and its independent
        // genesis. Player Phase B/C requires an admitted player terminal scope.
        if (programOpeningOwner?.(agent, turn))
            return;
        taskAgents.set(session.id, agent);
        const input = agent.programmaticGeneration ? undefined : inputBinding?.(agent);
        if (input?.current()?.kind === 'management')
            return;
        const st = ensureState(session.id);
        const timingStart = performance.now();
        let timingPrevious = timingStart;
        const timings = [];
        const mark = (stage) => { const now = performance.now(), sample = { stage, wallAt: Date.now(), elapsedMs: Math.round(now - timingStart), deltaMs: Math.round(now - timingPrevious) }; timings.push(sample); ctx.logger?.info?.('roleplay: maintenance-timing ' + JSON.stringify({ sessionId: session.id, turn, ...sample })); timingPrevious = now; };
        mark('enter');
        try {
            try {
                await resumeCardWorkflows(session, agent, signal);
                await resumeNovelExports(session, agent, signal);
            }
            catch (error) {
                if (!isInlinePending(error))
                    throw error;
            }
            mark('workflows-resumed');
            const phase = clusterPhase(session);
            if (phase?.stage === 'character-cast' && !T.branch.get(keyOf(session.id, `cluster-plan-${turn}`))?.result
                && !currentTurnManagesCard(session)) {
                if (phase.castReminder === true)
                    throw new Error('主代理未完成角色选角，本轮未进入正文；可重试或关闭角色集群');
                const message = taskPhaseMessage('character-cast', '尚未完成选角，以上文字不是正式剧情。现在调用 rp_character_cast，传主要人物 ID；不要再输出正文或完成报告。', { turn, castReminder: true });
                if (!input)
                    throw new Error('INPUT_CONTINUATION_SCOPE_INVALID');
                const result = input.steerOwnedContinuation(message, turn);
                if (result.kind === 'blocked')
                    throw new Error(result.code);
                return;
            }
            const preparation = T.branch.get(preparationRecordKey(session.id));
            // A prior stopped turn may still own a resumable preparation. Its
            // record must not turn an unrelated maintenance cancellation into prose.
            const preparing = preparation?.status === 'preparing' && preparation.turn === turn;
            if (!preparing) {
                const importPrelude = provenImportPreludeAssistants(session, importPromptCheckpoint?.(session), { includeOpenTurn: true });
                let canonical = canonicalAssistantForTurn(session, turn);
                if (canonical && importPrelude.has(canonical.seq))
                    canonical = null;
                if (!canonical) {
                    const hidden = retirement.internal(session);
                    canonical = surfaceEvents(session).findLast(e => e.type === 'assistant/message' && Number(e.data?.turn) === Number(turn) && !e.data?.interrupted && !hidden.has(e.seq) && !importPrelude.has(e.seq) && textOf(e.data?.message?.content).trim()) ?? null;
                    if (canonical)
                        session.append('user/message', taskPhaseMessage('after-story', '【正文已保存】', { storySeq: canonical.seq, turn }), { surfaceOp: 'append' });
                }
                if (canonical) {
                    mark('story-selected');
                    const releaseBatch = tavernTasks.holdBatch(session);
                    let statusWork, decisionWork, admitted;
                    const snapshot = st.snapshots.get(Number(turn)) ?? T.branch.get(keyOf(session.id, `task-snapshot-${turn}`));
                    if (snapshot?.inputPreparation && inputSnapshotCurrent?.(session, snapshot) !== true)
                        throw new Error('INPUT_SNAPSHOT_STALE');
                    const opening = snapshot && taskStoryOrigin(session, canonical).openingSeq !== undefined;
                    const decide = (original) => publishTurnDecision(session, canonical, opening ? { ...original, userText: '' } : original, textOf(canonical.data?.message?.content), signal);
                    try {
                        statusWork = runStatusObligation(session, canonical, 'agent/turn-stopping', { agent, signal });
                        admitted = await (statusWork.admission ?? statusWork);
                        mark('status-admitted');
                        if (admitted?.execution === 'spawn' && admitted.status !== 'completed' && snapshot) {
                            decisionWork = decide(snapshot);
                            decisionWork.catch(error => {
                                if (!isInlinePending(error))
                                    ctx.logger?.warn?.(`roleplay: decision card failed: ${String(error)}`);
                            });
                            // Only wait for durable admission, never for a held child's result.
                            await decisionWork.admission;
                            mark('decision-admitted');
                        }
                    }
                    finally {
                        releaseBatch();
                    }
                    // The story is already published. Keep required independent work in
                    // this native turn so a fallback steers its next step instead of waking
                    // another turn with its own reply/footer. Release batching BEFORE the
                    // wait; inline tasks return waiting-main rather than awaiting ourselves.
                    await statusWork;
                    mark('status-ready-or-inline');
                    signal?.throwIfAborted();
                    if (snapshot) {
                        if (!decisionWork) {
                            decisionWork = decide(snapshot);
                            void decisionWork.admission?.then(() => mark('decision-admitted'));
                        }
                        const outcomes = await Promise.allSettled([
                            decisionWork.finally(() => mark('decision-ready-or-inline')),
                            runPhaseBC(session, canonical, st, snapshot, signal).finally(() => mark('phase-bc-ready')),
                        ]);
                        for (const outcome of outcomes)
                            if (outcome.status === 'rejected' && !isInlinePending(outcome.reason))
                                throw outcome.reason;
                    }
                    if (T.branch.get(keyOf(session.id, `phaseb-${turn}`))?.state === 'completed' && !ownsStoryMemoryCompletion?.(session.id)) {
                        try {
                            await ctx.get('compaction')?.finishTurn?.(agent, signal);
                        }
                        catch (error) {
                            if (!isInlinePending(error))
                                throw error;
                        }
                    }
                }
            }
            signal?.throwIfAborted();
            let pending = tavernTasks.pending(session);
            const attemptKey = keyOf(session.id, `task-steering-${turn}`);
            let fingerprint = '', attempt = 0;
            // A cancellation can land while the steering record is being written.
            // Recount only if a nominated task disappeared. A replacement generation
            // has its own wake and must not inherit this batch's attempts.
            while (pending.length) {
                fingerprint = recordSha256(pending.map(j => [j.id, j.generation, j.status]));
                const prior = T.branch.get(attemptKey);
                attempt = prior?.fingerprint === fingerprint ? prior.attempt + 1 : 1;
                await T.branch.put(attemptKey, { schemaVersion: 1, sessionId: session.id, turn, fingerprint, attempt, source: pending.map(j => j.id) });
                signal?.throwIfAborted();
                const live = pending.filter(job => {
                    const current = tavernTasks.contextJob(session, job.id);
                    return current && current.generation === job.generation && current.status === job.status;
                });
                if (live.length === pending.length)
                    break;
                pending = live;
            }
            if (pending.length && attempt > 3) {
                for (const job of pending)
                    await tavernTasks.fail(session, job.id, '主循环多次结束但维护任务尚未提交', job.generation);
                throw new Error('酒馆维护尚未完成，检查点已保留。请按会话中的提示恢复。');
            }
            if (pending.length || preparing) {
                const stage = preparing ? 'prepare' : 'after-story';
                const reminder = attempt > 1 && stage === 'after-story' ? unansweredInlineReminder(session, turn, fingerprint) : undefined;
                const delivery = reminder ?? inlineTaskDelivery(pending, taskOptions(session, preparing ? undefined : turn));
                const message = taskPhaseMessage(stage, delivery, { turn, ...pending.length ? { dispatchFingerprint: fingerprint } : {}, ...reminder ? { reminder: true } : {} });
                const kind = input?.current()?.kind;
                if (input && (kind === 'story' || kind === 'maintenance')) {
                    const result = input.steerOwnedContinuation(message, turn);
                    if (result.kind === 'blocked')
                        throw new Error(result.code);
                }
                else
                    agent.steer(message);
            }
            mark(pending.length || preparing ? 'maintenance-steered' : 'finished');
        }
        finally {
            // Diagnostics must survive a disabled info logger without entering the
            // model context. Keep a bounded per-turn trace, including failed exits.
            const key = keyOf(session.id, `maintenance-timing-${turn}`), prior = T.branch.get(key);
            const samples = prior?.schemaVersion === 1 && prior.sessionId === session.id && Array.isArray(prior.samples) ? prior.samples : [];
            try {
                await T.branch.put(key, { schemaVersion: 1, sessionId: session.id, turn, updatedAt: Date.now(), samples: [...samples, ...timings].slice(-64) });
            }
            catch {
                ctx.logger?.warn?.('roleplay: maintenance timing persistence failed');
            }
        }
    });
    return { preparationRecordKey, taskInstruction };
}
