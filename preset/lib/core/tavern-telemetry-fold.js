// Generated from runtime/alpha3/src/core/tavern-telemetry-fold.ts; edit the TypeScript source.
import { sessionEvents } from './session-history.js';
import { createHash } from 'node:crypto';
import { lastAssistantStreamChunk } from 'dsh-nexttavern-native-llm/assistant-stream';
import { textOf } from './roleplay-data.js';
import { inlineTaskEnvelope } from './tavern-task-context.js';
import { normalizeUsage as usageOf, failureText as reasonText, telemetryOutcome as outcome } from './tavern-telemetry-normalize.js';
const hash = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
/** Explicit-purpose calls (titles, background work) have their own charge.
 * A Native attempt selects the first unlabelled stream in its time window. */
export function matchesAttempt(stream, attempt) {
    return !stream.source.purpose && stream.startedAt >= attempt.startedAt && stream.startedAt <= (attempt.completedAt ?? Infinity);
}
/** A completed attempt supplies the same facts to cold diagnostics and
 * both ledger writers. Preserve stream-only measurements and attribution. */
export function settleStream(stream, call) {
    return { ...stream, status: call.status, completedAt: call.completedAt, durationMs: call.durationMs,
        firstTokenMs: call.firstTokenMs ?? stream.firstTokenMs, usage: call.usage ?? stream.usage,
        error: call.error ?? stream.error, provider: call.provider ?? stream.provider, model: call.model ?? stream.model,
        source: { ...stream.source, evidenceSeq: call.source.evidenceSeq, taskIds: call.source.taskIds ?? stream.source.taskIds } };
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
/** One parser serves both detached full history and the accepted Native tail. */
export function createSessionCallFold(session) {
    const out = [], seed = Number(session.inheritedEventCount ?? 0);
    const changed = new Set();
    const add = (call) => {
        out.push(call);
        changed.add(call);
    };
    let current = null, route = {}, phase = 'narrative';
    let taskPhase = [];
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
        if (e.type === 'turn/start' || e.type === 'turn/end')
            taskPhase = [];
        // Native marks direct assistant copies on turn/start. Their step is a
        // durable message commit and never enters the provider request lifecycle.
        if (e.type === 'turn/start')
            programmaticCopy = !!d.programmatic;
        if (e.type === 'compaction/summary' && d.usage && !d.nativeTask && e.seq >= seed)
            add({ schemaVersion: 1, id: hash([session.id, 'compaction', d.compactionId ?? e.seq]), sessionId: session.id, ownerSessionId: session.id, kind: 'compaction', provider: d.provider ?? null, model: d.model ?? null, status: 'completed', startedAt: e.time, completedAt: e.time, durationMs: null, firstTokenMs: null, usage: usageOf(d.usage), source: { kind: 'compaction-summary', sessionId: session.id, startSeq: e.seq, evidenceSeq: e.seq } });
        if (e.type === 'request/header') {
            route = d.header?.config ?? route;
            if (current) {
                current.provider = route.provider ?? null;
                current.model = route.model ?? null;
            }
        }
        if (e.type === 'user/message')
            phase = d.source?.kind === 'roleplay-tasks' ? (d.source.jobKind ?? d.source.stage ?? 'maintenance') : 'narrative';
        if (e.type === 'step/start' || e.type === 'llm/retry-started') {
            if (programmaticCopy)
                return;
            if (current?.status === 'running')
                finish(e.time, 'unknown');
            current = { schemaVersion: 1, id: hash([session.id, e.seq]), sessionId: session.id, ownerSessionId: session.id,
                provider: route.provider ?? null, model: route.model ?? null, kind: phase, status: 'running', startedAt: e.time, completedAt: null, durationMs: null, firstTokenMs: null, usage: null,
                source: { kind: 'session-attempt', sessionId: session.id, startSeq: e.seq, turn: d.turn, step: d.step, evidenceSeq: e.seq } };
            if (e.seq >= seed)
                add(current);
        }
        if (e.type === 'user/message' && d.source?.kind === 'roleplay-tasks'
            && d.source.form === 'phase' && d.source.schemaVersion === 1) {
            // Later steps can submit the remainder of the same durable Core phase.
            // Retain its identities until replacement or the turn boundary; this
            // accounting never recovers a live task grant or consults pending jobs.
            taskPhase = [];
            try {
                const tasks = inlineTaskEnvelope(textOf(d.content));
                if (Array.isArray(tasks))
                    taskPhase = tasks;
            }
            catch { }
        }
        if (!current)
            return;
        if (current.source.startSeq >= seed)
            changed.add(current);
        current.source.evidenceSeq = e.seq;
        // Nested PTC calls settle under the same Native step as their run_code root.
        if ((e.type === 'tool/call' || e.type === 'tool/ptc-dispatch') && ['rp_task_read', 'rp_task_submit'].includes(d.name)) {
            try {
                const args = (typeof d.arguments === 'string' ? JSON.parse(d.arguments) : d.arguments);
                const matches = typeof args?.kind === 'string'
                    ? taskPhase.filter(task => task?.kind === args.kind) : [];
                const id = args?.id ?? (matches.length === 1 ? matches[0].id : undefined);
                if (typeof id === 'string' && /^[a-f0-9]{64}$/.test(id))
                    current.source.taskIds = [...new Set([...(current.source.taskIds ?? []), id])];
            }
            catch { }
        }
        if (e.type === 'assistant/chunk') {
            if (['text-delta', 'reasoning-delta', 'tool-call-delta'].includes(d.chunk?.type) && current.firstTokenMs === null)
                current.firstTokenMs = Math.max(0, e.time - current.startedAt);
            if (d.chunk?.type === 'usage')
                current.usage = usageOf(d.chunk.usage);
            if (d.chunk?.type === 'finish')
                finish(e.time, outcome(d.chunk.reason), ['error', 'aborted'].includes(d.chunk.reason?.kind) ? reasonText(d.chunk.reason) : null);
        }
        // RC5 stores a failed call's final sample inside the compact attempt.
        // Read it before llm/retry closes this charge. Never infer usage from the retry.
        if (e.type === 'assistant/attempt' && !current.usage && d.stream) {
            current.usage = usageOf(lastAssistantStreamChunk(d.stream, 'usage')?.usage);
        }
        if (e.type === 'assistant/message') {
            if (d.usage)
                current.usage = usageOf(d.usage);
            const actual = d.message?.source;
            if (actual?.provider)
                current.provider = actual.provider;
            if (actual?.model)
                current.model = actual.model;
            finish(e.time, ['failed', 'cancelled', 'truncated'].includes(current.status) ? current.status : d.interrupted ? 'truncated' : 'completed');
        }
        if (e.type === 'llm/retry')
            finish(e.time, 'failed', reasonText(d.failure));
        if (e.type === 'step/end') {
            if (current.status === 'running')
                finish(e.time, 'unknown');
            current = null;
        }
        if (e.type === 'turn/end') {
            if (current && current.status === 'running')
                finish(e.time, outcome(d.reason), d.reason?.kind === 'error' ? reasonText(d.reason) : null);
            current = null;
        }
    }
    return { calls: out, changed, advance };
}
