// Generated from runtime/alpha3/src/core/roleplay-tavern-source-inheritance.ts; edit the TypeScript source.
/** Frozen Source inheritance owns one reservation's static writer and recovery.
 * Parent capture and child apply use the same Source FIFO in separate phases. */
import { recordSha256 } from './roleplay-data.js';
import { sessionRecordPrefixSha256 } from './session-history.js';
import { genesis, parseHead, identityOfAcceptedSource } from './roleplay-tavern-lore-edits-data.js';
import { createSourceInheritanceStorageV1, sourceReadBudgetV1 } from './roleplay-tavern-source-inheritance-storage.js';
import { freezePublishedLocalEditLayerV1, validateFrozenPublishedEditLayerV1, sealFrozenSourceEditBaselineV1, validateInheritanceEditSlotV1 } from './roleplay-tavern-source-edit-baseline.js';
import { inheritanceDataV1, inheritanceDataSha256V1, inheritanceFailV1, inheritanceSameV1, inheritanceObjectV1, inheritanceRefV1, inheritanceFreezeV1, sealInheritanceDataV1, validatePreparedInheritanceV1, validateApplyInheritanceV1, validateCommitInheritanceV1, validateReadyInheritanceV1, validateStaticRowV1, validateTavernSourceInheritanceDescriptorV1, frozenInheritanceRefV1, validateTavernSourceLegacyMigrationRecordV1, validateTavernSourceLegacyCopyV1, validateFrozenNonNumericalOpeningV1, validateFrozenPromptScopeRecordV1, validateFrozenProgramAbsenceOpeningV1, validateTavernSourceProgramAbsenceOpeningRecordV1, assertFrozenProgramAbsenceOpeningCutV1, assertProgramAbsenceOriginalBindingV1, tavernSourcePreparedKeyV1, tavernSourceApplyKeyV1, tavernSourceCommitKeyV1, tavernSourceReadyKeyV1, tavernSourceEditBaselineKeyV1, tavernSourceMaterialBaselineKeyV1, tavernSourceEditSlotKeyV1, tavernSourceMigrationKeyV1, tavernSourceProgramAbsenceOpeningKeyV1, tavernSourceFrozenPromptScopeKeyV1, TavernSourceInheritanceFailureV1, TAVERN_SOURCE_INHERITANCE_BOUNDS_V1 } from './roleplay-tavern-source-inheritance-data.js';
import { tavernSourceOrdinaryScopeBirthKeyV1 } from './roleplay-tavern-source-inheritance-data.js';
const sourceLineageReadV1 = (subjectSessionId, dependencyOnly = false) => ({ subjectSessionId, dependencyOnly, budget: sourceReadBudgetV1(), closed: new Map(), active: new Set() });
const setupOnly = new Set(['session/end-seed', 'session/title', 'model/selection', 'agent-preset/selected',
    'permission/preset', 'sandbox/mode', 'approval/policy']);
const worldbookReferenceStorage = 'native-tavern-source-worldbook-member-refs-v1';
const usesWorldbookReferences = (prepared) => prepared.parentSource.encoding === 'native-tavern-source-parent-projection-v1';
function projectParentSource(source) {
    const { current: _, original, ...metadata } = source, { value: _book, entries: _entries, ...primary } = original.primary;
    return { ...metadata, encoding: 'native-tavern-source-parent-projection-v1', original: { ...original, primary } };
}
export function createRoleplayTavernSourceInheritanceV1(deps) {
    const store = createSourceInheritanceStorageV1(deps), branch = deps.tables.branch;
    const preparedRef = (p) => inheritanceRefV1(tavernSourcePreparedKeyV1(p.childSessionId), p);
    // The registry belongs to this exact installed factory. No serialized or
    // foreign frozen observation can survive a callback or authenticate itself.
    const activeRowFacts = new WeakSet();
    let rowFactsDepth = 0;
    // This is only the DATA already validated for the current synchronous
    // consumer. It is unavailable during the Native/namespace callback itself.
    let consumerSource;
    function assertNoRowFactsReentry() {
        if (rowFactsDepth)
            inheritanceFailV1('SOURCE_INHERITANCE_INVALID', 'Source closed-read re-entry from an active row-facts frame');
    }
    function assertOwnedRowFactsCurrent(facts) {
        if (!activeRowFacts.has(facts))
            inheritanceFailV1('SOURCE_INHERITANCE_INVALID', 'inactive or foreign Source row-facts frame');
    }
    function assertSynchronousResult(result) {
        if (result === null || typeof result !== 'object' && typeof result !== 'function')
            return;
        let prototype = result, depth = 0;
        const seen = new Set();
        while (prototype) {
            if (seen.has(prototype) || ++depth > 32)
                inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
            seen.add(prototype);
            const then = Object.getOwnPropertyDescriptor(prototype, 'then');
            if (then && (!('value' in then) || typeof then.value === 'function'))
                inheritanceFailV1('SOURCE_INHERITANCE_INVALID', 'asynchronous Source row-facts consumer');
            prototype = Object.getPrototypeOf(prototype);
        }
    }
    function withActiveRowFacts(facts, consume) {
        // Source already decoded and joined these rows. This synchronous consumer
        // stays in the same owner frame; InputState owns later dependency changes.
        activeRowFacts.add(facts);
        rowFactsDepth++;
        try {
            const result = consume();
            assertSynchronousResult(result);
            return result;
        }
        finally {
            activeRowFacts.delete(facts);
            rowFactsDepth--;
        }
    }
    function structuredPointer(sid) {
        const pointer = branch.get(`${sid}__import-active`);
        if (!inheritanceObjectV1(pointer) || typeof pointer.importId !== 'string')
            return false;
        const owner = typeof pointer.sourceRecordSessionId === 'string' ? pointer.sourceRecordSessionId : sid, record = branch.get(`${owner}__import-${pointer.importId}`);
        return inheritanceObjectV1(record) && [4, 5, 6].includes(Number(record.schemaVersion))
            && ['tavern-fields-v1', 'tavern-fields-v2', 'nexttavern-fields-v1'].includes(String(record.normalizer));
    }
    function readLegacyCopy(sid) {
        const meta = branch.get(`${sid}__meta`), pointer = branch.get(`${sid}__import-active`);
        // The old writers committed meta last: ready for Native forks, or
        // freshBranchFrom for first-turn static copies into a parentless Session.
        // An explicitly modern binding keeps its own recovery contract.
        if (!inheritanceObjectV1(meta) || meta.sourceInheritance !== undefined
            || !inheritanceObjectV1(pointer) || typeof pointer.inheritedFrom !== 'string')
            return;
        const fresh = typeof meta.freshBranchFrom === 'string';
        if (!fresh && meta.inheritanceState !== 'ready')
            return;
        const native = deps.readNativeSession(sid);
        if (!native || native.id !== sid)
            inheritanceFailV1('SOURCE_INHERITANCE_NATIVE_UNAVAILABLE', sid);
        const parent = fresh ? meta.freshBranchFrom : native.header.parentSession, seedLength = native.inheritedEventCount;
        const originChanged = fresh ? !!native.header.parentSession || seedLength !== 0 : meta.inheritedFrom !== parent;
        if (typeof parent !== 'string' || parent === sid || originChanged || pointer.inheritedFrom !== parent
            || !Number.isSafeInteger(seedLength) || Number(seedLength) < 0 || meta.inheritedAtSeedLength !== seedLength)
            inheritanceFailV1('SOURCE_INHERITANCE_NATIVE_CHANGED', sid);
        return Object.freeze({ schemaVersion: 1, encoding: 'native-tavern-source-legacy-copy-v1',
            childSessionId: sid, parentSessionId: parent, seedLength: Number(seedLength), ...(fresh ? { freshFirstTurn: true } : {}) });
    }
    function assertOperation(p) {
        const operation = branch.get(p.operationKey);
        if (!inheritanceObjectV1(operation) || operation.operationId !== p.operationId
            || operation.state === 'aborted' || operation.abortedAt
            || !inheritanceObjectV1(operation.anchor))
            inheritanceFailV1('SOURCE_INHERITANCE_OPERATION_CHANGED');
        // The reservation callback adds the actual cut before it persists the
        // operation. This same normalization is allowed only for that cut field.
        const anchor = { ...operation.anchor, expectedSeedLength: p.nativeCut.seedLength };
        if (recordSha256(anchor) !== p.anchorSha256
            || (operation.reservedChildSessionId ?? operation.childSessionId ?? p.childSessionId) !== p.childSessionId)
            inheritanceFailV1('SOURCE_INHERITANCE_OPERATION_CHANGED');
    }
    function assertPreparedData(p, reading = sourceLineageReadV1(p.childSessionId)) {
        const { budget } = reading;
        // The append-only package is historical. A later cancellation/deletion of
        // a UI operation cannot rewrite an already committed child's Source.
        store.assertOriginal(p.originalBinding);
        const source = p.parentSource, original = source.original, binding = p.originalBinding;
        if (source.sourceRecordSessionId !== binding.sourceRecordSessionId || source.normalizer !== binding.normalizer
            || original.activePointer.importId !== binding.importId || original.rawSha256 !== binding.rawSha256
            || original.normalizedSha256 !== binding.normalizedSha256 || original.coverageSha256 !== binding.coverageSha256
            || original.transactionId !== binding.transactionId || original.documentSha256 !== binding.documentSha256
            || original.dataSha256 !== binding.dataSha256 || 'value' in original.primary
            && original.primary.bookSha256 !== inheritanceDataSha256V1(original.primary.value))
            inheritanceFailV1('SOURCE_INHERITANCE_ORIGINAL_CHANGED');
        const inherited = source.inheritance ? validateTavernSourceInheritanceDescriptorV1(source.inheritance) : undefined;
        if (inherited) {
            const { childSessionId, parentSessionId, operationId, nativeCut, preparedRef, applyIntentRef, commitRef, readyRef } = inherited;
            if (childSessionId !== p.parentSessionId || !inheritanceSameV1(inherited.originalBinding, binding)
                || !inheritanceSameV1(p.ancestors, [...inherited.ancestors,
                    { childSessionId, parentSessionId, operationId, nativeCut, preparedRef, applyIntentRef, commitRef, readyRef }]))
                inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
        }
        else {
            const legacy = source.legacyInheritance === undefined ? undefined :
                validateTavernSourceLegacyCopyV1(source.legacyInheritance);
            const originInvalid = legacy
                ? legacy.childSessionId !== p.parentSessionId || !inheritanceSameV1(legacy, binding.legacyCopy)
                : source.sourceRecordSessionId !== p.parentSessionId;
            if (p.ancestors.length || !inheritanceSameV1(original.activePointer, binding.originalPointer)
                || originInvalid)
                inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
        }
        for (const layer of p.editLayers) {
            const parsed = validateFrozenPublishedEditLayerV1(layer);
            for (const event of parsed.events)
                store.readRef(event.ref, budget);
        }
        const local = p.editLayers.at(-1);
        if (!local || local.ownerSessionId !== p.parentSessionId || local.sourceSha256 !== source.sourceSha256
            || !inheritanceSameV1(local.identity, identityOfAcceptedSource(source)))
            inheritanceFailV1('SOURCE_INHERITANCE_JOURNAL_INVALID');
        if (p.editLayers.reduce((sum, layer) => sum + layer.events.length, 0) > TAVERN_SOURCE_INHERITANCE_BOUNDS_V1.events)
            inheritanceFailV1('SOURCE_INHERITANCE_BUDGET');
        store.validatePublications(p.materialPublications);
        const opening = assertPreparedOpening(p, budget);
        if (p.materialPublications.some(pub => pub.nativeSeq >= p.nativeCut.seedLength))
            inheritanceFailV1('SOURCE_INHERITANCE_MATERIAL_INVALID');
        let previous, openingParent;
        const seen = new Set([p.childSessionId]);
        for (const ancestor of p.ancestors) {
            if (seen.has(ancestor.childSessionId) || previous && ancestor.parentSessionId !== previous)
                inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
            seen.add(ancestor.childSessionId);
            previous = ancestor.childSessionId;
            // Earlier ancestors are already closed in this synchronous read. Reuse
            // their exact transactions and budget; no second graph traversal or
            // replay from a descendant's shorter Native prefix is needed.
            const closed = readStaticInLineage(ancestor.childSessionId, true, reading), { prepared: prior } = closed;
            if (prior.childSessionId !== ancestor.childSessionId || prior.parentSessionId !== ancestor.parentSessionId
                || !inheritanceSameV1(closed.inheritance.preparedRef, ancestor.preparedRef)
                || !inheritanceSameV1(closed.inheritance.applyIntentRef, ancestor.applyIntentRef)
                || !inheritanceSameV1(closed.inheritance.commitRef, ancestor.commitRef)
                || !inheritanceSameV1(closed.inheritance.readyRef, ancestor.readyRef)
                || prior.operationId !== ancestor.operationId || !inheritanceSameV1(prior.nativeCut, ancestor.nativeCut)
                || !inheritanceSameV1(prior.originalBinding, p.originalBinding))
                inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
            // A zero-cut branch may own the opening independently of the original
            // import. Resolve that parent while closing the existing lineage once.
            if (prior.childSessionId === opening?.ownerSessionId && prior.nativeCut.seedLength === 0)
                openingParent = prior.parentSessionId;
            if (ancestor === p.ancestors.at(-1) && !inheritanceSameV1(p.editLayers.slice(0, -1), closed.editBaseline.layers))
                inheritanceFailV1('SOURCE_INHERITANCE_JOURNAL_INVALID');
        }
        if (previous && previous !== p.parentSessionId)
            inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
        if (opening && !binding.legacyCopy) {
            const expected = opening.ownerSessionId === binding.sourceRecordSessionId ? binding.originalPointer :
                openingParent && { ...binding.originalPointer, inheritedFrom: openingParent, sourceRecordSessionId: binding.sourceRecordSessionId };
            if (!expected || !inheritanceSameV1(opening.intent.source.pointer, expected))
                inheritanceFailV1('SOURCE_INHERITANCE_OPENING_INVALID');
        }
        if (!p.ancestors.length && p.editLayers.length !== 1)
            inheritanceFailV1('SOURCE_INHERITANCE_JOURNAL_INVALID');
        if (p.parentSource.original.primary.binding === 'proven-absence') {
            if (!inheritanceSameV1(p.originalAbsenceProof, p.parentSource.original.primary.absenceProof))
                inheritanceFailV1('SOURCE_INHERITANCE_ORIGINAL_CHANGED');
        }
        else if (p.originalAbsenceProof !== null)
            inheritanceFailV1('SOURCE_INHERITANCE_ORIGINAL_CHANGED');
    }
    function assertPreparedOpening(p, budget) {
        if (p.authorChatScopeBirthV1 !== undefined)
            store.readRef(p.authorChatScopeBirthV1.recordRef, budget);
        if (p.frozenProgramAbsenceOpeningV1 !== undefined) {
            const frozen = validateFrozenProgramAbsenceOpeningV1(p.frozenProgramAbsenceOpeningV1);
            if (p.frozenNonNumericalOpeningV1 !== undefined || !deps.assertProgramAbsenceOpening)
                inheritanceFailV1('SOURCE_INHERITANCE_OPENING_UNAVAILABLE');
            assertFrozenProgramAbsenceOpeningCutV1(frozen, p.nativeCut);
            if (frozen.kind === 'not-inherited')
                return;
            const record = validateTavernSourceProgramAbsenceOpeningRecordV1(store.readRef(frozen.recordRef, budget));
            if (record.childSessionId !== p.childSessionId || record.parentSessionId !== p.parentSessionId
                || !inheritanceSameV1(record, frozen.record))
                inheritanceFailV1('SOURCE_INHERITANCE_OPENING_INVALID');
            assertProgramAbsenceOriginalBindingV1(record.closure, p.originalBinding);
            // Only this child's archive is read. Original seed/input/intent refs
            // retain provenance; an ancestor's current intent is never cold authority.
            return;
        }
        if (p.frozenNonNumericalOpeningV1 === undefined)
            return;
        const frozen = validateFrozenNonNumericalOpeningV1(p.frozenNonNumericalOpeningV1);
        if (!deps.assertNonNumericalOpening)
            inheritanceFailV1('SOURCE_INHERITANCE_OPENING_UNAVAILABLE');
        if (frozen.kind === 'not-inherited') {
            if (p.nativeCut.seedLength !== 0)
                inheritanceFailV1('SOURCE_INHERITANCE_OPENING_INVALID');
            return;
        }
        const opening = frozen.frozenOpening, scope = validateFrozenPromptScopeRecordV1(store.readRef(opening.scopeFactsRef, budget)), intent = store.readRef(opening.intentRef, budget), source = opening.intent.source, original = p.originalBinding;
        if (p.nativeCut.kind !== 'native-fork' || frozen.openingEventSpan.turnEndSeq >= p.nativeCut.seedLength
            || scope.childSessionId !== p.childSessionId || scope.parentSessionId !== p.parentSessionId
            || !inheritanceSameV1(scope, opening.scopeFactsRecord) || !inheritanceSameV1(scope.scopeFacts, opening.scopeFacts)
            || !inheritanceSameV1(intent, opening.intent) || source.sessionId !== opening.ownerSessionId
            || (source.sourceRecordSessionId ?? source.sessionId) !== original.sourceRecordSessionId
            || source.importId !== original.importId || source.normalizedSha256 !== original.normalizedSha256
            || source.transactionId !== undefined && source.transactionId !== original.transactionId
            || opening.noNumericalInventory.sessionId !== p.parentSessionId
            || opening.noNumericalInventory.inheritedEventCount !== p.nativeCut.parentInheritedEventCount)
            inheritanceFailV1('SOURCE_INHERITANCE_OPENING_INVALID');
        return opening;
    }
    function readPreparedInternal(sid, reading) {
        assertNoRowFactsReentry();
        const { budget } = reading;
        const p = validatePreparedInheritanceV1(store.readKey(tavernSourcePreparedKeyV1(sid), budget));
        if (p.childSessionId !== sid)
            inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
        assertPreparedData(p, reading);
        return p;
    }
    function readPreparedSourceInheritance(sid) { return readPreparedInternal(sid, sourceLineageReadV1(sid)); }
    function capturePreparedSource(sid) {
        // The prepared capsule and its ancestors are immutable inputs. The child's
        // apply/commit/ready and publication marker are observed in the next phase.
        return deps.captureClosedRead(sid, () => {
            const reading = sourceLineageReadV1(sid, true);
            const prepared = readPreparedInternal(sid, reading);
            // Later phase facts project only the prepared subject's admitted rows.
            // InputState retains the remaining read dependencies, including originals.
            const rows = new Map();
            for (const key of [tavernSourcePreparedKeyV1(sid), tavernSourceOrdinaryScopeBirthKeyV1(sid),
                tavernSourceProgramAbsenceOpeningKeyV1(sid), tavernSourceFrozenPromptScopeKeyV1(sid)]) {
                const row = reading.budget.refs.get(key);
                if (row)
                    rows.set(key, row);
            }
            return { prepared, rows, ancestors: reading.closed };
        }, 'prepared').data;
    }
    function assertNativeCut(p, apply) {
        const child = store.native(p.childSessionId), events = child.snapshotEvents(), cut = p.nativeCut;
        if (cut.kind === 'native-fork') {
            if (child.header.parentSession !== p.parentSessionId || child.inheritedEventCount !== cut.seedLength
                || events.length < cut.seedLength || sessionRecordPrefixSha256(events, cut.seedLength) !== cut.prefixSha256)
                inheritanceFailV1('SOURCE_INHERITANCE_NATIVE_CHANGED');
        }
        else {
            if (child.header.parentSession || Number(child.inheritedEventCount) !== 0)
                inheritanceFailV1('SOURCE_INHERITANCE_NATIVE_CHANGED');
            if (apply?.nativeSetup) {
                if (events.length < apply.nativeSetup.eventCount
                    || sessionRecordPrefixSha256(events, apply.nativeSetup.eventCount) !== apply.nativeSetup.prefixSha256)
                    inheritanceFailV1('SOURCE_INHERITANCE_NATIVE_CHANGED');
            }
            else if (events.some(event => !setupOnly.has(event.type)))
                inheritanceFailV1('SOURCE_INHERITANCE_NATIVE_CHANGED');
        }
    }
    function assertAncestorNativeCuts(ancestors) {
        // A retained Source row can survive a Native release/reopen. A writer
        // must compare the actual carriers before changing this child's records.
        for (const ancestor of ancestors)
            assertNativeCut(ancestor.prepared, ancestor.applyIntent);
    }
    function assertChildNative(p, apply, reading = sourceLineageReadV1(p.childSessionId), consume, closed) {
        assertNativeCut(p, apply);
        deps.assertMaterialPublications(p.childSessionId, p.materialPublications);
        if (p.frozenNonNumericalOpeningV1 !== undefined) {
            if (!deps.assertNonNumericalOpening)
                inheritanceFailV1('SOURCE_INHERITANCE_OPENING_UNAVAILABLE');
            deps.assertNonNumericalOpening(p.childSessionId, p.frozenNonNumericalOpeningV1, p.nativeCut);
        }
        if (p.frozenProgramAbsenceOpeningV1 !== undefined || consume) {
            if (p.frozenProgramAbsenceOpeningV1 !== undefined && !deps.assertProgramAbsenceOpening)
                inheritanceFailV1('SOURCE_INHERITANCE_OPENING_UNAVAILABLE');
            const facts = collectOwnedRowFacts(p, apply, reading, closed);
            return withActiveRowFacts(facts, () => {
                const opening = p.frozenProgramAbsenceOpeningV1 === undefined ? undefined :
                    deps.assertProgramAbsenceOpening(p.childSessionId, p.frozenProgramAbsenceOpeningV1, p.nativeCut, facts);
                assertSynchronousResult(opening);
                return consume?.(facts, opening ?? undefined);
            });
        }
    }
    async function prepareSourceInheritance(operation, reservation, captureAuthorScopes = deps.captureAuthorChatScopeForkV1) {
        const { sourceSessionId: parent, childSessionId: child, seedLength } = reservation;
        if (operation.anchor.sourceSessionId !== parent || parent === child || !Number.isSafeInteger(seedLength) || seedLength < 0)
            inheritanceFailV1('SOURCE_INHERITANCE_OPERATION_CHANGED');
        const raw = branch.get(tavernSourcePreparedKeyV1(child));
        if (raw !== undefined) {
            const p = readPreparedSourceInheritance(child);
            assertOperation(p);
            if (p.operationId !== operation.operationId || p.parentSessionId !== parent || p.nativeCut.seedLength !== seedLength
                || p.anchorSha256 !== recordSha256({ ...operation.anchor, expectedSeedLength: seedLength }))
                inheritanceFailV1('SOURCE_INHERITANCE_OPERATION_CHANGED');
            return preparedResult(p, 'replayed');
        }
        await deps.ensureParentBranch(parent);
        return deps.withSourceLock(parent, async () => {
            // A second reservation may have waited for the same parent lock.
            if (branch.get(tavernSourcePreparedKeyV1(child)) !== undefined) {
                const p = readPreparedSourceInheritance(child);
                assertOperation(p);
                if (p.operationId !== operation.operationId || p.parentSessionId !== parent || p.nativeCut.seedLength !== seedLength)
                    inheritanceFailV1('SOURCE_INHERITANCE_OPERATION_CHANGED');
                return preparedResult(p, 'replayed');
            }
            const capture = deps.source.capture(parent);
            if (capture.kind === 'outside-declared-domain' && ['ACTIVE_SOURCE_MISSING', 'LEGACY_SOURCE_OUTSIDE_DOMAIN']
                .includes(capture.code))
                return { kind: 'legacy-unchanged' };
            if (capture.kind !== 'captured-data')
                inheritanceFailV1('SOURCE_INHERITANCE_SOURCE_CHANGED');
            // The synchronous reservation consumes this Source capture under its FIFO.
            const source = capture.source, native = store.native(parent), events = native.snapshotEvents(), inherited = Number(native.inheritedEventCount);
            if (!Number.isSafeInteger(inherited) || inherited < 0 || seedLength > events.length)
                inheritanceFailV1('SOURCE_INHERITANCE_NATIVE_CHANGED');
            const anchor = operation.anchor, freshBranch = !('kind' in anchor) && anchor.previousTurnEndSeq === null && !anchor.nativeForkBeforeFirst;
            const nativeCut = freshBranch
                ? { kind: 'reserved-fresh-branch', seedLength: 0, parentInheritedEventCount: inherited,
                    prefixEncoding: 'record-sha256-native-events-prefix-v1', prefixSha256: recordSha256([]) }
                : { kind: 'native-fork', seedLength, parentInheritedEventCount: inherited,
                    prefixEncoding: 'record-sha256-native-events-prefix-v1', prefixSha256: sessionRecordPrefixSha256(events, seedLength) };
            if (nativeCut.seedLength !== seedLength)
                inheritanceFailV1('SOURCE_INHERITANCE_NATIVE_CHANGED');
            const scopeFork = captureAuthorScopes?.(parent, child, operation.operationId, nativeCut, source), authorChatScopeForkBasesV1 = scopeFork?.bases;
            const authorChatForkBasesV3 = deps.captureAuthorChatForkBasesV3?.(parent, child, operation.operationId, nativeCut, source, authorChatScopeForkBasesV1, operation.carryOpeningChat);
            const authorContextForkV1 = deps.captureAuthorContextFork?.(source);
            if (authorChatForkBasesV3 !== undefined && !deps.applyAuthorChatForkBasesV3)
                inheritanceFailV1('SOURCE_INHERITANCE_SOURCE_CHANGED');
            const frozenNativeCardConversionSeed = deps.captureNativeCardConversionForkSeed?.(parent);
            if (frozenNativeCardConversionSeed !== undefined && !deps.applyNativeCardConversionForkSeed)
                inheritanceFailV1('SOURCE_INHERITANCE_SOURCE_CHANGED');
            let inheritedLayers = capture.sourceLineage?.current.editBaseline.layers;
            if (source.inheritance && !inheritedLayers) {
                const ancestor = readCommittedSourceInheritance(parent);
                if (ancestor.kind !== 'committed-data')
                    inheritanceFailV1('SOURCE_INHERITANCE_MISSING');
                inheritedLayers = ancestor.editBaseline.layers;
            }
            const local = freezePublishedLocalEditLayerV1(source, deps.readPublishedLocalEditJournal(source)), originalBinding = store.original(capture), worldbookOwner = child.includes('__') ? undefined : deps.worldbookBases;
            const books = worldbookOwner ? source.current.rows.flatMap(({ ref, value }) => {
                if (ref.table !== 'worldbook' || !ref.exists)
                    return [];
                for (const key of ['sessionId', 'ownerSessionId', 'branchId'])
                    if (value?.[key] !== undefined)
                        inheritanceFailV1('SOURCE_INHERITANCE_STATIC_OWNER_UNSUPPORTED', `worldbook:${ref.key}/${key}`);
                return [{ ...ref, table: 'worldbook', value }];
            }) : [];
            const parentInventory = worldbookOwner ? [...store.inventory(parent, false), ...books.map(row => ({ ...row, value: null,
                    reference: 'native-tavern-worldbook-base-member-v1' }))] : store.inventory(parent);
            const ancestors = source.inheritance ? [...source.inheritance.ancestors, {
                    childSessionId: source.inheritance.childSessionId, parentSessionId: source.inheritance.parentSessionId,
                    operationId: source.inheritance.operationId, nativeCut: source.inheritance.nativeCut,
                    preparedRef: source.inheritance.preparedRef, applyIntentRef: source.inheritance.applyIntentRef,
                    commitRef: source.inheritance.commitRef, readyRef: source.inheritance.readyRef
                }] : [];
            const worldbookBaseV1 = await worldbookOwner?.freeze(parent, books, new Set(ancestors.map(ancestor => ancestor.parentSessionId)));
            const materialPublications = deps.captureMaterialPublications(parent, seedLength);
            store.validatePublications(materialPublications);
            const frozenPublications = inheritanceDataV1(materialPublications);
            const capturedProgramAbsence = deps.captureProgramAbsenceOpening?.(parent, nativeCut);
            if (capturedProgramAbsence !== undefined && !deps.assertProgramAbsenceOpening)
                inheritanceFailV1('SOURCE_INHERITANCE_OPENING_UNAVAILABLE');
            const capturedOpening = capturedProgramAbsence === undefined ? deps.captureNonNumericalOpening?.(parent, nativeCut) : undefined;
            if (capturedOpening !== undefined && !deps.assertNonNumericalOpening)
                inheritanceFailV1('SOURCE_INHERITANCE_OPENING_UNAVAILABLE');
            const frozenCharacterPrivateV1 = await deps.captureCharacterPrivateFork?.(parent, nativeCut, frozenPublications);
            const frozenOpening = await store.freezeNonNumericalOpening(parent, child, nativeCut, capturedOpening);
            const frozenProgramAbsence = await store.freezeProgramAbsenceOpening(parent, child, nativeCut, capturedProgramAbsence);
            const authorChatScopeBirthV1 = scopeFork === undefined ? undefined :
                await store.freezeOrdinaryScopeBirth(parent, child, operation.operationId, nativeCut, scopeFork.entries);
            const authorScriptButtonsV1 = deps.captureAuthorScriptButtons?.(source);
            const p = sealInheritanceDataV1({ schemaVersion: 1,
                encoding: 'native-tavern-source-inheritance-prepared-v1', origin: 'core-reservation', operationId: operation.operationId,
                operationKey: `fork-op-${operation.operationId}`, anchorSha256: recordSha256({ ...operation.anchor, expectedSeedLength: seedLength }),
                parentSessionId: parent, childSessionId: child, nativeCut, parentSource: worldbookOwner ? projectParentSource(source) : source,
                parentNumericalSource: store.numerical(parent, source.original.activePointer, parentInventory, { captured: capture, references: worldbookOwner !== undefined }), originalBinding,
                originalAbsenceProof: source.original.primary.binding === 'proven-absence' ? source.original.primary.absenceProof : null,
                parentInventory, parentInventorySha256: recordSha256(parentInventory), ...worldbookBaseV1 ? { worldbookBaseV1 } : {},
                childPointer: { ...source.original.activePointer,
                    inheritedFrom: parent, sourceRecordSessionId: source.sourceRecordSessionId }, editLayers: [...(inheritedLayers ?? []), local],
                materialPublications: frozenPublications, ancestors, ...(frozenOpening === undefined ? {} : { frozenNonNumericalOpeningV1: frozenOpening }),
                ...(frozenProgramAbsence === undefined ? {} : { frozenProgramAbsenceOpeningV1: frozenProgramAbsence }),
                ...(authorChatForkBasesV3 === undefined ? {} : { authorChatForkBasesV3 }),
                ...(authorScriptButtonsV1 === undefined ? {} : { authorScriptButtonsV1 }),
                ...(authorContextForkV1 === undefined ? {} : { authorContextForkV1 }),
                ...(authorChatScopeForkBasesV1 === undefined ? {} : { authorChatScopeForkBasesV1 }),
                ...(authorChatScopeBirthV1 === undefined ? {} : { authorChatScopeBirthV1 }),
                ...(frozenNativeCardConversionSeed === undefined ? {} : { frozenNativeCardConversionSeedV1: frozenNativeCardConversionSeed }),
                ...(frozenCharacterPrivateV1 === undefined ? {} : { frozenCharacterPrivateV1 }) }, 'preparedSha256');
            assertPreparedData(p);
            assertOperation(p);
            await store.putPrepared(p);
            return preparedResult(p, 'created');
        });
    }
    function preparedResult(p, disposition) {
        const userKey = `${p.parentSessionId}__user`, userCard = p.parentInventory.find(row => row.table === 'cards' && row.key === userKey)?.value;
        return {
            kind: 'prepared-data', disposition,
            assertCanPublish() {
                assertOperation(p);
                // Use today's account with the user card the child will actually inherit.
                const current = deps.readForkUserValues(userCard), { context: captured } = p.parentNumericalSource.openingContext;
                if (current.name !== captured.user || current.gender !== captured.user_gender)
                    inheritanceFailV1('SOURCE_INHERITANCE_SOURCE_CHANGED');
            },
        };
    }
    function assertApplyData(p, a) {
        if (a.childSessionId !== p.childSessionId || !inheritanceSameV1(a.preparedRef, preparedRef(p))
            || (a.worldbookStorage === worldbookReferenceStorage) !== usesWorldbookReferences(p)
            || a.writes.length !== p.parentInventory.length)
            inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
        for (let index = 0; index < a.writes.length; index++) {
            const write = a.writes[index], parent = p.parentInventory[index], settings = parent.table === 'branch'
                && parent.key === `${p.parentSessionId}__settings`, childKey = `${p.childSessionId}__${parent.key.slice(p.parentSessionId.length + 2)}`;
            const merged = settings && write.prior.exists, expectedSha256 = merged ? recordSha256({ ...parent.value, ...write.prior.value }) : parent.sha256;
            if (parent.value)
                for (const key of ['sessionId', 'ownerSessionId', 'branchId'])
                    if (parent.value[key] !== undefined)
                        inheritanceFailV1('SOURCE_INHERITANCE_STATIC_OWNER_UNSUPPORTED', `${parent.table}:${parent.key}/${key}`);
            if (write.parentKey !== parent.key || write.childKey !== childKey || write.table !== parent.table
                || write.prior.key !== childKey || write.prior.table !== parent.table || write.prior.exists && !settings
                || write.policy !== (settings ? 'parent-settings-then-explicit-child-fields' : 'exact-static-copy')
                || write.next.exists !== (parent.exists || merged) || write.next.sha256 !== expectedSha256 || write.next.reference !== parent.reference)
                inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
        }
        if (a.priorPointer.exists)
            inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
    }
    function assertChildWorldbook(p, installed) {
        if (!deps.worldbookBases)
            inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
        deps.worldbookBases.assertChild(p.childSessionId, p.worldbookBaseV1, installed);
    }
    function inventoryMatches(p, a) {
        const reads = usesWorldbookReferences(p);
        if (reads)
            assertChildWorldbook(p, true);
        const expected = a.writes.filter(write => !reads || write.table !== 'worldbook').map(write => write.next);
        return inheritanceSameV1(store.inventory(p.childSessionId, !reads), expected);
    }
    function baselinesFor(p) {
        const sid = p.childSessionId, pRef = preparedRef(p), edit = sealFrozenSourceEditBaselineV1(sid, pRef, p.editLayers), editRef = inheritanceRefV1(tavernSourceEditBaselineKeyV1(sid), edit), original = p.originalBinding, identity = { schemaVersion: 1, encoding: 'tavern-lore-edit-original-identity-v1',
            sessionId: sid, sourceRecordSessionId: original.sourceRecordSessionId, importId: original.importId,
            rawSha256: original.rawSha256, transactionId: original.transactionId, documentSha256: original.documentSha256,
            bookPointer: '/data/character_book', bookSha256: p.parentSource.original.primary.bookSha256 };
        parseHead(genesis(identity), identity);
        const identitySha256 = recordSha256(identity), slot = validateInheritanceEditSlotV1(sealInheritanceDataV1({ schemaVersion: 1,
            encoding: 'native-tavern-source-edit-baseline-slot-v1', identity, identitySha256, preparedRef: pRef, baselineRef: editRef }, 'slotSha256')), slotRef = inheritanceRefV1(tavernSourceEditSlotKeyV1(identitySha256), slot), material = sealInheritanceDataV1({ schemaVersion: 1, encoding: 'native-tavern-source-material-baseline-v1',
            childSessionId: sid, preparedRef: pRef, nativeCut: p.nativeCut, publications: p.materialPublications }, 'baselineSha256'), materialRef = inheritanceRefV1(tavernSourceMaterialBaselineKeyV1(sid), material);
        return { edit, editRef, slot, slotRef, material, materialRef };
    }
    function readyMetadata(p, a) {
        return { createdAt: a.createdAt, lastTurn: 0, lastSeq: -1, inheritanceState: 'ready',
            inheritedAtSeedLength: p.nativeCut.seedLength, ...(p.nativeCut.kind === 'reserved-fresh-branch'
                ? { freshBranchFrom: p.parentSessionId } : { inheritedFrom: p.parentSessionId }) };
    }
    function collectOwnedRowFacts(p, supplied, reading, closed) {
        const sid = p.childSessionId, pRef = closed?.state.inheritance.preparedRef ?? preparedRef(p), validatedRecords = [], missingRecords = [], observed = new Map();
        const observe = (table, key) => {
            const row = store.readRow(table, key);
            observed.set(`${table}:${key}`, row);
            return row;
        };
        const ownedRow = (key) => {
            if (!closed)
                return store.readRow('branch', key);
            // The closed reader already decoded and joined this exact maintained row.
            // Its budget retains the first observation; projecting it adds no new read.
            const row = (reading.budget.refs.get(key) ?? reading.preparedRows?.get(key));
            return { table: 'branch', key, exists: true, sha256: row.sha256,
                value: row.value };
        };
        const owned = (key, expected, required = false) => {
            const row = ownedRow(key);
            if (!row.exists) {
                if (required)
                    inheritanceFailV1('SOURCE_INHERITANCE_MISSING', key);
                missingRecords.push(row);
                return false;
            }
            if (closed) {
                validatedRecords.push(Object.freeze(row));
                return true;
            }
            const actual = store.readKey(key);
            if (expected === undefined || !inheritanceSameV1(actual, expected))
                inheritanceFailV1('SOURCE_INHERITANCE_INVALID', key);
            validatedRecords.push(inheritanceFreezeV1({ ...row, value: actual }));
            return true;
        };
        owned(pRef.key, p, true);
        if (p.authorChatScopeBirthV1 !== undefined)
            owned(tavernSourceOrdinaryScopeBirthKeyV1(sid), p.authorChatScopeBirthV1.record, true);
        else {
            const row = observe('branch', tavernSourceOrdinaryScopeBirthKeyV1(sid));
            if (!row.exists)
                missingRecords.push(row);
        }
        const frozen = p.frozenProgramAbsenceOpeningV1, legacy = p.frozenNonNumericalOpeningV1, archiveKey = tavernSourceProgramAbsenceOpeningKeyV1(sid), scopeKey = tavernSourceFrozenPromptScopeKeyV1(sid);
        if (frozen?.kind === 'program-absence')
            owned(archiveKey, frozen.record, true);
        else {
            const row = observe('branch', archiveKey);
            if (!row.exists)
                missingRecords.push(row);
        }
        if (legacy && legacy.kind !== 'not-inherited')
            owned(scopeKey, legacy.frozenOpening.scopeFactsRecord, true);
        else {
            const row = observe('branch', scopeKey);
            if (!row.exists)
                missingRecords.push(row);
        }
        const aKey = tavernSourceApplyKeyV1(sid), cKey = tavernSourceCommitKeyV1(sid), rKey = tavernSourceReadyKeyV1(sid), aRow = ownedRow(aKey), cRow = ownedRow(cKey), rRow = ownedRow(rKey), a = closed?.state.applyIntent ?? (aRow.exists ? store.readKey(aKey) : undefined), c = closed?.state.commit ?? (cRow.exists ? store.readKey(cKey) : undefined), r = closed?.state.ready ?? (rRow.exists ? store.readKey(rKey) : undefined);
        if (!closed) {
            if ((supplied && !inheritanceSameV1(a, supplied)) || (!a && (c || r)))
                inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
            if (a)
                assertApplyData(p, a);
        }
        owned(aKey, a);
        const baselines = closed ? { edit: closed.state.edit, editRef: closed.state.commit.editBaselineRef,
            slot: reading.budget.refs.get(closed.state.commit.editBaselineSlotRef.key).value,
            slotRef: closed.state.commit.editBaselineSlotRef, material: closed.state.material,
            materialRef: closed.state.commit.materialBaselineRef } : baselinesFor(p), hasEdit = owned(baselines.editRef.key, a ? baselines.edit : undefined), hasSlot = owned(baselines.slotRef.key, a ? baselines.slot : undefined), hasMaterial = owned(baselines.materialRef.key, a ? baselines.material : undefined);
        if (c && !closed) {
            if (!a || !hasEdit || !hasSlot || !hasMaterial || c.childSessionId !== sid
                || !inheritanceSameV1(c.preparedRef, pRef) || !inheritanceSameV1(c.applyIntentRef, inheritanceRefV1(aKey, a))
                || !inheritanceSameV1(c.editBaselineRef, baselines.editRef) || !inheritanceSameV1(c.editBaselineSlotRef, baselines.slotRef)
                || !inheritanceSameV1(c.materialBaselineRef, baselines.materialRef) || c.childInventorySha256 !== a.childInventorySha256
                || c.childPointerSha256 !== inheritanceDataSha256V1(p.childPointer))
                inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
        }
        owned(cKey, c);
        if (r && !closed) {
            if (!a || !c || r.childSessionId !== sid || !inheritanceSameV1(r.priorMeta, a.priorMeta)
                || !inheritanceSameV1(r.binding, { schemaVersion: 1, preparedRef: pRef,
                    applyIntentRef: inheritanceRefV1(aKey, a), commitRef: inheritanceRefV1(cKey, c) })
                || !inheritanceSameV1(r.metadata, readyMetadata(p, a)))
                inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
        }
        owned(rKey, r);
        const meta = closed?.metaRow ?? observe('branch', `${sid}__meta`);
        if (closed)
            observed.set(`branch:${meta.key}`, meta);
        const pointer = observe('branch', `${sid}__import-active`);
        observe('branch', `${sid}__settings`);
        observe('status', `${sid}__spec`);
        // The ordinary panel is a turn output. A Source reader that actually uses
        // a panel fallback owns that dependency; the inherited static rows do not.
        const migrationRow = observe('branch', tavernSourceMigrationKeyV1(sid));
        if (a && !c) {
            if (!inheritanceSameV1(meta, a.priorMeta) || (!inheritanceSameV1(pointer, a.priorPointer)
                && !inheritanceSameV1(pointer.value, p.childPointer)))
                inheritanceFailV1('SOURCE_INHERITANCE_CHILD_CONFLICT');
            if (usesWorldbookReferences(p))
                assertChildWorldbook(p, false);
            for (const write of a.writes) {
                if (write.next.reference)
                    continue;
                const actual = observe(write.table, write.childKey);
                if (!inheritanceSameV1(actual, write.prior) && !inheritanceSameV1(actual, write.next))
                    inheritanceFailV1('SOURCE_INHERITANCE_CHILD_CONFLICT', write.childKey);
            }
        }
        else if (!a && (meta.exists || pointer.exists))
            inheritanceFailV1('SOURCE_INHERITANCE_CHILD_CONFLICT');
        const ready = !!(a && c && r && meta.exists && meta.value?.inheritanceState === 'ready'
            && inheritanceSameV1(meta.value.sourceInheritance, { ...r.binding, readyRef: inheritanceRefV1(rKey, r) })
            && ['inheritedFrom', 'freshBranchFrom', 'inheritedAtSeedLength'].every(key => meta.value?.[key] === r.metadata[key]));
        const associatedControlRecords = [];
        if (migrationRow.exists) {
            const migration = migrationRow.value;
            if (!r || migration.childSessionId !== sid || !inheritanceSameV1(migration.readyBinding, { ...r.binding, readyRef: inheritanceRefV1(rKey, r) }))
                inheritanceFailV1('SOURCE_INHERITANCE_INVALID', migrationRow.key);
            // This is a historical control DTO joined to the exact closed records.
            // It neither publishes ready nor proves an original Native row writer.
            associatedControlRecords.push(inheritanceFreezeV1({ ...migrationRow, value: migration }));
        }
        const facts = { schemaVersion: 1, encoding: 'native-tavern-source-owned-row-facts-v1',
            subjectSessionId: reading.subjectSessionId, recordSessionId: sid,
            purpose: reading.dependencyOnly || reading.subjectSessionId !== sid ? 'lineage-dependency' : 'subject',
            phase: r ? (ready ? 'closed-ready' : 'closed-unpublished') : a ? 'apply-partial' : 'prepared', preparedRef: pRef,
            validatedRecords, missingRecords, observations: [...observed.values()],
            ...(associatedControlRecords.length ? { associatedControlRecords } : {}) };
        return inheritanceFreezeV1(facts);
    }
    function readStaticInLineage(sid, requireReady, reading, consume, prepared) {
        assertNoRowFactsReentry();
        const cached = reading.closed.get(sid);
        if (cached)
            return cached;
        if (reading.active.has(sid))
            inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
        if (reading.active.size >= TAVERN_SOURCE_INHERITANCE_BOUNDS_V1.ancestors)
            inheritanceFailV1('SOURCE_INHERITANCE_BUDGET');
        reading.active.add(sid);
        try {
            // Storage parses exact maintained addresses; this owner joins their records.
            const { budget } = reading, p = prepared ?? readPreparedInternal(sid, reading), pRef = preparedRef(p), a = store.readKey(tavernSourceApplyKeyV1(sid), budget), aRef = inheritanceRefV1(tavernSourceApplyKeyV1(sid), a), c = store.readKey(tavernSourceCommitKeyV1(sid), budget), cRef = inheritanceRefV1(tavernSourceCommitKeyV1(sid), c), r = store.readKey(tavernSourceReadyKeyV1(sid), budget), rRef = inheritanceRefV1(tavernSourceReadyKeyV1(sid), r);
            assertApplyData(p, a);
            if (c.childSessionId !== sid || r.childSessionId !== sid || !inheritanceSameV1(c.preparedRef, pRef)
                || (c.childNumericalSource.schemaVersion === 3) !== usesWorldbookReferences(p)
                || !inheritanceSameV1(c.applyIntentRef, aRef) || c.childInventorySha256 !== a.childInventorySha256
                || c.childPointerSha256 !== inheritanceDataSha256V1(p.childPointer)
                || !inheritanceSameV1(r.binding, { schemaVersion: 1, preparedRef: pRef, applyIntentRef: aRef, commitRef: cRef })
                || !inheritanceSameV1(r.priorMeta, a.priorMeta))
                inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
            const edit = store.readRef(c.editBaselineRef, budget), slot = validateInheritanceEditSlotV1(store.readRef(c.editBaselineSlotRef, budget)), material = readMaterialBaseline(c.materialBaselineRef, p, budget);
            if (!inheritanceSameV1(edit.preparedRef, pRef) || !inheritanceSameV1(edit.layers, p.editLayers)
                || !inheritanceSameV1(slot.preparedRef, pRef) || !inheritanceSameV1(slot.baselineRef, c.editBaselineRef)
                || c.editBaselineSlotRef.key !== tavernSourceEditSlotKeyV1(slot.identitySha256)
                || !inheritanceSameV1(slot.identity, { schemaVersion: 1, encoding: 'tavern-lore-edit-original-identity-v1',
                    sessionId: sid, sourceRecordSessionId: p.originalBinding.sourceRecordSessionId, importId: p.originalBinding.importId,
                    rawSha256: p.originalBinding.rawSha256, transactionId: p.originalBinding.transactionId,
                    documentSha256: p.originalBinding.documentSha256, bookPointer: '/data/character_book',
                    bookSha256: p.parentSource.original.primary.bookSha256 }))
                inheritanceFailV1('SOURCE_INHERITANCE_JOURNAL_INVALID');
            const binding = { ...r.binding, readyRef: rRef }, metaRow = store.readRow('branch', `${sid}__meta`), meta = metaRow.value;
            if (requireReady && (!inheritanceObjectV1(meta) || meta.inheritanceState !== 'ready'
                || !inheritanceSameV1(meta.sourceInheritance, binding)))
                inheritanceFailV1('SOURCE_INHERITANCE_NOT_READY');
            const expectedMetadata = { createdAt: a.createdAt, lastTurn: 0, lastSeq: -1, inheritanceState: 'ready',
                inheritedAtSeedLength: p.nativeCut.seedLength, ...(p.nativeCut.kind === 'reserved-fresh-branch'
                    ? { freshBranchFrom: p.parentSessionId } : { inheritedFrom: p.parentSessionId }) };
            if (!inheritanceSameV1(r.metadata, expectedMetadata))
                inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
            if (requireReady)
                for (const key of ['inheritedFrom', 'freshBranchFrom', 'inheritedAtSeedLength'])
                    if (meta?.[key] !== r.metadata[key])
                        inheritanceFailV1('SOURCE_INHERITANCE_NOT_READY');
            const inheritanceBody = { schemaVersion: 1,
                encoding: 'native-tavern-source-inheritance-data-v1', authority: 'consumer-data-only', childSessionId: sid,
                parentSessionId: p.parentSessionId, operationId: p.operationId, nativeCut: p.nativeCut, preparedRef: pRef,
                applyIntentRef: aRef, commitRef: cRef, readyRef: rRef, anchorSha256: p.anchorSha256,
                parentSourceSha256: p.parentSource.sourceSha256, parentInventorySha256: p.parentInventorySha256,
                originalBinding: p.originalBinding, childPointerAtCommitSha256: c.childPointerSha256,
                editBaselineRef: c.editBaselineRef, editBaselineSlotRef: c.editBaselineSlotRef,
                materialBaselineRef: c.materialBaselineRef, ancestors: p.ancestors };
            // These fields are already private parsed data. The descriptor validator
            // performs the original bounded copy/freeze; a prior identical copy adds
            // no observation between hashing this body and validating its seal.
            const inheritance = validateTavernSourceInheritanceDescriptorV1({ ...inheritanceBody,
                inheritanceSha256: recordSha256(inheritanceBody) });
            const result = inheritanceFreezeV1({ prepared: p, applyIntent: a, commit: c, ready: r, inheritance,
                editBaseline: edit, materialBaseline: material, edit, material, binding });
            // Cross-record, baseline, slot and requested readiness joins all precede
            // the live callback. The closed cache is populated only after it succeeds.
            assertChildNative(p, a, reading, consume ? (facts, opening) => {
                // The full Source joins and original Program reader precede this DATA
                // projection. Consume their captured data in this same owner frame.
                consumerSource = result;
                try {
                    return consume(facts, result, opening);
                }
                finally {
                    consumerSource = undefined;
                }
            } : undefined, { state: result, metaRow });
            reading.closed.set(sid, result);
            return result;
        }
        finally {
            reading.active.delete(sid);
        }
    }
    function consumeClosedSource(sid, consume, requireReady = true) {
        assertNoRowFactsReentry();
        let fresh = false;
        const read = deps.captureClosedRead(sid, () => {
            // Dependency mode retains the immutable publication and original closure;
            // the current child namespace belongs to the outer observation frame.
            const { prepared, rows, ancestors } = capturePreparedSource(sid), reading = { ...sourceLineageReadV1(sid, true), preparedRows: rows };
            let facts, opening;
            const state = readStaticInLineage(sid, requireReady, reading, (rows, _state, observed) => {
                facts = Object.freeze({ ...rows, purpose: 'subject' });
                opening = observed;
            }, prepared);
            const lineage = Object.freeze(prepared.ancestors.map(ref => ancestors.get(ref.childSessionId)));
            fresh = true;
            return Object.freeze({ state, ancestors: lineage, facts, opening });
        });
        const capture = read.data, { state, facts } = capture, p = state.prepared;
        if (requireReady && facts.phase !== 'closed-ready')
            inheritanceFailV1('SOURCE_INHERITANCE_NOT_READY');
        // A synchronous miss has just checked both in assertChildNative. A retained
        // publication still needs the live cut and opening for this consumer.
        if (!fresh) {
            assertNativeCut(p, state.applyIntent);
            if (p.frozenNonNumericalOpeningV1 !== undefined)
                deps.assertNonNumericalOpening(sid, p.frozenNonNumericalOpeningV1, p.nativeCut);
        }
        return withActiveRowFacts(facts, () => {
            const observed = p.frozenProgramAbsenceOpeningV1 === undefined ? undefined :
                deps.assertProgramAbsenceOpening(sid, p.frozenProgramAbsenceOpeningV1, p.nativeCut, facts, capture.opening);
            assertSynchronousResult(observed);
            consumerSource = state;
            try {
                const result = consume(capture, observed ?? undefined, read);
                // Export projections are synchronous consumers without an outer Native
                // scope. Close their actual inherited cut, not the full live history.
                assertNativeCut(p, state.applyIntent);
                return result;
            }
            finally {
                consumerSource = undefined;
            }
        });
    }
    function readStatic(sid, requireReady = true) {
        return requireReady && deps.captureClosedRead ? consumeClosedSource(sid, capture => capture.state) :
            readStaticInLineage(sid, requireReady, sourceLineageReadV1(sid));
    }
    function readCommittedSourceLineage(sid, consume) {
        if (deps.captureClosedRead)
            return consumeClosedSource(sid, (capture, opening, read) => {
                const { state: current, ancestors, facts } = capture, lineage = { current, ancestors, assertClosedRowsCurrent: () => read.assertCurrent() };
                Object.defineProperty(lineage, 'assertClosedRowsCurrent', { enumerable: false });
                Object.freeze(lineage);
                consume?.(lineage, facts, opening);
                return lineage;
            });
        const reading = sourceLineageReadV1(sid);
        const lineage = (current) => Object.freeze({ current,
            ancestors: Object.freeze(current.prepared.ancestors.map(ref => {
                const transaction = reading.closed.get(ref.childSessionId);
                if (!transaction)
                    inheritanceFailV1('SOURCE_INHERITANCE_MISSING');
                return transaction;
            })) });
        let captured;
        const current = readStaticInLineage(sid, true, reading, consume ? (facts, state, opening) => {
            // The transaction and ancestors are already frozen by this owner.
            // Consume them inside this same closed read, without another lineage.
            captured = lineage(state);
            consume(captured, facts, opening);
        } : undefined);
        return captured ?? lineage(current);
    }
    function readMaterialBaseline(ref, p, budget) {
        // The parsed commit binds this reference to the child's maintained address.
        const raw = store.readRef(ref, budget);
        if (raw.childSessionId !== p.childSessionId
            || !inheritanceSameV1(raw.preparedRef, preparedRef(p)) || !inheritanceSameV1(raw.nativeCut, p.nativeCut)
            || !inheritanceSameV1(raw.publications, p.materialPublications))
            inheritanceFailV1('SOURCE_INHERITANCE_MATERIAL_INVALID');
        return raw;
    }
    async function writeReadyRecord(p, a, c) {
        const sid = p.childSessionId, pRef = preparedRef(p);
        const r = validateReadyInheritanceV1(sealInheritanceDataV1({ schemaVersion: 1,
            encoding: 'native-tavern-source-inheritance-ready-v1', childSessionId: sid, binding: { schemaVersion: 1,
                preparedRef: pRef, applyIntentRef: c.applyIntentRef, commitRef: inheritanceRefV1(tavernSourceCommitKeyV1(sid), c) },
            priorMeta: a.priorMeta, metadata: { createdAt: a.createdAt, lastTurn: 0, lastSeq: -1, inheritanceState: 'ready',
                inheritedAtSeedLength: p.nativeCut.seedLength, ...(p.nativeCut.kind === 'reserved-fresh-branch'
                    ? { freshBranchFrom: p.parentSessionId } : { inheritedFrom: p.parentSessionId }) } }, 'readySha256'));
        await store.putExact('branch', tavernSourceReadyKeyV1(sid), r);
    }
    async function applyPreparedSourceInheritance(sid) {
        if (branch.get(tavernSourcePreparedKeyV1(sid)) === undefined) {
            const legacy = readLegacyCopy(sid);
            if (legacy)
                return legacy;
            const pointer = branch.get(`${sid}__import-active`), native = store.native(sid), parent = native.header.parentSession;
            if (parent) {
                if (structuredPointer(String(parent)))
                    inheritanceFailV1('SOURCE_INHERITANCE_MISSING');
            }
            if (structuredPointer(sid) && inheritanceObjectV1(pointer)
                && (pointer.inheritedFrom || pointer.sourceRecordSessionId && pointer.sourceRecordSessionId !== sid))
                inheritanceFailV1('SOURCE_INHERITANCE_REQUIRES_NEW_SOURCE_ACTIVATION');
            return null;
        }
        return deps.withSourceLock(sid, async () => {
            const meta = branch.get(`${sid}__meta`), requireReady = inheritanceObjectV1(meta) && meta.inheritanceState === 'ready';
            // A completed transaction owns its prepared/commit/baseline joins and
            // Native cut in one read. Replaying its writer would repeat those joins.
            if (branch.get(tavernSourceCommitKeyV1(sid)) !== undefined && branch.get(tavernSourceReadyKeyV1(sid)) !== undefined)
                return readSourceForPublication(sid, requireReady).binding;
            const captured = deps.captureClosedRead ? capturePreparedSource(sid) : undefined, p = captured?.prepared ?? readPreparedSourceInheritance(sid), pRef = preparedRef(p);
            if (captured)
                assertAncestorNativeCuts(captured.ancestors.values());
            if (branch.get(tavernSourceCommitKeyV1(sid)) !== undefined) {
                const a = validateApplyInheritanceV1(branch.get(tavernSourceApplyKeyV1(sid))), c = validateCommitInheritanceV1(branch.get(tavernSourceCommitKeyV1(sid)));
                assertApplyData(p, a);
                if (!inheritanceSameV1(c.preparedRef, pRef) || !inheritanceSameV1(c.applyIntentRef, inheritanceRefV1(tavernSourceApplyKeyV1(sid), a)))
                    inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
                // Existing commit/baseline rows are joined by the phase collector
                // before the callback or a recovered ready record can be written.
                assertChildNative(p, a);
                await writeReadyRecord(p, a, c);
                return readSourceForPublication(sid, requireReady).binding;
            }
            assertOperation(p);
            let a;
            if (branch.get(tavernSourceApplyKeyV1(sid)) !== undefined)
                a = validateApplyInheritanceV1(branch.get(tavernSourceApplyKeyV1(sid)));
            else {
                assertChildNative(p);
                const priorMeta = store.readRow('branch', `${sid}__meta`), priorPointer = store.readRow('branch', `${sid}__import-active`);
                if (priorMeta.exists || priorPointer.exists)
                    inheritanceFailV1('SOURCE_INHERITANCE_CHILD_CONFLICT');
                const references = usesWorldbookReferences(p);
                if (references)
                    assertChildWorldbook(p, false);
                const writes = store.writesFor(p.parentSessionId, sid, p.parentInventory, references), events = store.native(sid).snapshotEvents();
                a = validateApplyInheritanceV1(sealInheritanceDataV1({ schemaVersion: 1,
                    encoding: 'native-tavern-source-inheritance-apply-intent-v1', childSessionId: sid, preparedRef: pRef, createdAt: Date.now(),
                    nativeSetup: p.nativeCut.kind === 'reserved-fresh-branch'
                        ? { eventCount: events.length, prefixSha256: sessionRecordPrefixSha256(events, events.length) } : null,
                    priorMeta, priorPointer, writes, ...references ? { worldbookStorage: worldbookReferenceStorage } : {},
                    childInventorySha256: recordSha256(writes.map(write => write.next)) }, 'applyIntentSha256'));
                await store.putExact('branch', tavernSourceApplyKeyV1(sid), a);
            }
            assertApplyData(p, a);
            assertChildNative(p, a);
            if (p.worldbookBaseV1) {
                if (!deps.worldbookBases)
                    inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
                await deps.worldbookBases.install(sid, p.worldbookBaseV1);
            }
            for (const write of a.writes) {
                if (p.worldbookBaseV1 && write.table === 'worldbook')
                    continue;
                const actual = store.readRow(write.table, write.childKey);
                if (!inheritanceSameV1(actual, write.prior) && !inheritanceSameV1(actual, write.next))
                    inheritanceFailV1('SOURCE_INHERITANCE_CHILD_CONFLICT', write.childKey);
                if (write.next.exists)
                    await store.putExact(write.table, write.childKey, write.next.value, write.prior.exists ? write.prior.value : undefined);
            }
            await store.putExact('branch', `${sid}__import-active`, p.childPointer);
            const { edit, editRef, slot, slotRef, material, materialRef } = baselinesFor(p);
            await store.putExact('branch', editRef.key, edit);
            await store.putExact('branch', slotRef.key, slot);
            await store.putExact('branch', materialRef.key, material);
            if (!inventoryMatches(p, a))
                inheritanceFailV1('SOURCE_INHERITANCE_CHILD_CONFLICT');
            if (p.authorChatForkBasesV3 !== undefined || p.authorContextForkV1 !== undefined || p.frozenNativeCardConversionSeedV1 !== undefined
                || p.frozenCharacterPrivateV1 !== undefined) {
                const sourceCurrent = () => {
                    try {
                        assertOperation(p);
                        assertChildNative(p, a);
                        return true;
                    }
                    catch {
                        return false;
                    }
                };
                if (p.authorChatForkBasesV3 !== undefined) {
                    if (!deps.applyAuthorChatForkBasesV3)
                        inheritanceFailV1('SOURCE_INHERITANCE_SOURCE_CHANGED');
                    await deps.applyAuthorChatForkBasesV3(p.authorChatForkBasesV3, pRef, p, sourceCurrent);
                }
                if (p.authorContextForkV1 !== undefined) {
                    if (!deps.applyAuthorContextFork)
                        inheritanceFailV1('SOURCE_INHERITANCE_SOURCE_CHANGED');
                    await deps.applyAuthorContextFork(p.authorContextForkV1, p, sourceCurrent);
                }
                if (p.frozenNativeCardConversionSeedV1 !== undefined) {
                    if (!deps.applyNativeCardConversionForkSeed)
                        inheritanceFailV1('SOURCE_INHERITANCE_SOURCE_CHANGED');
                    await deps.applyNativeCardConversionForkSeed(sid, p.frozenNativeCardConversionSeedV1);
                }
                if (p.frozenCharacterPrivateV1 !== undefined) {
                    if (!deps.applyCharacterPrivateFork)
                        inheritanceFailV1('SOURCE_INHERITANCE_SOURCE_CHANGED');
                    await deps.applyCharacterPrivateFork(sid, p.operationId, p.frozenCharacterPrivateV1);
                }
                assertChildNative(p, a);
            }
            const references = usesWorldbookReferences(p);
            const c = validateCommitInheritanceV1(sealInheritanceDataV1({ schemaVersion: 1,
                encoding: 'native-tavern-source-inheritance-commit-v1', childSessionId: sid, preparedRef: pRef,
                applyIntentRef: inheritanceRefV1(tavernSourceApplyKeyV1(sid), a), editBaselineRef: editRef, editBaselineSlotRef: slotRef,
                materialBaselineRef: materialRef, childInventorySha256: a.childInventorySha256,
                childPointerSha256: inheritanceDataSha256V1(p.childPointer), childNumericalSource: store.numerical(sid, p.childPointer, a.writes.map(write => write.next), references ? { references, inheritedImport: p.parentNumericalSource.importIdentity } : undefined) }, 'commitSha256'));
            await store.putExact('branch', tavernSourceCommitKeyV1(sid), c);
            await writeReadyRecord(p, a, c);
            return readSourceForPublication(sid, false).binding;
        });
    }
    function readSourceForPublication(sid, requireReady) {
        // apply and publish own the same closed transaction. Publishing meta
        // invalidates its observed readiness, while the prepared inputs survive.
        return deps.captureClosedRead ? consumeClosedSource(sid, capture => {
            if (!requireReady)
                assertAncestorNativeCuts(capture.ancestors);
            return capture.state;
        }, requireReady) : readStatic(sid, requireReady);
    }
    async function publishSourceInheritanceReady(sid, metadata) {
        await deps.withSourceLock(sid, async () => {
            const state = readSourceForPublication(sid, false), { prepared: p, applyIntent: a, ready: r, binding } = state, meta = store.readRow('branch', `${sid}__meta`);
            if (meta.value?.inheritanceState === 'ready' && inheritanceSameV1(meta.value.sourceInheritance, binding))
                return;
            assertOperation(p);
            if (!inventoryMatches(p, a)
                || !inheritanceSameV1(branch.get(`${sid}__import-active`), p.childPointer)
                || !inheritanceSameV1(meta, a.priorMeta))
                inheritanceFailV1('SOURCE_INHERITANCE_CHILD_CONFLICT');
            for (const key of ['inheritedFrom', 'freshBranchFrom', 'inheritedAtSeedLength'])
                if (metadata[key] !== undefined && metadata[key] !== r.metadata[key])
                    inheritanceFailV1('SOURCE_INHERITANCE_CHILD_CONFLICT');
            await store.putExact('branch', `${sid}__meta`, { ...inheritanceDataV1(metadata), ...r.metadata, sourceInheritance: binding }, a.priorMeta.exists ? a.priorMeta.value : undefined);
            readStatic(sid, true);
        });
    }
    function readCommittedSourceInheritance(sid) {
        if (consumerSource?.prepared.childSessionId === sid)
            return {
                kind: 'committed-data', data: consumerSource.inheritance,
                originalAbsenceProof: consumerSource.prepared.originalAbsenceProof,
                editBaseline: consumerSource.edit, materialBaseline: consumerSource.material
            };
        try {
            if (branch.get(tavernSourcePreparedKeyV1(sid)) === undefined) {
                const legacy = readLegacyCopy(sid);
                if (legacy)
                    return { kind: 'legacy-copy-data', data: legacy };
                return { kind: 'refused', code: 'SOURCE_INHERITANCE_REQUIRES_NEW_SOURCE_ACTIVATION',
                    missingEvidence: ['completed legacy copy or immutable reservation Source transaction'] };
            }
            const sourceLineage = readCommittedSourceLineage(sid), s = sourceLineage.current;
            return { kind: 'committed-data', data: s.inheritance, originalAbsenceProof: s.prepared.originalAbsenceProof,
                editBaseline: s.editBaseline, materialBaseline: s.materialBaseline, sourceLineage };
        }
        catch (error) {
            const failure = error instanceof TavernSourceInheritanceFailureV1 ? error :
                new TavernSourceInheritanceFailureV1('SOURCE_INHERITANCE_INVALID');
            return { kind: 'refused', code: failure.code, missingEvidence: failure.missingEvidence };
        }
    }
    function readInheritedScriptButtons(inheritance) {
        const { childSessionId: sid, preparedRef: ref } = inheritance;
        // A live Source consumer already owns its exact reservation. Outside that
        // frame reuse the same closed row, never the parent's later button edits.
        const prepared = consumerSource?.prepared.childSessionId === sid ? consumerSource.prepared
            : deps.captureClosedRead ? capturePreparedSource(sid).prepared : readPreparedSourceInheritance(sid);
        if (inheritanceDataSha256V1(prepared) !== ref.sha256)
            inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
        return prepared.authorScriptButtonsV1;
    }
    function readCommittedParentSessionId(sid) {
        if (consumerSource?.prepared.childSessionId === sid)
            return consumerSource.prepared.parentSessionId;
        const meta = branch.get(`${sid}__meta`);
        if (!inheritanceObjectV1(meta) || meta.inheritanceState !== 'ready'
            || !inheritanceObjectV1(meta.sourceInheritance))
            return;
        const key = tavernSourceReadyKeyV1(sid), budget = sourceReadBudgetV1(), ready = store.readKey(key, budget), readyRef = { key, sha256: budget.refs.get(key).sha256 };
        if (ready.childSessionId !== sid
            || !inheritanceSameV1(meta.sourceInheritance, { ...ready.binding, readyRef }))
            inheritanceFailV1('SOURCE_INHERITANCE_NOT_READY');
        // Publication already bound this parent to the closed transaction. Settings
        // use that historical relationship without reopening its execution scope.
        const parent = ready.metadata.inheritedFrom ?? ready.metadata.freshBranchFrom;
        if (typeof parent !== 'string' || meta.inheritedFrom !== ready.metadata.inheritedFrom
            || meta.freshBranchFrom !== ready.metadata.freshBranchFrom)
            inheritanceFailV1('SOURCE_INHERITANCE_NOT_READY');
        return parent;
    }
    function inspectLegacyActual(sid) {
        const facts = { meta: store.readRow('branch', `${sid}__meta`), pointer: store.readRow('branch', `${sid}__import-active`),
            inventory: store.inventory(sid), records: ['prepared', 'apply', 'commit', 'ready', 'edit-baseline', 'material-baseline']
                .map(kind => ({ key: `${sid}__tavern-source-${kind}-v1`, value: branch.get(`${sid}__tavern-source-${kind}-v1`) ?? null })) };
        const evidenceSha256 = recordSha256(facts);
        try {
            const state = readStatic(sid, false);
            if (!(usesWorldbookReferences(state.prepared) ? inventoryMatches(state.prepared, state.applyIntent)
                : inheritanceSameV1(facts.inventory, state.applyIntent.writes.map(write => write.next)))
                || !inheritanceSameV1(facts.pointer.value, state.prepared.childPointer) || !facts.meta.exists)
                return { kind: 'conflict', evidenceSha256, missingEvidence: ['child rows/pointer conflict with frozen commit'] };
            for (const key of ['inheritedFrom', 'freshBranchFrom', 'inheritedAtSeedLength'])
                if (facts.meta.value?.[key] !== state.ready.metadata[key])
                    return { kind: 'conflict', evidenceSha256, missingEvidence: ['Native cut and legacy meta provenance conflict'] };
            if (facts.meta.value?.sourceInheritance !== undefined && !inheritanceSameV1(facts.meta.value.sourceInheritance, state.binding))
                return { kind: 'conflict', evidenceSha256, missingEvidence: ['existing Source binding conflict'] };
            return { kind: 'provable', evidenceSha256, missingEvidence: [] };
        }
        catch (error) {
            return { kind: 'requires-new-source-activation', evidenceSha256,
                missingEvidence: error instanceof TavernSourceInheritanceFailureV1
                    ? [error.code, ...error.missingEvidence] : ['complete frozen Source, journal and material terminal evidence'] };
        }
    }
    function inspectLegacySourceInheritance(sid) {
        try {
            return inspectLegacyActual(sid);
        }
        catch (error) {
            const code = error instanceof TavernSourceInheritanceFailureV1 ? error.code : 'SOURCE_INHERITANCE_INVALID';
            return { kind: 'requires-new-source-activation',
                evidenceSha256: recordSha256({ schemaVersion: 1, childSessionId: sid, readFailure: code }),
                missingEvidence: [code, 'complete readable child inventory and original Source evidence'] };
        }
    }
    async function migrateProvenLegacyInheritance(sid, expectedEvidenceSha256) {
        return deps.withSourceLock(sid, async () => {
            const existing = branch.get(tavernSourceMigrationKeyV1(sid));
            if (existing !== undefined) {
                const checked = validateTavernSourceLegacyMigrationRecordV1(existing);
                if (checked.childSessionId !== sid)
                    inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
                if (checked.evidenceSha256 === expectedEvidenceSha256) {
                    const state = readStatic(sid, false), meta = store.readRow('branch', `${sid}__meta`);
                    if (!inheritanceSameV1(checked.readyBinding, state.binding))
                        inheritanceFailV1('SOURCE_INHERITANCE_INVALID');
                    if (meta.value?.inheritanceState !== 'ready' || !inheritanceSameV1(meta.value.sourceInheritance, state.binding)) {
                        if (!inheritanceSameV1(meta, checked.priorMeta)
                            || !inventoryMatches(state.prepared, state.applyIntent)
                            || !inheritanceSameV1(branch.get(`${sid}__import-active`), state.prepared.childPointer))
                            return { kind: 'conflict', evidenceSha256: inspectLegacySourceInheritance(sid).evidenceSha256,
                                missingEvidence: ['partial migration child preimage changed'] };
                        await store.putExact('branch', `${sid}__meta`, { ...checked.priorMeta.value,
                            inheritanceState: 'ready', sourceInheritance: state.binding }, checked.priorMeta.value);
                    }
                    readStatic(sid, true);
                    return { kind: 'migrated-data', readyBinding: state.binding };
                }
                return { kind: 'conflict', evidenceSha256: inspectLegacySourceInheritance(sid).evidenceSha256,
                    missingEvidence: ['existing immutable migration is bound to another inspection preimage'] };
            }
            const inspection = inspectLegacySourceInheritance(sid);
            if (inspection.evidenceSha256 !== expectedEvidenceSha256)
                return { kind: 'conflict', evidenceSha256: inspection.evidenceSha256, missingEvidence: ['migration preimage changed'] };
            if (inspection.kind !== 'provable')
                return inspection;
            const state = readStatic(sid, false), prior = store.readRow('branch', `${sid}__meta`);
            // This explicit migration appends provenance and patches only metadata.
            // It never invents a zero journal or recopies the parent's current rows.
            const migration = sealInheritanceDataV1({ schemaVersion: 1, encoding: 'native-tavern-source-legacy-migration-v1',
                childSessionId: sid, evidenceSha256: inspection.evidenceSha256, priorMeta: prior,
                readyBinding: state.binding }, 'migrationSha256');
            await store.putExact('branch', tavernSourceMigrationKeyV1(sid), migration);
            await store.putExact('branch', `${sid}__meta`, { ...prior.value, inheritanceState: 'ready', sourceInheritance: state.binding }, prior.value);
            readStatic(sid, true);
            return { kind: 'migrated-data', readyBinding: state.binding };
        });
    }
    function withOwnedRowFacts(sid, consume) {
        if (deps.captureClosedRead)
            return consumeClosedSource(sid, (capture, opening) => consume(capture.facts, capture.state, opening));
        assertNoRowFactsReentry();
        let result;
        readStaticInLineage(sid, true, sourceLineageReadV1(sid), (facts, state, opening) => result = consume(facts, state, opening));
        return result;
    }
    return { prepareSourceInheritance, readPreparedSourceInheritance, assertOwnedRowFactsCurrent, withOwnedRowFacts,
        readPreparedFrozenSourceRef: sid => frozenInheritanceRefV1(readPreparedSourceInheritance(sid)),
        readCommittedStaticSourceInheritance: sid => readStatic(sid, true),
        readCommittedSourceLineage, readCommittedParentSessionId, readInheritedScriptButtons,
        readFrozenParent: (ref, subjectSessionId) => {
            assertNoRowFactsReentry();
            const budget = sourceReadBudgetV1(), p = validatePreparedInheritanceV1(store.readRef(ref, budget)), reading = { ...sourceLineageReadV1(subjectSessionId ?? p.childSessionId, true), budget };
            assertPreparedData(p, reading);
            assertChildNative(p, undefined, reading);
            return p.parentNumericalSource;
        }, applyPreparedSourceInheritance, publishSourceInheritanceReady,
        readCommittedSourceInheritance, assertSourceInheritanceReady: sid => {
            const pointer = branch.get(`${sid}__import-active`);
            if (inheritanceObjectV1(pointer) && !pointer.inheritedFrom && (pointer.sourceRecordSessionId ?? sid) === sid)
                return;
            if (branch.get(tavernSourcePreparedKeyV1(sid)) === undefined) {
                if (readLegacyCopy(sid) || !structuredPointer(sid))
                    return;
            }
            readStatic(sid, true);
        }, inspectLegacySourceInheritance, migrateProvenLegacyInheritance };
}
