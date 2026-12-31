// Generated from runtime/alpha3/src/core/tavern-mvu-schema-data.ts; edit the TypeScript source.
/** Author execution envelopes have a different budget from numerical values.
 * Descriptor validation happens before hashing, serialization or worker transfer;
 * a valid hash is data integrity and does not prove historical execution. */
import { createHash } from 'node:crypto';
import { types } from 'node:util';
import { hashRecord, stableJson } from './roleplay-data.js';
import { MVU_SCHEMA_BOUNDS } from './tavern-mvu-schema-types.js';
const own = (value, key) => Object.prototype.hasOwnProperty.call(value, key);
function fail(code) { throw Error(code); }
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const executionCloneBounds = Object.freeze({ bytes: 16_777_216,
    nodes: MVU_SCHEMA_BOUNDS.evaluationNodes, depth: MVU_SCHEMA_BOUNDS.evaluationDepth,
    arrayLength: MVU_SCHEMA_BOUNDS.arrayLength });
const sourceMaterialBounds = Object.freeze({ bytes: 67_108_864, nodes: 524_288, depth: 96,
    arrayLength: MVU_SCHEMA_BOUNDS.arrayLength });
// Browser3 descriptors carry complete preorder AST tables. Their metadata
// capacity is independent of Source material and ABI4 numerical envelopes.
const descriptorCloneBounds = Object.freeze({ ...sourceMaterialBounds, nodes: 1_048_576, arrayLength: 131_072 });
function cloneBudget(maxBytes, recordBounds, maximum) {
    const depth = recordBounds?.depth ?? 64, nodes = recordBounds?.nodes ?? 64000, arrayLength = recordBounds?.arrayLength ?? MVU_SCHEMA_BOUNDS.arrayLength;
    if (!Number.isSafeInteger(depth) || depth < 1 || depth > maximum.depth
        || !Number.isSafeInteger(nodes) || nodes < 1 || nodes > maximum.nodes
        || !Number.isSafeInteger(arrayLength) || arrayLength < 1 || arrayLength > maximum.arrayLength
        || !Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > maximum.bytes)
        fail('SCHEMA_DATA_LIMIT');
    return { depth, nodes, arrayLength };
}
const codeSourceEncoding = new Set(['native-mvu-author-compilation-input-v2', 'native-mvu-author-schema-program-v2']);
function sourceSlot(record, key) {
    return key === 'source' && codeSourceEncoding.has(Object.getOwnPropertyDescriptor(record, 'encoding')?.value);
}
function materialSlot(record, source) {
    if (source || Object.getOwnPropertyDescriptor(record, 'encoding')?.value === 'native-mvu-schema-story-source-frame-v1')
        return true;
    if (!own(record, 'ownerSessionId') || !own(record, 'sourceNativeCutSha256'))
        return false;
    if (Object.getOwnPropertyDescriptor(record, 'schemaVersion')?.value === 4 && own(record, 'values') && own(record, 'context'))
        return true;
    const input = Object.getOwnPropertyDescriptor(record, 'input')?.value;
    if (input && typeof input === 'object' && !types.isProxy(input)) {
        const encoding = Object.getOwnPropertyDescriptor(input, 'encoding')?.value;
        return encoding === 'native-mvu-author-schema-phase-input-v4'
            || encoding === 'native-mvu-author-schema-phase-input-v4-scope-ref-v2';
    }
    return false;
}
const authorDataSlots = new Set(['values', 'context', 'variables', 'commands', 'operations']);
function authorDataSlot(key) {
    // These namespaces contain author state and update payloads throughout the
    // snapshot/plan/event family, not just phase inputs. Their own encoding-like
    // fields remain ordinary JSON and cannot become Source material references.
    return authorDataSlots.has(key);
}
// Raw UTF-8 is charged during validation. Only the final JSON size includes
// quotes and escapes. Count both without allocating the encoded text.
function measureText(value) {
    let raw = value.length, extra = 2;
    for (let index = 0; index < value.length; index++) {
        const code = value.charCodeAt(index);
        if (code < 128) {
            if (code === 34 || code === 92)
                extra++;
            else if (code < 32)
                extra += code === 8 || code === 9 || code === 10 || code === 12 || code === 13 ? 1 : 5;
        }
        else if (code < 2048)
            raw++;
        else {
            raw += 2;
            if (code >= 0xd800 && code <= 0xdfff) {
                // Two code units now count four bytes together. A lone surrogate
                // encodes as a three-byte replacement in UTF-8 and six bytes in JSON.
                const low = value.charCodeAt(index + 1);
                if (code <= 0xdbff && low >= 0xdc00 && low <= 0xdfff)
                    index++;
                else
                    extra += 3;
            }
        }
    }
    return { raw, extra };
}
function clone(input, maxBytes, maxDepth, maxNodes, materials, capture, maxArrayLength = MVU_SCHEMA_BOUNDS.arrayLength, measured) {
    const ancestors = new Set();
    // The raw byte limit applies during validation. The escaped limit applies
    // afterwards, so an invalid descriptor still wins over JSON punctuation.
    let nodes = 0, bytes = 0, syntax = 0;
    const count = (value) => {
        if (capture)
            bytes += Buffer.byteLength(value, 'utf8');
        else {
            // Repeated templates dominate the bytes. Short keys and labels cost
            // less to measure directly than to keep in the packet batch.
            const reusable = value.length >= 256 ? measured?.longText : undefined;
            let size = reusable?.get(value);
            if (!size) {
                size = measureText(value);
                reusable?.set(value, size);
            }
            bytes += size.raw;
            syntax += size.extra;
        }
        if (bytes > maxBytes)
            fail('SCHEMA_DATA_BYTE_LIMIT');
    };
    function visit(value, depth, source = false, sourceData = true, prior) {
        if (++nodes > maxNodes)
            fail('SCHEMA_DATA_NODE_LIMIT');
        if (depth > maxDepth)
            fail('SCHEMA_DATA_DEPTH_LIMIT');
        if (value === null || typeof value === 'boolean') {
            if (!capture)
                syntax += value === false ? 5 : 4;
            return value;
        }
        if (typeof value === 'string') {
            count(value);
            return value;
        }
        if (typeof value === 'number') {
            if (!Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER)
                fail('SCHEMA_NUMBER_LIMIT');
            if (!capture)
                syntax += String(value).length;
            return Object.is(value, -0) ? 0 : value;
        }
        if (typeof value !== 'object')
            fail('SCHEMA_NON_JSON_VALUE');
        // A Proxy can execute even getPrototypeOf/ownKeys. Refuse before any trap.
        if (types.isProxy(value))
            fail('SCHEMA_PROXY_VALUE');
        if (ancestors.has(value))
            fail('SCHEMA_CYCLIC_VALUE');
        const array = Array.isArray(value), prototype = Object.getPrototypeOf(value);
        if (array ? prototype !== Array.prototype : prototype !== Object.prototype && prototype !== null)
            fail('SCHEMA_OBJECT_PROTOTYPE');
        // Include non-enumerable names. Read one descriptor at a time so a wide
        // record never requires a second full table of property descriptors.
        const keys = Object.getOwnPropertyNames(value);
        if (keys.length > maxNodes - nodes + 1)
            fail('SCHEMA_DATA_NODE_LIMIT');
        if (Object.getOwnPropertySymbols(value).length)
            fail('SCHEMA_NON_JSON_VALUE');
        ancestors.add(value);
        let result;
        if (!capture) {
            // Brackets or braces, separators, and one colon per object key.
            const length = array ? value.length : keys.length;
            syntax += 2 + Math.max(0, length - 1);
            if (!array)
                syntax += length;
        }
        if (array) {
            const length = value.length;
            if (length > maxArrayLength)
                fail('SCHEMA_ARRAY_LIMIT');
            if (keys.some(key => key !== 'length' && (!/^(0|[1-9]\d*)$/.test(key) || Number(key) >= length)))
                fail('SCHEMA_ARRAY_PROPERTY');
            const base = Array.isArray(prior) && prior.length === length ? prior : undefined;
            result = base ?? [];
            for (let index = 0; index < length; index++) {
                const descriptor = Object.getOwnPropertyDescriptor(value, index);
                if (!descriptor || !own(descriptor, 'value') || !descriptor.enumerable)
                    fail('SCHEMA_NON_JSON_VALUE');
                const child = visit(descriptor.value, depth + 1, false, sourceData, base?.[index]);
                if (result === base) {
                    if (child === base[index])
                        continue;
                    result = base.slice(0, index);
                }
                result.push(child);
            }
        }
        else {
            // Independent persisted frames often contain the same full author document.
            // Compare during the required DATA walk. The stable digest sorts keys,
            // but an author can observe their original enumeration order.
            if (keys.length > 1)
                capture?.keyOrder?.push(keys);
            const priorKeys = object(prior) ? Object.keys(prior) : undefined;
            const base = priorKeys?.length === keys.length && keys.every((key, i) => key === priorKeys[i])
                ? prior : undefined;
            result = base ?? {};
            for (const key of keys) {
                count(key);
                const descriptor = Object.getOwnPropertyDescriptor(value, key);
                if (!own(descriptor, 'value') || !descriptor.enumerable)
                    fail('SCHEMA_NON_JSON_VALUE');
                let child;
                if (sourceData && materials && key === 'material' && materialSlot(value, source)) {
                    child = materials.replace(descriptor.value);
                    syntax += child.length + 2; // quoted material digest
                }
                else {
                    child = visit(descriptor.value, depth + 1, sourceData && materials !== undefined && sourceSlot(value, key), sourceData && (materials === undefined || !authorDataSlot(key)), base?.[key]);
                }
                if (result === base) {
                    if (child === base[key])
                        continue;
                    result = { ...base };
                }
                Object.defineProperty(result, key, { value: child, enumerable: true, writable: true, configurable: true });
            }
        }
        ancestors.delete(value);
        // Source is immutable only after its children have been detached. Reused
        // subtrees are already frozen, and no raw object enters this branch.
        if (capture && result !== prior)
            Object.freeze(result);
        return result;
    }
    const result = visit(input, 0, false, true, capture?.previous);
    // Frozen captures charge their exact encoding at the canonical writer.
    if (capture)
        capture.nodes = nodes;
    else {
        const wireBytes = bytes + syntax;
        if (wireBytes > maxBytes)
            fail('SCHEMA_DATA_BYTE_LIMIT');
        if (measured)
            measured.bytes = wireBytes;
    }
    return result;
}
/** Clones aliases independently. The generic signature retains the envelope's
 * declared type; callers must still validate its required fields and hashes. */
export function cloneSchemaData(input, maxBytes, recordBounds) {
    const { depth, nodes, arrayLength } = cloneBudget(maxBytes, recordBounds, executionCloneBounds);
    return clone(input, maxBytes, depth, nodes, undefined, undefined, arrayLength);
}
/** Share only immutable string lengths between sibling packets. Each packet
 * owns its detached objects, validation, node budget and full wire charge. */
export function createSchemaPacketBatch(maxBytes, recordBounds) {
    const { depth, nodes, arrayLength } = cloneBudget(maxBytes, recordBounds, executionCloneBounds);
    const measured = { bytes: 0, longText: new Map() };
    return (input) => {
        const value = clone(input, maxBytes, depth, nodes, undefined, undefined, arrayLength, measured);
        return { value, bytes: measured.bytes };
    };
}
/** Capture the same bounded tree for consumers that also need its canonical
 * representation. The two writers below own the final escaped byte limit.
 * Validated DATA has no holes, accessors, omitted keys or non-JSON scalars;
 * sorting keys therefore preserves its serialized byte count. */
function frozenExecutionData(input, maxBytes, recordBounds) {
    const { depth, nodes, arrayLength } = cloneBudget(maxBytes, recordBounds, executionCloneBounds);
    const capture = { nodes: 0 };
    const value = clone(input, maxBytes, depth, nodes, undefined, capture, arrayLength);
    return { value, nodes: capture.nodes };
}
export function captureSchemaDigest(input, maxBytes, recordBounds) {
    const { value } = frozenExecutionData(input, maxBytes, recordBounds), measured = { bytes: 0 };
    const sha256 = hashRecord(value, undefined, measured);
    if (measured.bytes > maxBytes)
        fail('SCHEMA_DATA_BYTE_LIMIT');
    return { value, sha256 };
}
export function captureSchemaJson(input, maxBytes, recordBounds) {
    const { value, nodes } = frozenExecutionData(input, maxBytes, recordBounds), json = stableJson(value);
    if (Buffer.byteLength(json) > maxBytes)
        fail('SCHEMA_DATA_BYTE_LIMIT');
    return { value, nodes, json };
}
/** Persisted host descriptors aggregate multiple execution records. Their fixed
 * ceiling does not enlarge execution envelopes; every repeated child occurrence
 * is still traversed and charged by the same clone implementation. */
export function cloneSchemaDescriptorData(input, maxBytes, recordBounds) {
    const { depth, nodes, arrayLength } = cloneBudget(maxBytes, recordBounds, descriptorCloneBounds);
    return clone(input, maxBytes, depth, nodes, undefined, undefined, arrayLength);
}
// Stable hashes sort keys. readSchemaSource() exposes the original order,
// including in nested arrays. Shared immutable subtrees compare by identity.
export function sameSchemaMaterial(left, right) {
    if (left === right)
        return true;
    if (!left || !right || typeof left !== 'object' || typeof right !== 'object')
        return false;
    const prior = ownedMaterialsV4.get(left);
    if (prior) {
        const other = ownedMaterialsV4.get(right);
        if (other)
            return prior.packetSha256 === other.packetSha256;
    }
    if (Array.isArray(left))
        return Array.isArray(right) && left.length === right.length
            && left.every((item, index) => sameSchemaMaterial(item, right[index]));
    if (Array.isArray(right))
        return false;
    const keys = Object.keys(left), other = Object.keys(right);
    return keys.length === other.length && keys.every((key, i) => key === other[i] && sameSchemaMaterial(left[key], right[key]));
}
export function createSchemaMaterialBudgetV4() {
    return { hashes: new Set(), bytes: 0, nodes: 0 };
}
/** The requested frame's codec already owns immutable material and its exact
 * summary. Check a candidate without changing the accepted realm's budget. */
export function schemaMaterialBudgetDeltaV4(budget, material) {
    const owned = packetMaterial(material);
    if (budget.hashes.has(owned.sha256))
        return undefined;
    if (budget.bytes + owned.bytes > sourceMaterialBounds.bytes)
        fail('SCHEMA_DATA_BYTE_LIMIT');
    if (budget.nodes + owned.nodes > sourceMaterialBounds.nodes)
        fail('SCHEMA_DATA_NODE_LIMIT');
    return { sha256: owned.sha256, bytes: owned.bytes, nodes: owned.nodes };
}
const ownedMaterialsV4 = new WeakMap();
// One adjacent capture, with no strong ownership of any session or history.
let lastMaterial;
function materialBytes(item) {
    const encoding = ownedMaterialsV4.get(item)?.encoding;
    if (!encoding)
        return;
    let bytes = encoding.bytes.deref();
    if (!bytes) {
        // A later read may outlive the encoding. Rebuild it on first use for
        // this group of equal snapshots, without pinning it to history.
        bytes = Buffer.from(stableJson(item), 'utf8');
        encoding.bytes = new WeakRef(bytes);
    }
    return bytes;
}
/** Parent records hash the full DATA, including every occurrence. Reuse
 * only this codec's exact bytes while live, never a record's claimed SHA. */
export function schemaRecordSha256(value) {
    const owned = value && typeof value === 'object' ? ownedMaterialsV4.get(value) : undefined;
    return owned?.data.sha256 ?? hashRecord(value, materialBytes);
}
/** The actual Source producer uses this same bounded immutable DATA result as
 * later envelopes. Capturing material does not establish Source permission. */
export function captureSchemaMaterialV4(input) {
    return captureMaterial(input).data;
}
/** Packet identities also own the hot and cold Source budgets. They never
 * replace canonical hashes in persisted records or program bindings. */
function packetMaterial(input) {
    const { data, packetSha256 } = captureMaterial(input);
    return { ...data, sha256: packetSha256 };
}
function captureMaterial(input) {
    const owned = input && typeof input === 'object' ? ownedMaterialsV4.get(input) : undefined;
    if (owned)
        return owned;
    const previous = lastMaterial?.deref(), capture = { nodes: 0, previous: previous?.data.value, keyOrder: [] };
    const value = clone(input, sourceMaterialBounds.bytes, sourceMaterialBounds.depth, sourceMaterialBounds.nodes, undefined, capture, sourceMaterialBounds.arrayLength);
    if (!object(value))
        fail('SCHEMA_ROOT_OBJECT_REQUIRED');
    let next;
    if (previous && value === previous.data.value) {
        // Manual runs compare material root identity. A detached capture is still
        // a distinct frame even when its entire immutable contents are shared.
        next = { ...previous, data: Object.freeze({ ...previous.data, value: Object.freeze({ ...value }) }) };
    }
    else {
        const text = stableJson(value);
        if (Buffer.byteLength(text, 'utf8') > sourceMaterialBounds.bytes)
            fail('SCHEMA_DATA_BYTE_LIMIT');
        const canonical = Buffer.from(text, 'utf8'), sha256 = createHash('sha256').update(canonical).digest('hex');
        // Under one canonical digest the first differing multi-key object
        // distinguishes two traversal orders. Use its already enumerated key
        // lists, without scanning the document again or retaining its contents.
        const packetSha256 = createHash('sha256').update(sha256).update(JSON.stringify(capture.keyOrder)).digest('hex');
        next = { packetSha256, data: Object.freeze({ bytes: canonical.length, nodes: capture.nodes, sha256, value }),
            encoding: { bytes: new WeakRef(canonical) } };
    }
    ownedMaterialsV4.set(next.data.value, next);
    lastMaterial = new WeakRef(next);
    return next;
}
/** Code/numerical metadata keeps its original budget. Full author DATA has
 * the existing host descriptor budget and is charged once per ordered document. */
export function packSchemaEnvelopeV4(input, maxBytes, recordBounds) {
    return packMaterialEnvelopeV4(input, maxBytes, recordBounds, executionCloneBounds);
}
function packMaterialEnvelopeV4(input, maxBytes, recordBounds, maximum, captured, canonical, aggregate, materialHashes) {
    const limits = cloneBudget(maxBytes, recordBounds, maximum);
    const dictionary = new Map(), identities = new WeakMap();
    let bytes = 0, nodes = 0;
    const data = clone(input, maxBytes, limits.depth, limits.nodes, { replace: raw => {
            const existing = raw && typeof raw === 'object' ? identities.get(raw) : undefined;
            if (existing)
                return existing;
            let material = raw && typeof raw === 'object' ? captured?.get(raw) : undefined;
            if (!material) {
                const fresh = packetMaterial(raw);
                material = canonical?.get(fresh.sha256);
                if (!material) {
                    material = fresh;
                    if (aggregate) {
                        aggregate.bytes += material.bytes;
                        aggregate.nodes += material.nodes;
                        if (aggregate.bytes > sourceMaterialBounds.bytes)
                            fail('SCHEMA_DATA_BYTE_LIMIT');
                        if (aggregate.nodes > sourceMaterialBounds.nodes)
                            fail('SCHEMA_DATA_NODE_LIMIT');
                    }
                    canonical?.set(material.sha256, material);
                    materialHashes?.add(material.sha256);
                }
                if (raw && typeof raw === 'object')
                    captured?.set(raw, material);
            }
            if (!dictionary.has(material.sha256)) {
                if (!aggregate) {
                    bytes += material.bytes;
                    nodes += material.nodes;
                    if (bytes > sourceMaterialBounds.bytes)
                        fail('SCHEMA_DATA_BYTE_LIMIT');
                    if (nodes > sourceMaterialBounds.nodes)
                        fail('SCHEMA_DATA_NODE_LIMIT');
                }
                dictionary.set(material.sha256, material);
            }
            if (raw && typeof raw === 'object')
                identities.set(raw, material.sha256);
            return material.sha256;
        } }, undefined, limits.arrayLength);
    return { schemaVersion: 1, encoding: 'native-mvu-private-material-envelope-v4', data,
        materials: [...dictionary.values()].map(({ sha256, value }) => ({ sha256, value })) };
}
function restoreMaterialsV4(data, materials) {
    function restore(input, source = false, sourceData = true) {
        if (!input || typeof input !== 'object')
            return;
        if (Array.isArray(input)) {
            for (const child of input)
                restore(child, false, sourceData);
            return;
        }
        // Only detached DATA from clone reaches restoration.
        const record = input;
        for (const key of Object.keys(record)) {
            const child = record[key];
            if (sourceData && key === 'material' && materialSlot(record, source)) {
                const material = typeof child === 'string' ? materials.get(child) : undefined;
                if (material === undefined)
                    fail('SCHEMA_MATERIAL_REFERENCE_MISSING');
                record[key] = material;
            }
            else
                restore(child, sourceData && sourceSlot(record, key), sourceData && !authorDataSlot(key));
        }
    }
    restore(data);
    return data;
}
/** Decodes the private transport before the usual logical contract checks.
 * Persisted records and all logical hashes still contain their full material. */
export function unpackSchemaEnvelopeV4(input, maxBytes, recordBounds, identity) {
    if (input.schemaVersion !== 1 || input.encoding !== 'native-mvu-private-material-envelope-v4') {
        fail('SCHEMA_MATERIAL_ENVELOPE_VERSION');
    }
    const limits = cloneBudget(maxBytes, recordBounds, executionCloneBounds);
    const data = clone(input.data, maxBytes, limits.depth, limits.nodes, undefined, undefined, limits.arrayLength);
    const materials = identity ?? new Map();
    let bytes = 0, nodes = 0;
    for (const row of input.materials) {
        if (materials.has(row.sha256))
            continue;
        const material = packetMaterial(row.value);
        if (row.sha256 !== material.sha256)
            fail('SCHEMA_MATERIAL_REFERENCE_MISMATCH');
        bytes += material.bytes;
        nodes += material.nodes;
        if (bytes > sourceMaterialBounds.bytes)
            fail('SCHEMA_DATA_BYTE_LIMIT');
        if (nodes > sourceMaterialBounds.nodes)
            fail('SCHEMA_DATA_NODE_LIMIT');
        materials.set(row.sha256, material.value);
    }
    return restoreMaterialsV4(data, materials);
}
/** Local consumers use the same DATA owner without a second transport parse. */
export function cloneSchemaEnvelopeV4(input, maxBytes, recordBounds) {
    const packed = packSchemaEnvelopeV4(input, maxBytes, recordBounds);
    return restoreMaterialsV4(packed.data, new Map(packed.materials.map(row => [row.sha256, row.value])));
}
/** One synchronous trace parser owns this cloner. It cannot outlive that
 * parse or be reused across a mutable caller boundary. Repeated full Source
 * objects are captured once; each frame keeps its own existing DATA budget. */
export function schemaEnvelopeSequenceClonerV4(budget) {
    return envelopeSequenceClonerV4(executionCloneBounds, budget);
}
/** A Journal cut owns one descriptor material dictionary across its records.
 * Metadata is bounded per row; unique Source bytes/nodes retain the original
 * whole-cut 64 MiB/524288 budget and same-SHA object sharing. */
export function schemaDescriptorEnvelopeSequenceClonerV4() {
    return envelopeSequenceClonerV4(descriptorCloneBounds);
}
function envelopeSequenceClonerV4(maximum, budget) {
    const captured = new WeakMap(), canonical = new Map();
    const aggregate = budget ?? { bytes: 0, nodes: 0 };
    return (input, maxBytes, recordBounds) => {
        const packed = packMaterialEnvelopeV4(input, maxBytes, recordBounds, maximum, captured, canonical, aggregate, budget?.hashes);
        return restoreMaterialsV4(packed.data, new Map(packed.materials.map(row => [row.sha256, row.value])));
    };
}
/** One live Worker transport owns this sender and its receiver's material
 * dictionary. Full Source bytes cross that channel once per actual SHA; later
 * frames carry references to those already owned bytes, never identity claims
 * inferred from a Native cut, Source version or abbreviated history digest. */
export function schemaEnvelopeWireSenderV4() {
    const captured = new WeakMap(), canonical = new Map();
    const aggregate = { bytes: 0, nodes: 0 };
    const sent = new Set();
    return (input, maxBytes, recordBounds) => {
        const packed = packMaterialEnvelopeV4(input, maxBytes, recordBounds, executionCloneBounds, captured, canonical, aggregate);
        const materials = packed.materials.filter(row => !sent.has(row.sha256));
        for (const row of materials)
            sent.add(row.sha256);
        return { ...packed, materials };
    };
}
/** Split only explicitly sequence-owned fields before cloning metadata. Each
 * returned field still needs its own DATA parser; no aggregate history budget
 * is substituted for the per-frame execution contract. Accessors and proxies
 * retain the ordinary JSON boundary without invoking authored properties. */
export function splitSchemaEnvelopeV4(input, fields, maxBytes, recordBounds) {
    if (!input || typeof input !== 'object' || Array.isArray(input) || types.isProxy(input))
        fail('SCHEMA_DATA_INVALID');
    const descriptors = Object.getOwnPropertyDescriptors(input), values = {};
    for (const key of fields) {
        const descriptor = descriptors[key];
        if (!descriptor || !own(descriptor, 'value'))
            fail('SCHEMA_DATA_INVALID');
        Object.defineProperty(values, key, { value: descriptor.value, enumerable: true, writable: true, configurable: true });
        descriptors[key] = { ...descriptor, value: null };
    }
    return { header: cloneSchemaEnvelopeV4(Object.create(Object.getPrototypeOf(input), descriptors), maxBytes, recordBounds),
        fields: values };
}
/** The historical sequence itself has no frame-sized item-count limit. Its
 * elements remain independently bounded and parsed by their execution owner. */
export function schemaSequenceItemsV4(input) {
    if (!Array.isArray(input) || types.isProxy(input))
        fail('SCHEMA_DATA_INVALID');
    const descriptors = Object.getOwnPropertyDescriptors(input);
    const length = descriptors.length.value;
    if (Reflect.ownKeys(descriptors).length !== length + 1)
        fail('SCHEMA_DATA_INVALID');
    const result = [];
    for (let index = 0; index < length; index++) {
        const descriptor = descriptors[String(index)];
        if (!descriptor || !own(descriptor, 'value'))
            fail('SCHEMA_DATA_INVALID');
        result.push(descriptor.value);
    }
    return result;
}
/** Host descriptors keep their existing metadata depth while using the same
 * full Source owner as the v4 execution transport. */
export function cloneSchemaDescriptorEnvelopeV4(input, maxBytes, recordBounds) {
    const packed = packMaterialEnvelopeV4(input, maxBytes, recordBounds, descriptorCloneBounds);
    return restoreMaterialsV4(packed.data, new Map(packed.materials.map(row => [row.sha256, row.value])));
}
export function cloneSchemaValues(input) {
    const value = clone(input, MVU_SCHEMA_BOUNDS.valuesBytes, MVU_SCHEMA_BOUNDS.dataDepth, MVU_SCHEMA_BOUNDS.dataNodes);
    if (!object(value))
        fail('SCHEMA_ROOT_OBJECT_REQUIRED');
    return value;
}
export function schemaTextSha256(text) {
    if (typeof text !== 'string')
        fail('SCHEMA_TEXT_REQUIRED');
    return createHash('sha256').update(text, 'utf8').digest('hex');
}
