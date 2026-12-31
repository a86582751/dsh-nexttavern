// Generated from runtime/alpha3/src/core/roleplay-tavern-source-inheritance-storage.ts; edit the TypeScript source.
/** Exact Source inheritance storage. Writes settle before the Source FIFO can
 * be released; an error after put is accepted only after exact actual readback. */
import { recordSha256, cloneRecord } from './roleplay-data.js';
import { roleplayStorySnapshotBodyRefV1 } from './roleplay-input-material.js';
import { inheritanceDataV1, inheritanceDataSha256V1, inheritanceFailV1, inheritanceSameV1, inheritanceObjectV1, inheritanceRefV1, sealInheritanceDataV1, validateStaticInventoryV1, validateNumericalCapture, validateInheritanceRefV1, inheritanceIdV1, inheritanceHashV1, inheritanceExactV1, TAVERN_SOURCE_INHERITANCE_BOUNDS_V1, tavernSourceWorldbookMembershipV1 } from './roleplay-tavern-source-inheritance-data.js';
import { validateFrozenPromptScopeRecordV1, validateFrozenNonNumericalOpeningV1, tavernSourceFrozenPromptScopeKeyV1 } from './roleplay-tavern-source-inheritance-data.js';
import { validateAuthorChatScopeBirthRecordV1, tavernSourceOrdinaryScopeBirthKeyV1 } from './roleplay-tavern-source-inheritance-data.js';
import { validateTavernSourceProgramAbsenceOpeningRecordV1, validateFrozenProgramAbsenceOpeningV1, assertFrozenProgramAbsenceOpeningCutV1, tavernSourceProgramAbsenceOpeningKeyV1, validatePreparedInheritanceV1 } from './roleplay-tavern-source-inheritance-data.js';
import { tavernSourceOwnedRecordKeysV1, tavernSourcePreparedKeyV1, tavernSourceApplyKeyV1, tavernSourceCommitKeyV1, tavernSourceReadyKeyV1, tavernSourceEditBaselineKeyV1, tavernSourceMaterialBaselineKeyV1, tavernSourceMigrationKeyV1, tavernSourceEditSlotKeyV1, validateApplyInheritanceV1, validateCommitInheritanceV1, validateReadyInheritanceV1, validateTavernSourceLegacyMigrationRecordV1, validateTavernSourceMaterialBaselineV1, isValidatedSourcePublicationV1 } from './roleplay-tavern-source-inheritance-data.js';
import { validateFrozenSourceEditBaselineV1, validateInheritanceEditSlotV1 } from './roleplay-tavern-source-edit-baseline.js';
import { cloneRoleplayTavernLoreImportRecordV1, TavernLoreDataFailureV1 } from './roleplay-tavern-lore-data.js';
import { validateProgramAbsenceOpeningClosureV1 } from './roleplay-program-absence-inheritance-data.js';
import { TAVERN_STATIC_WORLDBOOK_PREFIX, TAVERN_STATIC_WORLDBOOK_BINDING_PREFIX } from './roleplay-storage.js';
import { openingIntentKey } from './roleplay-opening-selection.js';
const worldbookBindingKey = (id) => TAVERN_STATIC_WORLDBOOK_BINDING_PREFIX + id;
const worldbookVersionKey = (ref) => `${TAVERN_STATIC_WORLDBOOK_PREFIX}base__${ref.ownerSessionId}__${ref.membershipSha256}`;
const worldbookPageSize = 64;
const worldbookPageKey = (ref, index) => `${worldbookVersionKey(ref)}__${index}`;
const worldbookOwner = (key) => {
    const separator = key.indexOf('__');
    return separator > 0 ? key.slice(0, separator) : '';
};
/** The base is authored only by Source. A local table row contains either the
 * child value or a deletion; an inherited version never reads the live parent. */
export function createTavernSourceWorldbookBasesV1(branch, raw) {
    const ranks = new Map();
    const pageMemberVersions = new WeakMap();
    const refFor = (id) => id ? branch.get(worldbookBindingKey(id)) : undefined;
    const delta = (value) => {
        const row = value;
        return row?.encoding === 'native-tavern-worldbook-delta-v1' ? row : undefined;
    };
    const rawRows = (prefixes) => raw.entriesPrefix?.(prefixes) ?? raw.entries();
    function version(ref) {
        const key = worldbookVersionKey(ref), stored = branch.get(key);
        if (stored?.encoding !== 'native-tavern-worldbook-base-v1' || stored.ref.ownerSessionId !== ref.ownerSessionId
            || stored.ref.membershipSha256 !== ref.membershipSha256)
            inheritanceFailV1('SOURCE_INHERITANCE_INVALID', key);
        return stored;
    }
    function page(ref, index) {
        const key = worldbookPageKey(ref, index), stored = branch.get(key);
        if (stored?.encoding !== 'native-tavern-worldbook-page-v1')
            inheritanceFailV1('SOURCE_INHERITANCE_INVALID', key);
        return stored.rows;
    }
    function get(key) {
        const local = raw.get(key), id = worldbookOwner(key), ref = refFor(id);
        if (!ref)
            return local;
        if (local !== undefined) {
            const selected = delta(local);
            return selected ? selected.value ?? undefined : local;
        }
        const { slots } = version(ref), member = key.slice(id.length + 2);
        return Object.hasOwn(slots, member) ? page(ref, slots[member])[member] : undefined;
    }
    function* entriesPrefix(query) {
        const prefixes = typeof query === 'string' ? [query] : query, matches = (key) => !prefixes || prefixes.some(prefix => key.startsWith(prefix));
        const baseIds = new Set();
        if (prefixes && prefixes.every(prefix => prefix.includes('__')))
            for (const prefix of prefixes)
                baseIds.add(worldbookOwner(prefix));
        else {
            const keys = branch.keys?.() ?? Array.from(branch.entries(), ([key]) => key);
            for (const key of keys)
                if (key.startsWith(TAVERN_STATIC_WORLDBOOK_BINDING_PREFIX)) {
                    const id = key.slice(TAVERN_STATIC_WORLDBOOK_BINDING_PREFIX.length), prefix = `${id}__`;
                    if (!prefixes || prefixes.some(candidate => prefix.startsWith(candidate) || candidate.startsWith(prefix)))
                        baseIds.add(id);
                }
        }
        const bases = new Map(), overlays = new Map();
        for (const id of baseIds) {
            const ref = refFor(id);
            if (ref)
                bases.set(id, version(ref));
        }
        for (const [key, value] of prefixes ? rawRows(prefixes) : raw.entries()) {
            if (!matches(key))
                continue;
            const id = worldbookOwner(key);
            if (!bases.has(id)) {
                yield [key, value];
                continue;
            }
            let found = overlays.get(id);
            if (!found)
                overlays.set(id, found = new Map());
            found.set(key.slice(id.length + 2), value);
        }
        for (const [id, base] of bases) {
            const local = overlays.get(id) ?? new Map();
            let pageIndex = -1, rows;
            for (const member of base.ids) {
                const key = `${id}__${member}`;
                if (!matches(key))
                    continue;
                const value = local.get(member), change = delta(value);
                if (change?.order !== undefined)
                    continue;
                local.delete(member);
                let visible = change ? change.value : value;
                if (visible === undefined) {
                    const index = base.slots[member];
                    if (index !== pageIndex) {
                        rows = page(base.ref, index);
                        pageIndex = index;
                    }
                    visible = rows[member];
                }
                if (visible !== null && visible !== undefined)
                    yield [key, visible];
            }
            const remaining = [...local].map(([member, value]) => ({ member, value, change: delta(value) }));
            remaining.sort((a, b) => (a.change?.order ?? 0) - (b.change?.order ?? 0));
            for (const { member, value, change } of remaining) {
                const visible = change ? change.value : value;
                if (visible !== null && visible !== undefined)
                    yield [`${id}__${member}`, visible];
            }
        }
    }
    async function put(key, value) {
        const id = worldbookOwner(key), ref = refFor(id);
        if (!ref)
            return await raw.put(key, value);
        const local = raw.get(key), previous = delta(local), { slots } = version(ref);
        let order = previous?.order;
        if ((!local && !Object.hasOwn(slots, key.slice(id.length + 2))) || previous?.value === null) {
            let rank = ranks.get(id);
            if (rank === undefined) {
                rank = 0;
                for (const [key, value] of rawRows([`${id}__`]))
                    if (key.startsWith(`${id}__`))
                        rank = Math.max(rank, delta(value)?.order ?? 0);
            }
            order = rank + 1;
            ranks.set(id, order);
        }
        const change = { schemaVersion: 1, encoding: 'native-tavern-worldbook-delta-v1', value,
            ...(order === undefined ? {} : { order }) };
        return await raw.put(key, change);
    }
    async function remove(key) {
        const id = worldbookOwner(key), ref = refFor(id);
        if (!ref)
            return await raw.delete(key);
        if (!Object.hasOwn(version(ref).slots, key.slice(id.length + 2)))
            return await raw.delete(key);
        if (delta(raw.get(key))?.value === null)
            return false;
        const change = { schemaVersion: 1, encoding: 'native-tavern-worldbook-delta-v1', value: null };
        await raw.put(key, change);
        return true;
    }
    async function publish(key, value) {
        const previous = branch.get(key);
        if (previous !== undefined) {
            if (!inheritanceSameV1(previous, value))
                inheritanceFailV1('SOURCE_INHERITANCE_CHILD_CONFLICT', key);
            return;
        }
        try {
            await branch.put(key, value);
            return;
        }
        catch { /* A rejected acknowledgement needs exact read-back. */ }
        const persisted = branch.get(key);
        if (persisted !== value && !inheritanceSameV1(persisted, value))
            inheritanceFailV1('SOURCE_INHERITANCE_WRITE_UNCONFIRMED', key);
    }
    async function freeze(id, inventory, retainedOwners) {
        const books = inventory.filter(row => row.table === 'worldbook' && row.exists);
        if (!books.length)
            return undefined;
        const prior = refFor(id), membershipSha256 = tavernSourceWorldbookMembershipV1(id, inventory);
        if (prior?.membershipSha256 === membershipSha256 && (prior.ownerSessionId === id || retainedOwners?.has(prior.ownerSessionId))) {
            version(prior);
            return prior;
        }
        const ref = { schemaVersion: 1, encoding: 'native-tavern-worldbook-base-ref-v1',
            ownerSessionId: id, membershipSha256 };
        const key = worldbookVersionKey(ref);
        if (branch.get(key) === undefined) {
            const ids = books.map(row => row.key.slice(id.length + 2));
            const slots = Object.fromEntries(ids.map((member, index) => [member, Math.floor(index / worldbookPageSize)]));
            for (let start = 0; start < ids.length; start += worldbookPageSize) {
                const rows = Object.fromEntries(ids.slice(start, start + worldbookPageSize).map((member, index) => [member, books[start + index].value]));
                const data = { schemaVersion: 1, encoding: 'native-tavern-worldbook-page-v1', rows };
                await publish(worldbookPageKey(ref, start / worldbookPageSize), data);
            }
            const stored = { schemaVersion: 1, encoding: 'native-tavern-worldbook-base-v1', ref, ids, slots };
            await publish(key, stored);
        }
        return version(ref).ref;
    }
    async function install(id, ref) {
        // Current Native IDs have one namespace boundary. Preserve the legacy
        // storage path for IDs without an unambiguous worldbook address.
        if (id.includes('__'))
            inheritanceFailV1('SOURCE_INHERITANCE_INVALID', id);
        version(ref);
        await publish(worldbookBindingKey(id), ref);
    }
    function assertChild(id, ref, installed) {
        const actual = refFor(id);
        if ((actual !== undefined || installed) && !inheritanceSameV1(actual, ref))
            inheritanceFailV1('SOURCE_INHERITANCE_CHILD_CONFLICT', worldbookBindingKey(id));
        for (const [key] of rawRows([`${id}__`]))
            if (key.startsWith(`${id}__`))
                inheritanceFailV1('SOURCE_INHERITANCE_CHILD_CONFLICT', key);
    }
    function versionOf(key, value) {
        if (value === undefined)
            return;
        const direct = raw.versionOf?.(key, value);
        if (direct && !delta(value))
            return direct;
        const id = worldbookOwner(key), ref = refFor(id);
        if (!ref)
            return direct;
        const local = raw.get(key);
        if (local !== undefined) {
            const change = delta(local);
            if ((change ? change.value : local) === value)
                return raw.versionOf?.(key, local);
            return;
        }
        if (!branch.versionOf)
            return;
        const member = key.slice(id.length + 2), slots = version(ref).slots;
        if (!Object.hasOwn(slots, member))
            return;
        const pageKey = worldbookPageKey(ref, slots[member]), stored = branch.get(pageKey);
        if (stored?.encoding !== 'native-tavern-worldbook-page-v1' || stored.rows[member] !== value)
            return;
        const publication = branch.versionOf(pageKey, stored);
        if (!publication)
            return;
        // Many members share one immutable page. Each member needs its own
        // identity so a consumer can reuse exactly that member across forks.
        let members = pageMemberVersions.get(publication);
        if (!members)
            pageMemberVersions.set(publication, members = new Map());
        let token = members.get(member);
        if (!token)
            members.set(member, token = {});
        return token;
    }
    const table = { get, put, delete: remove, entries: () => entriesPrefix(), entriesPrefix, versionOf,
        *keys() { for (const [key] of entriesPrefix())
            yield key; } };
    return { table, freeze, install, assertChild };
}
const archiveAddressExists = (table, key) => table.keysPrefix
    ? [...table.keysPrefix(key)].includes(key) : table.get(key) !== undefined;
const archiveSchemaPublication = (table, id) => archiveAddressExists(table, `${id}__mvu-schema-derived-prepared`) || archiveAddressExists(table, `${id}__mvu-schema-derived-basis`);
const archiveLegacyPublication = (table, id) => archiveAddressExists(table, `${id}__mvu-derived-prepared`) || archiveAddressExists(table, `${id}__mvu-derived-basis`);
/** The archive host reads already published Source records without activating a
 * Native Agent. Preserve their exact addresses so historical seals still join. */
export function readTavernSourceArchiveRecordsV1(table, id, native, readers) {
    const rows = new Map(), checked = new Map();
    const sources = new Map();
    const authorForks = [];
    const refuse = () => { throw Error('ARCHIVE_PURGE_EXTERNAL_SOURCE'); };
    function retain(row) {
        const { key, ownerSessionId, table } = row;
        if (!inheritanceIdV1(ownerSessionId))
            refuse();
        if (ownerSessionId === id)
            return;
        const identity = table + ':' + key, earlier = rows.get(identity);
        if (earlier && earlier.ownerSessionId !== ownerSessionId)
            refuse();
        rows.set(identity, row);
    }
    function requireRow(ownerSessionId, key) {
        const value = table.get(key);
        if (value === undefined)
            refuse();
        retain({ table: 'branch', key, ownerSessionId });
        return value;
    }
    function exact(owner, ref) {
        const value = requireRow(owner, ref.key), sha = checked.get(ref.key) ?? recordSha256(value);
        if (sha !== ref.sha256)
            refuse();
        checked.set(ref.key, sha);
        return value;
    }
    function book(ref) {
        const owner = ref.ownerSessionId, key = worldbookVersionKey(ref), stored = requireRow(owner, key);
        if (stored.encoding !== 'native-tavern-worldbook-base-v1' || !inheritanceSameV1(stored.ref, ref))
            refuse();
        for (let pos = 0; pos < stored.ids.length; pos += worldbookPageSize) {
            const row = requireRow(owner, worldbookPageKey(ref, pos / worldbookPageSize));
            if (row.encoding !== 'native-tavern-worldbook-page-v1')
                refuse();
        }
    }
    const preparedKey = tavernSourcePreparedKeyV1(id), raw = table.get(preparedKey);
    if (raw === undefined)
        refuse();
    const subject = validatePreparedInheritanceV1(raw);
    if (subject.childSessionId !== id || subject.parentSessionId !== native.parentSession || subject.nativeCut.kind !== 'native-fork'
        || subject.nativeCut.seedLength !== native.inheritedEventCount || subject.nativeCut.prefixSha256 !== native.prefixSha256)
        refuse();
    const pointer = table.get(`${id}__import-active`);
    if (pointer?.sourceRecordSessionId && pointer.sourceRecordSessionId !== id
        && (pointer.sourceRecordSessionId !== subject.originalBinding.sourceRecordSessionId
            || pointer.importId !== subject.originalBinding.importId))
        refuse();
    function transaction(p, ancestor) {
        const sid = p.childSessionId, preparedKey = tavernSourcePreparedKeyV1(sid), applyKey = tavernSourceApplyKeyV1(sid), commitKey = tavernSourceCommitKeyV1(sid), readyKey = tavernSourceReadyKeyV1(sid);
        if (!readers?.schema && archiveSchemaPublication(table, sid))
            refuse();
        const ready = validateReadyInheritanceV1(ancestor ? exact(sid, ancestor.readyRef) : requireRow(sid, readyKey)), apply = validateApplyInheritanceV1(exact(sid, ready.binding.applyIntentRef)), commit = validateCommitInheritanceV1(exact(sid, ready.binding.commitRef)), meta = requireRow(sid, `${sid}__meta`);
        if (ready.childSessionId !== sid || apply.childSessionId !== sid || commit.childSessionId !== sid
            || ready.binding.preparedRef.key !== preparedKey || ready.binding.applyIntentRef.key !== applyKey
            || ready.binding.commitRef.key !== commitKey || !inheritanceSameV1(apply.preparedRef, ready.binding.preparedRef)
            || !inheritanceSameV1(commit.preparedRef, ready.binding.preparedRef)
            || !inheritanceSameV1(commit.applyIntentRef, ready.binding.applyIntentRef)
            || !inheritanceObjectV1(meta) || meta.inheritanceState !== 'ready'
            || !inheritanceSameV1(meta.sourceInheritance, { ...ready.binding, readyRef: inheritanceRefV1(readyKey, ready) })
            || meta.inheritedAtSeedLength !== p.nativeCut.seedLength
            || meta[p.nativeCut.kind === 'native-fork' ? 'inheritedFrom' : 'freshBranchFrom'] !== p.parentSessionId
            || ancestor && (!inheritanceSameV1(ancestor.nativeCut, p.nativeCut)
                || p.parentSessionId !== ancestor.parentSessionId || p.operationId !== ancestor.operationId
                || !inheritanceSameV1(ancestor.preparedRef, ready.binding.preparedRef)
                || !inheritanceSameV1(ancestor.applyIntentRef, ready.binding.applyIntentRef)
                || !inheritanceSameV1(ancestor.commitRef, ready.binding.commitRef)))
            refuse();
        exact(sid, ready.binding.preparedRef);
        exact(sid, commit.editBaselineRef);
        exact(sid, commit.editBaselineSlotRef);
        exact(sid, commit.materialBaselineRef);
        exact(p.originalBinding.sourceRecordSessionId, p.originalBinding.importRecordRef);
        for (const layer of p.editLayers)
            for (const event of layer.events)
                exact(layer.ownerSessionId, event.ref);
        for (const publication of p.materialPublications) {
            const owner = publication.ownerSessionId, snapshot = exact(owner, publication.snapshotRef);
            exact(owner, publication.planRef);
            const body = roleplayStorySnapshotBodyRefV1(publication.snapshotRef.key, snapshot);
            if (body)
                exact(owner, body);
            if (snapshot.encoding === 'core-program-opening-material-record-v1') {
                exact(owner, snapshot.seedRef);
                exact(owner, snapshot.inputRef);
            }
        }
        const binding = { ...ready.binding, readyRef: inheritanceRefV1(readyKey, ready) };
        sources.set(sid, { prepared: p, binding });
        for (const seed of p.authorChatForkBasesV3 ?? []) {
            if (seed.parentRoot.head || seed.parentRoot.base)
                authorForks.push({ seed, prepared: binding.preparedRef });
        }
        if (p.authorChatScopeBirthV1)
            exact(sid, p.authorChatScopeBirthV1.recordRef);
        const floatingOpening = p.frozenNonNumericalOpeningV1;
        if (floatingOpening && floatingOpening.kind !== 'not-inherited') {
            const opening = floatingOpening.frozenOpening;
            exact(sid, opening.scopeFactsRef);
            exact(opening.ownerSessionId, opening.intentRef);
        }
        const program = p.frozenProgramAbsenceOpeningV1;
        if (program?.kind === 'program-absence') {
            exact(sid, program.recordRef);
            const { ownerSessionId, data } = program.record.closure;
            for (const ref of [data.refs.seed, data.refs.input, data.refs.intent])
                exact(ownerSessionId, ref);
        }
        // The card exporter reaches the already selected intent through the old
        // owner address. A frozen seed may also be needed for the receipt join.
        if (p.nativeCut.kind === 'native-fork' && p.nativeCut.seedLength > 0) {
            const intentKey = openingIntentKey(p.parentSessionId, p.originalBinding.importId), intent = table.get(intentKey);
            if (inheritanceObjectV1(intent) && intent.status === 'completed' && intent.sessionId === p.parentSessionId) {
                requireRow(p.parentSessionId, intentKey);
                if (intent.schemaVersion === 7) {
                    validateInheritanceRefV1(intent.seedRef);
                    exact(p.parentSessionId, intent.seedRef);
                }
            }
        }
    }
    transaction(subject);
    for (const ancestor of subject.ancestors) {
        const raw = exact(ancestor.childSessionId, ancestor.preparedRef), p = validatePreparedInheritanceV1(raw);
        if (p.childSessionId !== ancestor.childSessionId)
            refuse();
        transaction(p, ancestor);
    }
    const requiredBook = subject.worldbookBaseV1, activeBook = table.get(worldbookBindingKey(id));
    // A published child reads its frozen pages through this installed binding.
    // An absent binding cannot establish which parent rows it will still need.
    if (activeBook !== requiredBook && !inheritanceSameV1(activeBook, requiredBook))
        refuse();
    if (requiredBook)
        book(requiredBook);
    if (authorForks.length && !readers?.author)
        refuse();
    readers?.author?.(table, id, authorForks, (ownerSessionId, key) => retain({ table: 'branch', ownerSessionId, key }));
    if (archiveSchemaPublication(table, id))
        readers?.schema?.(id, sources, retain);
    if (archiveLegacyPublication(table, id)) {
        if (!readers?.legacy)
            return refuse();
        readers.legacy(id, sources, retain);
    }
    return [...rows.values()];
}
/** Load numerical owners only for a Native survivor with their published
 * branch records. Source execution and plain fork admission stay synchronous. */
export async function readTavernSourceArchiveSurvivor(tables, id, native) {
    const [author, schema, legacy] = await Promise.all([import('./roleplay-author-chat-state.js'),
        archiveSchemaPublication(tables.branch, id) ? import('./roleplay-mvu-schema-derived.js') : undefined,
        archiveLegacyPublication(tables.branch, id) ? import('./roleplay-mvu-derived.js') : undefined]);
    try {
        return readTavernSourceArchiveRecordsV1(tables.branch, id, native, {
            author: author.readAuthorChatArchiveRowsV3,
            schema: schema ? (sid, sources, visit) => schema.visitMvuSchemaArchiveRecords(tables, sid, sources, visit) : undefined,
            legacy: legacy ? (sid, sources, visit) => legacy.visitMvuDerivedArchiveRecords(tables, sid, sources, visit) : undefined,
        });
    }
    catch (error) {
        if (error instanceof Error && error.message === 'ARCHIVE_PURGE_EXTERNAL_SOURCE')
            throw error;
        throw Error('ARCHIVE_PURGE_EXTERNAL_SOURCE', { cause: error });
    }
}
export function sourceReadBudgetV1() { return { refs: new Map() }; }
export function createSourceInheritanceStorageV1(deps) {
    const tables = deps.tables;
    const writtenPrepared = new WeakSet();
    // The scoped Domain retires a version on every committed write or delete.
    // A decoded packet can be collected as soon as its readers release it.
    const decodedVersions = new WeakMap();
    function observeReadV1(budget, key, value, publication) {
        const sha256 = publication
            ? publication.sha256 ??= inheritanceDataSha256V1(value)
            : inheritanceDataSha256V1(value);
        const previous = budget.refs.get(key);
        if (previous) {
            if (previous.sha256 !== sha256)
                inheritanceFailV1('SOURCE_INHERITANCE_SOURCE_CHANGED', key);
            return previous.value;
        }
        budget.refs.set(key, { sha256, value });
        return value;
    }
    function rowFromRawV1(table, key, raw, budget) {
        const value = raw === undefined ? null : table === 'branch'
            ? readCurrentKey(key, raw, undefined, budget) : inheritanceDataV1(raw, budget);
        if (raw !== undefined && !inheritanceObjectV1(value))
            inheritanceFailV1('SOURCE_INHERITANCE_INVALID', `${table}:${key}`);
        return { table, key, exists: raw !== undefined, sha256: raw === undefined ? 'missing' : recordSha256(value),
            value: value };
    }
    function readRow(table, key, budget) {
        return rowFromRawV1(table, key, tables[table].get(key), budget);
    }
    function inventory(sid, includeWorldbook = true) {
        if (!inheritanceIdV1(sid))
            inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
        const rows = new Map(), prefix = `${sid}__`, budget = { bytes: 0, nodes: 0 };
        for (const table of ['cards', 'worldbook', 'rules', 'opening']) {
            if (table === 'worldbook' && !includeWorldbook)
                continue;
            for (const [key, value] of tables[table].entriesPrefix?.(prefix) ?? tables[table].entries()) {
                if (typeof key !== 'string')
                    inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
                if (!key.startsWith(prefix))
                    continue;
                const row = rowFromRawV1(table, key, value, budget);
                rows.set(`${table}:${key}`, row);
                if (rows.size > TAVERN_SOURCE_INHERITANCE_BOUNDS_V1.rows)
                    inheritanceFailV1('SOURCE_INHERITANCE_BUDGET');
            }
        }
        for (const [table, suffix] of [['branch', 'settings'], ['rules', 'spec'], ['opening', 'scene'], ['status', 'spec']]) {
            const key = `${sid}__${suffix}`, address = `${table}:${key}`;
            if (!rows.has(address))
                rows.set(address, readRow(table, key, budget));
        }
        const result = [...rows.values()].sort((a, b) => `${a.table}:${a.key}` < `${b.table}:${b.key}` ? -1 :
            `${a.table}:${a.key}` > `${b.table}:${b.key}` ? 1 : 0);
        validateStaticInventoryV1(result, sid);
        return result;
    }
    function readKey(key, budget) {
        return readCurrentKey(key, tables.branch.get(key), budget);
    }
    function maintainedRecordOwnerV1(key, raw) {
        const sid = key.slice(0, key.lastIndexOf('__'));
        if (inheritanceIdV1(sid) && tavernSourceOwnedRecordKeysV1(sid).has(key))
            return sid;
        if (inheritanceObjectV1(raw) && raw.encoding === 'native-tavern-source-edit-baseline-slot-v1'
            && inheritanceHashV1(raw.identitySha256) && key === tavernSourceEditSlotKeyV1(raw.identitySha256)) {
            return inheritanceObjectV1(raw.identity) && inheritanceIdV1(raw.identity.sessionId)
                ? raw.identity.sessionId : undefined;
        }
        return undefined;
    }
    /** Exact maintained address families share the same grammar for fresh
     * assembly and historical reads. An encoding or a prefix alone grants no
     * exemption from the independent raw-leaf reader. */
    function decodeMaintainedRecordV1(key, raw, owner) {
        let value;
        switch (key) {
            case tavernSourcePreparedKeyV1(owner):
                value = validatePreparedInheritanceV1(raw);
                break;
            case tavernSourceApplyKeyV1(owner):
                value = validateApplyInheritanceV1(raw);
                break;
            case tavernSourceCommitKeyV1(owner):
                value = validateCommitInheritanceV1(raw);
                break;
            case tavernSourceReadyKeyV1(owner):
                value = validateReadyInheritanceV1(raw);
                break;
            case tavernSourceEditBaselineKeyV1(owner):
                value = validateFrozenSourceEditBaselineV1(raw);
                break;
            case tavernSourceMaterialBaselineKeyV1(owner):
                value = validateTavernSourceMaterialBaselineV1(raw);
                break;
            case tavernSourceMigrationKeyV1(owner):
                value = validateTavernSourceLegacyMigrationRecordV1(raw);
                break;
            case tavernSourceFrozenPromptScopeKeyV1(owner):
                value = validateFrozenPromptScopeRecordV1(raw);
                break;
            case tavernSourceOrdinaryScopeBirthKeyV1(owner):
                value = validateAuthorChatScopeBirthRecordV1(raw);
                break;
            case tavernSourceProgramAbsenceOpeningKeyV1(owner):
                value = validateTavernSourceProgramAbsenceOpeningRecordV1(raw);
                break;
            default:
                value = validateInheritanceEditSlotV1(raw);
                if (value.identity.sessionId !== owner)
                    inheritanceFailV1('SOURCE_INHERITANCE_INVALID', key);
                return value;
        }
        if (value.childSessionId !== owner)
            inheritanceFailV1('SOURCE_INHERITANCE_INVALID', key);
        return value;
    }
    function copyImportRecordV1(raw, budget) {
        try {
            return cloneRoleplayTavernLoreImportRecordV1(raw, TAVERN_SOURCE_INHERITANCE_BOUNDS_V1.bytes, undefined, budget);
        }
        catch (error) {
            inheritanceFailV1(error instanceof TavernLoreDataFailureV1 && error.code === 'LORE_DATA_BUDGET'
                ? 'SOURCE_INHERITANCE_BUDGET' : 'SOURCE_INHERITANCE_INVALID');
        }
    }
    function readCurrentKey(key, raw, budget, leafBudget) {
        if (raw === undefined)
            inheritanceFailV1('SOURCE_INHERITANCE_MISSING', key);
        const version = tables.branch.versionOf?.(key, raw);
        let publication = version && decodedVersions.get(version);
        const parsed = publication?.parsed?.deref();
        if (parsed)
            return budget ? observeReadV1(budget, key, parsed, publication) : parsed;
        const owner = maintainedRecordOwnerV1(key, raw);
        let actual;
        if (owner !== undefined) {
            const owned = writtenPrepared.has(raw) || isValidatedSourcePublicationV1(raw);
            actual = decodeMaintainedRecordV1(key, owned ? raw : cloneRecord(raw), owner);
        }
        else if (inheritanceObjectV1(raw) && [4, 5].includes(Number(raw.schemaVersion))
            && inheritanceIdV1(raw.sessionId) && inheritanceIdV1(raw.importId)
            && key === `${raw.sessionId}__import-${raw.importId}`)
            actual = copyImportRecordV1(raw, leafBudget);
        else
            actual = inheritanceDataV1(raw, leafBudget);
        if (version && !publication) {
            publication = {};
            decodedVersions.set(version, publication);
        }
        // Leaf readers return editable copies and charge their own aggregate budget.
        // Only a maintained parser's detached immutable result can be shared.
        if (publication && owner !== undefined && actual && typeof actual === 'object' && Object.isFrozen(actual))
            publication.parsed = new WeakRef(actual);
        return budget ? observeReadV1(budget, key, actual, publication) : actual;
    }
    function readRef(ref, budget) {
        validateInheritanceRefV1(ref);
        const observed = budget ?? sourceReadBudgetV1();
        const actual = readKey(ref.key, observed);
        const actualSha256 = observed.refs.get(ref.key).sha256;
        if (actualSha256 !== ref.sha256)
            inheritanceFailV1('SOURCE_INHERITANCE_INVALID', ref.key);
        return actual;
    }
    async function putExact(table, key, value, prior = undefined) {
        // Source supplies admitted DATA. Domain owns its immutable stored rows;
        // comparing an actual observation neither retains nor freezes that row.
        const target = value, actual = tables[table].get(key);
        if (actual !== undefined && (actual === target || inheritanceSameV1(actual, target)))
            return;
        if (actual !== prior && !inheritanceSameV1(actual, prior))
            inheritanceFailV1('SOURCE_INHERITANCE_CHILD_CONFLICT', `${table}:${key}`);
        try {
            await tables[table].put(key, target);
            return;
        }
        catch { /* A rejected acknowledgement is ambiguous. */ }
        // A fulfilled Domain put owns its committed value. Resolve loss of that
        // acknowledgement against the actual address before publishing ready.
        const readback = tables[table].get(key);
        if (readback !== target && !inheritanceSameV1(readback, target)) {
            inheritanceFailV1('SOURCE_INHERITANCE_WRITE_UNCONFIRMED', `${table}:${key} (put rejected)`);
        }
    }
    async function putPrepared(value) {
        await putExact('branch', tavernSourcePreparedKeyV1(value.childSessionId), value);
        writtenPrepared.add(value);
    }
    function native(sid) {
        const actual = deps.readNativeSession(sid);
        if (!actual || actual.id !== sid || actual.header.id !== undefined && actual.header.id !== sid)
            inheritanceFailV1('SOURCE_INHERITANCE_NATIVE_UNAVAILABLE', sid);
        // Native sessions and retained ancestry already own contiguous event sequences.
        return actual;
    }
    function numerical(sid, pointer, rows, options) {
        if (!deps.readNumericalSourceCapture)
            inheritanceFailV1('SOURCE_INHERITANCE_NUMERICAL_CAPTURE_UNAVAILABLE');
        const statusSpec = rows.find(row => row.table === 'status' && row.key === `${sid}__spec`), openingScene = rows.find(row => row.table === 'opening' && row.key === `${sid}__scene`);
        let input, openingContext;
        const { captured, references, inheritedImport } = options ?? {};
        if (captured) {
            const current = captured.source.current;
            openingContext = { context: current.openingContext.context, bindingSha256: current.openingContext.bindingSha256 };
            input = { sessionId: sid, pointer: captured.contributionInput.activePointer,
                imported: captured.contributionInput.activeImport,
                versions: { cards: current.cards, worldbook: current.worldbook, rules: current.rules, settings: current.settings },
                statusSpecSha256: statusSpec.sha256, openingSha256: openingScene.sha256,
                openingContextBindingSha256: openingContext.bindingSha256 };
        }
        else if (inheritedImport) {
            openingContext = inheritanceDataV1(deps.readOpeningContext(sid));
            const versionsFor = (table) => Object.fromEntries(rows.filter(row => row.table === table && row.exists)
                .map(row => [row.key.slice(sid.length + 2), row.sha256]));
            input = { sessionId: sid, pointer: pointer, imported: inheritedImport,
                versions: { cards: versionsFor('cards'), worldbook: versionsFor('worldbook'),
                    rules: rows.find(row => row.table === 'rules' && row.key === `${sid}__spec`).sha256,
                    settings: rows.find(row => row.table === 'branch' && row.key === `${sid}__settings`).sha256 },
                statusSpecSha256: statusSpec.sha256, openingSha256: openingScene.sha256,
                openingContextBindingSha256: openingContext.bindingSha256 };
        }
        else {
            const { imported, ...metadata } = deps.readNumericalSourceCapture(sid);
            input = { ...inheritanceDataV1(metadata), imported };
            openingContext = inheritanceDataV1(deps.readOpeningContext(sid));
        }
        const imported = input.imported;
        if (!imported)
            inheritanceFailV1('SOURCE_INHERITANCE_NUMERICAL_CAPTURE_UNAVAILABLE');
        // The numerical descriptor uses this projection. The original import is
        // retained at its Source ref, so copies of its attachment do not enter the fork.
        const importIdentity = inheritanceDataV1({ importId: imported.importId, rawSha256: imported.rawSha256,
            normalizedSha256: imported.normalizedSha256,
            ...(imported.fieldProof === undefined ? {} : { fieldProof: imported.fieldProof }), activation: imported.activation });
        return validateNumericalCapture({ schemaVersion: references ? 3 : 2,
            encoding: references ? 'native-tavern-numerical-source-capture-v3' : 'native-tavern-numerical-source-capture-v2',
            inputSource: { ...input, imported: importIdentity }, sessionId: sid, pointer, importIdentity,
            recordVersions: input.versions, statusSpec, openingScene, openingContext, staticRows: rows });
    }
    function original(capture) {
        const { source, contributionInput } = capture;
        if (source.inheritance)
            return source.inheritance.originalBinding;
        const o = source.original, importRecordRef = { key: o.importRecordRef.key, sha256: o.importRecordRef.sha256 }, activation = contributionInput.activeImport.activation;
        if (!activation)
            inheritanceFailV1('SOURCE_INHERITANCE_ORIGINAL_CHANGED');
        return { sourceRecordSessionId: source.sourceRecordSessionId, importId: o.activePointer.importId,
            rawSha256: o.rawSha256, normalizedSha256: o.normalizedSha256, coverageSha256: o.coverageSha256,
            transactionId: o.transactionId, normalizer: source.normalizer, documentSha256: o.documentSha256, dataSha256: o.dataSha256,
            importRecordRef, activationSha256: recordSha256(activation),
            originalPointer: o.activePointer, originalPointerRef: { table: 'branch', key: o.activePointerRef.key, exists: true,
                sha256: o.activePointerRef.sha256 },
            ...(source.legacyInheritance ? { legacyCopy: source.legacyInheritance } : {}) };
    }
    function assertOriginal(binding) {
        const ref = binding.importRecordRef;
        const record = tables.branch.get(ref.key);
        if (record === undefined)
            inheritanceFailV1('SOURCE_INHERITANCE_MISSING', ref.key);
        const version = tables.branch.versionOf?.(ref.key, record);
        let sha256 = version && decodedVersions.get(version)?.sha256;
        if (sha256 === undefined) {
            const observed = sourceReadBudgetV1();
            readCurrentKey(ref.key, record, observed);
            sha256 = observed.refs.get(ref.key).sha256;
        }
        if (sha256 !== ref.sha256)
            inheritanceFailV1('SOURCE_INHERITANCE_INVALID', ref.key);
        // This historical read consumes identity fields. A current publication
        // already admitted by readCurrentKey needs no editable copy of the card.
        if (!inheritanceObjectV1(record) || record.sessionId !== binding.sourceRecordSessionId || record.importId !== binding.importId
            || record.rawSha256 !== binding.rawSha256 || record.normalizedSha256 !== binding.normalizedSha256
            || recordSha256(record.activation) !== binding.activationSha256)
            inheritanceFailV1('SOURCE_INHERITANCE_ORIGINAL_CHANGED');
    }
    function validatePublications(raw) {
        if (!Array.isArray(raw) || raw.length > TAVERN_SOURCE_INHERITANCE_BOUNDS_V1.publications)
            inheritanceFailV1('SOURCE_INHERITANCE_BUDGET');
        const seen = new Set();
        for (const pub of raw) {
            const auxiliary = pub.kind === 'author-generation-effects';
            inheritanceExactV1(pub, ['ownerSessionId', 'nativeSeq', 'nativeEventSha256', 'snapshotRef', 'planRef', 'nativeRecordSha256',
                ...auxiliary ? ['kind', 'acceptedRef'] : []]);
            if (auxiliary) {
                inheritanceExactV1(pub.acceptedRef, ['seq', 'sha256']);
                if (typeof pub.acceptedRef.seq !== 'number' || typeof pub.nativeSeq !== 'number'
                    || !Number.isSafeInteger(pub.acceptedRef.seq) || pub.acceptedRef.seq < 0 || pub.acceptedRef.seq >= pub.nativeSeq
                    || !inheritanceHashV1(pub.acceptedRef.sha256))
                    inheritanceFailV1('SOURCE_INHERITANCE_MATERIAL_INVALID');
            }
            validateInheritanceRefV1(pub.snapshotRef);
            validateInheritanceRefV1(pub.planRef);
            if (!inheritanceIdV1(pub.ownerSessionId) || typeof pub.nativeSeq !== 'number' || !Number.isSafeInteger(pub.nativeSeq) || pub.nativeSeq < 0
                || !inheritanceHashV1(pub.nativeEventSha256) || !inheritanceHashV1(pub.nativeRecordSha256)
                || seen.has(`${pub.nativeSeq}`))
                inheritanceFailV1('SOURCE_INHERITANCE_MATERIAL_INVALID');
            seen.add(`${pub.nativeSeq}`);
        }
        // The Native-bound material reader owns the published snapshot/plan rows.
        // Source retains their references; re-admitting the derived layout here
        // applies raw Source limits to already admitted, repeated producer data.
    }
    function writesFor(parent, child, rows, references = false) {
        const existing = inventory(child, !references), parentKeys = new Set(rows.map(row => `${row.table}:${child}__${row.key.slice(parent.length + 2)}`));
        for (const row of existing)
            if (row.exists && !parentKeys.has(`${row.table}:${row.key}`))
                inheritanceFailV1('SOURCE_INHERITANCE_CHILD_CONFLICT', `${row.table}:${row.key}`);
        return rows.map(row => {
            const childKey = `${child}__${row.key.slice(parent.length + 2)}`;
            if (row.reference)
                return { table: row.table, parentKey: row.key, childKey,
                    prior: { table: row.table, key: childKey, exists: false, sha256: 'missing', value: null }, next: { ...row, key: childKey },
                    policy: 'exact-static-copy' };
            const prior = readRow(row.table, childKey);
            const settings = row.table === 'branch' && row.key === `${parent}__settings`;
            if (prior.exists && !settings)
                inheritanceFailV1('SOURCE_INHERITANCE_CHILD_CONFLICT', `${row.table}:${childKey}`);
            if (row.value)
                for (const key of ['sessionId', 'ownerSessionId', 'branchId'])
                    if (row.value[key] !== undefined)
                        inheritanceFailV1('SOURCE_INHERITANCE_STATIC_OWNER_UNSUPPORTED', `${row.table}:${row.key}/${key}`);
            const value = settings && prior.exists ? { ...row.value, ...prior.value } : row.value, next = { table: row.table, key: childKey, exists: row.exists || settings && prior.exists,
                sha256: value === null ? 'missing' : recordSha256(value), value };
            return { table: row.table, parentKey: row.key, childKey, prior, next,
                policy: settings ? 'parent-settings-then-explicit-child-fields' : 'exact-static-copy' };
        });
    }
    async function freezeOrdinaryScopeBirth(parent, child, operationId, cut, entries) {
        if (!entries.some(entry => entry.scopeRef !== null))
            return undefined;
        const record = validateAuthorChatScopeBirthRecordV1(sealInheritanceDataV1({ schemaVersion: 1,
            encoding: 'native-mvu-ordinary-scope-birth-v1', authority: 'consumer-data-only', childSessionId: child,
            parentSessionId: parent, operationId, nativeCut: cut, entries }, 'recordSha256')), recordRef = inheritanceRefV1(tavernSourceOrdinaryScopeBirthKeyV1(child), record);
        await putExact('branch', recordRef.key, record);
        return { record, recordRef };
    }
    async function freezeNonNumericalOpening(parent, child, cut, input) {
        if (input === undefined)
            return undefined;
        const captured = input;
        if (captured.kind === 'not-inherited') {
            if (cut.seedLength !== 0)
                inheritanceFailV1('SOURCE_INHERITANCE_OPENING_INVALID');
            return validateFrozenNonNumericalOpeningV1(sealInheritanceDataV1(captured, 'frozenSha256'));
        }
        inheritanceExactV1(captured, ['schemaVersion', 'encoding', 'kind', 'frozenOpening', 'openingEventSpan']);
        inheritanceExactV1(captured.frozenOpening, ['ownerSessionId', 'intent', 'intentRef', 'nativeReceipt', 'scopeFacts', 'noNumericalInventory']);
        if (cut.kind !== 'native-fork' || captured.openingEventSpan.turnEndSeq >= cut.seedLength)
            inheritanceFailV1('SOURCE_INHERITANCE_OPENING_INVALID');
        // The parent already proved the entire domain. Only its original opening
        // belongs here. Older saves can wrap it in several parent Source proofs.
        // Keep this fork's own parent, inventory, Native span and storage address.
        let scopeFacts = captured.frozenOpening.scopeFacts;
        while (inheritanceObjectV1(scopeFacts) && scopeFacts.encoding === 'native-prompt-inherited-scope-facts-v2') {
            scopeFacts = scopeFacts.sourceProof.input.frozenOpening.scopeFacts;
        }
        const scope = validateFrozenPromptScopeRecordV1(sealInheritanceDataV1({ schemaVersion: 1,
            encoding: 'native-tavern-frozen-prompt-scope-record-v1', authority: 'consumer-data-only',
            childSessionId: child, parentSessionId: parent, scopeFacts,
            scopeFactsSha256: inheritanceDataSha256V1(scopeFacts) }, 'recordSha256')), scopeFactsRef = inheritanceRefV1(tavernSourceFrozenPromptScopeKeyV1(child), scope), packet = validateFrozenNonNumericalOpeningV1(sealInheritanceDataV1({ ...captured,
            frozenOpening: { ...captured.frozenOpening, scopeFacts, scopeFactsRecord: scope, scopeFactsRef } }, 'frozenSha256'));
        // Validate the complete prospective datum first; then bind to a real row.
        // No circular reference to prepared and no checksum-only persisted proof.
        await putExact('branch', scopeFactsRef.key, scope);
        if (!inheritanceSameV1(readRef(scopeFactsRef), scope))
            inheritanceFailV1('SOURCE_INHERITANCE_OPENING_INVALID');
        return packet;
    }
    async function freezeProgramAbsenceOpening(parent, child, cut, input) {
        if (input === undefined)
            return undefined;
        const closure = validateProgramAbsenceOpeningClosureV1(input);
        if (cut.seedLength === 0) {
            return validateFrozenProgramAbsenceOpeningV1(sealInheritanceDataV1({ schemaVersion: 1,
                encoding: 'native-tavern-source-program-absence-opening-v1', kind: 'not-inherited', reason: 'fresh-cut-zero' }, 'frozenSha256'));
        }
        const record = validateTavernSourceProgramAbsenceOpeningRecordV1(sealInheritanceDataV1({ schemaVersion: 1,
            encoding: 'native-tavern-source-program-absence-opening-record-v1', authority: 'consumer-data-only',
            childSessionId: child, parentSessionId: parent, closure, closureSha256: closure.closureSha256 }, 'recordSha256')), recordRef = inheritanceRefV1(tavernSourceProgramAbsenceOpeningKeyV1(child), record), packet = validateFrozenProgramAbsenceOpeningV1(sealInheritanceDataV1({ schemaVersion: 1,
            encoding: 'native-tavern-source-program-absence-opening-v1', kind: 'program-absence', record, recordRef }, 'frozenSha256'));
        assertFrozenProgramAbsenceOpeningCutV1(packet, cut);
        // Archive first, then exact readback. Prepared is written by the caller
        // only after this await; a checksum never stands in for actual persistence.
        await putExact('branch', recordRef.key, record);
        if (!inheritanceSameV1(readRef(recordRef), record))
            inheritanceFailV1('SOURCE_INHERITANCE_OPENING_INVALID');
        return packet;
    }
    return { readRow, inventory, readKey, readRef, putExact, putPrepared, native, numerical,
        original, assertOriginal, validatePublications, writesFor,
        freezeOrdinaryScopeBirth, freezeNonNumericalOpening, freezeProgramAbsenceOpening };
}
