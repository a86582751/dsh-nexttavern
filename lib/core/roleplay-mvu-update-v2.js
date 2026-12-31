// Generated from runtime/alpha3/src/core/roleplay-mvu-update-v2.ts; edit the TypeScript source.
/** Bounded data-only MVU v2. It deliberately uses atomic refusal, rather than
 * the upstream helper's per-command skip policy. No script or writer runs here. */
import { recordSha256 } from './roleplay-data.js';
import { MVU_UPDATE_BOUNDS as B, reduceMvuUpdateOperations } from './roleplay-mvu-update.js';
const version = { schemaVersion: 2, protocol: 'native-mvu-update-v2' };
const policy = { ...version, errorPolicy: 'atomic-refusal' };
const forbidden = new Set(['__proto__', 'constructor', 'prototype']);
const own = (value, key) => Object.prototype.hasOwnProperty.call(value, key);
const object = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const escaped = (key) => key.replace(/~/g, '~0').replace(/\//g, '~1');
const pointerOf = (parts) => parts.length ? '/' + parts.map(escaped).join('/') : '';
class Refusal extends Error {
    code;
    pointer;
    operationIndex;
    constructor(code, pointer, operationIndex) {
        super(code);
        this.code = code;
        this.pointer = pointer;
        this.operationIndex = operationIndex;
    }
}
function reject(code, pointer, index) { throw new Refusal(code, pointer, index); }
function rejected(error, index) {
    return { kind: 'rejected', ...version, code: error instanceof Refusal ? error.code : 'UPDATE_INPUT_UNKNOWN',
        ...(error instanceof Refusal && error.pointer !== undefined ? { pointer: error.pointer } : {}),
        ...(error instanceof Refusal && error.operationIndex !== undefined ? { operationIndex: error.operationIndex } :
            index !== undefined ? { operationIndex: index } : {}) };
}
function exact(value, fields, code = 'OPERATION_SHAPE') {
    if (fields.some(key => !own(value, key)) || Object.keys(value).some(key => !fields.includes(key)))
        reject(code);
}
/** Raw operations also come from guest output. Validate descriptors before
 * reading properties, and detach aliases without invoking getters/toJSON. */
function clone(input, depthLimit = B.dataDepth) {
    let nodes = 0, bytes = 0;
    const ancestors = new Set();
    function visit(value, depth, path) {
        if (++nodes > B.nodes)
            reject('DATA_NODE_LIMIT', path);
        if (depth > depthLimit)
            reject('DATA_DEPTH_LIMIT', path);
        if (value === null || typeof value === 'boolean')
            return value;
        if (typeof value === 'number') {
            if (!Number.isFinite(value) || Math.abs(value) > B.numberMagnitude)
                reject('NUMBER_LIMIT', path);
            return Object.is(value, -0) ? 0 : value;
        }
        if (typeof value === 'string') {
            bytes += Buffer.byteLength(value, 'utf8');
            if (bytes > B.dataBytes)
                reject('DATA_BYTE_LIMIT', path);
            return value;
        }
        if (!value || typeof value !== 'object')
            reject('NON_JSON_VALUE', path);
        if (ancestors.has(value))
            reject('CYCLIC_VALUE', path);
        const array = Array.isArray(value), proto = Object.getPrototypeOf(value);
        if (array ? proto !== Array.prototype : proto !== Object.prototype && proto !== null)
            reject('OBJECT_PROTOTYPE', path);
        if (Object.getOwnPropertySymbols(value).length)
            reject('NON_JSON_VALUE', path);
        const descriptors = Object.getOwnPropertyDescriptors(value);
        ancestors.add(value);
        const result = array ? [] : {};
        if (array) {
            const length = descriptors.length?.value;
            if (typeof length !== 'number' || !Number.isSafeInteger(length) || length > B.arrayLength)
                reject('ARRAY_LIMIT', path);
            if (Object.keys(descriptors).some(key => key !== 'length' && (!/^(0|[1-9]\d*)$/.test(key) || Number(key) >= length))) {
                reject('ARRAY_PROPERTY', path);
            }
            for (let i = 0; i < length; i++) {
                const descriptor = descriptors[String(i)];
                if (!descriptor || !own(descriptor, 'value') || !descriptor.enumerable)
                    reject('NON_JSON_VALUE', path);
                result.push(visit(descriptor.value, depth + 1, `${path}/${i}`));
            }
        }
        else
            for (const key of Object.keys(descriptors)) {
                bytes += Buffer.byteLength(key, 'utf8');
                if (bytes > B.dataBytes)
                    reject('DATA_BYTE_LIMIT', path);
                if (forbidden.has(key))
                    reject('PROTOTYPE_KEY', `${path}/${escaped(key)}`);
                const descriptor = descriptors[key];
                if (!own(descriptor, 'value') || !descriptor.enumerable)
                    reject('NON_JSON_VALUE', path);
                result[key] = visit(descriptor.value, depth + 1, `${path}/${escaped(key)}`);
            }
        ancestors.delete(value);
        return result;
    }
    const result = visit(input, 0, '');
    if (Buffer.byteLength(JSON.stringify(result), 'utf8') > B.dataBytes)
        reject('DATA_BYTE_LIMIT');
    return result;
}
function numerical(value) {
    const result = clone(value);
    if (!object(result))
        reject('ROOT_OBJECT_REQUIRED', '');
    return result;
}
/** A finite literal grammar, not JavaScript/JSON5/YAML. The same quotes can
 * delimit string values and object keys; backticks never interpolate. */
class Literals {
    text;
    captureSyntax;
    offset = 0;
    nodes = 0;
    elements = [];
    fields;
    constructor(text, captureSyntax = false) {
        this.text = text;
        this.captureSyntax = captureSyntax;
    }
    whitespace() { while (this.offset < this.text.length && /[\x20\t\r\n]/.test(this.text[this.offset]))
        this.offset++; }
    string() {
        const quote = this.text[this.offset++], chunks = [];
        while (this.offset < this.text.length) {
            const char = this.text[this.offset++];
            if (char === quote)
                return chunks.join('');
            if (char.charCodeAt(0) < 32)
                reject('STRING_CONTROL_CHARACTER');
            if (quote === '`' && char === '$' && this.text[this.offset] === '{')
                reject('STRING_INTERPOLATION_UNSUPPORTED');
            if (char !== '\\') {
                chunks.push(char);
                continue;
            }
            const next = this.text[this.offset++];
            const escapes = { '"': '"', "'": "'", '`': '`', '\\': '\\', '/': '/', 'b': '\b', 'f': '\f', 'n': '\n', 'r': '\r', 't': '\t' };
            if (next === 'u') {
                const hex = this.text.slice(this.offset, this.offset + 4);
                if (!/^[0-9a-fA-F]{4}$/.test(hex))
                    reject('STRING_ESCAPE');
                chunks.push(String.fromCharCode(parseInt(hex, 16)));
                this.offset += 4;
            }
            else if (next !== undefined && own(escapes, next))
                chunks.push(escapes[next]);
            else
                reject('STRING_ESCAPE');
        }
        reject('UNTERMINATED_STRING');
    }
    value(depth = 0) {
        if (++this.nodes > B.nodes)
            reject('DATA_NODE_LIMIT');
        if (depth > B.dataDepth + 3)
            reject('DATA_DEPTH_LIMIT');
        this.whitespace();
        const char = this.text[this.offset];
        if (char === '"' || char === "'" || char === '`')
            return this.string();
        if (char === '[' || char === '{') {
            const array = char === '[', end = array ? ']' : '}', result = array ? [] : {}, keys = new Set();
            this.offset++;
            this.whitespace();
            if (this.text[this.offset] === end) {
                this.offset++;
                return result;
            }
            while (this.offset < this.text.length) {
                this.whitespace();
                let key = '';
                if (!array) {
                    if (!['"', "'", '`'].includes(this.text[this.offset] ?? ''))
                        reject('NON_LITERAL_JSON');
                    key = this.string();
                    if (keys.has(key))
                        reject('DUPLICATE_JSON_KEY');
                    if (forbidden.has(key))
                        reject('PROTOTYPE_KEY');
                    keys.add(key);
                    this.whitespace();
                    if (this.text[this.offset++] !== ':')
                        reject('NON_LITERAL_JSON');
                }
                this.whitespace();
                const start = this.offset;
                if (this.captureSyntax && depth === 0 && array)
                    this.fields = new Map();
                const item = this.value(depth + 1);
                if (this.captureSyntax && depth === 1 && !array)
                    this.fields?.set(key, { start, end: this.offset });
                if (this.captureSyntax && depth === 0 && array)
                    this.elements.push({ start, end: this.offset, fields: this.fields });
                if (array) {
                    if (result.length >= B.arrayLength)
                        reject('ARRAY_LIMIT');
                    result.push(item);
                }
                else
                    result[key] = item;
                this.whitespace();
                const separator = this.text[this.offset++];
                if (separator === end)
                    return result;
                if (separator !== ',')
                    reject('NON_LITERAL_JSON');
            }
            reject('NON_LITERAL_JSON');
        }
        const literal = /^(?:true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?)/.exec(this.text.slice(this.offset))?.[0];
        if (!literal)
            reject('UNSUPPORTED_VALUE_EXPRESSION');
        this.offset += literal.length;
        return clone(JSON.parse(literal));
    }
}
function pathParts(path) {
    if (typeof path !== 'string' || Buffer.byteLength(path, 'utf8') > B.pathBytes)
        reject('LEGACY_PATH_FORMAT');
    if (path === '')
        return [];
    const reader = new Literals(path), parts = [];
    function add(key) {
        if (forbidden.has(key))
            reject('PROTOTYPE_KEY');
        if (parts.length >= B.pathDepth)
            reject('PATH_DEPTH_LIMIT');
        parts.push(key);
    }
    while (reader.offset < path.length) {
        const char = path[reader.offset];
        if (char === '[') {
            reader.offset++;
            reader.whitespace();
            const next = path[reader.offset];
            let key;
            if (next === '"' || next === "'" || next === '`')
                key = reader.string();
            else {
                const start = reader.offset;
                while (reader.offset < path.length && path[reader.offset] !== ']')
                    reader.offset++;
                key = path.slice(start, reader.offset).trim();
                if (!key || /[\[\]'"`()]/.test(key))
                    reject('LEGACY_PATH_FORMAT');
            }
            reader.whitespace();
            if (path[reader.offset++] !== ']')
                reject('LEGACY_PATH_FORMAT');
            add(key);
        }
        else {
            let key;
            if (char === '"' || char === "'" || char === '`')
                key = reader.string();
            else {
                const start = reader.offset;
                while (reader.offset < path.length && path[reader.offset] !== '.' && path[reader.offset] !== '[')
                    reader.offset++;
                key = path.slice(start, reader.offset);
                if (!key || key !== key.trim() || /[\]'"`()]/.test(key))
                    reject('LEGACY_PATH_FORMAT');
            }
            add(key);
        }
        if (reader.offset === path.length)
            break;
        if (path[reader.offset] === '[')
            continue;
        if (path[reader.offset++] !== '.' || reader.offset === path.length || path[reader.offset] === '[')
            reject('LEGACY_PATH_FORMAT');
    }
    return parts;
}
function validateParts(input) {
    if (!Array.isArray(input) || input.length > B.pathDepth || input.some(x => typeof x !== 'string'))
        reject('LEGACY_PATH_FORMAT');
    const parts = input;
    // Joining here measures only cost; it never reparses or resolves literal segments.
    if (Buffer.byteLength(parts.join('.'), 'utf8') > B.pathBytes)
        reject('PATH_BYTE_LIMIT');
    for (const key of parts)
        if (forbidden.has(key))
            reject('PROTOTYPE_KEY', pointerOf(parts));
    return [...parts];
}
function jsonPointer(path) {
    if (typeof path !== 'string' || Buffer.byteLength(path, 'utf8') > B.pathBytes || path !== '' && !path.startsWith('/'))
        reject('POINTER_FORMAT');
    if (path === '')
        return [];
    const segments = path.slice(1).split('/');
    if (segments.length > B.pathDepth)
        reject('POINTER_DEPTH_LIMIT', path);
    const parts = segments.map(key => {
        if (/~(?:[^01]|$)/.test(key))
            reject('POINTER_ESCAPE', path);
        return key.replace(/~1/g, '/').replace(/~0/g, '~');
    });
    return validateParts(parts);
}
function command(type, path, args) {
    if (args.length > B.arrayLength)
        reject('ARRAY_LIMIT');
    if (type === 'move')
        reject('LEGACY_COMMAND_UNSUPPORTED');
    if (type === 'assign')
        type = 'insert';
    if (type === 'remove' || type === 'unset')
        type = 'delete';
    if (type === 'add') {
        if (args.length !== 1)
            reject('LEGACY_ARGUMENT_COUNT');
        return { type, path, delta: clone(args[0]) };
    }
    if (type !== 'set' && type !== 'insert' && type !== 'delete')
        reject('LEGACY_COMMAND_UNSUPPORTED');
    if (type !== 'delete' && args.length < 1)
        reject('LEGACY_ARGUMENT_COUNT');
    return { type, path, args: args.map(value => clone(value)) };
}
const invocation = /\b_\s*\.\s*[a-zA-Z]+\s*\(/;
/** Fixed MVU v0.196 structural semantics over the supported literal grammar.
 * Keep UTF-16 positions while hiding reasoning. Quotes/comments own their
 * contents, so tag-shaped data cannot change the surrounding block structure. */
function scanUpdate(narrative) {
    const visible = narrative.split(''), tokens = [], thoughts = [];
    let quote = '', depth = 0;
    const hide = (start, end) => {
        for (let i = start; i < end; i++)
            if (narrative[i] !== '\r' && narrative[i] !== '\n')
                visible[i] = ' ';
    };
    for (let i = 0; i < narrative.length; i++) {
        const char = narrative[i];
        if (thoughts.length) {
            const tag = char === '<' ? /^<(\/?)\s*(think|thinking|reasoning|analysis|analyze)\b[^>]*>/i.exec(narrative.slice(i)) : null;
            if (tag) {
                const name = tag[2].toLowerCase();
                if (tag[1] && thoughts.at(-1) === name)
                    thoughts.pop();
                else if (!tag[1])
                    thoughts.push(name);
                hide(i, i + tag[0].length);
                i += tag[0].length - 1;
            }
            else
                hide(i, i + 1);
            continue;
        }
        if (quote) {
            if (char === '\\')
                i++;
            else if (char === quote)
                quote = '';
            continue;
        }
        if (depth && narrative.startsWith('//', i)) {
            const end = narrative.indexOf('\n', i);
            i = end < 0 ? narrative.length : end - 1;
            continue;
        }
        if (depth && narrative.startsWith('/*', i)) {
            const end = narrative.indexOf('*/', i + 2);
            i = end < 0 ? narrative.length : end + 1;
            continue;
        }
        if (depth && (char === '"' || char === "'" || char === '`')) {
            quote = char;
            continue;
        }
        if (char !== '<')
            continue;
        const tag = /^<(\/?)\s*(updatevariable|variableupdate|update|json_?patch|think|thinking|reasoning|analysis|analyze)\b[^>]*>/i
            .exec(narrative.slice(i));
        if (!tag)
            continue;
        const name = tag[2].toLowerCase(), end = i + tag[0].length;
        if (/^(think|thinking|reasoning|analysis|analyze)$/.test(name)) {
            if (!tag[1])
                thoughts.push(name);
            hide(i, end);
        }
        else {
            const kind = name.startsWith('json') ? 'patch' : 'update', closing = !!tag[1];
            tokens.push({ kind, closing, start: i, end });
            depth = Math.max(0, depth + (closing ? -1 : 1));
        }
        i = end - 1;
    }
    return { visible: visible.join(''), tokens };
}
function bodiesOf(narrative) {
    if (typeof narrative !== 'string')
        reject('NARRATIVE_TYPE');
    if (Buffer.byteLength(narrative, 'utf8') > B.dataBytes)
        reject('NARRATIVE_BYTE_LIMIT');
    const scanned = scanUpdate(narrative), bodies = [], outside = [];
    let opening, cursor = 0;
    for (const token of scanned.tokens) {
        if (token.kind !== 'update') {
            if (!opening)
                reject('STRAY_UPDATE_MARKUP');
            continue;
        }
        if (!token.closing) {
            if (opening)
                reject('AMBIGUOUS_UPDATE_CONTAINER');
            outside.push(scanned.visible.slice(cursor, token.start));
            opening = token;
        }
        else {
            if (!opening)
                reject('UPDATE_CONTAINER_FORMAT');
            if (Buffer.byteLength(narrative.slice(opening.start, token.end), 'utf8') > B.blockBytes)
                reject('UPDATE_BLOCK_BYTE_LIMIT');
            bodies.push({ text: scanned.visible.slice(opening.end, token.start), start: opening.end });
            cursor = token.end;
            opening = undefined;
        }
    }
    if (opening)
        reject('UPDATE_CONTAINER_FORMAT');
    outside.push(scanned.visible.slice(cursor));
    const remainder = outside.join('');
    if (/<\/?\s*(?:updatevariable|variableupdate|update|json_?patch)\b/i.test(remainder))
        reject('UPDATE_CONTAINER_FORMAT');
    if (invocation.test(remainder))
        reject(bodies.length ? 'STRAY_UPDATE_MARKUP' : 'UPDATE_CONTAINER_REQUIRED');
    return { bodies, outside: remainder };
}
function jsonOperation(raw, options) {
    const value = clone(raw, B.dataDepth + 1);
    if (!object(value) || typeof value.op !== 'string')
        reject('OPERATION_SHAPE');
    if (value.op === 'delta' || value.op === 'insert') {
        exact(value, ['op', 'path', 'value']);
        const path = jsonPointer(value.path);
        if (value.op === 'delta')
            return { kind: 'legacy', command: command('add', path, [value.value]) };
        if (!path.length)
            reject('ROOT_INSERT_UNSUPPORTED', '');
        const key = path.pop();
        const selector = /^(0|[1-9]\d*)$/.test(key) ? Number(key) : key;
        return { kind: 'legacy', command: command('insert', path, [selector, value.value]) };
    }
    if (!['test', 'replace', 'add', 'remove', 'copy', 'move'].includes(value.op))
        reject('OPERATION_UNSUPPORTED');
    const fields = value.op === 'copy' || value.op === 'move' ? ['op', 'path', 'from'] :
        value.op === 'remove' ? ['op', 'path'] : ['op', 'path', 'value'];
    // RFC6902 ignores members outside this operation's execution fields. Only
    // an explicit parser policy opts in; normalized guest operations stay strict.
    if (options?.jsonPatchMembers === 'rfc6902') {
        if (fields.some(key => !own(value, key)))
            reject('OPERATION_SHAPE');
    }
    else
        exact(value, fields);
    jsonPointer(value.path);
    let operation;
    if (value.op === 'copy' || value.op === 'move') {
        jsonPointer(value.from);
        operation = { op: value.op, path: value.path, from: value.from };
    }
    else if (value.op === 'remove')
        operation = { op: 'remove', path: value.path };
    else
        operation = { op: value.op, path: value.path, value: clone(value.value) };
    // Shape validation is data-only. Do not re-encode guest data as narrative:
    // a wrapper's 64KiB limit is not the reducer's 1MiB data budget. Actual RFC
    // execution remains the unchanged old pure reducer, including all failures.
    return { kind: 'jsonpatch', operation };
}
function operationsOf(body, options, syntax, bodyStart = 0, operationStart = 0) {
    const reader = new Literals(body), result = [];
    while (reader.offset < body.length) {
        reader.whitespace();
        if (body.startsWith('//', reader.offset)) {
            while (reader.offset < body.length && body[reader.offset] !== '\n')
                reader.offset++;
            continue;
        }
        if (reader.offset === body.length)
            break;
        const index = operationStart + result.length;
        try {
            if (index >= B.operations)
                reject('OPERATION_LIMIT');
            const patch = /^<\s*json_?patch\b[^>]*>/i.exec(body.slice(reader.offset));
            if (patch) {
                reader.offset += patch[0].length;
                const patchStart = reader.offset;
                const patchReader = new Literals(body.slice(patchStart), !!syntax), raw = patchReader.value();
                patchReader.whitespace();
                reader.offset = patchStart + patchReader.offset;
                const close = /^<\/\s*json_?patch\b[^>]*>/i.exec(body.slice(reader.offset));
                if (!close)
                    reject('UPDATE_CONTENT_UNSUPPORTED');
                if (Buffer.byteLength(body.slice(patchStart, reader.offset), 'utf8') > B.jsonBytes)
                    reject('JSON_BYTE_LIMIT');
                reader.offset += close[0].length;
                if (!Array.isArray(raw))
                    reject('PATCH_ARRAY_REQUIRED');
                if (!raw.length)
                    reject('EMPTY_PATCH');
                for (const [patchIndex, value] of raw.entries()) {
                    const operationIndex = index + patchIndex;
                    try {
                        if (operationIndex >= B.operations)
                            reject('OPERATION_LIMIT');
                        result.push(jsonOperation(value, options));
                    }
                    catch (error) {
                        throw error instanceof Refusal ? new Refusal(error.code, error.pointer, operationIndex) : error;
                    }
                }
                if (syntax)
                    for (const [patchIndex, item] of patchReader.elements.entries()) {
                        const operation = raw[patchIndex], offset = bodyStart + patchStart;
                        syntax.push({ kind: 'jsonpatch', start: offset + item.start, end: offset + item.end,
                            type: object(operation) ? String(operation.op) : '',
                            ...object(operation) && typeof operation.path === 'string' ? { path: operation.path } : {},
                            ...object(operation) && typeof operation.from === 'string' ? { from: operation.from } : {},
                            args: [item.fields.get('value')].filter((span) => !!span)
                                .map(span => ({ start: offset + span.start, end: offset + span.end })) });
                    }
                continue;
            }
            const commandStart = reader.offset, argSpans = [];
            if (!body.startsWith('_.', reader.offset))
                reject('LEGACY_COMMAND_FORMAT');
            reader.offset += 2;
            const start = reader.offset;
            while (reader.offset < body.length && /[a-zA-Z]/.test(body[reader.offset]))
                reader.offset++;
            const type = body.slice(start, reader.offset);
            if (type === 'move')
                reject('LEGACY_COMMAND_UNSUPPORTED');
            if (body[reader.offset++] !== '(')
                reject('LEGACY_COMMAND_FORMAT');
            const args = [];
            reader.whitespace();
            if (body[reader.offset] !== ')')
                while (true) {
                    reader.whitespace();
                    const argStart = reader.offset;
                    args.push(reader.value());
                    argSpans.push({ start: bodyStart + argStart, end: bodyStart + reader.offset });
                    reader.whitespace();
                    if (body[reader.offset] === ')')
                        break;
                    if (body[reader.offset++] !== ',')
                        reject('UNSUPPORTED_VALUE_EXPRESSION');
                }
            reader.offset++;
            if (body[reader.offset++] !== ';')
                reject('LEGACY_SEMICOLON_REQUIRED');
            result.push({ kind: 'legacy', command: command(type, pathParts(args[0]), args.slice(1)) });
            if (syntax) {
                const comment = /^\s*\/\/([^\r\n]*)/.exec(body.slice(reader.offset));
                let reason;
                if (comment) {
                    const commentStart = reader.offset + comment[0].indexOf('//') + 2;
                    reason = { start: bodyStart + commentStart, end: bodyStart + reader.offset + comment[0].length };
                    reader.offset += comment[0].length;
                }
                syntax.push({ kind: 'legacy', start: bodyStart + commandStart, end: bodyStart + reader.offset, type,
                    args: argSpans, ...reason ? { reason } : {} });
            }
        }
        catch (error) {
            throw error instanceof Refusal ? new Refusal(error.code, error.pointer, error.operationIndex ?? index) : error;
        }
    }
    if (!result.length)
        reject('EMPTY_UPDATE');
    return result;
}
function normalized(raw) {
    const value = clone(raw, B.dataDepth + 3);
    if (!object(value))
        reject('OPERATION_SHAPE');
    if (value.kind === 'jsonpatch') {
        exact(value, ['kind', 'operation']);
        const next = jsonOperation(value.operation);
        if (next.kind !== 'jsonpatch')
            reject('OPERATION_KIND_MISMATCH');
        return next;
    }
    if (value.kind !== 'legacy')
        reject('OPERATION_KIND_UNSUPPORTED');
    exact(value, ['kind', 'command']);
    const cmd = value.command;
    if (!object(cmd) || typeof cmd.type !== 'string')
        reject('LEGACY_COMMAND_SHAPE');
    exact(cmd, cmd.type === 'add' ? ['type', 'path', 'delta'] : ['type', 'path', 'args'], 'LEGACY_COMMAND_SHAPE');
    if (!['set', 'add', 'insert', 'delete'].includes(cmd.type))
        reject('LEGACY_COMMAND_UNSUPPORTED');
    const path = validateParts(cmd.path);
    if (cmd.type === 'add')
        return { kind: 'legacy', command: command('add', path, [cmd.delta]) };
    if (!Array.isArray(cmd.args))
        reject('LEGACY_COMMAND_SHAPE');
    return { kind: 'legacy', command: command(cmd.type, path, cmd.args) };
}
function operationPackage(raw) {
    if (!Array.isArray(raw))
        reject('PATCH_ARRAY_REQUIRED');
    // Count bytes/nodes over the whole package, including its data envelopes.
    // A legacy value sits below array/op/command/args: reserve four levels here;
    // command() and the RFC parser independently enforce the value's own depth32.
    const safe = clone(raw, B.dataDepth + 4);
    if (safe.length > B.operations)
        reject('OPERATION_LIMIT');
    return safe.map((value, index) => {
        try {
            return normalized(value);
        }
        catch (error) {
            throw error instanceof Refusal ?
                new Refusal(error.code, error.pointer, index) : error;
        }
    });
}
function index(key, length, path) {
    if (!/^(0|[1-9]\d*)$/.test(key))
        reject('ARRAY_INDEX', path);
    const result = Number(key);
    if (!Number.isSafeInteger(result) || result >= length)
        reject('PATH_MISSING', path);
    return result;
}
function read(root, path) {
    let value = root;
    for (const key of path) {
        if (Array.isArray(value))
            value = value[index(key, value.length, pointerOf(path))];
        else if (object(value) && own(value, key))
            value = value[key];
        else
            reject('PATH_MISSING', pointerOf(path));
    }
    return value;
}
function write(root, path, value, remove = false) {
    if (!path.length) {
        if (remove)
            reject('ROOT_REMOVE_UNSUPPORTED', '');
        return numerical(value);
    }
    const parent = read(root, path.slice(0, -1)), key = path.at(-1);
    if (Array.isArray(parent)) {
        const i = index(key, parent.length, pointerOf(path));
        if (remove)
            parent.splice(i, 1);
        else
            parent[i] = value;
    }
    else if (object(parent) && own(parent, key)) {
        if (remove)
            delete parent[key];
        else
            parent[key] = value;
    }
    else
        reject('PATH_MISSING', pointerOf(path));
    return root;
}
function merge(target, source, depth = 0) {
    if (depth > B.dataDepth)
        reject('DATA_DEPTH_LIMIT');
    if (Array.isArray(source)) {
        const result = Array.isArray(target) ? target : [];
        for (let i = 0; i < source.length; i++)
            result[i] = merge(result[i] ?? null, source[i], depth + 1);
        return result;
    }
    if (object(source)) {
        if (Array.isArray(target))
            reject('MERGE_TYPE_UNSUPPORTED');
        const result = object(target) ? target : {};
        for (const key of Object.keys(source))
            result[key] = merge(result[key] ?? null, source[key], depth + 1);
        return result;
    }
    return clone(source);
}
function scalarNumber(value) {
    // Values are already detached finite JSON; conversion cannot call an author
    // getter or prototype override. This preserves the upstream VWD Number cast.
    let number;
    try {
        number = typeof value === 'number' ? value : Number(value);
    }
    catch {
        reject('NUMBER_LIMIT');
    }
    if (!Number.isFinite(number) || Math.abs(number) > B.numberMagnitude)
        reject('NUMBER_LIMIT');
    return Object.is(number, -0) ? 0 : number;
}
function applyLegacy(root, cmd) {
    const current = read(root, cmd.path), path = pointerOf(cmd.path);
    if (cmd.type === 'set') {
        const value = clone(cmd.args.at(-1));
        if (Array.isArray(current) && current.length === 2 && typeof current[1] === 'string' && !Array.isArray(current[0])) {
            current[0] = typeof current[0] === 'number' && value !== null ? scalarNumber(value) : value;
            return root;
        }
        return write(root, cmd.path, typeof current === 'number' && typeof value === 'string' ? scalarNumber(value) : value);
    }
    if (cmd.type === 'add') {
        const wrapped = Array.isArray(current) && current.length === 2 && typeof current[1] === 'string' && typeof current[0] !== 'object';
        const value = wrapped ? current[0] : current;
        let next;
        if (typeof value === 'number') {
            if (typeof cmd.delta !== 'number')
                reject('ADD_DELTA_NOT_NUMBER', path);
            // Enforce the finite JSON bound before rounding: twelve significant
            // digits can otherwise hide a sum just beyond the permitted magnitude.
            const sum = scalarNumber(value + cmd.delta);
            next = scalarNumber(parseFloat(sum.toPrecision(12)));
        }
        else {
            // Upstream updates a Date or non-numeric date string by a numeric
            // millisecond delta and always stores the ISO form. A VWD wrapper keeps
            // its description because only element zero is replaced.
            const date = typeof value === 'string' && Number.isNaN(Number(value)) ? new Date(value) : undefined;
            if (!date || Number.isNaN(date.getTime()))
                reject('ADD_TARGET_NOT_NUMBER', path);
            if (typeof cmd.delta !== 'number')
                reject('ADD_DELTA_NOT_NUMBER', path);
            const updated = new Date(date.getTime() + cmd.delta);
            // Upstream throws from toISOString when the shifted timestamp leaves the
            // Date range; the existing bounded-number refusal keeps the shared
            // rejection-code allowlist unchanged.
            if (Number.isNaN(updated.getTime()))
                reject('NUMBER_LIMIT', path);
            next = updated.toISOString();
        }
        if (wrapped) {
            current[0] = next;
            return root;
        }
        return write(root, cmd.path, next);
    }
    if (cmd.type === 'insert') {
        if (!object(current) && !Array.isArray(current))
            reject('INSERT_TARGET_NOT_COLLECTION', path);
        if (cmd.args.length === 1) {
            const value = clone(cmd.args[0]);
            if (Array.isArray(current))
                current.push(value);
            else {
                if (!object(value))
                    reject('MERGE_VALUE_NOT_OBJECT', path);
                merge(current, value);
            }
        }
        else {
            const key = cmd.args[0], value = clone(cmd.args[1]);
            if (Array.isArray(current)) {
                if (key !== '-' && typeof key !== 'number')
                    reject('ARRAY_INDEX', path);
                // JS splice intentionally supplies the upstream negative/oversize index semantics.
                current.splice(key === '-' ? current.length : key, 0, value);
            }
            else {
                if (typeof key !== 'string' && typeof key !== 'number')
                    reject('OBJECT_KEY_TYPE', path);
                if (forbidden.has(String(key)))
                    reject('PROTOTYPE_KEY', path);
                current[String(key)] = value;
            }
        }
        return root;
    }
    if (!cmd.args.length)
        return write(root, cmd.path, null, true);
    const selector = cmd.args[0];
    if (Array.isArray(current)) {
        const i = typeof selector === 'number' ? selector : current.findIndex(item => recordSha256(item) === recordSha256(selector));
        if (i < 0 || i >= current.length)
            reject('DELETE_TARGET_MISSING', path);
        current.splice(i, 1);
    }
    else if (object(current)) {
        // recordSha256 sorts keys, so insertion-order object index deletion cannot
        // be faithfully bound to this protocol's base hash. Array indices remain supported.
        if (typeof selector === 'number')
            reject('OBJECT_INDEX_UNSUPPORTED', path);
        if (typeof selector !== 'string')
            reject('OBJECT_KEY_TYPE', path);
        if (forbidden.has(selector))
            reject('PROTOTYPE_KEY', path);
        if (!own(current, selector))
            reject('DELETE_TARGET_MISSING', path);
        delete current[selector];
    }
    else
        reject('DELETE_TARGET_NOT_COLLECTION', path);
    return root;
}
/** The Source classifier consumes only the remainder of this same parsed
 * container. It cannot exempt unrelated state syntax elsewhere in the card. */
export function parseMvuUpdateRegionV2(narrative, options) {
    try {
        const region = bodiesOf(narrative);
        if (!region.bodies.length)
            return { candidate: { kind: 'no-update', ...version }, outside: region.outside };
        const syntax = [], parsed = [];
        for (const body of region.bodies)
            parsed.push(...operationsOf(body.text, options, syntax, body.start, parsed.length));
        const operations = operationPackage(parsed), descriptor = { ...policy, operations };
        return { candidate: { kind: 'parsed', ...descriptor, candidateSha256: recordSha256(descriptor) }, outside: region.outside, syntax: { commands: syntax } };
    }
    catch (error) {
        return { candidate: rejected(error), outside: narrative };
    }
}
/** Retain the Source policy marker while the scanner owns reasoning aliases.
 * Parsing original bytes also preserves tag-shaped data inside patch values. */
export function parseMvuUpdateAnalysisAliasRegionV2(narrative, options) {
    const analysisAlias = /<UpdateVariable>\s*<(analysis|Analysis)>[\s\S]*?<\/\1>/.test(narrative);
    return { ...parseMvuUpdateRegionV2(narrative, options), analysisAlias };
}
export function parseMvuUpdateV2(narrative, options) {
    return parseMvuUpdateRegionV2(narrative, options).candidate;
}
/** Keep each JSON Pointer segment literal, including dots and brackets in a key. */
export function mvuCommandPathFromPointer(pointer) {
    return pointer ? pointer.slice(1).split('/').map(key => '[' + JSON.stringify(key.replace(/~1/g, '/').replace(/~0/g, '~')) + ']').join('') : '';
}
/** MVU's two JSON Patch operations with one target and one value.
 * Patch add inserts a member. MVU add is an increment. */
export function mvuPatchValueCommandType(operation) {
    if (operation === 'replace')
        return 'set';
    if (operation === 'delta')
        return 'add';
}
/** Public callback DATA is sliced from the parser's original literal spans.
 * Pointer-to-path conversion is the explicit JSONPatch adapter, not a guess
 * about how an author originally spelled a legacy command. */
export function mvuCommandInfos(narrative, syntax, operations) {
    if (!operations.length)
        return [];
    if (!syntax || syntax.commands.length !== operations.length)
        throw Error('MVU_COMMAND_TOKENS_UNAVAILABLE');
    return syntax.commands.map(command => {
        const full_match = narrative.slice(command.start, command.end);
        if (command.kind === 'legacy') {
            const type = command.type === 'assign' ? 'insert' : command.type === 'unset' || command.type === 'remove' ? 'delete' : command.type;
            if (!['set', 'insert', 'delete', 'add', 'move'].includes(type))
                throw Error('MVU_COMMAND_INFO_UNSUPPORTED');
            return { type: type, full_match,
                args: command.args.map(span => narrative.slice(span.start, span.end)),
                reason: command.reason ? narrative.slice(command.reason.start, command.reason.end).trim() : '' };
        }
        const target = mvuCommandPathFromPointer(command.path), value = command.args[0], literal = value ? narrative.slice(value.start, value.end) : '';
        const type = mvuPatchValueCommandType(command.type);
        if (type)
            return { type, full_match, args: [target, literal], reason: 'json_patch' };
        if (command.type === 'remove')
            return { type: 'delete', full_match, args: [target], reason: 'json_patch' };
        if (command.type === 'move')
            return { type: 'move', full_match, args: [mvuCommandPathFromPointer(command.from), target], reason: 'json_patch' };
        if ((command.type === 'add' || command.type === 'insert') && command.path) {
            const segments = command.path.slice(1).split('/'), last = segments.pop().replace(/~1/g, '/').replace(/~0/g, '~');
            return { type: 'insert', full_match, args: [mvuCommandPathFromPointer(segments.length ? '/' + segments.join('/') : ''),
                    /^\d+$/.test(last) ? last : JSON.stringify(last), literal], reason: 'json_patch' };
        }
        throw Error('MVU_COMMAND_INFO_UNSUPPORTED');
    });
}
/** A callback supplies literal argument text. Consume that same bounded
 * grammar directly; never execute it or re-encode normalized operations. */
export function mvuOperationsFromCommandInfos(commands) {
    if (commands.length > B.operations)
        reject('OPERATION_LIMIT');
    const value = (text) => {
        const reader = new Literals(text), result = reader.value();
        reader.whitespace();
        if (reader.offset !== text.length)
            reject('UNSUPPORTED_VALUE_EXPRESSION');
        return result;
    };
    const path = (text) => pathParts(['"', "'", '`'].includes(text[0] ?? '') ? value(text) : text);
    return commands.map(item => {
        const parts = path(item.args[0] ?? '');
        if (item.type === 'move') {
            if (item.args.length !== 2)
                reject('LEGACY_ARGUMENT_COUNT');
            return { kind: 'jsonpatch', operation: { op: 'move', from: pointerOf(parts), path: pointerOf(path(item.args[1])) } };
        }
        return { kind: 'legacy', command: command(item.type, parts, item.args.slice(1).map(value)) };
    });
}
export function reduceMvuUpdateOperationsV2(baseValues, rawOperations) {
    let operationIndex;
    try {
        const supplied = operationPackage(rawOperations);
        const base = numerical(baseValues), baseValuesSha256 = recordSha256(base), operations = [];
        let values = base;
        for (const [i, op] of supplied.entries()) {
            operationIndex = i;
            if (op.kind === 'jsonpatch') {
                const result = reduceMvuUpdateOperations(values, [op.operation]);
                if (result.kind === 'rejected')
                    reject(result.code, result.pointer);
                values = result.values;
            }
            else
                values = numerical(applyLegacy(values, op.command));
            operations.push(op);
        }
        const valuesSha256 = recordSha256(values), descriptor = { ...policy, operations, baseValuesSha256, valuesSha256 };
        return { kind: 'prepared', ...descriptor, values, proposalSha256: recordSha256(descriptor) };
    }
    catch (error) {
        return rejected(error, operationIndex);
    }
}
export function prepareMvuUpdateV2(narrative, baseValues) {
    const candidate = parseMvuUpdateV2(narrative);
    return candidate.kind === 'parsed' ? reduceMvuUpdateOperationsV2(baseValues, candidate.operations) : candidate;
}
