// Generated from runtime/alpha3/src/ui/reader-native-document-sdk.ts; edit the TypeScript source.
/** Data and executable SDK delivered to each isolated Reader document.
 * The embedding frame retains all host permissions and receipt ownership. */
import { AUTHOR_NATIVE_MVU_HOOK_EVENTS } from '../core/author-native-mvu-hook-types.js';
import { AUTHOR_NATIVE_HELPER_COMPAT_VERSION } from '../core/author-native-origin.js';
import { createReaderDocumentLayoutRealm } from '../core/tavern-author-reader-document-layout.js';
import { READER_DOCUMENT_HEAD, READER_NATIVE_SDK_NAMES, READER_SCENE_BOOTSTRAP_SLOT, readerInlineScript } from '../core/reader-native-parent-realm.js';
import { createAuthorNativeMvuApi } from './author-native-mvu-sdk.js';
import { legacyLorebookEntriesV1 } from '../core/tavern-named-worldbook-data.js';
import { createAuthorNativeMvuTrialEvents } from './author-native-mvu-trial.js';
import { createAuthorNativeMvuHookGraph } from '../core/author-native-mvu-hook-graph.js';
import { createAuthorNativeEventOwner } from './author-native-events.js';
import { createAuthorNativeMessageReads, createAuthorNativeMessageVariables } from '../core/author-native-message-variables.js';
import { createAuthorNativeCurrentRegex, createAuthorNativeFormatterV1 } from '../core/author-native-current-regex.js';
import { TAVERN_PROMPT_TRANSFORM_LIMITS_V1 } from '../core/tavern-prompt-transform-types.mjs';
import { createAuthorNativeVariableWriters } from '../core/author-native-variable-writers.js';
import { createAuthorNativeGenerationApi } from '../core/author-native-generation-api.js';
import { createAuthorNativeCommandLanguageV1 } from '../core/author-native-commands.js';
function readerAvatarStyles(paths) {
    const background = (uri) => uri ? 'url(' + JSON.stringify(uri) + ')' : 'none';
    return paths ? '.user_avatar,.user-avatar{background-image:' + background(paths.user) + '}'
        + '.char_avatar,.char-avatar{background-image:' + background(paths.character) + '}' : '';
}
/** Runs only inside an opaque author frame. It exposes captured reads and
 * typed asynchronous Native writers, never application DOM or credentials. */
function readerNativeBootstrap(initial, channel, mounted, layoutConfig, createLayout, initialReadScope, createMvu, createEvents, createMessageReads, createMessageVariables, createCurrentRegex, createVariableWriters, routeEvents = false, createFormatter, formatterLimits, initialPresetLibrary, initialCharacterLibrary, createGeneration, generationRealmId = '', createCommands, createTrialEvents, createHookGraph, hookEvents = AUTHOR_NATIVE_MVU_HOOK_EVENTS, messageDrafts = false, helperVersion = AUTHOR_NATIVE_HELPER_COMPAT_VERSION, legacyLorebookEntries = legacyLorebookEntriesV1, avatarStyles = readerAvatarStyles, publications, sdkNames = READER_NATIVE_SDK_NAMES) {
    parent.dispatchEvent(new CustomEvent('nexttavern-author-realm-ready', { detail: window.frameElement }));
    const realm = window;
    realm.getTavernHelperVersion = () => helperVersion;
    const actualFrame = window.frameElement;
    let ownFrameHeight = actualFrame?.style.height, authorPaused = false;
    const frameObserver = actualFrame ? new MutationObserver(records => {
        if (!records.some(record => record.attributeName === 'height') && actualFrame.style.height === ownFrameHeight)
            return;
        ownFrameHeight = actualFrame.style.height;
        authorPaused = true;
        layout?.pause();
        send({ op: 'author-height', height: actualFrame.getBoundingClientRect().height });
    }) : undefined;
    frameObserver?.observe(actualFrame, { attributes: true, attributeFilter: ['style', 'height'] });
    let snapshot = initial, active = true, sequence = 0, documentReady = false;
    let presetLibrary = initialPresetLibrary, characterLibrary = initialCharacterLibrary;
    const libraryReads = new Map(), filters = new Map();
    const presetRead = (selector, operation) => {
        if (presetLibrary) {
            const read = { kind: 'preset', revision: presetLibrary.revision, selector, operation };
            libraryReads.set(JSON.stringify(read), read);
        }
    };
    let messageVariables;
    const messageData = () => messageVariables ??= createMessageVariables(snapshot, snapshot.numerical);
    let avatarStyle, appliedStyles, appliedPaths;
    const updateAvatarStyles = () => {
        const styles = publications?.styles(), paths = snapshot.avatarPaths;
        if (styles !== undefined) {
            if (styles === appliedStyles)
                return;
        }
        else {
            if (!paths && !avatarStyle)
                return;
            if (appliedPaths && paths?.user === appliedPaths.user && paths?.character === appliedPaths.character)
                return;
        }
        appliedStyles = styles;
        appliedPaths = paths;
        avatarStyle ??= document.head.appendChild(document.createElement('style'));
        avatarStyle.textContent = styles ?? avatarStyles(paths);
    };
    updateAvatarStyles();
    let snapshotReadScope = initialReadScope;
    const messageReads = createMessageReads(initialReadScope, 'READER_MIXED_READ_BASIS');
    const pending = new Map();
    let layout, layoutRevision = 0;
    const layoutWrites = new Map();
    let port;
    const outgoing = [];
    const send = (data) => { if (port)
        port.postMessage(data);
    else
        outgoing.push(data); };
    const clone = (value) => value === undefined ? undefined : structuredClone(value);
    const currentPreset = () => {
        const value = snapshot.readonlyPreset;
        if (value?.kind !== 'available')
            throw Error('AUTHOR_NATIVE_CURRENT_PRESET_UNAVAILABLE');
        return value;
    };
    realm.getPresetNames = () => {
        presetRead('in_use', 'names');
        if (!presetLibrary)
            throw Error('AUTHOR_NATIVE_PRESET_LIBRARY_UNAVAILABLE');
        return clone(presetLibrary.names);
    };
    realm.getLoadedPresetName = () => { presetRead('in_use', 'loaded'); return presetLibrary ? presetLibrary.loaded?.name ?? '' : currentPreset().loadedName; };
    const currentRegexes = createCurrentRegex(() => ({
        characterLibrary, readonlyPreset: snapshot.readonlyPreset,
        tavernRegexes: presetLibrary ? { ...snapshot.tavernRegexes, global: presetLibrary.globalRegexes } : snapshot.tavernRegexes,
    }));
    realm.isCharacterTavernRegexesEnabled = () => messageData().isCharacterTavernRegexesEnabled();
    realm.getTavernRegexes = (options = {}) => {
        if (options.type === 'preset')
            presetRead(options.name ?? 'in_use', 'regex');
        else if (options.type === 'global')
            presetRead('in_use', 'global-regex');
        if (presetLibrary && options.type === 'preset')
            return clone(realm.getPreset(options.name ?? 'in_use').extensions.regex_scripts ?? []);
        return currentRegexes(options);
    };
    realm.getPreset = (name = 'in_use') => {
        presetRead(name, 'value');
        if (presetLibrary) {
            const data = name === 'in_use' ? presetLibrary.current.data : presetLibrary.presets.find(row => row.name === name)?.data;
            if (!data)
                throw Error('AUTHOR_NATIVE_PRESET_SELECTOR_UNSUPPORTED');
            return clone(data);
        }
        const value = currentPreset();
        if (name !== 'in_use' && name !== value.loadedName)
            throw Error('AUTHOR_NATIVE_PRESET_SELECTOR_UNSUPPORTED');
        return clone(value.preset);
    };
    realm.getWorldbookNames = () => clone(snapshot.worldbook?.names ?? []);
    realm.getCurrentCharPrimaryLorebook = () => snapshot.worldbook?.primaryName ?? null;
    // Both getters share the explicit read for this catalog and read scope.
    const loadedBooks = new Map();
    function adoptSnapshot(next, scope) {
        // Drop parsed messages and book captures at replacement, even for a
        // script that only invoked the getters at startup. Its returned DTOs
        // keep their own read scopes for later writeback.
        if (scope !== snapshotReadScope)
            loadedBooks.clear();
        messageVariables = undefined;
        snapshot = next;
        snapshotReadScope = scope;
        updateAvatarStyles();
    }
    function adoptVariableWrite(reply, from) {
        if (from === snapshotReadScope)
            messageReads.afterVariableWrite(from, reply.readScope, reply.reply ?? reply.result);
        adoptSnapshot(reply.snapshot, reply.readScope);
    }
    const readWorldbook = async (name) => {
        const book = loadedBooks.get(name);
        if (book)
            return book;
        const catalog = snapshot.worldbook;
        if (!catalog?.names.includes(name))
            throw Error('AUTHOR_NATIVE_WORLDBOOK_UNAVAILABLE');
        const readScope = snapshotReadScope, reply = await request('worldbook-read', {
            name, expectedDataSha256: catalog.dataSha256, readScope
        });
        if (readScope !== snapshotReadScope)
            throw Error('READER_READ_BASIS_CHANGED');
        loadedBooks.set(name, reply);
        return reply;
    };
    realm.getWorldbook = async (name) => clone((await readWorldbook(name)).entries);
    realm.getLorebookEntries = async (name, options) => legacyLorebookEntries(await readWorldbook(name), options);
    realm.getGlobalWorldbookNames = () => clone(snapshot.worldbook?.globalNames ?? []);
    realm.getCharWorldbookNames = (name = 'current') => {
        if (name !== 'current') {
            if (!characterLibrary)
                throw Error('AUTHOR_NATIVE_CHARACTER_LIBRARY_UNAVAILABLE');
            const key = name.toLowerCase(), entry = characterLibrary.entries.find(row => row.descriptor.name.toLowerCase() === key || row.descriptor.avatar?.toLowerCase() === key), selection = entry?.binding.selection;
            if (selection?.kind !== 'character')
                throw Error('READER_CHARACTER_SELECTOR_UNSUPPORTED');
            const bookName = (id) => id === null ? null : characterLibrary.catalog.names.find(book => book.bookId === id)?.name ?? null;
            return { primary: bookName(selection.primary), additional: selection.additional.flatMap(id => {
                    const value = bookName(id);
                    return value === null ? [] : [value];
                }) };
        }
        return clone(snapshot.worldbook?.characterNames ?? { primary: null, additional: [] });
    };
    realm.getChatWorldbookName = (name = 'current') => {
        if (name !== 'current')
            throw Error('READER_CHAT_SELECTOR_UNSUPPORTED');
        return snapshot.worldbook?.chatName ?? null;
    };
    const value = (scope) => scope?.kind === 'available' ? scope.variables : undefined;
    const sharedCapture = (options) => {
        const scopes = snapshot.sharedScopes, extensions = scopes?.extensions, capture = options.type === 'extension'
            ? extensions && Object.hasOwn(extensions, options.extension_id) ? extensions[options.extension_id] : undefined
            : scopes?.[options.type];
        if (!capture)
            throw Error('READER_VARIABLE_SCOPE_UNAVAILABLE');
        return capture;
    };
    const variables = (options = { type: 'chat' }) => {
        if (!active)
            throw Error('READER_BINDING_REVOKED');
        const type = options.type ?? 'chat';
        if (type === 'chat') {
            const base = value(snapshot.scopeFrame.scopes.chat) ?? {}, retained = snapshot.ordinaryChat.replaceOrdinary
                ? Object.hasOwn(base, 'stat_data') ? { stat_data: base.stat_data } : {} : base;
            const table = { ...clone(retained), ...clone(snapshot.ordinaryChat.values) };
            for (const key of snapshot.ordinaryChat.deletedKeys ?? [])
                delete table[key];
            return table;
        }
        if (type === 'global')
            return clone(snapshot.preparedSharedScopes?.global?.values ?? sharedCapture(options).values);
        if (type === 'character' || type === 'preset' || type === 'extension')
            return clone(sharedCapture(options).values);
        if (type === 'message') {
            const { message, values } = messageData().resolve(options);
            return clone(projectMessageVariables(message, values));
        }
        throw Error('READER_VARIABLE_SCOPE_UNAVAILABLE');
    };
    let formatter;
    realm.formatAsTavernRegexedString = (...args) => {
        if (!active)
            throw Error('READER_BINDING_REVOKED');
        const kernel = realm.__nextTavernPromptTextKernelV1;
        if (!kernel)
            throw Error('AUTHOR_NATIVE_FORMATTER_UNAVAILABLE');
        formatter ??= createFormatter(context => {
            const captured = snapshot.formatter;
            if (!captured)
                return snapshot;
            const depth = context?.depth ?? null, rows = snapshot.messages, message = depth === null ? rows.findLast((row) => row.variables.kind === 'available'
                || messageData().forMessage(row).capture?.exists) : rows[rows.length - depth - 1], resolved = messageData().forMessage(message), values = resolved.values, messageScope = message ? { scope: 'message', ownerId: message.ownerSessionId + ':' + message.messageId,
                versionSha256: kernel.recordSha256({ messageVersionSha256: message.messageVersionSha256,
                    ordinaryRoot: resolved.capture?.root ?? null }), values, valuesSha256: kernel.recordSha256(values) } : null;
            return { formatter: { ...captured, macros: { ...captured.macros,
                        variableScopes: { ...captured.macros.variableScopes, message: messageScope,
                            ...snapshot.preparedSharedScopes?.global ? { global: snapshot.preparedSharedScopes.global } : {} } } } };
        }, kernel, formatterLimits, (scope, key) => {
            const value = variables({ type: scope })[key];
            return { value: value === undefined ? '' : typeof value === 'string' ? value : JSON.stringify(value) };
        });
        return formatter(...args);
    };
    realm.substitudeMacros = (text) => messageData().substitudeMacros(text, realm.formatAsTavernRegexedString);
    const events = createEvents({ create: event => ({ event }), report: error => send({ op: 'diagnostic',
            code: error instanceof Error ? error.message : String(error) }) });
    const emit = async (name, args) => { await events.emit(name, args); };
    const trialEvents = createTrialEvents?.(createHookGraph, events.registrations, events.request, hookEvents);
    const request = (op, payload) => new Promise((resolve, reject) => {
        if (!active) {
            reject(Error('READER_BINDING_REVOKED'));
            return;
        }
        const id = ++sequence;
        pending.set(id, { resolve, reject, operationId: payload.operationId });
        try {
            send({ id, op, payload });
        }
        catch (error) {
            pending.delete(id);
            reject(error);
        }
    });
    const generation = createGeneration({ realmId: generationRealmId, current: () => active, filters,
        beforeStart: () => awaitMessageVariableWrites(),
        request: (operation, payload, operationId) => request(operation, { ...payload, operationId }),
        emit: (event, args) => routeEvents ? request('emit-event', { event, args }) : emit(event, [...args]) });
    Object.assign(realm, { generate: generation.generate, generateRaw: generation.generateRaw,
        placeholder_prompt_default_order: generation.placeholder_prompt_default_order, builtin_prompt_default_order: generation.builtin_prompt_default_order,
        stopGenerationById: generation.stopGenerationById, stopAllGeneration: generation.stopAllGeneration });
    realm.iframe_events = { GENERATION_REQUESTED: 'js_generation_requested', GENERATION_STARTED: 'js_generation_started',
        GENERATION_BEFORE_END: 'js_generation_before_end', GENERATION_ENDED: 'js_generation_ended',
        STREAM_TOKEN_RECEIVED_FULLY: 'js_stream_token_received_fully', STREAM_TOKEN_RECEIVED_INCREMENTALLY: 'js_stream_token_received_incrementally',
        REASONING_TOKEN_RECEIVED_FULLY: 'js_reasoning_token_received_fully', REASONING_TOKEN_RECEIVED_INCREMENTALLY: 'js_reasoning_token_received_incrementally' };
    realm.event_types = realm.tavern_events = { ...snapshot.context?.eventTypes, GENERATION_STOPPED: 'generation_stopped' };
    realm.getVariables = variables;
    Object.assign(realm, createVariableWriters((options) => {
        const type = options.type ?? 'chat', readScope = snapshotReadScope;
        if (!['chat', 'message', 'global', 'character', 'preset', 'extension'].includes(type))
            throw Error('READER_VARIABLE_SCOPE_UNAVAILABLE');
        const messageSelector = type === 'message' ? { type: 'message', message_id: options.message_id ?? 'latest' } : undefined;
        const selector = messageSelector ?? (type === 'extension' ? { type: 'extension', extension_id: options.extension_id }
            : type === 'chat' ? undefined : { type });
        const message = messageSelector ? messageData().captureUpdate(messageSelector, projectMessageVariables) : undefined;
        const current = message ? clone(message.current)
            : ['global', 'character', 'preset', 'extension'].includes(type) ? clone(sharedCapture(options).values) : variables(options);
        const replaceNumerical = type === 'chat' ? captureChatVariableReplacement()
            : message ? captureMessageVariableReplacement(message.message, message.previous) : undefined;
        return { variables: current, commit: async (next) => {
                const nextVariables = message?.forTarget ? message.forTarget(next) : next;
                const numerical = replaceNumerical?.(nextVariables);
                if (numerical)
                    return numerical;
                const reply = await request('mutate-namespace', { readScope, operationId: crypto.randomUUID(),
                    nextVariables, ...selector ? { selector } : {} });
                if (reply.snapshot)
                    adoptVariableWrite(reply, readScope);
                else if (reply.reply.kind !== 'no-update') {
                    active = false;
                    events.dispose();
                }
                return reply.reply;
            } };
    }, () => realm._));
    realm.getAllVariables = () => {
        if (!active)
            throw Error('READER_BINDING_REVOKED');
        const prefix = snapshot.readerVariables?.find((row) => row.target.nativeSeq === mounted.seq
            && row.target.messageId === mounted.messageId && row.target.messageVersionSha256 === mounted.messageVersionSha256);
        if (!prefix)
            throw Error('READER_VARIABLE_TARGET_UNAVAILABLE');
        // Only the mounted tail can have a live value after the last published
        // message. Historical HUDs keep their canonical selected-page prefix.
        const values = messageData().projectBusyTail(prefix.target.messageId, prefix.values);
        return { ...variables({ type: 'global' }), ...snapshot.sharedScopes?.character ? variables({ type: 'character' }) : {}, ...clone(values) };
    };
    realm.getCurrentMessageId = () => snapshot.messages.find((row) => row.messageId === mounted.messageId)?.index;
    realm.getLastMessageId = () => snapshot.messages.length - 1;
    realm.getChatMessages = (range = '0-{{lastMessageId}}', options = {}) => {
        const rows = snapshot.messages, last = rows.length - 1;
        const position = (id) => {
            const n = Number(String(id).replaceAll('{{lastMessageId}}', String(last)));
            return n < 0 ? rows.length + n : n;
        };
        const match = String(range).match(/^(-?\d+|\{\{lastMessageId\}\})(?:-(-?\d+|\{\{lastMessageId\}\}))?$/);
        if (!match)
            return [];
        const first = position(match[1]), end = position(match[2] ?? match[1]);
        const result = rows.filter((row) => row.index >= Math.min(first, end) && row.index <= Math.max(first, end)
            && (options.hide_state === 'hidden' ? row.is_hidden === true : options.hide_state === 'unhidden' ? row.is_hidden !== true : true)
            && (!options.role || options.role === 'all' || row.role === options.role))
            .map((row) => clone(messageData().chatMessage(row, options.include_swipes === true)));
        messageReads.remember(result, snapshotReadScope);
        return result;
    };
    realm.setChatMessages = async (rows, options = {}) => {
        const reply = await request('set-chat-messages', { operationId: crypto.randomUUID(),
            ...messageReads.basis(rows), rows, refresh: options.refresh ?? 'affected' });
        if (reply.result.kind !== 'committed' && reply.result.kind !== 'unchanged')
            throw Error(reply.result.code);
        if (reply.mutationKind === 'body' || reply.mutationKind === 'unchanged')
            return reply.result;
        if (reply.snapshot)
            adoptSnapshot(reply.snapshot, reply.readScope);
        else {
            active = false;
            events.dispose();
        }
    };
    realm.setChatMessage = (fields, messageId, options = {}) => {
        const data = messageData();
        const update = data.legacySetChatMessage(fields, messageId, options, (text, index) => data.substitudeMacros(text, realm.formatAsTavernRegexedString, index, realm.__nextTavernPromptTextKernelV1));
        messageReads.bind(update.rows, snapshotReadScope);
        return realm.setChatMessages(update.rows, { refresh: update.refresh });
    };
    const executeCommand = async (command, operationId, step, pipe) => {
        const reply = await request('execute-commands', { command, operationId, readScope: snapshotReadScope, ...step ? { step, pipe } : {} });
        if (reply.snapshot)
            adoptSnapshot(reply.snapshot, reply.readScope);
        return reply.result;
    };
    realm.createChatMessages = async (rows, options = {}) => {
        await awaitMessageVariableWrites();
        const step = messageData().planCreateChatMessages(rows, options, snapshot.readRevision);
        const result = await executeCommand('', crypto.randomUUID(), step, '');
        if (result.kind !== 'executed')
            throw Object.assign(Error(result.code), { result });
    };
    realm.triggerSlash = async (command) => {
        if (createCommands) {
            const language = createCommands(), operationId = crypto.randomUUID(), pipeline = language.parse(command), result = await language.execute(pipeline, operationId, {
                assertCurrent() { if (!active)
                    throw Error('READER_BINDING_REVOKED'); },
                release: async () => { await request('command-release', { operationId }); },
                readVariable: (type, key) => variables({ type })[key],
                async writeVariable(type, key, value, stepId) {
                    const readScope = snapshotReadScope, current = type === 'global' ? clone(sharedCapture({ type }).values) : variables({ type }), reply = await request('mutate-namespace', { readScope, operationId: stepId,
                        nextVariables: { ...current, [key]: value }, ...type === 'global' ? { selector: { type } } : {} });
                    if (reply.snapshot)
                        adoptVariableWrite(reply, readScope);
                    else if (reply.reply.kind !== 'no-update')
                        throw Error('READER_BINDING_REVOKED');
                },
                input: async (text, defaultValue, stepId) => await request('command-input', { text, defaultValue, operationId: stepId }),
                echo: async (text, stepId) => { await request('command-echo', { text, operationId: stepId }); },
                remote: (step, original, pipe) => executeCommand('', original, step, pipe),
            });
            if (result.kind !== 'executed')
                throw Object.assign(Error(result.code), { result });
            return result.pipe;
        }
        const result = await executeCommand(command, crypto.randomUUID());
        if (result.kind !== 'executed')
            throw Object.assign(Error(result.code), { result });
        return result.pipe;
    };
    const { captureChatVariableReplacement, captureMessageVariableReplacement, projectMessageVariables, awaitMessageVariableWrites, ...mvu } = createMvu({ snapshot: () => snapshot, readScope: () => snapshotReadScope, variables,
        selectMessage: (id, forWrite) => messageData().selectMessage(id, forWrite),
        messageDrafts,
        parse: (message, oldData) => request('parse-mvu-message', { message, oldData, trialId: crypto.randomUUID() }),
        replace: async (value, readScope) => {
            const reply = await request('numerical-replace', { ...value, readScope, operationId: crypto.randomUUID() });
            if (reply.snapshot)
                adoptVariableWrite(reply, readScope);
            else if (reply.result.operation?.outcome === 'updated' || reply.result.operation?.outcome === 'no-update') {
                active = false;
                events.dispose();
            }
            const readBasis = reply.snapshot ? { readScope: reply.readScope, numerical: reply.snapshot.numerical } : undefined;
            const sourceEvents = reply.sourceEvents;
            return { ...reply.result, ...readBasis ? { readBasis } : {}, ...sourceEvents?.length ? { async notify() {
                        for (const event of sourceEvents)
                            await emit(event.type, event.args);
                    } } : {} };
        } }, hookEvents);
    realm.Mvu = mvu;
    realm.waitGlobalInitialized = async (name) => {
        if (!Object.hasOwn(realm, name))
            throw Error('READER_GLOBAL_UNAVAILABLE');
        // Library installation is separate from numerical readiness and permission.
    };
    realm.eventOn = events.on;
    realm.eventOnce = events.once;
    realm.eventMakeFirst = events.makeFirst;
    realm.eventMakeLast = events.makeLast;
    realm.eventRemoveListener = events.remove;
    realm.eventClearEvent = events.clearEvent;
    realm.eventClearListener = events.clearListener;
    realm.eventClearAll = events.clearAll;
    realm.eventEmit = async (name, ...args) => {
        if (!active)
            return;
        if (!routeEvents) {
            await emit(name, args);
            return;
        }
        await request('emit-event', { event: name, args });
    };
    realm.eventEmitAndWait = (name, ...args) => {
        events.emitAndWait(name, args);
        if (!active || !routeEvents)
            return;
        void request('emit-event', { event: name, args, excludeSelf: true }).catch(error => send({ op: 'diagnostic',
            code: error instanceof Error ? error.message : String(error) }));
    };
    realm.errorCatched = (fn) => (...args) => fn(...args);
    const getCurrentChatId = () => snapshot.context?.chatId;
    const getContext = () => {
        const captured = snapshotReadScope;
        return messageData().contextView(rows => {
            messageReads.bind(rows, captured);
            return realm.setChatMessages(rows);
        }, { getCurrentChatId, Mvu: realm.Mvu, setChatMessage: realm.setChatMessage });
    };
    Object.defineProperty(realm, 'SillyTavern', { configurable: true, enumerable: true, get: () => messageData().tavernFacade(getContext) });
    realm.TavernHelper = Object.defineProperties({}, Object.fromEntries(sdkNames.map(name => [
        name, { enumerable: true, configurable: true, get: () => realm[name] }
    ])));
    const receive = (event) => {
        if (!active)
            return;
        const data = event.data;
        if (data.op === 'layout-config') {
            if (data.explicit)
                authorPaused = false;
            layoutRevision = data.revision;
            layoutConfig = data.payload;
            layout?.update(layoutConfig, data.explicit);
        }
        else if (data.op === 'layout-pause')
            layout?.pause();
        else if (data.op === 'layout-height-ack') {
            const write = layoutWrites.get(data.id);
            layoutWrites.delete(data.id);
            if (data.error)
                write?.reject(Error(data.error));
            else
                write?.resolve();
        }
        else if (data.op === 'snapshot') {
            const next = data.fields ? publications.read('snapshot', data.fields) : data.payload;
            adoptSnapshot(next, data.readScope);
        }
        else if (data.op === 'preset-library')
            presetLibrary = data.fields ? publications.read(data.op, data.fields) : data.catalog;
        else if (data.op === 'character-library')
            characterLibrary = data.fields ? publications.read(data.op, data.fields) : data.packet;
        else if (data.op === 'source-event')
            void (async () => {
                if (data.payload.requested) {
                    if (data.payload.type === 'js_generation_requested') {
                        generation.beginRequested(data.payload.operationId);
                        data.payload.args[2] = generation.decode(data.payload.args[2]);
                    }
                    await events.request(data.payload.type, data.payload.args);
                    if (data.payload.type === 'js_generation_requested')
                        data.payload.args[2] = generation.encode(data.payload.args[2], data.payload.args[0], data.payload.operationId, true);
                }
                else
                    await emit(data.payload.type, data.payload.args);
            })().then(() => {
                if (data.id)
                    send({ op: 'event-ack', id: data.id, value: data.payload.args });
            }, error => { if (data.id)
                send({ op: 'event-ack', id: data.id, error: String(error) }); });
        else if (data.op === 'mvu-trial-interests')
            send({ op: 'event-ack', id: data.id, value: trialEvents?.interests() ?? [] });
        else if (data.op === 'mvu-trial-hook')
            void trialEvents.invoke(data.stage, data.graph)
                .then(graph => send({ op: 'event-ack', id: data.id, value: graph }), error => send({ op: 'event-ack', id: data.id, error: String(error) }));
        else if (data.op === 'generation-cancel')
            generation.stopLocal(data.operationId);
        else if (data.op === 'generation-release-filters')
            generation.releaseFilters(data.operationId, data.ids);
        else if (data.op === 'generation-library-reads')
            send({ op: 'event-ack', id: data.id, value: [...libraryReads.values()] });
        else if (data.op === 'generation-invoke-filter')
            void generation.invokeFilter(data.callbackId, data.operationId)
                .then(value => send({ op: 'event-ack', id: data.id, value: [value] }), error => send({ op: 'event-ack', id: data.id, error: String(error) }));
        else if (data.op === 'reply') {
            if (data.fields)
                data.payload.snapshot = publications.read('snapshot', data.fields);
            const entry = pending.get(data.id);
            pending.delete(data.id);
            if (data.error)
                entry?.reject(Error(data.error));
            else if (entry) {
                entry.resolve(data.payload);
                const result = data.payload?.result, ordinary = data.payload?.reply, operationId = ordinary && (ordinary.kind === 'committed' || ordinary.kind === 'replayed') ? entry.operationId
                    : result?.kind === 'committed' ? result.operationId : result?.operation
                        && result.operation.outcome !== 'unknown' ? result.operation.operationId
                        : result?.steps?.at(-1)?.receipt?.operationId;
                if (operationId) {
                    const observed = () => send({ op: 'receipt-observed', id: data.id, operationId });
                    // A variable writer settles through several awaited SDK calls. Let
                    // the same turn enqueue its next command on this port before the
                    // host is free to replace the page. No wait for author timers or IO.
                    if (data.payload.snapshot && (ordinary || result?.operation) && result?.operation?.outcome !== 'refused') {
                        if (realm.scheduler?.postTask)
                            void realm.scheduler.postTask(observed);
                        else
                            setTimeout(observed, 0);
                    }
                    else
                        queueMicrotask(observed);
                }
            }
        }
    };
    const connect = (event) => {
        if (!active || port || event.data?.channel !== channel || event.data.op !== 'connect' || !event.ports[0])
            return;
        port = event.ports[0];
        removeEventListener('message', connect);
        port.onmessage = receive;
        port.start();
        port.postMessage({ op: 'connected' });
        for (const data of outgoing)
            port.postMessage(data);
        outgoing.length = 0;
    };
    addEventListener('message', connect);
    addEventListener('error', (event) => {
        if (active && event.error)
            send({ op: documentReady ? 'diagnostic' : 'document-error', code: event.message, line: event.lineno, column: event.colno });
    });
    addEventListener('pagehide', () => {
        generation.dispose();
        active = false;
        events.dispose();
        removeEventListener('message', connect);
        frameObserver?.disconnect();
        if (port) {
            port.onmessage = null;
            port.close();
        }
        outgoing.length = 0;
        layout?.dispose();
        for (const write of layoutWrites.values())
            write.reject(Error('READER_BINDING_REVOKED'));
        layoutWrites.clear();
        for (const entry of pending.values())
            entry.reject(Error('READER_BINDING_REVOKED'));
        pending.clear();
    }, { once: true });
    addEventListener('DOMContentLoaded', () => {
        // Connect before layout so a startup error reaches the same Reader port.
        actualFrame?.dispatchEvent(new Event('nexttavern-reader-dom-ready'));
        layout = createLayout(document, layoutConfig, height => new Promise((resolve, reject) => {
            ownFrameHeight = Math.ceil(height) + 'px';
            actualFrame.style.height = ownFrameHeight;
            const id = ++sequence;
            layoutWrites.set(id, { resolve, reject });
            send({ op: 'layout-height', id, revision: layoutRevision, payload: { height } });
        }));
        if (authorPaused)
            layout.pause();
        documentReady = true;
        send({ op: 'ready' });
    }, { once: true });
}
export const readerInlineJson = (value) => JSON.stringify(value).replaceAll('<', '\\u003c');
// Same-origin windows share only strings. Each Window owns its objects.
// Private replies and broadcasts advance one ordered basis per port.
function createReaderPublications(fields) {
    const parse = JSON.parse, define = Object.defineProperty, entries = Object.entries;
    function read(topic, update) {
        if (update) {
            const previous = fields[topic], next = {};
            for (const [key, text] of entries(update))
                next[key] = text ?? previous[key];
            fields[topic] = next;
        }
        const current = fields[topic];
        if (!current)
            return;
        const data = {};
        for (const [key, text] of entries(current)) {
            if (key === 'avatarStyles' || key === 'formatterRules' || key.startsWith('dynamic:'))
                continue;
            define(data, key, { configurable: true, enumerable: true, get() {
                    const value = parse(text);
                    if (key === 'formatter') {
                        value.rules = parse(current.formatterRules);
                        for (const [index, binding] of value.macros.dynamic.entries())
                            binding.value = current['dynamic:' + index] ?? null;
                    }
                    define(data, key, { value, enumerable: true, configurable: true, writable: true });
                    return value;
                } });
        }
        return data;
    }
    return { read, styles: () => fields.snapshot?.avatarStyles };
}
export function createReaderFrameFields() {
    // One stylesheet per pair of displayed paths. A new revision often
    // carries the very same image, even as the rest of the snapshot changes.
    let previous, styles = '';
    return (value) => {
        const fields = {};
        if ('messages' in value) {
            const paths = value.avatarPaths;
            if (paths) {
                if (previous?.user !== paths.user || previous?.character !== paths.character)
                    styles = readerAvatarStyles(paths);
                fields.avatarStyles = styles;
            }
            else
                styles = '';
            previous = paths;
        }
        for (const [key, field] of Object.entries(value)) {
            if (field === undefined || key === 'avatarPaths')
                continue;
            if (key === 'formatter' && 'formatter' in value && value.formatter) {
                // A fresh clock, random seed or chat edit must not broadcast the
                // captured avatar macros and regex programs to every Reader again.
                const { rules, macros: { dynamic, ...macros }, ...options } = value.formatter;
                fields.formatterRules = JSON.stringify(rules);
                // Keep dynamic macro strings (including large data URLs) as their
                // own fields. Their read metadata can change independently of them.
                const reads = dynamic.map(({ value, ...read }, index) => {
                    if (value !== null)
                        fields['dynamic:' + index] = value;
                    return read;
                });
                fields.formatter = JSON.stringify({ ...options, macros: { ...macros, dynamic: reads } });
            }
            else
                fields[key] = JSON.stringify(field);
        }
        return fields;
    };
}
export function readerFrameData(plan, channel, layout, readScope, routeEvents) {
    return readerInlineJson({ channel, message: plan.origin.message, layout, readScope, routeEvents,
        realmId: 'reader:' + plan.documentPlanSha256, messageDrafts: plan.writes === 'source-regex' });
}
function readerSdk(setup) {
    return '(()=>{' + setup + ';(' + readerNativeBootstrap.toString() + ')(snapshot,frame.channel,frame.message,frame.layout,('
        + createReaderDocumentLayoutRealm.toString() + '),frame.readScope,('
        + createAuthorNativeMvuApi.toString() + '),(' + createAuthorNativeEventOwner.toString() + '),('
        + createAuthorNativeMessageReads.toString() + '),(' + createAuthorNativeMessageVariables.toString() + '),('
        + createAuthorNativeCurrentRegex.toString() + '),('
        + createAuthorNativeVariableWriters.toString() + '),frame.routeEvents,('
        + createAuthorNativeFormatterV1.toString() + '),' + readerInlineJson(TAVERN_PROMPT_TRANSFORM_LIMITS_V1) + ',preset,character,('
        + createAuthorNativeGenerationApi.toString() + '),frame.realmId,('
        + createAuthorNativeCommandLanguageV1.toString() + '),(' + createAuthorNativeMvuTrialEvents.toString() + '),('
        + createAuthorNativeMvuHookGraph.toString() + '),' + readerInlineJson(AUTHOR_NATIVE_MVU_HOOK_EVENTS)
        + ',frame.messageDrafts,' + readerInlineJson(AUTHOR_NATIVE_HELPER_COMPAT_VERSION)
        + ',(' + legacyLorebookEntriesV1.toString() + '),(' + readerAvatarStyles.toString() + '),frame.source,'
        + readerInlineJson(READER_NATIVE_SDK_NAMES) + ')})()';
}
// All frame-specific inputs come from the temporary slot, including the
// channel. The fixed program text belongs to this UI bundle.
let frameSdk;
export function readerSdkFromFrame() {
    const slot = 'window.frameElement[' + readerInlineJson(READER_SCENE_BOOTSTRAP_SLOT) + ']';
    return frameSdk ??= readerSdk('const shared=' + slot + '.values;delete ' + slot + ';'
        + 'const frame=JSON.parse(shared[3]),source=frame.source=(' + createReaderPublications.toString() + ')('
        + '{snapshot:shared[0],"preset-library":shared[1],"character-library":shared[2]});'
        + 'const snapshot=source.read("snapshot"),preset=source.read("preset-library"),character=source.read("character-library")');
}
/** The parent enters the browser's credentialless partition before receiving
 * this HTML. Ordinary browser resource loading keeps Source URL semantics. */
export function readerNativeDocumentHtml(plan, snapshot, channel, libraries = [], layoutConfig = { mode: 'auto', viewportHeight: 600 }, readScope = channel, routeEvents = false, presetLibrary, characterLibrary, bootstrapJson = readerInlineJson) {
    const argument = (value) => value === undefined ? 'undefined' : bootstrapJson(value);
    const setup = 'const snapshot=' + bootstrapJson(snapshot) + ',preset=' + argument(presetLibrary)
        + ',character=' + argument(characterLibrary) + ',frame=' + readerFrameData(plan, channel, layoutConfig, readScope, routeEvents);
    return READER_DOCUMENT_HEAD + readerInlineScript(readerSdk(setup))
        + libraries.map(library => readerInlineScript(library.javascript)).join('') + plan.html;
}
