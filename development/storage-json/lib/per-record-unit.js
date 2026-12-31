// Generated from runtime/alpha3/compat/storage-json/src/per-record-unit.ts; edit the TypeScript source.
/**
 * One opened JSON unit in `per-record` layout: the unit is a directory at
 * `dir`, holding one document per record under `<dir>/<table>/<key>.json`
 * plus `global.json` for the global slot. The directory is the state — this
 * unit holds NO in-memory state of its own: `loadAll` re-reads the tree and
 * every write is one durable file operation. The domain layer owns the live
 * in-memory tables (seeded by the open-time `loadAll`) and serializes writes
 * through its write chain, so this unit never mutates memory and needs no
 * rollback. If a replacement is already visible but its directory could not
 * be synced, the unit and its domain reject further operations until reopen.
 *
 * Per-record contract: a record document that is malformed or stamped with a
 * version outside the accepted set (the descriptor's current version plus
 * its `compatibleVersions`) reads as an absent record — one bad or stale
 * file never bricks the whole unit, and an unaccepted version stamp discards
 * the record instead of migrating it. Record keys become path segments, so
 * they must be path-safe (`[a-zA-Z0-9_-]+`); an unsafe key rejects at write.
 *
 * Legacy bootstrap: when the new tree has no declared table or global document, a legacy
 * whole-unit file `<root>/<name>.json` (the pre-per-record layout) seeds
 * per-record documents, provided its stored unit version is in the accepted
 * set — a legacy file stamped with any other version is left alone and reads
 * as the empty unit. A declared table directory, even empty, or a declared
 * global document suppresses bootstrap for the whole unit. The
 * legacy file is never changed or deleted.
 * @module @deepseek-ai/dsh-storage-json/src/per-record-unit
 */
import { link, lstat, readFile, readdir, rename, rm, unlink } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { StorageError } from '@deepseek-ai/dsh-storage';
import { fsyncDirectory, writeAtomic } from './atomic.js';
import { parseRecord, serializeRecord } from './format.js';
/** Keys become path segments in this layout; this set is path-safe on every OS. */
const SAFE_KEY_RE = /^[a-zA-Z0-9_-]+$/;
/**
 * Open one `per-record`-layout unit under `root`: the unit directory is
 * `<root>/<name>/`. Loads lazily on the first `loadAll` — this unit holds no
 * state, so opening touches nothing on the medium.
 * @param descriptor - Static identity and shape of the unit.
 * @param root - Absolute backend root directory.
 * @param onClose - Backend callback releasing the unit's open-slot.
 * @returns the opened unit.
 */
// oxlint-disable-next-line typescript/require-await -- async keeps both openers' call sites uniform
export async function openPerRecordUnit(descriptor, root, onClose) {
    return new PerRecordJsonUnit(descriptor, join(root, descriptor.name), onClose);
}
/**
 * Read every record document under the unit directory: each declared table's
 * `<key>.json` files plus `global.json`. A missing directory is the empty
 * unit (materialization defers to the first write); a foreign document
 * (missing, malformed, or stamped with an unaccepted version) reads as an absent
 * record, per the per-record contract.
 * @param descriptor - Static identity and shape of the unit.
 * @param dir - Absolute unit directory path.
 * @returns the authoritative state reconstructed from the tree.
 */
async function loadPerRecordState(descriptor, dir) {
    const versions = acceptedStamps(descriptor);
    // Tavern snapshots repeat the same long card, lore and prompt text across
    // rows. Share equal strings while loading this domain. Record objects, their
    // JSON values and the on-disk format keep their existing ownership.
    const sharedText = descriptor.name === 'roleplay' ? new Map() : undefined;
    const state = emptyPerRecordState(descriptor);
    const layout = await discoverPerRecordLayout(descriptor, dir);
    if (!layout.tables.length && !layout.global) {
        await bootstrapLegacyUnit(descriptor, dir, state);
        return state;
    }
    // Serialize tables too, so one loadAll does not overlap record read/parse
    // buffers across the domain. The returned snapshot still retains every row.
    for (const table of layout.tables) {
        await loadTableRecords(state.tables.get(table), versions, join(dir, table), sharedText);
    }
    if (layout.global)
        state.global = (await readRecord(join(dir, 'global.json'), versions)) ?? null;
    return state;
}
function emptyPerRecordState(descriptor) {
    return { version: descriptor.version, global: null,
        tables: new Map(descriptor.tables.map(table => [table, new Map()])) };
}
async function readDirectory(dir) {
    try {
        return await readdir(dir, { withFileTypes: true });
    }
    catch (error) {
        if (error.code !== 'ENOENT')
            throw error;
        return [];
    }
}
async function discoverPerRecordLayout(descriptor, dir) {
    const tables = [];
    let global = false;
    for (const entry of await readDirectory(dir)) {
        if (entry.isDirectory() && descriptor.tables.includes(entry.name))
            tables.push(entry.name);
        else if (entry.name === 'global.json' && descriptor.hasGlobal)
            global = true;
    }
    return { tables, global };
}
/** The version stamps this unit reads as its own: current plus declared compatible versions. */
function acceptedStamps(descriptor) {
    return [descriptor.version, ...descriptor.compatibleVersions ?? []];
}
/**
 * Bootstrap an empty per-record tree from a legacy whole-unit file
 * (`<root>/<name>.json`, the pre-per-record layout). Every declared-table
 * record is copied into a current-version document, while the legacy file is
 * retained unchanged. A missing, foreign (another unit's name), malformed,
 * or non-unit legacy file is left alone, and so is one whose stored unit
 * version is outside the accepted set — migrating records the owner never
 * vouched for would stamp them with the current version and turn a
 * discardable stale cache into schema failures at the domain layer. Other
 * read failures propagate.
 * @param descriptor - Static identity and shape of the unit.
 * @param dir - The per-record unit directory (`<root>/<name>`).
 * @param state - The empty tree state; bootstrapped records are added.
 */
async function bootstrapLegacyUnit(descriptor, dir, state) {
    const legacyPath = join(dirname(dir), `${descriptor.name}.json`);
    let text;
    try {
        text = await readFile(legacyPath, 'utf8');
    }
    catch (error) {
        if (error.code !== 'ENOENT')
            throw error;
        return;
    }
    // The legacy document is runtime data: only `unit.name`, `unit.version`,
    // and the tables map shape are checked here — the record values are
    // migrated as-is and the domain layer's schemas judge them.
    let document;
    try {
        document = JSON.parse(text);
    }
    catch {
        return; // Malformed legacy file: not ours to interpret or delete.
    }
    if (document.unit?.name !== descriptor.name)
        return;
    const stamped = document.unit.version;
    if (typeof stamped !== 'number' || !acceptedStamps(descriptor).includes(stamped))
        return;
    const tables = document.tables;
    if (typeof tables !== 'object' || tables === null)
        return;
    const recordsByTable = tables;
    for (const [table, records] of Object.entries(recordsByTable)) {
        const target = state.tables.get(table);
        if (target === undefined)
            continue;
        for (const [key, value] of Object.entries(records)) {
            const path = join(dir, table, `${key}.json`);
            await writeAtomic(path, serializeRecord(descriptor.version, value, descriptor.name), true);
            target.set(key, value);
        }
    }
}
/**
 * Read one declared table's record documents into `records`.
 */
async function loadTableRecords(records, versions, dir, sharedText) {
    for (const key of await candidateRecordKeys(dir)) {
        const record = await readRecord(join(dir, `${key}.json`), versions);
        if (record !== undefined)
            records.set(key, sharedText ? shareRecordText(record, sharedText) : record);
    }
}
async function candidateRecordKeys(dir) {
    const keys = [];
    for (const file of await readDirectory(dir)) {
        if (!file.name.endsWith('.json'))
            continue;
        const key = file.name.slice(0, -'.json'.length);
        if (SAFE_KEY_RE.test(key))
            keys.push(key);
    }
    return keys;
}
function shareRecordText(record, shared) {
    function reuse(text) {
        // Short values do little for resident memory relative to the index size.
        if (text.length < 256)
            return text;
        const previous = shared.get(text);
        if (previous !== undefined)
            return previous;
        shared.set(text, text);
        return text;
    }
    if (typeof record === 'string')
        return reuse(record);
    if (record === null || typeof record !== 'object')
        return record;
    const pending = [record];
    while (pending.length) {
        const row = pending.pop();
        for (const key of Object.keys(row)) {
            const value = row[key];
            if (typeof value === 'string')
                row[key] = reuse(value);
            else if (value !== null && typeof value === 'object')
                pending.push(value);
        }
    }
    return record;
}
// An absent result retires the address in a scoped domain. A sharing
// violation or I/O error must leave it available for the next read.
async function readRecord(path, versions) {
    try {
        return parseRecord(await readFile(path, 'utf8'), versions);
    }
    catch (error) {
        if (error.code !== 'ENOENT')
            throw error;
        return undefined;
    }
}
/**
 * One opened `per-record`-layout unit. Stateless by design: the directory is
 * the medium, the domain layer owns the live memory, and each method here is
 * a single durable file operation. Write ordering belongs to the caller (the
 * domain layer's write chain), exactly like the `single`-layout unit.
 */
export class PerRecordJsonUnit {
    descriptor;
    dir;
    onClose;
    closed = false;
    unusable;
    /** In-flight durable writes; close() drains them before releasing the unit. */
    inFlight = new Set();
    constructor(descriptor, dir, onClose) {
        this.descriptor = descriptor;
        this.dir = dir;
        this.onClose = onClose;
    }
    /** Re-read the tree: the directory is the authoritative state. */
    async loadAll() {
        this.assertOpen();
        const state = await loadPerRecordState(this.descriptor, this.dir);
        const tables = {};
        for (const [table, records] of state.tables) {
            tables[table] = Object.fromEntries(records);
        }
        return { tables, global: state.global };
    }
    /** Discover existing record addresses without opening their document bodies.
     * Stale or malformed candidate records still read as absent by exact key. */
    async indexRecords() {
        this.assertOpen();
        const { tables, global } = await discoverPerRecordLayout(this.descriptor, this.dir);
        if (!tables.length && !global) {
            const state = emptyPerRecordState(this.descriptor);
            await bootstrapLegacyUnit(this.descriptor, this.dir, state);
            return { tables: new Map([...state.tables].map(([name, rows]) => [name, [...rows.keys()]])), global: state.global };
        }
        const keys = new Map(this.descriptor.tables.map(table => [table, []]));
        for (const table of tables)
            keys.set(table, await candidateRecordKeys(this.tableDir(table)));
        const value = global ? await readRecord(join(this.dir, 'global.json'), acceptedStamps(this.descriptor)) : undefined;
        return { tables: keys, global: value ?? null };
    }
    /** Open an existing document only after its consumer has selected the key. */
    async readRecord(table, key) {
        this.assertOpen();
        assertSafeKey(this.descriptor.name, key);
        return readRecord(join(this.tableDir(table), `${key}.json`), acceptedStamps(this.descriptor));
    }
    readRecordSync(table, key, deleting = false) {
        this.assertOpen();
        assertSafeKey(this.descriptor.name, key);
        const path = join(this.tableDir(table), `${key}.json`);
        const versions = acceptedStamps(this.descriptor);
        try {
            // On the supported Node 24 build, decoding the returned Buffer avoids
            // the cost of fs's direct UTF-8 string path on large roleplay records.
            return parseRecord(readFileSync(path).toString('utf8'), versions);
        }
        catch (error) {
            if (error.code !== 'ENOENT')
                throw error;
            if (!deleting)
                return undefined;
            try {
                return parseRecord(readFileSync(`${path}.deleting`).toString('utf8'), versions);
            }
            catch (stagedError) {
                if (stagedError.code !== 'ENOENT')
                    throw stagedError;
                return undefined;
            }
        }
    }
    /** Durably replace one record: its own document, atomically. */
    async putRecord(table, key, value) {
        this.assertOpen();
        assertSafeKey(this.descriptor.name, key);
        await this.tracked(this.writeDocument(join(this.tableDir(table), `${key}.json`), value));
    }
    /** Only the unit's ordered writer can publish here. Check physical presence
     * as well as its in-memory index before the atomic replacement writer. */
    putRecordIfAbsent(table, key, value) {
        this.assertOpen();
        assertSafeKey(this.descriptor.name, key);
        const path = join(this.tableDir(table), `${key}.json`);
        return this.tracked((async () => {
            try {
                await lstat(path);
                return false;
            }
            catch (error) {
                if (error.code !== 'ENOENT')
                    throw error;
            }
            try {
                await this.writeDocument(path, value);
            }
            catch (error) {
                await this.rollbackInsertedDocument(path, error);
            }
            return true;
        })());
    }
    /** Publish a second name for an existing document. All later puts replace the inode. */
    retainRecord(table, sourceKey, targetKey) {
        this.assertOpen();
        assertSafeKey(this.descriptor.name, sourceKey);
        assertSafeKey(this.descriptor.name, targetKey);
        const dir = this.tableDir(table);
        return this.tracked(this.linkDocument(dir, sourceKey, targetKey));
    }
    async sameRetainedRecord(table, sourceKey, targetKey) {
        this.assertOpen();
        assertSafeKey(this.descriptor.name, sourceKey);
        assertSafeKey(this.descriptor.name, targetKey);
        const dir = this.tableDir(table);
        try {
            const [source, target] = await Promise.all([
                lstat(join(dir, sourceKey + '.json'), { bigint: true }),
                lstat(join(dir, targetKey + '.json'), { bigint: true }),
            ]);
            return source.isFile() && target.isFile() && source.dev === target.dev && source.ino === target.ino;
        }
        catch (error) {
            if (error.code !== 'ENOENT')
                throw error;
            return false;
        }
    }
    async linkDocument(dir, sourceKey, targetKey) {
        const target = join(dir, targetKey + '.json');
        try {
            await link(join(dir, sourceKey + '.json'), target);
        }
        catch (error) {
            // Unsupported volumes and files at their link-count limit use the ordinary writer.
            const code = error.code;
            if (code === 'EEXIST')
                return 'occupied';
            // Android app storage can deny hard links even within the same directory.
            // Keep desktop EACCES visible; the existing copy path handles Android.
            if (process.platform === 'android' && code === 'EACCES')
                return 'unavailable';
            if (code && ['ENOENT', 'EXDEV', 'EMLINK', 'ENOSYS', 'ENOTSUP', 'EOPNOTSUPP', 'EPERM'].includes(code))
                return 'unavailable';
            throw error;
        }
        try {
            await fsyncDirectory(dir);
        }
        catch (error) {
            await this.rollbackInsertedDocument(target, error);
        }
        return 'linked';
    }
    async rollbackInsertedDocument(path, cause) {
        try {
            await unlinkIfPresent(path);
            await fsyncDirectory(dirname(path));
        }
        catch (rollbackError) {
            if (rollbackError.code !== 'ENOENT') {
                throw new StorageError('unknown-state', `unit '${this.descriptor.name}' could not restore a failed record insertion; its state is unknown`, { cause: new AggregateError([cause, rollbackError], 'record insertion and rollback failed') });
            }
        }
        // A create-only address has no previous document. A synced unlink
        // restored its exact prior state, even if the rename had succeeded.
        throw cause instanceof StorageError && cause.code === 'unknown-state' ? cause.cause : cause;
    }
    /** Durably delete one record. Idempotent: a missing key is a no-op. */
    deleteRecord(table, key) {
        return this.deleteRecords(table, [key]);
    }
    /**
     * Durably delete many records as one batch. Documents are renamed out of the
     * readable set first; only after the whole batch is staged are the staged
     * copies unlinked. A failure while staging restores the documents it moved,
     * so a rejection normally leaves the batch unapplied. If that restoration
     * itself fails, the readable or durable state is unknown: the unit rejects with
     * `unknown-state` and every later operation on it rejects, while `close`
     * still releases it. Staged directory changes are synced before cleanup on
     * POSIX, so a resolved deletion remains absent after a crash. Cleanup residue
     * is not readable (`open` reads `*.json` documents only).
     */
    async deleteRecords(table, keys) {
        this.assertOpen();
        const dir = this.tableDir(table);
        const unique = [...new Set(keys)];
        for (const key of unique)
            assertSafeKey(this.descriptor.name, key);
        // Track staging, restoration, and cleanup together so close() drains them.
        await this.tracked(this.removeDocuments(dir, unique));
    }
    /** Purge an exact address once its caller has committed a durable purge intent. */
    async purgeRecord(table, key, removed) {
        this.assertOpen();
        assertSafeKey(this.descriptor.name, key);
        const dir = this.tableDir(table);
        const path = join(dir, `${key}.json`);
        await this.tracked((async () => {
            // Remove any old staging residue first. If that fails, the readable
            // document is still available to locate the record on retry.
            await unlinkIfPresent(`${path}.deleting`);
            await unlinkIfPresent(path);
            removed();
            await syncPurgedDirectory(dir);
        })());
    }
    /** Finish a purge when a prior unlink has already removed its discoverable address. */
    async syncPurgeDirectory(table) {
        this.assertOpen();
        await this.tracked(syncPurgedDirectory(this.tableDir(table)));
    }
    /**
     * Remove one batch's documents under a single tracked promise.
     * @param dir - Declared table directory.
     * @param keys - Validated, de-duplicated record keys.
     */
    async removeDocuments(dir, keys) {
        const staged = [];
        try {
            for (const key of keys) {
                const from = join(dir, `${key}.json`);
                const to = `${from}.deleting`;
                try {
                    await rename(from, to);
                }
                catch (error) {
                    if (error.code === 'ENOENT')
                        continue;
                    throw error;
                }
                staged.push({ from, to });
            }
            if (staged.length > 0)
                await fsyncDirectory(dir);
        }
        catch (error) {
            const restoreFailures = [];
            for (const { from, to } of staged) {
                try {
                    await rename(to, from);
                }
                catch (restoreError) {
                    restoreFailures.push(restoreError);
                }
            }
            if (staged.length > 0) {
                try {
                    await fsyncDirectory(dir);
                }
                catch (restoreError) {
                    restoreFailures.push(restoreError);
                }
            }
            if (restoreFailures.length === 0)
                throw error;
            throw new StorageError('unknown-state', `unit '${this.descriptor.name}' could not restore a failed batch delete; its state is unknown`, { cause: new AggregateError([error, ...restoreFailures], 'batch delete failed and restoration failed') });
        }
        // The renames already removed the batch from the readable set; unlinking is
        // cleanup, and a failed unlink leaves an unreadable file rather than an entry.
        await Promise.allSettled(staged.map(({ to }) => rm(to, { force: true })));
    }
    /**
     * Move one record's document aside as `<key>.json.bak.<YYYYMMDDHHmm>`. The
     * moved file no longer ends in `.json`, so every later read ignores it; the
     * bytes stay on disk for inspection. A same-minute backup of the same
     * key overwrites the previous backup (the newer bytes are the ones worth
     * keeping).
     */
    async backupRecord(table, key) {
        this.assertOpen();
        assertSafeKey(this.descriptor.name, key);
        const path = join(this.tableDir(table), `${key}.json`);
        const moved = `${path}.bak.${backupStamp(new Date())}`;
        await this.tracked(rename(path, moved));
        return moved;
    }
    /** Durably replace the global singleton. Only valid when declared. */
    async setGlobal(value) {
        this.assertOpen();
        if (!this.descriptor.hasGlobal) {
            throw new Error(`unit '${this.descriptor.name}' does not declare a global slot`);
        }
        await this.tracked(this.writeDocument(join(this.dir, 'global.json'), value));
    }
    /* jscpd:ignore-start -- the two unit classes are standalone; the drain/guard lifecycle mirrors the shared KvUnit contract */
    /** Drain in-flight writes and release the unit. Idempotent. */
    async close() {
        if (this.closed) {
            await Promise.allSettled(this.inFlight);
            return;
        }
        this.closed = true;
        await Promise.allSettled(this.inFlight);
        this.onClose();
    }
    assertOpen() {
        if (this.closed) {
            throw new StorageError('closed', `unit '${this.descriptor.name}' is closed`);
        }
        if (this.unusable)
            throw this.unusable;
    }
    /* jscpd:ignore-end */
    /** Resolve a declared table's directory; an undeclared table is a caller bug and throws. */
    tableDir(table) {
        if (!this.descriptor.tables.includes(table)) {
            throw new Error(`unit '${this.descriptor.name}' does not declare table '${table}'`);
        }
        return join(this.dir, table);
    }
    /** Durably replace one document, creating its parent directory. */
    async writeDocument(path, value) {
        const { version, name } = this.descriptor;
        await writeAtomic(path, serializeRecord(version, value, name), true);
    }
    /** Track one durable write so close() drains it. */
    tracked(write) {
        this.inFlight.add(write);
        // Swallow only on the tracking branch: the caller still awaits `write`
        // itself, so rejections stay observed exactly once.
        write.catch((error) => {
            if (error instanceof StorageError && error.code === 'unknown-state')
                this.unusable = error;
        }).finally(() => this.inFlight.delete(write));
        return write;
    }
}
/** Local-time `YYYYMMDDHHmm` suffix for backed-up documents. */
function backupStamp(now) {
    const pad = (value) => String(value).padStart(2, '0');
    return `${String(now.getFullYear())}${pad(now.getMonth() + 1)}${pad(now.getDate())}${pad(now.getHours())}${pad(now.getMinutes())}`;
}
/** Reject a record key that would be unsafe as a path segment. */
function assertSafeKey(unit, key) {
    if (!SAFE_KEY_RE.test(key)) {
        throw new Error(`unit '${unit}': per-record key '${key}' is not path-safe (must match ${SAFE_KEY_RE})`);
    }
}
async function syncPurgedDirectory(dir) {
    try {
        await fsyncDirectory(dir);
    }
    catch (error) {
        if (error.code !== 'ENOENT')
            throw error;
    }
}
async function unlinkIfPresent(path) {
    try {
        await unlink(path);
    }
    catch (error) {
        if (error.code !== 'ENOENT')
            throw error;
    }
}
