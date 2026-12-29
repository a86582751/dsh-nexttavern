// Generated from runtime/alpha3/src/core/roleplay-mvu-schema-opening.ts; edit the TypeScript source.
/** Owns the schema opening transaction only. Root owns guest execution,
 * maintenance/Source leases and actual Native/author-source evidence. */
import { isDeepStrictEqual } from 'node:util';
import { recordSha256, sha256 } from './roleplay-data.js';
import { schemaRecordSha256 } from './tavern-mvu-schema-data.js';
import { openingIntentKey } from './roleplay-opening-selection.js';
import { mvuInitializationEventKey, mvuInitializationHeadKey } from './roleplay-mvu-initialization.js';
import { freezeMvuSchemaOpeningData, validateMvuSchemaOpeningPreparation, validateMvuSchemaOpeningPlan, validateMvuSchemaOpeningIntent, validateMvuSchemaNativeOpening, mvuSchemaOpeningIdentity, mvuSchemaOpeningEventId, mvuSchemaOpeningEvent, mvuSchemaOpeningHead, readMvuSchemaCopyOpeningFacts, verifyMvuSchemaOpeningFacts, schemaOpeningCode } from './roleplay-mvu-schema-opening-types.js';
const same = (a, b) => a === b || schemaRecordSha256(a) === schemaRecordSha256(b);
const codeOf = (error) => schemaOpeningCode(error instanceof Error ? error.message : undefined);
function fail(code) { throw Error(code); }
const project = (intent, code) => Object.freeze({ ...intent, status: 'blocked', initializationCode: schemaOpeningCode(code) });
// Root produces this refusal before acquiring the Native maintenance owner.
// Any attempt that reached initialization or Native publication stays closed.
const retryableNativeBusy = (intent) => intent.status === 'unknown' && intent.initializationCode === 'SCHEMA_NATIVE_BUSY'
    && !intent.initialization && !intent.nativeReceipt && intent.committedTurn === undefined;
export function createRoleplayMvuSchemaOpening(deps) {
    const active = new Set();
    const verifiedRows = new WeakMap();
    const intentKey = (intent) => openingIntentKey(intent.sessionId, intent.source.importId);
    function stored(sessionId, importId, expected) {
        const key = openingIntentKey(sessionId, importId), value = deps.branch.get(key);
        if (value === undefined || value === expected)
            return value;
        if (value?.schemaVersion !== 5)
            fail('SCHEMA_OPENING_IDENTITY_CONFLICT');
        // Tie the parsed DATA to the physical publication without retaining old
        // raw rows that scoped storage would otherwise release.
        const version = deps.branch.versionOf?.(key, value), verified = version ? verifiedRows.get(value) : undefined;
        if (verified && verified.version === version)
            return verified.intent;
        // A fresh read exactly matching an already parsed intent needs the
        // DATA boundary, not a second interpretation of the entire opening.
        if (expected && !isDeepStrictEqual(freezeRecord(value), expected))
            return;
        const intent = expected ?? validateMvuSchemaOpeningIntent(value);
        if (version)
            verifiedRows.set(value, { version, intent });
        return intent;
    }
    const exactIntent = (intent) => isDeepStrictEqual(stored(intent.sessionId, intent.source.importId, intent), intent);
    function sourceCurrent(intent) {
        try {
            return deps.sourceCurrent(intent.preparation) === true;
        }
        catch {
            return false;
        }
    }
    /** Mutable intent transitions use exact prior readback, immutable event/head
     * writes only accept absence or the same fact. Lost ACK never repeats guest. */
    async function putExact(table, key, value, prior) {
        // These write values are already detached by their opening codec. The
        // physical table can return that same value after committing the write.
        const actual = table.get(key);
        if (actual === value)
            return;
        if (actual !== prior) {
            const current = freezeRecord(actual);
            if (isDeepStrictEqual(current, value))
                return;
            if (!isDeepStrictEqual(current, prior))
                fail('SCHEMA_OPENING_IDENTITY_CONFLICT');
        }
        try {
            await table.put(key, value);
        }
        catch { /* Resolve a lost acknowledgement by exact readback only. */ }
        const readback = table.get(key);
        if (readback !== value && !isDeepStrictEqual(freezeRecord(readback), value))
            fail('SCHEMA_OPENING_WRITE_UNKNOWN');
    }
    function freezeRecord(value) {
        return value === undefined ? undefined : freezeMvuSchemaOpeningData(value);
    }
    function statusMatches(key, expected) {
        const current = deps.status.get(key);
        return current === expected || isDeepStrictEqual(freezeRecord(current), expected);
    }
    async function transition(prior, next) {
        const value = validateMvuSchemaOpeningIntent(next);
        return deps.withLock(`opening-choice:${prior.sessionId}`, () => transitionExactUnscoped(prior, value));
    }
    /** Publication already owns Root's non-reentrant Source boundary.
     * A normal transition instead acquires it in transition(). */
    async function transitionExactUnscoped(prior, value) {
        if (!exactIntent(prior))
            fail('SCHEMA_OPENING_IDENTITY_CONFLICT');
        try {
            await deps.branch.put(intentKey(prior), value);
        }
        catch { /* Resolve a lost acknowledgement by exact readback only. */ }
        if (!exactIntent(value))
            fail('SCHEMA_OPENING_WRITE_UNKNOWN');
        return value;
    }
    function readIntent(source) {
        const intent = stored(source.sessionId, source.importId);
        if (!intent || !same(intent.source, source))
            return null;
        if (!sourceCurrent(intent))
            return project(intent, 'SOURCE_CHANGED');
        if (retryableNativeBusy(intent))
            return intent;
        // The synchronous facade cannot run historical QuickJS verification. A
        // completed JSON row is never presented here as execution authority.
        return project(intent, intent.status === 'completed' ? 'SCHEMA_HISTORY_UNVERIFIED' :
            intent.initializationCode ?? 'SCHEMA_OPENING_INCOMPLETE');
    }
    async function readVerified(source) {
        let intent;
        try {
            intent = stored(source.sessionId, source.importId);
            if (!intent)
                return { kind: 'blocked', code: 'SCHEMA_OPENING_INTENT_MISSING' };
            if (!same(intent.source, source))
                return { kind: 'blocked', code: 'SOURCE_CHANGED', intent: project(intent, 'SOURCE_CHANGED') };
            if (!sourceCurrent(intent))
                fail('SOURCE_CHANGED');
            if (intent.status !== 'completed') {
                const code = intent.initializationCode ?? 'SCHEMA_OPENING_INCOMPLETE';
                return { kind: 'blocked', code, intent: retryableNativeBusy(intent) ? intent : project(intent, code) };
            }
            const id = mvuSchemaOpeningEventId(intent.initialization);
            const eventKey = mvuInitializationEventKey(intent.sessionId, id), headKey = mvuInitializationHeadKey(intent.sessionId);
            const storedEvent = deps.status.get(eventKey);
            const storedHead = deps.status.get(headKey);
            if (!storedEvent)
                fail('EVENT_MISSING');
            if (!storedHead)
                fail('HEAD_MISSING');
            const root = readMvuSchemaCopyOpeningFacts(intent, storedEvent, storedHead);
            if (!root)
                fail('SCHEMA_OPENING_RECORD_INVALID');
            const { event, head } = root, version = deps.status.versionOf?.(eventKey, storedEvent);
            const verified = await deps.verifyHistorical(intent, event, head);
            // Recheck the committed event after Native replay. An unchanged row
            // version still owns the DATA just verified. Backends without versions
            // and replacement writes use the same bounded readback as before.
            const unchanged = version && deps.status.versionOf?.(eventKey, storedEvent) === version;
            if (!exactIntent(intent) || (!unchanged && !statusMatches(eventKey, event)) || !statusMatches(headKey, head)) {
                fail('SCHEMA_OPENING_IDENTITY_CONFLICT');
            }
            if (!sourceCurrent(intent))
                fail('SOURCE_CHANGED');
            if (verified.kind !== 'verified')
                fail(schemaOpeningCode(verified.code));
            return { kind: 'ready', ...root };
        }
        catch (error) {
            const code = codeOf(error);
            return { kind: 'blocked', code, ...(intent ? { intent: project(intent, code) } : {}) };
        }
    }
    async function existing(intent) {
        if (retryableNativeBusy(intent))
            return { status: 'busy', intent: sourceCurrent(intent) ? intent : project(intent, 'SOURCE_CHANGED') };
        if (intent.status === 'completed') {
            const ready = await readVerified(intent.source);
            return ready.kind === 'ready' ? intent : { status: 'busy', intent: ready.intent ?? project(intent, ready.code) };
        }
        return { status: 'busy', intent: project(intent, intent.initializationCode ?? 'SCHEMA_OPENING_INCOMPLETE') };
    }
    function livePlan(live, intent) {
        const plan = validateMvuSchemaOpeningPlan(live.plan);
        if (live.kind !== 'prepared' || !live.evidence || typeof live.evidence !== 'object' || live.output.kind !== 'accepted'
            || !same(plan.execution, live.association) || plan.execution.outputSha256 !== recordSha256(live.output)
            || !same(plan.identity, intent.preparation.identity))
            fail('SCHEMA_OPENING_EXECUTION_INVALID');
        // The plan must freeze precisely the producer's persisted inputs, not a
        // later current Source or a different initialization/basis descriptor.
        for (const key of ['authorSourceSha256', 'sourceSnapshot', 'initSource', 'birth']) {
            if (!same(plan[key], intent.preparation[key]))
                fail('SCHEMA_OPENING_EXECUTION_INVALID');
        }
        return plan;
    }
    async function publish(live, intent) {
        const event = mvuSchemaOpeningEvent(intent.initialization, intent.nativeReceipt), head = mvuSchemaOpeningHead(event);
        const eventKey = mvuInitializationEventKey(intent.sessionId, event.eventId), headKey = mvuInitializationHeadKey(intent.sessionId);
        return deps.withPublicationBoundary(live, async () => {
            let current = intent;
            function check(stage) {
                if (!exactIntent(current) || !sourceCurrent(current))
                    fail('SOURCE_CHANGED');
                const native = deps.readNativeOpening(current);
                if (native.kind !== 'ready' || !same(native.receipt, current.nativeReceipt))
                    fail('NATIVE_NOT_COMMITTED');
                if (!deps.checkPublication(live, { intent: current, event, head, stage }))
                    fail('SCHEMA_PUBLICATION_UNPROVEN');
            }
            check('before-event');
            await putExact(deps.status, eventKey, event);
            check('after-event');
            if (!statusMatches(eventKey, event))
                fail('SCHEMA_OPENING_WRITE_UNKNOWN');
            check('before-head');
            await putExact(deps.status, headKey, head);
            check('after-head');
            if (!statusMatches(eventKey, event) || !statusMatches(headKey, head))
                fail('SCHEMA_OPENING_WRITE_UNKNOWN');
            const { initializationCode: _code, rejectionCode: _rejection, ...retained } = current;
            current = await transitionExactUnscoped(current, validateMvuSchemaOpeningIntent({
                ...retained, status: 'completed', revision: current.revision + 1,
                initializationReceipt: { eventId: event.eventId, eventSha256: event.eventSha256, planSha256: head.planSha256,
                    valuesSha256: head.valuesSha256, headSha256: recordSha256(head), headRevision: 1 }
            }));
            check('completed');
            if (!verifyMvuSchemaOpeningFacts(current, event, head) || !statusMatches(eventKey, event)
                || !statusMatches(headKey, head))
                fail('SCHEMA_OPENING_IDENTITY_CONFLICT');
            return current;
        });
    }
    async function select(supplied) {
        const request = freezeMvuSchemaOpeningData(supplied), identity = request.identity;
        if (!same(request.catalog.source, identity.source) || request.candidate.index !== identity.index
            || request.candidate.sourcePointer !== identity.sourcePointer || request.candidate.sourceSha256 !== identity.sourceSha256
            || request.renderedText !== request.candidate.renderedText || sha256(request.renderedText) !== identity.renderedSha256) {
            fail('SCHEMA_OPENING_IDENTITY_CONFLICT');
        }
        const prior = stored(identity.sessionId, identity.source.importId);
        if (prior) {
            if (!same(mvuSchemaOpeningIdentity(prior), identity))
                fail('SCHEMA_OPENING_IDENTITY_CONFLICT');
            if (!retryableNativeBusy(prior))
                return existing(prior);
        }
        // Pure preparation may perform durable lookup/capture, but cannot spend
        // guest or Native dispatch side effects before the preparing readback.
        const prepared = await deps.prepare(request);
        if (prepared.kind !== 'prepared')
            fail(schemaOpeningCode(prepared.code));
        const preparation = validateMvuSchemaOpeningPreparation(prepared.preparation);
        if (!same(preparation.identity, identity))
            fail('SCHEMA_OPENING_IDENTITY_CONFLICT');
        const candidate = validateMvuSchemaOpeningIntent({ ...identity, schemaVersion: 5, mode: 'schema', status: 'preparing',
            renderedText: request.renderedText, revision: (prior?.revision ?? 0) + 1, textRetained: true, preparation });
        const admitted = await deps.withLock(`opening-choice:${identity.sessionId}`, async () => {
            const previous = stored(identity.sessionId, identity.source.importId);
            if (previous && !same(mvuSchemaOpeningIdentity(previous), identity))
                fail('SCHEMA_OPENING_IDENTITY_CONFLICT');
            if (!same(prior, previous) || active.has(identity.sessionId)) {
                if (!previous)
                    fail('SCHEMA_OPENING_BUSY');
                return { hot: false, intent: previous };
            }
            if (!sourceCurrent(candidate))
                fail('SOURCE_CHANGED');
            await putExact(deps.branch, intentKey(candidate), candidate, prior);
            if (!sourceCurrent(candidate))
                return { hot: false, intent: candidate };
            active.add(identity.sessionId);
            return { hot: true, intent: candidate };
        });
        if (!admitted.hot)
            return existing(admitted.intent);
        let intent = admitted.intent, live;
        try {
            const execution = await deps.executeInitialization(intent.preparation);
            if (execution.kind !== 'prepared') {
                intent = await transition(intent, { ...intent, status: execution.kind === 'unavailable' ? 'unknown' : 'blocked',
                    revision: intent.revision + 1, initializationCode: schemaOpeningCode(execution.code) });
                return { status: 'busy', intent };
            }
            live = execution;
            const plan = livePlan(live, intent);
            if (!sourceCurrent(intent))
                fail('SOURCE_CHANGED');
            intent = await transition(intent, { ...intent, status: 'pending', revision: intent.revision + 1, initialization: plan });
            if (!sourceCurrent(intent) || !exactIntent(intent))
                fail('SOURCE_CHANGED');
            // Root has released its execution maintenance reservation. The Native
            // append owns its own reservation. Reacquire the actual Source lease and
            // prove the sole schema pair/private live owner before spending opening
            // side effects; a later publication refusal would be too late.
            const appended = await deps.withPublicationBoundary(live, async () => {
                if (!exactIntent(intent) || !sourceCurrent(intent))
                    fail('SOURCE_CHANGED');
                if (!deps.checkBeforeOpening(live, intent))
                    fail('SCHEMA_OPENING_PREAPPEND_UNPROVEN');
                try {
                    return await deps.appendOpening({ sessionId: intent.sessionId, operationId: intent.operationId,
                        messageId: intent.messageId, source: intent.source, text: intent.renderedText });
                }
                catch {
                    return { kind: 'unknown' };
                }
            });
            if (!exactIntent(intent) || !sourceCurrent(intent))
                fail('SOURCE_CHANGED');
            let turn;
            if (appended.kind === 'committed' && appended.messageId === intent.messageId)
                turn = appended.turn;
            else {
                // One exact lookup may recover an append ACK. It never authorizes
                // another append, guest dispatch, or a cold transaction repair.
                const found = await deps.lookupNativeOpening(intent);
                if (!exactIntent(intent) || !sourceCurrent(intent))
                    fail('SOURCE_CHANGED');
                if (found.status === 'committed')
                    turn = found.turn;
            }
            if (!Number.isSafeInteger(turn) || Number(turn) < 1) {
                intent = await transition(intent, { ...intent, status: 'unknown', revision: intent.revision + 1,
                    initializationCode: 'NATIVE_NOT_COMMITTED' });
                return { status: 'busy', intent };
            }
            intent = await transition(intent, { ...intent, status: 'native-committed', revision: intent.revision + 1, committedTurn: turn });
            const native = deps.readNativeOpening(intent);
            if (native.kind !== 'ready')
                fail(schemaOpeningCode(native.code));
            validateMvuSchemaNativeOpening(native.receipt, intent);
            intent = await transition(intent, { ...intent, nativeReceipt: native.receipt, revision: intent.revision + 1 });
            intent = await publish(live, intent);
            if (!exactIntent(intent) || !sourceCurrent(intent))
                fail('SOURCE_CHANGED');
            return intent;
        }
        catch (error) {
            // Keep the durable original phase/epoch/batch. A response projection is
            // not a replacement intent and never opens a retry permission.
            return { status: 'busy', intent: project(intent, codeOf(error)) };
        }
        finally {
            active.delete(identity.sessionId);
            if (live)
                await deps.releaseExecution(live);
        }
    }
    return { select, readIntent, readVerified };
}
