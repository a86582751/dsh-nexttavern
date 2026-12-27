import {ensureSessionHistory} from '../core/session-history.js'
import {readSessionClassification} from '../core/roleplay-context.js'
import { fork, type ChildProcess } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync, readFileSync, existsSync, unlinkSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    selectedRetrievalRowsSnapshot,
    retrievalSourceFingerprint,
    queryRetrievalRows,
    readRetrievalRows,
    rankedRetrievalRows,
    retrievalEnd,
} from './memory-story-text.js';
import type { RetrievalReadRow } from './memory-story-text.js';
import type { StorySession, StoryEvent } from './memory-history.js';
import type { CaptureRoleplayStoryText } from '../core/roleplay-story-text.js';
import { LOCAL_MODELS, localTokenBudget } from './memory-local-catalog.js';
import { boundedJSON } from './memory-embedding-api.js';
import type {
    EmbeddingProvider,
    EmbeddingCall,
    RetrievalMode,
    VectorSource, VectorReadRow, StoryChunks, StoryReadReply,
    WorkerControl, WorkerRequest,
    WorldbookVectorSettingsV1, WorldbookVectorSourceV1, WorldbookVectorResultV1,
} from './memory-retrieval-types.js';
type Session = StorySession & {
    header?: {
        cwd?: string;
        agentPreset?: string;
        origin?: string;
        id?: string | null;
        parentSession?: string;
        createdAt?: number;
    };
};
interface Settings {
    worldbook:WorldbookVectorSettingsV1;
    worldbookRevision:number;
    schemaVersion: 1;
    revision: number;
    adaptationRevision: number;
    adaptationProviderId: string | null;
    chunkChars: number;
    globalMode: RetrievalMode;
    overrides: Record<string, RetrievalMode | 'inherit'>;
    activeProviderId: string | null;
    providers: EmbeddingProvider[];
    enabled: string[];
    autoIndexNewConversations: boolean;
    autoRebuildLocalOnRetrieval: boolean;
    autoIndexNewSince: number | null;
    autoConversations: Record<string, string | null>;
    conversationScopeSince: number;
    conversationIndex: Record<string, boolean>;
}
interface Dependencies {
    worldbookProfileId?():string;
    worldbookSourceCurrent?(bookId:string,bookVersion:string):boolean;
    captureStoryText?: CaptureRoleplayStoryText;
    table: {
        get(key: string): unknown;
        put(key: string, value: unknown): unknown | PromiseLike<unknown>;
    };
    record(call: EmbeddingCall): unknown | PromiseLike<unknown>;
    session(id: string): Session | null | undefined;
    list?(): Promise<{
        header?: Session['header'];
    }[]>;
    read?(id: string): Promise<{
        session: Session['header'];
        events: readonly unknown[];
        view?: Session;
    }>;
    active(session: Session): boolean;
    scopeOf?(session: Session): string;
    parentOf?(sessionId: string): string | undefined;
}
interface RebuildOffer {
    kind: 'story' | 'novel';
    action?: 'configure-adaptation-model';
    target: string;
    model: string;
    reason: string;
    key: string;
    valid(): boolean;
    confirm(): Promise<unknown>;
}
const hash = (text: string) => createHash('sha256').update(text).digest('hex');
const MODE = ['keyword', 'semantic', 'hybrid'];
const SETTINGS = 'memory-retrieval-settings-v1';
type ArchivedStory = {rootSessionId:string;cwd:string};
const storyWorkspace = (path:string, root:string) => hash(`story-conversation-v1:${path}:${root}`);

async function purgeRetrievalSettings(table:Dependencies['table'], sessionIds:readonly string[]) {
    const current = table.get(SETTINGS) as Settings|undefined;
    if(!current)return;
    const next = structuredClone(current);
    let changed = false;
    for(const bySession of [next.overrides,next.conversationIndex,next.autoConversations]) {
        for(const id of sessionIds) {
            if(bySession && Object.hasOwn(bySession,id)) {
                delete bySession[id];
                changed = true;
            }
        }
    }
    if(changed) {
        next.revision++;
        await table.put(SETTINGS,next);
    }
}

/** Cold archive path for a host whose roleplay preset has not been mounted. */
export async function purgeArchivedConversation(
    sessionIds:readonly string[], bookIds:readonly string[], story?:ArchivedStory, options?:{table?:Dependencies['table']}
):Promise<void> {
    const service=createMemoryRetrieval({table:{get:()=>undefined,put:()=>{}},record:()=>{},session:()=>null,active:()=>false});
    try {
        await service.purgeArchivedConversation(sessionIds,bookIds,story);
        if(options?.table)await purgeRetrievalSettings(options.table,sessionIds);
    } finally {
        service.dispose();
    }
}

function eligible(session: Session) {
    const classification=readSessionClassification(session);
    const preset=classification.hasPresetSelection?classification.lastSelectedPreset:session.header?.agentPreset;
    return preset === 'roleplay' && session.header?.origin !== 'subagent';
}
const initial = (): Settings => ({
    worldbook:{enabled:false,enabledForAll:false,topK:5,threshold:0.25,queryMessages:2},
    worldbookRevision:0,
    schemaVersion: 1,
    revision: 0,
    adaptationRevision: 0,
    adaptationProviderId: null,
    chunkChars: 480,
    globalMode: 'keyword',
    overrides: {},
    activeProviderId: null,
    providers: [],
    enabled: [],
    autoIndexNewConversations: false,
    autoRebuildLocalOnRetrieval: false,
    autoIndexNewSince: null,
    autoConversations: {},
    conversationScopeSince: Date.now(),
    conversationIndex: {}
});
/** Metadata-only replay of the native surface contract; required edits need a host-prepared view. */
export function retrievalColdSession(id: string, header: Session['header'], events: readonly unknown[]): Session {
    const nodes: number[] = [];
    for (const value of events) {
        // Legacy metadata-only callers cannot interpret required message edits.
        // Current product reads supply a host-prepared view instead of this fallback.
        if ((value as {type?: string})?.type === 'roleplay/message-edit') {
            throw Error('消息编辑归档必须使用宿主投影读取');
        }
        const e = value as {
            seq: number;
            surfaceOp?: unknown;
        };
        if (e.surfaceOp === 'append')
            nodes.push(e.seq);
        else if (e.surfaceOp && typeof e.surfaceOp === 'object') {
            const op = e.surfaceOp as {
                op?: string;
                startSeq?: number;
                endSeq?: number;
            }, start = nodes.indexOf(op.startSeq!), end = nodes.indexOf(op.endSeq!);
            if (op.op !== 'replace' || start < 0 || end < start)
                throw Error('无法确认归档世界线来源');
            nodes.splice(start, end - start + 1, e.seq);
        }
    }
    return {
        id, header, events: events as readonly StoryEvent[], surface: {
            nodes
        }
    };
}
export function createMemoryRetrieval(deps: Dependencies) {
    const home = resolve(process.env.NEXTTAVERN_MEMORY_HOME ?? join(homedir(), '.nexttavern-memory'));
    let worker: ChildProcess | null = null,
        serial = 0,
        disposed = false,
        mutation = Promise.resolve<unknown>(null),
        ledgerWrites = Promise.resolve<unknown>(null);
    const archivedSessions = new Set<string>(), retiredBooks = new Set<string>(), archivedStorySpaces = new Set<string>();
    const previous = deps.table.get(SETTINGS) as Settings | undefined;
    // Freeze legacy workspace enrollment at upgrade time; future conversations use only the explicit default.
    const migration = previous && (previous.conversationScopeSince === undefined || previous.adaptationProviderId === undefined) ? (async () => {
        const since = previous.conversationScopeSince ?? Date.now(), conversationIndex: Record<string, boolean> = {
            ...previous.conversationIndex
        };
        if (previous.conversationScopeSince === undefined && previous.enabled.length)
            for (const item of await deps.list?.() ?? []) {
                const h = item.header;
                if (!h?.id || !h.cwd || h.origin === 'subagent' || h.agentPreset !== 'roleplay' || Number(h.createdAt ?? 0) > since
                    || !previous.enabled.includes(hash(resolve(h.cwd))))
                    continue;
                conversationIndex[deps.scopeOf?.({
                    id: h.id, header: h, events: []
                } as Session) ?? h.id] = true;
            }
        // Freeze the former shared choice once on upgrade; subsequent choices are independent.
        await deps.table.put(SETTINGS, {
            ...previous,
            conversationScopeSince: since,
            conversationIndex,
            adaptationProviderId: previous.adaptationProviderId === undefined ? previous.activeProviderId : previous.adaptationProviderId,
            adaptationRevision: previous.adaptationRevision ?? 0
        });
    })() : Promise.resolve();
    mutation = migration;
    void migration.catch(() => {
    }); // Report through the owning API; an upgrade write failure must not crash the host.
    const scans = new Map<string, {owner: IndexConfiguration; done: Promise<void>}>();
    const localRebuilds = new Map<string, {
        generation: string;
        startedAt: number;
        pending: boolean;
    }>();
    const waiting = new Map<number, {
        resolve(value: unknown): void;
        reject(error: Error): void;
        timer: ReturnType<typeof setTimeout>;
    }>();
    type StorySync = {
        rows: readonly RetrievalReadRow[];
        controller: AbortController;
        retry: boolean;
        done: Promise<void>;
    };
    type IndexConfiguration = {
        generation: string;
        storyEnabled?: boolean;
        indexed?: WeakMap<Session, readonly RetrievalReadRow[]>;
        pending?: Map<string, StorySync>;
        plans?: WeakMap<RetrievalReadRow, StoryChunks>;
    };
    const configured = new Map<string, IndexConfiguration>(), modelLists = new Map<string, {
        ids: string[];
        fetchedAt: number;
        error?: string;
    }>(), refreshes = new Map<string, Promise<void>>();
    const workspaceKinds = new Map<string, 'story' | 'novel' | 'worldbook'>();
    const confirmations = new Map<string, {
        id: string;
        sessionId: string;
        offer: RebuildOffer;
        expires: number;
        busy: boolean;
        cancelled: boolean;
    }>();
    function rebuildConfirmation(session: Session, offer: RebuildOffer) {
        for (const [key, item] of confirmations)
            if (item.expires < Date.now() || !item.offer.valid())
                confirmations.delete(key);
        const key = `${session.id}:${offer.kind}:${offer.key}`, existing = confirmations.get(key);
        if (existing)
            return {
                status: existing.cancelled ? 'rebuild-cancelled' : 'awaiting-rebuild-confirmation', confirmationId: existing.id
            };
        if (confirmations.size >= 256)
            confirmations.delete(confirmations.keys().next().value!);
        const id = randomUUID();
        confirmations.set(key, {
            id, sessionId: session.id, offer, expires: Date.now() + 15 * 60000, busy: false, cancelled: false
        });
        return {
            status: 'awaiting-rebuild-confirmation', confirmationId: id
        };
    }
    function pendingRebuilds(session: Session) {
        return [...confirmations.values()].filter(item => item.sessionId === session.id && !item.cancelled && item.expires > Date.now() && deps.active(session)
            && item.offer.valid()).map(({ id, offer }) => ({
            id,
            kind: offer.kind,
            ...(offer.action ? {
                action: offer.action
            } : {}),
            target: offer.target,
            model: offer.model,
            reason: offer.reason
        }));
    }
    async function resolveRebuild(session: Session, id: string, action: string) {
        if (!['confirm', 'cancel'].includes(action))
            throw Error('确认操作无效');
        const pair = [...confirmations].find(([, item]) => item.id === id), item = pair?.[1];
        if (!item || item.sessionId !== session.id || item.expires < Date.now() || !deps.active(session) || !item.offer.valid()
            || item.cancelled)
            throw Error('重建目标或模型已变化，请重新查询');
        if (item.busy)
            throw Error('重建正在提交，请勿重复确认');
        if (action === 'cancel') {
            if (item.offer.action === 'configure-adaptation-model')
                confirmations.delete(pair![0]);
            else {
                item.cancelled = true;
                item.expires = Date.now() + 30000;
            }
            return {
                ok: true
            };
        }
        item.busy = true;
        try {
            await item.offer.confirm();
            confirmations.delete(pair![0]);
            return {
                ok: true
            };
        }
        catch (error) {
            item.busy = false;
            throw error;
        }
    }
    // Epochs invalidate an in-flight configure/reset before it can publish a stale worker state.
    const configurationEpochs = new Map<string, number>();
    async function setConfiguration(ws: string, message: WorkerRequest, generation: string) {
        const epoch = configurationEpochs.get(ws) ?? 0;
        await request(message);
        if ((configurationEpochs.get(ws) ?? 0) !== epoch)
            throw Error('向量模型设置已变化，请重试');
        configured.set(ws, {generation, storyEnabled: message.storyIndex && message.enabled && !!message.provider});
    }
    const delayed = new Map<string, ReturnType<typeof setTimeout>>();
    function modeFor(session: Session, cfg: Settings) {
        // A loaded parent and one evicted after a restart have the same
        // overrides. Follow the catalog without opening ancestral sessions.
        const seen = new Set<string>();
        let id: string | undefined = session.id;
        while (id && !seen.has(id)) {
            seen.add(id);
            const own = cfg.overrides[id];
            if (own === 'inherit') break;
            if (own) return {mode: own, scope: 'session' as const};
            id = (id === session.id ? session : deps.session(id))?.header?.parentSession ?? deps.parentOf?.(id);
        }
        return {mode: cfg.globalMode, scope: 'global' as const};
    }
    function settings(): Settings {
        const value = deps.table.get(SETTINGS) as Settings | undefined;
        if (!value)
            return initial();
        if (value.schemaVersion !== 1 || !Array.isArray(value.providers))
            throw Error('检索设置版本无效');
        const result = {
            ...initial(), ...structuredClone(value)
        };
        if (!Number.isSafeInteger(result.chunkChars) || result.chunkChars < 128 || result.chunkChars > 2048)
            throw Error('索引块大小设置无效');
        return result;
    }
    const pathWorkspace = (session: Session) => {
        if (!session.header?.cwd)
            throw Error('会话工作区不可用');
        return hash(resolve(session.header.cwd));
    };
    const conversation = (session: Session) => deps.scopeOf?.(session) ?? session.id;
    const workspace = (session: Session) => storyWorkspace(pathWorkspace(session),conversation(session));
    const sessionEnabled = (cfg: Settings, s: Session) => {
        const root = conversation(s);
        if (Object.hasOwn(cfg.conversationIndex, root))
            return cfg.conversationIndex[root] === true;
        if (Object.hasOwn(cfg.autoConversations, root))
            return cfg.autoConversations[root] !== null;
        return cfg.enabled.includes(pathWorkspace(s)) && Number(s.header?.createdAt ?? 0) < cfg.conversationScopeSince;
    };
    function pauseConversation(cfg: Settings, s: Session) {
        const root = conversation(s);
        cfg.conversationIndex[root] = false;
        cfg.autoConversations[root] = null;
    }
    /** Native announce also fires on load: use durable birth time and decisions, never first observation. */
    async function created(session: Session) {
        if (session.header?.parentSession)
            return changed(session);
        await ensureSessionHistory(session);
        const run = mutation.catch(() => {
        }).then(async () => {
            await migration;
            if (disposed || archivedSessions.has(session.id) || !session.header?.cwd || !eligible(session))
                return;
            const cfg = settings();
            if (!cfg.autoIndexNewConversations || cfg.autoIndexNewSince === null || !Number.isFinite(session.header.createdAt)
                || session.header.createdAt! < cfg.autoIndexNewSince
                || Object.hasOwn(cfg.autoConversations, session.id))
                return;
            cfg.autoConversations[session.id] = cfg.providers.some(p => p.id === cfg.activeProviderId && p.ready) ? workspace(session) : null;
            cfg.revision++;
            await deps.table.put(SETTINGS, cfg);
        });
        mutation = run;
        return run;
    }
    const keyPath = (id: string) => join(home, 'credentials', `${hash(id)}.key`);
    const secret = (p: EmbeddingProvider, cfg: Settings) => ({
        ...p, chunkChars: cfg.chunkChars, apiKey: existsSync(keyPath(p.id)) ? readFileSync(keyPath(p.id), 'utf8') : undefined
    });
    function sendControl(control: WorkerControl) {
        if (worker?.connected) worker.send(control);
    }
    // The settings lane outlives the worker. Overlapping requests keep their
    // own claims; a newly started worker inherits the entire active set.
    const dispatchHolds = new Map<number, string>();
    function holdDispatch(scope: string) {
        const token = ++serial;
        dispatchHolds.set(token, scope);
        sendControl({storyHolds: [...dispatchHolds.values()]});
        return () => {
            dispatchHolds.delete(token);
            sendControl({storyHolds: [...dispatchHolds.values()]});
        };
    }
    function request(message: WorkerRequest, timeout = 10000, signal?:AbortSignal): Promise<unknown> {
        signal?.throwIfAborted();
        if (disposed)
            return Promise.reject(Error('检索服务已关闭'));
        if((message.sessionId && archivedSessions.has(message.sessionId))
            || (message.guardOwner && archivedSessions.has(message.guardOwner))
            || (message.workspace && archivedStorySpaces.has(message.workspace))
            || (archivedSessions.size && message.sources?.some(source=>archivedSessions.has(source.sessionId)))
            || (retiredBooks.size && message.worldbookSources?.some(source=>retiredBooks.has(source.bookId))))
            return Promise.reject(new DOMException('检索来源已永久删除','AbortError'));
        if (!worker) {
            mkdirSync(home, {
                recursive: true, mode: 0o700
            });
            worker = fork(fileURLToPath(new URL('./memory-vector-worker.mjs', import.meta.url)), [home], {
                stdio: ['ignore', 'ignore', 'ignore', 'ipc'], execArgv: ['--max-old-space-size=256']
            });
            if (dispatchHolds.size) sendControl({storyHolds: [...dispatchHolds.values()]});
            worker.on('message', (raw: unknown) => {
                const message = raw as {
                    id?: number;
                    result?: unknown;
                    error?: string;
                    code?: string;
                    call?: EmbeddingCall;
                    splitProgress?: number;
                };
                if (message.splitProgress !== undefined) {
                    // The worker completed more real tokenizer work. Only its
                    // pending index request gets another stall interval.
                    waiting.get(message.splitProgress)?.timer.refresh();
                    return;
                }
                const guard = raw as {
                    sourceCheck?: {
                        id: number;
                        owner: string;
                        book?:{bookId:string;bookVersion:string};
                    };
                };
                if (guard.sourceCheck) {
                    const owner = guard.sourceCheck.book?undefined:deps.session(guard.sourceCheck.owner);
                    let allowed = false;
                    try {
                        allowed = !disposed&&(guard.sourceCheck.book
                            ?!retiredBooks.has(guard.sourceCheck.book.bookId)
                                &&deps.worldbookSourceCurrent?.(guard.sourceCheck.book.bookId,guard.sourceCheck.book.bookVersion)===true
                            :!!owner&&!archivedSessions.has(owner.id)&&deps.active(owner));
                    }
                    catch {
                    }
                    sendControl({sourceCheckId: guard.sourceCheck.id, allowed});
                    return;
                }
                if (message.call) {
                    const call = message.call;
                    ledgerWrites = ledgerWrites.catch(() => {
                    }).then(() => deps.record(call));
                    return;
                }
                const p = waiting.get(message.id!);
                if (!p)
                    return;
                clearTimeout(p.timer);
                waiting.delete(message.id!);
                message.error ? p.reject(Object.assign(Error(message.error), {
                    code: message.code
                })) : p.resolve(message.result);
            });
            worker.on('exit', () => {
                worker = null;
                configured.clear();
                for (const p of waiting.values()) {
                    clearTimeout(p.timer);
                    p.reject(Error('向量服务已退出，已回退关键词'));
                }
                waiting.clear();
            });
            worker.on('error', () => {
            });
        }
        const id = ++serial;
        return new Promise((resolve, reject) => {
            const abort=()=>{
                waiting.delete(id);clearTimeout(timer);
                sendControl({cancelId:id});
                reject(signal?.reason??Error('向量请求已取消'));
            };
            const finish=()=>signal?.removeEventListener('abort',abort);
            const timer = setTimeout(() => {
                waiting.delete(id);finish();sendControl({cancelId:id});
                reject(Error('检索服务超时'));
            }, timeout);
            waiting.set(id, {
                resolve(value){finish();resolve(value)}, reject(error){finish();reject(error)}, timer
            });
            signal?.addEventListener('abort',abort,{once:true});
            worker!.send({
                id, ...message
            });
        });
    }
    function rememberChunks(plans: WeakMap<RetrievalReadRow, StoryChunks>, rows: readonly RetrievalReadRow[],
        learned: readonly (StoryChunks | null)[]) {
        learned.forEach((chunks, i) => {
            const row = rows[i]!;
            if (chunks) plans.set(row, chunks);
            else plans.delete(row);
        });
    }
    // The selection is always rebuilt from the current immutable rows. Only
    // chunk addresses travel back on unchanged rows, never a saved score,
    // source permission or assertion that the database contains those keys.
    async function readStoryVectors<T>(session: Session, rows: readonly RetrievalReadRow[],
        message: WorkerRequest & {workspace: string}, timeout?: number): Promise<T> {
        const config = configured.get(message.workspace);
        const plans = config && (config.plans ??= new WeakMap());
        const storyRows: VectorReadRow[] = [], fresh: RetrievalReadRow[] = [];
        for (const row of rows) {
            if (row.unresolved) continue;
            const chunks = plans?.get(row);
            if (chunks) storyRows.push({id: row.id, chunks});
            else {
                fresh.push(row);
                storyRows.push({id: row.id, role: row.role, text: row.text});
            }
        }
        const {result, learned} = await request({
            ...message, sessionId: session.id, legacyWorkspace: fresh.length ? message.legacyWorkspace : undefined, storyRows,
        }, timeout) as StoryReadReply<T>;
        // A read-only diagnostic cannot import legacy data, so it must not
        // mark new rows as already imported for a subsequent real lookup.
        if (plans && message.legacyWorkspace) rememberChunks(plans, fresh, learned);
        return result;
    }
    // Scope configuration needs the catalog identity, never a whole story log.
    async function configure(session: Session, cfg: Settings) {
        const ws = workspace(session),
            provider = cfg.providers.find(p => p.id === cfg.activeProviderId),
            enabled = sessionEnabled(cfg, session),
            generation = hash(JSON.stringify([
                provider?.revision,
                provider?.ready,
                provider?.dimensions,
                enabled,
                cfg.chunkChars,
            ]));
        workspaceKinds.set(ws, 'story');
        if (!worker && !provider) return;
        if (configured.get(ws)?.generation !== generation)
            await setConfiguration(ws, {
                action: 'configure', workspace: ws, storyIndex: true,
                provider: provider?.ready ? secret(provider, cfg) : undefined, enabled, generation
            }, generation);
    }
    async function sync(session: Session, retry = false, reselect = false) {
        await ensureSessionHistory(session);
        await migration;
        if (disposed || archivedSessions.has(session.id) || !eligible(session) || !deps.active(session))
            return;
        const cfg = settings(), ws = workspace(session);
        if (!sessionEnabled(cfg, session) || !cfg.activeProviderId)
            return;
        await configure(session, cfg);
        const configuration = configured.get(ws);
        if (!configuration?.storyEnabled) return;
        const bySession = configuration.indexed ??= new WeakMap();
        const pending = configuration.pending ??= new Map();
        const active = pending.get(session.id);
        const rows = selectedRetrievalRowsSnapshot(session, deps.captureStoryText);
        if (active?.rows === rows && !active.controller.signal.aborted && (!retry || active.retry)) return active.done;
        // A tokenizer can yield mid-sync. A second edit supersedes that work
        // and reconciles the whole branch, even if it undid the first edit.
        active?.controller.abort();
        const previous = retry || active ? undefined : bySession.get(session);
        if (previous === rows && !reselect) return;
        // The history owner reuses unchanged rows. Append only the new tail,
        // and on edits pass the displaced identities (including vanished text).
        let start = previous === rows ? rows.length : 0, priorEnd = previous?.length ?? 0, end = rows.length;
        if (previous) {
            while (start < priorEnd && previous[start] === rows[start]) start++;
            while (priorEnd > start && end > start && previous[priorEnd-1] === rows[end-1]) {
                priorEnd--;
                end--;
            }
        }
        const selected = eligible(session) ? rows.slice(start, end).filter(row => !row.unresolved) : [];
        const sources = selected.map(row => ({
            id: row.id, sessionId: session.id, seq: row.seq, role: row.role, text: row.text
        }));
        let replaceStoryRows: WorkerRequest['replaceStoryRows'];
        if (!previous) replaceStoryRows = 'all';
        else if (start < priorEnd) {
            const updated = new Set(sources.map(source => source.id));
            const removed = previous.slice(start, priorEnd).filter(row => !row.unresolved && !updated.has(row.id));
            if (removed.length) replaceStoryRows = removed.map(row => row.id);
        }
        if (!sources.length && !replaceStoryRows && !reselect) {
            bySession.set(session, rows);
            return;
        }
        // A timeout can race a committed SQLite transaction. Only a completed
        // sync supplies a base for a subsequent incremental update.
        bySession.delete(session);
        const controller = new AbortController();
        const done = request({
            action: retry ? 'retry' : 'sync', workspace: ws, legacyWorkspace: pathWorkspace(session),
            sessionId: session.id, sources, replaceStoryRows, includeProgress: false,
            // A cold backfill's temporary session won't be read again.
            learnChunks: sources.length > 0 && deps.session(session.id) === session,
        }, 30000, controller.signal).then(learned => {
            if (controller.signal.aborted) return;
            bySession.set(session, rows);
            if (Array.isArray(learned)) rememberChunks(configuration.plans ??= new WeakMap(), selected, learned);
        }, error => {
            if (!controller.signal.aborted) throw error;
        }).finally(() => {
            if (pending.get(session.id)?.controller === controller) pending.delete(session.id);
        });
        pending.set(session.id, {rows, controller, retry, done});
        return done;
    }
    async function changed(session: Session, edited = false) {
        // Most notifications cannot be indexed. Keep this cheap gate ahead of
        // history readiness so disabled/irrelevant streams never read a log.
        if (disposed || archivedSessions.has(session.id) || !session.header?.cwd || !sessionEnabled(settings(), session))
            return;
        if (delayed.has(session.id)) {
            clearTimeout(delayed.get(session.id));
            delayed.delete(session.id);
        }
        if (edited) {
            // The worker runs concurrently with history loading and projection.
            // Withdraw this branch before yielding, including during a slow edit.
            const ws = workspace(session);
            configured.get(ws)?.pending?.get(session.id)?.controller.abort();
            sendControl({withdrawStory: session.id, workspace: ws});
            void sync(session, false, true).catch(() => {});
            return;
        }
        await ensureSessionHistory(session);
        if (disposed || archivedSessions.has(session.id) || !eligible(session))
            return;
        delayed.set(session.id, setTimeout(() => {
            delayed.delete(session.id);
            void sync(session).catch(() => {
            });
        }, 500));
    }
    async function loadBranch(id: string) {
        const live = deps.session(id);
        if (live) return live;
        const snapshot = await deps.read?.(id);
        // A branch opened and edited while the cold read was in flight now
        // owns its selection, both on startup and on explicit backfill.
        return deps.session(id) ?? (snapshot
            ? snapshot.view ?? retrievalColdSession(id, snapshot.session, snapshot.events) : null);
    }
    function listedBranch(header: Session['header']) {
        if (!header?.id || !header.cwd || header.origin === 'subagent' || header.agentPreset !== 'roleplay')
            return;
        return {id: header.id, header, events: []} as Session;
    }
    async function siblingIds(session: Session) {
        const ids: string[] = [], root = conversation(session), cwd = resolve(session.header!.cwd!);
        for (const item of await deps.list?.() ?? []) {
            const branch = listedBranch(item.header);
            if (branch && branch.id !== session.id && resolve(branch.header!.cwd!) === cwd && conversation(branch) === root)
                ids.push(branch.id);
        }
        return ids;
    }
    async function backfill(session: Session, retry = false, restoring?: readonly string[]): Promise<void> {
        const ws = workspace(session);
        // Bind cold scans before the first disk read. Otherwise a read begun
        // before a pause could enqueue an old snapshot after a quick resume.
        if (!configured.has(ws)) {
            await migration;
            const cfg = settings();
            if (!sessionEnabled(cfg, session) || !cfg.providers.some(p => p.id === cfg.activeProviderId && p.ready)) return;
            await configure(session, cfg);
        }
        const pending = scans.get(ws), owner = configured.get(ws);
        if (!owner?.storyEnabled) return;
        if (pending) {
            if (!retry && owner === pending.owner) return pending.done;
            await pending.done.catch(() => {});
            if (owner !== configured.get(ws)) return;
            return backfill(session, retry, restoring);
        }
        const scan = (async () => {
            let initialFailure: unknown;
            // An explicit operation can index the open branch while the
            // catalog loads. Startup already has all ids from one inventory.
            if (!restoring) {
                try { await sync(session, retry); }
                catch (error) { initialFailure = error; }
            }
            for (const id of restoring ?? await siblingIds(session)) {
                if (disposed || owner !== configured.get(ws)) break;
                try {
                    const branch = await loadBranch(id);
                    if (owner !== configured.get(ws)) break;
                    if (branch) await sync(branch, retry);
                }
                catch { /* An unavailable sibling cannot authorize content or block others. */ }
            }
            if (initialFailure) throw initialFailure;
        })();
        scans.set(ws, {owner, done: scan});
        try {
            await scan;
        }
        finally {
            if (scans.get(ws)?.done === scan)
                scans.delete(ws);
        }
    }
    async function restoreEnabled() {
        await migration;
        const cfg = settings();
        if (!cfg.providers.some(provider => provider.id === cfg.activeProviderId && provider.ready)) return;
        const inventory = await deps.list?.() ?? [];
        const scopes = new Map<string, {session: Session; ids: string[]}>();
        for (const {header} of inventory) {
            const session = listedBranch(header);
            if (!session || !sessionEnabled(cfg, session)) continue;
            const ws = workspace(session);
            const scope = scopes.get(ws);
            if (scope) scope.ids.push(session.id);
            else scopes.set(ws, {session, ids: [session.id]});
        }
        for (const [ws, {session, ids}] of scopes) {
            // Defer an unopened group while its pause is being persisted. Do
            // this before registering a scan: clearing the index joins scans.
            if (dispatchHolds.size && [...dispatchHolds.values()].includes(ws))
                await mutation.catch(() => {});
            if (disposed) return;
            try { await backfill(session, false, ids); }
            catch { /* A corrupt session must not prevent another workspace from restoring. */ }
        }
    }
    async function view(session: Session) {
        await ensureSessionHistory(session);
        await migration;
        const cfg = settings(), ws = workspace(session);
        let status: {
            progress?: Record<string, unknown>;
            catalog?: Record<string, unknown>[];
            rss?: number;
        } = {};
        if (worker || cfg.activeProviderId) {
            await configure(session, cfg);
            const rows = eligible(session) ? selectedRetrievalRowsSnapshot(session, deps.captureStoryText) : [];
            status = await readStoryVectors(session, rows, {
                action: 'status', workspace: ws, legacyWorkspace: pathWorkspace(session),
            });
        }
        if(worker&&deps.worldbookProfileId&&configured.has(worldbookWorkspace()))await worldbookIndex(session,'status');
        return {
            worldbook:worldbookView(cfg),
            revision: cfg.revision,
            chunkChars: cfg.chunkChars,
            effectiveChunkChars: cfg.chunkChars,
            ...modeFor(session, cfg),
            indexEnabled: sessionEnabled(cfg, session) && status.progress?.stale !== true,
            autoIndexNewConversations: cfg.autoIndexNewConversations,
            autoRebuildLocalOnRetrieval: cfg.autoRebuildLocalOnRetrieval,
            activeProviderId: cfg.activeProviderId,
            adaptationProviderId: cfg.adaptationProviderId,
            providers: cfg.providers.map(({ apiKey: _, ...p }) => ({
                ...p, dimensions: p.requestedDimensions ?? null, actualDimensions: p.dimensions, keySet: existsSync(keyPath(p.id))
            })),
            catalog: LOCAL_MODELS.map(({ files, repo, revision, pooling, queryPrefix, ...item }) => ({
                ...item,
                status: 'not-installed',
                totalBytes: files.reduce((n, f) => n + f.bytes, 0),
                downloadedBytes: 0,
                ...status.catalog?.find(c => c.id === item.id)
            })),
            progress: status.progress ?? {
                vectors: 0, sources: 0, covered: 0, pending: 0, running: 0, failed: 0, unknown: 0, bytes: 0, lastError: null
            },
            scanning: scans.has(ws),
            modelList: modelLists.get(cfg.activeProviderId ?? '') ?? {
                ids: [], fetchedAt: null
            }
        };
    }
    /** Novel model metadata must not configure, wake or inspect the story index. */
    async function adaptationModels(_session: Session) {
        await migration;
        const cfg = settings();
        return {
            revision: cfg.adaptationRevision,
            activeProviderId: cfg.adaptationProviderId,
            providers: cfg.providers.map(({ apiKey: _, ...p }) => ({
                ...p, dimensions: p.requestedDimensions ?? null, actualDimensions: p.dimensions, keySet: existsSync(keyPath(p.id))
            }))
        };
    }
    function adaptationCurrent(revision: number) {
        return settings().adaptationRevision === revision;
    }
    /** Diagnosis never starts/configures a worker, imports legacy vectors, tests a model or enqueues work. */
    async function diagnose(session: Session) {
        await ensureSessionHistory(session);
        await migration;
        const cfg = settings(),
            ws = workspace(session),
            provider = cfg.providers.find(p => p.id === cfg.activeProviderId),
            enabled = sessionEnabled(cfg, session);
        const generation = hash(JSON.stringify([provider?.revision, provider?.ready, provider?.dimensions, enabled, cfg.chunkChars]));
        let progress: Record<string, unknown> | null = null;
        if (worker && configured.get(ws)?.generation === generation) {
            try {
                const rows = eligible(session) ? selectedRetrievalRowsSnapshot(session, deps.captureStoryText) : [];
                const reply = await readStoryVectors<{progress: Record<string, unknown>}>(session, rows, {
                    action: 'status', workspace: ws,
                }, 3000);
                if (settings().revision === cfg.revision)
                    progress = Object.fromEntries([
                        'fingerprint', 'stale', 'staleVectors', 'vectors', 'sources', 'covered', 'pending', 'running', 'failed', 'unknown'
                    ].map(k => [k, reply.progress[k] ?? null]));
            }
            catch { /* A cold or failed worker is unavailable evidence, not a reason to start it. */
            }
        }
        return {
            revision: cfg.revision,
            conversationId: conversation(session),
            mode: modeFor(session, cfg).mode,
            indexAutoUpdateRequested: enabled,
            autoIndexNewConversations: cfg.autoIndexNewConversations,
            autoRebuildLocalOnRetrieval: cfg.autoRebuildLocalOnRetrieval,
            activeProvider: provider ? {
                id: provider.id,
                name: provider.name,
                kind: provider.kind,
                protocol: provider.protocol,
                model: provider.model,
                revision: provider.revision,
                embeddingRevision: provider.embeddingRevision ?? null,
                dimensions: provider.dimensions,
                ready: provider.ready
            } : null,
            progress,
            progressCoverage: progress ? 'current-worker' : 'unavailable; inspect Embedding panel',
            rebuildScheduled: localRebuilds.get(ws)?.pending === true,
            extraModelCalls: 0
        };
    }
    async function mutate(session: Session, body: Record<string, unknown>) {
        const action = String(body.action), id = String(body.providerId ?? '');
        const editedId = action === 'save-provider' ? String((body.provider as Record<string, unknown>)?.id ?? '') : id;
        const providerChanged = ['save-provider', 'delete-provider', 'test-provider'].includes(action);
        const switchesStory = action === 'activate-provider' || action === 'index-chunk-size';
        const pausing = (action === 'index' && !body.enabled) || action === 'clear-index' || action === 'rebuild-index';
        // Settings may take longer to commit than the next dispatch interval.
        // Hold new work only; an invalid or failed write leaves the old queue
        // intact. Provider changes span conversations, pauses affect just one.
        let releaseHold: (() => void) | undefined;
        if (pausing) releaseHold = holdDispatch(workspace(session));
        else if (switchesStory) releaseHold = holdDispatch('*');
        else if (providerChanged && editedId) releaseHold = holdDispatch(editedId);
        // Claim the lane synchronously. An awaited gate in front of it would let a
        // rebuild queued in the same tick register first and clear the space the
        // caller is still switching away from; readiness is verified in-lane.
        const run = mutation.catch(() => {
        }).then(async () => {
            await ensureSessionHistory(session);
            await migration;
            const cfg = settings();
            if (body.expectedRevision !== (body.action === 'activate-adaptation-provider' ? cfg.adaptationRevision : cfg.revision))
                throw Error('检索设置已更新，请刷新后重试');
            const ws = workspace(session);
            if(action==='worldbook-index') {
                await worldbookIndex(session,body.indexAction as 'retry'|'clear'|'status');
                return view(session);
            }
            const priorStory = cfg.activeProviderId, priorNovel = cfg.adaptationProviderId;
            const provider = cfg.providers.find(p => p.id === id);
            if(action==='worldbook-settings') {
                const next=body.worldbook as WorldbookVectorSettingsV1;
                if(!next||typeof next.enabled!=='boolean'||typeof next.enabledForAll!=='boolean'
                    ||!Number.isSafeInteger(next.topK)||next.topK<1
                    ||!Number.isFinite(next.threshold)||next.threshold< -1||next.threshold>1
                    ||!Number.isSafeInteger(next.queryMessages)||next.queryMessages<1)
                    throw Error('世界书向量设置无效');
                const selected={enabled:next.enabled,enabledForAll:next.enabledForAll,topK:next.topK,
                    threshold:next.threshold,queryMessages:next.queryMessages};
                if(selected.enabled!==cfg.worldbook.enabled||selected.enabledForAll!==cfg.worldbook.enabledForAll
                    ||selected.topK!==cfg.worldbook.topK||selected.threshold!==cfg.worldbook.threshold
                    ||selected.queryMessages!==cfg.worldbook.queryMessages)cfg.worldbookRevision++;
                cfg.worldbook=selected;
            }
            else if (action === 'mode') {
                if (!MODE.includes(String(body.mode)))
                    throw Error('检索模式无效');
                if (body.scope === 'global') {
                    cfg.globalMode = body.mode as RetrievalMode;
                    cfg.overrides[session.id] = 'inherit';
                }
                else
                    cfg.overrides[session.id] = body.mode as RetrievalMode;
            }
            else if (action === 'auto-index-new-conversations') {
                if (typeof body.enabled !== 'boolean')
                    throw Error('自动索引开关无效');
                if (body.enabled && !cfg.providers.some(p => p.id === cfg.activeProviderId && p.ready))
                    throw Error('请先启用已测试可用的向量模型');
                if (body.enabled && !cfg.autoIndexNewConversations)
                    cfg.autoIndexNewSince = Date.now();
                cfg.autoIndexNewConversations = body.enabled;
            }
            else if (action === 'auto-rebuild-local-on-retrieval') {
                if (typeof body.enabled !== 'boolean')
                    throw Error('自动重建开关无效');
                cfg.autoRebuildLocalOnRetrieval = body.enabled;
            }
            else if (action === 'index-chunk-size') {
                if (!Number.isSafeInteger(body.chunkChars) || Number(body.chunkChars) < 128 || Number(body.chunkChars) > 2048)
                    throw Error('索引块大小须为 128–2048 的整数');
                cfg.chunkChars = Number(body.chunkChars);
            }
            else if (action === 'save-provider') {
                const input = body.provider as Record<string, unknown>;
                if (!input || typeof input !== 'object')
                    throw Error('缺少接入配置');
                const previous = cfg.providers.find(p => p.id === input.id),
                    id = previous?.id ?? randomUUID(),
                    kind = input.kind === 'local' ? 'local' : 'online';
                const protocol = String(input.protocol ?? 'openai');
                if (!['openai', 'dashscope-text', 'dashscope-multimodal'].includes(protocol))
                    throw Error('协议无效');
                const model = String(input.model ?? '').trim();
                if (!model || model.length > 200)
                    throw Error('模型 ID 无效');
                let baseUrl = kind === 'online' ? String(input.baseUrl ?? '').trim().replace(/\/+$/, '') : '';
                if (kind === 'online') {
                    const url = new URL(baseUrl);
                    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash)
                        throw Error('请填写不含认证信息的 API 根 URL');
                    if (url.protocol === 'http:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
                        throw Error('远程 API 必须使用 HTTPS');
                }
                else if (!LOCAL_MODELS.some(m => m.id === model))
                    throw Error('本地模型不在受信目录');
                const dimensions = input.dimensions == null || input.dimensions === '' ? null : Number(input.dimensions);
                if (dimensions !== null && (!Number.isSafeInteger(dimensions) || dimensions < 1 || dimensions > 8192))
                    throw Error('维度必须为1–8192');
                const embeddingRevision = kind === 'online' ? String(input.embeddingRevision ?? '').trim() : '';
                if (embeddingRevision.length > 200)
                    throw Error('模型修订版本过长');
                const p: EmbeddingProvider = {
                    id,
                    name: String(input.name ?? model).slice(0, 100),
                    kind,
                    protocol: protocol as EmbeddingProvider['protocol'],
                    baseUrl,
                    model,
                    dimensions,
                    ready: false,
                    revision: randomUUID(),
                    requestedDimensions: dimensions,
                    embeddingRevision: embeddingRevision || undefined
                };
                if (kind === 'local')
                    p.localMaxTokens = localTokenBudget(model, input.localMaxTokens ?? 512);
                if (kind === 'local') {
                    if (existsSync(keyPath(id)))
                        unlinkSync(keyPath(id));
                }
                else if (input.apiKey) {
                    mkdirSync(join(home, 'credentials'), {
                        recursive: true, mode: 0o700
                    });
                    writeFileSync(keyPath(id), String(input.apiKey), {
                        mode: 0o600
                    });
                }
                cfg.providers = cfg.providers.filter(p => p.id !== id).concat(p);
                modelLists.delete(id);
            }
            else if (action === 'test-provider') {
                if (!provider)
                    throw Error('接入不存在');
                const result = await request({
                    action: 'test', workspace: ws, provider: secret(provider, cfg)
                }, 45000) as {
                    dimensions: number;
                };
                provider.dimensions = result.dimensions;
                provider.ready = true;
                provider.error = undefined;
            }
            else if (action === 'activate-provider') {
                if (!provider?.ready)
                    throw Error('请先完成接入测试');
                cfg.activeProviderId = provider.id;
            }
            else if (action === 'activate-adaptation-provider') {
                if (id && !provider?.ready)
                    throw Error('请先完成接入测试');
                cfg.adaptationProviderId = id || null;
            }
            else if (action === 'delete-provider') {
                if (!provider)
                    throw Error('接入不存在');
                cfg.providers = cfg.providers.filter(p => p.id !== id);
                if (cfg.activeProviderId === id)
                    cfg.activeProviderId = null;
                if (cfg.adaptationProviderId === id)
                    cfg.adaptationProviderId = null;
                if (existsSync(keyPath(id)))
                    unlinkSync(keyPath(id));
            }
            else if (action === 'index') {
                if (body.enabled && !cfg.providers.find(p => p.id === cfg.activeProviderId)?.ready)
                    throw Error('请先启用可用向量来源');
                if (body.enabled && (await view(session)).progress?.stale)
                    throw Error('Embedding 配置已变化，请先重建向量数据库');
                pauseConversation(cfg, session);
                cfg.conversationIndex[conversation(session)] = !!body.enabled;
            }
            else if (action === 'clear-index' || action === 'rebuild-index') {
                const active = cfg.providers.find(p => p.id === cfg.activeProviderId);
                if (body.confirmProviderId !== cfg.activeProviderId || (action === 'rebuild-index' && !active?.ready))
                    throw Error('当前向量来源已变化，请重新确认');
                // Persist pause before clearing. A crash or failed clear cannot silently refill it.
                pauseConversation(cfg, session);
                cfg.revision++;
                await deps.table.put(SETTINGS, cfg);
                configured.delete(ws);
                await configure(session, cfg);
                try {
                    await request({
                        action: 'clear-index', workspace: ws
                    }, 30000);
                }
                catch {
                    throw Error('自动更新已暂停，但清空结果尚未确认；请刷新进度后再操作');
                }
                configured.delete(ws);
                await scans.get(ws)?.done.catch(() => {
                });
                if (action === 'rebuild-index')
                    cfg.conversationIndex[conversation(session)] = true;
            }
            else if (action === 'reindex') {
                if (!cfg.providers.some(p => p.id === cfg.activeProviderId && p.ready))
                    throw Error('请先启用可用向量来源');
                if ((await view(session)).progress?.stale)
                    throw Error('Embedding 配置已变化，请先重建向量数据库');
                // Revisit each selected branch through the existing scan. Old jobs
                // alone no longer grant permission to send an edited source.
                cfg.conversationIndex[conversation(session)] = true;
            }
            else if (action === 'refresh-models') {
                if (!provider || provider.kind !== 'online')
                    throw Error('请选择在线接入');
                if (!refreshes.has(id)) {
                    const run = (async () => {
                        const old = modelLists.get(id);
                        try {
                            const p = secret(provider, cfg),
                                root = p.protocol === 'openai'
                                    ? p.baseUrl
                                    : p.baseUrl.replace(/\/api\/v1$/, '/compatible-mode/v1');
                            const response = await fetch(`${root}/models`, {
                                headers: {
                                    authorization: `Bearer ${p.apiKey ?? ''}`
                                }, signal: AbortSignal.timeout(10000)
                            });
                            if (!response.ok)
                                throw Error(`模型列表 HTTP ${response.status}`);
                            const data = await boundedJSON(response, 2 * 1024 ** 2);
                            const ids = [
                                ...new Set((Array.isArray(data.data) ? data.data : []).map(r => typeof r === 'object' && r ? String((r as {
                                    id?: unknown;
                                }).id ?? '').trim() : '').filter(id => id.length > 0 && id.length <= 200))
                            ].slice(0, 1000);
                            modelLists.set(id, {
                                ids, fetchedAt: Date.now()
                            });
                        }
                        catch (error) {
                            modelLists.set(id, {
                                ids: old?.ids ?? [], fetchedAt: old?.fetchedAt ?? 0, error: String((error as Error).message)
                            });
                        }
                    })();
                    refreshes.set(id, run);
                    try {
                        await run;
                    }
                    finally {
                        refreshes.delete(id);
                    }
                }
                else
                    await refreshes.get(id);
                return {
                    ...await view(session), modelList: modelLists.get(id)
                };
            }
            else if (['download-model', 'pause-download', 'delete-model'].includes(action)) {
                if (action === 'delete-model'
                    && cfg.providers.some(p =>
                        (p.id === cfg.activeProviderId || p.id === cfg.adaptationProviderId)
                        && p.kind === 'local'
                        && p.model === body.modelId))
                    throw Error('请先切换或删除剧情记忆和小说研究中正在使用的接入');
                await request({
                    action, modelId: String(body.modelId)
                }, 30000);
                if (action === 'delete-model')
                    for (const p of cfg.providers)
                        if (p.kind === 'local' && p.model === body.modelId)
                            p.ready = false;
            }
            else
                throw Error('检索操作无效');
            const storyChanged = switchesStory || (providerChanged && editedId === priorStory);
            const novelChanged = action === 'activate-adaptation-provider' || action === 'index-chunk-size' || (providerChanged && editedId === priorNovel);
            if (novelChanged)
                cfg.adaptationRevision++;
            if (action !== 'activate-adaptation-provider')
                cfg.revision++;
            await deps.table.put(SETTINGS, cfg);
            if (worker)
                for (const [key, kind] of workspaceKinds)
                    if (kind === 'story' ? storyChanged : kind==='novel'?novelChanged
                        :action==='worldbook-settings'||action==='activate-provider'||providerChanged&&editedId===priorStory) {
                        configurationEpochs.set(key, (configurationEpochs.get(key) ?? 0) + 1);
                        configured.delete(key);
                        if(kind==='worldbook')worldbookResults.delete(key);
                        await request({
                            action: 'reset', workspace: key
                        });
                    }
            if (action === 'activate-adaptation-provider')
                return adaptationModels(session);
            await configure(session, cfg);
            if (sessionEnabled(cfg, session) && ['index', 'reindex', 'activate-provider', 'rebuild-index'].includes(action))
                void backfill(session, action === 'reindex').catch(() => {});
            if (['activate-provider', 'delete-provider', 'save-provider'].includes(action))
                void restoreEnabled().catch(() => {
                });
            return view(session);
        }).finally(releaseHold);
        mutation = run;
        return run;
    }
    /** Lazy repair is requested only by a stale story query, never by viewing, loading or switching models. */
    function scheduleLocalRebuild(session: Session, captured: Settings, provider: EmbeddingProvider, invalid = false): boolean {
        if (!captured.autoRebuildLocalOnRetrieval || provider.kind !== 'local' || !provider.ready
            || !sessionEnabled(captured, session))
            return false;
        const ws = workspace(session), generation = `${captured.revision}:${provider.id}:${provider.revision}`, previous = localRebuilds.get(ws);
        if (previous?.pending)
            return true;
        if (previous?.generation === generation && Date.now() - previous.startedAt < 30000)
            return false;
        const attempt = {
            generation, startedAt: Date.now(), pending: true
        };
        localRebuilds.set(ws, attempt);
        const valid = () => {
            const cfg = settings(), p = cfg.providers.find(p => p.id === cfg.activeProviderId);
            return !disposed && eligible(session) && deps.active(session) && cfg.revision === captured.revision
                && cfg.autoRebuildLocalOnRetrieval
                && sessionEnabled(cfg, session)
                && modeFor(session, cfg).mode !== 'keyword'
                && p?.id === provider.id
                && p.revision === provider.revision
                && p.ready
                && p.kind === 'local';
        };
        const run = mutation.catch(() => {
        }).then(async () => {
            if (!valid())
                return;
            await configure(session, captured);
            const status = await request({
                action: 'status', workspace: ws
            }) as {
                progress: {
                    stale: boolean;
                    fingerprint: string;
                };
            };
            if (!valid() || (!invalid && !status.progress.stale))
                return;
            // Same mutation lane as model changes; worker additionally verifies the captured space.
            await request({
                action: 'clear-index', workspace: ws, expectedFingerprint: status.progress.fingerprint
            }, 30000);
            configured.delete(ws);
            await scans.get(ws)?.done.catch(() => {
            });
            if (valid())
                await configure(session, captured);
        });
        mutation = run;
        // Enqueue source work outside the settings lane; encoding stays in the existing bounded worker.
        void run.then(async () => {
            if (valid())
                await backfill(session);
        }).catch(() => {
        }).finally(() => {
            attempt.pending = false;
        });
        return true;
    }
    async function search(session: Session, options: Record<string, unknown> = {}) {
        const started = Date.now();
        await ensureSessionHistory(session);
        if (options.scope && options.scope !== 'story')
            throw Error('剧情检索只允许玩家输入和有效正文');
        if (!eligible(session) || !deps.active(session))
            throw Error('当前世界线已失效');
        const rows = selectedRetrievalRowsSnapshot(session, deps.captureStoryText), cfg = settings(), {mode} = modeFor(session, cfg);
        const keyword = (fallback?: string) => ({
            ...queryRetrievalRows(rows, session.id, options),
            mode: 'keyword', requestedMode: mode, ...(fallback ? {fallback} : {}), elapsedMs: Date.now() - started,
        });
        if (mode === 'keyword' || !String(options.query ?? '').trim()) return keyword();
        const p = cfg.providers.find(p => p.id === cfg.activeProviderId);
        if (!p?.ready) return keyword('向量来源未就绪');
        const before = retrievalEnd(rows, options.beforeSeq);
        // The projection owner reuses immutable rows only while the actual
        // source, offsets and eligibility still agree. Text alone misses edits
        // to markup. Appended non-story events may leave all these rows intact.
        function sameSelection() {
            if (!deps.active(session)) return false;
            const current = selectedRetrievalRowsSnapshot(session, deps.captureStoryText);
            return current === rows || current.length === rows.length && rows.every((row, i) => row === current[i]);
        }
        const requireRecipe = () => {
            const selected = settings(), provider = selected.providers.find(item => item.id === selected.activeProviderId);
            if (!provider?.ready || provider.id !== p.id || provider.revision !== p.revision
                || provider.dimensions !== p.dimensions || selected.chunkChars !== cfg.chunkChars)
                throw Error('查询期间来源已变化，请重新查询');
        }
        try {
            await migration;
            await configure(session, settings());
            // A switch can finish during the worker round trip. Only the
            // currently applied recipe can authorize sending the query.
            requireRecipe();
            const candidates = before === rows.length ? rows : rows.slice(0, before);
            const hits = await readStoryVectors<{id:string;score:number;offset:number}[]>(session, candidates, {
                action: 'query', workspace: workspace(session), provider: secret(p, cfg),
                legacyWorkspace: pathWorkspace(session),
                query: p.kind === 'local' ? String(options.query) : String(options.query).slice(0, 4000),
                groupBySource: true, limit: 24,
            }, 4000);
            requireRecipe();
            if (!hits.length) {
                const status = await request({
                    action: 'status', workspace: workspace(session)
                }) as {
                    progress: {
                        vectors: number;
                        pending: number;
                        running: number;
                    };
                };
                if (p.kind === 'online' && rows.length && status.progress.vectors === 0 && !status.progress.pending
                    && !status.progress.running)
                    throw Object.assign(Error('当前对话尚未建立语义索引'), {
                        code: 'EMBEDDING_INDEX_EMPTY'
                    });
                if (!sameSelection()) throw Error('查询期间来源已变化，请重新查询');
                return keyword('当前正文尚无可用向量，正在等待后台索引');
            }
            if (!sameSelection()) throw Error('查询期间来源已变化，请重新查询');
            return {
                sessionId: session.id, mode, requestedMode: mode, totalEntries: rows.length,
                ...rankedRetrievalRows(rows, before, hits, mode === 'hybrid', options),
                pagination: 'none',
                elapsedMs: Date.now() - started
            };
        }
        catch (error) {
            if (/来源已变化|世界线/.test(String((error as Error).message))) throw error;
            if (!sameSelection()) throw Error('查询期间来源已变化，请重新查询');
            const repairable = ['EMBEDDING_INDEX_STALE', 'EMBEDDING_INDEX_INVALID', 'EMBEDDING_INDEX_EMPTY'].includes((error as {
                code?: string;
            }).code ?? '');
            const rebuilding = repairable && thisIsCurrent()
                && scheduleLocalRebuild(session, cfg, p, (error as {
                    code?: string;
                }).code === 'EMBEDDING_INDEX_INVALID');
            // Only an outstanding rebuild confirmation needs a durable content
            // comparison. Ordinary successful queries retain no extra digest.
            const fingerprint = repairable && !rebuilding && thisIsCurrent() ? retrievalSourceFingerprint(rows) : undefined;
            const confirmation = fingerprint && rebuildConfirmation(session, {
                kind: 'story',
                target: '当前对话的剧情历史索引',
                model: p.name + ' · ' + p.model,
                reason: String((error as Error).message),
                key: `${workspace(session)}:${cfg.revision}`,
                valid: () => thisIsCurrent() && fingerprint === retrievalSourceFingerprint(selectedRetrievalRowsSnapshot(session, deps.captureStoryText)),
                confirm: () => mutate(session, {
                    action: 'rebuild-index', expectedRevision: cfg.revision, confirmProviderId: p.id
                })
            }) || null;
            const message = String((error as Error).message);
            const fallback = rebuilding ? '本地模型配置已变化，已安排当前对话后台重建；本轮使用关键词检索'
                : confirmation ? `${message}；等待玩家在确认框中决定重建，当前只提供关键词结果，不代表语义查询成功` : message;
            return {...keyword(fallback), ...confirmation};
        }
        function thisIsCurrent() {
            return deps.active(session) && settings().revision === cfg.revision;
        }
    }
    function read(session: Session, options: Record<string, unknown> = {}) {
        if (!deps.active(session))
            throw Error('当前世界线已失效');
        if (options.scope && options.scope !== 'story')
            throw Error('只允许正文回读');
        return readRetrievalRows(selectedRetrievalRowsSnapshot(session, deps.captureStoryText), options);
    }
    /** A separate workspace namespace keeps novel research out of story sources, scans and clear/rebuild operations. */
    async function adaptation(
        session: Session,
        sourceId: string,
        action: 'index' | 'status' | 'query' | 'pause' | 'rebuild' | 'retry' | 'clear',
        sources: VectorSource[] = [],
        query = '',
        conversationId = session.id,
        expectedFingerprint?: string,
        original?: {
        assetId: string;
        enabled: boolean;
    }, expectedModelRevision?: number) {
        const run = async () => {
            await migration;
            if (!eligible(session) || !deps.active(session) || !/^[a-f0-9]{64}$/.test(sourceId))
                throw Error('改编资料会话无效');
            const cfg = settings(), provider = cfg.providers.find(p => p.id === cfg.adaptationProviderId);
            if (expectedModelRevision !== undefined && expectedModelRevision !== cfg.adaptationRevision)
                throw Error('小说模型配置已变化，拒绝按新模型意外建库');
            if (original && !/^[a-f0-9]{64}$/.test(original.assetId))
                throw Error('原著资料标识无效');
            const ws = hash(
                original
                    ? `card-adaptation-library-v1:${original.assetId}`
                    : `card-adaptation-v1:${pathWorkspace(session)}:${conversationId}:${sourceId}`,
            );
            workspaceKinds.set(ws, 'novel');
            if (action === 'pause' && !original?.enabled) {
                configured.delete(ws);
                if (worker)
                    await request({
                        action: 'configure', workspace: ws
                    });
                return {
                    paused: true
                };
            }
            if (action === 'clear') {
                configured.delete(ws);
                return request({
                    action: 'clear-index', workspace: ws
                }, 30000);
            }
            if (!provider?.ready)
                throw Error('Embedding 未就绪；可继续关键词查询和顺序阅读');
            const generation = hash(JSON.stringify([provider.id, provider.revision, provider.dimensions, cfg.chunkChars, original?.enabled]));
            const guard = original ? {
                sharedOriginal: true
            } : {
                guardOwner: session.id
            };
            if (action === 'rebuild') {
                if (!expectedFingerprint)
                    throw Error('缺少预期向量模型指纹，请刷新后重新确认');
                await request({
                    action: 'configure', workspace: ws, provider: secret(provider, cfg), enabled: false, generation, ...guard
                });
                await request({
                    action: 'clear-index', workspace: ws, expectedFingerprint, currentSpaceOnly: !!original
                }, 30000);
                configured.delete(ws);
            }
            if (action === 'index' || action === 'retry' || configured.get(ws)?.generation !== generation)
                await setConfiguration(ws, {
                    action: 'configure',
                    workspace: ws,
                    provider: secret(provider, cfg),
                    enabled: original?.enabled ?? (action === 'index' || action === 'retry'),
                    generation,
                    ...guard
                }, generation);
            if (settings().adaptationRevision !== cfg.adaptationRevision)
                throw Error('小说模型配置已变化，请重新确认');
            if (original && sources.length && (action === 'index' || action === 'status'))
                await request({
                    action: 'import-original',
                    workspace: ws,
                    legacyWorkspace: hash(`card-adaptation-v1:${pathWorkspace(session)}:${conversationId}:${sourceId}`),
                    provider: secret(provider, cfg),
                    sources,
                    sharedOriginal: true
                }, 30000);
            if (settings().adaptationRevision !== cfg.adaptationRevision)
                throw Error('小说模型配置已变化，请重新确认');
            const result = action === 'rebuild' ? {
                cleared: true, nextCursor: 0
            } : action === 'pause' ? {
                paused: false, sharedIndexRunning: true
            } : await request({
                action: action === 'index' ? 'sync' : action === 'status' ? 'status' : action === 'retry' ? 'retry' : 'query',
                workspace: ws,
                provider: secret(provider, cfg),
                sessionId: session.id,
                sources,
                query,
                limit: 12
            }, action === 'query' ? 4000 : 30000);
            if (!deps.active(session) || settings().adaptationRevision !== cfg.adaptationRevision
                || settings().adaptationProviderId !== provider.id
                || settings().providers.find(p => p.id === provider.id)?.revision !== provider.revision
                || settings().chunkChars !== cfg.chunkChars)
                throw Error('改编检索期间来源或模型设置已变化');
            return result;
        };
        // Rebuild and provider mutations share one queue: a model cannot change between configure and clear.
        if (action === 'rebuild') {
            const pending = mutation.catch(() => {
            }).then(run);
            mutation = pending;
            return pending;
        }
        return run();
    }
    const worldbookResults=new Map<string,WorldbookVectorResultV1>();
    const worldbookWorkspace=()=>{
        const profile=deps.worldbookProfileId?.();
        if(!profile)throw Error('世界书向量 profile 不可用');
        return hash(`worldbook-profile-v1:${profile}`);
    };
    function worldbookView(cfg:Settings) {
        const provider=cfg.providers.find(value=>value.id===cfg.activeProviderId),
            prior=deps.worldbookProfileId?worldbookResults.get(worldbookWorkspace()):undefined;
        return {...cfg.worldbook,revision:cfg.worldbookRevision,providerId:cfg.activeProviderId,
            status:!cfg.worldbook.enabled?'disabled':!provider?.ready?'unavailable':prior?.status??'pending',
            ...prior?.progress?{progress:prior.progress}:{},
            ...!provider?.ready?{reason:'Embedding 未就绪'}:prior?.reason?{reason:prior.reason}:{}};
    }
    function worldbookConfiguration() {
        const cfg=settings(),revision=cfg.worldbookRevision,providerId=cfg.activeProviderId,
            providerRevision=cfg.providers.find(p=>p.id===providerId)?.revision;
        return {settings:cfg.worldbook as Readonly<WorldbookVectorSettingsV1>,revision,providerId,current(){
            const current=deps.table.get(SETTINGS) as Settings|undefined;
            return !disposed&&(current?.worldbookRevision??0)===revision&&(current?.activeProviderId??null)===providerId
                &&current?.providers.find(p=>p.id===providerId)?.revision===providerRevision;
        }};
    }
    async function configureWorldbookWorkspace(session:Session,signal?:AbortSignal) {
        await migration;
        signal?.throwIfAborted();
        const cfg=settings(),provider=cfg.providers.find(value=>value.id===cfg.activeProviderId),ws=worldbookWorkspace();
        if(!provider?.ready)throw Error('Embedding 未就绪');
        const projected={...secret(provider,cfg),inputProfile:'worldbook-entry-v1' as const},
            generation=hash(JSON.stringify([provider.id,provider.revision,provider.dimensions,provider.localMaxTokens,
                cfg.worldbook.enabled,'worldbook-entry-v1']));
        workspaceKinds.set(ws,'worldbook');
        if(configured.get(ws)?.generation!==generation) {
            await request({action:'configure',workspace:ws,provider:projected,generation,enabled:cfg.worldbook.enabled,
                sharedOriginal:true},10000,signal);
            if(settings().activeProviderId!==provider.id||settings().worldbookRevision!==cfg.worldbookRevision)
                throw new DOMException('世界书向量配置已变化','AbortError');
            configured.set(ws,{generation});
        }
        return {cfg,provider,ws};
    }
    async function worldbook(session:Session,input:{operationId:string;sources:readonly WorldbookVectorSourceV1[];
        query:string;signal:AbortSignal;current():boolean}):Promise<WorldbookVectorResultV1> {
        await migration;
        const cfg=settings(),configuration=worldbookConfiguration(),result:WorldbookVectorResultV1={schemaVersion:1,
            status:cfg.worldbook.enabled?'pending':'disabled',settings:cfg.worldbook,settingsRevision:cfg.worldbookRevision,
            providerId:cfg.activeProviderId,fingerprint:null,querySha256:hash(input.query),hits:[]};
        const current=()=>{
            input.signal.throwIfAborted();
            if(archivedSessions.has(session.id)||!deps.active(session)||!input.current()||!configuration.current())
                throw new DOMException('世界书向量来源已撤销','AbortError');
        };
        current();
        if(!cfg.worldbook.enabled)return result;
        const ws=worldbookWorkspace();
        try {
            await configureWorldbookWorkspace(session,input.signal);current();
            const progress=await request({action:'worldbook-sync',workspace:ws,worldbookSources:input.sources,
                sessionId:session.id},30000,input.signal) as Record<string,unknown>;
            current();result.progress=progress;result.fingerprint=progress.fingerprint as string;
            if(Number(progress.failed)||Number(progress.unknown)) {
                result.status='unavailable';result.reason=String(progress.lastError??'世界书索引失败或结果未知，请显式重试');
            }else if(Number(progress.covered)!==input.sources.length)result.status='pending';
            else {
                if(input.sources.length&&input.query.trim())result.hits=await request({action:'worldbook-query',workspace:ws,
                    worldbookSources:input.sources,query:input.query,callId:input.operationId,sessionId:session.id,
                    limit:cfg.worldbook.topK,threshold:cfg.worldbook.threshold},35000,input.signal) as WorldbookVectorResultV1['hits'];
                result.status='ready';
            }
            current();
        }catch(error) {
            current();
            if((error as Error).name==='AbortError')throw error;
            result.status='unavailable';result.reason=String((error as Error).message);
        }
        worldbookResults.set(ws,result);
        return result;
    }
    async function worldbookIndex(session:Session,action:'retry'|'clear'|'status',signal?:AbortSignal) {
        const ws=worldbookWorkspace();
        let progress:Record<string,unknown>;
        switch(action) {
            case 'clear':
                await request({action:'worldbook-clear',workspace:ws},30000,signal);configured.delete(ws);
                worldbookResults.delete(ws);return {cleared:true};
            case 'retry':
                await configureWorldbookWorkspace(session,signal);
                progress=await request({action:'worldbook-retry',workspace:ws},30000,signal) as Record<string,unknown>;
                break;
            case 'status':
                if(!worker||!configured.has(ws))return worldbookView(settings());
                progress=await request({action:'worldbook-status',workspace:ws},10000,signal) as Record<string,unknown>;
                break;
            default:throw Error('世界书向量索引操作无效');
        }
        const cfg=settings(),prior=worldbookResults.get(ws);
        worldbookResults.set(ws,{schemaVersion:1,settings:cfg.worldbook,settingsRevision:cfg.worldbookRevision,
            providerId:cfg.activeProviderId,fingerprint:(progress.fingerprint as string|undefined)??null,
            querySha256:prior?.querySha256??hash(''),hits:[],progress,
            status:Number(progress.failed)||Number(progress.unknown)?'unavailable'
                :Number(progress.pending)||Number(progress.running)||Number(progress.covered)!==Number(progress.sources)?'pending'
                :prior?.status==='unavailable'&&action==='status'?'unavailable':'ready',
            ...prior?.reason&&action==='status'?{reason:prior.reason}:{}});
        return worldbookView(cfg);
    }
    function purgeArchivedConversation(sessionIds:readonly string[],bookIds:readonly string[],story?:ArchivedStory):Promise<void> {
        const storySpace=story && storyWorkspace(hash(resolve(story.cwd)),story.rootSessionId);
        for(const id of sessionIds) {
            archivedSessions.add(id);
            clearTimeout(delayed.get(id));
            delayed.delete(id);
        }
        for(const id of bookIds)retiredBooks.add(id);
        for(const [id,item] of confirmations)
            if(archivedSessions.has(item.sessionId))confirmations.delete(id);
        if(storySpace) {
            archivedStorySpaces.add(storySpace);
            configured.delete(storySpace);
            workspaceKinds.delete(storySpace);
            localRebuilds.delete(storySpace);
        }
        worldbookResults.clear();
        const run=mutation.catch(()=>{}).then(async()=>{
            if(worker || existsSync(join(home,'vectors.sqlite')))
                await request({action:'purge-archive',archive:{sessionIds,bookIds,storyWorkspace:storySpace}},180000);
            await purgeRetrievalSettings(deps.table,sessionIds);
        });
        mutation=run;
        return run;
    }
    function dispose() {
        disposed = true;
        clearTimeout(restoreTimer);
        for (const timer of delayed.values())
            clearTimeout(timer);
        worker?.disconnect();
    }
    // Resume only already-enabled workspaces. Listing/replay is read-only and never wakes story agents.
    const restoreTimer = setTimeout(() => {
        void restoreEnabled().catch(() => {
        });
    }, 1000);
    restoreTimer.unref();
    return {
        view,
        adaptationModels,
        adaptationCurrent,
        diagnose,
        mutate,
        search,
        read,
        changed,
        sync,
        backfill,
        dispose,
        adaptation,
        worldbook,
        worldbookConfiguration,
        worldbookIndex,
        purgeArchivedConversation,
        created,
        rebuildConfirmation,
        pendingRebuilds,
        resolveRebuild
    };
}
