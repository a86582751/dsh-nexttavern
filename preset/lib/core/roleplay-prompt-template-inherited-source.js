// Generated from runtime/alpha3/src/core/roleplay-prompt-template-inherited-source.ts; edit the TypeScript source.
/** An inherited domain is verified against frozen original opening facts and
 * the actual child's Source/Native owners. It never rewrites a parent proof. */
import { recordSha256 } from './roleplay-data.js';
import { compileTavernOpeningCandidates } from './tavern-card.js';
import { assertImportRecordIntegrity, readStructuredImportDataV1 } from './roleplay-import-record.js';
import { createRoleplayTavernLoreSourceV1, tavernLoreSourceCurrentIdentityV1 } from './roleplay-tavern-lore-source.js';
import { validateTavernSourceInheritanceDescriptorV1 } from './roleplay-tavern-source-inheritance-data.js';
import { inspectPromptTemplateCurrentRowsV1 } from './roleplay-prompt-template-only-source.js';
import { mapPromptTemplateOnlyOriginsV1 } from './roleplay-prompt-template-only-origins.js';
import { clonePromptTemplateOnlyDataV1, freezePromptTemplateOnlyDataV1, promptTemplateOnlyFail, validatePromptTemplateOnlyOpeningIntentV6 } from './roleplay-prompt-template-only-data.js';
const same = (left, right) => recordSha256(left) === recordSha256(right);
const object = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
function fail(pointer) { return promptTemplateOnlyFail('PROMPT_TEMPLATE_INHERITANCE_UNPROVEN', pointer); }
const hash = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
function exact(value, fields) {
    if (!object(value) || Object.keys(value).length !== fields.length || Object.keys(value).some(key => !fields.includes(key)))
        fail('/record/shape');
}
function sealed(value, encoding, key) {
    if (!object(value) || value.encoding !== encoding || !hash(value[key]))
        fail('/record');
    const body = { ...value };
    delete body[key];
    if (recordSha256(body) !== value[key])
        fail('/record');
}
/** This adapter takes no numerical values or additional scope inputs from
 * generic branch/status rows. Empty projections describe that boundary, not
 * database-wide absence. Opening, Source, Native and Runtime own currency. */
export function readPromptNonNumericalInventoryV2(deps, sessionId) {
    const session = deps.session(sessionId);
    if (!session || session.id !== sessionId || !deps.branchReady(sessionId)
        || typeof session.inheritedEventCount !== 'number'
        || !Number.isSafeInteger(session.inheritedEventCount) || session.inheritedEventCount < 0)
        fail('/inventory/session');
    const parentSessionId = typeof session.header?.parentSession === 'string' ? session.header.parentSession : null;
    const body = { schemaVersion: 2, encoding: 'native-prompt-nonnumerical-inventory-v2',
        authority: 'consumer-data-only', sessionId, parentSessionId, inheritedEventCount: session.inheritedEventCount,
        numericalRows: [], opaqueRows: [], statusRows: [],
        branchMembershipSha256: recordSha256([]), statusMembershipSha256: recordSha256([]) };
    return freezePromptTemplateOnlyDataV1({ ...body, inventorySha256: recordSha256(body) });
}
export function validatePromptNonNumericalInventoryV2(value) {
    const data = clonePromptTemplateOnlyDataV1(value);
    exact(data, ['schemaVersion', 'encoding', 'authority', 'sessionId', 'parentSessionId', 'inheritedEventCount',
        'numericalRows', 'opaqueRows', 'statusRows', 'branchMembershipSha256', 'statusMembershipSha256', 'inventorySha256']);
    sealed(data, 'native-prompt-nonnumerical-inventory-v2', 'inventorySha256');
    if (data.schemaVersion !== 2 || data.authority !== 'consumer-data-only' || typeof data.sessionId !== 'string'
        || data.parentSessionId !== null && typeof data.parentSessionId !== 'string'
        || !Number.isSafeInteger(data.inheritedEventCount) || Number(data.inheritedEventCount) < 0
        || !same(data.numericalRows, []) || !same(data.opaqueRows, []) || !Array.isArray(data.statusRows)
        || data.statusRows.some(row => !object(row) || row.table !== 'status' || row.exists !== true || !hash(row.sha256)
            || row.key !== `${data.sessionId}__spec` && row.key !== `${data.sessionId}__panel`)
        || !hash(data.branchMembershipSha256) || data.statusMembershipSha256 !== recordSha256(data.statusRows))
        fail('/inventory');
    return freezePromptTemplateOnlyDataV1(data);
}
export function validatePromptInheritedSourceInputV2(value) {
    const data = clonePromptTemplateOnlyDataV1(value);
    exact(data, ['schemaVersion', 'encoding', 'authority', 'childSessionId', 'parentSessionId', 'sourceInheritance', 'childSource',
        'frozenOpening', 'actualChildCut', 'inputSha256']);
    sealed(data, 'native-prompt-template-only-inherited-source-input-v2', 'inputSha256');
    const input = data;
    const inheritance = validateTavernSourceInheritanceDescriptorV1(input.sourceInheritance);
    const frozen = input.frozenOpening, row = frozen?.intent, cut = input.actualChildCut;
    exact(frozen, ['ownerSessionId', 'intent', 'intentRef', 'nativeReceipt', 'scopeFacts', 'scopeFactsRef', 'scopeFactsRecord', 'noNumericalInventory']);
    exact(cut, ['sessionId', 'parentSessionId', 'inheritedEventCount', 'cut', 'childPrefixSha256', 'openingEventSeq',
        'openingEventSha256', 'originalMessageVersionSha256']);
    if (input.schemaVersion !== 2 || input.authority !== 'consumer-data-only' || input.childSessionId === input.parentSessionId
        || inheritance.childSessionId !== input.childSessionId || inheritance.parentSessionId !== input.parentSessionId
        || !row || row.status !== 'completed' || !row.textRetained || row.sessionId !== frozen.ownerSessionId
        || !same(row.nativeReceipt, frozen.nativeReceipt) || !hash(frozen.intentRef?.sha256)
        || frozen.intentRef.sha256 !== recordSha256(row) || !hash(frozen.scopeFactsRef?.sha256)
        || frozen.scopeFactsRef.key !== `${input.childSessionId}__tavern-source-frozen-prompt-scope-v1`
        || frozen.scopeFactsRef.sha256 !== recordSha256(frozen.scopeFactsRecord)
        || frozen.nativeReceipt?.sessionId !== row.sessionId || frozen.nativeReceipt.flushed !== true
        || cut?.sessionId !== input.childSessionId || cut.parentSessionId !== input.parentSessionId
        || cut.cut.kind !== 'native-fork' || !same(cut.cut, inheritance.nativeCut)
        || cut.inheritedEventCount !== cut.cut.seedLength || cut.childPrefixSha256 !== cut.cut.prefixSha256)
        fail('/inherited');
    exact(frozen.scopeFactsRecord, ['schemaVersion', 'encoding', 'authority', 'childSessionId', 'parentSessionId',
        'scopeFacts', 'scopeFactsSha256', 'recordSha256']);
    sealed(frozen.scopeFactsRecord, 'native-tavern-frozen-prompt-scope-record-v1', 'recordSha256');
    if (frozen.scopeFactsRecord.schemaVersion !== 1 || frozen.scopeFactsRecord.authority !== 'consumer-data-only'
        || frozen.scopeFactsRecord.childSessionId !== input.childSessionId || frozen.scopeFactsRecord.parentSessionId !== input.parentSessionId
        || !same(frozen.scopeFactsRecord.scopeFacts, frozen.scopeFacts)
        || frozen.scopeFactsRecord.scopeFactsSha256 !== recordSha256(frozen.scopeFacts))
        fail('/inherited/scope-record');
    const inventory = validatePromptNonNumericalInventoryV2(frozen.noNumericalInventory);
    if (inventory.sessionId !== input.parentSessionId)
        fail('/inherited/parent-inventory');
    const inheritedScope = object(frozen.scopeFacts) && frozen.scopeFacts.encoding === 'native-prompt-inherited-scope-facts-v2';
    if (inheritedScope) {
        const facts = frozen.scopeFacts;
        sealed(facts, 'native-prompt-inherited-scope-facts-v2', 'factsSha256');
        const previous = validatePromptInheritedSourceProofV2(facts.sourceProof);
        if (facts.sessionId !== input.parentSessionId || !same(previous.input.frozenOpening.intent, row)
            || !same(facts.nativeOpening, row.nativeReceipt) || !same(facts.inventory, inventory))
            fail('/inherited/scope');
    }
    if (row.schemaVersion === 6) {
        validatePromptTemplateOnlyOpeningIntentV6(row);
        if (!inheritedScope && (!object(frozen.scopeFacts) || frozen.scopeFacts.encoding !== 'native-prompt-template-only-scope-facts-v1'
            || !same(frozen.scopeFacts.sourceProof, row.promptTemplateSourceProof)
            || !same(frozen.scopeFacts.nativeOpening, row.nativeReceipt)))
            fail('/inherited/scope');
    }
    else if (row.schemaVersion === 4) {
        if (row.mode !== 'plain' || row.initialization || row.initializationReceipt || !row.absenceScopeProof)
            fail('/inherited/plain');
        sealed(row.absenceScopeProof, 'native-mvu-absence-scope-proof-v1', 'proofSha256');
        sealed(row.absenceScopeProof.sourceSnapshot, 'native-mvu-source-snapshot-v1', 'snapshotSha256');
        if (row.absenceScopeProof.reason !== 'closed-native-scope-no-initialization'
            || !same(row.absenceScopeProof.sourceSnapshot.source, row.source)
            || !inheritedScope && (!object(frozen.scopeFacts) || frozen.scopeFacts.encoding !== 'native-plain-prompt-scope-facts-v1'
                || !same(frozen.scopeFacts.absenceScopeProof, row.absenceScopeProof)
                || !same(frozen.scopeFacts.nativeOpening, row.nativeReceipt)))
            fail('/inherited/plain');
    }
    else
        fail('/inherited/intent');
    return freezePromptTemplateOnlyDataV1(input);
}
export function validatePromptInheritedSourceProofV2(value) {
    const data = clonePromptTemplateOnlyDataV1(value);
    exact(data, ['schemaVersion', 'encoding', 'authority', 'mode', 'sessionId', 'parentSessionId', 'input',
        'childSourceBindingSha256', 'hashEncoding', 'childInventory', 'templateFields', 'requiredPromptRuntime', 'proofSha256']);
    if (!object(data.input) || !object(data.input.childSource))
        fail('/proof/input');
    if (!object(data) || data.encoding !== 'native-prompt-inherited-source-proof-v2' || !hash(data.proofSha256)
        || inheritedProofSha256V2(data) !== data.proofSha256)
        fail('/proof/hash');
    const proof = data;
    const input = validatePromptInheritedSourceInputV2(proof.input), inventory = validatePromptNonNumericalInventoryV2(proof.childInventory);
    if (proof.schemaVersion !== 2 || proof.authority !== 'consumer-data-only' || proof.sessionId !== input.childSessionId
        || proof.parentSessionId !== input.parentSessionId || inventory.sessionId !== proof.sessionId
        || inventory.parentSessionId !== proof.parentSessionId || inventory.inheritedEventCount !== input.actualChildCut.inheritedEventCount
        || proof.childSourceBindingSha256 !== childSourceBindingSha256V2(input.childSource)
        || proof.hashEncoding !== 'native-prompt-inherited-stable-source-projection-v2'
        || proof.mode !== input.frozenOpening.intent.mode || !Array.isArray(proof.templateFields)
        || proof.mode === 'plain' && (!same(proof.templateFields, []) || proof.requiredPromptRuntime !== null)
        || proof.mode === 'prompt-template-only' && (!proof.requiredPromptRuntime || proof.templateFields.length !== 6
            || input.frozenOpening.intent.schemaVersion !== 6
            || !same(proof.requiredPromptRuntime, input.frozenOpening.intent.promptTemplateSourceProof.requiredPromptRuntime)))
        fail('/proof');
    return freezePromptTemplateOnlyDataV1(proof);
}
/** The complete actual Source stays in input for audit. Only the explicitly
 * listed Native progress counters are projected out of prompt currency; all
 * other metadata fields remain classified and hashed. No canonical Source
 * digest is relabelled as this independently versioned material digest. */
function childSourceBindingSha256V2(source) {
    for (const row of source.current.rows) {
        if (row.ref.table !== 'branch' || row.ref.key !== `${source.sessionId}__meta`)
            continue;
        if (!object(row.value))
            fail('/child/meta');
        const allowed = ['createdAt', 'lastTurn', 'lastSeq', 'surfaceTokens', 'inheritanceState', 'inheritedFrom',
            'freshBranchFrom', 'truncatedFrom', 'inheritedAtSeedLength', 'sourceInheritance'];
        if (Object.keys(row.value).some(key => !allowed.includes(key)) || row.value.inheritanceState !== 'ready'
            || row.value.freshBranchFrom || row.value.truncatedFrom)
            fail('/child/meta');
        for (const key of ['lastTurn', 'lastSeq', 'surfaceTokens']) {
            if (row.value[key] !== undefined && (typeof row.value[key] !== 'number' || !Number.isFinite(row.value[key])))
                fail('/child/meta');
        }
    }
    return recordSha256({ schemaVersion: 2, encoding: 'native-prompt-inherited-child-source-binding-v2',
        excludedNativeProgressFields: ['lastTurn', 'lastSeq', 'surfaceTokens'],
        sourceIdentity: tavernLoreSourceCurrentIdentityV1(source) });
}
function inheritedProofSha256V2(proof) {
    const { proofSha256: _, ...body } = proof;
    const { inputSha256: __, childSource: ___, ...input } = proof.input;
    return recordSha256({ ...body, input: { ...input, childSourceBindingSha256: childSourceBindingSha256V2(proof.input.childSource) } });
}
export function createRoleplayPromptInheritedSourceV2(deps, nativeCurrent) {
    const lore = createRoleplayTavernLoreSourceV1(deps);
    function produce(sessionId) {
        try {
            const actualOwner = deps.readInheritedPromptTemplateSource?.(sessionId);
            if (!actualOwner || actualOwner.kind !== 'ready' || !actualOwner.current())
                fail('/owner');
            const input = validatePromptInheritedSourceInputV2(actualOwner.data);
            if (input.childSessionId !== sessionId || !nativeCurrent(input))
                fail('/native');
            const scopeRecord = deps.readRow('branch', input.frozenOpening.scopeFactsRef.key);
            if (!same(scopeRecord, input.frozenOpening.scopeFactsRecord)
                || recordSha256(scopeRecord) !== input.frozenOpening.scopeFactsRef.sha256)
                fail('/scope-record/current');
            const capture = lore.capture(sessionId);
            if (capture.kind !== 'captured-data' || !same(capture.source, input.childSource))
                fail('/child/source');
            const source = capture.source;
            if (!same(source.inheritance, input.sourceInheritance))
                fail('/child/inheritance');
            const record = capture.contributionInput.activeImport;
            assertImportRecordIntegrity(record);
            const original = input.sourceInheritance.originalBinding, frozen = input.frozenOpening.intent;
            const snapshot = frozen.schemaVersion === 6 ? frozen.promptTemplateSourceProof.sourceSnapshot : frozen.absenceScopeProof.sourceSnapshot;
            const pointerMatches = original.legacyCopy
                ? frozen.schemaVersion === 4 && frozen.mode === 'plain' && original.legacyCopy.seedLength > 0
                    && !original.legacyCopy.freshFirstTurn && snapshot.source.sourceRecordSessionId === original.sourceRecordSessionId
                    && same(original.originalPointer, { ...snapshot.source.pointer, inheritedFrom: original.legacyCopy.parentSessionId,
                        sourceRecordSessionId: original.sourceRecordSessionId })
                : same(snapshot.source.pointer, original.originalPointer);
            if (source.sourceRecordSessionId !== original.sourceRecordSessionId || record.importId !== original.importId
                || record.rawSha256 !== original.rawSha256 || record.normalizedSha256 !== original.normalizedSha256
                || recordSha256(record) !== original.importRecordRef.sha256 || source.original.documentSha256 !== original.documentSha256
                || source.original.dataSha256 !== original.dataSha256 || recordSha256(record.activation) !== original.activationSha256
                || snapshot.source.importId !== original.importId || snapshot.source.rawSha256 !== original.rawSha256
                || snapshot.source.normalizedSha256 !== original.normalizedSha256 || snapshot.source.transactionId !== original.transactionId
                || snapshot.importRecordSha256 !== original.importRecordRef.sha256 || snapshot.coverageSha256 !== original.coverageSha256
                || !pointerMatches)
                fail('/original/binding');
            const envelope = record.sourceEnvelope;
            if (!envelope)
                fail('/original/envelope');
            const decoded = readStructuredImportDataV1(record).decoded;
            const context = source.current.openingContext.context, candidates = compileTavernOpeningCandidates(decoded, context);
            const selected = candidates.find(candidate => candidate.index === frozen.index);
            if (!selected || selected.sourcePointer !== frozen.sourcePointer || selected.sourceSha256 !== frozen.sourceSha256
                || selected.renderedText !== frozen.renderedText || !same(source.current.openingContext.context, deps.readOpeningContext(sessionId).context))
                fail('/opening');
            let fields = [];
            let runtime = null;
            // Current plain Source uses ordinary prompt preparation. The v6 proof
            // also owns current template origins and their permitted fields.
            if (frozen.schemaVersion === 6) {
                if (Object.hasOwn(decoded.data, 'character_book') || source.original.primary.binding !== 'proven-absence')
                    fail('/book');
                const mapped = mapPromptTemplateOnlyOriginsV1({ decoded, record, source });
                const old = frozen.promptTemplateSourceProof.templateFields;
                // Origins target actual child keys. Programs and raw/normalised bytes
                // remain identical to the independently classified frozen root.
                if (!same(mapped.fields.map(({ projection, ...field }) => field), old.map(({ projection, ...field }) => field)))
                    fail('/fields');
                inspectPromptTemplateCurrentRowsV1(source, mapped.owned, context);
                fields = mapped.fields;
                runtime = frozen.promptTemplateSourceProof.requiredPromptRuntime;
            }
            const inventory = readPromptNonNumericalInventoryV2(deps, sessionId);
            if (!actualOwner.current() || !nativeCurrent(input))
                fail('/current');
            const body = { schemaVersion: 2, encoding: 'native-prompt-inherited-source-proof-v2',
                authority: 'consumer-data-only', mode: frozen.mode, sessionId,
                parentSessionId: input.parentSessionId, input, childSourceBindingSha256: childSourceBindingSha256V2(source),
                hashEncoding: 'native-prompt-inherited-stable-source-projection-v2', childInventory: inventory,
                templateFields: fields, requiredPromptRuntime: runtime };
            return { kind: 'ready', proof: validatePromptInheritedSourceProofV2({ ...body, proofSha256: inheritedProofSha256V2(body) }) };
        }
        catch (error) {
            return { kind: 'blocked', code: error instanceof Error ? error.message : 'PROMPT_TEMPLATE_INHERITANCE_UNPROVEN' };
        }
    }
    function current(value) {
        try {
            const saved = validatePromptInheritedSourceProofV2(value), actual = produce(saved.sessionId);
            return actual.kind === 'ready' && saved.proofSha256 === actual.proof.proofSha256;
        }
        catch {
            return false;
        }
    }
    return { produce, current, readScopeInventory: (sid) => readPromptNonNumericalInventoryV2(deps, sid) };
}
