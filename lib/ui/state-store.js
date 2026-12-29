// Generated from runtime/alpha3/src/ui/state-store.ts; edit the TypeScript source.
import { fetchRoleplayText as readRoleplayText, RoleplayResponseTimeout } from './panel-state.js';
export function createRoleplayStateStore({ sessionsService, isRoleplaySession, beforeProjection, fetchRoleplayText = readRoleplayText, fetch = globalThis.fetch, now = Date.now, wait = ms => new Promise(resolve => setTimeout(resolve, ms)) }) {
    const STATE_TTL_MS = 8000;
    const stateCache = new Map();
    const stateInflight = new Map();
    const stateEpoch = new Map();
    const stateVersion = (id) => stateEpoch.get(id) ?? 0;
    let opening;
    const stateListeners = new Map();
    const peekState = (sessionId) => {
        const entry = stateCache.get(sessionId);
        if (!entry)
            return undefined;
        if (now() - entry.at < STATE_TTL_MS)
            return entry.data;
        stateCache.delete(sessionId);
        return undefined;
    };
    const rememberState = (sessionId, data) => {
        const at = now();
        // Keep insertion order equal to refresh order. Switching through old
        // sessions can then release their expired Reader snapshots in one pass.
        for (const [id, entry] of stateCache) {
            if (at - entry.at < STATE_TTL_MS)
                break;
            stateCache.delete(id);
        }
        stateCache.delete(sessionId);
        stateCache.set(sessionId, { at, data });
        if (opening?.sessionId === sessionId)
            opening.ready = true;
    };
    // Align the two projections' periodic and reconnect reads so they join
    // one request. Message action rows only need explicit invalidations.
    const pollers = new Map();
    const subscribeState = (sessionId, listener, poll) => {
        if (!sessionId || typeof listener !== 'function')
            return () => { };
        let listeners = stateListeners.get(sessionId);
        if (!listeners) {
            listeners = new Set();
            stateListeners.set(sessionId, listeners);
        }
        listeners.add(listener);
        let group = pollers.get(sessionId);
        if (poll) {
            if (!group) {
                const views = new Set();
                const refresh = () => {
                    if (document.hidden)
                        return;
                    const epoch = stateVersion(sessionId);
                    const inflight = stateInflight.get(sessionId);
                    const prior = inflight?.epoch === epoch ? inflight.pending : undefined;
                    let pending;
                    const current = () => !document.hidden && views.size > 0 && stateVersion(sessionId) === epoch;
                    const read = async () => {
                        if (!current())
                            return;
                        // An in-flight success serves this poll. After a failure both views
                        // can consume the same due read, even if one has already settled.
                        pending ??= prior ? prior.catch(() => current() ? fetchState(sessionId, true) : undefined)
                            : fetchState(sessionId, true);
                        return pending;
                    };
                    for (const request of views)
                        request(read);
                };
                const timer = setInterval(refresh, 30000);
                document.addEventListener('visibilitychange', refresh);
                group = { views, close: () => {
                        clearInterval(timer);
                        document.removeEventListener('visibilitychange', refresh);
                    } };
                pollers.set(sessionId, group);
            }
            group.views.add(poll);
        }
        return () => {
            if (poll && group?.views.delete(poll) && !group.views.size) {
                group.close();
                pollers.delete(sessionId);
            }
            listeners.delete(listener);
            if (!listeners.size)
                stateListeners.delete(sessionId);
        };
    };
    const invalidateState = (sessionId, scope = 'full', cause) => {
        stateCache.delete(sessionId);
        stateEpoch.set(sessionId, stateVersion(sessionId) + 1);
        // Message action rows are long-lived slot instances.  They used to retain
        // the pre-fork snapshot until an unrelated remount, which made a newly
        // settled 3/3 branch pager appear intermittently.  Wake every mounted row
        // so it fetches the same authoritative branch index immediately.
        for (const listener of [...(stateListeners.get(sessionId) ?? [])]) {
            try {
                listener(scope, cause);
            }
            catch { }
        }
    };
    const wakeSessionForState = async (sessionId, current) => {
        // The state route is owned by the roleplay Agent preset and therefore does
        // not exist until a cold persisted Session is resumed. Ask the always-on
        // Host bridge to resume exactly this Session; this activates no turn and
        // does not load sibling branches.
        try {
            const response = await fetch('/api/roleplay/wake', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ sessionId }),
                cache: 'no-store',
            });
            const payload = await response.json().catch(() => null);
            if (response.ok && payload?.ok)
                return true;
        }
        catch { }
        // The bridge can fail after a newer selection has already opened this
        // session. Only the originating read can decide to try a native fallback.
        if (current && !current())
            return false;
        // A transient native acquisition opens history without changing the main
        // view. The Controller releases it on success and on opening failure.
        try {
            return await sessionsService?.using(sessionId, { source: 'nexttavernState' }, () => true) ?? false;
        }
        catch {
            return false;
        }
    };
    const fetchState = async (sessionId, force = false, view = 'display') => {
        if (!isRoleplaySession(sessionId))
            return { ok: true, sessionId, preset: 'other' };
        const hit = force ? undefined : peekState(sessionId);
        if (hit && (view === 'display' || hit.worldbook !== undefined))
            return hit;
        const childSubmission = beforeProjection?.(sessionId);
        if (childSubmission)
            await childSubmission;
        // `force` bypasses only the short-lived cache.  All callers still share the
        // same in-flight request so Reader, status bar and per-message controls do
        // not stampede the connection after a reconnect.
        const inflight = stateInflight.get(sessionId);
        const epoch = stateVersion(sessionId);
        if (inflight) {
            if (inflight.epoch === epoch) {
                if (view === 'display')
                    return inflight.pending;
                // Opening an editor can overlap a Reader request. Reuse a full
                // reply, including a legitimately empty book. Otherwise take the
                // rows and their versions together from the next full read.
                const data = await inflight.pending;
                if (data.worldbook !== undefined)
                    return data;
            }
            else {
                // A completed turn invalidated a request another view started.
                await inflight.pending.catch(() => { });
            }
            if (stateInflight.get(sessionId) === inflight)
                stateInflight.delete(sessionId);
            return fetchState(sessionId, force, view);
        }
        const pending = (async () => {
            const url = '/api/roleplay/state?sessionId=' + encodeURIComponent(sessionId) + (view === 'display' ? '&view=display' : '');
            const current = () => stateVersion(sessionId) === epoch;
            let retriedTimeout = false;
            for (let attempt = 0; attempt < 4; attempt += 1) {
                const { response: res, raw } = await fetchRoleplayText(url).catch(error => {
                    if (!(error instanceof RoleplayResponseTimeout) || retriedTimeout || !current())
                        throw error;
                    // Reader and the status panel share this read. Let the current
                    // session try once immediately instead of waiting for their polls.
                    retriedTimeout = true;
                    return fetchRoleplayText(url);
                });
                let data = null;
                let parseError = false;
                try {
                    data = raw ? JSON.parse(raw) : null;
                }
                catch {
                    parseError = true;
                }
                // A 404 can outlive the selection during either the wake or
                // backoff. Leave retries to the new view as soon as it takes over.
                if (res.status === 404 && attempt < 3 && current()) {
                    const awake = await wakeSessionForState(sessionId, current);
                    if (awake && current()) {
                        await wait(220 * (attempt + 1));
                        if (current())
                            continue;
                    }
                }
                if (parseError) {
                    // A proxy or an unmounted preset may return a plain-text error page.
                    // Preserve the useful HTTP status instead of disguising the failure
                    // as malformed successful JSON.
                    if (!res.ok) {
                        const detail = raw.trim().replace(/\s+/g, ' ').slice(0, 160);
                        const error = new Error(`状态接口 HTTP ${res.status}${detail ? `：${detail}` : ''}`);
                        error.status = res.status;
                        throw error;
                    }
                    throw new Error(`状态接口返回了无效 JSON（HTTP ${res.status}）`);
                }
                if (!res.ok || !data?.ok) {
                    const error = new Error(String(data?.error ?? `状态接口 HTTP ${res.status}`));
                    error.status = res.status;
                    throw error;
                }
                if (current())
                    rememberState(sessionId, data);
                return data;
            }
            throw new Error('状态接口在唤醒会话后仍不可用');
        })();
        stateInflight.set(sessionId, { epoch, pending });
        try {
            return await pending;
        }
        finally {
            if (stateInflight.get(sessionId)?.pending === pending)
                stateInflight.delete(sessionId);
        }
    };
    const selectSession = (sessionId) => {
        opening = sessionId ? { sessionId, ready: false } : undefined;
        // A → B → A must not queue behind the abandoned A. Detach it before
        // notifying views so the new epoch can open one shared request now.
        if (sessionId && stateInflight.delete(sessionId))
            invalidateState(sessionId);
    };
    const fetchReaderState = (sessionId, force = true) => {
        // Status can finish before the Reader mounts. Share just that selection's
        // first projection through the existing TTL and invalidation rules.
        const selected = opening?.sessionId === sessionId ? opening : undefined;
        if (selected)
            opening = undefined;
        return fetchState(sessionId, force || !selected?.ready || stateInflight.has(sessionId));
    };
    return { fetchState, fetchReaderState, selectSession, subscribeState, invalidateState, wakeSessionForState, peekState,
        stateVersion };
}
