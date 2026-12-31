// Generated from runtime/alpha3/src/core/tavern-telemetry-fold.ts; edit the TypeScript source.
import { sessionEvents } from './session-history.js';
import { createHash } from 'node:crypto';
import { lastAssistantStreamChunk } from 'dsh-nexttavern-native-llm/assistant-stream';
import { textOf } from './roleplay-data.js';
import { inlineTaskEnvelope, isTaskPhaseInput } from './tavern-task-context.js';
import { taskToolResultFailed } from './tavern-task-retirement.js';
import { normalizeUsage as usageOf, failureText as reasonText, telemetryOutcome as outcome } from './tavern-telemetry-normalize.js';
const hash = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
/** An old surface replacement describes completed work. Unlike a dispatch
 * it cannot rename an in-flight call. Stop the live lookup at turn end so
 * a continuation without new input cannot pick up a previous dispatch. */
export function isTelemetryBoundary(event) {
    if (event?.type === 'turn/end')
        return true;
    if (!isTaskPhaseInput(event))
        return false;
    const source = event?.data?.source;
    return source?.kind !== 'roleplay-tasks' || !source.form || source.form === 'phase';
}
export function telemetryInputKind(source) {
    if (source?.kind !== 'roleplay-tasks')
        return 'narrative';
    return source.jobKind ?? (source.stage === 'story' ? 'narrative' : source.stage ?? 'narrative');
}
/** An observed stream after a compact settlement can be a direct resend.
 * A provider retry publishes its own, later boundary before dispatch. */
export function isCallBoundary(event) {
    return event?.type === 'step/start' || event?.type === 'llm/retry-started' || event?.type === 'assistant/attempt';
}
/** Explicit-purpose calls (titles, background work) have their own charge.
 * A Native attempt selects the first unlabelled stream in its time window. */
export function matchesAttempt(stream, attempt) {
    // Callers already select the exact session and step/retry start sequence.
    return !stream.source.purpose && stream.startedAt >= attempt.startedAt && stream.startedAt <= (attempt.completedAt ?? Infinity)
        && (attempt.status !== 'interrupted' || stream.ownerSessionId === attempt.ownerSessionId);
}
/** A completed attempt supplies the same facts to cold diagnostics and
 * both ledger writers. Preserve stream-only measurements and attribution. */
export function settleStream(stream, call) {
    // Use the accepted task phase for attribution even after a crash. The
    // synthetic close does not replace provider status, timing or paid usage.
    const kind = stream.kind === 'narrative' || stream.kind === 'story' ? call.kind : stream.kind;
    const source = { ...stream.source, evidenceSeq: call.source.evidenceSeq, taskIds: call.source.taskIds };
    if (call.status === 'interrupted')
        return { ...stream, kind, source, usage: stream.usage ?? call.usage };
    return { ...stream, kind, source, status: call.status, completedAt: call.completedAt, durationMs: call.durationMs,
        firstTokenMs: call.firstTokenMs ?? stream.firstTokenMs, usage: call.usage ?? stream.usage,
        error: call.error ?? stream.error, provider: call.provider ?? stream.provider, model: call.model ?? stream.model };
}
const events = (session) => sessionEvents(session);
/** Fold raw attempts, never the selected story surface. Seeded parent events
 * only establish lifecycle state; they never create a second charge. */
export function foldSessionCalls(session) {
    const fold = createSessionCallFold(session);
    for (const event of events(session))
        fold.advance(event);
    return fold.calls;
}
function linkTask(call, id) {
    const ids = call.source.taskIds;
    if (!ids?.includes(id))
        call.source.taskIds = ids ? [...ids, id] : [id];
}
/** One parser serves both detached full history and the accepted Native tail. */
export function createSessionCallFold(session) {
    const out = [], seed = Number(session.inheritedEventCount ?? 0);
    const changed = new Set();
    const add = (call) => {
        out.push(call);
        changed.add(call);
    };
    let current = null, route = {}, phase = 'narrative';
    let unpublished;
    let settled;
    let taskPhase;
    let unbound;
    let programmaticCopy = false;
    const finish = (time, status, error) => {
        if (!current)
            return;
        if (current.source.startSeq >= seed)
            changed.add(current);
        if (time != null) {
            current.completedAt = time;
            current.durationMs = Math.max(0, time - current.startedAt);
        }
        if (status)
            current.status = status;
        if (error)
            current.error = error;
    };
    function advance(e) {
        if (typeof e.time !== 'number' || !Number.isFinite(e.time))
            return;
        const d = e.data ?? {};
        if (e.type === 'turn/start' || e.type === 'turn/end' || e.type === 'user/message' && d.source?.kind === 'user')
            taskPhase = undefined;
        // Native marks direct assistant copies on turn/start. Their step is a
        // durable message commit and never enters the provider request lifecycle.
        if (e.type === 'turn/start') {
            programmaticCopy = !!d.programmatic;
            phase = 'narrative';
        }
        if (e.type === 'compaction/summary' && d.usage && !d.nativeTask && e.seq >= seed)
            add({ schemaVersion: 1, id: hash([session.id, 'compaction', d.compactionId ?? e.seq]), sessionId: session.id, ownerSessionId: session.id, kind: 'compaction', provider: d.provider ?? null, model: d.model ?? null, status: 'completed', startedAt: e.time, completedAt: e.time, durationMs: null, firstTokenMs: null, usage: usageOf(d.usage), source: { kind: 'compaction-summary', sessionId: session.id, startSeq: e.seq, evidenceSeq: e.seq } });
        if (e.type === 'request/header') {
            route = d.header?.config ?? route;
            if (current && !settled) {
                current.provider = route.provider ?? null;
                current.model = route.model ?? null;
            }
        }
        if (e.type === 'user/message' && isTelemetryBoundary(e)) {
            phase = telemetryInputKind(d.source);
            // Claimed input is often published after step/start. A receipt after
            // the reply cannot rename this charge.
            if (current?.status === 'running')
                current.kind = phase;
        }
        // request-finish may resend within this step without llm/retry-started.
        // Only the next durable settlement proves a second Native attempt.
        const resend = settled && current && (e.type === 'assistant/attempt' || e.type === 'assistant/message') ? settled : undefined;
        if (e.type === 'step/start' || e.type === 'llm/retry-started' || resend) {
            if (programmaticCopy)
                return;
            const startSeq = resend?.seq ?? e.seq, startedAt = resend?.time ?? e.time;
            settled = undefined;
            unbound = undefined;
            unpublished = undefined;
            if (current?.status === 'running')
                finish(startedAt, resend?.status ?? 'unknown');
            current = { schemaVersion: 1, id: hash([session.id, startSeq]), sessionId: session.id, ownerSessionId: session.id,
                provider: route.provider ?? null, model: route.model ?? null, kind: phase, status: 'running', startedAt,
                completedAt: null, durationMs: null, firstTokenMs: null, usage: null,
                source: { kind: 'session-attempt', sessionId: session.id, startSeq, turn: d.turn, step: d.step, evidenceSeq: e.seq } };
            if (startSeq >= seed)
                add(current);
        }
        if (e.type === 'user/message' && d.source?.kind === 'roleplay-tasks'
            && d.source.form === 'phase' && d.source.schemaVersion === 1) {
            // Later steps can submit the remainder of the same durable Core phase.
            // Retain its identities until replacement or the turn boundary; this
            // accounting never recovers a live task grant or consults pending jobs.
            taskPhase = undefined;
            try {
                const tasks = inlineTaskEnvelope(textOf(d.content));
                if (Array.isArray(tasks) && tasks.length)
                    taskPhase = { kind: phase, tasks };
            }
            catch { }
        }
        // Native closes the step before reporting an uncommitted result. A
        // cancelled author transform can leave a paid stream with no compact
        // attempt at all. Only the last unresolved step can receive that error.
        if (e.type === 'turn/end') {
            if (unpublished && unpublished.source.turn === d.turn) {
                if (settled?.status === 'completed') {
                    // A local Story rejection overrides an otherwise paid provider stop.
                    current = unpublished;
                    if (d.reason?.error?.code !== 'STORY_REASONING_ONLY')
                        finish(settled.time, settled.status);
                }
                else if (d.reason?.kind === 'error' || d.reason?.kind === 'aborted')
                    current = unpublished;
                else if (d.reason?.kind === 'interrupted' && unpublished.completedAt === e.time) {
                    // Native repair closes the open step and turn at the last saved
                    // event's time. That timestamp can precede the actual stream start.
                    current = unpublished;
                    current.status = 'interrupted';
                    current.completedAt = null;
                    current.durationMs = null;
                }
            }
            unpublished = undefined;
        }
        if (!current)
            return;
        if (current.source.startSeq >= seed)
            changed.add(current);
        current.source.evidenceSeq = e.seq;
        if ((e.type === 'tool/call' || e.type === 'tool/ptc-dispatch')
            && (d.name === 'rp_task_read' || d.name === 'rp_task_submit')) {
            try {
                const args = (typeof d.arguments === 'string' ? JSON.parse(d.arguments) : d.arguments);
                const field = 'kind' in args ? 'kind' : 'id';
                const matches = taskPhase?.tasks.filter(task => task?.[field] === args[field]);
                const id = matches?.length === 1 ? matches[0].id : undefined;
                if (taskPhase && typeof id === 'string' && /^[a-f0-9]{64}$/.test(id)) {
                    current.kind = taskPhase.kind;
                    linkTask(current, id);
                }
                else if (field === 'id' && typeof args.id === 'string' && /^[a-f0-9]{64}$/.test(args.id)) {
                    // An explicit management call can run without a task envelope.
                    // Only its own successful result proves the ID in that case.
                    if (e.type === 'tool/ptc-dispatch') {
                        if (d.isError === false)
                            linkTask(current, args.id);
                    }
                    else if (typeof d.callId === 'string') {
                        unbound ??= new Map();
                        unbound.set(d.callId, args.id);
                    }
                }
            }
            catch { }
        }
        if (unbound && e.type === 'tool/result') {
            const message = d.message, callId = message?.source?.callId;
            const id = callId && unbound.get(callId);
            if (id && !taskToolResultFailed(message))
                linkTask(current, id);
        }
        if (e.type === 'assistant/chunk') {
            if (['text-delta', 'reasoning-delta', 'tool-call-delta'].includes(d.chunk?.type) && current.firstTokenMs === null)
                current.firstTokenMs = Math.max(0, e.time - current.startedAt);
            if (d.chunk?.type === 'usage')
                current.usage = usageOf(d.chunk.usage);
            if (d.chunk?.type === 'finish')
                finish(e.time, outcome(d.chunk.reason), ['error', 'aborted'].includes(d.chunk.reason?.kind) ? reasonText(d.chunk.reason) : null);
        }
        if (e.type === 'assistant/attempt') {
            if (!current.usage && d.stream)
                current.usage = usageOf(lastAssistantStreamChunk(d.stream, 'usage')?.usage);
            const last = d.stream?.at(-1);
            const reason = last?.type === 'chunk' && last.chunk.type === 'finish' ? last.chunk.reason : undefined;
            settled = { seq: e.seq, time: e.time, status: reason ? outcome(reason) : 'unknown' };
            // A stop can still be rejected locally at turn/end. A recorded
            // failure, however, survives a crash during the following resend.
            if (reason?.kind === 'error' || reason?.kind === 'aborted')
                finish(e.time, settled.status, reasonText(reason));
        }
        if (e.type === 'assistant/message') {
            if (d.usage)
                current.usage = usageOf(d.usage);
            const actual = d.message?.source;
            if (actual?.provider)
                current.provider = actual.provider;
            if (actual?.model)
                current.model = actual.model;
            // Native's max-tokens turn result is sticky across later steps.
            // Only the terminal provider chunk identifies which reply hit the cap.
            const last = d.stream?.at(-1);
            const capped = last?.type === 'chunk' && last.chunk.type === 'finish' && last.chunk.reason.kind === 'max-tokens';
            const status = d.interrupted || capped ? 'truncated' : 'completed';
            finish(e.time, ['failed', 'cancelled', 'truncated'].includes(current.status) ? current.status : status);
        }
        if (e.type === 'llm/retry') {
            settled = undefined;
            finish(e.time, 'failed', reasonText(d.failure));
        }
        if (e.type === 'step/end') {
            if (current.status === 'running') {
                // Compaction can fail or be cancelled before it resends a capped
                // request. That does not change the completed provider charge.
                if (settled?.status === 'truncated')
                    finish(settled.time, settled.status);
                else {
                    finish(e.time, 'unknown');
                    unpublished = current;
                }
            }
            current = null;
            return;
        }
        if (e.type === 'turn/end') {
            // Reconciliation must not extend provider time beyond the closed step.
            if (current.status === 'running' || current.status === 'unknown')
                finish(current.completedAt ?? e.time, outcome(d.reason), d.reason?.kind === 'error' ? reasonText(d.reason) : null);
            current = null;
        }
    }
    return { calls: out, changed, advance, get awaitingTurnEnd() { return unpublished !== undefined; },
        get pendingResend() { return settled; } };
}
