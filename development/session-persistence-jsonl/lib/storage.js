// Generated from runtime/alpha3/compat/session-persistence-jsonl/src/storage.ts; edit the TypeScript source.
/**
 * The JSONL provider's session storage runtime: its concrete write/read
 * handle with a per-handle mutation chain and a routed live write-behind
 * buffer, the in-process bookkeeping that enforces one active writer per
 * session id, and the backend's live event routing and teardown. Deliberately
 * provider-local: the persistence seam exposes only the service and handle
 * contracts, and the shared contract suites pin equivalent observable
 * behavior across providers.
 * @module
 */
import { isDeepStrictEqual } from 'node:util';
import { errorChain } from 'dsh-nexttavern-native-llm';
import { SessionLogOffset } from 'dsh-nexttavern-native-session';
import { assertContiguous, SessionAlreadyExistsError, materializeAppendBatch, validateStoredEvents, validateMessageEditHistory, SessionAlreadyOwnedError, SessionHandleClosedError, SessionPersistenceNotFoundError, SessionPersistenceRevision, SessionReadOnlyError, } from 'dsh-nexttavern-session-format/storage-contract';
import { isMessageEdit } from 'dsh-nexttavern-session-format/projection';
import { createMvuSchemaHistoryValidator } from 'dsh-nexttavern-session-format/mvu-schema-marker';
/** Maximum intentional wait before a routed live session batch starts writing. */
export const LIVE_WRITE_BATCH_MAX_DELAY_MS = 200;
/**
 * The JSONL session handle. Mutations serialize on a per-handle promise
 * chain; reads re-scan the artifact on demand and never observe a shorter log
 * than a prior read on this handle. Routed live events buffer in a bounded
 * window and drain through the same chain as explicit appends.
 */
export class JsonlSessionHandle {
    storage;
    id;
    header;
    access;
    state;
    lease;
    chain = Promise.resolve();
    closing;
    observedLength = 0;
    /** Routed live events awaiting their batching deadline (persistence-owned copies). */
    buffered = [];
    batchTimer;
    /** Set when a drain failed; the automatic timer stays quiet until the next drain. */
    drainPaused = false;
    draining;
    markerPrefix;
    durableCut;
    constructor(storage, id, header, access, state, 
    /** The cross-process write lock; a create handle acquires it lazily at first materialization. */
    lease) {
        this.storage = storage;
        this.id = id;
        this.header = header;
        this.access = access;
        this.state = state;
        this.lease = lease;
    }
    /** Exact fork-inherited prefix length stored with this session's log. */
    get inheritedEventCount() {
        return this.state.inheritedEventCount;
    }
    /** Fork and read opens join a pending close so they see its final drain. */
    get closeCompletion() { return this.closing; }
    /**
     * Read a slice of the valid contiguous logical log; see the seam contract.
     * @param offset - first logical seq to include (default 0).
     * @param length - maximum events returned (default: the rest).
     * @param options - optional cancellation.
     * @returns a slice carrying the aliasing state established by its producer.
     */
    async read(offset = 0, length = Number.MAX_SAFE_INTEGER, options) {
        // Closed-handle refusal precedes argument validation: a closed handle
        // rejects SessionHandleClosedError regardless of the arguments.
        this.assertOpen('read');
        if (!Number.isSafeInteger(offset) || offset < 0) {
            throw new TypeError(`read offset must be a non-negative safe integer, got ${String(offset)}`);
        }
        if (!Number.isSafeInteger(length) || length < 0) {
            throw new TypeError(`read length must be a non-negative safe integer, got ${String(length)}`);
        }
        options?.signal?.throwIfAborted();
        let result;
        const primed = this.state.primed;
        if (primed !== undefined) {
            if (this.access === 'write') {
                result = this.readPrimed(primed, offset, length);
            }
            else {
                const currentPath = await this.storage.resolveCurrentLog(this.id, options?.signal);
                if (currentPath === undefined) {
                    result = this.readPrimed(primed, offset, length);
                }
                else {
                    this.state.primed = undefined;
                    result = await this.readCurrent(currentPath, offset, length, options?.signal);
                }
            }
        }
        else if (this.access === 'write' && !this.state.materialized) {
            result = { eventState: 'detached', events: [] };
        }
        else {
            const currentPath = await this.storage.resolveCurrentLog(this.id, options?.signal);
            if (currentPath !== undefined) {
                result = await this.readCurrent(currentPath, offset, length, options?.signal);
            }
            else if (this.storage.hasPendingSession(this.id)) {
                result = { eventState: 'detached', events: [] };
            }
            else {
                throw new SessionPersistenceNotFoundError(this.id);
            }
        }
        return result;
    }
    /** Read one slice from the prepared historical prefix retained by this handle. */
    readPrimed(source, offset, length) {
        this.observedLength = Math.max(this.observedLength, source.events.length);
        return { eventState: source.eventState, events: source.events.slice(offset, offset + length) };
    }
    /** Read one current physical generation and enforce this handle's monotonic view. */
    async readCurrent(path, offset, length, signal) {
        const source = await this.storage.readStoredLog(path, this.id, signal);
        if (source.events.length < this.observedLength) {
            throw new Error(`session "${this.id}": stored log shrank below a previously observed prefix (${source.events.length} < ${this.observedLength})`);
        }
        this.observedLength = source.events.length;
        return {
            eventState: source.eventState,
            events: source.events.slice(offset, offset + length),
        };
    }
    /**
     * Durably append a contiguous batch; see the seam contract.
     * @param events - the contiguous batch in seq order.
     * @param options - optional cancellation observed before the write starts.
     */
    async append(events, options) {
        this.assertOpen('append');
        // Validate and deep-snapshot the batch HERE, before queueing behind the
        // chain, so the checked value is exactly the value persisted.
        const batch = materializeAppendBatch(events);
        return this.run('append', async () => {
            options?.signal?.throwIfAborted();
            await this.persistContiguous(batch);
        });
    }
    /**
     * Durability barrier; materializes the artifact when nothing has been
     * appended yet, so an explicitly flushed empty session survives this process.
     * @param options - optional cancellation observed before the barrier starts.
     */
    flush(options) {
        return this.run('flush', async () => {
            options?.signal?.throwIfAborted();
            if (this.access !== 'write')
                throw new SessionReadOnlyError(this.id, 'flush');
            if (this.state.materialized)
                return; // appends are durable on resolution
            await this.ensureLease();
            await this.storage.persistHeader(this.header, this.state.inheritedEventCount);
            this.state.materialized = true;
        });
    }
    /**
     * Release the handle; see the seam contract. Idempotent and uncancellable.
     * A write handle first drains its routed live buffer through the still-open
     * storage, so backend teardown loses nothing regardless of which fiber
     * unwinds first; a drain or lock-release failure still frees the in-process
     * claim, then rejects — both failures together reject as one
     * `AggregateError`.
     * @returns settlement of the release.
     */
    close() {
        return this.closing ??= (async () => {
            let drainFailure;
            // Producers on other fibers may still publish while close waits for
            // in-flight mutations (root disposal is concurrent), so drain again
            // until a full pass leaves the routed buffer empty. The chain never
            // rejects because run() swallows each operation's rejection after its
            // caller observed it.
            for (;;) {
                try {
                    await this.drainLive();
                }
                catch (error) {
                    drainFailure = error;
                    break;
                }
                await this.chain;
                if (this.buffered.length === 0)
                    break;
            }
            // After a drain failure the chain may still hold in-flight mutations.
            await this.chain;
            // Free the in-process claim no matter how the kernel-lock release
            // fares: a skipped releaseHandle would wedge the id in this process
            // behind a lock the kernel may already have dropped.
            const failures = [];
            if (drainFailure !== undefined) {
                failures.push(drainFailure instanceof Error ? drainFailure : new Error(errorChain(drainFailure)));
            }
            try {
                await this.lease?.release();
            }
            catch (releaseFailure) {
                /* v8 ignore next -- lock releases reject with Error */
                failures.push(releaseFailure instanceof Error ? releaseFailure : new Error(errorChain(releaseFailure)));
            }
            this.storage.releaseHandle(this, this.state.materialized);
            if (failures.length > 1)
                throw new AggregateError(failures, `session "${this.id}": close failed to drain and to release its write lock`);
            if (failures[0] !== undefined)
                throw failures[0];
        })();
    }
    /** `await using` support: delegates to {@link close}. */
    [Symbol.asyncDispose]() {
        return this.close();
    }
    /**
     * Buffer one published live session event and arm the bounded batching
     * window when it is idle. The routing installer is the only caller.
     * @param event - the immutable event already accepted by the publishing Session.
     * @param reportBackgroundFailure - observes a deadline-driven drain failure
     *   (the events stay buffered; the next {@link drainLive} retries loudly).
     */
    enqueueLive(event, reportBackgroundFailure) {
        this.buffered.push(event);
        if (this.batchTimer !== undefined || this.drainPaused)
            return;
        this.batchTimer = setTimeout(() => {
            this.batchTimer = undefined;
            this.drainLive().catch(reportBackgroundFailure);
        }, LIVE_WRITE_BATCH_MAX_DELAY_MS);
    }
    /**
     * Durably drain the routed live buffer through the mutation chain;
     * concurrent callers join one drain, and a failure retains the batch in
     * order so `session/flush` can retry and reject loudly.
     */
    drainLive() {
        return this.draining ??= this.drainBuffered().finally(() => {
            this.draining = undefined;
        });
    }
    async drainBuffered() {
        if (this.batchTimer !== undefined) {
            clearTimeout(this.batchTimer);
            this.batchTimer = undefined;
        }
        this.drainPaused = false;
        while (this.buffered.length > 0) {
            // Capture inside the chained turn so events landing while an earlier
            // batch writes coalesce into the next one, in order.
            await this.enqueueChain(async () => {
                // Only this single-flight drain splices the buffer, so the batch the
                // while-guard saw is still here when the chained turn runs.
                const batch = this.buffered.splice(0);
                try {
                    // The Session owns payload snapshots. Raw handle.append still
                    // materializes borrowed inputs before queueing a write.
                    await this.persistContiguous(batch);
                }
                catch (error) {
                    this.buffered = batch.concat(this.buffered);
                    this.drainPaused = true;
                    throw error;
                }
            });
        }
    }
    /** The shared durable-append body: contiguity, ownership, torn-tail repair, storage write, state advance. */
    async persistContiguous(pendingBatch) {
        if (this.access !== 'write')
            throw new SessionReadOnlyError(this.id, 'append');
        if (pendingBatch.length === 0)
            return;
        // Refuse an unsupported required event before publishing bytes, rather
        // than producing a log that the same backend cannot open after restart.
        const batch = validateStoredEvents(this.header, [...pendingBatch]);
        await this.ensureLease();
        assertContiguous(this.id, batch, this.state.cursor);
        const changesSurface = batch.some(event => isMessageEdit(event) || event.type === 'roleplay/mvu-manual-edit');
        const changesSchema = batch.some(event => event.type === 'roleplay/mvu-schema-dispatched'
            || event.type === 'roleplay/mvu-schema-completed' || event.type === 'roleplay/mvu-schema-revised');
        let staged;
        if (changesSurface || changesSchema) {
            // The raw handle is also a public write surface. Validate an edit against
            // the owned durable prefix before publishing it, not only on cold read.
            // A raw edit still needs its full surface. Ordinary marker batches only
            // interpret the durable suffix since this writer's last marker check.
            const cut = this.state.materialized ? await this.storage.readStoredLogCut(this.header, this.durableCut) : undefined;
            this.durableCut = cut;
            let marker = this.markerPrefix;
            if (changesSurface || !marker || !cut || marker.cut?.owner !== cut.owner || cut.length !== this.state.cursor) {
                // A surface check needs a contiguous array. Build it once from the
                // bounded cut without materializing a second, frozen history snapshot.
                const logical = [];
                if (cut)
                    for (let seq = 0; seq < cut.length; seq++)
                        logical.push(cut.at(seq));
                // The initial decoder already includes recovered events. After truncate
                // succeeds but their rewrite fails, a retry sees a shorter physical log;
                // fill only its verified missing suffix, never duplicate a recovered row.
                for (const event of this.state.recoveredTail ?? []) {
                    if (event.seq < logical.length) {
                        if (!isDeepStrictEqual(logical[event.seq], event))
                            throw Error('SESSION_RECOVERY_PREFIX_MISMATCH');
                    }
                    else if (event.seq === logical.length)
                        logical.push(event);
                    else
                        throw Error('SESSION_RECOVERY_PREFIX_MISMATCH');
                }
                if (logical.length !== this.state.cursor)
                    throw Error('SESSION_RECOVERY_PREFIX_MISMATCH');
                if (changesSurface) {
                    for (const event of batch)
                        logical.push(event);
                    validateMessageEditHistory(logical);
                }
                else {
                    const validator = createMvuSchemaHistoryValidator(logical);
                    // A recovered logical suffix belongs to this handle, even while its
                    // repair has not republished physical bytes. Never adopt a short cut.
                    marker = { cut: cut && logical.length === cut.length ? cut : undefined, validator };
                    this.markerPrefix = marker;
                }
            }
            // Log-only schema markers cannot change an accepted surface or player
            // edit. Their owner checks marker references without replaying both.
            if (!changesSurface) {
                const validator = marker.validator;
                staged = validator.stage((function* () {
                    for (let seq = validator.length; seq < (cut?.length ?? 0); seq++)
                        yield cut.at(seq);
                    yield* batch;
                })());
            }
        }
        // Commit any pending torn-tail repair first, clearing each step's state
        // only once it lands so a failed step retries on the next mutation:
        // truncate the torn bytes, then durably rewrite the complete events
        // recovered from them (already counted in the primed cursor).
        try {
            if (this.state.tornTruncateTo !== undefined) {
                await this.storage.truncateTornTail(this.header, this.state.tornTruncateTo);
                this.state.tornTruncateTo = undefined;
            }
            if (this.state.recoveredTail !== undefined) {
                if (this.state.recoveredTail.length > 0) {
                    await this.storage.persistBatch(this.header, this.state.recoveredTail, this.state.materialized, this.state.inheritedEventCount);
                }
                this.state.recoveredTail = undefined;
            }
            const durable = await this.storage.persistBatch(this.header, batch, this.state.materialized, this.state.inheritedEventCount, this.durableCut);
            staged?.commit();
            this.durableCut = durable;
            // Edits append facts without rewriting the marker prefix. The next
            // marker stages the suffix from validator.length, including those edits.
            if (this.markerPrefix && durable && (staged || this.markerPrefix.cut?.owner === durable.owner))
                this.markerPrefix.cut = durable;
            else
                this.markerPrefix = undefined;
            this.state.materialized = true;
            this.state.cursor += batch.length;
            this.state.primed = undefined;
            this.observedLength = this.state.cursor;
        }
        catch (error) {
            staged?.rollback();
            throw error;
        }
    }
    /**
     * Hold the cross-process write lock before this session's first durable
     * write. An open write handle holds it from construction; a create handle
     * acquires it here — immediately before the first log bytes publish — and
     * keeps it through close even when materialization then fails, so a
     * materializing session stays exclusively owned across retries.
     */
    async ensureLease() {
        this.lease ??= await this.storage.acquireWriteLease(this.header);
    }
    /** Serialize one operation onto the chain without the closed-handle refusal (drain-from-close). */
    enqueueChain(op) {
        const next = this.chain.then(op);
        this.chain = next.catch(() => { });
        return next;
    }
    /** Serialize one public mutating operation onto this handle's chain. */
    async run(operation, op) {
        this.assertOpen(operation);
        return this.enqueueChain(async () => {
            this.assertOpen(operation);
            return op();
        });
    }
    assertOpen(operation) {
        if (this.closing !== undefined)
            throw new SessionHandleClosedError(this.id, operation);
    }
}
/**
 * The JSONL backend's in-process bookkeeping: the single active writer per
 * session id (doubling as the live event router), the open-handle set the
 * teardown sweep closes, and the created-but-unmaterialized sessions this
 * process can already observe.
 */
export class JsonlBackendTracker {
    name;
    /** Every open handle; teardown closes what remains. */
    openHandles = new Set();
    /** `null` marks a claim whose handle is still being constructed. */
    writers = new Map();
    pending = new Map();
    /** Held deletion reservations; teardown releases what a caller left behind. */
    reservations = new Map();
    counter = 0;
    /** @param name - backend label used in in-memory revision tokens and teardown errors. */
    constructor(name) {
        this.name = name;
    }
    /**
     * Claim write ownership and record the created session as pending, making
     * it observable to this process before it materializes. Before
     * materialization this registration is the only guard — session ids do not
     * collide across processes, and no durable artifact exists for another
     * process to open; the handle takes the cross-process lock at its first
     * materializing write.
     * @param header - the validated detached header.
     * @param inheritedEventCount - the exact fork-inherited prefix length.
     * @throws {SessionAlreadyExistsError} when a concurrent create or an open
     *   write handle holds the id — for create, the duplicate is the fact.
     */
    registerCreated(header, inheritedEventCount) {
        if (this.writers.has(header.id))
            throw new SessionAlreadyExistsError(header.id);
        this.writers.set(header.id, null);
        this.pending.set(header.id, {
            header,
            revision: SessionPersistenceRevision(`memory:${this.name}:${++this.counter}`),
            inheritedEventCount,
        });
    }
    /**
     * Claim write ownership for an existing session.
     * @param id - the session to claim.
     * @throws {SessionAlreadyOwnedError} when an active write handle exists.
     */
    claimWrite(id) {
        if (this.writers.has(id))
            throw new SessionAlreadyOwnedError(id);
        this.writers.set(id, null);
    }
    /**
     * Drop a write claim: roll a failed write open, unmaterialized creation, or deletion reservation back.
     * @param id - the session whose claim is dropped.
     */
    releaseClaim(id) {
        this.writers.delete(id);
        this.pending.delete(id);
    }
    /**
     * Track a held deletion reservation so teardown can release it.
     * @param reservation - the reservation the backend just constructed.
     * @param id - the reserved session.
     */
    adoptDeletion(reservation, id) {
        this.reservations.set(id, reservation);
    }
    /**
     * Forget a reservation that ended through `delete` or `release`.
     * @param id - the reserved session.
     */
    dropDeletion(id) {
        this.reservations.delete(id);
    }
    /**
     * The pending entry for a created-but-unmaterialized session, if any.
     * @param id - the session to look up.
     * @returns the pending header and in-memory revision.
     */
    pendingOf(id) {
        return this.pending.get(id);
    }
    /**
     * Whether this process still tracks a created-but-unmaterialized session.
     * @param id - the session to test.
     * @returns true while the pending entry exists.
     */
    hasPending(id) {
        return this.pending.has(id);
    }
    /**
     * Join an already-started writer close before reading its stored history.
     * @param id - Session whose writer may still be draining.
     * @returns completion of that writer's close, or undefined when no close is active.
     */
    closeCompletion(id) {
        return this.writers.get(id)?.closeCompletion;
    }
    /**
     * Store everything an open writer of one Session has accepted: join its
     * close when one has started, otherwise drain its routed live buffer and
     * flush. Does nothing when this process holds no writer for the Session.
     * @param id - Session whose stored log a fork is about to read.
     * @returns settlement of the writer's drain; rejects when the drain or flush fails.
     */
    async settleWriter(id) {
        const writer = this.writers.get(id);
        if (writer === null || writer === undefined)
            return;
        const closing = writer.closeCompletion;
        if (closing !== undefined)
            return closing;
        await writer.drainLive();
        try {
            await writer.flush();
        }
        catch (error) {
            // A close that started during drainLive() or while flush() waited on the
            // chain refuses flush(), while close itself finishes the durable drain.
            if (error instanceof SessionHandleClosedError) {
                await writer.closeCompletion;
                return;
            }
            throw error;
        }
    }
    /**
     * Iterate the pending sessions for listing.
     * @returns the pending entries, keyed by session id.
     */
    pendingEntries() {
        return this.pending.entries();
    }
    /**
     * Drop a pending entry once the session materialized durably.
     * @param id - the session that reached durable storage.
     */
    materialized(id) {
        this.pending.delete(id);
    }
    /**
     * Track one open handle for teardown and, for a write handle, bind it as
     * the session's live event route.
     * @param handle - the just-constructed handle.
     * @returns the same handle, for construction-site chaining.
     */
    adopt(handle) {
        this.openHandles.add(handle);
        if (handle.access === 'write')
            this.writers.set(handle.id, handle);
        return handle;
    }
    /**
     * Release one handle's bookkeeping on close. A write handle drops its
     * ownership claim; a creator that never materialized leaves nothing behind —
     * the session never existed.
     * @param handle - the closing handle.
     * @param materialized - whether the session reached durable storage.
     */
    release(handle, materialized) {
        this.openHandles.delete(handle);
        if (handle.access !== 'write')
            return;
        this.writers.delete(handle.id);
        if (!materialized)
            this.pending.delete(handle.id);
    }
    /**
     * Drain and flush every active write handle — the service-wide durability
     * barrier behind `SessionPersistence.flush`.
     * @throws {AggregateError} naming each session whose flush failed; the
     *   remaining handles still flush.
     */
    async flushAll() {
        const errors = [];
        for (const writer of [...this.writers.values()]) {
            if (writer === null)
                continue; // a claim mid-construction routes nothing yet
            try {
                await writer.drainLive();
                await writer.flush();
            }
            catch (error) {
                // A handle closed during the sweep counts as flushed: close itself
                // drained the routed buffer durably before refusing this flush.
                if (error instanceof SessionHandleClosedError)
                    continue;
                errors.push(error);
            }
        }
        if (errors.length > 0)
            throw new AggregateError(errors, `${this.name} flush failed`);
    }
    /**
     * Install the backend's live session routing and teardown. Persistence
     * enforces one active write handle per id, so the listeners route published
     * sessions' events by id; the teardown effect releases held deletion
     * reservations, then closes every open handle — close drains the routed
     * buffer — and aggregates failures. This provider owns no separate storage
     * connection, so releasing reservations and closing handles is the complete
     * teardown. The returned effect removes listeners before closing handles.
     * @param ctx - the backend's resource-owning context.
     * @returns the disposer to run after persistence consumers finish unloading.
     */
    install(ctx) {
        const { writers, openHandles, reservations, name } = this;
        return ctx.effect(function* () {
            yield async () => {
                const errors = [];
                for (const reservation of [...reservations.values()]) {
                    try {
                        await reservation.release();
                    }
                    catch (error) {
                        errors.push(error);
                    }
                }
                reservations.clear();
                for (const handle of [...openHandles]) {
                    try {
                        await handle.close();
                    }
                    catch (error) {
                        errors.push(error);
                    }
                }
                if (errors.length > 0)
                    throw new AggregateError(errors, `${name} dispose failed`);
            };
            yield ctx.on('session/event', (session, event) => {
                writers.get(session.id)?.enqueueLive(event, (error) => {
                    ctx.logger.warn(`session-persistence: background write for session "${session.id}" failed (buffered events retained): ${String(error)}`);
                });
            });
            yield ctx.on('session/flush', (session) => {
                const writer = writers.get(session.id);
                if (writer === null || writer === undefined)
                    return false;
                return (async () => {
                    await writer.drainLive();
                    await writer.flush();
                })();
            });
            yield ctx.on('session/disposed', (session) => {
                const writer = writers.get(session.id);
                if (writer === null || writer === undefined)
                    return;
                writer.close().catch((error) => {
                    ctx.logger.warn(`session-persistence: final drain for session "${session.id}" failed: ${String(error)}`);
                });
            });
        }, `${this.name} live routing and open handles`);
    }
}
