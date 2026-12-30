import {ensureSessionHistory, sessionEvents} from './session-history.js'
import { createHash, randomUUID } from 'node:crypto';
import { withTavernLock, storedTaskFailure, taskFailureDetails, FAILURE_LABELS } from './tavern-task-support.js';
import {isTelemetryJob, type TelemetryJob, type TelemetryRoute} from './tavern-task-types.js';
export type {TelemetryJob} from './tavern-task-types.js';
import {
    TELEMETRY_USAGE_FIELDS as fields,
    nonNegativeFinite as n,
    normalizeUsage as usageOf,
    safeTelemetryId as safeId,
    failureText as reasonText,
    formatTaskFailure,
    telemetryOutcome as outcome,
    publicTelemetryError,
} from './tavern-telemetry-normalize.js';
import {
    createSessionCallFold, foldSessionCalls, isCallBoundary, isTelemetryBoundary, matchesAttempt, settleStream, telemetryInputKind,
} from './tavern-telemetry-fold.js';
import { createTelemetryIngest, TELEMETRY_USAGE_PREFIX as PREFIX,
    TELEMETRY_LOG_PREFIX as LOG, TELEMETRY_META_PREFIX as META } from './tavern-telemetry-ingest.js';
import type {DomainChanged} from '@deepseek-ai/dsh-storage-domain';
import { aggregateUsage } from './tavern-telemetry-aggregate.js';
import { queryUsageRequests } from './tavern-telemetry-query.js';
export { foldSessionCalls, aggregateUsage, queryUsageRequests };
export { timeRange } from './tavern-telemetry-time-range.js';
import type { TelemetryCallRecord, TelemetryUsage } from './tavern-telemetry-normalize.js';
import type { TelemetryEvent, TelemetryChunk } from './tavern-telemetry-fold.js';
import type { StoryObservationServices } from './roleplay-message-view.js';
import type { EmbeddingCall } from '../memory/memory-retrieval-types.js';
// Narrow business views of the alpha.6 live and corpus-query contracts.
interface SessionHeader {
    cwd?: string;
    id?: string | null;
    agentPreset?: string;
    origin?: string;
    parentSession?: string;
}
export interface RuntimeSession {
    id: string;
    inheritedEventCount?: unknown;
    header?: SessionHeader;
    events?: readonly TelemetryEvent[];
    log?: readonly TelemetryEvent[];
}
interface SessionView extends Omit<RuntimeSession, 'id'> {
    id: string | null;
}
export interface TelemetryTable {
    get(key: string): unknown;
    put(key: string, value: unknown): unknown | Promise<unknown>;
    entries(exactPrefix?: string): Iterable<[
        string,
        unknown
    ]>;
    entriesPrefix?(prefix: string | readonly string[]): Iterable<[string, unknown]>;
}
interface TelemetryOptions {
    table: TelemetryTable;
    sessions: {
        get(id: string): RuntimeSession | null | undefined;
        list?(): RuntimeSession[];
    };
    query?: {
        listSessions?(signal?: AbortSignal): {
            header?: SessionHeader;
        }[] | Promise<{
            header?: SessionHeader;
        }[]>;
        observeSession?: StoryObservationServices<TelemetryEvent>['sessionQuery']['observeSession'];
    };
    jobs?(sessionId?: string): readonly unknown[];
    taskRecords?: {
        all(): TelemetryJob[];
        byOwner?(sessionId: string, candidateChild?: string): readonly TelemetryJob[];
        byChild(child: string, readArchive: boolean): readonly TelemetryJob[];
        observeChild(observe: (child: string) => void): () => void;
    };
    liveTaskId?(sessionId: string): string | undefined;
    streamRows?(sessionId: string, read: () => readonly StoredCall[]): readonly StoredCall[];
    domainRecords?: {observe(listener: (change: DomainChanged) => void): () => void};
}
interface Coverage {
    scanning: boolean;
    scannedSessions: number;
    totalSessions: number;
    failedSessions: number;
    persistenceFailures?: number;
    unattributedCalls?: number;
    corpusAvailable?: boolean;
    historical?: string;
    live?: string;
}
interface Scan {
    coverage: Coverage;
    settledAt: number;
    pending?: Promise<Coverage>;
}
export type StoredCall = TelemetryCallRecord & {
    superseded?: boolean;
};
export interface LogRecord {
    schemaVersion: number;
    id: string;
    sessionId: string | null | undefined;
    ownerSessionId: string | null | undefined;
    kind: string;
    label: string;
    status: string;
    provider?: unknown;
    model?: unknown;
    startedAt: number;
    completedAt: number | null;
    durationMs: number | null;
    error?: unknown;
    source: object;
    usage?: TelemetryUsage | null;
    usageSource?: {
        kind: string;
        callIds: string[];
        sharedCalls: number;
        missingUsageCalls: number;
    };
    usageNote?: string;
    progress?: unknown;
    fallback?: ReturnType<typeof publicFallback>;
}
interface SessionLabel {
    sessionId: string;
    ownerSessionId: string | null;
    label?: string;
}
interface StoredRows {
    tavern_usage__: StoredCall;
    tavern_log__: LogRecord;
    tavern_usage_session__: SessionLabel;
}
const rateFields = ['input', 'output', 'cacheRead', 'cacheWrite'] as const;
interface PriceRate extends Partial<Record<typeof rateFields[number], number | null>> {
    provider?: string;
    model?: string;
    mode?: string;
    multiplier?: number | null;
    catalogKey?: string | null;
}
interface PriceInput {
    currency: string;
    rates: PriceRate[];
    defaultMode?: string;
    defaultMultiplier?: number;
    autoSync?: boolean;
}
interface PriceState extends PriceInput {
    revision: number;
    schemaVersion: number;
    defaultMode: string;
    defaultMultiplier: number;
    autoSync: boolean;
}
interface ObserveOptions {
    sessionId?: string;
    provider?: unknown;
    model?: unknown;
    purpose?: string;
    signal?: AbortSignal;
}
const PRICE = 'tavern_prices';
const hash = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex');
// Live reads use the ready incremental ledger; cold corpus reads supply a cut.
const events = (s: Pick<RuntimeSession, 'events' | 'log'> | null | undefined): readonly TelemetryEvent[] => sessionEvents(s);
const publicFallback = (j: TelemetryJob) => {
    if (!j.fallback)
        return null;
    const route = (r: TelemetryRoute | null | undefined) => ({
        provider: safeId(r?.provider),
        model: safeId(r?.model),
        ...(r?.reasoningEffort ? {
            reasoningEffort: safeId(r.reasoningEffort)
        } : {})
    });
    const f = j.fallback, category = Object.hasOwn(FAILURE_LABELS, f.failure?.category ?? '') ? f.failure!.category as keyof typeof FAILURE_LABELS : 'unknown';
    return {
        from: route(f.from),
        to: route(f.to ?? j.actualRoute),
        at: n(f.at),
        reason: ['timeout', 'failed', 'runtime-restart'].includes(f.reason!) ? f.reason : 'unknown',
        failure: {
            category,
            label: FAILURE_LABELS[category],
            code: taskFailureDetails({
                code: f.failure?.code
            }).code,
            status: n(f.failure?.status)
        }
    };
};
function presetOf(s: SessionView) {
    let p = s?.header?.agentPreset;
    for (const e of events(s))
        if (e.type === 'agent-preset/selected')
            p = e.data?.agentPreset ?? p;
    return p;
}
/** No prompts, tool arguments, output text, headers or credentials are stored. */
export function createTelemetry({ table, sessions, query, jobs: readJobs = () => [], taskRecords, liveTaskId, streamRows,
    domainRecords }: TelemetryOptions) {
    const jobs = () => taskRecords?.all() ?? readJobs().filter(isTelemetryJob);
    const jobsForChild = (child: string, readArchive = true) => taskRecords
        ? taskRecords.byChild(child, readArchive)
        : readArchive ? readJobs(child).filter(isTelemetryJob).filter(job => job.childSessionId === child) : [];
    const scanLifetime = new AbortController(), signal = scanLifetime.signal;
    const scans = new Map<string | null, Scan>(), reading = new Map<string, Promise<void>>();
    const failedByOwner = new Map<string, number>();
    let listing: Promise<{header?: SessionHeader}[]> | undefined, persistenceFailures = 0;
    const scanned = new Map<string, number>(),
        known = new Map<string | null | undefined, SessionHeader | undefined>(),
        active = new Set<string>(),
        coldRead = new Set<string>();
    // Existing schema rows are selected by namespace; migration does not filter or rewrite legacy records.
    const values = <K extends keyof StoredRows>(prefix: K): StoredRows[K][] =>
        [...(table.entriesPrefix?.(prefix)??table.entries(prefix))]
            .filter(([k]) => k.startsWith(prefix))
            .map(([, v]) => v as StoredRows[K]);
    const records = () => values(PREFIX).filter(v => !v.superseded);
    const sessionStreamsOf = (sessionId: string): readonly StoredCall[] => {
        const read = () => records().filter(row => row.sessionId === sessionId && row.source?.kind === 'stream');
        return streamRows ? streamRows(sessionId, read) : read();
    };
    const meta = (s: SessionView) => known.set(s.id, s.header);
    const owner = (s: SessionView): string | null => {
        let h = s.header, seen = new Set();
        while (h?.origin === 'subagent' && h.parentSession && !seen.has(h.id)) {
            seen.add(h.id);
            h = known.get(h.parentSession) ?? sessions.get(h.parentSession)?.header ?? {
                id: h.parentSession
            };
        }
        return h?.id ?? s.id;
    };
    function historicalJobsForChild(child: string, readArchive = true) {
        if (!readArchive || !taskRecords?.byOwner) return jobsForChild(child, readArchive);
        const ownerId = owner({id: child, header: known.get(child)});
        return ownerId === null ? [] : taskRecords.byOwner(ownerId, child).filter(job => job.childSessionId === child);
    }
    const incremental = createTelemetryIngest({table, domainRecords, active,
        jobs: historicalJobsForChild, observeJobs: taskRecords?.observeChild,
        owner, meta, headerPreset: s => s.header?.agentPreset,
        eligible: (s, preset) => {
            const id = owner(s);
            return preset === 'roleplay' ||
                (known.get(id) ?? (id ? sessions.get(id)?.header : undefined))?.agentPreset === 'roleplay';
        }});
    function eligible(s: SessionView, recent: ReturnType<typeof incremental.recent>) {
        if ((recent ? recent.preset : presetOf(s)) === 'roleplay')
            return true;
        const id = owner(s);
        return (known.get(id) ?? (id ? sessions.get(id)?.header : undefined))?.agentPreset === 'roleplay';
    }
    async function writeChanged(key: string, value: unknown) {
        await incremental.writeChanged(key, value);
    }
    async function put(call: StoredCall) {
        await writeChanged(PREFIX + call.id, call);
    }
    // The event-count fingerprint lets ingest reuse append-only history while the per-session lock
    // prevents concurrent readers from publishing a partial fold or duplicate persistence.
    async function ingestUnlocked(s: RuntimeSession) {
        await ensureSessionHistory(s);
        if (await incremental.ingest(s)) return;
        meta(s);
        if (!eligible(s, incremental.recent(s)))
            return;
        const ownerSessionId = owner(s),
            relatedJobIds = historicalJobsForChild(s.id)
                .filter(j => (j.sessionId ?? j.branchId) === ownerSessionId && j.id)
                .map(j => j.id),
            fingerprint = events(s).length;
        let sessionStreams: readonly StoredCall[] | undefined;
        if (relatedJobIds.length) {
            sessionStreams = sessionStreamsOf(s.id);
            for (const stream of sessionStreams) {
                const jobIds = [
                    ...new Set([
                        ...(stream.source.jobIds ?? []), ...(stream.source.jobId ? [stream.source.jobId] : []), ...relatedJobIds
                    ])
                ];
                if (jobIds.length !== stream.source.jobIds?.length || jobIds.some((id, i) => id !== stream.source.jobIds?.[i])) {
                    await put({
                        ...stream, source: {
                            ...stream.source, jobIds
                        }
                    });
                    // A write may yield to a live stream update. Reuse the
                    // snapshot only while no persistence boundary was crossed.
                    sessionStreams = undefined;
                }
            }
        }
        if (scanned.get(s.id) === fingerprint)
            return;
        sessionStreams ??= sessionStreamsOf(s.id);
        const streamsByStart = new Map<StoredCall['source']['startSeq'], StoredCall[]>();
        for (const stream of sessionStreams) {
            const start = stream.source.startSeq, sameStart = streamsByStart.get(start);
            if (sameStart) sameStart.push(stream);
            else streamsByStart.set(start, [stream]);
        }
        // Reuse the fold unless append-only history advanced while persistence yielded.
        let attempts = foldSessionCalls(s);
        for (const call of attempts) {
            call.ownerSessionId = ownerSessionId;
            const actual = streamsByStart.get(call.source.startSeq)?.find(row=>matchesAttempt(row,call));
            if (actual) {
                if (!active.has(actual.id))
                    await put(settleStream(actual,call));
                if (table.get(PREFIX + call.id))
                    await put({
                        ...call, superseded: true
                    });
                continue;
            }
            await put(call);
        }
        if (events(s).length !== fingerprint)
            attempts = foldSessionCalls(s);
        const lastByTurn = new Map<TelemetryCallRecord['source']['turn'], TelemetryCallRecord>();
        const lastByTurnStep = new Map<
            TelemetryCallRecord['source']['turn'],
            Map<TelemetryCallRecord['source']['step'], TelemetryCallRecord>
        >();
        for (const attempt of attempts) {
            const {turn, step} = attempt.source;
            lastByTurn.set(turn, attempt);
            let steps = lastByTurnStep.get(turn);
            if (!steps) { steps = new Map(); lastByTurnStep.set(turn, steps); }
            steps.set(step, attempt);
        }
        const seed = Number(s.inheritedEventCount ?? 0), toolStarts = new Map<unknown, TelemetryEvent>();
        for (const e of events(s)) {
            if (typeof e.time !== 'number' || !Number.isFinite(e.time))
                continue;
            if (e.seq < seed)
                continue;
            if (e.type === 'tool/call')
                toolStarts.set(e.data?.callId, e);
            if (!['tool/result', 'turn/end', 'compaction/end', 'assistant/message'].includes(e.type))
                continue;
            const d = e.data ?? {},
                block = d.message?.content?.find(b => b.type === 'tool-result'),
                start = toolStarts.get(d.callId ?? d.message?.toolCallId ?? d.message?.source?.callId ?? block?.toolCallId),
                bad = Boolean(d.error)
                    || block?.isError === true
                    || d.message?.isError === true
                    || d.isError === true
                    || d.result?.isError === true
                    || d.reason?.kind === 'error';
            const attempt = d.step ? lastByTurnStep.get(d.turn)?.get(d.step) : lastByTurn.get(d.turn);
            if (e.type === 'assistant/message'
                && (attempt?.kind !== 'narrative' || !d.message?.content?.some(b => b.type === 'text')
                    || d.message?.content?.some(b => b.type === 'tool-call')))
                continue;
            const row: LogRecord = {
                schemaVersion: 1,
                id: hash([s.id, e.seq, 'operation']),
                sessionId: s.id,
                ownerSessionId,
                kind: e.type === 'tool/result' ? 'tool' : e.type === 'compaction/end' ? 'memory' : e.type === 'assistant/message' ? 'narrative' : 'turn',
                label: e.type === 'tool/result'
                    ? `工具 · ${safeId(start?.data?.name ?? d.name) ?? '未知工具'}`
                    : e.type === 'compaction/end'
                        ? '记忆整理'
                        : e.type === 'assistant/message' ? '正文生成完毕' : '轮次结束',
                status: bad ? 'failed' : 'completed',
                provider: attempt?.provider ?? null,
                model: attempt?.model ?? null,
                startedAt: start?.time ?? e.time,
                completedAt: e.time,
                durationMs: start?.time !== undefined ? Math.max(0, e.time - start.time) : null,
                error: bad ? reasonText(d.error ?? d.reason ?? d) : null,
                source: {
                    kind: 'session-event', sessionId: s.id, seq: e.seq
                }
            };
            await writeChanged(LOG + row.id, row);
        }
        const title = events(s).findLast(e => e.type === 'session/title')?.data?.title;
        await table.put(META + hash(s.id), {
            schemaVersion: 1,
            sessionId: s.id,
            ownerSessionId,
            label: safeId(title) ?? `会话 ${s.id.slice(-8)}`,
            source: {
                kind: 'session-header'
            },
            updatedAt: Date.now()
        });
        scanned.set(s.id, fingerprint);
    }
    const ingest = (s: RuntimeSession) => withTavernLock(table, `usage-ingest-${s.id}`, () => ingestUnlocked(s));
    const refreshInterval = 10000;
    const emptyCoverage = (scanning: boolean): Coverage => ({scanning, scannedSessions: 0, totalSessions: 0, failedSessions: 0});
    const failuresFor = (scope: string | null) => scope === null ? persistenceFailures : failedByOwner.get(scope) ?? 0;
    function scanFor(scope: string | null): Scan {
        const now = Date.now();
        for (const [key, scan] of scans) {
            if (key !== scope && !scan.pending && now - scan.settledAt > refreshInterval) scans.delete(key);
        }
        let scan = scans.get(scope);
        if (!scan) {
            scan = {coverage: emptyCoverage(false), settledAt: -Infinity};
            scans.set(scope, scan);
        }
        return scan;
    }
    function listCorpus() {
        if (listing) return listing;
        const pending = Promise.resolve().then(() => query?.listSessions?.(signal) ?? []);
        listing = pending;
        const clear = () => { listing = undefined; };
        void pending.then(clear, clear);
        return pending;
    }
    async function scanSession(id: string) {
        const existing = reading.get(id);
        if (existing) return existing;
        const pending = (async () => {
            signal.throwIfAborted();
            const live = sessions.get(id);
            if (live) return ingest(live);
            if (coldRead.has(id)) return;
            using snapshot = await query!.observeSession!(id, {projectionMode: 'none', signal});
            signal.throwIfAborted();
            await ingest({id, header: snapshot.header, inheritedEventCount: snapshot.inheritedEventCount, events: snapshot.events});
            if (!signal.aborted) coldRead.add(id);
        })();
        reading.set(id, pending);
        try { await pending; }
        finally { reading.delete(id); }
    }
    async function scanHistory(scope: string | null, scan: Scan) {
        const live = sessions.list?.() ?? [], ids = new Set(live.map(session => session.id));
        try {
            const corpus = await listCorpus();
            signal.throwIfAborted();
            for (const {header} of corpus) if (header?.id) {
                known.set(header.id, header);
                ids.add(header.id);
            }
        } catch {
            scan.coverage.failedSessions++;
        }
        signal.throwIfAborted();
        for (const session of live) meta(session);
        // Header ownership also locates old subagents whose task rows no longer exist.
        // A fork's parent alone does not make its calls belong to another worldline.
        const selected = scope === null ? [...ids] : [scope, ...[...ids].filter(id =>
            id !== scope && owner({id, header: known.get(id)}) === scope)];
        scan.coverage.totalSessions = selected.length;
        for (const id of selected) {
            signal.throwIfAborted();
            try { await scanSession(id); }
            catch { scan.coverage.failedSessions++; }
            scan.coverage.scannedSessions++;
        }
        signal.throwIfAborted();
        scan.coverage = {
            ...scan.coverage, scanning: false,
            unattributedCalls: scope === null ? records().filter(row => row.ownerSessionId === null).length : 0,
            corpusAvailable: Boolean(query), historical: 'session-event-evidence', live: 'native-llm-stream'
        };
        return {...scan.coverage, persistenceFailures: failuresFor(scope)};
    }
    async function sync(scope: string | null = null) {
        signal.throwIfAborted();
        const scan = scanFor(scope);
        if (scan.pending) return scan.pending;
        scan.coverage = emptyCoverage(true);
        scan.pending = scanHistory(scope, scan);
        try { return await scan.pending; }
        catch (error) {
            scan.coverage.scanning = false;
            if (!signal.aborted) scan.coverage.failedSessions++;
            throw error;
        } finally {
            scan.settledAt = Date.now();
            scan.pending = undefined;
        }
    }
    function refresh(scope: string | null = null) {
        signal.throwIfAborted();
        const scan = scanFor(scope);
        if (!scan.pending && Date.now() - scan.settledAt > refreshInterval) void sync(scope).catch(() => {});
        return {...scan.coverage, persistenceFailures: failuresFor(scope)};
    }
    async function recordEmbedding(call: EmbeddingCall): Promise<StoredCall> {
        if (!call || call.schemaVersion !== 1 || !safeId(call.id) || !safeId(call.provider) || !safeId(call.model)
            || !safeId(call.workspaceId)
            || !['index', 'query', 'test'].includes(call.purpose)
            || !['completed', 'failed', 'unknown'].includes(call.status)
            || !Number.isFinite(call.startedAt)
            || !Number.isFinite(call.completedAt)
            || call.completedAt < call.startedAt
            || (call.ownerSessionId !== null && !safeId(call.ownerSessionId)))
            throw new Error('embedding telemetry call invalid');
        const id = safeId(call.id)!,
            key = PREFIX + id,
            existing = table.get(key) as StoredCall | null | undefined,
            provider = safeId(call.provider)!,
            model = safeId(call.model)!,
            workspaceId = safeId(call.workspaceId)!;
        const providerUsage = Object.fromEntries(
            Object.entries(call.providerUsage ?? {})
                .filter(([key, value]) => safeId(key) && n(value) !== null)
                .map(([key, value]) => [safeId(key)!, n(value)!]),
        );
        const usage: TelemetryUsage = {
            inputTokens: n(call.inputTokens),
            outputTokens: null,
            cacheReadTokens: null,
            cacheWriteTokens: null,
            totalTokens: n(call.totalTokens)
        };
        const identity = [call.ownerSessionId, workspaceId, provider, model, call.purpose].join('\u0000');
        if (existing) {
            const existingIdentity = [
                existing.ownerSessionId, existing.source.workspaceId, existing.provider, existing.model, existing.source.purpose
            ].join('\u0000');
            if (existing.source?.kind !== 'embedding' || existingIdentity !== identity)
                throw new Error('embedding telemetry identity changed');
            if (existing.status !== 'unknown' && call.status === 'unknown')
                throw new Error('embedding telemetry terminal rollback');
            if (existing.status !== 'unknown' && call.status !== existing.status)
                throw new Error('embedding telemetry terminal status changed');
            const mergedUsage: TelemetryUsage = {
                inputTokens: null,
                outputTokens: null,
                cacheReadTokens: null,
                cacheWriteTokens: null,
                totalTokens: null,
                ...(existing.usage ?? {})
            };
            for (const field of ['inputTokens', 'totalTokens'] as const)
                if (mergedUsage[field] === null && usage[field] !== null)
                    mergedUsage[field] = usage[field];
            const mergedProviderUsage = {
                ...(existing.providerUsage ?? {}), ...providerUsage
            };
            const changed = JSON.stringify(mergedUsage) !== JSON.stringify(existing.usage ?? null)
                || JSON.stringify(mergedProviderUsage) !== JSON.stringify(existing.providerUsage ?? {});
            if (existing.status === 'unknown' && call.status !== 'unknown') {
                const row = {
                    ...existing,
                    status: call.status,
                    completedAt: call.completedAt,
                    durationMs: call.completedAt - existing.startedAt,
                    usage: mergedUsage,
                    providerUsage: mergedProviderUsage
                };
                await put(row);
                return row;
            }
            if (changed) {
                const row = {
                    ...existing, usage: mergedUsage, providerUsage: mergedProviderUsage
                };
                await put(row);
                return row;
            }
            return existing;
        }
        const row: StoredCall = {
            schemaVersion: 1,
            id,
            sessionId: call.ownerSessionId,
            ownerSessionId: call.ownerSessionId,
            provider,
            model,
            kind: 'embedding',
            status: call.status,
            startedAt: call.startedAt,
            completedAt: call.completedAt,
            durationMs: call.completedAt - call.startedAt,
            firstTokenMs: null,
            usage,
            providerUsage,
            source: {
                kind: 'embedding',
                sessionId: call.ownerSessionId,
                workspaceId,
                purpose: call.purpose,
                invocationId: safeId(call.requestId) ?? id,
                routeEvidence: 'embedding-worker'
            }
        };
        await put(row);
        return row;
    }
    async function* observe<C extends TelemetryChunk>(options: ObserveOptions, next: () => AsyncIterable<C>,
        requestMeasurement?:()=>import('dsh-nexttavern-native-agent-loop').NativeRequestMeasurementV1|undefined): AsyncGenerator<C> {
        if (options.sessionId) await ensureSessionHistory(sessions.get(options.sessionId));
        const liveSession = options.sessionId ? sessions.get(options.sessionId) : undefined, s: SessionView = liveSession ?? {
            id: options.sessionId ?? null, header: {
                id: options.sessionId ?? null
            }, events: []
        };
        if (s.id)
            meta(s);
        const recent = incremental.recent(s);
        if (liveSession && !eligible(s, recent)) {
            yield* next();
            return;
        }
        const boundary = recent ? recent.boundary : events(s).findLast(isCallBoundary);
        const startedAt = Date.now(), id = randomUUID();
        // A Native player input records its Main phase itself. Job ownership
        // published while this process is live is already in the Domain feed.
        const directPlayer = recent?.directPlayer && (!options.purpose || options.purpose === 'narrative');
        // The task runner supplies the primary task ID on the live child,
        // including when several tasks share one model call. Historical ingest
        // still associates every job that used that child.
        const taskId = s.id && s.header?.origin === 'subagent' ? liveTaskId?.(s.id) : undefined;
        const bound = taskId ? table.get('tavern_job__' + taskId) : undefined;
        const job = isTelemetryJob(bound) && bound.id === taskId && bound.childSessionId === s.id
            ? bound
            : s.id ? jobsForChild(s.id, !directPlayer)[0] : undefined;
        const message = recent ? recent.message?.data : events(s).findLast(isTelemetryBoundary)?.data,
            phase = telemetryInputKind(message?.source);
        let call: StoredCall = {
            schemaVersion: 1,
            id,
            sessionId: s.id,
            ownerSessionId: liveSession ? owner(s) : null,
            provider: safeId(options.provider),
            model: safeId(options.model),
            kind: job?.kind ?? options.purpose ?? (s.header?.origin === 'subagent' ? 'subagent' : phase),
            status: 'running',
            startedAt,
            completedAt: null,
            durationMs: null,
            firstTokenMs: null,
            usage: null,
            source: {
                kind: 'stream',
                invocationId: id,
                sessionId: s.id,
                startSeq: boundary?.seq ?? null,
                purpose: options.purpose ?? null,
                jobId: job?.id ?? null,
                routeEvidence: 'request-options'
            }
        };
        const persist = async () => {
            try {
                await put(call);
            }
            catch {
                persistenceFailures++;
                if (call.ownerSessionId !== null)
                    failedByOwner.set(call.ownerSessionId, failuresFor(call.ownerSessionId) + 1);
            }
        };
        active.add(id);
        await persist();
        try {
            for await (const chunk of next()) {
                if (chunk.type === 'usage') {
                    call.usage = usageOf(chunk.usage);
                    await persist();
                }
                if (['text-delta', 'reasoning-delta', 'tool-call-delta'].includes(chunk.type) && call.firstTokenMs === null)
                    call.firstTokenMs = Date.now() - startedAt;
                if (chunk.type === 'finish') {
                    call.status = outcome(chunk.reason);
                    if (['error', 'aborted'].includes(chunk.reason?.kind!))
                        call.error = reasonText(chunk.reason);
                }
                yield chunk;
            }
        }
        catch (error) {
            call.status = 'failed';
            call.error = reasonText(error);
            throw error;
        }
        finally {
            const measurement=requestMeasurement?.()
            if(measurement)call.requestMeasurement=measurement
            if (call.status === 'running')
                call.status = options.signal?.aborted ? 'cancelled' : 'unknown';
            call.completedAt = Date.now();
            call.durationMs = call.completedAt - startedAt;
            await persist();
            active.delete(id);
            if (s.id)
                scanned.delete(s.id);
        }
    }
    const jobKey = (
        ownerSessionId: string | null | undefined,
        childSessionId: string | null | undefined,
    ) => `${ownerSessionId ?? ''}\u0000${childSessionId ?? ''}`;
    const sharedJobIndex = (allJobs: readonly TelemetryJob[]) => {
        const index = new Map<string, {ids: string[]; kind: string}>();
        for (const j of allJobs) {
            if (!(j.sessionId ?? j.branchId) || !j.id)
                continue;
            for (const childId of new Set([j.childSessionId, ...(j.childSessionIds ?? [])].filter(Boolean))) {
                const key = jobKey(j.sessionId ?? j.branchId, childId);
                const group = index.get(key);
                if (group) group.ids.push(j.id);
                else index.set(key, {ids:[j.id], kind:j.kind});
            }
        }
        return index;
    };
    const jobsIn = (scope: string | null) => scope === null ? jobs()
        : taskRecords?.byOwner?.(scope) ?? jobs().filter(job => (job.sessionId ?? job.branchId) === scope);
    type ObservedCall=Omit<StoredCall,'status'>&{status:string};
    function observedCall(call:ObservedCall) {
        return call.status==='running'&&!active.has(call.id)&&call.source?.kind==='stream'
            ?{...call,status:'interrupted' as const}:call;
    }
    const unboundStream=(call:StoredCall)=>call.kind==='subagent'&&call.source.kind==='stream'
        &&!call.source.purpose&&!call.source.jobId;
    function withJobs(call:StoredCall,index:ReturnType<typeof sharedJobIndex>) {
        const group=index.get(jobKey(call.ownerSessionId,call.sessionId));
        if(!group)return call;
        const jobIds=[...new Set([...(call.source.jobIds??[]),...group.ids])];
        // Native can start streaming before the task binds its child. Only
        // an unambiguous owner/child binding can resolve this generic label.
        const late=unboundStream(call)&&group.ids.length===1&&jobIds.length===1;
        return {...call,kind:late?group.kind:call.kind,source:{...call.source,jobIds}};
    }
    function callsWithJobs(index:ReturnType<typeof sharedJobIndex>, scope: string | null) {
        return records().filter(row => scope === null || row.ownerSessionId === scope).map(row=>observedCall(withJobs(row,index)));
    }
    const calls = (scope: string | null = null) => callsWithJobs(sharedJobIndex(jobsIn(scope)), scope);
    const prices = (): PriceState => {
        const saved = table.get(PRICE) as Partial<PriceState> | null | undefined;
        return {
            revision: 0,
            currency: 'USD',
            rates: [],
            defaultMode: saved ? 'manual' : 'auto',
            defaultMultiplier: 1,
            autoSync: false,
            ...saved,
            schemaVersion: 2
        };
    };
    async function savePrices(rawValue: unknown, revision: number | undefined) {
        const value = rawValue as PriceInput;
        return withTavernLock(table, PRICE, async () => {
            if (prices().revision !== revision)
                throw new Error('单价已更新，请刷新后保存');
            if (!['USD', 'CNY', 'EUR', 'JPY', 'HKD'].includes(value?.currency) || !Array.isArray(value.rates)
                || value.rates.length > 500)
                throw new Error('单价设置无效');
            const defaultMode = value.defaultMode ?? prices().defaultMode,
                defaultMultiplier = value.defaultMultiplier ?? prices().defaultMultiplier,
                autoSync = value.autoSync ?? prices().autoSync;
            if (!['auto', 'manual'].includes(defaultMode) || n(defaultMultiplier) === null || defaultMultiplier > 1e6
                || typeof autoSync !== 'boolean')
                throw new Error('定价模式或倍率无效');
            const seen = new Set<string>(), rates = value.rates.map(r => {
                const provider = safeId(r.provider), model = safeId(r.model), key = JSON.stringify([provider, model]);
                if (!provider || !model || seen.has(key))
                    throw new Error('模型单价重复或无效');
                seen.add(key);
                const mode = r.mode ?? 'manual';
                if (!['auto', 'manual'].includes(mode) || r.multiplier != null && (n(r.multiplier) === null || r.multiplier > 1e6)
                    || r.catalogKey != null
                        && (typeof r.catalogKey !== 'string' || r.catalogKey.length > 800 || /[\x00-\x1f]/.test(r.catalogKey)))
                    throw new Error('模型定价模式或倍率无效');
                const out: PriceRate = {
                    provider, model, mode, multiplier: r.multiplier ?? null, catalogKey: r.catalogKey ?? null
                };
                for (const f of rateFields) {
                    if (r[f] != null && (n(r[f]) === null || r[f] > 1e9))
                        throw new Error('单价须为非负数字');
                    out[f] = r[f] ?? null;
                }
                return out;
            });
            if (value.currency !== 'USD' && (defaultMode === 'auto' || rates.some(r => r.mode === 'auto')))
                throw new Error('自动定价单位为 USD，请选择 USD 或全部使用手动定价');
            const result = {
                schemaVersion: 2,
                revision: revision + 1,
                currency: value.currency,
                defaultMode,
                defaultMultiplier,
                autoSync,
                rates,
                source: {
                    kind: 'player-prices'
                },
                updatedAt: Date.now()
            };
            await table.put(PRICE, result);
            return result;
        });
    }
    type JobLink = Pick<TelemetryJob,'id'|'sessionId'|'branchId'|'childSessionId'|'childSessionIds'>;
    function linkedCall(job:JobLink,call:Pick<StoredCall,'ownerSessionId'|'sessionId'|'source'>) {
        return call.ownerSessionId===(job.sessionId??job.branchId)
          && (call.sessionId===job.childSessionId || !!call.sessionId&&job.childSessionIds?.includes(call.sessionId)
            || call.source.jobId===job.id || call.source.jobIds?.includes(job.id) || call.source.taskIds?.includes(job.id));
    }
    // Only the selected story step, including its retries. Reuse ingest's
    // Native timing and identity even after its old charge was superseded.
    function attemptsForStep(id:string,events:readonly TelemetryEvent[],first:number,history?:readonly ObservedCall[]) {
        const fold=createSessionCallFold({id});
        for(let i=first;i<events.length;i++) {
            const event=events[i]!;
            if(i!==first&&(event.type==='step/start'||event.type==='turn/start'))break;
            fold.advance(event);
            // An unpublished attempt can still receive its error at turn/end.
            if(event.type==='turn/end'||event.type==='step/end'&&!fold.awaitingTurnEnd)break;
        }
        // Main diagnosis already reads the ledger for its job totals. On a
        // cold read, select all its retries in one pass, without indexing the
        // entire profile again. A warm index can look up just those starts.
        const at=history&&!incremental.streamsReady?undefined:incremental.streamsAt;
        const local=new Map<number,ObservedCall[]>();
        const pending=fold.pendingResend;
        if(!at) {
            for(const call of fold.calls)local.set(call.source.startSeq!,[]);
            if(pending)local.set(pending.seq,[]);
            for(const row of history??sessionStreamsOf(id))
                if(row.sessionId===id&&row.source?.kind==='stream')local.get(row.source.startSeq!)?.push(row);
        }
        const attempts:ObservedCall[]=[];
        for(const call of fold.calls) {
            if(call.source.kind!=='session-attempt')continue;
            const start=call.source.startSeq!;
            const rows=at?at(id,start):local.get(start)!;
            const actual=rows.find(row=>row.ownerSessionId===id&&matchesAttempt(row,call));
            // A stream written before the first ingest can be the only
            // persisted row. The selected Native step still owns its own
            // attempts after a lost write. Never recreate a charge here.
            if(!actual)attempts.push(call);
            else if(call.status==='running'||call.status==='unknown'||active.has(actual.id))
                attempts.push(observedCall(actual));
            // Even a matching terminal status can precede the step end or
            // the final usage sample. Use the ledger's settlement without writing it.
            else attempts.push(observedCall(settleStream(actual,call)));
        }
        // The process may stop after dispatch but before a second Assistant
        // settlement. Only a real stream can establish that extra request.
        if(pending){
            const rows=at?at(id,pending.seq):local.get(pending.seq)!;
            const actual=rows.find(row=>row.ownerSessionId===id&&!row.source.purpose&&row.startedAt>=pending.time);
            if(actual)attempts.push(observedCall(actual));
        }
        return attempts;
    }
    function callsForJob(job:JobLink,offset:number) {
        const limit=12;
        const linked=records().filter(call=>linkedCall(job,call))
          .sort((a,b)=>b.startedAt-a.startedAt||a.id.localeCompare(b.id));
        let index:ReturnType<typeof sharedJobIndex>|undefined;
        const kindFor=(call:StoredCall)=>{
            if(!call.ownerSessionId||!unboundStream(call)||(call.source.jobIds?.length??0)>1)return call.kind;
            index??=sharedJobIndex(jobsIn(call.ownerSessionId));
            return withJobs(call,index).kind;
        };
        const rows=linked.slice(offset,offset+limit).map(call=>({id:call.id,kind:kindFor(call),
          provider:safeId(call.provider),model:safeId(call.model),
          status:observedCall(call).status,
          startedAt:n(call.startedAt),completedAt:n(call.completedAt),durationMs:n(call.durationMs),
          firstTokenMs:n(call.firstTokenMs),usage:usageOf(call.usage),error:publicTelemetryError(call.error)}));
        return {rows,total:linked.length,nextOffset:offset+rows.length<linked.length?offset+rows.length:null};
    }
    function logs(scope: string | null = null) {
        const allJobs = jobsIn(scope), jobIndex = sharedJobIndex(allJobs), actualCalls = callsWithJobs(jobIndex, scope), list: LogRecord[] = actualCalls.map(c => ({
            ...c, label: c.kind === 'narrative' ? '正文生成' : c.kind === 'session-title' ? '会话标题生成' : '模型调用'
        }));
        const jobUsage = (j: TelemetryJob) => {
            const linked = actualCalls.filter(c => linkedCall(j,c));
            const known = linked.filter((c): c is typeof c & {
                usage: TelemetryUsage;
            } => Boolean(c.usage)),
                sharedCalls = linked.filter(c =>
                    (jobIndex.get(jobKey(c.ownerSessionId, c.sessionId))?.ids.length ?? 0) > 1
                    || (c.source.taskIds?.length ?? 0) > 1).length;
            const usage = known.length ? Object.fromEntries([...fields, 'totalTokens' as const].map(k => {
                const values = known.map(c => n(c.usage[k])).filter(v => v !== null);
                return [k, values.length ? values.reduce((a, b) => a + b, 0) : null];
            })) as TelemetryUsage : null;
            const missingUsageCalls = linked.filter(c => !c.usage).length;
            return {
                usage,
                usageSource: {
                    kind: 'linked-calls', callIds: linked.map(c => c.id), sharedCalls, missingUsageCalls
                },
                usageNote: !linked.length ? '暂无可关联的模型调用' : `${linked.length} 次关联调用${sharedCalls ? '，含共享步骤，不作独立计费' : ''}${missingUsageCalls ? `；${missingUsageCalls} 次未返回用量` : ''}`
            };
        };
        for (const j of allJobs) {
            const finishedAt=j.completedAt??j.failedAt??null;
            const usage = jobUsage(j), baseLabel = ({
                character: '角色推演 · ' + (j.input?.character?.name ?? j.input?.character?.id ?? ''),
                memory: j.input?.taskStage==='background-notes'?'后台导演笔记':'记忆与场景整理',
                status: '状态栏生成',
                decision: '决策建议',
                'card-import': '读取角色卡',
                'card-export': '导出角色卡',
                'novel-export': '小说整理'
            } as Record<string, string>)[j.kind] ?? '辅助任务';
            list.push({
                schemaVersion: 1,
                id: `job-${j.id}`,
                sessionId: j.sessionId ?? j.branchId,
                ownerSessionId: j.sessionId ?? j.branchId,
                kind: j.kind,
                label: usage.usageSource.sharedCalls ? `共享步骤 · ${baseLabel}` : baseLabel,
                status: j.status,
                provider: j.actualRoute?.provider,
                model: j.actualRoute?.model,
                startedAt: j.startedAt ?? j.createdAt,
                completedAt: finishedAt,
                durationMs: finishedAt===null ? null : Math.max(0,finishedAt-(j.startedAt??j.createdAt)),
                error: j.failure?.category === 'truncated' ? FAILURE_LABELS.truncated
                    : j.failure ? formatTaskFailure(storedTaskFailure(j)) : j.error ? '任务失败，请查看关联模型调用' : null,
                progress: j.progress,
                fallback: publicFallback(j),
                source: {
                    kind: 'task', jobId: j.id, generation: j.generation
                },
                ...usage
            });
        }
        const operations = values(LOG).filter(row => scope === null || row.ownerSessionId === scope);
        return [...list, ...operations].sort((a, b) => (b.startedAt ?? 0) - (a.startedAt ?? 0));
    }
    return {
        observe,
        sync,
        refresh,
        ingest,
        recordEmbedding,
        calls,
        attemptsForStep,
        callsForJob,
        logs,
        prices,
        savePrices,
        sessionList: () => values(META).filter(r => r.sessionId === r.ownerSessionId).map(r => ({
            id: r.sessionId, label: r.label ?? `会话 ${r.sessionId.slice(-8)}`
        })),
        dispose() {
            scanLifetime.abort();
            scans.clear();
            incremental.dispose();
        },
    };
}
