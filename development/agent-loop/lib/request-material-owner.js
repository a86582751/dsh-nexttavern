// Generated from runtime/alpha3/compat/agent-loop/src/request-material-owner.ts; edit the TypeScript source.
/** Typed extension of the one existing Native v2 input owner. Serializable
 * material is data; the active registration and actual v2 work remain the
 * only dispatch permission. */
import { types as utilTypes } from 'node:util';
import { deepFreeze } from '@deepseek-ai/dsh-util-values';
import { nativeInputSha256 } from './input-admission.js';
/** One actual owner is captured and bound. JSON packets cannot create this
 * registration; the Agent/factory verify their live constructor identity. */
export function nativeOpeningMaterialOwnerRegistrationV1(value) {
    const ownsStory = value !== null && typeof value === 'object' && !utilTypes.isProxy(value) && Object.hasOwn(value, 'story');
    const row = object(value, ['schemaVersion', 'sectionNames', 'prepare', 'transform', 'check', 'closing', ...ownsStory ? ['story'] : []]);
    if (row['schemaVersion'] !== 1 || ['prepare', 'transform', 'check', 'closing'].some(key => typeof row[key] !== 'function'))
        return fail();
    const sectionNames = array(row['sectionNames'], NATIVE_REQUEST_OWNER_BOUNDS.sections).map(identity);
    if (!sectionNames.length || new Set(sectionNames).size !== sectionNames.length)
        return fail();
    return Object.freeze({ schemaVersion: 1, sectionNames: Object.freeze(sectionNames),
        ...ownsStory ? { story: storyHooks(row['story']) } : {},
        prepare: row['prepare'].bind(value),
        transform: row['transform'].bind(value),
        check: row['check'].bind(value),
        closing: row['closing'].bind(value) });
}
export function nativeOpeningClosingAcknowledgementV1(value, receiptSha256) {
    if (value === null || typeof value !== 'object' || utilTypes.isProxy(value))
        return fail();
    const kind = Object.getOwnPropertyDescriptor(value, 'kind');
    if (!kind || !Object.hasOwn(kind, 'value'))
        return fail();
    if (kind.value === 'settled') {
        const row = object(value, ['kind', 'receiptSha256', 'ownerReceiptSha256']);
        if (row['receiptSha256'] !== receiptSha256)
            return fail();
        return Object.freeze({ kind: 'settled', receiptSha256, ownerReceiptSha256: sha(row['ownerReceiptSha256']) });
    }
    if (kind.value !== 'blocked' && kind.value !== 'unknown')
        return fail();
    const row = object(value, ['kind', 'receiptSha256', 'code']);
    if (row['receiptSha256'] !== receiptSha256 || typeof row['code'] !== 'string' || !/^[A-Z][A-Z0-9_]{0,95}$/.test(row['code']))
        return fail();
    return Object.freeze({ kind: kind.value, receiptSha256, code: row['code'] });
}
export const NATIVE_REQUEST_OWNER_BOUNDS = Object.freeze({ sections: 32, sectionChars: 1_048_576,
    sectionBytes: 4_194_304, insertions: 128, textChars: 65_536, renderedBytes: 1_048_576 });
function fail() { throw Error('REQUEST_MATERIAL_OWNER_DATA_INVALID'); }
const object = (value, fields) => {
    if (value === null || typeof value !== 'object' || Array.isArray(value) || utilTypes.isProxy(value))
        return fail();
    const prototype = Object.getPrototypeOf(value), keys = Reflect.ownKeys(value);
    if (prototype !== Object.prototype && prototype !== null || keys.length !== fields.length
        || keys.some(key => typeof key !== 'string' || !fields.includes(key)))
        return fail();
    const row = {};
    for (const field of fields) {
        const descriptor = Object.getOwnPropertyDescriptor(value, field);
        if (!descriptor || !Object.hasOwn(descriptor, 'value') || !descriptor.enumerable)
            return fail();
        row[field] = descriptor.value;
    }
    return row;
};
const array = (value, max) => {
    if (!Array.isArray(value) || utilTypes.isProxy(value) || value.length > max
        || Reflect.ownKeys(value).length !== value.length + 1)
        return fail();
    const result = [];
    for (let index = 0; index < value.length; index++) {
        const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
        if (!descriptor || !Object.hasOwn(descriptor, 'value') || !descriptor.enumerable)
            return fail();
        result.push(descriptor.value);
    }
    return result;
};
const identity = (value) => {
    if (typeof value !== 'string' || !value.length || value.length > 256 || value !== value.trim()
        || /[\u0000-\u001f\u007f-\u009f]/.test(value))
        return fail();
    return value;
};
const sha = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value) ? value : fail();
const count = (value, max = 4096) => typeof value === 'number' && Number.isSafeInteger(value)
    && value >= 0 && value <= max && !Object.is(value, -0) ? value : fail();
const ref = (value) => {
    const row = object(value, ['key', 'sha256']);
    return { key: identity(row['key']), sha256: sha(row['sha256']) };
};
const text = (value, max) => typeof value === 'string' && value.length <= max ? value : fail();
export function nativeRequestMaterialOwnerRegistrationV1(value) {
    const ownsPrepare = value !== null && typeof value === 'object' && !utilTypes.isProxy(value) && Object.hasOwn(value, 'prepare');
    const ownsStory = value !== null && typeof value === 'object' && !utilTypes.isProxy(value) && Object.hasOwn(value, 'story');
    const row = object(value, ['schemaVersion', 'sectionNames', 'transform', 'check', ...ownsPrepare ? ['prepare'] : [], ...ownsStory ? ['story'] : []]);
    if (row['schemaVersion'] !== 1 || typeof row['transform'] !== 'function' || typeof row['check'] !== 'function')
        return fail();
    if (ownsPrepare && typeof row['prepare'] !== 'function')
        return fail();
    const sectionNames = array(row['sectionNames'], NATIVE_REQUEST_OWNER_BOUNDS.sections).map(identity);
    if (!sectionNames.length || new Set(sectionNames).size !== sectionNames.length)
        return fail();
    return Object.freeze({ schemaVersion: 1, sectionNames: Object.freeze(sectionNames),
        ...ownsStory ? { story: storyHooks(row['story']) } : {},
        ...ownsPrepare ? { prepare: row['prepare'].bind(value) } : {},
        transform: row['transform'].bind(value),
        check: row['check'].bind(value) });
}
export function nativeRequestMaterialPrepareDecisionV1(value) {
    if (value === null || typeof value !== 'object' || utilTypes.isProxy(value))
        return fail();
    const descriptor = Object.getOwnPropertyDescriptor(value, 'kind');
    if (!descriptor || !Object.hasOwn(descriptor, 'value'))
        return fail();
    if (descriptor.value === 'prepared' || descriptor.value === 'unchanged') {
        object(value, ['kind']);
        return Object.freeze({ kind: descriptor.value });
    }
    if (descriptor.value !== 'blocked')
        return fail();
    const row = object(value, ['kind', 'code']), code = row['code'];
    if (typeof code !== 'string' || !/^[A-Z][A-Z0-9_]{0,95}$/.test(code))
        return fail();
    return Object.freeze({ kind: 'blocked', code });
}
export function nativeRequestMaterialOwnerCheckV1(value) {
    if (value === null || typeof value !== 'object' || utilTypes.isProxy(value))
        return fail();
    const descriptor = Object.getOwnPropertyDescriptor(value, 'kind');
    if (!descriptor || !Object.hasOwn(descriptor, 'value'))
        return fail();
    if (descriptor.value === 'allow') {
        object(value, ['kind']);
        return Object.freeze({ kind: 'allow' });
    }
    if (descriptor.value !== 'blocked')
        return fail();
    const row = object(value, ['kind', 'code']), code = row['code'];
    if (typeof code !== 'string' || !/^[A-Z][A-Z0-9_]{0,95}$/.test(code))
        return fail();
    return Object.freeze({ kind: 'blocked', code });
}
export function nativeRequestMaterialDecisionV1(value) {
    if (value === null || typeof value !== 'object' || utilTypes.isProxy(value))
        return fail();
    const kindDescriptor = Object.getOwnPropertyDescriptor(value, 'kind');
    if (!kindDescriptor || !Object.hasOwn(kindDescriptor, 'value'))
        return fail();
    const kind = kindDescriptor.value;
    if (kind === 'unchanged') {
        object(value, ['kind']);
        return Object.freeze({ kind });
    }
    if (kind === 'blocked') {
        const row = object(value, ['kind', 'code']), code = row['code'];
        if (typeof code !== 'string' || !/^[A-Z][A-Z0-9_]{0,95}$/.test(code))
            return fail();
        return Object.freeze({ kind, code });
    }
    if (kind !== 'transform')
        return fail();
    return nativeMaterialTransformData(value, false);
}
export function nativeMaterialTextDraftV1(value) {
    const row = object(value, ['kind', 'structure', 'finalize']);
    if (row['kind'] !== 'text-draft' || typeof row['finalize'] !== 'function')
        return fail();
    const structure = nativeMaterialTransformData(row['structure'], true);
    return Object.freeze({ kind: 'text-draft', structure,
        finalize: row['finalize'].bind(value) });
}
function nativeMaterialTransformData(value, draft) {
    if (value === null || typeof value !== 'object' || utilTypes.isProxy(value))
        return fail();
    const hasAnchors = Object.hasOwn(value, 'anchoredInsertions');
    const version = Object.getOwnPropertyDescriptor(value, 'schemaVersion')?.value;
    const hasProjection = Object.hasOwn(value, 'messageProjection'), hasStory = Object.hasOwn(value, 'story'), hasRequestTool = Object.hasOwn(value, 'requestTool'), hasFinalText = Object.hasOwn(value, 'finalTextProjection');
    const row = object(value, [...draft ? [] : ['kind', 'snapshot', 'plan', 'captureSha256'], 'schemaVersion', 'encoding',
        'expectedAssemblySha256', 'expectedSelectedBaseSha256', 'requiredSections', 'sections', 'insertions',
        ...hasAnchors ? ['anchoredInsertions'] : [], ...version === 2 ? ['messageTextProjections'] : [],
        ...hasProjection ? ['messageProjection'] : [], ...hasRequestTool ? ['requestTool'] : [],
        ...hasStory ? ['story'] : [], ...hasFinalText ? ['finalTextProjection'] : []]);
    if (!(version === 1 && row['encoding'] === 'native-request-material-owner-transform-v1'
        || version === 2 && row['encoding'] === 'native-request-material-owner-transform-v2'))
        return fail();
    const requiredSections = array(row['requiredSections'], NATIVE_REQUEST_OWNER_BOUNDS.sections).map(item => {
        const section = object(item, ['name', 'sha256']);
        return { name: identity(section['name']), sha256: sha(section['sha256']) };
    });
    let sectionBytes = 0;
    const sections = array(row['sections'], NATIVE_REQUEST_OWNER_BOUNDS.sections).map(item => {
        const section = object(item, ['name', 'expectedSectionSha256', 'replacementText', 'interpolate']);
        if (section['interpolate'] !== false)
            return fail();
        const replacementText = text(section['replacementText'], NATIVE_REQUEST_OWNER_BOUNDS.sectionChars);
        sectionBytes += Buffer.byteLength(replacementText, 'utf8');
        if (sectionBytes > NATIVE_REQUEST_OWNER_BOUNDS.sectionBytes)
            return fail();
        return { name: identity(section['name']), expectedSectionSha256: sha(section['expectedSectionSha256']),
            replacementText, interpolate: false };
    });
    let renderedBytes = 0;
    // A preset can place an entire world-info slot after a non-system message.
    // Keep its role, order and text intact under the existing shared byte budget.
    function insertionText(value) {
        if (typeof value !== 'string' || !value.trim() || !value.isWellFormed())
            return fail();
        renderedBytes += Buffer.byteLength(value, 'utf8');
        if (renderedBytes > NATIVE_REQUEST_OWNER_BOUNDS.renderedBytes)
            return fail();
        return value;
    }
    const insertions = array(row['insertions'], NATIVE_REQUEST_OWNER_BOUNDS.insertions).map((item) => {
        const insertion = object(item, ['contributionRef', 'sourceSha256', 'renderedText', 'renderedSha256',
            'requestedRole', 'requestedDepth', 'stableOrder']), role = insertion['requestedRole'];
        if (role !== 'system' && role !== 'user' && role !== 'assistant')
            return fail();
        const renderedText = insertionText(insertion['renderedText']);
        return { contributionRef: identity(insertion['contributionRef']), sourceSha256: sha(insertion['sourceSha256']),
            renderedText, renderedSha256: sha(insertion['renderedSha256']), requestedRole: role,
            requestedDepth: count(insertion['requestedDepth']), stableOrder: count(insertion['stableOrder'], Number.MAX_SAFE_INTEGER) };
    });
    const anchoredInsertions = hasAnchors ? array(row['anchoredInsertions'], NATIVE_REQUEST_OWNER_BOUNDS.insertions)
        .map((item) => {
        const insertion = object(item, ['contributionRef', 'sourceSha256', 'renderedText', 'renderedSha256',
            'requestedRole', 'stableOrder', 'anchor']), role = insertion['requestedRole'];
        if (role !== 'system' && role !== 'user' && role !== 'assistant')
            return fail();
        const renderedText = insertionText(insertion['renderedText']);
        const anchor = object(insertion['anchor'], ['schemaVersion', 'encoding', 'side', 'target']);
        if (anchor['schemaVersion'] !== 1 || anchor['encoding'] !== 'native-selected-message-anchor-v1'
            || anchor['side'] !== 'before' && anchor['side'] !== 'after')
            return fail();
        const target = object(anchor['target'], ['id', 'role', 'messageSha256']);
        if (target['role'] !== 'user' && target['role'] !== 'assistant')
            return fail();
        return { contributionRef: identity(insertion['contributionRef']), sourceSha256: sha(insertion['sourceSha256']),
            renderedText, renderedSha256: sha(insertion['renderedSha256']), requestedRole: role,
            stableOrder: count(insertion['stableOrder'], Number.MAX_SAFE_INTEGER),
            anchor: { schemaVersion: 1, encoding: 'native-selected-message-anchor-v1', side: anchor['side'],
                target: { id: identity(target['id']), role: target['role'], messageSha256: sha(target['messageSha256']) } } };
    }) : undefined;
    if (insertions.length + (anchoredInsertions?.length ?? 0) > NATIVE_REQUEST_OWNER_BOUNDS.insertions)
        return fail();
    if (new Set(requiredSections.map(item => item.name)).size !== requiredSections.length
        || new Set(sections.map(item => item.name)).size !== sections.length)
        return fail();
    const messageTextProjections = version === 2 ? array(row['messageTextProjections'], 4096)
        .map((value) => {
        const projection = object(value, ['target', 'textEdits', 'projectionSha256']), target = object(projection['target'], ['id', 'role', 'messageSha256']);
        if (target['role'] !== 'user' && target['role'] !== 'assistant')
            return fail();
        const textEdits = array(projection['textEdits'], 4096).map(value => {
            const edit = object(value, ['blockIndex', 'replacementText']), replacementText = text(edit['replacementText'], NATIVE_REQUEST_OWNER_BOUNDS.textChars);
            if (!replacementText.isWellFormed())
                return fail();
            renderedBytes += Buffer.byteLength(replacementText, 'utf8');
            if (renderedBytes > NATIVE_REQUEST_OWNER_BOUNDS.renderedBytes)
                return fail();
            return { blockIndex: count(edit['blockIndex'], 4095), replacementText };
        });
        if (!textEdits.length || new Set(textEdits.map(edit => edit.blockIndex)).size !== textEdits.length)
            return fail();
        return { target: { id: identity(target['id']), role: target['role'], messageSha256: sha(target['messageSha256']) },
            textEdits, projectionSha256: sha(projection['projectionSha256']) };
    }) : undefined;
    if (messageTextProjections && new Set(messageTextProjections.map(item => item.target.id)).size !== messageTextProjections.length)
        return fail();
    const common = { ...draft ? {} : { kind: 'transform',
            snapshot: ref(row['snapshot']), plan: ref(row['plan']), captureSha256: sha(row['captureSha256']) },
        expectedAssemblySha256: sha(row['expectedAssemblySha256']), expectedSelectedBaseSha256: sha(row['expectedSelectedBaseSha256']),
        requiredSections, sections, insertions, ...anchoredInsertions ? { anchoredInsertions } : {},
        ...hasProjection ? { messageProjection: messageProjection(row['messageProjection']) } : {},
        ...hasRequestTool ? { requestTool: identity(row['requestTool']) } : {},
        ...hasStory ? { story: storyPolicy(row['story']) } : {},
        ...hasFinalText ? { finalTextProjection: finalTextProjection(row['finalTextProjection']) } : {} };
    return messageTextProjections ? deepFreeze({ ...common, schemaVersion: 2, encoding: 'native-request-material-owner-transform-v2', messageTextProjections }) :
        deepFreeze({ ...common, schemaVersion: 1, encoding: 'native-request-material-owner-transform-v1' });
}
function finalTextProjection(value) {
    const row = object(value, ['schemaVersion', 'encoding', 'textOutputs']);
    if (row['schemaVersion'] !== 1 || row['encoding'] !== 'native-request-final-text-projection-v1')
        return fail();
    return { schemaVersion: 1, encoding: 'native-request-final-text-projection-v1',
        textOutputs: array(row['textOutputs'], 131072).map(value => {
            const output = object(value, ['messageOrdinal', 'blockOrdinal', 'text']), replacement = text(output['text'], 16_777_216);
            if (!replacement.isWellFormed())
                return fail();
            return { messageOrdinal: count(output['messageOrdinal'], 4351),
                blockOrdinal: output['blockOrdinal'] === null ? null : count(output['blockOrdinal'], 4095), text: replacement };
        }) };
}
function messageProjection(value) {
    const hasTextEdits = value !== null && typeof value === 'object' && !utilTypes.isProxy(value) && Object.hasOwn(value, 'textEdits');
    const row = object(value, ['schemaVersion', 'encoding', 'groups', ...hasTextEdits ? ['textEdits'] : []]);
    if (row['schemaVersion'] !== 1 || row['encoding'] !== 'native-request-message-projection-v1')
        return fail();
    return { schemaVersion: 1, encoding: 'native-request-message-projection-v1',
        groups: array(row['groups'], 4096).map(value => {
            const group = object(value, ['targets', 'role', 'renderedText']), role = group['role'];
            if (role !== 'system' && role !== 'user' && role !== 'assistant')
                return fail();
            return { role, renderedText: text(group['renderedText'], 4_194_304),
                targets: array(group['targets'], 4096).map(value => {
                    const target = object(value, ['id', 'messageSha256']);
                    return { id: identity(target['id']), messageSha256: sha(target['messageSha256']) };
                }) };
        }), ...hasTextEdits ? { textEdits: array(row['textEdits'], 4096).map(value => {
                const edit = object(value, ['target', 'blocks']), target = object(edit['target'], ['id', 'messageSha256']);
                return { target: { id: identity(target['id']), messageSha256: sha(target['messageSha256']) },
                    blocks: array(edit['blocks'], 4096).map(value => {
                        const block = object(value, ['index', 'text']);
                        return { index: count(block['index']), text: text(block['text'], 4_194_304) };
                    }) };
            }) } : {} };
}
function storyHooks(value) {
    const version = value !== null && typeof value === 'object' ? value.schemaVersion : undefined;
    const fields = ['normalizeText', 'recoverText', 'createTextTransform'].filter(field => value !== null && typeof value === 'object'
        && !utilTypes.isProxy(value) && Object.hasOwn(value, field));
    const row = object(value, ['schemaVersion', ...fields, ...version === 2 ? ['finalizeText'] : []]);
    if (version !== 1 && version !== 2 || fields.some(field => typeof row[field] !== 'function')
        || version === 2 && typeof row['finalizeText'] !== 'function')
        return fail();
    const shared = { ...row['normalizeText'] ? {
            normalizeText: row['normalizeText'].bind(value)
        } : {},
        ...row['recoverText'] ? { recoverText: row['recoverText'].bind(value) } : {},
        ...row['createTextTransform'] ? { createTextTransform: row['createTextTransform'].bind(value) } : {} };
    return version === 2 ? Object.freeze({ ...shared, schemaVersion: 2,
        finalizeText: row['finalizeText'].bind(value) }) :
        Object.freeze({ ...shared, schemaVersion: 1 });
}
function storyPolicy(value) {
    const fields = ['sampling', 'samplingSource', 'modelPolicy', 'response'].filter(field => value !== null && typeof value === 'object'
        && !utilTypes.isProxy(value) && Object.hasOwn(value, field));
    const row = object(value, ['schemaVersion', ...fields]);
    if (row['schemaVersion'] !== 1)
        return fail();
    let sampling;
    if (row['sampling'] !== undefined) {
        const raw = row['sampling'], keys = ['temperature', 'maxTokens', 'stop', 'topP', 'topK', 'frequencyPenalty', 'presencePenalty',
            'toolChoice', 'responseFormat'].filter(field => raw !== null && typeof raw === 'object'
            && !utilTypes.isProxy(raw) && Object.hasOwn(raw, field));
        const data = object(raw, keys), temperature = data['temperature'], maxTokens = data['maxTokens'];
        if (temperature !== undefined && (typeof temperature !== 'number' || !Number.isFinite(temperature)))
            return fail();
        if (maxTokens !== undefined && (typeof maxTokens !== 'number' || !Number.isSafeInteger(maxTokens) || maxTokens < 1))
            return fail();
        sampling = { ...data, ...temperature === undefined ? {} : { temperature: temperature }, ...maxTokens === undefined ? {} : { maxTokens: maxTokens },
            ...data['stop'] === undefined ? {} : { stop: array(data['stop'], 128).map(value => text(value, 65_536)) } };
    }
    let response;
    if (row['response'] !== undefined) {
        const raw = row['response'], fields = ['transport', ...raw !== null && typeof raw === 'object'
                && !utilTypes.isProxy(raw) && Object.hasOwn(raw, 'selection') ? ['selection'] : []], data = object(raw, fields), transport = data['transport'], selection = data['selection'];
        if (typeof transport !== 'string' || !transport.trim()
            || selection !== undefined && selection !== 'transport' && selection !== 'longest')
            return fail();
        response = { transport, ...selection === undefined ? {} : { selection } };
    }
    const samplingSource = row['samplingSource'];
    if (samplingSource !== undefined && samplingSource !== 'community-preset')
        return fail();
    let modelPolicy;
    if (row['modelPolicy'] !== undefined) {
        const raw = row['modelPolicy'], keys = ['maxContext', 'reasoningEffort'].filter(key => raw !== null && typeof raw === 'object'
            && !utilTypes.isProxy(raw) && Object.hasOwn(raw, key)), data = object(raw, keys);
        const maxContext = data['maxContext'], reasoningEffort = data['reasoningEffort'];
        if (samplingSource !== 'community-preset'
            || maxContext !== undefined && (typeof maxContext !== 'number' || !Number.isSafeInteger(maxContext) || maxContext < 1)
            || reasoningEffort !== undefined && typeof reasoningEffort !== 'string')
            return fail();
        modelPolicy = { ...maxContext === undefined ? {} : { maxContext }, ...reasoningEffort === undefined ? {} : { reasoningEffort } };
    }
    return { schemaVersion: 1, ...sampling ? { sampling } : {}, ...samplingSource ? { samplingSource } : {},
        ...modelPolicy ? { modelPolicy } : {}, ...response ? { response } : {} };
}
/** Internal, data-only resolver called once on the actual Session preview.
 * The caller retains registration/claim/selected/current checks. This cannot
 * register a selection or recreate a live owner from stored anchor JSON. */
export function resolveNativeOwnedMaterialAnchorsV1(plan, selected, preview, protectedPrefixLength) {
    const insertions = [...plan.insertions];
    const resolutions = [];
    for (const intent of plan.anchoredInsertions ?? []) {
        const target = intent.anchor.target;
        const candidates = selected.messages.filter(row => row.id === target.id && row.role === target.role
            && row.messageSha256 === target.messageSha256);
        if (candidates.length !== 1)
            throw Error('REQUEST_MATERIAL_ANCHOR_SELECTED_UNPROVEN');
        const captured = candidates[0];
        const matches = preview.messageNodes.map((node, index) => ({ node, index })).filter(({ node }) => node.message.id === target.id && node.message.role === target.role
            && nativeInputSha256(node.message) === target.messageSha256);
        if (matches.length !== 1)
            throw Error('REQUEST_MATERIAL_ANCHOR_PREVIEW_UNPROVEN');
        const { node, index } = matches[0];
        if (captured.origin === 'surface') {
            if (captured.eventSeq !== Number(node.seq))
                throw Error('REQUEST_MATERIAL_ANCHOR_SURFACE_CHANGED');
        }
        else {
            const events = preview.events.filter(event => event.type === 'user/message' && Number(event.seq) === Number(node.seq)
                && nativeInputSha256(event.data) === target.messageSha256);
            if (events.length !== 1)
                throw Error('REQUEST_MATERIAL_ANCHOR_PENDING_UNPROVEN');
        }
        const baseIndex = index + (intent.anchor.side === 'after' ? 1 : 0);
        if (baseIndex < protectedPrefixLength)
            throw Error('REQUEST_MATERIAL_ANCHOR_PREFIX_PROTECTED');
        const { anchor: _anchor, ...data } = intent;
        insertions.push({ ...data, requestedDepth: preview.messages.length - baseIndex });
        resolutions.push({ contributionRef: intent.contributionRef, baseIndex });
    }
    return { insertions, resolutions };
}
const assemblyFacts = new WeakMap();
/** Live Session callbacks belong to the step, never to a material preimage. */
function materialAssemblyData({ systemUpdates: _updates, ...data }) {
    return data;
}
export function nativeMaterialAssemblySha256(source) {
    return nativeInputSha256(materialAssemblyData(source));
}
/** Native captures the mutable assembled input once for one planning attempt.
 * Only this private producer association can reuse its immutable preimages. */
export function captureNativeMaterialAssemblyV1(source) {
    const assembly = deepFreeze(structuredClone(materialAssemblyData(source))), sha256 = nativeInputSha256(assembly);
    const sections = new Map();
    for (const section of assembly.sections) {
        const matches = sections.get(section.name);
        if (matches)
            matches.push(section);
        else
            sections.set(section.name, [section]);
    }
    assemblyFacts.set(assembly, { sha256, sections, sectionSha256: new WeakMap() });
    return Object.freeze({ assembly, sha256 });
}
/** Replacing a whole surviving owned section preserves its full preimage;
 * prose substrings and marker text cannot grant a lost slot permission. */
export function applyNativeOwnedSectionsV1(assembly, decision, sectionNames) {
    const facts = assemblyFacts.get(assembly);
    if ((facts?.sha256 ?? nativeInputSha256(assembly)) !== decision.expectedAssemblySha256)
        throw Error('REQUEST_MATERIAL_ASSEMBLY_CHANGED');
    const required = new Map(decision.requiredSections.map(item => [item.name, item.sha256]));
    for (const [name, expected] of required) {
        const matches = facts?.sections.get(name) ?? assembly.sections.filter(section => section.name === name);
        const section = matches[0];
        let sha256 = section && facts?.sectionSha256.get(section);
        if (section && !sha256) {
            sha256 = nativeInputSha256(section);
            facts?.sectionSha256.set(section, sha256);
        }
        if (!sectionNames.includes(name) || matches.length !== 1 || sha256 !== expected) {
            throw Error('REQUEST_MATERIAL_SECTION_SUPPRESSED_OR_CHANGED');
        }
    }
    const edits = new Map(decision.sections.map(item => [item.name, item]));
    for (const edit of edits.values()) {
        if (!sectionNames.includes(edit.name) || required.get(edit.name) !== edit.expectedSectionSha256) {
            throw Error('REQUEST_MATERIAL_SECTION_PRECONDITION_MISSING');
        }
    }
    return deepFreeze({ ...assembly, sections: assembly.sections.map(section => {
            const edit = edits.get(section.name);
            return edit ? { ...section, text: edit.replacementText, interpolate: false } : section;
        }) });
}
