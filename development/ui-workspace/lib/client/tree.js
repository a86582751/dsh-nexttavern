// Generated from runtime/alpha3/compat/ui-workspace/src/client/tree.ts; edit the TypeScript source.
import { foldText, TextSearchIndex } from '@deepseek-ai/dsh-util-text-search';
import { assertNever } from '@deepseek-ai/dsh-util-values';
import { listedWorkingDirectory, workspaceTitleOf } from '@deepseek-ai/dsh-util-workspace-path';
/** Group key for Sessions outside every Workspace. */
export const UNGROUPED_KEY = '';
/**
 * Resolve the Workspace browser group that owns one Session.
 * @param workspaces - authoritative Workspace membership.
 * @param sessionId - Session whose browser group is required.
 * @returns owning Workspace id, or {@link UNGROUPED_KEY} when no Workspace accounts for it.
 */
export function owningGroupKey(workspaces, sessionId, presentationGroups) {
    const group = presentationGroups?.find(candidate => candidate.sessionIds.includes(sessionId));
    if (group !== undefined)
        return group.key;
    return workspaces.find(workspace => workspace.sessionIds.includes(sessionId))
        ?.workspaceId ?? UNGROUPED_KEY;
}
/**
 * Resolve the browser row that represents the main view's Session.
 * @param list - sessions list snapshot; `mainView` retention marks the viewed Session.
 * @returns the viewed Session, or, for a subagent or side Session, the first ancestor of neither origin reached
 *   through `list`; a missing parent or a lineage cycle stops at the last such Session reached.
 */
export function currentRowSessionId(list) {
    let session = Object.values(list.byId).find(row => (row.retainedBy.mainView ?? 0) > 0);
    const seen = new Set();
    while ((session?.origin === 'subagent' || session?.origin === 'side') && session.parentId !== undefined && !seen.has(session.id)) {
        seen.add(session.id);
        const parent = list.byId[session.parentId];
        if (parent === undefined)
            break;
        session = parent;
    }
    return session?.id;
}
/**
 * Directory display label: basename of the path (both separators accepted).
 * Ungrouped-bucket fallback for surfaces without a workspace title.
 * @param cwd - directory path, or undefined for the ungrouped bucket.
 * @returns basename, the raw cwd when it has no basename, or an empty ungrouped marker.
 */
export function workspaceLabel(cwd) {
    if (cwd === undefined || cwd === '')
        return '';
    const base = workspaceTitleOf(cwd);
    return base !== '' ? base : cwd;
}
/**
 * Project known account members by current Session recency.
 * @param sessionIds - authoritative account membership.
 * @param summaries - current Session summaries; members without a summary are omitted until it arrives.
 * @returns known members newest first, with Session identity as the deterministic tie-break.
 */
export function orderByRecency(sessionIds, summaries) {
    return sessionIds.flatMap((id) => {
        const summary = summaries[id];
        if (summary === undefined)
            return [];
        return [{ id, rank: summary.updatedAt }];
    })
        .sort((a, b) => {
        if (a.rank !== b.rank)
            return b.rank - a.rank;
        return a.id < b.id ? -1 : 1;
    })
        .map(member => member.id);
}
/**
 * Reconcile a browser-local manual order with current account membership.
 * Saved entries retain their relative order; new ordinary members follow them by recency.
 * @param memberIds - authoritative account membership.
 * @param savedOrder - previously saved browser-local order.
 * @param summaries - current Session metadata; unknown new members wait for their summaries.
 * @param rowState - global pin and archive membership; only account members can supplement the order.
 * @returns saved relative positions plus missing members ordered by pin, recency, and archive status.
 */
export function reconcileManualOrder(memberIds, savedOrder, summaries, rowState) {
    const members = new Map(memberIds.map(id => [id, id]));
    const included = new Set();
    const ordered = [];
    for (const key of savedOrder ?? []) {
        const id = members.get(key);
        if (id === undefined || included.has(key))
            continue;
        ordered.push(id);
        included.add(key);
    }
    const archived = new Set(rowState?.archivedSessionIds);
    const pins = [];
    for (const sessionId of rowState?.pinnedSessionIds ?? []) {
        const id = members.get(sessionId);
        if (id === undefined || included.has(id) || archived.has(id) || summaries[id] === undefined)
            continue;
        pins.push(id);
        included.add(id);
    }
    const ordinary = [];
    const archives = [];
    for (const id of orderByRecency([...members.values()].filter(id => !included.has(id)), summaries)) {
        if (archived.has(id))
            archives.push(id);
        else
            ordinary.push(id);
    }
    return [...pins, ...ordered, ...ordinary, ...archives];
}
/**
 * Keep the selected provisional New Session ahead of either base order.
 * @param order - recency or reconciled manual order.
 * @param currentBlank - selected blank Session in this account, when present.
 * @returns a copy with the selected blank first and no duplicate slot.
 */
export function pinCurrentBlank(order, currentBlank) {
    if (currentBlank === undefined)
        return [...order];
    return [currentBlank, ...order.filter(id => id !== currentBlank)];
}
/**
 * Ordinary sessions are visible; among blank sessions, only the current one
 * is visible. Subagent children use their parent header catalog, and side
 * conversations open from their source Session's right Sidebar; archived
 * sessions follow the archived filter, while their accounting slots remain
 * either way so unarchiving restores position.
 */
function sessionVisible(session, current, archived, archivedFilter) {
    if (session.origin === 'subagent' || session.origin === 'side')
        return false;
    if (session.blank && session.id !== current)
        return false;
    return archiveVisible(session.id, archived, archivedFilter);
}
function archiveVisible(id, archived, filter) {
    switch (filter) {
        case 'default':
            return !archived.has(id);
        case 'show':
            return true;
        case 'only':
            return archived.has(id);
        /* v8 ignore next 2 -- closed-union backstop; only reached if the filter is forged */
        default:
            return assertNever(filter);
    }
}
/**
 * Keep the visible New Session placeholder first, then partition pinned and
 * ordinary rows without changing either partition's caller order.
 */
function sectionMembers(members, pinned, archived) {
    const placeholders = [];
    const leading = [];
    const rest = [];
    for (const member of members) {
        if (member.blank)
            placeholders.push(member);
        else if (!archived.has(member.id) && pinned.has(member.id))
            leading.push(member);
        else
            rest.push(member);
    }
    return [...placeholders, ...leading, ...rest];
}
/**
 * A blank session is the selected Workspace's provisional New Session row;
 * its canonical title never enters search (blank rows are query-excluded)
 * and the renderer localizes its display label. Unnamed history also yields an
 * empty title for localization and does not match a directory-name title search.
 */
function sessionTitle(session) {
    return session.blank ? '' : (session.title?.trim() ?? '');
}
/** Build one group without projecting session lineage into presentation. */
function buildGroup(key, workspaceId, cwd, createdAt, label, members) {
    return { key, workspaceId, cwd, createdAt, label, sessions: [...members] };
}
/** Apply a stored Ungrouped order and append newly loose Sessions by recency. */
function orderedUngrouped(members, stored, summaries) {
    const byId = new Map(members.map(session => [session.id, session]));
    const ids = stored === undefined
        ? orderByRecency(members.map(session => session.id), summaries)
        : reconcileManualOrder(members.map(session => session.id), stored, summaries);
    return ids.flatMap((id) => {
        const session = byId.get(id);
        /* v8 ignore next -- ids are projected exclusively from the members used to build byId. */
        return session === undefined ? [] : [session];
    });
}
/**
 * Group Sessions by Workspace: one group per caller-ordered entity, with
 * members resolved from caller-ordered sessionIds. Sessions outside every
 * Workspace trail in the browser-local Ungrouped order, which falls back to
 * recency before that order is initialized.
 */
function groupByWorkspace(list, workspaces, archived, archivedFilter, ungroupedOrder, presentationGroups = []) {
    const current = currentRowSessionId(list);
    const groups = [];
    const accounted = new Set();
    const presentationIds = new Set(presentationGroups.flatMap(group => group.sessionIds));
    for (const workspace of workspaces) {
        const members = [];
        for (const id of workspace.sessionIds) {
            if (presentationIds.has(id))
                continue;
            const summary = list.byId[id];
            if (summary === undefined)
                continue; // account may lead the list pull; the row appears when the summary lands
            accounted.add(id);
            if (!sessionVisible(summary, current, archived, archivedFilter))
                continue;
            members.push(summary);
        }
        // The archived-only view lists archives, not the Workspace inventory, so
        // a Workspace without archived Sessions contributes no group.
        if (archivedFilter === 'only' && members.length === 0)
            continue;
        groups.push(buildGroup(workspace.workspaceId, workspace.workspaceId, workspace.path, Date.parse(workspace.createdAt), workspace.title, members));
    }
    for (const group of presentationGroups) {
        const members = [];
        for (const id of group.sessionIds) {
            const summary = list.byId[id];
            if (summary === undefined || accounted.has(id))
                continue;
            accounted.add(id);
            if (sessionVisible(summary, current, archived, archivedFilter))
                members.push(summary);
        }
        if (members.length > 0)
            groups.push(buildGroup(group.key, undefined, undefined, undefined, group.label, members));
    }
    const stray = list.ids
        .map(id => list.byId[id])
        .filter((s) => s !== undefined && !accounted.has(s.id) && sessionVisible(s, current, archived, archivedFilter));
    if (stray.length > 0) {
        groups.push(buildGroup(UNGROUPED_KEY, undefined, undefined, undefined, '', orderedUngrouped(stray, ungroupedOrder, list.byId)));
    }
    return groups;
}
/** Keep navigation presentation independent from domain-owned interaction objects. */
function visiblePendingKind(kind) {
    switch (kind) {
        case 'approval':
        case 'plan-review':
        case 'question':
            return kind;
        default:
            return undefined;
    }
}
function runningChildCount(list, parentId, statuses) {
    return list.projectionsBySession[parentId]?.values.subagentCatalog?.reduce((count, child) => count + ((statuses.get(child.id)?.running ?? list.byId[child.id]?.running) === true ? 1 : 0), 0) ?? 0;
}
function sessionNode(s, list, statuses, pinned, archived) {
    const status = statuses.get(s.id);
    const pendingInteraction = visiblePendingKind(status?.pendingInteraction?.kind);
    // Rows show the checkout the Session works in; grouping stays with the header's original project.
    const root = listedWorkingDirectory(list, s.id);
    return {
        id: s.id,
        title: sessionTitle(s),
        blank: s.blank,
        running: status?.running ?? s.running,
        runningSubagentCount: runningChildCount(list, s.id, statuses),
        completed: status?.completionUnread === true,
        failed: status?.completionFailed === true,
        pinned: !archived.has(s.id) && pinned.has(s.id),
        archived: archived.has(s.id),
        updatedAt: s.updatedAt,
        ...(root === undefined || root === '' ? {} : { cwd: root }),
        ...(pendingInteraction === undefined ? {} : { pendingInteraction }),
    };
}
/**
 * Derive the workspace browser groups with every session as a top-level row.
 *
 * Every group shows, except that the archived-only filter drops groups
 * without visible members; sessions populate under expanded groups with
 * pinned rows leading in the selected local order. Blank sessions are
 * excluded except for the selected provisional New Session row; archived
 * sessions keep their slots and appear per the archived filter. Content
 * search lives outside this derivation (see {@link deriveSearchResults}).
 * @param list - sessions list snapshot (`mainView` retention feeds containsCurrent).
 * @param workspaces - real Workspaces in Host group order with caller-projected Session order.
 * @param rowState - registry-global pin and archive sets plus the archived filter.
 * @param statuses - unified UI status by Session.
 * @param view - local expansion arrays.
 * @returns group sections in render order.
 */
export function deriveGroups(list, workspaces, rowState, statuses, view) {
    const archived = new Set(rowState.archivedSessionIds);
    const pinned = new Set(rowState.pinnedSessionIds);
    const expandedGroups = new Set(view.expandedGroups);
    const current = currentRowSessionId(list);
    const currentGroup = current === undefined
        ? undefined
        : owningGroupKey(workspaces, current, view.presentationGroups);
    const groups = [];
    const buckets = groupByWorkspace(list, workspaces, archived, rowState.archivedFilter, view.ungroupedOrder, view.presentationGroups);
    for (const g of buckets) {
        const expanded = expandedGroups.has(g.key);
        groups.push({
            key: g.key,
            workspaceId: g.workspaceId,
            cwd: g.cwd,
            createdAt: g.createdAt,
            label: g.label,
            sessionCount: g.sessions.length,
            expanded,
            containsCurrent: g.key === currentGroup,
            sessions: expanded
                ? sectionMembers(g.sessions, pinned, archived)
                    .map(session => sessionNode(session, list, statuses, pinned, archived))
                : [],
        });
    }
    return groups;
}
/**
 * Select complete flat-list membership, independently of archive visibility.
 * @param list - sessions list snapshot.
 * @returns known ordinary Session ids, including archives and only the current blank.
 */
export function sessionMemberIds(list) {
    return visibleSessionIds(list, [], 'show');
}
/**
 * Select visible flat-list members without deriving row presentation or ordering.
 * @param list - sessions list snapshot.
 * @param archivedSessionIds - registry-global archive set.
 * @param archivedFilter - archived-row visibility choice.
 * @returns known visible Session ids in list order, including ordinary forks and only the current blank.
 */
export function visibleSessionIds(list, archivedSessionIds, archivedFilter) {
    const archived = new Set(archivedSessionIds);
    const current = currentRowSessionId(list);
    return list.ids.filter((id) => {
        const s = list.byId[id];
        return s !== undefined && sessionVisible(s, current, archived, archivedFilter);
    });
}
/**
 * Derive flat rows from the browser's complete ordered Session ids, with
 * pinned rows fronted ahead of the supplied order.
 * @param list - sessions list snapshot used to select the ids.
 * @param sessionIds - complete account members in the selected order, including hidden archives.
 * @param rowState - registry-global pin and archive sets plus the archived filter.
 * @param statuses - unified UI status by Session.
 * @returns flat rows in sectioned order with current status indicators.
 */
export function deriveFlat(list, sessionIds, rowState, statuses) {
    const archived = new Set(rowState.archivedSessionIds);
    const pinned = new Set(rowState.pinnedSessionIds);
    const current = currentRowSessionId(list);
    const members = sessionIds.flatMap((id) => {
        const session = list.byId[id];
        return session !== undefined && sessionVisible(session, current, archived, rowState.archivedFilter)
            ? [session]
            : [];
    });
    return sectionMembers(members, pinned, archived)
        .map(session => sessionNode(session, list, statuses, pinned, archived));
}
/** Display label of each Session's Workspace: its first Workspace's title, else its cwd label. */
function workspaceLabels(workspaces, groups) {
    const workspaceBySession = new Map();
    for (const group of groups) {
        for (const sessionId of group.sessionIds) {
            if (!workspaceBySession.has(sessionId))
                workspaceBySession.set(sessionId, group.label);
        }
    }
    for (const workspace of workspaces) {
        for (const sessionId of workspace.sessionIds) {
            if (!workspaceBySession.has(sessionId))
                workspaceBySession.set(sessionId, workspace.title);
        }
    }
    return summary => workspaceBySession.get(summary.id) ?? workspaceLabel(summary.cwd);
}
/**
 * Search index over the Sessions sidebar search can show, newest first: title
 * and Workspace match fuzzily, the Session id as a substring. Blank placeholders
 * are left out because their canonical title displays localized.
 * @param list - session metadata authority.
 * @param workspaces - Workspace membership and display labels.
 * @param archivedSessionIds - registry-global archive set (members match per the archived filter).
 * @param archivedFilter - archived-row visibility choice; search follows it.
 * @param previous - the index of an earlier list; its prepared titles, labels, and ids are reused.
 * @returns the index and Workspace labels {@link deriveSearchResults} searches.
 */
export function sessionSearchIndex(list, workspaces, archivedSessionIds, archivedFilter, previous, presentationGroups = []) {
    const archived = new Set(archivedSessionIds);
    const current = currentRowSessionId(list);
    const labelOf = workspaceLabels(workspaces, presentationGroups);
    const visible = list.ids.filter((id) => {
        const summary = list.byId[id];
        return summary !== undefined && !summary.blank && sessionVisible(summary, current, archived, archivedFilter);
    });
    const sessions = orderByRecency(visible, list.byId).map(id => list.byId[id]);
    const keys = (summary) => ({ fuzzy: [sessionTitle(summary), labelOf(summary)], substring: [summary.id] });
    const text = previous === undefined ? new TextSearchIndex(sessions, keys) : previous.text.update(sessions, keys);
    return { list, text, labelOf, visible: new Set(visible), archived, archivedFilter };
}
const WORD_CHAR = /[\p{L}\p{N}\p{M}_]/u;
const NO_SESSIONS = new Set();
/** Non-word characters allowed between two adjacent phrase terms, as in the Host's ranking. */
export const PHRASE_GAP = 3;
function wordAt(text, index) {
    return index >= 0 && index < text.length && WORD_CHAR.test(text[index]);
}
/** Whether one occurrence of `term` neither starts nor ends inside a longer word. */
function wholeWord(key, term) {
    for (let at = key.indexOf(term); at !== -1; at = key.indexOf(term, at + 1)) {
        const opens = !wordAt(term, 0) || !wordAt(key, at - 1);
        const closes = !wordAt(term, term.length - 1) || !wordAt(key, at + term.length);
        if (opens && closes)
            return true;
    }
    return false;
}
/** Whether the terms appear in query order, each separated from the last by at most {@link PHRASE_GAP} non-word characters. */
function phrase(key, terms) {
    const [first, ...rest] = terms;
    for (let at = key.indexOf(first); at !== -1; at = key.indexOf(first, at + 1)) {
        let end = at + first.length;
        const joined = rest.every((term) => {
            for (let gap = 0; gap <= PHRASE_GAP; gap += 1) {
                if (gap > 0 && wordAt(key, end + gap - 1))
                    return false;
                if (key.startsWith(term, end + gap)) {
                    end += gap + term.length;
                    return true;
                }
            }
            return false;
        });
        if (joined)
            return true;
    }
    return false;
}
/**
 * Rank metadata once per query and index, independent of stream frames and status changes.
 * @param index - current visible Sessions.
 * @param query - sidebar search text.
 * @returns local hits in the tiers surrounding the Host results.
 */
export function matchSessionMetadata(index, query) {
    const phrases = [];
    const words = [];
    const partial = [];
    const fuzzy = [];
    const trimmed = query.trim();
    if (!trimmed)
        return undefined;
    // Tiers compare the folded text the index matched, so case, width, and diacritics never demote a literal hit.
    // A term made only of combining marks folds to nothing and constrains nothing, as in the index.
    const terms = trimmed.split(/\s+/u).map(foldText).filter(term => term !== '');
    for (const summary of index.text.search(trimmed)) {
        const keys = [sessionTitle(summary), index.labelOf(summary), summary.id].map(foldText);
        if (terms.length === 0 || !terms.every(term => keys.some(key => key.includes(term))))
            fuzzy.push(summary);
        // One term alone is no phrase; it leads only as a whole word.
        else if (terms.length > 1 && keys.some(key => phrase(key, terms)))
            phrases.push(summary);
        else if (terms.every(term => keys.some(key => wholeWord(key, term))))
            words.push(summary);
        else
            partial.push(summary);
    }
    return { index, literal: [...phrases, ...words], partial, fuzzy };
}
/**
 * Merge literal metadata, Host hits, partial-word metadata and fuzzy-only rows, stopping at the first extra result.
 * A title that holds the query only inside longer words, such as `missingDescription` for `missing script`,
 * follows the Host hits, so a Session that contains the query as a phrase ranks above it.
 * @param local - cached local matches for this query and list snapshot.
 * @param statuses - current Session status indicators.
 * @param content - ranked hits delivered so far.
 * @param limit - number of rows to show.
 * @returns visible rows, missing summaries that can enter this page, and whether another page exists.
 */
export function deriveSearchResults(local, statuses, content, limit) {
    if (!local)
        return { items: [], hasMore: false, missingSessionIds: [] };
    const { list, labelOf, archived, archivedFilter, visible } = local.index;
    const ordered = new Map();
    for (const summary of local.literal) {
        ordered.set(summary.id, summary);
        if (ordered.size > limit)
            break;
    }
    const contentBySession = new Map();
    const missingSessionIds = new Set();
    let hasMore = content.hasMore;
    for (const item of content.items) {
        const { sessionId } = item;
        const summary = list.byId[sessionId];
        if (summary === undefined) {
            if (!archiveVisible(sessionId, archived, archivedFilter))
                continue;
            // Only confirmed higher-ranking rows take a place on this page.
            if (ordered.size < limit)
                missingSessionIds.add(sessionId);
            else
                hasMore = true;
            continue;
        }
        if (!visible.has(sessionId) || contentBySession.has(sessionId))
            continue;
        contentBySession.set(sessionId, item);
        if (ordered.size <= limit)
            ordered.set(sessionId, summary);
    }
    for (const summary of [...local.partial, ...local.fuzzy]) {
        if (ordered.size > limit)
            break;
        ordered.set(summary.id, summary);
    }
    return {
        items: [...ordered.values()].slice(0, limit).map((summary) => {
            const match = contentBySession.get(summary.id);
            // Search shows no pinned block, so the row's facts match an unpinned list row.
            const node = sessionNode(summary, list, statuses, NO_SESSIONS, archived);
            return {
                ...node,
                // A Session the list has not read a title for yet shows the title the search index holds.
                title: node.title || (match?.title?.trim() ?? ''),
                workspace: labelOf(summary),
                ...match === undefined ? {} : { field: match.field, snippet: match.snippet, highlights: match.highlights },
            };
        }),
        hasMore: hasMore || ordered.size > limit,
        missingSessionIds: [...missingSessionIds],
    };
}
/** Normalize separators for comparison without interpreting POSIX backslashes as separators. */
function folderPath(path) {
    const windows = /^[A-Za-z]:[/\\]/.test(path) || path.startsWith('\\\\');
    return (windows ? path.replaceAll('\\', '/') : path).replace(/\/+$/, '');
}
/**
 * Find the nearest registered ancestor, excluding the Workspace directory itself.
 * Paths use Host spelling; matching is case-sensitive, like Workspace identity.
 * @param path - Workspace directory.
 * @param parents - registered Workspace directory paths.
 * @returns the owning parent path, or undefined when no parent contains the Workspace.
 */
export function owningParentFolder(path, parents) {
    const child = folderPath(path);
    let owner;
    let length = -1;
    for (const parent of parents) {
        const root = folderPath(parent);
        if (root.length > length && child !== root && child.startsWith(`${root}/`)) {
            owner = parent;
            length = root.length;
        }
    }
    return owner;
}
