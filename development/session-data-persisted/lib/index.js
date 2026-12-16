import { HarnessError } from "@deepseek-ai/dsh-error";
import { SessionLogOffset, checkSessionLog as officialCheckSessionLog, interruptedTurnClosers } from "@deepseek-ai/dsh-session";
import { Session } from "dsh-nexttavern-native-session";
import { ReadonlyArraySessionData, SESSION_DATA_CORRUPT, SessionDataService, appendInheritedSeedMarker, buildForkCreation } from "@deepseek-ai/dsh-session-data";
import { SessionPersistenceNotFoundError } from "@deepseek-ai/dsh-session-persistence";
import { validateSessionLog as officialValidateSessionLog } from "@deepseek-ai/dsh-session-store";

/**
 * Present one NextTavern programmatic assistant source in the shape the
 * official envelope validator accepts. Only a detached copy is shaped; the
 * stored event keeps its original source.
 */
function officialShape(event) {
	if (event === null || typeof event !== "object" || event.type !== "assistant/message")
		return event;
	const source = event.data?.message?.source;
	if (source === null || typeof source !== "object" || source.kind !== "programmatic")
		return event;
	const copy = structuredClone(event);
	copy.data.message.source = { ...source, kind: "model", provider: "dsh-nexttavern", model: "programmatic" };
	return copy;
}
/**
 * Official envelope validation on shaped copies; the returned log carries the
 * original events the caller owns.
 * @param id - Session identity.
 * @param header - Session header.
 * @param seed - Events to validate, or undefined for none.
 * @param inheritedEventCount - Inherited prefix length.
 * @param mode - Constructor/restore event state.
 */
function checkSessionLog(id, header, seed, inheritedEventCount, mode) {
	const shaped = seed === void 0 ? void 0 : seed.map(officialShape);
	const checked = officialCheckSessionLog(id, header, shaped, inheritedEventCount, mode);
	return {
		header: checked.header,
		inheritedEventCount: checked.inheritedEventCount,
		events: seed === void 0 ? [] : [...seed]
	};
}
/**
 * Full log replay through the product's own Session: accepts programmatic
 * sources and checks the surface graph with the given projections.
 * @param header - Session header.
 * @param events - Complete event log.
 * @param inheritedEventCount - Inherited prefix length.
 * @param eventState - Restore/mode marker.
 * @param projections - Plugin-owned message projections.
 */
function validateSessionLog(header, events, inheritedEventCount, eventState, projections = []) {
	Session.fromRestore(header.id, events.map(event => structuredClone(event)), structuredClone(header), inheritedEventCount, eventState ?? "detached", projections);
}
// NextTavern compat fork of @deepseek-ai/dsh-session-data-persisted@0.3.0-rc.1; see ORIGIN.json.
//#region lib/types/data.js
/**
* Persisted Session data: every event stays in memory; writable data stores
* them through its persistence write handle when it owns one.
* @module @deepseek-ai/dsh-session-data-persisted/data
*/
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
var ReadonlyPersistedSessionData = class extends ReadonlyArraySessionData {
	/** Events read from storage, excluding in-memory interrupted-turn closers; only data opened for reading has it. */
	persistedEventCount;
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
		if (options.persistedEventCount !== void 0) this.persistedEventCount = options.persistedEventCount;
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
		if (handle === void 0) return Promise.resolve();
		return this.serial(async () => {
			const suffix = this.snapshotEvents(SessionLogOffset(this.storedCount));
			if (suffix.length > 0) await handle.append(suffix);
			this.storedCount += suffix.length;
		});
	}
	close() {
		const handle = this.handle;
		if (handle === void 0) return Promise.resolve();
		return this.closing ??= this.serial(() => handle.close());
	}
	/**
	* Create the fork child through the bound `sessionData` service's `create`; the child binds that same service.
	* @throws `HarnessError` with code `SESSION_DATA_SERVICE_UNAVAILABLE` when the bound service has expired; nothing is stored then.
	*/
	async fork(childId, options) {
		const { header, options: creation } = buildForkCreation(this, childId, options);
		return await this.service.create(header, creation);
	}
	/** Run `operation` after every earlier flush or close settles; a failure does not block later ones. */
	serial(operation) {
		const run = this.queue.then(operation);
		this.queue = run.then(() => void 0, () => void 0);
		return run;
	}
};
/** Writable persisted data: {@link ReadonlyPersistedSessionData} with its `writable` flag set. */
var PersistedSessionData = class extends ReadonlyPersistedSessionData {
	get writable() {
		return true;
	}
};
//#endregion
//#region lib/types/index.js
/**
* Persisted SessionData service (`ctx.sessionData`): Session events stay in
* memory and are stored through the session persistence backend resolved in
* the service's domain at each call. Persisted states are read back from the
* projection cache resolved the same way: a read open seeds the data's state
* cells from the rows the cache accepts for it, folding each seeded key to the
* log end to validate its row (a row its key cannot fold through the log is
* dropped, and that key folds from `init` on its first read like a key without
* a row); nothing folds otherwise and the open never throws for a row.
* `getStatesFromCache` decodes the rows the cache accepts for a header without
* opening the log.
* @module @deepseek-ai/dsh-session-data-persisted
*/
/**
* {@link SessionDataService} whose data stores events through
* `ctx.sessionPersistence` when it is mounted, and whose persisted states are
* read from `ctx.sessionProjectionCache` when it is mounted; neither service is
* a declared injection.
*/
var PersistedSessionDataService = class extends SessionDataService {
	async createData(header, options) {
		const { seed, inheritedEventCount, parentSource, signal } = options;
		const log = checkSessionLog(header.id, header, seed, inheritedEventCount, "snapshot");
		if (parentSource !== void 0) {
			appendInheritedSeedMarker(log);
			validateSessionLog(log.header, log.events, log.inheritedEventCount, "shared-frozen", this.ctx.get("sessions")?.messageProjections);
		}
		const persistence = this.ctx.get("sessionPersistence");
		if (persistence === void 0) return new PersistedSessionData(log, this);
		const handle = await persistence.create(log.header, {
			inheritedEventCount: log.inheritedEventCount,
			...parentSource === void 0 ? {} : { parentSource: {
				...parentSource,
				events: log.events
			} },
			...signal === void 0 ? {} : { signal }
		});
		return new PersistedSessionData(log, this, {
			handle,
			storedCount: parentSource === void 0 ? 0 : log.events.length
		});
	}
	async open(id, options) {
		this.assertLive(id);
		return options.mode === "write" ? await this.openWrite(id, options.signal) : await this.openRead(id, options.signal);
	}
	/** Open a stored Session through the persistence backend mounted in this service's domain; the caller owns the handle. */
	openHandle(id, access, signal) {
		const persistence = this.ctx.get("sessionPersistence");
		if (persistence === void 0) return Promise.reject(new SessionPersistenceNotFoundError(id));
		return persistence.open(id, access, signal === void 0 ? {} : { signal });
	}
	async openWrite(id, signal) {
		const handle = await this.openHandle(id, "write", signal);
		try {
			const read = await handle.read(0, void 0, signal === void 0 ? {} : { signal });
			signal?.throwIfAborted();
			const closers = interruptedTurnClosers(read.events);
			const log = checkSessionLog(id, structuredClone(handle.header), [...read.events, ...closers], handle.inheritedEventCount, read.eventState);
			if (closers.length > 0) await handle.append(closers);
			return new PersistedSessionData(log, this, {
				handle,
				storedCount: log.events.length
			});
		} catch (error) {
			await handle.close().catch((_closeError) => {});
			throw error;
		}
	}
	async openRead(id, signal) {
		const handle = await this.openHandle(id, "read", signal);
		let read;
		try {
			read = await handle.read(0, void 0, signal === void 0 ? void 0 : { signal });
		} catch (error) {
			try {
				await handle.close();
			} catch (_closeAfterReadFailed) {}
			throw error;
		}
		await handle.close();
		const stored = read.events;
		const events = [...stored, ...interruptedTurnClosers(stored)];
		let log;
		try {
			log = checkSessionLog(id, structuredClone(handle.header), events, handle.inheritedEventCount, read.eventState);
			validateSessionLog(log.header, log.events, log.inheritedEventCount, read.eventState, this.ctx.get("sessions")?.messageProjections);
		} catch (error) {
			throw new HarnessError(error instanceof Error ? error.message : "unknown error", SESSION_DATA_CORRUPT, { cause: error });
		}
		const data = new ReadonlyPersistedSessionData(log, this, { persistedEventCount: SessionLogOffset(stored.length) });
		this.states.restoreFromCheckpoint(data, this.ctx.get("sessionProjectionCache")?.checkpointRowsFor(data) ?? {});
		return data;
	}
	/**
	* Decode the stored rows `ctx.sessionProjectionCache` accepts for `header`;
	* runs no transition and opens no log. The record must belong to the
	* header's lifecycle at the header's Session format version, or at a lower
	* one with `acceptLowerFormatVersion: true`. The State Map serves each selected row whose
	* key is live at the row's `stateVersion` and whose state passes the
	* `stateSchema`; `asOfSeq` is the lowest served row's seq.
	*/
	getStatesFromCache(header, keys, options) {
		const rows = this.ctx.get("sessionProjectionCache")?.checkpointRowsForHeader(header, options);
		return rows === void 0 ? void 0 : this.states.decodeCheckpoint(rows, keys);
	}
};
//#endregion
export { PersistedSessionDataService, PersistedSessionDataService as default, checkSessionLog, validateSessionLog };
