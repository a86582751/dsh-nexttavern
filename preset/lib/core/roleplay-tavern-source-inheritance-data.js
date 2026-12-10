// Generated from runtime/alpha3/src/core/roleplay-tavern-source-inheritance-data.ts; edit the TypeScript source.
/** Strict inheritance data and static row ownership. This module reads no
 * Native owner/table, publishes nothing and grants no capability. */
import { recordSha256 } from './roleplay-data.js';
import { validateAuthorScriptButtonPinV1 } from './roleplay-author-script-buttons-core.js';
import { tavernSourcePreparedKeyV1, tavernSourceCommitKeyV1 } from './roleplay-storage.js';
export { tavernSourcePreparedKeyV1, tavernSourceCommitKeyV1 } from './roleplay-storage.js';
import { cloneRoleplayTavernLoreDataV1, TavernLoreDataFailureV1 } from './roleplay-tavern-lore-data.js';
import { validateProgramAbsenceOpeningClosureV1 } from './roleplay-program-absence-inheritance-data.js';
export const TAVERN_SOURCE_INHERITANCE_BOUNDS_V1 = Object.freeze({ bytes: 16_777_216, nodes: 131_072,
    depth: 66, rows: 4096, ancestors: 32, events: 256, publications: 4096 });
export class TavernSourceInheritanceFailureV1 extends Error {
    code;
    missingEvidence;
    constructor(code, missingEvidence = []) {
        super(code);
        this.code = code;
        this.missingEvidence = missingEvidence;
        this.name = 'TavernSourceInheritanceFailureV1';
    }
}
export function inheritanceFailV1(code, detail) {
    throw new TavernSourceInheritanceFailureV1(code, detail ? [detail] : []);
}
export const inheritanceObjectV1 = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
export const inheritanceHashV1 = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
export const inheritanceIdV1 = (value) => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(value);
export const inheritanceKeyV1 = (value) => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,256}$/.test(value);
// Only complete successful parser returns enroll immutable data. This does not
// recognize raw rows, generic freeze/seal helpers, Native authority or a live
// owner. Each weak entry holds only the exact whole-data hash, computed lazily.
const parsedDataHashes = new WeakMap();
function rememberParsedDataV1(value) {
    if (value === null || typeof value !== 'object')
        return value;
    const pending = [value], seen = new Set(), complete = [];
    while (pending.length) {
        const item = pending.pop();
        if (seen.has(item) || parsedDataHashes.has(item))
            continue;
        seen.add(item);
        // These objects came from their DATA owners and successful child parsers;
        // the family has completed its joins and frozen the assembled descendants.
        if (!Object.isFrozen(item))
            return value;
        complete.push(item);
        for (const child of Object.values(item))
            if (child !== null && typeof child === 'object')
                pending.push(child);
    }
    for (const item of complete)
        parsedDataHashes.set(item, {});
    return value;
}
export function inheritanceDataSha256V1(value) {
    const owned = value !== null && typeof value === 'object' ? parsedDataHashes.get(value) : undefined;
    if (!owned)
        return recordSha256(value);
    return owned.sha256 ?? (owned.sha256 = recordSha256(value));
}
export const inheritanceSameV1 = (left, right) => inheritanceDataSha256V1(left) === inheritanceDataSha256V1(right);
export function inheritanceDataV1(value, budget) {
    try {
        return cloneRoleplayTavernLoreDataV1(value, TAVERN_SOURCE_INHERITANCE_BOUNDS_V1.bytes, undefined, budget);
    }
    catch (error) {
        inheritanceFailV1(error instanceof TavernLoreDataFailureV1 && error.code === 'LORE_DATA_BUDGET'
            ? 'SOURCE_INHERITANCE_BUDGET' : 'SOURCE_INHERITANCE_INVALID');
    }
}
export function inheritanceFreezeV1(value) {
    if (value && typeof value === 'object') {
        for (const child of Object.values(value))
            inheritanceFreezeV1(child);
        Object.freeze(value);
    }
    return value;
}
export function inheritanceExactV1(value, fields) {
    if (!inheritanceObjectV1(value) || Object.keys(value).length !== fields.length
        || Object.keys(value).some(key => !fields.includes(key)))
        inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
}
export function inheritanceCountV1(value, maximum = Number.MAX_SAFE_INTEGER) {
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || value > maximum)
        inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
}
export const tavernSourceApplyKeyV1 = (sid) => `${sid}__tavern-source-apply-v1`;
export const tavernSourceReadyKeyV1 = (sid) => `${sid}__tavern-source-ready-v1`;
export const tavernSourceEditBaselineKeyV1 = (sid) => `${sid}__tavern-source-edit-baseline-v1`;
export const tavernSourceMaterialBaselineKeyV1 = (sid) => `${sid}__tavern-source-material-baseline-v1`;
export const tavernSourceEditSlotKeyV1 = (identitySha) => `tavern_loreedit_v1__${identitySha}__inherited_baseline_v1`;
export const tavernSourceMigrationKeyV1 = (sid) => `${sid}__tavern-source-migration-v1`;
export const tavernSourceFrozenPromptScopeKeyV1 = (sid) => `${sid}__tavern-source-frozen-prompt-scope-v1`;
export const tavernSourceProgramAbsenceOpeningKeyV1 = (sid) => `${sid}__tavern-source-program-absence-opening-v1`;
export const tavernSourceOrdinaryScopeBirthKeyV1 = (sid) => `${sid}__mvu-ordinary-scope-birth-v1`;
/** Parse inert migration data without entering Source or performing migration.
 * Consumers must separately join its binding to an actual closed Source. */
export function validateTavernSourceLegacyMigrationRecordV1(raw) {
    const value = sealed(raw, 'native-tavern-source-legacy-migration-v1', 'migrationSha256', ['childSessionId', 'evidenceSha256', 'priorMeta', 'readyBinding']), sid = value.childSessionId;
    if (!inheritanceIdV1(sid) || !inheritanceHashV1(value.evidenceSha256))
        inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
    validateStaticRowV1(value.priorMeta, sid);
    if (value.priorMeta.table !== 'branch' || value.priorMeta.key !== `${sid}__meta`)
        inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
    const binding = value.readyBinding;
    inheritanceExactV1(binding, ['schemaVersion', 'preparedRef', 'applyIntentRef', 'commitRef', 'readyRef']);
    if (binding.schemaVersion !== 1)
        inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
    validateInheritanceRefV1(binding.preparedRef, tavernSourcePreparedKeyV1(sid));
    validateInheritanceRefV1(binding.applyIntentRef, tavernSourceApplyKeyV1(sid));
    validateInheritanceRefV1(binding.commitRef, tavernSourceCommitKeyV1(sid));
    validateInheritanceRefV1(binding.readyRef, tavernSourceReadyKeyV1(sid));
    return rememberParsedDataV1(value);
}
/** Exact registered family; no broad prefix exemption in fresh membership. */
export function tavernSourceOwnedRecordKeysV1(sid) {
    return new Set([tavernSourcePreparedKeyV1(sid), tavernSourceApplyKeyV1(sid), tavernSourceCommitKeyV1(sid),
        tavernSourceReadyKeyV1(sid), tavernSourceEditBaselineKeyV1(sid), tavernSourceMaterialBaselineKeyV1(sid),
        tavernSourceMigrationKeyV1(sid), tavernSourceFrozenPromptScopeKeyV1(sid), tavernSourceProgramAbsenceOpeningKeyV1(sid),
        tavernSourceOrdinaryScopeBirthKeyV1(sid)]);
}
export const inheritanceRefV1 = (key, value) => ({ key, sha256: inheritanceDataSha256V1(value) });
export function validateInheritanceRefV1(raw, key) {
    inheritanceExactV1(raw, ['key', 'sha256']);
    if (!inheritanceKeyV1(raw.key) || !inheritanceHashV1(raw.sha256) || key !== undefined && raw.key !== key)
        inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
}
function sealed(raw, encoding, hashKey, fields, optional = []) {
    // These records assemble already admitted owner DATA. Storage detaches an
    // actual persisted observation before decoding; this family owns its seal
    // and joins, not a second raw-leaf budget over the assembled representation.
    const data = raw;
    if (!inheritanceObjectV1(data))
        inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
    inheritanceExactV1(data, ['schemaVersion', 'encoding', ...fields, ...optional.filter(key => Object.hasOwn(data, key)), hashKey]);
    if (data.schemaVersion !== 1 || data.encoding !== encoding || !inheritanceHashV1(data[hashKey]))
        inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
    const body = { ...data };
    delete body[hashKey];
    if (recordSha256(body) !== data[hashKey])
        inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
    return inheritanceFreezeV1(data);
}
export function sealInheritanceDataV1(body, hashKey) {
    return inheritanceFreezeV1({ ...body, [hashKey]: recordSha256(body) });
}
export function validateAuthorChatScopeBirthRecordV1(raw) {
    const value = sealed(raw, 'native-mvu-ordinary-scope-birth-v1', 'recordSha256', ['authority', 'childSessionId', 'parentSessionId', 'operationId', 'nativeCut', 'entries']);
    if (value.authority !== 'consumer-data-only' || !inheritanceIdV1(value.childSessionId)
        || !inheritanceIdV1(value.parentSessionId) || value.childSessionId === value.parentSessionId
        || !inheritanceIdV1(value.operationId) || !Array.isArray(value.entries))
        inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
    validateInheritanceCutV1(value.nativeCut);
    for (const entry of value.entries) {
        inheritanceExactV1(entry, ['schemaVersion', 'namespace', 'originNamespace', 'scopeRef', 'reset', 'keys']);
        if (entry.schemaVersion !== 1 || !inheritanceObjectV1(entry.namespace) || !inheritanceObjectV1(entry.originNamespace)
            || entry.namespace.schemaVersion !== 3 || entry.originNamespace.schemaVersion !== 3
            || entry.namespace.sessionId !== value.childSessionId || !Array.isArray(entry.keys))
            inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
        if (entry.scopeRef !== null)
            validateInheritanceRefV1(entry.scopeRef);
        const fence = (raw) => {
            inheritanceExactV1(raw, ['namespace', 'head', 'base']);
            if (!inheritanceObjectV1(raw.namespace) || raw.namespace.schemaVersion !== 3)
                inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
            if (raw.head !== null)
                validateInheritanceRefV1(raw.head);
            if (raw.base !== null)
                validateInheritanceRefV1(raw.base);
        };
        if (entry.reset !== null) {
            inheritanceExactV1(entry.reset, ['ref', 'fenceRoot', 'variables']);
            validateInheritanceRefV1(entry.reset.ref);
            fence(entry.reset.fenceRoot);
            if (!inheritanceObjectV1(entry.reset.variables))
                inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
        }
        for (const key of entry.keys) {
            inheritanceExactV1(key, ['key', 'ref', 'fenceRoot', 'exists', 'value']);
            if (typeof key.key !== 'string' || typeof key.exists !== 'boolean')
                inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
            validateInheritanceRefV1(key.ref);
            fence(key.fenceRoot);
        }
    }
    return rememberParsedDataV1(value);
}
/** Shared strict parser for the actual persisted scope envelope. The facts
 * retain their original owner; this row's child address is storage provenance. */
export function validateFrozenPromptScopeRecordV1(raw) {
    const record = sealed(raw, 'native-tavern-frozen-prompt-scope-record-v1', 'recordSha256', ['authority', 'childSessionId', 'parentSessionId', 'scopeFacts', 'scopeFactsSha256']);
    if (record.authority !== 'consumer-data-only' || !inheritanceIdV1(record.childSessionId)
        || !inheritanceIdV1(record.parentSessionId) || record.childSessionId === record.parentSessionId
        || !inheritanceObjectV1(record.scopeFacts) || record.scopeFactsSha256 !== recordSha256(record.scopeFacts))
        inheritanceFailV1('SOURCE_INHERITANCE_OPENING_INVALID');
    return rememberParsedDataV1(record);
}
export function validateFrozenNonNumericalOpeningV1(raw) {
    const data = raw;
    if (!inheritanceObjectV1(data))
        inheritanceFailV1('SOURCE_INHERITANCE_OPENING_INVALID');
    if (data.kind === 'not-inherited') {
        const value = sealed(data, 'native-tavern-source-nonnumerical-opening-v1', 'frozenSha256', ['kind', 'reason']);
        if (value.kind !== 'not-inherited' || value.reason !== 'fresh-cut-zero')
            inheritanceFailV1('SOURCE_INHERITANCE_OPENING_INVALID');
        return rememberParsedDataV1(value);
    }
    const value = sealed(data, 'native-tavern-source-nonnumerical-opening-v1', 'frozenSha256', ['kind', 'frozenOpening', 'openingEventSpan']);
    if (!['plain', 'prompt-template-only'].includes(value.kind))
        inheritanceFailV1('SOURCE_INHERITANCE_OPENING_INVALID');
    const opening = value.frozenOpening;
    inheritanceExactV1(opening, ['ownerSessionId', 'intent', 'intentRef', 'nativeReceipt', 'scopeFacts', 'scopeFactsRef',
        'scopeFactsRecord', 'noNumericalInventory']);
    validateInheritanceRefV1(opening.intentRef);
    validateInheritanceRefV1(opening.scopeFactsRef);
    const scope = validateFrozenPromptScopeRecordV1(opening.scopeFactsRecord), intent = opening.intent, native = opening.nativeReceipt;
    inheritanceExactV1(native, ['sessionId', 'operationId', 'messageId', 'renderedSha256', 'turn', 'assistantSeq',
        'turnStartSeq', 'turnEndSeq', 'messageVersion', 'flushed']);
    inheritanceExactV1(native.messageVersion, ['kind', 'eventSha256']);
    inheritanceCountV1(native.turn);
    if (!inheritanceIdV1(opening.ownerSessionId) || !inheritanceObjectV1(intent) || intent.status !== 'completed'
        || intent.sessionId !== opening.ownerSessionId || intent.textRetained !== true
        || value.kind === 'plain' && (intent.schemaVersion !== 4 || intent.mode !== 'plain')
        || value.kind === 'prompt-template-only' && (intent.schemaVersion !== 6 || intent.mode !== 'prompt-template-only')
        || Object.hasOwn(intent, 'initialization') || Object.hasOwn(intent, 'initializationReceipt')
        || opening.intentRef.sha256 !== recordSha256(intent) || native.sessionId !== opening.ownerSessionId
        || native.operationId !== intent.operationId || native.messageId !== intent.messageId
        || native.renderedSha256 !== intent.renderedSha256 || native.flushed !== true
        || native.messageVersion?.kind !== 'original' || !inheritanceHashV1(native.messageVersion.eventSha256)
        || intent.committedTurn !== undefined && intent.committedTurn !== native.turn
        || !inheritanceSameV1(scope.scopeFacts, opening.scopeFacts)
        || opening.scopeFactsRef.key !== tavernSourceFrozenPromptScopeKeyV1(scope.childSessionId)
        || opening.scopeFactsRef.sha256 !== inheritanceDataSha256V1(scope))
        inheritanceFailV1('SOURCE_INHERITANCE_OPENING_INVALID');
    const span = value.openingEventSpan;
    inheritanceExactV1(span, ['turnStartSeq', 'assistantSeq', 'turnEndSeq', 'turnStartSha256', 'assistantSha256', 'turnEndSha256']);
    for (const key of ['turnStartSeq', 'assistantSeq', 'turnEndSeq'])
        inheritanceCountV1(span[key]);
    for (const key of ['turnStartSha256', 'assistantSha256', 'turnEndSha256'])
        if (!inheritanceHashV1(span[key]))
            inheritanceFailV1('SOURCE_INHERITANCE_OPENING_INVALID');
    if (span.turnStartSeq !== native.turnStartSeq || span.assistantSeq !== native.assistantSeq || span.turnEndSeq !== native.turnEndSeq
        || span.turnStartSeq > span.assistantSeq || span.assistantSeq > span.turnEndSeq
        || span.assistantSha256 !== native.messageVersion.eventSha256)
        inheritanceFailV1('SOURCE_INHERITANCE_OPENING_INVALID');
    const inventory = opening.noNumericalInventory;
    inheritanceExactV1(inventory, ['schemaVersion', 'encoding', 'authority', 'sessionId', 'parentSessionId', 'inheritedEventCount',
        'numericalRows', 'opaqueRows', 'statusRows', 'branchMembershipSha256', 'statusMembershipSha256', 'inventorySha256']);
    const { inventorySha256, ...inventoryBody } = inventory;
    if (inventory.schemaVersion !== 2 || inventory.encoding !== 'native-prompt-nonnumerical-inventory-v2'
        || inventory.authority !== 'consumer-data-only' || !inheritanceIdV1(inventory.sessionId)
        || inventory.parentSessionId !== null && !inheritanceIdV1(inventory.parentSessionId)
        || !Array.isArray(inventory.numericalRows) || inventory.numericalRows.length !== 0
        || !Array.isArray(inventory.opaqueRows) || inventory.opaqueRows.length !== 0 || !Array.isArray(inventory.statusRows)
        || inventory.statusRows.length > TAVERN_SOURCE_INHERITANCE_BOUNDS_V1.rows
        || !inheritanceHashV1(inventory.branchMembershipSha256) || !inheritanceHashV1(inventory.statusMembershipSha256)
        || recordSha256(inventoryBody) !== inventorySha256)
        inheritanceFailV1('SOURCE_INHERITANCE_OPENING_INVALID');
    inheritanceCountV1(inventory.inheritedEventCount);
    for (const row of inventory.statusRows) {
        inheritanceExactV1(row, ['table', 'key', 'exists', 'sha256']);
        if (row.table !== 'status' || !inheritanceKeyV1(row.key) || !row.key.startsWith(`${inventory.sessionId}__`)
            || typeof row.exists !== 'boolean' || (row.exists ? !inheritanceHashV1(row.sha256) : row.sha256 !== 'missing'))
            inheritanceFailV1('SOURCE_INHERITANCE_OPENING_INVALID');
    }
    return rememberParsedDataV1(value);
}
/** Full closure archive at one exact child key. No prepared reference lives in
 * this body; closing the row before prepared prevents a self-reference. */
const checkedProgramAbsenceRecords = new WeakSet();
export function validateTavernSourceProgramAbsenceOpeningRecordV1(raw) {
    if (raw !== null && typeof raw === 'object' && checkedProgramAbsenceRecords.has(raw))
        return raw;
    const value = sealed(raw, 'native-tavern-source-program-absence-opening-record-v1', 'recordSha256', ['authority', 'childSessionId', 'parentSessionId', 'closure', 'closureSha256']);
    if (value.authority !== 'consumer-data-only' || !inheritanceIdV1(value.childSessionId)
        || !inheritanceIdV1(value.parentSessionId) || value.childSessionId === value.parentSessionId)
        inheritanceFailV1('SOURCE_INHERITANCE_OPENING_INVALID');
    // Native owns its packet's original strict spelling. Storage's detached
    // observation preserves -0/undefined for that decoder rather than replacing
    // this packet with a normalized generic JSON copy.
    const closure = validateProgramAbsenceOpeningClosureV1(raw.closure);
    if (value.childSessionId === closure.ownerSessionId || value.closureSha256 !== closure.closureSha256
        || !inheritanceSameV1(value.closure, closure))
        inheritanceFailV1('SOURCE_INHERITANCE_OPENING_INVALID');
    const checked = Object.freeze({ ...value, closure });
    if (JSON.stringify(checked) !== JSON.stringify(value))
        inheritanceFailV1('SOURCE_INHERITANCE_OPENING_INVALID');
    rememberParsedDataV1(checked);
    checkedProgramAbsenceRecords.add(checked);
    return checked;
}
const checkedFrozenProgramAbsenceOpenings = new WeakSet();
export function validateFrozenProgramAbsenceOpeningV1(raw) {
    if (raw !== null && typeof raw === 'object' && checkedFrozenProgramAbsenceOpenings.has(raw))
        return raw;
    const data = raw;
    if (!inheritanceObjectV1(data))
        inheritanceFailV1('SOURCE_INHERITANCE_OPENING_INVALID');
    if (data.kind === 'not-inherited') {
        const value = sealed(data, 'native-tavern-source-program-absence-opening-v1', 'frozenSha256', ['kind', 'reason']);
        if (value.reason !== 'fresh-cut-zero')
            inheritanceFailV1('SOURCE_INHERITANCE_OPENING_INVALID');
        rememberParsedDataV1(value);
        checkedFrozenProgramAbsenceOpenings.add(value);
        return value;
    }
    const value = sealed(data, 'native-tavern-source-program-absence-opening-v1', 'frozenSha256', ['kind', 'record', 'recordRef']);
    if (value.kind !== 'program-absence')
        inheritanceFailV1('SOURCE_INHERITANCE_OPENING_INVALID');
    const record = validateTavernSourceProgramAbsenceOpeningRecordV1(raw.record);
    validateInheritanceRefV1(value.recordRef, tavernSourceProgramAbsenceOpeningKeyV1(record.childSessionId));
    if (value.recordRef.sha256 !== inheritanceDataSha256V1(record) || !inheritanceSameV1(value.record, record))
        inheritanceFailV1('SOURCE_INHERITANCE_OPENING_INVALID');
    const checked = Object.freeze({ ...value, record });
    if (JSON.stringify(checked) !== JSON.stringify(value))
        inheritanceFailV1('SOURCE_INHERITANCE_OPENING_INVALID');
    rememberParsedDataV1(checked);
    checkedFrozenProgramAbsenceOpenings.add(checked);
    return checked;
}
/** Pure cut length agreement only; actual immutable Native events, headers and
 * the complete current child namespace are separately asserted by Root. */
export function assertFrozenProgramAbsenceOpeningCutV1(packet, cut) {
    validateInheritanceCutV1(cut);
    if (packet.kind === 'not-inherited') {
        if (cut.seedLength !== 0)
            inheritanceFailV1('SOURCE_INHERITANCE_OPENING_INVALID');
        return;
    }
    const closure = validateProgramAbsenceOpeningClosureV1(packet.record.closure), intent = closure.data.intent, facts = intent.nativeReceipt;
    if (cut.kind !== 'native-fork' || !facts)
        inheritanceFailV1('SOURCE_INHERITANCE_OPENING_INVALID');
    if (facts.production === 'selected-card-copy') {
        if (facts.receipt.turnEndSeq >= cut.seedLength)
            inheritanceFailV1('SOURCE_INHERITANCE_OPENING_INVALID');
    }
    else {
        const ack = closure.data.acknowledgement;
        if (!ack || facts.receipt.turnEndRef.seq >= cut.seedLength || ack.generatedReceiptRef.seq >= cut.seedLength
            || ack.closingAckRef.seq >= cut.seedLength)
            inheritanceFailV1('SOURCE_INHERITANCE_OPENING_INVALID');
    }
}
/** Original immutable import joins, independent of the ancestor's current
 * selection, numerical head, Agent, later edit layers or context-window row. */
export function assertProgramAbsenceOriginalBindingV1(closure, binding) {
    const source = closure.data.input.source, tuple = source.program.importTuple, seed = closure.data.seed;
    if (tuple.sourceRecordSessionId !== binding.sourceRecordSessionId || tuple.importId !== binding.importId
        || tuple.rawSha256 !== binding.rawSha256 || tuple.normalizedSha256 !== binding.normalizedSha256
        || tuple.documentSha256 !== binding.documentSha256 || tuple.dataSha256 !== binding.dataSha256
        || tuple.normalizer !== binding.normalizer || tuple.coverageSha256 !== binding.coverageSha256
        || tuple.transactionId !== binding.transactionId || tuple.activationSha256 !== binding.activationSha256
        || tuple.importRecordRef.key !== binding.importRecordRef.key || tuple.importRecordRef.sha256 !== binding.importRecordRef.sha256
        || seed.source.sessionId !== closure.ownerSessionId || seed.source.sourceRecordSessionId !== binding.sourceRecordSessionId
        || seed.source.importId !== binding.importId || seed.source.rawSha256 !== binding.rawSha256
        || seed.source.normalizedSha256 !== binding.normalizedSha256 || seed.source.coverageSha256 !== binding.coverageSha256
        || seed.source.transactionId !== binding.transactionId)
        inheritanceFailV1('SOURCE_INHERITANCE_OPENING_INVALID');
}
export function validateInheritanceCutV1(raw) {
    inheritanceExactV1(raw, ['kind', 'seedLength', 'parentInheritedEventCount', 'prefixEncoding', 'prefixSha256']);
    inheritanceCountV1(raw.seedLength);
    inheritanceCountV1(raw.parentInheritedEventCount);
    if (!['native-fork', 'reserved-fresh-branch'].includes(String(raw.kind))
        || raw.kind === 'reserved-fresh-branch' && raw.seedLength !== 0
        || raw.prefixEncoding !== 'record-sha256-native-events-prefix-v1' || !inheritanceHashV1(raw.prefixSha256))
        inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
}
export function validateTavernSourceLegacyCopyV1(raw) {
    inheritanceExactV1(raw, ['schemaVersion', 'encoding', 'childSessionId', 'parentSessionId', 'seedLength',
        ...(inheritanceObjectV1(raw) && Object.hasOwn(raw, 'freshFirstTurn') ? ['freshFirstTurn'] : [])]);
    if (raw.schemaVersion !== 1 || raw.encoding !== 'native-tavern-source-legacy-copy-v1'
        || !inheritanceIdV1(raw.childSessionId) || !inheritanceIdV1(raw.parentSessionId)
        || raw.childSessionId === raw.parentSessionId)
        inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
    inheritanceCountV1(raw.seedLength);
    if (raw.freshFirstTurn !== undefined && (raw.freshFirstTurn !== true || raw.seedLength !== 0))
        inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
    return raw;
}
export function validateOriginalInheritanceBindingV1(raw) {
    inheritanceExactV1(raw, ['sourceRecordSessionId', 'importId', 'rawSha256', 'normalizedSha256', 'coverageSha256',
        'transactionId', 'normalizer', 'documentSha256', 'dataSha256', 'importRecordRef', 'activationSha256',
        'originalPointer', 'originalPointerRef',
        ...(inheritanceObjectV1(raw) && Object.hasOwn(raw, 'legacyCopy') ? ['legacyCopy'] : [])]);
    for (const field of ['sourceRecordSessionId', 'importId', 'transactionId'])
        if (!inheritanceIdV1(raw[field]))
            inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
    for (const field of ['rawSha256', 'normalizedSha256', 'coverageSha256', 'documentSha256', 'dataSha256', 'activationSha256'])
        if (!inheritanceHashV1(raw[field]))
            inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
    if (!['tavern-fields-v1', 'tavern-fields-v2', 'nexttavern-fields-v1'].includes(String(raw.normalizer)))
        inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
    validateInheritanceRefV1(raw.importRecordRef, `${raw.sourceRecordSessionId}__import-${raw.importId}`);
    const legacy = raw.legacyCopy === undefined ? undefined : validateTavernSourceLegacyCopyV1(raw.legacyCopy);
    const pointer = raw.originalPointer;
    if (!inheritanceObjectV1(pointer) || Object.keys(pointer).some(key => !['importId', 'sourceRecordSessionId',
        'normalizedSha256', 'transactionId', 'coverageSha256', 'activatedAt', ...(legacy ? ['inheritedFrom'] : [])].includes(key))
        || pointer.importId !== raw.importId || (pointer.sourceRecordSessionId ?? raw.sourceRecordSessionId) !== raw.sourceRecordSessionId
        || pointer.normalizedSha256 !== raw.normalizedSha256 || pointer.transactionId !== raw.transactionId
        || pointer.coverageSha256 !== raw.coverageSha256
        || legacy && pointer.inheritedFrom !== legacy.parentSessionId)
        inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
    if (pointer.activatedAt !== undefined)
        inheritanceCountV1(pointer.activatedAt);
    const ref = raw.originalPointerRef;
    inheritanceExactV1(ref, ['table', 'key', 'exists', 'sha256']);
    const pointerOwner = legacy?.childSessionId ?? raw.sourceRecordSessionId;
    if (ref.table !== 'branch' || ref.key !== `${pointerOwner}__import-active` || ref.exists !== true
        || ref.sha256 !== inheritanceDataSha256V1(pointer))
        inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
}
function validateLayer(raw) {
    inheritanceExactV1(raw, ['childSessionId', 'parentSessionId', 'operationId', 'nativeCut', 'preparedRef', 'applyIntentRef', 'commitRef', 'readyRef']);
    if (!inheritanceIdV1(raw.childSessionId) || !inheritanceIdV1(raw.parentSessionId) || raw.childSessionId === raw.parentSessionId
        || !inheritanceIdV1(raw.operationId))
        inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
    validateInheritanceCutV1(raw.nativeCut);
    validateInheritanceRefV1(raw.preparedRef, tavernSourcePreparedKeyV1(raw.childSessionId));
    validateInheritanceRefV1(raw.applyIntentRef, tavernSourceApplyKeyV1(raw.childSessionId));
    validateInheritanceRefV1(raw.commitRef, tavernSourceCommitKeyV1(raw.childSessionId));
    validateInheritanceRefV1(raw.readyRef, tavernSourceReadyKeyV1(raw.childSessionId));
}
/** Compiler-facing pure parser. Data agreement is never current permission. */
export function validateTavernSourceInheritanceDescriptorV1(raw) {
    const value = sealed(raw, 'native-tavern-source-inheritance-data-v1', 'inheritanceSha256', ['authority', 'childSessionId', 'parentSessionId', 'operationId', 'nativeCut', 'preparedRef', 'applyIntentRef', 'commitRef', 'readyRef',
        'anchorSha256', 'parentSourceSha256', 'parentInventorySha256', 'originalBinding', 'childPointerAtCommitSha256',
        'editBaselineRef', 'editBaselineSlotRef', 'materialBaselineRef', 'ancestors']);
    if (value.authority !== 'consumer-data-only')
        inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
    const { childSessionId, parentSessionId, operationId, nativeCut, preparedRef, applyIntentRef, commitRef, readyRef } = value;
    validateLayer({ childSessionId, parentSessionId, operationId, nativeCut, preparedRef, applyIntentRef, commitRef, readyRef });
    for (const field of ['anchorSha256', 'parentSourceSha256', 'parentInventorySha256', 'childPointerAtCommitSha256'])
        if (!inheritanceHashV1(value[field]))
            inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
    validateOriginalInheritanceBindingV1(value.originalBinding);
    validateInheritanceRefV1(value.editBaselineRef, tavernSourceEditBaselineKeyV1(childSessionId));
    validateInheritanceRefV1(value.editBaselineSlotRef);
    validateInheritanceRefV1(value.materialBaselineRef, tavernSourceMaterialBaselineKeyV1(childSessionId));
    if (!Array.isArray(value.ancestors) || value.ancestors.length >= TAVERN_SOURCE_INHERITANCE_BOUNDS_V1.ancestors)
        inheritanceFailV1('SOURCE_INHERITANCE_BUDGET');
    const seen = new Set([childSessionId]);
    for (const ancestor of value.ancestors) {
        validateLayer(ancestor);
        if (seen.has(ancestor.childSessionId))
            inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
        seen.add(ancestor.childSessionId);
    }
    for (let index = 1; index < value.ancestors.length; index++)
        if (value.ancestors[index].parentSessionId !== value.ancestors[index - 1].childSessionId)
            inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
    if (value.ancestors.length && value.ancestors.at(-1).childSessionId !== parentSessionId)
        inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
    return rememberParsedDataV1(value);
}
export function validateStaticRowV1(raw, owner, allowWorldbookReference = false) {
    const reference = allowWorldbookReference && inheritanceObjectV1(raw) && raw.reference === 'native-tavern-worldbook-base-member-v1';
    inheritanceExactV1(raw, ['table', 'key', 'exists', 'sha256', 'value', ...reference ? ['reference'] : []]);
    if (!['cards', 'worldbook', 'rules', 'opening', 'status', 'branch'].includes(String(raw.table))
        || !inheritanceKeyV1(raw.key) || !raw.key.startsWith(`${owner}__`) || typeof raw.exists !== 'boolean'
        || (reference ? raw.table !== 'worldbook' || !raw.exists || raw.value !== null || !inheritanceHashV1(raw.sha256)
            : raw.exists ? !inheritanceObjectV1(raw.value) || raw.sha256 !== inheritanceDataSha256V1(raw.value) : raw.value !== null || raw.sha256 !== 'missing'))
        inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
}
export function validateStaticInventoryV1(raw, owner, worldbookReferences = false) {
    if (!Array.isArray(raw) || raw.length > TAVERN_SOURCE_INHERITANCE_BOUNDS_V1.rows)
        inheritanceFailV1('SOURCE_INHERITANCE_BUDGET');
    const seen = new Set();
    let previous = '';
    for (const row of raw) {
        validateStaticRowV1(row, owner, worldbookReferences);
        const key = `${row.table}:${row.key}`;
        if (seen.has(key) || previous && key < previous)
            inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
        seen.add(key);
        previous = key;
        if (worldbookReferences && row.table === 'worldbook' && !row.reference
            || row.table === 'branch' && row.key !== `${owner}__settings`
            || row.table === 'status' && row.key !== `${owner}__spec`)
            inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
    }
    for (const [table, suffix] of [['branch', 'settings'], ['rules', 'spec'], ['opening', 'scene'], ['status', 'spec']])
        if (!seen.has(`${table}:${owner}__${suffix}`))
            inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
}
/** Prepared and commit own the persisted bytes. The legacy digest survives as
 * part of the old numerical proof identity. */
export function validateNumericalCapture(raw) {
    if (!inheritanceObjectV1(raw))
        inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
    const legacy = raw.schemaVersion === 1, references = raw.schemaVersion === 3;
    inheritanceExactV1(raw, ['schemaVersion', 'encoding', 'inputSource', 'sessionId', 'pointer', 'importIdentity',
        'recordVersions', 'statusSpec', 'openingScene', 'openingContext', 'staticRows', ...(legacy ? ['captureSha256'] : [])]);
    if (legacy ? raw.encoding !== 'native-tavern-numerical-source-capture-v1' || !inheritanceHashV1(raw.captureSha256)
        : references ? raw.encoding !== 'native-tavern-numerical-source-capture-v3'
            : raw.schemaVersion !== 2 || raw.encoding !== 'native-tavern-numerical-source-capture-v2')
        inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
    const value = inheritanceFreezeV1(raw);
    if (!inheritanceIdV1(value.sessionId))
        inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
    validateStaticInventoryV1(value.staticRows, value.sessionId, references);
    validateStaticRowV1(value.statusSpec, value.sessionId);
    validateStaticRowV1(value.openingScene, value.sessionId);
    if (value.statusSpec.key !== `${value.sessionId}__spec` || value.statusSpec.table !== 'status'
        || value.openingScene.key !== `${value.sessionId}__scene` || value.openingScene.table !== 'opening')
        inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
    const input = value.inputSource;
    inheritanceExactV1(input, ['sessionId', 'pointer', 'imported', 'versions', 'statusSpecSha256', 'openingSha256', 'openingContextBindingSha256']);
    if (input.sessionId !== value.sessionId || !inheritanceSameV1(input.pointer, value.pointer)
        || !inheritanceSameV1(input.versions, value.recordVersions) || !inheritanceObjectV1(input.imported)
        || input.statusSpecSha256 !== value.statusSpec.sha256 || input.openingSha256 !== value.openingScene.sha256
        || input.openingContextBindingSha256 !== value.openingContext.bindingSha256)
        inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
    inheritanceExactV1(value.recordVersions, ['cards', 'worldbook', 'rules', 'settings']);
    for (const table of ['cards', 'worldbook']) {
        const versions = value.recordVersions[table];
        if (!inheritanceObjectV1(versions))
            inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
        const actual = Object.fromEntries(value.staticRows.filter(row => row.table === table && row.exists)
            .map(row => [row.key.slice(value.sessionId.length + 2), row.sha256]));
        if (!inheritanceSameV1(actual, versions))
            inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
    }
    for (const [table, suffix, key] of [['rules', 'spec', 'rules'], ['branch', 'settings', 'settings']])
        if (value.staticRows.find(row => row.table === table && row.key === `${value.sessionId}__${suffix}`)?.sha256
            !== value.recordVersions[key])
            inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
    const imported = input.imported, identity = value.importIdentity;
    if (identity.importId !== imported.importId || identity.rawSha256 !== imported.rawSha256
        || identity.normalizedSha256 !== imported.normalizedSha256 || !inheritanceSameV1(identity.fieldProof, imported.fieldProof)
        || !inheritanceSameV1(identity.activation, imported.activation))
        inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
    inheritanceExactV1(value.openingContext, ['context', 'bindingSha256']);
    if (!inheritanceHashV1(value.openingContext.bindingSha256) || !inheritanceObjectV1(value.openingContext.context)
        || Object.values(value.openingContext.context).some(item => typeof item !== 'string' || item.length > 512))
        inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
    return rememberParsedDataV1(value);
}
// Pure grammar reuse recognizes only this parser's fully successful, deeply
// frozen returned objects. Raw rows and caller freezing never enter this set;
// no Source/Native owner, currentness check or storage observation is retained.
const checkedPreparedInheritance = new WeakSet();
export function validatePreparedInheritanceV1(raw) {
    if (raw !== null && typeof raw === 'object' && checkedPreparedInheritance.has(raw)) {
        return raw;
    }
    const value = sealed(raw, 'native-tavern-source-inheritance-prepared-v1', 'preparedSha256', ['origin', 'operationId', 'operationKey', 'anchorSha256', 'parentSessionId', 'childSessionId', 'nativeCut', 'parentSource',
        'parentNumericalSource', 'originalBinding', 'originalAbsenceProof', 'parentInventory', 'parentInventorySha256', 'childPointer',
        'editLayers', 'materialPublications', 'ancestors'], [
        'frozenNonNumericalOpeningV1', 'frozenProgramAbsenceOpeningV1',
        'authorChatForkBasesV3', 'authorChatScopeForkBasesV1', 'authorChatScopeBirthV1', 'authorContextForkV1', 'frozenNativeCardConversionSeedV1',
        'frozenCharacterPrivateV1', 'worldbookBaseV1', 'authorScriptButtonsV1'
    ]);
    if (value.authorScriptButtonsV1 !== undefined && !validateAuthorScriptButtonPinV1(value.authorScriptButtonsV1))
        inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
    if (value.origin !== 'core-reservation' || !inheritanceIdV1(value.operationId) || value.operationKey !== `fork-op-${value.operationId}`
        || !inheritanceIdV1(value.parentSessionId) || !inheritanceIdV1(value.childSessionId) || value.parentSessionId === value.childSessionId
        || !inheritanceHashV1(value.anchorSha256))
        inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
    validateInheritanceCutV1(value.nativeCut);
    validateOriginalInheritanceBindingV1(value.originalBinding);
    const source = value.parentSource, projected = source.encoding === 'native-tavern-source-parent-projection-v1';
    validateStaticInventoryV1(value.parentInventory, value.parentSessionId, projected);
    if (recordSha256(value.parentInventory) !== value.parentInventorySha256)
        inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
    const { sourceSha256, ...sourceBody } = source;
    if (projected) {
        inheritanceExactV1(source, ['schemaVersion', 'encoding', 'authority', 'sessionId', 'sourceRecordSessionId', 'normalizer',
            'original', 'sourceSha256', ...Object.hasOwn(source, 'inheritance') ? ['inheritance'] : [],
            ...Object.hasOwn(source, 'legacyInheritance') ? ['legacyInheritance'] : []]);
        const primary = source.original.primary;
        inheritanceExactV1(primary, ['binding', 'bookPointer', 'bookSha256', ...primary.binding === 'proven-absence' ? ['absenceProof'] : []]);
        if (!inheritanceHashV1(sourceSha256) || !inheritanceHashV1(primary.bookSha256) || primary.bookPointer !== '/data/character_book'
            || !['primary', 'proven-absence'].includes(primary.binding) || !value.worldbookBaseV1 && value.parentInventory.some(row => row.reference))
            inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
    }
    if (source.schemaVersion !== 1 || !projected && (source.encoding !== 'tavern-lore-current-source-data-v1' || recordSha256(sourceBody) !== sourceSha256)
        || source.authority !== 'consumer-data-only' || source.sessionId !== value.parentSessionId
        || source.sourceRecordSessionId !== value.originalBinding.sourceRecordSessionId
        || source.original.importRecordRef.key !== value.originalBinding.importRecordRef.key
        || source.original.importRecordRef.sha256 !== value.originalBinding.importRecordRef.sha256)
        inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
    const expected = { ...source.original.activePointer, inheritedFrom: value.parentSessionId,
        sourceRecordSessionId: value.originalBinding.sourceRecordSessionId };
    if (!inheritanceSameV1(value.childPointer, expected))
        inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
    const numeric = validateNumericalCapture(value.parentNumericalSource);
    if (projected !== (numeric.schemaVersion === 3) || numeric.sessionId !== value.parentSessionId
        || !inheritanceSameV1(numeric.staticRows, value.parentInventory)
        || !inheritanceSameV1(numeric.pointer, source.original.activePointer))
        inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
    if (!Array.isArray(value.editLayers) || value.editLayers.length > TAVERN_SOURCE_INHERITANCE_BOUNDS_V1.ancestors
        || !Array.isArray(value.materialPublications) || value.materialPublications.length > TAVERN_SOURCE_INHERITANCE_BOUNDS_V1.publications
        || !Array.isArray(value.ancestors) || value.ancestors.length >= TAVERN_SOURCE_INHERITANCE_BOUNDS_V1.ancestors)
        inheritanceFailV1('SOURCE_INHERITANCE_BUDGET');
    for (const ancestor of value.ancestors)
        validateLayer(ancestor);
    if (value.worldbookBaseV1) {
        const ref = value.worldbookBaseV1;
        inheritanceExactV1(ref, ['schemaVersion', 'encoding', 'ownerSessionId', 'membershipSha256']);
        const owners = [value.parentSessionId, ...value.ancestors.map(ancestor => ancestor.parentSessionId)];
        if (ref.schemaVersion !== 1 || ref.encoding !== 'native-tavern-worldbook-base-ref-v1' || !owners.includes(ref.ownerSessionId)
            || ref.membershipSha256 !== tavernSourceWorldbookMembershipV1(value.parentSessionId, value.parentInventory))
            inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
    }
    if (value.authorContextForkV1 !== undefined) {
        const frozen = value.authorContextForkV1;
        if (frozen.schemaVersion !== 1 || frozen.encoding !== 'author-context-fork-v1' || !frozen.characterId)
            inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
    }
    if (value.frozenNativeCardConversionSeedV1 !== undefined) {
        const seed = value.frozenNativeCardConversionSeedV1;
        // The prepared seal freezes the classification bytes. Its own consumer
        // resolves spans against the child's actual source snapshot on first read.
        if (!inheritanceObjectV1(seed) || seed.schemaVersion !== 1
            || seed.encoding !== 'nexttavern-card-conversion-fork-seed-v1' || seed.parentSessionId !== value.parentSessionId
            || !inheritanceObjectV1(seed.binding) || seed.binding.schemaVersion !== 1
            || seed.binding.encoding !== 'nexttavern-card-classification-binding-v1')
            inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
    }
    if (value.frozenCharacterPrivateV1 !== undefined) {
        const frozen = value.frozenCharacterPrivateV1;
        if (frozen.schemaVersion !== 1 || frozen.parentBranchId !== value.parentSessionId
            || !Array.isArray(frozen.characters))
            inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
    }
    if (value.authorChatForkBasesV3 !== undefined) {
        if (!Array.isArray(value.authorChatForkBasesV3))
            inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
        // State owns base checksums and namespace grammar. Source owns this cut.
        for (const base of value.authorChatForkBasesV3) {
            if (base.schemaVersion !== 3 || base.encoding !== 'native-author-chat-fork-base-v3'
                || base.operationId !== value.operationId
                || base.childNamespace.sessionId !== value.childSessionId || base.nativeCutSha256 !== recordSha256(value.nativeCut))
                inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
        }
    }
    if (value.authorChatScopeForkBasesV1 !== undefined) {
        if (!Array.isArray(value.authorChatScopeForkBasesV1))
            inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
        const origins = new Set([value.parentSessionId, ...value.ancestors.map(ancestor => ancestor.parentSessionId)]);
        if (value.originalBinding.legacyCopy)
            origins.add(value.originalBinding.legacyCopy.parentSessionId);
        for (const base of value.authorChatScopeForkBasesV1) {
            inheritanceExactV1(base, ['schemaVersion', 'namespace', 'originNamespace', 'scopeRef']);
            const child = base.namespace, origin = base.originNamespace;
            if (base.schemaVersion !== 1 || !inheritanceObjectV1(child) || !inheritanceObjectV1(origin)
                || child.schemaVersion !== 3 || origin.schemaVersion !== 3 || child.sessionId !== value.childSessionId
                || !origins.has(origin.sessionId) || !inheritanceSameV1(child.target, origin.target)
                || base.scopeRef !== null && !inheritanceObjectV1(base.scopeRef))
                inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
            const childSource = child.importIncarnation, originSource = origin.importIncarnation;
            if (childSource === null && originSource === null)
                continue;
            if (!inheritanceObjectV1(childSource) || !inheritanceObjectV1(originSource))
                inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
            const expected = value.originalBinding;
            for (const key of ['sourceRecordSessionId', 'importId', 'transactionId', 'activationSha256']) {
                if (childSource[key] !== originSource[key] || originSource[key] !== expected[key])
                    inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
            }
        }
    }
    if (value.authorChatScopeBirthV1 !== undefined) {
        const birth = value.authorChatScopeBirthV1;
        inheritanceExactV1(birth, ['record', 'recordRef']);
        const record = validateAuthorChatScopeBirthRecordV1(birth.record);
        validateInheritanceRefV1(birth.recordRef, tavernSourceOrdinaryScopeBirthKeyV1(value.childSessionId));
        const selections = record.entries.map(({ reset: _reset, keys: _keys, ...selection }) => selection);
        if (record.parentSessionId !== value.parentSessionId || record.childSessionId !== value.childSessionId
            || record.operationId !== value.operationId || !inheritanceSameV1(record.nativeCut, value.nativeCut)
            || birth.recordRef.sha256 !== inheritanceDataSha256V1(record)
            || !inheritanceSameV1(selections, value.authorChatScopeForkBasesV1))
            inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
    }
    if (Object.hasOwn(value, 'frozenNonNumericalOpeningV1') && Object.hasOwn(value, 'frozenProgramAbsenceOpeningV1'))
        inheritanceFailV1('SOURCE_INHERITANCE_OPENING_INVALID');
    if (Object.hasOwn(value, 'frozenNonNumericalOpeningV1'))
        validateFrozenNonNumericalOpeningV1(value.frozenNonNumericalOpeningV1);
    if (Object.hasOwn(value, 'frozenProgramAbsenceOpeningV1')) {
        const frozen = validateFrozenProgramAbsenceOpeningV1(raw.frozenProgramAbsenceOpeningV1);
        assertFrozenProgramAbsenceOpeningCutV1(frozen, value.nativeCut);
        if (frozen.kind === 'program-absence' && (frozen.record.childSessionId !== value.childSessionId
            || frozen.record.parentSessionId !== value.parentSessionId))
            inheritanceFailV1('SOURCE_INHERITANCE_OPENING_INVALID');
        const checked = Object.freeze({ ...value, frozenProgramAbsenceOpeningV1: frozen });
        if (JSON.stringify(checked) !== JSON.stringify(value))
            inheritanceFailV1('SOURCE_INHERITANCE_OPENING_INVALID');
        rememberParsedDataV1(checked);
        checkedPreparedInheritance.add(checked);
        return checked;
    }
    rememberParsedDataV1(value);
    checkedPreparedInheritance.add(value);
    return value;
}
export function tavernSourceWorldbookMembershipV1(sessionId, rows) {
    return recordSha256(rows.filter(row => row.table === 'worldbook').map(row => [row.key.slice(sessionId.length + 2), row.sha256]));
}
const validatedSourcePublications = new WeakSet();
/** Successful publication parsers own these exact deeply frozen records. */
export function isValidatedSourcePublicationV1(raw) {
    return inheritanceObjectV1(raw) && validatedSourcePublications.has(raw);
}
export function validateApplyInheritanceV1(raw) {
    if (isValidatedSourcePublicationV1(raw) && raw.encoding === 'native-tavern-source-inheritance-apply-intent-v1')
        return raw;
    const value = sealed(raw, 'native-tavern-source-inheritance-apply-intent-v1', 'applyIntentSha256', ['childSessionId', 'preparedRef', 'createdAt', 'nativeSetup', 'priorMeta', 'priorPointer', 'writes', 'childInventorySha256'], ['worldbookStorage']);
    const references = value.worldbookStorage === 'native-tavern-source-worldbook-member-refs-v1';
    if (Object.hasOwn(value, 'worldbookStorage') && !references)
        inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
    if (!inheritanceIdV1(value.childSessionId) || !inheritanceHashV1(value.childInventorySha256))
        inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
    validateInheritanceRefV1(value.preparedRef, tavernSourcePreparedKeyV1(value.childSessionId));
    inheritanceCountV1(value.createdAt);
    validateStaticRowV1(value.priorMeta, value.childSessionId);
    validateStaticRowV1(value.priorPointer, value.childSessionId);
    if (value.priorMeta.table !== 'branch' || value.priorMeta.key !== `${value.childSessionId}__meta`
        || value.priorPointer.table !== 'branch' || value.priorPointer.key !== `${value.childSessionId}__import-active`)
        inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
    if (value.nativeSetup !== null) {
        inheritanceExactV1(value.nativeSetup, ['eventCount', 'prefixSha256']);
        inheritanceCountV1(value.nativeSetup.eventCount);
        if (!inheritanceHashV1(value.nativeSetup.prefixSha256))
            inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
    }
    if (!Array.isArray(value.writes) || value.writes.length > TAVERN_SOURCE_INHERITANCE_BOUNDS_V1.rows)
        inheritanceFailV1('SOURCE_INHERITANCE_BUDGET');
    for (const write of value.writes) {
        inheritanceExactV1(write, ['table', 'parentKey', 'childKey', 'prior', 'next', 'policy']);
        validateStaticRowV1(write.prior, value.childSessionId);
        if (!inheritanceObjectV1(write.next) || write.prior.key !== write.childKey || write.next.key !== write.childKey || write.prior.table !== write.table
            || write.next.table !== write.table || typeof write.policy !== 'string'
            || !['exact-static-copy', 'parent-settings-then-explicit-child-fields'].includes(write.policy))
            inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
    }
    const inventory = value.writes.map(write => write.next);
    validateStaticInventoryV1(inventory, value.childSessionId, references);
    if (recordSha256(inventory) !== value.childInventorySha256)
        inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
    validatedSourcePublications.add(value);
    return rememberParsedDataV1(value);
}
export function validateCommitInheritanceV1(raw) {
    if (isValidatedSourcePublicationV1(raw) && raw.encoding === 'native-tavern-source-inheritance-commit-v1')
        return raw;
    const value = sealed(raw, 'native-tavern-source-inheritance-commit-v1', 'commitSha256', ['childSessionId', 'preparedRef', 'applyIntentRef', 'editBaselineRef', 'editBaselineSlotRef', 'materialBaselineRef',
        'childInventorySha256', 'childPointerSha256', 'childNumericalSource']);
    if (!inheritanceIdV1(value.childSessionId) || !inheritanceHashV1(value.childInventorySha256)
        || !inheritanceHashV1(value.childPointerSha256))
        inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
    validateInheritanceRefV1(value.preparedRef, tavernSourcePreparedKeyV1(value.childSessionId));
    validateInheritanceRefV1(value.applyIntentRef, tavernSourceApplyKeyV1(value.childSessionId));
    validateInheritanceRefV1(value.editBaselineRef, tavernSourceEditBaselineKeyV1(value.childSessionId));
    validateInheritanceRefV1(value.editBaselineSlotRef);
    validateInheritanceRefV1(value.materialBaselineRef, tavernSourceMaterialBaselineKeyV1(value.childSessionId));
    const numeric = validateNumericalCapture(value.childNumericalSource);
    if (numeric.sessionId !== value.childSessionId || inheritanceDataSha256V1(numeric.staticRows) !== value.childInventorySha256
        || inheritanceDataSha256V1(numeric.pointer) !== value.childPointerSha256)
        inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
    validatedSourcePublications.add(value);
    return rememberParsedDataV1(value);
}
export function validateReadyInheritanceV1(raw) {
    const value = sealed(raw, 'native-tavern-source-inheritance-ready-v1', 'readySha256', ['childSessionId', 'binding', 'priorMeta', 'metadata']);
    if (!inheritanceIdV1(value.childSessionId))
        inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
    inheritanceExactV1(value.binding, ['schemaVersion', 'preparedRef', 'applyIntentRef', 'commitRef']);
    if (value.binding.schemaVersion !== 1)
        inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
    validateInheritanceRefV1(value.binding.preparedRef, tavernSourcePreparedKeyV1(value.childSessionId));
    validateInheritanceRefV1(value.binding.applyIntentRef, tavernSourceApplyKeyV1(value.childSessionId));
    validateInheritanceRefV1(value.binding.commitRef, tavernSourceCommitKeyV1(value.childSessionId));
    validateStaticRowV1(value.priorMeta, value.childSessionId);
    if (!inheritanceObjectV1(value.metadata))
        inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
    return rememberParsedDataV1(value);
}
/** Pure persisted material grammar. The controller separately joins this
 * historical record to its actual prepared ref, Native cut and publications. */
export function validateTavernSourceMaterialBaselineV1(raw) {
    if (!inheritanceObjectV1(raw))
        inheritanceFailV1('SOURCE_INHERITANCE_MATERIAL_INVALID');
    const { baselineSha256, ...body } = raw;
    if (raw.schemaVersion !== 1 || raw.encoding !== 'native-tavern-source-material-baseline-v1'
        || Object.keys(raw).length !== 7 || recordSha256(body) !== baselineSha256)
        inheritanceFailV1('SOURCE_INHERITANCE_MATERIAL_INVALID');
    return rememberParsedDataV1(inheritanceFreezeV1(raw));
}
export function frozenInheritanceRefV1(prepared) {
    return sealInheritanceDataV1({ schemaVersion: 1, encoding: 'native-tavern-source-inheritance-frozen-ref-v1',
        childSessionId: prepared.childSessionId, parentSessionId: prepared.parentSessionId, operationId: prepared.operationId,
        anchorSha256: prepared.anchorSha256, seedLength: prepared.nativeCut.seedLength, prefixSha256: prepared.nativeCut.prefixSha256,
        parentSourceSha256: prepared.parentSource.sourceSha256, parentInventorySha256: prepared.parentInventorySha256,
        originalIdentitySha256: inheritanceDataSha256V1(prepared.originalBinding),
        preparedRef: inheritanceRefV1(tavernSourcePreparedKeyV1(prepared.childSessionId), prepared) }, 'frozenRefSha256');
}
