// Generated from runtime/alpha3/src/core/roleplay-task-tools.ts; edit the TypeScript source.
import { keyOf, textOf } from './roleplay-data.js';
import { recordsAtPrefix } from './roleplay-storage.js';
import { adaptationTurns } from '../memory/memory-provenance.js';
import { eventsOf, surfaceEntries } from './roleplay-context.js';
import { taskPhaseMessage, withTavernLock } from './tavern-tasks.js';
import { currentTurnManagesCard, inlineTaskEnvelope } from './tavern-task-context.js';
import { queryCharacterPrivateView } from '../memory/character-private-memory.js';
import { isAgentLoopRequest } from 'dsh-nexttavern-native-llm';
const submissionValue = '必须调用此工具。JSON 结果直接填入 result，不要再编码为字符串。文本结果传原文。普通回复不会被提交。';
const semanticTaskSubmitDescription = '提交本次维护请求的结果。kind 使用任务中的种类。' + submissionValue + '任务标识由程序绑定，无需填写 id 或 generation。';
export const semanticTaskSubmitParameters = { type: 'object', properties: {
        kind: { type: 'string' }, result: {},
    }, required: ['kind', 'result'], additionalProperties: false };
const taskReadDescription = '读取尚未完整内联的维护任务来源。默认每页64000字符，可用maxChars调至128000，按nextOffset连续读完，不推进剧情。已带completeSource的任务可直接提交。';
const pageParameters = { offset: { type: 'integer' }, maxChars: { type: 'integer' } };
export const legacyTaskSubmitDescription = '提交当前维护任务的结果。id 与 generation 使用任务提供的值。' + submissionValue;
export const legacyTaskSubmitParameters = { type: 'object', properties: { id: { type: 'string' }, generation: { type: 'string' }, result: {} },
    required: ['id', 'generation', 'result'], additionalProperties: false };
function isInlinePhase(message) {
    const source = message.source;
    return source?.kind === 'roleplay-tasks' && source.form === 'phase' && source.schemaVersion === 1;
}
function inlinePhase(messages, claimedIds) {
    for (let index = messages.length - 1; index >= 0; index--) {
        const message = messages[index];
        if (isInlinePhase(message) && (!claimedIds || claimedIds.has(message.id)))
            return message;
    }
}
function phaseTasks(phase) {
    // A missing or truncated envelope cannot borrow a previous generation.
    try {
        const tasks = inlineTaskEnvelope(textOf(phase.content ?? []));
        if (Array.isArray(tasks)) {
            const identities = Object.freeze(tasks.map(({ id, generation, kind }) => Object.freeze({ id, generation, kind })));
            const single = tasks.length === 1 ? tasks[0] : undefined;
            const schema = single?.kind === 'schema-maintenance' && single.completeSource === true
                && single.input?.taskStage === 'schema-maintenance-v2';
            // Both jobs have all their data and the same submission tool. The
            // declaration below already requires a distinct kind for each result.
            const pair = tasks.length === 2 && tasks.every(job => (job.kind === 'status' || job.kind === 'decision')
                && job.completeSource === true && job.input && !job.failure);
            return { identities, submitFirst: schema || pair };
        }
    }
    catch { /* The unbound tools still require explicit task identities. */ }
    return { identities: [], submitFirst: false };
}
/** Native selects a named tool only on a capable non-thinking first
 * attempt. A complete v2 job or status/decision pair can submit directly.
 * The first reminder can also point to a still-visible complete batch. */
function maintenanceSubmissionTool(native, bound) {
    const supplement = native.admission.supplement;
    if (!native.boundModel?.namedToolChoice || supplement?.step !== native.step)
        return;
    const current = supplement.claims.at(-1)?.claim.messages;
    if (current?.length !== 1)
        return;
    const phase = inlinePhase(current);
    if (phase?.source.stage !== 'after-story' || !phase.source.dispatchFingerprint)
        return;
    if (!bound?.declared || bound.messageId !== phase.id)
        return;
    const previous = supplement.claims.at(-2)?.claim.messages;
    const prior = previous?.length === 1 ? inlinePhase(previous) : undefined;
    const repeated = prior?.source.dispatchFingerprint === phase.source.dispatchFingerprint;
    if (phase.source.reminder) {
        if (!repeated || prior?.source.stage !== 'after-story' || prior.source.reminder)
            return;
    }
    else if (repeated || !bound.declared.submitFirst)
        return;
    if (!native.finalAssembly.tools.some(tool => tool.name === 'rp_task_submit'))
        return;
    const rows = native.selected.messages;
    let reminder = false;
    for (let index = rows.length - 1; index >= 0; index--) {
        const row = rows[index];
        if (row.id === phase.id) {
            if (!phase.source.reminder)
                return 'rp_task_submit';
            reminder = true;
        }
        else if (row.role === 'user' && isInlinePhase(row.message)) {
            // The reminder already proves a reply without a submission, including
            // an empty reply. Its original dispatch must still be in this request.
            if (row.id === prior?.id && reminder)
                return 'rp_task_submit';
            return;
        }
    }
}
function boundTaskTools(phase) {
    const { identities, submitFirst } = phaseTasks(phase);
    const kinds = identities.map(task => task.kind);
    // Native captures tools before pre-step. A manual save or a workflow
    // kickoff can replace a compound management wake at that point. Such
    // requests must use the id/generation on the delivered task, never an
    // enum frozen from siblings that may already have retired.
    if (kinds.length > 1 && phase.source.stage === 'management')
        return;
    if (!kinds.length || new Set(kinds).size !== kinds.length)
        return;
    const kind = { type: 'string', enum: kinds };
    // The schema task accepts only an object. An untyped result left Chat
    // models guessing whether to serialize it as text. Mixed jobs can also
    // deliver plain text, so keep their general result contract.
    const result = kinds.length === 1 && kinds[0] === 'schema-maintenance'
        ? { type: 'object', description: '按任务要求填入含 schemaVersion 的结果对象。变量候选和选项均放在该对象内。' }
        : {};
    return {
        submitFirst,
        submit: { description: semanticTaskSubmitDescription, parameters: { ...semanticTaskSubmitParameters,
                properties: { kind, result } } },
        read: { description: taskReadDescription + ' 按当前任务的 kind 读取。', parameters: {
                type: 'object', properties: { kind, ...pageParameters }, required: ['kind'], additionalProperties: false
            } },
    };
}
/** Associates accepted Native call IDs with their own frozen request input.
 * No current-job lookup belongs here: the task engine still owns currency,
 * cancellation and publication. A cold Agent binds only a new real request. */
export function createTaskSubmissionBindings() {
    const requests = new Map();
    let calls = new WeakMap();
    // Admission rewraps the claim before flushing. Native and PTC must see the
    // same tool object for that phase at dispatch. Only the actual request (below)
    // may bind a call to a task, never this declaration.
    const tools = new WeakMap();
    return {
        toolsFor(agent, input) {
            const phase = inlinePhase(input.messages);
            if (!phase || phase.source.stage === 'management' && input.messages.length > 1)
                return;
            const saved = tools.get(agent);
            if (saved && saved.messageId === phase.id)
                return saved.declared;
            const declared = boundTaskTools(phase);
            tools.set(agent, { messageId: phase.id, declared });
            return declared;
        },
        requestTool(sessionId, native) {
            const request = requests.get(sessionId);
            const bound = request && tools.get(request.agent);
            // Reuse the declaration's parsed shape. Only capture() may bind actual
            // call IDs, from the envelope that reached the provider.
            return maintenanceSubmissionTool(native, bound);
        },
        previousAfterStoryTask({ agent, turn, step }) {
            const prior = requests.get(agent.session.id);
            if (prior?.agent === agent && prior.session === agent.session && prior.turn === turn && prior.step + 1 === step
                && prior.afterStoryId !== undefined && prior.tasks?.length === 1)
                return prior.tasks[0];
        },
        begin({ agent, turn, step, signal }, messages) {
            const session = agent.session;
            if (!messages?.length) {
                requests.delete(session.id);
                return;
            }
            const prior = requests.get(session.id);
            const batch = prior?.partial;
            // Only distinct, successfully stored direct calls can close the previous step.
            // A failed or repeated submit leaves more work than that step promised.
            const partial = batch && batch.step + 1 === step && batch.remaining.size === batch.expected
                && prior.agent === agent && prior.session === session && prior.turn === turn ? batch : undefined;
            requests.set(session.id, { agent, session, turn, step, signal, partial,
                messageIds: new Set(messages.map(message => message.id)) });
        },
        capture(options) {
            if (!isAgentLoopRequest(options))
                return;
            const request = options.sessionId ? requests.get(options.sessionId) : undefined;
            if (!request || request.signal !== options.signal)
                return;
            const phase = inlinePhase(options.messages, request.messageIds);
            request.afterStoryId = phase?.source.stage === 'after-story' ? phase.id : undefined;
            request.management = phase?.source.stage === 'management';
            const tasks = request.tasks = phase ? phaseTasks(phase).identities : [];
            if (tasks.length)
                return { session: request.session, tasks };
        },
        observe(session, event) {
            const request = requests.get(session.id);
            if (!request || request.session !== session || event.data?.turn !== request.turn)
                return;
            if (event.type === 'turn/end') {
                requests.delete(session.id);
                calls.delete(request.agent);
                if (request.management && request.tasks?.length)
                    return { session, agent: request.agent, tasks: request.tasks };
                return;
            }
            if (event.type !== 'assistant/message' || event.data.step !== request.step || !request.tasks?.length)
                return;
            let owned = calls.get(request.agent);
            if (!owned) {
                owned = new Map();
                calls.set(request.agent, owned);
            }
            const binding = { signal: request.signal, tasks: request.tasks };
            let direct = request.afterStoryId !== undefined, count = 0;
            for (const block of event.data.message?.content ?? []) {
                if (block.type !== 'tool-call')
                    continue;
                // A run_code root still binds its nested calls, but owns its own continuation.
                if (block.id)
                    owned.set(block.id, binding);
                if (block.name !== 'rp_task_submit')
                    direct = false;
                count++;
            }
            const prior = request.partial;
            request.partial = undefined;
            if (direct && count > 0 && count <= request.tasks.length) {
                // The admitted phase has a stable id across Native steps. Use it only for
                // progress. Resolution and submission still use this request's identities.
                const phaseId = request.afterStoryId;
                let remaining = prior?.phaseId === phaseId ? prior?.remaining : undefined;
                if (!remaining || count > remaining.size) {
                    remaining = new Map();
                    for (const task of request.tasks)
                        remaining.set(task.id, task.generation);
                }
                binding.remaining = remaining;
                if (count < remaining.size)
                    request.partial = { phaseId, step: request.step, remaining, expected: remaining.size - count };
            }
            Object.freeze(binding);
        },
        resolve(exec, kind) {
            const callId = exec.rootCallId ?? exec.callId, binding = exec.agent && callId ? calls.get(exec.agent)?.get(callId) : undefined;
            const matches = binding?.tasks.filter(task => task.kind === kind);
            if (!binding || binding.signal.aborted || matches?.length !== 1)
                throw Error('维护结果缺少当前请求的唯一任务绑定');
            return matches[0];
        },
        submitted(exec, task) {
            // Parallel calls can finish in any order. Only the last distinct persisted
            // result ends this batch. Native still runs turn-stopping and any queued work.
            const binding = exec.agent && exec.callId ? calls.get(exec.agent)?.get(exec.callId) : undefined;
            // Repeated kinds require explicit IDs. A successful write outside this
            // exact request or for a successor generation cannot settle its batch.
            const remaining = binding?.remaining;
            if (!remaining || binding.signal.aborted || remaining.get(task.id) !== task.generation)
                return;
            if (remaining.delete(task.id) && !remaining.size)
                exec.concludeTurn?.();
        },
        release(agent) {
            if (agent.session && requests.get(agent.session.id)?.agent === agent)
                requests.delete(agent.session.id);
            tools.delete(agent);
            calls.delete(agent);
        },
        dispose() { requests.clear(); calls = new WeakMap(); },
    };
}
export function assertSteeringAgent(agent) {
    if (!agent || typeof agent.steer !== 'function')
        throw new Error('当前会话代理尚未就绪');
}
export const simpleTool = (name, description, parameters, execute, projectOutput) => ({
    name,
    description,
    parameters,
    output: {
        schema: { type: 'object', additionalProperties: true },
        render: (args, value) => {
            const projected = projectOutput ? projectOutput(args, value) : value;
            return [{ type: 'text', text: typeof projected === 'string' ? projected : JSON.stringify(projected, null, 2) }];
        },
    },
    execute,
    timeoutMs: 120000,
});
function taskSubmissionReceipt(args, value) {
    if (!value || typeof value !== 'object' || !('ok' in value) || value.ok !== true)
        return value;
    const result = 'result' in value ? value.result : undefined;
    const fields = result && typeof result === 'object' ? result : {};
    // The submitter already supplied the complete result. Program consumers read
    // job.result directly; source pagination does not pretend to read that result.
    return { ok: true, ...'kind' in args ? { kind: args.kind } : { id: args.id, generation: args.generation },
        status: 'completed', resultStored: true,
        ...(Object.hasOwn(fields, 'partial') ? { partial: fields.partial } : {}),
        ...(Object.hasOwn(fields, 'error') ? { error: fields.error } : {}),
        ...'kind' in args ? {} : { sourceReadWith: { tool: 'rp_task_read', id: args.id, contains: 'frozen-input-only' } },
        resultLocation: '酒馆管理日志' };
}
export function registerTaskTools({ ctx, T, clusterJob, resolveRoleplaySession, storyBranchIsActive, characterCluster, cardWorkflowKey, isRoleplaySession, ensureBranch, ensureSourceActivationBranch, tavernTasks, startExportJob, activeCardWorkflow, characterRoster, contextWindowKey, clusterLoreVisible, assertClusterSource, clusterCore, submissionBindings, inputBinding, }) {
    const sessionOf = async (exec, purpose = 'ordinary') => {
        let session = exec?.agent?.session;
        const roleJob = clusterJob(exec?.agent);
        if (roleJob) {
            if (roleJob.status !== 'running' || roleJob.childSessionId !== session?.id)
                throw new Error('角色推演授权已失效');
            const owner = await resolveRoleplaySession(roleJob.sessionId);
            if (!owner || !storyBranchIsActive(owner) || !characterCluster.read(owner).enabled)
                throw new Error('角色所属世界线已失效');
            return owner;
        }
        const descriptor = eventsOf(session).find(e => e?.type === 'subagent/descriptor' && e.seq >= Number(session?.inheritedEventCount ?? 0));
        if (descriptor) {
            const match = String(descriptor.data?.label ?? '').match(/^Tavern:([a-f0-9]{64}):([a-f0-9-]{36})$/);
            const task = match ? T.branch.get(`tavern_job__${match[1]}`) : null;
            if (!task || task.generation !== match[2] || task.source?.workflowType !== 'card' || ['cancelled', 'stale', 'failed', 'completed'].includes(task.status) || task.sessionId !== session.header?.parentSession)
                throw new Error('辅助任务授权已失效');
            const workflow = T.branch.get(cardWorkflowKey(task.source.workflowId));
            if (!workflow || workflow.generation !== task.source.generation || ['cancelled', 'stale', 'failed', 'completed'].includes(workflow.status))
                throw new Error('角色卡任务已取消或替换');
            session = await resolveRoleplaySession(task.sessionId);
        }
        if (!session || !isRoleplaySession(session))
            throw new Error('roleplay 工具需要在 roleplay 会话内使用');
        if (purpose === 'source-activation-management' && ensureSourceActivationBranch)
            await ensureSourceActivationBranch(session);
        else
            await ensureBranch(session);
        return session;
    };
    ctx.effect(() => ctx.tools.register(simpleTool('rp_task_read', taskReadDescription, { type: 'object', properties: { id: { type: 'string' }, ...pageParameters }, required: ['id'], additionalProperties: false }, async (args, exec) => {
        const identity = 'kind' in args ? submissionBindings.resolve(exec, args.kind) : { id: args.id, generation: undefined };
        return tavernTasks.read(await sessionOf(exec), identity.id, args.offset, args.maxChars, identity.generation);
    })), 'roleplay: task source tool');
    ctx.effect(() => ctx.tools.register(simpleTool('rp_novel_export', '导出当前世界线的完整剧情原文为 Markdown，包含压缩前历史，排除工具、管理消息和思考。默认 original 由程序完成。只有玩家明确要求重新按语义编排时才使用 organized；任务可恢复并在酒馆管理下载。', { type: 'object', properties: { mode: { type: 'string', enum: ['original', 'organized'] } }, additionalProperties: false }, async (args, exec) => ({ ok: true, jobId: (await startExportJob(await sessionOf(exec), 'novel-export', exec.agent, undefined, undefined, args.mode)).id }))), 'roleplay: novel export tool');
    ctx.effect(() => ctx.tools.register(simpleTool('rp_card_export', '将当前有效人物、世界书、规则、模板和开场完整保存为 NextTavern 原生 JSON。默认 original 复用手动转换：原生卡由程序导出；社区卡需要时由模型标注原文分类，程序完整拷贝。仅明确要求重新编排 Markdown 时用 organized。原始上传文件请使用界面的源文件导出。任务进度及文件在酒馆管理查看。', { type: 'object', properties: { mode: { type: 'string', enum: ['original', 'organized'] } }, additionalProperties: false }, async (args, exec) => ({ ok: true, jobId: (await startExportJob(await sessionOf(exec), 'card-export', exec.agent, undefined, undefined, args.mode)).id }))), 'roleplay: deterministic card export tool');
    ctx.effect(() => ctx.tools.register(simpleTool('rp_task_submit', legacyTaskSubmitDescription, legacyTaskSubmitParameters, async (args, exec) => {
        // Capture before sessionOf's first await; a later request/registration
        // must never retarget an already dispatched result to a newer task.
        const identity = 'kind' in args ? submissionBindings.resolve(exec, args.kind) : args;
        const result = await tavernTasks.submit({ session: await sessionOf(exec),
            id: identity.id, generation: identity.generation, value: args.result });
        submissionBindings.submitted(exec, identity);
        return { ok: true, result };
    }, taskSubmissionReceipt)), 'roleplay: task submit tool');
    ctx.effect(() => ctx.tools.register(simpleTool('rp_history', '查询当前世界线的玩家输入和有效剧情正文，包含已归档旧正文。search 按玩家设置检索，省略 query 可列最近正文；search 可选 kind=agreements 召回已有的人物约定。read 的 seq 必须使用本分支 search 返回的 seq 或约定的 evidenceSeq，分页沿用 nextOffset。seq 是原生事件游标，开场也应先用 search 确认游标。角色私有模式只查询本人知情材料，search 仅本人关键词，read 用 recordId 或本人片段 seq。', { type: 'object', properties: {
            action: { type: 'string', enum: ['search', 'read'] }, query: { type: 'string' },
            kind: { type: 'string', enum: ['agreements'], description: '仅 search 使用：查询已有的结构化人物约定；不补写旧记录。' },
            scope: { type: 'string', enum: ['story'] },
            seq: { type: 'integer' }, beforeSeq: { type: 'integer' }, offset: { type: 'integer' },
            recordId: { type: 'string', description: '角色私有检索结果的记录ID；回读只返回本人材料。' },
            limit: { type: 'integer' }, maxChars: { type: 'integer' },
        }, required: ['action'], additionalProperties: false }, async (args, exec) => {
        const session = await sessionOf(exec);
        const roleJob = clusterJob(exec.agent);
        const input = roleJob?.input;
        const privateView = input?.privateView;
        if (privateView) {
            // Use the job's prepared view, never the parent's complete history. Its
            // currency is enforced by the cluster owner before accepting results.
            return queryCharacterPrivateView(privateView, args);
        }
        if (roleJob && characterCluster.read(session).privateMemoryEnabled)
            throw Error('角色私有材料尚未准备');
        const engine = ctx.get('compaction');
        if (!engine?.history)
            throw new Error('剧情历史服务尚未就绪');
        if (clusterJob(exec.agent))
            args = { ...args, scope: 'story', maxChars: Math.min(12000, Math.max(1000, Number(args.maxChars) || 6000)), limit: Math.min(8, Math.max(1, Number(args.limit) || 5)) };
        let result;
        try {
            result = await (args.action === 'read' ? engine.historyRead(session, args) : engine.history(session, args));
        }
        catch (error) {
            if (!(error instanceof Error) || !('code' in error) || error.code !== 'STORY_HISTORY_ENTRY_UNAVAILABLE')
                throw error;
            result = { ok: false, code: 'STORY_HISTORY_ENTRY_UNAVAILABLE', sessionId: session.id, seq: args.seq ?? null,
                error: '该事件不是当前世界线的有效剧情条目，请先检索并使用返回的 seq。', next: { action: 'search' } };
        }
        const current = await sessionOf(exec);
        if (current.id !== session.id || !storyBranchIsActive(current))
            throw new Error('历史查询授权已失效');
        return result;
    })), 'roleplay: history query tool');
    ctx.effect(() => ctx.tools.register(simpleTool('rp_character_cast', '正式剧情动笔前选定本回合主要人物 ID，程序并行推演人物意向。无需传剧情、人设或笔记；新重要人物先保存独立人设。每轮只调用一次，结果仅供主笔参考。', { type: 'object', properties: { character_ids: { type: 'array', items: { type: 'string' }, uniqueItems: true, maxItems: 24 } }, required: ['character_ids'], additionalProperties: false }, async (args, exec) => {
        const session = await sessionOf(exec), agent = exec.agent;
        assertClusterSource?.(session);
        assertSteeringAgent(agent);
        if (Number(agent.options?.subagentDepth) > 0)
            throw new Error('角色不能递归创建集群');
        const events = eventsOf(session), turn = Number(events.findLast(e => e.type === 'turn/start')?.data?.turn);
        const snapshot = T.branch.get(keyOf(session.id, `task-snapshot-${turn}`));
        if (!snapshot || activeCardWorkflow(session))
            throw new Error('集群只用于正式剧情回合');
        if (currentTurnManagesCard(session) || adaptationTurns(events).has(turn))
            throw new Error('读卡、创作或管理回合不执行角色推演');
        const roster = characterRoster(session), ids = [...new Set(args.character_ids ?? [])];
        if (ids.length > 24 || ids.some(id => !roster.some(c => c.id === id)))
            throw new Error('选角含未知人物，请刷新人物列表或先登记新重要人物');
        const planKey = keyOf(session.id, `cluster-plan-${turn}`);
        return withTavernLock(T.branch, planKey, async () => {
            const deliver = (result) => {
                const context = taskPhaseMessage('story', '角色推演已返回，现在进入正式正文。把人物意向作为参考，协调冲突后创作；不要复述后台准备过程。', { turn, characterCast: true });
                const input = inputBinding?.(agent);
                if (!input)
                    throw new Error('INPUT_CONTINUATION_SCOPE_INVALID');
                const delivered = input.steerOwnedContinuation(context, turn);
                if (delivered.kind === 'blocked')
                    throw new Error(delivered.code);
                return result;
            };
            const previous = T.branch.get(planKey);
            if (previous?.result)
                return deliver(previous.result);
            let context = { stories: [], lore: [] };
            if (!characterCluster.read(session).privateMemoryEnabled) {
                const all = surfaceEntries(session), window = T.branch.get(contextWindowKey(session.id));
                const stories = all.filter(e => e.seq > Number(window?.startSeq ?? -1));
                const recentTurns = new Set([turn, ...all.filter(e => e.kind === 'assistant').slice(-3).map(e => e.turn)]);
                const lore = [...recordsAtPrefix(T.branch, `${session.id}__cluster-lore-`)]
                    .filter(([, v]) => recentTurns.has(v.turn) && clusterLoreVisible(session, v)).map(([, v]) => v);
                const notes = ctx.get('compaction')?.directorNotes?.(session)?.text ?? '';
                context = { stories, notes, lore: lore,
                    core: clusterCore ? clusterCore(session) : T.rules.get(keyOf(session.id, 'spec'))?.core ?? '', userText: snapshot.userText };
            }
            const result = await characterCluster.run({ session, agent, turn, characters: ids.map(id => roster.find(c => c.id === id)), signal: exec.signal,
                context });
            await T.branch.put(planKey, { schemaVersion: 1, branchId: session.id, turn, characterIds: ids, result, updatedAt: Date.now() });
            return deliver(result);
        });
    })), 'roleplay: character cast tool');
    return { sessionOf };
}
