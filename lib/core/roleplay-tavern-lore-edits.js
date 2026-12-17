// Generated from runtime/alpha3/src/core/roleplay-tavern-lore-edits.ts; edit the TypeScript source.
/** Actual branch writer. The supplied import lock serializes cooperating Core
 * writers; get/put/entries do not pretend to provide a database transaction. */
import { recordSha256 } from './roleplay-data.js';
import { restoreTavernLoreSourceCounterWitnessV1 } from './roleplay-tavern-lore-source.js';
import { TAVERN_LORE_EDITS_BOUNDS_V1, LoreEditFailureV1, fail, freeze, same, sessionId, requestData, strictData, identityOf, eventKey, rowRef, headRef, eventFrom, nextHead, receiptOf, validateFields, mutationRequestData, authorMetadataRequestData, operationIdData, materializeTavernEffectiveBookV1 } from './roleplay-tavern-lore-edits-data.js';
import { readJournal, readJournalData, publishedData, publishedJournalData, plannedPublication, journalReferencesShaV1, readMutationOperationV1, readFrozenPublishedCutV1, publishedAuthorBookDataV1, publishedAuthorMetadataDataV1 } from './roleplay-tavern-lore-edits-journal.js';
import { createAuthorMetadataOverlayV1, isAuthorMetadataRequestV1 } from './roleplay-tavern-source-author-metadata.js';
import { produceRoleplayTavernCurrentLegacyOverlayV1 } from './roleplay-tavern-current-overlay.js';
export { TAVERN_LORE_EDITS_BOUNDS_V1 } from './roleplay-tavern-lore-edits-data.js';
/** Numerical Source already admitted this immutable import and its historical
 * own-session rows. Rebuild the same legacy projection and published cut;
 * neither a live Source capture nor an ancestor's current head is consulted. */
export function readFrozenMvuEffectiveBookV1(branch, input, cut) {
    const { sessionId, pointer, record, decoded, rows, worldbook } = input, owner = pointer.sourceRecordSessionId ?? sessionId;
    const book = decoded.data.character_book;
    const bookSha256 = recordSha256(book ?? null), documentSha256 = recordSha256(decoded.document);
    if (documentSha256 !== cut.originalDocumentSha256)
        fail('SOURCE_IDENTITY_INVALID');
    const normalizer = record.schemaVersion === 6 ? 'nexttavern-fields-v1' : record.schemaVersion === 5 ? 'tavern-fields-v2' : 'tavern-fields-v1';
    const importRecordRef = { table: 'branch', key: `${owner}__import-${record.importId}`, exists: true, sha256: input.importRecordSha256 };
    const activePointerRef = { table: 'branch', key: `${sessionId}__import-active`, exists: true, sha256: recordSha256(pointer) };
    const primary = { value: book ?? null, entries: Object.entries(book?.entries ?? {}).map(([entryKey, value]) => ({ entryKey,
            value: value, ref: { entryPointer: '/data/character_book/entries/' + entryKey.replace(/~/g, '~0').replace(/\//g, '~1'),
                entrySha256: recordSha256(value) } })) };
    const source = { sessionId, original: { primary } };
    const identity = { schemaVersion: 1, encoding: 'tavern-lore-edit-original-identity-v1', sessionId,
        sourceRecordSessionId: owner, importId: record.importId, rawSha256: record.rawSha256, transactionId: pointer.transactionId,
        documentSha256, bookPointer: '/data/character_book', bookSha256 };
    const byKey = new Map(rows.map(row => [`${row.ref.table}:${row.ref.key}`, row]));
    const currentWorldbook = Object.keys(worldbook).sort().map(id => {
        const row = byKey.get(`worldbook:${sessionId}__${id}`);
        return { ref: { ...row.ref, table: 'worldbook' }, value: row.value };
    }), rules = byKey.get(`rules:${sessionId}__spec`);
    const legacy = produceRoleplayTavernCurrentLegacyOverlayV1({ sessionId, sourceRecordSessionId: owner, normalizer,
        rawDecoded: decoded, activeImport: record, importRecordRef, activePointer: pointer, activePointerRef,
        currentRules: { ref: { ...rules.ref, table: 'rules' }, value: rules.value }, currentWorldbook,
        currentWorldbookMembershipSha256: recordSha256(Object.fromEntries(currentWorldbook.map(row => [row.ref.key, row.ref.sha256]))) });
    const journal = readFrozenPublishedCutV1(branch, identity, cut), published = publishedAuthorBookDataV1(source, journal, legacy.overlay);
    return materializeTavernEffectiveBookV1(source, published, legacy.overlay);
}
function refusal(error, recovery) {
    const diagnostic = error instanceof LoreEditFailureV1 ? error.diagnostic : { code: 'STORAGE_READ_FAILED' };
    return freeze({ schemaVersion: 1, kind: 'refused', authority: 'none',
        diagnostics: [{ ...diagnostic, ...(recovery ? { recovery } : {}) }] });
}
function pendingFailure(event) {
    throw new LoreEditFailureV1({ code: 'PENDING_INTENT', pending: { operationId: event.request.operationId,
            payloadSha256: event.payloadSha256, eventRef: rowRef(eventKey(event.identitySha256, event.request.operationId), event) } });
}
function pendingRecovery(event) {
    return { phase: 'head-publication', identitySha256: event.identitySha256, operationId: event.request.operationId,
        payloadSha256: event.payloadSha256, eventRef: rowRef(eventKey(event.identitySha256, event.request.operationId), event),
        baseHeadRef: headRef(event.baseHead, event.baseHeadRowSha256 !== 'missing'),
        nextHeadRef: headRef(nextHead(event), true) };
}
export function createRoleplayTavernLoreEditsV1(deps) {
    function currentLegacyData(input, options = {}) {
        try {
            return produceRoleplayTavernCurrentLegacyOverlayV1(input, options);
        }
        catch (error) {
            fail('FIELDS_INVALID', error instanceof Error && /^[A-Z][A-Z0-9_]{0,95}$/.test(error.message)
                ? error.message : 'current-legacy-overlay-unavailable');
        }
    }
    function captureSourceData(sid) {
        sessionId(sid);
        try {
            const result = deps.source.capture(sid);
            if (result.kind !== 'captured-data')
                fail('SOURCE_UNAVAILABLE', result.kind);
            const source = result.source;
            if (source.sessionId !== sid)
                fail('SOURCE_IDENTITY_INVALID');
            identityOf(source, deps.source);
            if (!deps.source.current(source))
                fail('SOURCE_CHANGED');
            return result;
        }
        catch (error) {
            if (error instanceof LoreEditFailureV1)
                throw error;
            fail('SOURCE_UNAVAILABLE');
        }
    }
    function captureSource(sid) {
        const authorSource = captureSourceData(sid);
        return { source: freeze(authorSource.source), authorSource,
            editorBaseOverlay: currentLegacyData(authorSource.contributionInput).overlay };
    }
    function observeAuthorMetadataData(captured, operationId) {
        try {
            const journal = readJournalData(deps, captured.source);
            if (journal.pending)
                pendingFailure(journal.pending);
            const event = operationId === undefined ? undefined : journal.events.get(eventKey(journal.identitySha256, operationId));
            if (event && event.schemaVersion !== 4)
                fail('OPERATION_PAYLOAD_CONFLICT');
            return { schemaVersion: 1, kind: 'captured-data', data: publishedAuthorMetadataDataV1(captured, journal),
                ...event ? { operation: receiptOf(event) } : {} };
        }
        catch (error) {
            return refusal(error);
        }
    }
    function observe(sid) {
        try {
            const { source, editorBaseOverlay } = captureSource(sid), journal = readJournal(deps, source);
            if (journal.pending)
                pendingFailure(journal.pending);
            const packet = publishedData(source, journal, editorBaseOverlay);
            // Compilation/clone is synchronous, but trusted readers can still report
            // changed records. Re-read the full namespace and Source before delivery.
            const actual = readJournal(deps, source);
            if (actual.refsSha256 !== journal.refsSha256 || !same(actual.headRef, journal.headRef))
                fail('HEAD_CHANGED');
            return Object.freeze({ schemaVersion: 1, kind: 'captured-data', ...packet });
        }
        catch (error) {
            return refusal(error);
        }
    }
    /** The actual input Owner already captured Source under the shared lock.
     * Parse its editor namespace once; no second Source capture or live callback
     * is created for this synchronous DATA supplier. */
    function observeSourceData(captured) {
        return observeSourceDataWithLegacyData(captured).observed;
    }
    /** Same current Source/journal contract as the full editor. Pagination only
     * limits derived entry construction; it never substitutes a partial Source
     * identity or grants a stale page permission to write. */
    function observeSourcePage(captured, selection) {
        try {
            if (selection.kind === 'page' && (!Number.isSafeInteger(selection.cursor) || selection.cursor < 0
                || !Number.isSafeInteger(selection.limit) || selection.limit < 1 || selection.limit > 24))
                fail('REQUEST_INVALID');
            const { source, legacy, journal } = sourceJournal(captured, {});
            const packet = publishedData(source, journal, legacy.overlay, selection);
            return Object.freeze({ schemaVersion: 1, kind: 'captured-data', data: packet.data, editor: packet.editor, page: packet.page });
        }
        catch (error) {
            return refusal(error);
        }
    }
    function sourceJournal(captured, options) {
        if (!captured || captured.schemaVersion !== 1 || captured.kind !== 'captured-data')
            fail('SOURCE_UNAVAILABLE');
        const source = captured.source;
        const legacy = currentLegacyData(captured.contributionInput, options), journal = readJournalData(deps, source);
        if (journal.pending)
            pendingFailure(journal.pending);
        return { source, legacy, journal };
    }
    /** Import activation transfers this one published membership cut to the
     * catalog. Current reads subsequently use its registered content owner. */
    function captureAdoptionSeed(captured) {
        const { source, legacy, journal } = sourceJournal(captured, {});
        if (source.original.primary.value === null)
            return null;
        // Adoption transfers the complete current book even before its first edit.
        const published = publishedAuthorBookDataV1(source, journal, legacy.overlay, true), membership = published.currentNativeMembership;
        if (!membership)
            fail('FIELDS_INVALID');
        const { entries: _entries, ...bookData } = source.original.primary.value, name = typeof bookData.name === 'string' && bookData.name.length ? bookData.name
            : String(captured.contributionInput.rawDecoded.data.name || 'Worldbook');
        return { name, seed: { kind: 'membership', membership, bookData: bookData },
            ...journal.headRef.exists ? { effectiveCutRef: { key: journal.headRef.key, sha256: journal.headRef.sha256 } }
                : journal.inherited ? { effectiveCutRef: journal.inherited.baselineRef } : {} };
    }
    /** Raw author JSON needs published fields and their provenance, without
     * building a semantic editor view or acquiring another Source reader. */
    function observeJournalDataWithLegacyData(captured, options = {}) {
        try {
            const { source, legacy, journal } = sourceJournal(captured, options), data = publishedJournalData(source, journal, legacy.overlay);
            return { observed: freeze({ schemaVersion: 1, kind: 'captured-data', data }), legacy };
        }
        catch (error) {
            return { observed: refusal(error), legacy: null };
        }
    }
    /** The synchronous input Owner captures Source and its journal once. Even
     * an absent head is observed above, so the first later patch invalidates it. */
    function captureAuthorData(captured) {
        const { source, legacy, journal } = sourceJournal(captured, {});
        if (!journal.headRef.exists && !journal.inherited && legacy.overlay.entries.length === 0)
            return { captured, book: source.original.primary.value ?? undefined };
        const data = publishedAuthorBookDataV1(source, journal, legacy.overlay);
        const book = materializeTavernEffectiveBookV1(source, data, legacy.overlay);
        const inherited = journal.inherited ? { baselineRef: journal.inherited.baselineRef, slotRef: journal.inherited.slotRef } : undefined;
        const base = { schemaVersion: 1, encoding: 'native-mvu-effective-lore-source-v1',
            originalDocumentSha256: source.original.documentSha256 };
        let effectiveLore;
        if (recordSha256(book ?? null) === source.original.primary.bookSha256)
            return { captured, book };
        if (journal.headRef.exists)
            effectiveLore = { ...base, kind: 'published', head: journal.head,
                headRef: { ...journal.headRef, exists: true }, eventRefs: data.journalRefs, ...inherited ? { inherited } : {} };
        else if (inherited)
            effectiveLore = { ...base, kind: 'inherited', ...inherited };
        else
            effectiveLore = { ...base, kind: 'legacy-rows' };
        return { captured, book, ...effectiveLore ? { effectiveLore } : {} };
    }
    /** Export uses the same already-resolved legacy bindings as this editor.
     * Returning resolved DATA avoids a second Source/journal/resolver capture. */
    function observeSourceDataWithLegacyData(captured, options = {}) {
        try {
            const { source, legacy, journal } = sourceJournal(captured, options), packet = publishedData(source, journal, legacy.overlay);
            return { observed: Object.freeze({ schemaVersion: 1, kind: 'captured-data', ...packet }), legacy };
        }
        catch (error) {
            return { observed: refusal(error), legacy: null };
        }
    }
    /** Currency of already parsed owner DATA; raw records enter through the
     * journal/Source parsers, not through this derived-output comparison. */
    function current(data) {
        try {
            if (!data || data.schemaVersion !== 1 || data.encoding !== 'tavern-lore-edits-current-data-v1'
                || data.authority !== 'consumer-data-only')
                return false;
            const { dataSha256, ...body } = data;
            if (recordSha256(body) !== dataSha256)
                return false;
            const live = deps.source.captureCurrent?.(data.sessionId), captured = live?.captured ?? deps.source.capture(data.sessionId);
            if (captured.kind !== 'captured-data')
                return false;
            const source = captured.source, journal = readJournal(deps, source, live?.assertCurrent);
            return same(data, publishedJournalData(source, journal, currentLegacyData(captured.contributionInput).overlay));
        }
        catch {
            return false;
        }
    }
    function observeCurrent(sid) {
        try {
            sessionId(sid);
            const live = deps.source.captureCurrent?.(sid), captured = live?.captured ?? deps.source.capture(sid);
            if (captured.kind !== 'captured-data')
                fail('SOURCE_UNAVAILABLE');
            const source = captured.source, sourceCurrent = () => {
                if (live)
                    live.assertCurrent();
                else if (!deps.source.current(source))
                    fail('SOURCE_CHANGED');
            };
            sourceCurrent();
            const journal = readJournal(deps, source, sourceCurrent);
            if (journal.pending)
                pendingFailure(journal.pending);
            const packet = publishedData(source, journal, currentLegacyData(captured.contributionInput).overlay);
            const assertCurrent = () => {
                sourceCurrent();
                // Full namespace replay still catches absent head, added orphan/pending
                // rows and inherited baseline changes. Overlay compilation is immutable
                // while every original journal input and Source input stays identical.
                const actual = readJournal(deps, source, sourceCurrent);
                if (actual.pending || actual.refsSha256 !== journal.refsSha256 || !same(actual.headRef, journal.headRef))
                    fail('HEAD_CHANGED');
            };
            assertCurrent();
            return { observed: freeze({ schemaVersion: 1, kind: 'captured-data', ...packet }), assertCurrent };
        }
        catch (error) {
            return { observed: refusal(error), assertCurrent: () => { fail('SOURCE_CHANGED'); } };
        }
    }
    function checkpoint(source, expected, callerCurrent) {
        if (callerCurrent && !callerCurrent())
            fail('SOURCE_CHANGED');
        const actual = readJournal(deps, source);
        if (actual.refsSha256 !== expected.refsSha256 || !same(actual.headRef, expected.headRef))
            fail('HEAD_CHANGED');
        return actual;
    }
    async function put(key, value, source, recovery) {
        try {
            await deps.branch.put(key, value);
        }
        catch {
            // A rejected/unknown put may already be durable. Never delete or rewrite
            // the intent. Attempt an actual readback but leave outcome unknown.
            let detail = 'readback-unavailable';
            try {
                const journal = readJournal(deps, source);
                detail = journal.pending ? 'prepared-intent-present' : journal.events.has(recovery.eventRef.key)
                    ? 'published-event-present' : 'intent-absent';
            }
            catch (error) {
                detail = error instanceof LoreEditFailureV1 ? error.diagnostic.code : 'readback-unavailable';
            }
            throw new LoreEditFailureV1({ code: 'WRITE_UNKNOWN', detail, recovery });
        }
    }
    async function registerPublishedMetadata(event) {
        try {
            await deps.authorMetadataPublished(event);
        }
        catch {
            // The metadata event/head are already durable. Retain that exact event's
            // existing recovery anchor until its derived registration can finish.
            throw new LoreEditFailureV1({ code: 'WRITE_UNKNOWN', detail: 'author-extension-registration-pending',
                recovery: { ...pendingRecovery(event), phase: 'readback' } });
        }
    }
    function publicationResult(event, source, journal, editorBaseOverlay, authorSource) {
        if (event.schemaVersion === 4) {
            if (!authorSource)
                fail('SOURCE_UNAVAILABLE');
            return Object.freeze({ schemaVersion: 1, kind: 'edited-data', receipt: receiptOf(event),
                data: publishedAuthorMetadataDataV1({ ...authorSource, source }, journal) });
        }
        return freeze({ schemaVersion: 1, kind: 'edited-data', receipt: receiptOf(event),
            ...publishedData(source, journal, editorBaseOverlay) });
    }
    async function lockedEdit(request, callerCurrent, captured, observePublication) {
        let recovery;
        try {
            if (callerCurrent && !callerCurrent())
                fail('SOURCE_CHANGED');
            const selected = captured ?? (isAuthorMetadataRequestV1(request)
                ? (() => { const authorSource = captureSourceData(request.sessionId); return { source: authorSource.source, authorSource }; })()
                : captureSource(request.sessionId)), { source } = selected, editorBaseOverlay = 'editorBaseOverlay' in selected ? selected.editorBaseOverlay : undefined, authorSource = selected.authorSource, journal = captured?.journal ?? readJournal(deps, source);
            const key = eventKey(journal.identitySha256, request.operationId), existing = journal.events.get(key);
            const actualOperation = deps.branch.get(key);
            if ((actualOperation === undefined) !== !existing || actualOperation !== undefined
                && !same(strictData(actualOperation, TAVERN_LORE_EDITS_BOUNDS_V1.recordBytes), existing))
                fail('HEAD_CHANGED');
            if (existing && (existing.request.operationId !== request.operationId || !same(existing.request, request))) {
                fail('OPERATION_PAYLOAD_CONFLICT');
            }
            // This exact immutable intent already exists. Early Source refusals must
            // retain its manual recovery anchor rather than appear terminal to the UI.
            if (existing && journal.pending === existing)
                recovery = pendingRecovery(existing);
            if (request.expectedSourceSha256 !== source.sourceSha256)
                fail('SOURCE_CHANGED');
            if (journal.pending && journal.pending !== existing)
                pendingFailure(journal.pending);
            if (existing && journal.published.some(event => event.request.operationId === request.operationId)) {
                checkpoint(source, journal, callerCurrent);
                if (existing.schemaVersion === 4 && deps.authorMetadataPublished)
                    await registerPublishedMetadata(existing);
                return publicationResult(existing, source, journal, editorBaseOverlay, authorSource);
            }
            if (request.expectedRevision !== journal.head.revision)
                fail('REVISION_MISMATCH');
            if (!('mutation' in request))
                validateFields(source, request);
            let event, prepared, publication;
            if (existing) {
                // The only unreferenced event is this exact operation/payload. A cold
                // restart can finish the original head without appending another event.
                if (journal.pending !== existing)
                    fail('JOURNAL_ORPHAN_CONFLICT');
                event = existing;
                prepared = journal;
                const next = nextHead(event), refs = journal.refs.filter(ref => ref.key !== journal.headRef.key);
                refs.push(rowRef(journal.headRef.key, next));
                refs.sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
                const metadata = createAuthorMetadataOverlayV1(journal.authorMetadataOverlay);
                metadata.accept(event.request);
                publication = { ...journal, head: next, headRef: headRef(next, true), published: [...journal.published, event],
                    authorMetadataOverlay: metadata.data(),
                    pending: null, refs, refsSha256: journalReferencesShaV1(refs, journal.inherited) };
                if (event.schemaVersion === 4) {
                    if (!authorSource)
                        fail('SOURCE_UNAVAILABLE');
                    publishedAuthorMetadataDataV1({ ...authorSource, source }, publication);
                }
                else
                    publishedData(source, publication, editorBaseOverlay);
            }
            else {
                if (journal.pending)
                    pendingFailure(journal.pending);
                if (journal.head.revision >= TAVERN_LORE_EDITS_BOUNDS_V1.events)
                    fail('JOURNAL_LIMIT');
                event = eventFrom(request, journal.head, journal.headRef.exists, source);
                publication = plannedPublication(source, journal, event, editorBaseOverlay);
                if (event.schemaVersion === 4) {
                    if (!authorSource)
                        fail('SOURCE_UNAVAILABLE');
                    publishedAuthorMetadataDataV1({ ...authorSource, source }, publication);
                }
                const refs = [...journal.refs, rowRef(key, event)].sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
                prepared = { ...journal, events: new Map([...journal.events, [key, event]]), pending: event, refs,
                    refsSha256: journalReferencesShaV1(refs, journal.inherited) };
            }
            recovery = { phase: 'intent-write', identitySha256: journal.identitySha256, operationId: request.operationId,
                payloadSha256: event.payloadSha256, eventRef: rowRef(key, event), baseHeadRef: journal.headRef,
                nextHeadRef: publication.headRef };
            checkpoint(source, journal, callerCurrent);
            const published = !existing ? observePublication?.() : undefined;
            if (!existing) {
                if (deps.branch.get(key) !== undefined)
                    fail('HEAD_CHANGED');
                // First write is immutable intent; readers must refuse this intermediate
                // state. Await and compare exact head AND complete journal membership.
                await put(key, event, source, recovery);
                checkpoint(source, prepared, callerCurrent);
            }
            recovery = { ...recovery, phase: 'head-publication' };
            // An existing orphan has not crossed the post-intent checkpoint above.
            if (existing)
                checkpoint(source, prepared, callerCurrent);
            await put(publication.headRef.key, publication.head, source, recovery);
            recovery = { ...recovery, phase: 'readback' };
            // Publication is already durable. Deliver its actual receipt even if the
            // caller was stopped during put; attachment continuation belongs to Core.
            const actual = checkpoint(source, publication);
            if (event.schemaVersion === 4 && deps.authorMetadataPublished)
                await registerPublishedMetadata(event);
            const result = publicationResult(event, source, actual, editorBaseOverlay, authorSource);
            checkpoint(source, actual);
            // Failure to adopt Source for Main cannot turn this committed edit into
            // refusal. Its canonical receipt remains available to confirm/retry.
            if (result.kind === 'edited-data')
                try {
                    published?.(result.receipt);
                }
                catch { }
            return result;
        }
        catch (error) {
            return refusal(error, recovery);
        }
    }
    async function edit(raw) {
        try {
            const request = freeze(requestData(raw));
            return await deps.withSourceLock(request.sessionId, () => lockedEdit(request));
        }
        catch (error) {
            return refusal(error);
        }
    }
    async function mutate(raw, callerCurrent, captured, observePublication) {
        try {
            const request = freeze(mutationRequestData(raw));
            return await deps.withSourceLock(request.sessionId, () => lockedEdit(request, callerCurrent, captured, observePublication));
        }
        catch (error) {
            return refusal(error);
        }
    }
    async function mutateAuthorMetadata(raw, callerCurrent, observePublication) {
        try {
            const request = freeze(authorMetadataRequestData(raw));
            return await deps.withSourceLock(request.sessionId, () => lockedEdit(request, callerCurrent, undefined, observePublication));
        }
        catch (error) {
            return refusal(error);
        }
    }
    async function retryMutation(sid, operationId, callerCurrent, locator) {
        return retrySourceMutation(sid, operationId, callerCurrent, locator, false);
    }
    async function retryAuthorMetadata(sid, operationId, callerCurrent, locator) {
        return retrySourceMutation(sid, operationId, callerCurrent, locator, true);
    }
    async function retrySourceMutation(sid, operationId, callerCurrent, locator, metadata) {
        let recovery;
        try {
            return await deps.withSourceLock(sid, async () => {
                if (!callerCurrent())
                    fail('SOURCE_CHANGED');
                sessionId(sid);
                operationIdData(operationId);
                const located = locator ? readMutationOperationV1(deps, sid, operationId, locator) : undefined;
                if (located?.kind === 'not-recorded')
                    fail('OPERATION_NOT_RECORDED');
                if (located?.kind === 'published') {
                    if ((located.event.schemaVersion === 4) !== metadata)
                        fail('REQUEST_INVALID');
                    if (located.event.schemaVersion === 4 && deps.authorMetadataPublished)
                        await registerPublishedMetadata(located.event);
                    // This is an immutable journal fact, even after a different import
                    // became active. It grants no Source DATA, attachment or continuation.
                    return freeze({ schemaVersion: 1, kind: 'edited-data', receipt: receiptOf(located.event) });
                }
                if (located?.kind === 'pending')
                    recovery = pendingRecovery(located.event);
                const captured = metadata ? (() => { const authorSource = captureSourceData(sid); return { source: authorSource.source, authorSource }; })()
                    : captureSource(sid), journal = readJournal(deps, captured.source);
                if (located?.kind === 'pending' && journal.identitySha256 !== located.event.identitySha256)
                    fail('SOURCE_CHANGED');
                const event = journal.events.get(eventKey(journal.identitySha256, operationId));
                if (!event)
                    fail(locator ? 'OPERATION_NOT_RECORDED' : 'RETRY_LOCATOR_REQUIRED');
                if (!('mutation' in event.request))
                    fail('REQUEST_INVALID');
                if ((event.schemaVersion === 4) !== metadata)
                    fail('REQUEST_INVALID');
                if (journal.pending === event)
                    recovery = pendingRecovery(event);
                // Only Source reconstructs its projected counter rows. The old full SHA
                // must still match exactly; V2 without this witness remains exact-only.
                const source = event.schemaVersion === 3 || event.schemaVersion === 4
                    ? restoreTavernLoreSourceCounterWitnessV1(captured.source, event.sourceCounters, event.request.expectedSourceSha256)
                    : captured.source;
                if (!source)
                    fail('SOURCE_CHANGED');
                return lockedEdit(event.request, callerCurrent, { ...captured, source, journal });
            });
        }
        catch (error) {
            return refusal(error, recovery);
        }
    }
    return { observe, captureCurrentData: observe, observeSourceData, observeSourcePage, observeSourceDataWithLegacyData,
        observeJournalDataWithLegacyData, captureAuthorData, captureAdoptionSeed, current, edit, mutate, retryMutation, observeCurrent,
        observeAuthorMetadataData, mutateAuthorMetadata, retryAuthorMetadata };
}
