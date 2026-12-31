// Generated from runtime/alpha3/compat/session-persistence-jsonl/src/index.ts; edit the TypeScript source.
/**
 * JSONL durable session-persistence backend. It stores a header and contiguous
 * events in immutable generation files under one directory per session and serves the handle-based
 * `SessionPersistence` API: `create`/`open` return per-session handles, and
 * every read validates the same fail-closed storage contract.
 * @module @deepseek-ai/dsh-session-persistence-jsonl
 */
import { Context } from '@deepseek-ai/cordis';
import z from '@deepseek-ai/schemastery';
import { createSessionFormatCatalogWithChildren, SessionFormatUnsupportedMigrationError, sessionFormatCatalog, } from 'dsh-nexttavern-session-format/catalog';
import { publishNoReplace } from '@deepseek-ai/node-addon-system/atomic';
import { readdirSync } from 'node:fs';
import { open, mkdir, readdir, realpath, link, lstat, readFile, rm, stat, truncate } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { scheduler } from 'node:timers/promises';
import { createHash, randomBytes } from 'node:crypto';
import { zstdDecompressSync } from 'node:zlib';
import { HarnessError } from 'dsh-nexttavern-native-llm';
import { SessionPersistence, SessionPersistenceRevision, SessionFormatUnsupportedError, SessionPersistenceCorruptionError, SessionAlreadyExistsError, SessionPersistenceNotFoundError, createNativeV4RelationshipValidator, SESSION_FORK_INHERITED_COUNT_MISMATCH, assertStoredId, checkForkSource, materializeCreateHeader, sessionFormatVersionRefusal, validateStoredEvents, } from 'dsh-nexttavern-session-format/storage-contract';
import { JsonlBackendTracker, JsonlSessionHandle } from './storage.js';
import { knownSessionEventTypes } from 'dsh-nexttavern-session-format/catalog';
import { SessionWriteLease } from './lease.js';
import { isDeletionResidue, JsonlSessionDeletionReservation } from './deletion.js';
import { SESSION_FORMAT_VERSION, SessionId as makeSessionId, SessionLogOffset } from 'dsh-nexttavern-native-session';
import { assertNoRetiredHeaderFields, encodeSegment, eventLines, generationLogFilename, generationLogPath, logPath, logSuffix, parseGenerationLogFilename, projectDir, scanLog, sessionDir, SessionLogScanner, toHeaderLine, fromHeaderLine, } from './format.js';
import { compressZstdFrame, createZstdFrameDecoder, decompressZstdPrefix, scanZstdFrames, } from './zstd.js';
import { DURABLE_MKDIR_STAGING_PREFIX, ensureDurableDirectoryWin32, publishNewFileWin32 } from './win32.js';
import { verifyCurrentGenerationInWorker } from './migration-verifier.js';
import { prepareCatalogFacts } from './catalog-migration.js';
import { JsonlGenerationSourceChangedError, JsonlGenerationUnsupportedMigrationError, prepareJsonlMigration, readStableJsonlFile, } from './generation.js';
/**
 * Internal handoff-reuse policy, not deployment configuration: a cold
 * observation and the resume that immediately follows it reuse one parsed
 * log, so the memo only needs the sessions in flight between those steps.
 */
const COLD_LOG_MEMO_MAX_ENTRIES = 2;
const DEFAULT_COMPRESSION = 'zstd';
const PURGED_CONVERSATION_MARKER = 'session.purged-v1';
/**
 * Internal scheduling constant, not deployment configuration: balance
 * frame-boundary event-loop yields against `setImmediate` overhead. One frame
 * remains an indivisible synchronous decode.
 */
const ZSTD_DECODE_YIELD_INTERVAL_MS = 500;
/** Assert that the independently decodable first frame contains only the header record. */
function assertZstdHeaderFrame(plaintext) {
    if (plaintext.length === 0 || plaintext.indexOf(0x0A) !== plaintext.length - 1) {
        throw new Error('corrupt Zstandard session log: first frame is not exactly one header line');
    }
}
/** Loader schema for the JSONL artifact's physical encoding. */
export const JsonlCompressionSchema = z.union([
    z.const('zstd'),
    z.const('none'),
]).default(DEFAULT_COMPRESSION);
/** Deep-freeze acyclic stored JSON; its arrays contain only indexed JSON values. */
function freezeStoredEvent(event) {
    const pending = [event];
    while (pending.length > 0) {
        // The non-empty check proves an object remains to visit.
        // oxlint-disable-next-line typescript/no-non-null-assertion
        const current = pending.pop();
        Object.freeze(current);
        if (Array.isArray(current)) {
            for (let index = 0; index < current.length; index += 1) {
                const child = current[index];
                if (child !== null && typeof child === 'object')
                    pending.push(child);
            }
        }
        else {
            for (const key in current) {
                const child = current[key];
                if (child !== null && typeof child === 'object')
                    pending.push(child);
            }
        }
    }
}
/** Establish immutable sharing for one decoded event graph and report that state. */
function freezeStoredEvents(events) {
    for (const event of events)
        freezeStoredEvent(event);
    Object.freeze(events);
    return { eventState: 'shared-frozen', events };
}
const storedEventCuts = new WeakMap();
const returnedStoredCuts = new WeakMap();
/** Only provider-decoded or successfully appended private batches enter this owner.
 * The getter captures length now: even a first late read cannot see future writes. */
function storedEventsSnapshot(owner, length) {
    let snapshot;
    return { eventState: 'shared-frozen', get events() {
            if (!snapshot) {
                snapshot = owner.events.slice(0, length);
                Object.freeze(snapshot);
            }
            return snapshot;
        } };
}
function ownedStoredCut(stored) {
    let cut = storedEventCuts.get(stored);
    if (!cut) {
        const events = [...stored.events], relationships = createNativeV4RelationshipValidator(stored.meta, stored.inheritedEventCount, knownSessionEventTypes);
        if (stored.relationshipVerifiedThrough === events.length)
            relationships.verify({ length: events.length,
                at: seq => events[seq] });
        cut = { owner: { identity: {}, events, relationships }, length: events.length };
        storedEventCuts.set(stored, cut);
    }
    const { owner, length } = cut;
    const result = { owner: owner.identity, revision: stored.revision, length, relationshipVerifiedThrough: stored.relationshipVerifiedThrough,
        at: (seq) => seq >= 0 && seq < length ? owner.events[seq] : undefined,
        materialize: () => stored.events };
    returnedStoredCuts.set(result, stored);
    return result;
}
// Keep the number of open handles and Zstd decoders independent of the size
// of the catalog. Drain each batch before propagating a failure or cancellation
// so the caller can close the backend without leaving file reads in flight.
const SESSION_LIST_BATCH_SIZE = 8;
async function* readSessionFiles(items, read) {
    for (let start = 0; start < items.length; start += SESSION_LIST_BATCH_SIZE) {
        const batch = items.slice(start, start + SESSION_LIST_BATCH_SIZE);
        for (const result of await Promise.allSettled(batch.map(read))) {
            if (result.status === 'rejected')
                throw result.reason;
            yield result.value;
        }
    }
}
async function sessionFileMetadata(path, signal) {
    signal?.throwIfAborted();
    try {
        const identity = await stat(path, { bigint: true });
        signal?.throwIfAborted();
        return { revision: fileRevision(identity), sizeBytes: Number(identity.size) };
    }
    catch (error) {
        signal?.throwIfAborted();
        if (!isENOENT(error))
            throw error;
        return undefined;
    }
}
/** Historical events depend on every selected file, even those with unreadable headers. */
function corpusDigest(files) {
    const hash = createHash('sha256');
    for (const path of [...files.keys()].sort()) {
        hash.update(JSON.stringify([path, files.get(path)?.revision ?? 'missing']));
    }
    return hash.digest('hex');
}
function isSessionGenerationArtifact(name) {
    const generation = name.replace(/\.[a-f0-9]{12}\.tmp$/, '');
    return parseGenerationLogFilename(generation, 'none') !== undefined
        || parseGenerationLogFilename(generation, 'zstd') !== undefined
        || /^session\.migration\.[a-f0-9]{16}\.jsonl(?:\.zstd)?\.tmp$/.test(name);
}
/** Build the stat-derived best-effort change token shared by full and lightweight reads. */
function fileRevision(identity) {
    return SessionPersistenceRevision([
        identity.dev,
        identity.ino,
        identity.size,
        identity.mtimeNs,
        identity.ctimeNs,
    ].join(':'));
}
/** Whether a filesystem error means absence; every non-ENOENT failure must surface. */
function isENOENT(error) {
    return error?.code === 'ENOENT';
}
/** Whether a filesystem-owned failure should retain its original errno and path. */
function isErrnoException(error) {
    return typeof error?.code === 'string';
}
/** Preserve an Error abort reason and normalize hostile non-Error reasons. */
function abortError(signal) {
    return signal.reason instanceof Error
        ? signal.reason
        : new Error('session migration preparation aborted', { cause: signal.reason });
}
/** Let one caller stop waiting without transferring cancellation ownership to shared work. */
function waitWithAbort(operation, signal) {
    if (signal === undefined)
        return operation;
    /* v8 ignore next -- requireStoredLog synchronously rechecks the signal immediately before waiting. */
    if (signal.aborted)
        return Promise.reject(abortError(signal));
    return new Promise((resolve, reject) => {
        const stopWaiting = () => {
            reject(abortError(signal));
        };
        signal.addEventListener('abort', stopWaiting, { once: true });
        void operation.then((value) => {
            signal.removeEventListener('abort', stopWaiting);
            resolve(value);
        }, (error) => {
            signal.removeEventListener('abort', stopWaiting);
            /* v8 ignore else -- the preparation owner normalizes every rejection before this waiter sees it. */
            if (error instanceof Error) {
                reject(error);
            }
            else {
                reject(new Error('session migration preparation failed', { cause: error }));
            }
        });
    });
}
/**
 * The JSONL persistence backend. Load as a plugin; it registers as
 * `ctx.sessionPersistence`. Sessions materialize lazily: a created session is
 * visible to this process immediately, reaches disk on its first append or
 * flush, and never existed if the process crashes before that.
 */
class JsonlSessionPersistence extends SessionPersistence {
    config;
    tracker;
    name = 'nexttavern-session-persistence-jsonl';
    root;
    compression;
    rootEncodingCheck;
    generationFormat;
    /**
     * Bounded LRU of parsed, validated stored logs keyed by session id and
     * guarded by the stat-derived revision, so an immediate cold-read handoff
     * (observation then resume) parses the artifact once. Every local mutation
     * for an id invalidates its entry; a foreign write misses through the
     * revision guard.
     */
    coldLogMemo = new Map();
    /**
     * Replace the header cache on complete listings only. A matching path and stat revision can reuse
     * the identity check because generation headers are never rewritten in place. Metadata cannot detect
     * arbitrary byte changes.
     */
    listedHeaders = new Map();
    /** One joinable decode/migration operation per selected historical Session file revision. */
    migrationPreparations = new Map();
    purges = new Map();
    /** Bookkeeping that deletion reservations update when they end. */
    deletionOwner = {
        endReservation: async (id, lease) => {
            try {
                await lease?.release();
            }
            finally {
                this.tracker.releaseClaim(id);
                this.tracker.dropDeletion(id);
            }
        },
        forgetDeleted: (id, dir) => {
            this.coldLogMemo.delete(id);
            this.migrationPreparations.delete(id);
            for (const path of this.listedHeaders.keys()) {
                if (dirname(path) === dir)
                    this.listedHeaders.delete(path);
            }
            this.notifyFlushed(id);
        },
        reportResidue: (path, error) => {
            this.ctx.logger.warn(`${this.name}: deleted session residue "${path}" remains until a later listing removes it: ${String(error)}`);
        },
    };
    /**
     * @param ctx - context used for scoped diagnostics and filesystem reads.
     * @param config - JSONL root, physical encoding, and listing concurrency.
     * @param tracker - handle bookkeeping; omitted creates bookkeeping for legacy reads.
     */
    constructor(ctx, config, tracker = new JsonlBackendTracker('session-persistence-jsonl')) {
        // Resolve once so later process.cwd() changes cannot split one backend across roots.
        const root = resolve(config.root);
        super(ctx, { kind: 'jsonl', root });
        this.config = config;
        this.tracker = tracker;
        /* v8 ignore next 5 -- generated catalog and Session source share one build-time version owner. */
        if (sessionFormatCatalog.currentVersion !== SESSION_FORMAT_VERSION) {
            throw new Error(`session-persistence-jsonl: format catalog v${sessionFormatCatalog.currentVersion} `
                + `does not match Session v${SESSION_FORMAT_VERSION}`);
        }
        this.root = root;
        this.compression = config.compression ?? DEFAULT_COMPRESSION;
        this.generationFormat = {
            currentVersion: sessionFormatCatalog.currentVersion,
            encodeHeader: (header, inheritedEventCount) => sessionFormatCatalog.encodeCurrentHeader(header, inheritedEventCount),
            encodeEvent: event => sessionFormatCatalog.encodeCurrentEvent(event),
            isUnsupportedMigrationError: (error) => error instanceof SessionFormatUnsupportedMigrationError,
        };
        this.assertUsableRoot();
    }
    /**
     * Refusal-diagnostics hook: the absolute target path, without touching the filesystem.
     * @param meta - the stored header naming the session and its cwd.
     * @returns the artifact kind and absolute path.
     */
    locate(meta) {
        return { kind: 'jsonl', path: logPath(this.root, meta.cwd, meta.id, this.compression) };
    }
    // --- SessionPersistence service API ---
    /**
     * Create a new stored session and take its write ownership. The session is
     * visible to this process immediately; the physical artifact appears on the
     * first append or flush. With a fork source, the backend waits for an open
     * writer of the parent to store its accepted events, reads the parent's
     * first `endSeq` stored events, and writes them followed by the continuation
     * into the child artifact before creation resolves.
     * @param header - the immutable header to store; must be losslessly
     *   JSON-serializable with a non-negative safe-integer `createdAt`.
     * @param options - optional cancellation.
     * @returns the owned write handle.
     * @throws {SessionPersistenceNotFoundError} when the fork parent does not exist.
     * @throws {HarnessError} with `SESSION_FORK_PREFIX_NOT_PERSISTED` when the parent stores fewer than `endSeq` events,
     *   and with `SESSION_FORK_INHERITED_COUNT_MISMATCH`, before the parent is read, when a seeded header's
     *   inherited count differs from `endSeq`.
     */
    async create(header, options) {
        options?.signal?.throwIfAborted();
        const snapshot = materializeCreateHeader(header);
        const source = options?.parentSource;
        // Fail fast on a seeded/cut mismatch with the exact refusal the header
        // line encoder enforces at materialization.
        toHeaderLine(snapshot, options?.inheritedEventCount);
        if (source !== undefined) {
            const mismatch = checkForkSource(snapshot.id, snapshot, options?.inheritedEventCount, source);
            if (mismatch !== undefined)
                throw new HarnessError(mismatch, SESSION_FORK_INHERITED_COUNT_MISMATCH);
        }
        const inheritedEventCount = SessionLogOffset(options?.inheritedEventCount ?? 0);
        await this.ensureRootEncoding();
        options?.signal?.throwIfAborted();
        if (this.tracker.hasPending(snapshot.id) || await this.findSessionDirectory(snapshot.id, options?.signal)) {
            throw new SessionAlreadyExistsError(snapshot.id);
        }
        options?.signal?.throwIfAborted();
        // No lock yet: before materialization there is no durable artifact for
        // another process to contend over, so the handle acquires the lock right
        // before its first log bytes publish (ensureLease); an unmaterialized
        // session leaves no filesystem footprint at all.
        this.tracker.registerCreated(snapshot, inheritedEventCount);
        if (options?.parentSource === undefined) {
            return this.tracker.adopt(new JsonlSessionHandle(this, snapshot.id, snapshot, 'write', { cursor: 0, materialized: false, inheritedEventCount }));
        }
        const forkSource = options.parentSource;
        let prefix;
        try {
            prefix = await this.forkPrefix(forkSource.sessionId, forkSource.endSeq, options.signal);
        }
        catch (error) {
            this.tracker.releaseClaim(snapshot.id);
            throw error;
        }
        const handle = this.tracker.adopt(new JsonlSessionHandle(this, snapshot.id, snapshot, 'write', { cursor: 0, materialized: false, inheritedEventCount }));
        try {
            const history = [...prefix, ...forkSource.continuation];
            if (history.length === 0)
                await handle.flush(options);
            else
                await handle.append(history, options);
            return handle;
        }
        catch (error) {
            try {
                await handle.close();
            }
            catch (closeError) {
                throw new AggregateError([error, closeError], 'Failed to store and close the fork');
            }
            throw error;
        }
    }
    /**
     * Read the stored prefix a fork child inherits, after an open writer of the
     * parent has stored its accepted events. Settling that writer materializes a
     * parent created in this process, so the parent's stored log exists whenever
     * the parent does.
     */
    async forkPrefix(parentId, endSeq, signal) {
        await this.tracker.settleWriter(parentId);
        signal?.throwIfAborted();
        const stored = (await this.requireStoredLog(parentId, signal)).events;
        if (endSeq > stored.length) {
            throw new HarnessError(`Parent Session "${parentId}" is not persisted through ${endSeq} events`, 'SESSION_FORK_PREFIX_NOT_PERSISTED');
        }
        return stored.slice(0, endSeq);
    }
    /**
     * Open an existing stored session for `read` or single-writer `write`.
     * @param id - the stored session to open.
     * @param access - `read` (no ownership) or `write` (atomic in-process claim).
     * @param options - optional cancellation.
     * @returns the open handle.
     */
    async open(id, access, options) {
        options?.signal?.throwIfAborted();
        await this.ensureRootEncoding();
        if (access === 'read')
            await this.tracker.closeCompletion(id);
        options?.signal?.throwIfAborted();
        if (this.purges.has(id))
            throw new SessionPersistenceNotFoundError(id);
        const pending = this.tracker.pendingOf(id);
        if (access === 'read') {
            if (pending !== undefined) {
                return this.tracker.adopt(new JsonlSessionHandle(this, id, pending.header, 'read', { cursor: 0, materialized: false, inheritedEventCount: pending.inheritedEventCount }));
            }
            let stored;
            try {
                stored = await this.requireStoredLog(id, options?.signal);
            }
            catch (error) {
                if (!(error instanceof JsonlGenerationSourceChangedError))
                    throw error;
                stored = await this.requireStoredLog(id, options?.signal);
            }
            if (this.purges.has(id))
                throw new SessionPersistenceNotFoundError(id);
            let state;
            if (stored.status === 'prepared') {
                state = {
                    cursor: 0,
                    materialized: true,
                    inheritedEventCount: stored.inheritedEventCount,
                    primed: stored,
                };
            }
            else {
                state = {
                    cursor: 0,
                    materialized: true,
                    inheritedEventCount: stored.inheritedEventCount,
                };
            }
            return this.tracker.adopt(new JsonlSessionHandle(this, id, stored.meta, 'read', state));
        }
        return this.openWriter(id, options);
    }
    /** Probe only the selected source. Catalog revisions also track unrelated
     * physical members, so they cannot stand for the log the owner confirmed. */
    async migrateLegacySession(id, expectedRevision, signal) {
        signal?.throwIfAborted();
        await this.ensureRootEncoding();
        if (this.purges.has(id))
            throw new SessionPersistenceNotFoundError(id);
        const current = { status: 'current' };
        if (this.tracker.pendingOf(id))
            return current;
        const source = await this.findLog(id, signal);
        if (!source)
            throw new SessionPersistenceNotFoundError(id);
        if (source.sourceVersion >= SESSION_FORMAT_VERSION || expectedRevision === undefined) {
            const metadata = await this.readGenerationHeader(source, id, signal);
            if (!metadata)
                throw new SessionPersistenceNotFoundError(id);
            if (metadata.formatStatus === 'current')
                return current;
            const revision = fileRevision(await stat(source.sourcePath, { bigint: true }));
            return { status: 'migration-required', revision };
        }
        const writer = await this.openWriter(id, signal === undefined ? undefined : { signal }, { source, expectedRevision });
        await writer.close();
        return current;
    }
    async openWriter(id, options, confirmation) {
        // A pending entry always belongs to an ACTIVE creator handle (close erases
        // it), so the claim below rejects that case as already owned.
        this.tracker.claimWrite(id);
        let lease;
        try {
            const resolved = confirmation?.source ?? await this.findLog(id, options?.signal);
            if (resolved === undefined)
                throw new SessionPersistenceNotFoundError(id);
            if (resolved.sourceVersion < SESSION_FORMAT_VERSION && !confirmation) {
                const error = new Error(`session "${id}" requires explicit migration before activation`);
                error.name = 'SessionMigrationRequiredError';
                throw error;
            }
            lease = await this.acquireLease(id, undefined, dirname(resolved.currentPath));
            const prepared = await this.requireStoredLog(id, options?.signal, confirmation?.expectedRevision);
            options?.signal?.throwIfAborted();
            let stored;
            if (prepared.status === 'prepared') {
                // A replacement between the initial stat and decoding must not inherit consent.
                if (prepared.revision !== confirmation?.expectedRevision) {
                    throw new JsonlGenerationSourceChangedError(prepared.publication.source.sourcePath);
                }
                stored = await this.publishStoredMigration(id, prepared, options?.signal);
            }
            else {
                stored = prepared;
            }
            // A successful publication is durable. A late cancellation cannot undo it.
            return this.tracker.adopt(new JsonlSessionHandle(this, id, stored.meta, 'write', {
                cursor: stored.events.length,
                materialized: true,
                tornTruncateTo: stored.tornTruncateTo,
                recoveredTail: stored.recoveredTail,
                inheritedEventCount: stored.inheritedEventCount,
                primed: stored,
            }, lease));
        }
        catch (error) {
            throw await this.rollbackWriteClaim(id, lease, error, 'write open');
        }
    }
    /** Internal capability. The caller owns the irreversible archive action and
     * has already proved that no retained conversation depends on this member. */
    purgeArchivedConversation(id) {
        const pending = this.purges.get(id);
        if (pending)
            return pending;
        const operation = this.purgeSessionData(id).finally(() => this.purges.delete(id));
        this.purges.set(id, operation);
        return operation;
    }
    async purgeSessionData(id) {
        this.tracker.claimWrite(id);
        let lease;
        try {
            await this.ensureRootEncoding();
            const found = await this.findSessionDirectory(id);
            if (!found)
                return;
            const { dir } = found;
            const expected = join(await realpath(this.root), basename(dirname(dir)), basename(dir));
            if (await realpath(dir) !== expected)
                throw new Error('SESSION_PURGE_UNSAFE_DIRECTORY');
            lease = await this.acquireLease(id, undefined, dir);
            const current = await this.resolveGenerationInDirectory(dir);
            if (current === undefined)
                return;
            const marker = join(dir, PURGED_CONVERSATION_MARKER);
            const identity = id + '\n';
            if (current === 'purged') {
                const stored = await lstat(marker);
                if (!stored.isFile() || stored.size !== Buffer.byteLength(identity)
                    || await readFile(marker, 'utf8') !== identity)
                    throw new Error('SESSION_PURGE_MARKER_INVALID');
            }
            else if (!await this.readGenerationHeader(current, id)) {
                throw new Error('SESSION_PURGE_SOURCE_UNAVAILABLE');
            }
            const artifacts = (await readdir(dir, { withFileTypes: true }))
                .filter(entry => isSessionGenerationArtifact(entry.name));
            if (artifacts.some(entry => !entry.isFile()))
                throw new Error('SESSION_PURGE_UNSAFE_ARTIFACT');
            // Publish an irreversible marker before deleting any generation. The
            // same lease covers retries, and the directory/lock remain in place.
            if (current !== 'purged') {
                const stage = await this.writeSyncedTempFile(marker, identity);
                try {
                    if (process.platform === 'win32')
                        await publishNewFileWin32(stage, marker);
                    // Android denies link() by policy; its existing no-replace primitive
                    // consumes only the disposable stage and never replaces a marker.
                    else if (process.platform === 'android')
                        await publishNoReplace(stage, marker);
                    else
                        await link(stage, marker);
                }
                finally {
                    await rm(stage, { force: true });
                }
            }
            if (process.platform !== 'win32')
                await this.syncDirPosix(dir);
            this.coldLogMemo.delete(id);
            this.migrationPreparations.delete(id);
            for (const entry of artifacts)
                await rm(join(dir, entry.name), { force: true });
            if (process.platform !== 'win32')
                await this.syncDirPosix(dir);
        }
        finally {
            try {
                await lease?.release();
            }
            finally {
                this.tracker.releaseClaim(id);
            }
        }
    }
    /**
     * Free a failed operation's in-process claim no matter how the kernel-lock
     * release fares, keeping the original diagnostic: a release failure joins
     * it instead of replacing it.
     * @param id - the claimed session.
     * @param lease - the kernel lock taken so far, if any.
     * @param error - the operation's failure.
     * @param operation - the failed operation, for the joined diagnostic.
     * @returns the error to throw.
     */
    async rollbackWriteClaim(id, lease, error, operation) {
        /* v8 ignore next -- typed backends and fs reject with Error */
        const failure = error instanceof Error ? error : new Error(String(error));
        let releaseFailure;
        try {
            await lease?.release();
        }
        catch (raw) {
            /* v8 ignore next -- lock releases reject with Error */
            releaseFailure = raw instanceof Error ? raw : new Error(String(raw));
        }
        this.tracker.releaseClaim(id);
        if (releaseFailure !== undefined) {
            return /* plain-error: Groups the operation failure with its lock release failure. */ new AggregateError([failure, releaseFailure], `session "${id}": ${operation} failed and its lock release failed`);
        }
        return failure;
    }
    /**
     * Flush every active write handle in one durability barrier; see the seam
     * contract.
     * @returns resolution once every write handle active at the call has flushed.
     */
    flush() {
        return this.tracker.flushAll();
    }
    /**
     * Observe one stored session without reading its event log.
     * @param id - the stored session to observe.
     * @param options - optional cancellation.
     * @returns the snapshot (`sizeBytes` carries the physical artifact size), or
     *   `undefined` when the session does not exist.
     */
    async stat(id, options) {
        options?.signal?.throwIfAborted();
        await this.ensureRootEncoding();
        options?.signal?.throwIfAborted();
        const pending = this.tracker.pendingOf(id);
        if (pending !== undefined) {
            return { header: pending.header, revision: pending.revision };
        }
        const selected = await this.findLog(id, options?.signal);
        if (selected === undefined)
            return undefined;
        const metadata = await this.readGenerationHeader(selected, id, options?.signal);
        if (metadata === undefined)
            return undefined;
        if (selected.sourceVersion < SESSION_FORMAT_VERSION) {
            const sources = await this.listGenerations(options?.signal);
            const files = new Map();
            const observed = readSessionFiles(sources, async ({ sourcePath }) => [sourcePath, await sessionFileMetadata(sourcePath, options?.signal)]);
            for await (const [path, file] of observed)
                files.set(path, file);
            options?.signal?.throwIfAborted();
            const file = files.get(selected.sourcePath);
            if (!file)
                return undefined;
            return { ...metadata, sizeBytes: file.sizeBytes, revision: SessionPersistenceRevision(`${file.revision}:${corpusDigest(files)}`) };
        }
        const file = await sessionFileMetadata(selected.sourcePath, options?.signal);
        return file && { ...metadata, ...file };
    }
    /**
     * List every stored session visible to this process: materialized artifacts
     * plus this process's created-but-unmaterialized sessions.
     * @param options - optional cancellation.
     * @returns one snapshot per session, in no promised order.
     */
    async list(options) {
        const signal = options?.signal;
        const snapshots = [];
        // Snapshot pending entries BEFORE scanning storage: a session whose first
        // append lands mid-scan is then still in this snapshot (its artifact may
        // predate the scan), so create-to-list visibility never has a hole.
        const pending = new Map(this.tracker.pendingEntries());
        const { files, artifacts } = await this.listArtifacts(signal);
        const hasHistory = artifacts.some(artifact => artifact.sourceVersion < SESSION_FORMAT_VERSION);
        const corpusRevision = hasHistory ? corpusDigest(files) : undefined;
        for (const { header, formatStatus, path, sourceVersion } of artifacts) {
            const file = files.get(path);
            if (!file)
                continue;
            const revision = sourceVersion < SESSION_FORMAT_VERSION
                ? SessionPersistenceRevision(`${file.revision}:${corpusRevision}`) : file.revision;
            pending.delete(header.id);
            snapshots.push({ header: { ...header }, formatStatus, revision, sizeBytes: file.sizeBytes });
        }
        for (const entry of pending.values())
            snapshots.push({ header: entry.header, revision: entry.revision });
        signal?.throwIfAborted();
        return snapshots;
    }
    /**
     * Report the optional operations this backend supports.
     * @returns `delete: true`.
     */
    capabilities() {
        return { delete: true };
    }
    /**
     * Claim the session in this process and take its kernel write lock without
     * waiting; a session with no stored directory takes only the claim.
     * @param id - the session to reserve.
     * @param options - optional cancellation.
     * @returns the held reservation.
     * @throws {SessionAlreadyOwnedError} when a writer or another reservation
     *   holds the session in this process, or another process holds its lock.
     * @throws {Error} when the selected log names a different session, which a
     *   case-insensitive filesystem produces for an id the caller mistyped.
     */
    async reserveDeletion(id, options) {
        options?.signal?.throwIfAborted();
        // The archive owner uses SessionPersistence itself. Resolve it on demand
        // to avoid a registration cycle. Check ownership under the writer lease.
        const archive = this.ctx.get('tavernArchivePurge');
        if (!archive)
            throw Error('酒馆会话目录尚未就绪，请稍后重试。');
        await this.ensureRootEncoding();
        options?.signal?.throwIfAborted();
        this.tracker.claimWrite(id);
        let lease;
        try {
            const resolved = await this.findLog(id, options?.signal);
            const dir = resolved === undefined ? undefined : dirname(resolved.currentPath);
            if (dir !== undefined)
                lease = await this.acquireLease(id, undefined, dir);
            // Directory lookup matches case-insensitively on some filesystems, so the
            // header decides which session this reservation may remove. An unreadable
            // header stays deletable: removal is the repair path for damaged logs.
            const stored = resolved === undefined ? undefined : await this.readListedHeader(resolved, options?.signal);
            if (stored !== undefined && stored.header.id !== id) {
                throw /* plain-error: Reserving a log that names another session is a caller defect. */ new Error(`session "${id}": deletion refused because the stored log names session "${stored.header.id}"`);
            }
            await archive.assertNativeDeletionAllowed(id);
            options?.signal?.throwIfAborted();
            const reservation = new JsonlSessionDeletionReservation(this.deletionOwner, id, dir, lease);
            this.tracker.adoptDeletion(reservation, id);
            return reservation;
        }
        catch (error) {
            throw await this.rollbackWriteClaim(id, lease, error, 'deletion reservation');
        }
    }
    /**
     * Remove one deletion residue directory. Residue is invisible to every
     * lookup, so a failed removal is only logged and a later listing retries it.
     * @param path - the residue directory.
     */
    async removeResidue(path) {
        try {
            await rm(path, { recursive: true, force: true });
        }
        catch (error) {
            this.deletionOwner.reportResidue(path, error);
        }
    }
    // --- handle-facing storage internals (package-private via the handle class below) ---
    /** Resolve and read one stored log, refusing loudly when the artifact is absent. */
    async requireStoredLog(id, signal, expectedRevision) {
        await this.tracker.closeCompletion(id);
        signal?.throwIfAborted();
        const selected = await this.findLog(id, signal);
        if (selected === undefined)
            throw new SessionPersistenceNotFoundError(id);
        if (selected.sourceVersion < SESSION_FORMAT_VERSION) {
            const sourceRevision = fileRevision(await stat(selected.sourcePath, { bigint: true }));
            signal?.throwIfAborted();
            if (expectedRevision !== undefined && expectedRevision !== sourceRevision) {
                throw new JsonlGenerationSourceChangedError(selected.sourcePath);
            }
            let preparation = this.migrationPreparations.get(id);
            if (preparation === undefined
                || preparation.sourcePath !== selected.sourcePath
                || preparation.sourceRevision !== sourceRevision) {
                const controller = new AbortController();
                const promise = this.loadStoredMigration(id, selected, sourceRevision, controller.signal);
                preparation = {
                    sourcePath: selected.sourcePath,
                    sourceRevision,
                    controller,
                    promise,
                    settled: false,
                    waiters: 0,
                };
                this.migrationPreparations.set(id, preparation);
                const created = preparation;
                const release = () => {
                    created.settled = true;
                    if (this.migrationPreparations.get(id) === created) {
                        this.migrationPreparations.delete(id);
                    }
                };
                void promise.then(release, release);
            }
            signal?.throwIfAborted();
            return this.waitForPreparation(id, preparation, signal);
        }
        if (selected.sourceVersion > SESSION_FORMAT_VERSION) {
            const header = await this.readGenerationHeader(selected, id, signal);
            /* v8 ignore else -- a readable future header is rejected inside readGenerationHeader. */
            if (header === undefined) {
                throw new SessionPersistenceCorruptionError(`session "${id}": stored log has a malformed header (raw log: ${selected.sourcePath})`, { cause: new Error('malformed Session header') });
            }
            /* v8 ignore next -- readGenerationHeader rejects every future version. */
            throw new SessionFormatUnsupportedError(`${sessionFormatVersionRefusal(id, selected.sourceVersion)} (raw log: ${selected.sourcePath})`, { kind: 'jsonl', path: selected.sourcePath });
        }
        const probe = fileRevision(await stat(selected.sourcePath, { bigint: true }));
        const memoized = this.coldLogMemo.get(id);
        if (memoized?.status === 'current' && memoized.revision === probe) {
            this.verifyStoredRelationships(memoized, selected.sourcePath);
            this.coldLogMemo.delete(id);
            this.coldLogMemo.set(id, memoized);
            return memoized;
        }
        const current = await readStableJsonlFile(selected.sourcePath, signal);
        return this.decodeStoredLog(selected.sourcePath, id, current.bytes, fileRevision(current.identity), signal);
    }
    /** Probe the memo and otherwise decode one historical generation under backend cancellation. */
    async loadStoredMigration(id, selected, sourceRevision, signal) {
        signal.throwIfAborted();
        const memoized = this.coldLogMemo.get(id);
        if (memoized?.status === 'prepared' && memoized.revision === sourceRevision) {
            try {
                await memoized.validateRelatedSources(signal);
            }
            catch (error) {
                // An abandoned read leaves the preparation intact, unlike a failed publish.
                signal.throwIfAborted();
                this.coldLogMemo.delete(id);
                throw this.generationFailure(id, selected, error);
            }
            this.coldLogMemo.delete(id);
            this.coldLogMemo.set(id, memoized);
            return memoized;
        }
        return this.prepareStoredMigration(id, selected, signal);
    }
    /** Await shared preparation for one caller and abort it only after its last waiter leaves. */
    async waitForPreparation(id, preparation, signal) {
        preparation.waiters += 1;
        try {
            return await waitWithAbort(preparation.promise, signal);
        }
        finally {
            preparation.waiters -= 1;
            if (preparation.waiters === 0 && !preparation.settled) {
                /* v8 ignore else -- a newer selected source may already own this id's preparation slot. */
                if (this.migrationPreparations.get(id) === preparation) {
                    this.migrationPreparations.delete(id);
                }
                preparation.controller.abort();
            }
        }
    }
    /** Decode one historical generation without publishing a successor. */
    async prepareStoredMigration(id, selected, signal) {
        let prepared;
        let validateRelatedSources;
        try {
            const children = async (checkSignal) => (await this.listArtifacts(checkSignal)).artifacts
                .filter(source => source.header.origin === 'subagent' && source.header.parentSession === id);
            const sources = await children(signal);
            const related = await prepareCatalogFacts(id, sources, this.compression, signal);
            for (const failure of related.failures) {
                this.ctx.logger.warn(`${this.name}: session "${id}" catalog retained a child with unknown descriptor (raw log: ${failure.path}): ${String(failure.error)}`);
            }
            const membership = sources.map(source => source.path).sort();
            // A cached preparation can serve another reader or a later publishing
            // writer. Each recheck belongs to that operation's lifetime.
            validateRelatedSources = async (checkSignal) => {
                const current = (await children(checkSignal)).map(source => source.path).sort();
                const before = new Set(membership);
                const after = new Set(current);
                const changed = current.find(path => !before.has(path)) ?? membership.find(path => !after.has(path));
                if (changed !== undefined)
                    throw new JsonlGenerationSourceChangedError(changed);
                await related.validate(checkSignal);
            };
            prepared = await prepareJsonlMigration({
                sourcePath: selected.sourcePath,
                sourceVersion: selected.sourceVersion,
                currentPath: selected.currentPath,
                compression: this.compression,
                format: {
                    ...this.generationFormat,
                    createRestore: header => createSessionFormatCatalogWithChildren(related.facts).createRestore(header, {
                        recovery: 'recoverable', validation: 'transformed',
                    }),
                },
                validateRelatedSources,
                verifyCurrentFile: verifyCurrentGenerationInWorker,
                validateHistoricalHeader: headerValue => this.validateSourceIdentity(selected, headerValue, id, signal),
                signal,
            });
        }
        catch (error) {
            throw this.generationFailure(id, selected, error);
        }
        const meta = this.currentHeader(prepared.artifact.header);
        assertStoredId(id, meta);
        const events = prepared.artifact.events;
        validateStoredEvents(meta, events, { kind: 'jsonl', path: selected.sourcePath });
        const stored = {
            status: 'prepared',
            validateRelatedSources,
            meta,
            ...freezeStoredEvents(events),
            tornTruncateTo: undefined,
            recoveredTail: [],
            inheritedEventCount: SessionLogOffset(prepared.artifact.inheritedEventCount),
            revision: fileRevision(prepared.sourceIdentity),
            publication: { source: selected, value: prepared },
        };
        this.memoizeStoredLog(id, stored);
        return stored;
    }
    /** Publish a prepared historical log before granting write access. */
    async publishStoredMigration(id, stored, signal) {
        const migration = stored.publication;
        let identity;
        try {
            identity = await migration.value.publish(signal);
        }
        catch (error) {
            /* v8 ignore else -- a newer preparation may have replaced this stale cache entry. */
            if (this.coldLogMemo.get(id) === stored)
                this.coldLogMemo.delete(id);
            throw this.generationFailure(id, migration.source, error);
        }
        const published = {
            status: 'current',
            relationshipVerifiedThrough: stored.events.length,
            meta: stored.meta,
            eventState: stored.eventState,
            events: stored.events,
            tornTruncateTo: stored.tornTruncateTo,
            recoveredTail: stored.recoveredTail,
            inheritedEventCount: stored.inheritedEventCount,
            revision: fileRevision(identity),
        };
        this.memoizeStoredLog(id, published);
        this.notifyFlushed(id);
        return published;
    }
    /** Translate generation-layer failures into the persistence seam's error vocabulary. */
    generationFailure(id, selected, error) {
        if (error instanceof JsonlGenerationUnsupportedMigrationError) {
            return new SessionFormatUnsupportedError(`${error.message}; source v${error.fromVersion} artifact remains unchanged (raw log: ${selected.sourcePath})`, { kind: 'jsonl', path: selected.sourcePath });
        }
        if (error instanceof JsonlGenerationSourceChangedError)
            return error;
        if (error instanceof SessionFormatUnsupportedError
            || error instanceof SessionPersistenceCorruptionError
            || isErrnoException(error)
            || error instanceof DOMException && error.name === 'AbortError')
            return error;
        return new SessionPersistenceCorruptionError(`session "${id}": stored log is corrupt: ${String(error)} (raw log: ${selected.sourcePath})`, { cause: error });
    }
    /**
     * Read, parse, and validate one stored log as the current logical prefix.
     * @param path - the artifact file to read.
     * @param expectedId - the session identity the artifact must carry.
     * @param signal - optional cancellation for the stat/read/decode work.
     * @returns the validated stored log with any torn-tail truncation point.
     */
    async readStoredLog(path, expectedId, signal) {
        signal?.throwIfAborted();
        const probe = fileRevision(await stat(path, { bigint: true }));
        const memoized = this.coldLogMemo.get(expectedId);
        if (memoized?.status === 'current' && memoized.revision === probe) {
            this.verifyStoredRelationships(memoized, path);
            this.coldLogMemo.delete(expectedId);
            this.coldLogMemo.set(expectedId, memoized);
            return memoized;
        }
        const { bytes, identity } = await readStableJsonlFile(path, signal);
        return this.decodeStoredLog(path, expectedId, bytes, fileRevision(identity), signal);
    }
    /** Validate the file we hold the write lease for, without searching unrelated projects. */
    async readStoredLogCut(header, previous) {
        const retained = previous && returnedStoredCuts.get(previous);
        if (retained?.meta.id === header.id && !this.coldLogMemo.has(header.id))
            this.memoizeStoredLog(header.id, retained);
        const path = logPath(this.root, header.cwd, header.id, this.compression);
        return ownedStoredCut(await this.readStoredLog(path, header.id));
    }
    /** Pending successful writes are checked only at the ordinary read boundary.
     * A failed read rolls back its relationship state, never the durable bytes;
     * a later end-seed may make the same accumulated tail readable. */
    verifyStoredRelationships(stored, path) {
        const cut = ownedStoredCut(stored);
        if (stored.relationshipVerifiedThrough === cut.length)
            return;
        try {
            const owner = storedEventCuts.get(stored).owner;
            owner.relationships.verify({ length: cut.length, at: seq => owner.events[seq] });
            stored.relationshipVerifiedThrough = cut.length;
        }
        catch (error) {
            throw new SessionPersistenceCorruptionError(`session "${stored.meta.id}": stored log is corrupt: ${String(error)} (raw log: ${path})`, { cause: error });
        }
    }
    /** Decode and memoize one already-stable current physical snapshot. */
    async decodeStoredLog(path, expectedId, buffer, revision, signal) {
        let parsed;
        try {
            if (this.compression === 'zstd') {
                parsed = await this.readZstdPrefix(buffer, signal);
            }
            else {
                signal?.throwIfAborted();
                const { meta, inheritedEventCount, events, committedBytes, relationships } = scanLog(buffer);
                signal?.throwIfAborted();
                parsed = {
                    meta,
                    inheritedEventCount,
                    events,
                    tornTruncateTo: committedBytes < buffer.byteLength ? committedBytes : undefined,
                    // A torn raw tail is one incomplete JSONL line; it holds no complete
                    // record to recover.
                    recoveredTail: [],
                    relationships,
                };
            }
        }
        catch (error) {
            signal?.throwIfAborted();
            // A parse-time format refusal predates any SessionHeader, so attach the
            // artifact this read actually refused; every other parse failure is
            // committed bytes the decoder cannot interpret — damage, classified for
            // the seam's stable error vocabulary.
            if (error instanceof SessionFormatUnsupportedError) {
                throw new SessionFormatUnsupportedError(`${error.message} (raw log: ${path})`, { kind: 'jsonl', path });
            }
            throw new SessionPersistenceCorruptionError(`session "${expectedId}": stored log is corrupt: ${String(error)} (raw log: ${path})`, { cause: error });
        }
        signal?.throwIfAborted();
        await this.assertStoredIdentity(path, SESSION_FORMAT_VERSION, parsed.meta, expectedId, signal);
        signal?.throwIfAborted();
        assertStoredId(expectedId, parsed.meta);
        const location = this.locate(parsed.meta);
        validateStoredEvents(parsed.meta, parsed.events, location);
        const { events, relationships, ...rest } = parsed;
        const stored = {
            status: 'current',
            relationshipVerifiedThrough: events.length,
            ...rest,
            ...freezeStoredEvents(events),
            revision,
        };
        storedEventCuts.set(stored, { owner: { identity: {}, events: [...events], relationships }, length: events.length });
        this.memoizeStoredLog(expectedId, stored);
        return stored;
    }
    /** Insert one parsed log into the bounded handoff cache. */
    memoizeStoredLog(id, stored) {
        this.coldLogMemo.delete(id);
        this.coldLogMemo.set(id, stored);
        for (const oldest of this.coldLogMemo.keys()) {
            if (this.coldLogMemo.size <= COLD_LOG_MEMO_MAX_ENTRIES)
                break;
            this.coldLogMemo.delete(oldest);
        }
    }
    /**
     * Resolve a session's current-generation log path.
     * @param id - the stored session to locate.
     * @param signal - optional cancellation for the directory scans.
     * @returns the current artifact path, or `undefined` while only a historical generation exists.
     */
    async resolveCurrentLog(id, signal) {
        await this.ensureRootEncoding();
        signal?.throwIfAborted();
        const selected = await this.findLog(id, signal);
        if (selected === undefined)
            return undefined;
        if (selected.sourceVersion === SESSION_FORMAT_VERSION)
            return selected.sourcePath;
        if (selected.sourceVersion < SESSION_FORMAT_VERSION)
            return undefined;
        const reason = sessionFormatVersionRefusal(id, selected.sourceVersion);
        throw new SessionFormatUnsupportedError(`${reason} (raw log: ${selected.sourcePath})`, { kind: 'jsonl', path: selected.sourcePath });
    }
    /**
     * Durably append one validated batch; lazily materializes on the first write.
     * @param header - the session's stored header.
     * @param events - the validated contiguous batch, in seq order.
     * @param isMaterialized - whether the session already has a durable artifact.
     * @param inheritedEventCount - the exact fork-inherited prefix length written into a materializing header line.
     */
    async persistBatch(header, events, isMaterialized, inheritedEventCount, previousCut) {
        const retained = previousCut && returnedStoredCuts.get(previousCut), previous = this.coldLogMemo.get(header.id) ?? (retained?.meta.id === header.id ? retained : undefined);
        this.coldLogMemo.delete(header.id);
        await this.ensureRootEncoding();
        for (const event of events)
            freezeStoredEvent(event);
        // Any pending authority construction is before I/O. Once fsync succeeds,
        // committing the known private tail only advances containers and stamps.
        const previousEvents = previous?.status === 'current' ? ownedStoredCut(previous) : undefined;
        let committed;
        if (isMaterialized) {
            const written = await this.appendLines(header, events);
            if (previous?.status === 'current' && previous.revision === written.before
                && previous.tornTruncateTo === undefined && !previous.recoveredTail.length
                && storedEventCuts.get(previous).owner.events.length === previousEvents.length) {
                const cut = storedEventCuts.get(previous);
                for (const event of events)
                    cut.owner.events.push(event);
                const length = previousEvents.length + events.length, snapshot = storedEventsSnapshot(cut.owner, length), stored = { status: 'current', meta: previous.meta, tornTruncateTo: undefined, recoveredTail: [],
                    inheritedEventCount: previous.inheritedEventCount, revision: written.after, eventState: 'shared-frozen',
                    relationshipVerifiedThrough: previous.relationshipVerifiedThrough,
                    get events() { return snapshot.events; } };
                storedEventCuts.set(stored, { owner: cut.owner, length });
                this.memoizeStoredLog(header.id, stored);
                committed = ownedStoredCut(stored);
            }
        }
        else {
            const materializedMeta = await this.materialize(header, inheritedEventCount, events);
            this.tracker.materialized(header.id);
            const revision = fileRevision(await stat(logPath(this.root, header.cwd, header.id, this.compression), { bigint: true })), frozen = { eventState: 'shared-frozen', events: Object.freeze([...events]) }, stored = { status: 'current', meta: materializedMeta, tornTruncateTo: undefined,
                recoveredTail: [], inheritedEventCount, revision, relationshipVerifiedThrough: 0, ...frozen };
            this.memoizeStoredLog(header.id, stored);
            committed = ownedStoredCut(stored);
        }
        this.notifyFlushed(header.id);
        return committed;
    }
    /**
     * Materialize a header-only artifact for an explicitly durable empty session.
     * @param header - the session's stored header.
     * @param inheritedEventCount - the exact fork-inherited prefix length written into the header line.
     */
    async persistHeader(header, inheritedEventCount) {
        this.coldLogMemo.delete(header.id);
        await this.ensureRootEncoding();
        await this.materialize(header, inheritedEventCount, []);
        this.tracker.materialized(header.id);
        this.notifyFlushed(header.id);
    }
    /**
     * Truncate a torn physical tail durably before this session's first new append.
     * @param header - the session's stored header.
     * @param truncateTo - the byte offset the artifact is truncated to.
     */
    async truncateTornTail(header, truncateTo) {
        this.coldLogMemo.delete(header.id);
        await this.repair(header, truncateTo);
        this.ctx.logger.warn(`${this.name}: session "${header.id}" recovered from a torn tail; incomplete tail bytes were discarded`);
    }
    /**
     * Whether this process still tracks a created-but-unmaterialized session.
     * @param id - the session to test.
     * @returns true while the pending entry exists.
     */
    hasPendingSession(id) {
        return this.tracker.hasPending(id);
    }
    /**
     * Release one handle's backend bookkeeping on close.
     * @param handle - the closing handle.
     * @param materialized - whether the session reached durable storage.
     */
    releaseHandle(handle, materialized) {
        this.tracker.release(handle, materialized);
    }
    /**
     * Acquire the session directory's kernel write lock; the kernel holds it
     * until the handle's close releases the descriptor, including on process death.
     * @param id - the session the lock guards.
     * @param cwd - header cwd used to derive the directory for a fresh session.
     * @param dir - the resolved directory of an existing artifact, when known.
     * @returns the held lock.
     */
    acquireLease(id, cwd, dir = sessionDir(this.root, cwd, id)) {
        return SessionWriteLease.acquire(dir, id);
    }
    /**
     * Acquire the cross-process write lock for a materializing created session,
     * called by its handle immediately before the first log bytes publish.
     * @param header - the session's stored header (its cwd derives the directory).
     * @returns the held lock.
     */
    async acquireWriteLease(header) {
        // Refuse an opposite-encoding artifact before the lock's mkdir publishes
        // the session directory — the last moment the directory can be absent.
        await this.rejectOppositeArtifact(header.cwd, header.id);
        return this.acquireLease(header.id, header.cwd);
    }
    /** Decode complete frames and retain complete JSONL records from a torn final frame. */
    async readZstdPrefix(buffer, signal) {
        signal?.throwIfAborted();
        const { frames, tornStart } = scanZstdFrames(buffer);
        signal?.throwIfAborted();
        if (frames.length === 0)
            throw new Error('empty or header-less Zstandard session log');
        const decoder = createZstdFrameDecoder();
        let yieldDeadline = performance.now() + ZSTD_DECODE_YIELD_INTERVAL_MS;
        try {
            const decodedFrames = decoder.decode(buffer, frames);
            signal?.throwIfAborted();
            const headerFrame = decodedFrames.next();
            signal?.throwIfAborted();
            /* v8 ignore next -- a non-empty structural frame list makes the decoder yield its first frame or throw. */
            if (headerFrame.done)
                throw new Error('empty or header-less Zstandard session log');
            assertZstdHeaderFrame(headerFrame.value);
            const scanner = new SessionLogScanner(headerFrame.value);
            let remainingFrames = frames.length - 1;
            for (const plaintext of decodedFrames) {
                signal?.throwIfAborted();
                scanner.write(plaintext);
                remainingFrames -= 1;
                if (remainingFrames > 0 && performance.now() >= yieldDeadline) {
                    await scheduler.yield();
                    signal?.throwIfAborted();
                    yieldDeadline = performance.now() + ZSTD_DECODE_YIELD_INTERVAL_MS;
                }
            }
            signal?.throwIfAborted();
            const complete = scanner.checkpoint();
            if (complete.committedBytes !== complete.inputBytes) {
                throw new Error('corrupt Zstandard session log: complete frame contains a torn JSONL record');
            }
            if (tornStart === undefined) {
                const prefix = scanner.finish();
                return {
                    meta: prefix.meta,
                    inheritedEventCount: prefix.inheritedEventCount,
                    events: prefix.events,
                    tornTruncateTo: undefined,
                    recoveredTail: [],
                    relationships: prefix.relationships,
                };
            }
            // A torn final frame's append never resolved, but complete JSONL records
            // already flushed into it are real emitted events: recover them, and let
            // the write path truncate the torn bytes and rewrite them durably.
            let recoveredPlaintext = Buffer.alloc(0);
            try {
                signal?.throwIfAborted();
                recoveredPlaintext = await decompressZstdPrefix(buffer.subarray(tornStart));
            }
            catch {
                /* v8 ignore next -- decoder failure plus concurrent abort is timing-dependent */
                if (signal?.aborted)
                    signal.throwIfAborted();
                // A structurally incomplete final frame may end before Node's decoder
                // can emit any plaintext; the complete prior frames remain recoverable.
            }
            signal?.throwIfAborted();
            scanner.write(recoveredPlaintext);
            const prefix = scanner.finish();
            return {
                meta: prefix.meta,
                inheritedEventCount: prefix.inheritedEventCount,
                events: prefix.events,
                tornTruncateTo: tornStart,
                recoveredTail: prefix.events.slice(complete.eventCount),
                relationships: prefix.relationships,
            };
        }
        catch (error) {
            /* v8 ignore next -- decoder failure plus concurrent abort is timing-dependent */
            if (signal?.aborted)
                signal.throwIfAborted();
            throw error;
        }
        finally {
            decoder.close();
        }
    }
    /** Enumerate selected physical generations without interpreting their headers or bodies. */
    async listGenerations(signal) {
        const sources = [];
        // A complete directory scan already checks the root's encoding. Only the
        // first such scan also examines tombstoned directories for mixed encodings.
        const firstScan = this.rootEncodingCheck === undefined;
        if (this.rootEncodingCheck)
            await this.rootEncodingCheck;
        for (const project of await this.listProjectDirs(signal)) {
            const dirs = await this.listSessionDirs(project, signal);
            for await (const selected of readSessionFiles(dirs, dir => this.resolveGenerationInDirectory(dir, signal, firstScan))) {
                if (selected !== undefined && selected !== 'purged')
                    sources.push(selected);
            }
        }
        this.rootEncodingCheck ??= Promise.resolve();
        return sources;
    }
    async listArtifacts(signal) {
        const sources = await this.listGenerations(signal);
        const previous = this.listedHeaders;
        const listed = new Map();
        const files = new Map();
        const artifacts = [];
        const ids = new Set();
        const rows = readSessionFiles(sources, async (selected) => {
            const path = selected.sourcePath;
            const file = await sessionFileMetadata(path, signal);
            files.set(path, file);
            if (!file)
                return undefined;
            const memo = previous.get(path);
            const metadata = memo?.revision === file.revision ? memo.metadata : await this.readListedHeader(selected, signal);
            listed.set(path, { revision: file.revision, metadata });
            if (metadata)
                return { ...metadata, path, sourceVersion: selected.sourceVersion };
        });
        for await (const row of rows) {
            if (!row)
                continue;
            const { header } = row;
            if (ids.has(header.id)) {
                throw new Error(`duplicate JSONL session id "${header.id}" appears in multiple project directories`);
            }
            ids.add(header.id);
            artifacts.push(row);
        }
        signal?.throwIfAborted();
        this.listedHeaders = listed;
        return { files, artifacts };
    }
    async readListedHeader(selected, signal) {
        try {
            return await this.readGenerationHeader(selected, undefined, signal);
        }
        catch (error) {
            if (error instanceof SessionFormatUnsupportedError || error instanceof SessionPersistenceCorruptionError)
                return undefined;
            throw error;
        }
    }
    /** Read and translate one selected generation header without inspecting its body. */
    async readGenerationHeader(selected, expectedId, signal) {
        let first;
        try {
            first = this.compression === 'zstd'
                ? await this.readFirstZstdLine(selected.sourcePath, signal)
                : await this.readFirstLine(selected.sourcePath, signal);
        }
        catch (error) {
            signal?.throwIfAborted();
            if (isENOENT(error))
                return undefined;
            throw error;
        }
        signal?.throwIfAborted();
        if (first === undefined)
            return undefined;
        let value;
        try {
            value = JSON.parse(first);
        }
        catch {
            return undefined;
        }
        assertNoRetiredHeaderFields(value);
        const result = sessionFormatCatalog.readHeader(value);
        if ('storedVersion' in result && result.storedVersion !== selected.sourceVersion) {
            throw new Error(`session generation filename identifies v${selected.sourceVersion}, `
                + `but its header identifies v${result.storedVersion}`);
        }
        if (result.status === 'unsupported') {
            const physicalId = String(value.id);
            let reason = result.reason;
            /* v8 ignore else -- released historical header migrations cannot refuse after physical decoding. */
            if (result.storedVersion > SESSION_FORMAT_VERSION) {
                reason = sessionFormatVersionRefusal(physicalId, result.storedVersion);
            }
            throw new SessionFormatUnsupportedError(`${reason} (raw log: ${selected.sourcePath})`, { kind: 'jsonl', path: selected.sourcePath });
        }
        if (result.status === 'malformed')
            return undefined;
        const header = this.currentHeader(result.header);
        await this.assertStoredIdentity(selected.sourcePath, selected.sourceVersion, header, expectedId, signal);
        return { header, formatStatus: result.status };
    }
    /** Convert format-catalog string identities to current branded Session metadata. */
    currentHeader(header) {
        /* v8 ignore next 3 -- readable catalog results are restored to its configured current version. */
        if (header.version !== SESSION_FORMAT_VERSION) {
            throw new Error(`format catalog returned non-current logical header v${header.version}`);
        }
        return {
            version: SESSION_FORMAT_VERSION,
            id: makeSessionId(header.id),
            createdAt: header.createdAt,
            ...(header.cwd === undefined ? {} : { cwd: header.cwd }),
            ...(header.parentSession === undefined
                ? {}
                : { parentSession: makeSessionId(header.parentSession) }),
            isSeeded: header.isSeeded,
            ...(header.origin === undefined ? {} : { origin: header.origin }),
            delegationDepth: header.delegationDepth,
            ...(header.agentPreset === undefined ? {} : { agentPreset: header.agentPreset }),
        };
    }
    // --- materialization / append / repair (file mechanics) ---
    /** Atomically write the header line + first batch (temp-write, fsync, publish). */
    async materialize(meta, inheritedEventCount, events) {
        const project = projectDir(this.root, meta.cwd);
        const dir = sessionDir(this.root, meta.cwd, meta.id);
        const finalPath = logPath(this.root, meta.cwd, meta.id, this.compression);
        await this.rejectOppositeArtifact(meta.cwd, meta.id);
        const { content, storedMeta } = await this.encodeMaterialization(meta, inheritedEventCount, events);
        /* v8 ignore next -- native Windows coverage exercises this platform dispatch; Linux covers the POSIX peer */
        if (process.platform === 'win32') {
            await this.materializeWin32(project, dir, finalPath, meta.id, content);
        }
        else {
            await this.materializePosix(project, dir, finalPath, meta.id, content);
        }
        return storedMeta;
    }
    /* v8 ignore start -- Windows uses the Win32 durable-publish path; POSIX coverage exercises this peer. */
    async materializePosix(project, dir, finalPath, id, content) {
        await mkdir(this.root, { recursive: true, mode: 0o700 });
        await this.syncDirPosix(dirname(this.root));
        await mkdir(project, { recursive: true, mode: 0o700 });
        await this.syncDirPosix(this.root);
        await mkdir(dir, { recursive: true, mode: 0o700 });
        await this.syncDirPosix(project);
        await this.rejectExistingLog(finalPath, id);
        const tmp = await this.writeSyncedTempFile(finalPath, content);
        // Publish via link()+unlink(), NOT rename(): link fails with EEXIST if the
        // final path already exists, so two processes materializing the same id
        // concurrently cannot clobber each other. rename() would silently overwrite.
        let linked = false;
        try {
            if (process.platform === 'android')
                await publishNoReplace(tmp, finalPath);
            else
                await link(tmp, finalPath);
            linked = true;
        }
        finally {
            // Remove an unpublished temp on failure. After publication, defer cleanup
            // until the directory entry is durable so cleanup cannot reject a live log.
            /* v8 ignore next -- link failure is the TOCTOU/IO race guarded above; not reachable in test */
            if (!linked)
                await rm(tmp, { force: true });
        }
        // link() succeeded — the log is published. fsync the directory so the new
        // entry survives a power loss: the new link is not crash-durable until the
        // parent directory's metadata is synced.
        await this.syncDirPosix(dir);
        // Best-effort temp cleanup: the log is already published and durable, so a
        // failure to remove the redundant temp hard link must NOT reject the
        // append. Swallow only the rm failure; nothing else of consequence runs here.
        try {
            await rm(tmp, { force: true });
        }
        catch {
            /* v8 ignore next -- redundant temp link; publish already durable, rm failure is an unreachable IO edge */
        }
    }
    /* v8 ignore stop */
    /* v8 ignore start -- native Windows coverage exercises this integration path */
    async materializeWin32(project, dir, finalPath, id, content) {
        await ensureDurableDirectoryWin32(this.root);
        await ensureDurableDirectoryWin32(project);
        await ensureDurableDirectoryWin32(dir);
        await this.rejectExistingLog(finalPath, id);
        const tmp = await this.writeSyncedTempFile(finalPath, content);
        try {
            await publishNewFileWin32(tmp, finalPath);
        }
        catch (error) {
            await rm(tmp, { force: true });
            throw error;
        }
    }
    /* v8 ignore stop */
    async rejectExistingLog(finalPath, id) {
        // Never publish over an existing committed log: materialize is the first
        // write of a session the backend believes is new. A file here means a
        // different session shares this id on disk — reject loudly. (create already
        // guards the create path, so this is unreachable-in-practice TOCTOU
        // defense.)
        /* v8 ignore next 3 -- create guards collisions before materialize; this is a TOCTOU backstop */
        if (await this.resolveGenerationInDirectory(dirname(finalPath)) !== undefined) {
            throw new Error(`refusing to materialize "${id}": a log already exists on disk (open it instead)`);
        }
    }
    async writeSyncedTempFile(finalPath, content) {
        const tmp = `${finalPath}.${randomBytes(6).toString('hex')}.tmp`;
        const handle = await open(tmp, 'wx', 0o600);
        try {
            await handle.writeFile(content);
            await handle.sync();
        }
        finally {
            await handle.close();
        }
        return tmp;
    }
    /** Encode the header and first batch without combining their frame boundaries. */
    async encodeMaterialization(meta, inheritedEventCount, events) {
        const line = toHeaderLine(meta, meta.isSeeded ? inheritedEventCount : undefined), header = JSON.stringify(line) + '\n', storedMeta = fromHeaderLine(line).meta;
        if (events.length === 0) {
            return { content: this.compression === 'none' ? header : await compressZstdFrame(header), storedMeta };
        }
        const body = eventLines(events) + '\n';
        if (this.compression === 'none')
            return { content: header + body, storedMeta };
        const headerFrame = await compressZstdFrame(header);
        const eventFrame = await compressZstdFrame(body);
        return { content: Buffer.concat([headerFrame, eventFrame]), storedMeta };
    }
    /** Encode one durable append batch in the configured physical representation. */
    async encodeEventBatch(events) {
        const body = eventLines(events) + '\n';
        return this.compression === 'zstd' ? compressZstdFrame(body) : body;
    }
    /** fsync a POSIX directory so a just-created/renamed entry is crash-durable. */
    /* v8 ignore start -- Windows uses write-through namespace operations; POSIX coverage exercises directory fsync. */
    async syncDirPosix(dir) {
        const handle = await open(dir, 'r');
        try {
            await handle.sync();
        }
        finally {
            await handle.close();
        }
    }
    /* v8 ignore stop */
    /**
     * Append and fsync event lines. On a partial write or sync failure, restore the
     * previous size before rethrowing because the unchanged cursor will retry the
     * batch; leaving partial bytes would create duplicate sequence numbers.
     */
    async appendLines(meta, events) {
        const content = await this.encodeEventBatch(events);
        const path = logPath(this.root, meta.cwd, meta.id, this.compression);
        const handle = await open(path, 'a');
        let closed = false;
        const closeAppendHandle = async () => {
            if (closed)
                return;
            closed = true;
            await handle.close();
        };
        try {
            const beforeIdentity = await handle.stat({ bigint: true }), before = Number(beforeIdentity.size);
            try {
                await handle.writeFile(content);
                await handle.sync();
                const afterIdentity = await handle.stat({ bigint: true });
                return { before: fileRevision(beforeIdentity), after: fileRevision(afterIdentity) };
            }
            catch (error) {
                try {
                    await closeAppendHandle();
                    await this.rollbackAppend(path, before);
                }
                catch (rollbackError) {
                    throw new AggregateError([error, rollbackError], `failed to roll back append to "${path}"`);
                }
                throw error;
            }
        }
        finally {
            await closeAppendHandle();
        }
    }
    async rollbackAppend(path, size) {
        const handle = await open(path, 'r+');
        try {
            await handle.truncate(size);
            await handle.sync();
        }
        finally {
            await handle.close();
        }
    }
    /** Truncate the log file to `offset` bytes and fsync (discard the crash tail). */
    async repair(meta, offset) {
        const path = logPath(this.root, meta.cwd, meta.id, this.compression);
        await truncate(path, offset);
        const handle = await open(path, 'r+');
        try {
            await handle.sync();
        }
        finally {
            await handle.close();
        }
    }
    // --- discovery helpers ---
    /**
     * Read the first newline-terminated line of a file without loading the whole
     * file. Returns undefined if the file is empty or has no complete first line.
     * Reads in bounded chunks so a huge log costs only the header read.
     */
    async readFirstLine(path, signal) {
        signal?.throwIfAborted();
        const handle = await open(path, 'r');
        try {
            signal?.throwIfAborted();
            const chunks = [];
            const buf = Buffer.alloc(8192);
            for (;;) {
                signal?.throwIfAborted();
                const { bytesRead } = await handle.read(buf, 0, buf.length, null);
                signal?.throwIfAborted();
                if (bytesRead === 0)
                    return undefined; // EOF with no newline → no complete line
                const slice = buf.subarray(0, bytesRead);
                const nl = slice.indexOf(0x0a);
                if (nl !== -1) {
                    if (!chunks.length)
                        return slice.toString('utf8', 0, nl);
                    chunks.push(slice.subarray(0, nl));
                    return Buffer.concat(chunks).toString('utf8');
                }
                chunks.push(Buffer.from(slice));
            }
        }
        finally {
            await handle.close();
        }
    }
    /** Read only the header frame; compression failures reject as corruption, while I/O and cancellation propagate. */
    async readFirstZstdLine(path, signal) {
        signal?.throwIfAborted();
        const handle = await open(path, 'r');
        try {
            let content;
            for (;;) {
                const chunk = Buffer.allocUnsafe(8192);
                const { bytesRead } = await handle.read(chunk, 0, chunk.length, null);
                signal?.throwIfAborted();
                if (bytesRead === 0)
                    return undefined;
                const bytes = chunk.subarray(0, bytesRead);
                content = content ? Buffer.concat([content, bytes]) : bytes;
                try {
                    const first = scanZstdFrames(content, 1).frames[0];
                    if (first === undefined)
                        continue;
                    const plaintext = zstdDecompressSync(content.subarray(first.start, first.end));
                    signal?.throwIfAborted();
                    assertZstdHeaderFrame(plaintext);
                    return plaintext.subarray(0, -1).toString('utf8');
                }
                catch (error) {
                    /* v8 ignore next -- decoder failure plus concurrent abort is timing-dependent */
                    if (signal?.aborted)
                        signal.throwIfAborted();
                    throw new SessionPersistenceCorruptionError(`corrupt Zstandard session log: header frame failed validation: ${String(error)} (raw log: ${path})`, { cause: error });
                }
            }
        }
        finally {
            await handle.close();
        }
    }
    /** Select the numerically highest canonical generation in one Session directory. */
    async resolveGenerationInDirectory(dir, signal, checkPurgedEncoding = false) {
        signal?.throwIfAborted();
        let entries;
        try {
            entries = await readdir(dir, { withFileTypes: true });
        }
        catch (error) {
            if (isENOENT(error))
                return undefined;
            throw error;
        }
        signal?.throwIfAborted();
        const marker = entries.find(entry => entry.name === PURGED_CONVERSATION_MARKER);
        if (marker) {
            if (!marker.isFile())
                throw new Error('SESSION_PURGE_MARKER_INVALID');
            if (!checkPurgedEncoding)
                return 'purged';
        }
        const generations = [];
        const opposite = [];
        for (const entry of entries) {
            const version = parseGenerationLogFilename(entry.name, this.compression);
            if (version !== undefined) {
                generations.push({ path: join(dir, entry.name), version });
                continue;
            }
            if (parseGenerationLogFilename(entry.name, this.oppositeCompression()) !== undefined) {
                opposite.push(join(dir, entry.name));
            }
        }
        if (opposite.length > 0)
            throw this.encodingMismatch(opposite[0]);
        if (marker)
            return 'purged';
        const latest = generations.sort((left, right) => right.version - left.version)[0];
        if (latest === undefined)
            return undefined;
        return {
            sourcePath: latest.path,
            sourceVersion: latest.version,
            currentPath: join(dir, generationLogFilename(sessionFormatCatalog.currentVersion, this.compression)),
        };
    }
    /** Find the unique authoritative generation for an id across project directories. */
    async findLog(id, signal) {
        const found = await this.findSessionDirectory(id, signal);
        return found?.selected === 'purged' ? undefined : found?.selected;
    }
    async findSessionDirectory(id, signal) {
        const matches = [];
        for (const project of await this.listProjectDirs(signal)) {
            signal?.throwIfAborted();
            await this.rejectLegacyFlatArtifact(project, id, signal);
            signal?.throwIfAborted();
            const dir = join(project, encodeSegment(id));
            const selected = await this.resolveGenerationInDirectory(dir, signal);
            if (selected !== undefined)
                matches.push({ dir, selected });
        }
        if (matches.length > 1) {
            throw new Error(`duplicate JSONL session id "${id}" appears in multiple project directories`);
        }
        signal?.throwIfAborted();
        return matches[0];
    }
    /** Require an existing configured root to be a readable directory. */
    assertUsableRoot() {
        try {
            readdirSync(this.root);
        }
        catch (error) {
            if (isENOENT(error))
                return;
            throw error;
        }
    }
    /** Reject metadata that does not identify the selected physical log. */
    async assertStoredIdentity(path, storedVersion, meta, expectedId, signal) {
        signal?.throwIfAborted();
        if (expectedId !== undefined && meta.id !== expectedId) {
            throw new Error(`corrupt session log "${path}": requested id "${expectedId}" does not match header id "${meta.id}"`);
        }
        let expectedPath;
        try {
            expectedPath = generationLogPath(this.root, meta.cwd, meta.id, storedVersion, this.compression);
        }
        catch (error) {
            throw new Error(`corrupt session log "${path}": header id cannot name a storage path`, { cause: error });
        }
        if (path !== expectedPath && !await this.sameFile(path, expectedPath, signal)) {
            throw new Error(`corrupt session log "${path}": header id "${meta.id}" and cwd identify "${expectedPath}"`);
        }
        signal?.throwIfAborted();
    }
    /** Validate a supported historical header against the selected source path. */
    validateSourceIdentity(selected, headerValue, expectedId, signal) {
        const result = sessionFormatCatalog.readHeader(headerValue);
        if (result.status !== 'current' && result.status !== 'migration-required')
            return;
        return this.assertStoredIdentity(selected.sourcePath, selected.sourceVersion, this.currentHeader(result.header), expectedId, signal);
    }
    /**
     * Whether two path spellings resolve to the same physical file. This admits
     * case aliases on case-insensitive filesystems without weakening identity
     * checks on case-sensitive stores.
     */
    async sameFile(path, expectedPath, signal) {
        signal?.throwIfAborted();
        try {
            const [actual, expected] = await Promise.all([realpath(path), realpath(expectedPath)]);
            signal?.throwIfAborted();
            return actual === expected;
        }
        catch (error) {
            signal?.throwIfAborted();
            /* v8 ignore else -- non-ENOENT realpath failures require an external permission or I/O fault */
            if (isENOENT(error))
                return false;
            /* v8 ignore next -- non-ENOENT realpath failures are external I/O faults, propagated unchanged */
            throw error;
        }
    }
    /** The human-readable project directories under the configured root. */
    async listProjectDirs(signal) {
        try {
            signal?.throwIfAborted();
            const entries = await readdir(this.root, { withFileTypes: true });
            signal?.throwIfAborted();
            return entries
                .filter(e => e.isDirectory() && !e.name.startsWith(DURABLE_MKDIR_STAGING_PREFIX))
                .map(e => join(this.root, e.name));
        }
        catch (error) {
            // Only an absent root means no sessions; rethrow every other I/O failure.
            if (isENOENT(error))
                return [];
            throw error;
        }
    }
    /** List session-owned directories and reject the obsolete flat-file layout. */
    async listSessionDirs(project, signal) {
        signal?.throwIfAborted();
        let entries;
        try {
            entries = await readdir(project, { withFileTypes: true });
        }
        catch (error) {
            if (isENOENT(error))
                return [];
            throw error;
        }
        signal?.throwIfAborted();
        const legacy = entries.find(entry => entry.isFile() && (entry.name.endsWith('.jsonl') || entry.name.endsWith('.jsonl.zstd')));
        if (legacy !== undefined)
            throw this.legacyLayout(join(project, legacy.name));
        const dirs = [];
        for (const entry of entries) {
            if (!entry.isDirectory())
                continue;
            const path = join(project, entry.name);
            // Residue of an interrupted or in-flight deletion is removed, never listed.
            if (isDeletionResidue(entry.name))
                await this.removeResidue(path);
            else
                dirs.push(path);
        }
        return dirs;
    }
    /** Reject a root that already belongs to the other physical encoding. */
    ensureRootEncoding() {
        this.rootEncodingCheck ??= this.checkRootEncoding();
        return this.rootEncodingCheck;
    }
    async checkRootEncoding() {
        for (const project of await this.listProjectDirs()) {
            const dirs = await this.listSessionDirs(project);
            for await (const incompatible of readSessionFiles(dirs, dir => this.findOppositeGenerationInDirectory(dir))) {
                if (incompatible !== undefined)
                    throw this.encodingMismatch(incompatible);
            }
        }
    }
    async rejectLegacyFlatArtifact(project, id, signal) {
        signal?.throwIfAborted();
        const encoded = encodeSegment(id);
        for (const compression of ['zstd', 'none']) {
            const path = join(project, encoded + logSuffix(compression));
            const artifactExists = await this.exists(path);
            signal?.throwIfAborted();
            if (artifactExists)
                throw this.legacyLayout(path);
        }
    }
    async rejectOppositeArtifact(cwd, id) {
        const path = await this.findOppositeGenerationInDirectory(sessionDir(this.root, cwd, id));
        if (path !== undefined)
            throw this.encodingMismatch(path);
    }
    /** Return the highest canonical generation encoded with the other configured suffix. */
    async findOppositeGenerationInDirectory(dir) {
        let entries;
        try {
            entries = await readdir(dir, { withFileTypes: true });
        }
        catch (error) {
            if (isENOENT(error))
                return undefined;
            throw error;
        }
        const generations = [];
        for (const entry of entries) {
            const version = parseGenerationLogFilename(entry.name, this.oppositeCompression());
            if (version !== undefined)
                generations.push({ name: entry.name, version });
        }
        const latest = generations.sort((left, right) => right.version - left.version)[0];
        return latest === undefined ? undefined : join(dir, latest.name);
    }
    oppositeCompression() {
        return this.compression === 'zstd' ? 'none' : 'zstd';
    }
    encodingMismatch(path) {
        return new Error(`session artifact ${JSON.stringify(path)} uses ${logSuffix(this.oppositeCompression())}, `
            + `but this backend is configured for compression ${JSON.stringify(this.compression)}; `
            + 'use a separate root or select the matching compression mode');
    }
    legacyLayout(path) {
        return new Error(`session artifact ${JSON.stringify(path)} uses the unsupported flat-file layout; `
            + 'use a separate root or move it into a project/session directory before loading');
    }
    async exists(path) {
        try {
            const handle = await open(path, 'r');
            await handle.close();
            return true;
        }
        catch (error) {
            // Only ENOENT means absent. A permission/I/O error must surface rather
            // than letting load or collision checks proceed under false absence.
            /* v8 ignore else -- Windows reports file-valued parents as ENOENT; POSIX covers direct ENOTDIR. */
            if (isENOENT(error)) {
                // Windows reports ENOENT, not ENOTDIR, for `regular-file/child`, so it
                // alone verifies the immediate parent to keep a blocked session
                // directory a storage fault. POSIX open already reported ENOTDIR before
                // this point, where the extra stat would only cost a syscall per probe.
                /* v8 ignore next -- native Windows coverage exercises this platform dispatch; POSIX reports ENOTDIR from open */
                if (process.platform === 'win32')
                    await this.assertLogParentAllowsAbsence(path);
                return false;
            }
            /* v8 ignore next -- Windows repairs ENOTDIR from ENOENT above; POSIX covers direct ENOTDIR. */
            throw error;
        }
    }
    /* v8 ignore start -- native Windows coverage exercises this repair; POSIX open reports ENOTDIR before this point. */
    async assertLogParentAllowsAbsence(path) {
        try {
            const parent = dirname(path);
            const info = await stat(parent);
            if (info.isDirectory())
                return;
            const error = new Error(`ENOTDIR: parent path exists but is not a directory: ${parent}`);
            error.code = 'ENOTDIR';
            error.path = parent;
            throw error;
        }
        catch (error) {
            if (isENOENT(error))
                return;
            throw error;
        }
    }
}
// Mount only after registering the required edit vocabulary on the Session store.
export const inject = ['nexttavernMessageEdits'];
export const name = 'nexttavern-session-persistence-jsonl';
export const Config = z.object({
    root: z.string().required(),
    compression: JsonlCompressionSchema,
});
/**
 * Mount persistence with live routing and handles retained through the
 * consumer unloads triggered by removing this provider. Consumers must own
 * cleanup in their injecting scope; concurrent root disposal is not ordered.
 * @param ctx - the owning plugin context.
 * @param config - the storage root, physical encoding, and listing concurrency.
 * @returns resolves when the service is ready.
 */
export async function apply(ctx, config) {
    let service;
    // Keep this generator synchronous so thenable disposers are registered as functions, not awaited.
    ctx.effect(function* () {
        const tracker = new JsonlBackendTracker(name);
        let persistence;
        // Disposers run in reverse: the service, then handles, whose final writes may notify, then this drain.
        yield () => { persistence?.drainFlushed(); };
        yield tracker.install(ctx);
        service = ctx.plugin({
            name: 'nexttavern-session-persistence-jsonl-service',
            apply(serviceCtx) {
                persistence = new JsonlSessionPersistence(serviceCtx, config, tracker);
            },
        });
        yield service.dispose;
    }, 'session-persistence-jsonl resources');
    await service.await();
}
export default { name, inject, Config, apply };
