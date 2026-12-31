// Generated from runtime/alpha3/src/core/reader-native-parent-realm.ts; edit the TypeScript source.
import { createAuthorDomControls } from './author-dom-controls.js';
/** Browser policy for Source-owned native pages. The credentialless parent
 * supplies an ephemeral network partition before private DATA is delivered. */
export const READER_NATIVE_RESOURCE_CSP = "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' http: https: blob:; "
    + "style-src 'unsafe-inline' http: https:; img-src http: https: data: blob:; font-src http: https: data:; "
    + "media-src http: https: data: blob:; connect-src http: https:; frame-src http: https: about: data: blob:; "
    + "base-uri http: https:; form-action 'none'";
export const READER_SCENE_BOOTSTRAP_SLOT = 'nextTavernReaderBootstrap';
// Each isolated parent proxies its child's SDK. Only Reader has a bound floor,
// and only Helper owns script settings and mutable author libraries.
const sharedSdkNames = ['getVariables', 'getAllVariables', 'getLastMessageId', 'getChatMessages', 'setChatMessages',
    'setChatMessage', 'createChatMessages', 'waitGlobalInitialized', 'isCharacterTavernRegexesEnabled', 'getTavernRegexes',
    'formatAsTavernRegexedString', 'substitudeMacros',
    'updateVariablesWith', 'replaceVariables', 'insertOrAssignVariables', 'insertVariables', 'deleteVariable',
    'triggerSlash', 'generate', 'generateRaw', 'stopGenerationById', 'stopAllGeneration', 'iframe_events', 'tavern_events', 'event_types',
    'placeholder_prompt_default_order', 'builtin_prompt_default_order',
    'eventOn', 'eventOnce', 'eventMakeFirst', 'eventMakeLast', 'eventRemoveListener',
    'eventClearEvent', 'eventClearListener', 'eventClearAll', 'eventEmit', 'eventEmitAndWait',
    'getPresetNames', 'getLoadedPresetName', 'getPreset', 'getWorldbookNames', 'getCurrentCharPrimaryLorebook', 'getWorldbook',
    'getLorebookEntries', 'getTavernHelperVersion',
    'getGlobalWorldbookNames', 'getCharWorldbookNames', 'getChatWorldbookName',
    'errorCatched', 'SillyTavern', 'Mvu'];
export const READER_NATIVE_SDK_NAMES = [...sharedSdkNames, 'getCurrentMessageId'];
export const HELPER_NATIVE_SDK_GLOBALS = [...sharedSdkNames, 'TavernHelper', 'getContext', 'nextTavern',
    'getResource', 'getScriptId', 'getScriptInfo', 'replaceScriptInfo', 'getScriptData', 'getButtonEvent', 'eventOnButton',
    'getScriptButtons', 'getAllEnabledScriptButtons', 'replaceScriptButtons', 'updateScriptButtonsWith', 'appendInexistentScriptButtons',
    'loadPreset', 'createPreset', 'createOrReplacePreset', 'deletePreset', 'renamePreset', 'replacePreset', 'updatePresetWith', 'setPreset',
    'default_preset', 'isPresetNormalPrompt', 'isPresetSystemPrompt', 'isPresetPlaceholderPrompt',
    'replaceTavernRegexes', 'updateTavernRegexesWith', 'rebindGlobalWorldbooks', 'rebindCharWorldbooks', 'rebindChatWorldbook',
    'createWorldbook', 'createOrReplaceWorldbook', 'deleteWorldbook', 'replaceWorldbook', 'updateWorldbookWith',
    'createWorldbookEntries', 'deleteWorldbookEntries', 'getPersonaIds', 'getPersonaNames', 'getCurrentPersonaId', 'getCurrentPersonaName',
    'getPersona', 'createPersona', 'replacePersona', 'injectPrompts', 'uninjectPrompts'];
export const readerInlineScript = (javascript) => '<script>' + javascript.replace(/<\/script/gi, '<\\/script') + '</script>';
export const READER_DOCUMENT_HEAD = '<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" '
    + 'content="' + READER_NATIVE_RESOURCE_CSP + '"><meta name="referrer" content="no-referrer">'
    // Default document flow keeps child margins inside the measured body.
    + '<style>body{display:flow-root}</style>';
/** Keep the parser at the start of the document while installing this child's
 * classic scripts. Their text never passes through the srcdoc HTML tokenizer. */
function installReaderScripts(slot) {
    const { programs } = window.frameElement[slot];
    document.currentScript.remove();
    for (const source of programs) {
        const script = document.createElement('script');
        script.textContent = source;
        document.head.appendChild(script);
    }
}
const readerScriptHead = READER_DOCUMENT_HEAD + readerInlineScript('(' + installReaderScripts.toString() + ')(' + JSON.stringify(READER_SCENE_BOOTSTRAP_SLOT) + ')');
/** This static shell is served from an origin unique to one Reader permission
 * group. Its child shares that origin, while Main retains every Core port. */
function readerNativeParentBootstrap(createControls, readerBootstrapSlot, readerHead, sdkNames) {
    // The isolated Tavern window owns one selector, like its SillyTavern facade.
    // Only an attached Helper can populate it and submit the actual selection.
    function attachPersonaList(frame) {
        const list = document.createElement('div');
        list.id = 'user_avatar_block';
        list.hidden = true;
        document.body.append(list);
        frame.nextTavernPersonaList = list;
        frame.refreshPersonaList?.();
    }
    // The static shell has no account filesystem. Reuse only the selected
    // image already published in this Tavern, including for parser-created img.
    const shellPath = new URL('./', location.href).pathname;
    const personaFolder = 'User%20Avatars/';
    function onImageError(event) {
        const image = event.target;
        if (image?.localName === 'img')
            recoverPersonaImage(image, event);
    }
    function recoverPersonaImage(image, event) {
        // In an author-created blob page a relative img.src stays unresolved.
        // Use the Tavern shell as its base without changing the page or its requests.
        let url;
        try {
            url = new URL(image.src, location.href);
        }
        catch {
            return;
        }
        if (url.origin !== location.origin)
            return;
        const avatar = document.getElementById('user_avatar_block')
            ?.querySelector('.avatar-container.selected > .avatar > img');
        const id = avatar?.parentElement?.dataset.avatarId;
        if (!id || !avatar?.src.startsWith('data:image/'))
            return;
        const { pathname, searchParams } = url;
        const path = pathname.slice(pathname.startsWith(shellPath) ? shellPath.length : 1);
        if (path.startsWith(personaFolder)) {
            // ST's getUserAvatar appends the raw filename. URL paths preserve '+',
            // while callers using encodeURIComponent supply the same name as %2B.
            const file = path.slice(personaFolder.length);
            if (file !== id) {
                try {
                    if (decodeURIComponent(file) !== id)
                        return;
                }
                catch {
                    return;
                }
            }
        }
        else if (path !== 'thumbnail' || searchParams.get('type') !== 'persona' || searchParams.get('file') !== id)
            return;
        event?.stopImmediatePropagation();
        image.src = avatar.src;
    }
    // Author-created pages (including blob URLs) have no native SDK bootstrap.
    // On document load, recover already failed images once, then handle new errors.
    function connectAuthorPage(frame) {
        const page = frame.contentDocument;
        if (!page)
            return;
        page.addEventListener('error', onImageError, true);
        for (const image of page.images)
            if (image.complete && !image.naturalWidth)
                recoverPersonaImage(image);
    }
    function onAuthorPageLoad(event) {
        connectAuthorPage(event.currentTarget);
    }
    function watchAuthorPage(frame) {
        frame.addEventListener('load', onAuthorPageLoad, true);
        if (frame.contentDocument?.readyState === 'complete')
            connectAuthorPage(frame);
    }
    document.addEventListener('error', onImageError, true);
    addEventListener('nexttavern-author-realm-ready', event => {
        const frame = event.detail;
        frame.contentDocument?.addEventListener('error', onImageError, true);
    });
    const channel = new URLSearchParams(location.hash.slice(1)).get('channel');
    const connect = (event) => {
        if (!['connect-parent', 'connect-scene'].includes(event.data?.op) || event.data.channel !== channel || !event.ports[0])
            return;
        removeEventListener('message', connect);
        const port = event.ports[0];
        if (window.credentialless !== true) {
            port.postMessage({ op: 'parent-error', code: 'READER_NATIVE_CREDENTIALLESS_UNAVAILABLE' });
            port.close();
            return;
        }
        if (event.data.op === 'connect-scene') {
            scene(port, event.data.drafts);
            return;
        }
        port.onmessage = message => {
            if (message.data.op !== 'mount' && message.data.op !== 'mount-reader')
                return;
            port.onmessage = null;
            mount(message.data, port, channel);
        };
        port.start();
        port.postMessage({ op: 'parent-ready', sourceDataProtocol: 1, readerScriptBootstrap: true,
            helperLibraryBootstrap: true, helperDataBootstrap: true });
    };
    function scene(control, drafts) {
        document.body.style.isolation = 'isolate';
        if (drafts) {
            // A write-only draft target in the author origin. The real input and
            // its send button stay in Main, including any unsent player text.
            const input = document.createElement('textarea');
            input.id = 'send_textarea';
            input.hidden = true;
            // A direct .value assignment is already a DOM edit. Deliver its final
            // value once, even when the author also emits both input and change.
            const value = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');
            let queued = false;
            const offer = () => {
                if (queued)
                    return;
                queued = true;
                queueMicrotask(() => {
                    queued = false;
                    const text = input.value;
                    if (!text)
                        return;
                    value.set.call(input, '');
                    control.postMessage({ op: 'scene-draft', text });
                });
            };
            Object.defineProperty(input, 'value', { configurable: true, get: value.get,
                set(text) { value.set.call(input, text); offer(); } });
            input.addEventListener('input', offer);
            input.addEventListener('change', offer);
            document.body.append(input);
        }
        // A shared Reader can scroll inside the author's chat pane. Group the
        // sibling message frames before mounting so no scroll ever reparents one.
        const clip = document.createElement('div'), documents = document.createElement('div');
        clip.dataset.authorDocumentLayer = '';
        clip.style.display = 'contents';
        documents.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:0;pointer-events:auto';
        clip.append(documents);
        document.body.append(clip);
        const children = new Map();
        const pending = new Map();
        const readerBootstraps = new Map();
        const libraries = new Set();
        const domControls = createControls(rows => control.postMessage({ op: 'scene-controls', controls: rows }), active => control.postMessage({ op: 'scene-viewport', active }), watchAuthorPage);
        const helperFrames = new Map();
        Object.defineProperty(window, 'SillyTavern', { configurable: true, get: () => {
                for (const frame of helperFrames.values()) {
                    const facade = frame.contentWindow?.SillyTavern;
                    if (facade)
                        return facade;
                }
            } });
        const releaseChild = (id) => {
            domControls.releaseFrame(id);
            const child = children.get(id), list = helperFrames.get(id)?.nextTavernPersonaList;
            helperFrames.delete(id);
            if (list) {
                list.remove();
                const next = helperFrames.values().next().value;
                if (next)
                    attachPersonaList(next);
            }
            child?.port?.close();
            child?.node.remove();
            children.delete(id);
        };
        addEventListener('pagehide', domControls.dispose, { once: true });
        control.onmessage = event => {
            const data = event.data;
            if (data.op === 'scene-control-activate') {
                const code = domControls.activate(data.controlId);
                control.postMessage({ op: 'scene-control-result', id: data.id, ...(code ? { code } : {}) });
            }
            else if (data.op === 'scene-dispose') {
                domControls.dispose();
                control.close();
            }
            else if (data.op === 'scene-reader-bootstrap-release') {
                readerBootstraps.delete(data.owner);
            }
            else if (data.op === 'scene-reader-mount') {
                const child = pending.get(data.id);
                if (child?.kind !== 'reader')
                    return;
                const { bootstrap, ...payload } = data.payload;
                let group = readerBootstraps.get(bootstrap.owner);
                if (!group) {
                    // Only text is shared. The SDK, libraries and Source still execute
                    // in order in each child's own Window.
                    group = { values: new Map(), sdk: payload.sdk, libraries: payload.libraries };
                    readerBootstraps.set(bootstrap.owner, group);
                }
                const { values } = group;
                for (const [key, value] of bootstrap.additions)
                    values.set(key, value);
                const initial = [];
                for (const key of bootstrap.keys) {
                    const value = key === null ? undefined : values.get(key);
                    if (key !== null && value === undefined) {
                        pending.delete(data.id);
                        child.bridge.postMessage({ op: 'parent-error', code: 'READER_NATIVE_BOOTSTRAP_UNAVAILABLE' });
                        child.bridge.close();
                        return;
                    }
                    initial.push(value);
                }
                initial.push(bootstrap.frame);
                child.finish({ ...payload, sdk: group.sdk, libraries: group.libraries, readerArguments: initial, op: 'mount-reader' });
            }
            else if (data.op === 'scene-attach') {
                const bridge = event.ports[0];
                if (!bridge)
                    return;
                const finish = (payload) => {
                    bridge.onmessage = null;
                    pending.delete(data.id);
                    const fresh = (payload.libraries ?? []).filter((javascript) => !libraries.has(javascript));
                    for (const javascript of fresh)
                        libraries.add(javascript);
                    const helper = data.kind === 'helper', background = data.kind === 'background';
                    const mounted = mount({ ...payload, sdkGlobals: [], helper, background }, bridge, data.channel, background ? undefined : frame => domControls.watchFrame(data.id, frame), fresh, data.kind === 'reader' ? documents : document.body);
                    // The shared context follows the session's Helper. Reader children
                    // retain their own message-scoped APIs.
                    if (helper) {
                        if (!helperFrames.size)
                            attachPersonaList(mounted.frame);
                        helperFrames.set(data.id, mounted.frame);
                    }
                    mounted.node.dataset.authorSceneChild = data.id;
                    if (!background)
                        mounted.node.style.visibility = 'hidden';
                    if (background)
                        mounted.node.style.zIndex = '-1';
                    else if (data.kind === 'reader')
                        mounted.node.style.zIndex = '1';
                    children.set(data.id, { ...mounted, port: bridge });
                    control.postMessage({ op: 'scene-attached', id: data.id });
                };
                pending.set(data.id, { bridge, kind: data.kind, finish });
                bridge.onmessage = message => {
                    if (pending.get(data.id)?.bridge !== bridge)
                        return;
                    if (message.data.op === 'mount' || message.data.op === 'mount-reader')
                        finish(message.data);
                };
                bridge.start();
                bridge.postMessage({ op: 'parent-ready', sourceDataProtocol: 1, readerScriptBootstrap: true,
                    helperLibraryBootstrap: true, helperDataBootstrap: true });
            }
            else if (data.op === 'scene-external') {
                const bridge = event.ports[0];
                if (!bridge)
                    return;
                domControls.releaseFrame(data.id);
                const frame = document.createElement('iframe');
                frame.setAttribute('credentialless', '');
                frame.sandbox.add('allow-scripts', 'allow-same-origin');
                frame.referrerPolicy = 'no-referrer';
                frame.style.cssText = 'display:block;position:absolute;border:0;width:100%;height:1px';
                frame.style.zIndex = data.kind === 'background' ? '-1' : '1';
                frame.style.visibility = 'hidden';
                if (data.kind === 'background')
                    frame.dataset.authorSceneBackground = 'true';
                const url = new URL(data.url);
                url.hash = new URLSearchParams({ channel: data.channel }).toString();
                frame.addEventListener('load', () => frame.contentWindow.postMessage({ op: 'connect-parent', channel: data.channel }, url.origin, [bridge]), { once: true });
                frame.src = url.href;
                const container = data.kind === 'reader' ? documents : document.body;
                container.append(frame);
                children.set(data.id, { node: frame, frame, port: bridge });
                control.postMessage({ op: 'scene-attached', id: data.id });
            }
            else if (data.op === 'scene-error') {
                releaseChild(data.id);
                const node = document.createElement('p');
                node.setAttribute('role', 'alert');
                node.textContent = '作者文档不可用：' + data.code + '。请修复失败文档后刷新视图。';
                node.style.cssText = 'position:absolute;margin:0;z-index:1';
                node.style.visibility = 'hidden';
                document.body.append(node);
                children.set(data.id, { node, frame: node });
                control.postMessage({ op: 'scene-attached', id: data.id });
            }
            else if (data.op === 'scene-box') {
                const child = children.get(data.id);
                if (!child)
                    return;
                child.node.style.visibility = data.box ? 'visible' : 'hidden';
                if (!data.box)
                    return;
                const { top, left, width, height } = data.box;
                child.node.style.position = 'absolute';
                child.node.style.top = top + 'px';
                child.node.style.left = left + 'px';
                child.node.style.width = child.node.dataset.authorSceneBackground ? '100%' : width + 'px';
                if (!child.node.dataset.authorSceneChild)
                    child.frame.style.height = height + 'px';
            }
            else if (data.op === 'scene-size') {
                const child = children.get(data.childId);
                if (child)
                    child.frame.style.height = Math.ceil(data.height) + 'px';
                requestAnimationFrame(() => control.postMessage({ op: 'scene-sized', id: data.id }));
            }
            else if (data.op === 'scene-remove') {
                const waiting = pending.get(data.id);
                if (waiting) {
                    waiting.bridge.onmessage = null;
                    waiting.bridge.close();
                    pending.delete(data.id);
                }
                releaseChild(data.id);
            }
            else if (data.op === 'scene-height')
                document.body.style.minHeight = data.height + 'px';
        };
        control.start();
        control.postMessage({ op: 'scene-ready', sourceDataProtocol: 1 });
    }
    function mount(data, port, childChannel, observeFrame, parentLibraries = data.libraries, container = document.body) {
        for (const javascript of parentLibraries) {
            const script = document.createElement('script');
            script.textContent = javascript;
            document.head.appendChild(script);
        }
        const message = document.createElement('div'), content = document.createElement('div'), frame = document.createElement('iframe');
        message.className = 'mes';
        message.setAttribute('mesid', String(data.messageIndex));
        content.className = 'mes_text';
        frame.title = '作者浏览器内容';
        frame.sandbox.add('allow-scripts', 'allow-same-origin');
        frame.style.cssText = 'display:block;width:100%;height:100vh;border:0';
        // The initial Reader document keeps the same viewport as its reserved
        // slot while its own layout probes run. The scene viewport spans all slots.
        if (data.initialHeight)
            frame.style.height = data.initialHeight;
        observeFrame?.(frame);
        if (data.sdkGlobals?.includes('getPersonaIds'))
            attachPersonaList(frame);
        const realm = window;
        // These are the child's finite Tavern SDK objects. No Main object or
        // authenticated fetch function crosses the author origin.
        for (const name of data.sdkGlobals ?? [...sdkNames, 'TavernHelper'])
            Object.defineProperty(realm, name, { configurable: true, get: () => frame.contentWindow?.[name] });
        // The first program consumes the frame arguments. Keep the library
        // source strings out of the HTML and the script list private to this child.
        const reader = data.readerArguments ? { values: data.readerArguments, programs: [data.sdk, ...data.libraries] } : undefined;
        const childBootstrap = data.helperLibraryBootstrap === true ? data.libraries : reader;
        if (childBootstrap)
            Object.defineProperty(frame, readerBootstrapSlot, { configurable: true, value: childBootstrap });
        // The Reader is interactive at DOMContentLoaded. Its images and media
        // may finish much later; older children still connect on load.
        const connectChild = () => {
            frame.removeEventListener('nexttavern-reader-dom-ready', connectChild);
            frame.removeEventListener('load', connectChild);
            if (childBootstrap)
                Reflect.deleteProperty(frame, readerBootstrapSlot);
            const transfer = data.helperInitialPort ? [port, data.helperInitialPort] : [port];
            frame.contentWindow.postMessage({ op: 'connect', channel: childChannel }, location.origin, transfer);
        };
        if (data.op === 'mount-reader')
            frame.addEventListener('nexttavern-reader-dom-ready', connectChild);
        frame.addEventListener('load', connectChild, { once: true });
        frame.srcdoc = reader ? readerHead + data.sourceHtml : data.html;
        if (data.background) {
            const background = document.createElement('div');
            background.dataset.authorSceneBackground = 'true';
            background.style.cssText = 'position:absolute;top:0;left:0;width:100%';
            frame.style.display = 'none';
            background.append(frame);
            document.body.append(background);
            return { node: background, frame };
        }
        if (data.helper) {
            frame.hidden = true;
            frame.style.display = 'none';
            document.body.appendChild(frame);
            return { node: frame, frame };
        }
        content.appendChild(frame);
        message.appendChild(content);
        container.appendChild(message);
        return { node: message, frame };
    }
    addEventListener('message', connect);
}
/** Public static bytes only. Source HTML, snapshots and bridge ports arrive
 * from Main after the browser has entered its credentialless partition. */
export const READER_NATIVE_PARENT_SHELL_HTML = '<!doctype html><meta charset="utf-8">'
    + '<meta http-equiv="Content-Security-Policy" content="' + READER_NATIVE_RESOURCE_CSP + '">'
    + '<meta name="referrer" content="no-referrer"><style>html,body{margin:0}iframe{border:0}</style>'
    + '<body>' + readerInlineScript('(' + readerNativeParentBootstrap.toString() + ')(' + createAuthorDomControls.toString() + ','
    + JSON.stringify(READER_SCENE_BOOTSTRAP_SLOT) + ',' + JSON.stringify(readerScriptHead) + ','
    + JSON.stringify(READER_NATIVE_SDK_NAMES) + ')') + '</body>';
