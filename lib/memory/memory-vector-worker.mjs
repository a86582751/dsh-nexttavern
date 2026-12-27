// Generated from runtime/alpha3/src/memory/memory-vector-worker.mts; edit the TypeScript source.
// Standalone process: SQLite, HTTP and vector scans never block the story event loop.
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { mkdirSync, statSync, existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { LOCAL_MODELS, localTokenBudget } from './memory-local-catalog.js';
import { localRuntime } from './memory-local-runtime.js';
import { onlineEmbedding, onlineEmbeddingProfile, validateVectors } from './memory-embedding-api.js';
const home = resolve(process.argv[2]);
mkdirSync(home, { recursive: true, mode: 0o700 });
const db = new DatabaseSync(join(home, 'vectors.sqlite'));
db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA secure_delete=ON;
CREATE TABLE IF NOT EXISTS metadata(version INTEGER NOT NULL);
INSERT INTO metadata SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM metadata);
CREATE TABLE IF NOT EXISTS vectors(space TEXT,key TEXT,data BLOB,PRIMARY KEY(space,key));
CREATE TABLE IF NOT EXISTS sources(workspace TEXT,session TEXT,id TEXT,rowid TEXT,seq INTEGER,key TEXT,offset INTEGER,PRIMARY KEY(workspace,session,id));
CREATE TABLE IF NOT EXISTS jobs(workspace TEXT,space TEXT,key TEXT,owner TEXT,text TEXT,status TEXT,error TEXT,PRIMARY KEY(workspace,space,key));
CREATE TABLE IF NOT EXISTS calls(id TEXT PRIMARY KEY,data TEXT);
UPDATE jobs SET status='unknown',error='进程中断，结果未知；可手动重试' WHERE status='running';`);
if (db.prepare('SELECT version FROM metadata').get().version !== 1)
    throw Error('Unsupported vector schema');
// Additive, independently-versioned registry: older runtimes can still open the core v1 tables on rollback.
db.exec(`BEGIN; CREATE TABLE IF NOT EXISTS space_metadata(version INTEGER NOT NULL); INSERT INTO space_metadata SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM space_metadata); CREATE TABLE IF NOT EXISTS spaces(space TEXT PRIMARY KEY,workspace TEXT NOT NULL,family TEXT NOT NULL,recipe TEXT NOT NULL); COMMIT;`);
if (db.prepare('SELECT version FROM space_metadata').get().version !== 1)
    throw Error('Unsupported embedding fingerprint schema');
db.exec('CREATE TABLE IF NOT EXISTS conversation_scope(workspace TEXT PRIMARY KEY,version INTEGER NOT NULL,legacyBlocked INTEGER NOT NULL)');
if (db.prepare('SELECT 1 FROM conversation_scope WHERE version<>1 LIMIT 1').get())
    throw Error('Unsupported conversation index scope');
// Only offsets are persisted; authoritative text stays in the caller's selected source projection.
db.exec('CREATE TABLE IF NOT EXISTS local_chunk_plans(workspace TEXT,space TEXT,session TEXT,rowid TEXT,version INTEGER,sourceHash TEXT,ranges TEXT,error TEXT,PRIMARY KEY(workspace,space,session,rowid))');
if (db.prepare('SELECT 1 FROM local_chunk_plans WHERE version<>1 LIMIT 1').get())
    throw Error('Unsupported local chunk plan schema');
db.exec('CREATE INDEX IF NOT EXISTS local_chunk_plan_content ON local_chunk_plans(workspace,space,sourceHash) WHERE error IS NULL');
// Sync replaces a single row and the dispatcher polls queued jobs, even
// when thousands of other rows in the same conversation are already done.
db.exec(`CREATE INDEX IF NOT EXISTS source_row ON sources(workspace,session,rowid);
  CREATE INDEX IF NOT EXISTS source_key ON sources(workspace,key);
  CREATE INDEX IF NOT EXISTS jobs_by_status ON jobs(workspace,space,status)`);
const localRanges = db.prepare(`SELECT ranges FROM local_chunk_plans
  WHERE workspace=? AND space=? AND sourceHash=? AND error IS NULL LIMIT 1`);
const failedSplit = db.prepare(`SELECT 1 FROM local_chunk_plans
  WHERE workspace=? AND space=? AND session=? AND rowid=? AND sourceHash=? AND error IS NOT NULL`);
const hash = (value) => createHash('sha256').update(value).digest('hex');
const archivedSessions = new Set(), retiredBooks = new Set(), archivedStorySpaces = new Set();
const spaces = new Map();
let sourceCheckSerial = 0;
const sourceChecks = new Map();
function sourceActive(owner, book) {
    const id = ++sourceCheckSerial;
    return new Promise(resolve => {
        const timer = setTimeout(() => { sourceChecks.delete(id); resolve(false); }, 2000);
        sourceChecks.set(id, allowed => { clearTimeout(timer); sourceChecks.delete(id); resolve(allowed); });
        process.send?.({ sourceCheck: { id, owner, ...book ? { book } : {} } });
    });
}
const queryCache = new Map();
const requests = new Map();
const pendingQueries = new Map();
const legacySpaceOf = (p, workspace) => hash(JSON.stringify([1, workspace, p.kind, p.protocol, p.baseUrl, p.model, p.dimensions, 'catalog-v1', 'story-v1', 'chunk480-overlap80']));
const familyOf = (p) => hash(JSON.stringify([p.kind, p.protocol, p.baseUrl, p.model]));
function chunking(p) {
    const requested = p?.chunkChars ?? 480;
    if (!Number.isSafeInteger(requested) || requested < 128 || requested > 2048)
        throw Error('索引块大小无效');
    const chars = requested, overlap = Math.floor(chars / 6);
    return { chars, overlap, stride: chars - overlap, requested };
}
let runtimeVersion;
const localVersion = () => runtimeVersion ??= localRuntime(home).identity.version;
const embeddingOf = (p) => {
    const m = p.kind === 'local' ? LOCAL_MODELS.find(m => m.id === p.model) : undefined;
    const chunks = chunking(p);
    const online = onlineEmbeddingProfile(p);
    return { schemaVersion: 1, embedding_model: m?.repo ?? p.model, embedding_revision: m?.revision ?? (p.embeddingRevision || 'provider-managed'), dimensions: p.dimensions, task: 'document',
        pooling: m?.pooling.replaceAll('_', '-') ?? 'provider-defined', documentPrefix: m?.documentPrefix ?? online?.documentPrefix ?? '',
        query: { task: 'query', prefix: m?.queryPrefix ?? online?.queryPrefix ?? '' }, dtype: m?.dtype ?? (m ? 'q8' : 'provider-defined'), runtime: m ? `${m.runtime ?? 'transformers'}:${localVersion()}` : 'online', modelFile: m?.onnxFile, cpuQuantization: m?.x64QuantPrecision ? 'u8u8-safe' : undefined,
        inputProfile: p.inputProfile ?? online?.version, normalization: online?.normalization,
        preprocessing: p.inputProfile === 'worldbook-entry-v1'
            ? { version: 'worldbook-entry-v1', maxTokens: m ? localTokenBudget(p.model, p.localMaxTokens) : null, truncation: false }
            : { version: 'story-v1', chunkChars: chunks.chars, overlapChars: chunks.overlap, maxTokens: m ? localTokenBudget(p.model, p.localMaxTokens) : null, ...(m ? { segmentation: 'tokenizer-scalar-v1', modelMaxTokens: m.maxInputTokens, addSpecialTokens: true, truncation: false } : {}) } };
};
function sourceRanges(p, workspace, source, sourceHash, space) {
    if (p.kind === 'online') {
        const chunks = chunking(p), result = [];
        for (let offset = 0; offset < source.text.length; offset += chunks.stride)
            result.push({ offset, end: Math.min(source.text.length, offset + chunks.chars) });
        return result;
    }
    // Offsets depend only on the exact text and embedding recipe. Candidates
    // remain the caller's selected rows, even when a sibling calculated the plan.
    const saved = localRanges.get(workspace, space ?? spaceOf(p, workspace), sourceHash ?? hash(source.text));
    if (!saved)
        return null;
    let ranges;
    const invalid = (message) => Object.assign(Error(message), { code: 'EMBEDDING_INDEX_INVALID' });
    try {
        ranges = JSON.parse(saved.ranges);
    }
    catch {
        throw invalid('本地来源区间计划格式损坏');
    }
    if (!Array.isArray(ranges))
        throw invalid('本地来源区间计划无效');
    let covered = 0;
    for (const range of ranges) {
        if (!range || !Number.isSafeInteger(range.offset) || !Number.isSafeInteger(range.end) || range.offset < 0 || range.offset > covered || range.end <= range.offset || range.end > source.text.length)
            throw invalid('本地来源区间计划无效');
        covered = Math.max(covered, range.end);
    }
    if (covered !== source.text.length)
        throw invalid('本地来源区间计划不完整');
    return ranges;
}
const recipeOf = (p) => JSON.stringify(embeddingOf(p));
const spaceOf = (p, workspace) => hash(JSON.stringify([2, workspace, p.kind, p.protocol, p.baseUrl, recipeOf(p)]));
function registerSpace(p, workspace) {
    const family = familyOf(p), legacy = legacySpaceOf(p, workspace), space = spaceOf(p, workspace);
    if (db.prepare('SELECT 1 FROM vectors WHERE space=? LIMIT 1').get(legacy) || db.prepare('SELECT 1 FROM jobs WHERE workspace=? AND space=? LIMIT 1').get(workspace, legacy))
        db.prepare('INSERT OR IGNORE INTO spaces VALUES(?,?,?,?)').run(legacy, workspace, family, 'legacy-catalog-v1');
    db.prepare('INSERT OR IGNORE INTO spaces VALUES(?,?,?,?)').run(space, workspace, family, recipeOf(p));
    return space;
}
const indexEpochs = new Map();
function archiveCurrent(message) {
    return !(message.sessionId && archivedSessions.has(message.sessionId))
        && !(message.guardOwner && archivedSessions.has(message.guardOwner))
        && !(message.workspace && archivedStorySpaces.has(message.workspace))
        && !(archivedSessions.size && message.sources?.some(source => archivedSessions.has(source.sessionId)))
        && !(retiredBooks.size && message.worldbookSources?.some(source => retiredBooks.has(source.bookId)));
}
function assertArchiveCurrent(message) {
    if (!archiveCurrent(message))
        throw new DOMException('检索来源已永久删除', 'AbortError');
}
function purgeArchive({ sessionIds, bookIds, storyWorkspace }) {
    for (const id of sessionIds)
        archivedSessions.add(id);
    for (const id of bookIds)
        retiredBooks.add(id);
    if (storyWorkspace) {
        archivedStorySpaces.add(storyWorkspace);
        indexEpochs.set(storyWorkspace, (indexEpochs.get(storyWorkspace) ?? 0) + 1);
        spaces.delete(storyWorkspace);
        releaseUnusedLocal();
    }
    for (const config of spaces.values())
        for (const id of bookIds)
            config.worldbookBooks?.delete(id);
    const sessions = JSON.stringify(sessionIds), books = JSON.stringify(bookIds), story = storyWorkspace ?? null;
    const storySpaces = new Set(db.prepare('SELECT space FROM spaces WHERE workspace=?').all(story).map(row => row.space));
    // The shared worldbook workspace stores exact book IDs in sources.session.
    // Its jobs.owner is only the billing session, including jobs for library books.
    const ownedSource = `workspace=? OR (
    CASE WHEN workspace IN (SELECT workspace FROM archive_worldbook)
      THEN session IN (SELECT value FROM json_each(?))
      ELSE session IN (SELECT value FROM json_each(?)) END)`;
    db.exec('BEGIN IMMEDIATE');
    try {
        db.exec(`
      CREATE TEMP TABLE archive_worldbook AS SELECT DISTINCT workspace FROM spaces
        WHERE CASE WHEN json_valid(recipe) THEN json_extract(recipe,'$.preprocessing.version')='worldbook-entry-v1' END;
      CREATE TEMP TABLE archive_keys(workspace TEXT,key TEXT,PRIMARY KEY(workspace,key)) WITHOUT ROWID;
    `);
        db.prepare(`INSERT OR IGNORE INTO archive_keys SELECT workspace,key FROM sources WHERE ${ownedSource}`).run(story, books, sessions);
        db.prepare(`INSERT OR IGNORE INTO archive_keys SELECT workspace,key FROM jobs
      WHERE owner IN (SELECT value FROM json_each(?)) AND workspace NOT IN (SELECT workspace FROM archive_worldbook)`).run(sessions);
        db.prepare(`DELETE FROM sources WHERE ${ownedSource}`).run(story, books, sessions);
        db.prepare(`DELETE FROM local_chunk_plans WHERE workspace=? OR session IN (SELECT value FROM json_each(?))`).run(story, sessions);
        // A content key remains reusable while another source in its workspace owns it.
        db.exec(`DELETE FROM archive_keys WHERE EXISTS (
      SELECT 1 FROM sources WHERE sources.workspace=archive_keys.workspace AND sources.key=archive_keys.key)`);
        db.prepare(`DELETE FROM vectors WHERE (space,key) IN (
      SELECT spaces.space,archive_keys.key FROM archive_keys JOIN spaces USING(workspace)
      UNION
      SELECT jobs.space,jobs.key FROM archive_keys JOIN jobs USING(workspace,key)
      UNION
      SELECT spaces.space,'query:'||calls.id FROM calls JOIN spaces
        ON spaces.workspace=json_extract(calls.data,'$.workspaceId')
        WHERE spaces.workspace IN (SELECT workspace FROM archive_worldbook)
          AND json_extract(calls.data,'$.purpose')='query'
          AND json_extract(calls.data,'$.ownerSessionId') IN (SELECT value FROM json_each(?))
    ) OR space IN (SELECT space FROM spaces WHERE workspace=? UNION SELECT space FROM jobs WHERE workspace=?)`).run(sessions, story, story);
        db.prepare(`DELETE FROM jobs WHERE workspace=? OR (workspace,key) IN (SELECT workspace,key FROM archive_keys)`).run(story);
        db.prepare(`UPDATE jobs SET owner=NULL WHERE owner IN (SELECT value FROM json_each(?))`).run(sessions);
        db.prepare('DELETE FROM spaces WHERE workspace=?').run(story);
        db.prepare('DELETE FROM conversation_scope WHERE workspace=?').run(story);
        db.exec('DROP TABLE archive_worldbook; DROP TABLE archive_keys; COMMIT');
    }
    catch (error) {
        db.exec('ROLLBACK');
        throw error;
    }
    for (const [key, entry] of queryCache)
        if ((entry.sessionId && archivedSessions.has(entry.sessionId)) ||
            storySpaces.has(key.slice(0, key.indexOf(':'))))
            queryCache.delete(key);
    // Earlier workers could leave removed job text in freed pages. Secure-delete
    // covers subsequent writes, and checkpoint truncation removes pre-delete WAL frames.
    if (db.prepare('PRAGMA user_version').get().user_version === 0)
        db.exec('VACUUM; PRAGMA user_version=1');
    if (db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get().busy)
        throw Error('向量数据库仍有读取者，无法完成永久删除');
    return true;
}
function staleIndex(p, workspace) {
    const fingerprint = spaceOf(p, workspace);
    if (db.prepare('SELECT 1 FROM vectors WHERE space=? LIMIT 1').get(fingerprint))
        return false;
    return !!db.prepare('SELECT 1 FROM vectors WHERE space IN (SELECT space FROM spaces WHERE workspace=? UNION SELECT space FROM jobs WHERE workspace=?) LIMIT 1').get(workspace, workspace);
}
function indexIdentity(p, workspace) {
    const fingerprint = spaceOf(p, workspace), vectors = db.prepare('SELECT COUNT(*) AS n FROM vectors WHERE space=?').get(fingerprint).n;
    const known = db.prepare('SELECT space FROM spaces WHERE workspace=? UNION SELECT DISTINCT space FROM jobs WHERE workspace=?').all(workspace, workspace);
    let staleVectors = 0;
    for (const { space } of known)
        if (space !== fingerprint)
            staleVectors += db.prepare('SELECT COUNT(*) AS n FROM vectors WHERE space=?').get(space).n;
    return { fingerprint, vectors, embedding: embeddingOf(p), stale: vectors === 0 && staleVectors > 0, staleVectors };
}
/** Reuse only content authorized by the current conversation; preserve legacy shared caches for other conversations. */
function importLegacy(message) {
    const workspace = message.workspace, legacy = message.legacyWorkspace, p = message.provider ?? spaces.get(workspace)?.provider;
    const sources = message.storyRows ?? message.sources;
    if (!legacy || legacy === workspace || !p || !sources?.length || db.prepare('SELECT 1 FROM conversation_scope WHERE workspace=? AND legacyBlocked=1').get(workspace))
        return;
    registerSpace(p, legacy);
    const old = db.prepare('SELECT space,family,recipe FROM spaces s WHERE workspace=? AND EXISTS(SELECT 1 FROM vectors v WHERE v.space=s.space)')
        .all(legacy);
    if (!old.length)
        return;
    const current = spaceOf(p, workspace), family = familyOf(p), find = db.prepare('SELECT data FROM vectors WHERE space=? AND key=?'), insert = db.prepare('INSERT OR IGNORE INTO vectors VALUES(?,?,?)');
    db.exec('BEGIN');
    try {
        for (const source of sources)
            if ('text' in source)
                for (let offset = 0; offset < source.text.length; offset += 400) {
                    const key = hash(`${source.role}\n${source.text.slice(offset, offset + 480)}`);
                    if (find.get(current, key))
                        continue;
                    for (const row of old) {
                        const stored = find.get(row.space, key);
                        if (!stored)
                            continue;
                        const target = row.family === family && row.recipe !== 'legacy-catalog-v1' ? hash(JSON.stringify([2, workspace, p.kind, p.protocol, p.baseUrl, row.recipe])) : hash(`legacy-scope:${workspace}:${row.space}`);
                        db.prepare('INSERT OR IGNORE INTO spaces VALUES(?,?,?,?)').run(target, workspace, row.family, row.recipe);
                        insert.run(target, key, stored.data);
                    }
                }
        db.prepare('INSERT OR IGNORE INTO conversation_scope VALUES(?,1,0)').run(workspace);
        db.exec('COMMIT');
    }
    catch (error) {
        db.exec('ROLLBACK');
        throw error;
    }
}
/** Exact-recipe migration of authorized immutable source text. Never reuse a
 * legacy geometry by guessing offsets, nor copy running/failed jobs. */
function importOriginal(message) {
    const workspace = message.workspace, legacy = message.legacyWorkspace, p = message.provider;
    if (!message.sharedOriginal || !p || !legacy || legacy === workspace || db.prepare('SELECT 1 FROM conversation_scope WHERE workspace=? AND legacyBlocked=1').get(workspace))
        return;
    const old = spaceOf(p, legacy), target = registerSpace(p, workspace);
    const metadata = db.prepare('SELECT recipe FROM spaces WHERE space=? AND workspace=?').get(old, legacy);
    if (metadata?.recipe !== recipeOf(p))
        return;
    db.exec('BEGIN');
    try {
        for (const source of message.sources ?? []) {
            if (source.role !== 'adaptation-source' || source.hash !== hash(source.text))
                throw Error('原著迁移来源校验失败');
            let ranges = null;
            if (p.kind === 'local') {
                const plan = db.prepare('SELECT ranges FROM local_chunk_plans WHERE workspace=? AND space=? AND rowid=? AND sourceHash=? AND error IS NULL').get(legacy, old, source.id, hash(source.text));
                if (plan) {
                    // sourceRanges performs the same persisted-range validation as query.
                    db.prepare('INSERT OR IGNORE INTO local_chunk_plans VALUES(?,?,?,?,1,?,?,NULL)').run(workspace, target, source.sessionId, source.id, hash(source.text), plan.ranges);
                    ranges = sourceRanges(p, workspace, source);
                }
            }
            else
                ranges = sourceRanges(p, workspace, source);
            for (const { offset, end } of ranges ?? []) {
                const key = hash(`${source.role}\n${source.text.slice(offset, end)}`), saved = db.prepare('SELECT data FROM vectors WHERE space=? AND key=?').get(old, key);
                if (saved)
                    db.prepare('INSERT OR IGNORE INTO vectors VALUES(?,?,?)').run(target, key, saved.data);
            }
        }
        db.exec('COMMIT');
    }
    catch (error) {
        db.exec('ROLLBACK');
        throw error;
    }
}
let local = null, localModel = '', localSeq = 0;
let localOperations = Promise.resolve(null), localExitReason = '';
function withLocalModel(work) {
    const run = localOperations.catch(() => { }).then(work);
    localOperations = run;
    return run;
}
function releaseUnusedLocal() {
    if (!local)
        return;
    void withLocalModel(async () => { if (![...spaces.values()].some(config => config.provider.kind === 'local'))
        await unloadLocal(); }).catch(() => { });
}
async function unloadLocal() {
    const child = local;
    if (!child)
        return;
    try {
        await localRequest('unload');
    }
    finally {
        // ONNX/V8 may retain RSS after dispose; a fresh encoder makes the next ceiling reliable.
        if (local === child)
            await new Promise(resolve => {
                const timer = setTimeout(() => child.kill('SIGKILL'), 2000);
                child.once('exit', () => { clearTimeout(timer); resolve(); });
                if (child.connected)
                    child.disconnect();
                else
                    child.kill();
            });
    }
}
const localPending = new Map();
let catalog = [];
const monitor = setInterval(() => {
    if (!local?.pid || !localModel)
        return;
    const item = LOCAL_MODELS.find(m => m.id === localModel);
    if (!item)
        return;
    if (process.platform === 'linux')
        try {
            const status = readFileSync(`/proc/${local.pid}/status`, 'utf8'), rss = Number(status.match(/^VmRSS:\s+(\d+)/m)?.[1] ?? 0) * 1024;
            const ceiling = (item.id === 'bge-small-zh' ? 768 : Math.ceil(item.estimatedMiB * 1.5)) * 1024 ** 2;
            if (rss > ceiling) {
                localExitReason = `本地模型超过内存保护上限（${Math.round(ceiling / 1024 ** 2)} MiB）`;
                local.kill('SIGKILL');
            }
        }
        catch { }
}, 250);
monitor.unref();
const localStateFile = join(home, 'local-state.json');
function localRequest(action, params = {}, timeout = 60000) {
    if (!local) {
        localExitReason = '';
        local = fork(fileURLToPath(new URL('./memory-local-worker.mjs', import.meta.url)), [home, 'encoder', localVersion()], { stdio: ['ignore', 'ignore', 'ignore', 'ipc'], execArgv: ['--max-old-space-size=512'], env: { ...process.env, OMP_NUM_THREADS: '2', TOKENIZERS_PARALLELISM: 'false' } });
        local.on('message', (raw) => {
            const msg = raw;
            if (msg.catalog)
                catalog = msg.catalog;
            if (!msg.id)
                return;
            const p = localPending.get(msg.id);
            if (!p)
                return;
            clearTimeout(p.timer);
            localPending.delete(msg.id);
            msg.error ? p.reject(Error(msg.error)) : p.resolve(msg.result);
        });
        local.on('exit', () => { local = null; localModel = ''; for (const p of localPending.values()) {
            clearTimeout(p.timer);
            p.reject(Error(localExitReason || '本地模型进程已退出'));
        } localPending.clear(); });
    }
    const id = ++localSeq;
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => { localPending.delete(id); reject(Error('本地模型操作超时')); }, timeout);
        localPending.set(id, { resolve, reject, timer });
        local.send({ id, action, ...params });
    });
}
// Downloads have their own small process so replacing an encoder cannot pause a transfer.
let downloader = null, downloadSeq = 0;
const downloadPending = new Map();
function catalogRequest(action, modelId) {
    if (!downloader) {
        downloader = fork(fileURLToPath(new URL('./memory-local-worker.mjs', import.meta.url)), [home, 'catalog', localVersion()], { stdio: ['ignore', 'ignore', 'ignore', 'ipc'], execArgv: ['--max-old-space-size=128'] });
        downloader.on('message', (raw) => {
            const msg = raw;
            if (msg.catalog)
                catalog = msg.catalog;
            const pending = msg.id ? downloadPending.get(msg.id) : undefined;
            if (!pending)
                return;
            clearTimeout(pending.timer);
            downloadPending.delete(msg.id);
            msg.error ? pending.reject(Error(msg.error)) : pending.resolve(msg.result);
        });
        downloader.on('exit', () => { downloader = null; for (const pending of downloadPending.values()) {
            clearTimeout(pending.timer);
            pending.reject(Error('模型下载进程已退出，可恢复下载'));
        } downloadPending.clear(); });
    }
    const id = ++downloadSeq;
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => { downloadPending.delete(id); reject(Error('模型管理操作超时')); }, 60000);
        downloadPending.set(id, { resolve, reject, timer });
        downloader.send({ id, action, modelId });
    });
}
const record = (call) => {
    db.prepare('INSERT OR REPLACE INTO calls VALUES(?,?)').run(call.id, JSON.stringify(call));
    process.send?.({ call });
};
async function encode(p, input, purpose, workspace, session, timeout, options = {}) {
    options.signal?.throwIfAborted();
    if (p.kind === 'online') {
        const texts = typeof input === 'function' ? input() : input;
        return texts.length ? onlineEmbedding(p, texts, purpose, workspace, session, record, timeout, options) : [];
    }
    return withLocalModel(async () => {
        // Keep the old model's RSS ceiling until its inference and disposal finish.
        // Test/query/index requests share this lane, so another request cannot lower it mid-call.
        options.signal?.throwIfAborted();
        if (localModel !== p.model)
            await unloadLocal();
        localModel = p.model;
        options.signal?.throwIfAborted();
        const texts = typeof input === 'function' ? input() : input;
        if (!texts.length)
            return [];
        const result = validateVectors(await localRequest('encode', {
            modelId: p.model, texts, purpose, localMaxTokens: localTokenBudget(p.model, p.localMaxTokens)
        }, timeout), texts.length, p.dimensions);
        options.signal?.throwIfAborted();
        return result;
    });
}
// Eligibility is rebuilt by the current conversation's own branch scans.
// A persisted queued row alone may still describe prose edited while paused.
const queued = "SELECT key,text,owner FROM jobs WHERE workspace=? AND space=? AND status='queued'";
const nextJobs = db.prepare(queued + ' LIMIT ?');
const nextStoryJobs = db.prepare(queued + ` AND EXISTS (
  SELECT 1 FROM sources s WHERE s.workspace=jobs.workspace AND s.key=jobs.key
    AND s.session IN (SELECT value FROM json_each(?))
) LIMIT ?`);
const claimJob = db.prepare("UPDATE jobs SET status='running' WHERE workspace=? AND space=? AND key=? AND status='queued'");
const orphanedJob = `DELETE FROM jobs WHERE workspace=? AND space=? AND key=?
  AND NOT EXISTS (SELECT 1 FROM sources WHERE workspace=jobs.workspace AND key=jobs.key)`;
const discardPending = db.prepare(orphanedJob + " AND status IN ('queued','failed','unknown')");
const discardFinished = db.prepare(orphanedJob + " AND status='running'");
function withdrawStory(story, session) {
    story.revision++;
    story.synced.delete(session);
}
function resumeStory(story, session) {
    story.synced.add(session);
    story.idle = false;
}
let holds = new Set();
const held = (workspace, provider) => holds.size > 0 && (holds.has('*') || holds.has(workspace) || holds.has(provider.id));
let pumping = false;
async function pump() {
    if (pumping)
        return;
    pumping = true;
    try {
        for (const [workspace, config] of spaces) {
            const story = config.story, revision = story?.revision;
            if (!config.enabled || (story && (story.idle || !story.synced.size || held(workspace, config.provider))))
                continue;
            const space = spaceOf(config.provider, workspace);
            const epoch = indexEpochs.get(workspace) ?? 0;
            const largeLocal = config.provider.kind === 'local' && ((LOCAL_MODELS.find(m => m.id === config.provider.model)?.estimatedMiB ?? 0) >= 800
                || localTokenBudget(config.provider.model, config.provider.localMaxTokens) > 512);
            const limit = largeLocal ? 1 : 4;
            const rows = (story ? nextStoryJobs.all(workspace, space, JSON.stringify([...story.synced]), limit)
                : nextJobs.all(workspace, space, limit));
            if (!rows.length) {
                // Paused or unopened siblings can have a long queue of their own.
                // Revisit it on a source sync or requeue, not every polling tick.
                if (story)
                    story.idle = true;
                continue;
            }
            if (!config.sharedOriginal && staleIndex(config.provider, workspace))
                continue;
            let batch = rows.filter(r => r.owner === rows[0].owner);
            if (config.provider.inputProfile === 'worldbook-entry-v1') {
                const allowed = await authorizedWorldbookKeys(workspace, batch.map(row => row.key));
                for (const row of batch)
                    if (!allowed.has(row.key))
                        db.prepare("UPDATE jobs SET status='failed',error='世界书来源已删除或变化' WHERE workspace=? AND space=? AND key=?")
                            .run(workspace, space, row.key);
                batch = batch.filter(row => allowed.has(row.key));
                if (!batch.length)
                    continue;
            }
            if (config.guardOwner && !(await sourceActive(config.guardOwner))) {
                config.enabled = false;
                continue;
            }
            if (spaces.get(workspace) !== config || !config.enabled)
                continue;
            if (statSync(join(home, 'vectors.sqlite')).size > 2 * 1024 ** 3) {
                config.enabled = false;
                continue;
            }
            // An encoder waiting in the local lane has not sent its input yet.
            // Claim at dispatch, after any withdrawal or model change in the wait.
            const claim = () => {
                if (spaces.get(workspace) !== config || !config.enabled || (story && (story.revision !== revision || held(workspace, config.provider))))
                    batch = [];
                else
                    batch = batch.filter(row => claimJob.run(workspace, space, row.key).changes !== 0);
                return batch.map(row => row.text);
            };
            try {
                const vectors = await encode(config.provider, claim, 'index', workspace, batch[0].owner, largeLocal ? 60000 : 30000)
                    .finally(() => {
                    // An in-flight job remains reusable if the edit was undone or a
                    // sibling owns the same key. Never install a late orphaned result.
                    if (story && story.revision !== revision) {
                        for (const row of batch)
                            discardFinished.run(workspace, space, row.key);
                    }
                });
                if (!batch.length)
                    continue;
                if (config.guardOwner && !(await sourceActive(config.guardOwner)))
                    config.enabled = false;
                if ((indexEpochs.get(workspace) ?? 0) !== epoch)
                    continue;
                // Branch selection does not cancel encoding; provider/index generation does.
                const current = spaces.get(workspace);
                if (!current?.enabled || (story ? current !== config : current.generation !== config.generation)) {
                    // A late online response is billable even when the pause or model
                    // change revoked publication. Resume must not purchase it again.
                    const paid = story && config.provider.kind === 'online';
                    const release = db.prepare("UPDATE jobs SET status=?,error=? WHERE workspace=? AND space=? AND key=? AND status='running'");
                    for (const row of batch)
                        release.run(paid ? 'failed' : 'queued', paid ? '旧结果在暂停或更换模型后到达，可能已计费。需要时请手动补齐历史。' : null, workspace, space, row.key);
                    if (!paid && current?.story)
                        current.story.idle = false;
                    continue;
                }
                db.exec('BEGIN');
                try {
                    batch.forEach((row, i) => {
                        // A permanent archive can remove the job while inference is in flight.
                        const clear = db.prepare("UPDATE jobs SET status='done',error=NULL,text='' WHERE workspace=? AND space=? AND key=? AND status='running'");
                        if (clear.run(workspace, space, row.key).changes === 0)
                            return;
                        const vector = Float32Array.from(vectors[i]);
                        db.prepare('INSERT OR IGNORE INTO vectors VALUES(?,?,?)').run(space, row.key, Buffer.from(vector.buffer));
                    });
                    db.exec('COMMIT');
                }
                catch (error) {
                    db.exec('ROLLBACK');
                    throw error;
                }
            }
            catch (error) {
                if ((indexEpochs.get(workspace) ?? 0) !== epoch)
                    continue;
                const message = String(error.message).slice(0, 160);
                for (const row of batch)
                    db.prepare("UPDATE jobs SET status=?,error=? WHERE workspace=? AND space=? AND key=? AND status='running'").run(/超时|fetch|aborted|timeout/i.test(message) ? 'unknown' : 'failed', message, workspace, space, row.key);
            }
        }
    }
    finally {
        pumping = false;
    }
}
const timer = setInterval(() => { void pump(); }, 250);
timer.unref();
async function sync(message, signal, requestId) {
    const { workspace = '', sources = [], sessionId: billingSession, replaceStoryRows } = message;
    const retry = message.action === 'retry', reportSourceFailure = message.includeProgress !== false;
    const config = spaces.get(workspace);
    if (!config)
        return;
    const chunks = chunking(config.provider);
    if (!config.sharedOriginal && staleIndex(config.provider, workspace))
        return;
    const space = spaceOf(config.provider, workspace);
    const epoch = indexEpochs.get(workspace) ?? 0;
    const plans = new Map();
    if (config.story && billingSession)
        withdrawStory(config.story, billingSession);
    let firstFailure;
    let reportedAt = Date.now();
    const current = () => !signal?.aborted && spaces.get(workspace) === config && (indexEpochs.get(workspace) ?? 0) === epoch
        && !(billingSession && archivedSessions.has(billingSession));
    for (const source of sources) {
        const sourceHash = hash(source.text);
        try {
            let ranges = sourceRanges(config.provider, workspace, source, sourceHash, space);
            if (!ranges) {
                if (!retry && failedSplit.get(workspace, space, source.sessionId, source.id, sourceHash)) {
                    plans.set(source, { sourceHash, ranges: null });
                    continue;
                }
                ranges = await withLocalModel(async () => {
                    if (localModel !== config.provider.model)
                        await unloadLocal();
                    localModel = config.provider.model;
                    const result = await localRequest('split', {
                        modelId: config.provider.model, texts: [source.text], chunkChars: chunks.chars,
                        localMaxTokens: localTokenBudget(config.provider.model, config.provider.localMaxTokens)
                    });
                    return result[0];
                });
                // A large cold scan can exceed the parent's 30s request timeout.
                // Signal completed splits only. A stuck tokenizer still times out.
                const now = Date.now();
                if (now - reportedAt >= 5_000 && requestId !== undefined) {
                    process.send?.({ splitProgress: requestId });
                    reportedAt = now;
                }
            }
            plans.set(source, { sourceHash, ranges });
        }
        catch (error) {
            if (!current() || archivedSessions.has(source.sessionId) || config.provider.kind !== 'local')
                throw error;
            plans.set(source, { sourceHash, ranges: null, error: String(error.message).slice(0, 160) });
            firstFailure ??= error;
        }
        if (!current() || archivedSessions.has(source.sessionId))
            throw Error('索引配置或来源已变化，丢弃过期分段');
    }
    if (!plans.size && !replaceStoryRows) {
        // A markup edit can leave the identical projected rows in place.
        if (config.story && billingSession)
            resumeStory(config.story, billingSession);
        return;
    }
    if (archivedSessions.size && sources.some(source => archivedSessions.has(source.sessionId)))
        throw Error('索引来源已永久删除');
    // A row can move, or another branch can still own the same chunk.
    // Reconcile references for the whole batch before dropping unsent work.
    const replaced = new Set();
    const learned = message.learnChunks ? [] : undefined;
    const linked = db.prepare('SELECT id,seq,key FROM sources WHERE workspace=? AND session=? AND rowid=?');
    const remove = db.prepare('DELETE FROM sources WHERE workspace=? AND session=? AND id=?');
    const attach = db.prepare('INSERT OR REPLACE INTO sources VALUES(?,?,?,?,?,?,?)');
    const savePlan = config.provider.kind === 'local'
        ? db.prepare(`INSERT INTO local_chunk_plans VALUES(?,?,?,?,1,?,?,?)
      ON CONFLICT(workspace,space,session,rowid) DO UPDATE
      SET sourceHash=excluded.sourceHash,ranges=excluded.ranges,error=excluded.error
      WHERE sourceHash IS NOT excluded.sourceHash OR ranges IS NOT excluded.ranges OR error IS NOT excluded.error`) : undefined;
    const hasVector = db.prepare('SELECT 1 FROM vectors WHERE space=? AND key=?');
    const enqueue = db.prepare(`INSERT INTO jobs VALUES(?,?,?,?,?,'queued',NULL)
    ON CONFLICT(workspace,space,key) DO UPDATE SET status='queued', error=NULL, owner=excluded.owner, text=excluded.text
    WHERE ? AND status IN ('failed','unknown')`);
    db.exec('BEGIN');
    try {
        if (replaceStoryRows && billingSession) {
            const full = replaceStoryRows === 'all';
            const ids = JSON.stringify(full ? sources.map(source => source.id) : replaceStoryRows);
            const clause = `workspace=? AND session=? AND rowid ${full ? 'NOT IN' : 'IN'} (SELECT value FROM json_each(?))`;
            const dropped = db.prepare(`DELETE FROM sources WHERE ${clause} RETURNING key`).all(workspace, billingSession, ids);
            for (const old of dropped)
                replaced.add(old.key);
            db.prepare(`DELETE FROM local_chunk_plans WHERE space=? AND ${clause}`).run(space, workspace, billingSession, ids);
        }
        for (const [source, { sourceHash, ranges, error }] of plans) {
            // A cold reopen still needs the selected content and current recipe.
            // Read the row's links once and write only its actual additions/removals.
            const prior = new Map();
            for (const row of linked.all(workspace, source.sessionId, source.id)) {
                prior.set(row.id, row);
            }
            if (ranges || error !== undefined) {
                savePlan?.run(workspace, space, source.sessionId, source.id, sourceHash, ranges && JSON.stringify(ranges), error ?? null);
            }
            const addresses = learned && ranges ? [] : null;
            for (const { offset, end } of ranges ?? []) {
                const text = source.text.slice(offset, end);
                if (!text.trim())
                    continue;
                const key = hash(`${source.role}\n${text}`), id = hash(`${source.id}:${sourceHash}:${offset}`);
                addresses?.push([offset, key]);
                const saved = prior.get(id);
                prior.delete(id);
                if (saved?.key !== key || saved.seq !== source.seq) {
                    if (saved)
                        replaced.add(saved.key);
                    attach.run(workspace, source.sessionId, id, source.id, source.seq, key, offset);
                }
                if (!hasVector.get(space, key))
                    enqueue.run(workspace, space, key, billingSession ?? source.sessionId, text, retry ? 1 : 0);
            }
            learned?.push(addresses);
            // A failed split also revokes the previous text. Drop its unsent jobs
            // only after all surviving branches and moved chunks have been linked.
            for (const [id, old] of prior) {
                remove.run(workspace, source.sessionId, id);
                replaced.add(old.key);
            }
        }
        for (const key of replaced)
            discardPending.run(workspace, space, key);
        db.exec('COMMIT');
    }
    catch (error) {
        db.exec('ROLLBACK');
        throw error;
    }
    if (billingSession && config.story)
        resumeStory(config.story, billingSession);
    if (firstFailure && reportSourceFailure)
        throw firstFailure;
    return learned;
}
// Compute addresses once per immutable text and embedding recipe. Missing
// tokenizer ranges remain unresolved so a later indexing pass can supply them.
function readChunks(provider, workspace, space, source, learned) {
    if ('chunks' in source)
        return source.chunks;
    const ranges = sourceRanges(provider, workspace, source, undefined, space);
    const chunks = ranges && [];
    if (ranges)
        for (const { offset, end } of ranges) {
            const text = source.text.slice(offset, end);
            if (text.trim())
                chunks.push([offset, hash(`${source.role}\n${text}`)]);
        }
    learned?.push(chunks);
    return chunks;
}
function progress(workspace, sources = [], learned) {
    const config = spaces.get(workspace), space = config ? spaceOf(config.provider, workspace) : '';
    const counts = {};
    for (const row of db.prepare('SELECT status,COUNT(*) AS count FROM jobs WHERE workspace=? AND space=? GROUP BY status').all(workspace, space))
        counts[row.status] = row.count;
    const planFailures = db.prepare('SELECT error FROM local_chunk_plans WHERE workspace=? AND space=? AND error IS NOT NULL').all(workspace, space);
    counts.failed = (counts.failed ?? 0) + planFailures.length;
    let covered = 0;
    if (config && sources.length) {
        const hasVector = db.prepare('SELECT 1 FROM vectors WHERE space=? AND key=?');
        db.exec('BEGIN');
        try {
            for (const source of sources) {
                const chunks = readChunks(config.provider, workspace, space, source, learned);
                if (chunks?.length && chunks.every(([, key]) => hasVector.get(space, key)))
                    covered++;
            }
        }
        finally {
            db.exec('COMMIT');
        }
    }
    const identity = config ? indexIdentity(config.provider, workspace) : undefined;
    const error = (counts.failed || counts.unknown) && !planFailures.length
        ? db.prepare("SELECT error FROM jobs WHERE workspace=? AND space=? AND status IN ('failed','unknown') AND error IS NOT NULL LIMIT 1")
            .get(workspace, space) : undefined;
    return { ...identity, enabled: config?.enabled === true,
        vectors: identity?.vectors ?? 0, sources: sources.length, covered, pending: counts.queued ?? 0, running: counts.running ?? 0,
        failed: counts.failed ?? 0, unknown: counts.unknown ?? 0, bytes: statSync(join(home, 'vectors.sqlite')).size,
        lastError: planFailures[0]?.error ?? error?.error ?? null };
}
function worldbookProgress(workspace, candidates) {
    const config = spaces.get(workspace);
    if (!config)
        return { sources: 0, covered: 0, pending: 0, running: 0, failed: 0, unknown: 0 };
    const space = spaceOf(config.provider, workspace), counts = {};
    if (candidates) {
        const contents = new Map();
        for (const source of candidates)
            contents.set(source.contentSha256, (contents.get(source.contentSha256) ?? 0) + 1);
        let covered = 0, lastError;
        for (const [key, members] of contents) {
            if (db.prepare('SELECT 1 FROM vectors WHERE space=? AND key=?').get(space, key)) {
                covered += members;
                continue;
            }
            const job = db.prepare('SELECT status,error FROM jobs WHERE workspace=? AND space=? AND key=?')
                .get(workspace, space, key);
            const status = job?.status ?? 'queued';
            counts[status] = (counts[status] ?? 0) + 1;
            lastError ??= job?.error ?? undefined;
        }
        return { fingerprint: space, sources: candidates.length, covered, pending: counts.queued ?? 0, running: counts.running ?? 0,
            failed: counts.failed ?? 0, unknown: counts.unknown ?? 0, ...lastError ? { lastError } : {} };
    }
    for (const row of db.prepare('SELECT status,COUNT(*) AS n FROM jobs WHERE workspace=? AND space=? AND key IN (SELECT key FROM sources WHERE workspace=?) GROUP BY status')
        .all(workspace, space, workspace))
        counts[row.status] = row.n;
    const sources = db.prepare('SELECT COUNT(*) AS n FROM sources WHERE workspace=?').get(workspace).n, covered = db.prepare('SELECT COUNT(*) AS n FROM sources s JOIN vectors v ON s.key=v.key AND v.space=? WHERE s.workspace=?')
        .get(space, workspace).n, error = db.prepare('SELECT error FROM jobs WHERE workspace=? AND space=? AND error IS NOT NULL AND key IN (SELECT key FROM sources WHERE workspace=?) LIMIT 1')
        .get(workspace, space, workspace);
    return { fingerprint: space, sources, covered, pending: counts.queued ?? 0, running: counts.running ?? 0,
        failed: counts.failed ?? 0, unknown: counts.unknown ?? 0, ...error ? { lastError: error.error } : {} };
}
async function authorizedWorldbookKeys(workspace, keys) {
    const checks = new Map(), allowed = new Set();
    for (const key of keys) {
        const refs = db.prepare('SELECT session,id FROM sources WHERE workspace=? AND key=?').all(workspace, key);
        for (const ref of refs) {
            const bookVersion = JSON.parse(ref.id)[0], identity = JSON.stringify([ref.session, bookVersion]);
            let current = checks.get(identity);
            if (!current) {
                current = sourceActive('', { bookId: ref.session, bookVersion });
                checks.set(identity, current);
            }
            if (await current && !retiredBooks.has(ref.session)) {
                allowed.add(key);
                break;
            }
            spaces.get(workspace)?.worldbookBooks?.delete(ref.session);
        }
    }
    return allowed;
}
function vectorScore(data, query) {
    const invalid = () => Object.assign(Error('已保存向量的数据格式或维度无效，请重建索引'), { code: 'EMBEDDING_INDEX_INVALID' });
    if (data.byteLength !== query.length * 4)
        throw invalid();
    let values;
    try {
        values = new Float32Array(data.buffer, data.byteOffset, query.length);
    }
    catch {
        throw invalid();
    }
    let score = 0;
    for (let i = 0; i < values.length; i++)
        score += values[i] * query[i];
    // A non-finite component also makes the dot product non-finite.
    if (!Number.isFinite(score))
        throw invalid();
    return score;
}
async function dispatch(message, signal, requestId) {
    const workspace = message.workspace ?? '';
    if (message.action === 'purge-archive')
        return purgeArchive(message.archive);
    assertArchiveCurrent(message);
    if (['sync', 'status', 'query'].includes(message.action))
        importLegacy(message);
    if (message.action === 'reset') {
        if (message.workspace)
            spaces.delete(message.workspace);
        else
            spaces.clear();
        releaseUnusedLocal();
        return true;
    }
    if (message.action === 'configure') {
        if (message.provider) {
            registerSpace(message.provider, workspace);
            spaces.set(workspace, { provider: message.provider, generation: message.generation, enabled: !!message.enabled,
                guardOwner: message.guardOwner, sharedOriginal: message.sharedOriginal,
                story: message.storyIndex ? { synced: new Set(), revision: 0, idle: true } : undefined });
        }
        else
            spaces.delete(workspace);
        // Online novel research may run alongside local story retrieval. Configuring
        // one consumer must not repeatedly evict the other's single local encoder.
        if (message.provider?.kind !== 'local')
            releaseUnusedLocal();
        return true;
    }
    if (message.action === 'worldbook-sync') {
        const config = spaces.get(workspace);
        if (!config)
            throw Error('世界书向量来源未配置');
        const space = spaceOf(config.provider, workspace), sources = message.worldbookSources ?? [], books = new Map();
        for (const source of sources) {
            let entries = books.get(source.bookId);
            if (!entries) {
                entries = [];
                books.set(source.bookId, entries);
            }
            entries.push(source);
        }
        const changed = new Map();
        for (const [book, entries] of books) {
            const previous = config.worldbookBooks?.get(book);
            if (previous?.length === entries.length && previous.every((entry, index) => entry.bookVersion === entries[index].bookVersion
                && entry.id === entries[index].id && entry.contentSha256 === entries[index].contentSha256))
                continue;
            changed.set(book, entries);
        }
        if (!changed.size)
            return worldbookProgress(workspace, sources);
        db.exec('BEGIN');
        try {
            // This capture supplies its currently bound books. Other conversations
            // in the profile may still authorize a different book's references.
            for (const [book, entries] of changed) {
                const stored = db.prepare('SELECT id,key FROM sources WHERE workspace=? AND session=?').all(workspace, book), identities = new Map(entries.map(entry => [JSON.stringify([entry.bookVersion, entry.id]), entry.contentSha256]));
                if (stored.length === entries.length && stored.every(row => identities.get(row.id) === row.key))
                    continue;
                db.prepare('DELETE FROM sources WHERE workspace=? AND session=?').run(workspace, book);
                for (const entry of entries) {
                    db.prepare('INSERT INTO sources VALUES(?,?,?,?,?,?,?)').run(workspace, book, JSON.stringify([entry.bookVersion, entry.id]), entry.id, 0, entry.contentSha256, 0);
                }
            }
            db.prepare("DELETE FROM jobs WHERE workspace=? AND status='queued' AND key NOT IN (SELECT key FROM sources WHERE workspace=?)").run(workspace, workspace);
            for (const entries of changed.values())
                for (const entry of entries)
                    if (!db.prepare('SELECT 1 FROM vectors WHERE space=? AND key=?').get(space, entry.contentSha256))
                        db.prepare("INSERT OR IGNORE INTO jobs VALUES(?,?,?,?,?,'queued',NULL)").run(workspace, space, entry.contentSha256, message.sessionId, entry.text);
            db.exec('COMMIT');
            const retained = config.worldbookBooks ??= new Map();
            for (const [book, entries] of changed)
                retained.set(book, entries);
        }
        catch (error) {
            db.exec('ROLLBACK');
            throw error;
        }
        return worldbookProgress(workspace, sources);
    }
    if (message.action === 'worldbook-status')
        return worldbookProgress(workspace);
    if (message.action === 'worldbook-clear') {
        const cleared = await dispatch({ action: 'clear-index', workspace }, signal);
        db.prepare('DELETE FROM sources WHERE workspace=?').run(workspace);
        return cleared;
    }
    if (message.action === 'worldbook-retry') {
        const config = spaces.get(workspace);
        if (!config)
            throw Error('世界书向量来源未配置');
        const space = spaceOf(config.provider, workspace), rows = db.prepare("SELECT key FROM jobs WHERE workspace=? AND space=? AND status IN ('failed','unknown') AND key IN (SELECT key FROM sources WHERE workspace=?)")
            .all(workspace, space, workspace), allowed = await authorizedWorldbookKeys(workspace, rows.map(row => row.key));
        for (const key of allowed)
            db.prepare("UPDATE jobs SET status='queued',error=NULL WHERE workspace=? AND space=? AND key=?").run(workspace, space, key);
        return worldbookProgress(workspace);
    }
    if (message.action === 'worldbook-query') {
        const p = spaces.get(workspace).provider, space = spaceOf(p, workspace), queryHash = hash(message.query), epoch = indexEpochs.get(workspace) ?? 0, cacheKey = space + ':' + queryHash, callId = hash(JSON.stringify([message.callId, space, queryHash])), vectorKey = 'query:' + callId;
        let query = queryCache.get(cacheKey)?.vector;
        const saved = db.prepare('SELECT data FROM vectors WHERE space=? AND key=?').get(space, vectorKey);
        if (!query && saved)
            query = Array.from(new Float32Array(saved.data.buffer, saved.data.byteOffset, saved.data.byteLength / 4));
        if (!query) {
            let pending = pendingQueries.get(callId);
            if (!pending) {
                if (db.prepare('SELECT 1 FROM calls WHERE id=?').get(callId))
                    throw Error('世界书查询结果未知或失败，不能自动重发');
                pending = (async () => {
                    const call = { schemaVersion: 1, id: callId, ownerSessionId: message.sessionId ?? null, workspaceId: workspace,
                        provider: p.name, model: p.model, purpose: 'query', startedAt: Date.now(), completedAt: Date.now(), status: 'unknown',
                        inputTokens: null, totalTokens: null, providerUsage: {} };
                    if (p.kind === 'local')
                        record(call);
                    try {
                        const vector = (await encode(p, [message.query], 'query', workspace, message.sessionId, 30000, { signal, callId }))[0];
                        signal?.throwIfAborted();
                        assertArchiveCurrent(message);
                        if ((indexEpochs.get(workspace) ?? 0) !== epoch)
                            throw Error('世界书索引已清空，丢弃过期查询');
                        db.prepare('INSERT OR REPLACE INTO vectors VALUES(?,?,?)').run(space, vectorKey, Buffer.from(Float32Array.from(vector).buffer));
                        call.status = 'completed';
                        return vector;
                    }
                    finally {
                        if (p.kind === 'local') {
                            call.completedAt = Date.now();
                            record(call);
                        }
                    }
                })();
                pendingQueries.set(callId, pending);
                void pending.finally(() => pendingQueries.delete(callId)).catch(() => { });
            }
            query = await pending;
        }
        signal?.throwIfAborted();
        assertArchiveCurrent(message);
        if ((indexEpochs.get(workspace) ?? 0) !== epoch)
            throw Error('世界书索引已清空，丢弃过期查询');
        queryCache.set(cacheKey, { vector: query, sessionId: message.sessionId });
        if (queryCache.size > 128)
            queryCache.delete(queryCache.keys().next().value);
        const scored = new Map();
        for (const source of message.worldbookSources ?? []) {
            if (scored.has(source.contentSha256))
                continue;
            const saved = db.prepare('SELECT data FROM vectors WHERE space=? AND key=?').get(space, source.contentSha256);
            if (!saved)
                throw Error('世界书索引尚未完成');
            const vector = new Float32Array(saved.data.buffer, saved.data.byteOffset, saved.data.byteLength / 4);
            if (vector.length !== query.length)
                throw Error('世界书向量维度无效');
            let score = 0;
            for (let index = 0; index < vector.length; index++)
                score += vector[index] * query[index];
            scored.set(source.contentSha256, score);
        }
        const selected = new Map([...scored].filter(([, score]) => score >= (message.threshold ?? 0.25))
            .sort((a, b) => b[1] - a[1]).slice(0, message.limit ?? 5));
        return (message.worldbookSources ?? []).filter(source => selected.has(source.contentSha256))
            .map(source => ({ id: source.id, contentSha256: source.contentSha256, score: selected.get(source.contentSha256) }));
    }
    if (message.action === 'clear-index') {
        const current = spaces.get(workspace);
        if (message.expectedFingerprint && (!current || spaceOf(current.provider, workspace) !== message.expectedFingerprint))
            throw Error('向量模型指纹已变化，拒绝过期重建请求');
        // v1 jobs already own their workspace, even when the old provider was deleted.
        if (message.currentSpaceOnly && (!current || !message.expectedFingerprint))
            throw Error('缺少当前索引空间确认');
        indexEpochs.set(workspace, (indexEpochs.get(workspace) ?? 0) + 1);
        spaces.delete(workspace);
        const targets = message.currentSpaceOnly ? [{ space: message.expectedFingerprint }] : db.prepare('SELECT space FROM spaces WHERE workspace=? UNION SELECT DISTINCT space FROM jobs WHERE workspace=?').all(workspace, workspace);
        db.exec('BEGIN');
        try {
            db.prepare('INSERT OR REPLACE INTO conversation_scope VALUES(?,1,1)').run(workspace);
            if (!message.currentSpaceOnly)
                db.prepare('DELETE FROM local_chunk_plans WHERE workspace=?').run(workspace);
            for (const { space } of targets) {
                db.prepare('DELETE FROM local_chunk_plans WHERE workspace=? AND space=?').run(workspace, space);
                db.prepare('DELETE FROM vectors WHERE space=?').run(space);
                db.prepare('DELETE FROM jobs WHERE workspace=? AND space=?').run(workspace, space);
                db.prepare('DELETE FROM spaces WHERE space=?').run(space);
                for (const key of queryCache.keys())
                    if (key.startsWith(space + ':'))
                        queryCache.delete(key);
            }
            db.exec('COMMIT');
        }
        catch (error) {
            db.exec('ROLLBACK');
            throw error;
        }
        return { clearedSpaces: targets.length };
    }
    if (message.action === 'import-original') {
        importOriginal(message);
        return true;
    }
    if (message.action === 'sync') {
        const learned = await sync(message, signal, requestId);
        return message.includeProgress === false ? learned ?? true : progress(workspace, message.sources);
    }
    if (message.action === 'status') {
        if (existsSync(localStateFile)) {
            try {
                catalog = JSON.parse(readFileSync(localStateFile, 'utf8'));
            }
            catch { }
        }
        const learned = message.storyRows ? [] : undefined;
        const info = progress(workspace, message.storyRows ?? message.sources, learned);
        const result = { progress: info, catalog, rss: process.memoryUsage().rss };
        return learned ? { result, learned } : result;
    }
    if (message.action === 'calls')
        return db.prepare('SELECT data FROM calls').all().map(row => JSON.parse(String(row.data)));
    if (message.action === 'retry') {
        const config = spaces.get(workspace);
        if (!config)
            throw Error('没有启用的向量来源');
        // Story retries arrive with the selected rows, never a blanket resend
        // of failed input. A paused original-library job can resume by reference.
        if (message.sources?.length || message.replaceStoryRows) {
            return (await sync(message, signal, requestId)) ?? true;
        }
        else {
            const space = spaceOf(config.provider, workspace);
            db.prepare(`UPDATE jobs SET status='queued',error=NULL WHERE workspace=? AND space=? AND status IN ('failed','unknown')
        AND EXISTS (SELECT 1 FROM sources WHERE workspace=jobs.workspace AND key=jobs.key)`).run(workspace, space);
            db.prepare('DELETE FROM local_chunk_plans WHERE workspace=? AND space=? AND error IS NOT NULL').run(workspace, space);
        }
        return true;
    }
    if (message.action === 'test')
        return { dimensions: (await encode(message.provider, ['她把旧姓藏在信封后。', 'She hid her former surname behind the envelope.'], 'test', workspace, null, 30000))[0].length };
    if (['download-model', 'pause-download', 'delete-model', 'catalog'].includes(message.action)) {
        if (message.action === 'delete-model')
            await withLocalModel(async () => { if (localModel === message.modelId)
                await unloadLocal(); });
        return catalogRequest(message.action, message.modelId);
    }
    if (message.action === 'query') {
        if (!message.query?.trim())
            return [];
        const p = message.provider, space = spaceOf(p, workspace), sources = message.storyRows ?? message.sources ?? [];
        const learned = message.storyRows ? [] : undefined;
        if (staleIndex(p, workspace))
            throw Object.assign(Error('Embedding 配置已变化，索引已过期（stale），请重建向量数据库'), { code: 'EMBEDDING_INDEX_STALE' });
        registerSpace(p, workspace);
        const epoch = indexEpochs.get(workspace) ?? 0;
        const cacheKey = space + ':' + hash(`${p.revision}:${message.query}`);
        let query;
        const hits = [];
        const seen = new Map();
        const findVector = db.prepare('SELECT data FROM vectors WHERE space=? AND key=?');
        // Authorize candidates BEFORE top-k. Unselected sibling entries never participate.
        // Encoding can wait on the shared CPU lane. Do not hold a SQLite
        // transaction while awaiting that lane or a provider. Once the first
        // stored candidate and query are available, score the rest in one read.
        let reading = false;
        try {
            for (const source of sources) {
                let best;
                for (const [offset, key] of readChunks(p, workspace, space, source, learned) ?? []) {
                    let score = seen.get(key);
                    if (score === undefined) {
                        const stored = findVector.get(space, key);
                        if (!stored) {
                            seen.set(key, null);
                            continue;
                        }
                        if (!query) {
                            query = queryCache.get(cacheKey)?.vector
                                ?? (await encode(p, [message.query], 'query', workspace, message.sessionId, 3000, { signal }))[0];
                            assertArchiveCurrent(message);
                            if ((indexEpochs.get(workspace) ?? 0) !== epoch)
                                throw Error('向量索引已清空或重建，请重新查询');
                            queryCache.delete(cacheKey);
                            queryCache.set(cacheKey, { vector: query, sessionId: message.sessionId });
                            if (queryCache.size > 128)
                                queryCache.delete(queryCache.keys().next().value);
                            db.exec('BEGIN');
                            reading = true;
                        }
                        score = vectorScore(stored.data, query);
                        seen.set(key, score);
                    }
                    if (score === null)
                        continue;
                    const hit = { id: source.id, offset, score };
                    if (!message.groupBySource)
                        hits.push(hit);
                    else if (!best || score > best.score)
                        best = hit;
                }
                if (best)
                    hits.push(best);
            }
        }
        finally {
            if (reading)
                db.exec('COMMIT');
        }
        const result = hits.sort((a, b) => b.score - a.score).slice(0, message.limit ?? 24);
        return learned ? { result, learned } : result;
    }
    throw Error('未知向量操作');
}
process.on('message', (raw) => {
    const control = raw;
    if ('cancelId' in control) {
        requests.get(control.cancelId)?.abort();
        return;
    }
    if ('storyHolds' in control) {
        holds = new Set(control.storyHolds);
        return;
    }
    if ('withdrawStory' in control) {
        const story = spaces.get(control.workspace)?.story;
        if (story)
            withdrawStory(story, control.withdrawStory);
        return;
    }
    if ('sourceCheckId' in control) {
        sourceChecks.get(control.sourceCheckId)?.(control.allowed);
        return;
    }
    const { id, ...message } = control;
    const controller = new AbortController();
    requests.set(id, controller);
    void dispatch(message, controller.signal, id).then(result => {
        if (!controller.signal.aborted)
            process.send?.({ id, result });
    }, error => process.send?.({ id, error: String(error.message).slice(0, 200),
        code: ['EMBEDDING_INDEX_STALE', 'EMBEDDING_INDEX_INVALID'].includes(error.code) ? error.code : undefined }))
        .finally(() => requests.delete(id));
});
process.on('disconnect', () => { local?.kill(); downloader?.kill(); db.close(); process.exit(0); });
for (const row of db.prepare('SELECT data FROM calls').all())
    process.send?.({ call: JSON.parse(String(row.data)) });
