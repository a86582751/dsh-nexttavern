// Generated from runtime/alpha3/src/core/roleplay-mvu-schema-frozen-prefix-input.ts; edit the TypeScript source.
/** Owns the bounded table inputs of one successful schema prefix validation.
 * The closed reader can replay facts; it cannot publish or create a hot owner. */
import { recordSha256 } from './roleplay-data.js';
import { publishedRecordSha256 } from './roleplay-input-state.js';
import { freezeMvuSchemaInheritanceData, mvuSchemaPrefixClosureKey, readMvuSchemaDerivedPublication, mvuSchemaDerivedBasisKey, mvuSchemaPrefixStorageScope } from './roleplay-mvu-schema-derived-types.js';
import { createImmutableDescriptorValidator, isOwnedImmutableDescriptorData } from './roleplay-mvu-schema-descriptor-data.js';
import { schemaCompletionKey, schemaDispatchKey, schemaEpochKey, schemaUnavailableKey } from './roleplay-mvu-schema-journal.js';
import { withTavernLock } from './tavern-task-support.js';
function matchesPrefix(key, prefix) {
    return prefix === undefined || (typeof prefix === 'string' ? key.startsWith(prefix) : prefix.some(part => key.startsWith(part)));
}
function readTablePrefix(table, prefix) {
    if (prefix !== undefined && table.entriesPrefix)
        return [...table.entriesPrefix(prefix)];
    return [...table.entries(typeof prefix === 'string' ? prefix : undefined)].filter(([key]) => matchesPrefix(key, prefix));
}
export function prefixInputBinding(prefix) {
    const { sessionId, inheritedEventCount, journal, sourceSha256, prefixSha256 } = prefix;
    return { sessionId, inheritedEventCount, nativeCut: journal.nativeCut,
        nativePrefixSha256: journal.nativePrefixSha256, sourceSha256, prefixSha256 };
}
const retainedClosureEncoding = 'native-mvu-schema-retained-input-closure-v1';
// Each token names one physical publication. Only live captures own the full
// detached object strongly; releasing them leaves the body collectible.
const capturedRowObjects = new WeakMap();
const publishedInputObjects = new WeakMap();
const readContextData = Symbol('frozen-prefix-input-read-context');
const same = (left, right) => recordSha256(left) === recordSha256(right);
const hash = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const key = (value) => typeof value === 'string' && /^[A-Za-z0-9_-]{1,256}$/.test(value);
function fail(code = 'SCHEMA_FROZEN_INPUT_INVALID') { throw Error(code); }
function exact(value, fields) {
    if (!value || typeof value !== 'object' || Array.isArray(value))
        fail();
    const names = Object.keys(value);
    if (names.length !== fields.length || names.some(name => !fields.includes(name)))
        fail();
}
function assertBinding(actual, expected) {
    if (!expected || actual.sessionId !== expected.sessionId || actual.inheritedEventCount !== expected.inheritedEventCount
        || actual.nativeCut !== expected.nativeCut || actual.nativePrefixSha256 !== expected.nativePrefixSha256
        || actual.sourceSha256 !== expected.sourceSha256 || actual.prefixSha256 !== expected.prefixSha256)
        fail();
}
function data(input) {
    return freezeMvuSchemaInheritanceData(input);
}
function freezeInputObject(table, row, value) {
    return data({ schemaVersion: 2, encoding: 'native-mvu-schema-prefix-input-object-v2', table, key: row.key, sha256: row.sha256, value });
}
function enumerationKey(table, value, journalInventory = false) {
    return table === 'branch'
        ? /^[A-Za-z0-9_-]+__(?:native-input-v2-(?:work|terminal)-|mvu-schema-player-plan-)/.test(value)
        : /^[A-Za-z0-9_-]+__mvu-state-schema-(?:story|player|revision)-event-/.test(value)
            || journalInventory && /^[A-Za-z0-9_-]+__mvu-schema-(?:epoch|dispatch|completion)-/.test(value);
}
export function validateMvuSchemaPrefixInputClosureV1(raw, expected) {
    const value = validateClosureDescriptor(raw);
    assertBinding(value.binding, expected);
    return value;
}
const validateClosureDescriptor = createImmutableDescriptorValidator(validateClosureUncached);
function validateClosureUncached(raw) {
    const value = data(raw);
    exact(value, ['schemaVersion', 'encoding', 'authority', 'binding', 'tables', 'closureSha256']);
    exact(value.binding, ['sessionId', 'inheritedEventCount', 'nativeCut', 'nativePrefixSha256', 'sourceSha256', 'prefixSha256']);
    const expected = value.binding;
    if (value.schemaVersion !== 1 || value.encoding !== 'native-mvu-schema-prefix-input-closure-v1'
        || value.authority !== 'consumer-data-only' || !hash(value.closureSha256)
        || !key(expected.sessionId) || ![expected.inheritedEventCount, expected.nativeCut].every(v => Number.isSafeInteger(v) && v >= 0)
        || expected.inheritedEventCount >= expected.nativeCut
        || ![expected.nativePrefixSha256, expected.sourceSha256, expected.prefixSha256].every(hash)
        || !Array.isArray(value.tables) || value.tables.length !== 2)
        fail();
    let count = 0;
    for (const [index, table] of value.tables.entries()) {
        exact(table, ['table', 'membership', 'rows']);
        const name = index === 0 ? 'branch' : 'status';
        if (table.table !== name || !Array.isArray(table.membership) || !Array.isArray(table.rows))
            fail();
        const rows = new Map();
        for (const row of table.rows) {
            exact(row, ['key', 'exists', 'sha256', 'value']);
            if (!key(row.key) || !row.key.includes('__') || rows.has(row.key) || typeof row.exists !== 'boolean'
                || (row.exists ? !hash(row.sha256) : row.sha256 !== 'missing' || row.value !== null)
                || ++count > 16_384)
                fail();
            rows.set(row.key, row);
        }
        const seen = new Set();
        for (const member of table.membership) {
            if (!key(member) || !member.startsWith(`${expected.sessionId}__`)
                || !enumerationKey(name, member, true) || seen.has(member) || !rows.get(member)?.exists)
                fail();
            seen.add(member);
        }
    }
    return value;
}
const validateClosureV2 = createImmutableDescriptorValidator((raw) => {
    const value = data(raw);
    exact(value, ['schemaVersion', 'encoding', 'authority', 'binding', 'tables', 'closureSha256']);
    exact(value.binding, ['sessionId', 'inheritedEventCount', 'nativeCut', 'nativePrefixSha256', 'sourceSha256', 'prefixSha256']);
    const binding = value.binding;
    if (value.schemaVersion !== 2 || value.encoding !== 'native-mvu-schema-prefix-input-closure-v2'
        || value.authority !== 'consumer-data-only' || !hash(value.closureSha256) || !key(binding.sessionId)
        || ![binding.inheritedEventCount, binding.nativeCut].every(v => Number.isSafeInteger(v) && v >= 0)
        || binding.inheritedEventCount >= binding.nativeCut
        || ![binding.nativePrefixSha256, binding.sourceSha256, binding.prefixSha256].every(hash)
        || !Array.isArray(value.tables) || value.tables.length !== 2)
        fail();
    let count = 0;
    for (const [index, table] of value.tables.entries()) {
        exact(table, ['table', 'membership', 'rows']);
        if (table.table !== (index === 0 ? 'branch' : 'status') || !Array.isArray(table.rows) || !Array.isArray(table.membership))
            fail();
        const rows = new Map();
        for (const row of table.rows) {
            exact(row, ['key', 'exists', 'sha256']);
            if (!key(row.key) || rows.has(row.key) || typeof row.exists !== 'boolean'
                || (row.exists ? !hash(row.sha256) : row.sha256 !== 'missing') || ++count > 16_384)
                fail();
            rows.set(row.key, row);
        }
        const seen = new Set();
        for (const member of table.membership) {
            if (!key(member) || !member.startsWith(binding.sessionId + '__') || seen.has(member) || !rows.get(member)?.exists)
                fail();
            seen.add(member);
        }
    }
    return value;
});
export function validateMvuSchemaPrefixInputClosure(raw, expected) {
    if (raw?.schemaVersion === 1)
        return validateMvuSchemaPrefixInputClosureV1(raw, expected);
    const value = validateClosureV2(raw);
    assertBinding(value.binding, expected);
    return value;
}
const validateObject = createImmutableDescriptorValidator((raw) => {
    const value = data(raw);
    exact(value, ['schemaVersion', 'encoding', 'table', 'key', 'sha256', 'value']);
    if (value.schemaVersion !== 2 || value.encoding !== 'native-mvu-schema-prefix-input-object-v2'
        || !['branch', 'status'].includes(value.table) || !key(value.key)
        || !hash(value.sha256))
        fail();
    return value;
});
const identity = (table, row) => JSON.stringify([table, row.key, row.sha256]);
const contextIdentity = (context, table, row) => JSON.stringify([context.storageScope, table, row.key, row.sha256]);
const basisAddress = (table, keyValue) => table === 'status'
    ? /^([A-Za-z0-9_-]+)__mvu-state-schema-revision-basis-([a-f0-9]{64})$/.exec(keyValue) : null;
const basisKey = (scope, basisSha256) => `${scope}__mvu-state-schema-revision-basis-${basisSha256}`;
const objectSuffix = (table, row) => `__mvu-prefix-input-object-v2-${recordSha256({ table, key: row.key, sha256: row.sha256 })}`;
const objectKey = (scope, table, row) => scope + objectSuffix(table, row);
const revisionBasisSuffix = (sha) => basisKey('', sha);
const validObjectSuffix = (suffix) => /^__mvu-prefix-input-object-v2-[a-f0-9]{64}$/.test(suffix);
const validBasisSuffix = (suffix) => /^__mvu-state-schema-revision-basis-[a-f0-9]{64}$/.test(suffix);
function recordClosurePublication(closure, written) {
    const schemaVersion = 1, encoding = retainedClosureEncoding;
    for (const address of written)
        Object.freeze(address);
    const addresses = Object.freeze(written);
    const receipt = { schemaVersion, encoding, closureSha256: closure.closureSha256, addresses };
    const retainedFiles = Object.freeze({ schemaVersion, encoding, addresses,
        publicationSha256: recordSha256(receipt) });
    return Object.freeze({ ...closure, retainedFiles });
}
function publishedAddresses(input) {
    const receipt = input.retainedFiles;
    if (!receipt || typeof receipt !== 'object')
        return;
    const { schemaVersion, encoding, addresses, publicationSha256 } = receipt;
    if (schemaVersion !== 1 || encoding !== retainedClosureEncoding || !Array.isArray(addresses))
        return;
    if (addresses.some(row => !row || typeof row.suffix !== 'string'
        || row.table !== 'branch' && row.table !== 'status'
        || !validObjectSuffix(row.suffix) && !(row.table === 'status' && validBasisSuffix(row.suffix))))
        return;
    if (recordSha256({ schemaVersion, encoding, closureSha256: input.closureSha256, addresses }) !== publicationSha256)
        return;
    return addresses;
}
function sameRetainedRows(left, right) {
    return left.tables.every((table, index) => {
        const current = right.tables[index];
        if (!current || current.table !== table.table || current.rows.length !== table.rows.length)
            return false;
        const rows = new Map(table.rows.map(row => [row.key, row]));
        return current.rows.every(row => {
            const prior = rows.get(row.key);
            return prior?.sha256 === row.sha256 && prior.exists === row.exists;
        });
    });
}
function readPublishedInputClosure(branch, storageScope, ref) {
    if (ref.key !== mvuSchemaPrefixClosureKey(storageScope, ref.closureSha256))
        return;
    const value = branch.get(ref.key);
    if (value?.closureSha256 !== ref.closureSha256)
        return;
    if (value.schemaVersion === 2 && 'retainedFiles' in value) {
        const { retainedFiles: _, ...closure } = value;
        return { storageScope, closure, stored: value };
    }
    return { storageScope, closure: value };
}
/** Recover exactly the physical dependencies declared by a closure. A flat
 * publication covers frozen objects by address; only revision bases can
 * declare further canonical numerical dependencies. */
export function visitMvuSchemaArchiveClosureFiles(tables, scope, ref, binding, visit, visitRevision) {
    const publication = readPublishedInputClosure(tables.branch, scope, ref);
    if (!publication)
        fail();
    const closure = validateMvuSchemaPrefixInputClosure(publication.closure, binding);
    const published = publication.stored && publishedAddresses(publication.stored), seenFiles = new Set();
    visit('branch', scope, ref.key);
    function include(table, address) {
        const identity = table + ':' + address;
        if (seenFiles.has(identity))
            return;
        const storage = tables[table];
        if (storage.keysPrefix ? ![...storage.keysPrefix(address)].includes(address) : storage.get(address) === undefined)
            fail('SCHEMA_FROZEN_INPUT_OBJECT_MISSING');
        seenFiles.add(identity);
        visit(table, scope, address);
    }
    for (const file of published ?? [])
        include(file.table, scope + file.suffix);
    const seenBases = new Set();
    function walk(input) {
        for (const { table, rows } of input.tables)
            for (const row of rows) {
                if (!row.exists)
                    continue;
                const basis = basisAddress(table, row.key);
                if (basis) {
                    if (seenBases.has(row.key))
                        continue;
                    seenBases.add(row.key);
                    const address = basisKey(scope, basis[2]);
                    if (input.schemaVersion === 2)
                        include('status', address);
                    const raw = input.schemaVersion === 1 ? row.value : tables.status.get(address);
                    const nested = visitRevision(raw, row);
                    walk(validateMvuSchemaPrefixInputClosure(nested, nested.binding));
                }
                else if (input.schemaVersion === 2 && !published)
                    include(table, objectKey(scope, table, row));
            }
    }
    walk(closure);
}
export function createRoleplayMvuSchemaPrefixInputs(tables, storyStorage) {
    let active;
    let journalRealm;
    const open = (value, status = active?.status ?? tables.status) => storyStorage ? storyStorage(value, status) : value;
    function* readRows(rows, status, include) {
        for (const row of rows) {
            const [key, value] = row;
            if (include && !include(key, value))
                continue;
            const logical = storyStorage ? storyStorage(value, status) : value;
            yield logical === value ? row : [key, logical];
        }
    }
    const view = (name, fixed) => ({
        get: (key) => {
            const selected = fixed ?? active ?? tables;
            return open(selected[name].get(key), selected.status);
        },
        entries: (prefix, include) => {
            const realm = name === 'status' ? journalRealm : undefined;
            const requested = realm && prefix === realm.prefix ? realm.selected : prefix;
            // Membership, cut selection and saved row digests are physical.
            // Restore only selected plans, using this scope's own epoch.
            const selected = fixed ?? active;
            if (selected)
                return readRows(selected[name].entries(requested, include), selected.status);
            return readRows(readTablePrefix(tables[name], requested), tables.status, include);
        },
        put: (key, value) => {
            if (fixed || active)
                fail('SCHEMA_FROZEN_INPUT_WRITE_REFUSED');
            return tables[name].put(key, storyStorage ? storyStorage(value, tables.status, true) : value);
        },
    });
    const views = { branch: view('branch'), status: view('status') };
    /** Story owns the selected realm. Limit its synchronous Journal inventory
     * to the indexed addresses for that realm, preserving Journal's cut filter. */
    function withJournalRealm(sessionId, realmEpoch, read) {
        const previous = journalRealm;
        journalRealm = { prefix: `${sessionId}__mvu-schema-`, selected: [schemaEpochKey(sessionId, realmEpoch),
                schemaDispatchKey(sessionId, realmEpoch, ''), schemaCompletionKey(sessionId, realmEpoch, ''),
                schemaUnavailableKey(sessionId, realmEpoch, '')] };
        try {
            return read();
        }
        finally {
            journalRealm = previous;
        }
    }
    function scoped(scope, action) {
        if (active)
            fail('SCHEMA_FROZEN_INPUT_SCOPE_CONFLICT');
        active = scope;
        try {
            return action();
        }
        finally {
            active = undefined;
        }
    }
    function createReadContext(storageScope) {
        if (!key(storageScope))
            fail();
        return { storageScope, [readContextData]: new Map() };
    }
    function readContextAtScope(context, storageScope) {
        return context.storageScope === storageScope ? context : { ...context, storageScope };
    }
    function resolve(table, row, context) {
        const cache = context[readContextData], cacheKey = contextIdentity(context, table, row);
        const known = cache.get(cacheKey);
        if (known)
            return known;
        const basis = basisAddress(table, row.key);
        let result;
        if (basis) {
            // A descendant's physical copy retains the original logical session and
            // key. Missing child DATA never falls through to a live ancestor.
            const value = tables.status.get(basisKey(context.storageScope, basis[2]));
            if (value === undefined)
                fail('SCHEMA_FROZEN_INPUT_OBJECT_MISSING');
            if (recordSha256(value) !== row.sha256)
                fail('SCHEMA_FROZEN_INPUT_CHANGED');
            result = { value, sourceScope: context.storageScope };
        }
        else {
            // Retention writes an immutable object at this versioned key before publishing the closure.
            const storage = tables[table], address = objectKey(context.storageScope, table, row), raw = storage.get(address);
            if (raw === undefined)
                fail('SCHEMA_FROZEN_INPUT_OBJECT_MISSING');
            // Only the Domain can identify the same physical publication. Keep its
            // bounded clone weak so a cold read after collection has the usual path.
            const version = storage.versionOf?.(address, raw), retained = version && publishedInputObjects.get(version)?.deref();
            const object = retained ?? validateObject(raw);
            if (object.table !== table || object.key !== row.key || object.sha256 !== row.sha256)
                fail();
            if (version && !retained)
                publishedInputObjects.set(version, new WeakRef(object));
            result = { value: object.value, object, sourceScope: context.storageScope, sourceRecord: raw };
        }
        cache.set(cacheKey, result);
        return result;
    }
    async function putExact(table, keyValue, value, source) {
        const existing = table.get(keyValue);
        if (existing !== undefined) {
            if (existing !== value && !same(existing, value))
                fail('SCHEMA_FROZEN_INPUT_WRITE_CONFLICT');
            return;
        }
        try {
            if (source && source.key !== keyValue && await table.retainExisting?.(source.key, keyValue, source.record))
                return;
            const inserted = table.putIfAbsent ? await table.putIfAbsent(keyValue, value)
                : await withTavernLock(table, keyValue, async () => {
                    if (table.get(keyValue) !== undefined)
                        return false;
                    await table.put(keyValue, value);
                    return true;
                });
            if (inserted)
                return;
        }
        catch {
            // A failed acknowledgement can follow a durable write. Only that
            // ambiguous outcome needs a readback of the complete frozen object.
            const committed = table.get(keyValue);
            if (committed !== value && (committed === undefined || !same(committed, value)))
                fail('SCHEMA_FROZEN_INPUT_WRITE_UNKNOWN');
            return;
        }
        const occupied = table.get(keyValue);
        if (occupied !== value && (occupied === undefined || !same(occupied, value)))
            fail('SCHEMA_FROZEN_INPUT_WRITE_CONFLICT');
    }
    function retention(closure, context, pending) {
        return async (storageScope, includeAddresses) => {
            if (!key(storageScope))
                fail();
            const retained = new Set();
            const addresses = includeAddresses && closure.schemaVersion === 2 ? [] : undefined;
            let complete = true;
            async function retain(current) {
                for (const table of current.tables)
                    for (const row of table.rows) {
                        if (!row.exists)
                            continue;
                        const id = identity(table.table, row);
                        if (current.schemaVersion === 2 && retained.has(id))
                            continue;
                        const input = current.schemaVersion === 1 ? { value: row.value }
                            : pending.get(id) ?? resolve(table.table, row, context);
                        const basis = basisAddress(table.table, row.key);
                        // A durable identity in this physical scope already owns its entire
                        // dependency closure. Reuse that fact before traversing old bases.
                        if (input.sourceScope === storageScope) {
                            // An already owned basis closes its reachability but this walk did
                            // not visit its dependency addresses.
                            if (basis)
                                complete = false;
                            else if (current.schemaVersion === 2)
                                addresses?.push({ table: table.table, suffix: objectSuffix(table.table, row) });
                            retained.add(id);
                            if (basis)
                                retained.add('closure:' + id);
                            continue;
                        }
                        if (basis && !retained.has('closure:' + id)) {
                            // Only the canonical revision-basis owner declares closure edges.
                            // Arbitrary author JSON is never searched for apparent references.
                            const dependency = input.value.closure;
                            const nested = validateMvuSchemaPrefixInputClosure(dependency, dependency?.binding);
                            await retain(nested);
                            retained.add('closure:' + id);
                        }
                        if (current.schemaVersion === 2) {
                            if (basis) {
                                const sourceKey = input.sourceScope && basisKey(input.sourceScope, basis[2]);
                                await putExact(tables.status, basisKey(storageScope, basis[2]), input.value, sourceKey ? { key: sourceKey, record: input.value } : undefined);
                                addresses?.push({ table: 'status', suffix: revisionBasisSuffix(basis[2]) });
                            }
                            else {
                                const object = input.object ?? freezeInputObject(table.table, row, input.value);
                                const suffix = objectSuffix(table.table, row), source = input.sourceScope && input.sourceRecord !== undefined
                                    ? { key: input.sourceScope + suffix, record: input.sourceRecord } : undefined;
                                await putExact(tables[table.table], storageScope + suffix, object, source);
                                addresses?.push({ table: table.table, suffix });
                            }
                        }
                        // V1 values are portable inline DATA. Walking them does not prove
                        // that a later V2 reference has its physical object in the child.
                        if (current.schemaVersion === 2)
                            retained.add(id);
                    }
            }
            await retain(closure);
            if (addresses && complete && closure.schemaVersion === 2)
                return recordClosurePublication(closure, addresses);
        };
    }
    function record(sessionId, inputs, action, bindingFor, context, source) {
        const pending = new Map();
        const recordings = ['branch', 'status'].map(name => {
            const live = inputs[name], rows = new Map(), membership = new Set(), resolvers = new Map();
            const sourceRows = source ? new Map(source.tables.find(table => table.table === name).rows.map(row => [row.key, row])) : undefined;
            const enumerations = [];
            const entries = (prefix, include) => readTablePrefix(live, prefix ?? `${sessionId}__`)
                .filter(([key, value]) => key.startsWith(`${sessionId}__`) && (!include || include(key, value)));
            function remember(keyValue, value, physical = false, publishedDigest) {
                if (rows.has(keyValue))
                    return value;
                const version = physical ? live.versionOf?.(keyValue, value) : undefined;
                // A closed view already owns this exact row identity and immutable
                // value. A recut does not hash that resolved Source payload again.
                const sha256 = sourceRows?.get(keyValue)?.sha256 ?? (value === undefined ? 'missing'
                    : publishedDigest ?? publishedRecordSha256(value, version));
                const row = { key: keyValue, exists: value !== undefined, sha256 };
                if (!key(keyValue) || rows.size >= 16_384 && !rows.has(keyValue))
                    fail();
                rows.set(keyValue, row);
                if (row.exists) {
                    const known = context?.[readContextData].get(contextIdentity(context, name, row)), basis = basisAddress(name, keyValue);
                    if (known)
                        pending.set(identity(name, row), known);
                    else if (basis)
                        pending.set(identity(name, row), { value, sourceScope: context ? undefined : basis[1] });
                    else {
                        const cached = version && capturedRowObjects.get(version)?.deref();
                        const materialize = () => {
                            const object = freezeInputObject(name, row, value);
                            if (version)
                                capturedRowObjects.set(version, new WeakRef(object));
                            return object;
                        };
                        if (!cached && version && isOwnedImmutableDescriptorData(value)) {
                            // Reads already own deeply immutable DATA. A matching published
                            // closure can retain it without materializing another wrapper.
                            let object;
                            pending.set(identity(name, row), { value, get object() {
                                    return object ??= capturedRowObjects.get(version)?.deref() ?? materialize();
                                } });
                        }
                        else {
                            const object = cached ?? materialize();
                            pending.set(identity(name, row), { value: object.value, object });
                        }
                    }
                }
                return value;
            }
            const view = { get: key => remember(key, live.get(key), true), readFact: (key, resolve) => {
                    if (source)
                        return view.get(key);
                    resolvers.set(key, resolve);
                    const row = rows.get(key);
                    return row ? row.exists ? pending.get(identity(name, row)).value : undefined : remember(key, resolve());
                }, entries: (prefix, include) => {
                    const actual = entries(prefix, include), keys = actual.map(([key]) => key);
                    enumerations.push({ prefix, include, keys });
                    for (const key of keys)
                        membership.add(key);
                    return actual.map(([key, value]) => [key, remember(key, value, true)]);
                }, put: async () => fail('SCHEMA_FROZEN_INPUT_WRITE_REFUSED') };
            return { name, view, rows, membership: () => [...membership], read: (key) => {
                    const row = rows.get(key);
                    // Reuse the value already retained by this capture, including an
                    // explicit absence. Typed historical edges need no second live read.
                    return row ? row.exists ? pending.get(identity(name, row)).value : undefined : view.get(key);
                }, readRevisionBasis: (ref) => {
                    const recorded = rows.get(ref.key);
                    if (recorded)
                        return recorded.exists ? pending.get(identity(name, recorded)).value : undefined;
                    const value = live.get(ref.key);
                    // The revision publisher records the complete row digest in the descriptor
                    // and puts the basis once at its immutable body address. Legacy / other
                    // addresses keep the existing read behavior.
                    const address = basisAddress(name, ref.key);
                    const published = address && value && typeof value === 'object' && 'basisSha256' in value
                        && value.basisSha256 === address[2] ? ref.sha256 : undefined;
                    return remember(ref.key, value, true, published);
                }, declareMember: (key) => {
                    if (key.startsWith(sessionId + '__') && rows.get(key)?.exists)
                        membership.add(key);
                }, assertCurrent: () => {
                    for (const enumeration of enumerations) {
                        const current = entries(enumeration.prefix, enumeration.include);
                        if (current.length !== enumeration.keys.length || current.some(([key], i) => key !== enumeration.keys[i])) {
                            fail('SCHEMA_FROZEN_INPUT_CHANGED');
                        }
                    }
                    for (const row of rows.values()) {
                        const resolve = resolvers.get(row.key), value = resolve ? resolve() : live.get(row.key);
                        const version = resolve ? undefined : live.versionOf?.(row.key, value);
                        if (row.exists ? publishedRecordSha256(value, version) !== row.sha256 : value !== undefined)
                            fail('SCHEMA_FROZEN_INPUT_CHANGED');
                    }
                } };
        });
        const result = scoped({ branch: recordings[0].view, status: recordings[1].view }, () => action({
            read: (table, key) => open(recordings[table === 'branch' ? 0 : 1].read(key)),
            readRevisionBasis: ref => recordings[1].readRevisionBasis(ref),
            declareMember: (table, key) => recordings[table === 'branch' ? 0 : 1].declareMember(key),
        }));
        const binding = bindingFor(result);
        const body = { schemaVersion: 2, encoding: 'native-mvu-schema-prefix-input-closure-v2',
            authority: 'consumer-data-only', binding, tables: recordings.map(recording => ({ table: recording.name,
                membership: recording.membership(), rows: [...recording.rows.values()] })) };
        const closure = validateMvuSchemaPrefixInputClosure({ ...body, closureSha256: recordSha256(body) }, binding);
        const assertCurrent = () => { for (const recording of recordings)
            recording.assertCurrent(); };
        return { result, closure, assertCurrent, retainInputs: retention(closure, context ?? createReadContext(sessionId), pending) };
    }
    function closedTables(closure, context) {
        const closed = closure.tables.map(table => {
            const rows = new Map(table.rows.map(row => [row.key, row]));
            const entries = (prefix, include) => table.membership.filter(key => matchesPrefix(key, prefix)).map(key => {
                const row = rows.get(key);
                return [key, closure.schemaVersion === 1 ? row.value : resolve(table.table, row, context).value];
            }).filter(([key, value]) => !include || include(key, value));
            return { get: (key) => {
                    const row = rows.get(key);
                    if (!row)
                        fail('SCHEMA_FROZEN_INPUT_READ_UNRECORDED');
                    return row.exists ? closure.schemaVersion === 1 ? row.value : resolve(table.table, row, context).value : undefined;
                }, entries, entriesPrefix: entries,
                put: async () => fail('SCHEMA_FROZEN_INPUT_WRITE_REFUSED') };
        });
        return { branch: closed[0], status: closed[1] };
    }
    function capture(binding, action) {
        return record(binding.sessionId, tables, action, () => binding);
    }
    function captureComputed(sessionId, action, bindingFor) {
        return record(sessionId, tables, action, bindingFor);
    }
    function verify(raw, binding, action, context = createReadContext(binding.sessionId)) {
        return scoped(closedTables(validateMvuSchemaPrefixInputClosure(raw, binding), context), action);
    }
    /** Resolve immutable dependency closures before entering this owner's view.
     * A revision baseline may itself be a frozen prefix; scopes never nest. */
    function prepareClosed(raw, binding, context = createReadContext(binding.sessionId)) {
        const inputs = closedTables(validateMvuSchemaPrefixInputClosure(raw, binding), context);
        return { ...inputs, read: (action) => scoped(inputs, action) };
    }
    function readPublishedClosure(storageScope, ref) {
        return readPublishedInputClosure(tables.branch, storageScope, ref);
    }
    async function retainPublishedFiles(addresses, donor, storageScope) {
        if (!key(storageScope))
            fail();
        for (const { table, suffix } of addresses) {
            const storage = tables[table], source = donor + suffix, target = storageScope + suffix;
            if (!storage.retainPublished)
                return false;
            let linked;
            try {
                linked = await storage.retainPublished(source, target);
            }
            catch (error) {
                // An acknowledged retry can prove a durable link without opening DATA.
                linked = await storage.retainPublished(source, target);
                if (!linked)
                    throw error;
            }
            if (!linked)
                return false;
        }
        return true;
    }
    async function retainPublishedClosure(donor, donorSha256, closure, storageScope) {
        if (!key(donor) || !hash(donorSha256) || closure.schemaVersion !== 2)
            return;
        const stored = readPublishedClosure(donor, { key: mvuSchemaPrefixClosureKey(donor, donorSha256), closureSha256: donorSha256 })?.stored;
        if (!stored)
            return;
        // The child always publishes its own binding and membership. A fresh
        // binding can still select exactly the same physical rows and bases.
        const sameClosure = donorSha256 === closure.closureSha256;
        if (!sameClosure && !sameRetainedRows(stored, closure))
            return;
        const addresses = publishedAddresses(stored);
        if (!addresses || !await retainPublishedFiles(addresses, donor, storageScope))
            return;
        return sameClosure ? Object.freeze({ ...closure, retainedFiles: stored.retainedFiles }) : recordClosurePublication(closure, addresses);
    }
    function retainClosed(input, binding, context) {
        const publication = 'closure' in input ? input : undefined, closure = validateMvuSchemaPrefixInputClosure(publication?.closure ?? input, binding), copy = retention(closure, context, new Map()), stored = publication?.stored, donor = context.storageScope;
        if (!stored || publication?.storageScope !== donor || closure.schemaVersion !== 2)
            return copy;
        const addresses = publishedAddresses(stored);
        if (!addresses)
            return copy;
        return async (storageScope, includeAddresses) => {
            if (!await retainPublishedFiles(addresses, donor, storageScope))
                return copy(storageScope, includeAddresses);
            if (includeAddresses)
                return stored;
        };
    }
    /** The same publisher has already retained and checked this closure. Enroll
     * its physical reads in the consuming frame without re-decoding their DATA. */
    function observeRetained(closure, storageScope) {
        const observed = new Set();
        function observe(input) {
            for (const { table, rows } of input.tables)
                for (const row of rows) {
                    if (!row.exists)
                        continue;
                    const basis = basisAddress(table, row.key);
                    if (input.schemaVersion === 1 && !basis)
                        continue;
                    const address = basis ? basisKey(storageScope, basis[2]) : objectKey(storageScope, table, row);
                    const id = table + ':' + address + (input.schemaVersion === 1 ? ':inline' : '');
                    if (observed.has(id))
                        continue;
                    observed.add(id);
                    const value = input.schemaVersion === 1 ? row.value : tables[table].get(address);
                    if (value === undefined)
                        fail('SCHEMA_FROZEN_INPUT_OBJECT_MISSING');
                    if (basis)
                        observe(value.closure);
                }
        }
        observe(closure);
    }
    function readRetainedOpening(input, context = createReadContext(input.storageScope)) {
        const { closureRef, binding, keys } = input;
        const publication = readPublishedClosure(input.storageScope, closureRef);
        if (!publication)
            fail();
        return readOpeningFromClosure(publication.closure, binding, keys, closureRef.scope ? readContextAtScope(context, input.storageScope) : context);
    }
    function readOpeningFromClosure(closure, binding, keys, context) {
        const { branch, status } = prepareClosed(closure, binding, context);
        return { intent: branch.get(keys.intentKey), event: status.get(keys.eventKey), head: status.get(keys.headKey) };
    }
    /** A historical recut records its reads from one immutable closed view.
     * It never nests verify/capture scopes or falls through to live ancestors. */
    function derive(raw, source, action, bindingFor, context = createReadContext(source.sessionId)) {
        const closure = validateMvuSchemaPrefixInputClosure(raw, source), inputs = closedTables(closure, context);
        const captured = record(source.sessionId, inputs, action, bindingFor, context, closure);
        return { ...captured, assertCurrent() { } };
    }
    // A revision can span several generations. Read each owner's published
    // cut in its own storage scope even when the subject is itself being frozen.
    // These synchronous views never borrow an ancestor's live head or enter a
    // second capture. The selected derived seed already retains its basis chain.
    function revisionSources(sessionId) {
        const sources = new Map([[sessionId, views]]);
        let next = { child: sessionId };
        function owner(id) {
            const known = sources.get(id);
            if (known)
                return known;
            while (next) {
                const { child, digest } = next;
                const raw = tables.branch.get(mvuSchemaDerivedBasisKey(child));
                const { basisSha256, prepared } = readMvuSchemaDerivedPublication(raw, tables.branch);
                if (prepared.childSessionId !== child || digest !== undefined && digest !== basisSha256 || sources.has(prepared.prefix.sessionId))
                    fail('SCHEMA_DERIVED_HISTORY_UNPROVEN');
                // Published v1 bases predate retained tables and read their original
                // addresses. Never fall back to them for a missing frozen publication.
                if (prepared.schemaVersion === 1)
                    return views;
                const { prefix, prefixClosureRef: ref } = prepared, scope = mvuSchemaPrefixStorageScope(child, ref);
                const publication = readPublishedClosure(scope, ref);
                if (!publication)
                    fail('SCHEMA_DERIVED_HISTORY_UNPROVEN');
                const closure = validateMvuSchemaPrefixInputClosure(publication.closure, prefixInputBinding(prefix));
                const fixed = closedTables(closure, createReadContext(scope));
                const selected = { branch: view('branch', fixed), status: view('status', fixed) };
                sources.set(prefix.sessionId, selected);
                next = prefix.seed.kind === 'derived' ? { child: prefix.sessionId, digest: prefix.seed.basisSha256 } : undefined;
                if (prefix.sessionId === id)
                    return selected;
            }
            fail('SCHEMA_REVISION_HISTORY_UNPROVEN');
        }
        function readStatus(key) {
            const id = key.slice(0, key.lastIndexOf('__mvu-state-schema-'));
            return owner(id).status.get(key);
        }
        return { owner, readStatus };
    }
    function readBranchFact(key, resolve) {
        if (!active)
            return resolve();
        // Live recording enrolls the resolved logical fact. Closed/derive views
        // read their selected archive exclusively and never invoke this resolver.
        return active.branch.readFact ? active.branch.readFact(key, resolve) : active.branch.get(key);
    }
    return { branch: views.branch, status: views.status, get usingScopedTables() { return active !== undefined; },
        withJournalRealm, readBranchFact, createReadContext, readContextAtScope,
        capture, captureComputed, verify, prepareClosed, revisionSources,
        retainClosed, retainPublishedClosure, readPublishedClosure, readRetainedOpening, readOpeningFromClosure, observeRetained, derive };
}
