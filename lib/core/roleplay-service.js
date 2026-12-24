// Generated from runtime/alpha3/src/core/roleplay-service.ts; edit the TypeScript source.
import { keyOf, readUserInfo, writeUserInfo, recordSha256 } from './roleplay-data.js';
import { surfaceTextForSeqs } from './roleplay-context.js';
import { publishedRecordSha256 } from './roleplay-input-state.js';
import { statusTemplateHtml, statusTemplateDiagnostics } from '../status-template.js';
export class MemoryRevisionConflict extends Error {
}
export function createRoleplayService(deps) {
    const { nativeTask, storyBranchIsActive, ensureState, ctx, T, lockedFactsOf, cloneBranchRecord, memorySettingsPolicy, normalizeDecisionRecord, contextWindowKey, cloneContextWindow, normalizeStatusOption } = deps;
    const svc = {
        nativeTask,
        ownsMemoryPreparation: true,
        isStoryBranchActive: storyBranchIsActive,
        async awaitCommitted(branchId, waitMs = 0) {
            const st = ensureState(branchId);
            const pending = (st.commitChain ?? Promise.resolve()).catch((error) => {
                ctx.logger?.warn?.(`roleplay: prior commit failed; continuing from last durable state: ${String(error)}`);
            });
            const boundedWaitMs = Number(waitMs);
            if (!Number.isFinite(boundedWaitMs) || boundedWaitMs <= 0) {
                await pending;
                return { completed: true, timedOut: false };
            }
            let timeoutId;
            const timeout = new Promise((resolve) => {
                timeoutId = setTimeout(() => resolve({ completed: false, timedOut: true }), boundedWaitMs);
            });
            const result = await Promise.race([
                pending.then(() => ({ completed: true, timedOut: false })),
                timeout,
            ]);
            clearTimeout(timeoutId);
            if (result?.timedOut) {
                ctx.logger?.warn?.(`roleplay: prior Phase-B commit still running after ${boundedWaitMs}ms; using last durable snapshot`);
            }
            return result;
        },
        surfaceText(sessionId, seqs) {
            const session = ctx.sessions.get(sessionId);
            if (!session)
                return '';
            return surfaceTextForSeqs(session, seqs);
        },
        lockedFacts(branchId) {
            return lockedFactsOf(T, branchId);
        },
        memoryHead(branchId) {
            return T.memory.get(keyOf(branchId, 'head')) ?? null;
        },
        async memoryUpdate(branchId, patch, expectedRevision) {
            const table = T.memory, key = keyOf(branchId, 'head');
            const next = (current) => {
                // Compare at the storage writer, after queued background notes and
                // story commits. The panel lock cannot observe a pending publication.
                if (expectedRevision !== undefined &&
                    publishedRecordSha256(current, table.versionOf?.(key, current)) !== expectedRevision) {
                    throw new MemoryRevisionConflict();
                }
                return {
                    ...(current ?? { deltas: [], lockedFacts: [] }),
                    ...cloneBranchRecord(patch),
                    schemaVersion: 1,
                    version: (Number(current?.version) || 1) + 1,
                };
            };
            const head = table.get(key);
            if (!head) {
                // Publish the first revision as one record. The scoped storage owner
                // can arbitrate concurrent first writes without installing an empty head.
                const first = next(head);
                if (!table.putIfAbsent) {
                    await table.put(key, first);
                    return first;
                }
                if (await table.putIfAbsent(key, first))
                    return first;
            }
            return table.update(key, next);
        },
        sceneCurrent(branchId) {
            return T.scene.get(keyOf(branchId, 'current')) ?? null;
        },
        branchLineage(session) {
            const chain = [];
            let cur = session;
            let depth = 0;
            while (cur && depth < 64) {
                chain.push({ sessionId: cur.id, parentSession: cur.header?.parentSession ?? null, seedLength: cur.inheritedEventCount ?? null });
                if (!cur.header?.parentSession)
                    break;
                cur = ctx.sessions.get(cur.header.parentSession);
                depth++;
            }
            return chain;
        },
        settings(branchId) {
            return memorySettingsPolicy(branchId).effective;
        },
        async setSettings(branchId, patch) {
            const prev = T.branch.get(keyOf(branchId, 'settings')) ?? {};
            const next = { ...prev, ...patch, updatedAt: Date.now() };
            await T.branch.put(keyOf(branchId, 'settings'), next);
            return next;
        },
        versions(branchId) {
            return T.branch.get(keyOf(branchId, 'versions')) ?? { anchors: {} };
        },
        async recordVersion(branchId, anchorSeq, turn, seq) {
            const key = keyOf(branchId, 'versions');
            if (!T.branch.get(key))
                await T.branch.put(key, { anchors: {} });
            return T.branch.update(key, (current) => {
                const rec = cloneBranchRecord(current) ?? { anchors: {} };
                const group = cloneBranchRecord(rec.anchors?.[String(anchorSeq)]) ?? { entries: [] };
                const nextEntry = { turn: Number(turn), seq: Number(seq) };
                // Phase-B retries and an idle compatibility callback can observe the
                // same completed assistant twice.  Version history is a set of durable
                // assistant occurrences, so retrying must not create a duplicate slot.
                if ((group.entries ?? []).some((entry) => Number(entry?.seq) === nextEntry.seq))
                    return rec;
                group.entries = [...(group.entries ?? []), nextEntry]
                    .sort((a, b) => a.seq - b.seq);
                rec.anchors = { ...(rec.anchors ?? {}), [String(anchorSeq)]: group };
                return rec;
            });
        },
        statusSpec(branchId) {
            return T.status.get(keyOf(branchId, 'spec')) ?? null;
        },
        async setStatusSpec(branchId, text, atSeq, repairId) {
            const previous = T.status.get(keyOf(branchId, 'spec')) ?? {};
            // Retain import provenance, but never restore the old template over an intentional edit.
            const rec = { ...previous, schemaVersion: 1, verified: false, editedFrom: { sha256: recordSha256(previous), source: 'setting-edit', seq: atSeq, ...(repairId ? { repairId } : {}) },
                text: String(text ?? ''), templateHtml: statusTemplateDiagnostics(text).mode === 'author' ? statusTemplateHtml(text) : '', updatedAt: Date.now(), ...(Number.isSafeInteger(atSeq) ? { updatedAtSeq: atSeq } : {}) };
            await T.status.put(keyOf(branchId, 'spec'), rec);
            return rec;
        },
        rulesOf(branchId) {
            return T.rules.get(keyOf(branchId, 'spec')) ?? null;
        },
        async setRules(branchId, record, atSeq) {
            const next = { ...record, schemaVersion: 1, updatedAt: Date.now(), ...(Number.isSafeInteger(atSeq) ? { updatedAtSeq: atSeq } : {}) };
            await T.rules.put(keyOf(branchId, 'spec'), next);
            return next;
        },
        opening(branchId) {
            return T.opening.get(keyOf(branchId, 'scene')) ?? null;
        },
        async setOpening(branchId, text, atSeq) {
            const rec = { text: String(text ?? ''), updatedAt: Date.now(), ...(Number.isSafeInteger(atSeq) ? { updatedAtSeq: atSeq } : {}) };
            await T.opening.put(keyOf(branchId, 'scene'), rec);
            return rec;
        },
        userInfo() {
            return readUserInfo();
        },
        async setUserInfo(record) {
            const next = { ...(readUserInfo() ?? {}), ...record, updatedAt: Date.now() };
            writeUserInfo(next);
            return next;
        },
        decision(branchId) {
            return normalizeDecisionRecord(T.decision.get(keyOf(branchId, 'current')));
        },
        contextWindow(branchId) {
            const value = T.branch.get(contextWindowKey(branchId));
            return value ? cloneContextWindow(value) : null;
        },
        async askDecision(branchId, record, assertActive) {
            const rec = {
                source: record?.source ?? 'tool',
                seq: Number.isSafeInteger(record?.seq) ? record.seq : 0,
                turnId: record?.turnId ?? null,
                question: String(record?.question ?? ''),
                header: record?.header !== undefined ? String(record.header).slice(0, 60) : undefined,
                options: Array.isArray(record?.options)
                    ? record.options
                        .map(normalizeStatusOption)
                        .filter((o) => o.label)
                        .map((o) => ({
                        ...o,
                        label: o.label.slice(0, 60),
                        description: o.description ? o.description.slice(0, 120) : undefined,
                    }))
                        .slice(0, 4)
                    : [],
                multiSelect: record?.multiSelect === true,
                answered: false,
                choiceIndex: null,
                time: Date.now(),
            };
            const key = keyOf(branchId, 'current');
            return deps.withDecisionMutationLock(branchId, async () => {
                if (assertActive) {
                    // A previous call, an answer or the next turn may have acquired the
                    // same branch lock while this tool was waiting to publish.
                    assertActive();
                    const current = T.decision.get(key);
                    if (current && Number(current.turnId) >= Number(rec.turnId))
                        throw Error('本轮已有决策卡');
                }
                await T.decision.put(key, rec);
                return rec;
            });
        },
    };
    return svc;
}
