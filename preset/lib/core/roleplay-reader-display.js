// Generated from runtime/alpha3/src/core/roleplay-reader-display.ts; edit the TypeScript source.
/** Reader consumes current author DATA and selected committed Native messages.
 * Display projections never replace canonical text or own a Native write. */
import { randomUUID } from 'node:crypto';
import { createAuthorNativeMessageVariables } from './author-native-message-variables.js';
import { createAuthorNativeLibraryReadsV1 } from './author-native-library-reads.js';
import { AUTHOR_NATIVE_EVENTS_V1, readerNativeNamespaceCauseV1, readerNativeSourceOriginV1 } from './author-native-origin.js';
import { applyAuthorChatOverlayV3 } from './roleplay-author-chat-state-types.js';
import { authorSharedScopeCaptureV1, isAuthorSharedScopeOperationV1, authorSharedScopeRootsV1 } from './roleplay-author-scope-owner.js';
import { createReaderVariablePrefix } from './roleplay-reader-variable-prefix.js';
import { recordSha256, sha256, textOf } from './roleplay-data.js';
import { resolveTavernPromptSettingsV1 } from './roleplay-tavern-content.js';
import { sourceLiteralReaderCss } from './roleplay-reader-style-parser.mjs';
import { eventsOf, surfaceEntries } from './roleplay-context.js';
import { indexMvuDisplayUpdates, isMvuStructuredProtocol, matchMvuDisplayUpdate } from './roleplay-mvu-display-facts.js';
import { produceRoleplayTavernMacroSnapshotV1, captureRoleplayTavernScopedRegexV1, captureTavernPromptModelBindingV1 } from './roleplay-tavern-prompt-macros.js';
import { transformTavernRegexRowsV1 } from './tavern-prompt-transform.mjs';
import { projectLegacyTavernIdentityV1 } from './tavern-prompt-transform-execution.mjs';
import { projectReaderNarrativeDisplay, createReaderMvuDisplayScope, projectUnsettledReaderUpdates, projectPendingReaderUpdates, projectReaderOpeningPlayerName, MVU196_STATUS_PLACEHOLDER } from './roleplay-reader-narrative-display.js';
import { ReaderSourceTemplatesV1, createReaderProseCaptureV1 } from './reader-source-document-data.mjs';
import { authorMessageBodyRequestValid } from './roleplay-author-message-edit-types.js';
import { createMvuScopeReadFrameV1 } from './tavern-mvu-scope-read.js';
import { communityRegexRules, communityRegexMacros } from './community-regex.js';
import { nativeCommunityDisplayRule } from './community-preset-display.js';
import { captureTavernEjsCurrentCharacterV1 } from './roleplay-tavern-prompt-source.js';
import { prepareReaderWorldbookV1, projectReaderWorldbookDocumentsV1 } from './roleplay-reader-worldbook.js';
/** Later display filters also match markup written as examples inside an
 * author's script or CSS. Each deletion must lie in one literal raw-text
 * body. Captures and macros remain DATA even between two valid edits. */
function erasedSourceCode(replacement, bodies) {
    const edits = replacement.erasures;
    let offset = 0, sourceOffset = 0, editIndex = 0, bodyIndex = 0;
    for (const part of replacement.parts) {
        const end = offset + part.text.length;
        while (edits[editIndex].start < end) {
            const edit = edits[editIndex];
            if (part.kind !== 'literal' || edit.end > end)
                return false;
            const delta = sourceOffset - offset;
            while (bodyIndex < bodies.length && bodies[bodyIndex].end <= edit.start + delta)
                bodyIndex++;
            const body = bodies[bodyIndex];
            if (!body || edit.start + delta < body.start || edit.end + delta > body.end)
                return false;
            if (++editIndex === edits.length)
                return true;
        }
        offset = end;
        sourceOffset += part.kind === 'literal' ? part.text.length : 1;
    }
    return false;
}
/** Choose the display owner from Source alone. Keep adjacent formatting in a
 * single paragraph run, cutting it only where an independent page will mount. */
export function projectReaderDisplayFragments(text, replacements, sourceTemplate = new ReaderSourceTemplatesV1([]).forDisplay(), literalStyle, captureProse = createReaderProseCaptureV1()) {
    const fragments = [], prose = [];
    let cursor = 0;
    const flush = (end) => {
        if (end > cursor)
            prose.push(text.slice(cursor, end));
        if (prose.length) {
            fragments.push({ kind: 'text', text: prose.join('') });
            prose.length = 0;
        }
    };
    for (const replacement of replacements) {
        const template = replacement.parts.map(part => part.kind === 'literal' ? part.text : '\ufffc').join('');
        const source = sourceTemplate(template);
        if (!source.htmlSpan) {
            if (literalStyle && !replacement.erasures)
                for (const part of replacement.parts)
                    if (part.kind === 'literal')
                        literalStyle(part.text);
            continue;
        }
        if (replacement.erasures && !erasedSourceCode(replacement, source.rawText))
            continue;
        const html = captureProse(source, replacement.parts);
        if (html !== undefined) {
            if (replacement.start > cursor)
                prose.push(text.slice(cursor, replacement.start));
            prose.push(html);
            cursor = replacement.end;
            continue;
        }
        flush(replacement.start);
        const { ruleId, sourcePointer, sourceSnapshotSha256 } = replacement;
        fragments.push({ kind: 'author-document', origin: { ruleId, sourcePointer, sourceSnapshotSha256,
                displaySpan: { start: replacement.start, end: replacement.end } }, parts: replacement.parts });
        cursor = replacement.end;
    }
    if (!fragments.length && !prose.length)
        return;
    flush(text.length);
    return fragments;
}
/** A completed nonnumerical opening proves absence, not initialized empty variables.
 * Reuse the Reader's current Source and Native projection without schema replay. */
export function capturePlainReaderDocumentFacts(read, opening, numerical, ordinary) {
    const { source, session, events, entries, cardData } = read, receipt = opening, start = entries.findIndex(entry => entry.seq === receipt.assistantSeq && entry.messageId === receipt.messageId);
    const originalOpening = events[receipt.assistantSeq]?.data?.message;
    if (!originalOpening)
        fail('READER_DISPLAY_MESSAGE_UNAVAILABLE');
    const originalOpeningVersion = read.selectedMessageFacts?.(originalOpening)?.messageVersionSha256 ?? recordSha256(originalOpening), variables = { kind: 'unavailable', code: 'MESSAGE_STATE_UNAVAILABLE' };
    function capture(index, seq, messageId, role, message, raw = read.selectedMessageFacts?.(message)) {
        const ownerSessionId = ordinary.nativeOwnerForSeq(seq), metadata = message.authorMetadata, version = raw?.messageVersionSha256 ?? recordSha256(message);
        return { index, ownerSessionId, nativeSeq: seq, messageId, messageVersionSha256: version, role,
            ...metadata?.name !== undefined ? { name: metadata.name } : {},
            ...metadata?.is_hidden !== undefined ? { is_hidden: metadata.is_hidden } : {},
            ...metadata?.extra ? { extra: metadata.extra } : {},
            message: raw?.text ?? textOf(message.content), variables,
            variants: messageId === opening.messageId && version === originalOpeningVersion ? opening.copiedCandidates ?? null : null };
    }
    const messages = [];
    if (start >= 0) {
        for (let i = start; i < entries.length; i++) {
            const entry = entries[i], event = events[entry.seq], message = (session.deriveEventMessage?.(event)
                ?? (entry.kind === 'assistant' ? event.data?.message : event.data));
            messages.push(capture(messages.length, entry.seq, entry.messageId, entry.kind, message));
        }
    }
    else {
        // A checkpoint changes the Reader window but not the author's message
        // addresses. Use the same selected chat and projected bytes as Main.
        for (const { row, message, messageFacts } of ordinary.selectedHistory().range()) {
            if (!messages.length && (row.seq !== receipt.assistantSeq || row.messageId !== receipt.messageId))
                continue;
            messages.push(capture(messages.length, row.seq, row.messageId, row.role, message, messageFacts));
        }
        if (!messages.length)
            fail('READER_DISPLAY_MESSAGE_UNAVAILABLE');
    }
    const basis = { sessionId: session.id, sourceSnapshotSha256: source.sourceSha256, materialSha256: source.current.materialSha256,
        // Reuse the owner's completed absence identity, never an MVU head.
        numericalSnapshotSha256: opening.absenceScopeSha256,
        nativeCut: events.length, nativePrefixSha256: read.nativePrefixSha256 ?? recordSha256(events) }, unavailable = { kind: 'unavailable', code: 'SCOPE_SOURCE_UNAVAILABLE' }, scopeFrame = createMvuScopeReadFrameV1({ schemaVersion: 1, encoding: 'native-mvu-scope-read-frame-v1',
        source: { sessionId: session.id, sourceRecordSessionId: source.sourceRecordSessionId,
            importId: source.original.activePointer.importId, rawSha256: source.original.rawSha256, sourceSnapshotSha256: source.sourceSha256 },
        sourceNativeCutSha256: recordSha256(basis), viewKind: 'script',
        scopes: { chat: unavailable, character: unavailable, global: unavailable }, scripts: [],
        messages: messages.map(({ index, ownerSessionId, nativeSeq, messageId, messageVersionSha256 }) => ({ position: index,
            ownerSessionId, nativeSeq, messageId, messageVersionSha256, selectedVariant: messageVersionSha256, isSystem: false, variables })) }), context = source.current.openingContext.context, character = { sourceId: source.original.activePointer.importId, name: String(cardData.name),
        ...typeof cardData.avatar === 'string' ? { avatar: cardData.avatar } : {} }, capturedContext = { chatId: session.id, name1: context.user, name2: character.name, characterId: 0, characters: [character],
        eventTypes: AUTHOR_NATIVE_EVENTS_V1 };
    const current = () => opening.current() && ordinary.current(), messageView = ordinary.messageView(messages, { messageId: receipt.messageId,
        originalMessageVersionSha256: originalOpeningVersion,
        copiedCandidates: opening.copiedCandidates ?? null }, basis.nativePrefixSha256, current), actualMessages = messageView.messages, bySeq = new Map(actualMessages.map(message => [message.nativeSeq, message])), variablesFor = createAuthorNativeMessageVariables(messageView), prefix = createReaderVariablePrefix(), positions = new Map(actualMessages.map(message => [message.nativeSeq, message.index]));
    prefix.reset(actualMessages.map(message => ({ target: { ownerSessionId: message.ownerSessionId, nativeSeq: message.nativeSeq,
            messageId: message.messageId, messageVersionSha256: message.messageVersionSha256,
            selectedVariant: message.messageVersionSha256 }, variables: variablesFor.forMessage(message).values })), seq => positions.get(seq));
    return { kind: 'reader-regex-document-facts', current: () => current() && messageView.current(),
        readMessagePrefix: target => {
            const message = bySeq.get(target.seq);
            if (!message || message.messageId !== target.messageId || message.messageVersionSha256 !== target.messageVersionSha256)
                fail('READER_VARIABLE_TARGET_UNAVAILABLE');
            const actual = { ownerSessionId: message.ownerSessionId, nativeSeq: message.nativeSeq, messageId: message.messageId,
                messageVersionSha256: message.messageVersionSha256, selectedVariant: message.messageVersionSha256 }, base = { ...ordinary.data.values };
            for (const key of ordinary.data.deletedKeys ?? [])
                delete base[key];
            return { target: actual, values: prefix.read(actual, base) };
        },
        data: { schemaVersion: 1, encoding: 'reader-regex-document-snapshot-v1', basis, scopeFrame, messages: actualMessages,
            ordinaryMessages: messageView.ordinaryMessages,
            numerical: { kind: numerical.kind, code: numerical.code, canEdit: false },
            persona: { name: context.user ?? '', ...context.user_gender !== undefined ? { gender: context.user_gender } : {}, avatar: null },
            character, context: capturedContext, ordinaryChat: ordinary.data } };
}
function fail(code) { throw Error(code); }
/** Only actual compiled documents consume a Reader prefix. Multiple fragments
 * of one mounted message share the same output; no full-history prefix packet. */
function documentVariables(facts, program) {
    if (!facts.readMessagePrefix)
        return undefined;
    const targets = new Map();
    for (const document of program.documents) {
        const target = document.origin.message;
        if (!targets.has(target.seq))
            targets.set(target.seq, facts.readMessagePrefix(target));
    }
    return [...targets.values()];
}
function acceptedUpdate(row, updates) {
    return matchMvuDisplayUpdate(updates, { seq: row.seq, messageId: row.messageId,
        versionSha256: row.messageVersionSha256, get narrativeSha256() { return sha256(row.rawText); } });
}
// Bound the lifetime of a retained WI program when the page closes after
// reader-display and never sends the HTML or a release. Rendering has its own
// cancellation and execution budgets once the browser returns the HTML.
const READER_HTML_HANDOFF_MS = 60_000;
export function createRoleplayReaderDisplay(deps) {
    const bindings = new Map();
    const lifecycleBindings = new Map();
    const phases = new Map();
    let disposed = false;
    let readRevision = 0;
    async function releasePhase(binding) {
        const phase = phases.get(binding.phaseId);
        if (!phase || phase.binding.sessionId !== binding.sessionId || phase.binding.generation !== binding.generation)
            return;
        phases.delete(binding.phaseId);
        if (phase.waitingForHtml)
            clearTimeout(phase.waitingForHtml);
        await phase.dispose();
    }
    async function renderHtml(request, signal) {
        signal.throwIfAborted();
        const phase = phases.get(request.binding.phaseId);
        if (!phase || phase.binding.sessionId !== request.binding.sessionId || phase.binding.generation !== request.binding.generation
            || phase.binding.contextRevision !== request.binding.contextRevision)
            fail('READER_REGEX_PHASE_CHANGED');
        // Only the request that acquired completion can release it in finally.
        // A duplicate may arrive while the first request awaits a WI callback.
        if (!phase.waitingForHtml)
            fail('READER_REGEX_PHASE_BUSY');
        clearTimeout(phase.waitingForHtml);
        phase.waitingForHtml = undefined;
        try {
            return await phase.complete(request, signal);
        }
        finally {
            await releasePhase(phase.binding);
        }
    }
    const sameBinding = (left, right) => left.principal === right.principal && left.browserSessionId === right.browserSessionId
        && left.generation === right.generation && left.sessionId === right.sessionId && left.programSha256 === right.programSha256;
    function releaseBinding(binding) {
        const value = bindings.get(binding.browserSessionId);
        if (value && sameBinding(value.binding, binding)) {
            deps.releaseMvuTrials?.(value);
            if (value.generationCurrent)
                deps.releaseGeneration?.(value.generationCurrent);
            bindings.delete(binding.browserSessionId);
        }
        const receiver = lifecycleBindings.get(binding.browserSessionId);
        if (receiver && sameBinding(receiver.binding, binding)) {
            receiver.subscription.dispose();
            lifecycleBindings.delete(binding.browserSessionId);
        }
    }
    const closeBinding = releaseBinding;
    async function waitSourceEvents(binding, sourceCursor, signal) {
        if (!deps.lifecycle)
            fail('READER_SOURCE_EVENTS_UNAVAILABLE');
        let receiver = lifecycleBindings.get(binding.browserSessionId);
        if (!receiver) {
            const value = bindings.get(binding.browserSessionId), session = deps.session(binding.sessionId);
            if (!value || !session || !sameBinding(value.binding, binding) || !value.sourceCurrent()) {
                closeBinding(binding);
                fail('READER_BINDING_REVOKED');
            }
            receiver = { binding, subscription: deps.lifecycle.subscribe(binding.sessionId),
                current: () => !disposed && bindings.get(binding.browserSessionId) === value
                    && deps.session(binding.sessionId) === session && value.sourceCurrent() };
            lifecycleBindings.set(binding.browserSessionId, receiver);
        }
        if (!sameBinding(receiver.binding, binding) || !receiver.current()) {
            closeBinding(binding);
            fail('READER_BINDING_REVOKED');
        }
        let packet;
        try {
            packet = await receiver.subscription.wait(sourceCursor, signal);
        }
        catch (error) {
            if (!receiver.current()) {
                closeBinding(binding);
                fail('READER_BINDING_REVOKED');
            }
            throw error;
        }
        if (!receiver.current()) {
            closeBinding(binding);
            fail('READER_BINDING_REVOKED');
        }
        return { ok: true, kind: 'source-events', packet };
    }
    function bindingCurrent(value, purpose) {
        return !disposed && bindings.get(value.binding.browserSessionId) === value && value.sourceCurrent() && value.facts.current(purpose);
    }
    async function mutateNamespace(binding, documentPlanSha256, request, signal, retry = false) {
        signal.throwIfAborted();
        const value = bindings.get(binding.browserSessionId);
        if (!value || !sameBinding(value.binding, binding) || !value.sourceCurrent()) {
            releaseBinding(binding);
            fail('READER_BINDING_REVOKED');
        }
        const document = value.program.documents.find(plan => plan.documentPlanSha256 === documentPlanSha256
            && plan.writes === 'source-regex' && plan.origin.encoding === 'reader-regex-document-origin-v1');
        if (!document || document.origin.encoding !== 'reader-regex-document-origin-v1')
            fail('READER_NAMESPACE_WRITE_UNAVAILABLE');
        const cause = readerNativeNamespaceCauseV1(document.origin), sourceCurrent = () => !signal.aborted && !disposed && bindings.get(binding.browserSessionId) === value && value.sourceCurrent();
        let reply, purpose;
        if (retry) {
            if (!deps.retryNamespace)
                fail('READER_NAMESPACE_WRITE_UNAVAILABLE');
            const operation = request;
            const target = isAuthorSharedScopeOperationV1(operation) ? undefined : operation.namespace.target;
            if (target?.kind === 'message')
                purpose = 'ordinary-message';
            if (!bindingCurrent(value, purpose))
                fail('READER_READ_BASIS_CHANGED');
            if (target?.kind === 'script')
                fail('READER_VARIABLE_SCOPE_UNAVAILABLE');
            reply = await deps.retryNamespace(binding.sessionId, operation, cause, sourceCurrent, signal);
        }
        else {
            if (!deps.mutateNamespace)
                fail('READER_NAMESPACE_WRITE_UNAVAILABLE');
            const mutation = request;
            if (mutation.selector?.type === 'message')
                purpose = 'ordinary-message';
            if (mutation.readRevision !== value.snapshot.readRevision || !bindingCurrent(value, purpose))
                return { reply: { kind: 'refused', code: 'READER_READ_BASIS_CHANGED' } };
            const selector = mutation.selector, scope = value.snapshot.scopeFrame.scopes.chat;
            const shared = selector && selector.type !== 'message' ? authorSharedScopeCaptureV1(value.snapshot.sharedScopes, selector) : undefined;
            const selected = selector?.type === 'message' ? createAuthorNativeMessageVariables(value.snapshot).resolve(selector, true) : undefined, capture = selected?.capture ?? value.snapshot.ordinaryChat, previous = selected?.values ?? applyAuthorChatOverlayV3(scope.kind === 'available' ? scope.variables : {}, capture);
            const input = shared ? { kind: 'shared-scope', capture: shared,
                sourceNamespace: value.snapshot.ordinaryChat.root.namespace, nextVariables: mutation.nextVariables,
                operationId: mutation.operationId, cause } : { root: capture.root, expectedScopeRef: capture.scopeRef, previous,
                nextVariables: mutation.nextVariables, operationId: mutation.operationId, cause };
            reply = await deps.mutateNamespace(binding.sessionId, input, sourceCurrent, signal);
        }
        if (reply.kind === 'no-update')
            return { reply, ...bindingCurrent(value, purpose) ? { snapshot: value.snapshot } : {} };
        const snapshot = await adoptCommittedData(value);
        return { reply, ...snapshot ? { snapshot } : {} };
    }
    async function mutateMessageBody(binding, documentPlanSha256, request, signal, originalOrigin) {
        signal.throwIfAborted();
        const value = bindings.get(binding.browserSessionId);
        if (!value || !sameBinding(value.binding, binding) || !bindingCurrent(value)) {
            releaseBinding(binding);
            fail('READER_BINDING_REVOKED');
        }
        const document = value.program.documents.find(plan => plan.documentPlanSha256 === documentPlanSha256
            && plan.writes === 'source-regex' && plan.origin.encoding === 'reader-regex-document-origin-v1');
        if (!document || document.origin.encoding !== 'reader-regex-document-origin-v1' || !deps.editMessageBody)
            fail('READER_MESSAGE_BODY_WRITE_UNAVAILABLE');
        if (!authorMessageBodyRequestValid(request))
            fail('AUTHOR_MESSAGE_EDIT_REQUEST_INVALID');
        const admitted = readerNativeSourceOriginV1(document.origin);
        if (originalOrigin) {
            const originalProducer = originalOrigin.producer, currentProducer = admitted.producer;
            // The current literal is a Source-group permission witness. Preserve the
            // original operation provenance and expected message version on retry.
            if (originalOrigin.principal !== admitted.principal
                || originalOrigin.sourceRecordSessionId !== admitted.sourceRecordSessionId
                || originalOrigin.importId !== admitted.importId || originalOrigin.rawSha256 !== admitted.rawSha256
                || originalOrigin.descriptorSha256 !== admitted.descriptorSha256 || originalOrigin.htmlSha256 !== admitted.htmlSha256
                || originalOrigin.htmlSpan.start !== admitted.htmlSpan.start || originalOrigin.htmlSpan.end !== admitted.htmlSpan.end
                || originalOrigin.carrier.seq !== admitted.carrier.seq || originalOrigin.carrier.messageId !== admitted.carrier.messageId)
                fail('READER_MESSAGE_BODY_DOCUMENT_CHANGED');
            if (originalProducer?.schemaVersion !== currentProducer?.schemaVersion || originalProducer?.kind !== currentProducer?.kind
                || originalProducer?.id !== currentProducer?.id || originalProducer?.policyFingerprint !== currentProducer?.policyFingerprint
                || originalProducer?.kind === 'regex-library' && (currentProducer?.kind !== 'regex-library'
                    || originalProducer.binding.scope !== currentProducer.binding.scope || originalProducer.binding.id !== currentProducer.binding.id))
                fail('READER_MESSAGE_BODY_DOCUMENT_CHANGED');
        }
        else if (request.readRevision !== value.snapshot.readRevision)
            fail('READER_READ_BASIS_CHANGED');
        const expected = request.expected, row = value.snapshot.messages.find(message => message.nativeSeq === expected.seq
            && message.messageId === expected.messageId);
        if (!originalOrigin && (!row || row.nativeSeq === null || expected.sessionId !== binding.sessionId || row.role !== expected.role
            || row.messageVersionSha256 !== expected.messageVersionSha256))
            fail('READER_READ_BASIS_CHANGED');
        if ((row?.variants || row?.ordinary?.selectedTarget.identity.variant.kind === 'opening-variant')
            && (!request.patch || request.text !== row.message))
            fail('AUTHOR_MESSAGE_EDIT_OPENING_VARIANTS_REQUIRED');
        const ordinary = request.patch && row ? createAuthorNativeMessageVariables(value.snapshot).forMessage(row).capture : undefined, sourceCurrent = () => !signal.aborted && !disposed && bindings.get(binding.browserSessionId) === value && value.sourceCurrent(), result = await deps.editMessageBody(binding.sessionId, { schemaVersion: 1, operationId: request.operationId,
            expected: request.expected, text: request.text, ...request.patch ? { patch: request.patch } : {},
            ...ordinary ? { ordinaryExpected: { root: ordinary.root, scopeRef: ordinary.scopeRef } } : {},
            origin: originalOrigin ?? admitted }, sourceCurrent, signal);
        // A new body changes document provenance. Receipt delivery precedes the
        // parent's normal Reader recapture; never attach fresh DATA to the old plan.
        if (result.kind === 'committed' || result.kind === 'unknown' || !value.facts.current())
            releaseBinding(binding);
        return { result };
    }
    async function mutateBinding(binding, documentPlanSha256, request, signal) {
        signal.throwIfAborted();
        const value = bindings.get(binding.browserSessionId);
        if (!value || !sameBinding(value.binding, binding)) {
            releaseBinding(binding);
            fail('READER_BINDING_REVOKED');
        }
        const document = value.program.documents.find(plan => plan.documentPlanSha256 === documentPlanSha256
            && plan.writes === 'source-regex');
        if (!document || !deps.mutateOpeningVariants)
            fail('READER_OPENING_VARIANTS_UNAVAILABLE');
        // Both refusals precede admission. Keep the known page until its receipt
        // drains so another click on that same page is also a definite refusal.
        if (request.readRevision !== value.snapshot.readRevision || !value.sourceCurrent())
            return { result: { kind: 'refused', operationId: request.operationId, code: 'READER_READ_BASIS_CHANGED' } };
        const capture = { binding: value.binding, program: value.program, document, snapshot: value.snapshot,
            openingMessage: document.origin.message,
            current: () => bindingCurrent(value), sourceCurrent: () => !disposed
                && bindings.get(value.binding.browserSessionId) === value && value.sourceCurrent(),
            bindingRetained: () => !disposed && bindings.get(value.binding.browserSessionId) === value && value.producerCurrent() };
        const result = await deps.mutateOpeningVariants(capture, request, signal);
        if (result.kind !== 'committed') {
            if (result.kind === 'unknown')
                releaseBinding(binding);
            return { result };
        }
        if (result.navigation) {
            // The committed child owns a new Session and Reader realm. Its receipt
            // closes this binding instead of lending a parent snapshot to that child.
            releaseBinding(binding);
            return { result };
        }
        // The canonical receipt survives a changed branch or disposed UI. Only
        // its original live Source can adopt fresh DATA for the existing realm.
        const snapshot = await adoptCommittedData(value);
        return { result, ...snapshot ? { snapshot } : {} };
    }
    async function adoptCommittedData(value) {
        const binding = value.binding;
        if (!value.sourceCurrent() || disposed || bindings.get(binding.browserSessionId) !== value) {
            releaseBinding(binding);
            return;
        }
        try {
            let facts = await deps.documentFacts?.(binding.sessionId, value.sourceRead);
            if (!facts || !facts.current() || !value.sourceCurrent() || disposed
                || bindings.get(binding.browserSessionId) !== value) {
                releaseBinding(binding);
                return;
            }
            const sharedScopes = deps.captureSharedScopes?.(binding.sessionId);
            if (sharedScopes)
                facts = { ...facts, data: { ...facts.data, sharedScopes } };
            const previous = value.snapshot, root = facts.data.ordinaryChat.root, oldRoot = previous.ordinaryChat.root;
            const unchanged = facts.data.scopeFrame.frameSha256 === previous.scopeFrame.frameSha256
                && JSON.stringify(authorSharedScopeRootsV1(facts.data.sharedScopes)) === JSON.stringify(authorSharedScopeRootsV1(previous.sharedScopes))
                && facts.data.ordinaryPublicationSeq === previous.ordinaryPublicationSeq
                && facts.data.worldbook?.dataSha256 === previous.worldbook?.dataSha256
                && root.head?.sha256 === oldRoot.head?.sha256 && root.base?.sha256 === oldRoot.base?.sha256
                && facts.data.readonlyPreset?.fingerprint === previous.readonlyPreset?.fingerprint
                && facts.data.messages[0]?.variants?.setSha256 === previous.messages[0]?.variants?.setSha256
                && facts.data.avatarPaths?.user === previous.avatarPaths?.user
                && facts.data.avatarPaths?.character === previous.avatarPaths?.character;
            value.facts = facts;
            value.snapshot = { ...facts.data, generation: binding.generation,
                readerVariables: documentVariables(facts, value.program),
                readRevision: unchanged ? previous.readRevision : ++readRevision };
            return value.snapshot;
        }
        catch {
            // A committed mutation never becomes a rejected write because its
            // refreshed display is unavailable. The parent retains the receipt.
            releaseBinding(binding);
            return;
        }
    }
    async function replaceNumerical(binding, documentPlanSha256, readRevision, operation, signal) {
        signal.throwIfAborted();
        const value = bindings.get(binding.browserSessionId);
        if (!value || !sameBinding(value.binding, binding) || !value.sourceCurrent()) {
            releaseBinding(binding);
            fail('READER_BINDING_REVOKED');
        }
        const document = value.program.documents.find(plan => plan.documentPlanSha256 === documentPlanSha256
            && plan.writes === 'source-regex' && plan.origin.encoding === 'reader-regex-document-origin-v1');
        if (!document || !deps.replaceNumerical)
            fail('READER_NUMERICAL_WRITE_UNAVAILABLE');
        if (operation.sessionId !== binding.sessionId)
            fail('READER_NUMERICAL_REQUEST_INVALID');
        // Admission consumes current DATA. Publication holds the original Source
        // lifetime, because this write itself invalidates its old numerical facts.
        const sourceCurrent = () => !signal.aborted && !disposed && bindings.get(binding.browserSessionId) === value && value.sourceCurrent();
        // Let the numerical owner confirm a previously accepted operation before
        // refusing a new write from an outdated read of this same binding.
        const currentRead = readRevision === value.snapshot.readRevision && bindingCurrent(value);
        const result = await deps.replaceNumerical(operation, currentRead ? sourceCurrent : false);
        if (result.operation?.outcome === 'unknown') {
            releaseBinding(binding);
            return { result };
        }
        if (!result.operation)
            return { result };
        if (!currentRead && result.operation.outcome === 'refused' && !result.operation.replayed && sourceCurrent()) {
            const code = 'READER_READ_BASIS_CHANGED';
            return { result: result.code === 'SCHEMA_PLAYER_PERMISSION_REVOKED' ? { ...result, code, error: code } : result,
                ...bindingCurrent(value) ? { snapshot: value.snapshot } : {} };
        }
        const snapshot = await adoptCommittedData(value);
        return { result, ...snapshot ? { snapshot } : {},
            ...result.operation.outcome === 'updated' && !result.operation.replayed
                ? { sourceEvents: [{ type: 'nexttavern_numerical_updated', args: [] }] } : {} };
    }
    async function readWorldbook(binding, documentPlanSha256, request, signal) {
        signal.throwIfAborted();
        const value = bindings.get(binding.browserSessionId);
        if (!value || !sameBinding(value.binding, binding) || !bindingCurrent(value))
            fail('READER_BINDING_REVOKED');
        if (!value.program.documents.some(plan => plan.documentPlanSha256 === documentPlanSha256) || !deps.readWorldbook)
            fail('AUTHOR_WORLDBOOK_READ_UNAVAILABLE');
        const basis = value.snapshot.worldbook;
        if (!basis || value.snapshot.readRevision !== request.readRevision || basis.dataSha256 !== request.expectedDataSha256)
            fail('READER_READ_BASIS_CHANGED');
        const current = () => !signal.aborted && !disposed && bindings.get(binding.browserSessionId) === value && value.sourceCurrent();
        return deps.readWorldbook(binding.sessionId, request.name, basis, current, signal, value.snapshot);
    }
    async function executeCommands(binding, documentPlanSha256, request, signal) {
        signal.throwIfAborted();
        const value = bindings.get(binding.browserSessionId);
        const create = request.step?.kind === 'create-user-message' ? request.step : undefined;
        if (!value || !sameBinding(value.binding, binding) || !value.sourceCurrent() || !create && !bindingCurrent(value))
            fail('READER_BINDING_REVOKED');
        const document = value.program.documents.find(plan => plan.documentPlanSha256 === documentPlanSha256
            && plan.writes === 'source-regex' && plan.origin.encoding === 'reader-regex-document-origin-v1');
        if (!document || !deps.commands)
            fail('READER_NATIVE_COMMANDS_UNAVAILABLE');
        const sourceCurrent = () => !signal.aborted && !disposed && bindings.get(binding.browserSessionId) === value && value.sourceCurrent();
        const { sourceRecordSessionId, importId, rawSha256 } = value.snapshot.scopeFrame.source;
        let publishedSnapshot;
        const result = await deps.commands(binding.sessionId, `reader:${value.program.programSha256}:${documentPlanSha256}`, request, sourceCurrent, signal, {
            writeCurrent: sourceCurrent,
            ...(create ? { createUserMessage: { source: { sourceRecordSessionId, importId, rawSha256 }, current: () => bindingCurrent(value) && value.snapshot.readRevision === create.readRevision
                        && (!Object.hasOwn(create.data, 'stat_data') || value.snapshot.numerical.kind === 'schema-ready') } } : {}),
            async published() {
                publishedSnapshot = await adoptCommittedData(value);
                if (!publishedSnapshot)
                    fail('READER_BINDING_REVOKED');
            },
        });
        const snapshot = result.refreshRequired || create && result.kind === 'refused' && result.code === 'READER_READ_BASIS_CHANGED'
            ? await adoptCommittedData(value) : publishedSnapshot;
        return { result, ...snapshot ? { snapshot } : {} };
    }
    async function mvuTrial(binding, documentPlanSha256, request, signal) {
        const value = bindings.get(binding.browserSessionId);
        if (!value || !sameBinding(value.binding, binding)) {
            if (request.action === 'close')
                return { kind: 'closed' };
            fail('READER_BINDING_REVOKED');
        }
        const document = value.program.documents.find(plan => plan.documentPlanSha256 === documentPlanSha256);
        if (!document || !deps.mvuTrial)
            fail('AUTHOR_NATIVE_MVU_TRIAL_UNAVAILABLE');
        return deps.mvuTrial(value, binding.sessionId, value.snapshot, request, () => !disposed && bindings.get(binding.browserSessionId) === value && value.sourceCurrent(), signal);
    }
    async function generation(binding, documentPlanSha256, request, signal) {
        signal.throwIfAborted();
        const value = bindings.get(binding.browserSessionId);
        if (!value || !sameBinding(value.binding, binding) || !value.sourceCurrent())
            fail('READER_BINDING_REVOKED');
        const document = value.program.documents.find(plan => plan.documentPlanSha256 === documentPlanSha256);
        if (!document || !deps.generation)
            fail('AUTHOR_GENERATION_UNAVAILABLE');
        value.generationCurrent ??= () => !disposed && bindings.get(binding.browserSessionId) === value && value.sourceCurrent();
        const result = await deps.generation(binding.sessionId, value.program, document, request, value.generationCurrent, signal);
        if (result.kind !== 'generation-update' || !result.update.settled || bindingCurrent(value))
            return result;
        // The author dialogue may advance Native DATA while its Source remains
        // live. Resume its caller with the successor read for the same document.
        const snapshot = await adoptCommittedData(value);
        return snapshot ? { ...result, snapshot } : result;
    }
    async function confirmOperation(sessionId, operationId, signal) {
        if (!deps.confirmOpeningVariants)
            fail('READER_OPENING_VARIANTS_RECOVERY_UNAVAILABLE');
        return deps.confirmOpeningVariants(sessionId, operationId, signal);
    }
    async function capture(sid, messages, signal) {
        signal.throwIfAborted();
        if (disposed)
            fail('READER_DISPLAY_DISPOSED');
        const presentationFailure = await deps.beforeCapture?.(sid, signal);
        const schemaReadAvailable = !presentationFailure;
        signal.throwIfAborted();
        const session = deps.session(sid);
        if (!session)
            fail('READER_DISPLAY_SESSION_INACTIVE');
        const modelRoute = deps.configuredMainRoute?.(sid);
        // Keep only author/scopes in the existing Source slot. Native rows and their
        // full canonical depth are fresh for each requested batch, never cached here.
        const read = deps.inputState.captureSource(sid, 'reader-display-author', () => {
            const authorRead = deps.authorSource?.(sid), author = authorRead?.data;
            const captured = author?.kind === 'author-data' ? author.captured : deps.source.capture(sid);
            if (captured.kind !== 'captured-data')
                fail(captured.kind === 'refused'
                    ? captured.diagnostics[0]?.code ?? 'READER_DISPLAY_SOURCE_UNAVAILABLE' : 'READER_DISPLAY_SOURCE_UNAVAILABLE');
            // Ordinary chat variables also read the numerical history. A failed
            // preflight permits only static Source display. Key this source read by
            // mode so a recovered view cannot inherit the unbound snapshot.
            const scopes = schemaReadAvailable ? deps.scopes(sid, captured.source) : undefined, identity = scopes?.source, source = captured.source;
            if (identity && (identity.sessionId !== sid || identity.sourceRecordSessionId !== source.sourceRecordSessionId
                || identity.importId !== source.original.activePointer.importId || identity.rawSha256 !== source.original.rawSha256))
                fail('READER_DISPLAY_SCOPE_SOURCE_CHANGED');
            const cardData = 'contributionInput' in captured ? captured.contributionInput.rawDecoded.data : captured.cardData;
            const scopedRules = captureRoleplayTavernScopedRegexV1(cardData, source.sourceSha256, true);
            const policy = deps.community?.policy(sid);
            const variables = schemaReadAvailable && policy ? deps.community.variables(sid, policy.preset?.id ?? '') : undefined;
            const sharedScopes = schemaReadAvailable ? deps.captureSharedScopes?.(sid) : undefined;
            const adapted = policy ? { ...policy,
                preset: policy.preset ? { ...policy.preset, regexes: policy.preset.regexes.map(nativeCommunityDisplayRule) } : null,
                regexes: policy.regexes.map(library => ({ ...library, rules: library.rules.map(nativeCommunityDisplayRule) })) } : undefined;
            const rawRules = cardData.extensions?.regex_scripts ?? [];
            const documentRules = scopedRules.map((rule, ordinal) => ({
                ruleId: adapted ? 'card:' + rule.id : rule.id, ordinal, id: typeof rawRules[ordinal].id === 'string'
                    ? rawRules[ordinal].id : rule.id, pointer: rule.sourcePointer,
                descriptorSha256: recordSha256(rawRules[ordinal]), replacement: rule.replaceString
            }));
            const rules = adapted ? communityRegexRules(adapted, scopedRules, (rule, source) => documentRules.push({
                ruleId: rule.id, ordinal: source.ordinal, id: rule.id, pointer: rule.sourcePointer,
                descriptorSha256: recordSha256(source.descriptor), replacement: rule.replaceString, producer: source.producer
            })) : scopedRules;
            const nativeMacros = produceRoleplayTavernMacroSnapshotV1({ source, cardData,
                includeCardStyle: deps.includeCardStyle(sid), inputText: null, scopes: scopes?.bindings ?? [],
                presetVariables: policy?.helperVariables,
                ...author?.kind === 'author-data' ? { avatarPaths: { user: author.personas?.selectedAvatarDataUrl ?? null,
                        character: author.captured.avatarPath } } : {},
                randomSeed: source.sourceSha256, outlets: [], declaredOutlets: [] }).snapshot;
            const communityBindings = variables && policy ? communityRegexMacros({}, variables.chat, variables.global, policy.fingerprint, { preset: policy.helperVariables }) : undefined;
            // Native retains numerical chat data. The profile-global owner supplies
            // the complete global table so ordinary deletions remain absent.
            let macros = nativeMacros;
            if (communityBindings) {
                const chat = nativeMacros.variableScopes?.chat, currentChat = communityBindings.variableScopes.chat, currentGlobal = communityBindings.variableScopes.global;
                const overlay = { deletedKeys: variables?.chatCapture?.deletedKeys, replaceOrdinary: variables?.chatCapture?.replaceOrdinary }, chatValues = applyAuthorChatOverlayV3(chat?.values ?? {}, { ...overlay, values: currentChat.values }), localVariables = Object.values(applyAuthorChatOverlayV3(Object.fromEntries(nativeMacros.localVariables.map(binding => [binding.key, binding])), { ...overlay, values: Object.fromEntries(communityBindings.localVariables.map(binding => [binding.key, binding])) })), globalValues = currentGlobal.values;
                macros = { ...nativeMacros, localVariables, globalVariables: communityBindings.globalVariables,
                    variableScopes: { ...nativeMacros.variableScopes,
                        chat: { ...currentChat, versionSha256: recordSha256({ base: chat?.versionSha256 ?? null,
                                ordinary: variables?.chatCapture?.root ?? currentChat.versionSha256 }),
                            values: chatValues, valuesSha256: recordSha256(chatValues) },
                        global: { ...currentGlobal, values: globalValues, valuesSha256: recordSha256(globalValues) } } };
            }
            return { source, cardData, sourceIdentitySha256: captured.currentIdentitySha256, scopes, sharedScopes, macros, policy, variables,
                authorRead, sourceCatalog: author?.kind === 'author-data' ? author.sourceCatalog : undefined,
                literalStyles: new Map(), templates: new ReaderSourceTemplatesV1(documentRules),
                helperRules: policy ? communityRegexRules(policy, scopedRules) : scopedRules,
                rules, documentRules };
        }, undefined, schemaReadAvailable ? 'bound' : 'source-only');
        const storyText = schemaReadAvailable ? deps.captureStoryText?.(sid) : undefined;
        const current = () => {
            signal.throwIfAborted();
            read.assertCurrent();
            read.data.authorRead?.assertCurrent();
            if (storyText && !storyText.current())
                fail('READER_DISPLAY_MESSAGE_CHANGED');
        };
        current();
        const events = eventsOf(session), nativeCut = deps.inputState.nativeHistory?.cut?.(session), nativeMessages = nativeCut?.source === 'native', edits = new Map(deps.messageEdits.current(session, events)
            .map(event => [Number(event.data?.targetSeq), event]));
        const select = () => {
            const actual = eventsOf(session), entries = surfaceEntries(session), bySeq = new Map(entries.map((entry, index) => [entry.seq, { entry, index }]));
            const rows = messages.map(ref => {
                const found = bySeq.get(ref.seq), event = actual[ref.seq];
                if (!found || found.entry.messageId !== ref.messageId
                    || event?.type !== (found.entry.kind === 'user' ? 'user/message' : 'assistant/message'))
                    fail('READER_DISPLAY_MESSAGE_UNAVAILABLE');
                const role = found.entry.kind, message = (session.deriveEventMessage?.(event) ?? (role === 'user' ? event.data : event.data?.message));
                if (!message || message.id !== ref.messageId)
                    fail('READER_DISPLAY_MESSAGE_CHANGED');
                const edit = edits.get(ref.seq);
                const raw = nativeMessages ? deps.selectedMessageFacts?.(message) : undefined, rawText = raw?.text ?? textOf(message.content), messageVersionSha256 = raw?.messageVersionSha256 ?? recordSha256(message), storyMessage = message;
                return { seq: ref.seq, messageId: ref.messageId, rawText, role,
                    cardOpening: message.source?.kind === 'programmatic' && message.source.producer === 'dsh-nexttavern'
                        && typeof message.source.origin === 'string' && message.source.origin.startsWith('card-opening:'),
                    terminalCode: role === 'assistant' ? storyText?.diagnostic?.(ref.seq, storyMessage, messageVersionSha256) : undefined,
                    effectiveText: role === 'assistant' ? storyText?.text(ref.seq, storyMessage, rawText, messageVersionSha256) ?? rawText : rawText,
                    messageVersionSha256, depth: entries.length - found.index - 1,
                    isEdit: edit?.data?.role === role && edit.data.messageId === ref.messageId };
            });
            return { rows, entries, events: actual, order: entries.map(entry => ({ seq: entry.seq, messageId: entry.messageId, kind: entry.kind })) };
        };
        const selected = select(), { source, scopes, rules, policy, variables } = read.data, macros = modelRoute ? { ...read.data.macros, names: { ...read.data.macros.names,
                model: captureTavernPromptModelBindingV1(source, modelRoute) } } : read.data.macros;
        const firstAssistantSeq = selected.entries.find(entry => entry.kind === 'assistant')?.seq;
        const regexInputs = await deps.captureRegexInputs?.(sid, source, signal);
        current();
        const worldInfoSettings = resolveTavernPromptSettingsV1(deps.worldbookBudget?.());
        const contextRevision = recordSha256({ source: read.data.sourceIdentitySha256, worldbookBudget: worldInfoSettings.budgetTokens,
            model: macros.names.model.read.versionSha256,
            avatars: read.data.macros.dynamic.filter(row => row.key === 'userAvatarPath' || row.key === 'charAvatarPath')
                .map(row => row.valueSha256), regex: regexInputs?.basisSha256 ?? null,
            scopes: scopes?.versionSha256 ?? null, community: policy ? { fingerprint: policy.fingerprint, variables } : null, order: selected.order,
            messages: selected.rows.map(({ seq, messageId, messageVersionSha256, depth, isEdit, terminalCode }) => ({ seq, messageId, messageVersionSha256, depth, isEdit, terminalCode: terminalCode ?? null })) });
        const phaseId = randomUUID(), phaseController = new AbortController(), requestSignal = signal;
        const abortPhase = () => {
            phaseController.abort(requestSignal.reason);
            const phase = phases.get(phaseId);
            if (phase)
                void releasePhase(phase.binding);
        };
        requestSignal.addEventListener('abort', abortPhase, { once: true });
        signal = phaseController.signal;
        const phaseCurrent = () => {
            current();
            if (regexInputs && !regexInputs.current())
                fail('READER_REGEX_PHASE_CHANGED');
        };
        const sourceRead = { source, session, entries: selected.entries, events: selected.events, cardData: read.data.cardData,
            ...nativeMessages ? { selectedMessageFacts: deps.selectedMessageFacts,
                nativePrefixSha256: nativeCut.prefixSha256(selected.events.length) } : {} };
        let documentRead;
        const documentFacts = () => documentRead ??= (async () => {
            const facts = await deps.documentFacts?.(sid, sourceRead, signal);
            current();
            if (!facts)
                return;
            if (!facts.current())
                fail('READER_REGEX_DOCUMENT_SCOPE_CHANGED');
            const scopeSource = facts.data.scopeFrame.source;
            if (scopeSource.sessionId !== sid || scopeSource.sourceRecordSessionId !== source.sourceRecordSessionId
                || scopeSource.importId !== source.original.activePointer.importId || scopeSource.rawSha256 !== source.original.rawSha256)
                fail('READER_REGEX_DOCUMENT_SCOPE_SOURCE_CHANGED');
            return read.data.sharedScopes ? { ...facts, data: { ...facts.data, sharedScopes: read.data.sharedScopes } } : facts;
        })();
        let worldbook;
        try {
            const renderDiagnostics = new Map();
            const displayProtocol = presentationFailure ? deps.selectedDisplayProtocol?.(sid) : scopes?.displayProtocol;
            const protocolAt = storyText?.protocolAt ?? (() => displayProtocol);
            const updateDetails = selected.rows.map(row => {
                if (row.terminalCode)
                    return projectUnsettledReaderUpdates(row.effectiveText, row.terminalCode, 'unsettled', protocolAt(row.seq));
                // A failed page read says nothing about settlement of an individual
                // message. Keep the update inspectable without assigning a terminal.
                if (presentationFailure && row.role === 'assistant')
                    return projectUnsettledReaderUpdates(row.effectiveText, presentationFailure, 'unavailable', protocolAt(row.seq));
            });
            const renderFailure = (error) => {
                current();
                const code = error instanceof Error && /^[A-Z][A-Z0-9_]+$/.test(error.message)
                    ? error.message : 'READER_WORLDBOOK_RENDER_UNAVAILABLE';
                // A revoked render basis must be recaptured by Reader before a row can
                // report its actual rendering diagnostics.
                if (code === 'READER_REGEX_PHASE_CHANGED' || code.endsWith('_SCOPE_CHANGED'))
                    fail(code);
                for (const [index] of selected.rows.entries())
                    renderDiagnostics.set(index, [{ code }]);
            };
            if (schemaReadAvailable && read.data.sourceCatalog && deps.templateRuntime)
                try {
                    const author = read.data.authorRead?.data, currentCharacter = author?.kind === 'author-data' ? captureTavernEjsCurrentCharacterV1(author.captured, () => author.authorFields.cardMaterial, author.authorFields.policyFingerprint) : undefined;
                    worldbook = await prepareReaderWorldbookV1({ catalog: read.data.sourceCatalog, rows: selected.rows, macros, rules, worldInfoSettings,
                        ...modelRoute ? { generationModel: { model: modelRoute.model, source: 'configured-reader' } } : {},
                        readCaptured: deps.namedWorldInfo?.({ sessionId: sid, source, rules: read.data.helperRules,
                            scriptOrder: policy?.regexOrder, currentCharacter, assertCurrent: current }),
                        helperRules: read.data.helperRules, currentCharacterReference: currentCharacter?.reference,
                        scriptOrder: policy?.regexOrder, signal, assertCurrent: current, facts: documentFacts,
                        clockEpochMs: row => selected.events[row.seq]?.time, runtime: engine => deps.templateRuntime(signal, engine),
                        regexInputs, phaseId });
                }
                catch (error) {
                    renderFailure(error);
                }
            const insertedStatusSlots = new Set(), updatesBySeq = indexMvuDisplayUpdates(scopes?.displayUpdates ?? []);
            let input = { schemaVersion: 1, encoding: 'owned-tavern-prompt-transform-v1',
                authority: 'consumer-data-only', sourceSnapshotSha256: source.sourceSha256, regexDisabled: false, macros, rules,
                ...policy ? { scriptOrder: policy.regexOrder } : {},
                entries: selected.rows.map((row, index) => {
                    const details = updateDetails[index], update = row.role === 'assistant' && !details ? acceptedUpdate(row, updatesBySeq.get(row.seq) ?? []) : undefined, scope = update ? createReaderMvuDisplayScope(row.rawText, update.protocol, row.effectiveText) : undefined, pendingSchemaBody = (storyText || !schemaReadAvailable) && row.role === 'assistant' && !update
                        && row.effectiveText === row.rawText;
                    let narrative = details?.narrative ?? (pendingSchemaBody
                        ? projectPendingReaderUpdates(row.rawText, protocolAt(row.seq)) : projectReaderNarrativeDisplay(row.effectiveText, scope));
                    // SillyTavern expands identity aliases on the first assistant message
                    // before display regexes and Markdown consume them as HTML tags.
                    if (row.seq === firstAssistantSeq || row.cardOpening)
                        narrative = projectLegacyTavernIdentityV1(narrative, macros.names);
                    if (row.cardOpening)
                        narrative = projectReaderOpeningPlayerName(narrative, macros.names.user.value);
                    // MVU supplies this slot after processing a message with variables.
                    // Reuse the exact accepted floor and its finalized text in the display channel.
                    if (isMvuStructuredProtocol(update?.protocol) && rules.length && row.rawText.length >= 5
                        && !narrative.includes(MVU196_STATUS_PLACEHOLDER)) {
                        narrative += '\n\n' + MVU196_STATUS_PLACEHOLDER;
                        insertedStatusSlots.add(index);
                    }
                    return { key: `reader:${row.seq}:${row.messageId}:${row.messageVersionSha256}`, bookId: null, entryId: null,
                        sourcePointer: `/native/messages/${row.seq}`, sourceSnapshotSha256: source.sourceSha256,
                        rawText: row.rawText, storyText: narrative, inputText: narrative, pipeline: 'regex-only', channel: 'display', placement: row.role === 'user' ? 1 : 2,
                        depth: row.depth, isEdit: row.isEdit, characterOverride: null, required: schemaReadAvailable };
                }) };
            if (worldbook?.dynamic) {
                const before = await worldbook.dynamic.before(input.entries.map(entry => entry.inputText));
                phaseCurrent();
                input = { ...input, entries: input.entries.map((entry, index) => ({ ...entry,
                        inputText: before[index], storyText: before[index] })) };
            }
            const transformed = rules.length
                ? await transformTavernRegexRowsV1(input, { assertCurrent: current, signal, displayProvenance: true }) : undefined;
            current();
            const sourceTemplate = read.data.templates.forDisplay(), captureProse = createReaderProseCaptureV1();
            // Non-dynamic AFTER entries search the actual regex output, before any
            // HTML encoding for the display transport. Dynamic entries receive HTML.
            const afterRows = worldbook && !worldbook.dynamic ? [] : undefined;
            let rows = selected.rows.map((row, index) => {
                // Optional transforms can leave unresolved macros and partial markup.
                // Fall back only this row, without attaching fragments from that output.
                const projection = transformed?.entries[index];
                const deferred = projection?.deferredDiagnostics.length;
                // A streaming row has no scope yet. Reporting a missing binding here
                // would mark a healthy extension as failed before its first update.
                if (deferred) {
                    const diagnostics = projection.deferredDiagnostics
                        .filter(({ code }) => presentationFailure !== 'SCHEMA_NATIVE_PAIR_PENDING' || code !== 'PROMPT_TRANSFORM_BINDING_MISSING')
                        .map(({ code }) => ({ code }));
                    if (diagnostics.length)
                        renderDiagnostics.set(index, diagnostics);
                }
                const output = projection && !deferred ? projection.outputText : input.entries[index].inputText;
                // A depth/placement rule can leave the display-only suffix unconsumed.
                const narrative = insertedStatusSlots.has(index) && output.endsWith(MVU196_STATUS_PLACEHOLDER)
                    ? output.slice(0, -MVU196_STATUS_PLACEHOLDER.length).replace(/\n{1,2}$/, '') : output;
                const outputText = narrative + (updateDetails[index]?.details ?? ''), replacements = deferred ? [] : transformed?.displayProvenance?.[index]?.replacements ?? [], styles = new Set();
                afterRows?.push({ displayText: outputText });
                const projected = projectReaderDisplayFragments(outputText, replacements, sourceTemplate, literal => {
                    let css = read.data.literalStyles.get(literal);
                    if (css === undefined) {
                        css = sourceLiteralReaderCss(literal);
                        if (css)
                            read.data.literalStyles.set(literal, css);
                    }
                    if (css) {
                        styles.delete(css);
                        styles.add(css);
                    }
                }, captureProse);
                // Single prose rows use the same whole-row slot on both HTML passes.
                const whole = projected?.length === 1 && projected[0]?.kind === 'text' ? projected[0] : undefined, displayText = whole?.text ?? outputText, fragments = whole ? undefined : projected;
                const css = Array.from(styles).join('\n');
                const { effectiveText: _effectiveText, terminalCode, ...original } = row;
                return { ...original, displayText, ...terminalCode ? { terminalDiagnostic: { code: terminalCode } } : {},
                    ...fragments ? { fragments } : {}, ...css ? { css } : {} };
            });
            let execution, documentDiagnostics;
            let worldbookProjections = worldbook?.before ?? [];
            if (worldbook && afterRows)
                try {
                    worldbookProjections = [...worldbookProjections, ...await worldbook.after(afterRows)];
                }
                catch (error) {
                    renderFailure(error);
                }
            for (const [index, diagnostics] of worldbook?.diagnostics ?? [])
                renderDiagnostics.set(index, [...renderDiagnostics.get(index) ?? [], ...diagnostics]);
            if (renderDiagnostics.size)
                rows = rows.map((row, index) => renderDiagnostics.has(index)
                    ? { ...row, renderDiagnostics: renderDiagnostics.get(index) } : row);
            async function finish(worldbookProjections, delivery) {
                let writerFacts, writerSourceRead;
                let compilerDiagnostics;
                const documents = [], locations = [];
                for (const [rowIndex, row] of rows.entries())
                    for (const [fragmentIndex, fragment] of (row.fragments ?? []).entries()) {
                        if (fragment.kind !== 'author-document')
                            continue;
                        if (!('ruleId' in fragment.origin))
                            continue;
                        const origin = fragment.origin, regex = read.data.documentRules.find(rule => rule.ruleId === origin.ruleId);
                        // Only the matched original card regex supplies this document's Source
                        // identity. The shared parser handles its markup and DATA slots.
                        if (!regex)
                            continue;
                        const { seq, messageId, messageVersionSha256, depth, isEdit } = row;
                        documents.push({ regex, message: { seq, messageId, messageVersionSha256, depth, isEdit },
                            replacementSpan: fragment.origin.displaySpan, parts: fragment.parts });
                        locations.push({ row: rowIndex, fragment: fragmentIndex });
                    }
                const documentSource = { sessionId: sid, sourceRecordSessionId: source.sourceRecordSessionId,
                    importId: source.original.activePointer.importId, rawSha256: source.original.rawSha256,
                    sourceSnapshotSha256: source.sourceSha256, materialSha256: source.current.materialSha256 };
                // A pending numerical cut can show static Source markup without a runtime.
                if (schemaReadAvailable && (documents.length || worldbookProjections.length)) {
                    const facts = await documentFacts();
                    if (!facts)
                        compilerDiagnostics = [{ code: 'READER_REGEX_DOCUMENT_SCOPE_UNAVAILABLE' }];
                    else {
                        const { compileReaderNativeDocumentsV1, createReaderNativeDocumentProgramV1 } = await import('./reader-native-document-compiler.mjs');
                        current();
                        // The current Source owns variables from its opening onward. Earlier
                        // Native rows remain readable canonical text, without borrowing that
                        // Source's message prefix or blocking documents on later rows.
                        const unavailableRows = new Set();
                        if (facts.readMessagePrefix) {
                            const ownedMessages = new Map(facts.data.messages.map(message => [message.nativeSeq, message])), documentRows = new Set([...locations.map(location => location.row), ...worldbookProjections.map(projection => projection.row)]);
                            for (const rowIndex of documentRows) {
                                const row = selected.rows[rowIndex], owned = ownedMessages.get(row.seq);
                                if (!owned)
                                    unavailableRows.add(rowIndex);
                                else if (owned.messageId !== row.messageId || owned.messageVersionSha256 !== row.messageVersionSha256)
                                    fail('READER_VARIABLE_TARGET_UNAVAILABLE');
                            }
                            rows = rows.map((row, rowIndex) => {
                                if (!unavailableRows.has(rowIndex))
                                    return row;
                                const { fragments: _fragments, css: _css, ...canonical } = row;
                                return { ...canonical, displayText: row.rawText,
                                    renderDiagnostics: [...row.renderDiagnostics ?? [], { code: 'READER_VARIABLE_TARGET_UNAVAILABLE' }] };
                            });
                        }
                        const availableLocations = locations.filter(location => !unavailableRows.has(location.row)), availableDocuments = documents.filter((_document, index) => !unavailableRows.has(locations[index].row)), availableWorldbook = worldbookProjections.filter(projection => !unavailableRows.has(projection.row));
                        if (availableDocuments.length || availableWorldbook.length) {
                            const regex = compileReaderNativeDocumentsV1({ schemaVersion: 1, encoding: 'reader-regex-document-input-v1',
                                source: documentSource, documents: availableDocuments }, sourceTemplate);
                            const worldbookProjection = projectReaderWorldbookDocumentsV1({ source: documentSource, rows,
                                projections: availableWorldbook });
                            const worldbook = compileReaderNativeDocumentsV1(worldbookProjection.bound);
                            const byLocation = new Map(regex.documentInputIndices.map((inputIndex, index) => {
                                const location = availableLocations[inputIndex];
                                return [location.row + ':' + location.fragment, regex.documents[index].documentPlanSha256];
                            }));
                            const failedLocations = new Map(regex.documentFailures.map(failure => {
                                const location = availableLocations[failure.inputIndex];
                                return [location.row + ':' + location.fragment, failure.diagnostics];
                            }));
                            rows = rows.map((row, rowIndex) => ({ ...row, fragments: row.fragments?.map((fragment, fragmentIndex) => fragment.kind === 'author-document' ? { ...fragment, documentPlanSha256: byLocation.get(rowIndex + ':' + fragmentIndex),
                                    documentDiagnostics: failedLocations.get(rowIndex + ':' + fragmentIndex) } : fragment) }));
                            for (const [index, inputIndex] of worldbook.documentInputIndices.entries())
                                worldbookProjection.fragments[inputIndex] = { ...worldbookProjection.fragments[inputIndex],
                                    documentPlanSha256: worldbook.documents[index].documentPlanSha256 };
                            for (const failure of worldbook.documentFailures)
                                worldbookProjection.fragments[failure.inputIndex] = { ...worldbookProjection.fragments[failure.inputIndex],
                                    documentDiagnostics: failure.diagnostics };
                            rows = worldbookProjection.append(rows);
                            const program = createReaderNativeDocumentProgramV1(documentSource, {
                                documents: [...regex.documents, ...worldbook.documents],
                                failedDocuments: regex.failedDocuments, failedWorldbookDocuments: worldbook.failedWorldbookDocuments,
                                worldbookProducers: worldbook.worldbookProducers
                            });
                            const groups = [...new Set(program.documents.map(document => document.writes))];
                            const parentOrigins = await deps.nativeParentOrigins?.(groups) ?? {};
                            const authorScene = groups.includes('source-regex') ? await deps.captureAuthorScene?.(sid) : undefined;
                            // Native pages expose synchronous named-character helpers. EJS and
                            // current-card DATA reads use their own scoped suppliers.
                            const characterLibrary = program.documents.length ? await deps.captureCharacterLibrary?.() : undefined;
                            current();
                            if (characterLibrary && (!characterLibrary.current() || !facts.current()))
                                fail('READER_REGEX_DOCUMENT_SCOPE_CHANGED');
                            execution = { backend: 'browser-native-v1', program, parentOrigins,
                                ...authorScene ? { authorScene } : {},
                                ...facts.presetLibrary ? { presetLibrary: facts.presetLibrary } : {},
                                ...characterLibrary ? { characterLibrary: characterLibrary.packet } : {}, snapshot: { ...facts.data,
                                    readerVariables: documentVariables(facts, program), generation: program.programSha256, readRevision: ++readRevision } };
                            writerFacts = characterLibrary ? { ...facts, current: purpose => facts.current(purpose) && characterLibrary.current() } : facts;
                            writerSourceRead = sourceRead;
                        }
                    }
                }
                if (documentDiagnostics?.length) {
                    const failedLocations = new Set(locations.map(location => location.row + ':' + location.fragment));
                    rows = rows.map((row, rowIndex) => ({ ...row, fragments: row.fragments?.map((fragment, fragmentIndex) => fragment.kind === 'author-document' && failedLocations.has(rowIndex + ':' + fragmentIndex)
                            ? { ...fragment, documentDiagnostics } : fragment) }));
                }
                if (compilerDiagnostics?.length && !execution) {
                    const pendingLocations = new Set(locations.map(location => location.row + ':' + location.fragment));
                    rows = rows.map((row, rowIndex) => ({ ...row, fragments: row.fragments?.map((fragment, fragmentIndex) => fragment.kind === 'author-document' && pendingLocations.has(rowIndex + ':' + fragmentIndex)
                            ? { ...fragment, documentPending: true } : fragment) }));
                }
                // A new visible user/assistant can change depth without editing these rows.
                // Rejoin the actual selected messages after Worker completion before reply.
                const latest = select();
                for (let index = 0; index < selected.rows.length; index++) {
                    const before = selected.rows[index], after = latest.rows[index];
                    if (before.messageVersionSha256 !== after.messageVersionSha256 || before.depth !== after.depth)
                        fail('READER_DISPLAY_MESSAGE_CHANGED');
                }
                // Loading a document's libraries may outlive the accepted regex basis.
                // Refuse a stale phase before granting a binding: a completed HTTP 409
                // never aborts its delivery signal and cannot name the binding to close.
                const dynamic = worldbook?.dynamic;
                if (dynamic)
                    phaseCurrent();
                const writerGranted = execution?.program.documents.some(document => document.writes === 'source-regex');
                if (execution && writerFacts?.sourceCurrent && writerSourceRead
                    && ((deps.mutateOpeningVariants || deps.editMessageBody || deps.mutateNamespace) && writerGranted || deps.generation)) {
                    if (!dynamic)
                        current();
                    if (!writerFacts.current() || !writerFacts.sourceCurrent())
                        fail('READER_REGEX_DOCUMENT_SCOPE_CHANGED');
                    const binding = { principal: 'reader-regex-document', sessionId: sid,
                        browserSessionId: randomUUID(), generation: randomUUID(), programSha256: execution.program.programSha256 };
                    const snapshot = { ...execution.snapshot, generation: binding.generation };
                    const sourceCurrent = writerFacts.sourceCurrent, communityProducer = execution.program.documents.some(document => document.origin.encoding === 'reader-regex-document-origin-v1'
                        && document.origin.regex.producer !== undefined), producerCurrent = () => !communityProducer || deps.community?.policy(sid).fingerprint === policy?.fingerprint;
                    if (!producerCurrent())
                        fail('READER_REGEX_DOCUMENT_SCOPE_CHANGED');
                    const libraryReads = createAuthorNativeLibraryReadsV1(execution.program.documents.map(document => 'reader:' + document.documentPlanSha256));
                    if (execution.presetLibrary)
                        libraryReads.deliverPreset(execution.presetLibrary);
                    if (execution.characterLibrary)
                        libraryReads.deliverCharacter(execution.characterLibrary);
                    bindings.set(binding.browserSessionId, { binding, program: execution.program, sourceRead: writerSourceRead,
                        sourceCurrent: () => !disposed && sourceCurrent() && producerCurrent(), producerCurrent, facts: writerFacts, snapshot, libraryReads });
                    // A disconnect during the response body leaves the page without an id
                    // to release. Watch only the delivering HTTP request. The render signal
                    // also ends on normal completion of a two-step display.
                    delivery.addEventListener('abort', releaseBinding.bind(null, binding), { once: true });
                    execution = { ...execution, binding, snapshot };
                }
                return { ok: true, sessionId: sid, contextRevision,
                    rows, ...presentationFailure ? { sourceOnly: true } : {},
                    ...execution ? { execution } : {}, ...documentDiagnostics ? { documentDiagnostics } : {},
                    ...compilerDiagnostics ? { compilerDiagnostics } : {} };
            }
            if (!worldbook?.dynamic) {
                try {
                    return await finish(worldbookProjections, requestSignal);
                }
                finally {
                    requestSignal.removeEventListener('abort', abortPhase);
                    await worldbook?.dispose();
                }
            }
            const initialRows = rows, binding = { sessionId: sid, phaseId,
                generation: randomUUID(), contextRevision };
            // Another view of this session can still be rendering its own Markdown.
            // Only the captured phase owns its callbacks, counters and release.
            const waitingForHtml = setTimeout(() => void releasePhase(binding), READER_HTML_HANDOFF_MS).unref();
            const close = async () => {
                phaseController.abort();
                requestSignal.removeEventListener('abort', abortPhase);
                await worldbook.dispose();
            };
            phases.set(phaseId, { binding, waitingForHtml, dispose: close, async complete(request, renderSignal) {
                    const abort = () => phaseController.abort(renderSignal.reason);
                    renderSignal.addEventListener('abort', abort, { once: true });
                    try {
                        renderSignal.throwIfAborted();
                        phaseCurrent();
                        if (request.rows.length !== initialRows.length)
                            fail('READER_REGEX_TARGET_CHANGED');
                        const slots = [];
                        for (const [index, row] of initialRows.entries()) {
                            const actual = request.rows[index], expected = row.fragments
                                ? row.fragments.flatMap((fragment, fragmentIndex) => fragment.kind === 'text' ? [fragmentIndex] : []) : [null];
                            if (actual.seq !== row.seq || actual.messageId !== row.messageId || actual.messageVersionSha256 !== row.messageVersionSha256
                                || actual.narrative.length !== expected.length)
                                fail('READER_REGEX_TARGET_CHANGED');
                            for (const [slotIndex, fragmentIndex] of expected.entries()) {
                                const slot = actual.narrative[slotIndex];
                                if (slot.fragmentIndex !== fragmentIndex || typeof slot.html !== 'string')
                                    fail('READER_REGEX_TARGET_CHANGED');
                                slots.push({ row: index, fragmentIndex, html: slot.html });
                            }
                        }
                        const narrative = await worldbook.dynamic.html(slots);
                        phaseCurrent();
                        const displayByRow = rows.map(() => ({ displayText: '' }));
                        for (const slot of narrative)
                            displayByRow[slot.row].displayText += slot.html;
                        const after = await worldbook.after(displayByRow);
                        phaseCurrent();
                        const display = await finish([...worldbookProjections, ...after], renderSignal);
                        return { ok: true, binding, display, narrative };
                    }
                    finally {
                        renderSignal.removeEventListener('abort', abort);
                    }
                } });
            return { ok: true, sessionId: sid, contextRevision, rows, phase: binding };
        }
        catch (error) {
            requestSignal.removeEventListener('abort', abortPhase);
            phaseController.abort();
            await worldbook?.dispose();
            throw error;
        }
    }
    function resolveLibraryReads(binding, reads) {
        const value = bindings.get(binding.browserSessionId);
        if (!value || !sameBinding(value.binding, binding) || !value.sourceCurrent())
            return;
        return value.libraryReads.resolve(reads);
    }
    return { capture, renderHtml, releasePhase, waitSourceEvents, closeBinding, mutateBinding, mutateMessageBody, mutateNamespace, replaceNumerical, readWorldbook, executeCommands, generation, mvuTrial, releaseBinding, confirmOperation, resolveLibraryReads,
        invalidateSession(sid) {
            for (const receiver of [...lifecycleBindings.values()])
                if (receiver.binding.sessionId === sid)
                    closeBinding(receiver.binding);
            for (const value of bindings.values())
                if (value.binding.sessionId === sid)
                    releaseBinding(value.binding);
            for (const value of phases.values())
                if (value.binding.sessionId === sid)
                    void releasePhase(value.binding);
        },
        dispose() {
            disposed = true;
            for (const receiver of lifecycleBindings.values())
                receiver.subscription.dispose();
            lifecycleBindings.clear();
            for (const value of [...bindings.values()])
                releaseBinding(value.binding);
            for (const value of [...phases.values()])
                void releasePhase(value.binding);
        } };
}
