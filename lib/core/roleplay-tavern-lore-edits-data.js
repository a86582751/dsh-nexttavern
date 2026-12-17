// Generated from runtime/alpha3/src/core/roleplay-tavern-lore-edits-data.ts; edit the TypeScript source.
/** Persisted schema/hash ownership for the independent append-only lore editor.
 * Historical edit SourceSHA is a CAS read basis, never current permission. */
import { recordSha256, sha256 } from './roleplay-data.js';
import { captureTavernLoreSourceCounterWitnessV1, parseTavernLoreSourceCounterWitnessV1 } from './roleplay-tavern-lore-source.js';
import { cloneSchemaData } from './tavern-mvu-schema-data.js';
import { isAuthorMetadataRequestV1 } from './roleplay-tavern-source-author-metadata.js';
import { cloneRoleplayTavernLoreDataV1, TavernLoreDataFailureV1 } from './roleplay-tavern-lore-data.js';
import { composeRoleplayTavernCurrentOverlayV1 } from './roleplay-tavern-current-overlay.js';
import { compileTavernLoreBookV1, validateTavernLoreAbsentSourceReferenceV1, materializeTavernLoreEntryFieldsV1 } from './tavern-lore-compiler.mjs';
/** Project the authoritative membership once for both a published edit cut
 * and an adopted book. Only the original membership owns the old object keys. */
export function materializeTavernMembershipBookV1(primary, membership, fields) {
    const { members } = membership, book = structuredClone(fields);
    const sameMembership = primary.entries.length === members.length && members.every((member, index) => {
        const original = primary.entries[index];
        return member.identity.kind === 'original' && member.identity.rawEntryPointer === original.ref.entryPointer
            && member.identity.rawEntrySha256 === original.ref.entrySha256;
    });
    const entries = members.map((member, index) => {
        const extensions = member.rawEntry.extensions, rawDisplay = extensions && typeof extensions === 'object' && !Array.isArray(extensions)
            ? extensions.display_index : undefined;
        const entry = (rawDisplay ?? index) === member.displayIndex ? structuredClone(member.rawEntry)
            : materializeTavernLoreEntryFieldsV1(member.rawEntry, { displayIndex: member.displayIndex });
        // A fresh decoder assigns absent ids/display indexes from the exported
        // order. A real membership change must retain the current member's UID.
        if (!sameMembership && !Object.hasOwn(entry, 'id'))
            entry.id = member.uid;
        return entry;
    });
    if (!sameMembership || !primary.value)
        book.entries = entries;
    else if (entries.length === 0) {
        if (Object.hasOwn(primary.value, 'entries'))
            book.entries = structuredClone(primary.value.entries);
    }
    else
        book.entries = Array.isArray(primary.value.entries) ? entries
            : Object.fromEntries(primary.entries.map((original, index) => [original.entryKey, entries[index]]));
    return book;
}
/** One author-book materializer for Native export and numerical Source.
 * Open book/entry fields remain intact; membership and order use the actual
 * published journal fold rather than a second interpretation of mutations. */
export function materializeTavernEffectiveBookV1(source, published, legacy) {
    const primary = source.original.primary;
    const { entries: originalCollection, ...fields } = primary.value ?? {};
    if (published.currentNativeMembership)
        return materializeTavernMembershipBookV1(primary, published.currentNativeMembership, fields);
    const book = primary.value === null ? undefined : structuredClone(fields);
    if (book) {
        const overlay = legacy.entries.length === 0 ? published.overlay : published.overlay.entries.length === 0 ? legacy
            : composeRoleplayTavernCurrentOverlayV1(legacy, published.overlay);
        const edits = new Map(overlay.entries.map(entry => [entry.rawEntryPointer, entry.fields]));
        const collection = primary.entries.length === 0 ? structuredClone(originalCollection) : Array.isArray(originalCollection) ? [] : {}, target = collection;
        for (const entry of primary.entries) {
            const edited = edits.get(entry.ref.entryPointer);
            target[entry.entryKey] = edited
                ? materializeTavernLoreEntryFieldsV1(entry.value, edited) : structuredClone(entry.value);
        }
        if (Object.hasOwn(primary.value, 'entries'))
            book.entries = collection;
    }
    return book;
}
export const TAVERN_LORE_EDITS_BOUNDS_V1 = Object.freeze({ events: 256, journalBytes: 8_388_608,
    requestBytes: 1_048_576, recordBytes: 1_114_112, dataBytes: 16_777_216, nodes: 131_072, depth: 66 });
const ID = /^[a-zA-Z0-9_-]{1,128}$/;
const OPERATION_ID = /^[a-zA-Z0-9_:-]{1,128}$/;
const HASH = /^[a-f0-9]{64}$/;
export const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const hash = (value) => typeof value === 'string' && HASH.test(value);
/** Snapshot shape only. The journal owner parses the actual head/event chain
 * once during cold reconstruction against the immutable import identity. */
export function validateMvuEffectiveLoreSourceV1(value) {
    if (!object(value) || value.schemaVersion !== 1 || value.encoding !== 'native-mvu-effective-lore-source-v1'
        || !hash(value.originalDocumentSha256))
        fail('JOURNAL_SCHEMA_INVALID');
    const common = ['schemaVersion', 'encoding', 'originalDocumentSha256', 'kind'];
    const ref = (input) => {
        if (!object(input))
            fail('JOURNAL_SCHEMA_INVALID');
        exact(input, ['key', 'sha256'], 'JOURNAL_SCHEMA_INVALID');
        if (typeof input.key !== 'string' || !hash(input.sha256))
            fail('JOURNAL_SCHEMA_INVALID');
    };
    const inherited = (input) => {
        if (!object(input))
            fail('JOURNAL_SCHEMA_INVALID');
        exact(input, ['baselineRef', 'slotRef'], 'JOURNAL_SCHEMA_INVALID');
        ref(input.baselineRef);
        ref(input.slotRef);
    };
    if (value.kind === 'catalog-collection') {
        exact(value, [...common, 'profileId', 'primaryBookId', 'books', 'bindings'], 'JOURNAL_SCHEMA_INVALID');
        if (typeof value.profileId !== 'string' || !value.profileId
            || value.primaryBookId !== null && typeof value.primaryBookId !== 'string'
            || !Array.isArray(value.books) || !Array.isArray(value.bindings))
            fail('JOURNAL_SCHEMA_INVALID');
        for (const book of value.books) {
            if (!object(book))
                fail('JOURNAL_SCHEMA_INVALID');
            exact(book, ['bookId', 'contentRef', 'metadataRef', 'binding'], 'JOURNAL_SCHEMA_INVALID');
            if (typeof book.bookId !== 'string' || !book.bookId
                || typeof book.binding !== 'string' || !['global', 'primary', 'additional', 'chat'].includes(book.binding))
                fail('JOURNAL_SCHEMA_INVALID');
            ref(book.contentRef);
            ref(book.metadataRef);
        }
    }
    else if (value.kind === 'legacy-rows')
        exact(value, common, 'JOURNAL_SCHEMA_INVALID');
    else if (value.kind === 'inherited') {
        exact(value, [...common, 'baselineRef', 'slotRef'], 'JOURNAL_SCHEMA_INVALID');
        ref(value.baselineRef);
        ref(value.slotRef);
    }
    else if (value.kind === 'published') {
        exact(value, [...common, 'head', 'headRef', 'eventRefs', ...Object.hasOwn(value, 'inherited') ? ['inherited'] : []], 'JOURNAL_SCHEMA_INVALID');
        if (!object(value.head) || !object(value.headRef) || value.headRef.exists !== true || !Array.isArray(value.eventRefs)
            || value.eventRefs.length > TAVERN_LORE_EDITS_BOUNDS_V1.events)
            fail('JOURNAL_SCHEMA_INVALID');
        exact(value.headRef, ['key', 'sha256', 'exists'], 'JOURNAL_SCHEMA_INVALID');
        if (typeof value.headRef.key !== 'string' || !hash(value.headRef.sha256))
            fail('JOURNAL_SCHEMA_INVALID');
        for (const row of value.eventRefs)
            ref(row);
        if (Object.hasOwn(value, 'inherited'))
            inherited(value.inherited);
    }
    else
        fail('JOURNAL_SCHEMA_INVALID');
}
export const same = (left, right) => recordSha256(left) === recordSha256(right);
export class LoreEditFailureV1 extends Error {
    diagnostic;
    constructor(diagnostic) {
        super(diagnostic.code);
        this.diagnostic = diagnostic;
        this.name = 'LoreEditFailureV1';
    }
}
export function fail(code, detail) {
    throw new LoreEditFailureV1({ code, ...(detail ? { detail } : {}) });
}
export function freeze(value) {
    if (value && typeof value === 'object') {
        for (const child of Object.values(value))
            freeze(child);
        Object.freeze(value);
    }
    return value;
}
export function strictData(value, bytes) {
    try {
        return cloneSchemaData(value, bytes, { nodes: TAVERN_LORE_EDITS_BOUNDS_V1.nodes, depth: TAVERN_LORE_EDITS_BOUNDS_V1.depth });
    }
    catch (error) {
        fail(error instanceof Error && /LIMIT/.test(error.message) ? 'DATA_BUDGET' : 'REQUEST_DATA_INVALID');
    }
}
export function boundedLoreEditData(value) {
    try {
        return cloneRoleplayTavernLoreDataV1(value, TAVERN_LORE_EDITS_BOUNDS_V1.dataBytes);
    }
    catch (error) {
        fail(error instanceof TavernLoreDataFailureV1 && error.code === 'LORE_DATA_BUDGET'
            ? 'DATA_BUDGET' : 'REQUEST_DATA_INVALID');
    }
}
export function exact(value, keys, code) {
    if (Object.keys(value).length !== keys.length || Object.keys(value).some(key => !keys.includes(key)))
        fail(code);
}
export function sessionId(value) {
    if (typeof value !== 'string' || !ID.test(value))
        fail('REQUEST_INVALID');
}
export function operationIdData(value) {
    if (typeof value !== 'string' || !OPERATION_ID.test(value))
        fail('REQUEST_INVALID');
}
export function requestData(raw) {
    const value = strictData(raw, TAVERN_LORE_EDITS_BOUNDS_V1.requestBytes);
    if (!object(value))
        fail('REQUEST_INVALID');
    exact(value, ['sessionId', 'expectedSourceSha256', 'expectedRevision', 'operationId', 'rawEntryPointer', 'rawEntrySha256', 'fields'], 'REQUEST_INVALID');
    sessionId(value.sessionId);
    operationIdData(value.operationId);
    if (!hash(value.expectedSourceSha256) || !hash(value.rawEntrySha256) || typeof value.expectedRevision !== 'number'
        || !Number.isSafeInteger(value.expectedRevision) || value.expectedRevision < 0
        || value.expectedRevision > TAVERN_LORE_EDITS_BOUNDS_V1.events || typeof value.rawEntryPointer !== 'string'
        || Buffer.byteLength(value.rawEntryPointer, 'utf8') > 4096 || !value.rawEntryPointer.startsWith('/')
        || /[\x00-\x1f]/.test(value.rawEntryPointer) || !object(value.fields) || !Object.keys(value.fields).length)
        fail('REQUEST_INVALID');
    return value;
}
function memberIdentity(value) {
    if (!object(value))
        fail('REQUEST_INVALID');
    if (value.kind === 'original') {
        exact(value, ['kind', 'rawEntryPointer', 'rawEntrySha256'], 'REQUEST_INVALID');
        if (typeof value.rawEntryPointer !== 'string' || !value.rawEntryPointer.startsWith('/')
            || !hash(value.rawEntrySha256))
            fail('REQUEST_INVALID');
    }
    else if (value.kind === 'introduced') {
        exact(value, ['kind', 'eventRef', 'ordinal'], 'REQUEST_INVALID');
        if (!object(value.eventRef))
            fail('REQUEST_INVALID');
        exact(value.eventRef, ['key', 'sha256'], 'REQUEST_INVALID');
        if (typeof value.eventRef.key !== 'string' || !hash(value.eventRef.sha256)
            || typeof value.ordinal !== 'number' || !Number.isSafeInteger(value.ordinal) || value.ordinal < 0)
            fail('REQUEST_INVALID');
    }
    else
        fail('REQUEST_INVALID');
}
export function mutationRequestData(raw) {
    const value = strictData(raw, TAVERN_LORE_EDITS_BOUNDS_V1.requestBytes);
    if (!object(value))
        fail('REQUEST_INVALID');
    exact(value, ['schemaVersion', 'encoding', 'sessionId', 'expectedSourceSha256', 'expectedRevision', 'operationId', 'mutation'], 'REQUEST_INVALID');
    sessionId(value.sessionId);
    operationIdData(value.operationId);
    if (value.schemaVersion !== 2 || value.encoding !== 'tavern-lore-mutation-request-v2'
        || !hash(value.expectedSourceSha256) || typeof value.expectedRevision !== 'number'
        || !Number.isSafeInteger(value.expectedRevision) || value.expectedRevision < 0
        || value.expectedRevision > TAVERN_LORE_EDITS_BOUNDS_V1.events || !object(value.mutation))
        fail('REQUEST_INVALID');
    const mutation = value.mutation;
    if (mutation.kind === 'fields') {
        exact(mutation, ['kind', 'target', 'fields'], 'REQUEST_INVALID');
        memberIdentity(mutation.target);
        if (!object(mutation.fields) || !Object.keys(mutation.fields).length)
            fail('REQUEST_INVALID');
    }
    else if (mutation.kind === 'remove') {
        exact(mutation, ['kind', 'targets'], 'REQUEST_INVALID');
        // Empty Helper calls still publish their own exact operation/receipt.
        if (!Array.isArray(mutation.targets))
            fail('REQUEST_INVALID');
        for (const target of mutation.targets)
            memberIdentity(target);
    }
    else if (mutation.kind === 'append' || mutation.kind === 'replace') {
        exact(mutation, ['kind', 'entries'], 'REQUEST_INVALID');
        if (!Array.isArray(mutation.entries))
            fail('REQUEST_INVALID');
        for (const entry of mutation.entries) {
            if (!object(entry))
                fail('REQUEST_INVALID');
            exact(entry, ['uid', 'displayIndex', 'rawEntry', ...(mutation.kind === 'replace' && 'identity' in entry ? ['identity'] : [])], 'REQUEST_INVALID');
            if (typeof entry.uid !== 'number' || !Number.isSafeInteger(entry.uid)
                || typeof entry.displayIndex !== 'number' || !Number.isSafeInteger(entry.displayIndex) || entry.displayIndex < 0
                || !object(entry.rawEntry))
                fail('REQUEST_INVALID');
            if ('identity' in entry)
                memberIdentity(entry.identity);
        }
    }
    else
        fail('REQUEST_INVALID');
    return value;
}
export function authorMetadataRequestData(raw) {
    const value = strictData(raw, TAVERN_LORE_EDITS_BOUNDS_V1.requestBytes);
    if (!object(value))
        fail('REQUEST_INVALID');
    exact(value, ['schemaVersion', 'encoding', 'sessionId', 'expectedSourceSha256', 'expectedRevision', 'operationId', 'mutation'], 'REQUEST_INVALID');
    sessionId(value.sessionId);
    operationIdData(value.operationId);
    if (value.schemaVersion !== 1 || !isAuthorMetadataRequestV1(value) || !hash(value.expectedSourceSha256)
        || typeof value.expectedRevision !== 'number' || !Number.isSafeInteger(value.expectedRevision)
        || value.expectedRevision < 0 || value.expectedRevision > TAVERN_LORE_EDITS_BOUNDS_V1.events
        || !object(value.mutation))
        fail('REQUEST_INVALID');
    const mutation = value.mutation;
    if (mutation.kind === 'character-regexes-replace') {
        exact(mutation, ['kind', 'rules'], 'REQUEST_INVALID');
        if (!Array.isArray(mutation.rules) || !mutation.rules.every(object))
            fail('REQUEST_INVALID');
        return value;
    }
    exact(mutation, ['kind', 'extension', 'set', ...Object.hasOwn(mutation, 'remove') ? ['remove'] : []], 'REQUEST_INVALID');
    if (mutation.kind !== 'extension-fields' || typeof mutation.extension !== 'string' || !mutation.extension.length
        || !object(mutation.set) || mutation.remove !== undefined && (!Array.isArray(mutation.remove)
        || !mutation.remove.every(field => typeof field === 'string')))
        fail('REQUEST_INVALID');
    return value;
}
export function identityOf(source, owner) {
    const identity = identityOfAcceptedSource(source);
    // The Source owner computed both digests before publishing this frozen object.
    // Detached recovery records still establish their identity from their own data.
    if (owner?.ownsCapture?.(source))
        return identity;
    const { sourceSha256, ...body } = source;
    if (recordSha256(body) !== sourceSha256 || recordSha256(source.original.primary.value) !== identity.bookSha256)
        fail('SOURCE_IDENTITY_INVALID');
    return identity;
}
/** Inheritance has already checked the Source and its original book bytes. */
export function identityOfAcceptedSource(source) {
    if (!object(source) || source.schemaVersion !== 1 || source.encoding !== 'tavern-lore-current-source-data-v1'
        && source.encoding !== 'native-tavern-source-parent-projection-v1'
        || source.authority !== 'consumer-data-only' || !hash(source.sourceSha256))
        fail('SOURCE_IDENTITY_INVALID');
    const original = source.original, primary = original.primary;
    if (!hash(original.rawSha256) || !hash(original.documentSha256) || !hash(primary.bookSha256)
        || !['primary', 'proven-absence'].includes(primary.binding))
        fail('SOURCE_IDENTITY_INVALID');
    if (primary.binding === 'proven-absence') {
        const proof = primary.absenceProof;
        const ancestor = source.inheritance?.originalBinding;
        validateTavernLoreAbsentSourceReferenceV1(compilerSourceReference(source));
        if (proof.dataSha256 !== original.dataSha256 || proof.decodedFormat !== original.decodedFormat
            || proof.normalizedSha256 !== original.normalizedSha256 || proof.coverageSha256 !== original.coverageSha256
            || proof.transactionId !== original.transactionId || !same(proof.activePointer, ancestor?.originalPointer ?? original.activePointer)
            || !same(proof.activePointerRef, ancestor?.originalPointerRef ?? original.activePointerRef)
            || !same(proof.importRecordRef, original.importRecordRef)) {
            fail('SOURCE_IDENTITY_INVALID');
        }
    }
    return tavernLoreEditIdentityV1({
        sessionId: source.sessionId, sourceRecordSessionId: source.sourceRecordSessionId,
        importId: original.activePointer.importId, rawSha256: original.rawSha256, transactionId: original.transactionId,
        documentSha256: original.documentSha256, bookPointer: primary.bookPointer, bookSha256: primary.bookSha256
    });
}
export function tavernLoreEditIdentityV1(value) {
    sessionId(value.sessionId);
    sessionId(value.sourceRecordSessionId);
    if (typeof value.importId !== 'string' || !ID.test(value.importId) || typeof value.transactionId !== 'string'
        || !value.transactionId.length || Buffer.byteLength(value.transactionId, 'utf8') > 256
        || value.bookPointer !== '/data/character_book')
        fail('SOURCE_IDENTITY_INVALID');
    return freeze({ schemaVersion: 1, encoding: 'tavern-lore-edit-original-identity-v1', ...value });
}
export const TAVERN_LORE_EDIT_PREFIX = 'tavern_loreedit_v1__';
export const namespace = (identitySha256) => `${TAVERN_LORE_EDIT_PREFIX}${identitySha256}__`;
export const headKey = (identitySha256) => `${namespace(identitySha256)}head`;
export const eventKey = (identitySha256, operationId) => `${namespace(identitySha256)}event__${sha256(operationId)}`;
/** The address/key grammar has one owner. Clients retain this DATA verbatim;
 * they never derive namespaces from bindings, program hashes or operation IDs. */
export function mutationRetryLocatorDataV1(raw, operationId) {
    if (!object(raw))
        fail('REQUEST_INVALID');
    if ('identitySha256' in raw) {
        exact(raw, ['identitySha256'], 'REQUEST_INVALID');
        if (!hash(raw.identitySha256))
            fail('REQUEST_INVALID');
        return { identitySha256: raw.identitySha256 };
    }
    exact(raw, ['eventRef'], 'REQUEST_INVALID');
    const ref = raw.eventRef;
    if (!object(ref))
        fail('REQUEST_INVALID');
    exact(ref, ['key', 'sha256'], 'REQUEST_INVALID');
    if (typeof ref.key !== 'string' || !hash(ref.sha256))
        fail('REQUEST_INVALID');
    const match = /^tavern_loreedit_v1__([a-f0-9]{64})__event__[a-f0-9]{64}$/.exec(ref.key);
    if (!match || ref.key !== eventKey(match[1], operationId))
        fail('REQUEST_INVALID');
    return { identitySha256: match[1], eventRef: { key: ref.key, sha256: ref.sha256 } };
}
export const rowRef = (key, value) => ({ key, sha256: recordSha256(value) });
export const headRef = (head, exists) => ({
    key: headKey(head.identitySha256), exists, sha256: exists ? recordSha256(head) : 'missing'
});
function sealHead(body) {
    return freeze({ ...body, headSha256: recordSha256(body) });
}
export function genesis(identity) {
    const identitySha256 = recordSha256(identity);
    return sealHead({ schemaVersion: 1, encoding: 'tavern-lore-edit-head-v1', identity, identitySha256,
        revision: 0, lastEvent: null, chainSha256: recordSha256({ schemaVersion: 1,
            encoding: 'tavern-lore-edit-genesis-chain-v1', identitySha256 }) });
}
export function parseHead(raw, identity) {
    const identitySha256 = recordSha256(identity);
    const value = strictData(raw, TAVERN_LORE_EDITS_BOUNDS_V1.recordBytes);
    if (!object(value))
        fail('JOURNAL_SCHEMA_INVALID');
    exact(value, ['schemaVersion', 'encoding', 'identity', 'identitySha256', 'revision', 'lastEvent', 'chainSha256', 'headSha256'], 'JOURNAL_SCHEMA_INVALID');
    if (value.schemaVersion !== 1 || value.encoding !== 'tavern-lore-edit-head-v1' || typeof value.revision !== 'number'
        || !Number.isSafeInteger(value.revision) || value.revision < 0 || value.revision > TAVERN_LORE_EDITS_BOUNDS_V1.events
        || !hash(value.chainSha256) || !hash(value.headSha256))
        fail('JOURNAL_SCHEMA_INVALID');
    if (!same(value.identity, identity) || value.identitySha256 !== identitySha256)
        fail('JOURNAL_IDENTITY_MISMATCH');
    if (value.lastEvent !== null) {
        if (!object(value.lastEvent))
            fail('JOURNAL_SCHEMA_INVALID');
        exact(value.lastEvent, ['key', 'sha256'], 'JOURNAL_SCHEMA_INVALID');
        if (typeof value.lastEvent.key !== 'string' || !value.lastEvent.key.startsWith(`${namespace(identitySha256)}event__`)
            || !hash(value.lastEvent.sha256))
            fail('JOURNAL_SCHEMA_INVALID');
    }
    const { headSha256, ...body } = value;
    if (recordSha256(body) !== headSha256)
        fail('JOURNAL_HASH_INVALID');
    if ((value.revision === 0) !== (value.lastEvent === null))
        fail('JOURNAL_CHAIN_INVALID');
    return freeze(value);
}
export function eventFrom(request, baseHead, exists, source) {
    if ('mutation' in request && !source)
        fail('SOURCE_UNAVAILABLE');
    const version = 'mutation' in request
        ? { ...isAuthorMetadataRequestV1(request)
                ? { schemaVersion: 4, encoding: 'tavern-author-metadata-event-v1' }
                : { schemaVersion: 3, encoding: 'tavern-lore-mutation-event-v3' },
            sourceCounters: captureTavernLoreSourceCounterWitnessV1(source) }
        : { schemaVersion: 1, encoding: 'tavern-lore-edit-event-v1' };
    const body = { ...version, state: 'prepared',
        identity: baseHead.identity, identitySha256: baseHead.identitySha256, request, payloadSha256: recordSha256(request),
        baseHead, baseHeadRowSha256: exists ? recordSha256(baseHead) : 'missing', revision: baseHead.revision + 1 };
    return freeze({ ...body, eventSha256: recordSha256(body) });
}
export function parseEvent(raw, key, identity) {
    const value = strictData(raw, TAVERN_LORE_EDITS_BOUNDS_V1.recordBytes);
    if (!object(value))
        fail('JOURNAL_SCHEMA_INVALID');
    exact(value, ['schemaVersion', 'encoding', 'state', 'identity', 'identitySha256', 'request', 'payloadSha256', 'baseHead',
        'baseHeadRowSha256', 'revision', 'eventSha256', ...value.schemaVersion === 3 || value.schemaVersion === 4 ? ['sourceCounters'] : []], 'JOURNAL_SCHEMA_INVALID');
    if (!(value.schemaVersion === 1 && value.encoding === 'tavern-lore-edit-event-v1'
        || value.schemaVersion === 2 && value.encoding === 'tavern-lore-mutation-event-v2'
        || value.schemaVersion === 3 && value.encoding === 'tavern-lore-mutation-event-v3'
        || value.schemaVersion === 4 && value.encoding === 'tavern-author-metadata-event-v1')
        || value.state !== 'prepared')
        fail('JOURNAL_SCHEMA_INVALID');
    if (value.schemaVersion === 3 || value.schemaVersion === 4) {
        try {
            parseTavernLoreSourceCounterWitnessV1(value.sourceCounters);
        }
        catch {
            fail('JOURNAL_SCHEMA_INVALID');
        }
    }
    if (!same(value.identity, identity) || value.identitySha256 !== recordSha256(identity))
        fail('JOURNAL_IDENTITY_MISMATCH');
    const request = value.schemaVersion === 1 ? requestData(value.request)
        : value.schemaVersion === 4 ? authorMetadataRequestData(value.request) : mutationRequestData(value.request), baseHead = parseHead(value.baseHead, identity);
    if (key !== eventKey(baseHead.identitySha256, request.operationId) || request.sessionId !== identity.sessionId
        || value.payloadSha256 !== recordSha256(request) || !hash(value.eventSha256))
        fail('JOURNAL_HASH_INVALID');
    if (typeof value.revision !== 'number' || !Number.isSafeInteger(value.revision)
        || value.revision !== baseHead.revision + 1 || value.revision !== request.expectedRevision + 1
        || value.revision > TAVERN_LORE_EDITS_BOUNDS_V1.events
        || value.baseHeadRowSha256 !== (baseHead.revision === 0 ? 'missing' : recordSha256(baseHead)))
        fail('JOURNAL_CHAIN_INVALID');
    const { eventSha256, ...body } = value;
    if (recordSha256(body) !== eventSha256)
        fail('JOURNAL_HASH_INVALID');
    return freeze({ ...value, request, baseHead });
}
export function nextHead(event) {
    const eventRef = rowRef(eventKey(event.identitySha256, event.request.operationId), event);
    return sealHead({ schemaVersion: 1, encoding: 'tavern-lore-edit-head-v1', identity: event.identity,
        identitySha256: event.identitySha256, revision: event.revision, lastEvent: eventRef,
        chainSha256: recordSha256({ schemaVersion: 1, encoding: 'tavern-lore-edit-chain-link-v1',
            identitySha256: event.identitySha256, previousChainSha256: event.baseHead.chainSha256, eventRef }) });
}
function compilerSourceReference(source) {
    const original = source.original;
    return { schemaVersion: 1, encoding: 'st-character-book-source-reference-v1', ownerSessionId: source.sessionId,
        sourceRecordSessionId: source.sourceRecordSessionId, importId: original.activePointer.importId,
        rawSourceSha256: original.rawSha256, importRecordSha256: original.importRecordRef.sha256,
        sourceSnapshotSha256: source.sourceSha256, documentSha256: original.documentSha256,
        bookPointer: original.primary.bookPointer, bookValueSha256: original.primary.bookSha256,
        sourceFormat: original.decodedFormat === 'json-nexttavern-v1' ? 'nexttavern-character-book'
            : original.decodedFormat.endsWith('v3') ? 'ccv3-character-book' : 'ccv2-character-book',
        ...(source.inheritance ? { inheritance: source.inheritance } : {}),
        ...(source.legacyInheritance ? { legacyInheritance: source.legacyInheritance } : {}),
        ...(original.primary.binding === 'proven-absence'
            ? { bookPresence: 'proven-absence', absenceProof: original.primary.absenceProof } : {}) };
}
export function compilerInput(source, overlay, membership) {
    return { schemaVersion: 1, encoding: 'st-character-book-compilation-input-v1',
        book: source.original.primary.value, source: compilerSourceReference(source),
        currentNativeOverlay: overlay,
        ...(membership ? { currentNativeMembership: membership } : {}) };
}
export function validateFields(source, request) {
    const matches = source.original.primary.entries.filter(entry => entry.ref.entryPointer === request.rawEntryPointer);
    if (matches.length !== 1 || matches[0].ref.entrySha256 !== request.rawEntrySha256
        || recordSha256(matches[0].value) !== request.rawEntrySha256)
        fail('ENTRY_LINK_INVALID');
    // This temporary validation ref is consumer data, not a persisted origin.
    // Returned origins are built from the actual published head and journal.
    const ref = { schemaVersion: 1, encoding: 'tavern-lore-edit-validation-data-v1', operationId: request.operationId };
    const result = compileTavernLoreBookV1(compilerInput(source, { schemaVersion: 1,
        encoding: 'st-character-book-current-native-overlay-v1', entries: [{
                rawEntryPointer: request.rawEntryPointer, rawEntrySha256: request.rawEntrySha256, fields: request.fields,
                origin: { kind: 'append-only-lore-overlay', ref, refSha256: recordSha256(ref) }
            }] }));
    if (result.kind !== 'compiled')
        fail('FIELDS_INVALID', result.diagnostics[0]?.code);
}
export function receiptOf(event) {
    const request = event.request, common = { authority: 'consumer-data-only',
        identitySha256: event.identitySha256, operationId: request.operationId,
        payloadSha256: event.payloadSha256, revision: event.revision, editSourceSha256: request.expectedSourceSha256,
        eventRef: rowRef(eventKey(event.identitySha256, request.operationId), event), headRef: headRef(nextHead(event), true) };
    const body = 'mutation' in request
        ? { ...common, schemaVersion: 2, encoding: 'tavern-lore-mutation-receipt-v2',
            mutationSha256: recordSha256(request.mutation) }
        : { ...common, schemaVersion: 1, encoding: 'tavern-lore-edit-receipt-v1',
            rawEntryPointer: request.rawEntryPointer, rawEntrySha256: request.rawEntrySha256, fieldsSha256: recordSha256(request.fields) };
    return freeze({ ...body, receiptSha256: recordSha256(body) });
}
