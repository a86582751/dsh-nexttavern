// Generated from runtime/alpha3/src/core/tavern-mvu-schema-runner-v4.ts; edit the TypeScript source.
/** A fresh bounded guest evaluation is evidence about code and data, never a
 * Source/Native capability. Only the trusted Core supplies assets and workers. */
import { Worker } from 'node:worker_threads';
import { recordSha256 } from './roleplay-data.js';
import { cloneSchemaData, cloneSchemaEnvelopeV4, packSchemaEnvelopeV4, cloneSchemaValues, schemaTextSha256, splitSchemaEnvelopeV4, schemaSequenceItemsV4, schemaEnvelopeSequenceClonerV4, schemaEnvelopeWireSenderV4 } from './tavern-mvu-schema-data.js';
import { validateMvuExecutableProgramV4, deriveOwnedStateLoaderIdentityV4, schemaPhaseErrorPolicyForProgramV4, schemaExecutionViewV4 } from './tavern-mvu-schema-program-v4.js';
import { createSchemaMaterialBudgetV4, schemaMaterialBudgetDeltaV4, schemaRecordSha256 } from './tavern-mvu-schema-data.js';
import { MVU_SCHEMA_BOUNDS, MVU_SCHEMA_LIBRARY_PINS } from './tavern-mvu-schema-types.js';
import { validateMvuScopeReadFrameV1 } from './tavern-mvu-scope-read.js';
import { createMvuScopeViewResolverV2, validateMvuScopeReadRefV2 } from './tavern-mvu-scope-view-v2.js';
import { assertMvu196UpdateInputV1, assertMvu196UpdateProgressV1, assertMvu196ContextWritesV1 } from './tavern-mvu-update-protocol-v1.js';
const scopeInputProtocols = Object.freeze(['full-frame-v1', 'scope-ref-v2']);
function withoutMaterial(frame) {
    const { material: _material, ...rest } = frame;
    return rest;
}
const same = (a, b) => recordSha256(a) === recordSha256(b);
const diagnostic = (code) => [{ code }];
const unavailable = (code) => ({ kind: 'unavailable', diagnostics: diagnostic(code) });
const cancelled = (cause) => ({ kind: 'cancelled', diagnostics: [{ code: 'SCHEMA_CANCELLED' },
        ...cause?.diagnostics.filter(item => item.code !== 'SCHEMA_CANCELLED') ?? []] });
const evaluationBytes = MVU_SCHEMA_BOUNDS.inputBytes + MVU_SCHEMA_BOUNDS.outputBytes + 4096;
const phaseRecordBytes = MVU_SCHEMA_BOUNDS.inputBytes + MVU_SCHEMA_BOUNDS.outputBytes + 4096;
// One deadline covers parsing, replay and the first live phase. A long
// branch can contain hundreds of independent closure changes. Allow 100 ms
// per historical record, at most 45 s extra, without renewing on each ACK.
// Guest CPU, job, parent phase and cancellation budgets are independent.
const coldReplayDeadlineMs = 15000;
const coldHistoryAllowanceMs = (steps) => Math.min(45000, steps * 100);
const evaluationBounds = { nodes: MVU_SCHEMA_BOUNDS.evaluationNodes, depth: MVU_SCHEMA_BOUNDS.evaluationDepth };
const hash = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const identifier = (value) => typeof value === 'string' && value.length > 0 && value.length <= 256;
function traceRecord(step, ordinal, previous, output) {
    const body = { ordinal, eventId: step.eventId, frame: step.frame, previousStepSha256: previous, output };
    return { ordinal, eventId: step.eventId, previousStepSha256: previous, output,
        frameSha256: schemaRecordSha256(step.frame), stepSha256: schemaRecordSha256(body) };
}
function exact(value, keys) {
    if (!same(Object.keys(value).sort(), [...keys].sort()))
        throw Error('SCHEMA_DATA_INVALID');
}
function implementation(value) {
    if (!value || typeof value.id !== 'string' || !/^[A-Za-z0-9._-]{1,128}$/.test(value.id)
        || !Number.isSafeInteger(value.version) || value.version < 1
        || typeof value.implementationSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(value.implementationSha256)) {
        throw Error('SCHEMA_IMPLEMENTATION_UNAVAILABLE');
    }
}
export function validateSchemaEvaluationInputV4(input, program) {
    return evaluationInputData(cloneSchemaData(input, MVU_SCHEMA_BOUNDS.inputBytes), program);
}
function evaluationInputData(value, program) {
    const references = value.encoding === 'native-mvu-author-schema-phase-input-v4-scope-ref-v2';
    exact(value, ['schemaVersion', 'encoding', 'errorPolicy', 'phase', 'base', 'values',
        'context', references ? 'scopeReadRef' : 'scopeReadFrame', 'clockEpochMs', 'randomSeed',
        ...(Object.hasOwn(value, 'update') ? ['update'] : [])]);
    const object = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
    if (value.schemaVersion !== 4 || !references && value.encoding !== 'native-mvu-author-schema-phase-input-v4'
        || !['atomic-refusal', 'registered-command-policy-v1', 'update-batch-atomic-v1'].includes(value.errorPolicy)
        || !['initialization', 'manual-replacement', 'external-pack-replacement', 'update-core'].includes(value.phase)
        || value.base !== null && !object(value.base) || !object(value.values) || !object(value.context)
        || !Number.isSafeInteger(value.clockEpochMs)
        || typeof value.randomSeed !== 'string' || !value.randomSeed.length || value.randomSeed.length > 256)
        throw Error('SCHEMA_INPUT_INVALID');
    if (value.phase === 'update-core') {
        assertMvu196UpdateInputV1(value.update);
    }
    else if (Object.hasOwn(value, 'update'))
        throw Error('SCHEMA_INPUT_INVALID');
    value.values = cloneSchemaValues(value.values);
    if (value.base !== null)
        value.base = cloneSchemaValues(value.base);
    if (Object.hasOwn(value.context, 'stat_data'))
        throw Error('SCHEMA_CONTEXT_INVALID');
    if (value.encoding === 'native-mvu-author-schema-phase-input-v4-scope-ref-v2') {
        value.scopeReadRef = validateMvuScopeReadRefV2(value.scopeReadRef);
    }
    else
        value.scopeReadFrame = validateMvuScopeReadFrameV1(value.scopeReadFrame);
    if (program && value.errorPolicy !== schemaPhaseErrorPolicyForProgramV4(program))
        throw Error('SCHEMA_INPUT_POLICY_MISMATCH');
    return value;
}
export function schemaPhaseScopeFromLoadV4(load) {
    return load.encoding === 'native-mvu-author-schema-realm-load-v4-scope-ref-v2'
        ? { encoding: 'native-mvu-author-schema-phase-input-v4-scope-ref-v2', scopeReadRef: load.scopeReadRef }
        : { encoding: 'native-mvu-author-schema-phase-input-v4', scopeReadFrame: load.scopeReadFrame };
}
/** Correlate a decoded V2 view with its actual compiler program, never with a
 * caller's replacement frame hash. Core remains the current publication owner. */
export function validateSchemaScopeProgramViewV2(program, view, scopedScripts, binding, load = false) {
    if (view.source.importId !== program.source.importId || view.source.rawSha256 !== program.source.sourceSha256
        || binding && view.source.sessionId !== binding.ownerSessionId
        || load && view.source.sourceSnapshotSha256 !== program.source.sourceSnapshotSha256)
        throw Error('SCHEMA_SCOPE_BINDING_MISMATCH');
    const scripts = schemaExecutionViewV4(program).scripts, byId = new Map(scripts.map(item => [item.identity, item])), matches = new Set();
    for (const scoped of scopedScripts) {
        const script = byId.get(scoped.scriptId);
        if (!script || script.pointer !== scoped.pointer || script.sourceSha256 !== scoped.sourceSha256)
            throw Error('SCHEMA_SCOPE_SCRIPT_MISMATCH');
        matches.add(scoped.scriptId);
    }
    if (scripts.some(item => item.enabled && !matches.has(item.identity)))
        throw Error('SCHEMA_SCOPE_SCRIPT_MISMATCH');
}
/** Pure correlations only. The enclosing Core owner must still prove the cut,
 * mutable snapshot and each published-state reference against Native facts. */
export function validateSchemaScopeProgramFrameV4(program, scope, binding, load = false) {
    if (scope.source.importId !== program.source.importId || scope.source.rawSha256 !== program.source.sourceSha256
        || binding && (scope.source.sessionId !== binding.ownerSessionId || scope.sourceNativeCutSha256 !== binding.sourceNativeCutSha256)
        || load && scope.source.sourceSnapshotSha256 !== program.source.sourceSnapshotSha256) {
        throw Error('SCHEMA_SCOPE_BINDING_MISMATCH');
    }
    const matches = new Set();
    const { scripts } = schemaExecutionViewV4(program);
    for (const scoped of scope.scripts) {
        const script = scripts.find(item => item.pointer === scoped.pointer && item.sourceSha256 === scoped.sourceSha256);
        if (!script || script.identity !== scoped.scriptId || matches.has(script.identity))
            throw Error('SCHEMA_SCOPE_SCRIPT_MISMATCH');
        matches.add(script.identity);
    }
    if (scripts.some(script => script.enabled && !matches.has(script.identity)))
        throw Error('SCHEMA_SCOPE_SCRIPT_MISMATCH');
}
/** Optional input correlates a stored output with its exact completed phase.
 * Journal reads accept only the explicit schema, atomic update and scope refusals. */
export function validateSchemaGuestOutputV4(raw, input) {
    const output = parseGuestOutputV4(raw);
    if (input)
        assertOutputInputBindingsV4(output, input);
    return output;
}
function parseGuestOutputV4(raw) {
    const output = cloneSchemaData(raw, MVU_SCHEMA_BOUNDS.outputBytes);
    const wire = ['schemaVersion', 'encoding', 'errorPolicy', 'executionPlanSha256'];
    if (!output || output.schemaVersion !== 4 || output.encoding !== 'native-mvu-author-schema-phase-output-v4'
        || !['atomic-refusal', 'registered-command-policy-v1', 'update-batch-atomic-v1'].includes(output.errorPolicy)
        || !hash(output.executionPlanSha256)) {
        throw Error('SCHEMA_OUTPUT_INVALID');
    }
    parseOutputBodyV4(output, wire, output.errorPolicy);
    return output;
}
function parseOutputBodyV4(output, wire, errorPolicy) {
    if (output.kind === 'accepted') {
        exact(output, [...wire, 'kind', 'values', 'context', 'registrations',
            ...(Object.hasOwn(output, 'contextWrites') ? ['contextWrites'] : []),
            ...(Object.hasOwn(output, 'update') ? ['update'] : [])]);
        if (!output.values || typeof output.values !== 'object' || Array.isArray(output.values)
            || !Number.isSafeInteger(output.registrations) || output.registrations < 0 || output.registrations > MVU_SCHEMA_BOUNDS.scripts) {
            throw Error('SCHEMA_OUTPUT_INVALID');
        }
        output.values = cloneSchemaValues(output.values);
        if (!output.context || typeof output.context !== 'object' || Array.isArray(output.context)
            || Object.hasOwn(output.context, 'stat_data'))
            throw Error('SCHEMA_CONTEXT_INVALID');
        if ('contextWrites' in output)
            assertMvu196ContextWritesV1(output.contextWrites);
        if (Object.hasOwn(output, 'update'))
            assertMvu196UpdateProgressV1(output.update);
    }
    else if (output.kind === 'refused') {
        exact(output, [...wire, 'kind', 'diagnostics']);
        if (!Array.isArray(output.diagnostics))
            throw Error('SCHEMA_OUTPUT_INVALID');
        for (const diagnostic of output.diagnostics) {
            parseSchemaDiagnosticV4(diagnostic);
            if (diagnostic.code === 'SCHEMA_UPDATE_BATCH_VALIDATION_FAILED'
                && errorPolicy !== 'update-batch-atomic-v1')
                throw Error('SCHEMA_OUTPUT_INVALID');
        }
    }
    else
        throw Error('SCHEMA_OUTPUT_INVALID');
}
/** Unregistered trials have no execution receipt or durable program identity. */
export function validateUnregisteredTrialOutputV4(raw, input) {
    const output = cloneSchemaData(raw, MVU_SCHEMA_BOUNDS.outputBytes);
    if (!output || typeof output !== 'object')
        throw Error('SCHEMA_OUTPUT_INVALID');
    parseOutputBodyV4(output, [], 'atomic-refusal');
    assertOutputInputBindingsV4(output, input);
    if (output.kind === 'accepted' && output.registrations !== 0)
        throw Error('SCHEMA_REGISTRATION_INVALID');
    return output;
}
function publicTrialOutput(output) {
    if (output.kind === 'refused')
        return { kind: 'refused', diagnostics: output.diagnostics };
    return { kind: 'accepted', values: output.values, context: output.context, registrations: output.registrations,
        ...output.update ? { update: output.update } : {} };
}
function parseSchemaDiagnosticV4(item) {
    const index = (value) => Number.isSafeInteger(value) && typeof value === 'number' && value >= 0 && value < MVU_SCHEMA_BOUNDS.scripts;
    if (item.code === 'SCHEMA_SCOPE_READ_FAILED') {
        exact(item, ['code', 'scriptPointer', 'readCode']);
        if (typeof item.scriptPointer !== 'string'
            || Buffer.byteLength(item.scriptPointer, 'utf8') > 4096 || item.scriptPointer !== '' && !item.scriptPointer.startsWith('/')
            || typeof item.readCode !== 'string' || !(/^(?:SCHEMA_|SCOPE_READ_)[A-Z_]+$/.test(item.readCode)
            || ['SCOPE_SOURCE_UNAVAILABLE', 'MESSAGE_STATE_UNAVAILABLE'].includes(item.readCode)))
            throw Error('SCHEMA_OUTPUT_INVALID');
    }
    else if (item.code === 'SCHEMA_UPDATE_COMPUTATION_FAILED') {
        exact(item, ['code', 'commandIndex', 'message']);
        if (!Number.isSafeInteger(item.commandIndex) || item.commandIndex < 0 || typeof item.message !== 'string')
            throw Error('SCHEMA_OUTPUT_INVALID');
    }
    else if (item.code === 'SCHEMA_UPDATE_BATCH_VALIDATION_FAILED' || item.code === 'SCHEMA_VALIDATION_FAILED') {
        exact(item, ['code', 'registrationIndex']);
        if (!index(item.registrationIndex))
            throw Error('SCHEMA_OUTPUT_INVALID');
    }
    else
        throw Error('SCHEMA_OUTPUT_INVALID');
}
function assertOutputInputBindingsV4(output, input) {
    if (output.kind === 'accepted') {
        if (input.phase === 'update-core') {
            if (!input.update || !output.update || input.update.updateId !== output.update.updateId)
                throw Error('SCHEMA_OUTPUT_INVALID');
            if (output.update.kind !== 'complete' && output.update.yieldOrdinal !==
                (input.update.encoding === 'native-mvu-196-update-start-v1' ? 0 : input.update.yieldOrdinal + 1))
                throw Error('SCHEMA_OUTPUT_INVALID');
        }
        else if (Object.hasOwn(output, 'update'))
            throw Error('SCHEMA_OUTPUT_INVALID');
        return;
    }
    for (const item of output.diagnostics) {
        if (item.code === 'SCHEMA_SCOPE_READ_FAILED') {
            if (input.encoding === 'native-mvu-author-schema-phase-input-v4'
                && !input.scopeReadFrame.scripts.some(script => script.pointer === item.scriptPointer))
                throw Error('SCHEMA_OUTPUT_INVALID');
        }
        else if (item.code === 'SCHEMA_UPDATE_COMPUTATION_FAILED' || item.code === 'SCHEMA_UPDATE_BATCH_VALIDATION_FAILED') {
            if (input.phase !== 'update-core')
                throw Error('SCHEMA_OUTPUT_INVALID');
        }
        else if (item.code === 'SCHEMA_VALIDATION_FAILED'
            && !['initialization', 'manual-replacement', 'update-core'].includes(input.phase))
            throw Error('SCHEMA_OUTPUT_INVALID');
    }
}
/** Reading data does not authorize 0REG. Every current capture and historical
 * replay must additionally bind this envelope to its actual validated program. */
export function validateSchemaGuestOutputForProgramV4(raw, program, input) {
    return validateSchemaGuestOutputForParsedProgramV4(raw, validateMvuExecutableProgramV4(program), input);
}
/** The runner's request parser owns the program before its private worker runs.
 * Fresh guest bytes still need the same output grammar and program joins. */
export function validateSchemaGuestOutputForParsedProgramV4(raw, actual, input) {
    const output = parseGuestOutputV4(raw);
    assertSchemaGuestOutputBindingsV4(output, actual, input);
    return output;
}
/** The record parser owns output DATA. These joins consume its typed result
 * and correlate the actual program and phase without re-reading either fact. */
export function assertSchemaGuestOutputBindingsV4(output, actual, input) {
    if (input)
        assertOutputInputBindingsV4(output, input);
    if (output.executionPlanSha256 !== actual.executionPlan.executionPlanSha256)
        throw Error('SCHEMA_OUTPUT_PLAN_MISMATCH');
    const policy = schemaPhaseErrorPolicyForProgramV4(actual);
    if (output.errorPolicy !== policy || input && input.errorPolicy !== policy)
        throw Error('SCHEMA_OUTPUT_POLICY_MISMATCH');
    const { stateOnly, enabledServerSchema } = schemaExecutionViewV4(actual);
    if (input?.encoding === 'native-mvu-author-schema-phase-input-v4-scope-ref-v2' && output.kind === 'refused') {
        for (const item of output.diagnostics)
            if (item.code === 'SCHEMA_SCOPE_READ_FAILED'
                && !schemaExecutionViewV4(actual).scripts.some(script => script.pointer === item.scriptPointer))
                throw Error('SCHEMA_OUTPUT_INVALID');
    }
    if (output.kind === 'accepted') {
        const validRegistrations = stateOnly ? output.registrations === 0 :
            enabledServerSchema > 0 && output.registrations >= enabledServerSchema;
        if (!validRegistrations)
            throw Error('SCHEMA_REGISTRATION_MISSING');
    }
    else
        for (const item of output.diagnostics) {
            if (stateOnly && item.code !== 'SCHEMA_SCOPE_READ_FAILED')
                throw Error('SCHEMA_OUTPUT_INVALID');
        }
}
function outputData(json) {
    if (typeof json !== 'string' || Buffer.byteLength(json, 'utf8') > MVU_SCHEMA_BOUNDS.outputBytes)
        throw Error('SCHEMA_OUTPUT_LIMIT');
    // The private worker checked fresh guest semantics before emitting these
    // isolated JSON bytes. Parent decoding does not re-own that validation.
    return JSON.parse(json);
}
function workerMessageData(message) {
    if (message && typeof message === 'object' && Object.getOwnPropertyDescriptor(message, 'json')) {
        const parts = splitSchemaEnvelopeV4(message, ['json'], 4096), json = parts.fields.json;
        if (typeof json !== 'string' || Buffer.byteLength(json, 'utf8') > MVU_SCHEMA_BOUNDS.outputBytes)
            throw Error('SCHEMA_OUTPUT_LIMIT');
        return { ...parts.header, json };
    }
    return cloneSchemaData(message, MVU_SCHEMA_BOUNDS.outputBytes);
}
function traceHeaderData(header) {
    exact(header, ['schemaVersion', 'encoding', 'realmEpoch', 'loadFrame', 'prefix', 'requestedStep']);
    if (header.schemaVersion !== 4 || !['native-mvu-author-schema-trace-input-v4',
        'native-mvu-author-schema-trace-input-v4-scope-ref-v2'].includes(header.encoding)
        || !hash(header.realmEpoch))
        throw Error('SCHEMA_TRACE_INPUT_INVALID');
}
function traceFrameBindingData(frame) {
    if (!identifier(frame.ownerSessionId) || !hash(frame.sourceNativeCutSha256)
        || !frame.material || typeof frame.material !== 'object' || Array.isArray(frame.material))
        throw Error('SCHEMA_TRACE_FRAME_INVALID');
}
function traceFrameData(program, frame) {
    exact(frame, ['ownerSessionId', 'sourceNativeCutSha256', 'material', 'input']);
    traceFrameBindingData(frame);
    frame.input = evaluationInputData(frame.input, program);
    if (frame.input.encoding === 'native-mvu-author-schema-phase-input-v4')
        validateSchemaScopeProgramFrameV4(program, frame.input.scopeReadFrame, frame);
    else if (frame.input.scopeReadRef.sourceNativeCutSha256 !== frame.sourceNativeCutSha256)
        throw Error('SCHEMA_SCOPE_BINDING_MISMATCH');
}
function requestedStepData(program, step, hasEvent) {
    exact(step, ['eventId', 'frame']);
    if (!identifier(step.eventId) || hasEvent(step.eventId))
        throw Error('SCHEMA_TRACE_EVENT_INVALID');
    traceFrameData(program, step.frame);
}
function traceInputData(program, input, deadline, ownedParts, budget) {
    // History is a sequence of independently bounded phase records. It is not
    // one new guest input, and must not consume a single phase's DATA budget.
    const parts = ownedParts ?? splitSchemaEnvelopeV4(input, ['loadFrame', 'prefix', 'requestedStep'], 4096);
    traceHeaderData(parts.header);
    const cloneFrame = schemaEnvelopeSequenceClonerV4(budget);
    const value = { ...parts.header, loadFrame: cloneFrame(parts.fields.loadFrame, MVU_SCHEMA_BOUNDS.inputBytes),
        requestedStep: cloneFrame(parts.fields.requestedStep, MVU_SCHEMA_BOUNDS.inputBytes), prefix: [] };
    const load = value.loadFrame;
    const references = value.encoding === 'native-mvu-author-schema-trace-input-v4-scope-ref-v2';
    const referenceLoad = load.encoding === 'native-mvu-author-schema-realm-load-v4-scope-ref-v2';
    exact(load, ['schemaVersion', 'ownerSessionId', 'sourceNativeCutSha256', 'material', 'values', 'context',
        ...referenceLoad ? ['encoding', 'scopeReadRef'] : ['scopeReadFrame'], 'clockEpochMs', 'randomSeed']);
    traceFrameBindingData(load);
    if (load.schemaVersion !== 4 || referenceLoad && !references) {
        throw Error('SCHEMA_TRACE_FRAME_INVALID');
    }
    const initial = evaluationInputData({ schemaVersion: 4, ...schemaPhaseScopeFromLoadV4(load),
        errorPolicy: schemaPhaseErrorPolicyForProgramV4(program),
        phase: 'initialization', base: null, values: load.values,
        context: load.context, clockEpochMs: load.clockEpochMs, randomSeed: load.randomSeed }, program);
    load.values = initial.values;
    load.context = initial.context;
    if (initial.encoding === 'native-mvu-author-schema-phase-input-v4') {
        load.scopeReadFrame = initial.scopeReadFrame;
        validateSchemaScopeProgramFrameV4(program, initial.scopeReadFrame, load, true);
    }
    else {
        load.scopeReadRef = initial.scopeReadRef;
        if (initial.scopeReadRef.sourceNativeCutSha256 !== load.sourceNativeCutSha256)
            throw Error('SCHEMA_SCOPE_BINDING_MISMATCH');
    }
    const ids = new Set();
    const loadAnchorSha256 = schemaRecordSha256({ programSha256: program.programSha256, realmEpoch: value.realmEpoch, loadFrame: load });
    let previous = loadAnchorSha256;
    const prefix = [];
    const history = schemaSequenceItemsV4(parts.fields.prefix);
    if (deadline !== undefined)
        deadline += coldHistoryAllowanceMs(history.length);
    for (const [index, raw] of history.entries()) {
        if (deadline !== undefined && performance.now() >= deadline)
            throw Error('SCHEMA_COLD_REPLAY_TIMEOUT');
        const row = splitSchemaEnvelopeV4(raw, ['frame', 'output'], 4096);
        const step = { ...row.header, frame: cloneFrame(row.fields.frame, MVU_SCHEMA_BOUNDS.inputBytes),
            output: row.fields.output };
        exact(step, ['eventId', 'frame', 'ordinal', 'previousStepSha256', 'output', 'stepSha256']);
        if (!identifier(step.eventId) || ids.has(step.eventId) || step.ordinal !== index + 1 || step.previousStepSha256 !== previous
            || !hash(step.stepSha256))
            throw Error('SCHEMA_TRACE_PREFIX_INVALID');
        ids.add(step.eventId);
        traceFrameData(program, step.frame);
        if (!references && step.frame.input.encoding === 'native-mvu-author-schema-phase-input-v4-scope-ref-v2')
            throw Error('SCHEMA_TRACE_INPUT_INVALID');
        step.output = validateSchemaGuestOutputForParsedProgramV4(step.output, program, step.frame.input);
        const { stepSha256, ...body } = step;
        if (schemaRecordSha256(body) !== stepSha256)
            throw Error('SCHEMA_TRACE_PREFIX_INVALID');
        previous = stepSha256;
        prefix.push(step);
    }
    value.prefix = prefix;
    requestedStepData(program, value.requestedStep, eventId => ids.has(eventId));
    if (!references && value.requestedStep.frame.input.encoding === 'native-mvu-author-schema-phase-input-v4-scope-ref-v2') {
        throw Error('SCHEMA_TRACE_INPUT_INVALID');
    }
    return { input: value, loadAnchorSha256, budget, deadline: deadline ?? Infinity };
}
export function validateSchemaTraceInputV4(program, input) {
    return traceInputData(program, input).input;
}
const safeCode = (code, fallback) => typeof code === 'string' && /^SCHEMA_[A-Z_]+$/.test(code) ? code : fallback;
function scopeTransportV2(program, binding, realmEpoch) {
    let resolver, baseKey;
    return {
        capture(input, frame, load = false) {
            if (!input.scopeReadRef)
                return;
            if (!binding)
                throw Error('SCHEMA_SCOPE_REFERENCE_READER_REQUIRED');
            const reference = input.scopeReadRef;
            const key = JSON.stringify([reference.baseRef.ownerSessionId, reference.baseRef.key, reference.baseRef.sha256]);
            if (baseKey !== key) {
                // A child Source owns a new base after its ancestor's proved prefix.
                // Keep the JS realm; only this phase's closed scope view changes.
                resolver = createMvuScopeViewResolverV2({ read: binding.read });
                baseKey = key;
            }
            if (frame && frame.sourceNativeCutSha256 !== reference.sourceNativeCutSha256)
                throw Error('SCHEMA_SCOPE_BINDING_MISMATCH');
            const resolved = resolver.resolve(reference);
            if (realmEpoch !== undefined && resolved.realmEpoch !== realmEpoch)
                throw Error('SCHEMA_SCOPE_BINDING_MISMATCH');
            if (program)
                validateSchemaScopeProgramViewV2(program, resolved.view, resolved.scripts(), frame, load);
            return resolved.readObjects;
        },
        dispose() { resolver = undefined; baseKey = undefined; },
    };
}
export function createMvuSchemaRunnerV4(deps) {
    // No guest or persisted program can choose the worker path or library bytes.
    const workerUrl = new URL(deps.workerUrl ?? new URL('./tavern-mvu-schema-worker-v4.mjs', import.meta.url));
    const identity = Object.freeze(cloneSchemaData(deps.identity, 4096));
    const bridge = Object.freeze(cloneSchemaData(deps.bridge, 4096));
    const stateLoader = Object.freeze(cloneSchemaData(deps.stateLoader, 4096));
    const libraries = cloneSchemaData(deps.libraries, MVU_SCHEMA_BOUNDS.programBytes);
    const libraryIdentities = [];
    let availability;
    try {
        implementation(identity);
        implementation(bridge);
        implementation(stateLoader);
        if (workerUrl.protocol !== 'file:')
            throw Error('SCHEMA_WORKER_UNAVAILABLE');
        exact(identity, ['id', 'version', 'implementationSha256', 'quickjsVersion']);
        exact(bridge, ['id', 'version', 'implementationSha256']);
        exact(stateLoader, ['id', 'version', 'implementationSha256']);
        if (!same(stateLoader, deriveOwnedStateLoaderIdentityV4(bridge)))
            throw Error('SCHEMA_STATE_LOADER_UNAVAILABLE');
        if (identity.quickjsVersion !== '0.32.0' || identity.version !== 4 || bridge.version !== 4)
            throw Error('SCHEMA_IMPLEMENTATION_UNAVAILABLE');
        if (libraries.length !== 3 || new Set(libraries.map(library => library.kind)).size !== 3)
            throw Error('SCHEMA_LIBRARY_UNAVAILABLE');
        for (const library of libraries) {
            exact(library, ['kind', 'packageName', 'version', 'bundleSha256', 'globalName', 'code']);
            const pin = MVU_SCHEMA_LIBRARY_PINS[library.kind];
            if (!pin || library.kind === 'mvu-196' || library.packageName !== pin.packageName || library.version !== pin.version || library.globalName !== pin.globalName
                || schemaTextSha256(library.code) !== library.bundleSha256)
                throw Error('SCHEMA_LIBRARY_UNAVAILABLE');
            const { code: _code, ...libraryIdentity } = library;
            libraryIdentities.push(libraryIdentity);
        }
    }
    catch (error) {
        availability = safeCode(error instanceof Error ? error.message : undefined, 'SCHEMA_IMPLEMENTATION_UNAVAILABLE');
    }
    let disposed = false;
    let disposal;
    const active = new Map();
    function preflight(signal) {
        if (disposed)
            return unavailable('SCHEMA_RUNNER_DISPOSED');
        if (signal?.aborted)
            return cancelled();
        if (availability)
            return unavailable(availability);
        if (active.size >= 4)
            return unavailable('SCHEMA_RUNNER_BUSY');
    }
    function programData(program) {
        const frozenProgram = validateMvuExecutableProgramV4(program);
        programBindings(frozenProgram);
        return frozenProgram;
    }
    function programBindings(program) {
        if (program.compiler.version !== 4)
            throw Error('SCHEMA_IMPLEMENTATION_UNAVAILABLE');
        if (!same(program.bridge, bridge))
            throw Error('SCHEMA_BRIDGE_UNAVAILABLE');
        if (!same(program.stateLoader, stateLoader))
            throw Error('SCHEMA_STATE_LOADER_UNAVAILABLE');
        if (!same(program.libraries, libraryIdentities))
            throw Error('SCHEMA_LIBRARY_UNAVAILABLE');
    }
    function packWorkerRequest(request) {
        const stateOnly = schemaExecutionViewV4(request.program).stateOnly;
        const program = stateOnly ? { ...request.program, source: withoutMaterial(request.program.source) } : request.program;
        let payload = { ...request, program, libraries };
        if (stateOnly && 'trace' in request) {
            const trace = request.trace;
            payload = { ...request, program, libraries, trace: { ...trace, loadFrame: withoutMaterial(trace.loadFrame),
                    prefix: trace.prefix.map(step => ({ ...step, frame: withoutMaterial(step.frame) })),
                    requestedStep: { ...trace.requestedStep, frame: withoutMaterial(trace.requestedStep.frame) } } };
        }
        return packSchemaEnvelopeV4(payload, 2 * MVU_SCHEMA_BOUNDS.programBytes + MVU_SCHEMA_BOUNDS.inputBytes, evaluationBounds);
    }
    async function executeWorker(request, signal, scopeObjects) {
        // The caller preflights before synchronous parsing, then reaches this
        // worker start without yielding. It owns admission for the same state.
        let wire;
        try {
            const packed = packWorkerRequest(request);
            wire = scopeObjects ? { kind: 'scope-reference-request-v2', request: packed, scopeObjects } : packed;
        }
        catch {
            return unavailable('SCHEMA_WORKER_UNAVAILABLE');
        }
        let worker;
        deps.beforeWorkerLoad?.();
        try {
            worker = new Worker(workerUrl, { workerData: wire, env: { TZ: 'UTC' }, resourceLimits: { maxOldGenerationSizeMb: 256, stackSizeMb: 4 } });
        }
        catch {
            return unavailable('SCHEMA_WORKER_UNAVAILABLE');
        }
        const closed = Promise.withResolvers();
        const execute = async () => {
            try {
                const result = await new Promise(resolve => {
                    let settled = false;
                    const finish = (value) => {
                        if (settled)
                            return;
                        settled = true;
                        clearTimeout(timer);
                        signal?.removeEventListener('abort', abort);
                        resolve(value);
                    };
                    const abort = () => finish(cancelled());
                    const timer = setTimeout(() => finish(unavailable('SCHEMA_HARD_TIMEOUT')), MVU_SCHEMA_BOUNDS.parentDeadlineMs);
                    active.set(worker, { finish: () => finish(unavailable('SCHEMA_RUNNER_DISPOSED')), closed: closed.promise });
                    signal?.addEventListener('abort', abort, { once: true });
                    worker.once('message', (message) => {
                        try {
                            const value = workerMessageData(message);
                            if (value.kind === 'output' || value.kind === 'trace-output' || value.kind === 'next-output')
                                exact(value, ['kind', 'json']);
                            else {
                                exact(value, ['kind', 'code']);
                                if (value.kind !== 'unavailable' || !/^SCHEMA_[A-Z_]+$/.test(value.code))
                                    throw Error();
                            }
                            finish(value);
                        }
                        catch {
                            finish(unavailable('SCHEMA_WORKER_OUTPUT_INVALID'));
                        }
                    });
                    worker.once('error', () => finish(unavailable('SCHEMA_WORKER_UNAVAILABLE')));
                    worker.once('exit', () => finish(unavailable('SCHEMA_WORKER_EXIT')));
                    if (signal?.aborted)
                        abort();
                    if (disposed)
                        finish(unavailable('SCHEMA_RUNNER_DISPOSED'));
                });
                if (signal?.aborted)
                    return cancelled();
                if (disposed)
                    return unavailable('SCHEMA_RUNNER_DISPOSED');
                return result;
            }
            finally {
                try {
                    await worker.terminate();
                }
                finally {
                    active.delete(worker);
                    closed.resolve();
                }
            }
        };
        const outcome = await execute().catch(() => unavailable('SCHEMA_WORKER_CLEANUP'));
        // The VM must actually terminate before its output can be used. Stop or
        // disposal during cleanup invalidates an already received guest message.
        return signal?.aborted ? cancelled() : disposed ? unavailable('SCHEMA_RUNNER_DISPOSED') : outcome;
    }
    async function evaluate(program, input, signal, scopeBinding) {
        const blocked = preflight(signal);
        if (blocked)
            return blocked;
        let frozenProgram, frozenInput;
        let scopeObjects;
        try {
            frozenProgram = programData(program);
            frozenInput = validateSchemaEvaluationInputV4(input, frozenProgram);
            if (frozenInput.encoding === 'native-mvu-author-schema-phase-input-v4')
                validateSchemaScopeProgramFrameV4(frozenProgram, frozenInput.scopeReadFrame);
            else {
                const transport = scopeTransportV2(frozenProgram, scopeBinding);
                try {
                    scopeObjects = transport.capture(frozenInput);
                }
                finally {
                    transport.dispose();
                }
            }
        }
        catch (error) {
            return unavailable(safeCode(error instanceof Error ? error.message : undefined, 'SCHEMA_INPUT_INVALID'));
        }
        const result = await executeWorker({ program: frozenProgram, input: frozenInput }, signal, scopeObjects);
        if (signal?.aborted)
            return cancelled();
        if (disposed)
            return unavailable('SCHEMA_RUNNER_DISPOSED');
        if ('diagnostics' in result)
            return result;
        let output;
        if (result.kind === 'output') {
            try {
                output = outputData(result.json);
            }
            catch (error) {
                return unavailable(safeCode(error instanceof Error ? error.message : undefined, 'SCHEMA_OUTPUT_INVALID'));
            }
        }
        else if (result.kind === 'unavailable')
            return unavailable(result.code);
        else
            return unavailable('SCHEMA_WORKER_OUTPUT_INVALID');
        const body = { schemaVersion: 4, encoding: 'native-mvu-author-schema-evaluation-v4',
            programSha256: frozenProgram.programSha256, runner: identity, input: frozenInput, inputSha256: recordSha256(frozenInput), output };
        try {
            return { kind: 'evaluated', evaluation: cloneSchemaData({ ...body, evaluationSha256: recordSha256(body) }, evaluationBytes, evaluationBounds) };
        }
        catch {
            return unavailable('SCHEMA_EVALUATION_LIMIT');
        }
    }
    async function evaluateTrace(program, input, signal, scopeBinding) {
        const deadline = performance.now() + coldReplayDeadlineMs;
        const blocked = preflight(signal);
        if (blocked)
            return blocked;
        let frozenProgram, frozenInput, parsed;
        try {
            frozenProgram = programData(program);
            parsed = traceInputData(frozenProgram, input, deadline);
            frozenInput = parsed.input;
        }
        catch (error) {
            return unavailable(safeCode(error instanceof Error ? error.message : undefined, 'SCHEMA_TRACE_INPUT_INVALID'));
        }
        const result = await openLiveRun(frozenProgram, frozenInput, signal, true, parsed, deadline, true, scopeBinding);
        if (result.kind !== 'opened-manual-run')
            return result;
        try {
            await result.run.close();
            if (signal?.aborted)
                return cancelled();
            if (disposed)
                return unavailable('SCHEMA_RUNNER_DISPOSED');
            // Every historical output was just checked in the actual realm. Reuse
            // those owned records rather than returning and reparsing all guest JSON.
            const records = frozenInput.prefix.map(({ frame, ...record }) => ({ ...record, frameSha256: schemaRecordSha256(frame) }));
            records.push(result.record);
            const body = { schemaVersion: 4, encoding: 'native-mvu-author-schema-trace-evaluation-v4',
                programSha256: frozenProgram.programSha256, runner: identity, input: frozenInput, inputSha256: schemaRecordSha256(frozenInput), records };
            const evaluation = { ...body, evaluationSha256: schemaRecordSha256(body) };
            if (performance.now() >= parsed.deadline)
                return unavailable('SCHEMA_COLD_REPLAY_TIMEOUT');
            return { kind: 'evaluated-trace', evaluation };
        }
        catch (error) {
            return unavailable(safeCode(error instanceof Error ? error.message : undefined, 'SCHEMA_TRACE_OUTPUT_INVALID'));
        }
    }
    let hotRun, hotBusy = false;
    // One parked realm per runner. Only the exact checked continuation may use
    // its closures; a fork, retry or changed Source/load identity starts cold.
    function evaluateNext(program, input, signal) {
        return evaluateNextInput(program, input, signal);
    }
    async function evaluateNextInput(program, input, signal, reader, scopeBinding) {
        const deadline = performance.now() + coldReplayDeadlineMs;
        const blocked = preflight(signal);
        if (blocked)
            return blocked;
        if (hotBusy)
            return unavailable('SCHEMA_RUNNER_BUSY');
        let parsed, requested;
        let reuse = false, delta;
        try {
            programBindings(program);
            // Only a factory-bound Host reader can supply checked history. Raw DTO
            // properties, symbols and freeze markers are never consulted here.
            const owned = reader?.(input), current = hotRun;
            if (owned) {
                const parts = splitSchemaEnvelopeV4(input, ['loadFrame', 'prefix', 'requestedStep'], 4096);
                traceHeaderData(parts.header);
                reuse = !!current && owned.programSha256 === program.programSha256 && current.programSha256 === program.programSha256
                    && owned.realmEpoch === parts.header.realmEpoch && current.realmEpoch === owned.realmEpoch
                    && current.key === owned.loadAnchorSha256 && current.ordinal === owned.length && current.stepSha256 === owned.tailSha256
                    && current.scopeBinding === scopeBinding;
                if (reuse) {
                    requested = cloneSchemaEnvelopeV4(parts.fields.requestedStep, MVU_SCHEMA_BOUNDS.inputBytes);
                    requestedStepData(program, requested, eventId => owned.hasEvent(eventId));
                    const references = parts.header.encoding === 'native-mvu-author-schema-trace-input-v4-scope-ref-v2';
                    if (!references && requested.frame.input.encoding === 'native-mvu-author-schema-phase-input-v4-scope-ref-v2') {
                        throw Error('SCHEMA_TRACE_INPUT_INVALID');
                    }
                    delta = schemaMaterialBudgetDeltaV4(current.budget, requested.frame.material);
                }
                else {
                    // A cold/changed realm must execute every genuine historical frame;
                    // the caller's [] placeholder can never become an empty replay.
                    parsed = traceInputData(program, input, deadline, { header: parts.header,
                        fields: { ...parts.fields, prefix: owned.materialize() } }, createSchemaMaterialBudgetV4());
                    requested = parsed.input.requestedStep;
                }
            }
            else {
                parsed = traceInputData(program, input, deadline, undefined, createSchemaMaterialBudgetV4());
                requested = parsed.input.requestedStep;
            }
            if (parsed) {
                const prefix = parsed.input.prefix, last = prefix.at(-1);
                reuse = !owned && !!current && current.programSha256 === program.programSha256 && current.realmEpoch === parsed.input.realmEpoch
                    && current.key === parsed.loadAnchorSha256 && prefix.length === current.ordinal && last?.stepSha256 === current.stepSha256
                    && current.scopeBinding === scopeBinding;
            }
        }
        catch (error) {
            return unavailable(safeCode(error instanceof Error ? error.message : undefined, 'SCHEMA_TRACE_INPUT_INVALID'));
        }
        hotBusy = true;
        try {
            const current = hotRun;
            if (current && !reuse) {
                hotRun = undefined;
                await current.run.close();
            }
            if (signal?.aborted)
                return cancelled();
            if (disposed)
                return unavailable('SCHEMA_RUNNER_DISPOSED');
            let result;
            if (hotRun) {
                result = await hotRun.run.advance(requested, signal);
            }
            else {
                const cold = parsed;
                const opened = await openLiveRun(program, cold.input, signal, true, cold, deadline, false, scopeBinding);
                if (opened.kind !== 'opened-manual-run')
                    return signal?.aborted ? cancelled(opened) : opened;
                hotRun = { key: cold.loadAnchorSha256, programSha256: program.programSha256, realmEpoch: cold.input.realmEpoch,
                    ordinal: opened.record.ordinal, stepSha256: opened.record.stepSha256, budget: cold.budget, run: opened.run, scopeBinding };
                result = { kind: 'evaluated-next', record: opened.record };
            }
            if (result.kind === 'evaluated-next' && result.record.output.kind === 'accepted' && !signal?.aborted && !disposed) {
                hotRun.ordinal = result.record.ordinal;
                hotRun.stepSha256 = result.record.stepSha256;
                if (parsed)
                    hotRun.budget = parsed.budget;
                else if (delta) {
                    hotRun.budget.hashes.add(delta.sha256);
                    hotRun.budget.bytes += delta.bytes;
                    hotRun.budget.nodes += delta.nodes;
                }
            }
            else {
                const failed = hotRun;
                hotRun = undefined;
                try {
                    await failed?.run.close();
                }
                catch (error) {
                    if (result.kind === 'evaluated-next')
                        throw error;
                    const code = safeCode(error instanceof Error ? error.message : undefined, 'SCHEMA_WORKER_CLEANUP');
                    if (!result.diagnostics.some(item => item.code === code))
                        result = { ...result, diagnostics: [...result.diagnostics, { code }] };
                }
            }
            return signal?.aborted ? cancelled('diagnostics' in result ? result : undefined) : disposed ? unavailable('SCHEMA_RUNNER_DISPOSED') : result;
        }
        catch (error) {
            const failed = hotRun;
            hotRun = undefined;
            await failed?.run.close().catch(() => undefined);
            const failure = unavailable(safeCode(error instanceof Error ? error.message : undefined, 'SCHEMA_WORKER_CLEANUP'));
            return signal?.aborted ? cancelled(failure) : failure;
        }
        finally {
            hotBusy = false;
        }
    }
    async function openManualRun(program, input, signal, scopeBinding) {
        return openLiveRun(program, input, signal, false, undefined, performance.now() + coldReplayDeadlineMs, false, scopeBinding);
    }
    async function openLiveRun(program, input, signal, hot = false, owned, deadline = performance.now() + coldReplayDeadlineMs, closeAfterFirst = false, scopeBinding) {
        const blocked = preflight(signal);
        if (blocked)
            return blocked;
        let parsed;
        try {
            programBindings(program);
            parsed = owned ?? traceInputData(program, input, deadline);
        }
        catch (error) {
            return unavailable(safeCode(error instanceof Error ? error.message : undefined, 'SCHEMA_TRACE_INPUT_INVALID'));
        }
        return startLiveRun(program, { realmEpoch: parsed.input.realmEpoch, loadFrame: parsed.input.loadFrame, prefix: parsed.input.prefix,
            requestedStep: parsed.input.requestedStep, loadAnchorSha256: parsed.loadAnchorSha256 }, signal, hot, parsed.deadline, closeAfterFirst, scopeBinding);
    }
    async function openTrial(program, input, signal, scopeBinding) {
        const blocked = preflight(signal);
        if (blocked)
            return blocked;
        let checkedProgram, checkedInput;
        try {
            checkedProgram = program === null ? null : programData(program);
            checkedInput = validateSchemaEvaluationInputV4(input, checkedProgram ?? undefined);
            if (checkedInput.phase !== 'update-core' || checkedInput.update.encoding !== 'native-mvu-196-update-start-v1'
                || checkedInput.update.maintenance)
                throw Error('SCHEMA_TRIAL_INPUT_INVALID');
            if (checkedProgram && checkedInput.scopeReadFrame)
                validateSchemaScopeProgramFrameV4(checkedProgram, checkedInput.scopeReadFrame);
        }
        catch (error) {
            return unavailable(safeCode(error instanceof Error ? error.message : undefined, 'SCHEMA_TRIAL_INPUT_INVALID'));
        }
        return startLiveRun(checkedProgram, { trial: checkedInput }, signal, false, performance.now() + MVU_SCHEMA_BOUNDS.parentDeadlineMs, false, scopeBinding);
    }
    async function startLiveRun(program, setup, signal, hot, deadline, closeAfterFirst, scopeBinding) {
        const trial = 'trial' in setup ? setup.trial : undefined, manual = 'trial' in setup ? undefined : setup, realmEpoch = manual?.realmEpoch, loadFrame = manual?.loadFrame, loadAnchorSha256 = manual?.loadAnchorSha256;
        let replayPrefix = manual?.prefix ?? [], requested = manual?.requestedStep, trialInput = trial;
        const stateOnly = program === null || schemaExecutionViewV4(program).stateOnly;
        const manualProgram = hot ? null : program;
        const sendEnvelope = schemaEnvelopeWireSenderV4();
        const scopes = scopeTransportV2(program, scopeBinding, realmEpoch);
        let wire;
        try {
            wire = trial ? sendEnvelope({ ...program === null ? { program: null, registration: 'none' } :
                    { program: stateOnly ? { ...program, source: withoutMaterial(program.source) } : program },
                input: trial, response: 'trial-stream', libraries, ...trial.scopeReadRef ? { scopeObjects: scopes.capture(trial) } : {} }, 2 * MVU_SCHEMA_BOUNDS.programBytes + MVU_SCHEMA_BOUNDS.inputBytes, evaluationBounds)
                : { kind: 'live-open', mode: hot ? 'hot' : 'manual-stream',
                    header: sendEnvelope({ program: stateOnly ? { ...program, source: withoutMaterial(program.source) } : program,
                        libraries }, 2 * MVU_SCHEMA_BOUNDS.programBytes, evaluationBounds),
                    load: sendEnvelope(stateOnly ? withoutMaterial(loadFrame) : loadFrame, MVU_SCHEMA_BOUNDS.inputBytes),
                    ...loadFrame.scopeReadRef ? { scopeObjects: scopes.capture(loadFrame, loadFrame, true) } : {} };
        }
        catch (error) {
            scopes.dispose();
            return unavailable(safeCode(error instanceof Error ? error.message : undefined, 'SCHEMA_DATA_INVALID'));
        }
        let worker;
        try {
            deps.beforeWorkerLoad?.();
        }
        catch (error) {
            scopes.dispose();
            throw error;
        }
        try {
            worker = new Worker(workerUrl, { workerData: wire, env: { TZ: 'UTC' },
                resourceLimits: { maxOldGenerationSizeMb: 256, stackSizeMb: 4 } });
        }
        catch {
            scopes.dispose();
            return unavailable('SCHEMA_WORKER_UNAVAILABLE');
        }
        const material = hot ? undefined : requested?.frame.material;
        let ordinal = replayPrefix.length + 1;
        let previous = replayPrefix.at(-1)?.stepSha256 ?? loadAnchorSha256;
        let state = 'processing';
        let ownerSignal, stopResult, closeFault;
        let pending = Promise.withResolvers();
        const first = pending.promise, done = Promise.withResolvers();
        const receipt = Promise.withResolvers();
        let receivedClose = false, closePromise;
        let activeMs = 0, processingStarted, timer;
        let coldTimer;
        let replayIndex = 0, expectedReplaySha256;
        const coldExpired = () => coldTimer !== undefined && performance.now() >= deadline;
        function finishColdRecovery() {
            if (coldTimer !== undefined)
                clearTimeout(coldTimer);
            coldTimer = undefined;
        }
        function sendStreamStep() {
            if (coldExpired()) {
                forceClose(unavailable('SCHEMA_COLD_REPLAY_TIMEOUT'));
                return;
            }
            pauseProcessing();
            activeMs = 0;
            startProcessing();
            const historical = replayPrefix[replayIndex];
            expectedReplaySha256 = historical?.stepSha256;
            let message;
            try {
                if (historical)
                    message = { kind: 'hot-replay', step: sendEnvelope(stateOnly ?
                            { ...historical, frame: withoutMaterial(historical.frame) } : historical, phaseRecordBytes, evaluationBounds) };
                else {
                    // Replay metadata is no longer needed after its final ACK. Only the
                    // current requested frame and scalar continuation identity remain;
                    // evaluateTrace's outer owner retains its own evaluation input.
                    replayPrefix = [];
                    message = { kind: 'hot-advance', step: sendEnvelope(stateOnly ?
                            { ...requested, frame: withoutMaterial(requested.frame) } : requested, MVU_SCHEMA_BOUNDS.inputBytes) };
                }
                const target = historical ?? requested;
                if (target.frame.input.scopeReadRef)
                    message.scopeObjects = scopes.capture(target.frame.input, target.frame);
            }
            catch (error) {
                forceClose(unavailable(safeCode(error instanceof Error ? error.message : undefined, 'SCHEMA_DATA_INVALID')));
                return;
            }
            postMessage(message);
        }
        function postMessage(message) {
            try {
                worker.postMessage(message);
            }
            catch {
                forceClose(unavailable('SCHEMA_WORKER_UNAVAILABLE'));
            }
        }
        function pauseProcessing() {
            if (processingStarted !== undefined) {
                activeMs += performance.now() - processingStarted;
                processingStarted = undefined;
            }
            if (timer !== undefined)
                clearTimeout(timer);
            timer = undefined;
        }
        function processingExpired() {
            return activeMs + (processingStarted === undefined ? 0 : performance.now() - processingStarted) >= MVU_SCHEMA_BOUNDS.parentDeadlineMs;
        }
        function startProcessing() {
            worker.ref();
            processingStarted = performance.now();
            timer = setTimeout(() => forceClose(unavailable('SCHEMA_HARD_TIMEOUT')), Math.max(0, MVU_SCHEMA_BOUNDS.parentDeadlineMs - activeMs));
        }
        // Terminal, explicit close, abort and dispose all observe this one promise.
        // A forced kill has no all-disposer receipt and can only reject as unknown.
        function finishClose() {
            if (closePromise)
                return closePromise;
            closePromise = (async () => {
                const closed = await receipt.promise;
                try {
                    // Node's terminate promise settles on actual exit. It is the single
                    // termination owner; the exit listener below only detects failure.
                    await worker.terminate();
                    if (closed?.cleanup !== 'completed')
                        throw Error(closed?.cleanup === 'failed' ? closed.code : 'SCHEMA_WORKER_CLEANUP');
                    if (processingExpired())
                        throw Error('SCHEMA_HARD_TIMEOUT');
                    if (coldExpired())
                        throw Error('SCHEMA_COLD_REPLAY_TIMEOUT');
                    if (closeFault)
                        throw closeFault;
                }
                catch (error) {
                    closeFault = error instanceof Error ? error : Error('SCHEMA_WORKER_CLEANUP');
                    throw closeFault;
                }
                finally {
                    pauseProcessing();
                    finishColdRecovery();
                    ownerSignal?.removeEventListener('abort', abort);
                    state = 'closed';
                    active.delete(worker);
                    done.resolve();
                    scopes.dispose();
                    if (hotRun?.run === run)
                        hotRun = undefined;
                }
            })();
            // A parked cancellation can settle before its owner next calls close.
            // Keep its rejection for that owner without an unhandled Node rejection.
            void closePromise.catch(() => undefined);
            return closePromise;
        }
        function settleTerminal(result) {
            const waiting = pending;
            void finishClose().then(() => {
                if (stopResult) {
                    waiting.resolve(stopResult);
                    return;
                }
                if (trial && result?.kind === 'output') {
                    try {
                        waiting.resolve({ kind: 'evaluated-trial',
                            output: publicTrialOutput(outputData(result.json)) });
                    }
                    catch {
                        waiting.resolve(unavailable('SCHEMA_OUTPUT_INVALID'));
                    }
                }
                else if (result?.kind === 'next-output') {
                    try {
                        const record = traceRecord(requested, ordinal, previous, outputData(result.json));
                        waiting.resolve({ kind: 'evaluated-next', record });
                    }
                    catch (error) {
                        waiting.resolve(unavailable(safeCode(error instanceof Error ? error.message : undefined, 'SCHEMA_TRACE_OUTPUT_INVALID')));
                    }
                }
                else
                    waiting.resolve(unavailable(result?.kind === 'unavailable' ? result.code : 'SCHEMA_MANUAL_RUN_CLOSED'));
            }, error => {
                const code = safeCode(error instanceof Error ? error.message : undefined, 'SCHEMA_WORKER_CLEANUP');
                waiting.resolve(stopResult ? { ...stopResult, diagnostics: [...stopResult.diagnostics,
                        ...stopResult.diagnostics.some(item => item.code === code) ? [] : [{ code }]] } : unavailable(code));
            });
        }
        function forceClose(result) {
            if (state === 'closed')
                return;
            stopResult ??= result;
            closeFault ??= Error('SCHEMA_WORKER_CLEANUP');
            state = 'closing';
            receipt.resolve(undefined);
            settleTerminal();
        }
        function requestClose(result) {
            if (result)
                stopResult ??= result;
            if (state === 'parked') {
                // Cleanup owns a separate bounded interval. A successful foreground
                // edit must not spend its remaining cumulative budget on VM disposal.
                activeMs = 0;
                state = 'closing';
                startProcessing();
                postMessage({ kind: 'close' });
            }
            else if (state === 'processing')
                forceClose(result ?? unavailable('SCHEMA_MANUAL_RUN_CLOSED'));
            return finishClose();
        }
        function abort() { void requestClose(cancelled()).catch(() => undefined); }
        function bindSignal(next) {
            ownerSignal?.removeEventListener('abort', abort);
            ownerSignal = next;
            next?.addEventListener('abort', abort, { once: true });
            if (next?.aborted)
                abort();
        }
        worker.on('message', (message) => {
            if (state === 'closed' || state === 'closing' && !receivedClose && closeFault)
                return;
            try {
                const value = workerMessageData(message);
                if (value.kind === 'hot-ready') {
                    exact(value, ['kind']);
                    if (trial)
                        postMessage({ kind: 'trial-advance', input: trialInput });
                    else
                        sendStreamStep();
                }
                else if (value.kind === 'hot-replayed') {
                    exact(value, ['kind', 'stepSha256']);
                    if (value.stepSha256 !== expectedReplaySha256)
                        throw Error('SCHEMA_TRACE_PREFIX_MISMATCH');
                    replayIndex++;
                    sendStreamStep();
                }
                else if (value.kind === 'manual-phase') {
                    exact(value, ['kind', 'json']);
                    const trialOutput = trial ? publicTrialOutput(outputData(value.json)) : undefined, output = trial ? undefined : outputData(value.json), record = trial ? undefined : traceRecord(requested, ordinal, previous, output);
                    if (coldExpired()) {
                        forceClose(unavailable('SCHEMA_COLD_REPLAY_TIMEOUT'));
                        return;
                    }
                    if (processingExpired()) {
                        forceClose(unavailable('SCHEMA_HARD_TIMEOUT'));
                        return;
                    }
                    pauseProcessing();
                    state = 'parked';
                    if (record)
                        previous = record.stepSha256;
                    if (!closeAfterFirst)
                        finishColdRecovery();
                    if (hot) {
                        worker.unref();
                        // The runner owns a parked Story realm. A completed request's
                        // cancellation signal must not own a later, unrelated phase.
                        ownerSignal?.removeEventListener('abort', abort);
                        ownerSignal = undefined;
                    }
                    pending.resolve(trial ? { kind: 'evaluated-trial', output: trialOutput } : { kind: 'evaluated-next', record: record });
                }
                else if (value.kind === 'manual-closed') {
                    if (value.cleanup === 'completed')
                        exact(value, ['kind', 'cleanup', ...(value.result ? ['result'] : [])]);
                    else if (value.cleanup === 'failed')
                        exact(value, ['kind', 'cleanup', 'code']);
                    else
                        throw Error('SCHEMA_WORKER_OUTPUT_INVALID');
                    if (state === 'processing') {
                        // A terminal phase already completed guest cleanup. Preserve its
                        // foreground deadline outcome before assigning Node termination
                        // a fresh cleanup interval, just as explicit parked close does.
                        pauseProcessing();
                        if (processingExpired())
                            stopResult ??= unavailable('SCHEMA_HARD_TIMEOUT');
                        activeMs = 0;
                        startProcessing();
                    }
                    receivedClose = true;
                    state = 'closing';
                    receipt.resolve(value);
                    settleTerminal(value.cleanup === 'completed' ? value.result : undefined);
                }
                else
                    throw Error('SCHEMA_WORKER_OUTPUT_INVALID');
            }
            catch {
                forceClose(unavailable('SCHEMA_WORKER_OUTPUT_INVALID'));
            }
        });
        worker.once('error', () => forceClose(unavailable('SCHEMA_WORKER_UNAVAILABLE')));
        worker.once('exit', () => { if (!receivedClose)
            forceClose(unavailable('SCHEMA_WORKER_EXIT')); });
        let trialAdvance;
        const run = {
            async advance(step, nextSignal) {
                if (trial) {
                    if (state === 'closing' || state === 'closed')
                        return stopResult ?? unavailable('SCHEMA_TRIAL_CLOSED');
                    if (signal?.aborted || nextSignal?.aborted) {
                        await requestClose(cancelled()).catch(() => undefined);
                        return cancelled();
                    }
                    const update = step;
                    if (update.encoding !== 'native-mvu-196-update-resume-v1')
                        return unavailable('SCHEMA_TRIAL_INPUT_INVALID');
                    if (trialAdvance?.ordinal === update.yieldOrdinal) {
                        return trialAdvance.sha256 === recordSha256(update) ? trialAdvance.result : unavailable('SCHEMA_UPDATE_CONTINUATION_INVALID');
                    }
                }
                if (state !== 'parked')
                    return closeFault ? unavailable(safeCode(closeFault.message, 'SCHEMA_WORKER_CLEANUP')) :
                        stopResult ?? unavailable('SCHEMA_MANUAL_RUN_CLOSED');
                let fresh;
                let trialUpdate;
                try {
                    // A hot run is private to evaluateNext, whose parser already owns
                    // this complete frame. The public manual entry still owns its DATA.
                    if (trial) {
                        trialUpdate = cloneSchemaData(step, MVU_SCHEMA_BOUNDS.inputBytes);
                        assertMvu196UpdateInputV1(trialUpdate);
                        trialInput = { ...trial, update: trialUpdate };
                    }
                    else
                        fresh = hot ? step : cloneSchemaData(step, MVU_SCHEMA_BOUNDS.inputBytes);
                    if (!trial && !hot) {
                        exact(fresh, ['eventId', 'frame']);
                        exact(fresh.frame, ['ownerSessionId', 'sourceNativeCutSha256', 'input']);
                        if (!identifier(fresh.eventId) || !identifier(fresh.frame.ownerSessionId) || !hash(fresh.frame.sourceNativeCutSha256)) {
                            throw Error('SCHEMA_TRACE_FRAME_INVALID');
                        }
                        fresh.frame.input = evaluationInputData(fresh.frame.input, manualProgram);
                        if (fresh.frame.input.encoding === 'native-mvu-author-schema-phase-input-v4') {
                            validateSchemaScopeProgramFrameV4(manualProgram, fresh.frame.input.scopeReadFrame, fresh.frame);
                        }
                    }
                }
                catch (error) {
                    return unavailable(safeCode(error instanceof Error ? error.message : undefined, 'SCHEMA_TRACE_INPUT_INVALID'));
                }
                pending = Promise.withResolvers();
                const result = pending.promise;
                if (trialUpdate)
                    trialAdvance = { ordinal: trialUpdate.yieldOrdinal, sha256: recordSha256(trialUpdate), result };
                const advanceSignal = trial && signal && nextSignal ? AbortSignal.any([signal, nextSignal]) : nextSignal ?? (trial ? signal : undefined);
                bindSignal(advanceSignal);
                if (state === 'parked') {
                    if (!trial) {
                        requested = { eventId: fresh.eventId, frame: { ...fresh.frame, material: hot ?
                                    fresh.frame.material : material } };
                        ordinal++;
                    }
                    if (hot)
                        activeMs = 0;
                    state = 'processing';
                    startProcessing();
                    let message;
                    try {
                        message = trial ? { kind: 'trial-advance', input: trialInput } : hot ? { kind: 'hot-advance', step: sendEnvelope(stateOnly ?
                                { ...requested, frame: withoutMaterial(requested.frame) } : requested, MVU_SCHEMA_BOUNDS.inputBytes) } :
                            { kind: 'advance', step: fresh };
                        if (!trial && requested.frame.input.scopeReadRef)
                            message.scopeObjects = scopes.capture(requested.frame.input, requested.frame);
                    }
                    catch (error) {
                        forceClose(unavailable(safeCode(error instanceof Error ? error.message : undefined, 'SCHEMA_DATA_INVALID')));
                        return result;
                    }
                    postMessage(message);
                }
                return result;
            },
            close: () => requestClose(),
        };
        active.set(worker, { finish: () => { void requestClose(unavailable('SCHEMA_RUNNER_DISPOSED')).catch(() => undefined); }, closed: done.promise });
        if (!trial)
            coldTimer = setTimeout(() => forceClose(unavailable('SCHEMA_COLD_REPLAY_TIMEOUT')), Math.max(0, deadline - performance.now()));
        startProcessing();
        bindSignal(signal);
        const result = await first;
        if (result.kind === 'evaluated-trial')
            return { kind: 'opened-trial', run: run, output: result.output };
        return result.kind === 'evaluated-next' ? { kind: 'opened-manual-run', run: run, record: result.record } : result;
    }
    async function verifyEvaluation(program, evaluation, signal, scopeBinding) {
        try {
            const stored = cloneSchemaData(evaluation, evaluationBytes, evaluationBounds);
            exact(stored, ['schemaVersion', 'encoding', 'programSha256', 'runner', 'input', 'inputSha256', 'output', 'evaluationSha256']);
            const { evaluationSha256, ...body } = stored;
            if (stored.schemaVersion !== 4 || stored.encoding !== 'native-mvu-author-schema-evaluation-v4'
                || stored.programSha256 !== program.programSha256 || !same(stored.runner, identity)
                || stored.inputSha256 !== recordSha256(stored.input) || evaluationSha256 !== recordSha256(body))
                return false;
            validateSchemaGuestOutputForProgramV4(stored.output, program, validateSchemaEvaluationInputV4(stored.input));
            const actual = await evaluate(program, stored.input, signal, scopeBinding);
            // Both hashes cover the complete bodies already validated above and
            // produced by evaluate; no stored hash is trusted without its body.
            return actual.kind === 'evaluated' && actual.evaluation.evaluationSha256 === stored.evaluationSha256;
        }
        catch {
            return false;
        }
    }
    async function verifyTrace(program, evaluation, signal, scopeBinding) {
        const deadline = performance.now() + coldReplayDeadlineMs;
        try {
            program = programData(program);
            const parts = splitSchemaEnvelopeV4(evaluation, ['input', 'records'], 4096);
            const parsed = traceInputData(program, parts.fields.input, deadline), input = parsed.input;
            const records = schemaSequenceItemsV4(parts.fields.records).map(record => {
                if (performance.now() >= parsed.deadline)
                    throw Error('SCHEMA_COLD_REPLAY_TIMEOUT');
                const row = splitSchemaEnvelopeV4(record, ['output'], 4096);
                return { ...row.header, output: validateSchemaGuestOutputForParsedProgramV4(row.fields.output, program) };
            });
            const stored = { ...parts.header, input, records };
            exact(stored, ['schemaVersion', 'encoding', 'programSha256', 'runner', 'input', 'inputSha256', 'records', 'evaluationSha256']);
            const { evaluationSha256, ...body } = stored;
            if (stored.schemaVersion !== 4 || stored.encoding !== 'native-mvu-author-schema-trace-evaluation-v4'
                || stored.programSha256 !== program.programSha256 || !same(stored.runner, identity)
                || stored.inputSha256 !== schemaRecordSha256(stored.input) || evaluationSha256 !== schemaRecordSha256(body))
                return false;
            const steps = [...input.prefix, input.requestedStep];
            if (!Array.isArray(stored.records) || stored.records.length !== steps.length)
                return false;
            let previous = schemaRecordSha256({ programSha256: program.programSha256, realmEpoch: input.realmEpoch, loadFrame: input.loadFrame });
            for (const [index, step] of steps.entries()) {
                const row = stored.records[index];
                exact(row, ['ordinal', 'eventId', 'previousStepSha256', 'output', 'frameSha256', 'stepSha256']);
                assertSchemaGuestOutputBindingsV4(row.output, program, step.frame.input);
                const expected = traceRecord(step, index + 1, previous, row.output);
                if (!same(row, expected))
                    return false;
                previous = row.stepSha256;
            }
            const actual = await openLiveRun(program, input, signal, true, parsed, deadline, true, scopeBinding);
            if (actual.kind !== 'opened-manual-run')
                return false;
            await actual.run.close();
            // Stored compact headers were bound to each complete input frame.
            // traceRecord minted this actual hash over that frame and every field.
            return !signal?.aborted && !disposed && actual.record.stepSha256 === records.at(-1).stepSha256;
        }
        catch {
            return false;
        }
    }
    const runner = { identity, scopeInputProtocols,
        evaluate, evaluateTrace, evaluateNext, openManualRun, openTrial, verifyEvaluation, verifyTrace,
        bindOwnedNext(reader) {
            return { evaluateNext: (program, input, signal) => evaluateNextInput(program, input, signal, reader) };
        },
        bindScopeReferencesV2(read) {
            const binding = { read };
            return { ...runner,
                evaluate: (program, input, signal) => evaluate(program, input, signal, binding),
                evaluateTrace: (program, input, signal) => evaluateTrace(program, input, signal, binding),
                evaluateNext: (program, input, signal) => evaluateNextInput(program, input, signal, undefined, binding),
                openManualRun: (program, input, signal) => openManualRun(program, input, signal, binding),
                openTrial: (program, input, signal) => openTrial(program, input, signal, binding),
                verifyEvaluation: (program, evaluation, signal) => verifyEvaluation(program, evaluation, signal, binding),
                verifyTrace: (program, evaluation, signal) => verifyTrace(program, evaluation, signal, binding),
                bindOwnedNext: reader => ({ evaluateNext: (program, input, signal) => evaluateNextInput(program, input, signal, reader, binding) }),
            };
        },
        async dispose() {
            disposed = true;
            hotRun = undefined;
            disposal ??= (async () => {
                const workers = [...active];
                for (const [, job] of workers)
                    job.finish();
                await Promise.all(workers.map(([, job]) => job.closed));
            })();
            await disposal;
        }, };
    return runner;
}
