// Generated from runtime/alpha3/compat/storage-json/src/scoped-domain.ts; edit the TypeScript source.
import { StorageError } from '@deepseek-ai/dsh-storage';
const noop = () => { };
/** Owns the indexed addresses, lease lifetimes and one ordered durable write chain. */
export class ScopedPerRecordDomain {
    unit;
    tables = new Map();
    leases = new Set();
    loads = new Set();
    chain = Promise.resolve();
    disposal;
    closed = false;
    failure;
    constructor(options, unit, addresses, onChanged) {
        this.unit = unit;
        this.name = options.name;
        this.readUnleased = options.readUnleased === true;
        const host = {
            domain: options.name,
            unit,
            readUnleased: this.readUnleased,
            assertReadable: () => this.assertReadable(),
            enqueue: job => this.enqueue(job),
            emit: change => {
                try {
                    onChanged(change);
                }
                catch {
                    // Observers run after commit and cannot turn a durable change into a failed write.
                }
            },
        };
        for (const [name, spec] of Object.entries(options.tables)) {
            this.tables.set(name, new ScopedTable(host, name, spec.valueSchema, addresses.get(name) ?? []));
        }
    }
    name;
    readUnleased;
    table(name) {
        return this.resolveTable(name);
    }
    acquire() {
        this.assertAccepting();
        const selectionsByTable = new Map();
        const lease = {
            load: async (selections) => {
                this.assertAccepting();
                if (!this.leases.has(lease))
                    throw new StorageError('closed', `domain '${this.name}' lease is released`);
                const selected = new Map();
                for (const selection of selections) {
                    const table = this.resolveTable(selection.table);
                    let scope = selectionsByTable.get(table);
                    if (!scope) {
                        scope = table.createSelection();
                        selectionsByTable.set(table, scope);
                    }
                    let rows = selected.get(table);
                    if (!rows) {
                        rows = new Set();
                        selected.set(table, rows);
                    }
                    table.select(scope, selection, rows);
                }
                const load = this.hydrate(lease, selected);
                this.loads.add(load);
                try {
                    await load;
                }
                finally {
                    this.loads.delete(load);
                }
            },
            release: () => {
                if (!this.leases.delete(lease))
                    return;
                for (const [table, scope] of selectionsByTable)
                    table.release(scope);
                selectionsByTable.clear();
            },
        };
        this.leases.add(lease);
        return lease;
    }
    close() {
        this.disposal ??= this.runClose();
        return this.disposal;
    }
    async runClose() {
        // Allow in-flight loads and queued writes to finish while the unit is valid.
        await Promise.allSettled([this.chain, ...this.loads]);
        this.closed = true;
        for (const lease of this.leases)
            lease.release();
        await this.unit.close();
    }
    resolveTable(name) {
        const table = this.tables.get(name);
        if (!table)
            throw new Error(`domain '${this.name}' declares no table '${name}'`);
        return table;
    }
    async hydrate(lease, selected) {
        // Limit each scope to one read buffer. Overlapping scopes share a row's in-flight read.
        for (const [table, rows] of selected) {
            for (const row of rows) {
                if (!this.leases.has(lease))
                    return;
                const loading = table.hydrate(row);
                if (loading)
                    await loading;
            }
        }
    }
    assertAccepting() {
        if (this.disposal)
            throw new StorageError('closed', `domain '${this.name}' is closed`);
        this.assertReadable();
    }
    assertReadable() {
        if (this.closed)
            throw new StorageError('closed', `domain '${this.name}' is closed`);
        if (this.failure)
            throw this.failure;
    }
    enqueue(job) {
        if (this.disposal)
            return Promise.reject(new StorageError('closed', `domain '${this.name}' is closed`));
        const result = this.chain.then(async () => {
            this.assertReadable();
            try {
                return await job();
            }
            catch (error) {
                if (error instanceof StorageError && error.code === 'unknown-state')
                    this.failure = error;
                throw error;
            }
        });
        this.chain = result.then(noop, noop);
        return result;
    }
}
class ScopedTable {
    host;
    name;
    schema;
    rows = new Map();
    orderedKeys;
    selections = new Set();
    nextOrder = 0;
    constructor(host, name, schema, keys) {
        this.host = host;
        this.name = name;
        this.schema = schema;
        for (const key of keys)
            this.rows.set(key, { key, order: this.nextOrder++ });
        // Prefix scopes use ranges on this address index; table iteration follows insertion order.
        this.orderedKeys = [...this.rows.keys()].sort();
    }
    get(key) {
        this.host.assertReadable();
        const row = this.rows.get(key);
        return row && this.value(row);
    }
    versionOf(key, value) {
        this.host.assertReadable();
        const row = this.rows.get(key);
        if (!row || value === undefined || (row.resident ? row.resident.value : row.borrowed?.deref()) !== value)
            return;
        return row.version ??= {};
    }
    hasVersion(key, version) {
        this.host.assertReadable();
        return this.rows.get(key)?.version === version;
    }
    keys() {
        this.host.assertReadable();
        return [...this.rows.keys()][Symbol.iterator]();
    }
    *keysPrefix(prefix) {
        this.host.assertReadable();
        for (const row of this.withPrefix(prefix))
            yield row.key;
    }
    entries() {
        this.host.assertReadable();
        return this.iterate([...this.rows.values()]);
    }
    entriesPrefix(prefixes) {
        this.host.assertReadable();
        const rows = new Set();
        for (const prefix of typeof prefixes === 'string' ? [prefixes] : prefixes) {
            for (const row of this.withPrefix(prefix))
                rows.add(row);
        }
        return this.iterate([...rows].sort((a, b) => a.order - b.order));
    }
    iterate(rows) {
        const entries = this.readEntries(rows);
        return this.host.readUnleased ? entries : [...entries][Symbol.iterator]();
    }
    *readEntries(rows) {
        for (const row of rows) {
            if (this.rows.get(row.key) !== row)
                continue;
            const value = this.value(row);
            if (value !== undefined)
                yield [row.key, value];
        }
    }
    put(key, value) {
        return this.host.enqueue(async () => {
            const row = this.rows.get(key);
            const previous = row && this.value(row);
            await this.store(key, value, this.rows.get(key), previous);
        });
    }
    retainExisting(sourceKey, targetKey, value) {
        const version = this.versionOf(sourceKey, value);
        if (!version)
            return Promise.resolve(false);
        return this.host.enqueue(async () => {
            if (this.rows.has(targetKey) || this.versionOf(sourceKey, value) !== version)
                return false;
            const result = await this.host.unit.retainRecord(this.name, sourceKey, targetKey);
            if (result === 'occupied')
                await this.discoverOccupied(targetKey);
            if (result !== 'linked')
                return false;
            this.publishNew(targetKey, value);
            return true;
        });
    }
    retainPublished(sourceKey, targetKey) {
        if (!this.host.readUnleased)
            return Promise.resolve(false);
        return this.host.enqueue(async () => {
            if (!this.rows.has(sourceKey))
                return false;
            const result = await this.host.unit.retainRecord(this.name, sourceKey, targetKey);
            if (result === 'unavailable')
                return false;
            if (result === 'occupied' && !await this.host.unit.sameRetainedRecord(this.name, sourceKey, targetKey)) {
                if (!this.rows.has(targetKey))
                    await this.discoverOccupied(targetKey);
                return false;
            }
            if (!this.rows.has(targetKey)) {
                const row = this.add(targetKey);
                // Observers that only track the immutable address need no body read.
                const table = this;
                this.host.emit({ domain: this.host.domain, table: this.name, key: targetKey, operation: 'put',
                    get value() { return table.value(row); },
                });
            }
            return true;
        });
    }
    putIfAbsent(key, value) {
        return this.host.enqueue(async () => {
            if (this.rows.has(key))
                return false;
            if (!await this.host.unit.putRecordIfAbsent(this.name, key, value)) {
                await this.discoverOccupied(key);
                return false;
            }
            this.publishNew(key, value);
            return true;
        });
    }
    publishNew(key, value) {
        this.remember(this.add(key), value);
        this.emit(key, 'put', value);
    }
    async discoverOccupied(key) {
        const raw = await this.host.unit.readRecord(this.name, key);
        if (raw === undefined)
            return;
        this.publishNew(key, this.parse(key, raw));
    }
    update(key, update) {
        return this.host.enqueue(async () => {
            const row = this.rows.get(key);
            const current = row && this.value(row);
            if (!row || current === undefined) {
                throw Object.assign(new Error(`domain '${this.host.domain}' table '${this.name}' has no record '${key}' to update`), { code: 'missing-key' });
            }
            const value = update(current);
            await this.store(key, value, row, current);
            return value;
        });
    }
    delete(key) {
        return this.deleteMany([key]).then(count => count === 1);
    }
    deleteMany(keys) {
        return this.host.enqueue(async () => {
            const rows = [];
            const reads = [];
            for (const key of new Set(keys)) {
                const row = this.rows.get(key);
                if (!row)
                    continue;
                rows.push(row);
                if (row.loading)
                    reads.push(row.loading);
            }
            if (!rows.length)
                return 0;
            // Finish reads already underway and hold later reads behind the delete. A staged
            // rename can temporarily make a document disappear even when the batch rolls back.
            const deletion = Promise.allSettled(reads).then(async () => {
                const present = rows.filter(row => this.rows.get(row.key) === row);
                if (!present.length)
                    return 0;
                await this.host.unit.deleteRecords(this.name, present.map(row => row.key));
                for (const row of present)
                    this.remove(row);
                for (const row of present)
                    this.emit(row.key, 'deleted');
                return present.length;
            }).finally(() => {
                for (const row of rows)
                    row.deleting = undefined;
            });
            const settled = deletion.then(noop, noop);
            for (const row of rows)
                row.deleting = settled;
            return deletion;
        });
    }
    purgeMany(keys) {
        return this.host.enqueue(async () => {
            if (!keys.length)
                return this.host.unit.syncPurgeDirectory(this.name);
            for (const key of new Set(keys)) {
                const row = this.rows.get(key);
                const purge = Promise.resolve(row?.loading).catch(noop).then(async () => {
                    await this.host.unit.purgeRecord(this.name, key, () => {
                        if (row && this.rows.get(key) === row) {
                            this.remove(row);
                            this.emit(key, 'deleted');
                        }
                    });
                });
                if (row)
                    row.deleting = purge.then(noop, noop);
                try {
                    await purge;
                }
                finally {
                    if (row)
                        row.deleting = undefined;
                }
            }
        });
    }
    createSelection() {
        const scope = { exact: new Set(), prefixes: new Set(), rows: new Set() };
        this.selections.add(scope);
        return scope;
    }
    select(scope, selection, selected) {
        if ('key' in selection) {
            scope.exact.add(selection.key);
            const row = this.rows.get(selection.key);
            if (row) {
                this.pin(scope, row);
                selected.add(row);
            }
        }
        else {
            scope.prefixes.add(selection.prefix);
            for (const row of this.withPrefix(selection.prefix)) {
                this.pin(scope, row);
                selected.add(row);
            }
        }
    }
    release(scope) {
        this.selections.delete(scope);
        for (const row of scope.rows) {
            row.pins?.delete(scope);
            if (!row.pins?.size) {
                row.pins = undefined;
                if (!row.replacing)
                    row.resident = undefined;
            }
        }
        scope.rows.clear();
    }
    hydrate(row) {
        if (!row.pins || row.resident)
            return;
        if (row.deleting)
            return row.deleting.then(() => this.hydrate(row));
        const borrowed = row.borrowed?.deref();
        if (borrowed) {
            row.resident = { value: borrowed };
            return;
        }
        return row.loading ??= this.read(row).finally(() => { row.loading = undefined; });
    }
    async read(row) {
        const raw = await this.host.unit.readRecord(this.name, row.key);
        if (!row.pins || row.resident)
            return;
        if (raw === undefined) {
            this.remove(row);
            return;
        }
        this.remember(row, this.parse(row.key, raw));
    }
    parse(key, raw) {
        try {
            return this.schema.parse(raw);
        }
        catch (cause) {
            throw Object.assign(new Error(`domain '${this.host.domain}' table '${this.name}' has an invalid record '${key}'`, { cause }), { code: 'invalid-record' });
        }
    }
    value(row) {
        if (row.resident)
            return row.resident.value;
        if (!this.host.readUnleased) {
            throw Object.assign(new Error(`domain '${this.host.domain}' table '${this.name}' record '${row.key}' is not resident`), { code: 'ROLEPLAY_RECORD_NOT_RESIDENT' });
        }
        const borrowed = row.borrowed?.deref();
        if (borrowed)
            return borrowed;
        const raw = this.host.unit.readRecordSync(this.name, row.key, Boolean(row.deleting));
        if (raw === undefined) {
            if (!row.deleting)
                this.remove(row);
            return undefined;
        }
        const value = this.parse(row.key, raw);
        this.remember(row, value);
        return value;
    }
    remember(row, value) {
        if (row.pins || row.replacing)
            row.resident = { value };
        if (this.host.readUnleased)
            row.borrowed = typeof value === 'object' && value !== null ? new WeakRef(value) : undefined;
    }
    pin(scope, row) {
        (row.pins ??= new Set()).add(scope);
        scope.rows.add(row);
    }
    async store(key, value, current, previous) {
        // Keep the last committed value available if another lease arrives during the write.
        if (current) {
            current.replacing = true;
            current.resident ??= { value: previous };
        }
        try {
            await this.host.unit.putRecord(this.name, key, value);
            const row = current ?? this.add(key);
            row.version = undefined;
            this.remember(row, value);
            this.emit(key, 'put', value);
        }
        finally {
            if (current) {
                current.replacing = undefined;
                if (!current.pins)
                    current.resident = undefined;
            }
        }
    }
    emit(key, operation, value) {
        const address = { domain: this.host.domain, table: this.name, key };
        this.host.emit(operation === 'put' ? { ...address, operation, value } : { ...address, operation });
    }
    add(key) {
        const row = { key, order: this.nextOrder++ };
        this.rows.set(key, row);
        this.orderedKeys.splice(this.lowerBound(key), 0, key);
        for (const scope of this.selections) {
            if (scope.exact.has(key)) {
                this.pin(scope, row);
                continue;
            }
            for (const prefix of scope.prefixes) {
                if (!key.startsWith(prefix))
                    continue;
                this.pin(scope, row);
                break;
            }
        }
        return row;
    }
    remove(row) {
        if (this.rows.get(row.key) !== row)
            return;
        this.rows.delete(row.key);
        this.orderedKeys.splice(this.lowerBound(row.key), 1);
        for (const scope of row.pins ?? [])
            scope.rows.delete(row);
        row.pins = undefined;
        row.resident = undefined;
        row.borrowed = undefined;
    }
    *withPrefix(prefix) {
        for (let i = this.lowerBound(prefix); i < this.orderedKeys.length; i++) {
            const key = this.orderedKeys[i];
            if (!key.startsWith(prefix))
                return;
            yield this.rows.get(key);
        }
    }
    lowerBound(key) {
        let lo = 0, hi = this.orderedKeys.length;
        while (lo < hi) {
            const mid = Math.floor((lo + hi) / 2);
            if (this.orderedKeys[mid] < key)
                lo = mid + 1;
            else
                hi = mid;
        }
        return lo;
    }
}
