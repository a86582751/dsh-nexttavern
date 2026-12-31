// Generated from runtime/alpha3/src/core/roleplay-worldlines.ts; edit the TypeScript source.
import { randomUUID } from 'node:crypto';
import { recordSha256 } from './roleplay-data.js';
import { recordsAtPrefix } from './roleplay-storage.js';
import { completedAssistantReceiptForTurn, linkedPlayerMessages, refusedBeforeFirstStep } from './roleplay-context.js';
import { createWorldlineSurface, createWorldlineNativeHistory } from './roleplay-worldline-surface.js';
import { isUnpublishedFailedPlayerReservation } from './roleplay-worldline-player-save.js';
import { activeOpeningSource } from './roleplay-import.js';
import { tavernSourceOwnedRecordKeysV1 } from './roleplay-tavern-source-inheritance-data.js';
import { createSelectedHistoryReader } from '../memory/memory-history.js';
import { provenImportPreludeAssistants } from './tavern-task-retirement.js';
export { assertBranchSession } from './roleplay-worldline-surface.js';
export function createRoleplayWorldlines(deps) {
    const { ctx } = deps;
    const { safeId, keyOf, sha256, T, eventsOf, isCompletedTurnEnd, surfaceEvents, surfaceEntries, textOf, cloneBranchRecord, internalTaskSeqs, importActiveKey, resolveRoleplaySession, isRoleplaySession, ensureState, ensureBranch, flushEdits, durableSeq, canonicalAssistantForTurn, } = deps;
    const forkGroupKey = (groupId) => `fork-group-${safeId(groupId)}`;
    const forkOperationKey = (operationId) => {
        const id = typeof operationId === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(operationId) ? operationId : safeId(operationId);
        return `fork-op-${id}`;
    };
    const forkAnchorKey = (sessionId, messageId) => keyOf(sessionId, `fork-anchor-${sha256(messageId).slice(0, 24)}`);
    const forkPendingKey = (sessionId, groupId) => keyOf(sessionId, `fork-pending-${safeId(groupId)}`);
    const assistantGroupId = (sessionId, messageId, contract) => `g-${sha256(`${sessionId}\0${messageId}${contract ? '\0' + contract : ''}`).slice(0, 32)}`;
    const recoveryGroupId = (sessionId, userSeq) => `g-recovery-${sha256(`${sessionId}\0${userSeq}`).slice(0, 32)}`;
    const forkAnchorLockKey = (anchor) => {
        const sourceId = String(anchor?.sourceSessionId ?? '');
        const messageId = String(anchor?.sourceAssistantMessageId ?? '');
        return `anchor:${sourceId}:${sha256(messageId).slice(0, 24)}`;
    };
    const forkGroupLockKey = (groupId) => {
        const group = hydrateForkGroup(T.branch.get(forkGroupKey(groupId)));
        return group?.anchor ? forkAnchorLockKey(group.anchor) : `group:${safeId(groupId)}`;
    };
    const forkMutationLocks = new Map();
    const nativeHistory = createWorldlineNativeHistory(deps), nativeMessages = nativeHistory.read;
    async function withForkMutationLock(key, work) {
        const prior = forkMutationLocks.get(key) ?? Promise.resolve();
        let release;
        const gate = new Promise((resolveGate) => { release = resolveGate; });
        const queued = prior.catch(() => { }).then(() => gate);
        forkMutationLocks.set(key, queued);
        await prior.catch(() => { });
        try {
            return await work();
        }
        finally {
            release();
            if (forkMutationLocks.get(key) === queued)
                forkMutationLocks.delete(key);
        }
    }
    function visibleSeqSet(session) {
        const nodes = session?.surface?.nodes;
        return nodes && typeof nodes[Symbol.iterator] === 'function'
            ? new Set(Array.from(nodes, Number).filter(Number.isSafeInteger))
            : new Set();
    }
    function assistantMessageId(event) {
        const value = event?.data?.message?.id ?? event?.data?.messageId;
        return value === undefined || value === null ? '' : String(value);
    }
    function completedTurns(session) {
        return new Set(eventsOf(session)
            .filter(isCompletedTurnEnd)
            .map((event) => Number(event.data?.turn))
            .filter(Number.isSafeInteger));
    }
    function turnForEvent(session, event) {
        const limit = Number(event?.seq);
        if (!Number.isSafeInteger(limit))
            return null;
        for (let index = Math.min(limit, eventsOf(session).length - 1); index >= 0; index -= 1) {
            const candidate = eventsOf(session)[index];
            if (candidate?.type === 'turn/start' && Number.isSafeInteger(Number(candidate.data?.turn))) {
                return Number(candidate.data?.turn);
            }
        }
        return null;
    }
    /** A regenerated answer owns only the registered child submission. Later
     * turns in that child are ordinary generations, even for identical text. */
    function isRegenerationRequest(sessionId, requestId, openingId) {
        if (openingId)
            return T.branch.get(forkOperationKey(openingId))?.kind === 'opening-regenerate';
        if (!requestId)
            return false;
        for (const [, pending] of T.branch.entriesPrefix?.(keyOf(sessionId, 'fork-pending-')) ?? []) {
            if (!pending || pending.requestId !== requestId)
                continue;
            const operation = T.branch.get(forkOperationKey(pending.operationId));
            if (operation?.childSessionId === sessionId && operation.kind === 'regenerate')
                return true;
        }
        return false;
    }
    // The inbox is the only durable player address on a pre-message refusal.
    // Later submissions (even with identical text) have a different RPC id.
    function refusedForkRequest(session, requestId) {
        const events = eventsOf(session), seed = session.inheritedEventCount ?? 0;
        let end, step;
        for (let index = events.length - 1; index >= seed; index--) {
            const event = events[index];
            if (event.type === 'turn/end')
                end = event;
            else if (event.type === 'step/start')
                step = event;
            else if (event.type === 'turn/start') {
                const link = event.data?.nativeInputLink;
                if (link && linkedPlayerMessages(events, link).some(message => message.source?.rpcId === requestId)) {
                    return end?.data?.turn === event.data?.turn && refusedBeforeFirstStep(end, step);
                }
                end = undefined;
                step = undefined;
            }
        }
        return false;
    }
    function requestUserEvent(session, requestId) {
        if (typeof requestId !== 'string' || !requestId)
            return null;
        return surfaceEvents(session).findLast((event) => event?.type === 'user/message' &&
            event.data?.source?.kind === 'user' &&
            String(event.data?.source?.rpcId ?? '') === requestId) ?? null;
    }
    function currentSurfaceUserBefore(session, assistantEvent, surface = surfaceEvents(session)) {
        const assistantIndex = surface.findIndex((event) => Number(event?.seq) === Number(assistantEvent?.seq));
        if (assistantIndex < 0)
            return null;
        for (let index = assistantIndex - 1; index >= 0; index -= 1) {
            const event = surface[index];
            if (event?.type !== 'user/message' || event.data?.source?.kind !== 'user')
                continue;
            const text = textOf(event.data?.content);
            // This becomes the canonical player variant; normalization here would
            // turn a later state read into an edit of the original Native input.
            // An attachment-only input is still a boundary between player turns.
            return text.trim() ? { event, text } : null;
        }
        return null;
    }
    function hydrateForkGroup(value) {
        if (!value || typeof value !== 'object')
            return null;
        // Legacy records are repaired on this clone; retain unknown durable fields
        // and the runtime checks below even as the internal contracts become typed.
        const group = cloneBranchRecord(value);
        group.schemaVersion = 2;
        group.members = Array.isArray(group.members) ? group.members : [];
        group.playerVariants = group.playerVariants && typeof group.playerVariants === 'object' && !Array.isArray(group.playerVariants)
            ? group.playerVariants
            : {};
        const ordered = [...group.members].sort((a, b) => Number(a?.ordinal) - Number(b?.ordinal));
        let nextPlayerOrdinal = 1;
        let inheritedVariant = `${group.groupId}:player:1`;
        const ordinalByVariant = new Map();
        for (const [index, member] of ordered.entries()) {
            const startsNewPlayerVariant = index > 0 && (member.kind === 'edit' || member.kind === 'player-edit' || member.kind === 'player-edit-send');
            if (!member.playerVariantId) {
                if (startsNewPlayerVariant)
                    inheritedVariant = `${group.groupId}:player:${++nextPlayerOrdinal}`;
                member.playerVariantId = inheritedVariant;
            }
            if (!ordinalByVariant.has(member.playerVariantId)) {
                const preferred = Number(member.playerOrdinal);
                const ordinal = Number.isSafeInteger(preferred) && preferred > 0
                    ? preferred
                    : ordinalByVariant.size + 1;
                ordinalByVariant.set(member.playerVariantId, ordinal);
            }
            member.playerOrdinal = ordinalByVariant.get(member.playerVariantId);
            nextPlayerOrdinal = Math.max(nextPlayerOrdinal, Number(member.playerOrdinal) || 1);
            const variant = group.playerVariants[member.playerVariantId];
            if (!variant || typeof variant !== 'object') {
                group.playerVariants[member.playerVariantId] = {
                    text: String(member.promptText ?? group.anchor?.promptText ?? ''),
                    revision: Math.max(1, Number(member.playerTextRevision) || 1),
                    updatedAt: Number(member.editedAt ?? member.createdAt ?? group.updatedAt ?? Date.now()),
                };
            }
            member.playerTextRevision = Math.max(1, Number(member.playerTextRevision) || Number(group.playerVariants[member.playerVariantId]?.revision) || 1);
            if (member.playerAppliedRevision === undefined && member.userMessageId) {
                member.playerAppliedRevision = member.playerTextRevision;
            }
            if (!member.userMessageId && member.sessionId === group.rootSessionId) {
                member.userMessageId = String(group.anchor?.sourceUserMessageId ?? '') || null;
                member.userSeq = Number.isSafeInteger(Number(group.anchor?.sourceUserSeq))
                    ? Number(group.anchor.sourceUserSeq)
                    : null;
            }
        }
        group.members = ordered;
        return group;
    }
    function sessionLineageIds(session) {
        const ids = [];
        let current = session;
        for (let depth = 0; current && depth < 64; depth += 1) {
            ids.push(current.id);
            const parentId = current.header?.parentSession;
            if (!parentId)
                break;
            current = ctx.sessions.get(parentId);
        }
        return ids;
    }
    function scopedForkGroupRows(subjects) {
        const operations = deps.forkGroupOperations?.(subjects);
        if (!operations || !T.branch.keysPrefix)
            return undefined;
        const candidates = new Set();
        const add = (groupId) => {
            if (typeof groupId === 'string' && groupId)
                candidates.add(forkGroupKey(groupId));
        };
        const touched = new Set();
        function scopedPointers(subject) {
            if (touched.has(subject))
                return;
            touched.add(subject);
            for (const key of T.branch.keysPrefix(keyOf(subject, 'fork-anchor-')))
                add(T.branch.get(key)?.groupId);
            const pending = keyOf(subject, 'fork-pending-');
            for (const key of T.branch.keysPrefix(pending))
                add(key.slice(pending.length));
        }
        for (const sid of subjects)
            scopedPointers(sid);
        for (const operationId of operations) {
            const operation = T.branch.get(forkOperationKey(operationId)), anchor = operation?.anchor;
            if (!operation || !anchor)
                continue;
            if (operation.groupId) {
                add(operation.groupId);
                continue;
            }
            // A group and its member can be durable before the pointer or operation
            // ACK. The registered source address also covers a reused parent group.
            const { sourceSessionId, sourceUserSeq, sourceAssistantMessageId } = anchor;
            if (!sourceSessionId)
                continue;
            scopedPointers(sourceSessionId);
            if (anchor.recoveryOnly && typeof sourceUserSeq === 'number')
                add(recoveryGroupId(sourceSessionId, sourceUserSeq));
            if (sourceAssistantMessageId) {
                add(assistantGroupId(sourceSessionId, sourceAssistantMessageId));
                add(assistantGroupId(sourceSessionId, sourceAssistantMessageId, anchor.openingOnly ? 'opening' : 'ordinary'));
            }
        }
        return [...candidates].map(key => [key, T.branch.get(key)]);
    }
    function buildForkLookupIndex(session) {
        const lineageIds = sessionLineageIds(session), lineage = new Set(lineageIds);
        const groups = [];
        const load = () => recordsAtPrefix(T.branch, 'fork-group-');
        const keys = deps.forkGroupKeys?.(lineageIds, load, scopedForkGroupRows, T.branch.keys ? () => T.branch.keys() : undefined);
        const rows = keys ? keys.map(key => [key, T.branch.get(key)]) : scopedForkGroupRows(lineageIds) ?? load();
        for (const [, raw] of rows) {
            // Hydration clones all player variants. Unrelated conversations cannot
            // participate in this session's pointer recovery or failure navigation.
            if (!lineage.has(raw?.rootSessionId) && !lineage.has(raw?.anchor?.sourceSessionId) &&
                !(Array.isArray(raw?.members) && raw.members.some(member => lineage.has(member?.sessionId) || lineage.has(member?.returnSessionId))))
                continue;
            const group = hydrateForkGroup(raw);
            if (!group)
                continue;
            groups.push(group);
        }
        return { groups };
    }
    function forkPointerFor(session, messageId, lookup = null, openingOnly, retry) {
        const lineage = sessionLineageIds(session);
        for (const sessionId of lineage) {
            const pointer = T.branch.get(forkAnchorKey(sessionId, messageId));
            if (!pointer?.groupId)
                continue;
            if (openingOnly === undefined)
                return pointer;
            const group = T.branch.get(forkGroupKey(pointer.groupId));
            if (group && (group.anchor?.openingOnly === true) === openingOnly)
                return pointer;
        }
        // Recover an interrupted group-to-pointer write from the same ledger,
        // with or without a supplied lookup. One assistant can anchor both
        // contracts; default assistant navigation retains the opening siblings.
        const groups = (lookup ?? buildForkLookupIndex(session)).groups;
        for (const sessionId of lineage) {
            const hasMember = (candidate) => candidate.members?.some(member => (openingOnly !== undefined || !member.deleted)
                && member.sessionId === sessionId && member.assistantMessageId === messageId);
            const group = openingOnly === undefined
                ? groups.find(candidate => candidate.anchor?.openingOnly === true && hasMember(candidate))
                    ?? groups.find(hasMember)
                : groups.find(candidate => (candidate.anchor?.openingOnly === true) === openingOnly && hasMember(candidate));
            // Typed recovery retains tombstones for the owning action's deletion
            // decision; ordinary edits must not bypass it through opening navigation.
            if (group)
                return { groupId: group.groupId, recovered: true };
        }
        // A post-story failure can leave the text visible without publishing a
        // reply member. Only registration can reuse its original request's group.
        if (retry) {
            const group = groups.find(item => !item.anchor?.openingOnly && item.members.some(retry));
            if (group)
                return { groupId: group.groupId, recovered: true };
        }
        return null;
    }
    function groupMemberForSession(group, session, messageId, { includeDeleted = false } = {}) {
        for (const sessionId of sessionLineageIds(session)) {
            const member = group?.members?.find((item) => (includeDeleted || !item.deleted) && item.sessionId === sessionId && item.assistantMessageId === messageId);
            if (member)
                return member;
        }
        return null;
    }
    function locateForkTarget(session, requestedMessageId) {
        const events = eventsOf(session);
        const wanted = String(requestedMessageId ?? '');
        const surface = surfaceEvents(session);
        const currentAssistant = surface.findLast((event) => event?.type === 'assistant/message' && assistantMessageId(event) === wanted);
        let assistantIndex = currentAssistant ? Number(currentAssistant.seq) : -1;
        if (assistantIndex < 0) {
            for (let index = events.length - 1; index >= 0; index -= 1) {
                const event = events[index];
                if (event?.type === 'assistant/message' && assistantMessageId(event) === wanted) {
                    assistantIndex = index;
                    break;
                }
            }
        }
        if (assistantIndex < 0)
            throw new Error('目标回复不存在或尚未落盘');
        if (internalTaskSeqs(session).has(assistantIndex))
            throw Object.assign(new Error('该消息属于系统维护，请从对应剧情正文重新生成'), { code: 'ROLEPLAY_NOT_STORY' });
        const assistant = events[assistantIndex];
        // 正常回复的玩家输入与 assistant 在同一 turn；兼容旧版 /regenerate
        // 产生的“仅插件 steering、没有玩家消息”的伪分支：向前回溯最近一次真实
        // 玩家输入，并从那一轮之前重新建立原生分支。
        const assistantTurn = Number(assistant.data?.turn);
        let user = currentSurfaceUserBefore(session, assistant, surface);
        if (!user) {
            for (let index = assistantIndex - 1; index >= 0; index--) {
                const event = events[index];
                if (event?.type !== 'user/message' || event.data?.source?.kind !== 'user')
                    continue;
                user = { event, text: textOf(event.data?.content) };
                break;
            }
        }
        if (!user?.text.trim())
            throw new Error('找不到可重发的玩家消息文本，请重新输入并添加所需附件');
        const userIndex = Number(user.event.seq);
        let turnStartIndex = userIndex;
        while (turnStartIndex >= 0 && events[turnStartIndex]?.type !== 'turn/start')
            turnStartIndex--;
        const sourceTurn = Number(events[turnStartIndex]?.data?.turn ?? assistantTurn);
        if (sourceTurn !== assistantTurn) {
            // Old steering-only regenerations can follow a completed player turn.
            // A later continuation never consumes a failed child's registered RPC.
            let ending;
            for (let index = userIndex + 1; index < assistantIndex; index++) {
                const event = events[index];
                if (event?.type === 'turn/end' && Number(event.data?.turn) === sourceTurn)
                    ending = event;
            }
            if (!ending || !isCompletedTurnEnd(ending))
                throw new Error('不能从后续回复重发上一轮未完成的玩家消息');
        }
        let previousTurnEndSeq = null;
        for (let index = turnStartIndex - 1; index >= 0; index -= 1) {
            if (events[index]?.type === 'turn/end') {
                previousTurnEndSeq = Number(events[index].seq);
                break;
            }
        }
        return {
            sourceSessionId: session.id,
            sourceAssistantMessageId: wanted,
            sourceAssistantSeq: Number(assistant.seq),
            sourceAssistantTurn: assistantTurn,
            sourceUserMessageId: String(user.event.data?.id ?? ''),
            sourceUserSeq: Number(user.event.seq),
            sourceTurn,
            previousTurnEndSeq,
            // Native fork includes inter-turn metadata through (but not including)
            // the next turn/start, not only the turn/end event itself.
            expectedSeedLength: previousTurnEndSeq === null ? 0 : (() => {
                let cut = previousTurnEndSeq + 1;
                while (cut < events.length && events[cut]?.type !== 'turn/start')
                    cut += 1;
                return cut;
            })(),
            promptText: user.text,
        };
    }
    function locateProgrammaticOpeningTarget(session, requestedMessageId, requestedSeq) {
        const events = eventsOf(session);
        const messageId = String(requestedMessageId ?? '');
        const matched = requestedSeq === undefined ? events.filter(item => item.type === 'assistant/message'
            && assistantMessageId(item) === messageId) : [];
        const seq = durableSeq(requestedSeq === undefined && matched.length === 1 ? matched[0].seq : requestedSeq);
        const event = seq === null ? null : events.find(item => Number(item.seq) === seq);
        const source = event?.data?.message?.source;
        const turn = Number(event?.data?.turn);
        const originalOpening = source?.kind === 'programmatic' && source.schemaVersion === 1
            && source.producer === 'dsh-nexttavern' && typeof source.origin === 'string'
            && /^card-opening:[a-zA-Z0-9_-]{1,64}$/.test(source.origin)
            && typeof source.operationId === 'string' && !!source.operationId;
        const pointer = source?.kind === 'model' ? forkPointerFor(session, messageId, null, true) : null;
        const group = pointer?.groupId ? hydrateForkGroup(T.branch.get(forkGroupKey(pointer.groupId))) : null;
        const generatedMember = group?.members.find(member => !member.deleted && member.sessionId === session.id
            && member.assistantMessageId === messageId && Number(member.assistantSeq) === seq);
        const generatedOpening = source?.kind === 'model' && group?.anchor?.openingOnly === true && !!generatedMember;
        const active = activeOpeningSource(T.branch, session.id);
        const inheritedSource = generatedOpening ? group?.anchor.openingSource : null;
        const openingImportId = originalOpening ? String(source.origin).slice('card-opening:'.length)
            : inheritedSource?.importId;
        const sourceMatches = !!active && active.importId === openingImportId
            && (!inheritedSource || (inheritedSource.normalizedSha256 === active.normalizedSha256
                && inheritedSource.transactionId === active.transactionId));
        const importPrelude = provenImportPreludeAssistants(session, active);
        const selected = createSelectedHistoryReader(events, session.surface?.nodes ?? [], id => deps.archivedMessage?.(session, id));
        if (!messageId || event?.type !== 'assistant/message' || assistantMessageId(event) !== messageId
            || (!originalOpening && !generatedOpening) || !sourceMatches
            || !Number.isSafeInteger(turn) || turn < 1
            || !events.some(item => item.type === 'turn/start' && Number(item.data?.turn) === turn
                && Number(item.seq) < seq)
            || surfaceEntries(session).some(item => item.kind === 'assistant'
                && Number(item.seq) < seq && !importPrelude.has(item.seq))
            || events.some(item => item.type === 'user/message' && item.data?.source?.kind === 'user'
                && Number(item.seq) <= seq && turnForEvent(session, item) === turn)
            || !events.some(item => item.type === 'turn/end' && Number(item.data?.turn) === turn
                && item.data?.reason?.kind === 'completed')
            || seq === null || !selected(seq)) {
            throw Object.assign(new Error('目标不是可重新生成的首条程序开场'), { code: 'ROLEPLAY_NOT_STORY' });
        }
        return {
            sourceSessionId: session.id,
            sourceAssistantMessageId: messageId,
            sourceAssistantSeq: seq,
            sourceAssistantTurn: turn,
            sourceTurn: turn,
            previousTurnEndSeq: null,
            expectedSeedLength: 0,
            promptText: '',
            openingOnly: true,
            openingSource: (() => {
                const program = deps.readProgramOpeningTarget?.(session, event);
                if (program) {
                    if (program.seq !== seq || program.turn !== turn || program.messageId !== messageId
                        || program.operationId !== (originalOpening ? source.operationId : generatedMember?.operationId)
                        || recordSha256(program.source) !== recordSha256(active)
                        || sha256(program.renderedText) !== program.renderedSha256)
                        throw Object.assign(new Error('开场来源或原始消息已变化；暂不能重新生成'), { code: 'ROLEPLAY_SOURCE_CHANGED' });
                    return { schemaVersion: 1, importId: active.importId,
                        normalizedSha256: active.normalizedSha256, transactionId: active.transactionId,
                        renderedText: program.renderedText, renderedSha256: program.renderedSha256,
                        ...program.candidate ? { candidate: program.candidate } : {} };
                }
                const stored = T.branch.get(keyOf(session.id, `opening-choice-${active.importId}`));
                if (stored?.schemaVersion === 7)
                    throw Object.assign(new Error('开场来源或原始消息已变化；暂不能重新生成'), { code: 'ROLEPLAY_SOURCE_CHANGED' });
                if (generatedOpening)
                    return inheritedSource;
                const versioned = stored?.schemaVersion === 3 || stored?.schemaVersion === 4;
                const intent = versioned ? deps.readOpeningIntent?.(stored.source) : stored;
                if (versioned && (!intent || intent.status !== 'completed')) {
                    throw Object.assign(new Error('开场来源或原始消息已变化；暂不能重新生成'), { code: 'ROLEPLAY_SOURCE_CHANGED' });
                }
                // New schemas use the selection owner's verified projection. A raw
                // completed row is not source, native durability or numerical authority.
                const selected = !!intent && [2, 3, 4].includes(intent.schemaVersion) && intent.status === 'completed'
                    && intent.sessionId === session.id && intent.operationId === source.operationId
                    && intent.messageId === messageId && intent.source?.importId === active.importId
                    && intent.source?.normalizedSha256 === active.normalizedSha256
                    && intent.source.transactionId === active.transactionId
                    && typeof intent.renderedText === 'string'
                    && sha256(intent.renderedText) === intent.renderedSha256;
                return { schemaVersion: 1, importId: active.importId,
                    normalizedSha256: active.normalizedSha256, transactionId: active.transactionId,
                    ...(selected ? { renderedText: intent.renderedText, renderedSha256: intent.renderedSha256,
                        candidate: { index: intent.index, sourcePointer: intent.sourcePointer, sourceSha256: intent.sourceSha256 } } : {}) };
            })(),
        };
    }
    async function copyStaticBranchConfig(sourceId, childId) {
        const sourcePrefix = `${sourceId}__`;
        const childPrefix = `${childId}__`;
        for (const table of [T.cards, T.worldbook, T.rules, T.opening]) {
            for (const [key, value] of recordsAtPrefix(table, sourcePrefix)) {
                if (value) {
                    await table.put(childPrefix + key.slice(sourcePrefix.length), cloneBranchRecord(value));
                }
            }
        }
        const settings = T.branch.get(keyOf(sourceId, 'settings'));
        if (settings)
            await T.branch.put(keyOf(childId, 'settings'), cloneBranchRecord(settings));
        const statusSpec = T.status.get(keyOf(sourceId, 'spec'));
        if (statusSpec)
            await T.status.put(keyOf(childId, 'spec'), cloneBranchRecord(statusSpec));
        const activeImport = T.branch.get(importActiveKey(sourceId));
        if (activeImport) {
            await T.branch.put(importActiveKey(childId), {
                ...cloneBranchRecord(activeImport),
                inheritedFrom: sourceId,
                sourceRecordSessionId: activeImport.sourceRecordSessionId ?? sourceId,
            });
        }
    }
    async function bootstrapChildBranch(operation, child) {
        const source = await resolveRoleplaySession(operation.anchor.sourceSessionId);
        if (!source || !child || !isRoleplaySession(child)) {
            throw new Error('源会话或新分支不是可用的角色扮演会话');
        }
        if (child.id === source.id)
            throw new Error('新分支不能复用源会话');
        const isNativeFork = child.header?.parentSession === source.id;
        const isFreshFirstTurn = !child.header?.parentSession && operation.anchor.previousTurnEndSeq === null;
        if (!isNativeFork && !isFreshFirstTurn)
            throw new Error('新会话与分支锚点不匹配');
        if (isNativeFork) {
            const expectedSeedLength = Number(operation.anchor.expectedSeedLength ?? (Number(operation.anchor.previousTurnEndSeq) + 1));
            const actualSeedLength = Number(child.inheritedEventCount);
            if (!Number.isSafeInteger(expectedSeedLength) || !Number.isSafeInteger(actualSeedLength)
                || actualSeedLength !== expectedSeedLength) {
                throw new Error('新分支的 seed 边界与操作锚点不一致');
            }
        }
        if (isFreshFirstTurn) {
            const setupOnly = new Set([
                'session/end-seed', 'session/title', 'model/selection', 'agent-preset/selected',
                'permission/preset', 'sandbox/mode', 'approval/policy',
            ]);
            if (eventsOf(child).some((event) => !setupOnly.has(event?.type)) || (child.surface?.nodes?.length ?? 0) > 0) {
                throw new Error('首轮分支必须从空白会话创建');
            }
            const owned = deps.ownsReservation?.(child.id, source.id, operation.operationId);
            // The catalog reserves this exact fresh child before Native creates it.
            // Uncatalogued legacy registrations still resolve membership from storage.
            const existingMembership = owned !== undefined ? !owned : [...T.branch.entries()].some(([key, value]) => {
                if (key === forkOperationKey(operation.operationId))
                    return false;
                if (tavernSourceOwnedRecordKeysV1(child.id).has(key))
                    return false;
                return value && typeof value === 'object' && (value.childSessionId === child.id ||
                    value.sessionId === child.id ||
                    value.members?.some?.((member) => member?.sessionId === child.id));
            });
            if (existingMembership)
                throw new Error('首轮分支会话已经绑定其他分支操作');
            const sourceBinding = await deps.sourceInheritance?.applyPreparedSourceInheritance(child.id);
            if (!sourceBinding)
                await copyStaticBranchConfig(source.id, child.id);
            const openingSource = operation.anchor.openingSource;
            if (openingSource?.renderedText && openingSource.renderedSha256
                && sha256(openingSource.renderedText) === openingSource.renderedSha256) {
                await T.branch.put(keyOf(child.id, 'opening-reference'), cloneBranchRecord(openingSource));
            }
            const readyMetadata = {
                createdAt: Date.now(), lastTurn: 0, lastSeq: -1,
                freshBranchFrom: source.id, inheritedAtSeedLength: 0,
            };
            if (sourceBinding)
                await deps.sourceInheritance.publishSourceInheritanceReady(child.id, readyMetadata);
            else
                await T.branch.put(keyOf(child.id, 'meta'), readyMetadata);
            deps.sourceInheritance?.assertSourceInheritanceReady(child.id);
            ensureState(child.id).branchReady = true;
        }
        else {
            await ensureBranch(child, operation.kind === 'prepare-clean-branch' || operation.kind === 'opening-variant' ? undefined :
                { cadenceAnchorSeq: operation.anchor.sourceUserSeq, cadenceTurn: operation.anchor.sourceTurn });
        }
        await deps.commitDerivedBasis?.(operation, child);
        return source;
    }
    async function registerNativeFork(operation, child, lockAttempt = 0) {
        const messageId = operation.anchor.sourceAssistantMessageId;
        const openingOnly = operation.anchor.openingOnly === true;
        const selectRegistrationGroup = (source) => {
            const { sourceUserSeq, sourceUserMessageId, sourceTurn, sourceAssistantTurn } = operation.anchor;
            const user = !openingOnly && sourceUserSeq !== undefined && sourceAssistantTurn === sourceTurn
                ? eventsOf(source)[sourceUserSeq] : undefined;
            const rpc = user?.type === 'user/message' && user.data?.id === sourceUserMessageId
                ? user.data?.source?.rpcId : undefined;
            const retry = rpc ? (member) => member.sessionId === source.id && member.requestId === rpc
                && isUnpublishedFailedPlayerReservation(member) : undefined;
            const pointer = forkPointerFor(source, messageId, null, openingOnly, retry);
            let groupId = pointer?.groupId ?? assistantGroupId(source.id, messageId);
            let group = hydrateForkGroup(T.branch.get(forkGroupKey(groupId)));
            if (group && (group.anchor.openingOnly === true) !== openingOnly) {
                // Preserve the occupied contract and its failed history. Both groups
                // derive from the same canonical anchor and share its mutation lock.
                const contract = openingOnly ? 'opening' : 'ordinary';
                groupId = assistantGroupId(group.anchor.sourceSessionId, group.anchor.sourceAssistantMessageId, contract);
                group = hydrateForkGroup(T.branch.get(forkGroupKey(groupId)));
            }
            return { groupId, group, interrupted: retry && group?.members.find(retry) };
        };
        const sourceHint = await resolveRoleplaySession(operation.anchor.sourceSessionId);
        const groupHint = sourceHint ? selectRegistrationGroup(sourceHint).group : null;
        // Once a reply belongs to a group, every descendant's messageId must use
        // the original group's anchor lock. Two simultaneous regenerations from
        // different child Sessions otherwise hold different locks and overwrite
        // the same member array.
        const lockKey = groupHint?.anchor
            ? forkAnchorLockKey(groupHint.anchor)
            : forkAnchorLockKey(operation.anchor);
        let retryWithCanonicalLock = false;
        const result = await withForkMutationLock(lockKey, async () => {
            const liveOperation = cloneBranchRecord(T.branch.get(forkOperationKey(operation.operationId)));
            if (liveOperation?.abortedAt || liveOperation?.state === 'aborted') {
                throw new Error('分支操作已被客户端撤销');
            }
            const source = await resolveRoleplaySession(operation.anchor.sourceSessionId);
            if (!source)
                throw new Error('源角色扮演会话不存在或无法恢复');
            const { groupId, group: selectedGroup, interrupted } = selectRegistrationGroup(source);
            let group = selectedGroup;
            const canonicalLockKey = group?.anchor ? forkAnchorLockKey(group.anchor) : lockKey;
            if (canonicalLockKey !== lockKey) {
                retryWithCanonicalLock = true;
                return null;
            }
            await bootstrapChildBranch(operation, child);
            if (!group) {
                group = {
                    schemaVersion: 2,
                    groupId,
                    rootSessionId: source.id,
                    anchor: operation.anchor,
                    members: [{
                            sessionId: source.id,
                            ordinal: 1,
                            kind: 'original',
                            promptText: operation.anchor.promptText,
                            userMessageId: operation.anchor.openingOnly ? null : operation.anchor.sourceUserMessageId,
                            userSeq: operation.anchor.openingOnly ? null : operation.anchor.sourceUserSeq,
                            playerVariantId: `${groupId}:player:1`,
                            playerOrdinal: 1,
                            assistantMessageId: messageId,
                            assistantSeq: operation.anchor.sourceAssistantSeq,
                            createdAt: Date.now(),
                            deleted: false,
                            pending: false,
                        }],
                    playerVariants: {
                        [`${groupId}:player:1`]: {
                            text: operation.anchor.promptText,
                            revision: 1,
                            updatedAt: Date.now(),
                        },
                    },
                    createdAt: Date.now(),
                    updatedAt: Date.now(),
                };
                // Group first, pointer second: an interrupted write can leave only a
                // deterministic orphan, which the same operation safely reuses.
                await T.branch.put(forkGroupKey(groupId), group);
            }
            // Recover the deterministic anchor pointer if a previous crash persisted
            // the group but stopped before the second write.  This is deliberately
            // idempotent and stays inside the same anchor lock.
            const anchorKey = forkAnchorKey(source.id, messageId);
            const anchorPointer = T.branch.get(anchorKey);
            const navigationPointer = openingOnly ? null : forkPointerFor(source, messageId);
            const navigationGroup = navigationPointer?.groupId ? T.branch.get(forkGroupKey(navigationPointer.groupId)) : null;
            // Ordinary player registration must not replace opening navigation.
            // Its own group remains recoverable through the contract-aware ledger.
            if (!interrupted && anchorPointer?.groupId !== groupId && (openingOnly || navigationGroup?.anchor?.openingOnly !== true)) {
                await T.branch.put(anchorKey, { groupId });
            }
            const existing = group.members.find((member) => member.operationId === operation.operationId);
            if (existing) {
                if (existing.sessionId !== child.id || String(existing.requestId ?? '') !== String(operation.requestId ?? '')) {
                    throw new Error('同一分支操作已登记到不同的会话或请求');
                }
                if (existing.pending) {
                    await T.branch.put(forkPendingKey(child.id, group.groupId), {
                        groupId: group.groupId,
                        ordinal: existing.ordinal,
                        operationId: operation.operationId,
                        requestId: operation.requestId,
                        createdAt: existing.createdAt,
                    });
                }
                const active = group.members.filter((member) => !member.deleted);
                return {
                    groupId: group.groupId,
                    ordinal: existing.ordinal,
                    total: active.length,
                    playerOrdinal: existing.playerOrdinal,
                    playerTotal: new Set(active.map((member) => member.playerVariantId)).size,
                };
            }
            const sourceMember = groupMemberForSession(group, source, messageId) ?? interrupted;
            const exactSourceMember = group.members.find((member) => member.sessionId === source.id && member.assistantMessageId === messageId);
            if (exactSourceMember?.deleted || interrupted?.deleted)
                throw new Error('当前回复版本已删除，不能从旧页面继续创建分支');
            if (!sourceMember)
                throw new Error('当前回复不属于这个分支组的活动版本，请刷新后重试');
            const ordinal = Math.max(0, ...group.members.map((member) => Number(member.ordinal) || 0)) + 1;
            const playerVariants = new Set(group.members.filter((member) => !member.deleted).map((member) => member.playerVariantId));
            const createsPlayerVariant = operation.kind === 'player-edit' || operation.kind === 'player-edit-send' || operation.kind === 'edit';
            const playerOrdinal = createsPlayerVariant
                ? Math.max(0, ...group.members.map((member) => Number(member.playerOrdinal) || 0)) + 1
                : Number(sourceMember?.playerOrdinal) || 1;
            const playerVariantId = createsPlayerVariant
                ? `${group.groupId}:player:${randomUUID()}`
                : String(sourceMember?.playerVariantId ?? `${group.groupId}:player:1`);
            if (createsPlayerVariant) {
                group.playerVariants[playerVariantId] = {
                    text: operation.promptText,
                    revision: 1,
                    updatedAt: Date.now(),
                };
            }
            else {
                const canonical = group.playerVariants[playerVariantId];
                if (canonical && String(canonical.text ?? '') !== String(operation.promptText ?? '')) {
                    throw new Error('玩家消息已在其他分支修改，请刷新后重新生成');
                }
            }
            const member = {
                operationId: operation.operationId,
                requestId: operation.requestId,
                ...(!group.anchor.openingOnly && operation.requestId ? { returnSessionId: operation.anchor.sourceSessionId } : {}),
                sessionId: child.id,
                ordinal,
                kind: operation.kind,
                promptText: operation.promptText,
                userMessageId: null,
                userSeq: null,
                playerVariantId,
                playerOrdinal,
                playerTextRevision: Number(group.playerVariants[playerVariantId]?.revision) || 1,
                playerAppliedRevision: 0,
                assistantMessageId: null,
                assistantSeq: null,
                createdAt: Date.now(),
                deleted: false,
                pending: true,
            };
            group.members.push(member);
            group.updatedAt = Date.now();
            await T.branch.put(forkGroupKey(group.groupId), group);
            await T.branch.put(forkPendingKey(child.id, group.groupId), {
                groupId: group.groupId,
                ordinal,
                operationId: operation.operationId,
                requestId: operation.requestId,
                createdAt: member.createdAt,
            });
            return {
                groupId: group.groupId,
                ordinal,
                total: group.members.filter((candidate) => !candidate.deleted).length,
                playerOrdinal,
                playerTotal: playerVariants.size + (createsPlayerVariant ? 1 : 0),
            };
        });
        if (retryWithCanonicalLock) {
            if (lockAttempt >= 4)
                throw new Error('分支组在并发登记期间持续变化，请重试');
            return registerNativeFork(operation, child, lockAttempt + 1);
        }
        return result;
    }
    function failedForkMembership(session, userEvent, lookup = buildForkLookupIndex(session)) {
        const requestId = String(userEvent?.data?.source?.rpcId ?? '');
        const matches = lookup.groups.flatMap(group => group.members.filter(member => member.sessionId === session.id)
            .map(member => ({ group, member })));
        const exact = matches.filter(({ member }) => (requestId && member.requestId === requestId) ||
            (userEvent?.data?.id && member.userMessageId === userEvent.data.id));
        if (exact.length === 1)
            return exact[0];
        // Some old forks used a different transport ID when submitting the first
        // post-seed input. Their explicit child membership is still authoritative
        // for navigation, but never binds an arbitrary later reply to that fork.
        const seed = durableSeq(session.inheritedEventCount);
        if (!session.header?.parentSession || seed === null)
            return null;
        const first = surfaceEvents(session).find(event => event.seq >= seed && event.type === 'user/message' && event.data?.source?.kind === 'user');
        if (first?.seq !== userEvent?.seq)
            return null;
        const unresolved = matches.filter(({ member }) => !member.assistantMessageId && (member.pending || member.failed) &&
            (!member.deleted || member.failed && member.failureReason !== '客户端放弃等待'));
        return unresolved.length === 1 ? unresolved[0] : null;
    }
    function isRecoverySourceMember(member, anchor, userEvent) {
        if (!member || member.sessionId !== anchor?.sourceSessionId)
            return false;
        if (Number.isSafeInteger(Number(anchor?.sourceUserSeq)) && Number(member.userSeq) === Number(anchor.sourceUserSeq))
            return true;
        if (anchor?.sourceUserMessageId && String(member.userMessageId ?? '') === String(anchor.sourceUserMessageId))
            return true;
        const requestId = String(userEvent?.data?.source?.rpcId ?? '');
        return Boolean(requestId && String(member.requestId ?? '') === requestId);
    }
    async function backfillRecoverySourceMember(anchor) {
        if (anchor.sourceUserSeq === undefined)
            return false;
        const source = await resolveRoleplaySession(anchor?.sourceSessionId);
        if (!source)
            return false;
        let recovery;
        try {
            recovery = locatePlayerRecoveryTarget(source, anchor.sourceUserSeq);
        }
        catch {
            return false;
        }
        if (!recovery
            || recovery.sourceSessionId !== anchor.sourceSessionId
            || Number(recovery.sourceUserSeq) !== Number(anchor.sourceUserSeq)
            || String(recovery.sourceUserMessageId ?? '') !== String(anchor.sourceUserMessageId ?? '')
            || String(recovery.promptText ?? '') !== String(anchor.promptText ?? ''))
            return false;
        const candidates = buildForkLookupIndex(source).groups
            .filter(value => value?.anchor?.recoveryOnly === true
            && value.anchor.sourceSessionId === anchor.sourceSessionId
            && Number(value.anchor.sourceUserSeq) === Number(anchor.sourceUserSeq));
        if (candidates.length !== 1)
            return false;
        const groupId = candidates[0].groupId;
        return withForkMutationLock(forkGroupLockKey(groupId), async () => {
            const group = hydrateForkGroup(T.branch.get(forkGroupKey(groupId)));
            const userEvent = userForkContext(source, anchor.sourceUserSeq).event;
            if (!group || group.members.some(member => isRecoverySourceMember(member, anchor, userEvent)))
                return false;
            const sameText = Object.entries(group.playerVariants)
                .find(([, variant]) => String(variant?.text ?? '') === String(recovery.promptText ?? ''));
            const playerVariantId = sameText?.[0] ?? `${groupId}:player:recovery-original:${randomUUID()}`;
            if (!sameText)
                group.playerVariants[playerVariantId] = { text: recovery.promptText, revision: 1, updatedAt: Date.now() };
            const playerOrdinal = sameText
                ? Math.max(1, ...group.members
                    .filter(member => member.playerVariantId === playerVariantId)
                    .map(member => Number(member.playerOrdinal) || 1))
                : Math.max(0, ...group.members.map(member => Number(member.playerOrdinal) || 0)) + 1;
            group.members.push({
                sessionId: anchor.sourceSessionId, ordinal: 0, kind: 'original', promptText: recovery.promptText,
                userMessageId: anchor.sourceUserMessageId, userSeq: anchor.sourceUserSeq,
                playerVariantId, playerOrdinal, playerTextRevision: 1, playerAppliedRevision: 1,
                assistantMessageId: null, assistantSeq: null, createdAt: Date.now(),
                deleted: false, pending: false, failed: true, failureReason: '原始失败轮次',
            });
            group.updatedAt = Date.now();
            await T.branch.put(forkGroupKey(groupId), group);
            return true;
        });
    }
    // Recovery navigation includes failed source anchors without assistant text.
    // Keep initial registration and idempotent retry counts on the same rule.
    function recoveryRegistrationResult(group, ordinal, playerOrdinal) {
        const activeMembers = group.members.filter(member => !member.deleted);
        return {
            groupId: group.groupId,
            ordinal,
            total: activeMembers.length,
            playerOrdinal,
            playerTotal: new Set(activeMembers.map(member => member.playerVariantId)).size,
        };
    }
    async function registerRecoveryFork(operation, child) {
        const anchor = operation.anchor;
        if (anchor.sourceUserSeq === undefined || !anchor.sourceUserMessageId) {
            throw new Error('失败轮次缺少真实玩家锚点');
        }
        const source = await resolveRoleplaySession(anchor.sourceSessionId);
        let recovery = null;
        if (source) {
            try {
                const current = locatePlayerRecoveryTarget(source, anchor.sourceUserSeq);
                if (current
                    && current.sourceSessionId === anchor.sourceSessionId
                    && Number(current.sourceUserSeq) === Number(anchor.sourceUserSeq)
                    && String(current.sourceUserMessageId ?? '') === String(anchor.sourceUserMessageId ?? '')
                    && String(current.promptText ?? '') === String(anchor.promptText ?? ''))
                    recovery = current;
            }
            catch { }
        }
        if (!source || !recovery)
            throw new Error('原始失败轮次已变更、删除或仍在运行，不能登记恢复分支');
        const sourceEvent = userForkContext(source, anchor.sourceUserSeq).event;
        const membership = source && recovery
            ? failedForkMembership(source, sourceEvent) : null;
        const lockKey = membership
            ? forkGroupLockKey(membership.group.groupId)
            : `recovery:${anchor.sourceSessionId}:${Number(anchor.sourceUserSeq)}`;
        return withForkMutationLock(lockKey, async () => {
            await bootstrapChildBranch(operation, child);
            const groupId = membership?.group.groupId ?? recoveryGroupId(anchor.sourceSessionId, anchor.sourceUserSeq);
            let group = hydrateForkGroup(T.branch.get(forkGroupKey(groupId)));
            const originalMember = (ordinal, playerVariantId, playerOrdinal) => ({
                sessionId: anchor.sourceSessionId,
                ordinal,
                kind: 'original',
                promptText: recovery.promptText,
                userMessageId: anchor.sourceUserMessageId,
                userSeq: anchor.sourceUserSeq,
                playerVariantId,
                playerOrdinal,
                playerTextRevision: 1,
                playerAppliedRevision: 1,
                assistantMessageId: null,
                assistantSeq: null,
                createdAt: Date.now(),
                deleted: false,
                pending: false,
                failed: true,
                failureReason: '原始失败轮次',
            });
            if (!group) {
                const playerVariantId = `${groupId}:player:1`;
                group = {
                    schemaVersion: 2,
                    groupId,
                    rootSessionId: anchor.sourceSessionId,
                    anchor,
                    members: [originalMember(1, playerVariantId, 1)],
                    playerVariants: { [playerVariantId]: { text: recovery.promptText, revision: 1, updatedAt: Date.now() } },
                    createdAt: Date.now(),
                    updatedAt: Date.now(),
                };
            }
            // Older recovery groups recorded only the replay child.  Add the source
            // only when the selected failure is still proven on its live surface;
            // ordinal zero places it before legacy entries without renumbering them.
            // `membership` is also proof that the current source is already a
            // member, even if an old record lost its request identity.  Do not add
            // a second ordinal-zero copy merely because it is not kind "original".
            const hasSource = Boolean(membership?.member) || group.members.some(member => isRecoverySourceMember(member, anchor, sourceEvent));
            if (!hasSource && recovery) {
                const sameText = Object.entries(group.playerVariants)
                    .find(([, variant]) => String(variant?.text ?? '') === String(recovery.promptText ?? ''));
                const playerVariantId = `${groupId}:player:recovery-original:${randomUUID()}`;
                const originalVariantId = sameText?.[0] ?? playerVariantId;
                if (!sameText)
                    group.playerVariants[originalVariantId] = { text: recovery.promptText, revision: 1, updatedAt: Date.now() };
                const originalPlayerOrdinal = sameText
                    ? Math.max(1, ...group.members
                        .filter(member => member.playerVariantId === originalVariantId)
                        .map(member => Number(member.playerOrdinal) || 1))
                    : Math.max(0, ...group.members.map(member => Number(member.playerOrdinal) || 0)) + 1;
                group.members.push(originalMember(0, originalVariantId, originalPlayerOrdinal));
            }
            const existing = group.members.find((member) => member.operationId === operation.operationId);
            if (existing) {
                if (!existing.deleted && recovery) {
                    group.updatedAt = Date.now();
                    await T.branch.put(forkGroupKey(groupId), group);
                }
                return recoveryRegistrationResult(group, existing.ordinal, existing.playerOrdinal);
            }
            const ordinal = Math.max(0, ...group.members.map((member) => Number(member.ordinal) || 0)) + 1;
            const previousMember = membership
                ? group.members.find(member => member.sessionId === source.id && member.ordinal === membership.member.ordinal)
                : null;
            if (previousMember?.failed && !previousMember.assistantMessageId)
                previousMember.deleted = false;
            const editsPlayer = operation.kind === 'player-edit' || operation.kind === 'player-edit-send' || operation.kind === 'edit';
            const original = group.members.find(member => isRecoverySourceMember(member, anchor, sourceEvent));
            const basePlayerVariantId = previousMember?.playerVariantId ?? original?.playerVariantId
                ?? Object.keys(group.playerVariants)[0] ?? `${groupId}:player:1`;
            const baseVariant = group.playerVariants[basePlayerVariantId];
            // A shared save can advance all published siblings while the failed
            // Native input remains available on its original line for recovery.
            const retainedFailure = !editsPlayer && previousMember && isUnpublishedFailedPlayerReservation(previousMember)
                && baseVariant?.currentSaveRef && baseVariant.schemaTaskEdit && baseVariant.text !== operation.promptText
                && !Object.hasOwn(baseVariant.schemaTaskEdit.targets, source.id) ? previousMember : undefined;
            const createsPlayerVariant = editsPlayer || !!retainedFailure;
            const playerVariantId = createsPlayerVariant ? `${groupId}:player:${randomUUID()}` : basePlayerVariantId;
            const playerOrdinal = createsPlayerVariant
                ? Math.max(0, ...group.members.map(member => Number(member.playerOrdinal) || 0)) + 1
                : Number(previousMember?.playerOrdinal ?? original?.playerOrdinal) || 1;
            if (createsPlayerVariant) {
                group.playerVariants[playerVariantId] = { text: operation.promptText, revision: 1, updatedAt: Date.now() };
                if (retainedFailure) {
                    retainedFailure.playerVariantId = playerVariantId;
                    retainedFailure.playerOrdinal = playerOrdinal;
                    retainedFailure.playerTextRevision = 1;
                }
            }
            else if (String(group.playerVariants[playerVariantId]?.text ?? '') !== String(operation.promptText ?? '')) {
                // Schema-v1 members can have neither promptText nor a stored player
                // variant.  The live, verified recovery source is then the only
                // evidence available to repair that empty slot.
                const legacyEmptyVariant = previousMember
                    && !String(previousMember.promptText ?? '').trim()
                    && !String(group.playerVariants[playerVariantId]?.text ?? '').trim()
                    && !group.playerVariants[playerVariantId]?.currentSaveRef;
                if (legacyEmptyVariant) {
                    group.playerVariants[playerVariantId] = { text: operation.promptText, revision: 1, updatedAt: Date.now() };
                }
                else {
                    throw new Error('原始玩家消息已在其他分支修改，请刷新后重新生成');
                }
            }
            group.members.push({
                operationId: operation.operationId,
                requestId: operation.requestId,
                returnSessionId: operation.anchor.sourceSessionId,
                sessionId: child.id,
                ordinal,
                kind: operation.kind,
                promptText: operation.promptText,
                userMessageId: null,
                userSeq: null,
                playerVariantId,
                playerOrdinal,
                playerTextRevision: 1,
                playerAppliedRevision: 0,
                assistantMessageId: null,
                assistantSeq: null,
                createdAt: Date.now(),
                deleted: false,
                pending: true,
            });
            group.updatedAt = Date.now();
            await T.branch.put(forkGroupKey(groupId), group);
            await T.branch.put(forkPendingKey(child.id, groupId), {
                groupId, ordinal, operationId: operation.operationId,
                requestId: operation.requestId, createdAt: Date.now(),
            });
            return recoveryRegistrationResult(group, ordinal, playerOrdinal);
        });
    }
    async function pendingOpeningCompletion(session, pending, group) {
        if (!group?.anchor?.openingOnly)
            return null;
        const member = group.members.find(item => item.sessionId === session.id
            && Number(item.ordinal) === Number(pending.ordinal) && item.operationId === pending.operationId);
        if (!member?.operationId || member.deleted || member.failed)
            return null;
        if (member.kind === 'opening-variant') {
            const completed = await deps.readOpeningVariantSettlement?.(session, member.operationId);
            return completed ? { ...completed, programOpening: true } : null;
        }
        const messageId = `opening-regenerate-${member.operationId}`;
        const candidate = eventsOf(session).find(event => event.type === 'assistant/message'
            && assistantMessageId(event) === messageId && event.data?.message?.source?.kind === 'model');
        if (!candidate)
            return null;
        const seq = Number(candidate.seq), turn = Number(candidate.data?.turn);
        const completed = eventsOf(session).some(event => event.type === 'turn/end'
            && Number(event.data?.turn) === turn && event.data?.reason?.kind === 'completed');
        if (!completed)
            return null;
        const proof = deps.readProgramOpeningSettlement?.(session, member.operationId, messageId);
        // A recognized program opening may have a completed Native turn while its
        // domain closure/ACK is still pending. It must never fall back to legacy.
        if (proof === null || proof !== undefined
            && (proof.messageId !== messageId || proof.seq !== seq || proof.turn !== turn))
            return null;
        return { messageId, seq, turn, programOpening: proof !== undefined };
    }
    // Reconciliation and turn-end cleanup can win in either order. Both use
    // the registered RPC, never the wording of a later manual continuation.
    function recordRefusal(member, requestId) {
        const operation = T.branch.get(forkOperationKey(member.operationId));
        if (member.requestId !== requestId || operation?.childSessionId !== member.sessionId
            || operation.requestId !== requestId || !operation.anchor)
            return false;
        member.failed = true;
        member.failedAt = Date.now();
        member.returnSessionId = operation.anchor.sourceSessionId;
        if (operation.anchor.sourceAssistantMessageId)
            member.returnAssistantMessageId = operation.anchor.sourceAssistantMessageId;
        member.failureReason = '分支在首次请求前停止，原回复已保留。';
        return true;
    }
    async function reconcileNativeFork(session, completedAssistant = null) {
        const prefix = `${session.id}__fork-pending-`;
        const pendingEntries = [...(T.branch.entriesPrefix?.(prefix) ?? T.branch.entries())]
            .filter(([key, value]) => key.startsWith(prefix) && value);
        if (!pendingEntries.length)
            return;
        for (const [pendingKey, pending] of pendingEntries) {
            const requestId = String(pending?.requestId ?? '');
            const openingGroup = hydrateForkGroup(T.branch.get(forkGroupKey(pending.groupId)));
            if (openingGroup?.anchor?.openingOnly) {
                const pendingIdentity = { groupId: pending.groupId, ordinal: pending.ordinal, operationId: pending.operationId };
                const completion = await pendingOpeningCompletion(session, pendingIdentity, openingGroup);
                if (completion) {
                    try {
                        await flushEdits(session);
                    }
                    catch {
                        continue;
                    }
                    await withForkMutationLock(forkGroupLockKey(pendingIdentity.groupId), async () => {
                        // Flush and lock admission both await other owners. Re-read their
                        // actual records and completed output rather than settling a stale
                        // early Native event before Core has closed its domain.
                        const livePending = T.branch.get(pendingKey);
                        if (!livePending || livePending.groupId !== pendingIdentity.groupId
                            || livePending.ordinal !== pendingIdentity.ordinal || livePending.operationId !== pendingIdentity.operationId)
                            return;
                        const group = hydrateForkGroup(T.branch.get(forkGroupKey(livePending.groupId)));
                        const current = await pendingOpeningCompletion(session, livePending, group);
                        const live = group?.members.find(item => item.sessionId === session.id
                            && Number(item.ordinal) === Number(livePending.ordinal) && item.operationId === livePending.operationId);
                        if (!group || !live || !current || current.messageId !== completion.messageId
                            || current.seq !== completion.seq || current.turn !== completion.turn
                            || current.programOpening !== completion.programOpening)
                            return;
                        if ((live.assistantMessageId && live.assistantMessageId !== current.messageId)
                            || (live.assistantSeq !== null && live.assistantSeq !== undefined && live.assistantSeq !== current.seq))
                            return;
                        if (live.pending) {
                            live.assistantMessageId = current.messageId;
                            live.assistantSeq = current.seq;
                            live.pending = false;
                            live.completedAt = Date.now();
                            group.updatedAt = Date.now();
                            await T.branch.put(forkGroupKey(group.groupId), group);
                        }
                        else if (live.assistantMessageId !== current.messageId || live.assistantSeq !== current.seq)
                            return;
                        // group.put can survive an anchor/cleanup failure. Only the same
                        // proven output may replay the tail; never replace another result.
                        await T.branch.put(forkAnchorKey(session.id, current.messageId), { groupId: group.groupId });
                        await T.branch.delete(pendingKey);
                    });
                }
                continue;
            }
            const userEvent = requestUserEvent(session, requestId);
            const turn = userEvent ? turnForEvent(session, userEvent) : null;
            const candidate = completedAssistant && Number(completedAssistant.data?.turn) === Number(turn)
                ? completedAssistant
                : turn === null ? null : completedAssistantReceiptForTurn(session, turn);
            const messageId = assistantMessageId(candidate);
            const userBeforeAssistant = userEvent && candidate && Number(userEvent.seq) < Number(candidate.seq);
            const refused = !userEvent && !!requestId && refusedForkRequest(session, requestId);
            if (refused || requestId && userBeforeAssistant && messageId) {
                await withForkMutationLock(forkGroupLockKey(pending.groupId), async () => {
                    const group = hydrateForkGroup(T.branch.get(forkGroupKey(pending.groupId)));
                    const member = group?.members?.find((item) => item.sessionId === session.id &&
                        Number(item.ordinal) === Number(pending.ordinal) &&
                        item.operationId === pending.operationId &&
                        String(item.requestId ?? '') === requestId);
                    if (!group || !member)
                        return;
                    if (member.deleted) {
                        await T.branch.delete(pendingKey);
                        return;
                    }
                    if (member.pending) {
                        if (refused) {
                            if (!recordRefusal(member, requestId))
                                return;
                        }
                        else if (userEvent && candidate) {
                            delete member.returnSessionId;
                            member.assistantMessageId = messageId;
                            member.assistantSeq = Number(candidate.seq);
                            member.userMessageId = String(userEvent.data?.id ?? '');
                            member.userSeq = Number(userEvent.seq);
                            member.playerAppliedRevision = Number(member.playerTextRevision) || 1;
                            member.completedAt = Date.now();
                        }
                        member.pending = false;
                        group.updatedAt = Date.now();
                        await T.branch.put(forkGroupKey(group.groupId), group);
                    }
                    // Crash recovery: group.put may have succeeded while the pointer and
                    // pending cleanup did not. Replaying those tail writes is idempotent.
                    // The failure handler may win the lock while a late Story receipt is
                    // in flight. A visible candidate alone does not publish a version.
                    const settledMessageId = member.assistantMessageId;
                    if (settledMessageId) {
                        await T.branch.put(forkAnchorKey(session.id, settledMessageId), { groupId: group.groupId });
                    }
                    await T.branch.delete(pendingKey);
                });
                continue;
            }
            // Pre-requestId pending records cannot be safely recovered after a
            // restart: a later ordinary turn must never be mistaken for this fork.
            if (!requestId) {
                await withForkMutationLock(forkGroupLockKey(pending.groupId), async () => {
                    const group = hydrateForkGroup(T.branch.get(forkGroupKey(pending.groupId)));
                    const member = group?.members?.find((item) => item.sessionId === session.id && Number(item.ordinal) === Number(pending.ordinal));
                    if (group && member?.pending) {
                        member.pending = false;
                        member.deleted = true;
                        member.failed = true;
                        member.failureReason = '旧版待处理分支缺少 requestId，已拒绝猜测绑定';
                        member.deletedAt = Date.now();
                        group.updatedAt = Date.now();
                        await T.branch.put(forkGroupKey(group.groupId), group);
                    }
                    await T.branch.delete(pendingKey);
                });
            }
        }
    }
    async function failPendingNativeFork(session, reason) {
        const prefix = `${session.id}__fork-pending-`;
        const pendingEntries = [...(T.branch.entriesPrefix?.(prefix) ?? T.branch.entries())]
            .filter(([key, value]) => key.startsWith(prefix) && value);
        for (const [pendingKey, pending] of pendingEntries) {
            await withForkMutationLock(forkGroupLockKey(pending.groupId), async () => {
                const group = hydrateForkGroup(T.branch.get(forkGroupKey(pending.groupId)));
                const member = group?.members?.find((item) => item.sessionId === session.id && Number(item.ordinal) === Number(pending.ordinal));
                if (group && member?.pending && !member.deleted) {
                    const requestId = pending.requestId;
                    if (!group.anchor.openingOnly && requestId && refusedForkRequest(session, requestId)) {
                        if (member.operationId !== pending.operationId || !recordRefusal(member, requestId))
                            return;
                    }
                    else {
                        member.failed = true;
                        // A failed child still needs its path back to the last selection.
                        member.failureReason = String(reason ?? '生成未完成').slice(0, 500);
                        member.failedAt = Date.now();
                    }
                    member.pending = false;
                    group.updatedAt = Date.now();
                    await T.branch.put(forkGroupKey(group.groupId), group);
                }
                await T.branch.delete(pendingKey);
            });
        }
    }
    async function nativeBranchGroupsFor(session, lookup = null) {
        await reconcileNativeFork(session);
        // Repair can change navigation. Refresh the caller's shared projection
        // snapshot here so player/deletion views reuse this same repaired ledger.
        const repaired = buildForkLookupIndex(session);
        if (lookup)
            lookup.groups = repaired.groups;
        else
            lookup = repaired;
        // A reservation without a reply has no pager. Expose both directions
        // without resuming a sibling or declaring an unresolved request failed.
        const links = [];
        for (const group of lookup.groups)
            for (const member of group.members) {
                if (member.deleted || group.anchor?.openingOnly || !member.pending && !member.failed)
                    continue;
                let from = member.returnSessionId, replyId = member.returnAssistantMessageId;
                // Older failures can lack both return fields. Reuse the registered
                // operation even after the pending row has been retired.
                if ((member.pending || isUnpublishedFailedPlayerReservation(member)) && member.operationId && member.requestId
                    && (!from || session.id === member.sessionId && !replyId)) {
                    const operation = T.branch.get(forkOperationKey(member.operationId));
                    if (operation?.childSessionId === member.sessionId && operation.requestId === member.requestId) {
                        from ??= operation.anchor?.sourceSessionId;
                        replyId ??= operation.anchor?.sourceAssistantMessageId;
                    }
                }
                if (!from)
                    continue;
                const link = { ordinal: member.ordinal, ...member.pending ? { pending: true } : {} };
                if (session.id === from)
                    links.push({ ...link, sessionId: member.sessionId, direction: 'child' });
                else if (session.id === member.sessionId) {
                    const removed = group.members.some(row => row.deleted && (row.sessionId === from
                        || replyId && row.assistantMessageId === replyId));
                    if (!removed)
                        links.push({ ...link, sessionId: from, direction: 'source' });
                }
            }
        lookup.interruptedBranchLinks = links.length ? links : undefined;
        const result = {};
        const inherited = [];
        lookup.inheritedAssistantMessageIds = inherited;
        if (!lookup.groups.length)
            return result;
        // Only ledger members can own a pager or inherited edit restriction.
        // Resolve both from the same repaired projection, including Chat rows
        // that are outside the model window after a compaction.
        const groups = new Map(lookup.groups.map(group => [group.groupId, group]));
        const selected = createSelectedHistoryReader(eventsOf(session), session.surface?.nodes ?? [], seq => deps.archivedMessage?.(session, seq));
        for (const event of forkAssistantEvents(session, lookup)) {
            const messageId = assistantMessageId(event);
            if (!messageId || !selected(event.seq))
                continue;
            const pointer = forkPointerFor(session, messageId, lookup);
            const group = pointer?.groupId ? groups.get(pointer.groupId) : undefined;
            if (!group)
                continue;
            const current = groupMemberForSession(group, session, messageId);
            if (!current)
                continue;
            if (current.sessionId !== session.id && !group.members.some(member => member.sessionId === session.id && member.assistantMessageId === messageId))
                inherited.push(messageId);
            // Assistant paging belongs to the currently selected player wording.
            // The durable group retains every player variant for navigation, while
            // this projection exposes only confirmed sibling replies to that variant.
            // Empty failed/pending reservations remain in the durable recovery group.
            const members = group.members.filter((member) => !member.deleted && !!member.assistantMessageId &&
                member.playerVariantId === current.playerVariantId);
            result[messageId] = {
                groupId: group.groupId,
                currentOrdinal: members.findIndex((member) => member === current) + 1,
                total: members.length,
                members: members.map((member, index) => ({
                    sessionId: member.sessionId,
                    ordinal: index + 1,
                    sourceOrdinal: member.ordinal,
                    kind: member.kind,
                    pending: member.pending === true,
                })),
            };
        }
        return result;
    }
    /** Fork permissions concern ledger members, not every ordinary reply. The
     * Native data owner resolves legacy IDs from its incremental raw index;
     * detached callers retain the original full-read recovery contract. */
    function forkAssistantEvents(session, lookup = null) {
        lookup ??= buildForkLookupIndex(session);
        const lineage = new Set(sessionLineageIds(session)), events = new Map(), located = new Set(), missing = new Set();
        const native = lookup.groups.length ? nativeMessages(session) : undefined;
        for (const group of lookup.groups)
            for (const member of group.members) {
                if (!member.sessionId || !lineage.has(member.sessionId) || !member.assistantMessageId)
                    continue;
                if (native) {
                    for (const event of native.raw('assistant', String(member.assistantMessageId)))
                        events.set(Number(event.seq), event);
                    continue;
                }
                const id = String(member.assistantMessageId), seq = member.assistantSeq, event = Number.isSafeInteger(seq) && Number(seq) >= 0 ? deps.eventAt?.(session, Number(seq)) : undefined;
                if (event?.type === 'assistant/message' && assistantMessageId(event) === id) {
                    events.set(Number(event.seq), event);
                    located.add(id);
                }
                else
                    missing.add(id);
            }
        // Multiple lineage members can describe the same inherited Native row.
        // One exact address join also resolves its older address-less descriptors.
        for (const id of located)
            missing.delete(id);
        if (missing.size)
            for (const event of eventsOf(session)) {
                if (event?.type === 'assistant/message' && missing.has(assistantMessageId(event)))
                    events.set(Number(event.seq), event);
            }
        return [...events.values()].sort((a, b) => Number(a.seq) - Number(b.seq));
    }
    /** Player denial reads only actual fork candidates. A member without an
     * assistant still owns its selected user; an inherited reply can instead be
     * preceded by a different selected player after a real replacement. */
    function forkPlayerEvents(session, lookup = null) {
        lookup ??= buildForkLookupIndex(session);
        if (!lookup.groups.length)
            return [];
        const native = nativeMessages(session);
        if (!native)
            return surfaceEvents(session).filter(event => event.type === 'user/message' && event.data?.source?.kind === 'user');
        const lineage = new Set(sessionLineageIds(session)), events = new Map();
        function user(id, seq) {
            if (typeof id === 'string')
                for (const event of native.raw('user', id)) {
                    const selected = native.visiblePlayer(Number(event.seq));
                    if (selected)
                        events.set(Number(selected.seq), selected);
                }
            else if (typeof seq === 'number') {
                const selected = native.visiblePlayer(seq);
                if (selected)
                    events.set(Number(selected.seq), selected);
            }
        }
        for (const group of lookup.groups) {
            if (lineage.has(group.anchor.sourceSessionId))
                user(group.anchor.sourceUserMessageId, group.anchor.sourceUserSeq);
            for (const member of group.members)
                if (member.sessionId && lineage.has(member.sessionId))
                    user(member.userMessageId, member.userSeq);
        }
        for (const assistant of forkAssistantEvents(session, lookup)) {
            const selected = native.playerBefore(Number(assistant.seq));
            if (selected)
                events.set(Number(selected.seq), selected);
        }
        return [...events.values()].sort((a, b) => native.playerOrder(Number(a.seq)) - native.playerOrder(Number(b.seq)));
    }
    function deletedBranchMessageIdsFor(session, lookup = null) {
        lookup ??= buildForkLookupIndex(session);
        const deleted = [];
        // Tombstones still revoke branches whose assistant anchors have left the
        // model window; those original Native messages remain in retained history.
        for (const event of forkAssistantEvents(session, lookup)) {
            const messageId = assistantMessageId(event);
            const pointer = forkPointerFor(session, messageId, lookup);
            const group = pointer?.groupId ? hydrateForkGroup(T.branch.get(forkGroupKey(pointer.groupId))) : null;
            const member = group?.members?.find((item) => item.sessionId === session.id && item.assistantMessageId === messageId);
            const lineageMember = groupMemberForSession(group, session, messageId, { includeDeleted: true });
            if (member?.deleted || (!member && lineageMember?.deleted))
                deleted.push(messageId);
        }
        return deleted;
    }
    // Native branch deletion is a navigation tombstone, not a surface rewrite.
    // Worker fences must consult that durable state as well as plot seq/hash.
    function storyBranchIsActive(session) {
        return deletedBranchMessageIdsFor(session).length === 0;
    }
    function assertStoryBranchActive(session) {
        if (storyBranchIsActive(session))
            return;
        const error = Object.assign(new Error('当前剧情分支已删除；请切换到仍然活动的分支'), { code: 'ROLEPLAY_SOURCE_CHANGED' });
        throw error;
    }
    const { replaceAuthorMessageText, confirmAuthorMessageEdit, nativePlayerGroupsFor, readOwnedEditCompletionRows, replaceAssistantText, reconcileCanonicalPlayerVariants, playerMemberAddress, userForkContext, locatePlayerRecoveryTarget, replaceUserText, recoverPlayerSave, } = createWorldlineSurface(deps, {
        forkGroupKey, forkAnchorKey, forkAnchorLockKey, withForkMutationLock,
        nativeMessages, forkAssistantEvents,
        hydrateForkGroup, buildForkLookupIndex, forkPointerFor, groupMemberForSession,
        assistantMessageId, requestUserEvent, currentSurfaceUserBefore, turnForEvent,
    });
    return {
        replaceAuthorMessageText,
        confirmAuthorMessageEdit,
        storyBranchIsActive,
        assertStoryBranchActive,
        reconcileCanonicalPlayerVariants,
        playerMemberAddress,
        buildForkLookupIndex,
        forkAssistantEvents,
        forkPlayerEvents,
        reconcileNativeFork,
        failPendingNativeFork,
        nativeBranchGroupsFor,
        nativePlayerGroupsFor,
        readOwnedEditCompletionRows,
        assistantMessageId,
        userForkContext,
        locatePlayerRecoveryTarget,
        failedForkMembership,
        isRecoverySourceMember,
        backfillRecoverySourceMember,
        deletedBranchMessageIdsFor,
        withForkMutationLock,
        forkOperationKey,
        forkPointerFor,
        hydrateForkGroup,
        forkGroupKey,
        groupMemberForSession,
        locateForkTarget,
        locateProgrammaticOpeningTarget,
        bootstrapChildBranch,
        registerRecoveryFork,
        registerNativeFork,
        isRegenerationRequest,
        forkAnchorLockKey,
        requestUserEvent,
        forkPendingKey,
        replaceAssistantText,
        replaceUserText,
        recoverPlayerSave,
    };
}
