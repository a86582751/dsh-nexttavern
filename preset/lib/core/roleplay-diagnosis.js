// Generated from runtime/alpha3/src/core/roleplay-diagnosis.ts; edit the TypeScript source.
import { keyOf } from './roleplay-data.js';
import { eventsOf, readRoleplayActivity, refusedBeforeFirstStep } from './roleplay-context.js';
import { taskValidationFailure, unknownCompletionFailure } from './tavern-tasks.js';
import { reportedPromptTokens } from './tavern-telemetry-aggregate.js';
const reasoningOnly = 'STORY_REASONING_ONLY';
const rejectedLayout = 'REQUEST_MATERIAL_ROLE_POSITION_REJECTED';
// Stored failures may include a localized label and HTTP status. Return only
// the known code, never other provider text or an arbitrary identifier.
const diagnosticCode = new RegExp(`\\b(?:${reasoningOnly}|${rejectedLayout}|TASK_TIMEOUT|TRANSPORT|AUTHENTICATION_ERROR|AUTH_ERROR|INVALID_API_KEY` +
    '|INSUFFICIENT_QUOTA|RATE_LIMIT|INVALID_REQUEST|OVERLOADED|ABORTED)\\b');
/** The provider may include cache reads in its total, or report all pieces.
 * A missing denominator is unknown even if it returned some read tokens. */
function observedUsage(call) {
    if (!call.usage)
        return null;
    const { inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens } = call.usage;
    const promptTokens = reportedPromptTokens(call.usage);
    return { inputTokens: inputTokens ?? null, outputTokens: outputTokens ?? null,
        cacheReadTokens: cacheReadTokens ?? null, cacheWriteTokens: cacheWriteTokens ?? null, promptTokens,
        cacheHitRate: promptTokens && cacheReadTokens != null && cacheReadTokens >= 0 && cacheReadTokens <= promptTokens
            ? cacheReadTokens / promptTokens : null };
}
/** A step's physical attempts belong to the Native start/retry records.
 * Route names and a stale narrative label cannot prove this association. */
function storyAttempts(events, sid, request, attempts, history) {
    let first = request.seq - 1;
    while (first >= 0 && events[first]?.type !== 'step/start' && events[first]?.type !== 'turn/start')
        first--;
    const step = events[first];
    if (step?.type !== 'step/start' || step.data?.turn !== request.turn || step.data.step !== request.step)
        return [];
    return attempts(sid, events, first, history).map(row => ({
        evidence: row.source.kind, provider: row.provider, model: row.model, status: row.status, firstTokenMs: row.firstTokenMs ?? null,
        durationMs: row.durationMs ?? null, usage: observedUsage(row),
        toolCount: row.requestMeasurement?.estimate?.toolCount ?? null,
        schemaBytes: row.requestMeasurement?.estimate?.schemaBytes ?? null,
    }));
}
function samplingValues(values) {
    return { temperature: values.temperature ?? null, maxTokens: values.maxTokens ?? null,
        topP: values.topP ?? null, topK: values.topK ?? null, stopCount: values.stopCount ?? null,
        frequencyPenalty: values.frequencyPenalty ?? null, presencePenalty: values.presencePenalty ?? null };
}
/** Only an explicit main/side diagnosis reads pricing-independent observations.
 * Keep the latest input separate from the last prepared story: a refused
 * player command never produced a request/material record. */
export function createStoryDiagnosis(deps) {
    return (session, beforeSeq, calls) => {
        const events = eventsOf(session), sid = session.id, seed = session.inheritedEventCount ?? 0;
        let start, end, step;
        for (let i = (beforeSeq ?? events.length) - 1; i >= seed; i--) {
            const event = events[i];
            if (event.type === 'turn/start') {
                start = event;
                break;
            }
            if (event.type === 'turn/end')
                end = event;
            if (event.type === 'step/start')
                step = event;
        }
        const link = start?.data?.nativeInputLink;
        const inputAdmission = link ? deps.admission(sid, link.refs) ?? null : null;
        const reason = end?.data?.reason;
        const latestInput = start ? { turn: start.data?.turn ?? null, ending: reason?.kind ?? null,
            beforeFirstStep: refusedBeforeFirstStep(end, step),
            providerRoleRejected: reason?.error?.code === rejectedLayout,
            reasoningOnly: reason?.error?.code === reasoningOnly } : null;
        let selection;
        try {
            const active = deps.current(sid);
            selection = { enabled: active.executionEnabled, scope: active.local ? 'conversation' : 'global',
                presetId: active.effective.presetId ?? null, applySampling: active.effective.applySampling === true };
        }
        catch {
            selection = { unavailable: true };
        }
        let prepared;
        try {
            prepared = deps.request(session, beforeSeq);
        }
        catch {
            return { latestInput, inputAdmission, selection, lastStory: { unavailable: true } };
        }
        if (!prepared)
            return { latestInput, inputAdmission, selection, lastStory: null };
        const { seq, turn, step: storyStep, presetId, entries, adaptations, candidates, omitted } = prepared;
        const counts = {};
        for (const entry of entries)
            counts[entry.disposition] = (counts[entry.disposition] ?? 0) + 1;
        const config = prepared.prepared;
        return { latestInput, inputAdmission, selection, lastStory: {
                seq, turn, step: storyStep, presetId, entries: entries.length, counts,
                adaptations: [...new Set(adaptations.map(item => item.code))],
                samplingRequested: !!candidates, omitted: omitted.map(item => ({ field: item.field, reason: item.reason })),
                candidates: candidates ? samplingValues(candidates) : null,
                reasoning: prepared.reasoning ?? null, contextLimit: prepared.contextLimit ?? null,
                modelPolicy: prepared.modelPolicy ? { reasoningEffort: prepared.modelPolicy.reasoningEffort ?? null,
                    maxContext: prepared.modelPolicy.maxContext ?? null } : null,
                prepared: { provider: config.provider, model: config.model, reasoningEffort: config.reasoningEffort ?? null,
                    ...samplingValues(config.sampling) },
                attempts: storyAttempts(events, sid, prepared, deps.attempts, calls),
            } };
    };
}
export function registerRoleplayDiagnosis({ ctx, T, simpleTool, sessionOf, modelPolicy, tavernTasks, telemetry, preparationRecordKey, characterCluster, characterRoster, memorySettingsPolicy, enhancements, storyDiagnosis }) {
    ctx.effect(() => ctx.tools.register(simpleTool('rp_diagnose', '玩家询问玩法或故障时按需读取当前世界线。报告当前预设与最近正文的准备参数、实际调用和缓存、输入中断、后台任务、模型路由、记忆及研究进度。只读，不发起模型请求、不重试。普通剧情不调用。', { type: 'object', properties: {}, additionalProperties: false }, async (_args, exec) => {
        const session = await sessionOf(exec);
        const policy = await modelPolicy.read(session, exec.agent);
        const route = (r) => r ? { provider: r.provider ?? null, model: r.model ?? null, reasoningEffort: r.reasoningEffort ?? null } : null;
        const jobs = tavernTasks.jobRows(session);
        const windowSettings = memorySettingsPolicy(session.id).effective;
        const cluster = characterCluster.read(session);
        const status = T.status.get(keyOf(session.id, 'panel'));
        const memory = T.memory.get(keyOf(session.id, 'head'));
        // Whitelist projections: never return raw errors, request payloads,
        // credentials, authored HTML, story text or full job sources.
        const errorCode = (e) => {
            const value = typeof e === 'string' ? e : e?.code ?? e?.message ?? '';
            return String(value).match(diagnosticCode)?.[0] ?? (e ? 'REASON_NOT_PROVIDED' : null);
        };
        const currentTurn = eventsOf(session).findLast(e => e.type === 'turn/start');
        const turnStart = currentTurn?.time ?? Date.now();
        const ledger = telemetry.calls(session.id);
        const story = storyDiagnosis(session, currentTurn?.seq, ledger);
        const byId = new Map();
        for (const call of ledger)
            if (call.startedAt < turnStart)
                byId.set(call.id, call);
        const historyCalls = [...byId.values()];
        const calls = historyCalls.sort((a, b) => b.startedAt - a.startedAt).slice(0, 12);
        const stamp = (t) => Number.isFinite(t) ? new Date(t).toISOString() : null;
        const formatter = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
        const local = (t) => Number.isFinite(t) ? formatter.format(t) : null;
        const visibleJobs = jobs.toSorted((a, b) => Number(b.createdAt) - Number(a.createdAt)).slice(0, 12);
        const attemptsByJob = new Map(visibleJobs.map(job => [job.id, { count: 0, failed: 0, started: Infinity, completed: null, models: new Set() }]));
        if (visibleJobs.length)
            for (const call of historyCalls) {
                const source = call.source;
                if (!source?.jobId && !source?.jobIds?.length && !source?.taskIds?.length)
                    continue;
                const ids = new Set([source.jobId, ...(source.jobIds ?? []), ...(source.taskIds ?? [])]);
                for (const id of ids) {
                    const attempts = id == null ? undefined : attemptsByJob.get(id);
                    if (!attempts)
                        continue;
                    attempts.count++;
                    if (call.status === 'failed')
                        attempts.failed++;
                    attempts.started = Math.min(attempts.started, call.startedAt);
                    if (Number.isFinite(call.durationMs)) {
                        const end = call.startedAt + call.durationMs;
                        attempts.completed = attempts.completed === null ? end : Math.max(attempts.completed, end);
                    }
                    attempts.models.add(`${call.provider}/${call.model}`);
                }
            }
        const activity = readRoleplayActivity(session, T.branch.get(preparationRecordKey(session.id)), tavernTasks.activity(session, false));
        return {
            schemaVersion: 1, sessionId: session.id, branchId: session.id, observedAt: Date.now(), timeZone: 'Asia/Shanghai (UTC+08:00)', interaction: 'management-diagnosis; current diagnostic calls excluded from historical statistics',
            capabilities: { legacyStatusTool: false, passiveWorldbook: true, hardWindowNotesHistory: true, fourLayerMemory: true, characterCluster: true, narrativePresets: true, longTextCardAdaptation: true, embeddingRetrieval: true },
            story,
            enhancements: enhancements ? await enhancements(session) : null,
            characterCluster: { enabled: cluster.enabled, characters: characterRoster(session).map(({ id, name }) => ({ id, name })), settings: cluster },
            models: { main: route(policy.main), allMain: policy.effective.allMain, inheritedFrom: policy.inheritedFrom,
                routes: Object.fromEntries(['status', 'decision', 'memory'].map(k => [k, route(policy.effective.allMain ? policy.main : policy.effective.routes[k] ?? policy.main)])),
                globalRevision: policy.global.revision, sessionRevision: policy.session?.revision ?? null },
            window: Object.fromEntries(['contextWindowTokens', 'continuityTailTokens', 'autoNotesEveryTurns'].map(k => [k, windowSettings[k]])),
            activity: { turn: activity.turn, running: activity.running, stage: activity.stage, elapsedMs: activity.elapsedMs,
                storySeq: activity.storySeq, backgroundJobs: activity.backgroundJobs?.map(j => ({ kind: j.kind, status: j.status, createdAt: j.createdAt })),
                pendingPlayer: !!activity.pendingPlayer },
            saved: { statusPresent: !!status, statusSource: status?.source ? { turnId: status.source.turnId, sourceSeqs: status.source.sourceSeqs } : null,
                memoryVersion: memory?.version ?? null, deltaCount: memory?.deltas?.length ?? 0, pendingConfirmationCount: memory?.pendingConfirmations?.length ?? 0 },
            jobs: visibleJobs.map(j => {
                const attempts = attemptsByJob.get(j.id);
                const unknown = j.error === unknownCompletionFailure.code ||
                    j.failure?.category === unknownCompletionFailure.category;
                const failure = taskValidationFailure(j) ?? (unknown ? unknownCompletionFailure : null);
                const started = attempts.count ? attempts.started : null;
                const completed = attempts.completed;
                return { id: j.id, kind: j.kind, status: j.status, background: j.background === true,
                    createdAt: stamp(j.createdAt), completedAt: stamp(j.completedAt),
                    failedAt: stamp(j.failedAt === undefined && j.status === 'failed' ? j.updatedAt : j.failedAt),
                    execution: j.execution ?? j.selection?.execution ?? null,
                    requested: route(j.actualRoute ?? j.selection?.actualRoute), errorCode: failure?.code ?? errorCode(j.error),
                    failure, validationFailures: j.validationFailures ?? 0,
                    recordedCalls: attempts.count, failedCalls: attempts.failed,
                    callSpanSeconds: started !== null && completed !== null ? Math.round((completed - started) / 10) / 100 : null,
                    callStartedAtLocal: local(started), callCompletedAtLocal: local(completed),
                    actualModels: [...attempts.models] };
            }),
            calls: calls.map(r => ({ id: r.id, kind: r.kind, provider: r.provider, model: r.model, status: r.status,
                startedAt: stamp(r.startedAt), startedAtLocal: local(r.startedAt), durationSeconds: Number.isFinite(r.durationMs) ? r.durationMs / 1000 : null, firstTokenSeconds: Number.isFinite(r.firstTokenMs) ? r.firstTokenMs / 1000 : null,
                usage: observedUsage(r),
                jobId: r.source?.jobId ?? null, errorCode: errorCode(r.error) })),
            coverage: '仅当前会话已记录调用；缺失历史与无明确错误原因不能推断。未主动重试或发起模型请求。',
        };
    })), 'roleplay: read-only diagnosis');
}
