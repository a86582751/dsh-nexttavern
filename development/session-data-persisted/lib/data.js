// Generated from runtime/alpha3/compat/session-data-persisted/src/data.ts; edit the TypeScript source.
/**
 * Persisted Session data: every event stays in memory; writable data stores
 * them through its persistence write handle when it owns one.
 * @module @deepseek-ai/dsh-session-data-persisted/data
 */
import { SessionLogOffset, appendForkInboxCancellations } from 'dsh-nexttavern-native-session';
import { buildForkCreation, ReadonlyArraySessionData } from '@deepseek-ai/dsh-session-data';
// Only a seed built here can share the immutable parent prefix. External
// create calls still snapshot borrowed records, even with a parentSource.
export const ownedForks = new WeakSet();
/**
 * Persisted data holding all persisted-data behavior: the bound creating
 * service, an optional persistence write handle with its stored count, and
 * `flush` and `close` serialized in call order (both do nothing without a
 * handle). The inherited `writable` flag alone separates read-only from
 * writable instances: this class is read-only and its `append` throws
 * `HarnessError` with code `SESSION_DATA_READONLY`; the writable
 * {@link PersistedSessionData} only overrides the flag. Capabilities that go
 * through the bound service (fork) attach here.
 * Opened for reading, it is a snapshot taken at open with `persistedEventCount`.
 */
export class ReadonlyPersistedSessionData extends ReadonlyArraySessionData {
    readCount;
    handle;
    storedCount;
    queue = Promise.resolve();
    closing;
    /**
     * @param log - validated log; the data takes ownership of `log.events`.
     * @param service - the `sessionData` service the data binds: the service that creates or opens it.
     * @param options.handle - owned write handle, released by {@link close}; omitted without a persistence backend or for reading.
     * @param options.storedCount - number of leading events the handle already stores.
     * @param options.persistedEventCount - events read from storage, excluding in-memory interrupted-turn closers; read opens always pass it.
     */
    constructor(log, service, options = {}) {
        super(log, service);
        this.handle = options.handle;
        this.storedCount = options.storedCount ?? 0;
        this.readCount = options.persistedEventCount;
    }
    /** A child inherits the selected log cut, but only the already stored
     * prefix can be attributed to the parent by the persistence backend. */
    get persistedEventCount() {
        return this.readCount ?? this.handle?.persistedEventCount ?? SessionLogOffset(this.storedCount);
    }
    /**
     * Append to the owned handle only the events it has not stored: the seed,
     * inherited or resume markers, and recovery closers buffered before the
     * Session enters the store. Live events committed after entry are stored by
     * the persistence backend's `session/event` listener through the same
     * handle, so flushing after entry can append that batch a second time.
     * Does nothing without a handle.
     * @returns a promise that settles after the buffered prefix reaches the handle.
     */
    flush() {
        const handle = this.handle;
        if (handle === undefined)
            return Promise.resolve();
        return this.serial(async () => {
            // oxlint-disable-next-line typescript/no-deprecated -- Existing Session history read; migration deferred.
            const suffix = this.snapshotEvents(SessionLogOffset(this.storedCount));
            if (suffix.length > 0)
                await handle.append(suffix);
            this.storedCount += suffix.length;
        });
    }
    close() {
        const handle = this.handle;
        if (handle === undefined)
            return Promise.resolve();
        return this.closing ??= this.serial(() => handle.close());
    }
    /**
     * Create the fork child through the bound `sessionData` service's `create`; the child binds that same service.
     * @throws `HarnessError` with code `SESSION_DATA_SERVICE_UNAVAILABLE` when the bound service has expired; nothing is stored then.
     */
    async fork(childId, options) {
        const { header, options: creation } = buildForkCreation(this, childId, options);
        appendForkInboxCancellations(creation.seed, options.at);
        ownedForks.add(creation);
        return await this.service.create(header, creation);
    }
    /** Run `operation` after every earlier flush or close settles; a failure does not block later ones. */
    serial(operation) {
        const run = this.queue.then(operation);
        this.queue = run.then(() => undefined, () => undefined);
        return run;
    }
}
/** Writable persisted data: {@link ReadonlyPersistedSessionData} with its `writable` flag set. */
export class PersistedSessionData extends ReadonlyPersistedSessionData {
    get writable() {
        return true;
    }
}
