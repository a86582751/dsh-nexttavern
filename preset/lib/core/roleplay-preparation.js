// Generated from runtime/alpha3/src/core/roleplay-preparation.ts; edit the TypeScript source.
import { randomUUID } from 'node:crypto';
import { nativeInputSha256 } from 'dsh-nexttavern-native-agent-loop';
import { keyOf, sha256, recordSha256, textOf, provenanceSeq, estimateTokens, durableSeq, stableJson, cloneRecord } from './roleplay-data.js';
import { eventsOf, surfaceEvents, surfaceEntries, visibleDirectorNotes, lastSeq, visibleCompactionCheckpoint, roleplayWindowCutStartIndex } from './roleplay-context.js';
import { fenceCardContent } from './tavern-card.js';
import { activeOpeningSource } from './roleplay-import.js';
import { internalTaskSeqs } from './tavern-tasks.js';
import { nativeMvuAuthorRules, nativeMvuLegacyAuthorRules } from './roleplay-author-context.js';
import { validateMvuSchemaNumericalSnapshot } from './roleplay-mvu-schema-story-types.js';
import { cloneRoleplayTavernLoreDataV1 } from './roleplay-tavern-lore-data.js';
import { checkpointSummaryBlock } from '../memory/memory-provenance.js';
import { StoryMemoryPreparationError } from './roleplay-preparation-types.js';
/** Check the exact row written by Phase A, including its original input basis.
 * A valid input credential alone cannot prove that a referenced snapshot still
 * contains the bytes used by an already running task. */
export function inputSnapshotReferenceCurrent(table, sessionId, currency) {
    const reference = currency.snapshot;
    if (!reference || reference.key !== keyOf(sessionId, `task-input-snapshot-${currency.preparationId}-${currency.attemptGeneration}`)
        || !/^[a-f0-9]{64}$/.test(reference.sha256))
        return false;
    const stored = table.get(reference.key);
    const { snapshot: _reference, ...basis } = currency;
    return stored?.schemaVersion === 1 && stored.sessionId === sessionId
        && recordSha256(stored.inputPreparation) === recordSha256(basis) && recordSha256(stored) === reference.sha256;
}
export function createRoleplayPreparation(deps) {
    const { T, ctx, assertStoryBranchActive, cfg, svc, ensureBranch, userValues, selectedStatusRecord } = deps;
    function numericalStateFor(sessionId, payload) {
        const input = payload.inputPreparation;
        const headRef = input?.source.kind === 'story' ? input.source.headRef : undefined;
        if (input?.source.kind !== 'story' || !headRef || !['numerical-head', 'schema-head'].includes(headRef.kind))
            return undefined;
        const state = deps.readNumericalState?.(sessionId);
        if (!state)
            throw new Error('MVU_NUMERICAL_STATE_UNAVAILABLE');
        const frozen = structuredClone(state);
        if (headRef.kind === 'schema-head') {
            if (frozen.schemaVersion !== 2)
                throw Error('MVU_SCHEMA_NUMERICAL_STATE_MISMATCH');
            const checked = validateMvuSchemaNumericalSnapshot(frozen);
            if (checked.sessionId !== sessionId || checked.sourceSha256 !== input.source.sourceSha256
                || checked.stateSnapshotSha256 !== headRef.sha256)
                throw Error('MVU_SCHEMA_NUMERICAL_STATE_MISMATCH');
            return checked;
        }
        if (frozen.schemaVersion !== 1)
            throw Error('MVU_NUMERICAL_STATE_MISMATCH');
        const { stateSnapshotSha256, ...descriptor } = frozen;
        if (frozen.schemaVersion !== 1 || frozen.encoding !== 'native-mvu-state-snapshot-v1'
            || frozen.sessionId !== sessionId || frozen.sourceSha256 !== input.source.sourceSha256
            || frozen.headSha256 !== headRef.sha256
            || frozen.headSha256 !== recordSha256(frozen.currentHead)
            || frozen.valuesSha256 !== recordSha256(frozen.values)
            || frozen.valuesSha256 !== frozen.currentHead.valuesSha256 || frozen.revision !== frozen.currentHead.revision
            || stateSnapshotSha256 !== recordSha256(descriptor))
            throw new Error('MVU_NUMERICAL_STATE_MISMATCH');
        return frozen;
    }
    const contextWindowKey = (branchId) => keyOf(branchId, 'context-window');
    const contextWindowFor = (session) => T.branch.get(contextWindowKey(session.id)) ?? {
        windowNumber: 1,
        windowId: randomUUID(),
        previousWindowId: null,
        branchId: session.id,
        startSeq: -1,
        throughSeq: -1,
        storyTokens: 0,
        createdAt: Date.now(),
        rolloverCount: 0,
    };
    const cloneContextWindow = (record) => record && typeof record === 'object'
        ? structuredClone(record)
        : null;
    const ensureContextWindow = async (session, reason = 'initial') => {
        const key = contextWindowKey(session.id);
        const current = T.branch.get(key);
        if (current)
            return current;
        const raw = { ...contextWindowFor(session), reason }, initial = deps.rowFacts
            ? cloneRoleplayTavernLoreDataV1(raw, 16_777_216, { nodes: 131072, depth: 66 }) : raw;
        const written = deps.rowFacts?.beforeWrite(session, key, 'context-window', initial);
        await T.branch.put(key, initial);
        written?.readback();
        return initial;
    };
    const rolloverContextWindow = async (session, metadata = {}, options = {}) => {
        const previous = await ensureContextWindow(session, 'initial');
        const next = {
            windowNumber: Number(previous.windowNumber || 1) + 1,
            windowId: randomUUID(),
            previousWindowId: previous.windowId ?? null,
            branchId: session.id,
            startSeq: Number.isSafeInteger(Number(metadata.startSeq)) ? Number(metadata.startSeq) : lastSeq(session),
            throughSeq: lastSeq(session),
            createdAt: Date.now(),
            rolloverCount: Number(previous.rolloverCount || 0) + 1,
            ...metadata,
        };
        // Callers that still need to write the surface checkpoint can request a
        // draft first.  Publishing the boundary before the checkpoint would leave
        // a half-created model window if append/replace fails midway through a
        // rollover.
        if (options.persist !== false) {
            const stored = deps.rowFacts ? cloneRoleplayTavernLoreDataV1(next, 16_777_216, { nodes: 131072, depth: 66 }) : next, key = contextWindowKey(session.id), written = deps.rowFacts?.beforeWrite(session, key, 'context-window', stored);
            await T.branch.put(key, stored);
            written?.readback();
        }
        return cloneContextWindow(next);
    };
    const visibleStorySurfaceSeqs = (session) => {
        const internal = internalTaskSeqs(session);
        return surfaceEvents(session)
            .filter((event) => (event.type === 'user/message' && event.data?.source?.kind === 'user')
            || (event.type === 'assistant/message' && !internal.has(Number(event.seq))
                && textOf(event.data?.message?.content).trim()
                && !(event.data?.message?.content ?? []).some((block) => block?.type === 'tool-call' || block?.type === 'tool-result')))
            .map((event) => Number(event.seq));
    };
    async function installRoleplayWindowCheckpoint(session, previousWindow, activeWindow, continuityTailTokens, agent, signal, pricedTail) {
        if (!session?.append || !previousWindow || !activeWindow || previousWindow.windowId === activeWindow.windowId)
            return null;
        const surface = surfaceEvents(session);
        const storySeqs = visibleStorySurfaceSeqs(session);
        if (storySeqs.length < 2)
            return null;
        const tail = pricedTail ? [...pricedTail.seqs] : [];
        let used = pricedTail?.tokens ?? 0;
        for (let index = pricedTail ? -1 : storySeqs.length - 1; index >= 0; index -= 1) {
            const event = eventsOf(session)[storySeqs[index]];
            const text = event?.type === 'assistant/message' ? textOf(event.data?.message?.content) : textOf(event?.data?.content);
            const cost = estimateTokens(text);
            if (tail.length && used + cost > continuityTailTokens)
                break;
            tail.push(storySeqs[index]);
            used += cost;
        }
        if (!pricedTail)
            tail.reverse();
        const tailSeqs = new Set(tail);
        const cutStory = storySeqs.filter((seq) => !tailSeqs.has(seq));
        if (!cutStory.length)
            return null;
        const anchor = cutStory[0];
        const end = cutStory.at(-1);
        const firstStoryIndex = surface.findIndex((event) => Number(event.seq) === anchor);
        if (firstStoryIndex < 0)
            return null;
        const startIndex = roleplayWindowCutStartIndex(surface, firstStoryIndex);
        const endIndex = surface.findIndex((event) => Number(event.seq) === end);
        if (startIndex < 0 || endIndex < startIndex)
            return null;
        // Surface replacement provenance must cover every node in the contiguous
        // range, including tool results and hidden plugin context nodes.
        const cut = surface.slice(startIndex, endIndex + 1).map((event) => Number(event.seq));
        const sourceFingerprint = recordSha256(surface.map(event => ({ seq: event.seq, type: event.type, data: event.data })));
        const proof = await ctx.get('compaction')?.ensureWindowCheckpoint?.(agent, signal);
        if (proof?.status !== 'ready' || proof.branchId !== session.id || !Array.isArray(proof.sourceKeys)) {
            throw new Error('窗口检查点尚未保存，保留当前窗口；请重试');
        }
        signal?.throwIfAborted?.();
        assertStoryBranchActive(session);
        if (sourceFingerprint !== recordSha256(surfaceEvents(session).map(event => ({ seq: event.seq, type: event.type, data: event.data })))) {
            throw new Error('保存期间窗口来源已变化，保留当前窗口；请重试');
        }
        const continuityNotice = tail.length ? `当前窗口保留最近 ${tail.length} 条完整剧情消息。`
            : '当前窗口未保留旧剧情正文；请以随后最新笔记检查点为准。';
        const checkpoint = session.append('user/message', {
            id: randomUUID(),
            role: 'user',
            content: [{ type: 'text', text: `[角色扮演上下文窗口 ${activeWindow.windowNumber}] 旧剧情已保存在只读历史。${continuityNotice}需要旧事实时调用 rp_history。` }],
            source: { kind: 'roleplay-context-window', form: 'snapshot', schemaVersion: 1,
                checkpointGeneration: proof.generationId, checkpointSourceKeys: proof.sourceKeys,
                checkpointSourceSeqs: proof.sourceSeqs },
        }, {
            surfaceOp: { op: 'replace', startSeq: cut[0], endSeq: end },
            sourceEventSeqs: [...cut],
        });
        return { checkpointSeq: checkpoint.seq, shadowedSeqs: cut, tailSeqs: tail, usedTokens: used };
    }
    const memoryForContext = (session) => {
        const projection = ctx.get('compaction')?.memoryProjection;
        if (typeof projection === 'function')
            return projection(session);
        const stored = T.memory.get(keyOf(session.id, 'head')) ?? null;
        if (!stored || typeof session?.header?.parentSession !== 'string')
            return stored;
        const seedLength = durableSeq(session.inheritedEventCount);
        const proven = (items) => (Array.isArray(items) ? items : []).filter((item) => {
            if (!item || typeof item !== 'object')
                return false;
            const record = item;
            const owners = [record.sessionId, record.branchId, record.ownerSessionId]
                .map((value) => String(value ?? '').trim())
                .filter(Boolean);
            if (owners.length > 0 && owners.every((owner) => owner === session.id))
                return true;
            const seq = provenanceSeq(item);
            return seedLength !== null && seq !== null && seq < seedLength;
        });
        const checkpoint = visibleCompactionCheckpoint(session);
        const summarySeq = [stored.summaryAtSeq, stored.summarySeq, stored.surfaceCheckpointSeq, stored.lastCompactedSeq]
            .map(durableSeq)
            .find((value) => value !== null) ?? null;
        // The memory head itself is updated on every Phase-B commit, so its generic
        // `sessionId` says nothing about who owns an older copied summary.  Only
        // summary-specific provenance may authorize it; conflicting aliases fail
        // closed rather than laundering a parent summary into the child branch.
        const summaryOwners = [stored.summarySessionId, stored.summaryBranchId]
            .map((value) => String(value ?? '').trim())
            .filter(Boolean);
        const summaryOwnerConflict = new Set(summaryOwners).size > 1;
        const safeInheritedMarker = seedLength !== null
            && String(stored.inheritedFrom ?? '') === String(session.header.parentSession)
            && durableSeq(stored.inheritedAtSeedLength) === seedLength
            && (summarySeq === null || summarySeq < seedLength);
        const safeStoredSummary = (!summaryOwnerConflict && summaryOwners.includes(session.id))
            || (seedLength !== null && summarySeq !== null && summarySeq < seedLength)
            || safeInheritedMarker;
        const resolvedSummary = checkpoint?.text ?? (safeStoredSummary ? String(stored.summary ?? '') : '');
        const resolvedSummarySeq = checkpoint?.seq ?? (safeStoredSummary ? summarySeq : null);
        return {
            ...stored,
            // A lazy reader may omit the visible checkpoint, but a ledger summary is
            // accepted only with child ownership, a pre-seed seq, or the exact durable
            // inheritance marker written by ensureBranch. Unknown provenance fails
            // closed instead of leaking post-fork parent facts into this branch.
            summary: resolvedSummary,
            surfaceCheckpointSeq: resolvedSummarySeq,
            lastCompactedSeq: resolvedSummarySeq ?? -1,
            archives: proven(stored.archives),
            archiveDigests: proven(stored.archiveDigests),
            deltas: proven(stored.deltas),
            pendingConfirmations: proven(stored.pendingConfirmations),
            lockedFacts: proven(stored.lockedFacts),
            styleNotes: proven(stored.styleNotes),
            userPrefs: proven(stored.userPrefs),
        };
    };
    const memorySettingFields = ['contextWindowTokens', 'continuityTailTokens', 'autoNotesEveryTurns', 'targetContextTokens', 'archiveTokens'];
    function memorySettingsPolicy(sessionId) {
        const global = T.branch.get('memory-settings-global');
        if (global && global.schemaVersion !== 1)
            throw new Error('不支持的全局记忆设置版本');
        const local = T.branch.get(keyOf(sessionId, 'settings'));
        const defaults = { contextWindowTokens: cfg.contextWindowTokens, continuityTailTokens: cfg.continuityTailTokens,
            autoNotesEveryTurns: 3, targetContextTokens: 262144, archiveTokens: 100000, ...ctx.get('compaction')?.settingsDefaults?.() };
        const pick = (value) => Object.fromEntries(memorySettingFields.filter(f => value?.[f] !== undefined).map(f => [f, value[f]]));
        const effective = { ...defaults };
        for (const layer of [global?.settings, local])
            for (const f of memorySettingFields)
                if (Number(layer?.[f]) > 0)
                    effective[f] = Number(layer[f]);
        return { schemaVersion: 1, sessionId, defaults, global: { settings: pick(global?.settings), revision: recordSha256(global) },
            session: { settings: pick(local), revision: recordSha256(local) }, effective };
    }
    function storyWindowSettings(session) {
        const settings = svc.settings(session.id);
        return {
            limit: Math.max(1000, Number(settings?.contextWindowTokens) || Number(cfg.contextWindowTokens) || 230000),
            tail: Math.max(1000, Number(settings?.continuityTailTokens) || Number(cfg.continuityTailTokens) || 18000),
        };
    }
    async function applyStoryWindowCheckpoint(session, payload, current, baseRevision, storyTokens, tailTokens, options) {
        const draft = await rolloverContextWindow(session, { reason: 'roleplay-story-window-pressure',
            startSeq: baseRevision, previousStoryTokens: storyTokens, continuityTailTokens: tailTokens }, { persist: false });
        let pricedTail;
        if (options) {
            const costs = new Map(options.messageCosts.map(row => [row.id, row])), storySeqs = new Set(visibleStorySurfaceSeqs(session)), currentUser = payload.messages.findLast(message => message.role === 'user' && message.source?.kind === 'user'), entries = surfaceEntries(session).filter(entry => storySeqs.has(entry.seq) && entry.messageId
                && costs.get(entry.messageId)?.eventSeq === entry.seq);
            const seqs = [];
            let tokens = 0, requestTokens = 0;
            for (let index = entries.length - 1; index >= 0; index--) {
                const entry = entries[index], storyCost = estimateTokens(entry.text), requestCost = entry.messageId === currentUser?.id ? 0 : costs.get(entry.messageId).tokens;
                // The original story setting and Native's request meter have different
                // units. Apply both limits independently to complete story messages;
                // the current player input already belongs to required request cost.
                if (seqs.length && tokens + storyCost > tailTokens
                    || requestTokens + requestCost > options.fullRequestAllowance)
                    break;
                seqs.push(entry.seq);
                tokens += storyCost;
                requestTokens += requestCost;
            }
            pricedTail = { seqs: seqs.reverse(), tokens };
        }
        try {
            const checkpoint = await installRoleplayWindowCheckpoint(session, current, draft, tailTokens, payload.agent, payload.signal, pricedTail);
            if (!checkpoint)
                return current;
            const committed = { ...draft, startSeq: checkpoint.tailSeqs.length ? checkpoint.tailSeqs[0] - 1 : draft.startSeq,
                checkpointSeq: checkpoint.checkpointSeq, shadowedSeqs: checkpoint.shadowedSeqs,
                tailSeqs: checkpoint.tailSeqs, continuityTokens: checkpoint.usedTokens };
            const stored = deps.rowFacts ? cloneRoleplayTavernLoreDataV1(committed, 16_777_216, { nodes: 131072, depth: 66 }) : committed, key = contextWindowKey(session.id), written = deps.rowFacts?.beforeWrite(session, key, 'context-window', stored);
            await T.branch.put(key, stored);
            written?.readback();
            payload.assertInputCurrent?.();
            return committed;
        }
        catch (error) {
            ctx.logger?.warn?.(`roleplay: context-window checkpoint failed; keeping previous window: ${String(error)}`);
            throw error;
        }
    }
    async function buildPhaseACandidate(session, payload, st) {
        payload.assertInputCurrent?.();
        assertStoryBranchActive(session);
        const phaseAStartedAt = Date.now();
        const branchId = session.id;
        await ensureBranch(session);
        payload.assertInputCurrent?.();
        // Read only committed branch state. Background notes need not finish on
        // ordinary turns; eviction below is the sole strict notes-save barrier.
        await svc.awaitCommitted(branchId);
        payload.assertInputCurrent?.();
        // A failed pressure summary must stop preparation before the same oversized
        // context is admitted to the main request. The loop owns failure recovery.
        try {
            await ctx.get('compaction')?.prepareForTurn?.(payload.agent, payload.signal);
        }
        catch (error) {
            if (!payload.inputPreparation || payload.signal?.aborted)
                throw error;
            throw new StoryMemoryPreparationError(error instanceof Error ? error.message : String(error), { cause: error });
        }
        assertStoryBranchActive(session);
        payload.assertInputCurrent?.();
        const userMsg = payload.messages.findLast((m) => m.role === 'user' && m.source?.kind === 'user');
        const userText = userMsg ? textOf(userMsg.content) : '';
        // These inputs belong to the original claim and are never recaptured after
        // saving notes. Only the window-dependent context below can be rebuilt.
        const baseRevision = lastSeq(session);
        const numericalState = numericalStateFor(branchId, payload);
        const values = userValues(branchId), statusPanelRec = selectedStatusRecord(session);
        const windowSettings = storyWindowSettings(session);
        let activeContextWindow = await ensureContextWindow(session, 'initial'), didRollover = false, prefetchStarted = false, continuityTailTokens = windowSettings.tail;
        const assemble = () => {
            const compaction = ctx.get('compaction'), mem = memoryForContext(session);
            // Only the scoped projection already validated notes against this story.
            const directorNotes = typeof compaction?.memoryProjection === 'function' && mem && Object.hasOwn(mem, 'directorNotes')
                ? mem.directorNotes : compaction?.directorNotes?.(session);
            const storyStartSeq = Number.isSafeInteger(activeContextWindow.startSeq) ? activeContextWindow.startSeq : -1;
            const storySinceWindow = surfaceEntries(session)
                .filter((entry) => entry.seq > storyStartSeq);
            const storySinceTokens = storySinceWindow.reduce((sum, entry) => sum + estimateTokens(entry.text), 0);
            const rolloverNeeded = cfg.contextWindowEnabled !== false
                && storySinceTokens >= windowSettings.limit;
            if (!prefetchStarted && !rolloverNeeded && cfg.contextWindowEnabled !== false
                && storySinceTokens >= windowSettings.limit * 0.9) {
                prefetchStarted = true;
                Promise.resolve(ctx.get('compaction')?.prefetchWindowCheckpoint?.(payload.agent))
                    .catch(() => ctx.logger?.warn?.('roleplay: early checkpoint save failed; window retained'));
            }
            payload.assertInputCurrent?.();
            const snapshot = {
                ...(payload.inputPreparation ? { inputPreparation: payload.inputPreparation } : {}),
                ...(numericalState ? { numericalState } : {}),
                branchId,
                agent: payload.agent,
                turnId: payload.turn,
                baseRevision,
                lastSeq: baseRevision,
                userMessageId: typeof userMsg?.id === 'string' ? userMsg.id : null,
                userText,
                cardVersion: null,
                worldbookVersion: null,
                memoryVersion: mem?.version ?? null,
                contextWindow: {
                    windowNumber: activeContextWindow.windowNumber,
                    windowId: activeContextWindow.windowId,
                    previousWindowId: activeContextWindow.previousWindowId ?? null,
                    rollover: didRollover,
                },
            };
            // Deterministic context assembly. The author already sees the selected
            // native story window; no scene/recall model and no automatic lore lookup.
            snapshot.memoryProjection = { schemaVersion: 1, branchId, mode: 'direct-notes',
                notesGenerationId: directorNotes?.generationId ?? null,
                notesSourceSeqs: directorNotes?.sourceSeqs ?? [], windowId: activeContextWindow.windowId };
            const visible = surfaceEvents(session);
            const contextMessage = (form, source, body) => ({
                id: randomUUID(), role: 'user', content: [{ type: 'text', text: body }],
                source: { kind: 'roleplay-context', form, schemaVersion: 1, branchId, ...source },
            });
            const renderContextText = (value) => String(value ?? '')
                .replace(/\{\{\s*(?:user|user_name)\s*\}\}/gi, values.name)
                .replace(/\{\{\s*(?:user[_-]gender|userGender)\s*\}\}/gi, values.gender);
            const anchors = [];
            if (numericalState) {
                // Every numerical round owns a full base. Never refer back to a visible
                // anchor or interpolate user macros inside deterministic JSON values.
                const updateRules = numericalState.encoding === 'native-mvu-state-snapshot-v1'
                    ? nativeMvuLegacyAuthorRules : nativeMvuAuthorRules;
                anchors.push(contextMessage('native-mvu-state', { mode: 'full',
                    sourceSha256: numericalState.sourceSha256, headSha256: numericalState.headSha256,
                    stateSnapshotSha256: numericalState.stateSnapshotSha256, revision: numericalState.revision }, `[原生数值状态·本轮完整版本 ${numericalState.stateSnapshotSha256}]\n${updateRules}\n完整 JSON：\n${JSON.stringify(numericalState)}`));
            }
            // A writer generation is immutable. Reuse its rendered hash only when
            // both the selected window and the two user macro bindings are unchanged.
            // Legacy/unversioned notes continue to compare the actual rendered payload.
            const prior = visibleDirectorNotes(visible, branchId).at(-1);
            const previous = prior?.data?.source;
            const notesGenerationId = directorNotes?.generationId ?? null;
            const notesBinding = recordSha256([activeContextWindow.windowId, values.name, values.gender]);
            const sameScope = previous?.notesBinding === notesBinding;
            const sameGeneration = sameScope && previous?.notesGenerationId === notesGenerationId;
            const reuse = sameGeneration && typeof notesGenerationId === 'string'
                && (directorNotes?.validated === true || directorNotes?.manual === true)
                && typeof previous?.notesHash === 'string';
            const renderedNotes = reuse ? '' : renderContextText(directorNotes?.text);
            const notesHash = reuse ? previous.notesHash : sha256(stableJson({
                text: renderedNotes, sourceKeys: directorNotes?.sourceKeys ?? [], sourceSeqs: directorNotes?.sourceSeqs ?? [],
            }));
            const version = { notesHash, notesGenerationId, notesBinding };
            if (sameGeneration && previous?.notesHash === notesHash) {
                anchors.push(contextMessage('director-notes', { ...version, mode: 'reference', previousNotesSeq: prior.seq }, `[导演笔记锚点·当前版本优先·引用版本 ${notesHash}]\n沿用同分支底稿及其更新。`));
            }
            else if (sameScope && prior && previous && directorNotes?.appendedToGenerationId
                && directorNotes.appendedToGenerationId === previous.notesGenerationId
                && typeof previous.notesLength === 'number') {
                // The writer appended to the visible tip. Use its *rendered* length:
                // user macro expansion can change the raw UTF-16 offset.
                anchors.push(contextMessage('director-notes', { ...version, mode: 'append', notesLength: renderedNotes.length,
                    previousNotesSeq: prior.seq, previousNotesHash: previous.notesHash }, `[导演笔记锚点·追加版本 ${notesHash}]\n以下更新接续上方同分支笔记，以最新更正为准。${renderedNotes.slice(previous.notesLength)}`));
            }
            else {
                // After compaction the first visible corrections can have lost their
                // base. Rebase on the selected literal summary, never a ledger copy.
                const checkpoint = directorNotes?.validated && !directorNotes.manual && renderedNotes
                    ? visible.findLast(event => event.type === 'user/message' && event.data?.source?.kind === 'compact-checkpoint')
                    : undefined;
                const summary = checkpointSummaryBlock(checkpoint?.data?.content);
                const length = { notesLength: renderedNotes.length };
                if (checkpoint && summary && renderedNotes.startsWith(summary)) {
                    anchors.push(contextMessage('director-notes', { ...version, ...length, mode: 'checkpoint', notesCheckpointSeq: checkpoint.seq }, `[导演笔记锚点·当前版本优先·归档续接 ${notesHash}]\n以最近的剧情记忆检查点为底稿，接续以下更新。\n${renderedNotes.slice(summary.length)}`));
                }
                else {
                    anchors.push(contextMessage('director-notes', { ...version, ...length, mode: 'full' }, renderedNotes
                        ? `[导演笔记锚点·当前版本优先·完整版本 ${notesHash}]\n以下是当前分支最新已核验导演笔记；若上方存在较早锚点，以本版本为准。\n${renderedNotes}`
                        : `[导演笔记锚点·当前版本优先·完整版本 ${notesHash}]\n本分支当前没有可用导演笔记；所有较早导演笔记均已失效，不得继续采用。`));
                }
            }
            const sections = [];
            if (Array.isArray(mem?.lockedFacts) && mem.lockedFacts.length) {
                sections.push('[用户锁定的剧情事实]\n' + mem.lockedFacts.map(fact => typeof fact === 'string' ? fact : String(fact?.text ?? '')).filter(Boolean).join('\n'));
            }
            if (didRollover)
                sections.push(`[角色扮演上下文窗口]\n已进入第 ${activeContextWindow.windowNumber} 个剧情窗口。旧窗口的来源与检查点已保存；缺少细节时通过 rp_history 读取所选分支原文。`);
            // 初始剧情：仅在故事尚未开始（还没有任何正文回复）时注入一次；
            // 要求模型输出第一幕（原文或适度润色），而不是跳过开场直接开下一幕
            const storyStarted = surfaceEntries(session).some((entry) => entry.kind === 'assistant');
            if (!storyStarted) {
                const active = activeOpeningSource(T.branch, branchId);
                const selected = T.branch.get(keyOf(branchId, 'opening-reference'));
                const selectedText = selected?.schemaVersion === 1 && active
                    && selected.importId === active.importId
                    && selected.normalizedSha256 === active.normalizedSha256
                    && selected.transactionId === active.transactionId
                    && typeof selected.renderedText === 'string'
                    && sha256(selected.renderedText) === selected.renderedSha256
                    ? selected.renderedText : null;
                const openingText = selectedText ?? T.opening.get(keyOf(branchId, 'scene'))?.text;
                if (openingText) {
                    const regenerateOpening = !!payload.agent.programmaticGeneration;
                    sections.push(`[初始剧情]（分类写入的作者开场剧情）\n${fenceCardContent(openingText, 'opening')}\n\n【本轮要求】${regenerateOpening
                        ? '以作者原始开场为背景与风格参考，创作一段新的第一幕；不要照抄原文，不要假设玩家已经输入。'
                        : '请完整输出作者原始第一幕，不提前续写；'}围栏符号和资料说明不属于正文。`);
                }
            }
            // Narrative display and options never substitute for the independent
            // numerical base frozen above; maintenance updates this display separately.
            const statusPanel = statusPanelRec?.stale ? null : statusPanelRec?.panel;
            if (statusPanel && (statusPanel.rawText || (statusPanel.fields ?? []).length || (statusPanel.options ?? []).length)) {
                const lines = [];
                if (statusPanel.title)
                    lines.push(`标题：${statusPanel.title}`);
                // Mirror the panel's plain field layout. Only an exact fallback copy
                // is redundant. Preserve supplemental prose and raw-only panels.
                const fields = (statusPanel.fields ?? []).map(f => (f.emoji ? f.emoji + ' ' : '') + (f.label ? f.label + '：' : '') + (f.value ?? '')).join('\n');
                if (fields)
                    lines.push(fields);
                if (statusPanel.rawText && statusPanel.rawText !== fields)
                    lines.push(statusPanel.rawText);
                if ((statusPanel.options ?? []).length) {
                    lines.push('当前选项（用户可点击填入输入框）：' + statusPanel.options.map((o) => (o.heart ? '❤️' : '') + o.label).join(' / '));
                }
                sections.push(`[上一轮状态栏·不构成原生数值状态权威]\n${lines.join('\n')}`);
            }
            const styles = (mem?.styleNotes ?? []).map((s) => `${s.heading}：${s.text}`).join('\n');
            if (styles.trim())
                sections.push('【风格笔记】\n' + styles);
            const prefs = (mem?.userPrefs ?? []).map((p) => `${p.heading}：${p.text}`).join('\n');
            if (prefs.trim())
                sections.push('【用户偏好与边界】\n' + prefs);
            let hiddenText = '[当前分支后台资料·勿复述]\n' + sections.join('\n\n');
            // Hidden user-role anchors do not pass through system-prompt interpolation.
            hiddenText = renderContextText(hiddenText);
            const stateHash = sha256(hiddenText);
            const priorState = visible.some(event => {
                const source = event.type === 'user/message' ? event.data?.source : undefined;
                return source?.kind === 'roleplay-context' && source.form === 'state' && source.branchId === branchId
                    && source.mode === 'full' && source.stateHash === stateHash;
            });
            anchors.push(contextMessage('state', { stateHash, mode: priorState ? 'reference' : 'full' }, priorState
                ? `[角色扮演可变上下文锚点·当前版本优先·引用版本 ${stateHash}]\n沿用同分支这一完整版本。`
                : `[角色扮演可变上下文锚点·当前版本优先·完整版本 ${stateHash}]\n${hiddenText}`));
            snapshot.contextMessageRefs = { schemaVersion: 1, encoding: 'roleplay-context-produced-message-refs-v1',
                sessionId: session.id, turn: Number(payload.turn), refs: anchors.map(message => ({
                    form: String(message.source.form), id: String(message.id),
                    messageSha256: nativeInputSha256(message), sourceSha256: nativeInputSha256(message.source)
                })) };
            // 记录本轮快照与阶段 A 产出（阶段 C 提交时使用）
            const { agent: snapshotAgent, ...durableSnapshot } = snapshot;
            const storedSnapshot = { schemaVersion: 1, sessionId: session.id, ...cloneRecord(durableSnapshot) };
            const input = payload.inputPreparation, reference = input ? { key: keyOf(session.id, `task-input-snapshot-${input.preparationId}-${input.attemptGeneration}`),
                sha256: recordSha256(storedSnapshot) } : undefined, snapshotKey = keyOf(session.id, `task-snapshot-${payload.turn}`);
            return { snapshot: storedSnapshot, anchors, reference,
                outputRows: [{ table: 'branch', key: snapshotKey }, { table: 'branch', key: keyOf(session.id, 'task-preparation') },
                    ...(reference ? [{ table: 'branch', key: reference.key }] : [])],
                needsCheckpoint: rolloverNeeded, windowEnabled: cfg.contextWindowEnabled !== false,
                storyWindowLimit: windowSettings.limit,
                storyMessages: storySinceWindow.filter(entry => entry.messageId && entry.messageId !== snapshot.userMessageId)
                    .map(entry => ({ id: entry.messageId, eventSeq: entry.seq })), continuityTailTokens,
                async checkpoint(options) {
                    const previous = activeContextWindow;
                    activeContextWindow = await applyStoryWindowCheckpoint(session, payload, previous, baseRevision, storySinceTokens, windowSettings.tail, options);
                    didRollover = activeContextWindow.windowId !== previous.windowId;
                    if (didRollover)
                        continuityTailTokens = windowSettings.tail;
                    return assemble();
                }, async commit() {
                    payload.assertInputCurrent?.();
                    if (payload.inputPreparation) {
                        const attemptKey = reference.key;
                        const prior = T.branch.get(attemptKey);
                        if (prior && recordSha256(prior) !== reference.sha256)
                            throw new Error('INPUT_SNAPSHOT_IDENTITY_CONFLICT');
                        if (!prior) {
                            // Only this actual put registers provenance. Equal historical rows
                            // retain their original owner and cannot be adopted by this process.
                            const written = deps.rowFacts?.beforeWrite(session, attemptKey, 'task-input-snapshot', storedSnapshot);
                            await T.branch.put(attemptKey, storedSnapshot);
                            written?.readback();
                        }
                        payload.assertInputCurrent?.();
                    }
                    const written = deps.rowFacts?.beforeWrite(session, snapshotKey, 'task-snapshot', storedSnapshot);
                    // Publish the turn name for the same committed attempt. The scoped
                    // writer only links that exact value into a vacant address. A replacement
                    // (or a backend without links) still writes its own complete document.
                    if (!reference || !await T.branch.retainExisting?.(reference.key, snapshotKey, storedSnapshot)) {
                        await T.branch.put(snapshotKey, storedSnapshot);
                    }
                    written?.readback();
                    payload.assertInputCurrent?.();
                    st.snapshots.set(Number(payload.turn), snapshot);
                    st.pendingScenes.set(Number(payload.turn), null);
                    st.snapshot = snapshot;
                    st.pendingTurn = payload.turn;
                    st.pendingScene = st.pendingScenes.get(Number(payload.turn));
                    ctx.logger?.info?.(`roleplay: context assembled in ${Date.now() - phaseAStartedAt}ms (turn ${payload.turn})`);
                } };
        };
        return assemble();
    }
    async function buildPhaseA(session, payload, st) {
        let candidate = await buildPhaseACandidate(session, payload, st);
        if (candidate.needsCheckpoint)
            candidate = await candidate.checkpoint();
        await candidate.commit();
        return candidate.anchors;
    }
    return { memorySettingsPolicy, contextWindowKey, cloneContextWindow, buildPhaseA, buildPhaseACandidate,
        storyWindowSettings, memoryForContext, contextWindowFor, memorySettingFields };
}
