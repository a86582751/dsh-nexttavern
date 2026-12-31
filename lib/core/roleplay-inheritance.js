// Generated from runtime/alpha3/src/core/roleplay-inheritance.ts; edit the TypeScript source.
import { randomUUID } from 'node:crypto';
import { keyOf, durableSeq, provenanceSeq, rollLogEntries, rollLogRecord, recordSha256 } from './roleplay-data.js';
import { recordsAtPrefix } from './roleplay-storage.js';
import { eventsOf, surfaceEntries, visibleCompactionCheckpoint, canonicalAssistantForTurn } from './roleplay-context.js';
import { importActiveKey } from './roleplay-import.js';
import { cloneRoleplayTavernLoreDataV1 } from './roleplay-tavern-lore-data.js';
export function createRoleplayInheritance(deps) {
    const { ensureState, cloneBranchRecord, T, clusterLoreVisible, contextWindowKey, cloneContextWindow, ctx, statusSource, statusFixedContext, normalizeDecisionRecord } = deps;
    async function ensureBranch(session, { cadenceAnchorSeq = null, cadenceTurn = null } = {}) {
        const st = ensureState(session.id);
        // Initialization owns the durable inheritance commit. Source consumers
        // check their current inputs; completed initialization does not audit them.
        if (st.branchReady)
            return;
        if (st.branchPreparing) {
            await st.branchPreparing;
            return;
        }
        st.branchPreparing = (async () => {
            try {
                let pendingSourceReady, sourceBinding;
                const parent = session.header?.parentSession;
                if (parent) {
                    const meta = cloneBranchRecord(T.branch.get(keyOf(session.id, 'meta')));
                    sourceBinding = await deps.sourceInheritance?.applyPreparedSourceInheritance(session.id);
                    // A previous process can die after writing a provisional marker.
                    // Existence alone is not an inheritance commit: only the explicit
                    // ready marker permits skipping the copy/replay pass.
                    const expectedSeedLength = Number.isSafeInteger(session.inheritedEventCount)
                        ? Number(session.inheritedEventCount)
                        : null;
                    const inheritanceReady = meta?.inheritanceState === 'ready'
                        && String(meta?.inheritedFrom ?? '') === String(parent)
                        && (meta?.inheritedAtSeedLength ?? null) === expectedSeedLength;
                    if (!inheritanceReady) {
                        const pPrefix = `${parent}__`;
                        const cP = `${session.id}__`;
                        const seedLength = Number.isSafeInteger(session.inheritedEventCount)
                            ? Number(session.inheritedEventCount)
                            : Number.POSITIVE_INFINITY;
                        const beforeSeed = (seq) => {
                            const value = durableSeq(seq);
                            return value !== null && Number.isFinite(seedLength) && value < seedLength;
                        };
                        const beforeSeedRecords = (items) => (Array.isArray(items) ? items : []).filter((item) => {
                            if (!item || typeof item !== 'object')
                                return false;
                            return beforeSeed(provenanceSeq(item));
                        });
                        const rewrittenCadenceSlot = Number.isSafeInteger(Number(cadenceAnchorSeq))
                            && Number.isSafeInteger(Number(cadenceTurn))
                            ? { anchorSeq: Number(cadenceAnchorSeq), turn: Number(cadenceTurn) }
                            : null;
                        // 创作配置：fork 后仍应保留同一角色卡、世界书和作者美化；这些
                        // 不是剧情正史，不能因从较早轮次分叉而突然消失。
                        if (!sourceBinding) {
                            for (const [k, v] of recordsAtPrefix(T.cards, pPrefix)) {
                                if (v)
                                    await T.cards.put(cP + k.slice(pPrefix.length), cloneBranchRecord(v));
                            }
                            for (const [k, v] of recordsAtPrefix(T.worldbook, pPrefix)) {
                                if (v)
                                    await T.worldbook.put(cP + k.slice(pPrefix.length), cloneBranchRecord(v));
                            }
                            for (const table of [T.rules, T.opening]) {
                                for (const [k, v] of recordsAtPrefix(table, pPrefix)) {
                                    if (v)
                                        await table.put(cP + k.slice(pPrefix.length), cloneBranchRecord(v));
                                }
                            }
                            const conversionSeed = deps.nativeCardAdvanced?.captureForkSeed(parent);
                            if (conversionSeed)
                                await deps.nativeCardAdvanced.applyForkSeed(session.id, conversionSeed);
                        }
                        const parentSettings = T.branch.get(keyOf(parent, 'settings'));
                        for (const [, v] of recordsAtPrefix(T.branch, `${parent}__cluster-lore-`))
                            if (Number(v.seq) < seedLength && clusterLoreVisible(session, v, seedLength))
                                await T.branch.put(keyOf(session.id, `cluster-lore-${v.seq}`), { ...cloneBranchRecord(v), branchId: session.id });
                        // A fresh native fork can receive explicit settings before its first story turn.
                        // Inheritance fills missing fields without overwriting those saved choices.
                        if (!sourceBinding && parentSettings)
                            await T.branch.put(keyOf(session.id, 'settings'), {
                                ...cloneBranchRecord(parentSettings),
                                ...cloneBranchRecord(T.branch.get(keyOf(session.id, 'settings')) ?? {}),
                            });
                        const parentWindow = T.branch.get(contextWindowKey(parent));
                        if (parentWindow) {
                            const inheritedWindow = cloneContextWindow(parentWindow);
                            const inheritedStart = Number(inheritedWindow.startSeq ?? -1);
                            const seedBoundary = Number.isFinite(seedLength) ? seedLength : Number.POSITIVE_INFINITY;
                            // The retained tail may start before a fork while the event
                            // replacing older messages is in the turn being regenerated.
                            // Without that event, measure the child's actual surface again.
                            if (inheritedStart >= seedBoundary || Number(inheritedWindow.checkpointSeq) >= seedBoundary) {
                                const window = {
                                    windowNumber: 1, windowId: randomUUID(), previousWindowId: null,
                                    branchId: session.id, startSeq: -1, throughSeq: seedBoundary - 1,
                                    storyTokens: 0, createdAt: Date.now(), rolloverCount: 0,
                                    reason: 'fork-before-parent-window-boundary',
                                }, stored = deps.rowFacts ? cloneRoleplayTavernLoreDataV1(window, 16_777_216, { nodes: 131072, depth: 66 }) : window, key = contextWindowKey(session.id), written = deps.rowFacts?.beforeWrite(session, key, 'context-window', stored);
                                await T.branch.put(key, stored);
                                written?.readback();
                            }
                            else {
                                const window = {
                                    ...inheritedWindow,
                                    branchId: session.id,
                                    throughSeq: Math.min(Number(inheritedWindow.throughSeq ?? -1), seedBoundary - 1),
                                    inheritedFrom: parent,
                                    inheritedAtSeedLength: Number.isFinite(seedLength) ? seedLength : null,
                                }, stored = deps.rowFacts ? cloneRoleplayTavernLoreDataV1(window, 16_777_216, { nodes: 131072, depth: 66 }) : window, key = contextWindowKey(session.id), written = deps.rowFacts?.beforeWrite(session, key, 'context-window', stored);
                                await T.branch.put(key, stored);
                                written?.readback();
                            }
                        }
                        const parentStatusSpec = T.status.get(keyOf(parent, 'spec'));
                        if (!sourceBinding && parentStatusSpec)
                            await T.status.put(keyOf(session.id, 'spec'), cloneBranchRecord(parentStatusSpec));
                        // Story-derived memory is fail-closed.  The child surface itself is
                        // the only proof that a compacted summary belongs before the fork;
                        // legacy fields without a source seq are deliberately not copied.
                        const parentMemory = T.memory.get(keyOf(parent, 'head'));
                        if (parentMemory) {
                            // A player can lock a fact on an empty session. Its -1 is not
                            // an event. Carry that local lock across the confirmed fork
                            // without inventing an event or trusting other unsequenced data.
                            const lockedFacts = [];
                            for (const fact of Array.isArray(parentMemory.lockedFacts) ? parentMemory.lockedFacts : []) {
                                const seq = provenanceSeq(fact);
                                if (beforeSeed(seq))
                                    lockedFacts.push(fact);
                                else if (seq === null && Number.isFinite(seedLength) && seedLength >= 0 && fact?.atSeq === -1
                                    && fact.sessionId === parent && fact.lockedBy === 'user' && typeof fact.text === 'string'
                                    && fact.ownerSessionId === undefined && fact.branchId === undefined) {
                                    lockedFacts.push({ ...fact, sessionId: session.id });
                                }
                            }
                            const checkpoint = visibleCompactionCheckpoint(session);
                            // Carry only complete, verified prefixes within the native seed.
                            // The memory reader still checks every seq + content hash against
                            // this child's selected history before exposing or reusing notes.
                            const notesInsideSeed = (note) => Array.isArray(note?.sourceKeys) && note.sourceKeys.length > 0
                                && note.sourceKeys.every(key => typeof key === 'string' && /^[0-9]+:[a-f0-9]{64}$/.test(key) && beforeSeed(Number(key.split(':')[0])));
                            const checkpointKeys = new Set();
                            const directorCheckpoints = [parentMemory.directorNotes, ...(Array.isArray(parentMemory.directorCheckpoints) ? parentMemory.directorCheckpoints : [])]
                                .filter((note) => note?.validated === true && notesInsideSeed(note))
                                .filter(note => {
                                const key = JSON.stringify(note.sourceKeys);
                                if (checkpointKeys.has(key))
                                    return false;
                                checkpointKeys.add(key);
                                return true;
                            });
                            const parentCadence = parentMemory.notesCadence;
                            const parentCadenceSlots = parentCadence?.schemaVersion === 1 && Array.isArray(parentCadence.slots)
                                ? parentCadence.slots
                                : ctx.get('compaction')?.legacyCadenceSlotsFor?.(ctx.sessions.get(parent), parentMemory) ?? [];
                            const notesCadence = Array.isArray(parentCadenceSlots)
                                ? { schemaVersion: 1, branchId: session.id,
                                    slots: parentCadenceSlots.filter(slot => Number.isSafeInteger(slot?.turn)
                                        && Number.isSafeInteger(slot?.anchorSeq) && (beforeSeed(slot.anchorSeq)
                                        || (rewrittenCadenceSlot !== null && Number(slot.anchorSeq) === rewrittenCadenceSlot.anchorSeq
                                            && Number(slot.turn) === rewrittenCadenceSlot.turn))).map(slot => ({
                                        turn: Number(slot.turn), anchorSeq: Number(slot.anchorSeq),
                                    })),
                                    inheritedFrom: parent, inheritedAtSeedLength: Number.isFinite(seedLength) ? seedLength : null,
                                    updatedAt: Date.now() }
                                : null;
                            await T.memory.put(keyOf(session.id, 'head'), {
                                schemaVersion: 1,
                                summary: checkpoint?.text ?? '',
                                surfaceCheckpointSeq: checkpoint?.seq ?? null,
                                lastCompactedSeq: checkpoint?.seq ?? -1,
                                archives: beforeSeedRecords(parentMemory.archives),
                                archiveDigests: beforeSeedRecords(parentMemory.archiveDigests),
                                deltas: beforeSeedRecords(parentMemory.deltas),
                                pendingConfirmations: beforeSeedRecords(parentMemory.pendingConfirmations),
                                lockedFacts,
                                styleNotes: beforeSeedRecords(parentMemory.styleNotes),
                                userPrefs: beforeSeedRecords(parentMemory.userPrefs),
                                directorCheckpoints: cloneBranchRecord(directorCheckpoints),
                                ...(notesCadence ? { notesCadence } : {}),
                                directorNotes: notesInsideSeed(parentMemory.directorNotes) && (parentMemory.directorNotes.validated === true || parentMemory.directorNotes.manual === true)
                                    ? cloneBranchRecord(parentMemory.directorNotes) : null,
                                inheritedFrom: parent,
                                inheritedAtSeedLength: Number.isFinite(seedLength) ? seedLength : null,
                                version: (Number(parentMemory.version) || 1) + 1,
                            });
                        }
                        const parentScene = T.scene.get(keyOf(parent, 'current'));
                        if (parentScene && beforeSeed(parentScene.updatedAtSeq ?? parentScene.atSeq)) {
                            await T.scene.put(keyOf(session.id, 'current'), cloneBranchRecord(parentScene));
                        }
                        // 待选择决策属于父分支的下一步 UI，不继承到已经开始重生/编辑的
                        // 子分支；子分支正文落定后 Phase B 会生成自己的决策卡。
                        for (const [k, v] of recordsAtPrefix(T.rolls, pPrefix)) {
                            if (!v)
                                continue;
                            const filtered = rollLogEntries(v).filter((item) => {
                                const record = item;
                                return beforeSeed(record?.atSeq ?? record?.seq);
                            });
                            if (filtered.length) {
                                await T.rolls.put(cP + k.slice(pPrefix.length), rollLogRecord(filtered));
                            }
                        }
                        const parentImport = T.branch.get(importActiveKey(parent));
                        if (!sourceBinding && parentImport) {
                            await T.branch.put(importActiveKey(session.id), {
                                ...cloneBranchRecord(parentImport),
                                inheritedFrom: parent,
                                sourceRecordSessionId: parentImport.sourceRecordSessionId ?? parent,
                            });
                        }
                        // Meta is the inheritance commit marker and MUST be last.  All
                        // earlier copies are idempotent, so a failed attempt can replay;
                        // publishing meta first would make a half-inherited child look ready.
                        const readyMetadata = {
                            createdAt: Date.now(),
                            lastTurn: 0,
                            lastSeq: -1,
                            inheritedFrom: parent,
                            inheritedAtSeedLength: Number.isFinite(seedLength) ? seedLength : null,
                            inheritanceState: 'ready',
                        };
                        if (sourceBinding)
                            pendingSourceReady = readyMetadata;
                        else
                            await T.branch.put(keyOf(session.id, 'meta'), readyMetadata);
                    }
                }
                else if (!T.branch.get(keyOf(session.id, 'meta'))) {
                    // Native may initialize a reserved fresh Session before the worldline
                    // attach route. Use the same frozen writer rather than minting a
                    // generic meta row that would conflict with that reservation.
                    sourceBinding = await deps.sourceInheritance?.applyPreparedSourceInheritance(session.id);
                    if (sourceBinding)
                        pendingSourceReady = { lastTurn: 0, lastSeq: -1 };
                    else
                        await T.branch.put(keyOf(session.id, 'meta'), { createdAt: Date.now(), lastTurn: 0, lastSeq: -1 });
                }
                // The inherited panel reads the committed Source for its fixed context.
                // Publish its copied author data before deriving panel ownership.
                if (pendingSourceReady)
                    await deps.sourceInheritance.publishSourceInheritanceReady(session.id, pendingSourceReady);
                // A parent's panel is a candidate until its child identity is derived.
                // Publishing the parent identity in the child namespace would make
                // the Source read below reject that unfinished output.
                const inheritedPanel = T.status.get(keyOf(session.id, 'panel'))
                    ?? (parent ? T.status.get(keyOf(parent, 'panel')) : undefined);
                if (parent && inheritedPanel?.sessionId === parent && inheritedPanel.provenance && !inheritedPanel.stale
                    && Number.isSafeInteger(session.inheritedEventCount) && Number(inheritedPanel.atSeq) < Number(session.inheritedEventCount)) {
                    const event = eventsOf(session).find(item => item.seq === inheritedPanel.atSeq);
                    const source = statusSource(session, event);
                    const history = (ctx.get('compaction')?.storyEvidence?.(session) ?? surfaceEntries(session))
                        .map(entry => ({ seq: entry.seq, role: ('role' in entry ? entry.role : undefined) ?? entry.kind, text: entry.text }))
                        .filter(entry => entry.seq <= Number(inheritedPanel.atSeq));
                    const proof = inheritedPanel.provenance;
                    if (source && source.sourceHash === proof.sourceHash
                        && recordSha256(source.sourceSeqs) === recordSha256(proof.sourceSeqs)
                        && typeof proof.historyHash === 'string' && recordSha256(history) === proof.historyHash) {
                        const fixed = statusFixedContext(session);
                        const asParent = { ...fixed, cards: fixed.cards.map(entry => ({ ...entry, key: `${parent}__${entry.key.slice(session.id.length + 2)}` })),
                            worldbook: fixed.worldbook.map(entry => ({ ...entry, key: `${parent}__${entry.key.slice(session.id.length + 2)}` })) };
                        await T.status.put(keyOf(session.id, 'panel'), { ...cloneBranchRecord(inheritedPanel), sessionId: session.id, branchId: session.id,
                            provenance: { ...cloneBranchRecord(proof), ...(recordSha256(asParent) === proof.fixedContextHash
                                    ? { fixedContextHash: recordSha256(fixed) } : {}) } });
                    }
                }
                // A returned binding is closed by its Source owner, either on resume
                // or by publishSourceInheritanceReady above. Do not rebuild it here.
                if (!sourceBinding)
                    deps.sourceInheritance?.assertSourceInheritanceReady(session.id);
                st.branchReady = true;
            }
            catch (error) {
                ctx.logger?.warn?.(`roleplay: branch inherit failed for ${session.id}: ${String(error)}`);
                st.branchReady = false;
                throw error;
            }
            finally {
                st.branchPreparing = null;
            }
        })();
        await st.branchPreparing;
    }
    // ── 截断子分支的边界状态 ────────────────────────────────────────────────
    // 删除某条玩家消息及其后续内容的子分支不会立刻重放玩家输入，所以父分支在
    // 截断点的状态栏与决策卡就是它自己的“下一步 UI”。fork 本身不继承决策卡
    // （重生/改后发送的子分支由 Phase B 生成自己的新卡），这里只在子分支仍停在
    // 截断边界时用程序补回：状态栏取自父分支同一回合已提交的面板；决策卡优先复用
    // 被删除输入消费掉的那张卡（改回未回答），否则用边界回合的状态选项重建。
    // 三条路径都不调用模型、不增加请求，也不改写父分支的任何记录。
    async function carryTruncationBoundary(session) {
        const parentId = String(session.header?.parentSession ?? '');
        const meta = cloneBranchRecord(T.branch.get(keyOf(session.id, 'meta')));
        // 只有截断子分支（register 时写过 truncatedFrom）带边界状态；重生/改后发送
        // 的子分支走它们自己的 Phase B。boundaryState 是幂等与持久证据标记。
        if (!parentId || String(meta?.truncatedFrom ?? '') !== parentId || meta?.boundaryState)
            return null;
        const seedLength = Number(session.inheritedEventCount);
        if (!Number.isSafeInteger(seedLength) || seedLength <= 0)
            return null;
        const entries = surfaceEntries(session);
        // 已经写出自己正文的子分支不再停在截断边界，边界状态交给它自己的维护流程。
        if (entries.some((entry) => Number(entry.seq) >= seedLength))
            return null;
        let boundaryTurn = -1;
        let boundarySeq = -1;
        for (const entry of entries) {
            const seq = Number(entry.seq);
            const turn = Number(entry.turn);
            if (entry.kind !== 'assistant' || !Number.isSafeInteger(seq) || seq >= seedLength || !Number.isSafeInteger(turn))
                continue;
            if (canonicalAssistantForTurn(session, turn)?.seq !== seq)
                continue;
            if (seq > boundarySeq) {
                boundaryTurn = turn;
                boundarySeq = seq;
            }
        }
        if (boundarySeq < 0)
            return null;
        const turnKey = (sessionId) => keyOf(sessionId, `turn-${boundaryTurn}-${boundarySeq}`);
        const result = {
            schemaVersion: 1,
            turn: boundaryTurn,
            seq: boundarySeq,
            status: 'existing',
            decision: 'unavailable',
            carriedAt: Date.now(),
        };
        // 状态栏：边界面板若已被父分支复制过来，只需按同一份 provenance 重新归属
        // （owner 字段仍指向父分支时状态读取会拒绝它）；被删回合的维护已经把父分支
        // 当前面板推到 seed 之外时，改用同一回合已提交的状态结果补一份。
        const childPanelKey = keyOf(session.id, 'panel');
        const childPanelNow = T.status.get(childPanelKey);
        if (Number(childPanelNow?.atSeq ?? -1) === boundarySeq) {
            if (String(childPanelNow?.sessionId ?? '') !== session.id || String(childPanelNow?.branchId ?? '') !== session.id) {
                await T.status.put(childPanelKey, {
                    ...cloneBranchRecord(childPanelNow),
                    sessionId: session.id,
                    branchId: session.id,
                });
                result.status = 'rebound';
            }
        }
        else {
            const parentStatus = T.status.get(turnKey(parentId));
            const readableParent = parentStatus && parentStatus.state === 'completed' && parentStatus.stale !== true ? parentStatus : null;
            const boundaryPanel = readableParent?.result && typeof readableParent.result === 'object' ? readableParent.result : null;
            if (readableParent && boundaryPanel) {
                await T.status.put(turnKey(session.id), {
                    ...cloneBranchRecord(readableParent),
                    sessionId: session.id,
                    branchId: session.id,
                    publicationState: 'published',
                    publicationError: null,
                });
                await T.status.put(childPanelKey, {
                    ...cloneBranchRecord(boundaryPanel),
                    sessionId: session.id,
                    branchId: session.id,
                });
                result.status = 'copied';
            }
            else
                result.status = 'unavailable';
        }
        const decisionKey = keyOf(session.id, 'current');
        const existingDecision = normalizeDecisionRecord(T.decision.get(decisionKey));
        const existingTurn = Number(existingDecision?.turnId);
        if (existingDecision && Number.isSafeInteger(existingTurn) && existingTurn >= boundaryTurn) {
            // 子分支已经有边界回合（或更晚回合）的卡：玩家已消费的卡不复活。
            result.decision = 'existing';
        }
        else {
            const parentDecision = normalizeDecisionRecord(T.decision.get(keyOf(parentId, 'current')));
            // 只有“被玩家输入消费掉”的边界卡才在截断点重新待选；被正文编辑等其它
            // 原因失效的卡依据已经变化，不能复活。
            const consumedCard = parentDecision
                && Number(parentDecision.turnId) === boundaryTurn
                && Number(parentDecision.seq) === boundarySeq
                && (parentDecision.superseded !== true || parentDecision.supersededReason === 'player-input')
                && Array.isArray(parentDecision.options) && parentDecision.options.length > 0
                ? parentDecision : null;
            const childPanel = T.status.get(keyOf(session.id, 'panel'));
            const panelOptions = childPanel?.stale !== true && Number(childPanel?.atSeq ?? -1) === boundarySeq
                ? childPanel?.panel?.options ?? []
                : [];
            const revived = consumedCard
                ? {
                    ...consumedCard,
                    sessionId: session.id,
                    atSeq: boundarySeq,
                    seq: boundarySeq,
                    turnId: boundaryTurn,
                    answered: false,
                    choiceIndex: null,
                    choiceLabel: undefined,
                    customText: undefined,
                    answeredAt: undefined,
                    superseded: false,
                    supersededAt: undefined,
                    supersededReason: undefined,
                    inheritedFrom: parentId,
                    inheritedBoundaryTurn: boundaryTurn,
                    inheritedBoundarySeq: boundarySeq,
                    revivedAt: Date.now(),
                }
                : null;
            const rebuilt = revived ? null : (() => {
                const options = normalizeDecisionRecord({ options: panelOptions })?.options?.slice(0, 3) ?? [];
                if (!options.length)
                    return null;
                return {
                    schemaVersion: 1,
                    source: 'auto',
                    provenance: { ...(childPanel?.provenance ?? {}), reusedFrom: 'status', statusSeq: boundarySeq },
                    sessionId: session.id,
                    atSeq: boundarySeq,
                    seq: boundarySeq,
                    turnId: boundaryTurn,
                    question: '',
                    options,
                    multiSelect: false,
                    answered: false,
                    choiceIndex: null,
                    inheritedFrom: parentId,
                    inheritedBoundaryTurn: boundaryTurn,
                    inheritedBoundarySeq: boundarySeq,
                    rebuiltFromStatus: true,
                    revivedAt: Date.now(),
                };
            })();
            const card = revived ?? rebuilt;
            if (card) {
                await T.decision.put(decisionKey, card);
                result.decision = revived ? 'inherited' : 'rebuilt';
            }
        }
        // 决策仍不可得时不写标记，保留重试：父分支的迟到维护提交边界卡之后，
        // 下一次读取状态仍能把它补进子分支。
        if (result.decision !== 'unavailable') {
            await T.branch.put(keyOf(session.id, 'meta'), {
                ...(cloneBranchRecord(meta) ?? {}),
                boundaryState: result,
                updatedAt: Date.now(),
            });
        }
        return result;
    }
    return { ensureBranch, carryTruncationBoundary };
}
