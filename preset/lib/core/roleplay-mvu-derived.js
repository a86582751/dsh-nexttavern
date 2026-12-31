// Generated from runtime/alpha3/src/core/roleplay-mvu-derived.ts; edit the TypeScript source.
/** A child's numerical genesis is a new authority over frozen inherited facts.
 * Native input/terminal capabilities never cross this boundary. Reads cannot
 * publish, ACK, resend input or promote a partial basis after a cold restart. */
import { recordSha256, sha256, textOf } from './roleplay-data.js';
import { eventsOf, canonicalAssistantForTurn } from './roleplay-context.js';
import { openingIntentKey } from './roleplay-opening-selection.js';
import { mvuInitializationEventKey, mvuInitializationHeadKey, verifyFrozenMvuInitializationFacts } from './roleplay-mvu-initialization.js';
import { createRoleplayMvuLineage } from './roleplay-mvu-lineage.js';
import { createRoleplayMvuFrozenLineage } from './roleplay-mvu-frozen-lineage.js';
import { frozenInheritanceRefV1 } from './roleplay-tavern-source-inheritance-data.js';
import { createRoleplayMvuPrefixLedger } from './roleplay-mvu-prefix-ledger.js';
import { formatInheritedMvuPromptFactsV1, MvuPromptFactsRefusal } from './roleplay-mvu-prompt-numerical-facts.js';
import { nativeInputSha256 } from 'dsh-nexttavern-native-agent-loop';
export const mvuDerivedPreparedKey = (sid) => `${sid}__mvu-derived-prepared`;
export const mvuDerivedBasisKey = (sid) => `${sid}__mvu-derived-basis`;
export const mvuDerivedEventKey = (sid) => `${sid}__mvu-derived-event`;
export const mvuDerivedHeadKey = (sid) => `${sid}__mvu-derived-head`;
const prefixClosureKey = (sid, sha256) => `${sid}__mvu-prefix-closure-v1-${sha256}`;
const same = (a, b) => recordSha256(a) === recordSha256(b);
const id = (v) => typeof v === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(v);
function fail(code) { throw new Error(code); }
function preparedVersion(prepared) {
    return prepared.schemaVersion === 1 && prepared.encoding === 'native-mvu-derived-prepared-v1'
        && prepared.ledger?.schemaVersion === 1 && prepared.ledger.encoding === 'native-mvu-prefix-ledger-proof-v1'
        || prepared.schemaVersion === 2 && prepared.encoding === 'native-mvu-derived-prepared-v2'
            && prepared.ledger?.schemaVersion === 2 && prepared.ledger.encoding === 'native-mvu-prefix-ledger-proof-v2'
        || prepared.schemaVersion === 3 && prepared.encoding === 'native-mvu-derived-prepared-v3'
            && (prepared.ledger?.schemaVersion === 1 && prepared.ledger.encoding === 'native-mvu-prefix-ledger-proof-v1'
                || prepared.ledger?.schemaVersion === 2 && prepared.ledger.encoding === 'native-mvu-prefix-ledger-proof-v2');
}
function basisVersion(basis) {
    return preparedVersion(basis.prepared) && (basis.schemaVersion === 1 && basis.encoding === 'native-mvu-derived-basis-v1'
        && basis.prepared.schemaVersion === 1 || basis.schemaVersion === 2 && basis.encoding === 'native-mvu-derived-basis-v2'
        && basis.prepared.schemaVersion === 2 || basis.schemaVersion === 3 && basis.encoding === 'native-mvu-derived-basis-v3'
        && basis.prepared.schemaVersion === 3 && basis.source.schemaVersion === 2);
}
function frozenPrepared(prepared) {
    return prepared.schemaVersion === 3;
}
/** Domain evidence is bounded plain JSON. Inspect before cloning/hashing so a
 * forged descriptor cannot execute accessors or disappear during serialization. */
function data(input) {
    let nodes = 0, bytes = 0;
    const ancestors = new Set();
    function inspect(v, depth) {
        if (++nodes > 192000 || depth > 80)
            fail('DERIVED_RECORD_LIMIT');
        if (v === null || typeof v === 'boolean')
            return;
        if (typeof v === 'string') {
            bytes += Buffer.byteLength(v);
            if (bytes > 8 * 1048576)
                fail('DERIVED_RECORD_LIMIT');
            return;
        }
        if (typeof v === 'number') {
            if (!Number.isFinite(v) || Math.abs(v) > Number.MAX_SAFE_INTEGER)
                fail('DERIVED_RECORD_INVALID');
            return;
        }
        if (!v || typeof v !== 'object' || ancestors.has(v) || Object.getOwnPropertySymbols(v).length)
            fail('DERIVED_RECORD_INVALID');
        const array = Array.isArray(v), proto = Object.getPrototypeOf(v), descriptors = Object.getOwnPropertyDescriptors(v);
        if (array ? proto !== Array.prototype : proto !== Object.prototype && proto !== null)
            fail('DERIVED_RECORD_INVALID');
        if (array && (v.length > 32000 || Object.keys(descriptors).length !== v.length + 1))
            fail('DERIVED_RECORD_INVALID');
        ancestors.add(v);
        for (const [key, d] of Object.entries(descriptors)) {
            if (array && key === 'length')
                continue;
            if (!d.enumerable || !Object.hasOwn(d, 'value') || ['constructor', 'prototype', '__proto__'].includes(key)
                || array && (!/^(0|[1-9][0-9]*)$/.test(key) || Number(key) >= v.length))
                fail('DERIVED_RECORD_INVALID');
            bytes += Buffer.byteLength(key);
            if (bytes > 8 * 1048576)
                fail('DERIVED_RECORD_LIMIT');
            inspect(d.value, depth + 1);
        }
        ancestors.delete(v);
    }
    inspect(input, 0);
    return structuredClone(input);
}
function exact(v, keys) {
    if (!same(Object.keys(v).sort(), [...keys].sort()))
        fail('DERIVED_RECORD_INVALID');
}
function generated(basis) {
    const sid = basis.prepared.childSessionId, sourceSha256 = basis.source.childSourceSha256, values = basis.prepared.ledger.numericalSnapshot.values;
    const eventId = recordSha256({ encoding: 'native-mvu-derived-genesis-identity-v1', sessionId: sid,
        operationId: basis.prepared.operationId, basisSha256: basis.basisSha256 });
    const descriptor = { schemaVersion: 1, encoding: 'native-mvu-derived-genesis-event-v1', sessionId: sid,
        sourceSha256, revision: 1, eventId, basisSha256: basis.basisSha256, values, valuesSha256: recordSha256(values) };
    const derivedEvent = { ...descriptor, eventSha256: recordSha256(descriptor) };
    const derivedHead = { schemaVersion: 1, encoding: 'native-mvu-derived-genesis-head-v1', sessionId: sid,
        sourceSha256, revision: 1, eventId, eventSha256: derivedEvent.eventSha256, basisSha256: basis.basisSha256, valuesSha256: derivedEvent.valuesSha256 };
    return { sessionId: sid, sourceSha256, derivedEvent, derivedHead };
}
/** Project the portable genesis's actual cold reads onto the already joined
 * Source lineage. Work and terminal records embedded in the closure have no
 * external read address. The numerical state verifier still reads its status
 * rows when checking the same closure. */
export function visitMvuDerivedArchiveRecords(tables, sessionId, sources, visit) {
    const unavailable = () => fail('ARCHIVE_PURGE_EXTERNAL_SOURCE');
    function include(table, ownerSessionId, key, sha256) {
        const value = tables[table].get(key);
        if (value === undefined || recordSha256(value) !== sha256)
            return unavailable();
        visit({ table, ownerSessionId, key });
        return value;
    }
    function read(sid, expectedBasisSha256) {
        const tx = sources.get(sid), key = mvuDerivedBasisKey(sid), raw = tables.branch.get(key);
        if (!tx || raw?.schemaVersion !== 3 || !basisVersion(raw))
            return unavailable();
        const { basisSha256, ...basisBody } = raw, { prepared, source } = basisBody, cut = tx.prepared.nativeCut, { preparedSha256, ...preparedBody } = prepared, { preparedRef, applyIntentRef, commitRef, readyRef } = source.sourceInheritance;
        if (recordSha256(basisBody) !== basisSha256
            || expectedBasisSha256 !== undefined && basisSha256 !== expectedBasisSha256
            || recordSha256(preparedBody) !== preparedSha256 || prepared.childSessionId !== sid
            || prepared.parentSessionId !== tx.prepared.parentSessionId || cut.kind !== 'native-fork'
            || prepared.seedLength !== cut.seedLength || prepared.prefixSha256 !== cut.prefixSha256
            || prepared.parentInheritedEventCount !== cut.parentInheritedEventCount
            || !same(prepared.sourcePreparedRef, frozenInheritanceRefV1(tx.prepared))
            || !same(tx.binding, { schemaVersion: 1, preparedRef, applyIntentRef, commitRef, readyRef }))
            return unavailable();
        visit({ table: 'branch', ownerSessionId: sid, key });
        include('branch', sid, mvuDerivedPreparedKey(sid), recordSha256(prepared));
        const ref = prepared.prefixClosureRef, parent = prepared.parentSessionId;
        if (ref.key !== prefixClosureKey(sid, ref.closureSha256))
            return unavailable();
        const closure = include('branch', sid, ref.key, ref.sha256);
        if (closure.closureSha256 !== ref.closureSha256 || closure.ledgerProofSha256 !== prepared.ledger.proofSha256)
            return unavailable();
        const fact = prepared.genesisFact, g = prepared.genesis;
        if (fact.kind === 'opening' && 'initEvent' in g) {
            if (g.sessionId !== parent || fact.eventKey !== mvuInitializationEventKey(parent, g.initEvent.eventId))
                return unavailable();
            include('status', parent, fact.eventKey, recordSha256(g.initEvent));
        }
        else if (fact.kind === 'derived' && fact.basisKey === mvuDerivedBasisKey(parent)
            && tx.prepared.ancestors.at(-1)?.childSessionId === parent) {
            if (!same(read(parent, fact.basisSha256), g))
                return unavailable();
        }
        else
            return unavailable();
        for (const { settlement, event } of prepared.ledger.steps) {
            include('status', parent, settlement.key, settlement.sha256);
            if (event)
                include('status', parent, event.key, event.sha256);
        }
        const genesis = generated(raw);
        include('status', sid, mvuDerivedEventKey(sid), recordSha256(genesis.derivedEvent));
        include('status', sid, mvuDerivedHeadKey(sid), recordSha256(genesis.derivedHead));
        return genesis;
    }
    read(sessionId);
}
/** A projection over the actual supplied prefix, with Native surface folding
 * and the maintained edit projection. This is a read view, never an Agent or
 * a source of Native ownership/flush/completion authority. */
export function readMvuPrefixCanonical(events, turn, projectPrefix) {
    const surface = projectPrefix(events);
    const body = canonicalAssistantForTurn({ id: 'inherited-prefix-projection', events: events,
        surface: { nodes: surface.nodes }, deriveEventMessage: event => surface.projectedMessageAt(event.seq) }, turn);
    const message = body?.data?.message;
    return body && message && typeof message.id === 'string' ? { seq: body.seq, messageId: message.id,
        versionSha256: recordSha256(message), narrative: textOf(message.content) } : undefined;
}
export function createRoleplayMvuDerived(deps) {
    const lineage = createRoleplayMvuLineage(deps);
    const frozenLineage = deps.sourceInheritance && deps.readSourceDescriptor ? createRoleplayMvuFrozenLineage({
        ...deps, sourceInheritance: deps.sourceInheritance, readSourceDescriptor: deps.readSourceDescriptor
    }) : undefined;
    const ledger = createRoleplayMvuPrefixLedger({ branch: deps.branch, status: deps.status,
        verifySettlementFacts: input => deps.state().verifyConsumedSettlementFacts(input),
        verifyManualSettlementFacts: input => deps.state().verifyConsumedManualSettlementFacts(input),
        readProjectedCanonical: (events, turn) => readMvuPrefixCanonical(events, turn, deps.projectPrefix), editProtocol: deps.editProtocol });
    const promptCollection = () => ({ prefixes: [], openings: [], layers: [], byPrepared: new Map() });
    function prefix(session, cut) {
        const events = eventsOf(session);
        if (!Number.isSafeInteger(cut) || cut < 1 || cut > events.length || events.some((e, i) => e.seq !== i))
            fail('DERIVED_PREFIX_UNPROVEN');
        return events.slice(0, cut);
    }
    function operationCurrent(prepared) {
        const operation = deps.branch.get(`fork-op-${prepared.operationId}`);
        return !!operation && operation.operationId === prepared.operationId && operation.reservedChildSessionId === prepared.childSessionId
            && operation.state !== 'failed' && operation.state !== 'aborted' && !operation.abortedAt
            && operation.anchor.sourceSessionId === prepared.parentSessionId && recordSha256(operation.anchor) === prepared.anchorSha256
            && operation.anchor.expectedSeedLength === prepared.seedLength;
    }
    function openingFact(g) {
        const event = g.initEvent, owner = event.plan.identity.sessionId, importId = event.plan.identity.source.importId;
        const intentKey = openingIntentKey(owner, importId), intent = deps.branch.get(intentKey);
        if (!intent)
            fail('DERIVED_OPENING_OWNER_UNPROVEN');
        return { kind: 'opening', eventKey: mvuInitializationEventKey(owner, event.eventId),
            headKey: mvuInitializationHeadKey(owner), intentKey, intentSha256: recordSha256(intent) };
    }
    function openingCurrent(prepared, input, prompt) {
        const events = input;
        const g = prepared.genesis, fact = prepared.genesisFact;
        if (!('initEvent' in g) || fact.kind !== 'opening')
            return false;
        const event = g.initEvent, identity = event.plan.identity, r = event.native;
        if (!verifyFrozenMvuInitializationFacts(event, g.initHead))
            return false;
        const intent = prepared.schemaVersion === 3 && prepared.genesisClosure.kind === 'opening'
            ? prepared.genesisClosure.intent : deps.branch.get(fact.intentKey);
        if (!intent || !same(deps.status.get(fact.eventKey), event)
            || recordSha256(intent) !== fact.intentSha256 || intent.schemaVersion !== 4 || intent.status !== 'completed'
            || intent.mode !== 'native-json' || !same(intent.initialization, event.plan) || !same(intent.nativeReceipt, r)
            || r.flushed !== true || identity.sessionId !== prepared.parentSessionId || r.sessionId !== identity.sessionId
            || r.turnStartSeq < prepared.parentInheritedEventCount || r.turnEndSeq >= events.length)
            return false;
        const start = events[r.turnStartSeq], body = events[r.assistantSeq], end = events[r.turnEndSeq];
        const marker = { schemaVersion: 1, operationId: identity.operationId, messageId: identity.messageId,
            producer: 'dsh-nexttavern', origin: `card-opening:${identity.source.importId}`, textSha256: identity.renderedSha256 };
        const source = { kind: 'programmatic', schemaVersion: 1, producer: 'dsh-nexttavern',
            origin: `card-opening:${identity.source.importId}`, operationId: identity.operationId };
        if (start?.type !== 'turn/start' || !same(start.data?.['programmatic'], marker) || start.data?.turn !== r.turn
            || body?.type !== 'assistant/message' || body.data?.turn !== r.turn || body.data?.step !== 1
            || body.data?.message?.id !== identity.messageId || body.data.message.role !== 'assistant'
            || !same(body.data.message.source, source) || !same(body.data.message.content, [{ type: 'text', text: intent.renderedText }])
            || sha256(String(intent.renderedText)) !== identity.renderedSha256 || !same(body.data?.['stream'], [])
            || recordSha256(body) !== r.messageVersion.eventSha256 || end?.type !== 'turn/end'
            || end.data?.turn !== r.turn || !same(end.data?.reason, { kind: 'completed' }))
            return false;
        const span = events.slice(start.seq, end.seq + 1), stepStart = span.filter(e => e.type === 'step/start'), stepEnd = span.filter(e => e.type === 'step/end');
        if (!(start.seq < stepStart[0]?.seq && stepStart[0]?.seq < body.seq && body.seq < stepEnd[0]?.seq && stepEnd[0]?.seq < end.seq)
            || stepStart.length !== 1 || stepEnd.length !== 1 || stepStart[0]?.data?.turn !== r.turn || stepEnd[0]?.data?.turn !== r.turn
            || stepStart[0]?.data?.step !== 1 || stepEnd[0]?.data?.step !== 1
            || span.filter(e => e.type === 'turn/start').length !== 1 || span.filter(e => e.type === 'turn/end').length !== 1
            || span.filter(e => e.type === 'assistant/message').length !== 1 || span.some(e => !['turn/start', 'step/start', 'system/message',
            'assistant/message', 'step/end', 'turn/end'].includes(e.type)))
            return false;
        const folded = deps.projectPrefix(events);
        const valid = folded.nodes.includes(body.seq) && !folded.projectedMessageAt(body.seq)
            && !events.some(e => e.type === 'roleplay/message-edit' && e.data?.['targetSeq'] === body.seq);
        if (valid && prompt)
            prompt.openings.push({ genesis: g, snapshot: prepared.initial,
                canonical: { seq: body.seq, messageId: body.data.message.id, versionSha256: recordSha256(body.data.message),
                    narrativeSha256: sha256(textOf(body.data.message.content)) }, nativeEventRecordSha256: recordSha256(body),
                intent: prepared.schemaVersion === 3 ? { table: 'branch', key: mvuDerivedPreparedKey(prepared.childSessionId),
                    recordSha256: recordSha256(prepared), fieldPointer: '/genesisClosure/intent' }
                    : { table: 'branch', key: fact.intentKey, recordSha256: fact.intentSha256 },
                ...prepared.schemaVersion === 3 ? { historical: {
                        event: { table: 'branch', key: mvuDerivedPreparedKey(prepared.childSessionId),
                            recordSha256: recordSha256(prepared), fieldPointer: '/genesis/initEvent' },
                        head: { table: 'branch', key: mvuDerivedPreparedKey(prepared.childSessionId),
                            recordSha256: recordSha256(prepared), fieldPointer: '/genesis/initHead' }
                    } } : {} });
        return valid;
    }
    function genesisCurrent(prepared, events, seen, subjectSessionId, successor, prompt) {
        if (prepared.genesisFact.kind === 'opening')
            return openingCurrent(prepared, events, prompt);
        if (prepared.genesisFact.kind !== 'derived')
            return false;
        const fact = prepared.genesisFact, raw = deps.branch.get(fact.basisKey);
        const next = frozenPrepared(prepared) ? prepared.sourcePreparedRef : successor, previous = raw && next && readHistorical(raw.prepared.childSessionId, events, next, seen, subjectSessionId, prompt);
        return !!raw && raw.basisSha256 === fact.basisSha256 && !!previous && same(previous, prepared.genesis);
    }
    function validPrepared(input, events, seen, subjectSessionId, successor, prompt) {
        const prepared = data(input);
        exact(prepared, ['schemaVersion', 'encoding', 'operationId', 'anchorSha256', 'parentSessionId', 'childSessionId', 'seedLength',
            'parentInheritedEventCount', 'parentSourceSha256', 'prefixSha256', 'genesis', 'genesisFact', 'initial', 'ledger', 'preparedSha256',
            ...frozenPrepared(prepared) ? ['sourcePreparedRef', 'parentNumericDescriptorSha256', 'prefixClosureRef',
                'forkReservationBinding', 'genesisClosure'] : []]);
        if (frozenPrepared(prepared)) {
            if (!frozenLineage)
                fail('DERIVED_FROZEN_SOURCE_OWNER_UNAVAILABLE');
            const source = frozenLineage.prepared(prepared.childSessionId), binding = prepared.forkReservationBinding, { bindingSha256, ...bindingBody } = binding;
            exact(binding, ['operationId', 'anchor', 'reservation', 'bindingSha256']);
            exact(prepared.prefixClosureRef, ['key', 'sha256', 'closureSha256']);
            if (!same(source.ref, prepared.sourcePreparedRef) || source.frozen.operationId !== prepared.operationId
                || source.frozen.anchorSha256 !== prepared.anchorSha256 || source.frozen.parentSessionId !== prepared.parentSessionId
                || source.frozen.nativeCut.seedLength !== prepared.seedLength
                || source.frozen.nativeCut.parentInheritedEventCount !== prepared.parentInheritedEventCount
                || source.parentSourceSha256 !== prepared.parentSourceSha256
                || prepared.parentNumericDescriptorSha256 !== source.parentSourceSha256
                || binding.operationId !== prepared.operationId || recordSha256(binding.anchor) !== prepared.anchorSha256
                || !same(binding.reservation, { sourceSessionId: prepared.parentSessionId,
                    childSessionId: prepared.childSessionId, seedLength: prepared.seedLength })
                || bindingSha256 !== recordSha256(bindingBody)
                || prepared.prefixClosureRef.key !== prefixClosureKey(prepared.childSessionId, prepared.prefixClosureRef.closureSha256))
                fail('DERIVED_FROZEN_SOURCE_CHANGED');
            if (prepared.genesisFact.kind === 'opening') {
                if (prepared.genesisClosure.kind !== 'opening')
                    fail('DERIVED_OPENING_OWNER_UNPROVEN');
                exact(prepared.genesisClosure, ['kind', 'intent', 'intentSha256']);
                if (prepared.genesisClosure.intentSha256 !== prepared.genesisFact.intentSha256
                    || recordSha256(prepared.genesisClosure.intent) !== prepared.genesisClosure.intentSha256)
                    fail('DERIVED_OPENING_OWNER_UNPROVEN');
            }
            else if (!same(prepared.genesisClosure, prepared.genesisFact))
                fail('DERIVED_PARENT_BASIS_UNPROVEN');
        }
        const { preparedSha256, ...descriptor } = prepared;
        if (!preparedVersion(prepared)
            || ![prepared.parentSessionId, prepared.childSessionId, prepared.operationId].every(id)
            || prepared.parentSessionId === prepared.childSessionId || prepared.seedLength !== events.length
            || !Number.isSafeInteger(prepared.parentInheritedEventCount) || prepared.parentInheritedEventCount < 0
            || prepared.parentInheritedEventCount >= prepared.seedLength
            || deps.readSession(prepared.parentSessionId)?.inheritedEventCount !== prepared.parentInheritedEventCount
            || recordSha256(descriptor) !== preparedSha256
            || prepared.prefixSha256 !== recordSha256(events) || !frozenPrepared(prepared) && !operationCurrent(prepared)
            || !genesisCurrent(prepared, events, seen, subjectSessionId, successor, prompt))
            fail('DERIVED_BASIS_UNPROVEN');
        const g = prepared.genesis;
        let expectedInitial;
        {
            const head = 'initHead' in g ? g.initHead : g.derivedHead, values = 'initEvent' in g ? g.initEvent.plan.values : g.derivedEvent.values, root = 'initEvent' in g ? { initEventId: g.initEvent.eventId, initEventSha256: g.initEvent.eventSha256,
                initHeadSha256: recordSha256(head), planSha256: g.initEvent.plan.planSha256 } : { schemaVersion: 1,
                encoding: 'native-mvu-derived-state-root-v1', derivedEventId: g.derivedEvent.eventId,
                derivedEventSha256: g.derivedEvent.eventSha256, derivedHeadSha256: recordSha256(head), basisSha256: g.derivedEvent.basisSha256 }, descriptor = { schemaVersion: 1, encoding: 'native-mvu-state-snapshot-v1', sessionId: g.sessionId,
                sourceSha256: g.sourceSha256, root, currentHead: head, revision: 1, headSha256: recordSha256(head), values,
                valuesSha256: recordSha256(values) };
            expectedInitial = { ...descriptor, stateSnapshotSha256: recordSha256(descriptor) };
        }
        // The sealed genesis retains its historical Source. The frozen parent
        // descriptor independently owns the Source at this later fork cut.
        if (g.sessionId !== prepared.parentSessionId || !same(prepared.initial, expectedInitial))
            fail('DERIVED_INITIAL_BASIS_INVALID');
        const request = { ownerSessionId: prepared.parentSessionId,
            ownerInheritedEventCount: prepared.parentInheritedEventCount, events, sourceSha256: prepared.parentSourceSha256,
            genesis: prepared.initial };
        let current, facts;
        if (frozenPrepared(prepared)) {
            const closure = deps.branch.get(prepared.prefixClosureRef.key);
            if (!closure || recordSha256(closure) !== prepared.prefixClosureRef.sha256
                || closure.closureSha256 !== prepared.prefixClosureRef.closureSha256)
                fail('DERIVED_PREFIX_CLOSURE_CHANGED');
            if (prompt) {
                const result = ledger.verifyFrozenPromptFacts(request, closure);
                current = result;
                if (result.kind === 'ready')
                    facts = result.facts;
            }
            else
                current = ledger.verifyFrozen(request, closure);
        }
        else if (prompt) {
            const result = ledger.capturePromptFacts(request);
            current = result;
            if (result.kind === 'ready')
                facts = result.facts;
        }
        else
            current = ledger.capture(request);
        if (prompt && current.kind === 'blocked')
            prompt.failure ??= current.code;
        if (current.kind !== 'ready' || !same(current.proof, prepared.ledger))
            fail('DERIVED_TERMINAL_FACTS_CHANGED');
        if (prompt && facts) {
            if (frozenPrepared(prepared)) {
                const { factsSha256: _hash, ...body } = facts, closed = { ...body, inputClosure: Object.freeze({ table: 'branch', key: prepared.prefixClosureRef.key,
                        recordSha256: prepared.prefixClosureRef.sha256, closureSha256: prepared.prefixClosureRef.closureSha256 }) };
                facts = Object.freeze({ ...closed, factsSha256: recordSha256(closed) });
            }
            prompt.prefixes.push(facts);
            prompt.byPrepared.set(prepared.preparedSha256, facts);
        }
        return prepared;
    }
    async function putExact(table, key, value) {
        const before = table.get(key);
        if (before !== undefined && !same(before, value))
            fail('DERIVED_WRITE_CONFLICT');
        if (before === undefined)
            try {
                await table.put(key, data(value));
            }
            catch { /* exact committed readback below */ }
        if (!same(table.get(key), value))
            fail('DERIVED_WRITE_UNCONFIRMED');
    }
    async function putPrefixClosure(childId, closure) {
        const key = prefixClosureKey(childId, closure.closureSha256), before = deps.branch.get(key);
        if (before !== undefined && !same(before, closure))
            fail('DERIVED_WRITE_CONFLICT');
        // captureFrozen already inspected every input and the complete closure
        // budget. A purpose-owned archive must not use the smaller basis clone.
        if (before === undefined)
            try {
                await deps.branch.put(key, structuredClone(closure));
            }
            catch { /* exact readback below */ }
        if (!same(deps.branch.get(key), closure))
            fail('DERIVED_WRITE_UNCONFIRMED');
        return { key, sha256: recordSha256(closure), closureSha256: closure.closureSha256 };
    }
    /** Runs in Native's reservation callback, before child publication. Parent
     * capture has its Source lock; no lock spans Native creation or Agent waits. */
    async function prepare(operation, reservation) {
        if (operation.anchor.openingOnly || reservation.seedLength === 0)
            return;
        await deps.withSourceLock(reservation.sourceSessionId, async () => {
            const owner = deps.session(reservation.sourceSessionId);
            if (!owner || owner.id !== operation.anchor.sourceSessionId || reservation.seedLength !== operation.anchor.expectedSeedLength
                || !id(reservation.childSessionId) || reservation.childSessionId === owner.id)
                fail('DERIVED_RESERVATION_INVALID');
            const existing = deps.branch.get(mvuDerivedPreparedKey(reservation.childSessionId));
            if (existing && frozenPrepared(existing)) {
                const validated = validPrepared(existing, prefix(owner, existing.seedLength), new Set([reservation.childSessionId]), owner.id);
                if (validated.operationId !== operation.operationId || validated.anchorSha256 !== recordSha256(operation.anchor)
                    || validated.parentSessionId !== reservation.sourceSessionId || validated.seedLength !== reservation.seedLength)
                    fail('DERIVED_RESERVATION_INVALID');
                return;
            }
            const g = deps.readGenesis(owner.id);
            // Plain/legacy branches retain their established import/opening contract.
            // A numerical reader can only proceed from an actually verified root.
            if (!g)
                return;
            const initial = deps.state().readGenesisAuthority(owner.id);
            if (initial.kind !== 'ready')
                fail(initial.code);
            const events = prefix(owner, reservation.seedLength), sourceSha256 = deps.readSourceSha256(owner.id), prefixSha256 = recordSha256(events);
            const source = frozenLineage?.prepared(reservation.childSessionId);
            if (source) {
                if (source.frozen.operationId !== operation.operationId || source.frozen.anchorSha256 !== recordSha256(operation.anchor)
                    || source.frozen.parentSessionId !== owner.id || source.frozen.nativeCut.seedLength !== reservation.seedLength
                    || source.frozen.nativeCut.parentInheritedEventCount !== owner.inheritedEventCount
                    || source.frozen.nativeCut.prefixSha256 !== prefixSha256 || source.parentSourceSha256 !== sourceSha256
                    || !same(deps.readSourceDescriptor(owner.id), source.parentDescriptor))
                    fail('DERIVED_FROZEN_SOURCE_CHANGED');
            }
            const request = { ownerSessionId: owner.id, ownerInheritedEventCount: owner.inheritedEventCount,
                events: events, sourceSha256, genesis: initial.snapshot }, frozen = source ? ledger.captureFrozen(request) : undefined, captured = frozen ?? ledger.capture(request);
            if (captured.kind !== 'ready')
                fail(captured.code);
            const prior = 'initEvent' in g ? openingFact(g) : (() => {
                const basis = deps.branch.get(mvuDerivedBasisKey(owner.id));
                if (!basis)
                    fail('DERIVED_PARENT_BASIS_UNPROVEN');
                return { kind: 'derived', basisKey: mvuDerivedBasisKey(owner.id), basisSha256: basis.basisSha256 };
            })();
            const fields = {
                operationId: operation.operationId, anchorSha256: recordSha256(operation.anchor), parentSessionId: owner.id,
                childSessionId: reservation.childSessionId, seedLength: reservation.seedLength,
                parentInheritedEventCount: owner.inheritedEventCount, parentSourceSha256: sourceSha256,
                prefixSha256, genesis: g, genesisFact: prior, initial: initial.snapshot
            };
            if (source) {
                if (!frozen || frozen.kind !== 'ready')
                    fail('DERIVED_PREFIX_CLOSURE_CHANGED');
                const prefixClosureRef = await putPrefixClosure(reservation.childSessionId, frozen.closure);
                frozen.assertCurrent();
                const bindingBody = { operationId: operation.operationId, anchor: data(operation.anchor), reservation: data(reservation) }, forkReservationBinding = { ...bindingBody, bindingSha256: recordSha256(bindingBody) }, genesisClosure = prior.kind === 'opening' ? { kind: 'opening',
                    intent: data(deps.branch.get(prior.intentKey)), intentSha256: prior.intentSha256 } : prior, version = { schemaVersion: 3, encoding: 'native-mvu-derived-prepared-v3' }, body = { ...version, ...fields,
                    ledger: captured.proof, sourcePreparedRef: source.ref, parentNumericDescriptorSha256: source.parentSourceSha256,
                    prefixClosureRef, forkReservationBinding, genesisClosure };
                if (deps.readSourceSha256(owner.id) !== sourceSha256
                    || !same(deps.readSourceDescriptor(owner.id), source.parentDescriptor))
                    fail('DERIVED_FROZEN_SOURCE_CHANGED');
                await putExact(deps.branch, mvuDerivedPreparedKey(reservation.childSessionId), { ...body, preparedSha256: recordSha256(body) });
                frozen.assertCurrent();
                return;
            }
            const body = captured.proof.schemaVersion === 1
                ? { schemaVersion: 1, encoding: 'native-mvu-derived-prepared-v1', ...fields, ledger: captured.proof }
                : { schemaVersion: 2, encoding: 'native-mvu-derived-prepared-v2', ...fields, ledger: captured.proof };
            await putExact(deps.branch, mvuDerivedPreparedKey(reservation.childSessionId), { ...body, preparedSha256: recordSha256(body) });
        });
    }
    function sourceMatchesGenesis(basis) {
        const g = basis.prepared.genesis, original = basis.source.originalImport;
        if ('initEvent' in g) {
            const source = g.initEvent.plan.identity.source;
            return source.sourceRecordSessionId === original.ownerSessionId && source.importId === original.importId
                && source.rawSha256 === original.rawSha256 && source.normalizedSha256 === original.normalizedSha256
                && source.coverageSha256 === original.coverageSha256 && source.transactionId === original.transactionId;
        }
        const fact = basis.prepared.genesisFact;
        const parent = fact.kind === 'derived' ? deps.branch.get(fact.basisKey) : undefined;
        return !!parent && same(parent.source.originalImport, original);
    }
    function historicalSource(source, successor, subjectSessionId) {
        if (successor.encoding === 'native-tavern-source-inheritance-frozen-ref-v1')
            return frozenLineage?.historicalPrepared(source, successor, subjectSessionId) === true;
        if (successor.schemaVersion !== 1)
            return frozenLineage?.historical(source, successor, subjectSessionId) === true;
        return source.schemaVersion === 1 && lineage.historical(source, successor);
    }
    function sourceReadable(source, mode) {
        if (source.schemaVersion !== 1)
            return (mode === 'current' ? frozenLineage?.current(source)
                : mode === 'completed' ? frozenLineage?.completedOrigin(source) : frozenLineage?.verifyDenialBindingFacts(source)) === true;
        return mode === 'current' ? lineage.current(source)
            : mode === 'completed' ? lineage.completedOrigin(source) : lineage.verifyDenialBindingFacts(source);
    }
    /** The descendant's actual Source anchors the chain. Older sources are
     * checked against the next generation and Native headers, not today's
     * ancestor pointer, context, state head or retained Agent. The live subject
     * stays fixed while sid follows each historical generation. */
    function readHistorical(sid, inherited, successor, seen, subjectSessionId, prompt) {
        try {
            if (seen.size >= 32 || seen.has(sid))
                return;
            seen.add(sid);
            const raw = deps.branch.get(mvuDerivedBasisKey(sid));
            if (!raw)
                return;
            const basis = data(raw);
            exact(basis, ['schemaVersion', 'encoding', 'prepared', 'source', 'basisSha256']);
            const { basisSha256, ...body } = basis;
            if (!basisVersion(basis) || recordSha256(body) !== basisSha256
                || basis.prepared.childSessionId !== sid || !same(deps.branch.get(mvuDerivedPreparedKey(sid)), basis.prepared)
                || !historicalSource(basis.source, successor, subjectSessionId) || basis.source.parentSourceSha256 !== basis.prepared.parentSourceSha256
                || basis.source.parentSessionId !== basis.prepared.parentSessionId || basis.source.childSessionId !== sid
                || basis.source.expectedSeedLength !== basis.prepared.seedLength || !sourceMatchesGenesis(basis)
                || basis.prepared.seedLength > inherited.length)
                return;
            const events = inherited.slice(0, basis.prepared.seedLength);
            validPrepared(basis.prepared, events, seen, subjectSessionId, basis.source, prompt);
            const g = generated(basis);
            if (!same(deps.status.get(mvuDerivedEventKey(sid)), g.derivedEvent)
                || !same(deps.status.get(mvuDerivedHeadKey(sid)), g.derivedHead))
                return;
            if (prompt)
                collectPromptLayer(basis, g, prompt);
            return data(g);
        }
        catch (error) {
            if (prompt && error instanceof Error && /^(PROMPT_NUMERICAL|DERIVED|SOURCE)_[A-Z_]+$/.test(error.message)) {
                prompt.failure ??= error.message;
            }
            return undefined;
        }
    }
    function readClosedGenesis(sid, mode, seen = new Set(), prompt) {
        try {
            if (seen.size >= 32 || seen.has(sid))
                return;
            seen.add(sid);
            const session = deps.session(sid), raw = deps.branch.get(mvuDerivedBasisKey(sid));
            if (!session || !raw)
                return;
            const basis = data(raw);
            exact(basis, ['schemaVersion', 'encoding', 'prepared', 'source', 'basisSha256']);
            const { basisSha256, ...body } = basis;
            if (!basisVersion(basis) || recordSha256(body) !== basisSha256
                || basis.prepared.childSessionId !== sid || !same(deps.branch.get(mvuDerivedPreparedKey(sid)), basis.prepared)
                || !sourceReadable(basis.source, mode)
                || basis.source.parentSourceSha256 !== basis.prepared.parentSourceSha256
                || basis.source.parentSessionId !== basis.prepared.parentSessionId || basis.source.childSessionId !== sid
                || basis.source.expectedSeedLength !== basis.prepared.seedLength || !sourceMatchesGenesis(basis))
                return;
            validPrepared(basis.prepared, prefix(session, basis.prepared.seedLength), seen, sid, basis.source, prompt);
            const g = generated(basis);
            if (!same(deps.status.get(mvuDerivedEventKey(sid)), g.derivedEvent)
                || !same(deps.status.get(mvuDerivedHeadKey(sid)), g.derivedHead))
                return;
            if (prompt)
                collectPromptLayer(basis, g, prompt);
            return data(g);
        }
        catch (error) {
            if (prompt && error instanceof Error && /^(PROMPT_NUMERICAL|DERIVED|SOURCE)_[A-Z_]+$/.test(error.message)) {
                prompt.failure ??= error.message;
            }
            return undefined;
        }
    }
    /** A changed current Source cannot erase the immutable numerical root's denial
     * identity. Expose neither values nor a VerifiedGenesis to an authority reader. */
    function readDenialBasis(sid) {
        const genesis = readClosedGenesis(sid, 'denial'), session = deps.session(sid);
        if (!genesis || !session || !Number.isSafeInteger(session.inheritedEventCount))
            return;
        const event = genesis.derivedEvent, head = genesis.derivedHead;
        return { root: { schemaVersion: 1, encoding: 'native-mvu-derived-state-root-v1',
                derivedEventId: event.eventId, derivedEventSha256: event.eventSha256,
                derivedHeadSha256: recordSha256(head), basisSha256: event.basisSha256 }, editFloorSeq: session.inheritedEventCount };
    }
    /** Only successful original closed-prefix validation can populate a layer.
     * Its source is bound to the actual successor, not today's ancestor Source. */
    function collectPromptLayer(basis, g, prompt) {
        const prepared = basis.prepared, facts = prompt.byPrepared.get(prepared.preparedSha256);
        if (!facts)
            fail('PROMPT_NUMERICAL_PREFIX_UNAVAILABLE');
        const operation = frozenPrepared(prepared) ? undefined : data(deps.branch.get(`fork-op-${prepared.operationId}`));
        prompt.layers.push({ parentSessionId: prepared.parentSessionId, childSessionId: prepared.childSessionId, source: basis.source,
            basis: { table: 'branch', key: mvuDerivedBasisKey(g.sessionId), recordSha256: recordSha256(basis), basisSha256: basis.basisSha256 },
            prepared: { table: 'branch', key: mvuDerivedPreparedKey(g.sessionId), recordSha256: recordSha256(prepared),
                preparedSha256: prepared.preparedSha256 },
            derivedEvent: { table: 'status', key: mvuDerivedEventKey(g.sessionId), recordSha256: recordSha256(g.derivedEvent) },
            derivedHead: { table: 'status', key: mvuDerivedHeadKey(g.sessionId), recordSha256: recordSha256(g.derivedHead) },
            operation: frozenPrepared(prepared) ? { table: 'branch', key: mvuDerivedPreparedKey(prepared.childSessionId),
                recordSha256: recordSha256(prepared), fieldPointer: '/forkReservationBinding' }
                : { table: 'branch', key: `fork-op-${prepared.operationId}`, recordSha256: recordSha256(operation) },
            prefixFactsSha256: facts.factsSha256, ledgerProofSha256: prepared.ledger.proofSha256,
            parentInheritedEventCount: prepared.parentInheritedEventCount, inheritedPrefixLength: prepared.seedLength,
            historyPrefixSha256: prepared.prefixSha256 });
    }
    function promptMessagesCurrent(session, facts) {
        const events = eventsOf(session);
        if (events.some((event, index) => event.seq !== index))
            return false;
        const surface = deps.projectPrefix(events);
        for (const row of [...facts.openingPublications, ...facts.storyPublications]) {
            const canonical = row.canonical, event = events[canonical.seq];
            const message = surface.projectedMessageAt(canonical.seq) ?? event?.data?.message;
            if (!surface.nodes.includes(canonical.seq) || event?.type !== 'assistant/message' || !message
                || message.id !== canonical.messageId || recordSha256(message) !== canonical.versionSha256
                || sha256(textOf(message.content)) !== canonical.narrativeSha256)
                return false;
        }
        return true;
    }
    function promptInheritedData(sid, session) {
        if (deps.session(sid) !== session)
            fail('PROMPT_NUMERICAL_SESSION_CHANGED');
        const prompt = promptCollection(), g = readClosedGenesis(sid, 'completed', new Set(), prompt);
        const layer = prompt.layers.find(row => row.childSessionId === sid);
        if (!g || !layer)
            fail(prompt.failure ?? 'PROMPT_NUMERICAL_INHERITED_UNAVAILABLE');
        const input = { childSessionId: sid, genesis: g, source: layer.source,
            layers: prompt.layers, prefixes: prompt.prefixes, openings: prompt.openings }, facts = formatInheritedMvuPromptFactsV1(input);
        if (deps.session(sid) !== session || !promptMessagesCurrent(session, facts))
            fail('PROMPT_NUMERICAL_MESSAGE_CHANGED');
        return facts;
    }
    function capturePromptInheritedFacts(sid) {
        try {
            const session = deps.session(sid);
            if (!session)
                fail('PROMPT_NUMERICAL_SESSION_UNAVAILABLE');
            const data = promptInheritedData(sid, session);
            return Object.freeze({ kind: 'ready', data });
        }
        catch (error) {
            return { kind: 'unavailable', code: error instanceof MvuPromptFactsRefusal ? error.code :
                    error instanceof Error && /^(PROMPT_NUMERICAL|DERIVED|PREFIX|NUMERICAL|LEDGER|STATE|WORK|TERMINAL|SOURCE|MVU_PLAYER|PREPARATION|PHASE_BC)_[A-Z_]+$/.test(error.message)
                        ? error.message : 'PROMPT_NUMERICAL_INHERITED_UNAVAILABLE' };
        }
    }
    async function commit(operation, child) {
        const raw = deps.branch.get(mvuDerivedPreparedKey(child.id));
        if (raw === undefined)
            return;
        await deps.withSourceLock(child.id, async () => {
            const existing = deps.branch.get(mvuDerivedBasisKey(child.id));
            if (existing !== undefined) {
                if (!readClosedGenesis(child.id, 'current'))
                    fail('DERIVED_READY_INVALID');
                return;
            }
            const candidate = data(raw);
            const source = frozenPrepared(candidate)
                ? frozenLineage?.capture(child.id, candidate.sourcePreparedRef)
                : lineage.capture(candidate.parentSessionId, child.id, child.inheritedEventCount);
            if (!source)
                fail('DERIVED_FROZEN_SOURCE_OWNER_UNAVAILABLE');
            const prepared = validPrepared(candidate, prefix(child, child.inheritedEventCount), new Set([child.id]), child.id, source);
            if (prepared.operationId !== operation.operationId)
                fail('DERIVED_OPERATION_MISMATCH');
            if (!operationCurrent(prepared))
                fail('DERIVED_OPERATION_MISMATCH');
            if (source.parentSourceSha256 !== prepared.parentSourceSha256)
                fail('DERIVED_PARENT_SOURCE_CHANGED');
            let basis;
            if (frozenPrepared(prepared)) {
                if (source.schemaVersion !== 2)
                    fail('DERIVED_FROZEN_SOURCE_OWNER_UNAVAILABLE');
                const descriptor = { schemaVersion: 3, encoding: 'native-mvu-derived-basis-v3', prepared, source };
                basis = { ...descriptor, basisSha256: recordSha256(descriptor) };
            }
            else {
                if (source.schemaVersion !== 1)
                    fail('DERIVED_FROZEN_SOURCE_OWNER_UNAVAILABLE');
                if (prepared.schemaVersion === 1) {
                    const descriptor = { schemaVersion: 1, encoding: 'native-mvu-derived-basis-v1', prepared, source };
                    basis = { ...descriptor, basisSha256: recordSha256(descriptor) };
                }
                else {
                    const descriptor = { schemaVersion: 2, encoding: 'native-mvu-derived-basis-v2', prepared, source };
                    basis = { ...descriptor, basisSha256: recordSha256(descriptor) };
                }
            }
            const g = generated(basis);
            await putExact(deps.status, mvuDerivedEventKey(child.id), g.derivedEvent);
            await putExact(deps.status, mvuDerivedHeadKey(child.id), g.derivedHead);
            if (!operationCurrent(prepared))
                fail('DERIVED_OPERATION_MISMATCH');
            await putExact(deps.branch, mvuDerivedBasisKey(child.id), basis);
            if (!readClosedGenesis(child.id, 'current'))
                fail('DERIVED_READY_UNCONFIRMED');
        });
    }
    return { prepare, commit, readGenesis: (sid) => readClosedGenesis(sid, 'completed'), readDenialBasis, capturePromptInheritedFacts,
        required: (sid) => deps.branch.get(mvuDerivedPreparedKey(sid)) !== undefined
            || deps.branch.get(mvuDerivedBasisKey(sid)) !== undefined };
}
