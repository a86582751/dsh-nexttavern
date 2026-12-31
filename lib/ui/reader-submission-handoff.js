// Generated from runtime/alpha3/src/ui/reader-submission-handoff.ts; edit the TypeScript source.
/** Owns the local Reader handoff and its display gate through prompt admission.
 * The Reader lease expires on unmount; Native owns the prompt after dispatch. */
export function createReaderSubmissionHandoff(selection) {
    const readers = new Map();
    const tickets = new Set();
    const selected = () => selection.getSnapshot().key;
    const unsubscribe = selection.subscribe(() => {
        for (const ticket of tickets)
            ticket.selected();
    });
    const handoff = {
        hasReader(sessionId) {
            const reader = readers.get(sessionId);
            return selected() === sessionId && reader?.active === true && typeof reader.prepareSource === 'function';
        },
        pendingChildSubmission(sessionId) {
            if (selected() !== sessionId)
                return undefined;
            for (const ticket of tickets) {
                if (ticket.defersChildDisplay(sessionId))
                    return ticket.submission();
            }
            return undefined;
        },
        capture(sourceSessionId, { sourceReader = true, requireWaiting = false } = {}) {
            const source = sourceReader ? readers.get(sourceSessionId) : undefined;
            if (selected() !== sourceSessionId || sourceReader && !source?.active) {
                throw Error('酒馆阅读视图尚未就绪，请打开后再操作。');
            }
            let childSessionId, child;
            let childRegistered = false;
            let enteredChild = false, ready = false, forwarded = false, closed = false;
            let failure;
            const waiters = new Set();
            let submission;
            let authorRequired;
            let resolveAuthorRequired;
            let releaseProjection;
            const resolveAuthorRequirement = (required) => {
                authorRequired = required;
                resolveAuthorRequired?.(required);
            };
            const cancel = (message) => {
                if (failure || closed || forwarded)
                    return;
                failure = Error(message);
                for (const waiter of waiters)
                    waiter.reject(failure);
                waiters.clear();
                resolveAuthorRequirement(false);
                releaseProjection?.();
            };
            const assertActive = () => {
                if (failure)
                    throw failure;
                if (closed || forwarded)
                    throw Error('这次阅读视图交接已经结束。');
            };
            const changed = (reader) => {
                if (reader !== child || failure || closed || forwarded)
                    return;
                if (childRegistered && authorRequired !== true)
                    return;
                const state = reader.state;
                if (state.kind === 'waiting' || !requireWaiting && state.kind === 'not-required') {
                    ready = true;
                    for (const waiter of waiters)
                        waiter.resolve();
                    waiters.clear();
                }
                else if (state.kind === 'failed' || state.kind === 'blocked' || state.kind === 'not-required') {
                    cancel(state.code ?? '作者交互尚未就绪，请先处理阅读视图中的提示。');
                }
                else if (ready) {
                    cancel('子会话阅读视图已更换，未发送消息。');
                }
            };
            const mounted = (reader) => {
                if (reader.sessionId !== childSessionId || failure || closed || forwarded)
                    return;
                child = reader;
                changed(reader);
            };
            const selectedChanged = () => {
                const current = selected();
                if (childSessionId && current === childSessionId)
                    enteredChild = true;
                else if (enteredChild || current !== sourceSessionId)
                    cancel('当前会话已切换，未发送消息。');
            };
            const finishProjection = () => {
                tickets.delete(observer);
                releaseProjection?.();
            };
            const observer = {
                selected: selectedChanged, mounted, changed,
                close(message) {
                    cancel(message);
                    closed = true;
                    finishProjection();
                },
                defersChildDisplay: (id) => childRegistered && childSessionId === id && !failure && !closed,
                submission: () => submission ??= {
                    displayReady: new Promise(resolve => { releaseProjection = resolve; }),
                    authorRequired: authorRequired === undefined
                        ? new Promise(resolve => { resolveAuthorRequired = resolve; })
                        : Promise.resolve(authorRequired),
                },
                released(reader) {
                    if (reader === child || reader === source && (!childSessionId || selected() === sourceSessionId)) {
                        cancel('酒馆阅读视图已关闭，未发送消息。');
                    }
                },
            };
            tickets.add(observer);
            return {
                arm(id) {
                    assertActive();
                    childSessionId = id;
                    const existing = readers.get(id);
                    if (existing)
                        mounted(existing);
                    selectedChanged();
                },
                markChildRegistered() { childRegistered = true; },
                resolveAuthorRequirement(required) {
                    resolveAuthorRequirement(required);
                    if (required && child)
                        changed(child);
                },
                assertActive,
                wait() {
                    if (failure)
                        return Promise.reject(failure);
                    if (ready)
                        return Promise.resolve();
                    return new Promise((resolve, reject) => waiters.add({ resolve, reject }));
                },
                consume(dispatch, requireReader = true) {
                    assertActive();
                    // This owner transfers the still-live local lease to Native in one
                    // synchronous step; navigation after dispatch belongs to Native.
                    if (requireReader && (!ready || !child?.active || readers.get(child.sessionId) !== child
                        || selected() !== childSessionId))
                        throw Error('子会话阅读视图已离开，未发送消息。');
                    forwarded = true;
                    if (!childRegistered) {
                        tickets.delete(observer);
                        return dispatch();
                    }
                    // Late Reader/status mounts share this gate until the queue RPC
                    // settles. Its result and any recovery still belong to the caller.
                    try {
                        const result = dispatch();
                        void Promise.resolve(result).then(finishProjection, finishProjection);
                        return result;
                    }
                    catch (error) {
                        finishProjection();
                        throw error;
                    }
                },
                close() {
                    observer.close('这次发送已取消。');
                },
            };
        },
        async prepareSource(sessionId, index) {
            const reader = readers.get(sessionId);
            if (selected() !== sessionId || !reader?.active || !reader.prepareSource)
                throw Error('酒馆阅读视图尚未就绪，请打开后再操作。');
            reader.state = { kind: 'starting' };
            for (const ticket of tickets)
                ticket.changed(reader);
            const ticket = handoff.capture(sessionId, { requireWaiting: true });
            try {
                await reader.prepareSource(index);
                ticket.assertActive();
                if (reader.state.kind === 'not-required')
                    throw Error('作者交互尚未就绪，请重新核对当前开场。');
                ticket.arm(sessionId);
                await ticket.wait();
                return ticket;
            }
            catch (error) {
                ticket.close();
                throw error;
            }
        },
        mount(sessionId, prepareSource) {
            const previous = readers.get(sessionId);
            if (previous) {
                previous.active = false;
                for (const ticket of tickets)
                    ticket.released(previous);
            }
            const reader = { sessionId, active: true, state: { kind: 'starting' }, prepareSource };
            readers.set(sessionId, reader);
            for (const ticket of tickets)
                ticket.mounted(reader);
            return {
                publish(state) {
                    if (!reader.active)
                        return;
                    reader.state = state;
                    for (const ticket of tickets)
                        ticket.changed(reader);
                },
                dispose() {
                    if (!reader.active)
                        return;
                    reader.active = false;
                    if (readers.get(sessionId) === reader)
                        readers.delete(sessionId);
                    for (const ticket of tickets)
                        ticket.released(reader);
                },
            };
        },
        dispose() {
            unsubscribe();
            for (const ticket of tickets)
                ticket.close('酒馆界面已关闭，未发送消息。');
            tickets.clear();
            for (const reader of readers.values())
                reader.active = false;
            readers.clear();
        },
    };
    return handoff;
}
