// Generated from runtime/alpha3/src/core/roleplay-mvu-schema-scope-facts.ts; edit the TypeScript source.
/** Deterministic formatting of already proven Source/Native/state facts.
 * These JSON records describe reads; their hashes never create a write lease.
 * Core supplies a completed verified fold before exposing any of its values. */
import { recordSha256, sha256 } from './roleplay-data.js';
import { surfaceEntries } from './roleplay-context.js';
import { selectedCanonicalChatHistory } from '../memory/memory-history.js';
import { cloneSchemaData } from './tavern-mvu-schema-data.js';
import { compileSchemaMvuInitData } from './tavern-mvu-initvar.js';
import { createMvuScopeReadFrameV1, validateMvuScopeReadFrameV1 } from './tavern-mvu-scope-read.js';
import { openingInitializationCut, openingFreshBasisSha256 } from './roleplay-mvu-schema-opening-types.js';
import { readNativeAuthorPublicationV1 } from 'dsh-nexttavern-native-session/types';
const scopePolicy = { schemaVersion: 1, id: 'native-mvu-published-scope-policy-v1',
    initializationChat: 'configured-book-baseline', storyChat: 'configured-message-publication', manualScope: 'chat-and-explicit-current-message',
    newMessage: 'empty-until-publication', otherScopes: 'session-source-owned-empty' };
export const MVU_SCHEMA_SCOPE_POLICY_V1 = Object.freeze({ ...scopePolicy, sha256: recordSha256(scopePolicy) });
function fail(code) { throw Error(code); }
const object = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const same = (left, right) => recordSha256(left) === recordSha256(right);
/** A carrier is maintained by the publication fold, never inferred from the
 * latest visible message or equality of independently hashed values. */
export function schemaScopeMessageTargetEqual(left, right) {
    return !!left && !!right && left.kind === right.kind && left.ownerSessionId === right.ownerSessionId
        && left.nativeSeq === right.nativeSeq && left.messageId === right.messageId
        && left.messageVersionSha256 === right.messageVersionSha256;
}
export function schemaScopeOwner(source, scope, identity = scope, sessionId = source.sessionId) {
    return { namespace: 'session-source', sessionId, sourceRecordSessionId: source.sourceRecordSessionId,
        importId: source.importId, scope, identity };
}
export function schemaScopeEmpty(owner) {
    return { kind: 'available', variables: {}, variablesSha256: recordSha256({}),
        provenance: { kind: 'initialized-empty', owner, revision: 0 } };
}
export function schemaScopeReowner(variables, owner) {
    return variables.kind === 'unavailable' ? variables : { ...variables, provenance: { ...variables.provenance, owner } };
}
export function schemaScopePublished(owner, input, values, context) {
    if (Object.hasOwn(context, 'stat_data') || recordSha256(values) !== input.valuesSha256)
        fail('SCHEMA_SCOPE_STATE_UNPROVEN');
    const variables = cloneSchemaData({ ...context, stat_data: values }, 1_048_576);
    const variablesSha256 = recordSha256(variables);
    // This stable scope-state summary references the immutable publication row.
    // It does not hash today's mutable Source currency or current numerical head.
    const snapshotSha256 = recordSha256({ schemaVersion: 1, encoding: 'native-mvu-published-scope-state-v1',
        ...input, variablesSha256 });
    return { kind: 'available', variables, variablesSha256,
        provenance: { kind: 'published-state', owner, state: { ...input, snapshotSha256 } } };
}
function pointerValue(document, pointer) {
    if (pointer === '')
        return document;
    if (!pointer.startsWith('/') || /~(?![01])/.test(pointer))
        fail('SCHEMA_SCOPE_CONFIG_UNPROVEN');
    let value = document;
    for (const encoded of pointer.slice(1).split('/')) {
        const key = encoded.replace(/~1/g, '/').replace(/~0/g, '~');
        if (!value || typeof value !== 'object' || !Object.hasOwn(value, key))
            fail('SCHEMA_SCOPE_CONFIG_UNPROVEN');
        value = value[key];
    }
    return value;
}
/** Fixed MVU default is false. A disabled embedded primary config_override
 * entry is data, never a prompt or guest module. All selected bytes remain
 * bound to the original Source snapshot; opaque uploaded scopes are ignored. */
export function schemaScopeConfiguration(snapshot, material) {
    const card = material.card;
    if (!object(card) || recordSha256(card) !== snapshot.documentSha256)
        fail('SCHEMA_SCOPE_CONFIG_UNPROVEN');
    const primary = snapshot.bindings.primary;
    let pointer = null, contentSha256 = null, updateChat = false;
    if (primary) {
        const book = pointerValue(card, primary.pointer);
        const native = card.spec === 'nexttavern_card';
        if (!object(book) || !(Array.isArray(book.entries) || native && object(book.entries))
            || recordSha256(book) !== primary.sha256) {
            fail('SCHEMA_SCOPE_CONFIG_UNPROVEN');
        }
        const matches = Object.entries(book.entries).map(([key, raw]) => ({ raw, key })).filter(({ raw }) => object(raw)
            && (raw.enabled === false || raw.disable === true)
            && String(raw.comment ?? raw.name ?? '').trim().toLowerCase() === '[config_override]');
        // Array or native object enumeration preserves the author's first disabled
        // override. Its pointer keeps the original key, independently of identity.
        if (matches.length) {
            const { raw, key } = matches[0];
            if (!object(raw) || typeof raw.content !== 'string' || Buffer.byteLength(raw.content, 'utf8') > 1_048_576) {
                fail('SCHEMA_SCOPE_CONFIG_INVALID');
            }
            let config;
            try {
                config = cloneSchemaData(JSON.parse(raw.content), 1_048_576);
            }
            catch {
                fail('SCHEMA_SCOPE_CONFIG_INVALID');
            }
            if (!object(config))
                fail('SCHEMA_SCOPE_CONFIG_INVALID');
            const compatibility = config['兼容性'];
            if (compatibility !== undefined) {
                if (!object(compatibility))
                    fail('SCHEMA_SCOPE_CONFIG_INVALID');
                const option = compatibility['更新到聊天变量'];
                if (option !== undefined && typeof option !== 'boolean')
                    fail('SCHEMA_SCOPE_CONFIG_INVALID');
                updateChat = option === true;
            }
            pointer = primary.pointer + '/entries/' + key.replace(/~/g, '~0').replace(/\//g, '~1');
            contentSha256 = sha256(raw.content);
        }
    }
    const body = { schemaVersion: 1, encoding: 'native-mvu-scope-configuration-v1',
        policySha256: MVU_SCHEMA_SCOPE_POLICY_V1.sha256, documentSha256: snapshot.documentSha256,
        primaryPointer: primary?.pointer ?? null, pointer, contentSha256, updateChat };
    return Object.freeze({ ...body, configurationSha256: recordSha256(body) });
}
export function schemaScopeSource(snapshot, sessionId = snapshot.source.sessionId) {
    const source = snapshot.source;
    return { sessionId, sourceRecordSessionId: source.sourceRecordSessionId, importId: source.importId,
        rawSha256: source.rawSha256, sourceSnapshotSha256: snapshot.snapshotSha256 };
}
export function schemaScopeInitialChat(preparation, material, originalCut, source = schemaScopeSource(preparation.sourceSnapshot), initialData) {
    const owner = schemaScopeOwner(source, 'chat');
    const configuration = schemaScopeConfiguration(preparation.sourceSnapshot, material);
    const parsed = initialData ?? compileSchemaMvuInitData(preparation.initSource), initialCut = openingInitializationCut(preparation);
    if (parsed.kind !== 'parsed' || originalCut.sessionId !== preparation.identity.sessionId
        || originalCut.ownerSessionId !== preparation.identity.sessionId || originalCut.materialSha256 !== recordSha256(material)
        || originalCut.sourceSnapshotSha256 !== preparation.sourceSnapshot.snapshotSha256
        || originalCut.nativePrefixSha256 !== initialCut.nativePrefixSha256
        || originalCut.nativeCut !== initialCut.nativeCut
        || !same(originalCut.anchor, preparation.selector.anchor))
        fail('SCHEMA_SCOPE_BASELINE_UNPROVEN');
    if (!configuration.updateChat)
        return schemaScopeEmpty(owner);
    const baseline = parsed.baseline, initialized = {};
    for (const identity of baseline.initializedBooks)
        initialized[identity] = true;
    const variables = { initialized_lorebooks: initialized, stat_data: baseline.statData };
    return { kind: 'available', variables, variablesSha256: recordSha256(variables), provenance: {
            kind: 'initialization-baseline', owner, initialization: { ownerSessionId: preparation.identity.sessionId,
                operationId: preparation.identity.operationId, preparationSha256: preparation.preparationSha256,
                initSourceSha256: preparation.initSource.initSourceSha256, sourceSnapshotSha256: preparation.sourceSnapshot.snapshotSha256,
                freshBasisProofSha256: openingFreshBasisSha256(preparation),
                initialSourceNativeCutSha256: recordSha256(originalCut), policySha256: MVU_SCHEMA_SCOPE_POLICY_V1.sha256,
                configurationSha256: configuration.configurationSha256, baselineSha256: recordSha256(baseline),
                valuesSha256: baseline.dataSha256 }
        } };
}
export function buildSchemaScopeReadFrame(source, cutSha256, scripts, chat, messages) {
    const body = { schemaVersion: 1, encoding: 'native-mvu-scope-read-frame-v1', source,
        sourceNativeCutSha256: cutSha256, viewKind: 'script', ...scopeNamespaces(source, scripts, chat), messages };
    return createMvuScopeReadFrameV1(body);
}
function scopeNamespaces(source, scripts, chat) {
    return { scopes: { chat: schemaScopeReowner(chat, schemaScopeOwner(source, 'chat')),
            character: schemaScopeEmpty(schemaScopeOwner(source, 'character')),
            global: schemaScopeEmpty(schemaScopeOwner(source, 'global')) },
        scripts: scripts.map(script => ({ scriptId: script.identity, pointer: script.pointer, sourceSha256: script.sourceSha256,
            variables: schemaScopeEmpty(schemaScopeOwner(source, 'script', script.identity)) })) };
}
export function buildSelectedSchemaPromptScopeData(basis, source, scripts, chat, messages, selectedBaseSha256) {
    const body = { schemaVersion: 2, encoding: 'native-mvu-selected-prompt-scope-read-data-v2',
        authority: 'consumer-data-only', basis, source, ...scopeNamespaces(source, scripts, chat), messages, selectedBaseSha256 };
    // The numerical owner already froze its published values. Freeze only new
    // output metadata and shared empty namespaces, without cloning old history.
    function freeze(value) {
        if (value && typeof value === 'object' && !Object.isFrozen(value)) {
            for (const child of Object.values(value))
                freeze(child);
            Object.freeze(value);
        }
    }
    freeze(body);
    return Object.freeze({ ...body, readDataSha256: recordSha256(body) });
}
export function rebindSchemaScopeReadFrame(input, cutSha256) {
    const { frameSha256: _old, ...body } = validateMvuScopeReadFrameV1(input);
    const next = { ...body, sourceNativeCutSha256: cutSha256 };
    return createMvuScopeReadFrameV1(next);
}
export function schemaScopeReadFactsEqual(left, right) {
    const { frameSha256: _left, sourceNativeCutSha256: _leftCut, ...a } = validateMvuScopeReadFrameV1(left);
    const { frameSha256: _right, sourceNativeCutSha256: _rightCut, ...b } = validateMvuScopeReadFrameV1(right);
    return same(a, b);
}
export const schemaScopeMessageKey = (ownerSessionId, nativeSeq, messageId, versionSha256) => recordSha256({ ownerSessionId, nativeSeq, messageId, versionSha256 });
const floorPublications = new WeakMap();
const floorValuesDigests = new WeakMap();
export function schemaScopeAuthorFloorPublication(source, messageSource) {
    if (!object(messageSource) || !Object.hasOwn(messageSource, 'authorPublication'))
        return;
    let publication = floorPublications.get(messageSource);
    if (!publication) {
        publication = readNativeAuthorPublicationV1(messageSource);
        if (publication && Object.isFrozen(messageSource))
            floorPublications.set(messageSource, publication);
    }
    const data = publication?.messageData;
    if (!publication || !data || data.source.sourceRecordSessionId !== source.sourceRecordSessionId
        || data.source.importId !== source.importId || data.source.rawSha256 !== source.rawSha256)
        return;
    return { operationId: publication.operationId, values: data.values };
}
export function schemaScopeMessageVariables(source, seq, messageId, messageVersionSha256, nativeOwner, published, messageSource) {
    const key = schemaScopeMessageKey(nativeOwner, seq, messageId, messageVersionSha256), publication = published.get(key);
    // The Native origin still locates this message/version. A revised value
    // belongs to its actual child publication, while untouched inherited DATA
    // retains its ancestor scope and immutable state reference.
    const ownerSessionId = publication?.kind === 'available' ? publication.provenance.owner.sessionId : nativeOwner, owner = schemaScopeOwner(source, 'message', messageId, ownerSessionId), seed = schemaScopeAuthorFloorPublication(source, messageSource);
    let variables;
    if (publication) {
        variables = schemaScopeReowner(publication, owner);
        if (seed && variables.kind === 'available') {
            // An accepted numerical publication can supersede the numerical values
            // without losing this floor's ordinary creation data.
            const effective = { ...seed.values, ...variables.variables };
            variables = { ...variables, variables: effective, variablesSha256: recordSha256(effective) };
        }
    }
    else if (seed) {
        let digest = floorValuesDigests.get(seed.values);
        if (!digest) {
            digest = recordSha256(seed.values);
            if (Object.isFrozen(seed.values))
                floorValuesDigests.set(seed.values, digest);
        }
        variables = { kind: 'available', variables: seed.values, variablesSha256: digest,
            provenance: { kind: 'author-floor-seed', owner, seed: { schemaVersion: 1, operationId: seed.operationId, nativeSeq: seq } } };
    }
    else
        variables = schemaScopeEmpty(owner);
    return { ownerSessionId, variables };
}
function scopedMessage(source, position, seq, messageId, messageVersionSha256, nativeOwner, published, messageSource) {
    const { ownerSessionId, variables } = schemaScopeMessageVariables(source, seq, messageId, messageVersionSha256, nativeOwner, published, messageSource);
    return { position, ownerSessionId, nativeSeq: seq, messageId, messageVersionSha256,
        selectedVariant: messageVersionSha256, isSystem: false, variables };
}
/** The canonical cursor already owns each immutable message/version. Only
 * output rows and their current published variables are assembled here. */
export function schemaScopeCanonicalMessages(view, source, ownerForSeq, published) {
    return canonicalMessages(view.range(), source, ownerForSeq, published);
}
export function schemaScopeSelectedCanonicalMessages(matches, source, ownerForSeq, published) {
    // Repeating a selected reference does not create a second Native row. Real
    // duplicate id/version rows retain distinct seqs and remain ambiguous.
    const entries = new Map();
    for (const matching of matches)
        for (const entry of matching)
            entries.set(entry.row.seq, entry);
    return canonicalMessages(entries.values(), source, ownerForSeq, published);
}
/** Match ambiguity belongs to the selected Native supplier. Variable values
 * are assembled only at the points the variable selector actually consumes. */
export function schemaScopeSelectedMessagePoints(matches, source, ownerForSeq, published) {
    for (const matching of matches)
        if (matching.length > 1)
            fail('INPUT_MATERIAL_SCOPE_MESSAGE_AMBIGUOUS');
    return (index) => {
        const entry = matches[index]?.[0];
        if (!entry)
            return;
        const { seq, messageId } = entry.row, nativeOwner = ownerForSeq(seq);
        if (!nativeOwner || typeof messageId !== 'string')
            fail('SCHEMA_SCOPE_MESSAGE_UNPROVEN');
        return scopedMessage(source, index, seq, messageId, entry.messageFacts?.messageVersionSha256 ?? recordSha256(entry.message), nativeOwner, published, object(entry.message) ? entry.message.source : undefined);
    };
}
function canonicalMessages(entries, source, ownerForSeq, published) {
    const messages = [];
    for (const entry of entries) {
        const { seq, messageId } = entry.row, nativeOwner = ownerForSeq(seq);
        if (typeof messageId !== 'string' || !nativeOwner)
            fail('SCHEMA_SCOPE_MESSAGE_UNPROVEN');
        const version = entry.messageFacts?.messageVersionSha256 ?? recordSha256(entry.message);
        messages.push(scopedMessage(source, messages.length, seq, messageId, version, nativeOwner, published, object(entry.message) ? entry.message.source : undefined));
    }
    return messages;
}
export function schemaScopeVisibleMessages(events, projectPrefix, source, ownerForSeq, published, selection = 'visible') {
    const projected = projectPrefix(events);
    const session = { id: source.sessionId, events, surface: { nodes: projected.nodes },
        deriveEventMessage: (entry) => projected.projectedMessageAt(entry.seq) };
    // Prompt/Browser getters share the chat clock's logical history, including
    // provenance-backed archived story. Schema execution keeps its visible cut.
    const entries = selection === 'canonical-chat'
        ? selectedCanonicalChatHistory(session) : surfaceEntries(session);
    return entries.map((entry, position) => {
        const event = events[entry.seq];
        // The format projector returns only an edit override. An unchanged Native
        // message remains in its original event; absence is not a missing message.
        const original = event?.type === 'assistant/message' ? event.data.message : event?.type === 'user/message' ? event.data : undefined;
        const message = projected.projectedMessageAt(entry.seq) ?? original, nativeOwner = ownerForSeq(entry.seq);
        if (!message || message.id !== entry.messageId || !nativeOwner)
            fail('SCHEMA_SCOPE_MESSAGE_UNPROVEN');
        const messageId = message.id, messageVersionSha256 = recordSha256(message);
        return scopedMessage(source, position, entry.seq, messageId, messageVersionSha256, nativeOwner, published, event?.type === 'user/message' ? event.data.source : undefined);
    });
}
