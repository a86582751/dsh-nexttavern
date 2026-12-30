// Generated from runtime/alpha3/compat/session-controller/src/client/sessions/session.ts; edit the TypeScript source.
// Sessions remain resident after creation so their open Remote sources keep running off-screen.
import { base64ToBytes, randomUUID } from '@deepseek-ai/dsh-util-crypto';
import { SessionLogOffset, SessionSeq } from 'dsh-nexttavern-native-session/types';
import { isDurableEntry, tailPageStart } from './buffered-pages.js';
import { SessionEventStream } from '../transport.js';
import { MutableSessionEventSource } from '../contract/events.js';
import { executionDirectory, sessionDirectory } from './directories.js';
import { Notifier } from './notifier.js';
import { isRemoteFailure } from '@deepseek-ai/dsh-api-gateway/client';
import { RemoteError } from '@deepseek-ai/dsh-typert-protocol';
import { ProjectionValueStore } from './projection-store.js';
import { resolvedClientTimeZone } from '../time-zone.js';
import { ClientAssistantStream, } from './assistant-stream.js';
function projectionsBaseline(value) {
    return {
        ...value,
        asOfSeq: value.asOfSeq === -1 ? -1 : SessionSeq(value.asOfSeq),
    };
}
/** Minimum message count for ordinary history windows. */
export const PAGE_MESSAGES = 50;
const HISTORY_PAGE_OPTIONS = { maxMessages: 500, turnWindow: { minMessages: PAGE_MESSAGES, minTurns: 2 } };
/** Minimum messages per page while a turn jump loops backwards. */
export const JUMP_PAGE_MESSAGES = 200;
const JUMP_PAGE_OPTIONS = {
    ...HISTORY_PAGE_OPTIONS,
    turnWindow: { ...HISTORY_PAGE_OPTIONS.turnWindow, minMessages: JUMP_PAGE_MESSAGES },
};
/**
 * Owns a session's event window, lifecycle state, and observable
 * snapshot. React bindings remain outside this data layer. Features see only
 * the {@link SessionFace} slice (ISession verbs + the snapshot source); the
 * remaining public members are Session Controller internals.
 */
export class Session {
    sessionId;
    remote;
    options;
    // ---- Window and derived state (all private; the snapshot is the only read API) ----
    baseSeq = SessionLogOffset(0);
    hasMore = false;
    historyWasPartial = false;
    openState = 'cold';
    openError = null;
    openPromise = null;
    /** Bumped by stream replacement to invalidate an in-flight doOpen. Stale
     *  passes drop all writes once the generation moves on. */
    openGeneration = 0;
    get loadingOlder() { return this.historyLoadStatus === 'loading'; }
    historyLoadStatus = 'idle';
    olderRequest = null;
    /** Shared low-water target of the running jump loop; null when no jump is paging. */
    jumpTargetSeq = null;
    /** The running jump loop's completion, shared by retargeting callers. */
    jumpPromise = null;
    pendingHistory = null;
    stopObservingInbox;
    assistantStream = new ClientAssistantStream();
    running = false;
    address;
    /**
     * Sticky send marker, private input of the composerPhase derivation: set
     * when the Host accepts a prompt, never reset — the blank → engaging edge of
     * the phase machine (see ComposerPhase).
     */
    promptAttempted = false;
    /** A first accepted prompt stays in the engaging phase until its turn is observable. */
    firstPromptPendingTurn = false;
    /** New Session display state; unknown bare sessions begin conservatively blank. */
    blankBit = true;
    removed = false;
    promptError = null;
    lastAgentError = null;
    /** Local submission echoes, insertion-ordered, including those the Host has not accepted yet. */
    pendingSubmissions = [];
    /** The accepted echoes, published as SessionSnapshot.pendingSubmissions; rebuilt when one is accepted or removed. */
    acceptedSubmissions = [];
    /** Per-echo settlement state; `retiring` latches the first observation so a
     *  Inbox projection and its durable event cannot both retire one echo. */
    submissionSettlements = new Map();
    /** Owns the addressed page/follow lifecycle while this Session is open. */
    events;
    /**
     * Host projections for this Session ID. Managed values survive replacement of the Session object.
     * @see [Session projections](../../../../../../docs/subsystems/session-projection.md)
     */
    projections;
    /** Contiguous history and live tail consumed by Conversation assembly. */
    eventSource = new MutableSessionEventSource();
    cwd;
    snapshotCache;
    notifier;
    /**
     * Agent-scoped cordis context, bound once by ClientSessions when it
     * mints the scope (the client mirror of the host Agent's loopCtx). The
     * Session dispatches its own scoped events through it; undefined means
     * unbound (bare object-layer construction) or already pruned — both skip
     * dispatch-dependent behavior rather than fail.
     */
    actx;
    /**
     * @param sessionId - Host session identity (client sessions are always Host-born).
     * @param remote - generated Remote namespaces this session calls.
     * @param options - optional manager-owned state observers.
     */
    constructor(sessionId, remote, options = {}) {
        this.sessionId = sessionId;
        this.remote = remote;
        this.options = options;
        this.projections = options.projections ?? new ProjectionValueStore();
        this.address = options.address;
        this.notifier = new Notifier(() => {
            this.snapshotCache = this.buildSnapshot();
        });
        this.snapshotCache = this.buildSnapshot();
        this.stopObservingInbox = this.projections.faceOf('inbox').subscribe(() => {
            this.observeSubmissionInbox();
        });
    }
    /**
     * Bind the Agent-scoped context minted by ClientSessions (single write;
     * a second bind is a wiring error and throws). Direction stays one-way at
     * this binding boundary: consumers still reach the Session via `sessions.sessionOf`,
     * while the Session holds its own dispatch point (host Agent.loopCtx
     * mirror).
     * @param actx - the agent's scoped context.
     */
    bindScope(actx) {
        if (this.actx !== undefined)
            throw new Error(`session ${this.sessionId} already has a bound scope`);
        this.actx = actx;
    }
    /** Release the bound scope at prune time (a later rebind accompanies a freshly minted scope). */
    unbindScope() {
        this.actx = undefined;
    }
    // ---- Operations ----
    /**
     * Register one local submission echo (see the ISession declaration). The
     * echo reconciles against Host events from now on, but it enters the
     * snapshot only once the prompt receipt or an Inbox row carrying its
     * request id shows that the Host accepted it.
     * @param input - echo content and the optional settlement callback.
     * @returns the minted identity for {@link prompt} plus the pre-prompt abandon path.
     */
    beginSubmission(input) {
        const requestId = randomUUID();
        const placement = this.running ? input.mode === 'steer' ? 'steering' : 'queued' : 'transcript';
        this.pendingSubmissions = [...this.pendingSubmissions, {
                requestId,
                placement,
                time: Date.now(),
                text: input.text,
                attachments: input.attachments,
            }];
        this.submissionSettlements.set(requestId, {
            placement, accepted: false, onAccept: input.onAccept, onRetire: input.onRetire, retiring: false,
        });
        return { requestId, abandon: () => { this.retireFailedSubmission(requestId); } };
    }
    /**
     * Send (queue/steer passed through 1:1); failures land in the snapshot's
     * promptError. The Host can hold the prompt at its admission stage, so the
     * call can stay open; the echo appears and the blank → engaging edge flips
     * only once the Host accepts the prompt.
     * @param content - text, browser-owned temporary image uploads, and staged-file receipts.
     * @param mode - queue appends after the current turn; steer interrupts it.
     * @param signal - optional caller cancellation for the complete admission round-trip.
     * @param requestId - identity from {@link beginSubmission}; a failed identified prompt retires its echo.
     * @returns the prompt result (also mirrored into promptError on failure).
     */
    async prompt(content, mode, signal, requestId) {
        this.promptError = null;
        this.lastAgentError = null;
        // Before the first await, so a turn observed ahead of the receipt clears it.
        const firstPrompt = this.blankBit && !this.firstPromptPendingTurn;
        if (firstPrompt)
            this.firstPromptPendingTurn = true;
        let result;
        if (this.address === undefined) {
            const clientTimeZone = resolvedClientTimeZone();
            result = await this.remote.session.prompt({
                requestId: requestId ?? randomUUID(),
                sessionId: this.sessionId,
                mode,
                content,
                clientTimeZone,
            }, signal);
        }
        else if (content.some(part => part.type === 'file')) {
            result = {
                ok: false,
                error: new RemoteError('subagent/attachment-invalid', 'subagent continuation does not accept files', { reason: 'SUBAGENT_FILE_UNSUPPORTED' }),
            };
        }
        else {
            // The preceding branch rejects file parts before the narrower subagent
            // wire type is used; this array is not filtered or reordered.
            const routedContent = content;
            const routed = await this.remote.subagents.prompt({
                requestId: requestId ?? randomUUID(),
                childSessionId: this.address.childSessionId,
                delivery: mode,
                content: routedContent,
                clientTimeZone: resolvedClientTimeZone(),
            }, signal);
            result = routed.ok ? { ok: true, value: { accepted: true } } : routed;
        }
        if (!result.ok) {
            // Rejection must leave a first prompt blank and eligible for workspace reuse.
            if (firstPrompt)
                this.firstPromptPendingTurn = false;
            if (requestId !== undefined)
                this.retireFailedSubmission(requestId);
            this.promptError = { op: 'send', error: result.error };
            this.notifier.markDirty();
            return result;
        }
        this.acceptPrompt(requestId);
        return result;
    }
    /**
     * Apply the Host's acceptance of one prompt: publish its echo, move a blank
     * Session to engaging, and tell the submitter. The prompt receipt and an
     * Inbox row carrying the prompt's request id both prove acceptance.
     * Whichever arrives first publishes the echo; a later proof for an echo
     * still pending changes nothing.
     * @param requestId - identity from {@link beginSubmission}; absent for a prompt sent without an echo.
     */
    acceptPrompt(requestId) {
        const settlement = requestId === undefined ? undefined : this.submissionSettlements.get(requestId);
        if (settlement?.accepted === true)
            return;
        if (settlement !== undefined) {
            settlement.accepted = true;
            this.refreshAcceptedSubmissions();
        }
        this.promptAttempted = true;
        this.blankBit = false;
        this.notifier.markDirty();
        this.options.onEngaged?.(this);
        settlement?.onAccept?.();
    }
    /**
     * Resolve one stored image into browser-consumable bytes using this Session's gateway permission scope.
     * @param attachment - complete image reference from the folded session log.
     * @returns the supplied reference after storage verification, and decoded bytes.
     */
    async readAttachment(attachment) {
        const result = await this.remote.session.attachment({
            sessionId: this.sessionId,
            attachment,
        });
        if (!result.ok)
            return result;
        return { ok: true, value: { attachment: result.value.attachment, data: base64ToBytes(result.value.data) } };
    }
    /** Apply one operation to a still-pending queue occurrence. */
    async updateQueue(itemId, action) {
        return this.remote.session.updateQueue({ sessionId: this.sessionId, itemId, action });
    }
    /** Wake an idle Agent to consume already-pending queued messages in original order. */
    async resumeQueue() {
        return this.remote.session.resumeQueue({ sessionId: this.sessionId });
    }
    /**
     * Stop the active turn while the Host preserves pending inbox work; failures
     * land in promptError (same error-strip display slot). A subagent address
     * routes through `subagents.interruptByUser`, authorized on the target Session
     * without requiring a live parent Agent.
     * @returns the cancel result.
     */
    async cancel() {
        const address = this.address;
        const result = address !== undefined
            ? await this.remote.subagents.interruptByUser(address.childSessionId)
            : await this.remote.session.cancel({ sessionId: this.sessionId });
        if (!result.ok) {
            this.promptError = { op: 'stop', error: result.error };
            this.notifier.markDirty();
        }
        return result;
    }
    /**
     * Rename: contract session.rename 1:1. On success settle the 'title'
     * projection cell from the response's `{title, seq}` under the store's
     * higher-seq-wins rule (the push frame arriving later is a no-op replay),
     * so the list row and any useProjection('title') reader update without
     * waiting for the control-stream projection update.
     * @param title - raw title text (the host normalizes acceptance).
     * @returns the rename result (normalized accepted title + title event seq).
     */
    async rename(title) {
        const result = await this.remote.session.rename({ sessionId: this.sessionId, title });
        if (!result.ok)
            return result;
        const seq = SessionSeq(result.value.seq);
        this.projections.apply('title', result.value.title, seq);
        return { ok: true, value: { title: result.value.title, seq } };
    }
    /**
     * Execute one slash-command line against this session's agent — pure
     * admission semantics (the host executor durably logs the lifecycle;
     * outcomes render as flow nodes, never as a response echo).
     * @param line - the full command line, leading slash included.
     * @returns the admission result.
     */
    async command(line) {
        const result = await this.remote.commands.execute(this.sessionId, line, []);
        if (!result.ok)
            return result;
        return { ok: true, value: { matched: result.value !== undefined } };
    }
    /** First open: pull the tail page (idempotent — in-flight/already-open returns the existing promise). */
    open() {
        if (this.openState === 'open')
            return Promise.resolve();
        if (this.openPromise !== null)
            return this.openPromise;
        const promise = this.doOpen(this.openGeneration).finally(() => {
            // Identity-guarded: a superseded open must not null out the promise resync just started.
            if (this.openPromise === promise)
                this.openPromise = null;
        });
        this.openPromise = promise;
        return promise;
    }
    /** @inheritdoc */
    async loadOlder(options) {
        const request = this.prepareOlder();
        await request?.promise;
        if (request !== null && this.olderRequest === request
            && (!options?.deferConsumption || request.page?.entries.length === 0))
            this.consumeOlder();
    }
    prepareOlder() {
        if (this.olderRequest !== null)
            return this.olderRequest;
        const events = this.events;
        if (this.openState !== 'open' || !this.hasMore || this.loadingOlder || events === undefined)
            return null;
        const request = {
            generation: this.openGeneration,
            beforeSeq: this.baseSeq,
            page: null,
            invalidated: false,
            recovering: false,
            consuming: false,
        };
        this.olderRequest = request;
        this.historyLoadStatus = 'loading';
        this.notifier.markDirty();
        request.promise = (async () => {
            try {
                await events.prepend({ beforeSeq: request.beforeSeq, ...HISTORY_PAGE_OPTIONS });
                if (this.olderRequest !== request)
                    return;
                if (request.invalidated || request.generation !== this.openGeneration || request.beforeSeq !== this.baseSeq)
                    return;
                const page = request.page;
                const first = page?.entries[0];
                this.historyLoadStatus = page === null || (first === undefined ? page.hasMore : first.event.seq >= request.beforeSeq)
                    ? 'error' : 'pendingConsumption';
            }
            catch (error) {
                if (this.olderRequest !== request)
                    return;
                request.page = null;
                this.historyLoadStatus = 'error';
                if (!isRemoteFailure(error))
                    console.error('[session-controller] loadOlder failed:', error);
            }
            finally {
                if (this.olderRequest === request) {
                    if (request.invalidated && this.events === events) {
                        // A replacement restores the transport cursor before another page uses the visible window.
                        request.recovering = true;
                        this.historyLoadStatus = 'loading';
                        events.restart();
                    }
                    else if (this.historyLoadStatus === 'error')
                        this.olderRequest = null;
                    this.notifier.markDirty();
                }
            }
        })();
        return request;
    }
    /** @inheritdoc */
    consumeOlder() {
        const request = this.olderRequest;
        if (request === null || request.consuming || this.historyLoadStatus !== 'pendingConsumption' || request.page === null)
            return false;
        if (this.openState !== 'open' || request.invalidated || request.generation !== this.openGeneration
            || request.beforeSeq !== this.baseSeq) {
            this.clearOlderHistory();
            return false;
        }
        const page = request.page;
        // Retain the request through synchronous feed notification so subscribers cannot reenter consumption.
        request.consuming = true;
        try {
            this.prependWindow(page.entries, page.hasMore);
            return true;
        }
        catch (error) {
            if (this.olderRequest === request)
                this.historyLoadStatus = 'error';
            throw error;
        }
        finally {
            if (this.olderRequest === request) {
                this.olderRequest = null;
                if (this.historyLoadStatus !== 'error')
                    this.historyLoadStatus = 'idle';
            }
            this.notifier.markDirty();
        }
    }
    clearOlderHistory() {
        this.olderRequest = null;
        this.historyLoadStatus = this.pendingHistory === null ? 'idle' : 'loading';
        this.notifier.markDirty();
    }
    /** Jump loader: page backwards until the window covers seq (see ISession.loadThrough). */
    loadThrough(seq) {
        this.consumeOlder();
        if (this.olderRequest !== null)
            return Promise.resolve();
        if (this.openState !== 'open' || !this.hasMore || this.baseSeq <= seq)
            return Promise.resolve();
        if (this.jumpPromise !== null) {
            // Retarget the running loop to the lowest requested seq.
            this.jumpTargetSeq = SessionSeq(Math.min(this.jumpTargetSeq ?? seq, seq));
            return this.jumpPromise;
        }
        // A plain single-page pull owns the busy flag; the jump does not queue
        // behind it (the caller retries once it settles) and must leave no
        // target behind — only the loop's finally clears that field, and no
        // loop starts here.
        if (this.loadingOlder)
            return Promise.resolve();
        const events = this.events;
        if (events === undefined)
            return Promise.resolve();
        const pending = {
            beforeSeq: this.baseSeq,
            hasMore: this.hasMore,
            pages: [],
        };
        this.pendingHistory = pending;
        this.jumpTargetSeq = seq;
        this.historyLoadStatus = 'loading';
        this.notifier.markDirty();
        // Stale-pass guard (the doOpen pattern): a resync mid-loop replaces the
        // stream generation; this pass then stops instead of paging the new
        // generation toward its old target.
        const generation = this.openGeneration;
        this.jumpPromise = (async () => {
            try {
                while (this.jumpTargetSeq !== null && pending.beforeSeq > this.jumpTargetSeq) {
                    if (generation !== this.openGeneration)
                        return;
                    const before = pending.beforeSeq;
                    await events.prepend({ beforeSeq: before, ...JUMP_PAGE_OPTIONS });
                    if (generation !== this.openGeneration || this.pendingHistory !== pending)
                        return;
                    // No-progress guard: an empty or dropped page that still claims more
                    // history must end the loop, not spin it.
                    if (pending.beforeSeq >= before) {
                        if (pending.hasMore)
                            this.historyLoadStatus = 'error';
                        return;
                    }
                    if (!pending.hasMore)
                        return;
                }
            }
            catch (error) {
                if (generation === this.openGeneration && this.pendingHistory === pending)
                    this.historyLoadStatus = 'error';
                if (!isRemoteFailure(error)) {
                    console.error('[session-controller] loadThrough failed:', error);
                }
            }
            finally {
                if (this.pendingHistory === pending) {
                    this.jumpTargetSeq = null;
                    this.jumpPromise = null;
                    this.pendingHistory = null;
                    if (this.historyLoadStatus === 'loading')
                        this.historyLoadStatus = 'idle';
                    if (generation === this.openGeneration && pending.pages.length > 0) {
                        this.prependWindow(pending.pages.reverse().flat(), pending.hasMore);
                    }
                    this.notifier.markDirty();
                }
            }
        })();
        return this.jumpPromise;
    }
    /** Rebuild an opened history source after address replacement.
     *  Invalidates any in-flight open first; projection state belongs to the independently
     *  reconnecting control stream and remains untouched. */
    async resync() {
        if (this.openState === 'cold')
            return; // never opened: no window to rebuild (doOpen flips to 'loading' synchronously, so cold implies no in-flight open)
        const generation = ++this.openGeneration;
        this.clearOlderHistory();
        const events = this.events;
        this.events = undefined;
        await events?.dispose();
        // A disconnect during teardown ends this rebuild; the Session stays cold.
        if (generation !== this.openGeneration)
            return;
        this.openPromise = null;
        this.openState = 'cold';
        this.openError = null;
        this.baseSeq = SessionLogOffset(0);
        this.notifier.markDirty();
        await this.open();
    }
    workingDirectory() {
        return sessionDirectory(this);
    }
    executionWorkingDirectory() {
        return executionDirectory(this);
    }
    // ---- Subscription API (useSyncExternalStore direct wiring) ----
    /**
     * uSES subscription entry.
     * @param listener - change callback.
     * @returns the unsubscribe function.
     */
    subscribe(listener) {
        return this.notifier.subscribe(listener);
    }
    /**
     * Cached Session snapshot (rebuilt lazily when dirty with no listeners).
     * @returns the cached reference (stable until the next flush).
     */
    getSnapshot() {
        this.notifier.ensureFresh();
        return this.snapshotCache;
    }
    // ---- Manager-only entry points (@internal; never called by the UI) ----
    /**
     * Record the header directory that a catalog row or the follow opening supplies.
     * Both carry the same header field, so the latest known value replaces the earlier one.
     * @param cwd - Original project directory; undefined keeps the recorded value.
     */
    handleDirectory(cwd) {
        if (cwd === undefined || this.cwd === cwd)
            return;
        this.cwd = cwd;
        this.notifier.markDirty();
    }
    /**
     * Running-bit relay from the host stream (list entry and snapshot stay consistent).
     * @param running - the new running state.
     */
    handleRunning(running) {
        // Running converts display state without establishing durable turn history.
        if (running && this.blankBit) {
            this.blankBit = false;
            this.notifier.markDirty();
        }
        if (running)
            this.firstPromptPendingTurn = false;
        if (this.running === running)
            return;
        this.running = running;
        this.notifier.markDirty();
    }
    /**
     * Install or clear the catalog-discovered transport address. A changed
     * address rebuilds an already-open window through its new history route.
     * @param address - direct parent/child address, or undefined for ordinary transport.
     */
    configureSubagent(address) {
        const same = this.address?.parentSessionId === address?.parentSessionId
            && this.address?.childSessionId === address?.childSessionId
            && this.address?.mode === address?.mode;
        this.address = address;
        if (!same && this.openState !== 'cold')
            void this.resync();
        else
            this.notifier.markDirty();
    }
    /**
     * Apply the Manager's effective display blank, further reconciled with the
     * current `sessionListMetadata` projection. Local send attempts and current
     * running state prevent re-blanking; an earlier false summary alone does not.
     * The Manager retains acceptance and earlier running observations across
     * Session-object replacement.
     * @param blank - New Session display state after Manager reconciliation.
     */
    handleBlank(blank) {
        blank = blank && this.projections.values().sessionListMetadata?.blank !== false;
        if (blank === this.blankBit)
            return;
        if (blank && (this.promptAttempted || this.running))
            return;
        this.blankBit = blank;
        this.notifier.markDirty();
    }
    /**
     * Set `SessionSnapshot.removed`; the resident instance is retained.
     * @param removed - whether the Host Session list omits this Session.
     */
    handleRemoved(removed) {
        if (this.removed === removed)
            return;
        this.removed = removed;
        this.notifier.markDirty();
    }
    /**
     * `api-session/error` relay: the outlet for live failures with no turn position.
     * @param message - the stringified error.
     */
    handleAgentError(message) {
        this.lastAgentError = message;
        this.notifier.markDirty();
    }
    /**
     * Keep only the last page visible and buffer the older entries in the event stream, so paging back returns them
     * without a request. Applies only to an open window longer than one page with no paging in progress.
     */
    bufferOlder() {
        // A page that arrived but was not consumed joins the window first, so no remounted view finds it waiting.
        this.consumeOlder();
        const events = this.events;
        if (this.openState !== 'open' || events === undefined || this.olderRequest !== null || this.pendingHistory !== null)
            return;
        const { entries } = this.eventSource.getSnapshot();
        const start = tailPageStart(entries, HISTORY_PAGE_OPTIONS.turnWindow);
        const first = entries[start];
        const older = entries.slice(0, start);
        if (first === undefined || older.length === 0 || !older.every(isDurableEntry))
            return;
        events.bufferOlder(older, first.event.seq, this.hasMore);
        this.baseSeq = SessionLogOffset(first.event.seq);
        this.hasMore = true;
        this.historyWasPartial = true;
        this.eventSource.replace(entries.slice(start), true);
        this.notifier.markDirty();
    }
    /**
     * Close the event connection and drop the window while keeping the Session object, including pending
     * submission echoes; the next `open()` connects as the first open did.
     * @returns when the Remote iterator has completed teardown.
     */
    async disconnect() {
        if (this.openState === 'cold')
            return;
        this.openGeneration++;
        this.clearOlderHistory();
        const events = this.events;
        this.events = undefined;
        this.openPromise = null;
        this.openState = 'cold';
        this.openError = null;
        this.baseSeq = SessionLogOffset(0);
        this.hasMore = false;
        this.eventSource.replace([], false);
        this.notifier.markDirty();
        await events?.dispose();
    }
    /**
     * Stop the Session's live Remote source.
     * @returns when the Remote iterator has completed teardown.
     */
    async dispose() {
        this.stopObservingInbox();
        // Unsettled echoes retire as failed so their owners can restore or
        // release browser resources; admitted echoes keep their observed outcome.
        for (const [requestId, settlement] of [...this.submissionSettlements]) {
            if (settlement.admitted !== undefined)
                this.scheduleObservedRetirement(requestId, settlement.admitted);
            else
                this.retireFailedSubmission(requestId);
        }
        this.openGeneration++;
        this.clearOlderHistory();
        const events = this.events;
        this.events = undefined;
        await events?.dispose();
    }
    // ---- Private ----
    /** @param generation - openGeneration at launch; stale passes cannot publish after replacement. */
    async doOpen(generation) {
        this.openState = 'loading';
        this.openError = null;
        this.notifier.markDirty();
        const events = new SessionEventStream(this.remote, this.sessionAddress(), {
            publish: (change) => {
                if (generation !== this.openGeneration || this.events !== events)
                    return;
                this.acceptEventChange(change);
            },
            failed: (error) => {
                this.failEventStream(events, generation, error);
            },
        });
        this.events = events;
        try {
            await events.open(HISTORY_PAGE_OPTIONS);
            if (generation !== this.openGeneration || this.events !== events)
                return;
            this.openState = 'open';
        }
        catch (error) {
            if (generation !== this.openGeneration || this.events !== events)
                return;
            if (!isRemoteFailure(error))
                throw error;
            this.events = undefined;
            this.openState = 'error';
            this.openError = error;
        }
        finally {
            if (generation === this.openGeneration)
                this.notifier.markDirty();
        }
    }
    /** Apply one contiguous journal update already reconciled by the Remote stream. */
    acceptEventChange(change) {
        switch (change.type) {
            case 'replace':
                this.handleDirectory(change.page.header?.cwd);
                this.installWindow(change.entries, change.hasMore, change.page.projections === undefined ? undefined : projectionsBaseline(change.page.projections), change.page.assistantStream);
                return;
            case 'prepend':
                if (this.olderRequest !== null) {
                    this.olderRequest.page = { entries: change.entries, hasMore: change.hasMore };
                }
                else
                    this.prependWindow(change.entries, change.hasMore);
                return;
            case 'append':
                this.publishAssistantEntry(this.assistantStream.acceptDurable(change.entry));
                return;
            case 'assistant-stream':
                this.publishAssistantEntry(this.assistantStream.acceptFrame(change.frame));
        }
    }
    /** Replace the complete contiguous window and apply page-owned projection metadata. */
    installWindow(entries, hasMore, projections, assistantStream) {
        // A durable gap-repair page has no assistant baseline. Clearing transient
        // attempts makes a held notification reopen follow once for an atomic
        // page/baseline pair instead of applying it to an unrelated repair cut.
        const visible = this.assistantStream.replace(entries, assistantStream);
        if (this.olderRequest !== null && this.loadingOlder && !this.olderRequest.recovering) {
            this.olderRequest.invalidated = true;
            this.olderRequest.page = null;
        }
        else
            this.clearOlderHistory();
        this.baseSeq = SessionLogOffset(entries[0]?.event.seq ?? 0);
        this.hasMore = hasMore;
        this.historyWasPartial ||= hasMore;
        if (this.pendingHistory !== null) {
            this.pendingHistory.beforeSeq = this.baseSeq;
            this.pendingHistory.hasMore = hasMore;
            this.pendingHistory.pages.length = 0;
        }
        if (visible.some(entry => entry.event.type === 'turn/start'))
            this.firstPromptPendingTurn = false;
        if (projections !== undefined)
            this.projections.seed(projections);
        this.eventSource.replace(visible, hasMore);
        // A new follow baseline replaces confirmed optimistic inputs with Host-owned rows.
        // Receipt-backed inputs are accepted, not failed, even if their history is outside this window.
        if (projections !== undefined) {
            for (const [requestId, { receipt }] of this.submissionSettlements) {
                if (receipt !== undefined && receipt.seq <= projections.asOfSeq) {
                    this.scheduleObservedRetirement(requestId, receipt.attachments);
                }
            }
        }
        for (const entry of visible)
            this.observeSubmissionEvent(entry.event);
        if (projections !== undefined) {
            const inbox = projections.values.inbox;
            for (const target of ['next-turn', 'next-step']) {
                this.observeSubmissionInsertions(target, inbox?.[target] ?? [], 0, projections.asOfSeq);
            }
        }
        this.notifier.markDirty();
    }
    publishAssistantEntry(result) {
        if (result?.type === 'rebaseline') {
            const events = this.events;
            queueMicrotask(() => {
                if (events !== undefined && this.events === events)
                    events.restart();
            });
            return;
        }
        if (result?.type === 'settlement') {
            this.eventSource.settleAssistant(result.attemptId, result.entry);
            this.observeSubmissionEvent(result.entry.event);
            this.notifier.markDirty();
            return;
        }
        if (result?.type === 'abandonment') {
            this.eventSource.settleAssistant(result.attemptId);
            this.notifier.markDirty();
            return;
        }
        if (result?.type === 'publish') {
            const changed = this.appendLive(result.entry);
            if (result.retireAttemptId !== undefined)
                this.eventSource.settleAssistant(result.retireAttemptId);
            if (changed || result.retireAttemptId !== undefined)
                this.notifier.markDirty();
        }
        else if (result?.type === 'transient') {
            // A live chunk changes no SessionSnapshot field; the event feed alone publishes it.
            this.eventSource.append(result.entry);
        }
    }
    /** Prepend one stream-validated history page. */
    prependWindow(entries, hasMore) {
        if (this.pendingHistory !== null) {
            const pending = this.pendingHistory;
            pending.beforeSeq = entries[0] === undefined ? pending.beforeSeq : SessionLogOffset(entries[0].event.seq);
            pending.hasMore = hasMore;
            pending.pages.push(entries);
            return;
        }
        this.baseSeq = entries[0] === undefined ? this.baseSeq : SessionLogOffset(entries[0].event.seq);
        this.hasMore = hasMore;
        this.historyWasPartial ||= hasMore;
        this.eventSource.prepend(entries, hasMore);
    }
    /** Append one stream-validated live event. */
    appendLive(entry) {
        const event = entry.event;
        const awaitingFirstTurn = this.firstPromptPendingTurn;
        if (event.type === 'turn/start')
            this.firstPromptPendingTurn = false;
        this.eventSource.append(entry);
        // After the feed append: the conversation assembly's animation frame is
        // registered by the feed subscribers above, so the echo-retirement frame
        // scheduled here always runs after the durable node became renderable.
        this.observeSubmissionEvent(event);
        return awaitingFirstTurn !== this.firstPromptPendingTurn;
    }
    /** Observe durable acceptance even when insertion and claim share one projection notification. */
    observeSubmissionEvent(event) {
        if (this.submissionSettlements.size === 0)
            return;
        if (event.type === 'agent/inbox/spliced') {
            const { target, start, removedCount = 0, inserted, outcome } = event.data;
            for (const [requestId, settlement] of this.submissionSettlements) {
                const receipt = settlement.receipt;
                if (receipt?.target !== target || receipt.index === null || receipt.seq >= event.seq)
                    continue;
                const removed = receipt.index >= start && receipt.index < start + removedCount;
                if (removed && outcome === 'canceled')
                    this.retireFailedSubmission(requestId);
                else
                    settlement.receipt = {
                        ...receipt,
                        seq: event.seq,
                        index: removed ? null : receipt.index < start ? receipt.index : receipt.index + inserted.length - removedCount,
                    };
            }
            this.observeSubmissionInsertions(target, inserted, start, event.seq);
            // A queued echo waits for the inbox projection the queue dock renders, which can arrive after this
            // event; retiring it here would empty the dock for a frame. A claim in the same projection notification
            // still retires it through the durable user message.
            for (const message of inserted)
                this.observeSubmissionMessage(message, false, false);
            return;
        }
        if (event.type === 'request/context' || event.type === 'turn/end') {
            for (const [requestId, settlement] of this.submissionSettlements) {
                if (settlement.admitted === undefined && settlement.receipt?.index === null
                    && settlement.receipt.seq < event.seq)
                    this.retireFailedSubmission(requestId);
            }
            return;
        }
        if (event.type === 'user/message')
            this.observeSubmissionMessage(event.data, true);
    }
    observeSubmissionInsertions(target, messages, start, seq) {
        for (const [index, message] of messages.entries()) {
            const source = message.source;
            if (source.kind !== 'user' || !('rpcId' in source))
                continue;
            const settlement = this.submissionSettlements.get(source.rpcId);
            if (settlement === undefined || settlement.retiring || (settlement.receipt?.seq ?? -1) > seq)
                continue;
            // Either proof accepts a prompt; an Inbox row can reach the Client before the prompt receipt. Later splices
            // move the recorded position, so a canceled splice that removes the row retires its echo, queued ones
            // included; a queued echo otherwise leaves once the queue dock renders its row or its message is admitted.
            settlement.receipt = { target, seq, index: start + index, attachments: attachmentRefsIn(message.content) };
            this.acceptPrompt(source.rpcId);
        }
    }
    observeSubmissionMessage(message, admitted, retireQueued = true) {
        const source = message.source;
        if (source.kind !== 'user' || !('rpcId' in source))
            return;
        const settlement = this.submissionSettlements.get(source.rpcId);
        if (settlement === undefined || settlement.retiring)
            return;
        if (!admitted) {
            if (settlement.placement === 'queued' && retireQueued) {
                this.scheduleObservedRetirement(source.rpcId, attachmentRefsIn(message.content));
            }
            return;
        }
        settlement.admitted = attachmentRefsIn(message.content);
        this.retireAdmittedSubmission(source.rpcId);
    }
    /** Retire admitted Chat identities only after stale Inbox rows can no longer reappear. */
    retireAdmittedSubmission(requestId) {
        const settlement = this.submissionSettlements.get(requestId);
        if (settlement?.admitted === undefined)
            return;
        const receipt = settlement.receipt;
        if (receipt?.index === null
            && (this.projections.seqOf('inbox') ?? -1) < receipt.seq)
            return;
        this.scheduleObservedRetirement(requestId, settlement.admitted);
    }
    /** Inbox acceptance retires queued echoes; its watermark completes admitted Chat handoffs. */
    observeSubmissionInbox() {
        if (this.submissionSettlements.size === 0)
            return;
        const inbox = this.projections.get('inbox');
        if (inbox === undefined)
            return;
        const seq = this.projections.seqOf('inbox');
        for (const target of ['next-turn', 'next-step']) {
            if (seq !== undefined)
                this.observeSubmissionInsertions(target, inbox[target], 0, seq);
            for (const message of inbox[target])
                this.observeSubmissionMessage(message, false);
        }
        for (const requestId of this.submissionSettlements.keys())
            this.retireAdmittedSubmission(requestId);
    }
    /**
     * Latch one observed settlement and remove the echo an animation frame
     * later. The delay keeps the echo in the snapshot until the frame in which
     * the durable node (whose assembly frame was registered first) is
     * renderable; the render-time rpcId dedupe hides the one-frame overlap.
     */
    scheduleObservedRetirement(requestId, attachments) {
        const settlement = this.submissionSettlements.get(requestId);
        if (settlement === undefined || settlement.retiring)
            return;
        settlement.retiring = true;
        scheduleFrame(() => { this.finishSubmission(requestId, { reason: 'observed', attachments }); });
    }
    /** Remove one unsettled echo immediately (prompt rejection, abort, or disposal). */
    retireFailedSubmission(requestId) {
        const settlement = this.submissionSettlements.get(requestId);
        if (settlement === undefined || settlement.retiring || settlement.admitted !== undefined)
            return;
        settlement.retiring = true;
        this.finishSubmission(requestId, { reason: 'failed' });
    }
    refreshAcceptedSubmissions() {
        this.acceptedSubmissions = this.pendingSubmissions
            .filter(echo => this.submissionSettlements.get(echo.requestId)?.accepted === true);
    }
    /** Single removal point: drop the echo, publish, then notify the owner. */
    finishSubmission(requestId, retirement) {
        const settlement = this.submissionSettlements.get(requestId);
        /* v8 ignore next -- retiring latches before every schedule, so one settlement never finishes twice. */
        if (settlement === undefined)
            return;
        this.submissionSettlements.delete(requestId);
        this.pendingSubmissions = this.pendingSubmissions.filter(echo => echo.requestId !== requestId);
        if (settlement.accepted)
            this.refreshAcceptedSubmissions();
        this.notifier.markDirty();
        settlement.onRetire?.(retirement);
    }
    /** Publish a terminal background failure only while this stream still owns the Session. */
    failEventStream(events, generation, error) {
        if (generation !== this.openGeneration || this.events !== events)
            return;
        if (!isRemoteFailure(error))
            throw error;
        this.openGeneration++;
        this.clearOlderHistory();
        this.events = undefined;
        this.openPromise = null;
        this.openState = 'error';
        this.openError = error;
        void events.dispose();
        this.notifier.markDirty();
    }
    buildSnapshot() {
        const identity = this.projections.values().subagent;
        return {
            sessionId: this.sessionId,
            ...(this.cwd === undefined ? {} : { cwd: this.cwd }),
            pendingSubmissions: this.acceptedSubmissions,
            running: this.running,
            subagent: this.address === undefined
                ? null
                : {
                    address: this.address.mode === 'unknown' && identity != null
                        ? { ...this.address, mode: identity.mode }
                        : this.address,
                },
            removed: this.removed,
            openState: this.openState,
            openError: this.openError,
            hasMore: this.hasMore,
            historyWasPartial: this.historyWasPartial,
            loadingOlder: this.loadingOlder,
            historyLoadStatus: this.historyLoadStatus,
            promptError: this.promptError,
            blank: this.blankBit,
            lastAgentError: this.lastAgentError,
            promptAttempted: this.promptAttempted,
            // The flag is set before the receipt; the Session leaves blank only once the Host accepted the prompt.
            awaitingFirstTurn: this.firstPromptPendingTurn && !this.blankBit,
        };
    }
    sessionAddress() {
        return this.address === undefined
            ? { kind: 'session', sessionId: this.sessionId }
            : { kind: 'subagent', ...this.address };
    }
}
/** Run one callback on the next animation frame, or a macrotask where no frame clock exists. */
function scheduleFrame(fn) {
    if (typeof requestAnimationFrame === 'function')
        requestAnimationFrame(() => { fn(); });
    else
        setTimeout(fn, 0);
}
/** Attachment references in one structurally-read content block list, in block order. */
function attachmentRefsIn(content) {
    if (!Array.isArray(content))
        return [];
    const refs = [];
    for (const block of content) {
        if (typeof block !== 'object' || block === null)
            continue;
        const candidate = block;
        if ((candidate.type === 'image' || candidate.type === 'file')
            && typeof candidate.attachment === 'object' && candidate.attachment !== null) {
            refs.push(candidate.attachment);
        }
    }
    return refs;
}
