import type * as ReactAPI from 'react';
import {
  projectConversationList,
  projectConversationWorkspaces,
  projectConversationSearch,
  resolveConversationExecution,
} from './conversation-projection.js';
import type { ConversationCatalog, SessionList, WorkspaceSnapshot, SearchItem, SearchResult } from './conversation-projection.js';
interface Catalog extends ConversationCatalog {
  revision?: number;
  ok?: boolean;
  sideChatSessionIds?: readonly string[];
}
type SessionGroup = { key: string; label: string; sessionIds: readonly string[] };
const NO_SESSION_GROUPS: readonly SessionGroup[] = [];
const NO_SESSION_IDS: readonly string[] = [];
const sideChatGroup = (sessionIds: readonly string[]): readonly SessionGroup[] => sessionIds.length === 0
  ? NO_SESSION_GROUPS
  : [{ key: 'nexttavern:side-chat', label: '酒馆侧聊', sessionIds }];
interface CatalogState {
  status: string;
  value: Catalog | null;
  knownIds: readonly string[];
  sideChatSessionIds: readonly string[];
  error: string | null;
}
interface CatalogLoad {
  request: Promise<Catalog>;
  ids: readonly string[];
  followup?: Promise<Catalog>;
  forkedIds?: Set<string>;
}
export type SessionSelector = <T>(selector: (value: SessionList) => T) => T;
type WorkspaceSelector = <T>(selector: (value: WorkspaceSnapshot) => T) => T;
interface BrowserProps {
  useSessions: SessionSelector;
  useWorkspaces: WorkspaceSelector;
  open(id: string): unknown;
  forkSession(id: string): unknown;
  searchSessions(query: string, signal: AbortSignal): Promise<SearchResult>;
}
interface WorkspaceProps {
  browserProps: BrowserProps;
  renderDefault(props: BrowserProps & {
    presentationGroups: readonly SessionGroup[];
    searchMembershipPending: boolean;
    refreshSessionList(): Promise<void>;
    projectSearchItems(items: readonly SearchItem[]): readonly SearchItem[];
  }): ReactAPI.ReactNode;
}
// One catalog/cache per plugin application. Keep requests, projection and
// subscription cleanup together; the entry owns native slot registration.
export function createConversationPresentation(
  { React, sessionsService, toast, errorMessage }: {
    React: typeof ReactAPI;
    sessionsService: {
      refresh(): unknown | PromiseLike<unknown>;
      list?: {
        getSnapshot?(): SessionList;
      };
    };
    toast(message: string): unknown;
    errorMessage(error: unknown): string;
  }) {
  let conversationCatalog: CatalogState & { known: ReadonlySet<string> } = {
    status: 'loading', value: null, knownIds: NO_SESSION_IDS, sideChatSessionIds: [], known: new Set(), error: null
  };
  const sideChatIds = new Set<string>();
  const conversationListeners = new Set<() => void>();
  let conversationLoad: CatalogLoad | null = null;
  let pendingForks: Set<string> | undefined;
  // Both the displayed list and a search completing between renders use
  // the membership index of the exact catalog snapshot they observed.
  const publishCatalog = (next: CatalogState) => {
    const sameMembers = next.knownIds === conversationCatalog.knownIds &&
      next.sideChatSessionIds === conversationCatalog.sideChatSessionIds;
    const known = sameMembers ? conversationCatalog.known : new Set([...next.knownIds, ...next.sideChatSessionIds]);
    conversationCatalog = { ...next, known };
    for (const listener of conversationListeners)
      listener();
  };
  const recordSideChatSession = (id: string) => {
    if (sideChatIds.has(id)) return;
    sideChatIds.add(id);
    publishCatalog({ ...conversationCatalog, sideChatSessionIds: [...sideChatIds] });
  };
  const includeForks = (ids: readonly string[], forks: ReadonlySet<string> | undefined) => {
    if (!forks) return ids;
    const missing = [...forks].filter(id => !ids.includes(id));
    return missing.length ? [...ids, ...missing] : ids;
  };
  const recordOrdinaryFork = (childId: string) => {
    // Preserve ACKs in a catalog read that began before Native published the child.
    if (conversationLoad) (conversationLoad.forkedIds ??= new Set()).add(childId);
    if (pendingForks) {
      pendingForks.add(childId);
      return;
    }
    const batch = pendingForks = new Set([childId]);
    queueMicrotask(() => {
      pendingForks = undefined;
      const knownIds = includeForks(conversationCatalog.knownIds, batch);
      if (knownIds === conversationCatalog.knownIds) return;
      publishCatalog({ ...conversationCatalog, knownIds });
    });
  };
  const acceptConversations = (value: Catalog, knownIds = conversationCatalog.knownIds) => {
    if (value?.schemaVersion !== 1 || !value.worldlines || !value.conversations)
      return;
    const previousSize = sideChatIds.size;
    for (const id of value.sideChatSessionIds ?? []) sideChatIds.add(id);
    const newSideChats = sideChatIds.size !== previousSize;
    const sideChatSessionIds = newSideChats ? [...sideChatIds] : conversationCatalog.sideChatSessionIds;
    if (conversationCatalog.value && value.revision !== undefined && conversationCatalog.value.revision !== undefined
      && value.revision < conversationCatalog.value.revision) {
      // Binding membership is committed independently of the worldline catalog revision.
      if (newSideChats) publishCatalog({ ...conversationCatalog, sideChatSessionIds });
      return;
    }
    const previousIds = conversationCatalog.knownIds;
    const sameIds = knownIds === previousIds ||
      (knownIds.length === previousIds.length && knownIds.every((id, index) => id === previousIds[index]));
    if (!newSideChats && conversationCatalog.status === 'ready' && conversationCatalog.value?.revision === value.revision
      && sameIds)
      return;
    publishCatalog({
      status: 'ready', value, knownIds: sameIds ? previousIds : knownIds, sideChatSessionIds, error: null
    });
  };
  const loadConversations = async (hits?: readonly SearchItem[]): Promise<Catalog> => {
    const list = sessionsService.list?.getSnapshot?.();
    // Streamed rows before the first pull cannot establish the saved order.
    const knownIds = list?.phase === 'pending' ? NO_SESSION_IDS : list?.ids ?? NO_SESSION_IDS;
    if (conversationLoad) {
      const active = conversationLoad;
      if (active.followup) return active.followup;
      if (active.ids === knownIds && !hits) return active.request;
      // A catalog can only group sessions observed before that read. If a
      // later list or search discovers more, batch them behind the old read.
      const seen = new Set(active.ids);
      const missing = (id: string) => !seen.has(id) && !active.forkedIds?.has(id);
      if (!knownIds.some(missing) && !hits?.some(hit => missing(hit.sessionId))) return active.request;
      const readLatest = () => loadConversations();
      active.followup = active.request.then(readLatest, readLatest);
      return active.followup;
    }
    const fetchCatalog = async () => {
      const response = await fetch('/api/roleplay/conversations'), data = await response.json();
      if (!response.ok || !data?.ok || !data.worldlines || !data.conversations)
        throw new Error('酒馆会话目录暂时不可用');
      acceptConversations(data, includeForks(knownIds, load.forkedIds));
      return conversationCatalog.value ?? data;
    };
    const request = fetchCatalog().catch(
      error => {
        publishCatalog({
          ...conversationCatalog, status: 'error', error: String(errorMessage(error))
        });
        throw error;
      })
      .finally(
        () => {
          conversationLoad = null;
        });
    const load: CatalogLoad = { request, ids: knownIds };
    conversationLoad = load;
    return request;
  };
  function TavernWorkspacePresentation({ browserProps, renderDefault }: WorkspaceProps) {
    const native = browserProps.useSessions(s => s);
    const catalog = React.useSyncExternalStore(
      React.useCallback(
        listener => {
          conversationListeners.add(listener);
          return () => conversationListeners.delete(listener);
        },
        []),
      React.useCallback(() => conversationCatalog, []));
    const presentationGroups = React.useMemo(() => sideChatGroup(catalog.sideChatSessionIds), [catalog.sideChatSessionIds]);
    // The initial pending list has no baseline. Reading the catalog for that
    // empty snapshot would hide existing sessions for the full throttle window.
    const pending = native.phase === 'pending';
    const pullFailed = native.pullState === 'error';
    const idsKey = React.useMemo(() => pending ? undefined : [...(native.ids ?? [])].sort().join('\0'), [pending, native.ids]);
    const catalogReadAt = React.useRef(0);
    const catalogTrailing = React.useRef<ReturnType<typeof setTimeout> | null>(null);
    React.useEffect(
      () => {
        const read = () => void loadConversations().catch(() => {});
        if (idsKey === undefined) return;
        // The native session list settles in a stream of updates and each one used
        // to issue a full catalog read; at one round trip per read that kept a
        // connection busy for the whole session. Only this trigger is coalesced -
        // the timer, focus and visibility paths below still read immediately, and
        // a scheduled trailing read makes sure the last update is not lost.
        const CATALOG_READ_MIN_INTERVAL_MS = 10000;
        const readNow = () => {
          catalogReadAt.current = Date.now();
          read();
        };
        const wait = CATALOG_READ_MIN_INTERVAL_MS - (Date.now() - catalogReadAt.current);
        if (wait <= 0)
          readNow();
        else if (catalogTrailing.current === null)
          catalogTrailing.current = setTimeout(() => {
            catalogTrailing.current = null;
            readNow();
          }, wait);
        const refresh = () => {
          if (typeof document === 'undefined' || !document.hidden)
            readNow();
        };
        if (typeof document !== 'undefined')
          document.addEventListener('visibilitychange', refresh);
        if (typeof window !== 'undefined')
          window.addEventListener('focus', refresh);
        const timer = setInterval(refresh, 30000);
        return () => {
          clearInterval(timer);
          if (catalogTrailing.current !== null) {
            clearTimeout(catalogTrailing.current);
            catalogTrailing.current = null;
          }
          if (typeof document !== 'undefined')
            document.removeEventListener('visibilitychange', refresh);
          if (typeof window !== 'undefined')
            window.removeEventListener('focus', refresh);
        };
      },
      [idsKey]);
    const reconciledRef = React.useRef(new Set());
    React.useEffect(
      () => {
        if (!native.current || !catalog.value)
          return;
        const member = catalog.value.worldlines?.[native.current];
        const root = member?.conversationId ?? native.current;
        const active = resolveConversationExecution(root, catalog.value);
        const key = `${catalog.value.revision}:${root}:${native.current}:${active}`;
        if (active === native.current || reconciledRef.current.has(key))
          return;
        reconciledRef.current.add(key);
        browserProps.open(active);
      },
      [native.current, catalog.value?.revision]);
    const { known } = catalog;
    const listProjections = React.useMemo(
      () => new WeakMap<SessionList, { list: SessionList; unconfirmed: boolean }>(), [catalog.value, known]);
    const workspaceProjections = React.useMemo(() => new WeakMap<WorkspaceSnapshot, WorkspaceSnapshot>(), [catalog.value]);
    const completeGrouping = React.useCallback(async (list: SessionList | undefined, hits?: readonly SearchItem[]) => {
      const latest = conversationCatalog;
      // With content indexing off, a new title can be the only match.
      // A successful list retry can also supply a previously missing root.
      const ungrouped = list?.phase === 'ready' && list.ids?.some(id => !latest.known.has(id));
      if (!ungrouped && !hits?.some(hit =>
        !latest.known.has(hit.sessionId) && !latest.value?.worldlines?.[hit.sessionId])) return;
      if (ungrouped && catalogTrailing.current !== null) {
        clearTimeout(catalogTrailing.current);
        catalogTrailing.current = null;
        catalogReadAt.current = Date.now();
      }
      await loadConversations(hits).catch(() => {});
    }, []);
    // The native workspace owns the query and its unmodified result page.
    // A grouping retry must not cancel the query or discard a successful page.
    const searchSessions = React.useCallback(async (query: string, signal: AbortSignal) => {
      const result = await browserProps.searchSessions(query, signal);
      if (!signal.aborted) {
        const list = catalogTrailing.current !== null ? sessionsService.list?.getSnapshot?.() : undefined;
        await completeGrouping(list, result.items);
      }
      return result;
    }, [browserProps.searchSessions, completeGrouping]);
    const projectSearchItems = React.useCallback((items: readonly SearchItem[]) =>
      projectConversationSearch({ items }, catalog.value).items ?? [], [catalog.value]);
    // A failed native pull must leave the workspace controls accessible.
    // Wait for its real list before asking for a grouping snapshot. Until then
    // there are no confirmed ids to show, even if Native has streamed updates.
    const problem = pullFailed ? '会话列表加载失败' : catalog.error;
    const refreshSessionList = React.useCallback(async () => {
      try {
        await sessionsService.refresh();
        // Initial pulls trigger the first catalog read when Native becomes
        // ready. A cached list would otherwise wait for the trailing timer.
        if (!pending) await completeGrouping(sessionsService.list?.getSnapshot?.());
      }
      catch (error) { toast(errorMessage(error)); }
    }, [pending, completeGrouping]);
    const retry = pullFailed ? refreshSessionList : () => loadConversations().catch(() => {});
    const cached = <T extends object, P extends object>(cache: WeakMap<T, P>, value: T, project: (value: T) => P) => {
      let result = cache.get(value);
      if (!result) {
        result = project(value);
        cache.set(value, result);
      }
      return result;
    };
    const projectList = (snapshot: SessionList) => {
      // Native persists the order of ready rows. An ungrouped list has no
      // confirmed order yet, even if the session pull already succeeded.
      if (!catalog.value) return {
        list: { ...snapshot, phase: 'pending', ids: NO_SESSION_IDS, byId: {} }, unconfirmed: true
      };
      // A search may have read the catalog before any native rows arrived.
      // Once a baseline is visible, a new ungrouped id only hides that id.
      const nativeIds = snapshot.ids ?? NO_SESSION_IDS;
      const ids = nativeIds.filter(id => known.has(id));
      const projected = projectConversationList({ ...snapshot, ids }, catalog.value);
      // A confirmed list remains usable. Search needs the hidden titles too
      // before it can say that there are no matches.
      const unconfirmed = ids.length < nativeIds.length;
      const incomplete = unconfirmed && (!catalog.knownIds.length || !projected.ids?.length);
      return { list: incomplete ? { ...projected, phase: 'pending' } : projected, unconfirmed };
    };
    const presented = cached(listProjections, native, projectList);
    const waitingForList = presented.list.phase === 'pending';
    const notice = problem || waitingForList
      ? React.createElement('div', {
          role: problem ? 'alert' : 'status', className: 'dsh-rp-actions',
          style: {order: -1, flexShrink: 0, padding: 12, flexWrap: 'wrap'}
        }, problem ?? '正在读取酒馆会话…',
        problem && React.createElement('button', {type: 'button', className: 'dsh-rp-btn', onClick: retry}, '重试'))
      : null;
    const usePresentedSessions: SessionSelector = selector => browserProps.useSessions(
      value => selector(cached(listProjections, value, projectList).list));
    const usePresentedWorkspaces: WorkspaceSelector = selector => browserProps.useWorkspaces(
      value => selector(cached(workspaceProjections, value, snapshot => projectConversationWorkspaces(snapshot, catalog.value))));
    const executionId = (id: string) => resolveConversationExecution(id, catalog.value);
    const workspace = renderDefault(
      {
        useSessions: usePresentedSessions,
        useWorkspaces: usePresentedWorkspaces,
        presentationGroups,
        open: id => {
          void loadConversations().then(latest => browserProps.open(resolveConversationExecution(id, latest))).catch(error => toast(errorMessage(error)));
        },
        forkSession: id => browserProps.forkSession(executionId(id)),
        searchSessions, projectSearchItems, refreshSessionList,
        searchMembershipPending: presented.unconfirmed || pullFailed,
      });
    // Keep the native workspace in the first slot while loading and on
    // errors. Remounting it discards the open search and the user's query.
    return notice ? React.createElement(React.Fragment, null, workspace, notice) : workspace;
  }
  return {
    acceptConversations, loadConversations, recordOrdinaryFork, recordSideChatSession, TavernWorkspacePresentation
  };
}
