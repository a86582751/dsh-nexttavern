// Generated from runtime/alpha3/src/memory/memory-notes-writer.ts; edit the TypeScript source.
import { randomUUID } from 'node:crypto';
import { selectedStoryHistorySnapshot, directorNotesForBranch, storyCadenceSlots } from './memory-history.js';
import { scopedLedgerItems } from './memory-provenance.js';
import { captureMemoryStoryText, cleanStoryText, memoryStorySourceKeys } from './memory-story-text.js';
export function createDirectorNotesWriter(options) {
    const { config: cfg, getEngine, branchSettings, assertBranchActive, isRoleplaySession, inspectCompactionState, summarizeDetailed } = options;
    const notesBusy = new Set();
    const activeNotes = new Map();
    const noteWrites = new Map();
    async function writeNotes(sessionId, action) {
        const previous = noteWrites.get(sessionId) ?? Promise.resolve();
        const current = previous.catch(() => { }).then(action);
        noteWrites.set(sessionId, current);
        try {
            return await current;
        }
        finally {
            if (noteWrites.get(sessionId) === current)
                noteWrites.delete(sessionId);
        }
    }
    // An editor can join behind a suspended write, including a checkpoint of
    // the preceding batch. A rejected save affects only its own caller.
    async function settleWrites(sessionId, signal) {
        let tail = noteWrites.get(sessionId);
        while (tail) {
            await tail.catch(() => { });
            signal?.throwIfAborted?.();
            tail = noteWrites.get(sessionId);
        }
    }
    function refreshDirectorNotes(session, ...args) {
        if (activeNotes.has(session.id))
            return Promise.reject(new Error('导演笔记整理正在进行中，请稍后再试'));
        const run = { edited: false };
        activeNotes.set(session.id, run);
        run.pending = performDirectorNotes(session, run, ...args).finally(() => activeNotes.delete(session.id));
        return run.pending;
    }
    async function performDirectorNotes(session, run, _agent, signal, commandId, { automatic = false, force = false, background = false, retryBackground } = {}) {
        notesBusy.add(session.id);
        try {
            const engine = getEngine();
            if (typeof engine?.memoryUpdate !== 'function')
                throw new Error('roleplay 核心未就绪');
            if (typeof engine.awaitCommitted === 'function')
                await engine.awaitCommitted(session.id);
            if (noteWrites.has(session.id))
                await settleWrites(session.id, signal);
            signal?.throwIfAborted?.();
            if (!automatic && inspectCompactionState(session).openTurn !== null)
                throw new Error('导演笔记整理只能在 agent 空闲时执行');
            let storyText = captureMemoryStoryText(session, engine.captureStoryText);
            const entries = storyText.rows(selectedStoryHistorySnapshot(session));
            assertBranchActive(session);
            if (entries.length === 0)
                return { kind: 'notes', changed: false, entries: 0, reason: 'no-completed-story' };
            const originalKeys = memoryStorySourceKeys(entries);
            const stored = engine.memoryHead?.(session.id) ?? {};
            run.edited = false;
            const checkEditor = () => {
                if (run.edited)
                    throw new Error('导演笔记已由用户修改，后台结果未覆盖用户编辑');
            };
            const existing = directorNotesForBranch(stored, session, entries, originalKeys);
            let processed = force ? 0 : (existing?.sourceKeys.length ?? 0);
            if (retryBackground && existing) {
                // Only the selected, source-verified notes can establish coverage.
                // The task owner checks the original event hashes for this no-op.
                const { events } = retryBackground;
                if (entries[processed]?.seq !== events[0].seq && Array.isArray(existing.sourceSeqs)) {
                    const start = existing.sourceSeqs.lastIndexOf(events[0].seq);
                    if (start >= 0 && start + events.length <= processed && events.every((event, i) => entries[start + i]?.seq === event.seq))
                        return { kind: 'notes', changed: false, entries: processed, reason: 'already-covered' };
                }
            }
            if (!force && processed === entries.length)
                return { kind: 'notes', changed: false, entries: processed, reason: 'up-to-date' };
            const indexBySeq = new Map();
            entries.forEach((entry, index) => { if (!indexBySeq.has(entry.seq))
                indexBySeq.set(entry.seq, index); });
            let previous = force ? '' : (existing?.text ?? '');
            // The selected note can come from the inherited prefix. Its original
            // generation names the exact text retained by appendDelta below.
            let predecessor = !force && typeof existing?.generationId === 'string'
                ? existing.generationId : undefined;
            const settings = branchSettings(session);
            const batchChars = Math.max(10000, Number(settings?.notesBatchChars ?? cfg.notesBatchChars) || 100000);
            const maxTokens = background ? undefined : Math.max(1024, Number(settings?.maxSummaryTokens ?? cfg.maxSummaryTokens) || 16384);
            const timeoutMs = automatic
                ? Math.max(1000, Number(settings?.autoNotesTimeoutMs ?? cfg.autoNotesTimeoutMs) || 300000)
                : Math.max(30000, Number(settings?.summaryTimeoutMs ?? cfg.summaryTimeoutMs) || 300000);
            const locked = Array.isArray(stored.lockedFacts) ? scopedLedgerItems(stored.lockedFacts, session) : [];
            const lockedText = locked.map((fact) => typeof fact === 'string' ? fact : String(fact?.text ?? '')).filter(Boolean).join('\n');
            let batches = 0;
            while (processed < entries.length) {
                if (batches) {
                    if (noteWrites.has(session.id))
                        await settleWrites(session.id, signal);
                    checkEditor();
                }
                signal?.throwIfAborted?.();
                const batch = [], prose = [];
                let chars = 0;
                // Later turns can now fit in this batch. Recreate the frozen request
                // boundary and let the task id decide whether its inputs still match.
                const end = retryBackground ? Math.min(entries.length, processed + retryBackground.events.length) : entries.length;
                while (processed + batch.length < end) {
                    const entry = entries[processed + batch.length];
                    const user = entry.role === 'user';
                    const text = user ? entry.text : cleanStoryText(entry.text, entry.role, storyText.capture?.protocolAt?.(entry.seq)).text;
                    if (!retryBackground && batch.length && batch.at(-1).turn !== entry.turn && chars + text.length > batchChars)
                        break;
                    batch.push(entry);
                    prose.push(`[${user ? '用户' : '叙事者'} · turn:${entry.turn} · seq:${entry.seq}]\n${text}`);
                    chars += text.length;
                }
                const sourceText = prose.join('\n\n');
                const appendDelta = Boolean(previous) && !force;
                const updateStart = processed;
                const result = await summarizeDetailed({ session, previousSummary: previous, sourceText, lockedText, maxTokens, timeoutMs, signal, appendDelta,
                    background, sourceSeqs: batch.map(entry => entry.seq), taskStage: background ? 'background-notes' : 'notes',
                    ...(retryBackground ? { retryBackground: retryBackground.id } : {}) });
                signal?.throwIfAborted?.();
                processed += batch.length;
                // The model handles new evidence and explicit corrections only. Preserve
                // the verified prefix verbatim; never pay for a complete rewrite on each
                // story turn. Full consolidation remains the compaction path.
                previous = appendDelta
                    ? `${previous}\n\n## 剧情更新 · seq:${batch[0].seq}–${batch.at(-1).seq}\n最新有证据的更正与状态变化优先于旧快照；未被更正的旧事实继续有效。\n\n${result.text}`
                    : result.text;
                for (const fact of locked) {
                    const value = typeof fact === 'string' ? fact : String(fact?.text ?? '');
                    if (value && !previous.includes(value))
                        previous += `\n\n用户锁定事实：\n${value}`;
                }
                batches += 1;
                // A later batch may fail. Commit the same story prefix for both
                // the notes checkpoint and the scheduler's completed turns.
                const prefix = processed === entries.length ? entries : entries.slice(0, processed);
                const checkpoint = {
                    schemaVersion: 1, generationId: randomUUID(), branchId: session.id,
                    projectionMode: appendDelta ? 'append-delta' : 'full', updateSourceKeys: originalKeys.slice(updateStart, processed),
                    ...(appendDelta && predecessor ? { appendedToGenerationId: predecessor } : {}),
                    text: previous, sourceKeys: originalKeys.slice(0, processed), sourceSeqs: prefix.map(entry => entry.seq),
                    sessionId: session.id, sourceEntryCount: processed, throughSeq: entries[processed - 1].seq,
                    updatedAt: Date.now(), commandId: commandId ?? null, validated: true,
                };
                await writeNotes(session.id, async () => {
                    signal?.throwIfAborted?.();
                    assertBranchActive(session);
                    checkEditor();
                    storyText = captureMemoryStoryText(session, engine.captureStoryText, storyText);
                    const currentKeys = memoryStorySourceKeys(storyText.rows(selectedStoryHistorySnapshot(session)));
                    if (originalKeys.some((key, index) => currentKeys[index] !== key))
                        throw new Error('整理期间当前分支剧情已变更；未保存过期笔记');
                    const head = engine.memoryHead?.(session.id) ?? {};
                    const previousCheckpoints = Array.isArray(head.directorCheckpoints) ? head.directorCheckpoints : [];
                    const decorate = (item) => {
                        const index = indexBySeq.get(item.evidenceSeq);
                        if (index === undefined)
                            throw new Error('后台记忆缺少当前分支来源，未保存结果');
                        return { ...item, schemaVersion: 1, sessionId: session.id, atSeq: item.evidenceSeq,
                            turnId: entries[index].turn, batchThroughSeq: checkpoint.throughSeq,
                            sourceGeneration: checkpoint.generationId, sourceKey: originalKeys[index] };
                    };
                    const merge = (prior, incoming) => {
                        const values = Array.isArray(prior) ? prior : [];
                        return [...values, ...incoming.map(decorate).filter(item => !values.some(old => old.sourceKey === item.sourceKey &&
                                old.summary === item.summary && old.claim === item.claim && old.canon === item.canon))];
                    };
                    await engine.memoryUpdate(session.id, {
                        directorNotes: checkpoint,
                        directorCheckpoints: [...previousCheckpoints.filter((item) => item.throughSeq !== checkpoint.throughSeq), checkpoint].slice(-32),
                        notesCadence: { schemaVersion: 1, branchId: session.id, slots: storyCadenceSlots(prefix),
                            updatedAt: Date.now(), throughSeq: checkpoint.throughSeq },
                        ...(background ? {
                            deltas: merge(head.deltas, result.deltas ?? []),
                            pendingConfirmations: merge(head.pendingConfirmations, result.conflicts ?? []),
                            version: (Number(head.version) || 1) + 1, updatedAtSeq: checkpoint.throughSeq,
                        } : {}),
                    });
                });
                // A retry authorizes exactly this batch. The scheduler owns later turns.
                if (retryBackground)
                    break;
                predecessor = checkpoint.generationId;
            }
            return { kind: 'notes', changed: true, entries: processed, batches, chars: previous.length };
        }
        finally {
            notesBusy.delete(session.id);
        }
    }
    async function saveDirectorNotes(session, text, edit) {
        if (!session || !isRoleplaySession(session))
            throw new Error('当前会话不是角色扮演会话');
        const engine = getEngine();
        let storyText = captureMemoryStoryText(session, engine.captureStoryText);
        const entries = storyText.rows(selectedStoryHistorySnapshot(session));
        const sourceKeys = memoryStorySourceKeys(entries);
        await writeNotes(session.id, async () => {
            storyText = captureMemoryStoryText(session, engine.captureStoryText, storyText);
            const currentKeys = memoryStorySourceKeys(storyText.rows(selectedStoryHistorySnapshot(session)));
            if (sourceKeys.some((key, index) => currentKeys[index] !== key))
                throw new Error('保存期间当前分支剧情已变更；未保存过期笔记');
            const throughSeq = entries.at(-1)?.seq ?? -1, updatedAt = Date.now();
            await engine.memoryUpdate(session.id, {
                directorNotes: {
                    schemaVersion: 1, generationId: randomUUID(), branchId: session.id,
                    text: String(text), sourceKeys, sourceSeqs: entries.map(entry => entry.seq),
                    sessionId: session.id, sourceEntryCount: entries.length, throughSeq, updatedAt, manual: true,
                },
                notesCadence: { schemaVersion: 1, branchId: session.id, slots: storyCadenceSlots(entries), updatedAt, throughSeq },
                ...(edit?.lockedFacts ? { lockedFacts: edit.lockedFacts } : {}),
            }, edit?.expectedRevision);
            // Only a committed edit can supersede an in-flight generation. No
            // per-session counter needs to outlive the job that read the old head.
            const run = activeNotes.get(session.id);
            if (run)
                run.edited = true;
        });
    }
    const busy = notesBusy;
    return {
        refreshDirectorNotes, saveDirectorNotes, busy,
        pending: (sessionId) => activeNotes.get(sessionId)?.pending,
    };
}
