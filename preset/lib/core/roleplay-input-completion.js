// Generated from runtime/alpha3/src/core/roleplay-input-completion.ts; edit the TypeScript source.
/** One original Native work's terminal ledger. Owner writes are short; the
 * numerical/management publisher runs after that queue has been released. */
import { isDeepStrictEqual } from 'node:util';
import { recordSha256 } from './roleplay-data.js';
import { createRoleplayInputTerminal } from './roleplay-input-terminal.js';
export function schemaCompletionRef(plan) {
    return { kind: 'schema-reference', planSha256: plan.planSha256,
        realmEpoch: plan.realmEpoch, nativeCut: plan.initialCut.nativeCut };
}
// A question admitted while a numerical story is active may end as a
// management reply. Its original Native receipt is the only terminal effect.
export function managementReply(scope) {
    return { schemaVersion: 1, disposition: 'management-only', numericalEffect: 'none', turnEndSha256: scope.receipt.turnEndSha256 };
}
export function matchesManagementReply(scope, descriptor, settlement) {
    return isDeepStrictEqual(descriptor, managementReply(scope)) && isDeepStrictEqual(descriptor, settlement);
}
/** A frozen parent owns the settled row and end even if no Agent is open.
 * An import transition cannot stand in for an answered management question. */
export function isInheritedManagementReply(row, work, end) {
    const { scope, plan } = row;
    return plan.kind === 'management-transition' && !scope.transition && !work.transition && work.status === 'active' && !work.stop
        && scope.currency.preparationId === work.preparationId && isDeepStrictEqual(work.checkpoint, scope.receipt.checkpoint)
        && end?.type === 'turn/end' && end.data.reason.kind === 'completed' && end.data.turn === scope.receipt.checkpoint.actualTurn
        && end.seq === scope.receipt.turnEndSeq && recordSha256(end) === scope.receipt.turnEndSha256
        && matchesManagementReply(scope, plan.descriptor, row.settlement);
}
export const inputCompletionKey = (sid, id) => `${sid}__native-input-v2-terminal-${id}`;
const same = (a, b) => recordSha256(a) === recordSha256(b);
const seal = (row) => {
    const { recordSha256: _prior, ...body } = row;
    return { ...body, recordSha256: recordSha256(body) };
};
export function readInputCompletion(table, sid, id) {
    try {
        const raw = table.get(inputCompletionKey(sid, id));
        const legacy = raw?.plan?.kind === 'numerical' && raw.plan.intent?.schemaVersion === 2
            && raw.plan.intent.encoding === 'native-mvu-state-terminal-intent-v2';
        const recognized = raw?.schemaVersion === 1 ? raw.encoding === 'roleplay-input-completion-v1'
            && (raw.plan?.kind === 'management-transition' || raw.plan?.kind === 'numerical' && !legacy)
            : raw?.schemaVersion === 2 ? raw.encoding === 'roleplay-input-completion-v2' && raw.plan?.kind === 'schema-numerical'
                : raw?.schemaVersion === 3 ? raw.encoding === 'roleplay-input-completion-v3' && legacy
                    : raw?.schemaVersion === 4 && raw.encoding === 'roleplay-input-completion-v4'
                        && raw.plan?.kind === 'schema-reference' && raw.status === 'settled' && !!raw.settlement;
        if (!raw || !recognized || raw.sessionId !== sid
            || raw.scope.currency.preparationId !== id || !['pending', 'settled', 'unknown'].includes(raw.status))
            return undefined;
        const { recordSha256: hash, ...body } = raw;
        return hash === recordSha256(body) ? structuredClone(raw) : undefined;
    }
    catch {
        return undefined;
    }
}
export function createRoleplayInputCompletion(deps) {
    let generation = 0, live = true, active = false;
    const terminal = createRoleplayInputTerminal({ current: deps.current, checkOriginal: deps.checkOriginal,
        checkStored: (currency, receipt) => deps.checkStored({ currency, receipt, stopGeneration: generation }),
        sourceCurrent: sha => deps.processor.sourceCurrent(deps.sessionId, sha),
        canonicalCurrent: deps.processor.canonicalCurrent, nativeCurrent: deps.nativeCurrent });
    function current(scope) {
        const actual = deps.current();
        return live && scope.stopGeneration === generation && !!actual && same(actual.currency, scope.currency)
            && same(actual.checkpoint, scope.receipt.checkpoint) && same(actual.transition, scope.transition)
            && !deps.checkStored(scope) && deps.nativeCurrent(scope.receipt);
    }
    async function put(row, expectedPending) {
        const key = inputCompletionKey(deps.sessionId, row.scope.currency.preparationId);
        try {
            await deps.table.put(key, structuredClone(row));
        }
        catch (cause) {
            // A failed response can follow a committed write. Recover its result without resending.
            const actual = recordSha256(deps.table.get(key));
            if (actual === recordSha256(row))
                return true;
            if (expectedPending && actual === recordSha256(expectedPending))
                return false;
            throw new Error('INPUT_TERMINAL_WRITE_UNCONFIRMED', { cause });
        }
        return true;
    }
    async function complete(receipt, signal) {
        const receiptSha256 = recordSha256(receipt);
        const refuse = (kind, code) => ({ kind, receiptSha256, code });
        if (active || !live)
            return refuse('blocked', 'INPUT_TERMINAL_ALREADY_ATTEMPTED');
        const actual = deps.current();
        if (!actual || !same(actual.checkpoint, receipt.checkpoint) || !deps.nativeCurrent(receipt)) {
            return refuse('blocked', 'INPUT_TERMINAL_NATIVE_CHANGED');
        }
        active = true;
        const scope = { currency: structuredClone(actual.currency), receipt,
            stopGeneration: generation, ...(actual.transition ? { transition: structuredClone(actual.transition) } : {}) };
        let token, closing;
        let record, pending;
        const owned = () => !signal?.aborted && (!deps.closing || !!closing && deps.closing.current(closing, scope));
        try {
            closing = deps.closing?.begin(scope, signal);
            // Preparation can await already-owned Phase B/C work. It holds neither
            // the input writer queue nor a Source lock and never waits Agent idle.
            const plan = await deps.processor.prepare(scope, closing);
            await deps.enqueue(async () => {
                if (!owned() || !current(scope) || deps.checkOriginal())
                    throw new Error('INPUT_TERMINAL_SCOPE_CHANGED');
                const existing = deps.table.get(inputCompletionKey(deps.sessionId, scope.currency.preparationId));
                if (existing !== undefined)
                    throw new Error('INPUT_TERMINAL_ALREADY_ATTEMPTED');
                const legacy = plan.kind === 'numerical' && plan.intent.schemaVersion === 2;
                pending = seal({ schemaVersion: legacy ? 3 : plan.kind === 'schema-numerical' ? 2 : 1,
                    encoding: legacy ? 'roleplay-input-completion-v3' : plan.kind === 'schema-numerical'
                        ? 'roleplay-input-completion-v2' : 'roleplay-input-completion-v1', sessionId: deps.sessionId,
                    scope: structuredClone(scope), plan: structuredClone(plan), status: 'pending' });
                await put(pending);
                record = pending;
                if (!owned() || !current(scope))
                    throw new Error('INPUT_TERMINAL_PERMISSION_REVOKED');
                if (plan.kind === 'numerical') {
                    const nominated = terminal.nominate(receipt, plan.intent);
                    if (nominated.kind !== 'nominated')
                        throw new Error(nominated.code);
                    token = nominated.token;
                }
            });
            if (!owned())
                throw new Error('INPUT_TERMINAL_PERMISSION_REVOKED');
            const published = await deps.processor.publish(scope, plan, token, closing);
            if (published.kind !== 'acknowledged')
                throw new Error(published.code);
            // The numerical head can now differ from the original snapshot. Only
            // the exact hot/stored work and the publisher's complete facts may ACK.
            const canSettle = () => owned() && current(scope) && deps.processor.verifySettlement(scope, plan, published.settlement)
                && (plan.kind !== 'numerical' || !!token && terminal.check(token, plan.intent).kind === 'allow');
            await deps.enqueue(async () => {
                if (!record || !canSettle())
                    throw new Error('INPUT_TERMINAL_SETTLEMENT_UNCONFIRMED');
                const settled = seal({ ...record, status: 'settled', settlement: structuredClone(published.settlement),
                    ...(record.plan.kind === 'schema-numerical' ? { schemaVersion: 4,
                        encoding: 'roleplay-input-completion-v4', plan: schemaCompletionRef(record.plan.plan) } : {}) });
                if (!await put(settled, record)) {
                    // The failed replacement left this exact pending row. Use the
                    // failure write to finalize the same verified publication.
                    if (!canSettle())
                        throw new Error('INPUT_TERMINAL_WRITE_UNCONFIRMED');
                    try {
                        await put(settled);
                    }
                    catch (error) {
                        // The pending row already keeps the cold admission gate closed.
                        record = undefined;
                        throw error;
                    }
                }
                record = settled;
                if (!owned() || !current(scope))
                    throw new Error('INPUT_TERMINAL_PERMISSION_REVOKED');
            });
            if (token)
                terminal.finish(token);
            active = false;
            return { kind: 'settled', receiptSha256, ownerReceiptSha256: record.recordSha256 };
        }
        catch (error) {
            const message = error instanceof Error ? error.message : '';
            const code = /^[A-Z][A-Z0-9_]{0,63}$/.test(message) ? message : 'INPUT_TERMINAL_UNKNOWN';
            if (token)
                terminal.finish(token);
            if (record)
                try {
                    await deps.enqueue(async () => {
                        // Never overwrite a concurrent tombstone or a different terminal row.
                        if (!same(deps.table.get(inputCompletionKey(deps.sessionId, scope.currency.preparationId)), record))
                            return;
                        // Permission can be revoked while the replacement is in flight.
                        // An unresolved row must remain self-contained even after that write.
                        record = seal({ ...pending, ...(record.settlement ? { settlement: record.settlement } : {}), status: 'unknown', code });
                        await put(record);
                    });
                }
                catch { /* The prior pending/unknown row remains a cold admission gate. */ }
            return refuse('unknown', code);
        }
        finally {
            if (closing)
                deps.closing?.release(closing);
        }
    }
    return { complete,
        checkPermission: (token, intent) => terminal.check(token, intent).kind === 'allow',
        revoke() { generation++; deps.closing?.revoke(); terminal.revoke(); },
        dispose() { live = false; generation++; deps.closing?.revoke(); terminal.dispose(); },
    };
}
