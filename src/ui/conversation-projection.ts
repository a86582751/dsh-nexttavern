export interface ConversationCatalog {
  readonly schemaVersion: number
  readonly worldlines?: Readonly<Record<string, { readonly conversationId: string; readonly status?: string }>>
  readonly conversations?: Readonly<Record<string, { readonly activeSessionId?: string }>>
}
export interface SessionSummary {
  readonly updatedAt?: number | string | null
  readonly running?: boolean
  readonly parentId?: string | null
  readonly origin?: string
  readonly retainedBy?: { readonly mainView?: number }
  readonly [field: string]: unknown
}
export interface SessionList {
  readonly ids?: readonly string[]
  readonly byId?: Readonly<Record<string, SessionSummary | undefined>>
  readonly current?: string | null
  readonly [field: string]: unknown
}
export interface WorkspaceItem {
  readonly sessionIds?: readonly string[]
  readonly [field: string]: unknown
}
export interface WorkspaceSnapshot {
  readonly items?: readonly WorkspaceItem[]
  readonly archivedSessionIds?: readonly string[]
  readonly [field: string]: unknown
}
export interface SearchItem {
  readonly sessionId: string
  readonly [field: string]: unknown
}
export interface SearchResult {
  readonly items?: readonly SearchItem[]
  readonly [field: string]: unknown
}
type CatalogInput = ConversationCatalog | null | undefined
const catalogRoot = <T extends string | null | undefined>(id: T, catalog: CatalogInput): T | string => {
  const record = catalog?.schemaVersion === 1 && typeof id === 'string' ? catalog.worldlines?.[id] : undefined
  return record && typeof record.conversationId === 'string' ? record.conversationId : id
}
const validCatalog = (catalog: CatalogInput): catalog is Required<ConversationCatalog> =>
  !!(catalog?.schemaVersion === 1 && catalog.worldlines && catalog.conversations)

/** Project native Session summaries into one row per known worldline root. */
export function projectConversationList(
  nativeState: SessionList | null | undefined,
  catalog: CatalogInput,
  activeSessionId = nativeState?.current,
) {
  // Native context timelines can be megabytes. Share read-only nested values.
  const result = { ...nativeState }
  if (!validCatalog(catalog) || !Array.isArray(nativeState?.ids) || !nativeState?.byId || typeof nativeState.byId !== 'object') return result
  const ids = nativeState.ids
  const present = new Set(ids)
  const branches = new Map<string, SessionSummary[]>()
  const missing = new Set<string>()
  const projectedIds: string[] = []
  for (const id of ids) {
    const root = catalogRoot(id, catalog)
    const summary = nativeState.byId[id]
    if (root === id) {
      if (summary) projectedIds.push(id)
      continue
    }
    if (!present.has(root)) { missing.add(root); continue }
    if (!summary) continue
    const members = branches.get(root)
    if (members) members.push(summary)
    else branches.set(root, [summary])
  }
  const projectedById: Record<string, SessionSummary> = {}
  for (const id of projectedIds) {
    const summary = nativeState.byId[id]!
    let updatedAt = Number(summary.updatedAt) || 0
    let running = summary.running === true
    let mainViews = summary.retainedBy?.mainView ?? 0
    for (const item of branches.get(id) ?? []) {
      const time = Number(item.updatedAt)
      if (Number.isFinite(time)) updatedAt = Math.max(updatedAt, time)
      if (item.running === true) running = true
      mainViews += item.retainedBy?.mainView ?? 0
    }
    const parentId = catalogRoot(summary.parentId, catalog)
    // Native retains the opened worldline. The single visible row represents
    // all its members, but only for display, never for acquiring a reference.
    const retainedBy = mainViews === (summary.retainedBy?.mainView ?? 0)
      ? summary.retainedBy : { ...summary.retainedBy, mainView: mainViews }
    projectedById[id] = summary.updatedAt === updatedAt && summary.running === running
      && summary.parentId === parentId && retainedBy === summary.retainedBy
      ? summary : {
        ...summary, updatedAt, running,
        ...(parentId !== summary.parentId ? { parentId } : {}),
        ...(retainedBy !== summary.retainedBy ? { retainedBy } : {}),
      }
  }
  const current = catalogRoot(activeSessionId, catalog)
  // The native sidebar uses retained descendants to highlight their visible ancestor.
  // A retained subagent can exist only in byId, so keep its selected ancestry available to that lookup.
  const knownCurrent = current ? projectedById[current] : undefined
  let extra = knownCurrent === undefined ? current
    : knownCurrent.origin === 'subagent' || knownCurrent.origin === 'side' ? knownCurrent.parentId : undefined
  while (extra && !Object.hasOwn(projectedById, extra)) {
    const summary = nativeState.byId[extra]
    if (summary === undefined || (summary.origin !== 'subagent' && summary.origin !== 'side')) break
    const parentId = catalogRoot(summary.parentId, catalog)
    projectedById[extra] = parentId === summary.parentId ? summary : { ...summary, parentId }
    extra = parentId
  }
  return { ...result, ids: projectedIds, byId: projectedById, current, missingConversationIds: [...missing] }
}

/** Project workspace membership without mutating the native snapshot. */
export function projectConversationWorkspaces(nativeSnapshot: WorkspaceSnapshot | null | undefined, catalog: CatalogInput) {
  // A workspace carries every session id in it, so cloning the whole snapshot on
  // each native update is the same cost projectConversationList already dropped:
  // share the read-only nested values and rebuild only the membership arrays that
  // actually differ.
  const result = { ...(nativeSnapshot ?? {}) }
  if (!validCatalog(catalog) || !Array.isArray(nativeSnapshot?.items)) return result
  const assignedRoots = new Set<string>()
  const items = nativeSnapshot.items.map(item => {
    const source = Array.isArray(item?.sessionIds) ? item.sessionIds : []
    const sessionIds: string[] = []
    for (const id of source) {
      if (catalogRoot(id, catalog) !== id || assignedRoots.has(id)) continue
      sessionIds.push(id); assignedRoots.add(id)
    }
    const unchanged = sessionIds.length === source.length && sessionIds.every((value, index) => value === source[index])
    return unchanged ? item : { ...item, sessionIds }
  })
  const sourceArchived = nativeSnapshot.archivedSessionIds ?? []
  const archived: string[] = []
  for (const id of sourceArchived) if (catalogRoot(id, catalog) === id) archived.push(id)
  const archivedUnchanged = archived.length === sourceArchived.length && archived.every((value, index) => value === sourceArchived[index])
  return { ...result, items, ...(archivedUnchanged ? {} : { archivedSessionIds: archived }) }
}

// Native search opens a Session. Only its selected worldline may supply the snippet.
export function projectConversationSearch(result: SearchResult | null | undefined, catalog: CatalogInput) {
  if (!validCatalog(catalog)) return result ?? {}
  const seen = new Set<string>(), items: SearchItem[] = []
  for (const item of result?.items ?? []) {
    const root = catalogRoot(item.sessionId, catalog), active = resolveConversationExecution(root, catalog)
    if (active !== item.sessionId || seen.has(root)) continue
    seen.add(root)
    items.push(root === item.sessionId ? item : { ...item, sessionId: root, executionSessionId: item.sessionId })
  }
  return { ...result, items }
}

const usableExecution = (root: string, candidate: string | undefined, catalog: ConversationCatalog) => {
  if (candidate === root) return root
  const record = candidate === undefined ? undefined : catalog.worldlines?.[candidate]
  return record?.conversationId === root && record.status === 'ready' ? candidate : null
}
export function resolveConversationExecution<T extends string | null | undefined>(root: T, catalog: CatalogInput): T | string {
  if (!validCatalog(catalog) || typeof root !== 'string') return root
  return usableExecution(root, catalog.conversations[root]?.activeSessionId, catalog) ?? root
}
