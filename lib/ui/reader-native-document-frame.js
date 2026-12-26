// Generated from runtime/alpha3/src/ui/reader-native-document-frame.ts; edit the TypeScript source.
import { createAuthorReaderSurface } from '../core/tavern-author-reader-surface.js';
import { runAuthorNativeMvuTrial } from './author-native-mvu-trial.js';
import { createAuthorToasts } from './author-native-helper-frame.js';
import { createAuthorNativeMessageVariables } from '../core/author-native-message-variables.js';
import { createAuthorNativeSessionEventRouter } from './author-native-session-events.js';
import { createReaderFrameFields, readerFrameData, readerInlineJson, readerNativeDocumentHtml, readerSdkFromFrame } from './reader-native-document-sdk.js';
export { readerNativeDocumentHtml } from './reader-native-document-sdk.js';
/** Reversible factory for the normal Reader session seam. It deliberately
 * refuses to pretend opaque parent access or iframe removal is a hard kill. */
export function createReaderNativeDocumentFrameFactory(documents, libraries = [], settings) {
    return (outer, binding, program, options) => {
        const view = outer.ownerDocument.defaultView, abort = new AbortController(), frames = new Map();
        const commandInteractions = new Map();
        const eventRoute = options.eventRoute ?? createAuthorNativeSessionEventRouter(), auxiliary = new Map();
        let generationDrain;
        function releaseGeneration(operationId) {
            if (!auxiliary.delete(operationId))
                return;
            eventRoute.retireGenerationFilters(operationId, []);
            if (!auxiliary.size) {
                generationDrain?.resolve();
                generationDrain = undefined;
            }
        }
        let pendingDocuments = documents.length;
        const messageDocuments = new Map();
        for (const plan of documents) {
            const messageId = plan.origin.message.messageId;
            let message = messageDocuments.get(messageId);
            if (!message) {
                message = { pending: 0, rendered: new Set() };
                messageDocuments.set(messageId, message);
            }
            message.pending++;
        }
        const replies = new Set();
        let unobservedReceipt = false, observedReceipt = false;
        let draining;
        const surface = options.surface ?? createAuthorReaderSurface(outer, { current: options.current,
            sessionId: binding.sessionId, reportExtensionFailure: options.reportExtensionFailure,
            layout: options.layout, mountStaticDocument: options.mountStaticDocument, nativeDocuments: true });
        let active = true, booted = false, eventSequence = 0, snapshot;
        let sourceRevoked = false;
        let presetLibrary = options.presetLibrary, characterLibrary = options.characterLibrary;
        let scene, bootstrapOwner, bootstrapSequence = 0;
        let fieldArguments = new WeakMap();
        let inlineArguments = new WeakMap();
        const librarySources = libraries.map(library => library.javascript);
        const frameFields = createReaderFrameFields();
        function argumentFor(value) {
            let argument = fieldArguments.get(value);
            if (!argument) {
                argument = { fields: frameFields(value) };
                fieldArguments.set(value, argument);
            }
            return argument;
        }
        function bootstrapJson(value) {
            let text = inlineArguments.get(value);
            if (text === undefined) {
                text = readerInlineJson(value);
                inlineArguments.set(value, text);
            }
            return text;
        }
        function sceneBootstrap(frame, values) {
            // Both the additions and their references travel on the scene control port.
            const additions = [];
            const keys = values.map(argument => {
                if (argument === undefined)
                    return null;
                if (argument.key === undefined) {
                    argument.key = ++bootstrapSequence;
                    additions.push([argument.key, argument.fields]);
                }
                return argument.key;
            });
            // The scene control port orders this group's SDK and libraries
            // before later children and the final bootstrap release.
            const first = bootstrapOwner === undefined;
            return { sdk: first ? readerSdkFromFrame() : '', libraries: first ? librarySources : [],
                bootstrap: { owner: bootstrapOwner ??= crypto.randomUUID(), keys, additions, frame } };
        }
        function releaseBootstrap() {
            if (bootstrapOwner) {
                scene.releaseReaderBootstrap(bootstrapOwner);
                bootstrapOwner = undefined;
            }
            fieldArguments = new WeakMap();
            inlineArguments = new WeakMap();
        }
        let resolveStarted, rejectStarted, resolveDisposed;
        const started = new Promise((yes, no) => { resolveStarted = yes; rejectStarted = no; });
        void started.catch(() => { });
        const disposed = new Promise(yes => { resolveDisposed = yes; });
        let resolveBridgeRevoked, resolveFramesRemoved;
        const lifecycle = { backend: 'native-browser', hardTermination: 'unavailable',
            bridgeRevoked: new Promise(yes => { resolveBridgeRevoked = yes; }),
            framesRemoved: new Promise(yes => { resolveFramesRemoved = yes; }) };
        const current = () => active && options.current();
        const reportFailure = (code, plan, impact, location) => {
            if (impact === 'partial' && ['AUTHOR_GENERATION_CANCELLED', 'ABORTED'].includes(code))
                return;
            if (code === 'READER_BINDING_REVOKED')
                impact = 'story-paused';
            options.reportExtensionFailure?.({ schemaVersion: 1, sessionId: binding.sessionId, id: (plan?.documentPlanSha256 ?? 'reader') + ':' + code,
                extension: 'reader', code, phase: 'document', sourceRevision: program.programSha256, impact,
                sourcePointer: plan?.origin.encoding === 'reader-regex-document-origin-v1' ? plan.origin.regex?.pointer : undefined,
                scriptIdentity: plan?.origin.encoding === 'reader-regex-document-origin-v1' ? plan.origin.regex?.id : undefined,
                messageId: plan?.origin.message.messageId, reason: code, ...location });
        };
        function finishDocument(plan, row, rendered) {
            const messageId = plan.origin.message.messageId;
            // A ready document may lose its layout bridge while another document
            // is mounting. It can no longer stand for the message, but has already settled.
            if (row.finished) {
                messageDocuments.get(messageId)?.rendered.delete(plan);
                return;
            }
            const message = messageDocuments.get(messageId);
            row.finished = true;
            if (rendered)
                message.rendered.add(plan);
            if (--message.pending === 0) {
                messageDocuments.delete(messageId);
                const survivor = message.rendered.values().next().value;
                if (survivor)
                    options.rendered?.(survivor);
            }
            if (--pendingDocuments === 0) {
                releaseBootstrap();
                view.clearTimeout(deadline);
                if (frames.size)
                    resolveStarted();
                else {
                    const code = 'READER_NATIVE_STARTUP_FAILED';
                    reportFailure(code, undefined, 'story-paused');
                    rejectStarted(Error(code));
                    options.failed?.(code);
                }
            }
        }
        const deadline = view.setTimeout(() => {
            if (!current())
                return;
            const code = 'READER_NATIVE_STARTUP_DEADLINE';
            // A session failure tears down every frame. Settle only the stalled
            // documents when a live sibling can still serve the Reader.
            if ([...frames.values()].some(row => row.ready)) {
                for (const row of frames.values())
                    if (!row.ready)
                        failDocument(row, code);
                return;
            }
            rejectStarted(Error(code));
            reportFailure(code, undefined, 'story-paused');
            options.failed?.(code);
        }, options.startupDeadlineMs);
        const send = (row, data) => row.port.postMessage(data);
        function changedFields(fields, prior) {
            // The key set is complete. Null reuses prior text, while a JSON
            // null is the string "null". Omissions therefore delete old fields.
            const update = {};
            for (const [key, text] of Object.entries(fields))
                update[key] = prior?.[key] === text ? null : text;
            return update;
        }
        function publish(data, target) {
            const updates = new Map();
            const { op } = data;
            let fields;
            for (const row of target ? [target] : frames.values()) {
                if (op === 'snapshot')
                    adoptReadScope(row, data.payload);
                // A script can make a private request during startup, before ready.
                if (!row.ready && !target)
                    continue;
                const { published, readScope } = row;
                if (!published) {
                    send(row, { ...data, readScope });
                    continue;
                }
                fields ??= argumentFor(op === 'snapshot' ? data.payload : op === 'preset-library' ? data.catalog : data.packet).fields;
                const prior = published[op];
                let update = updates.get(prior);
                if (!update) {
                    update = changedFields(fields, prior);
                    updates.set(prior, update);
                }
                send(row, { op, fields: update, readScope });
                published[op] = fields;
            }
        }
        function adoptReadScope(row, value) {
            row.snapshot = value;
            if (row.readRevision !== value.readRevision) {
                row.readRevision = value.readRevision;
                row.readScope = crypto.randomUUID();
            }
            return row.readScope;
        }
        function beginReply(row, id, kind) {
            const receipt = { row, id, kind };
            replies.add(receipt);
            return receipt;
        }
        function observeReply(receipt, operationId) {
            const { row, id } = receipt;
            const observations = row.observations ??= new Map();
            observations.set(id, receipt);
            receipt.operationId = operationId;
            receipt.timer = view.setTimeout(() => unobserved(receipt), settings.receiptObservationDeadlineMs ?? 5000);
        }
        function unobserved(receipt) {
            // A lost generation or read response ends the continuation. It
            // cannot leave a persisted command or a save to be recovered.
            if (receipt.kind === 'continuation') {
                finishReceipt(receipt, 'none');
                return;
            }
            finishReceipt(receipt, 'unavailable');
            reportFailure('READER_NATIVE_RECEIPT_UNOBSERVED', receipt.row.plan, 'story-paused');
            options.diagnostic('READER_NATIVE_RECEIPT_UNOBSERVED');
        }
        function finishReceipt(receipt, outcome) {
            if (!replies.delete(receipt))
                return;
            if (receipt.operationId) {
                view.clearTimeout(receipt.timer);
                receipt.row.observations.delete(receipt.id);
            }
            if (receipt.kind === 'mutation') {
                if (outcome === 'unavailable')
                    unobservedReceipt = true;
                if (outcome === 'observed')
                    observedReceipt = true;
            }
            if (!replies.size) {
                draining?.resolve();
                draining = undefined;
            }
        }
        async function waitForReceiptObservation() {
            // The next command can reach this port before the previous reply is
            // observed. Wait for the live group, never for an arbitrary author timer.
            if (replies.size)
                await (draining ??= Promise.withResolvers()).promise;
            if (unobservedReceipt)
                return 'unavailable';
            return observedReceipt ? 'observed' : 'none';
        }
        function revokeSource(row) {
            if (!row)
                sourceRevoked = true;
            for (const job of auxiliary.values())
                if (!row || job.row === row)
                    job.reservation.cancel();
            for (const receipt of replies)
                if (receipt.kind === 'continuation' && (!row || receipt.row === row))
                    finishReceipt(receipt, 'none');
        }
        function releaseFrame(row) {
            row.toasts?.clear();
            row.eventEndpoint?.dispose();
            // Retire pending deliveries as well as the port so surviving realms can still receive the event.
            for (const ack of row.eventAcks.values())
                ack.reject(Error('READER_BINDING_REVOKED'));
            row.eventAcks.clear();
            row.observer?.disconnect();
            row.frame.removeEventListener('load', row.connect);
            row.port.onmessage = null;
            row.port.close();
            row.transferPort.close();
            row.sceneChild?.dispose();
            row.frame.remove();
        }
        const failDocument = (row, code, location, impact = 'partial') => {
            const { plan } = row, { documentPlanSha256 } = plan;
            reportFailure(code, plan, impact, location);
            revokeSource(row);
            // Other documents may survive. A closed port cannot acknowledge a
            // delivered write, but a dispatch in progress still owns its result.
            if (row.observations)
                for (const receipt of row.observations.values())
                    unobserved(receipt);
            frames.delete(documentPlanSha256);
            releaseFrame(row);
            surface.failDocument(documentPlanSha256, code);
            finishDocument(plan, row, false);
        };
        const receive = (row, data) => {
            const { plan } = row, { documentPlanSha256 } = plan;
            if (!current() || frames.get(documentPlanSha256) !== row)
                return;
            // A retiring port only drains replies that were already in flight.
            // In particular its last write cannot start another generation.
            if (sourceRevoked && data.op !== 'receipt-observed' && data.op !== 'event-ack')
                return;
            if (data.op === 'connected')
                row.connected = true;
            else if (data.op === 'toast')
                (row.toasts ??= createAuthorToasts(outer.ownerDocument)).show(data);
            else if (data.op === 'toast-remove')
                row.toasts?.remove(data.id);
            else if (data.op === 'document-error')
                failDocument(row, data.code, { line: data.line, column: data.column });
            else if (data.op === 'parent-error') {
                reportFailure(data.code, plan, 'story-paused');
                rejectStarted(Error(data.code));
                options.failed?.(data.code);
            }
            else if (data.op === 'parent-ready') {
                if (data.sourceDataProtocol !== 1) {
                    const code = 'READER_NATIVE_SOURCE_DATA_PROTOCOL_UNAVAILABLE';
                    reportFailure(code, plan, 'story-paused');
                    rejectStarted(Error(code));
                    options.failed?.(code);
                    return;
                }
                if (plan.attributeData.length) {
                    const inert = outer.ownerDocument.implementation.createHTMLDocument('');
                    for (const attribute of plan.attributeData) {
                        const element = inert.createElementNS(attribute.namespaceURI, attribute.tagName);
                        if (attribute.name in element) {
                            failDocument(row, attribute.failureCode);
                            return;
                        }
                    }
                }
                row.mounted = { snapshot: row.snapshot, readScope: row.readScope, presetLibrary, characterLibrary };
                const sharedChild = plan.writes === 'source-regex' ? row.sceneChild : undefined;
                const messageIndex = row.snapshot.messages.find(message => message.messageId === plan.origin.message.messageId)?.index;
                const mount = { messageIndex, initialHeight: row.ownHeight }, layout = surface.documentLayout.get();
                if (data.readerScriptBootstrap === true) {
                    const frame = readerFrameData(plan, row.channel, layout, row.mounted.readScope, true);
                    const inputs = [row.snapshot, presetLibrary, characterLibrary].map(value => value && argumentFor(value));
                    const fields = inputs.map(value => value?.fields);
                    row.published = { snapshot: fields[0], 'preset-library': fields[1], 'character-library': fields[2] };
                    if (sharedChild)
                        sharedChild.mountReader({ ...mount, sourceHtml: plan.html, ...sceneBootstrap(frame, inputs) });
                    else
                        send(row, { op: 'mount-reader', ...mount, sourceHtml: plan.html, sdk: readerSdkFromFrame(),
                            libraries: librarySources, readerArguments: [...fields, frame] });
                }
                else {
                    // Published parent shells consume one complete inline HTML document.
                    const html = readerNativeDocumentHtml(plan, row.mounted.snapshot, row.channel, libraries, layout, row.mounted.readScope, true, presetLibrary, characterLibrary, bootstrapJson);
                    send(row, { op: 'mount-reader', ...mount, html, libraries: librarySources });
                }
            }
            else if (data.op === 'ready') {
                if (row.ready)
                    return;
                row.ready = true;
                if (row.mounted?.snapshot !== row.snapshot || row.mounted.readScope !== row.readScope)
                    publish({ op: 'snapshot', payload: row.snapshot }, row);
                if (presetLibrary && row.mounted?.presetLibrary !== presetLibrary)
                    publish({ op: 'preset-library', catalog: presetLibrary }, row);
                if (characterLibrary && row.mounted?.characterLibrary !== characterLibrary)
                    publish({ op: 'character-library', packet: characterLibrary }, row);
                row.mounted = undefined;
                send(row, { op: 'layout-config', payload: surface.documentLayout.get(), revision: row.layoutRevision });
                finishDocument(plan, row, true);
            }
            else if (data.op === 'diagnostic') {
                reportFailure(data.code, plan, 'partial', { line: data.line, column: data.column });
            }
            else if (data.op === 'event-ack') {
                if (data.error)
                    reportFailure(String(data.error), plan, 'partial');
                const ack = row.eventAcks.get(data.id);
                row.eventAcks.delete(data.id);
                if (data.error)
                    ack?.reject(Error(data.error));
                else
                    ack?.resolve(data.value);
            }
            else if (data.op === 'parse-mvu-message') {
                void (async () => {
                    if (!options.host?.mvuTrial)
                        throw Error('AUTHOR_NATIVE_MVU_TRIAL_UNAVAILABLE');
                    const hooks = await eventRoute.captureMvuTrialHooks(), payload = data.payload, call = (request) => options.host.mvuTrial({ ...binding, principal: 'reader-regex-document' }, documentPlanSha256, request, request.action === 'close' ? new AbortController().signal : abort.signal), output = async (request) => {
                        const reply = await call(request);
                        if (reply.kind !== 'output')
                            throw Error('AUTHOR_NATIVE_MVU_TRIAL_OUTPUT_INVALID');
                        return reply.output;
                    };
                    return await runAuthorNativeMvuTrial({ trialId: payload.trialId, message: payload.message, oldData: payload.oldData,
                        hooks, signal: abort.signal, transport: {
                            current: () => current() && frames.get(documentPlanSha256) === row,
                            begin: input => output({ action: 'start', ...input }),
                            advance: (trialId, input) => output({ action: 'advance', trialId, ...input }),
                            close: async (trialId) => { await call({ action: 'close', trialId }); },
                        } });
                })().then(payload => send(row, { op: 'reply', id: data.id, payload }), error => send(row, { op: 'reply', id: data.id,
                    error: error instanceof Error ? error.message : String(error) }));
            }
            else if (['generation-reserve', 'generation-release', 'generation-requested', 'generation-filter', 'invoke-author-generation-filter',
                'author-generation-filter-result', 'start-author-generation', 'author-generation-next',
                'stop-author-generation', 'stop-all-author-generations'].includes(data.op)) {
                let observe;
                void (async () => {
                    const payload = data.payload, operationId = payload.operationId;
                    if (data.op === 'generation-reserve') {
                        const reservation = eventRoute.reserveGeneration({ generationId: payload.generationId, operationId, silence: payload.silence,
                            cancel: async () => {
                                send(row, { op: 'generation-cancel', operationId });
                                const job = auxiliary.get(operationId);
                                releaseGeneration(operationId);
                                if (job?.started)
                                    await options.host?.generation?.(binding, documentPlanSha256, { action: 'stop', operationId }, new AbortController().signal);
                            } });
                        auxiliary.set(operationId, { row, started: false, settled: false, reservation });
                        return undefined;
                    }
                    if (data.op === 'stop-all-author-generations')
                        return eventRoute.stopAllGenerations();
                    if (data.op === 'generation-filter')
                        return eventRoute.invokeGenerationFilter(payload.descriptor, operationId, 'chat');
                    if (data.op === 'invoke-author-generation-filter') {
                        const accepted = await eventRoute.invokeGenerationFilter(payload.descriptor, operationId, payload.consumer);
                        return { accepted, libraryReads: await eventRoute.captureGenerationLibraryReads() };
                    }
                    const job = auxiliary.get(operationId);
                    if (!job || job.row !== row)
                        throw Error('AUTHOR_GENERATION_CANCELLED');
                    if (data.op === 'generation-release') {
                        // Both success and rejection return through this reply. Let the
                        // immediate continuation (including catch) run. An explicit stop
                        // has already removed its reservation from auxiliary.
                        observe = operationId;
                        observeReply(beginReply(row, data.id, 'continuation'), operationId);
                        if (job.started && !job.settled)
                            job.reservation.cancel();
                        job.reservation.release();
                        releaseGeneration(operationId);
                        return undefined;
                    }
                    if (data.op === 'stop-author-generation')
                        return job.reservation.cancel();
                    if (!job.reservation.current())
                        throw Error('AUTHOR_GENERATION_CANCELLED');
                    if (data.op === 'generation-requested')
                        return eventRoute.transform('js_generation_requested', payload.args, operationId);
                    if (!options.host?.generation)
                        throw Error('READER_GENERATION_UNAVAILABLE');
                    if (data.op === 'author-generation-filter-result')
                        return options.host.generation(binding, documentPlanSha256, { action: 'filter-result', operationId, invocationId: payload.invocationId,
                            accepted: payload.accepted, error: payload.error, libraryReads: payload.libraryReads }, abort.signal);
                    if (data.op === 'start-author-generation') {
                        const libraryReads = await eventRoute.captureGenerationLibraryReads();
                        if (!job.reservation.current())
                            throw Error('AUTHOR_GENERATION_CANCELLED');
                        job.reservation.setSilence(payload.options.should_silence === true);
                        job.started = true;
                        return options.host.generation(binding, documentPlanSha256, { action: 'start', operationId, options: payload.options, libraryReads }, abort.signal);
                    }
                    const reply = await options.host.generation(binding, documentPlanSha256, { action: 'next', operationId, cursor: payload.cursor }, abort.signal);
                    if (reply.kind !== 'generation-update')
                        throw Error('AUTHOR_GENERATION_UPDATE_UNAVAILABLE');
                    if (reply.snapshot && current() && frames.get(documentPlanSha256) === row) {
                        // The guest can append immediately after awaiting generateRaw.
                        // Send the accepted DATA before resolving that same port's request.
                        publish({ op: 'snapshot', payload: reply.snapshot }, row);
                    }
                    if (reply.update.settled)
                        job.settled = true;
                    return reply.update;
                })().then(value => { if (current())
                    send(row, { op: 'reply', id: data.id, observe, payload: value }); }, error => {
                    if (current())
                        send(row, { op: 'reply', id: data.id, error: error instanceof Error ? error.message : String(error) });
                });
            }
            else if (data.op === 'emit-event') {
                const { event, args, excludeSelf } = data.payload;
                const delivery = row.eventEndpoint ? row.eventEndpoint.emit(event, args, excludeSelf)
                    : excludeSelf ? Promise.resolve() : deliverEvent(row, event, args);
                void delivery.then(() => { if (current())
                    send(row, { op: 'reply', id: data.id, payload: {} }); }, error => {
                    if (current())
                        send(row, { op: 'reply', id: data.id, error: error instanceof Error ? error.message : String(error) });
                });
            }
            else if (data.op === 'author-height') {
                row.layoutPaused = true;
                row.ownHeight = Math.ceil(data.height) + 'px';
                row.frame.style.height = row.ownHeight;
                surface.scheduleLayout();
            }
            else if (data.op === 'layout-height') {
                const height = data.payload?.height;
                if (row.layoutPaused || data.revision !== row.layoutRevision) {
                    send(row, { op: 'layout-height-ack', id: data.id, error: 'READER_DOCUMENT_LAYOUT_SUPERSEDED' });
                    return;
                }
                row.ownHeight = `${Math.ceil(height)}px`;
                row.frame.style.height = row.ownHeight;
                surface.scheduleLayout();
                const applied = row.sceneChild ? row.sceneChild.resize(height) : new Promise(resolve => view.requestAnimationFrame(() => resolve()));
                void applied.then(() => { if (current() && row.frame.isConnected)
                    send(row, { op: 'layout-height-ack', id: data.id }); }, error => {
                    if (current() && frames.get(documentPlanSha256) === row)
                        failDocument(row, error instanceof Error ? error.message : String(error), undefined, 'story-paused');
                });
            }
            else if (data.op === 'receipt-observed') {
                const receipt = row.observations?.get(data.id);
                if (receipt && receipt.operationId === data.operationId)
                    finishReceipt(receipt, 'observed');
            }
            else if (data.op === 'worldbook-read') {
                // A worldbook read can be the immediate continuation of a result.
                // Unrelated reads, including startup reads, do not retain the page.
                const held = row.observations?.size ? beginReply(row, data.id, 'continuation') : undefined;
                void (async () => {
                    try {
                        if (!options.host?.readWorldbook)
                            throw Error('AUTHOR_WORLDBOOK_READ_UNAVAILABLE');
                        if (data.payload.readScope !== row.readScope)
                            throw Error('READER_READ_BASIS_CHANGED');
                        const book = await options.host.readWorldbook(binding, documentPlanSha256, { name: data.payload.name, expectedDataSha256: data.payload.expectedDataSha256, readRevision: row.readRevision }, abort.signal);
                        if (held) {
                            if (!replies.has(held))
                                return;
                            observeReply(held, 'worldbook-read');
                        }
                        send(row, { op: 'reply', id: data.id, observe: held?.operationId, payload: book });
                    }
                    catch (error) {
                        if (held)
                            finishReceipt(held, 'none');
                        send(row, { op: 'reply', id: data.id, error: error instanceof Error ? error.message : String(error) });
                    }
                })();
            }
            else if (data.op === 'command-release') {
                const prefix = documentPlanSha256 + ':' + data.payload.operationId + ':';
                for (const key of commandInteractions.keys())
                    if (key.startsWith(prefix))
                        commandInteractions.delete(key);
                send(row, { op: 'reply', id: data.id, payload: {} });
            }
            else if (data.op === 'command-input' || data.op === 'command-echo') {
                const key = documentPlanSha256 + ':' + data.payload.operationId;
                let pending = commandInteractions.get(key);
                if (!pending) {
                    pending = Promise.resolve().then(() => {
                        if (!settings.commandUi)
                            throw Error('AUTHOR_NATIVE_COMMAND_UI_UNAVAILABLE');
                        return data.op === 'command-input' ? settings.commandUi.input(data.payload.text, data.payload.defaultValue)
                            : settings.commandUi.echo(data.payload.text);
                    });
                    commandInteractions.set(key, pending);
                }
                void pending.then(value => {
                    if (current() && frames.get(documentPlanSha256) === row)
                        send(row, { op: 'reply', id: data.id, payload: value });
                }, error => { if (current())
                    send(row, { op: 'reply', id: data.id, error: error instanceof Error ? error.message : String(error) }); });
            }
            else if (data.op === 'set-chat-messages' || data.op === 'mutate-namespace'
                || data.op === 'numerical-replace' || data.op === 'execute-commands') {
                // Reuse the existing pending/ACK owner. The author cannot supply a
                // different document principal or promote worldbook output to writer.
                const receipt = beginReply(row, data.id, 'mutation');
                // Register before dispatch: the existing Host can begin navigation
                // while returning its committed result to this bridge.
                void (async () => {
                    try {
                        if (!options.host || plan.writes !== 'source-regex' || plan.origin.encoding !== 'reader-regex-document-origin-v1')
                            throw Error('READER_NATIVE_WRITE_UNAVAILABLE');
                        if (data.payload.readScope !== row.readScope)
                            throw Error('READER_READ_BASIS_CHANGED');
                        const { readScope: _scope, selectionOnly, ...request } = data.payload;
                        const messagePlan = data.op === 'set-chat-messages'
                            ? createAuthorNativeMessageVariables(row.snapshot, row.snapshot.numerical)
                                .planSetChatMessages(request.rows, selectionOnly ? 'READER_READ_BASIS_CHANGED' : undefined) : undefined;
                        if (messagePlan?.kind === 'unchanged') {
                            send(row, { op: 'reply', id: data.id, payload: { result: { kind: 'unchanged', operationId: request.operationId },
                                    mutationKind: 'unchanged' } });
                            finishReceipt(receipt, 'none');
                            return;
                        }
                        let reply, operationId;
                        if (data.op === 'mutate-namespace') {
                            if (!options.host.mutateNamespace)
                                throw Error('READER_NAMESPACE_WRITE_UNAVAILABLE');
                            reply = await options.host.mutateNamespace(binding, documentPlanSha256, { ...request, readRevision: row.readRevision }, abort.signal);
                            if (reply.reply.kind === 'refused') {
                                if (current() && reply.snapshot)
                                    publish({ op: 'snapshot', payload: reply.snapshot }, row);
                                throw Error(reply.reply.code);
                            }
                            if (reply.reply.kind !== 'no-update')
                                operationId = request.operationId;
                        }
                        else if (messagePlan?.kind === 'body' || messagePlan?.kind === 'patch') {
                            if (!options.host.mutateMessageBody)
                                throw Error('READER_MESSAGE_BODY_WRITE_UNAVAILABLE');
                            const selected = messagePlan;
                            const message = selected.message;
                            reply = await options.host.mutateMessageBody(binding, documentPlanSha256, { schemaVersion: 1, operationId: request.operationId, readRevision: row.readRevision,
                                expected: { sessionId: binding.sessionId, seq: message.nativeSeq, messageId: message.messageId,
                                    role: message.role, messageVersionSha256: message.messageVersionSha256 },
                                text: selected.text, refresh: request.refresh,
                                ...selected.kind === 'patch' ? { patch: selected.patch } : {} }, abort.signal);
                            if (reply.result.kind === 'committed')
                                operationId = reply.result.operationId;
                        }
                        else if (data.op === 'execute-commands') {
                            if (!options.host.executeCommands)
                                throw Error('READER_NATIVE_COMMANDS_UNAVAILABLE');
                            const commands = await options.host.executeCommands(binding, documentPlanSha256, { operationId: request.operationId, command: request.command,
                                ...request.step ? { step: request.step, pipe: request.pipe } : {} }, abort.signal);
                            if (commands.result.steps.some(step => step.kind === 'ruby' && step.action === 'panel'))
                                window.dispatchEvent(new CustomEvent('dsh-roleplay-needs-config', {
                                    detail: { sessionId: binding.sessionId, action: 'configure-ruby-analysis' }
                                }));
                            // A read-only step can be part of the same click as a write.
                            // Observe the command reply, independent of any durable step receipt.
                            reply = commands;
                            operationId = commands.result.operationId;
                        }
                        else if (data.op === 'numerical-replace') {
                            if (!options.host.replaceNumerical)
                                throw Error('READER_NUMERICAL_WRITE_UNAVAILABLE');
                            const operation = { schemaVersion: 1, sessionId: binding.sessionId,
                                operationId: request.operationId, expected: request.expected,
                                ...request.action === 'replace-envelope' ? { action: 'replace-envelope', envelope: request.envelope }
                                    : { action: 'replace-values', values: request.values },
                                ...request.target ? { target: request.target } : {} };
                            const numerical = await options.host.replaceNumerical(binding, documentPlanSha256, row.readRevision, operation, abort.signal);
                            reply = numerical;
                            if (numerical.result.operation && numerical.result.operation.outcome !== 'unknown')
                                operationId = numerical.result.operation.operationId;
                        }
                        else if (messagePlan?.kind === 'opening') {
                            const opening = await options.host.mutateOpeningVariants(binding, documentPlanSha256, { ...request, rows: [messagePlan.row],
                                readRevision: row.readRevision }, abort.signal);
                            reply = opening;
                            if (opening.result.kind === 'committed')
                                operationId = opening.result.operationId;
                        }
                        else
                            throw Error('READER_NATIVE_WRITE_INVALID');
                        if (!current() || frames.get(documentPlanSha256) !== row) {
                            if (operationId)
                                unobserved(receipt);
                            else
                                finishReceipt(receipt, 'none');
                            return;
                        }
                        if (operationId)
                            observeReply(receipt, operationId);
                        const mutationKind = messagePlan?.kind, envelope = { op: 'reply', id: data.id, observe: operationId };
                        if (row.published && 'snapshot' in reply && reply.snapshot) {
                            // The next broadcast to this port is relative to its private
                            // reply. Sibling frames still have their own previous fields.
                            const { snapshot: next, ...payload } = reply;
                            const readScope = adoptReadScope(row, next), fields = argumentFor(next).fields;
                            send(row, { ...envelope, fields: changedFields(fields, row.published.snapshot),
                                payload: { ...payload, readScope, mutationKind } });
                            row.published.snapshot = fields;
                        }
                        else {
                            const readScope = 'snapshot' in reply && reply.snapshot ? adoptReadScope(row, reply.snapshot) : undefined;
                            send(row, { ...envelope, payload: { ...reply, readScope, mutationKind } });
                        }
                        if (!operationId)
                            finishReceipt(receipt, 'none');
                    }
                    catch (error) {
                        if (receipt.operationId)
                            unobserved(receipt);
                        else {
                            if (current())
                                send(row, { op: 'reply', id: data.id, error: error instanceof Error ? error.message : 'READER_NATIVE_WRITE_FAILED' });
                            finishReceipt(receipt, 'none');
                        }
                    }
                })();
            }
        };
        const stopLayout = surface.documentLayout.subscribe(explicit => {
            for (const row of frames.values()) {
                if (explicit)
                    row.layoutPaused = false;
                row.layoutRevision++;
                if (row.ready)
                    send(row, { op: 'layout-config', payload: surface.documentLayout.get(), explicit, revision: row.layoutRevision });
            }
        });
        function deliverEvent(row, event, args, requested = false, operationId) {
            return new Promise((resolve, reject) => {
                const id = ++eventSequence;
                row.eventAcks.set(id, { resolve: value => resolve(value), reject });
                send(row, { op: 'source-event', id, payload: { type: event, args, requested, operationId } });
            });
        }
        async function mount() {
            if (!snapshot || booted || !current())
                return;
            booted = true;
            await surface.ready;
            if (!current())
                return;
            scene = settings.scene ? await settings.scene : undefined;
            if (!current())
                return;
            surface.setReaderProgram(program.programSha256 + ':native-prototype');
            for (const plan of documents) {
                const container = surface.documentContainer(plan.documentPlanSha256), frame = container.ownerDocument.createElement(scene ? 'div' : 'iframe');
                const ports = new view.MessageChannel();
                const parentUrl = settings.parentOrigins[plan.writes];
                if (!parentUrl)
                    throw Error('READER_NATIVE_PARENT_ORIGIN_UNAVAILABLE');
                const row = { plan, frame, channel: crypto.randomUUID(), connected: false, ready: false, finished: false,
                    readScope: crypto.randomUUID(), readRevision: snapshot.readRevision,
                    snapshot: snapshot,
                    ownHeight: '', layoutPaused: false, layoutRevision: 0, port: ports.port1, transferPort: ports.port2, eventAcks: new Map(),
                    connect() {
                        if (current() && frames.get(plan.documentPlanSha256) === row)
                            frame.contentWindow?.postMessage({ channel: row.channel, op: 'connect-parent' }, new URL(parentUrl).origin, [row.transferPort]);
                    } };
                frames.set(plan.documentPlanSha256, row);
                // The parent shell only accepts mount until it transfers the port to the author document.
                row.eventEndpoint = eventRoute.register((event, args, requested, operationId) => deliverEvent(row, event, args, requested, operationId), () => current() && row.connected && frames.get(plan.documentPlanSha256) === row, { realmId: 'reader:' + plan.documentPlanSha256, attachment: binding,
                    trialInterests: () => new Promise((resolve, reject) => {
                        const id = ++eventSequence;
                        row.eventAcks.set(id, {
                            resolve: value => resolve(value), reject
                        });
                        send(row, { op: 'mvu-trial-interests', id });
                    }), invokeTrialHook: (stage, graph) => new Promise((resolve, reject) => {
                        const id = ++eventSequence;
                        row.eventAcks.set(id, {
                            resolve: value => resolve(value), reject
                        });
                        send(row, { op: 'mvu-trial-hook', id, stage, graph });
                    }),
                    async invokeFilter(callbackId, operationId, consumer) {
                        const result = await new Promise((resolve, reject) => {
                            const id = ++eventSequence;
                            row.eventAcks.set(id, { resolve: value => resolve(value), reject });
                            send(row, { op: 'generation-invoke-filter', id, callbackId, operationId, consumer });
                        });
                        return result[0];
                    }, captureLibraryReads: () => new Promise((resolve, reject) => {
                        const id = ++eventSequence;
                        row.eventAcks.set(id, { resolve: value => resolve(value), reject });
                        send(row, { op: 'generation-library-reads', id });
                    }), retireFilters: (operationId, ids) => send(row, { op: 'generation-release-filters', operationId, ids }),
                    cancel: operationId => send(row, { op: 'generation-cancel', operationId }) }, 'reader');
                row.port.onmessage = event => receive(row, event.data);
                row.port.start();
                frame.title = '作者原生浏览器文档';
                frame.style.cssText = 'display:block;width:100%;border:0';
                row.ownHeight = (settings.viewportHeightPx ?? surface.documentLayout.get().viewportHeight) + 'px';
                frame.style.height = row.ownHeight;
                if (!scene) {
                    row.observer = new view.MutationObserver(records => {
                        if (records.some(record => record.attributeName === 'height') || frame.style.height !== row.ownHeight) {
                            row.layoutPaused = true;
                            send(row, { op: 'layout-pause' });
                        }
                    });
                    row.observer.observe(frame, { attributes: true, attributeFilter: ['style', 'height'] });
                }
                const url = new URL(parentUrl);
                url.hash = new URLSearchParams({ channel: row.channel }).toString();
                if (scene) {
                    row.sceneChild = scene.mount({ id: plan.documentPlanSha256, kind: 'reader', channel: row.channel, port: ports.port2,
                        ...plan.writes === 'none' ? { url: parentUrl } : {} });
                    frame.style.visibility = 'hidden';
                }
                else {
                    const nativeFrame = frame;
                    nativeFrame.sandbox.add('allow-scripts', 'allow-same-origin');
                    nativeFrame.setAttribute('credentialless', '');
                    nativeFrame.referrerPolicy = 'no-referrer';
                    nativeFrame.src = url.href;
                    frame.addEventListener('load', row.connect, { once: true });
                }
                container.replaceChildren(frame);
            }
            if (!documents.length) {
                view.clearTimeout(deadline);
                resolveStarted();
            }
        }
        return { started, disposed, lifecycle, waitForReceiptObservation, revokeSource,
            get awaitingReceipt() { return replies.size > 0; },
            get pendingGeneration() {
                if (auxiliary.size)
                    return (generationDrain ??= Promise.withResolvers()).promise;
            },
            publishPresetLibrary(catalog) {
                if (catalog === presetLibrary)
                    return;
                presetLibrary = catalog;
                if (current())
                    publish({ op: 'preset-library', catalog });
            },
            publishCharacterLibrary(packet) {
                if (packet === characterLibrary)
                    return;
                characterLibrary = packet;
                if (current())
                    publish({ op: 'character-library', packet });
            },
            render(value) {
                if (!options.surface)
                    surface.render(value);
                void mount().catch(error => {
                    reportFailure('READER_NATIVE_MOUNT_FAILED', undefined, 'story-paused');
                    rejectStarted(error);
                    options.failed?.('READER_NATIVE_MOUNT_FAILED');
                });
            },
            publishSnapshot(value) {
                snapshot = value;
                publish({ op: 'snapshot', payload: value });
                void mount().catch(error => {
                    reportFailure('READER_NATIVE_MOUNT_FAILED', undefined, 'story-paused');
                    rejectStarted(error);
                    options.failed?.('READER_NATIVE_MOUNT_FAILED');
                });
            },
            async waitForAdmittedSourceWrites() {
                if (await waitForReceiptObservation() === 'unavailable')
                    throw Error('READER_NATIVE_RECEIPT_UNOBSERVED');
            },
            dispose() {
                if (!active)
                    return;
                revokeSource();
                active = false;
                abort.abort();
                view.clearTimeout(deadline);
                stopLayout();
                releaseBootstrap();
                if (settings.scene)
                    void settings.scene.then(scene => surface.releaseAuthorScene(scene)).catch(() => { });
                resolveBridgeRevoked();
                for (const receipt of replies)
                    finishReceipt(receipt, 'unavailable');
                // Revokes the bridge immediately; physical CPU termination is NOT
                // promised by DOM removal. The browser probe measures that separately.
                for (const row of frames.values())
                    releaseFrame(row);
                resolveFramesRemoved();
                frames.clear();
                rejectStarted(Error('READER_BINDING_REVOKED'));
                if (!options.eventRoute)
                    eventRoute.dispose();
                const close = options.host?.closeBinding(binding) ?? Promise.resolve();
                void close.catch(error => options.diagnostic(String(error))).finally(() => {
                    if (!options.surface)
                        surface.dispose();
                    resolveDisposed();
                });
            } };
    };
}
