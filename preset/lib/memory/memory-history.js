// Generated from runtime/alpha3/src/memory/memory-history.ts; edit the TypeScript source.
import { createHash } from 'node:crypto';
import { durableSeq, textOf, createManagementActivityCursor, importedStoryProjection, createImportedStorySelectionCursor, createImportedStorySelectionIndex } from './memory-provenance.js';
import { projectStoryEvent, messageViewGeneration } from '../core/roleplay-message-view.js';
import { sessionEvents } from '../core/session-history.js';
function eventsOf(session) {
    return sessionEvents(session);
}
export function surfaceSeqsOf(session) {
    const nodes = session?.surface?.nodes;
    if (!nodes || typeof nodes[Symbol.iterator] !== 'function')
        return [];
    // Do not coerce null/empty strings to seq 0. A malformed projection must
    // omit the node rather than point at an unrelated event.
    return Array.from(nodes).filter((value) => durableSeq(value) !== null);
}
export function contentOfEvent(event) {
    if (event?.type === 'user/message')
        return event.data?.content;
    if (event?.type === 'assistant/message')
        return event.data?.message?.content ?? event.data?.content;
    return [];
}
function managementSelection(session, evidence) {
    const inputs = new Map(), management = new Set();
    const exportTurns = new Set(), publishedInputTurns = new Set();
    const activity = createManagementActivityCursor();
    let turn = null;
    for (const event of evidence) {
        if (event.type === 'turn/start')
            turn = Number(event.data?.turn);
        if (event.type === 'user/message' && event.data?.source?.kind === 'user' && !isPublishedPlayer(event) && turn !== null)
            inputs.set(turn, event.seq);
        activity.advance(event);
        if (activity.excluded) {
            const id = event.data?.turn ?? turn;
            if (typeof id === 'number') {
                if (activity.excluded === 'turn')
                    exportTurns.add(id);
                else {
                    const seq = inputs.get(id);
                    if (seq !== undefined)
                        management.add(seq);
                    else
                        publishedInputTurns.add(id);
                }
            }
        }
        if (event.type === 'turn/end')
            turn = null;
    }
    for (const turn of activity.turns)
        exportTurns.add(turn);
    // Imported prose can only exempt an assistant from a whole-turn exclusion.
    if (exportTurns.size) {
        const resumed = importedStoryProjection(evidence, surfaceSeqsOf(session)).prose;
        for (const event of evidence) {
            if (event.type === 'assistant/message' && !resumed.has(event.seq) && exportTurns.has(Number(event.data?.turn)))
                management.add(event.seq);
        }
        for (const turnId of exportTurns) {
            const seq = inputs.get(turnId);
            if (Number.isSafeInteger(seq))
                management.add(seq);
        }
    }
    return { management, exportTurns, publishedInputTurns };
}
export function importManagementInputs(session, evidence = eventsOf(session)) {
    return managementSelection(session, evidence).management;
}
export function isStoryEvent(event, canonicalAssistantSeqs = null, management = new Set()) {
    if (!event)
        return false;
    if (management.has(event.seq))
        return false;
    if (event.type === 'assistant/message') {
        return event.data?.interrupted !== true &&
            textOf(contentOfEvent(event)).trim().length > 0 &&
            (canonicalAssistantSeqs === null || canonicalAssistantSeqs.has(Number(event.seq)));
    }
    if (event.type !== 'user/message')
        return false;
    return event.data?.source?.kind === 'user' && !management.has(event.seq) && textOf(contentOfEvent(event)).trim().length > 0;
}
export function isCompletedTurnEnd(event) {
    // Fail closed: aborted/error/interrupted/max-tokens output is not canonical
    // narrative. Only an explicitly completed turn may contribute its closing
    // assistant message or serve as an archive boundary.
    return event?.type === 'turn/end' && event.data?.reason?.kind === 'completed';
}
export function isPublishedPlayer(event) {
    return event.type === 'user/message' && event.data?.source?.kind === 'user' && event.data.source.authorPublication !== undefined;
}
/** The selected log owns the original floor, including inherited reads. A
 * new attempt can claim it again. A failed dispatch can identify a chat input
 * but never supersedes the accepted turn or becomes story evidence. */
function createPublishedStoryTurns(eventAt, observeSplice) {
    const candidates = new Map(), accepted = new Map();
    const attempted = new Set(), failed = new Map();
    return {
        candidates,
        observe(event) {
            if (event.type !== 'turn/start') {
                if (event.type !== 'assistant/attempt' && event.type !== 'assistant/message')
                    return;
                // Native settles an interrupted stream with partial output as an
                // assistant/message instead of an assistant/attempt.
                const turn = event.data?.turn;
                if (typeof turn === 'number' && candidates.has(turn))
                    attempted.add(turn);
                return;
            }
            const link = event.data?.nativeInputLink, turn = event.data?.turn;
            if (typeof turn !== 'number' || link?.mode !== 'claim')
                return;
            let seqs;
            let last, users;
            for (const ref of link.refs) {
                const splice = eventAt(ref.insertSeq), marker = splice?.data?.publishedInput;
                if (splice?.type !== 'agent/inbox/spliced')
                    continue;
                // Native already bound the inserted batch to these floor identities.
                // Resolve the marker once, without hashing or copying either message body.
                if (last !== splice) {
                    observeSplice?.(splice);
                    users = marker && new Map(marker.users.map(user => [user.messageId, user]));
                    last = splice;
                }
                const original = users?.get(ref.messageId);
                if (!original || original.messageSha256 !== ref.messageSha256)
                    continue;
                const floor = eventAt(original.userSeq);
                if (floor && isPublishedPlayer(floor) && floor.data?.id === ref.messageId)
                    (seqs ??= []).push(floor.seq);
            }
            if (seqs)
                candidates.set(turn, seqs);
        },
        turn(seq) { return accepted.get(seq) ?? failed.get(seq) ?? null; },
        settle(turn, isStory, ended, dirty) {
            for (const seq of candidates.get(turn) ?? []) {
                // A management call can hide an already proved floor without
                // changing its turn. Published floors live outside byTurn.
                dirty?.add(seq);
                const prior = accepted.get(seq);
                if (isStory && prior === undefined)
                    accepted.set(seq, turn);
                else if (!isStory && prior === turn)
                    accepted.delete(seq);
                if (!isStory && ended && attempted.has(turn) && (failed.get(seq) ?? -1) < turn)
                    failed.set(seq, turn);
            }
        },
    };
}
/**
 * A roleplay-tasks after-story phase is emitted only after the core has chosen
 * and appended its visible story response.  It is therefore a narrow durable
 * completion proof for that exact assistant sequence when later maintenance
 * ends the enclosing turn as aborted.  Do not infer this from text or turn
 * state: malformed, hidden, interrupted, cross-turn, or off-surface markers
 * are ignored.
 */
function afterStoryProofs(session, evidence, visibleFor) {
    const log = eventsOf(session), committed = new Set(), turns = new Set();
    for (const marker of evidence) {
        const source = marker?.type === 'user/message' ? marker.data?.source : null;
        if (source?.kind !== 'roleplay-tasks' || source?.form !== 'phase' || source?.stage !== 'after-story')
            continue;
        const seq = Number(source.storySeq), turn = Number(source.turn);
        const visible = visibleFor(turn);
        if (!visible?.has(marker.seq) || !visible.has(seq) || marker.seq <= seq)
            continue;
        const original = Number.isSafeInteger(seq) ? log[seq] : null;
        const story = original ? projectStoryEvent(session, original) : null;
        if (!story || story.type !== 'assistant/message' || Number(story.seq) !== seq ||
            story.data?.interrupted === true || !textOf(contentOfEvent(story)).trim() ||
            !Number.isFinite(turn) || Number(story.data?.turn) !== turn)
            continue;
        committed.add(seq);
        turns.add(turn);
    }
    return { committed, turns };
}
export function canonicalAssistantSeqsOf(session, seqs = surfaceSeqsOf(session), evidence = eventsOf(session)) {
    return assistantSelection(session, seqs, evidence).canonical;
}
function assistantSelection(session, seqs, evidence) {
    const visible = new Set(seqs);
    const internal = new Set();
    const completed = new Set(), failed = new Set();
    let inTask = false;
    for (const event of evidence) {
        if (event?.type === 'turn/start' || event?.type === 'turn/end')
            inTask = false;
        if (event?.type === 'turn/end') {
            const turns = isCompletedTurnEnd(event) ? completed : failed;
            turns.add(Number(event.data?.turn));
        }
        if (event?.type === 'user/message' && event.data?.source?.kind === 'roleplay-tasks' && event.data?.source?.form === 'phase')
            inTask = event.data.source.stage !== 'story';
        if (inTask && event?.type === 'assistant/message')
            internal.add(event.seq);
    }
    const afterStory = afterStoryProofs(session, evidence, () => visible);
    const lastByTurn = new Map();
    for (const original of evidence) {
        if (original.type !== 'assistant/message' || !visible.has(original.seq) ||
            internal.has(original.seq) || original.data?.interrupted === true)
            continue;
        const event = projectStoryEvent(session, original);
        if (!textOf(contentOfEvent(event)).trim())
            continue;
        const turn = Number(event.data?.turn);
        if (afterStory.committed.has(Number(event.seq)))
            lastByTurn.set(turn, Number(event.seq));
        // A durable after-story proof chooses the exact visible body. Never let
        // earlier tool commentary (or any other same-turn assistant output) become
        // a second canonical response merely because the enclosing turn completed.
        else if (afterStory.turns.has(turn))
            continue;
        else if (Number.isFinite(turn) && completed.has(turn))
            lastByTurn.set(turn, Number(event.seq));
    }
    return { canonical: new Set(lastByTurn.values()), completed, failed, proved: afterStory.turns, visible };
}
function settlePublishedSelection(published, { completed, failed, proved }, { exportTurns, publishedInputTurns }) {
    for (const turn of published.candidates.keys())
        published.settle(turn, completed.has(turn) || proved.has(turn), failed.has(turn));
    return (seq) => {
        const turn = published.turn(seq);
        return turn !== null && (exportTurns.has(turn) || publishedInputTurns.has(turn)) ? undefined : turn;
    };
}
const selectedStoryCache = new WeakMap();
const selectedChatCache = new WeakMap();
const ownedStoryRows = new WeakSet();
const storySourceKeys = new WeakMap();
const immutableStoryValues = new WeakSet();
const storyDataTypes = new Set(['turn/start', 'turn/end', 'user/message', 'assistant/message', 'tool/call', 'tool/ptc-dispatch', 'compaction/end', 'compaction/summary']);
function immutableStoryValue(value) {
    if (value === null || typeof value !== 'object')
        return true;
    if (immutableStoryValues.has(value))
        return true;
    if (!Object.isFrozen(value) || !Object.values(value).every(immutableStoryValue))
        return false;
    immutableStoryValues.add(value);
    return true;
}
function expandSelectedHistorySeqs(surface, eventAt, ended, summaries) {
    const expanded = [], visited = new Set();
    // A hard window can contain its predecessor. Walk the selected receipts
    // in order without a recursion limit that loses the oldest playable turns.
    const pending = [];
    for (const head of surface) {
        pending.push(head);
        while (pending.length) {
            const seq = pending.pop();
            if (typeof seq !== 'number' || durableSeq(seq) === null || visited.has(seq))
                continue;
            visited.add(seq);
            const event = eventAt(seq);
            if (!event || event.seq !== seq)
                continue;
            if (!isCompactedStoryEvent(event)) {
                expanded.push(seq);
                continue;
            }
            let sources = event.sourceEventSeqs;
            if (event.data?.source?.kind !== 'roleplay-context-window') {
                const id = String(event.data?.source?.compactionId ?? ''), summary = summaries.get(id);
                if (!id || !ended.has(id) || !summary || summary.seq >= seq)
                    continue;
                sources = summary.data?.shadowedSeqs;
                if (!Array.isArray(sources) || sources.some(source => durableSeq(source) === null || source >= seq))
                    continue;
            }
            if (Array.isArray(sources))
                for (let i = sources.length - 1; i >= 0; i--)
                    pending.push(sources[i]);
        }
    }
    return expanded;
}
function selectedSequences(log, surface, evidence = log) {
    const ended = new Set(), summaries = new Map();
    for (const event of evidence) {
        if (event?.type === 'compaction/end' && !event.data?.error)
            ended.add(String(event.data?.compactionId ?? ''));
        if (event?.type === 'compaction/summary')
            summaries.set(String(event.data?.compactionId ?? ''), event);
    }
    return expandSelectedHistorySeqs(surface, seq => log[seq], ended, summaries);
}
function expandedHistorySeqs(session, evidence = eventsOf(session)) {
    return selectedSequences(eventsOf(session), surfaceSeqsOf(session), evidence);
}
/** Archive selection belongs to one observation. Reuse the mounted
 * selection, or expand a detached surface once for all opening outputs. */
export function createSelectedHistoryReader(events, surface, archivedMessage) {
    let expanded;
    return (seq) => {
        const index = surface.indexOf(seq);
        if (index !== -1)
            return surface.indexOf(seq, index + 1) === -1;
        return archivedMessage?.(seq) ?? (expanded ??= selectedSequences(events, surface)).includes(seq);
    };
}
const chatSize = (tree) => tree?.size ?? 0;
function chatNode(item, left, right, priority) {
    let value = item.row.seq | 0;
    value = Math.imul(value ^ (value >>> 16), 0x45d9f3b);
    value = Math.imul(value ^ (value >>> 16), 0x45d9f3b);
    return { item, left, right, priority: priority ?? ((value ^ (value >>> 16)) >>> 0), size: 1 + chatSize(left) + chatSize(right) };
}
function chatSplit(tree, count) {
    if (!tree)
        return [undefined, undefined];
    const left = chatSize(tree.left);
    if (count <= left) {
        const [before, after] = chatSplit(tree.left, count);
        return [before, chatNode(tree.item, after, tree.right, tree.priority)];
    }
    const [before, after] = chatSplit(tree.right, count - left - 1);
    return [chatNode(tree.item, tree.left, before, tree.priority), after];
}
function chatMerge(left, right) {
    if (!left)
        return right;
    if (!right)
        return left;
    return left.priority >= right.priority ? chatNode(left.item, left.left, chatMerge(left.right, right), left.priority)
        : chatNode(right.item, chatMerge(left, right.left), right.right, right.priority);
}
function chatAt(tree, index) {
    if (!Number.isSafeInteger(index) || index < 0 || index >= chatSize(tree))
        return;
    while (tree) {
        const left = chatSize(tree.left);
        if (index === left)
            return tree.item;
        if (index < left)
            tree = tree.left;
        else {
            index -= left + 1;
            tree = tree.right;
        }
    }
}
function* chatRange(tree) {
    if (!tree)
        return;
    yield* chatRange(tree.left);
    yield tree.item;
    yield* chatRange(tree.right);
}
function chatSplice(tree, index, count, items) {
    const [before, tail] = chatSplit(tree, index), [, after] = chatSplit(tail, count);
    let middle;
    for (const item of items)
        middle = chatMerge(middle, chatNode(item));
    return chatMerge(chatMerge(before, middle), after);
}
/** Canonical chat has a different policy from Schema's visible-message view.
 * Ordinary appends interpret only the new Native events. Receipt replacement
 * replays its affected turn; compaction/replacement recomputes selection.
 * Token cuts retain a root pointer, and row updates copy only tree paths. */
export function createSelectedCanonicalChatCursor(options) {
    const owner = options.read().owner;
    let cut = options.read(), root, disposed = false, currentTurn = null, internal = false;
    const surface = options.surface, eventAt = (seq) => seq >= 0 && seq < surface.length ? cut.at(seq) : undefined;
    const published = createPublishedStoryTurns(eventAt);
    const adaptation = createManagementActivityCursor(), importSelection = createImportedStorySelectionIndex(eventAt);
    const makeSegment = () => ({ events: [], cursor: createImportedStorySelectionCursor(importSelection.visible, importSelection.selected), processed: -1 });
    let segment = makeSegment(), expanded = [], lastArchive = -1;
    const segments = new Map(), resumed = new Set(), turnAt = new Map(), originalTurns = new Map(), inputs = new Map(), inputTurns = new Map(), bannedUsers = new Set(), exports = new Set(), publishedInputTurns = new Set(), nativeTurnEnds = new Map(), provedTurns = new Set(), taskInternal = new Set(), starts = new Set(), closes = new Set(), endedCompactions = new Set(), summaries = new Map(), markers = new Map(), byTurn = new Map(), selected = new Set(), order = new Map(), indices = new Map(), entries = new Map(), canonical = new Map();
    const roots = [undefined], versions = [0], changes = [];
    function turnOf(event, seen = new Set()) {
        if (!event || seen.has(event.seq) || isPublishedPlayer(event))
            return null;
        const cached = originalTurns.get(event.seq);
        if (cached !== undefined)
            return cached;
        seen.add(event.seq);
        const direct = Number.isSafeInteger(event.data?.turn) ? Number(event.data?.turn) : turnAt.get(event.seq);
        // Repeated out-of-turn windows inherit a previous window's turn, including
        // null. Its immutable provenance must not be walked again on every append.
        const value = direct !== null && direct !== undefined ? direct : typeof event.surfaceOp === 'object' && event.surfaceOp.op === 'replace'
            ? turnOf(eventAt(event.surfaceOp.startSeq), seen) : null;
        originalTurns.set(event.seq, value);
        return value;
    }
    function itemAt(seq) {
        const event = eventAt(seq);
        if (!event || event.type !== 'user/message' && event.type !== 'assistant/message')
            return;
        const message = surface.deriveEventMessage(cut.at(seq)), prior = entries.get(seq), turn = isPublishedPlayer(event) ? published.turn(seq) : turnOf(event);
        if (prior?.message === message && prior.item.row.turn === turn)
            return prior.item;
        const projected = projectStoryEvent({ deriveEventMessage: () => message }, event), row = Object.freeze({ id: `${options.sessionId}:${seq}`, seq, turn, role: event.type === 'user/message' ? 'user' : 'assistant',
            messageId: projected.data?.message?.id ?? projected.data?.id ?? null, text: textOf(contentOfEvent(projected)), time: event.time ?? null });
        ownedStoryRows.add(row);
        const item = { row, message };
        // Internal task rows can be inspected while choosing canonical prose.
        // Their bodies need no digest unless an actual selected reader asks for it.
        if (options.messageFacts)
            Object.defineProperty(item, 'messageFacts', { get: () => options.messageFacts(message) });
        Object.freeze(item);
        entries.set(seq, { message, item });
        return item;
    }
    function management(seq) {
        const event = eventAt(seq);
        if (event.type === 'user/message') {
            if (isPublishedPlayer(event)) {
                const turn = published.turn(seq);
                return turn !== null && (exports.has(turn) || adaptation.turns.has(turn) || publishedInputTurns.has(turn));
            }
            const inputTurn = inputTurns.get(seq);
            return bannedUsers.has(seq) || inputTurn !== undefined
                && (exports.has(inputTurn) || adaptation.turns.has(inputTurn)) && inputs.get(inputTurn) === seq;
        }
        return !resumed.has(seq) && (exports.has(Number(event.data?.turn)) || adaptation.turns.has(Number(event.data?.turn)));
    }
    function eligible(seq) {
        if (!selected.has(seq))
            return;
        const event = eventAt(seq), item = itemAt(seq);
        if (!event || !item || !item.row.text.trim() || management(seq))
            return;
        if (item.row.turn === null) {
            // A Helper may publish a complete user floor before starting a turn.
            // The Native surface already has this message; triggering does not append it again.
            return options.includeOpenUsers !== false && event.type === 'user/message' && event.data?.source?.kind === 'user'
                && event.data.source.authorPublication?.messageData !== undefined ? item : undefined;
        }
        if (event.type === 'user/message')
            return event.data?.source?.kind === 'user'
                && (options.includeOpenUsers !== false || isCompletedTurnEnd(nativeTurnEnds.get(item.row.turn)) || provedTurns.has(item.row.turn)) ? item : undefined;
        return event.data?.interrupted !== true && canonical.get(Number(event.data?.turn)) === seq ? item : undefined;
    }
    function setRow(seq, item) {
        const index = indices.get(seq), previous = index === undefined ? undefined : chatAt(root, index);
        if (index !== undefined) {
            if (chatAt(root, index) === item)
                return;
            root = chatSplice(root, index, 1, item ? [item] : []);
            if (!item) {
                indices.delete(seq);
                if (index < chatSize(root))
                    for (const [key, position] of indices)
                        if (position > index)
                            indices.set(key, position - 1);
            }
        }
        else if (item) {
            let position = chatSize(root), before = (order.get(seq) ?? 0) - 1;
            if (position && ((order.get(chatAt(root, position - 1).row.seq) ?? -1) > before)) {
                position = 0;
                for (; before >= 0; before--) {
                    const previous = indices.get(expanded[before]);
                    if (previous !== undefined) {
                        position = previous + 1;
                        break;
                    }
                }
            }
            if (position < chatSize(root))
                for (const [key, prior] of indices)
                    if (prior >= position)
                        indices.set(key, prior + 1);
            root = chatSplice(root, position, 0, [item]);
            indices.set(seq, position);
        }
        else
            return;
        changes.push({ seq, item, previous, previousIndex: index });
    }
    function refreshTurn(turn, dirty) {
        if (turn === null) {
            for (const seq of byTurn.get(null) ?? [])
                dirty.add(seq);
            return;
        }
        const proofs = new Set();
        for (const marker of markers.get(Number(turn)) ?? []) {
            const source = marker.data?.source, seq = Number(source.storySeq), story = eventAt(seq), item = itemAt(seq);
            if (selected.has(marker.seq) && selected.has(seq) && marker.seq > seq && story?.type === 'assistant/message'
                && story.data?.interrupted !== true && item?.row.text.trim() && Number.isFinite(Number(source.turn))
                && Number(story.data?.turn) === Number(source.turn))
                proofs.add(seq);
        }
        if (proofs.size)
            provedTurns.add(turn);
        else
            provedTurns.delete(turn);
        published.settle(turn, proofs.size > 0 || isCompletedTurnEnd(nativeTurnEnds.get(turn)), nativeTurnEnds.has(turn), dirty);
        let last;
        for (const seq of byTurn.get(turn) ?? []) {
            dirty.add(seq);
            const event = eventAt(seq), item = itemAt(seq);
            if (event?.type !== 'assistant/message' || !selected.has(seq) || taskInternal.has(seq)
                || event.data?.interrupted === true || !item?.row.text.trim())
                continue;
            const nativeTurn = Number(event.data?.turn);
            if (proofs.has(seq) || !proofs.size && Number.isFinite(nativeTurn) && isCompletedTurnEnd(nativeTurnEnds.get(nativeTurn))) {
                if (last === undefined || seq > last)
                    last = seq;
            }
        }
        if (last === undefined)
            canonical.delete(Number(turn));
        else
            canonical.set(Number(turn), last);
    }
    function rebuildRows() {
        const target = expanded.flatMap(seq => { const item = eligible(seq); return item ? [item] : []; }), old = [...chatRange(root)];
        let prefix = 0, suffix = 0;
        while (prefix < old.length && prefix < target.length && old[prefix] === target[prefix])
            prefix++;
        while (suffix < old.length - prefix && suffix < target.length - prefix
            && old[old.length - 1 - suffix] === target[target.length - 1 - suffix])
            suffix++;
        if (prefix === old.length && prefix === target.length)
            return;
        const next = new Map(target.map(item => [item.row.seq, item]));
        for (const [index, item] of old.entries())
            if (!next.has(item.row.seq))
                changes.push({ seq: item.row.seq, item: undefined,
                    previous: item, previousIndex: index });
        const previous = new Map(old.map(item => [item.row.seq, item]));
        for (const item of target)
            if (previous.get(item.row.seq) !== item)
                changes.push({ seq: item.row.seq, item,
                    previous: previous.get(item.row.seq), previousIndex: indices.get(item.row.seq) });
        root = chatSplice(root, prefix, old.length - prefix - suffix, target.slice(prefix, target.length - suffix));
        indices.clear();
        for (const [index, item] of target.entries())
            indices.set(item.row.seq, index);
    }
    function replaceContextNode(row, removed, dirtyTurns) {
        if (removed.length !== 1 || !isContextOnlyMessage(row))
            return false;
        const prior = removed[0], previous = eventAt(prior);
        // Only later nodes are known to have no second path through an archive.
        // Receipt ancestry and management changes have already been processed.
        if (prior <= lastArchive || !isContextOnlyMessage(previous))
            return false;
        const index = order.get(prior);
        expanded[index] = row.seq;
        order.delete(prior);
        order.set(row.seq, index);
        selected.delete(prior);
        selected.add(row.seq);
        const source = previous.data?.source;
        if (source?.kind === 'roleplay-tasks' && source.form === 'phase' && source.stage === 'after-story')
            dirtyTurns.add(Number(source.turn));
        return true;
    }
    function advance(event, transition) {
        const row = event, type = row.type, dirtyTurns = new Set(), dirty = new Set();
        const dirtyEntry = (value) => {
            if (value && isPublishedPlayer(value))
                dirty.add(value.seq);
            else
                dirtyTurns.add(turnOf(value));
        };
        if (type === 'turn/start') {
            currentTurn = Number(row.data?.turn);
            internal = false;
            segment = makeSegment();
        }
        if (type !== 'assistant/chunk') {
            turnAt.set(row.seq, currentTurn);
            published.observe(row);
        }
        const callId = row.data?.callId ?? row.data?.id, name = row.data?.name ?? '';
        if (type === 'tool/call' && typeof callId === 'string') {
            if (['rp_source_begin', 'rp_source_library'].includes(name))
                starts.add(callId);
            if (['rp_source_close', 'rp_commit_card', 'rp_card_import_begin'].includes(name))
                closes.add(callId);
        }
        const resultId = row.data?.message?.source?.callId, relevant = storyDataTypes.has(type) || type === 'tool/result' && !!resultId && (starts.has(resultId) || closes.has(resultId));
        if (relevant) {
            segment.events.push(row);
            segments.set(row.seq, segment);
            for (const turn of adaptation.advance(row))
                dirtyTurns.add(turn);
            if (type === 'user/message' && row.data?.source?.kind === 'user' && !isPublishedPlayer(row) && currentTurn !== null) {
                const previous = inputs.get(currentTurn);
                if (previous !== undefined)
                    dirty.add(previous);
                inputTurns.set(row.seq, currentTurn);
                inputs.set(currentTurn, row.seq);
                dirtyTurns.add(currentTurn);
            }
            if (adaptation.excluded) {
                const id = row.data?.turn ?? currentTurn;
                if (typeof id === 'number') {
                    if (adaptation.excluded === 'input') {
                        const input = inputs.get(id);
                        if (input !== undefined) {
                            bannedUsers.add(input);
                            dirty.add(input);
                        }
                        else if (!publishedInputTurns.has(id)) {
                            publishedInputTurns.add(id);
                            dirtyTurns.add(id);
                        }
                    }
                    else if (!exports.has(id)) {
                        exports.add(id);
                        dirtyTurns.add(id);
                    }
                }
            }
            if (type === 'turn/end') {
                nativeTurnEnds.set(Number(row.data?.turn), row);
                internal = false;
                dirtyTurns.add(Number(row.data?.turn));
            }
            if (type === 'user/message' && row.data?.source?.kind === 'roleplay-tasks' && row.data.source.form === 'phase') {
                internal = row.data.source.stage !== 'story';
                if (row.data.source.stage === 'after-story') {
                    const turn = Number(row.data.source.turn), bucket = markers.get(turn) ?? [];
                    bucket.push(row);
                    markers.set(turn, bucket);
                    dirtyTurns.add(turn);
                }
            }
            if (type === 'assistant/message' && internal)
                taskInternal.add(row.seq);
        }
        if ((type === 'user/message' || type === 'assistant/message') && !isPublishedPlayer(row)) {
            const turn = turnOf(row), bucket = byTurn.get(turn) ?? new Set();
            bucket.add(row.seq);
            byTurn.set(turn, bucket);
        }
        const removed = transition?.kind === 'replace' ? transition.removed : [], added = transition?.kind === 'append' || transition?.kind === 'replace' ? [transition.seq] : [], changed = importSelection.changeVisible(removed, added), replay = new Set();
        for (const seq of changed) {
            const prior = segments.get(seq);
            if (prior && seq <= prior.processed)
                replay.add(prior);
        }
        const updateImported = (part, again) => {
            const previous = new Set(part.cursor.prose);
            if (again) {
                part.cursor = createImportedStorySelectionCursor(importSelection.visible, importSelection.selected);
                for (const item of part.events)
                    part.cursor.advance(item);
            }
            else
                part.cursor.advance(row);
            part.processed = part.events.at(-1)?.seq ?? -1;
            for (const seq of previous)
                if (!part.cursor.prose.has(seq)) {
                    resumed.delete(seq);
                    dirtyTurns.add(turnOf(eventAt(seq)));
                }
            for (const seq of part.cursor.prose)
                if (!previous.has(seq)) {
                    resumed.add(seq);
                    dirtyTurns.add(turnOf(eventAt(seq)));
                }
        };
        for (const part of replay)
            updateImported(part, true);
        if (relevant && !replay.has(segment))
            updateImported(segment, false);
        // System prompt reconciliation changes no chat or receipt ancestry. Keep
        // system nodes out of this chat ordering index, including systems restored
        // inside an archive, so a new head cannot shift or rebuild every chat row.
        const systemOnlyReplacement = transition?.kind === 'replace' && type === 'system/message'
            && transition.removed.every(seq => eventAt(seq)?.type === 'system/message');
        const archive = isCompactedStoryEvent(row);
        if (archive)
            lastArchive = row.seq;
        let positional = transition?.kind === 'replace' && !systemOnlyReplacement && !replaceContextNode(row, removed, dirtyTurns)
            || transition?.kind === 'append' && archive;
        if (type === 'compaction/summary') {
            summaries.set(String(row.data?.compactionId ?? ''), row);
            positional = true;
        }
        if (type === 'compaction/end' && !row.data?.error) {
            endedCompactions.add(String(row.data?.compactionId ?? ''));
            positional = true;
        }
        if (positional) {
            const next = expandSelectedHistorySeqs(surface.nodes, eventAt, endedCompactions, summaries)
                .filter(seq => eventAt(seq)?.type !== 'system/message');
            if (next.length !== expanded.length || next.some((seq, index) => seq !== expanded[index])) {
                for (const seq of expanded)
                    dirtyEntry(eventAt(seq));
                expanded = next;
                selected.clear();
                order.clear();
                for (const [index, seq] of expanded.entries()) {
                    selected.add(seq);
                    order.set(seq, index);
                    dirtyEntry(eventAt(seq));
                }
            }
            else
                positional = false;
        }
        else if (transition?.kind === 'append' && type !== 'system/message') {
            selected.add(row.seq);
            order.set(row.seq, expanded.length);
            expanded.push(row.seq);
            dirtyEntry(row);
        }
        if (transition?.kind === 'project')
            for (const seq of transition.changedSeqs) {
                entries.delete(seq);
                dirtyEntry(eventAt(seq));
            }
        for (const turn of dirtyTurns) {
            if (turn !== null) {
                const input = inputs.get(turn);
                if (input !== undefined)
                    dirty.add(input);
            }
            refreshTurn(turn, dirty);
        }
        if (positional)
            rebuildRows();
        else
            for (const seq of [...dirty].sort((a, b) => (order.get(a) ?? -1) - (order.get(b) ?? -1)))
                setRow(seq, eligible(seq));
        if (type === 'turn/end')
            currentTurn = null;
        roots.push(root);
        versions.push(changes.length);
        options.onAcceptedEvent?.(event, transition);
    }
    return {
        atCut(nativeCut) {
            if (disposed)
                throw Error('CANONICAL_CHAT_CURSOR_DISPOSED');
            const latest = options.read();
            if (latest.owner !== owner)
                throw Error('CANONICAL_CHAT_OWNER_CHANGED');
            if (latest.length >= cut.length)
                cut = latest;
            if (!Number.isSafeInteger(nativeCut) || nativeCut < 0 || nativeCut > cut.length)
                throw Error('CANONICAL_CHAT_CUT_INVALID');
            let transition;
            if (nativeCut > surface.length)
                surface.advanceTo(nativeCut, value => { transition = value; }, event => {
                    advance(event, transition);
                    transition = undefined;
                });
            else
                surface.advanceTo(surface.length);
            const saved = roots[nativeCut], length = chatSize(saved);
            return Object.freeze({ nativeCut, length, at: (index) => chatAt(saved, index), range: () => chatRange(saved),
                nativeTurnEndSeq: (turn) => {
                    const seq = nativeTurnEnds.get(turn)?.seq;
                    return seq !== undefined && seq < nativeCut ? seq : undefined;
                } });
        },
        changes(from, through) {
            if (from < 0 || through < from || through > surface.length)
                throw Error('CANONICAL_CHAT_CUT_INVALID');
            const latest = new Map();
            for (let index = versions[from]; index < versions[through]; index++) {
                const change = changes[index], first = latest.get(change.seq);
                latest.set(change.seq, first ? { ...change, previous: first.previous, previousIndex: first.previousIndex } : change);
            }
            return [...latest.values()];
        },
        // A non-chat append retains the exact immutable root. A splice, edit or
        // reordering replaces it even when the number of messages stays the same.
        sameSelection(from, through) {
            return roots[from] === roots[through];
        },
        /** Current selected DATA after atCut; retained cut views keep their own root. */
        // Selection precedes chat filtering. A management message can be
        // physically archived without ever being a canonical story row.
        currentMessageSelected(seq) { return selected.has(seq); },
        currentPosition(seq) { return indices.get(seq); },
        currentEntries(seqs) {
            const positions = [];
            for (const seq of new Set(seqs)) {
                const index = indices.get(seq);
                if (index !== undefined)
                    positions.push(index);
            }
            return positions.sort((left, right) => left - right).map(index => chatAt(root, index));
        },
        dispose() { disposed = true; roots.length = 0; versions.length = 0; changes.length = 0; },
    };
}
function selectedCanonicalHistory(session, includeOpenUsers) {
    const log = eventsOf(session), surface = surfaceSeqsOf(session), surfaceKey = surface.join(',');
    const generation = messageViewGeneration(session);
    // Native snapshots are immutable and replaced on every append. Cache only
    // that contract, never mutable legacy/mock logs; selection is a separate key.
    const cache = includeOpenUsers ? selectedChatCache : selectedStoryCache;
    const cached = cache.get(session);
    if (generation !== null && cached?.generation === generation && cached.log === log &&
        cached.id === session.id && cached.surfaceKey === surfaceKey)
        return cached.history;
    // Only the attempt's turn and the splice's published references affect
    // selection. Neither the raw stream nor the inbox copy owns story text.
    let cacheable = generation !== null && Object.isFrozen(log);
    const evidence = [];
    const turnBySeq = new Map();
    const published = createPublishedStoryTurns(seq => log[seq], event => {
        const marker = event.data?.publishedInput;
        if (cacheable && (!Object.isFrozen(event.data) || !Object.isFrozen(marker) || !immutableStoryValue(marker?.users)))
            cacheable = false;
    });
    const researchCalls = new Set();
    let turn = null;
    // Scan token-heavy history once; keep full seq addressing for replacement
    // provenance while subsequent evidence passes visit only relevant events.
    for (const event of log) {
        const type = event?.type;
        if (cacheable && !Object.isFrozen(event))
            cacheable = false;
        if (type === 'assistant/chunk')
            continue;
        if (type === 'tool/call') {
            const id = event.data?.callId ?? event.data?.id;
            if (typeof id === 'string' && ['rp_source_begin', 'rp_source_library', 'rp_source_close',
                'rp_commit_card', 'rp_card_import_begin'].includes(event.data?.name ?? ''))
                researchCalls.add(id);
        }
        const callId = type === 'tool/result' ? event.data?.message?.source?.callId : undefined;
        const relevant = storyDataTypes.has(type) || (!!callId && researchCalls.has(callId));
        if (relevant)
            evidence.push(event);
        if (cacheable && relevant && !immutableStoryValue(event))
            cacheable = false;
        if (cacheable && type === 'assistant/attempt' && !Object.isFrozen(event.data))
            cacheable = false;
        published.observe(event);
        if (type === 'turn/start')
            turn = Number(event.data?.turn);
        if (event && turn !== null && !Number.isSafeInteger(event.data?.turn))
            turnBySeq.set(event.seq, turn);
        if (type === 'turn/end')
            turn = null;
    }
    const activity = managementSelection(session, evidence);
    const expanded = selectedSequences(log, surface, evidence);
    const assistants = assistantSelection(session, expanded, evidence);
    const publishedTurn = settlePublishedSelection(published, assistants, activity);
    const { canonical, completed, failed, proved } = assistants;
    const originalTurn = (event, seen) => {
        if (!event || isPublishedPlayer(event))
            return null;
        const direct = Number.isSafeInteger(event.data?.turn) ? Number(event.data?.turn) : turnBySeq.get(event.seq);
        if (direct !== undefined)
            return direct;
        if (typeof event.surfaceOp === 'object' && event.surfaceOp.op === 'replace') {
            if (seen?.has(event.seq))
                return null;
            return originalTurn(log[event.surfaceOp.startSeq], (seen ?? new Set()).add(event.seq));
        }
        return null;
    };
    const rows = [], retrievalInputs = [];
    let visible;
    for (const seq of expanded) {
        const event = log[seq];
        if (activity.management.has(seq))
            continue;
        const user = event.type === 'user/message' && event.data?.source?.kind === 'user';
        if (!user && !canonical.has(seq))
            continue;
        const turn = isPublishedPlayer(event) ? publishedTurn(seq) : originalTurn(event);
        if (turn === undefined)
            continue;
        const accepted = turn === null
            ? includeOpenUsers && user && event.data?.source?.authorPublication?.messageData !== undefined
            : completed.has(turn) || proved.has(turn) || (includeOpenUsers && user);
        const text = textOf(contentOfEvent(projectStoryEvent(session, event)));
        const story = accepted && text.trim().length > 0;
        // Retrieval also accepts visible player inputs from ended failures and
        // non-story content blocks such as input_text. Never expand a failed
        // input from an archive or include it in the evidence for notes.
        if (!story && (includeOpenUsers || !user || turn === null || (!failed.has(turn) && !completed.has(turn))
            || !(visible ??= new Set(surface)).has(seq)))
            continue;
        const row = Object.freeze({
            id: `${session.id}:${seq}`, seq, turn, role: user ? 'user' : 'assistant',
            messageId: event.data?.message?.id ?? event.data?.id ?? null, text, time: event.time ?? null,
        });
        if (story) {
            ownedStoryRows.add(row);
            rows.push(row);
        }
        else {
            // Only expansion knows where an archived row or a later replacement
            // belongs. Keep this position separate from the evidence for notes.
            retrievalInputs.push(Object.freeze({ precedingStories: rows.length, row }));
        }
    }
    const history = Object.freeze({ rows: Object.freeze(rows), retrievalInputs: Object.freeze(retrievalInputs) });
    if (cacheable && generation !== null)
        cache.set(session, {
            log, id: session.id, surfaceKey, generation, history,
        });
    return history;
}
/** The compactor's live window keeps its ordinary-input policy. A published
 * floor is plot only if the same selected history accepts its original seq. */
export function captureCompactionStorySelection(session, log, surface) {
    const evidence = log.filter(event => event.type !== 'assistant/chunk');
    const activity = managementSelection(session, evidence), assistants = assistantSelection(session, surface, evidence);
    function resolvePublished() {
        const published = createPublishedStoryTurns(seq => log[seq]);
        // Only successful assignments matter here. The live floor's text has
        // already been projected and checked by the compactor.
        for (const event of evidence)
            if (event.type === 'turn/start')
                published.observe(event);
        const needsProof = (turn) => !assistants.completed.has(turn) && !assistants.proved.has(turn)
            && published.candidates.get(turn)?.some(seq => assistants.visible.has(seq));
        function unresolvedLiveFloor() {
            for (const turn of published.candidates.keys())
                if (needsProof(turn))
                    return true;
            return false;
        }
        if (unresolvedLiveFloor() && surface.some(seq => isCompactedStoryEvent(log[seq]))) {
            // An older window may contain the proof but leave its floor live.
            // Expand only for an actual marker that can change a live assignment.
            let selected;
            const archived = afterStoryProofs(session, evidence, turn => {
                if (!needsProof(turn))
                    return;
                return selected ??= new Set(selectedSequences(log, surface, evidence));
            });
            for (const turn of archived.turns)
                assistants.proved.add(turn);
        }
        return settlePublishedSelection(published, assistants, activity);
    }
    let publishedTurn;
    return {
        management: activity.management, canonicalAssistants: assistants.canonical, completedTurns: assistants.completed,
        publishedStory(seq) { return (publishedTurn ??= resolvePublished())(seq) != null; },
    };
}
export function selectedStoryHistory(session) {
    return selectedStoryHistorySnapshot(session).map(row => ({ ...row }));
}
/** The history owner retains this immutable view until its actual log,
 * selection or projection changes. Export readers can reuse its text index. */
export function selectedStoryHistorySnapshot(session) {
    return selectedCanonicalHistory(session, false).rows;
}
export function selectedRetrievalHistory(session) {
    return selectedCanonicalHistory(session, false);
}
/** Full logical selected chat: canonical completed prose plus still selected
 * real player inputs from open/failed turns. Compaction expands proven source
 * events; tool commentary, management and alternative/deleted replies remain
 * governed by the same owner policy used for the original story history. */
export function selectedCanonicalChatHistory(session) {
    return selectedCanonicalHistory(session, true).rows.map(row => ({ ...row }));
}
function queryHistoryRows(session, scope) {
    if (scope === 'story' || scope === undefined)
        return selectedStoryHistorySnapshot(session);
    if (scope !== 'tools')
        throw new Error('历史查询范围无效');
    const log = eventsOf(session);
    return expandedHistorySeqs(session).map(seq => log[seq]).flatMap((event) => {
        let content;
        if (!event)
            return [];
        if (event.type === 'tool/result')
            content = event.data?.message?.content ?? event.data?.content;
        else if (event.type === 'assistant/message')
            content = event.data?.message?.content?.filter(block => block.type === 'tool-call');
        else
            return [];
        if (!content?.length)
            return [];
        return [{ id: `${session.id}:${event.seq}`, seq: event.seq, role: 'tool', eventType: event.type,
                text: JSON.stringify(content), time: event.time ?? null }];
    });
}
/** Bounded history results use source seq cursors, not the full transcript as prompt. */
export function queryStoryHistory(session, { query = '', beforeSeq, limit = 12, maxChars = 12000, scope = 'story' } = {}, storyRows) {
    const cap = Math.max(1, Math.min(100, Number(limit) || 12));
    const budget = Math.max(256, Math.min(60000, Number(maxChars) || 12000));
    const all = scope === 'story' && storyRows ? storyRows : queryHistoryRows(session, scope);
    const before = durableSeq(beforeSeq);
    const end = before === null ? all.length : all.findIndex((entry) => entry.seq === before);
    if (end < 0)
        throw new Error('历史游标不属于当前选中分支');
    const terms = String(query).trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    const candidates = all.slice(0, end).filter((entry) => {
        if (!terms.length)
            return true;
        const normalized = entry.text.toLocaleLowerCase();
        return terms.every((term) => normalized.includes(term));
    });
    const results = [];
    let used = 0;
    for (let index = candidates.length - 1; index >= 0; index -= 1) {
        if (results.length >= cap || used >= budget)
            break;
        const entry = candidates[index];
        const remaining = budget - used;
        const position = terms.length ? Math.max(0, entry.text.toLocaleLowerCase().indexOf(terms[0]) - 240) : 0;
        const available = entry.text.slice(position, position + remaining);
        results.push({ ...entry, text: available, textOffset: position, truncated: position > 0 || available.length < entry.text.length });
        used += available.length;
    }
    results.reverse();
    return { sessionId: session.id, totalEntries: all.length, matchedEntries: candidates.length, entries: results,
        nextBeforeSeq: candidates.length > results.length ? results[0]?.seq ?? null : null };
}
export class StoryHistoryEntryUnavailable extends Error {
    code = 'STORY_HISTORY_ENTRY_UNAVAILABLE';
    constructor() { super('历史条目不属于当前选中分支'); }
}
export function readStoryHistory(session, { seq, offset = 0, maxChars = 12000, scope = 'story' } = {}, storyRows) {
    const rows = scope === 'story' && storyRows ? storyRows : queryHistoryRows(session, scope);
    const entry = rows.find((entry) => entry.seq === durableSeq(seq));
    if (!entry)
        throw new StoryHistoryEntryUnavailable();
    const start = Math.max(0, Math.min(entry.text.length, Number.isSafeInteger(offset) ? Number(offset) : 0));
    const budget = Math.max(256, Math.min(60000, Number(maxChars) || 12000));
    const end = Math.min(entry.text.length, start + budget);
    return { ...entry, text: entry.text.slice(start, end), textOffset: start, totalChars: entry.text.length,
        nextOffset: end < entry.text.length ? end : null };
}
export function historySourceKeys(entries) {
    return entries.map(entry => {
        const cached = storySourceKeys.get(entry);
        if (cached !== undefined)
            return cached;
        const key = `${entry.seq}:${createHash('sha256').update(`${entry.role}\n${entry.text}`).digest('hex')}`;
        // Only rows created and frozen by this history owner can retain a key.
        // Public mutable entries continue to reflect their current text and role.
        if (ownedStoryRows.has(entry))
            storySourceKeys.set(entry, key);
        return key;
    });
}
export function storyCadenceSlots(entries) {
    const anchors = new Map();
    for (const entry of entries) {
        if (entry.role !== 'user' || !Number.isFinite(entry.turn) || anchors.has(entry.turn))
            continue;
        anchors.set(entry.turn, entry.seq);
    }
    const seen = new Set(), slots = [];
    for (const entry of entries) {
        if (entry.role !== 'assistant' || !Number.isFinite(entry.turn) || seen.has(entry.turn))
            continue;
        seen.add(entry.turn);
        slots.push({ turn: entry.turn, anchorSeq: anchors.get(entry.turn) ?? entry.seq });
    }
    return slots;
}
export function legacyCadenceSlots(entries, record) {
    let coveredEntries = Array.isArray(record?.directorNotes?.sourceKeys) ? record.directorNotes.sourceKeys.length : 0;
    for (const note of Array.isArray(record?.directorCheckpoints) ? record.directorCheckpoints : []) {
        if (Array.isArray(note?.sourceKeys))
            coveredEntries = Math.max(coveredEntries, note.sourceKeys.length);
    }
    coveredEntries = Math.min(entries.length, coveredEntries);
    return storyCadenceSlots(entries.slice(0, coveredEntries));
}
/** Count canonical story slots, not physical agent turns or regenerated versions. */
export function memoryNotesCadence(session, record, everyTurns = 3, entries = selectedStoryHistorySnapshot(session), sourceKeys = historySourceKeys(entries)) {
    const notes = directorNotesForBranch(record, session, entries, sourceKeys);
    const slots = storyCadenceSlots(entries);
    const storedSlots = record?.notesCadence?.schemaVersion === 1 && Array.isArray(record.notesCadence.slots)
        ? record.notesCadence.slots
        : legacyCadenceSlots(entries, record);
    let coveredTurns = 0;
    while (coveredTurns < slots.length && coveredTurns < storedSlots.length
        && Number(slots[coveredTurns].turn) === Number(storedSlots[coveredTurns]?.turn))
        coveredTurns += 1;
    const validCoveredTurns = storyCadenceSlots(entries.slice(0, notes?.sourceKeys.length ?? 0)).length;
    const completedTurns = slots.length;
    const pendingTurns = Math.max(0, completedTurns - coveredTurns);
    const previous = record?.directorNotes;
    const rebuildRequired = Boolean(previous?.sourceKeys?.length && previous !== undefined &&
        (!notes || notes.sourceKeys.length < previous.sourceKeys.length));
    const interval = Number.isSafeInteger(everyTurns) && everyTurns > 0 ? everyTurns : 3;
    return { schemaVersion: 1, branchId: session.id, completedTurns, coveredTurns, pendingTurns,
        validCoveredTurns, rebuildRequired, due: pendingTurns >= interval };
}
/** Exact content provenance rejects stale notes after edits or sibling switches. */
export function directorNotesForBranch(value, session, entries = selectedStoryHistorySnapshot(session), sourceKeys = historySourceKeys(entries)) {
    const object = (input) => input !== null && typeof input === 'object';
    const record = object(value) ? value : {};
    const actual = sourceKeys;
    const matches = (notes) => Boolean(object(notes) && typeof notes.text === 'string' && notes.text.trim() && Array.isArray(notes.sourceKeys)
        && notes.sourceKeys.length > 0 && notes.sourceKeys.length <= actual.length
        && notes.sourceKeys.every((key, index) => key === actual[index]));
    // User-edited/current notes remain authoritative when their exact prefix is
    // valid. A fork may discard only their tail: recover a validated saved prefix
    // rather than paying to rewrite all prior notes. No sibling content is used.
    let notes = matches(record?.directorNotes) ? record.directorNotes : null;
    if (!notes) {
        for (const candidate of Array.isArray(record?.directorCheckpoints) ? record.directorCheckpoints : []) {
            if (candidate?.validated === true && matches(candidate) && (!notes || candidate.sourceKeys.length > notes.sourceKeys.length))
                notes = candidate;
        }
    }
    return notes ? { ...notes, pendingEntries: entries.length - notes.sourceKeys.length } : null;
}
/** Context anchors do not add history. Phase markers can establish a
 * completed response, and an archive can change the selected sequence. */
export function isContextOnlyMessage(event) {
    const source = event.data?.source;
    return event.type === 'user/message' && source?.kind !== 'user' && !isCompactedStoryEvent(event)
        && !(source?.kind === 'roleplay-tasks' && source.form === 'phase');
}
export function isCompactedStoryEvent(event) {
    return event?.type === 'user/message'
        && (event?.data?.source?.kind === 'compact-checkpoint' || event?.data?.source?.kind === 'roleplay-context-window');
}
