// Generated from runtime/alpha3/src/core/tavern-mvu-scope-read.ts; edit the TypeScript source.
/** Pure reads of sealed input. Hash checks cannot grant a Source/Native lease;
 * Core must prove the referenced state and cut before admitting this frame. */
import { types } from 'node:util';
import { recordSha256 } from './roleplay-data.js';
import { cloneSchemaData } from './tavern-mvu-schema-data.js';
import { MVU_SCOPE_READ_LIMITS as limits } from './tavern-mvu-scope-read-types.js';
export const MVU_SCOPE_READ_ERRORS = Object.freeze({
    frame: 'SCOPE_READ_FRAME_INVALID', hash: 'SCOPE_READ_HASH_MISMATCH', owner: 'SCOPE_READ_OWNER_MISMATCH',
    state: 'SCOPE_READ_STATE_INVALID', request: 'SCOPE_READ_REQUEST_INVALID', script: 'SCOPE_READ_SCRIPT_UNAVAILABLE',
    index: 'SCOPE_READ_MESSAGE_INDEX_OUT_OF_RANGE', path: 'SCOPE_READ_PATH_INVALID',
});
export class MvuScopeReadError extends Error {
    code;
    constructor(code) {
        super(code);
        this.code = code;
        this.name = 'MvuScopeReadError';
    }
}
function fail(code) { throw new MvuScopeReadError(code); }
const forbidden = new Set(['__proto__', 'constructor', 'prototype']);
const hash = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const text = (value, max = 256) => typeof value === 'string' && value.length > 0 && Buffer.byteLength(value, 'utf8') <= max;
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const own = (value, key) => Object.prototype.hasOwnProperty.call(value, key);
function exact(value, keys, code = MVU_SCOPE_READ_ERRORS.frame) {
    if (!object(value) || Object.keys(value).length !== keys.length || Object.keys(value).some(key => !keys.includes(key)))
        fail(code);
}
function freeze(value) {
    if (value !== null && typeof value === 'object') {
        for (const child of Object.values(value))
            freeze(child);
        Object.freeze(value);
    }
    return value;
}
function clone(value) {
    try {
        return cloneSchemaData(value, limits.frameBytes, { nodes: limits.valueNodes, depth: limits.valueDepth });
    }
    catch (error) {
        const code = error instanceof Error && /^SCHEMA_[A-Z_]+$/.test(error.message) ? error.message : 'SCOPE_READ_FRAME_INVALID';
        return fail(code);
    }
}
/** Validate one already decoded JSON slot, including its exact value hashes
 * and provenance. Does not clone, seal a frame, or confer publication rights. */
export function validateMvuScopeVariablesV1(value, source, scope, identity, ownerSessionId = source.sessionId, stateOwner) {
    if (!object(value))
        fail(MVU_SCOPE_READ_ERRORS.state);
    if (value.kind === 'unavailable') {
        exact(value, ['kind', 'code']);
        if (!['SCOPE_SOURCE_UNAVAILABLE', 'MESSAGE_STATE_UNAVAILABLE'].includes(value.code))
            fail(MVU_SCOPE_READ_ERRORS.state);
        return;
    }
    exact(value, ['kind', 'variables', 'variablesSha256', 'provenance']);
    if (value.kind !== 'available' || !object(value.variables) || !hash(value.variablesSha256)
        || recordSha256(value.variables) !== value.variablesSha256)
        fail(MVU_SCOPE_READ_ERRORS.hash);
    const provenance = value.provenance;
    if (!object(provenance))
        fail(MVU_SCOPE_READ_ERRORS.state);
    const owner = provenance.owner;
    exact(owner, ['namespace', 'sessionId', 'sourceRecordSessionId', 'importId', 'scope', 'identity']);
    if (owner.namespace !== 'session-source' || owner.sessionId !== ownerSessionId
        || owner.sourceRecordSessionId !== source.sourceRecordSessionId || owner.importId !== source.importId
        || owner.scope !== scope || owner.identity !== identity) {
        fail(MVU_SCOPE_READ_ERRORS.owner);
    }
    if (provenance.kind === 'initialized-empty') {
        exact(provenance, ['kind', 'owner', 'revision']);
        if (provenance.revision !== 0 || Object.keys(value.variables).length !== 0)
            fail(MVU_SCOPE_READ_ERRORS.state);
    }
    else if (provenance.kind === 'initialization-baseline') {
        exact(provenance, ['kind', 'owner', 'initialization']);
        const initial = provenance.initialization;
        exact(initial, ['ownerSessionId', 'operationId', 'preparationSha256', 'initSourceSha256', 'sourceSnapshotSha256',
            'freshBasisProofSha256', 'initialSourceNativeCutSha256', 'policySha256', 'configurationSha256', 'baselineSha256', 'valuesSha256']);
        if (scope !== 'chat' || !text(initial.ownerSessionId) || !text(initial.operationId)
            || Object.entries(initial).some(([key, field]) => !['ownerSessionId', 'operationId'].includes(key) && !hash(field))
            || !object(value.variables.stat_data) || recordSha256(value.variables.stat_data) !== initial.valuesSha256) {
            fail(MVU_SCOPE_READ_ERRORS.state);
        }
    }
    else if (provenance.kind === 'published-state') {
        exact(provenance, ['kind', 'owner', 'state']);
        const state = provenance.state;
        exact(state, ['kind', 'ownerSessionId', 'recordKey', 'recordSha256', 'snapshotSha256', 'valuesSha256', 'revision']);
        if (!['opening', 'story', 'manual', 'inherited'].includes(state.kind) || !text(state.ownerSessionId)
            || stateOwner !== undefined && state.ownerSessionId !== stateOwner
            || !text(state.recordKey, 4096) || !hash(state.recordSha256) || !hash(state.snapshotSha256) || !hash(state.valuesSha256)
            || !Number.isSafeInteger(state.revision) || state.revision < 1 || !object(value.variables.stat_data)
            || recordSha256(value.variables.stat_data) !== state.valuesSha256)
            fail(MVU_SCOPE_READ_ERRORS.state);
    }
    else if (provenance.kind === 'author-floor-seed') {
        exact(provenance, ['kind', 'owner', 'seed']);
        const seed = provenance.seed;
        exact(seed, ['schemaVersion', 'operationId', 'nativeSeq']);
        if (scope !== 'message' || seed.schemaVersion !== 1 || !text(seed.operationId) || !Number.isSafeInteger(seed.nativeSeq)
            || seed.nativeSeq < 0)
            fail(MVU_SCOPE_READ_ERRORS.state);
    }
    else
        fail(MVU_SCOPE_READ_ERRORS.state);
}
export function mvuScopeMessageSeedMatchesV1(value, nativeSeq) {
    return value.kind === 'unavailable' || value.provenance.kind !== 'author-floor-seed' || value.provenance.seed.nativeSeq === nativeSeq;
}
const ownedFrames = new WeakSet();
function readFrame(input, seal) {
    const frame = clone(input);
    exact(frame, ['schemaVersion', 'encoding', 'source', 'sourceNativeCutSha256', 'viewKind', 'scopes', 'scripts', 'messages', 'frameSha256']);
    if (frame.schemaVersion !== 1 || frame.encoding !== 'native-mvu-scope-read-frame-v1' || frame.viewKind !== 'script'
        || !hash(frame.sourceNativeCutSha256) || !hash(frame.frameSha256))
        fail(MVU_SCOPE_READ_ERRORS.frame);
    const source = frame.source;
    exact(source, ['sessionId', 'sourceRecordSessionId', 'importId', 'rawSha256', 'sourceSnapshotSha256']);
    if (!text(source.sessionId) || !text(source.sourceRecordSessionId) || !text(source.importId)
        || !hash(source.rawSha256) || !hash(source.sourceSnapshotSha256))
        fail(MVU_SCOPE_READ_ERRORS.frame);
    exact(frame.scopes, ['chat', 'character', 'global']);
    for (const scope of ['chat', 'character', 'global'])
        validateMvuScopeVariablesV1(frame.scopes[scope], source, scope, scope);
    if (!Array.isArray(frame.scripts) || frame.scripts.length > limits.scripts
        || !Array.isArray(frame.messages) || frame.messages.length > limits.messages)
        fail(MVU_SCOPE_READ_ERRORS.frame);
    const scriptIds = new Set(), pointers = new Set();
    for (const script of frame.scripts) {
        exact(script, ['scriptId', 'pointer', 'sourceSha256', 'variables']);
        if (!text(script.scriptId) || typeof script.pointer !== 'string' || Buffer.byteLength(script.pointer, 'utf8') > 4096
            || script.pointer !== '' && !script.pointer.startsWith('/') || !hash(script.sourceSha256)
            || scriptIds.has(script.scriptId) || pointers.has(script.pointer))
            fail(MVU_SCOPE_READ_ERRORS.frame);
        scriptIds.add(script.scriptId);
        pointers.add(script.pointer);
        validateMvuScopeVariablesV1(script.variables, source, 'script', script.scriptId);
    }
    const nativeMessages = new Set();
    for (const [position, message] of frame.messages.entries()) {
        exact(message, ['position', 'ownerSessionId', 'nativeSeq', 'messageId', 'messageVersionSha256', 'selectedVariant', 'isSystem', 'variables']);
        if (message.position !== position || !text(message.ownerSessionId) || !Number.isSafeInteger(message.nativeSeq)
            || message.nativeSeq < 0 || !text(message.messageId) || nativeMessages.has(JSON.stringify([message.ownerSessionId, message.nativeSeq]))
            || !hash(message.messageVersionSha256) || !text(message.selectedVariant) || typeof message.isSystem !== 'boolean') {
            fail(MVU_SCOPE_READ_ERRORS.frame);
        }
        nativeMessages.add(JSON.stringify([message.ownerSessionId, message.nativeSeq]));
        validateMvuScopeVariablesV1(message.variables, source, 'message', message.messageId, message.ownerSessionId, message.ownerSessionId);
        if (!mvuScopeMessageSeedMatchesV1(message.variables, message.nativeSeq))
            fail(MVU_SCOPE_READ_ERRORS.owner);
    }
    const { frameSha256, ...body } = frame;
    const computed = recordSha256(body);
    if (seal)
        frame.frameSha256 = computed;
    else if (computed !== frameSha256)
        fail(MVU_SCOPE_READ_ERRORS.hash);
    freeze(frame);
    ownedFrames.add(frame);
    return frame;
}
/** External/cold DATA is fully decoded. This decoder's own frozen result
 * needs no second copy or digest when consumed by another scope reader. */
export function validateMvuScopeReadFrameV1(input) {
    if (input && typeof input === 'object' && ownedFrames.has(input))
        return input;
    return readFrame(input, false);
}
/** Construction still checks caller-owned children and detaches references;
 * the complete digest is created once, after those checks. */
export function createMvuScopeReadFrameV1(body) {
    return readFrame({ ...body, frameSha256: '0'.repeat(64) }, true);
}
/** Validate requests without evaluating accessors or invoking Proxy traps.
 * Undefined option fields follow the host defaults; persisted frames remain JSON. */
function request(input) {
    if (input === null || typeof input !== 'object' || types.isProxy(input) || Array.isArray(input))
        fail(MVU_SCOPE_READ_ERRORS.request);
    const prototype = Object.getPrototypeOf(input);
    if (prototype !== Object.prototype && prototype !== null || Object.getOwnPropertySymbols(input).length)
        fail(MVU_SCOPE_READ_ERRORS.request);
    const names = Object.getOwnPropertyNames(input);
    if (names.length > 3)
        fail(MVU_SCOPE_READ_ERRORS.request);
    const descriptors = Object.getOwnPropertyDescriptors(input), result = {};
    for (const key of names) {
        const descriptor = descriptors[key];
        if (forbidden.has(key) || !own(descriptor, 'value') || !descriptor.enumerable)
            fail(MVU_SCOPE_READ_ERRORS.request);
        result[key] = descriptor.value;
    }
    return result;
}
function available(table) {
    if (table.kind === 'unavailable')
        fail(table.code);
    return freeze(clone(table.variables));
}
export function createMvuScopeReaderV1(input, currentScriptId) {
    const frame = validateMvuScopeReadFrameV1(input);
    const scripts = new Map(frame.scripts.map(script => [script.scriptId, script]));
    return createMvuScopeReaderV2({ source: frame.source, scopes: frame.scopes,
        script: id => scripts.get(id), messageCount: frame.messages.length, messageAt: index => frame.messages[index],
        latestMessage: frame.messages.findLast(item => !item.isSystem) }, currentScriptId);
}
/** Consume only an internal codec/owner view. External DATA must use its full
 * decoder first; this function neither hydrates nor revalidates a V1 frame. */
export function createMvuScopeReaderV2(view, currentScriptId) {
    function script() {
        const selected = view.script(currentScriptId);
        if (!selected)
            fail(MVU_SCOPE_READ_ERRORS.script);
        return selected;
    }
    script();
    function getVariables(option) {
        const selected = option === undefined ? { type: 'chat' } : request(option);
        if (selected.type === undefined) {
            if (Object.keys(selected).some(key => key !== 'type'))
                fail(MVU_SCOPE_READ_ERRORS.request);
            return undefined;
        }
        if (typeof selected.type === 'string' && ['chat', 'character', 'global'].includes(selected.type)) {
            exact(selected, ['type'], MVU_SCOPE_READ_ERRORS.request);
            return available(view.scopes[selected.type]);
        }
        if (selected.type === 'script') {
            if (Object.keys(selected).some(key => !['type', 'script_id'].includes(key))
                || selected.script_id !== undefined && selected.script_id !== currentScriptId)
                fail(MVU_SCOPE_READ_ERRORS.request);
            return available(script().variables);
        }
        if (selected.type !== 'message' || Object.keys(selected).some(key => !['type', 'message_id'].includes(key))) {
            fail(MVU_SCOPE_READ_ERRORS.request);
        }
        const id = selected.message_id;
        if (id === undefined || id === 'latest') {
            const message = view.latestMessage;
            if (!message)
                fail('MESSAGE_STATE_UNAVAILABLE');
            return available(message.variables);
        }
        if (typeof id !== 'number' || !Number.isSafeInteger(id))
            fail(MVU_SCOPE_READ_ERRORS.request);
        const position = id < 0 ? view.messageCount + id : id;
        if (position < 0 || position >= view.messageCount)
            fail(MVU_SCOPE_READ_ERRORS.index);
        return available(view.messageAt(position).variables);
    }
    function getAllVariables() {
        // This reader grants only a script view. Message iframe precedence needs its
        // own owner and cannot be inferred from a caller-supplied message index.
        return freeze(Object.assign({}, available(view.scopes.global), available(view.scopes.character), available(script().variables), available(view.scopes.chat)));
    }
    return Object.freeze({ getVariables, getAllVariables });
}
/** Safe own-property equivalent of the supported lodash dot/bracket path
 * syntax. A literal top-level key wins before parsing, as in lodash.get. */
function pathParts(path) {
    if (Buffer.byteLength(path, 'utf8') > 4096)
        fail(MVU_SCOPE_READ_ERRORS.path);
    const parts = [];
    if (path.startsWith('.'))
        parts.push('');
    const pattern = /[^.[\]]+|\[(?:(-?\d+(?:\.\d+)?)|(["'])((?:(?!\2)[^\\]|\\.)*?)\2)\]|(?=(?:\.|\[\])(?:\.|\[\]|$))/g;
    path.replace(pattern, (match, numeric, quote, quoted) => {
        parts.push(quote ? quoted.replace(/\\(\\)?/g, '$1') : numeric ?? match);
        return match;
    });
    if (parts.length > limits.valueDepth || parts.some(part => forbidden.has(part)))
        fail(MVU_SCOPE_READ_ERRORS.path);
    return parts;
}
export function readMvuVariable(data, path, options = {}) {
    if (typeof path !== 'string')
        fail(MVU_SCOPE_READ_ERRORS.path);
    const selected = request(options);
    if (Object.keys(selected).some(key => !['category', 'default_value'].includes(key)))
        fail(MVU_SCOPE_READ_ERRORS.request);
    const category = selected.category === undefined ? 'stat' : selected.category;
    if (typeof category !== 'string' || !['stat', 'display', 'delta'].includes(category))
        fail(MVU_SCOPE_READ_ERRORS.request);
    const copied = clone(data);
    if (!object(copied))
        fail(MVU_SCOPE_READ_ERRORS.request);
    const root = copied[`${category}_data`];
    const parts = pathParts(path);
    let value = root;
    if (object(root) && own(root, path) && !forbidden.has(path))
        value = root[path];
    else {
        if (!parts.length)
            value = undefined;
        for (const part of parts) {
            if (value === null || typeof value !== 'object' || !own(value, part)) {
                value = undefined;
                break;
            }
            value = value[part];
        }
    }
    if (value === undefined)
        value = selected.default_value === undefined ? undefined : clone(selected.default_value);
    if (Array.isArray(value) && value.length === 2 && typeof value[1] === 'string')
        value = value[0];
    return value === undefined ? undefined : freeze(value);
}
