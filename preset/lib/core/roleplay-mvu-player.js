// Generated from runtime/alpha3/src/core/roleplay-mvu-player.ts; edit the TypeScript source.
/** Explicit player replacements own a Native maintenance reservation and one
 * Source-lock lease. Persisted operation facts can confirm an old result but
 * never create a replacement lease or authorize automatic cold publication. */
import { recordSha256 } from './roleplay-data.js';
import { recordsAtPrefix } from './roleplay-storage.js';
import { mvuStateSettlementKey } from './roleplay-mvu-state.js';
import { readMvuPlayerRequest, readMvuPlayerOperation, readMvuPlayerOperationFacts, cloneMvuPlayerData, mvuPlayerOperationKey, mvuPlayerCompletionKey, mvuPlayerRefusalKey, mvuPlayerIntentFor, verifyMvuPlayerMarker } from './roleplay-mvu-player-facts.js';
const same = (a, b) => recordSha256(a) === recordSha256(b);
const codeOf = (error) => error instanceof Error && /^[A-Z0-9_]+$/.test(error.message) ? error.message : 'MVU_PLAYER_WRITE_UNKNOWN';
export function createRoleplayMvuPlayer(deps) {
    const leases = new Map(), tokens = new WeakMap();
    const events = (session) => session.snapshotEvents();
    const markerFor = (operation, session) => events(session).find(event => event.type === deps.markers.eventType && event.data.operationId === operation.operationId && event.data.sessionId === session.id);
    const fullFacts = (operation, session) => {
        const marker = markerFor(operation, session);
        if (!marker)
            throw Error('MVU_PLAYER_MARKER_UNPROVEN');
        return readMvuPlayerOperationFacts({ branch: deps.branch, status: deps.status, events: events(session), sessionId: session.id,
            sourceSha256: operation.base.sourceSha256, marker, verifySettlementFacts: deps.state().verifyConsumedManualSettlementFacts });
    };
    function refused(operation, session) {
        const raw = deps.branch.get(mvuPlayerRefusalKey(session.id, operation.operationId));
        if (!raw)
            return false;
        const record = cloneMvuPlayerData(raw);
        const { refusalSha256, ...body } = record;
        return Object.keys(record).sort().join(',') === 'code,encoding,operationId,operationSha256,refusalSha256,schemaVersion,sessionId'
            && record.schemaVersion === 1 && record.encoding === 'native-mvu-player-operation-refused-v1'
            && record.sessionId === session.id && record.operationId === operation.operationId
            && record.operationSha256 === operation.operationSha256 && /^[A-Z0-9_]+$/.test(record.code)
            && refusalSha256 === recordSha256(body) && !markerFor(operation, session)
            && ![...recordsAtPrefix(deps.status, `${session.id}__mvu-state-settlement-`)]
                .some(([, row]) => row?.intent?.operation?.key === mvuPlayerOperationKey(session.id, operation.operationId));
    }
    function manualGate(sid, allowedIntent) {
        try {
            const session = deps.session(sid);
            if (!session)
                return 'MVU_PLAYER_SESSION_INACTIVE';
            const prefix = `${sid}__mvu-player-`, rows = [...recordsAtPrefix(deps.branch, prefix)];
            if (rows.length > 4096)
                return 'OWNED_PARTIAL_OR_ORPHAN';
            const operations = rows.filter(([key]) => key.startsWith(`${prefix}operation-`));
            for (const [key, raw] of operations) {
                const op = readMvuPlayerOperation(raw);
                if (op.sessionId !== sid || key !== mvuPlayerOperationKey(sid, op.operationId))
                    return 'OWNED_PARTIAL_OR_ORPHAN';
                const lease = leases.get(sid);
                if (allowedIntent && lease?.intent && same(allowedIntent, lease.intent) && checkManualPermission(lease.token, allowedIntent, 'before-write')
                    && allowedIntent.operation.key === key && allowedIntent.operation.sha256 === op.operationSha256)
                    continue;
                if (deps.branch.get(mvuPlayerRefusalKey(sid, op.operationId))) {
                    if (!refused(op, session) || deps.branch.get(mvuPlayerCompletionKey(sid, op.operationId)))
                        return 'OWNED_PARTIAL_OR_ORPHAN';
                    continue;
                }
                try {
                    fullFacts(op, session);
                }
                catch {
                    return 'MVU_PLAYER_PENDING';
                }
            }
            for (const [key] of rows.filter(([key]) => !key.startsWith(`${prefix}operation-`))) {
                const match = key.match(new RegExp(`^${sid}__mvu-player-(?:complete|refused)-([a-zA-Z0-9_-]+)$`));
                if (!match || !operations.some(([opKey]) => opKey === mvuPlayerOperationKey(sid, match[1])))
                    return 'OWNED_PARTIAL_OR_ORPHAN';
            }
            for (const event of events(session)) {
                if (event.type !== deps.markers.eventType || event.data.sessionId !== sid)
                    continue;
                if (!operations.some(([key]) => key === mvuPlayerOperationKey(sid, event.data.operationId)))
                    return 'OWNED_PARTIAL_OR_ORPHAN';
            }
        }
        catch {
            return 'READ_OR_PERMISSION_UNKNOWN';
        }
    }
    function busy(session) {
        try {
            if (!deps.active(session) || deps.session(session.id) !== session)
                return 'MVU_PLAYER_SESSION_INACTIVE';
            const agent = deps.agent(session);
            if (!agent || agent.session !== session || typeof agent.runMaintenance !== 'function')
                return 'READ_OR_PERMISSION_UNKNOWN';
            if (leases.has(session.id) || agent.status !== 'idle' || agent.inbox.nextTurn.length || agent.inbox.nextStep.length)
                return 'MVU_PLAYER_BUSY';
            const completion = agent.lookupInputCompletion(), stop = agent.lookupInputStop();
            if (!['none', 'settled'].includes(completion.status) || !['none', 'acknowledged'].includes(stop.status))
                return 'MVU_PLAYER_BUSY';
        }
        catch {
            return 'READ_OR_PERMISSION_UNKNOWN';
        }
    }
    function observe(sid) {
        const session = deps.session(sid), observedNativeSeq = session?.snapshotEvents().at(-1)?.seq ?? -1;
        const basis = { schemaVersion: 1, sessionId: sid, observedNativeSeq };
        if (!session)
            return { ...basis, kind: 'unknown', code: 'MVU_PLAYER_SESSION_INACTIVE', canEdit: false };
        try {
            const actual = deps.state().readNumericalObservation(sid);
            if (actual.kind !== 'ready')
                return { ...basis, kind: 'blocked', code: actual.code, canEdit: false };
            const editBlockCode = busy(session);
            return { ...basis, kind: 'ready', snapshot: actual.snapshot, displayUpdates: actual.displayUpdates,
                canEdit: !editBlockCode, ...(editBlockCode ? { editBlockCode } : {}) };
        }
        catch {
            return { ...basis, kind: 'unknown', code: 'READ_OR_PERMISSION_UNKNOWN', canEdit: false };
        }
    }
    function verifyStoredManualIntent(intent) {
        try {
            const session = deps.session(intent.sessionId);
            if (!session)
                return false;
            const operation = readMvuPlayerOperation(deps.branch.get(intent.operation.key)), marker = markerFor(operation, session);
            if (!marker || intent.operation.key !== mvuPlayerOperationKey(intent.sessionId, intent.operationId))
                return false;
            verifyMvuPlayerMarker(operation, marker, events(session));
            return same(mvuPlayerIntentFor(operation, marker), intent);
        }
        catch {
            return false;
        }
    }
    function checkManualPermission(token, intent, _phase) {
        try {
            const lease = tokens.get(token);
            if (!lease || leases.get(intent.sessionId) !== lease || lease.revoked || !lease.inSourceLock || !lease.markerFlushed
                || !lease.signal || lease.signal.aborted || !lease.intent || !same(intent, lease.intent)
                || deps.session(intent.sessionId) !== lease.session || deps.agent(lease.session) !== lease.agent
                || !deps.active(lease.session) || deps.sourceSha256(intent.sessionId) !== intent.sourceSha256
                || recordSha256(lease.agent.lookupInputStop()) !== lease.stopSha256)
                return false;
            if (lease.callerCurrent && !lease.callerCurrent())
                return false;
            if (!verifyStoredManualIntent(intent))
                return false;
            // Inbox insertion may be latched behind maintenance. No turn, edit or
            // competing log mutation may appear after this operation's marker.
            return events(lease.session).slice(intent.marker.seq + 1).every(event => event.type === 'agent/inbox/spliced'
                && (event.data.removedCount ?? 0) === 0 && Array.isArray(event.data.inserted) && event.data.inserted.length > 0);
        }
        catch {
            return false;
        }
    }
    async function putExact(key, value) {
        const raw = deps.branch.get(key), existing = raw === undefined ? undefined : cloneMvuPlayerData(raw);
        if (existing && !same(existing, value))
            throw Error('MVU_PLAYER_OPERATION_CONFLICT');
        if (!existing) {
            try {
                await deps.branch.put(key, value);
            }
            catch { /* Exact readback distinguishes a lost write ACK from absence. */ }
        }
        const actual = deps.branch.get(key);
        if (actual === undefined || !same(cloneMvuPlayerData(actual), value))
            throw Error('MVU_PLAYER_WRITE_UNKNOWN');
    }
    function completionFor(op, intent, settlement) {
        const body = { schemaVersion: 1, encoding: 'native-mvu-player-operation-complete-v1',
            sessionId: op.sessionId, operationId: op.operationId, operation: intent.operation, marker: intent.marker,
            intentSha256: intent.intentSha256, settlement: { key: mvuStateSettlementKey(op.sessionId, intent.intentSha256), sha256: recordSha256(settlement) },
            outcome: settlement.outcome };
        return { ...body, completionSha256: recordSha256(body) };
    }
    function response(request, outcome, replayed, code) {
        return { ok: !code, numericalState: observe(request.sessionId), operation: { operationId: request.operationId,
                payloadSha256: recordSha256(request), outcome, replayed }, ...(code ? { code, error: code } : {}) };
    }
    function currentBase(request) {
        const actual = deps.state().readNumericalAuthority(request.sessionId), e = request.expected;
        if (actual.kind !== 'ready')
            throw Error(actual.code);
        const base = actual.snapshot;
        if (base.sourceSha256 !== e.sourceSha256 || !same(base.root, e.root) || base.revision !== e.revision
            || base.headSha256 !== e.headSha256 || base.valuesSha256 !== e.valuesSha256 || base.stateSnapshotSha256 !== e.stateSnapshotSha256) {
            throw Error('MVU_PLAYER_STALE_BASE');
        }
        return base;
    }
    async function submit(input, callerCurrent) {
        let request;
        try {
            const parsed = readMvuPlayerRequest(input);
            if (parsed.action !== 'replace-values')
                throw Error('MVU_PLAYER_ENVELOPE_OWNER_UNAVAILABLE');
            request = parsed;
        }
        catch (error) {
            const code = codeOf(error);
            return { ok: false, code, error: code };
        }
        if (request.target)
            return { ok: false, code: 'MVU_PLAYER_MESSAGE_TARGET_UNPROVEN', error: 'MVU_PLAYER_MESSAGE_TARGET_UNPROVEN' };
        const writeBlock = deps.writeBlockCode?.(request.sessionId);
        if (writeBlock)
            return response(request, 'unknown', false, writeBlock);
        const session = deps.session(request.sessionId);
        if (!session)
            return response(request, 'unknown', false, 'MVU_PLAYER_SESSION_INACTIVE');
        const opKey = mvuPlayerOperationKey(session.id, request.operationId), old = deps.branch.get(opKey);
        let previous;
        try {
            if (old) {
                previous = readMvuPlayerOperation(old);
                if (!same(previous.request, request))
                    return response(request, 'unknown', false, 'MVU_PLAYER_OPERATION_CONFLICT');
                if (refused(previous, session)) {
                    const refusal = deps.branch.get(mvuPlayerRefusalKey(session.id, request.operationId));
                    return response(request, 'unknown', true, refusal.code);
                }
                try {
                    return response(request, fullFacts(previous, session).settlement.outcome, true);
                }
                catch { /* Explicit retry may only confirm complete old facts. */ }
            }
            const block = busy(session);
            if (block)
                return response(request, 'unknown', false, block);
            if (!previous && manualGate(session.id))
                return response(request, 'unknown', false, manualGate(session.id));
            const agent = deps.agent(session);
            const done = Promise.withResolvers();
            const token = {}, lease = { session, agent, token, request, stopSha256: recordSha256(agent.lookupInputStop()),
                inSourceLock: false, markerFlushed: false, revoked: false, released: done.promise, release: () => done.resolve(),
                ...(callerCurrent ? { callerCurrent } : {}) };
            leases.set(session.id, lease);
            tokens.set(token, lease);
            try {
                // runMaintenance synchronously rejects both running and another
                // maintenance owner; status='idle' is only a UI observation.
                return await agent.runMaintenance(async (signal) => {
                    lease.signal = signal;
                    return deps.withSourceLock(session.id, async () => {
                        lease.inSourceLock = true;
                        let op = previous, marker = op && markerFor(op, session);
                        try {
                            signal.throwIfAborted();
                            if (!deps.active(session) || deps.session(session.id) !== session || deps.agent(session) !== agent)
                                throw Error('MVU_PLAYER_SESSION_INACTIVE');
                            if (op) {
                                if (!marker)
                                    throw Error('MVU_PLAYER_PENDING');
                                verifyMvuPlayerMarker(op, marker, events(session));
                                if (!await deps.flush(session))
                                    throw Error('MVU_PLAYER_WRITE_UNKNOWN');
                                signal.throwIfAborted();
                                const intent = mvuPlayerIntentFor(op, marker), settlement = deps.status.get(mvuStateSettlementKey(session.id, intent.intentSha256));
                                if (!deps.state().verifyConsumedManualSettlementFacts({ intent, base: op.base, replacement: intent.replacement, settlement })) {
                                    throw Error('MVU_PLAYER_PENDING');
                                }
                                await putExact(mvuPlayerCompletionKey(session.id, op.operationId), completionFor(op, intent, settlement));
                                fullFacts(op, session);
                                return response(request, settlement.outcome, true);
                            }
                            if (callerCurrent && !callerCurrent())
                                throw Error('MVU_PLAYER_CALLER_CHANGED');
                            const base = currentBase(request);
                            if (events(session).at(-1)?.seq !== request.expected.observedNativeSeq)
                                throw Error('MVU_PLAYER_STALE_NATIVE');
                            const body = { schemaVersion: 1, encoding: 'native-mvu-player-operation-v1', sessionId: session.id,
                                operationId: request.operationId, request, requestSha256: recordSha256(request), base };
                            op = { ...body, operationSha256: recordSha256(body) };
                            await putExact(opKey, op);
                            signal.throwIfAborted();
                            if (deps.sourceSha256(session.id) !== base.sourceSha256)
                                throw Error('SOURCE_CHANGED');
                            if (callerCurrent && !callerCurrent())
                                throw Error('MVU_PLAYER_CALLER_CHANGED');
                            marker = deps.markers.append(session, { schemaVersion: 1, encoding: 'native-mvu-player-edit-marker-v1',
                                sessionId: session.id, operationId: request.operationId, requestSha256: op.requestSha256,
                                operationSha256: op.operationSha256, sourceSha256: base.sourceSha256, rootSha256: recordSha256(base.root),
                                baseSnapshotSha256: base.stateSnapshotSha256, replacementValuesSha256: recordSha256(request.values),
                                observedNativeSeq: request.expected.observedNativeSeq });
                            if (!await deps.flush(session))
                                throw Error('MVU_PLAYER_WRITE_UNKNOWN');
                            lease.markerFlushed = true;
                            lease.intent = mvuPlayerIntentFor(op, marker);
                            if (!checkManualPermission(token, lease.intent, 'before-write'))
                                throw Error('MVU_PLAYER_WRITE_UNKNOWN');
                            const published = await deps.state().publishManual({ token, intent: lease.intent, base, replacement: lease.intent.replacement });
                            if (published.kind !== 'acknowledged')
                                throw Error('MVU_PLAYER_WRITE_UNKNOWN');
                            await putExact(mvuPlayerCompletionKey(session.id, op.operationId), completionFor(op, lease.intent, published.settlement));
                            if (!checkManualPermission(token, lease.intent, 'after-settlement'))
                                throw Error('MVU_PLAYER_WRITE_UNKNOWN');
                            fullFacts(op, session);
                            return response(request, published.settlement.outcome, false);
                        }
                        catch (error) {
                            const code = codeOf(error);
                            // A positively observed pre-marker refusal leaves no numerical
                            // mutation. Preserve it; never erase an ambiguous/partial write.
                            let ownsStoredOperation = false;
                            if (op)
                                try {
                                    ownsStoredOperation = same(readMvuPlayerOperation(deps.branch.get(opKey)), op);
                                }
                                catch { /* No owned durable descriptor. */ }
                            if (op && ownsStoredOperation && !markerFor(op, session)) {
                                const body = { schemaVersion: 1, encoding: 'native-mvu-player-operation-refused-v1',
                                    sessionId: session.id, operationId: op.operationId, operationSha256: op.operationSha256, code };
                                try {
                                    await putExact(mvuPlayerRefusalKey(session.id, op.operationId), { ...body, refusalSha256: recordSha256(body) });
                                }
                                catch { /* Fail closed through pending operation. */ }
                            }
                            return response(request, 'unknown', !!previous, marker ? 'MVU_PLAYER_WRITE_UNKNOWN' : code);
                        }
                        finally {
                            lease.inSourceLock = false;
                        }
                    });
                });
            }
            finally {
                lease.revoked = true;
                leases.delete(session.id);
                lease.release();
            }
        }
        catch (error) {
            return response(request, 'unknown', !!previous, codeOf(error));
        }
    }
    async function awaitMutationBarrier(session, signal) {
        while (leases.has(session.id)) {
            signal.throwIfAborted();
            const lease = leases.get(session.id);
            await new Promise((resolve, reject) => {
                const abort = () => reject(signal.reason ?? Error('MVU_PLAYER_CANCELLED'));
                signal.addEventListener('abort', abort, { once: true });
                lease.released.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
                if (signal.aborted)
                    abort();
            });
        }
        signal.throwIfAborted();
    }
    function onMutationStop(session, _notice) {
        const lease = leases.get(session.id);
        if (lease)
            lease.revoked = true;
    }
    return { observe, submit, manualGate, verifyStoredManualIntent, checkManualPermission, awaitMutationBarrier,
        // Only a live reservation is waitable. Durable numerical refusals remain
        // part of Source.observe and may allow a normal management explanation.
        mutationBlockCode: (session) => leases.has(session.id) ? 'MVU_PLAYER_BUSY' : undefined, onMutationStop };
}
