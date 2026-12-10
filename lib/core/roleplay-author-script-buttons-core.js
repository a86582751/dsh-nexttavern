// Generated from runtime/alpha3/src/core/roleplay-author-script-buttons-core.ts; edit the TypeScript source.
/** Each script owns its presentation settings. A fork copies their selected
 * values without changing the original card or the script's execution source. */
import { recordSha256 } from './roleplay-data.js';
function path(pointer) {
    const keys = pointer.split('/').slice(1).map(key => key.replace(/~1/g, '/').replace(/~0/g, '~'));
    const extension = keys.indexOf('extensions');
    if (extension < 0 || keys[extension + 1] !== 'tavern_helper' || keys[extension + 2] !== 'scripts')
        throw Error('AUTHOR_SCRIPT_BUTTON_SOURCE_UNAVAILABLE');
    return keys.slice(extension + 3);
}
function object(value) {
    return value && typeof value === 'object' ? value : undefined;
}
const helper = (extensions) => object(object(extensions)?.tavern_helper);
function descriptor(scripts, keys) {
    let value = scripts;
    for (const key of keys)
        value = object(value)?.[key];
    return object(value);
}
function scriptPresentation(script, extensions) {
    const value = descriptor(helper(extensions)?.scripts, path(script.pointer));
    if (!value || script.scriptId && value.id !== undefined && value.id !== script.scriptId)
        throw Error('AUTHOR_NATIVE_SCRIPT_ADDRESS_UNAVAILABLE');
    const button = object(value.button);
    return { enabled: button?.enabled !== false, buttons: (button?.buttons ?? []),
        info: typeof value.info === 'string' ? value.info : undefined };
}
function copyButtons(buttons) {
    return buttons.map(button => ({ name: button.name, visible: button.visible }));
}
export function captureAuthorNativeScriptButtons(program, metadata, pin, localRevision = 0) {
    const overrides = new Map(pin?.lists.map(row => [row.pointer, row.buttons]));
    const infos = new Map(pin?.infos?.map(row => [row.pointer, row.info]));
    return { sourceSha256: metadata.source.sourceSha256, revision: metadata.revision + localRevision, identitySha256: metadata.identitySha256,
        scripts: program.scripts.filter(script => script.enabled).map(script => {
            const { enabled, buttons, info } = scriptPresentation(script, metadata.extensions);
            const description = infos.get(script.pointer) ?? info;
            return { scriptId: script.scriptId ?? script.identity, identity: script.identity, enabled, buttons: copyButtons(overrides.get(script.pointer) ?? buttons),
                ...description === undefined ? {} : { info: description } };
        }) };
}
export function projectAuthorScriptButtonExtensions(extensions, pin) {
    const current = helper(extensions);
    if (!pin || !current)
        return extensions;
    const updates = new Map();
    for (const { pointer, buttons } of pin.lists)
        updates.set(pointer, { buttons });
    for (const { pointer, info } of pin.infos ?? [])
        updates.set(pointer, { ...updates.get(pointer), info });
    if (!updates.size)
        return extensions;
    let scripts = current.scripts;
    for (const [pointer, update] of updates) {
        const keys = path(pointer);
        if (!descriptor(scripts, keys))
            continue;
        function replace(node, index) {
            const value = object(node);
            if (index === keys.length)
                return { ...value,
                    ...update.buttons ? { button: { ...object(value.button), buttons: update.buttons } } : {},
                    ...update.info === undefined ? {} : { info: update.info } };
            const key = keys[index], child = replace(value[key], index + 1);
            if (Array.isArray(node)) {
                const copy = node.slice();
                copy[Number(key)] = child;
                return copy;
            }
            return { ...value, [key]: child };
        }
        scripts = replace(scripts, 0);
    }
    return { ...object(extensions), tavern_helper: { ...current, scripts } };
}
export function projectAuthorScriptButtonCharacter(character, pin) {
    if (!pin)
        return character;
    const data = object(character.data);
    if (!data)
        return { ...character, extensions: projectAuthorScriptButtonExtensions(character.extensions, pin) };
    const extensions = projectAuthorScriptButtonExtensions(data.extensions, pin);
    return { ...character, extensions, data: { ...data, extensions } };
}
export function validateAuthorScriptButtonPinV1(raw) {
    const pin = raw;
    return pin?.schemaVersion === 1 && pin.encoding === 'native-author-script-button-pin-v1' && Array.isArray(pin.lists)
        && pin.lists.every(row => typeof row?.pointer === 'string' && validButtons(row.buttons))
        && (pin.infos === undefined || Array.isArray(pin.infos) && pin.infos.every(row => typeof row?.pointer === 'string' && typeof row.info === 'string'));
}
const validButtons = (buttons) => Array.isArray(buttons)
    && buttons.every(row => typeof row?.name === 'string' && typeof row?.visible === 'boolean');
const same = (a, b) => recordSha256(a) === recordSha256(b);
const storagePrefix = (source) => `${source.sessionId}__script-buttons-v1_${source.original.importRecordRef.sha256}_`;
export function createRoleplayAuthorScriptButtonsCoreV1(deps) {
    const { table } = deps;
    function readEvent(key) {
        const value = table.get(key);
        if (value?.encoding !== 'native-author-script-button-event-v1' && value?.encoding !== 'native-author-script-info-event-v1')
            throw Error('AUTHOR_SCRIPT_BUTTON_HISTORY_MISSING');
        return value;
    }
    function captured(source) {
        const inherited = deps.readInherited(source);
        const lists = new Map(inherited?.lists.map(row => [row.pointer, row.buttons]));
        const infos = new Map(inherited?.infos?.map(row => [row.pointer, row.info]));
        let localRevision = 0;
        for (const [, raw] of table.entriesPrefix(storagePrefix(source) + 'head_')) {
            const head = raw, event = readEvent(head.eventKey);
            if (event.encoding === 'native-author-script-info-event-v1')
                infos.set(event.pointer, event.info);
            else
                lists.set(event.pointer, event.buttons);
            localRevision += head.revision;
        }
        const pin = lists.size || infos.size ? { schemaVersion: 1, encoding: 'native-author-script-button-pin-v1',
            lists: [...lists].map(([pointer, buttons]) => ({ pointer, buttons })),
            ...infos.size ? { infos: [...infos].map(([pointer, info]) => ({ pointer, info })) } : {} } : undefined;
        return { pin, localRevision };
    }
    function read(program, metadata) {
        const { pin, localRevision } = captured(metadata.source);
        return captureAuthorNativeScriptButtons(program, metadata, pin, localRevision);
    }
    async function put(key, row) {
        try {
            await table.put(key, row);
        }
        catch (error) {
            if (!same(table.get(key), row))
                throw error;
        }
    }
    return { read, pin: (source) => captured(source).pin,
        async mutate(sid, program, realm, request, current, signal) {
            return deps.withSourceLock(sid, async () => {
                const assertCurrent = () => { signal.throwIfAborted(); if (!current())
                    throw Error('AUTHOR_SCRIPT_BUTTON_SOURCE_CHANGED'); };
                assertCurrent();
                const scripts = program.scripts.filter(script => script.enabled && script.realmId === realm.realmId);
                if (scripts.length !== 1)
                    throw Error('AUTHOR_NATIVE_SCRIPT_ADDRESS_UNAVAILABLE');
                const script = scripts[0];
                const writesInfo = 'info' in request;
                if ((writesInfo ? typeof request.info !== 'string' || 'buttons' in request : !validButtons(request.buttons))
                    || typeof request.operationId !== 'string' || !request.operationId.length)
                    throw Error('AUTHOR_SCRIPT_BUTTONS_INVALID');
                const data = deps.readAuthorMetadata(sid);
                if (!data)
                    throw Error('AUTHOR_SCRIPT_BUTTON_SOURCE_UNAVAILABLE');
                const prefix = storagePrefix(data.source), scriptKey = recordSha256(writesInfo ? [script.pointer, 'info'] : script.pointer), headKey = prefix + 'head_' + scriptKey, eventKey = prefix + 'event_' + recordSha256([scriptKey, request.operationId]), head = table.get(headKey);
                const updated = writesInfo ? { encoding: 'native-author-script-info-event-v1', info: request.info }
                    : { encoding: 'native-author-script-button-event-v1', buttons: copyButtons(request.buttons) };
                const requestSha256 = recordSha256('info' in updated ? updated.info : updated.buttons);
                let event = table.get(eventKey);
                const reply = (revision) => ({ schemaVersion: 1, kind: 'edited-data',
                    receipt: { schemaVersion: 1, encoding: 'native-author-script-button-receipt-v1', operationId: request.operationId, revision },
                    buttons: read(program, data) });
                if (event) {
                    if (event.requestSha256 !== requestSha256)
                        throw Error('AUTHOR_SCRIPT_BUTTON_OPERATION_CHANGED');
                    for (let key = head?.eventKey; key; key = readEvent(key).previous ?? undefined) {
                        if (key === eventKey)
                            return reply(event.revision);
                    }
                    if (event.previous !== (head?.eventKey ?? null))
                        throw Error('AUTHOR_SCRIPT_BUTTON_BASIS_CHANGED');
                }
                const { pin, localRevision } = captured(data.source);
                const selected = scriptPresentation(script, data.extensions);
                if (request.basis) {
                    const sameField = writesInfo
                        ? request.basis.info === (pin?.infos?.find(row => row.pointer === script.pointer)?.info ?? selected.info ?? '')
                        : same(request.basis.buttons, pin?.lists.find(row => row.pointer === script.pointer)?.buttons ?? selected.buttons);
                    if (request.basis.identitySha256 !== data.identitySha256 || !sameField)
                        throw Error('AUTHOR_SCRIPT_BUTTON_BASIS_CHANGED');
                }
                else if (request.expectedSourceSha256 !== data.source.sourceSha256 || request.expectedRevision !== data.revision + localRevision) {
                    throw Error('AUTHOR_SCRIPT_BUTTON_BASIS_CHANGED');
                }
                if (!event) {
                    event = { schemaVersion: 1, ...updated, pointer: script.pointer,
                        operationId: request.operationId, requestSha256, previous: head?.eventKey ?? null, revision: (head?.revision ?? 0) + 1 };
                    await put(eventKey, event);
                }
                assertCurrent();
                const next = { schemaVersion: 1, encoding: 'native-author-script-button-head-v1', eventKey, revision: event.revision };
                await put(headKey, next);
                return reply(event.revision);
            }, signal);
        },
    };
}
