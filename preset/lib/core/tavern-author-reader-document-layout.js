// Generated from runtime/alpha3/src/core/tavern-author-reader-document-layout.ts; edit the TypeScript source.
export function createReaderDocumentLayoutSettings() {
    let value = { mode: 'auto', viewportHeight: 600 };
    const listeners = new Set();
    return {
        get: () => value,
        set(next, explicit = false) {
            if (!explicit && next.mode === value.mode && next.viewportHeight === value.viewportHeight)
                return;
            value = next;
            for (const listener of listeners)
                listener(explicit);
        },
        subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    };
}
/** Self-contained so the same policy runs in a same-origin or opaque document.
 * Only the parent writes frame height. Completion acknowledges an applied viewport. */
export function createReaderDocumentLayoutRealm(document, initial, writeHeight, authorSized = false) {
    const view = document.defaultView, html = document.documentElement;
    let config = initial, active = true, blocked = false, authorOwned = authorSized, busy = false, dirty = false;
    let finishFrame, epoch = 0, body = null, lastWidth = 0, lastExtent = 0;
    const original = { transform: html.style.transform, origin: html.style.transformOrigin };
    let transformed = false, lastHeight = 0;
    function restore() {
        if (!transformed)
            return;
        html.style.transform = original.transform;
        html.style.transformOrigin = original.origin;
        transformed = false;
    }
    function bodyHeight() {
        const node = document.body;
        if (!node)
            return 0;
        const css = view.getComputedStyle(node);
        return node.getBoundingClientRect().height + parseFloat(css.marginTop || '0') + parseFloat(css.marginBottom || '0');
    }
    const extent = () => Math.ceil(bodyHeight());
    // Chromium may suspend paints for a child outside the Reader viewport.
    // Measurement and its post-ACK wait are serial, so they share one wakeup.
    function onFrame(resume) {
        const finish = () => {
            view.cancelAnimationFrame(frame);
            view.clearTimeout(timer);
            finishFrame = undefined;
            resume();
        };
        const frame = view.requestAnimationFrame(finish), timer = view.setTimeout(finish, 100);
        finishFrame = finish;
    }
    // A late ACK after pause or disposal must not arm a new timer.
    const nextFrame = () => active && !authorOwned ? new Promise(onFrame) : undefined;
    async function measure() {
        if (!active || authorOwned || busy)
            return;
        const run = epoch, current = () => active && !authorOwned && epoch === run;
        busy = true;
        dirty = false;
        try {
            restore();
            let settledExtent;
            if (config.mode === 'fit') {
                await writeHeight(config.viewportHeight);
                await nextFrame();
                if (!current())
                    return;
                const unscaled = extent(), width = Math.max(document.body?.scrollWidth ?? 0, html.clientWidth);
                const ratio = Math.min(1, config.viewportHeight / Math.max(1, unscaled), html.clientWidth / Math.max(1, width));
                html.style.transformOrigin = 'top left';
                html.style.transform = `scale(${ratio}) ${original.transform}`.trim();
                transformed = true;
            }
            else if (blocked) {
                // Our own viewport's body RO never unlocks sticky feedback fallback.
                return;
            }
            else {
                const initialWidth = html.clientWidth;
                let candidate = Math.max(1, extent()), width = initialWidth, corrected = false;
                // Keep a settled scrollbar pair through unrelated DOM mutations.
                if (view.innerHeight === lastHeight && candidate === lastExtent && width === lastWidth)
                    return;
                while (Math.abs(candidate - view.innerHeight) >= 1) {
                    await writeHeight(candidate);
                    await nextFrame();
                    if (!current())
                        return;
                    const sample = bodyHeight(), measured = Math.max(1, Math.ceil(sample));
                    if (measured === candidate) {
                        settledExtent = measured;
                        break;
                    }
                    if (html.clientWidth === width || Math.abs(measured - candidate) === 1) {
                        // Nested scrollbars can alternate widths even for 100vh + 1px.
                        // Observe one paint without writing. An unfolding body moves on
                        // its own. A viewport-dependent body moves only after our write.
                        // Apply one settled correction, even for a one-pixel difference.
                        await nextFrame();
                        if (!current())
                            return;
                        if (bodyHeight() !== sample) {
                            dirty = true;
                            return;
                        }
                        if (!corrected) {
                            corrected = true;
                            candidate = measured;
                            continue;
                        }
                        blocked = true;
                        await writeHeight(config.viewportHeight);
                        await nextFrame();
                        break;
                    }
                    // A scene width change or a disappearing scrollbar can rewrap prose.
                    // Correct once. If the scrollbar toggles back, keep the taller fit.
                    if (width !== initialWidth) {
                        if (measured > candidate) {
                            await writeHeight(measured);
                            await nextFrame();
                            if (!current())
                                return;
                        }
                        // An outside resize during either correction needs its own pass.
                        if (html.clientWidth !== width && html.clientWidth !== initialWidth) {
                            dirty = true;
                            return;
                        }
                        break;
                    }
                    candidate = measured;
                    width = html.clientWidth;
                }
            }
            if (current() && !blocked) {
                lastExtent = settledExtent ?? extent();
                lastWidth = html.clientWidth;
                lastHeight = view.innerHeight;
            }
        }
        catch {
            if (current())
                authorOwned = true;
        }
        finally {
            busy = false;
            if (dirty)
                schedule();
        }
    }
    function schedule() {
        if (!active || authorOwned)
            return;
        if (busy) {
            dirty = true;
            return;
        }
        if (!finishFrame)
            onFrame(measure);
    }
    // The ACK samples the applied viewport. A resize from that same write
    // must not start another pass over a settled pair of scrollbar widths.
    const resized = () => {
        if (busy)
            return;
        if (html.clientWidth !== lastWidth || view.innerHeight !== lastHeight || extent() !== lastExtent)
            schedule();
    };
    const bodyResize = new view.ResizeObserver(resized);
    function observeBody() {
        if (body === document.body)
            return;
        if (body)
            bodyResize.unobserve(body);
        body = document.body;
        if (body)
            bodyResize.observe(body);
        schedule();
    }
    const mutation = new view.MutationObserver(records => {
        if (records.every(record => record.target === html && record.type === 'attributes' && record.attributeName === 'style'))
            return;
        // A Source mutation during the height ACK changes the measured content.
        // Retire that sample before judging viewport feedback against its old size.
        epoch++;
        observeBody();
        schedule();
    });
    mutation.observe(document, { childList: true, subtree: true, characterData: true, attributes: true,
        attributeFilter: ['class', 'style', 'src', 'width', 'height'] });
    // A late image or font can invalidate an ACK.
    const loaded = () => { epoch++; schedule(); };
    document.addEventListener('load', loaded, true);
    view.addEventListener('resize', resized);
    void document.fonts?.ready.then(() => { if (active)
        schedule(); });
    document.fonts?.addEventListener('loadingdone', loaded);
    observeBody();
    schedule();
    return {
        update(next, explicit = false) {
            const previous = config;
            config = next;
            epoch++;
            if (explicit || previous.mode !== next.mode)
                lastHeight = 0;
            if (explicit) {
                blocked = false;
                authorOwned = false;
            }
            if (blocked && !authorOwned && previous.viewportHeight !== next.viewportHeight)
                void writeHeight(next.viewportHeight).catch(() => { });
            schedule();
        },
        pause() { authorOwned = true; epoch++; finishFrame?.(); restore(); },
        dispose() {
            // Release a suspended measure only after revoking its right to write.
            active = false;
            epoch++;
            finishFrame?.();
            mutation.disconnect();
            bodyResize.disconnect();
            document.removeEventListener('load', loaded, true);
            view.removeEventListener('resize', resized);
            document.fonts?.removeEventListener('loadingdone', loaded);
            restore();
        },
    };
}
/** Same-origin adapter; the shared policy has no parent DOM capability. */
export function createReaderDocumentLayout({ frame, document, settings, authorSized = false }) {
    const scheduler = frame.ownerDocument.defaultView;
    let active = true, ownHeight = frame.style.height, lastWidth = frame.getBoundingClientRect().width;
    const policy = createReaderDocumentLayoutRealm(document, settings.get(), async (value) => {
        if (!active)
            throw Error('READER_DOCUMENT_LAYOUT_CLOSED');
        ownHeight = `${Math.ceil(value)}px`;
        frame.style.height = ownHeight;
    }, authorSized);
    const frameMutation = new scheduler.MutationObserver(records => {
        if (records.some(record => record.attributeName === 'height') || frame.style.height !== ownHeight) {
            policy.pause();
            return;
        }
        const width = frame.getBoundingClientRect().width;
        if (width !== lastWidth) {
            lastWidth = width;
            policy.update(settings.get());
        }
    });
    frameMutation.observe(frame, { attributes: true, attributeFilter: ['style', 'height'] });
    const unsubscribe = settings.subscribe(explicit => policy.update(settings.get(), explicit));
    return { pause: policy.pause, dispose() { active = false; unsubscribe(); frameMutation.disconnect(); policy.dispose(); } };
}
