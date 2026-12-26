// Generated from runtime/alpha3/src/core/tavern-prompt-transform.mts; edit the TypeScript source.
import { createHash } from 'node:crypto';
import { captureSchemaDigest, captureSchemaJson, cloneSchemaData, schemaTextSha256 } from './tavern-mvu-schema-data.js';
import { recordSha256 } from './roleplay-data.js';
import { boundedSTPromptTransformBatchV1 } from './bounded-regex.js';
import { executeTavernPromptTransformsV1, hasTavernPromptMacroSyntaxV1 } from './tavern-prompt-transform-execution.mjs';
import { countInputChars, tavernPromptRegexSkipReasonV1, tavernPromptRegexAppliesToChannelV1 } from './tavern-prompt-transform-execution.mjs';
import { TAVERN_PROMPT_TRANSFORM_POLICY_V1 } from './tavern-prompt-transform-types.mjs';
export { TAVERN_PROMPT_TRANSFORM_POLICY_V1 } from './tavern-prompt-transform-types.mjs';
export { tavernPromptRegexAppliesToChannelV1 };
import { TAVERN_PROMPT_TRANSFORM_LIMITS_V1 as LIMITS, TAVERN_PROMPT_CARD_ORDER_V1, TAVERN_PROMPT_POST_ORDER_V1, TAVERN_PROMPT_INSTRUCT_ORDER_V1, TAVERN_PROMPT_HELPER_VARIABLE_SCOPES_V1 } from './tavern-prompt-transform-types.mjs';
export { TAVERN_PROMPT_CARD_ORDER_V1, TAVERN_PROMPT_POST_ORDER_V1, TAVERN_PROMPT_INSTRUCT_ORDER_V1, TAVERN_PROMPT_HELPER_VARIABLE_SCOPES_V1 } from './tavern-prompt-transform-types.mjs';
/** Keep the registered order across all placements used by the batch.
 * The executor still resolves text, role and depth for each entry. */
export function selectTavernPlacementRulesV1(rules, channel, placement, isEdit = false) {
    const placements = typeof placement === 'number' ? [placement] : placement;
    return rules.filter(rule => rule.allowed && !rule.disabled && rule.findRegex
        && (!isEdit || rule.runOnEdit) && placements.some(p => rule.placement.includes(p))
        && tavernPromptRegexAppliesToChannelV1(rule, channel));
}
const names = ['user', 'char', 'group', 'charIfNotGroup', 'groupNotMuted', 'notChar', 'model'];
const dataBytes = 16_777_216, dataNodes = 131_072, dataDepth = 32;
const policySha256 = recordSha256(TAVERN_PROMPT_TRANSFORM_POLICY_V1);
const readScopes = ['card', 'chat', 'message', 'script', 'global', 'initial', 'cache', 'preset'];
const helperScopeKinds = {
    message: ['message'], chat: ['chat'], character: ['card'], preset: ['preset'], global: ['global'],
};
export class TavernPromptTransformErrorV1 extends Error {
    diagnostic;
    constructor(code, limit = null) {
        super(code);
        this.name = 'TavernPromptTransformErrorV1';
        this.diagnostic = Object.freeze({ schemaVersion: 1, code, entryKey: null, ruleId: null, macro: null, limit });
    }
}
function fail(code) { throw new TavernPromptTransformErrorV1(code); }
const object = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const hash = (x) => typeof x === 'string' && /^[0-9a-f]{64}$/.test(x);
const member = (x, choices) => typeof x === 'string' && choices.includes(x);
function exact(x, keys) {
    if (!object(x) || Object.keys(x).length !== keys.length || Object.keys(x).some(k => !keys.includes(k)))
        fail('PROMPT_TRANSFORM_SHAPE');
}
function text(x, max = 4096) {
    if (typeof x !== 'string' || x.length > max)
        fail('PROMPT_TRANSFORM_TEXT');
}
function list(x, max = LIMITS.bindings) {
    if (!Array.isArray(x) || x.length > max)
        fail('PROMPT_TRANSFORM_ARRAY_LIMIT');
}
function frozen(x) {
    if (x && typeof x === 'object') {
        for (const value of Object.values(x))
            frozen(value);
        Object.freeze(x);
    }
    return x;
}
function read(x) {
    exact(x, ['kind', 'purpose', 'scope', 'ownerId', 'key', 'present', 'versionSha256', 'valueSha256', 'entryId', 'sourcePointer']);
    if (!member(x.kind, ['variable', 'lore']) || x.purpose !== 'read' || typeof x.present !== 'boolean'
        || !hash(x.versionSha256) || !(x.present ? hash(x.valueSha256) : x.valueSha256 === null))
        fail('PROMPT_TRANSFORM_READ');
    for (const key of ['ownerId', 'key', 'entryId', 'sourcePointer'])
        if (x[key] !== null)
            text(x[key]);
    if (x.scope !== null && !member(x.scope, readScopes))
        fail('PROMPT_TRANSFORM_READ');
    if (x.kind === 'variable' && (x.scope === null || x.ownerId === null || x.entryId !== null || x.sourcePointer !== null))
        fail('PROMPT_TRANSFORM_READ');
    if (x.kind === 'lore' && (x.scope !== null || x.ownerId !== null || x.key === null))
        fail('PROMPT_TRANSFORM_READ');
}
function binding(x) {
    exact(x, ['key', 'value', 'valueSha256', 'read']);
    text(x.key, 256);
    if (!x.key || /[{}]/.test(x.key))
        fail('PROMPT_TRANSFORM_BINDING_KEY');
    read(x.read);
    if (x.value === null) {
        if (x.valueSha256 !== null || x.read.present)
            fail('PROMPT_TRANSFORM_BINDING');
    }
    else {
        text(x.value, LIMITS.inputChars);
        if (!hash(x.valueSha256) || schemaTextSha256(x.value) !== x.valueSha256
            || !x.read.present)
            fail('PROMPT_TRANSFORM_BINDING');
    }
}
function bindings(x) {
    list(x);
    const keys = new Set();
    for (const row of x) {
        binding(row);
        if (keys.has(row.key))
            fail('PROMPT_TRANSFORM_BINDING_DUPLICATE');
        keys.add(row.key);
    }
}
function validateNames(x) {
    exact(x, names);
    for (const key of names) {
        const value = x[key];
        binding(value);
        if (value.key !== key || value.value === null && key !== 'model')
            fail('PROMPT_TRANSFORM_NAMES');
    }
}
function scopeBinding(scope, allowed) {
    if (scope === null)
        return;
    exact(scope, ['scope', 'ownerId', 'versionSha256', 'values', 'valuesSha256']);
    if (!member(scope.scope, allowed) || !hash(scope.versionSha256) || !hash(scope.valuesSha256) || !object(scope.values))
        fail('PROMPT_TRANSFORM_MACRO_SNAPSHOT');
    text(scope.ownerId);
}
function macroSnapshot(x) {
    const preserveUnknown = object(x) && Object.hasOwn(x, 'preserveUnknownMacros'), deferredFamilies = object(x) && Object.hasOwn(x, 'deferredMacroFamilies'), variableScopes = object(x) && Object.hasOwn(x, 'variableScopes'), random = object(x) && Object.hasOwn(x, 'random');
    exact(x, ['schemaVersion', 'engine', 'authority', 'sourceSnapshotSha256', 'names', 'card', 'input', 'instruct', 'dynamic', 'registered',
        'localVariables', 'globalVariables', 'outlets', 'post', 'characterOverrides', ...preserveUnknown ? ['preserveUnknownMacros'] : [],
        ...variableScopes ? ['variableScopes'] : [], ...random ? ['random'] : [], ...deferredFamilies ? ['deferredMacroFamilies'] : []]);
    if (x.schemaVersion !== 1 || !member(x.engine, ['legacy', 'experimental'])
        || x.authority !== 'consumer-data-only' || !hash(x.sourceSnapshotSha256))
        fail('PROMPT_TRANSFORM_MACRO_SNAPSHOT');
    validateNames(x.names);
    binding(x.input);
    if (random) {
        exact(x.random, ['seed', 'pickSeed']);
        text(x.random.seed);
        text(x.random.pickSeed);
    }
    // A Native generated opening has no player input. The binding/read checks
    // above retain that explicit negative fact, including its null hashes.
    if (x.input.key !== 'input')
        fail('PROMPT_TRANSFORM_MACRO_SNAPSHOT');
    for (const key of ['instruct', 'dynamic', 'registered', 'localVariables', 'globalVariables', 'outlets', 'post'])
        bindings(x[key]);
    if (preserveUnknown && typeof x.preserveUnknownMacros !== 'boolean')
        fail('PROMPT_TRANSFORM_MACRO_SNAPSHOT');
    if (deferredFamilies) {
        list(x.deferredMacroFamilies, 1);
        if (x.deferredMacroFamilies.some(name => name !== 'ejs-named-queue-outlet'))
            fail('PROMPT_TRANSFORM_MACRO_SNAPSHOT');
    }
    if (variableScopes) {
        if (!object(x.variableScopes) || Object.keys(x.variableScopes).some(key => !member(key, TAVERN_PROMPT_HELPER_VARIABLE_SCOPES_V1)))
            fail('PROMPT_TRANSFORM_MACRO_SNAPSHOT');
        for (const key of TAVERN_PROMPT_HELPER_VARIABLE_SCOPES_V1)
            if (Object.hasOwn(x.variableScopes, key))
                scopeBinding(x.variableScopes[key], helperScopeKinds[key]);
    }
    if (x.card !== null) {
        bindings(x.card);
        if (x.card.length !== TAVERN_PROMPT_CARD_ORDER_V1.length
            || x.card.some((row, i) => row.key !== TAVERN_PROMPT_CARD_ORDER_V1[i] || row.value === null))
            fail('PROMPT_TRANSFORM_CARD_ORDER');
    }
    const posts = x.post;
    if (posts.some(row => !TAVERN_PROMPT_POST_ORDER_V1.includes(row.key)))
        fail('PROMPT_TRANSFORM_POST_BINDING');
    const instruct = x.instruct;
    if (instruct.some(row => !TAVERN_PROMPT_INSTRUCT_ORDER_V1.includes(row.key)))
        fail('PROMPT_TRANSFORM_INSTRUCT_BINDING');
    list(x.characterOverrides, 256);
    const overrides = new Set();
    for (const row of x.characterOverrides) {
        exact(row, ['name', 'names']);
        text(row.name);
        validateNames(row.names);
        if (overrides.has(row.name) || row.names.char.value !== row.name)
            fail('PROMPT_TRANSFORM_CHARACTER_OVERRIDE');
        overrides.add(row.name);
    }
}
function readTransformData(read) {
    try {
        return read();
    }
    catch (error) {
        if (error instanceof Error && error.message === 'SCHEMA_ARRAY_LIMIT')
            fail('PROMPT_TRANSFORM_ARRAY_LIMIT');
        fail('PROMPT_TRANSFORM_DATA_INVALID');
    }
}
function validateTransformEnvelope(input) {
    exact(input, ['schemaVersion', 'encoding', 'authority', 'sourceSnapshotSha256', 'regexDisabled', 'macros', 'rules', 'entries',
        ...object(input) && Object.hasOwn(input, 'scriptOrder') ? ['scriptOrder'] : []]);
    if (input.schemaVersion !== 1 || input.encoding !== 'owned-tavern-prompt-transform-v1'
        || input.authority !== 'consumer-data-only' || !hash(input.sourceSnapshotSha256)
        || typeof input.regexDisabled !== 'boolean')
        fail('PROMPT_TRANSFORM_INPUT');
    macroSnapshot(input.macros);
    list(input.rules, LIMITS.rules);
    list(input.entries, LIMITS.entries);
    const scriptOrder = input.scriptOrder ?? ['global', 'preset', 'scoped'];
    if (!Array.isArray(scriptOrder) || scriptOrder.length !== 3 || new Set(scriptOrder).size !== 3
        || scriptOrder.some(value => !['global', 'preset', 'scoped'].includes(String(value))))
        fail('PROMPT_TRANSFORM_RULE_ORDER');
    const ids = new Set();
    let previousOrigin = -1;
    for (const row of input.rules) {
        exact(row, ['id', 'sourcePointer', 'sourceSnapshotSha256', 'origin', 'allowed', 'disabled', 'findRegex', 'replaceString',
            'trimStrings', 'placement', 'promptOnly', 'markdownOnly', 'runOnEdit', 'minDepth', 'maxDepth', 'substituteRegex']);
        text(row.id);
        text(row.sourcePointer);
        text(row.findRegex, LIMITS.patternChars);
        // Shared catalogs include large display templates even during prompt
        // preparation. The input budget owns catalog size; Worker owns expansion.
        text(row.replaceString, LIMITS.inputChars);
        const origin = typeof row.origin === 'string' ? scriptOrder.indexOf(row.origin) : -1;
        if (!row.id || ids.has(row.id) || !hash(row.sourceSnapshotSha256) || origin < previousOrigin || origin < 0)
            fail('PROMPT_TRANSFORM_RULE_ORDER');
        ids.add(row.id);
        previousOrigin = origin;
        for (const k of ['allowed', 'disabled', 'promptOnly', 'markdownOnly', 'runOnEdit'])
            if (typeof row[k] !== 'boolean')
                fail('PROMPT_TRANSFORM_RULE');
        if (typeof row.substituteRegex !== 'number' || ![0, 1, 2].includes(row.substituteRegex))
            fail('PROMPT_TRANSFORM_SUBSTITUTE_REGEX');
        for (const k of ['minDepth', 'maxDepth'])
            if (row[k] !== null
                && (typeof row[k] !== 'number' || !Number.isFinite(row[k])))
                fail('PROMPT_TRANSFORM_DEPTH');
        list(row.placement, 7);
        if (row.placement.some(p => typeof p !== 'number' || !Number.isInteger(p) || p < 0 || p > 6))
            fail('PROMPT_TRANSFORM_PLACEMENT');
        list(row.trimStrings, 256);
        for (const trim of row.trimStrings)
            text(trim, LIMITS.replacementChars);
    }
}
function validateTransformEntries(entries, macros) {
    const keys = new Set();
    for (const row of entries) {
        exact(row, ['key', 'bookId', 'entryId', 'sourcePointer', 'sourceSnapshotSha256', 'rawText', 'storyText', 'inputText',
            'pipeline', 'channel', 'placement', 'depth', 'isEdit', 'characterOverride', 'required']);
        text(row.key);
        text(row.sourcePointer);
        for (const key of ['bookId', 'entryId', 'characterOverride'])
            if (row[key] !== null)
                text(row[key]);
        for (const key of ['rawText', 'storyText', 'inputText'])
            text(row[key], LIMITS.inputChars);
        if (!row.key || keys.has(row.key) || !hash(row.sourceSnapshotSha256)
            || !member(row.pipeline, ['macro-only', 'regex-only', 'macro-then-regex', 'regex-then-macro'])
            || !member(row.channel, ['source', 'prompt', 'display'])
            || typeof row.placement !== 'number' || !Number.isInteger(row.placement) || row.placement < 0 || row.placement > 6
            || typeof row.isEdit !== 'boolean' || typeof row.required !== 'boolean'
            || row.depth !== null && (typeof row.depth !== 'number' || !Number.isFinite(row.depth)))
            fail('PROMPT_TRANSFORM_ENTRY');
        if (row.characterOverride !== null && !macros.characterOverrides.some(o => o.name === row.characterOverride))
            fail('PROMPT_TRANSFORM_CHARACTER_OVERRIDE_MISSING');
        keys.add(row.key);
    }
}
function enforceTransformChars(chars) {
    if (chars > LIMITS.inputChars)
        throw new TavernPromptTransformErrorV1('PROMPT_TRANSFORM_LIMIT', {
            field: 'inputChars', observed: chars, maximum: LIMITS.inputChars,
        });
}
/** Descriptor clone excludes accessors/Proxies before hashing. The selected
 * Source owner remains responsible for original refs, defaults and policy. */
function admitTransformInput(value) {
    const { value: input, sha256: inputSha256 } = readTransformData(() => captureSchemaDigest(value, dataBytes, { nodes: dataNodes, depth: dataDepth }));
    validateTransformEnvelope(input);
    validateTransformEntries(input.entries, input.macros);
    const inputChars = countInputChars(input);
    enforceTransformChars(inputChars);
    return { input, inputChars, inputSha256 };
}
export function freezeTavernPromptTransformInputV1(value) {
    return admitTransformInput(value).input;
}
function current(assertCurrent) {
    const result = assertCurrent();
    if (result !== undefined)
        fail('PROMPT_TRANSFORM_ASYNC_CURRENT_ASSERTION');
}
async function runTransform(read, dependencies) {
    const assertCurrent = dependencies.assertCurrent, signal = dependencies.signal;
    if (typeof assertCurrent !== 'function')
        fail('PROMPT_TRANSFORM_CURRENT_ASSERTION_REQUIRED');
    current(assertCurrent);
    let admitted;
    try {
        admitted = read();
    }
    catch (error) {
        current(assertCurrent);
        if (error instanceof TavernPromptTransformErrorV1)
            return frozen({ kind: 'refused', diagnostics: [error.diagnostic] });
        throw error;
    }
    const { input } = admitted;
    let result;
    if (input.entries.length === 0) {
        // Full admission still covers every data cap; no entry can execute.
        result = executeTavernPromptTransformsV1(admitted);
    }
    else {
        current(assertCurrent);
        const data = dependencies.displayProvenance ? { ...admitted, displayProvenance: true } : admitted;
        // Only an empty rule registry and syntax-free consumed text avoid
        // executable work. Other pipelines retain the bounded Worker.
        const literal = input.rules.length === 0 && input.entries.every(entry => entry.pipeline === 'regex-only'
            || !entry.inputText || input.macros.engine === 'legacy' && !hasTavernPromptMacroSyntaxV1(entry.inputText));
        result = literal ? executeTavernPromptTransformsV1(data) : await boundedSTPromptTransformBatchV1(data, signal);
    }
    // Includes worker termination: a cancelled/stale invocation cannot publish
    // either a successful projection or a diagnostic from an expired selection.
    current(assertCurrent);
    if (signal?.aborted)
        return frozen({ kind: 'cancelled', diagnostics: [{
                    schemaVersion: 1, code: 'PROMPT_TRANSFORM_CANCELLED', entryKey: null, ruleId: null, macro: null, limit: null,
                }] });
    return frozen(result);
}
export function applyTavernPromptTransformsV1(value, dependencies) {
    return runTransform(() => ({ ...admitTransformInput(value), policySha256 }), dependencies);
}
/** Bind one immutable phase's Source, macro state and rule order. Each new
 * entry batch receives the same full-envelope budgets and canonical receipt. */
export function prepareTavernPromptTransformV1(context) {
    function capture() {
        const { value: input, json, nodes: baseNodes } = readTransformData(() => captureSchemaJson({ ...context, entries: [] }, dataBytes, { nodes: dataNodes, depth: dataDepth }));
        validateTransformEnvelope(input);
        const inputChars = countInputChars(input);
        // The top-level entries key precedes any author text in canonical order.
        const entriesStart = json.indexOf('"entries":[]') + '"entries":'.length;
        const prefix = Buffer.from(json.slice(0, entriesStart), 'utf8'), suffix = Buffer.from(json.slice(entriesStart + 2), 'utf8');
        // Reclaim the empty array's bytes and node for each replacement batch.
        const bytes = dataBytes - prefix.byteLength - suffix.byteLength, nodes = dataNodes - baseNodes + 1;
        return { input, inputChars, bytes, nodes, prefix, suffix };
    }
    let base;
    return (entries, dependencies) => runTransform(() => {
        const context = base ??= capture();
        const { value: rows, json } = readTransformData(() => captureSchemaJson(entries, context.bytes, { nodes: context.nodes, depth: dataDepth - 1 }));
        list(rows, LIMITS.entries);
        validateTransformEntries(rows, context.input.macros);
        const inputChars = context.inputChars + countInputChars(rows);
        enforceTransformChars(inputChars);
        const inputSha256 = createHash('sha256').update(context.prefix).update(json).update(context.suffix).digest('hex');
        return { input: Object.freeze({ ...context.input, entries: rows }), inputChars, inputSha256, policySha256 };
    }, dependencies);
}
/** Independent message projections share the rule and macro capture. Large
 * display templates become input to subsequent regexes, so count one possible
 * expansion per applicable rule when sizing a batch. Never split a message. */
export async function transformTavernRegexRowsV1(input, dependencies, registeredRuleCount = input.rules.length) {
    const { entries, ...context } = input, run = prepareTavernPromptTransformV1(context);
    const batchChars = Math.min(64_000, Math.floor(LIMITS.workChars / (2 * registeredRuleCount)));
    const projections = [], displayProvenance = [];
    let start = 0, chars = 0;
    const flush = async (end) => {
        const result = await run(start === 0 && end === entries.length ? entries : entries.slice(start, end), dependencies);
        if (result.kind !== 'transformed')
            throw Error(result.diagnostics[0]?.code ?? 'PROMPT_TRANSFORM_WORKER');
        projections.push(...result.output.entries);
        if (result.displayProvenance)
            displayProvenance.push(...result.displayProvenance);
        start = end;
        chars = 0;
    };
    const templates = entries.length > 1 && entries[0]?.channel === 'display'
        ? context.rules.filter(rule => !rule.disabled && rule.replaceString) : [];
    for (const [index, entry] of entries.entries()) {
        let cost = entry.inputText.length;
        for (const rule of templates) {
            if (!tavernPromptRegexSkipReasonV1(rule, entry.inputText, entry))
                cost += rule.replaceString.length;
        }
        if (index > start && (index - start >= 40 || chars + cost > batchChars))
            await flush(index);
        chars += cost;
    }
    if (start < entries.length)
        await flush(entries.length);
    return { entries: projections, displayProvenance };
}
/** Direct transform consumers already have the sealed projection. Selection
 * still refuses a catalog row whose transform reported deferred diagnostics. */
export function assertTavernPromptProjectionUsableV1(projection) {
    if (projection.deferredDiagnostics.length)
        fail('PROMPT_TRANSFORM_DEFERRED_ENTRY');
}
/** Data-integrity admission only. Caller's actual Source/current owner must
 * still authorize consuming the matching entry; this function cannot do so. */
export function assertTavernPromptProjectionReadyV1(projection) {
    let row;
    try {
        row = cloneSchemaData(projection, 16_777_216, { nodes: 131_072, depth: 32 });
    }
    catch {
        fail('PROMPT_TRANSFORM_PROJECTION');
    }
    if (row.schemaVersion !== 1 || row.encoding !== 'owned-tavern-prompt-projection-v1'
        || row.authority !== 'consumer-data-only' || !hash(row.batchInputSha256) || !hash(row.policySha256)
        || !hash(row.projectionSha256) || !hash(row.outputSha256) || !hash(row.inputSha256)
        || !hash(row.rawSha256) || !hash(row.storySha256) || typeof row.outputText !== 'string'
        || typeof row.rawText !== 'string' || typeof row.storyText !== 'string' || typeof row.inputText !== 'string'
        || !Array.isArray(row.deferredDiagnostics))
        fail('PROMPT_TRANSFORM_PROJECTION');
    const { projectionSha256, ...data } = row;
    if (recordSha256(data) !== projectionSha256 || schemaTextSha256(row.outputText) !== row.outputSha256
        || schemaTextSha256(row.rawText) !== row.rawSha256 || schemaTextSha256(row.storyText) !== row.storySha256
        || schemaTextSha256(row.inputText) !== row.inputSha256)
        fail('PROMPT_TRANSFORM_PROJECTION_HASH');
    assertTavernPromptProjectionUsableV1(row);
}
