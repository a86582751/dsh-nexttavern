import {fetchRoleplayText as readRoleplayText,RoleplayResponseTimeout} from './panel-state.js'
import type {OpeningSourceView} from './opening-panel.js'
import type {ActivityState} from './activity-view.js'

export interface StateReply extends Record<string, unknown> {
  ok?: boolean
  sessionId?: string
  preset?: string
  error?: unknown
  openingSource?:OpeningSourceView | null
  activity?:ActivityState
}
export type StateInvalidationScope = 'full' | 'display'
export type StateChangeListener = (scope?: StateInvalidationScope) => void
export interface StateSessionService {
  using<T>(sessionId: string, options: {source: 'nexttavernState'}, operation: () => T | Promise<T>): Promise<T>
}
interface StateStoreDependencies {
  sessionsService?: StateSessionService | null
  isRoleplaySession(sessionId: string): boolean
  beforeProjection?(sessionId: string): Promise<void> | undefined
  fetchRoleplayText?: typeof readRoleplayText
  fetch?: typeof globalThis.fetch
  now?(): number
  wait?(ms: number): Promise<void>
}

export function createRoleplayStateStore({sessionsService,isRoleplaySession,beforeProjection,
  fetchRoleplayText=readRoleplayText,fetch=globalThis.fetch,now=Date.now,
  wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))}: StateStoreDependencies) {
  const STATE_TTL_MS = 8000
  const stateCache = new Map<string, {at: number; data: StateReply}>()
  const stateInflight = new Map<string, {epoch: number; pending: Promise<StateReply>}>()
  const stateEpoch = new Map<string, number>()
  const stateListeners = new Map<string, Set<StateChangeListener>>()
  const peekState = (sessionId: string) => {
    const entry = stateCache.get(sessionId)
    if (!entry) return undefined
    if (now() - entry.at < STATE_TTL_MS) return entry.data
    stateCache.delete(sessionId)
    return undefined
  }
  const rememberState = (sessionId: string, data: StateReply) => {
    const at = now()
    // Keep insertion order equal to refresh order. Switching through old
    // sessions can then release their expired Reader snapshots in one pass.
    for (const [id, entry] of stateCache) {
      if (at - entry.at < STATE_TTL_MS) break
      stateCache.delete(id)
    }
    stateCache.delete(sessionId)
    stateCache.set(sessionId, {at, data})
  }
  const subscribeState = (sessionId: string, listener: StateChangeListener) => {
    if (!sessionId || typeof listener !== 'function') return () => {}
    let listeners = stateListeners.get(sessionId)
    if (!listeners) {
      listeners = new Set()
      stateListeners.set(sessionId, listeners)
    }
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
      if (!listeners.size) stateListeners.delete(sessionId)
    }
  }
  const invalidateState = (sessionId: string, scope: StateInvalidationScope = 'full') => {
    stateCache.delete(sessionId)
    stateEpoch.set(sessionId, (stateEpoch.get(sessionId) ?? 0) + 1)
    // Message action rows are long-lived slot instances.  They used to retain
    // the pre-fork snapshot until an unrelated remount, which made a newly
    // settled 3/3 branch pager appear intermittently.  Wake every mounted row
    // so it fetches the same authoritative branch index immediately.
    for (const listener of [...(stateListeners.get(sessionId) ?? [])]) {
      try { listener(scope) } catch {}
    }
  }
  const wakeSessionForState = async (sessionId: string) => {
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
      })
      const payload: StateReply | null = await response.json().catch(() => null)
      if (response.ok && payload?.ok) return true
    } catch {}

    // A transient native acquisition opens history without changing the main
    // view. The Controller releases it on success and on opening failure.
    try {
      return await sessionsService?.using(sessionId, {source: 'nexttavernState'}, () => true) ?? false
    } catch { return false }
  }
  const fetchState = async (sessionId: string, force = false): Promise<StateReply> => {
    if (!isRoleplaySession(sessionId)) return { ok: true, sessionId, preset: 'other' }
    const hit = force ? undefined : peekState(sessionId)
    if (hit) return hit
    const childSubmission = beforeProjection?.(sessionId)
    if (childSubmission) await childSubmission
    // `force` bypasses only the short-lived cache.  All callers still share the
    // same in-flight request so Reader, status bar and per-message controls do
    // not stampede the connection after a reconnect.
    const inflight = stateInflight.get(sessionId)
    const epoch = stateEpoch.get(sessionId) ?? 0
    if (inflight) {
      if (inflight.epoch === epoch) return inflight.pending
      // A completed turn invalidates a request another mounted reader started.
      // Wait for that request to release its slot, then read the new epoch.
      await inflight.pending.catch(() => {})
      if (stateInflight.get(sessionId) === inflight) stateInflight.delete(sessionId)
      return fetchState(sessionId, force)
    }
    const pending = (async () => {
      const url='/api/roleplay/state?sessionId='+encodeURIComponent(sessionId)
      let retriedTimeout=false
      for (let attempt = 0; attempt < 4; attempt += 1) {
        const {response:res,raw} = await fetchRoleplayText(url).catch(error=>{
          if(!(error instanceof RoleplayResponseTimeout)||retriedTimeout||(stateEpoch.get(sessionId)??0)!==epoch)throw error
          // Reader and the status panel share this read. Let the current
          // session try once immediately instead of waiting for their polls.
          retriedTimeout=true
          return fetchRoleplayText(url)
        })
        let data: StateReply | null = null
        let parseError = false
        try {
          data = raw ? JSON.parse(raw) : null
        } catch {
          parseError = true
        }
        if (res.status === 404 && attempt < 3 && await wakeSessionForState(sessionId)) {
          await wait(220 * (attempt + 1))
          continue
        }
        if (parseError) {
          // A proxy or an unmounted preset may return a plain-text error page.
          // Preserve the useful HTTP status instead of disguising the failure
          // as malformed successful JSON.
          if (!res.ok) {
            const detail = raw.trim().replace(/\s+/g, ' ').slice(0, 160)
            const error: Error & {status?: number} = new Error(`状态接口 HTTP ${res.status}${detail ? `：${detail}` : ''}`)
            error.status = res.status
            throw error
          }
          throw new Error(`状态接口返回了无效 JSON（HTTP ${res.status}）`)
        }
        if (!res.ok || !data?.ok) {
          const error: Error & {status?: number} = new Error(String(data?.error ?? `状态接口 HTTP ${res.status}`))
          error.status = res.status
          throw error
        }
        if ((stateEpoch.get(sessionId) ?? 0) === epoch) rememberState(sessionId, data)
        return data
      }
      throw new Error('状态接口在唤醒会话后仍不可用')
    })()
    stateInflight.set(sessionId, {epoch, pending})
    try {
      return await pending
    } finally {
      if (stateInflight.get(sessionId)?.pending === pending) stateInflight.delete(sessionId)
    }
  }

  return {fetchState,subscribeState,invalidateState,wakeSessionForState,peekState,stateVersion:(id: string)=>stateEpoch.get(id)??0}
}
