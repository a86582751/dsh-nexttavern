// Generated from runtime/alpha3/src/core/roleplay-author-browser.ts; edit the TypeScript source.
/** Core owns attachment lifetime; the existing Native player owns every write.
 * Retained compiled DATA never reconstructs an attachment after Core disposal. */
import { randomUUID } from 'node:crypto';
import { jsonResponse } from './roleplay-state.js';
import { AUTHOR_BROWSER_SNAPSHOT_HEADER, mapBrowserSnapshot, encodeCharacterLibrary, encodePresetDelivery, encodeSnapshotRefs } from './roleplay-author-browser-types.js';
import ts from 'dsh-nexttavern-typescript-runtime';
import { sdkWorldbookSnapshot, sdkWorldbookRead } from './roleplay-author-worldbook-data.js';
import { sameAuthorWorldbookRefV1 } from './roleplay-author-worldbook-journal.js';
import { AUTHOR_BROWSER_READER_WAIT_MS, createRoleplayAuthorBrowserGeneration, waitForAuthorBrowserReader } from './roleplay-author-browser-generation.js';
import { authorMessageBodyRequestValid } from './roleplay-author-message-edit-types.js';
import { createAuthorNativeMessageVariables } from './author-native-message-variables.js';
import { authorOrdinarySourceNamespaceV1, authorSharedScopeRootsV1 } from './roleplay-author-scope-owner.js';
import { CommunityAuthorPresetRefusalV1 } from './community-preset-types.js';
import { createAuthorNativeLibraryReadsV1 } from './author-native-library-reads.js';
import { recordSha256 } from './roleplay-data.js';
const sceneTopOffsets = new WeakMap();
function encodeAttachScriptVariables(attachment, offered) {
    const { snapshot, program, binding } = attachment;
    const realmScripts = snapshot.context?.realmScripts;
    if (!realmScripts)
        return attachment;
    const scripts = Object.entries(realmScripts);
    // Keep empty maps inline. Their offer alone costs more than the payload
    // and would displace a card that has actual script data.
    if (!scripts.some(([, script]) => script.variables && Object.keys(script.variables).length))
        return attachment;
    const sources = scripts.flatMap(([realm, script]) => script.variables === undefined ? [] : [{
            realm, sourceSnapshotSha256: script.sourceSnapshotSha256, descriptorSha256: script.descriptorSha256,
            root: script.ordinary.root, scopeRef: script.ordinary.scopeRef
        }]);
    // The program seals the Source material. The ordinary root and scope ref
    // seal its effective overlay, including forks and deletions.
    const identity = recordSha256({ sessionId: binding.sessionId, programSha256: program.programSha256, sources });
    const scriptVariablesV1 = identity === offered ? { identity, retained: true } : { identity };
    if (!scriptVariablesV1.retained)
        return { ...attachment, scriptVariablesV1 };
    return { ...attachment, scriptVariablesV1, snapshot: { ...snapshot, context: { ...snapshot.context,
                realmScripts: Object.fromEntries(scripts.map(([realm, { variables: _variables, ...metadata }]) => [realm, metadata])) } } };
}
function encodeBrowserReply(reply, input, offer) {
    // Keep the original packet until HTTP projection. A concurrent publication
    // can change the attachment owner while the response is in flight.
    const library = reply.kind === 'attached' ? reply.attachment.characterLibrary : reply.characterLibrary;
    if (reply.kind === 'attached' && input.action === 'attach' && library) {
        const { characterLibrary, ...attachment } = reply.attachment;
        const refs = input.binding ? offer : { characterEpoch: input.characterEpoch,
            characterEntriesEpoch: input.characterEntriesEpoch, characterRuleRefsV1: offer?.characterRuleRefsV1 };
        if (refs)
            reply = { ...reply, attachment: { ...attachment, ...encodeCharacterLibrary(characterLibrary, refs) } };
    }
    else if (reply.characterLibrary && offer?.characterRuleRefsV1) {
        // A write or generation poll can also publish a new library.
        const { characterLibrary, ...rest } = reply;
        reply = { ...rest, ...encodeCharacterLibrary(characterLibrary, offer) };
    }
    if (!offer)
        return reply;
    // The attachment owner already checked lifetime, Source and current facts.
    // A matching chat revision alone cannot stand for a button or model change.
    if (reply.kind === 'attached' && input.action === 'attach' && input.binding && offer.mountedV1) {
        const { snapshot, program: _program, ...current } = reply.attachment;
        if (sameBinding(current.binding, input.binding) && snapshot.readRevision === offer.mountedV1.readRevision
            && snapshot.presentationRevision === offer.mountedV1.presentationRevision)
            return { ...reply, attachment: { ...encodePresetDelivery(current, offer), retainedMountV1: true } };
    }
    if (reply.kind === 'worldbook-read' && offer.worldbookCatalog)
        return { ...reply, book: sdkWorldbookRead(reply.book) };
    const projected = mapBrowserSnapshot(reply, original => {
        const retained = original.worldbook && original.worldbook.dataSha256 === offer.worldbookDataSha256;
        let data = original;
        if (retained)
            data = { ...original, worldbook: undefined, retainedWorldbook: true };
        else if (offer.worldbookCatalog)
            data = sdkWorldbookSnapshot(original);
        return encodeSnapshotRefs(data, offer.characterAvatarSha256, library) ?? data;
    });
    if (projected.kind === 'attached') {
        const offered = offer.scriptVariablesV1;
        const attachment = input.action === 'attach' && !input.binding && (offered === null || typeof offered === 'string')
            ? encodeAttachScriptVariables(projected.attachment, offered) : projected.attachment;
        return { ...projected, attachment: encodePresetDelivery(attachment, offer) };
    }
    if (projected.kind === 'preset-managed' && offer.presetRefsV1) {
        const { catalog, ...ack } = projected;
        return encodePresetDelivery({ ...ack, presetLibrary: catalog }, offer);
    }
    return projected;
}
/** Legacy Helper modules use the Tavern window as their top-level DOM. Only
 * the isolated same-origin author scene can supply that window. Keep Original
 * bytes and module scope intact, and project the static member reads for mount. */
function authorSceneTopOffsetsV1(program) {
    const cached = sceneTopOffsets.get(program);
    if (cached)
        return cached;
    const offsets = {};
    const helperRealms = new Set(program.realms.filter(realm => realm.groupId === 'author-helper').map(realm => realm.realmId));
    for (const script of program.scripts) {
        if (!script.enabled || !helperRealms.has(script.realmId) || !script.javascript.includes('top'))
            continue;
        const source = script.javascript, name = 'tavern-helper.mjs';
        const file = ts.createSourceFile(name, source, ts.ScriptTarget.ESNext, true, ts.ScriptKind.JS);
        const candidates = [];
        const isWindowName = (value) => value === 'window' || value === 'self' || value === 'globalThis';
        const windowReceiver = (node) => {
            if (ts.isParenthesizedExpression(node))
                return windowReceiver(node.expression);
            if (ts.isPropertyAccessExpression(node) && isWindowName(node.name.text))
                return windowReceiver(node.expression);
            if (ts.isIdentifier(node) && isWindowName(node.text))
                return node;
        };
        const visit = (node) => {
            if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
                const property = ts.isPropertyAccessExpression(node) ? node.name :
                    ts.isStringLiteralLike(node.argumentExpression) ? node.argumentExpression : undefined;
                if (property?.text === 'top') {
                    const receiver = windowReceiver(node.expression);
                    const start = property.getStart(file) + (ts.isIdentifier(property) ? 0 : 1);
                    if (receiver && source.slice(start, start + 3) === 'top')
                        candidates.push({ receiver, start });
                }
            }
            ts.forEachChild(node, visit);
        };
        visit(file);
        if (!candidates.length)
            continue;
        const options = { allowJs: true, noLib: true, noResolve: true, target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext };
        const host = { getSourceFile: path => path === name ? file : undefined,
            getDefaultLibFileName: () => '', writeFile: () => { }, getCurrentDirectory: () => '', getDirectories: () => [],
            fileExists: path => path === name, readFile: path => path === name ? source : undefined, getCanonicalFileName: path => path,
            useCaseSensitiveFileNames: () => true, getNewLine: () => '\n' };
        const checker = ts.createProgram([name], options, host).getTypeChecker();
        const positions = candidates.filter(({ receiver }) => !checker.getSymbolAtLocation(receiver)?.declarations?.length)
            .map(({ start }) => start);
        if (positions.length)
            offsets[script.originalOrdinal] = positions.sort((a, b) => a - b);
    }
    sceneTopOffsets.set(program, offsets);
    return offsets;
}
const sameBinding = (left, right) => left.browserSessionId === right.browserSessionId && left.generation === right.generation
    && left.sessionId === right.sessionId && left.programSha256 === right.programSha256;
const codeOf = (error) => error instanceof Error && /^[A-Z][A-Z0-9_]{0,95}$/.test(error.message)
    ? error.message : 'BROWSER_ATTACHMENT_UNAVAILABLE';
export function createRoleplayAuthorBrowser(deps) {
    const attachments = new Map();
    const actionQueues = new Map();
    const waitingGenerations = new Set();
    const waitingSourceReaders = new Set();
    const waitingHookReaders = new Set();
    const hookReaders = new Set();
    let disposed = false;
    const fail = (code) => { throw Error(code); };
    const revoke = (value) => {
        deps.releaseMvuTrials?.(value);
        attachments.delete(value.binding.browserSessionId);
        const { sessionId } = value.binding, { programSha256 } = value.program;
        if ((waitingGenerations.size || waitingSourceReaders.size) && !generationReader(sessionId, programSha256)) {
            for (const group of [waitingGenerations, waitingSourceReaders])
                for (const waiting of group)
                    if (waiting.sessionId === sessionId && waiting.programSha256 === programSha256)
                        waiting.stop('BROWSER_ATTACHMENT_REVOKED');
        }
        if (deps.cleanupPrompts) {
            deps.cleanupPrompts?.({ schemaVersion: 1, encoding: 'native-author-injection-cleanup-v1',
                sessionId: value.binding.sessionId, programSha256: value.program.programSha256, kind: 'resource-closed',
                resource: { browserSessionId: value.binding.browserSessionId, generation: value.binding.generation } });
        }
        hookReaders.delete(value);
        value.generationQueue?.dispose();
        deps.releaseOwner?.(value.current);
        if (value.sourceLifetime)
            deps.releaseOwner?.(value.sourceLifetime);
    };
    function retained(binding, sourceOnly = false) {
        const value = attachments.get(binding.browserSessionId);
        if (!value || !sameBinding(value.binding, binding))
            return fail('BROWSER_ATTACHMENT_REVOKED');
        if (!originalSourceLifetime(value)()) {
            revoke(value);
            return fail('BROWSER_ATTACHMENT_REVOKED');
        }
        if (!sourceOnly && !value.current())
            return fail('READER_READ_BASIS_CHANGED');
        return value;
    }
    function nativeRealm(value, realmId) {
        const realm = value.realms.get(realmId);
        if (!realm)
            return fail('AUTHOR_NATIVE_REALM_REVOKED');
        return realm;
    }
    function project(value, facts) {
        if (!originalSourceLifetime(value)() || !facts.current() || facts.program.programSha256 !== value.program.programSha256) {
            return fail('BROWSER_ATTACHMENT_REVOKED');
        }
        // A later ordinary write must derive its ACK from this delivered cut.
        // Keep the original Source lifetime separately; adopting current DATA
        // cannot give that retained realm a replacement Source permission.
        value.facts = facts;
        value.resources = facts.resources;
        const data = facts.data, numerical = data.numerical;
        // These are the owning producers' existing identities. Polling an unchanged
        // cut must not manufacture a new write revision and stale an in-flight read.
        const identity = JSON.stringify([data.scopeFrame.frameSha256, data.ordinaryChat.root, data.ordinaryPublicationSeq,
            authorSharedScopeRootsV1(data.sharedScopes),
            data.worldbook?.dataSha256, data.personas?.dataSha256, data.readonlyPreset?.fingerprint, data.templateEjs,
            data.messages[0]?.variants?.setSha256, numerical.kind, numerical.canEdit,
            'editBlockCode' in numerical ? numerical.editBlockCode : 'code' in numerical ? numerical.code : undefined]);
        // Ordinary chat successors reuse captured Source metadata. For this same
        // Source, keep a newer button/info publication already acknowledged here.
        const previous = value.lastSnapshot, priorButtons = previous?.scriptButtons;
        const buttons = priorButtons && data.scriptButtons?.sourceSha256 === priorButtons.sourceSha256
            && data.scriptButtons.revision <= priorButtons.revision ? priorButtons : data.scriptButtons;
        if (previous && value.snapshotIdentity === identity
            && previous.avatarPaths?.user === data.avatarPaths?.user
            && previous.avatarPaths?.character === data.avatarPaths?.character) {
            const mvuMetadata = (context) => JSON.stringify([context?.extensionSettings, context?.nextTavernMvuAnalysis]);
            const regexes = data.tavernRegexes, priorRegexes = previous.tavernRegexes, character = regexes?.character, priorCharacter = priorRegexes?.character, regexesUnchanged = regexes?.global === priorRegexes?.global && character?.rules === priorCharacter?.rules
                && character?.metadata?.registration.sha256 === priorCharacter?.metadata?.registration.sha256;
            if (buttons === priorButtons && regexesUnchanged && previous.formatter === data.formatter
                && mvuMetadata(previous.context) === mvuMetadata(data.context))
                return previous;
            // Source metadata and model settings can change while these realms keep
            // the same captured numerical and ordinary write basis.
            const context = { ...previous.context };
            for (const key of ['extensionSettings', 'nextTavernMvuAnalysis']) {
                const metadata = data.context?.[key];
                if (metadata === undefined)
                    delete context[key];
                else
                    context[key] = metadata;
            }
            return value.lastSnapshot = { ...previous, context, scriptButtons: buttons, formatter: data.formatter, tavernRegexes: regexes,
                presentationRevision: (previous.presentationRevision ?? 0) + 1 };
        }
        const snapshot = { ...data, generation: value.binding.generation, readRevision: ++value.readRevision };
        if (buttons !== data.scriptButtons)
            snapshot.scriptButtons = buttons;
        value.snapshotIdentity = identity;
        value.lastSnapshot = snapshot;
        return snapshot;
    }
    async function snapshot(value) {
        const facts = await deps.captureFacts(value.binding.sessionId, value.openingIndex);
        if (!facts)
            return fail('BROWSER_PROGRAM_UNAVAILABLE');
        return project(value, facts);
    }
    async function adoptCommittedFacts(value, sourceCurrent, kind = 'unchanged-source', personaSha256 = value.facts.data.personas?.dataSha256) {
        const sourceDataMutation = kind === 'source-data';
        if (!value.ownerCurrent() || !sourceDataMutation && !sourceCurrent())
            return undefined;
        const facts = kind === 'ordinary' && value.facts.captureOrdinarySuccessor
            ? await value.facts.captureOrdinarySuccessor() : await deps.captureFacts(value.binding.sessionId, value.openingIndex);
        if (disposed || attachments.get(value.binding.browserSessionId) !== value || !value.ownerCurrent()
            || !sourceDataMutation && !sourceCurrent() || !facts || !facts.current()
            || facts.program.programSha256 !== value.program.programSha256)
            return undefined;
        // Only the persona writer owns an account change. A book or preset ACK
        // still belongs to its writer, but cannot adopt a concurrent host edit.
        if (sourceDataMutation && facts.data.personas?.dataSha256 !== personaSha256) {
            revoke(value);
            return undefined;
        }
        // Successful writers and real MVU callback delivery use this path. The
        // callback's ordinary successor refreshes its read cut while preserving
        // the captured numerical cut. Other reads still pass retained().
        // Book/persona writers deliberately change their own DATA cut. Their actual
        // committed receipt may adopt fresh DATA for the exact same program/realm;
        // it cannot survive Stop, import, helper bytes or layout changes. Other
        // callers still require the original Source lifetime.
        value.facts = facts;
        value.resources = facts.resources;
        if (sourceDataMutation && value.sourceLifetime) {
            // Existing model requests keep their original content currency. Future
            // calls capture the newly accepted DATA instead of reusing that old cut.
            deps.releaseOwner?.(value.sourceLifetime);
            value.sourceLifetime = undefined;
        }
        return project(value, facts);
    }
    function originalSourceLifetime(value) {
        if (value.sourceLifetime)
            return value.sourceLifetime;
        const facts = value.facts;
        return value.sourceLifetime = () => !disposed && attachments.get(value.binding.browserSessionId) === value
            && value.ownerCurrent() && facts.sourceCurrent();
    }
    function runAction(binding, work, serialize = true) {
        const invoke = async () => {
            if (disposed)
                return { ok: false, code: 'BROWSER_ATTACHMENT_REVOKED' };
            const key = binding?.browserSessionId, before = key ? attachments.get(key)?.facts.characterLibrary : undefined, reply = await work(), after = key ? attachments.get(key)?.facts.characterLibrary : undefined;
            // Attach already delivered and acknowledged its current packet.
            if (reply.ok && reply.kind !== 'attached' && after && after !== before) {
                attachments.get(key).libraryReads.deliverCharacter(after);
                return { ...reply, characterLibrary: after };
            }
            return reply;
        };
        if (!binding)
            return invoke();
        const key = binding.browserSessionId, previous = actionQueues.get(key) ?? Promise.resolve(), result = previous.then(invoke);
        // A matched branch chooses its actual queue policy. Long calls wait for
        // prior admission, then release the lane for their own RPC/completion.
        if (!serialize)
            return result;
        const settled = result.then(() => { }, () => { });
        actionQueues.set(key, settled);
        void settled.then(() => { if (actionQueues.get(key) === settled)
            actionQueues.delete(key); });
        return result;
    }
    function withSession(sid, work, binding, serialize = true) {
        return runAction(binding, async () => {
            const session = await deps.resolveSession(sid);
            if (!session)
                return { ok: false, code: 'MVU_PLAYER_SESSION_INACTIVE' };
            return work(session);
        }, serialize);
    }
    function withAttachment(binding, work, policy = {}) {
        return withSession(binding.sessionId, async (session) => work(session, retained(binding, policy.sourceOnly)), binding, policy.serialize);
    }
    async function handle(input, signal = new AbortController().signal) {
        if (input.action === 'dispose')
            return runAction(undefined, async () => {
                const old = attachments.get(input.binding.browserSessionId);
                if (old && sameBinding(old.binding, input.binding))
                    revoke(old);
                return { ok: true, kind: 'disposed' };
            });
        if (input.action === 'retry-character-library')
            return withSession(input.sessionId, async (session) => {
                const owner = deps.captureOwner(session.id);
                if (!owner || !deps.retryCharacterLibrary)
                    return { ok: false, code: 'AUTHOR_CHARACTER_LIBRARY_UNAVAILABLE' };
                return { ok: true, kind: 'character-library-mutated', value: await deps.retryCharacterLibrary(session.id, input.operation, owner, signal) };
            });
        if (input.action === 'confirm-message-body')
            return withSession(input.sessionId, async (session) => {
                if (!deps.confirmMessageBody)
                    return { ok: false, code: 'AUTHOR_MESSAGE_EDIT_OWNER_UNAVAILABLE' };
                return { ok: true, kind: 'message-body-confirmed', result: await deps.confirmMessageBody(session.id, input.operationId) };
            });
        if (input.action === 'confirm-author-namespace')
            return withSession(input.sessionId, async (session) => {
                if (!deps.confirmAuthorNamespace)
                    return { ok: false, code: 'AUTHOR_CHAT_RECOVERY_UNAVAILABLE' };
                if (authorOrdinarySourceNamespaceV1(input.operation).sessionId !== session.id)
                    return { ok: false, code: 'AUTHOR_CHAT_BINDING_CHANGED' };
                return { ok: true, kind: 'author-namespace-confirmed',
                    receipt: await deps.confirmAuthorNamespace(session.id, input.operation) };
            });
        if (input.action === 'retry-worldbook')
            return withSession(input.sessionId, async (session) => {
                const owner = deps.captureOwner(session.id);
                if (!owner || !deps.retryWorldbook)
                    return { ok: false, code: 'AUTHOR_WORLDBOOK_UNAVAILABLE' };
                // This is the parent operator's explicit recovery. Its durable receipt
                // grants no readiness or continuation to the stopped author realm.
                return { ok: true, kind: 'worldbook-retried', result: await deps.retryWorldbook(session.id, input.operationId, owner, signal, input.locator) };
            });
        if (input.action === 'retry-persona')
            return withSession(input.sessionId, async (session) => {
                const owner = deps.captureOwner(session.id);
                if (!owner || !deps.retryPersona)
                    return { ok: false, code: 'NATIVE_PERSONA_UNAVAILABLE' };
                // Account receipts survive a stopped Worker. Manual lookup does not
                // apply a missing operation or restore the original author callback.
                return { ok: true, kind: 'persona-retried', result: deps.retryPersona(session.id, input.operationId, owner, signal) };
            });
        if (input.action === 'confirm')
            return withSession(input.operation.sessionId, async (session) => {
                // A page reload only asks the existing player for durable facts. Absence
                // of an operation cannot enter submit's new-operation reservation path.
                return { ok: true, kind: 'confirmed', result: await deps.confirm(input.operation) };
            });
        if (input.action === 'retry')
            return withSession(input.operation.sessionId, async (session) => {
                // This is the parent's explicit manual recovery command, using the same
                // Native player as the ordinary numerical editor. A lost child realm is
                // not an authority source; the actual Session/Agent and writer own it.
                const owner = deps.captureOwner(session.id);
                if (!owner)
                    return { ok: false, code: 'MVU_PLAYER_SESSION_INACTIVE' };
                return { ok: true, kind: 'saved', result: await deps.submit(input.operation, owner) };
            });
        if (input.action === 'attach')
            return withSession(input.sessionId, async (session) => {
                // Initial Reader admission can precede the full state projection.
                if (!input.binding)
                    await deps.awaitImportBarrier?.(session.id);
                const owner = deps.captureSourceOwner ? deps.captureSourceOwner(session.id) : deps.captureOwner(session.id);
                if (!owner)
                    return { ok: true, kind: 'inactive', code: 'BROWSER_SESSION_INACTIVE' };
                const facts = await deps.captureFacts(session.id, input.openingIndex, signal);
                if (!facts)
                    return { ok: true, kind: 'inactive', code: 'BROWSER_PROGRAM_UNAVAILABLE' };
                if (!owner() || !facts.current())
                    return fail('BROWSER_ATTACHMENT_REVOKED');
                let value = input.binding ? attachments.get(input.binding.browserSessionId) : undefined, created = false;
                // Ordinary publications expire delivered DATA while registered callbacks
                // retain their Source lifetime through this refresh.
                if (value && (value.binding.sessionId !== session.id || !sameBinding(value.binding, input.binding) || !originalSourceLifetime(value)()
                    || value.program.programSha256 !== facts.program.programSha256)) {
                    revoke(value);
                    value = undefined;
                }
                if (!value) {
                    created = true;
                    const binding = { browserSessionId: randomUUID(), generation: randomUUID(), sessionId: session.id,
                        programSha256: facts.program.programSha256 };
                    const parentOrigins = await deps.acquireParentOrigins([...new Set(facts.program.realms.map(realm => realm.groupId))]);
                    value = { binding, program: facts.program, openingIndex: input.openingIndex, parentOrigins,
                        realms: new Map(facts.program.realms.map(realm => [realm.realmId, realm])),
                        libraryReads: createAuthorNativeLibraryReadsV1(facts.program.realms.map(realm => realm.realmId)),
                        readRevision: 0, facts, ownerCurrent: owner,
                        resources: facts.resources,
                        current: () => !disposed && value !== undefined && attachments.get(binding.browserSessionId) === value
                            && value.ownerCurrent() && value.facts.current() };
                    attachments.set(binding.browserSessionId, value);
                    const attached = value;
                    // A committed worldbook or persona successor may replace the DATA cut.
                    // The queue keeps the same attachment and reads its admitted lifetime.
                    attached.generationQueue = createRoleplayAuthorBrowserGeneration({
                        binding, program: facts.program, current: attached.current,
                        resolveLibraryReads: attached.libraryReads.resolve,
                        lifecycle: deps.lifecycle?.subscribe(session.id), sourceCurrent: () => originalSourceLifetime(attached)()
                    });
                }
                const catalog = deps.capturePresetLibrary?.(session.id), presetLibrary = catalog && (created || input.presetRevision !== catalog.revision) ? catalog : undefined;
                if (catalog)
                    value.libraryReads.deliverPreset(catalog);
                const characterLibrary = facts.characterLibrary;
                if (characterLibrary)
                    value.libraryReads.deliverCharacter(characterLibrary);
                const authorScene = await deps.captureAuthorScene?.(session.id);
                if (!originalSourceLifetime(value)() || !facts.current())
                    return fail('BROWSER_ATTACHMENT_REVOKED');
                const attachedSnapshot = project(value, facts);
                const sceneTopOffsets = authorScene ? authorSceneTopOffsetsV1(value.program) : undefined;
                value.openingIndex = input.openingIndex;
                return { ok: true, kind: 'attached', attachment: { schemaVersion: 1, encoding: 'author-native-helper-attachment-v1',
                        binding: value.binding, program: value.program, parentOrigins: value.parentOrigins, snapshot: attachedSnapshot,
                        ...authorScene ? { authorScene } : {},
                        ...sceneTopOffsets && Object.keys(sceneTopOffsets).length ? { sceneTopOffsets } : {},
                        ...characterLibrary && (created || input.characterEpoch !== characterLibrary.epoch) ? { characterLibrary } : {},
                        ...presetLibrary ? { presetLibrary } : {} } };
            }, input.binding);
        if (input.action === 'mvu-trial') {
            if (input.request.action === 'close')
                return runAction(input.binding, async () => {
                    const value = attachments.get(input.binding.browserSessionId);
                    const result = value && sameBinding(value.binding, input.binding) && deps.mvuTrial && value.lastSnapshot
                        ? await deps.mvuTrial(value, value.binding.sessionId, value.lastSnapshot, input.request, () => false, signal)
                        : { kind: 'closed' };
                    return { ok: true, kind: 'mvu-trial', result };
                });
            return withAttachment(input.binding, async (session, value) => {
                nativeRealm(value, input.realmId);
                if (!deps.mvuTrial || !value.lastSnapshot)
                    return { ok: false, code: 'AUTHOR_NATIVE_MVU_TRIAL_UNAVAILABLE' };
                return { ok: true, kind: 'mvu-trial', result: await deps.mvuTrial(value, session.id, value.lastSnapshot, input.request, originalSourceLifetime(value), signal) };
            }, { sourceOnly: true });
        }
        if (input.action === 'ack-library-reads')
            return withAttachment(input.binding, async (session, value) => {
                value.libraryReads.resolve(input.captures.flatMap(capture => capture.libraryReads.map(read => ({ realmId: capture.realmId, read }))));
                value.libraryReads.releaseDeliveredHistory({
                    presetRevisions: input.captures.flatMap(capture => capture.presetRevision === undefined ? [] : [capture.presetRevision]),
                    characterEpochs: input.captures.flatMap(capture => capture.characterEpoch === undefined ? [] : [capture.characterEpoch])
                });
                return { ok: true, kind: 'library-reads-acknowledged' };
            });
        if (input.action === 'character-regex-replace' || input.action === 'named-character-worldbook-bind')
            return withAttachment(input.binding, async (session, value) => {
                if (!deps.mutateCharacterLibrary)
                    return { ok: false, code: 'AUTHOR_CHARACTER_LIBRARY_UNAVAILABLE' };
                const request = input.request, packet = value.facts.characterLibrary, entry = packet?.entries.find(candidate => candidate.registration.locator.ownerSessionId === request.ownerSessionId), current = input.action === 'character-regex-replace' && request.epoch === undefined
                    ? value.facts.data.tavernRegexes?.character?.metadata : undefined, registration = current?.registration ?? entry?.registration;
                nativeRealm(value, request.realmId);
                if (!registration || request.target.sha256 !== registration.sha256
                    || request.ownerSessionId !== registration.locator.ownerSessionId
                    || !current && request.epoch !== packet?.epoch)
                    return fail('AUTHOR_CHARACTER_LIBRARY_READ_CHANGED');
                if (input.action === 'character-regex-replace') {
                    const metadata = current ?? entry.regex, regexRequest = input.request;
                    if (current && regexRequest.expectedSourceSha256 !== current.sourceSha256
                        || regexRequest.expectedRevision !== metadata.revision
                        || regexRequest.identitySha256 !== metadata.identitySha256)
                        return fail('AUTHOR_CHARACTER_LIBRARY_READ_CHANGED');
                }
                else if (!sameAuthorWorldbookRefV1(input.request.expectedHead, entry.binding.head))
                    return fail('AUTHOR_CHARACTER_LIBRARY_READ_CHANGED');
                const sourceCurrent = originalSourceLifetime(value), operation = input.action === 'character-regex-replace'
                    ? { kind: input.action, request: { ...input.request, target: registration } }
                    : { kind: input.action, request: { ...input.request, target: registration } }, result = await deps.mutateCharacterLibrary(session.id, operation, sourceCurrent, signal);
                let snapshot;
                if (result.kind === 'committed' || result.kind === 'edited-data')
                    try {
                        snapshot = await adoptCommittedFacts(value, sourceCurrent, 'source-data');
                    }
                    catch { }
                return { ok: true, kind: 'character-library-mutated', value: result, ...snapshot ? { snapshot } : {} };
            });
        if (input.action === 'manage-preset')
            return withAttachment(input.binding, async (session, value) => {
                if (!deps.mutatePreset || !deps.capturePresetLibrary)
                    return { ok: false, code: 'AUTHOR_NATIVE_PRESET_UNAVAILABLE' };
                const realm = nativeRealm(value, input.realmId), sourceCurrent = originalSourceLifetime(value);
                let result;
                try {
                    result = await deps.mutatePreset(session.id, value.program, realm, input.operation, sourceCurrent, signal, value.generationQueue?.sourceDataFor(realm.realmId));
                }
                catch (error) {
                    if (error instanceof CommunityAuthorPresetRefusalV1)
                        return { ok: true, kind: 'preset-refused',
                            operationId: error.operationId, code: error.code };
                    throw error;
                }
                let snapshot;
                try {
                    snapshot = await adoptCommittedFacts(value, sourceCurrent, 'source-data');
                }
                catch { }
                const catalog = deps.capturePresetLibrary(session.id);
                value.libraryReads.deliverPreset(catalog);
                return { ok: true, kind: 'preset-managed', result, catalog, ...snapshot ? { snapshot } : {} };
            });
        if (input.action === 'mutate-message-body' || input.action === 'retry-message-body')
            return withAttachment(input.binding, async (session, value) => {
                if (!deps.editMessageBody)
                    return { ok: false, code: 'AUTHOR_MESSAGE_EDIT_OWNER_UNAVAILABLE' };
                const realm = nativeRealm(value, input.realmId), request = input.request;
                if (!authorMessageBodyRequestValid(request))
                    return { ok: false, code: 'AUTHOR_MESSAGE_EDIT_REQUEST_INVALID' };
                let selectedSnapshot;
                if (input.action === 'mutate-message-body') {
                    const snapshot = input.read.kind === 'generation' ? value.generationQueue?.snapshotFor(input.read.invocationId)
                        : value.lastSnapshot?.readRevision === input.read.readRevision ? value.lastSnapshot : undefined, expected = request.expected, row = snapshot?.messages.find(message => message.nativeSeq === expected.seq
                        && message.messageId === expected.messageId);
                    if (!snapshot || snapshot.readRevision !== request.readRevision || !row || row.nativeSeq === null
                        || expected.sessionId !== session.id || row.role !== expected.role
                        || row.messageVersionSha256 !== expected.messageVersionSha256)
                        return { ok: false, code: 'READER_READ_BASIS_CHANGED' };
                    selectedSnapshot = snapshot;
                    if ((row.variants || row.ordinary?.selectedTarget.identity.variant.kind === 'opening-variant')
                        && (!request.patch || request.text !== row.message))
                        return { ok: false, code: 'AUTHOR_MESSAGE_EDIT_OPENING_VARIANTS_REQUIRED' };
                }
                else {
                    if (input.sourceProgramSha256 !== value.program.programSha256)
                        return { ok: false, code: 'AUTHOR_MESSAGE_EDIT_SOURCE_CHANGED' };
                    const row = value.lastSnapshot?.messages.find(message => message.nativeSeq === request.expected.seq
                        && message.messageId === request.expected.messageId);
                    selectedSnapshot = value.lastSnapshot;
                    if ((row?.variants || row?.ordinary?.selectedTarget.identity.variant.kind === 'opening-variant')
                        && (!request.patch || request.text !== row.message))
                        return { ok: false, code: 'AUTHOR_MESSAGE_EDIT_OPENING_VARIANTS_REQUIRED' };
                }
                const row = selectedSnapshot?.messages.find(message => message.nativeSeq === request.expected.seq
                    && message.messageId === request.expected.messageId), ordinary = request.patch && selectedSnapshot && row ? createAuthorNativeMessageVariables(selectedSnapshot).forMessage(row).capture : undefined, sourceCurrent = originalSourceLifetime(value), source = value.program.source, result = await deps.editMessageBody(session.id, { schemaVersion: 1, operationId: request.operationId,
                    expected: request.expected, text: request.text, ...request.patch ? { patch: request.patch } : {},
                    ...ordinary ? { ordinaryExpected: { root: ordinary.root, scopeRef: ordinary.scopeRef } } : {},
                    origin: { sourceRecordSessionId: source.sourceRecordSessionId,
                        importId: source.importId, rawSha256: source.sourceSha256, realmId: realm.realmId, groupId: realm.groupId } }, sourceCurrent, signal);
                if (result.kind !== 'committed' && result.kind !== 'unchanged')
                    return { ok: true, kind: 'message-body-mutated', result };
                if (result.kind === 'unchanged')
                    return { ok: true, kind: 'message-body-mutated', result,
                        ...value.current() && value.lastSnapshot ? { snapshot: value.lastSnapshot } : {} };
                try {
                    const snapshot = await adoptCommittedFacts(value, sourceCurrent);
                    return { ok: true, kind: 'message-body-mutated', result, ...snapshot ? { snapshot } : {} };
                }
                catch {
                    return { ok: true, kind: 'message-body-mutated', result };
                }
            });
        if (input.action === 'execute-commands')
            return withAttachment(input.binding, async (session, value) => {
                const realm = nativeRealm(value, input.realmId);
                if (!deps.commands)
                    return { ok: false, code: 'AUTHOR_NATIVE_COMMANDS_UNAVAILABLE' };
                let sourceCurrent = originalSourceLifetime(value);
                let publishedSnapshot;
                const capturePublication = value.generationQueue?.sourceDataFor(realm.realmId);
                const create = input.request.step?.kind === 'create-user-message' ? input.request.step : undefined;
                const source = value.lastSnapshot?.scopeFrame.source;
                const result = await deps.commands(session.id, `helper:${value.program.programSha256}:${realm.realmId}`, input.request, () => sourceCurrent(), signal, {
                    writeCurrent: () => !signal.aborted && value.ownerCurrent(),
                    ...(create && source ? { createUserMessage: { source: { sourceRecordSessionId: source.sourceRecordSessionId,
                                importId: source.importId, rawSha256: source.rawSha256 }, current: () => value.current()
                                && value.lastSnapshot?.readRevision === create.readRevision
                                && (!Object.hasOwn(create.data, 'stat_data') || value.lastSnapshot.numerical.kind === 'schema-ready') } } : {}),
                    async published() {
                        publishedSnapshot = await adoptCommittedFacts(value, sourceCurrent, 'source-data');
                        if (!publishedSnapshot)
                            fail('BROWSER_ATTACHMENT_REVOKED');
                        sourceCurrent = originalSourceLifetime(value);
                    },
                    ...(capturePublication ? { capturePublication } : {}),
                });
                // Publication may invalidate old DATA. Its real receipt remains valid;
                // only the original live Source can adopt a successor for this realm.
                try {
                    const refreshed = result.refreshRequired || create && result.kind === 'refused' && result.code === 'READER_READ_BASIS_CHANGED'
                        ? await adoptCommittedFacts(value, sourceCurrent) : publishedSnapshot;
                    return { ok: true, kind: 'commands-executed', result, ...refreshed ? { snapshot: refreshed } : {} };
                }
                catch {
                    return { ok: true, kind: 'commands-executed', result };
                }
            }, { sourceOnly: input.request.step?.kind === 'create-user-message', serialize: false });
        if (input.action === 'mutate-opening-variants')
            return withAttachment(input.binding, async (session, value) => {
                nativeRealm(value, input.realmId);
                const snapshot = input.read.kind === 'generation' ? value.generationQueue?.snapshotFor(input.read.invocationId)
                    : value.lastSnapshot?.readRevision === input.read.readRevision ? value.lastSnapshot : undefined, first = snapshot?.messages[0];
                if (!snapshot || snapshot.readRevision !== input.request.readRevision || first?.nativeSeq === null || !first)
                    return { ok: true, kind: 'opening-variants-mutated', result: { kind: 'refused', operationId: input.request.operationId,
                            code: 'READER_READ_BASIS_CHANGED' } };
                const sourceCurrent = originalSourceLifetime(value), capture = {
                    binding: value.binding, snapshot, openingMessage: { seq: first.nativeSeq, messageId: first.messageId,
                        messageVersionSha256: first.messageVersionSha256 }, current: value.current, sourceCurrent
                };
                const result = await deps.mutateOpeningVariants(capture, input.request, signal);
                if (result.kind !== 'committed')
                    return { ok: true, kind: 'opening-variants-mutated', result };
                try {
                    const refreshed = await adoptCommittedFacts(value, sourceCurrent);
                    return { ok: true, kind: 'opening-variants-mutated', result, ...refreshed ? { snapshot: refreshed } : {} };
                }
                catch {
                    return { ok: true, kind: 'opening-variants-mutated', result };
                }
            }, { sourceOnly: true });
        if (input.action === 'mutate-prompts')
            return withAttachment(input.binding, async (session, value) => {
                const realm = nativeRealm(value, input.request.realmId), resource = input.request.resource;
                if (resource.browserSessionId !== value.binding.browserSessionId || resource.generation !== value.binding.generation)
                    return { ok: false, code: 'BROWSER_ATTACHMENT_REVOKED' };
                if (!deps.mutatePrompts)
                    return { ok: false, code: 'AUTHOR_NATIVE_INJECTION_UNAVAILABLE' };
                const sourceCurrent = originalSourceLifetime(value);
                const reply = await deps.mutatePrompts({ sessionId: value.binding.sessionId, program: value.program, realm,
                    binding: value.binding, request: input.request, current: sourceCurrent, signal,
                    libraryReads: value.libraryReads.resolve((input.request.libraryReads ?? []).map(read => ({ realmId: realm.realmId, read }))) });
                let refreshed;
                try {
                    refreshed = await adoptCommittedFacts(value, sourceCurrent);
                }
                catch { }
                return { ok: true, kind: 'prompts-mutated', ...reply, ...refreshed ? { snapshot: refreshed } : {} };
            });
        if (input.action === 'filter-complete')
            return withAttachment(input.binding, async (session, value) => {
                value.generationQueue.completeFilter(input.result);
                return { ok: true, kind: 'generation-acknowledged' };
            }, { serialize: false });
        if (input.action === 'cleanup-prompts')
            return withAttachment(input.binding, async (session, value) => {
                const program = value.program, request = input.request, resource = request.resource;
                if (!deps.cleanupPrompts)
                    return { ok: false, code: 'BROWSER_PROMPT_CLEANUP_UNAVAILABLE' };
                if (resource.browserSessionId !== value.binding.browserSessionId || resource.generation !== value.binding.generation)
                    return { ok: false, code: 'BROWSER_ATTACHMENT_REVOKED' };
                // Admission, Native append, and resource retirement share this short
                // synchronous owner cut. Main waits outside it; its old capture is
                // invalidated by the existing Native feed before a late result publishes.
                const sourceCurrent = originalSourceLifetime(value);
                const removesPrompts = request.kind === 'resource-closed' || request.ids.length > 0;
                if (removesPrompts)
                    deps.cleanupPrompts({ schemaVersion: 1, encoding: 'native-author-injection-cleanup-v1',
                        sessionId: value.binding.sessionId, programSha256: program.programSha256, ...request });
                if (request.kind === 'resource-closed')
                    value.generationQueue?.retireResource(resource.pageId);
                // A Native append is already accepted even if the Source disappears
                // while fresh DATA is being captured, just like an author-key receipt.
                if (removesPrompts)
                    try {
                        await adoptCommittedFacts(value, sourceCurrent);
                    }
                    catch { }
                return { ok: true, kind: 'prompts-cleaned' };
            });
        if (input.action === 'retry-author-namespace')
            return withAttachment(input.binding, async (session, value) => {
                if (!deps.retryAuthorNamespace)
                    return { ok: false, code: 'AUTHOR_CHAT_RECOVERY_UNAVAILABLE' };
                const sourceCurrent = originalSourceLifetime(value);
                const reply = await deps.retryAuthorNamespace(session.id, value.program, nativeRealm(value, input.realmId), input.operation, sourceCurrent, signal);
                try {
                    const refreshed = await adoptCommittedFacts(value, sourceCurrent, 'ordinary');
                    return { ok: true, kind: 'author-namespace-mutated', reply, ...refreshed ? { snapshot: refreshed } : {} };
                }
                catch {
                    return { ok: true, kind: 'author-namespace-mutated', reply };
                }
            });
        if (input.action === 'mutate-author-namespace')
            return withAttachment(input.binding, async (session, value) => {
                if (!deps.mutateAuthorNamespace)
                    return { ok: false, code: 'AUTHOR_CHAT_DECLARATION_UNAVAILABLE' };
                const request = input.request, read = request.read;
                const basis = read.kind === 'generation' ? value.generationQueue?.snapshotFor(read.invocationId)
                    : value.lastSnapshot?.readRevision === read.readRevision ? value.lastSnapshot : undefined;
                // A posted revision locates the actual snapshot that was sent. A stale
                // async result never silently adopts a newer DATA basis.
                if (!basis)
                    return { ok: false, code: 'AUTHOR_CHAT_READ_BASIS_CHANGED' };
                const sourceCurrent = originalSourceLifetime(value);
                const reply = await deps.mutateAuthorNamespace(session.id, value.program, nativeRealm(value, request.realmId), request, basis, sourceCurrent, signal);
                if (reply.kind === 'no-update')
                    return { ok: true, kind: 'author-namespace-mutated', reply,
                        ...value.current() && value.lastSnapshot ? { snapshot: value.lastSnapshot } : {} };
                try {
                    const refreshed = await adoptCommittedFacts(value, sourceCurrent, 'ordinary');
                    return { ok: true, kind: 'author-namespace-mutated', reply, ...refreshed ? { snapshot: refreshed } : {} };
                }
                catch {
                    return { ok: true, kind: 'author-namespace-mutated', reply };
                }
            }, { sourceOnly: true });
        if (input.action === 'mutate-script-buttons' || input.action === 'mutate-script-info')
            return withAttachment(input.binding, async (session, value) => {
                if (!deps.mutateScriptButtons)
                    return { ok: false, code: 'AUTHOR_SCRIPT_BUTTON_WRITE_UNAVAILABLE' };
                const realm = nativeRealm(value, input.request.realmId), sourceCurrent = originalSourceLifetime(value);
                if (!sourceCurrent())
                    return fail('BROWSER_ATTACHMENT_REVOKED');
                const basis = value.lastSnapshot?.scriptButtons, request = input.request, publication = value.lastButtonPublication;
                if (request.basis && request.basis.identitySha256 !== basis?.identitySha256)
                    return fail('AUTHOR_SCRIPT_BUTTON_BASIS_CHANGED');
                const followsOwnWrite = request.previousOperationId !== undefined
                    && value.buttonPredecessors?.get(realm.realmId) === request.previousOperationId
                    && publication && basis && publication.sourceSha256 === basis.sourceSha256 && publication.revision === basis.revision
                    && request.expectedSourceSha256 === basis.sourceSha256;
                const accepted = followsOwnWrite ? { ...request, expectedRevision: basis.revision } : request;
                const result = await deps.mutateScriptButtons(session.id, value.program, realm, accepted, sourceCurrent, signal);
                const previous = value.lastSnapshot;
                const refreshed = sourceCurrent() && previous
                    ? value.lastSnapshot = { ...previous, scriptButtons: result.buttons, presentationRevision: (previous.presentationRevision ?? 0) + 1 }
                    : undefined;
                if (refreshed) {
                    (value.buttonPredecessors ??= new Map()).set(realm.realmId, request.operationId);
                    value.lastButtonPublication = { sourceSha256: result.buttons.sourceSha256, revision: result.buttons.revision };
                }
                const { schemaVersion, kind, receipt } = result;
                return { ok: true, kind: input.action === 'mutate-script-info' ? 'script-info-mutated' : 'script-buttons-mutated', result: { schemaVersion, kind, receipt },
                    ...refreshed ? { snapshot: refreshed } : {} };
            }, { sourceOnly: true });
        if (input.action === 'mutate-persona')
            return withAttachment(input.binding, async (session, value) => {
                const program = value.program;
                if (!value.facts.data.personas || !deps.mutatePersona)
                    return { ok: false, code: 'NATIVE_PERSONA_UNAVAILABLE' };
                const realm = nativeRealm(value, input.request.realmId);
                const sourceCurrent = originalSourceLifetime(value);
                // The account writer checks its own DATA revision. Message publication
                // leaves Source valid; a persona commit can itself invalidate Source.
                const result = deps.mutatePersona(session.id, program, realm, input.request, value.ownerCurrent, signal, value.generationQueue?.sourceDataFor(realm.realmId));
                if (result.kind !== 'committed')
                    return { ok: true, kind: 'persona-mutated', reply: { result } };
                try {
                    const refreshed = await adoptCommittedFacts(value, sourceCurrent, 'source-data', result.receipt.dataSha256);
                    return { ok: true, kind: 'persona-mutated', reply: { result, ...refreshed ? { snapshot: refreshed } : {} } };
                }
                catch {
                    return { ok: true, kind: 'persona-mutated', reply: { result } };
                }
            }, { sourceOnly: true });
        if (input.action === 'read-worldbook')
            return withAttachment(input.binding, async (session, value) => {
                nativeRealm(value, input.realmId);
                const snapshot = input.read.kind === 'generation' ? value.generationQueue?.snapshotFor(input.read.invocationId)
                    : value.lastSnapshot, basis = snapshot?.worldbook;
                if (!snapshot || !basis || !deps.readWorldbook || basis.dataSha256 !== input.expectedDataSha256)
                    return { ok: false, code: 'AUTHOR_WORLDBOOK_STALE_BASE' };
                // Worldbook has its own exact read basis. A new message cut, including
                // an opening reservation, does not invalidate that book or its Source.
                return { ok: true, kind: 'worldbook-read', book: await deps.readWorldbook(session.id, input.name, basis, originalSourceLifetime(value), signal, input.read.kind === 'generation' ? snapshot : value) };
            }, { sourceOnly: true });
        if (input.action === 'mutate-worldbook')
            return withAttachment(input.binding, async (session, value) => {
                const program = value.program, snapshot = input.request.read.kind === 'generation'
                    ? value.generationQueue?.snapshotFor(input.request.read.invocationId)
                    : value.lastSnapshot, basis = snapshot?.worldbook;
                if (!deps.mutateWorldbook)
                    return { ok: false, code: 'AUTHOR_WORLDBOOK_UNAVAILABLE' };
                // A story or ordinary variable update may advance the Reader revision
                // while the exact book and binding data is still the one the realm read.
                if (!snapshot || !basis || basis.dataSha256 !== input.request.expectedDataSha256)
                    return { ok: false, code: 'AUTHOR_WORLDBOOK_STALE_BASE' };
                nativeRealm(value, input.request.realmId);
                const sourceCurrent = originalSourceLifetime(value);
                if (!sourceCurrent())
                    return fail('BROWSER_ATTACHMENT_REVOKED');
                // The existing journal owns Source/head publication under its FIFO.
                // Its own writes must not turn a captured DATA proof into writer Stop.
                const reply = await deps.mutateWorldbook(session.id, program, input.request, basis, sourceCurrent, signal, value.generationQueue?.sourceDataFor(input.request.realmId), input.request.read.kind === 'generation' ? snapshot : value);
                if (reply.result.kind !== 'committed') {
                    if (reply.result.diagnostics.some(({ code }) => code === 'AUTHOR_WORLDBOOK_STALE_BASE'))
                        try {
                            const refreshed = await adoptCommittedFacts(value, sourceCurrent);
                            if (refreshed)
                                return { ok: true, kind: 'worldbook-mutated', reply: { ...reply, snapshot: refreshed } };
                        }
                        catch { /* A refused write stays terminal when the read cannot refresh. */ }
                    return { ok: true, kind: 'worldbook-mutated', reply };
                }
                try {
                    const refreshed = await adoptCommittedFacts(value, sourceCurrent, 'source-data');
                    let currentBook = refreshed?.worldbook?.books.find(book => book.address.bookId === reply.target?.bookId);
                    if (!currentBook && refreshed?.worldbook && deps.readWorldbook && reply.target)
                        currentBook = await deps.readWorldbook(session.id, input.request.name, refreshed.worldbook, originalSourceLifetime(value), signal, value);
                    // Another session can publish this shared book while our snapshot is
                    // refreshing. A committed reply grants cache/write basis only when its
                    // exact book refs belong to the snapshot adopted by this realm.
                    const worldbookReadCurrent = currentBook && reply.target
                        && currentBook.address.bookId === reply.target.bookId
                        && sameAuthorWorldbookRefV1(currentBook.content, reply.target.contentRef)
                        && sameAuthorWorldbookRefV1(currentBook.metadata, reply.target.metadataRef);
                    return { ok: true, kind: 'worldbook-mutated', reply: { ...reply, ...refreshed ? { snapshot: refreshed } : {},
                            ...worldbookReadCurrent ? { worldbookReadCurrent: true } : {} } };
                }
                catch {
                    return { ok: true, kind: 'worldbook-mutated', reply };
                }
            }, { sourceOnly: true });
        if (input.action === 'manage-worldbook')
            return withAttachment(input.binding, async (session, value) => {
                const program = value.program, snapshot = input.request.read.kind === 'generation'
                    ? value.generationQueue?.snapshotFor(input.request.read.invocationId)
                    : value.lastSnapshot, basis = snapshot?.worldbook;
                if (!deps.manageWorldbook)
                    return { ok: false, code: 'AUTHOR_WORLDBOOK_UNAVAILABLE' };
                if (!snapshot || !basis || basis.dataSha256 !== input.request.expectedDataSha256)
                    return { ok: false, code: 'AUTHOR_WORLDBOOK_STALE_BASE' };
                nativeRealm(value, input.request.realmId);
                const sourceCurrent = originalSourceLifetime(value);
                if (!sourceCurrent())
                    return fail('BROWSER_ATTACHMENT_REVOKED');
                const reply = await deps.manageWorldbook(session.id, program, input.request, basis, sourceCurrent, signal, value.generationQueue?.sourceDataFor(input.request.realmId), input.request.read.kind === 'generation' ? snapshot : value);
                if (reply.result.kind !== 'committed')
                    return { ok: true, kind: 'worldbook-managed', reply };
                try {
                    const refreshed = await adoptCommittedFacts(value, sourceCurrent, 'source-data');
                    if (refreshed?.worldbook && deps.readWorldbook && reply.target && input.request.mutation.kind === 'create-book'
                        && !refreshed.worldbook.books.some(book => book.address.bookId === reply.target.bookId))
                        await deps.readWorldbook(session.id, input.request.mutation.name, refreshed.worldbook, originalSourceLifetime(value), signal, value);
                    return { ok: true, kind: 'worldbook-managed', reply: { ...reply, ...refreshed ? { snapshot: refreshed } : {} } };
                }
                catch {
                    return { ok: true, kind: 'worldbook-managed', reply };
                }
            }, { sourceOnly: true });
        if (input.action === 'read-source-resource')
            return withAttachment(input.binding, async (session, value) => {
                if (!value.resources)
                    return { ok: false, code: 'AUTHOR_SCRIPT_RESOURCE_UNAVAILABLE' };
                nativeRealm(value, input.request.realmId);
                // This read is synchronous after the attachment's live Source/Session/Stop
                // check. Resource addressing never creates a second permission owner.
                return { ok: true, kind: 'source-resource', value: value.resources.read(input.request) };
            });
        if (input.action === 'capture')
            return withAttachment(input.binding, async (_session, value) => ({ ok: true, kind: 'snapshot', snapshot: await snapshot(value) }));
        if (input.action === 'generation-requirement')
            return withSession(input.sessionId, async (session) => {
                if (!deps.requiresGenerationReader)
                    return { ok: false, code: 'BROWSER_GENERATION_REQUIREMENT_UNAVAILABLE' };
                return { ok: true, kind: 'generation-requirement', requiresReader: await deps.requiresGenerationReader(session.id) };
            });
        if (input.action === 'generation-readiness')
            return withAttachment(input.binding, async (_session, value) => {
                if (!value.generationQueue)
                    return { ok: false, code: 'BROWSER_GENERATION_UNAVAILABLE' };
                await value.generationQueue.awaitReader(signal);
                return { ok: true, kind: 'generation-ready' };
            }, { sourceOnly: true, serialize: false });
        if (input.action === 'generation-registrations')
            return withAttachment(input.binding, async (_session, value) => {
                if (!value.generationQueue)
                    return { ok: false, code: 'BROWSER_GENERATION_UNAVAILABLE' };
                value.generationQueue.updateRegistrations(input.binding, input.registrations, input.registrationRevision);
                return { ok: true, kind: 'generation-acknowledged' };
            }, { sourceOnly: true, serialize: false });
        if (input.action === 'generation-wait')
            return withAttachment(input.binding, async (session, value) => {
                if (!value.generationQueue)
                    return { ok: false, code: 'BROWSER_GENERATION_UNAVAILABLE' };
                const reader = value.generationQueue.wait(input.binding, input.registrations, signal, input.sourceCursor, input.registrationRevision);
                // wait() installs the real Reader synchronously. Hand it to one matching
                // preparation now, before an asynchronous readiness notification can race.
                const waiting = [...waitingGenerations].find(row => row.sessionId === value.binding.sessionId
                    && row.programSha256 === value.program.programSha256);
                if (value.generationQueue.hasReader()) {
                    hookReaders.delete(value);
                    hookReaders.add(value);
                    if (waiting)
                        waiting.start(value);
                    else
                        for (const hook of waitingHookReaders)
                            if (hook.sessionId === value.binding.sessionId
                                && hook.programSha256 === value.program.programSha256) {
                                hook.start(value);
                                break;
                            }
                }
                if (value.generationQueue.hasReader())
                    for (const source of waitingSourceReaders)
                        if (source.sessionId === value.binding.sessionId && source.programSha256 === value.program.programSha256)
                            source.start(value);
                const invocation = await reader;
                if (invocation.encoding === 'author-native-lifecycle-invocation-v1') {
                    const snapshot = await adoptCommittedFacts(value, originalSourceLifetime(value));
                    if (!snapshot)
                        fail('BROWSER_ATTACHMENT_REVOKED');
                    return { ok: true, kind: 'generation-invocation', invocation: { ...invocation, snapshot } };
                }
                if (invocation.encoding === 'author-native-mvu-hook-invocation-v1') {
                    const snapshot = await adoptCommittedFacts(value, originalSourceLifetime(value), 'ordinary');
                    if (!snapshot)
                        fail('BROWSER_ATTACHMENT_REVOKED');
                    return { ok: true, kind: 'generation-invocation', invocation: { ...invocation, snapshot } };
                }
                return { ok: true, kind: 'generation-invocation', invocation };
            }, { sourceOnly: true, serialize: false });
        if (input.action === 'generation-complete')
            return withAttachment(input.binding, async (session, value) => {
                if (!sameBinding(input.binding, input.result.binding) || !value.generationQueue)
                    return { ok: false, code: 'BROWSER_GENERATION_UNAVAILABLE' };
                value.generationQueue.complete(input.result);
                return { ok: true, kind: 'generation-acknowledged' };
            }, { serialize: false });
        if (input.action === 'mvu-hook-complete')
            return withAttachment(input.binding, async (session, value) => {
                if (!sameBinding(input.binding, input.result.binding) || !value.generationQueue)
                    return { ok: false, code: 'BROWSER_GENERATION_UNAVAILABLE' };
                value.generationQueue.completeHook(input.result);
                return { ok: true, kind: 'generation-acknowledged' };
            }, { sourceOnly: true, serialize: false });
        if (input.action === 'start-author-generation' || input.action === 'author-generation-next'
            || input.action === 'stop-author-generation' || input.action === 'author-generation-filter-result' || input.action === 'generate-raw')
            return withAttachment(input.binding, async (session, value) => {
                const program = value.program;
                const realm = nativeRealm(value, input.request.realmId);
                const generation = deps.authorGeneration;
                if (!generation)
                    return { ok: false, code: 'BROWSER_GENERATION_UNAVAILABLE' };
                const current = originalSourceLifetime(value);
                if (input.action === 'start-author-generation')
                    return { ok: true, kind: 'generation-started',
                        ...generation.start(session.id, program, realm, input.request, current, signal) };
                if (input.action === 'author-generation-next') {
                    const update = await generation.next(session.id, program, realm, input.request.operationId, input.request.cursor, current, signal);
                    const snapshot = update.settled && !value.current() ? await adoptCommittedFacts(value, current) : undefined;
                    return { ok: true, kind: 'generation-update', update, ...snapshot ? { snapshot } : {} };
                }
                if (input.action === 'stop-author-generation')
                    return { ok: true, kind: 'generation-stopped',
                        stopped: await generation.cancel(session.id, program, realm, input.request.operationId, current, signal) };
                if (input.action === 'author-generation-filter-result') {
                    generation.completeFilter(session.id, program, realm, input.request.operationId, input.request, current, signal);
                    return { ok: true, kind: 'generation-filter-acknowledged' };
                }
                const result = await generation.generateRaw(session.id, program, realm, input.request, current, signal);
                const snapshot = !value.current() ? await adoptCommittedFacts(value, current) : undefined;
                return { ok: true, kind: 'generated', result, ...snapshot ? { snapshot } : {} };
            }, { sourceOnly: input.action !== 'generate-raw', serialize: input.action === 'start-author-generation' });
        if (input.action === 'save')
            return withAttachment(input.binding, async (session, value) => {
                const request = input.request, operation = input.operation;
                nativeRealm(value, request.realmId);
                if (request.generation !== value.binding.generation
                    || operation.sessionId !== value.binding.sessionId || operation.schemaVersion !== 1
                    || !['replace-values', 'replace-envelope'].includes(operation.action)) {
                    return { ok: false, code: 'BROWSER_NUMERICAL_REQUEST_INVALID' };
                }
                const ordinaryOwner = deps.captureOwner(session.id);
                if (!ordinaryOwner)
                    return fail('BROWSER_ATTACHMENT_REVOKED');
                // Like Reader documents, let the numerical owner replay a committed
                // operation before refusing a new edit from expired DATA. The write
                // itself advances DATA, so only Source permission stays live thereafter.
                const currentRead = value.current(), sourceLifetime = originalSourceLifetime(value);
                const sourceCurrent = () => ordinaryOwner() && sourceLifetime();
                const result = await deps.submit(operation, currentRead ? sourceCurrent : false);
                // A committed operation survives a later revocation. Return its receipt so
                // parent storage can confirm it, without publishing readiness to a new realm.
                if (!sourceCurrent())
                    return { ok: true, kind: 'saved', result };
                if (!currentRead && result.operation?.outcome === 'refused' && !result.operation.replayed) {
                    const code = 'READER_READ_BASIS_CHANGED';
                    return { ok: true, kind: 'saved', result: result.code === 'SCHEMA_PLAYER_PERMISSION_REVOKED'
                            ? { ...result, code, error: code } : result };
                }
                try {
                    const captured = await adoptCommittedFacts(value, sourceCurrent);
                    if (!captured)
                        return { ok: true, kind: 'saved', result };
                    // This signal follows the real numerical writer's new durable update and
                    // the same Source's after-capture. It carries no fabricated MvuData and
                    // does not claim the library's precommit variable-editing callback phase.
                    return { ok: true, kind: 'saved', result, snapshot: captured,
                        ...result.operation?.outcome === 'updated' && !result.operation.replayed
                            ? { sourceEvents: [{ type: 'nexttavern_numerical_updated', args: [] }] } : {} };
                }
                catch {
                    return { ok: true, kind: 'saved', result };
                }
            }, { sourceOnly: true });
        return { ok: false, code: 'BROWSER_REQUEST_INVALID' };
    }
    deps.ctx.effect(() => deps.ctx.connection.fetch.register({ path: '/api/roleplay/author-browser',
        methods: ['POST'], requestBody: 'buffered', fetch: async (request) => {
            try {
                const text = await request.text();
                let input;
                try {
                    input = JSON.parse(text);
                }
                catch {
                    return jsonResponse(400, { ok: false, code: 'BROWSER_REQUEST_INVALID' });
                }
                if (!input || typeof input !== 'object' || Array.isArray(input))
                    return jsonResponse(400, { ok: false, code: 'BROWSER_REQUEST_INVALID' });
                // Image bytes enter the attachment owner's ordinary batch admission.
                // The numerical edit envelope cap does not describe image uploads.
                if (input?.action !== 'start-author-generation' && Buffer.byteLength(text, 'utf8') > 2 * 1048576)
                    return jsonResponse(413, { ok: false, code: 'MVU_PLAYER_DATA_LIMIT' });
                // Negotiate outside the body so a legal write at the DATA limit
                // stays admissible. Parse the header before entering any operation.
                const header = request.headers.get(AUTHOR_BROWSER_SNAPSHOT_HEADER);
                let offer;
                if (header)
                    try {
                        offer = JSON.parse(header);
                    }
                    catch {
                        return jsonResponse(400, { ok: false, code: 'BROWSER_REQUEST_INVALID' });
                    }
                const result = await handle(input, request.signal);
                if (!result.ok)
                    return jsonResponse(result.code === 'BROWSER_REQUEST_INVALID' ? 400 : 409, result);
                return jsonResponse(200, encodeBrowserReply(result, input, offer));
            }
            catch (error) {
                return jsonResponse(409, { ok: false, code: codeOf(error) });
            }
        } }), 'roleplay: owned author browser attachment');
    const invalidateSession = (sid) => {
        for (const waiting of waitingGenerations)
            if (waiting.sessionId === sid)
                waiting.stop('BROWSER_ATTACHMENT_REVOKED');
        for (const waiting of waitingSourceReaders)
            if (waiting.sessionId === sid)
                waiting.stop('BROWSER_ATTACHMENT_REVOKED');
        for (const waiting of waitingHookReaders)
            if (waiting.sessionId === sid)
                waiting.stop('BROWSER_ATTACHMENT_REVOKED');
        for (const value of attachments.values())
            if (value.binding.sessionId === sid)
                revoke(value);
    };
    async function invokeGeneration(sid, program, capture, facts, signal, sourceData) {
        if (disposed)
            return fail('BROWSER_ATTACHMENT_REVOKED');
        const invoke = async (value) => {
            // A Native write can advance DATA while the same Source Reader is
            // already polling. Refresh that binding before delivering owned input.
            if (!value.current() && !await adoptCommittedFacts(value, originalSourceLifetime(value)))
                fail('BROWSER_ATTACHMENT_REVOKED');
            signal.throwIfAborted();
            // Generation changes the message read cut. Presentation writes already
            // acknowledged on this attachment can be newer than its Source capture.
            const scriptButtons = value.lastSnapshot?.scriptButtons ?? value.facts.data.scriptButtons;
            const common = {
                generation: value.binding.generation, readRevision: ++value.readRevision,
                basis: { sessionId: sid, sourceSnapshotSha256: capture.sourceSnapshotSha256, ...facts.basis,
                    nativeCut: capture.nativeCut, nativePrefixSha256: capture.nativePrefixSha256 },
                scopeFrame: facts.scopes, sharedScopes: facts.sharedScopes, preparedSharedScopes: facts.preparedSharedScopes,
                messages: capture.messages, numerical: facts.numerical,
                persona: facts.persona,
                ...value.facts.data.personas
                    ? { personas: value.facts.data.personas } : {},
                ...value.facts.data.character
                    ? { character: value.facts.data.character } : {},
                ...value.facts.data.worldbook
                    ? { worldbook: value.facts.data.worldbook } : {},
                ...value.facts.data.avatarPaths ? { avatarPaths: value.facts.data.avatarPaths } : {},
                ...value.facts.data.tavernRegexes ? { tavernRegexes: value.facts.data.tavernRegexes } : {},
                ...value.facts.data.templateEjs ? { templateEjs: true } : {},
                ...value.facts.data.formatter ? { formatter: value.facts.data.formatter } : {},
                ...scriptButtons ? { scriptButtons } : {},
                ...value.facts.data.readonlyPreset ? { readonlyPreset: value.facts.data.readonlyPreset } : {}
            };
            const snapshot = { ...common, schemaVersion: 1, encoding: 'author-native-helper-snapshot-v1',
                ordinaryChat: facts.ordinaryChat, ...facts.ordinaryMessages ? { ordinaryMessages: facts.ordinaryMessages } : {},
                ordinaryPublicationSeq: value.facts.data.ordinaryPublicationSeq,
                context: value.facts.data.context };
            // The challenge becomes the realm's current read snapshot after its
            // generation callback finishes. Retain that exact server-owned basis for
            // subsequent SDK writes; the previous capture's cache key no longer fits.
            value.lastSnapshot = snapshot;
            value.snapshotIdentity = undefined;
            return value.generationQueue.invoke({ attemptId: capture.attemptId, capture, snapshot }, signal, sourceData);
        };
        return new Promise((resolve, reject) => {
            const cleanup = () => {
                if (!waitingGenerations.delete(waiting))
                    return false;
                signal.removeEventListener('abort', abort);
                clearTimeout(deadline);
                return true;
            };
            const abort = () => waiting.stop('BROWSER_GENERATION_CANCELLED');
            const waiting = { sessionId: sid, programSha256: program.programSha256,
                start(value) {
                    if (!cleanup())
                        return;
                    try {
                        resolve(invoke(value));
                    }
                    catch (error) {
                        reject(error);
                    }
                },
                stop(code) { if (cleanup())
                    reject(Error(code)); } };
            const deadline = setTimeout(() => waiting.stop('BROWSER_GENERATION_READER_REQUIRED'), AUTHOR_BROWSER_READER_WAIT_MS);
            waitingGenerations.add(waiting);
            signal.addEventListener('abort', abort, { once: true });
            if (signal.aborted)
                abort();
            else {
                const value = generationReader(sid, program.programSha256, true);
                if (value)
                    waiting.start(value);
            }
        });
    }
    function selectHookReader(sid, programSha256) {
        let live, last;
        for (const value of hookReaders) {
            if (value.binding.sessionId !== sid || value.program.programSha256 !== programSha256)
                continue;
            const status = value.generationQueue?.readerStatus();
            if (!status)
                continue;
            last = value;
            if (status === 'polling')
                live = value;
        }
        return { live, reader: live ?? last };
    }
    const prepareHook = async (request, signal, nativeProgramSha256) => {
        const { sessionId, stage } = request, { live, reader } = selectHookReader(sessionId, nativeProgramSha256);
        if (live)
            return live.generationQueue.prepareHook(request, signal);
        if (!reader?.generationQueue?.hasHookListener(stage))
            return undefined;
        // Completion can precede the UI's next long-poll. Wait at Session/Source
        // scope until the next admitted Reader reserves its own registered callback.
        return new Promise((resolve, reject) => {
            const cleanup = () => {
                if (!waitingHookReaders.delete(waiting))
                    return false;
                signal.removeEventListener('abort', abort);
                clearTimeout(deadline);
                return true;
            };
            const abort = () => waiting.stop('BROWSER_GENERATION_CANCELLED');
            const waiting = { sessionId, programSha256: nativeProgramSha256,
                start(value) {
                    if (!cleanup())
                        return;
                    try {
                        resolve(value.generationQueue.prepareHook(request, signal));
                    }
                    catch (error) {
                        reject(error);
                    }
                },
                stop(code) { if (cleanup())
                    reject(Error(code)); } };
            const deadline = setTimeout(() => waiting.stop('BROWSER_GENERATION_READER_REQUIRED'), AUTHOR_BROWSER_READER_WAIT_MS);
            waitingHookReaders.add(waiting);
            signal.addEventListener('abort', abort, { once: true });
            if (signal.aborted)
                abort();
        });
    };
    function generationReader(sid, programSha256, onlyPolling = false) {
        let idle;
        for (const value of attachments.values()) {
            if (value.binding.sessionId !== sid || value.program.programSha256 !== programSha256)
                continue;
            const status = value.generationQueue?.readerStatus();
            if (status === 'polling')
                return value;
            if (status === 'idle')
                idle = value;
        }
        return onlyPolling ? undefined : idle;
    }
    const awaitReader = async (sid, programSha256, signal, waitForAttachment = false) => {
        if (disposed)
            return fail('BROWSER_ATTACHMENT_REVOKED');
        const value = generationReader(sid, programSha256);
        if (value?.generationQueue?.hasReader()) {
            await value.generationQueue.awaitReader(signal);
            return;
        }
        if (!value && !waitForAttachment)
            return fail('BROWSER_GENERATION_READER_REQUIRED');
        // An opening preview and the selected view may both own this Source.
        // Readiness belongs to whichever one actually polls for the next callback.
        await waitForAuthorBrowserReader(signal, waitSignal => new Promise((resolve, reject) => {
            const cleanup = () => {
                if (!waitingSourceReaders.delete(waiting))
                    return false;
                waitSignal.removeEventListener('abort', abort);
                return true;
            };
            const abort = () => waiting.stop('BROWSER_GENERATION_CANCELLED');
            const waiting = { sessionId: sid, programSha256,
                start() { if (cleanup())
                    resolve(); },
                stop(code) { if (cleanup())
                    reject(Error(code)); } };
            waitingSourceReaders.add(waiting);
            waitSignal.addEventListener('abort', abort, { once: true });
            if (waitSignal.aborted)
                abort();
        }));
    };
    const invokeFilter = (binding, input, signal, sourceData) => retained(binding).generationQueue.invokeFilter(input, signal, sourceData);
    const retireFilterCallbacks = (binding, realmId, resource, ids) => {
        // Retirement only releases Guest closures. A writer may have just changed
        // its DATA basis before adoptCommittedFacts; do not revoke its attachment
        // merely to deliver a release notification during that ACK.
        const value = attachments.get(binding.browserSessionId);
        if (!value || !sameBinding(value.binding, binding))
            return;
        nativeRealm(value, realmId);
        value.generationQueue.retireFilterCallbacks({ encoding: 'author-native-injection-filter-retired-v1', realmId, resource, ids });
    };
    const hookInterests = (sid, programSha256) => selectHookReader(sid, programSha256).reader?.generationQueue?.hookInterests() ?? [];
    function resolveLibraryReads(binding, reads) {
        const value = attachments.get(binding.browserSessionId);
        if (!value || !sameBinding(value.binding, binding) || !originalSourceLifetime(value)())
            return;
        return value.libraryReads.resolve(reads);
    }
    return { handle, invokeGeneration, invokeFilter, retireFilterCallbacks, prepareHook, awaitReader, hookInterests, invalidateSession, resolveLibraryReads, dispose: () => {
            disposed = true;
            for (const waiting of waitingGenerations)
                waiting.stop('BROWSER_ATTACHMENT_REVOKED');
            for (const waiting of waitingSourceReaders)
                waiting.stop('BROWSER_ATTACHMENT_REVOKED');
            for (const waiting of waitingHookReaders)
                waiting.stop('BROWSER_ATTACHMENT_REVOKED');
            for (const value of attachments.values())
                revoke(value);
        } };
}
