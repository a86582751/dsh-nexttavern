// Generated from runtime/alpha3/src/ui/reader-regex-document-session.ts; edit the TypeScript source.
import { createAuthorBrowserPendingStore, openingReadExpired, openingVariantSettled, terminalBrowserReceipt } from './author-browser-pending.js';
import { scopeReaderCss } from './reader-rendering.js';
import { mountStaticAuthorDocument } from './author-runtime.js';
import { createReaderNativeDocumentFrameFactory } from './reader-native-document-frame.js';
import { createAuthorBrowserOrdinaryPendingStore, createMessageInitializations } from './author-browser-ordinary-pending.js';
import { prepareOrdinaryAuthorChatBatchV3 } from '../core/roleplay-author-chat-state-types.js';
import { authorSharedScopeCaptureV1 } from '../core/roleplay-author-scope-owner.js';
import { readerNativeNamespaceCauseV1, readerNativeSourceOriginV1 } from '../core/author-native-origin.js';
import { AUTHOR_NATIVE_EVENTS_V1 } from '../core/author-native-origin.js';
import { continuePreparedOpening, openingNavigationIntent } from './author-native-session-events.js';
export const readerRegexDocumentTransportV1 = async (request, signal) => {
    const body = request.action === 'read-reader-worldbook' ? { ...request, readerRefsV1: {} } : request;
    const response = await fetch('/api/roleplay/state', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal,
        keepalive: request.action === 'release-reader-binding'
    });
    const reply = await response.json();
    if (!response.ok || !reply.ok)
        throw Error(reply.ok ? 'READER_TRANSPORT_FAILED' : reply.code);
    return reply;
};
const sameBinding = (left, right) => left?.browserSessionId === right.browserSessionId && left.generation === right.generation;
/** Core supplies the independent Reader principal. The parent persists each
 * original operation before dispatch and owns confirmation after realm loss. */
export function createReaderRegexDocumentSession(options) {
    const transport = options.transport ?? readerRegexDocumentTransportV1;
    const view = options.container.ownerDocument.defaultView;
    const store = options.pendingStore ?? createAuthorBrowserPendingStore(view.localStorage);
    const ordinaryStore = options.ordinaryStore ?? createAuthorBrowserOrdinaryPendingStore(view.localStorage);
    let active = true, suspended = false, revision = 0, identity = '', updating = false, recovering = false, writing = false;
    let variableDisplayPending = false;
    let sourceEventsEnabled = false, sourceEventsAbort;
    let navigation;
    let openingTransition;
    let frame, realm, retiredRealm;
    let binding, pending;
    let numerical;
    let messageBodies = [];
    let ordinary = [];
    let queued;
    let recapture;
    const current = () => active && !suspended && options.current();
    const diagnostics = new Map();
    const clearDiagnostics = () => { for (const release of diagnostics.values())
        release(); diagnostics.clear(); };
    const reportExtensionFailure = (failure, scope) => {
        const key = failure.id + ':' + failure.sourceRevision + ':' + failure.code;
        if (diagnostics.has(key))
            return;
        // Only a failed whole page may be recaptured. A slow sibling or
        // unobserved write must not restart the other authors' scripts.
        const blocked = () => recovering || held() || pageInFlight();
        const recapture = scope === 'page' && !blocked() ? options.requestRecapture : undefined;
        const release = options.reportExtensionFailure?.(failure, recapture ? () => {
            if (!current() || blocked())
                return false;
            clearDiagnostics();
            recapture();
            return true;
        } : undefined);
        if (typeof release === 'function')
            diagnostics.set(key, () => { release(); });
    };
    const held = () => pending && pending.state !== 'terminal' && !pending.manualReleased
        || numerical && numerical.state !== 'terminal' || messageBodies.some(row => row.state !== 'terminal')
        || ordinary.some(row => !row.manualReleased);
    const notifyPending = (code) => options.status({ kind: 'pending', pending,
        numerical: numerical?.state !== 'terminal' ? numerical : undefined,
        messageBodies, ordinary, busy: recovering || writing, ...code ? { code } : {} });
    let frameReady = false;
    const notifyReady = () => {
        options.status({ kind: 'ready', messageBodies, ordinary });
        if (frameReady && activeExecution)
            options.adopted?.(activeExecution.snapshot);
    };
    const notifyInactive = () => options.status({ kind: 'inactive', messageBodies, ordinary });
    function recordOrdinary(envelope, acknowledged, code) {
        try {
            if (acknowledged)
                ordinaryStore.acknowledge(envelope);
            else
                ordinaryStore.unknown(envelope, code);
        }
        catch {
            code = acknowledged ? 'AUTHOR_CHAT_ACK_LOCAL_RECORD_PENDING' : 'AUTHOR_CHAT_OUTBOX_UPDATE_FAILED';
        }
        ordinary = ordinaryStore.readReader(options.sessionId);
        return code;
    }
    function recordBody(envelope, result, code) {
        let next;
        try {
            next = store.recordBody(envelope, result, code);
        }
        catch {
            next = { ...envelope, result, code, state: result && result.kind !== 'unknown' ? 'terminal' : 'unknown' };
            code = 'READER_PENDING_STORE_FAILED';
        }
        messageBodies = messageBodies.map(row => row.request.operationId === envelope.request.operationId ? next : row);
        return code;
    }
    function bodyOrigin(plan) {
        if (!plan || plan.writes !== 'source-regex' || plan.origin.encoding !== 'reader-regex-document-origin-v1')
            throw Error('READER_MESSAGE_BODY_DOCUMENT_UNAVAILABLE');
        return readerNativeSourceOriginV1(plan.origin);
    }
    let activeExecution;
    function adoptSnapshot(snapshot) {
        if (snapshot && activeExecution)
            activeExecution = { ...activeExecution, snapshot };
    }
    function retireFrameAfterReceipt(owner, recaptureAfter) {
        const native = frame;
        // Let the normal bridge deliver and observe the receipt before closing
        // its port. A changed body needs a new actual capture and document plan.
        void (async () => {
            const observed = await native?.waitForReceiptObservation();
            if (!current() || realm !== owner)
                return;
            revoke();
            if (held())
                notifyPending();
            else
                notifyInactive();
            if (observed === 'unavailable')
                notifyPending('READER_NATIVE_RECEIPT_UNOBSERVED');
            if (recaptureAfter)
                options.requestRecapture?.();
        })();
    }
    function recordNumerical(envelope, result) {
        try {
            numerical = store.record(envelope, result);
        }
        catch {
            numerical = envelope;
            return 'READER_PENDING_STORE_FAILED';
        }
    }
    function recordResult(envelope, result) {
        try {
            const recorded = store.recordReader(envelope, result);
            if (pending?.request.operationId === envelope.request.operationId)
                pending = recorded;
        }
        catch {
            if (pending?.request.operationId === envelope.request.operationId)
                pending = { ...envelope, result, state: openingVariantSettled(result) ? 'terminal' : 'unknown' };
            return 'READER_PENDING_STORE_FAILED';
        }
    }
    function beginOpeningTransition() {
        const { promise, resolve } = Promise.withResolvers();
        openingTransition = promise;
        const finish = () => {
            if (openingTransition === promise)
                openingTransition = undefined;
            resolve();
        };
        return (handoff) => {
            if (handoff)
                void handoff.then(finish, finish);
            else
                finish();
        };
    }
    function navigateCommitted(owner, envelope, result, messages = activeExecution?.snapshot.messages ?? []) {
        if (result.kind !== 'committed' || !options.navigate)
            return;
        const intent = openingNavigationIntent(result.operationId, result.changed, messages, envelope.request.rows, result.navigation?.swipe);
        if (!result.navigation && !intent.swipe)
            return;
        const token = {}, sourceFrame = frame, sessionId = result.navigation?.sessionId ?? options.sessionId;
        navigation = token;
        // The Host reply must settle before Source can finish its callback.
        // Register this wait without awaiting it from the Host request itself.
        return (async () => {
            try {
                const native = sourceFrame;
                if (native) {
                    // Native receipt observation says nothing about arbitrary
                    // Promise continuations. A committed Core result remains
                    // committed even when its Guest receipt cannot be observed.
                    if (await native.waitForReceiptObservation() === 'unavailable') {
                        if (current() && (realm === owner || owner && retiredRealm === owner) && navigation === token)
                            options.status({ kind: 'failed', code: 'READER_NATIVE_RECEIPT_UNOBSERVED' });
                        return;
                    }
                }
                if (owner && retiredRealm === owner)
                    await sourceFrame?.disposed;
                if (!current() || !(realm === owner || owner && retiredRealm === owner) || navigation !== token
                    || pending?.request.operationId !== envelope.request.operationId
                    || pending.result?.kind !== 'committed'
                    || (pending.result.navigation?.sessionId ?? options.sessionId) !== sessionId)
                    return;
                await options.navigate(sessionId, intent);
            }
            catch (error) {
                if (current() && (realm === owner || owner && retiredRealm === owner) && navigation === token)
                    notifyPending(error instanceof Error ? error.message : 'READER_NAVIGATION_FAILED');
            }
            finally {
                if (navigation === token) {
                    navigation = undefined;
                    void drainUpdates();
                }
            }
        })();
    }
    const release = (target) => {
        void transport({ action: 'release-reader-binding', binding: target }).catch(() => { });
    };
    function releaseQueued() {
        if (queued?.execution.binding && !sameBinding(binding, queued.execution.binding))
            release(queued.execution.binding);
        queued = undefined;
    }
    function startSourceEvents() {
        if (!sourceEventsEnabled || sourceEventsAbort || !binding || !current())
            return;
        const target = binding, abort = new AbortController();
        sourceEventsAbort = abort;
        void (async () => {
            let sourceCursor, transportFailures = 0, lifecycleDelivery = Promise.resolve();
            while (current() && sourceEventsEnabled && sameBinding(binding, target) && !abort.signal.aborted) {
                let reply;
                try {
                    reply = await transport({ action: 'wait-source-events', binding: target, sourceCursor }, abort.signal);
                }
                catch (error) {
                    if (error instanceof TypeError && !abort.signal.aborted && transportFailures++ === 0)
                        continue;
                    throw error;
                }
                transportFailures = 0;
                if (!reply.ok || reply.kind !== 'source-events')
                    throw Error('READER_SOURCE_EVENTS_UNAVAILABLE');
                if (reply.packet.token === sourceCursor)
                    continue;
                sourceCursor = reply.packet.token;
                const packet = reply.packet;
                // Re-enter the read-only wait before an author callback can
                // await a new Story. Event delivery never owns a writer slot.
                queueMicrotask(() => {
                    lifecycleDelivery = lifecycleDelivery.then(async () => {
                        await frame?.started;
                        if (!current() || abort.signal.aborted)
                            return;
                        for (const event of packet.events)
                            await options.eventRouter?.emit(event.type, event.args);
                    }).catch(error => { if (current() && !abort.signal.aborted)
                        options.status({ kind: 'ready', code: String(error) }); });
                });
            }
        })().catch(error => {
            if (!current() || abort.signal.aborted)
                return;
            const code = error instanceof Error ? error.message : String(error);
            if (code === 'READER_BINDING_REVOKED') {
                // A publication can invalidate the read subscription before its
                // caller receives the result. Let the existing receipt drain
                // retire that frame, without cancelling the admitted write.
                frame?.revokeSource();
                if (!deferInvalidation()) {
                    revoke();
                    options.status({ kind: 'inactive', code });
                }
                options.requestRecapture?.();
            }
            else
                options.status({ kind: 'ready', code });
        }).finally(() => { if (sourceEventsAbort === abort)
            sourceEventsAbort = undefined; });
    }
    // Command and generation replies belong to the current frame. Capture
    // this before a whole-page failure disposes its active ports.
    function pageInFlight() {
        return frame && (writing || navigation || frame.awaitingReceipt || frame.pendingGeneration);
    }
    function deferInvalidation() {
        // A command can publish a new row before the old page gets its reply.
        // Only a display change can wait. Leaving this session still disposes it.
        if (!pageInFlight())
            return false;
        queued ??= null;
        void drainUpdates();
        return true;
    }
    function revoke(committedOwner) {
        frameReady = false;
        sourceEventsAbort?.abort();
        sourceEventsAbort = undefined;
        retiredRealm = committedOwner;
        frame?.dispose();
        frame = undefined;
        if (realm)
            options.releaseImages?.(realm);
        realm = undefined;
        binding = undefined;
        identity = '';
        activeExecution = undefined;
        if (!options.surface)
            options.container.replaceChildren();
    }
    try {
        pending = store.readReader(options.sessionId);
        numerical = store.read(options.sessionId);
        messageBodies = store.readReaderBodies(options.sessionId);
        ordinary = ordinaryStore.readReader(options.sessionId);
        if (held())
            notifyPending();
    }
    catch (error) {
        options.status({ kind: 'failed', code: error instanceof Error ? error.message : 'READER_PENDING_UNAVAILABLE' });
    }
    function host(owner, target) {
        const messageWrite = createMessageInitializations();
        return {
            async mutateNamespace(value, documentPlanSha256, request, signal) {
                if (!current() || realm !== owner || !sameBinding(binding, value) || !activeExecution)
                    throw Error('READER_BINDING_REVOKED');
                const snapshot = activeExecution.snapshot;
                if (snapshot.readRevision !== request.readRevision)
                    throw Error('READER_READ_BASIS_CHANGED');
                const plan = activeExecution.program.documents.find(row => row.documentPlanSha256 === documentPlanSha256);
                if (!plan || plan.writes !== 'source-regex' || plan.origin.encoding !== 'reader-regex-document-origin-v1')
                    throw Error('READER_NAMESPACE_WRITE_UNAVAILABLE');
                const shared = request.selector && request.selector.type !== 'message'
                    ? authorSharedScopeCaptureV1(snapshot.sharedScopes, request.selector) : undefined;
                const message = request.selector?.type === 'message'
                    ? messageWrite(snapshot, request.readRevision, request.selector, request.nextVariables) : undefined;
                const capture = message?.capture ?? snapshot.ordinaryChat;
                if (message?.waiting) {
                    const result = await message.waiting;
                    if (!current() || realm !== owner || signal.aborted)
                        throw Error('READER_BINDING_REVOKED');
                    if (!result.ok || result.kind !== 'reader-namespace-mutated')
                        throw Error('AUTHOR_CHAT_WRITE_ACK_UNKNOWN');
                    if (result.reply.kind === 'refused')
                        return { reply: result.reply };
                    if (!result.snapshot || result.snapshot !== activeExecution?.snapshot || !('namespace' in result.reply.root))
                        throw Error('READER_READ_BASIS_CHANGED');
                    return { reply: { kind: 'no-update', root: result.reply.root }, snapshot: result.snapshot };
                }
                const cause = readerNativeNamespaceCauseV1(plan.origin), operation = shared ? { kind: 'shared-scope', sourceNamespace: snapshot.ordinaryChat.root.namespace,
                    expectedRoot: shared.root, operationId: request.operationId, values: request.nextVariables, cause }
                    : prepareOrdinaryAuthorChatBatchV3(capture.root, request.nextVariables, request.operationId, cause, capture.scopeRef), envelope = ordinaryStore.beginReader(target, operation);
                ordinary = ordinaryStore.readReader(options.sessionId);
                writing = true;
                notifyPending();
                let reply;
                try {
                    const pending = transport({ action: 'mutate-reader-namespace', binding: target, documentPlanSha256, request }, signal);
                    message?.track?.(pending);
                    const result = await pending;
                    if (!result.ok || result.kind !== 'reader-namespace-mutated')
                        throw Error('AUTHOR_CHAT_WRITE_ACK_UNKNOWN');
                    reply = result;
                }
                catch (error) {
                    writing = false;
                    const code = error instanceof Error ? error.message : 'AUTHOR_CHAT_WRITE_ACK_UNKNOWN';
                    // This specific refusal precedes admission. Other 409s can follow a commit.
                    if (code === 'AUTHOR_CHAT_NUMERICAL_KEY_RESERVED') {
                        const warning = recordOrdinary(envelope, true);
                        if (current()) {
                            if (warning || held())
                                notifyPending(warning);
                            else
                                notifyReady();
                        }
                    }
                    else {
                        const warning = recordOrdinary(envelope, false, code);
                        if (current())
                            notifyPending(warning ?? code);
                        retireFrameAfterReceipt(owner, true);
                    }
                    throw error;
                }
                const code = recordOrdinary(envelope, true);
                writing = false;
                if (current() && realm === owner)
                    adoptSnapshot(reply.snapshot);
                if (reply.reply.kind === 'committed' || reply.reply.kind === 'replayed') {
                    publishVariableDisplay();
                    if (!reply.snapshot)
                        retireFrameAfterReceipt(owner, true);
                }
                if (current()) {
                    if (code || held())
                        notifyPending(code);
                    else
                        notifyReady();
                }
                return { reply: reply.reply, ...reply.snapshot ? { snapshot: reply.snapshot } : {} };
            },
            async mutateMessageBody(value, documentPlanSha256, request, signal) {
                if (!current() || realm !== owner || !sameBinding(binding, value) || !activeExecution)
                    throw Error('READER_BINDING_REVOKED');
                const envelope = store.beginReaderBody(target, documentPlanSha256, bodyOrigin(activeExecution.program.documents.find(row => row.documentPlanSha256 === documentPlanSha256)), request);
                messageBodies = store.readReaderBodies(options.sessionId);
                writing = true;
                notifyPending();
                try {
                    const reply = await transport({ action: 'mutate-reader-message-body', binding: target,
                        documentPlanSha256, request: envelope.request }, signal);
                    if (!reply.ok || reply.kind !== 'reader-message-body-mutated')
                        throw Error('READER_MESSAGE_BODY_ACK_UNKNOWN');
                    const code = recordBody(envelope, reply.result);
                    writing = false;
                    if (reply.result.kind === 'committed' || reply.result.kind === 'unknown')
                        retireFrameAfterReceipt(owner, true);
                    if (current()) {
                        if (code || held())
                            notifyPending(code);
                        else
                            notifyReady();
                    }
                    return { result: reply.result };
                }
                catch (error) {
                    writing = false;
                    const code = error instanceof Error ? error.message : 'READER_MESSAGE_BODY_ACK_UNKNOWN';
                    recordBody(envelope, undefined, code);
                    if (current())
                        notifyPending(code);
                    retireFrameAfterReceipt(owner, true);
                    throw error;
                }
            },
            closeBinding: async (value) => { await transport({ action: 'release-reader-binding', binding: value }); },
            async mvuTrial(value, documentPlanSha256, request, signal) {
                if (request.action !== 'close' && (!current() || realm !== owner || !sameBinding(binding, value)))
                    throw Error('READER_BINDING_REVOKED');
                const reply = await transport({ action: 'reader-mvu-trial', binding: value, documentPlanSha256, request }, request.action === 'close' ? undefined : signal);
                if (!reply.ok || reply.kind !== 'reader-mvu-trial')
                    throw Error('AUTHOR_NATIVE_MVU_TRIAL_UNAVAILABLE');
                return reply.result;
            },
            async generation(value, documentPlanSha256, request, signal) {
                if (!current() || realm !== owner || !sameBinding(binding, value))
                    throw Error('READER_BINDING_REVOKED');
                const reply = await transport({ action: 'reader-generation', binding: target, documentPlanSha256, request }, signal);
                if (!reply.ok || reply.kind !== 'reader-generation')
                    throw Error('AUTHOR_GENERATION_UNAVAILABLE');
                if (reply.result.kind === 'generation-update' && current() && realm === owner)
                    adoptSnapshot(reply.result.snapshot);
                return reply.result;
            },
            async readWorldbook(value, documentPlanSha256, request, signal) {
                if (!current() || realm !== owner || !sameBinding(binding, value))
                    throw Error('READER_BINDING_REVOKED');
                const reply = await transport({ action: 'read-reader-worldbook', binding: target, documentPlanSha256, request }, signal);
                if (!reply.ok || reply.kind !== 'reader-worldbook-read')
                    throw Error('AUTHOR_WORLDBOOK_READ_UNAVAILABLE');
                return reply.book;
            },
            async executeCommands(value, documentPlanSha256, request, signal) {
                if (!current() || realm !== owner || !sameBinding(binding, value))
                    throw Error('READER_BINDING_REVOKED');
                const reply = await transport({ action: 'execute-reader-commands', binding: target, documentPlanSha256, request }, signal);
                if (!reply.ok || reply.kind !== 'reader-commands-executed')
                    throw Error('AUTHOR_NATIVE_COMMAND_ACK_UNKNOWN');
                if (current() && realm === owner)
                    adoptSnapshot(reply.snapshot);
                return reply;
            },
            async replaceNumerical(value, documentPlanSha256, readRevision, operation, signal) {
                if (!current() || realm !== owner || !sameBinding(binding, value))
                    throw Error('READER_BINDING_REVOKED');
                const envelope = store.beginReaderNumerical(target, documentPlanSha256, readRevision, operation);
                numerical = envelope;
                writing = true;
                notifyPending();
                let reply;
                try {
                    const result = await transport({ action: 'save-reader-numerical', binding: target,
                        documentPlanSha256, readRevision, operation: envelope.operation }, signal);
                    if (!result.ok || result.kind !== 'reader-numerical-saved')
                        throw Error('READER_WRITE_ACK_UNKNOWN');
                    reply = result;
                }
                catch (error) {
                    writing = false;
                    recordNumerical(envelope);
                    if (current() && realm === owner && sameBinding(binding, target))
                        revoke();
                    if (current())
                        notifyPending(error instanceof Error ? error.message : 'READER_WRITE_ACK_UNKNOWN');
                    throw error;
                }
                writing = false;
                if (current() && realm === owner)
                    adoptSnapshot(reply.snapshot);
                const code = recordNumerical(envelope, reply.result);
                if (reply.result.operation?.outcome === 'updated')
                    publishVariableDisplay();
                if (!terminalBrowserReceipt(reply.result)) {
                    if (current() && realm === owner && sameBinding(binding, target))
                        revoke();
                    if (current())
                        notifyPending(code ?? reply.result.code);
                }
                else if (current() && realm === owner && sameBinding(binding, target)) {
                    if (code)
                        notifyPending(code);
                    else
                        notifyReady();
                }
                return reply;
            },
            async mutateOpeningVariants(value, documentPlanSha256, request, signal) {
                const navigationMessages = activeExecution?.snapshot.messages ?? [];
                if (!current() || realm !== owner || !sameBinding(binding, value))
                    throw Error('READER_BINDING_REVOKED');
                const envelope = store.beginReader(target, documentPlanSha256, request);
                const finish = beginOpeningTransition();
                let handoff;
                try {
                    pending = envelope;
                    writing = true;
                    notifyPending();
                    let reply;
                    try {
                        const result = await transport({ action: 'mutate-opening-variants', binding: target,
                            documentPlanSha256, request: envelope.request }, signal);
                        if (!result.ok || result.kind !== 'opening-variants-mutated')
                            throw Error('READER_WRITE_ACK_UNKNOWN');
                        reply = result;
                        if (result.result.kind === 'prepared') {
                            const warning = recordResult(envelope, result.result);
                            if (warning)
                                throw Error(warning);
                            reply = { ...result, result: await continuePreparedOpening(options.sessionId, result.result, options.startPendingOpeningSource, transport) };
                        }
                    }
                    catch (error) {
                        writing = false;
                        const code = error instanceof Error ? error.message : 'READER_WRITE_ACK_UNKNOWN';
                        try {
                            const recorded = store.recordReader(envelope, undefined, code);
                            if (pending?.request.operationId === envelope.request.operationId)
                                pending = recorded;
                        }
                        catch {
                            if (pending?.request.operationId === envelope.request.operationId)
                                pending = { ...envelope, state: 'unknown', code };
                        }
                        if (current() && realm === owner && sameBinding(binding, target))
                            revoke();
                        if (current())
                            notifyPending(code);
                        throw error;
                    }
                    writing = false;
                    if (current() && realm === owner)
                        adoptSnapshot(reply.snapshot);
                    const storageCode = recordResult(envelope, reply.result);
                    if (reply.result.kind === 'unknown') {
                        if (current() && realm === owner && sameBinding(binding, target))
                            revoke();
                        if (current())
                            notifyPending(reply.result.code);
                    }
                    else if (current() && realm === owner && sameBinding(binding, target)) {
                        const expired = openingReadExpired(reply.result);
                        if (storageCode)
                            notifyPending(storageCode);
                        else if (!expired)
                            notifyReady();
                        if (expired)
                            retireFrameAfterReceipt(owner, true);
                    }
                    handoff = navigateCommitted(owner, envelope, reply.result, navigationMessages);
                    return { result: reply.result, ...reply.snapshot ? { snapshot: reply.snapshot } : {} };
                }
                finally {
                    finish(handoff);
                }
            },
        };
    }
    function apply(execution, render) {
        if (held()) {
            queued = { execution, render };
            revoke();
            notifyPending();
            return;
        }
        const key = execution.program.programSha256 + ':' + execution.backend
            + ':' + (execution.binding?.browserSessionId ?? 'readonly') + ':' + (execution.binding?.generation ?? '');
        if (key !== identity || !frame) {
            clearDiagnostics();
            revoke();
            identity = key;
            const owner = {};
            realm = owner;
            binding = execution.binding;
            activeExecution = execution;
            startSourceEvents();
            const surface = options.surface?.(), outer = surface?.outer ?? options.container.ownerDocument.createElement('iframe');
            if (!surface) {
                outer.className = 'rp-author-guard-frame';
                outer.title = '作者正则阅读文档';
                options.container.append(outer);
            }
            const target = execution.binding ?? { sessionId: options.sessionId, browserSessionId: crypto.randomUUID(),
                generation: execution.snapshot.generation, programSha256: execution.program.programSha256 };
            options.status({ kind: 'starting' });
            const frameOptions = {
                ...options.reportExtensionFailure ? { reportExtensionFailure } : {},
                presetLibrary: execution.presetLibrary, characterLibrary: execution.characterLibrary,
                eventRoute: options.eventRouter,
                rendered: plan => {
                    if (!current() || realm !== owner)
                        return;
                    const message = activeExecution?.snapshot.messages.find(row => row.messageId === plan.origin.message.messageId
                        && row.nativeSeq === plan.origin.message.seq);
                    if (!message)
                        return;
                    const event = message.role === 'user' ? AUTHOR_NATIVE_EVENTS_V1.USER_MESSAGE_RENDERED
                        : AUTHOR_NATIVE_EVENTS_V1.CHARACTER_MESSAGE_RENDERED;
                    void options.eventRouter?.emit(event, [message.index]).catch(error => {
                        if (current() && realm === owner)
                            options.status({ kind: 'ready', code: String(error) });
                    });
                },
                surface, ...execution.binding ? { host: host(owner, execution.binding) } : {},
                current: () => current() && realm === owner,
                mountStaticDocument: (container, html, layout) => mountStaticAuthorDocument(container, html, {
                    current: () => current() && realm === owner, fill: options.fill, layout
                }),
                layout: () => { }, startupDeadlineMs: 15000,
                diagnostic: code => { if (current() && realm === owner)
                    options.status({ kind: 'starting', code }); },
                failed: code => {
                    if (!current() || realm !== owner)
                        return;
                    revoke(code === 'READER_COMMITTED_SOURCE_REVOKED' ? owner : undefined);
                    if (held())
                        notifyPending(code);
                    else
                        options.status({ kind: 'failed', code });
                },
                onImages: (pageId, values) => { if (current() && realm === owner)
                    options.images?.(owner, pageId, values); },
            };
            const factory = options.createFrame ?? createReaderNativeDocumentFrameFactory(execution.program.documents, options.nativeLibraries, { parentOrigins: execution.parentOrigins, commandUi: options.commandUi,
                scene: execution.authorScene ? surface?.authorScene(execution.authorScene) : undefined });
            const controller = factory(outer, target, execution.program, frameOptions);
            frame = controller;
            void controller.started.then(() => {
                if (current() && realm === owner) {
                    frameReady = true;
                    if (held())
                        notifyPending();
                    else
                        notifyReady();
                    startSourceEvents();
                }
            }).catch(() => { });
        }
        activeExecution = execution;
        if (execution.presetLibrary)
            frame.publishPresetLibrary?.(execution.presetLibrary);
        if (execution.characterLibrary)
            frame.publishCharacterLibrary?.(execution.characterLibrary);
        frame.render({ ...render, css: scopeReaderCss(render.css), renderRevision: ++revision });
        frame.publishSnapshot(execution.snapshot);
        if (frameReady)
            notifyReady();
    }
    // A newly fetched display can replace the writing iframe. Use the
    // existing receipt drain so consecutive guest writes finish first.
    function publishVariableDisplay() {
        variableDisplayPending = true;
        void drainUpdates();
    }
    async function drainUpdates() {
        if (updating)
            return;
        updating = true;
        try {
            while ((queued !== undefined || variableDisplayPending) && current()) {
                // A display refresh can lose its projection while a Source write is
                // admitted. Keep its realm until the guest observes the receipt.
                const visible = frame;
                const receipt = visible && await visible.waitForReceiptObservation();
                if (!current())
                    break;
                // Keep the originating port only across an ordinary redraw.
                // On release, recheck the guest's immediate follow-up writes.
                const generation = receipt !== 'unavailable' && visible?.pendingGeneration;
                if (generation) {
                    await generation;
                    continue;
                }
                // A committed variable change already invalidates the display.
                // Do not recapture the superseded scope before that read.
                const refresh = variableDisplayPending ? options.requestVariableDisplay : undefined;
                variableDisplayPending = false;
                refresh?.();
                if (receipt === 'unavailable' && frame === visible) {
                    options.status({ kind: 'failed', code: 'READER_NATIVE_RECEIPT_UNOBSERVED' });
                    return;
                }
                if (navigation || queued === undefined)
                    break;
                if (held()) {
                    if (!writing && frame)
                        revoke();
                    notifyPending();
                    break;
                }
                const next = queued;
                queued = undefined;
                if (!next) {
                    revoke();
                    notifyInactive();
                    continue;
                }
                const { execution, render } = next;
                // The reader service advances readRevision across captures
                // and committed results. A response queued before that commit
                // cannot receive the newer snapshot under a different binding.
                if (activeExecution && execution.snapshot.readRevision < activeExecution.snapshot.readRevision) {
                    if (execution.binding && sameBinding(binding, execution.binding)) {
                        apply({ ...execution, snapshot: activeExecution.snapshot }, render);
                    }
                    else {
                        if (execution.binding)
                            release(execution.binding);
                        revoke();
                        notifyInactive();
                        if (!refresh)
                            options.requestRecapture?.();
                    }
                }
                else
                    apply(execution, render);
            }
        }
        finally {
            updating = false;
        }
    }
    async function recover(action) {
        if (numerical && numerical.state !== 'terminal')
            return recoverNumerical(action === 'retry-opening-variants');
        if (!pending || writing || recovering)
            return false;
        const envelope = pending, owner = realm;
        const finish = beginOpeningTransition();
        let handoff;
        let code;
        recovering = true;
        notifyPending();
        try {
            const reply = await transport({ action, sessionId: options.sessionId, operationId: envelope.request.operationId });
            if (!reply.ok || reply.kind !== 'opening-variants-confirmed')
                throw Error('READER_WRITE_ACK_UNKNOWN');
            let result = reply.result;
            if (result.kind === 'prepared') {
                const warning = recordResult(envelope, result);
                if (warning)
                    throw Error(warning);
                result = await continuePreparedOpening(options.sessionId, result, options.startPendingOpeningSource, transport);
            }
            code = recordResult(envelope, result) ?? (result.kind === 'unknown' ? result.code : undefined);
            handoff = navigateCommitted(owner, envelope, result);
            return pending?.request.operationId === envelope.request.operationId && openingVariantSettled(result);
        }
        catch (error) {
            code = error instanceof Error ? error.message : 'READER_WRITE_ACK_UNKNOWN';
            return false;
        }
        finally {
            finish(handoff);
            recovering = false;
            if (current()) {
                if (code || held())
                    notifyPending(code);
                else
                    notifyInactive();
            }
        }
    }
    async function recoverNumerical(retry) {
        if (!numerical || writing || recovering)
            return false;
        const envelope = numerical;
        recovering = true;
        notifyPending();
        let code;
        try {
            const reply = await transport({ action: retry ? 'retry-reader-numerical' : 'confirm-reader-numerical',
                operation: envelope.operation });
            if (!reply.ok || reply.kind !== 'reader-numerical-saved')
                throw Error('READER_WRITE_ACK_UNKNOWN');
            const storageCode = recordNumerical(envelope, reply.result), terminal = terminalBrowserReceipt(reply.result);
            code = storageCode ?? (!terminal ? reply.result.code : undefined);
            if (storageCode || !terminal)
                return false;
            // Confirmation returns durable facts; it cannot revive the old
            // Source callback or lend its binding to a newly opened page.
            releaseQueued();
            revoke();
            if (current() && reply.result.operation?.outcome === 'updated')
                options.requestVariableDisplay?.();
            return true;
        }
        catch (error) {
            code = error instanceof Error ? error.message : 'READER_WRITE_ACK_UNKNOWN';
            return false;
        }
        finally {
            recovering = false;
            if (current()) {
                if (code || held())
                    notifyPending(code);
                else
                    notifyInactive();
            }
        }
    }
    async function recoveryExecution() {
        return queued?.execution ?? await new Promise(resolve => {
            recapture = resolve;
            if (options.requestRecapture)
                options.requestRecapture();
            else {
                recapture = undefined;
                resolve(undefined);
            }
        });
    }
    function recoveryDocument(execution, original) {
        return execution.program.documents.find(row => {
            if (row.writes !== 'source-regex' || row.origin.encoding !== 'reader-regex-document-origin-v1')
                return false;
            const actual = readerNativeSourceOriginV1(row.origin);
            return actual.sourceRecordSessionId === original.sourceRecordSessionId && actual.importId === original.importId
                && actual.rawSha256 === original.rawSha256 && actual.descriptorSha256 === original.descriptorSha256
                && actual.htmlSha256 === original.htmlSha256 && actual.htmlSpan.start === original.htmlSpan.start
                && actual.htmlSpan.end === original.htmlSpan.end && actual.carrier.seq === original.carrier.seq
                && actual.carrier.messageId === original.carrier.messageId;
        });
    }
    function refreshRecovery(variables) {
        if (!current())
            return;
        if (variables)
            options.requestVariableDisplay?.();
        options.requestRecapture?.();
    }
    async function recoverOrdinary(operationId, retry, refresh = refreshRecovery) {
        const envelope = ordinary.find(row => row.operation.operationId === operationId);
        if (!envelope || writing || recovering)
            return false;
        recovering = true;
        notifyPending();
        let code;
        let applied;
        try {
            if (retry) {
                const execution = await recoveryExecution();
                if (!execution?.binding)
                    throw Error('READER_NAMESPACE_DOCUMENT_UNAVAILABLE');
                const plan = recoveryDocument(execution, envelope.operation.cause);
                if (!plan)
                    throw Error('READER_NAMESPACE_DOCUMENT_UNAVAILABLE');
                const reply = await transport({ action: 'retry-reader-namespace', binding: execution.binding,
                    documentPlanSha256: plan.documentPlanSha256, operation: envelope.operation });
                if (!reply.ok || reply.kind !== 'reader-namespace-mutated')
                    throw Error('AUTHOR_CHAT_WRITE_ACK_UNKNOWN');
                code = recordOrdinary(envelope, true);
                applied = reply.reply.kind === 'committed' || reply.reply.kind === 'replayed';
            }
            else {
                const reply = await transport({ action: 'confirm-reader-namespace', sessionId: options.sessionId, operation: envelope.operation });
                if (!reply.ok || reply.kind !== 'reader-namespace-confirmed')
                    throw Error('AUTHOR_CHAT_RECEIPT_UNAVAILABLE');
                if (reply.receipt.kind !== 'applied') {
                    code = reply.receipt.kind === 'pending' ? 'AUTHOR_CHAT_RECEIPT_PENDING' : 'AUTHOR_CHAT_RECEIPT_UNCONFIRMED';
                    code = recordOrdinary(envelope, false, code) ?? code;
                    return false;
                }
                code = recordOrdinary(envelope, true);
                applied = true;
            }
            if (code)
                return false;
            releaseQueued();
            revoke();
            refresh(applied);
            return true;
        }
        catch (error) {
            code = error instanceof Error ? error.message : 'AUTHOR_CHAT_RECEIPT_UNAVAILABLE';
            code = recordOrdinary(envelope, false, code) ?? code;
            return false;
        }
        finally {
            recovering = false;
            if (current())
                notifyPending(code);
        }
    }
    async function recoverBody(operationId, retry, refresh = refreshRecovery) {
        const envelope = messageBodies.find(row => row.request.operationId === operationId);
        if (!envelope || writing || recovering)
            return false;
        recovering = true;
        notifyPending();
        let code;
        try {
            let request = { action: 'confirm-reader-message-body', sessionId: options.sessionId, operationId };
            if (retry) {
                const execution = await recoveryExecution();
                if (!execution?.binding)
                    throw Error('READER_MESSAGE_BODY_DOCUMENT_UNAVAILABLE');
                const original = envelope.origin;
                const plan = recoveryDocument(execution, original);
                if (!plan)
                    throw Error('READER_MESSAGE_BODY_DOCUMENT_UNAVAILABLE');
                request = { action: 'retry-reader-message-body', binding: execution.binding,
                    documentPlanSha256: plan.documentPlanSha256, request: envelope.request, origin: original };
            }
            const reply = await transport(request);
            if (!reply.ok || reply.kind !== (retry ? 'reader-message-body-mutated' : 'reader-message-body-confirmed'))
                throw Error('READER_MESSAGE_BODY_ACK_UNKNOWN');
            if (!('result' in reply))
                throw Error('READER_MESSAGE_BODY_ACK_UNKNOWN');
            const result = reply.result;
            code = recordBody(envelope, result) ?? (result.kind === 'unknown' ? result.code : undefined);
            if (result.kind === 'unknown' || code)
                return false;
            releaseQueued();
            revoke();
            refresh(false);
            return true;
        }
        catch (error) {
            code = error instanceof Error ? error.message : 'READER_MESSAGE_BODY_ACK_UNKNOWN';
            return false;
        }
        finally {
            recovering = false;
            if (current())
                notifyPending(code);
        }
    }
    // Cold confirmation reads the original operation; it never revives Source.
    // The view installs this controller in its current-owner ref after the
    // constructor returns. Cold confirmation must not inspect that ref early.
    if (messageBodies.some(row => row.state !== 'terminal') || ordinary.some(row => !row.manualReleased))
        void Promise.resolve().then(async () => {
            // Separate message and chat addresses can both have lost a receipt.
            // Reopen once after the last confirmation, with the final data.
            let recovered = false, variables = false;
            const collect = (changed) => { recovered = true; variables ||= changed; };
            for (const row of messageBodies)
                if (current() && row.state !== 'terminal')
                    await recoverBody(row.request.operationId, false, collect);
            for (const row of ordinary)
                if (current() && !row.manualReleased)
                    await recoverOrdinary(row.operation.operationId, false, collect);
            if (recovered)
                refreshRecovery(variables);
        });
    function retirePage() {
        clearDiagnostics();
        recapture?.(undefined);
        recapture = undefined;
        releaseQueued();
        revoke();
    }
    function dispose() {
        if (!active)
            return;
        active = false;
        view?.removeEventListener('pagehide', onPageHide);
        view?.removeEventListener('pageshow', onPageShow);
        retirePage();
    }
    function onPageHide(event) {
        if (!event.persisted) {
            dispose();
            return;
        }
        // The guest closes its bridge on pagehide. A cached page keeps its
        // Reader controller and pending receipts, and recaptures on return.
        suspended = true;
        retirePage();
    }
    function onPageShow(event) {
        if (!event.persisted || !suspended)
            return;
        suspended = false;
        if (current())
            options.requestRecapture?.();
    }
    view?.addEventListener('pagehide', onPageHide);
    view?.addEventListener('pageshow', onPageShow);
    return {
        hasFrame: () => !!frame,
        openingTransition: () => current() ? openingTransition : undefined,
        setSourceEventsEnabled(enabled) {
            sourceEventsEnabled = enabled;
            if (enabled)
                startSourceEvents();
            else {
                sourceEventsAbort?.abort();
                sourceEventsAbort = undefined;
            }
        },
        invalidate() {
            if (!active)
                return;
            clearDiagnostics();
            recapture?.(undefined);
            recapture = undefined;
            releaseQueued();
            if (deferInvalidation())
                return;
            revoke();
            if (held())
                notifyPending();
            else
                notifyInactive();
        },
        update(execution, render) {
            if (!current())
                return;
            // A redraw creates a new binding even when the author source has
            // not changed. The scene identity only changes with its source.
            if (binding && (!execution.binding || activeExecution?.authorScene?.identity !== execution.authorScene?.identity))
                frame?.revokeSource();
            if (queued?.execution.binding && (!execution.binding || !sameBinding(execution.binding, queued.execution.binding))
                && !sameBinding(binding, queued.execution.binding))
                release(queued.execution.binding);
            queued = { execution, render };
            const waiting = recapture;
            recapture = undefined;
            waiting?.(execution);
            void drainUpdates();
        },
        confirm: () => recover('confirm-opening-variants'),
        retry: () => recover('retry-opening-variants'),
        confirmMessageBody: (operationId) => recoverBody(operationId, false),
        retryMessageBody: (operationId) => recoverBody(operationId, true),
        confirmOrdinary: (operationId) => recoverOrdinary(operationId, false),
        retryOrdinary: (operationId) => recoverOrdinary(operationId, true),
        showCurrentPageWithOrdinaryUnknown(operationId) {
            const envelope = ordinary.find(row => row.operation.operationId === operationId);
            if (!envelope)
                return;
            let code;
            try {
                ordinaryStore.release(envelope);
            }
            catch {
                code = 'AUTHOR_CHAT_RELEASE_LOCAL_ONLY';
            }
            ordinary = ordinaryStore.readReader(options.sessionId);
            revoke();
            if (current()) {
                if (code || held())
                    notifyPending(code);
                else
                    notifyInactive();
                options.requestVariableDisplay?.();
                if (queued)
                    void drainUpdates();
                else
                    options.requestRecapture?.();
            }
        },
        releasePending() {
            if (!pending)
                return;
            store.releaseReader(pending);
            pending = { ...pending, manualReleased: true };
            releaseQueued();
            revoke();
            if (current())
                notifyInactive();
        },
        dispose,
    };
}
