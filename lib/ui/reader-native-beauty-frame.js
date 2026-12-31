// Generated from runtime/alpha3/src/ui/reader-native-beauty-frame.ts; edit the TypeScript source.
import { READER_NATIVE_RESOURCE_CSP } from '../core/reader-native-parent-realm.js';
/** The published Native beauty API is a function body receiving root/fill.
 * It is separate from TavernHelper module descriptors and has no Core port. */
export function readerNativeBeautyBootstrap(channel, sharedDom = false) {
    let port, revision = 0, slotRevision = 0, active = true, started = false, measuredHeight = 0;
    let layoutFrame, layoutTimer;
    let cleanup;
    // The default Reader body belongs to the author scene. Helper scripts can
    // find and bind its real nodes using the same parent-document API as upstream.
    const readerDocument = sharedDom ? parent.document : document;
    const readerWindow = readerDocument.defaultView;
    const host = sharedDom ? frameElement.parentElement : readerDocument.body;
    const root = readerDocument.createElement('div'), sheet = readerDocument.createElement('style');
    root.className = 'rp-reader';
    const viewport = readerDocument.createElement('div');
    viewport.className = 'rp-reader-view';
    // TavernHelper looks up the real message nodes in its shared document.
    if (sharedDom) {
        viewport.id = 'sheld';
        root.id = 'chat';
    }
    viewport.append(root);
    host.append(sheet, viewport);
    const rows = new Map(), documents = new Map();
    let actionHeights = {}, documentHeights = {};
    const send = (value) => { if (active)
        port?.postMessage(value); };
    const cancelMeasure = () => {
        if (layoutFrame !== undefined)
            readerWindow.cancelAnimationFrame(layoutFrame);
        readerWindow.clearTimeout(layoutTimer);
        layoutFrame = undefined;
        layoutTimer = undefined;
    };
    // The normal Reader scrolls in Main. Some author pages give #sheld its
    // own viewport and expose the live #chat through an opening in the page.
    const clip = sharedDom ? readerDocument.querySelector('body > [data-author-document-layer]') : null;
    const plane = clip?.firstElementChild;
    let track, follow = true, offset = 0;
    // The message iframes own their own wheel and touch targets. Let the browser
    // chain any unused scroll to their parent, then move the two layers together.
    const scrolled = (event) => {
        const next = event.target.scrollTop;
        if (next === offset)
            return;
        offset = next;
        if (event.target === root)
            clip.scrollTop = next;
        else
            root.scrollTop = next;
        follow = root.scrollHeight - root.clientHeight - next < 2;
    };
    const releasePane = () => {
        if (!track)
            return;
        root.removeEventListener('scroll', scrolled);
        clip.removeEventListener('scroll', scrolled);
        track.remove();
        track = undefined;
        clip.style.cssText = 'display:contents';
        plane.style.top = '0px';
    };
    const syncPane = (origin, body) => {
        if (!clip)
            return 0;
        const height = root.clientHeight, extent = root.scrollHeight;
        if (!height || extent <= height || !['auto', 'scroll'].includes(readerWindow.getComputedStyle(root).overflowY)) {
            releasePane();
            return 0;
        }
        if (!track) {
            follow = root.scrollTop === 0;
            root.addEventListener('scroll', scrolled);
            clip.addEventListener('scroll', scrolled);
            clip.style.cssText = 'position:absolute;left:0;width:100%;overflow:hidden auto;scrollbar-width:none;pointer-events:none';
            track = readerDocument.createElement('div');
            clip.append(track);
        }
        const chatTop = origin.top - body.top + root.clientTop;
        clip.style.top = chatTop + 'px';
        clip.style.height = height + 'px';
        plane.style.top = -chatTop + 'px';
        track.style.height = extent + 'px';
        if (follow)
            root.scrollTop = extent;
        offset = root.scrollTop;
        clip.scrollTop = offset;
        return offset;
    };
    const measure = () => {
        cancelMeasure();
        if (!active)
            return;
        const origin = root.getBoundingClientRect(), body = host.getBoundingClientRect();
        const scroll = syncPane(origin, body);
        const box = (node) => {
            const rect = node.getBoundingClientRect();
            return { top: rect.top - body.top + scroll, left: rect.left - body.left, width: rect.width };
        };
        const present = (node) => {
            if (!root.isConnected || !root.contains(node))
                return false;
            const style = readerWindow.getComputedStyle(node);
            return style.display !== 'none' && style.visibility === 'visible' && node.getClientRects().length > 0;
        };
        const rowBoxes = Object.fromEntries([...rows].filter(([, row]) => present(row.actions)).map(([key, row]) => [key, box(row.actions)]));
        const documentBoxes = Object.fromEntries([...documents].filter(([, node]) => present(node)).map(([key, node]) => [key, box(node)]));
        measuredHeight = Math.ceil(Math.max(origin.bottom - body.top, ...Array.from(host.children, node => node.getBoundingClientRect().bottom - body.top), 0));
        send({ op: 'layout', slotRevision, value: { revision, height: measuredHeight, rows: rowBoxes, documents: documentBoxes } });
    };
    const schedule = () => {
        if (!active || layoutFrame !== undefined)
            return;
        layoutFrame = readerWindow.requestAnimationFrame(measure);
        // Offscreen author frames can receive slot updates without a paint.
        layoutTimer = readerWindow.setTimeout(measure, 100);
    };
    const layoutAfterUpdate = () => {
        if (measuredHeight > 1) {
            schedule();
            return;
        }
        // A clipped or still-empty Reader can receive content before Chromium
        // resumes animation frames inside the author scene.
        mutation.takeRecords();
        measure();
    };
    const fill = (value) => send({ op: 'fill', text: String(value ?? '') });
    const fillClick = (event) => {
        const target = event.target, button = target?.closest('[data-community-option],.f');
        if (button) {
            event.preventDefault();
            fill(button.dataset.communityOption ?? button.innerText ?? button.textContent ?? '');
        }
    };
    root.addEventListener('click', fillClick);
    const resize = new readerWindow.ResizeObserver(schedule);
    resize.observe(root);
    const mutation = new readerWindow.MutationObserver(schedule);
    mutation.observe(root, { childList: true, subtree: true, attributes: true, characterData: true });
    const resizeSlots = () => {
        for (const [key, row] of rows)
            row.actions.style.height = (actionHeights[key] ?? 0) + 'px';
        for (const [key, node] of documents)
            node.style.height = (documentHeights[key] ?? 1) + 'px';
    };
    function releaseRow(row) {
        resize.unobserve(row.node);
        row.disposeDocuments?.forEach(dispose => dispose());
    }
    function staticDocument(row, html) {
        const frame = readerDocument.createElement('iframe');
        frame.sandbox.add('allow-same-origin');
        frame.style.cssText = 'width:100%;height:1px;border:0;display:block';
        let observer;
        const loaded = () => {
            const doc = frame.contentDocument, extent = () => {
                frame.style.height = Math.max(1, Math.ceil(doc.body.getBoundingClientRect().height)) + 'px';
                schedule();
            };
            doc.addEventListener('click', event => { fillClick(event); if (event.target?.closest('a'))
                event.preventDefault(); });
            doc.addEventListener('submit', event => event.preventDefault());
            observer = new readerWindow.ResizeObserver(extent);
            observer.observe(doc.body);
            extent();
        };
        frame.addEventListener('load', loaded, { once: true });
        frame.srcdoc = '<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; '
            + 'script-src \'none\'; style-src \'unsafe-inline\' https:; img-src data: blob: https:; font-src data: https:">'
            + '<style>body{margin:0;display:flow-root}</style>' + html;
        // This frame can outlive many pages. A discarded row must release its
        // document and observer even when the author's surrounding scene stays.
        const dispose = () => { observer?.disconnect(); frame.removeEventListener('load', loaded); };
        (row.disposeDocuments ??= []).push(dispose);
        return frame;
    }
    const order = [];
    const render = (value, keep) => {
        revision = value.renderRevision;
        if (value.css !== undefined) {
            // Fit theme padding and paragraph margins inside the reported height.
            sheet.textContent = value.css + (sharedDom ? '' : '\nhtml,body{margin:0;overflow:hidden}')
                + '.rp-reader-view{width:100%;box-sizing:border-box;min-height:0;overflow:visible;display:flow-root}'
                + '.rp-reader{width:100%;max-width:none}';
        }
        order.length = keep;
        for (const part of value.parts)
            order.push(part.key);
        const next = new Set(order);
        for (const [key, row] of rows)
            if (!next.has(key)) {
                releaseRow(row);
                row.node.remove();
                rows.delete(key);
            }
        documents.clear();
        let cursor = root.firstChild;
        let position = 0;
        const place = (row) => {
            if (sharedDom) {
                const index = value.addresses?.[position++];
                if (index === undefined)
                    row.node.removeAttribute('mesid');
                else if (row.node.getAttribute('mesid') !== String(index))
                    row.node.setAttribute('mesid', String(index));
            }
            if (row.node !== cursor)
                root.insertBefore(row.node, cursor);
            cursor = row.node.nextSibling;
            // Only our finite document placeholders are joined to Main containers.
            for (const slot of row.node.querySelectorAll('[data-reader-native-document]'))
                documents.set(slot.dataset.readerNativeDocument, slot);
        };
        for (let index = 0; index < keep; index++)
            place(rows.get(order[index]));
        for (const part of value.parts) {
            // A Helper may adopt a message index after the body is mounted. Its
            // controls and listeners belong to the existing DOM, not the address.
            const previous = rows.get(part.key);
            const content = 'text' in part ? 'text:' + part.text : part.fragments ? JSON.stringify(part.fragments) : 'html:' + part.html;
            let row = previous;
            if (!row || row.content !== content) {
                const node = readerDocument.createElement('section'), actions = readerDocument.createElement('div');
                row = { node, actions, content };
                node.className = 'rp-reader-message';
                node.dataset.readerKey = part.key;
                node.dataset.kind = part.kind === 'user' ? 'user' : 'assistant';
                actions.className = 'rp-reader-action-space';
                actions.setAttribute('aria-hidden', 'true');
                const body = readerDocument.createElement('text' in part ? 'p' : 'div');
                body.className = part.kind === 'user' ? 'rp-user-line' : 'rp-reader-narrative';
                if (sharedDom) {
                    node.classList.add('mes');
                    node.setAttribute('is_user', String(part.kind === 'user'));
                    body.classList.add('mes_text');
                }
                if ('text' in part)
                    body.textContent = '◈ 你：' + part.text;
                else if (part.fragments)
                    for (const fragment of part.fragments) {
                        const slot = readerDocument.createElement('div');
                        if (fragment.kind === 'reader-document') {
                            slot.dataset.readerNativeDocument = fragment.documentPlanSha256;
                        }
                        else if (fragment.kind === 'static-document')
                            slot.append(staticDocument(row, fragment.html));
                        else if (fragment.kind === 'failed-document' || fragment.kind === 'pending-document')
                            slot.textContent = '作者文档不可用：' + fragment.code;
                        else
                            slot.innerHTML = fragment.html;
                        body.append(slot);
                    }
                else
                    body.innerHTML = part.html;
                node.append(body, actions);
                if (previous) {
                    releaseRow(previous);
                    previous.node.replaceWith(node);
                    if (cursor === previous.node)
                        cursor = node;
                }
                rows.set(part.key, row);
                resize.observe(node);
            }
            place(row);
        }
        resizeSlots();
    };
    const finish = () => {
        if (!active)
            return;
        active = false;
        cancelMeasure();
        resize.disconnect();
        mutation.disconnect();
        releasePane();
        for (const row of rows.values())
            releaseRow(row);
        try {
            cleanup?.();
        }
        finally {
            cleanup = undefined;
            viewport.remove();
            sheet.remove();
            port?.close();
        }
    };
    const connect = (event) => {
        if (port || event.data?.op !== 'connect' || event.data.channel !== channel || !event.ports[0])
            return;
        port = event.ports[0];
        removeEventListener('message', connect);
        port.onmessage = event => {
            const data = event.data;
            slotRevision = data.slotRevision;
            if (data.op === 'render') {
                if (!started) {
                    actionHeights = data.actionHeights;
                    documentHeights = data.documentHeights;
                }
                render(data.render, data.keep);
                if (!started) {
                    started = true;
                    try {
                        const result = data.source ? new Function('root', 'fill', data.source.javascript).call(window, root, fill) : undefined;
                        if (typeof result === 'function')
                            cleanup = result;
                    }
                    catch (error) {
                        send({ op: 'source-error', code: error instanceof Error ? error.message : String(error) });
                    }
                }
                layoutAfterUpdate();
            }
            else if (data.op === 'slots') {
                actionHeights = data.actionHeights;
                documentHeights = data.documentHeights;
                resizeSlots();
                layoutAfterUpdate();
            }
        };
        port.start();
        send({ op: 'ready' });
    };
    addEventListener('message', connect);
    addEventListener('pagehide', finish, { once: true });
    addEventListener('unload', finish, { once: true });
}
const html = (channel, sharedDom) => '<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="'
    + READER_NATIVE_RESOURCE_CSP + '"><meta name="referrer" content="no-referrer"><body><script>('
    + readerNativeBeautyBootstrap.toString() + ')(' + JSON.stringify(channel) + ',' + sharedDom + ')</script></body>';
export function createReaderNativeBeautyFrame(container, execution, options) {
    const view = container.ownerDocument.defaultView;
    let active = true, frame, port, ready = false, runKey = '';
    let startupTimer;
    let sceneChild;
    let latest, actionHeights = {}, documentHeights = {};
    // Native toolbars are measured after the first row layout. A page revision
    // alone cannot identify which slot heights the author frame actually used.
    let slotRevision = 0, measuredSlots = 0;
    const publish = (previous) => {
        if (!ready || !latest)
            return;
        // One FIFO port owns this page. A new port receives a full snapshot.
        // A stream on the same port reuses the immutable, already sent prefix.
        let keep = 0;
        if (previous)
            while (keep < latest.parts.length && latest.parts[keep] === previous.parts[keep])
                keep++;
        const render = previous ? { renderRevision: latest.renderRevision, addresses: latest.addresses,
            css: previous.css === latest.css ? undefined : latest.css, parts: keep ? latest.parts.slice(keep) : latest.parts } : latest;
        const initial = previous ? undefined : { source: execution?.source, actionHeights, documentHeights };
        port.postMessage({ op: 'render', render, keep, slotRevision, ...initial });
    };
    const retire = () => { view.clearTimeout(startupTimer); ready = false; port?.close(); port = undefined; sceneChild?.dispose(); sceneChild = undefined; frame?.remove(); frame = undefined; };
    function mount() {
        retire();
        const channel = crypto.randomUUID(), ports = new view.MessageChannel();
        const child = options.scene ? undefined : container.ownerDocument.createElement('iframe');
        frame = child;
        port = ports.port1;
        if (child) {
            child.title = '作者排版美化';
            child.style.cssText = 'display:block;width:100%;height:1px;border:0';
            child.setAttribute('credentialless', '');
            child.sandbox.add('allow-scripts', 'allow-same-origin');
        }
        const ownPort = ports.port1, current = () => active && options.current() && port === ownPort && frame === child;
        startupTimer = view.setTimeout(() => { if (current())
            options.failed('READER_BEAUTY_STARTUP_UNAVAILABLE'); }, 15000);
        ownPort.onmessage = event => {
            if (!current())
                return;
            const data = event.data;
            if (data.op === 'parent-ready')
                ownPort.postMessage({ op: 'mount', html: html(channel, !!options.scene && !execution),
                    libraries: [], sdkGlobals: [], messageIndex: 0 });
            else if (data.op === 'ready') {
                ready = true;
                publish();
            }
            else if (data.op === 'layout') {
                if (data.value.revision !== latest?.renderRevision || data.slotRevision !== slotRevision)
                    return;
                measuredSlots = slotRevision;
                view.clearTimeout(startupTimer);
                if (child)
                    child.style.height = Math.max(1, data.value.height) + 'px';
                options.layout(data.value);
                sceneChild?.box({ top: 0, left: 0, width: options.scene.frame.getBoundingClientRect().width, height: Math.max(1, data.value.height) });
            }
            else if (data.op === 'fill')
                options.fill(data.text);
            else if (data.op === 'source-error' || data.op === 'parent-error')
                options.failed(data.code);
        };
        ownPort.start();
        if (options.scene) {
            sceneChild = options.scene.mount({ id: 'reader-background', kind: 'background', channel, port: ports.port2,
                ...(execution ? { url: execution.parentOrigin } : {}) });
            sceneChild.box({ top: 0, left: 0, width: options.scene.frame.getBoundingClientRect().width, height: 1 });
            return;
        }
        const parent = new URL(execution.parentOrigin);
        parent.hash = new URLSearchParams({ channel }).toString();
        child.addEventListener('load', () => { if (current())
            child.contentWindow.postMessage({ op: 'connect-parent', channel }, parent.origin, [ports.port2]); }, { once: true });
        child.src = parent.href;
        container.append(child);
    }
    return {
        render(value, key) {
            const previous = latest;
            latest = value;
            if (!port || runKey !== key) {
                runKey = key;
                mount();
            }
            else
                publish(previous);
        },
        slots(actions, documents) {
            if (actionHeights === actions && documentHeights === documents)
                return;
            actionHeights = actions;
            documentHeights = documents;
            slotRevision++;
            if (ready)
                port.postMessage({ op: 'slots', slotRevision, actionHeights, documentHeights });
        },
        get layoutPending() { return measuredSlots !== slotRevision; },
        dispose() { if (!active)
            return; active = false; retire(); latest = undefined; },
    };
}
