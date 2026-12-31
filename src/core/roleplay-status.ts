import {
textAlias,
    normalizeStatusOption,
    authoredStatusTemplate,
    statusPanelForSpec,
    normalizeStatusRecord,
    normalizeDecisionRecord,
} from './roleplay-status-presentation.js';
import { createHash, randomUUID, type Hash } from 'node:crypto';
import { maintenancePrompt } from './tavern-task-context.js';
import { keyOf, sha256, recordSha256, stableJson, textOf, provenanceSeq, estimateTokens } from './roleplay-data.js';
import { recordsAtPrefix } from './roleplay-storage.js';
import { eventsOf, surfaceEntries, canonicalAssistantForTurn } from './roleplay-context.js';
import { taskStoryOrigin } from './tavern-task-context.js';
import { fenceCardContent } from './tavern-card.js';
import { StoppedStatusTask, TaskValidationError, isInlinePending } from './tavern-tasks.js';
import { isTaskRequestRejection, taskFailureDetails } from './tavern-task-support.js';
import { importActiveKey } from './roleplay-import.js';
import {createRoleplayStatusControlFactsV1} from './roleplay-status-control-facts.js';
import type {
StatusDependencies,
    StatusSession,
    StatusRecord,
    StatusSource,
    StatusEvent,
    StatusJob,
    StatusTable,
    FixedStatusContext,
    StatusInputBasis,
    StoryEvidence,
    StatusRunOptions,
} from './roleplay-status-types.js';
import type { TaskAgent } from './tavern-task-types.js';
import type { ImportRecord, ImportPointer } from './roleplay-import-types.js';
export function createRoleplayStatus(deps: StatusDependencies) {
    const {

    ctx,
         storyBranchIsActive,
         T,
         cloneBranchRecord,
         taskCancellation,
         ensureBranch,
         modelPolicy,
         sameModelRoute,
         retrieveWorldbook,
         cfg,
         llmJson,
         resolveRoute,
         STATUS_SYSTEM,
         DEFAULT_CONFIG,
         importRecordKey,
         spanText,


    } = deps;
    // Status owns a separate turn-end transaction. Neither Phase-A snapshots nor
    // memory/continuity worker success are prerequisites for this obligation.
    const statusJobs = new Map<string, StatusJob>();
    const statusLocks = new Map<string, Promise<unknown>>();
    const statusRetryTimers = new Map<string, ReturnType<typeof setTimeout>>();
    const statusRetryCounts = new Map<string, number>();
    const statusRunStartSeq = new Map<string, number>();
    const statusRecoveredSessions = new Set<string>();
    let statusDisposed = false;
    const stop = new AbortController();
    let closed: Promise<void> | undefined;
    function close(): Promise<void> {
        if (closed) return closed;
        statusDisposed = true;
        for (const timer of statusRetryTimers.values()) clearTimeout(timer);
        statusRetryTimers.clear();
        stop.abort(new Error('ROLEPLAY_STATUS_STOPPED'));
        closed = Promise.allSettled([...statusJobs.values()]).then(() => {});
        return closed;
    }
    ctx.effect(() => close, 'roleplay: status retry cleanup');
    // Retry and publication share one branch queue so a late worker cannot overwrite newer status.
    const withStatusLock = async <T,>(branchId: string, fn: () => Promise<T>): Promise<T> => {
        const prior = statusLocks.get(branchId) ?? Promise.resolve();
        const current = prior.catch(() => {
        }).then(fn);
        statusLocks.set(branchId, current);
        try {
            return await current;
        }
        finally {
            if (statusLocks.get(branchId) === current)
                statusLocks.delete(branchId);
        }
    };
    const statusTaskKey = (session: StatusSession, event: StatusEvent) => keyOf(session.id, `turn-${Number(event.data!.turn)}-${Number(event.seq)}`);
    function readPendingOutputRows(sessionId: string): readonly {readonly table: 'status'; readonly key: string}[] {
        if (statusDisposed)
            return [];
        const prefix = keyOf(sessionId, ''), keys = new Set<string>();
        // These private queues contain only exact keys created by statusTaskKey.
        // The prefix selects their original Session; it never classifies durable
        // rows or grants authority to other addresses with a matching shape.
        for (const pending of [statusJobs, statusRetryTimers]) {
            for (const key of pending.keys()) {
                if (key.startsWith(prefix))
                    keys.add(key);
            }
        }
        if (keys.size)
            keys.add(keyOf(sessionId, 'panel'));
        return [...keys].sort().map(key => ({table: 'status' as const, key}));
    }
    const statusSource = (session: StatusSession, event: StatusEvent | null | undefined): StatusSource | null => {
        if (!storyBranchIsActive(session))
            return null;
        if (!event || canonicalAssistantForTurn(session, event.data?.turn)?.seq !== event.seq)
            return null;
        const start = eventsOf(session).findLast(item => item.type === 'turn/start' &&
            Number(item.data?.turn) === Number(event.data!.turn)
            && item.seq < event.seq);
        if (!start)
            return null;
        const {openingSeq} = taskStoryOrigin(session, event);
        // An imported opening has a program activation anchor, not a fictional
        // player action manufactured from the earlier authoring questionnaire.
        const user = openingSeq !== undefined ? {
            seq: openingSeq, text: ''
        } : surfaceEntries(session).filter(entry => entry.kind === 'user' && entry.seq > start.seq && entry.seq < event.seq).at(-1);
        if (!user)
            return null;
        return {
            branchId: session.id,
            turnId: Number(event.data!.turn),
            assistantSeq: Number(event.seq),

            sourceSeqs: [Number(user.seq), Number(event.seq)],

            sourceHash: recordSha256({
                user: user.text, narrative: textOf(event.data!.message?.content)
            }),
        };
    };
    const statusSourceLive = (session: StatusSession,
         event: StatusEvent | null | undefined,
         source: StatusSource | undefined) => !statusDisposed
        && recordSha256(statusSource(session,
         event)) === recordSha256(source);
    // Namespace DATA needs this owner's exact table/Session, not the live
    // prose association used by the scheduler and selected panel below.
    const statusFactsTable=T.status,statusFactsLookup=deps.sessionForRowFacts;
    const {readOwnedStatusControlFacts}=createRoleplayStatusControlFactsV1({
        table:statusFactsTable,sessionForRowFacts:statusFactsLookup,
        assertOwnerAvailable:()=>{
            if(statusDisposed||deps.T!==T||T.status!==statusFactsTable
                ||deps.sessionForRowFacts!==statusFactsLookup)
                throw Error('STATUS_CONTROL_OWNER_CHANGED');
        },
    });
    const selectedStatusRecord = (session: StatusSession, latest: StatusEvent | null = latestStatusEvent(session)) => {
        const record = normalizeStatusRecord(T.status.get(keyOf(session.id, 'panel')));
        if(latest&&record?.atSeq!==latest.seq&&deps.schemaMaintenance?.(session,latest))return null;
        if (!record?.provenance)
            return record;
        const event = eventsOf(session).find(item => item.seq === record.atSeq);
        const source = statusSource(session, event);
        if (!source || record.sessionId !== session.id || record.stale
            ||
                source.sourceHash !== record.provenance.sourceHash
            ||
                recordSha256(source.sourceSeqs) !== recordSha256(record.provenance.sourceSeqs))
            return null;
        return record;
    };
    const latestStatusEvent = (session: StatusSession) => {
        for (const entry of surfaceEntries(session).reverse()) {
            if (entry.kind !== 'assistant')
                continue;
            const event = canonicalAssistantForTurn(session, entry.turn);
            if (event)
                return event;
        }
        return null;
    };
    const selectedStatusGeneration = (session: StatusSession, event: StatusEvent | null = latestStatusEvent(session)) => {
        if(event&&deps.schemaMaintenance?.(session,event))return {kind:'schema-maintenance' as const};
        const record = event ? cloneBranchRecord(T.status.get(statusTaskKey(session, event))) : null;
        if (record && !statusSourceLive(session, event, record.source))
            return {
                ...record, state: 'stale', result: null
            };
        return record ?? null;
    };
    const statusFixedContext = (session: StatusSession): FixedStatusContext => {
        const projected=deps.fixedAuthorContext?.(session);
        if(projected)return projected;
        const prefix = `${session.id}__`;
        const entries = (table: StatusTable) => [...recordsAtPrefix(table,prefix)].filter(([,value]) => value)
            .sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => ({
            key, record: cloneBranchRecord(value)
        }));
        // Fixed author rules are not plot compression candidates. Accounting and
        // conditional route rules can live in any imported module, not only spec.
        return {
            cards: entries(T.cards),
            worldbook: entries(T.worldbook),

            rules: cloneBranchRecord(T.rules.get(keyOf(session.id, 'spec'))) ?? null
        };
    };
    // Keep provenance in the durable hash above. Source archives can contain a
    // second copy of the entire card; generation only needs the saved author
    // fields. Strip storage metadata at record level, never inside author data.
    const statusAuthorRecord = (record: Record<string, unknown> | null) => record
        && Object.fromEntries(Object.entries(record).filter(([key]) => ![
            'sources',
            'source',
            'editedFrom',
            'schemaVersion',
            'importId',
            'sourceRecordSessionId',
            'sessionId',
            'branchId',
            'atSeq',
            'updatedAt',
            'createdAt',
            'verified'
        ].includes(key)));
    const statusAuthorContext = (fixed: FixedStatusContext) => ({
        // Legacy free-form personas can contain inventory/condition rules in any
        // language. Keep them until explicit status-rule provenance can replace
        // them; guessing with keywords silently drops custom resources.
        cards: fixed.cards.map(({ key, record }) => ({
            key, record: statusAuthorRecord(record)
        })),

        worldbook: fixed.worldbook.filter(e => e.record.enabled !== false && e.record.alwaysOn === true).map(({ key, record }) => ({
            key, record: statusAuthorRecord(record)
        })),

        coreRules: fixed.rules?.core ?? null,
    });
    // Logical Story can expand compacted history or replace an earlier row.
    // The native log's append cursor alone cannot certify this projection.
    type Evidence = {seq:number;role:string|undefined;text:string};
    type StatusHistory = {rows:Evidence[];digest:Hash;assistantHashes:string[]};
    const histories = new WeakMap<StatusSession,StatusHistory>();
    function selectedPrefix(session:StatusSession, history:readonly StoryEvidence[], end:number) {
        let prefix = histories.get(session);
        // A slow earlier turn may finish after a newer one. Check only the
        // requested prefix without discarding the longer selection on a hit.
        for (let i = 0; prefix && i <= end && i < prefix.rows.length; i++) {
            const row = prefix.rows[i]!, current = history[i]!;
            if (row.seq !== current.seq || row.role !== (current.role ?? current.kind) || row.text !== current.text) {
                prefix = undefined;
                break;
            }
        }
        if (!prefix) {
            prefix = {rows:[], digest:createHash('sha256').update('['), assistantHashes:[]};
            histories.set(session,prefix);
        }
        // Match recordSha256(rows) exactly. Only the selected suffix needs
        // encoding. An interrupted publication can use any prior assistant.
        const {rows,digest,assistantHashes} = prefix;
        for (let i = rows.length; i <= end; i++) {
            const entry = history[i]!;
            const row = Object.freeze({seq:entry.seq, role:entry.role ?? entry.kind, text:entry.text});
            if (i) digest.update(',');
            digest.update(stableJson(row)!);
            rows.push(row);
            if (row.role === 'assistant') assistantHashes[i] = digest.copy().update(']').digest('hex');
        }
        return prefix;
    }
    const statusStoryContext = (session: StatusSession,
         event: StatusEvent,
         specHash: string,
         fixedContextHash: string,
         inputBasis: StatusInputBasis | null | undefined) => {
        const compaction = ctx.get('compaction') as {
            storyEvidence?(session: StatusSession): StoryEvidence[];
        } | undefined;
        const history:readonly StoryEvidence[] = compaction?.storyEvidence?.(session) ?? surfaceEntries(session);
        const end = history.findIndex(entry => entry.seq === event.seq && (entry.role ?? entry.kind) === 'assistant');
        if (end < 0)
            throw new Error('当前状态缺少已选分支剧情来源，不能按初始模板重置');
        const {rows,assistantHashes} = selectedPrefix(session, history, end);
        const selected = rows.length === end + 1 ? rows : rows.slice(0, end + 1);
        const selectedHistoryHash = assistantHashes[end]!;
        if (inputBasis?.selectedHistoryHash === selectedHistoryHash) {
            const priorIndex = inputBasis.previousStatusSource
                ? selected.findIndex(entry => entry.seq === inputBasis.previousStatusSource!.assistantSeq && entry.role === 'assistant') : -1;
            if (!inputBasis.previousStatusSource || priorIndex >= 0 && priorIndex < end)
                return {
                    ...cloneBranchRecord(inputBasis),
                    selectedStorySinceStatus: selected.slice(priorIndex + 1),
                };
        }
        // The display pointer can be stale or absent after an interrupted
        // publication. Walk selected Story order, not storage order or seq
        // magnitude: replacements and archived entries keep their own positions.
        const panel = T.status.get(keyOf(session.id, 'panel'));
        let events:readonly StatusEvent[]|undefined;
        const eventAt = (seq: number) => {
            events ??= eventsOf(session);
            return events[seq]?.seq === seq ? events[seq] : events.find(row => row.seq === seq);
        };
        const checkpoint = (candidate:StatusRecord | null | undefined,index:number) => {
            const proof = candidate?.provenance;
            if (!candidate?.panel || candidate.stale || candidate.sessionId !== session.id
                || candidate.atSeq !== selected[index]!.seq || !proof
                || proof.specHash !== specHash || proof.fixedContextHash !== fixedContextHash) return;
            const prefixHash = assistantHashes[index]!;
            const hasHistoryHash = typeof proof.historyHash === 'string';
            // Unhashed legacy panels can only cover the unchanged append prefix.
            if (hasHistoryHash ? proof.historyHash !== prefixHash : !selected.slice(0,index+1).every(entry =>
                entry.seq <= candidate.atSeq! && eventAt(entry.seq)?.surfaceOp === 'append')) return;
            const source = statusSource(session, eventAt(candidate.atSeq));
            if (!source || source.sourceHash !== proof.sourceHash
                || recordSha256(source.sourceSeqs) !== recordSha256(proof.sourceSeqs)) return;
            return {
                selectedHistoryHash,
                previousStatus: cloneBranchRecord(candidate.panel),
                previousStatusSource: {...source, historyHash:prefixHash,
                    validation:hasHistoryHash ? 'history-hash' : 'original-append-prefix'},
                selectedStorySinceStatus: selected.slice(index + 1)
            };
        };
        for (let index = end - 1; index >= 0; index--) {
            const entry = selected[index]!;
            if (entry.role !== 'assistant') continue;
            const visible = checkpoint(panel,index);
            if (visible) return visible;
            const original = eventAt(entry.seq);
            if (!original) continue;
            const stored = T.status.get(statusTaskKey(session, original));
            if (stored?.state !== 'completed') continue;
            const durable = checkpoint(stored.result,index);
            if (durable) return durable;
        }
        return {selectedHistoryHash, previousStatus:null, previousStatusSource:null, selectedStorySinceStatus:selected.slice()};
    };
    function runStatusObligation(session: StatusSession,
         event: StatusEvent | null | undefined,
         via = 'turn-end',
         options: StatusRunOptions = {},
         purpose: 'settlement' | 'recovery' = 'settlement'): Promise<StatusRecord | null | undefined> & {
        admission?: Promise<unknown>;
    } {
        if(event&&deps.schemaMaintenance?.(session,event))return Promise.resolve(null);
        return runLegacyStatusObligation(session,event,via,options,purpose);
    }
    function runLegacyStatusObligation(session: StatusSession, event: StatusEvent | null | undefined, via:string,
        {force=false,agent,signal,endedRebuild}:StatusRunOptions, purpose:'settlement'|'recovery'):ReturnType<typeof runStatusObligation> {
        const source = statusSource(session, event);
        if (!event || !source || statusDisposed)
            return Promise.resolve(null);
        const taskKey = statusTaskKey(session, event);
        if (statusJobs.has(taskKey)) {
            const existing = statusJobs.get(taskKey)!;
            existing.cancellation.follow(signal);
            return existing;
        }
        const cancellation = taskCancellation(signal);
        cancellation.follow(stop.signal);
        signal = cancellation.signal;
        const retryTimer = statusRetryTimers.get(taskKey);
        if (retryTimer) {
            clearTimeout(retryTimer);
            statusRetryTimers.delete(taskKey);
        }
        let admitted!: (value: unknown) => void;
        const admission = new Promise<unknown>(resolve => {
            admitted = resolve;
        });
        // Register synchronously before any await so event + idle + tool retries
        // cannot admit duplicate workers for the same canonical result.
        const job = Promise.resolve().then(async () => {
            let record = cloneBranchRecord(T.status.get(taskKey));
            let spec: StatusRecord | undefined;
            let resultCommitted = false;
            try {
                if (!force && record?.state === 'failed') return record;
                if (endedRebuild) {
                    if (record?.generationKey !== endedRebuild.generationKey || record.state !== 'waiting-main') return record;
                    if (!endedRebuild.submitted) throw new StoppedStatusTask('本次刷新未提交状态栏结果，请手动重试');
                    purpose = 'recovery';
                }
                // Recovery owns the admitted Source, not a new generation over
                // edited prose. Keep its stale facts for explicit rebuilding.
                if (purpose === 'recovery' && !force && record?.source
                    && record.source.sourceHash !== source.sourceHash) {
                    if (endedRebuild) throw new StoppedStatusTask('正文已修改，请按当前版本刷新状态栏');
                    return record;
                }
                await ensureBranch(session);
                spec = cloneBranchRecord(T.status.get(keyOf(session.id, 'spec')));
                if (!spec?.text || !spec.templateHtml)
                    spec = await recoverStatusSpecFromImport(session) ?? spec;
                const specHash = recordSha256(spec);
                const fixedContext = statusFixedContext(session);
                const fixedContextHash = recordSha256(fixedContext);
                const compatibleBasis = !force && record?.source?.sourceHash === source.sourceHash
                    && record.specHash === specHash
                    && record.fixedContextHash === fixedContextHash ? record.inputBasis : null;
                const storyContext = statusStoryContext(session, event, specHash, fixedContextHash, compatibleBasis);
                const storyContextHash = recordSha256(storyContext);
                // Recovery resumes the original semantic input. An earlier
                // edit can change this context while the latest Story stays
                // byte-identical; only a new settlement or explicit rebuild
                // may replace that obligation with a different task.
                if (purpose === 'recovery' && !force && record?.inputBasis
                    && (record.specHash !== specHash || record.fixedContextHash !== fixedContextHash
                        || record.storyContextHash !== storyContextHash)) {
                    if (endedRebuild) throw new StoppedStatusTask('剧情或状态设定已变化，请重新刷新状态栏');
                    return record;
                }
                const input = cloneBranchRecord(T.status.get(keyOf(session.id, `input-${source.turnId}`)));
                const toolInput = input?.sessionId === session.id && input?.turnId === source.turnId
                    &&
                        input?.userSeq === source.sourceSeqs[0]
                    &&
                        input?.userHash === sha256(surfaceEntries(session).find(entry => entry.seq === input.userSeq)?.text ?? '')
                    ? input : null;
                const trigger = {
                    kind: 'turn-end',
                    id: sha256(`${session.id}:${source.turnId}:${event.seq}:${source.sourceHash}`),
                    via
                };
                if (record?.state !== 'completed' || force || record.source?.sourceHash !== source.sourceHash
                    || record.specHash !== specHash
                    || record.fixedContextHash !== fixedContextHash
                    || record.storyContextHash !== storyContextHash) {
                    const selection = force ? await modelPolicy.resolve(session,
                         'status',
                         agent) : record?.selection
                        ?? await modelPolicy.resolve(session,
                         'status',
                         agent);
                    let panel = force || !sameModelRoute(toolInput?.provenance?.actualRoute,selection.actualRoute)
                        ? null : statusPanelForSpec(toolInput?.panel,spec);
                    if(!panel&&selection.execution==='spawn'&&deps.advancedCardReady?.(session)===false)return null;
                    record = {
                        schemaVersion: 1,
                        sessionId: session.id,
                        branchId: session.id,
                        trigger,
                        source,
                        specHash,
                        fixedContextHash,
                        storyContextHash,

                        inputBasis: {
                            selectedHistoryHash: storyContext.selectedHistoryHash,
                            previousStatus: storyContext.previousStatus,
                            previousStatusSource: storyContext.previousStatusSource
                        },

                        selection,

                        generationKey: force ? `rebuild-${randomUUID()}` : record?.generationKey ?? null,

                        state: 'running',
                        attempt: (Number(record?.attempt) || 0) + 1,

                        startedAt: record?.startedAt ?? Date.now(),
                        updatedAt: Date.now(),
                        error: null,
                    };
                    await T.status.put(taskKey, record);
                    if (!statusSourceLive(session, event, source))
                        throw new Error('status source changed');
                    let inputKind = panel ? 'tool' : 'worker';
                    let executionProvenance = panel ? toolInput!.provenance : null;
                    if (!panel) {
                        const template = authoredStatusTemplate(spec);
                        const scene = cloneBranchRecord(T.scene.get(keyOf(session.id, 'current')));
                        const sceneSeq = provenanceSeq(scene);
                        const selectedUserAction = surfaceEntries(session).find(entry => entry.seq === source.sourceSeqs[0])?.text ?? '';
                        const queriedWorldbook = await retrieveWorldbook(
                        T,
                            session.id,
                            `${selectedUserAction}\n${textOf(event.data!.message?.content)}`,
                            null,
                            Number(cfg.maxWorldTokens) || 6000
                        );
                        const context = {
                            fixedAuthorModules: statusAuthorContext(fixedContext),

                            queriedWorldbook: queriedWorldbook.text,

                            ...(storyContext.selectedStorySinceStatus.some(entry => entry.role === 'user' && entry.text === selectedUserAction) ? {} : {
                                selectedUserAction
                            }),

                            previousStatus: storyContext.previousStatus,

                            previousStatusSource: storyContext.previousStatusSource,

                            selectedStorySinceStatus: storyContext.selectedStorySinceStatus,

                            scene: scene && sceneSeq !== null && sceneSeq <= event.seq && (!scene.sessionId || scene.sessionId === session.id) ? scene : null,
                        };
                        const raw = await llmJson(
                        ctx,
                            resolveRoute(session, agent),
                            {
                                system: STATUS_SYSTEM,

                                signal,

                                onAdmission: admitted,

                                selection,

                                onResult: task => {
                                    executionProvenance = {
                                        taskId: task.id,
                                        generation: task.generation,
                                        actualRoute: task.actualRoute,
                                        execution: task.execution
                                    };
                                },

                                statusFixedHash: fixedContextHash,
                                statusResultOnly: endedRebuild?.submitted,
                                generationKey: record.generationKey ?? undefined,

                                validate: value => {
                                    if (!statusPanelForSpec(
                                    value,
                                        spec,
                                        {
                                            strict: true
                                        }
                                    ))
                                        throw new TaskValidationError('状态结果没有可用内容', [{
                                                path: 'result',
                                                rule: 'nonempty-status',
                                                expected: 'status-content',
                                                actual: 'empty'
                                            }]);
                                    return value;
                                },

                                ...maintenancePrompt(
                                context,
                                    `状态栏设定：\n${fenceCardContent(
                                    template && spec?.text?.trim() === template.trim() ? '设定与作者模板相同，完整内容见下方模板。' : spec?.text ?? '根据本轮正文展示已确认的位置、时间与人物状态。',
                                        'status'
                                    )}\n${template ? `\n作者原始状态栏模板（完整保留 HTML 结构、class/id、内联样式和 style/script 块；只更新动态状态值）：\n${fenceCardContent(template,
                                         'status')}` : ''}\n\n当前分支状态依据、已提交前置状态及待结算剧情：\n`,

                                    '\n\n以 previousStatus 为累计状态基线，按 selectedStorySinceStatus 中已经发生的剧情依次结算到本轮；最后一条 assistant 即本轮正文。基线已结算的历史不能重复扣除。没有有效基线时，根据提供的当前分支剧情从初始设定重建，不能把初始模板数值直接当成本轮值。数值与物品规则必须执行；只有剧情确实完成相应行为时才结算。不得因为本轮正文未重复数值就清空或重置累计状态。fields 与 html 必须一致。只提取状态，不续写剧情、不审阅整张角色卡。\n\n请生成状态栏 JSON。'
                                ),

                                maxTokens: Math.max(6000, estimateTokens(template) * 2 + 2000),
                                temperature: 0.4,

                                timeoutMs: Number(cfg.statusWorkerTimeoutMs) || DEFAULT_CONFIG.statusWorkerTimeoutMs,
                            }
                        );
                        panel = statusPanelForSpec(raw, spec);
                    }
                    if (!panel)
                        throw new Error('状态栏未返回可用内容或未保留作者模板；可重试');
                    const templateKind = authoredStatusTemplate(spec) ? 'author' : spec?.templateHtml ? 'damaged' : 'missing';
                    const result = {
                        schemaVersion: 1,
                        sessionId: session.id,
                        branchId: session.id,

                        atSeq: event.seq,
                        turnId: source.turnId,
                        time: Date.now(),
                        panel,

                        provenance: {
                            triggerId: trigger.id,
                            sourceSeqs: source.sourceSeqs,
                            sourceHash: source.sourceHash,

                            specHash,
                            fixedContextHash,
                            storyContextHash,
                            historyHash: storyContext.selectedHistoryHash,

                            previousStatusSource: storyContext.previousStatusSource,

                            ...executionProvenance,
                            inputKind,
                            templateKind,
                            toolInputSeq: toolInput?.atSeq ?? null
                        },
                    };
                    await withStatusLock(
                    session.id,
                        async () => {
                            if (!statusSourceLive(session, event, source)
                                || recordSha256(T.status.get(keyOf(session.id, 'spec'))) !== specHash
                                || recordSha256(statusFixedContext(session)) !== fixedContextHash
                                || recordSha256(statusStoryContext(session, event, specHash, fixedContextHash, record!.inputBasis)) !== storyContextHash) {
                                throw new Error('status source changed');
                            }
                            record = {
                                ...record,
                                state: 'completed',
                                result,
                                publicationState: 'pending',
                                error: null,
                                updatedAt: Date.now()
                            };
                            await T.status.put(taskKey, record);
                            resultCommitted = true;
                        }
                    );
                }

                else
                    resultCommitted = true;
                await withStatusLock(
                session.id,
                    async () => {
                        if (!statusSourceLive(session, event, source) || recordSha256(statusFixedContext(session)) !== fixedContextHash
                            || recordSha256(statusStoryContext(session, event, specHash, fixedContextHash, record!.inputBasis)) !== storyContextHash)
                            throw new Error('status source changed');
                        const current = selectedStatusRecord(session);
                        // Later completed turns may finish their workers first. They own the
                        // current projection; keep older durable results for replay only.
                        const publicationState = Number(current?.atSeq ?? -1) > event.seq ? 'superseded' : 'published';
                        if (publicationState === 'published' && recordSha256(current) !== recordSha256(record!.result)) {
                            await T.status.put(keyOf(session.id, 'panel'), record!.result);
                        }
                        if (record!.publicationState !== publicationState || record!.publicationError) {
                            record = {
                                ...record, publicationState, publicationError: null
                            };
                            await T.status.put(taskKey, record);
                        }
                    }
                );
                statusRetryCounts.delete(taskKey);
                return record;
            }
            catch (error) {
                if (isInlinePending(error)) {
                    await T.status.put(
                    taskKey,
                        {
                            ...record,
                            state: 'waiting-main',
                            updatedAt: Date.now(),
                            error: null
                        }
                    );
                    return cloneBranchRecord(T.status.get(taskKey));
                }
                const live = statusSourceLive(session, event, source);
                let terminalFailure: string | undefined;
                if (error instanceof StoppedStatusTask) terminalFailure = error.message;
                else if (isTaskRequestRejection(taskFailureDetails(error)))
                    terminalFailure = '模型拒绝了状态生成请求，可在调整设定后刷新';
                else if (endedRebuild && !resultCommitted)
                    terminalFailure = '本次刷新已结束，状态结果尚未发布';
                // A failed pointer write must leave the committed result available for
                // replay, including after a process restart. Do not rerun its worker.
                const durable = cloneBranchRecord(T.status.get(taskKey));
                if (!resultCommitted || durable?.state !== 'completed' || !live) {
                    record = {
                        ...(record ?? {
                            schemaVersion: 1,
                            sessionId: session.id,
                            branchId: session.id,

                            trigger: {
                                kind: 'turn-end',
                                id: sha256(`${session.id}:${source.turnId}:${event.seq}:${source.sourceHash}`),
                                via
                            },
                            source,
                            attempt: 1
                        }),

                        state: !live ? 'stale' : terminalFailure ? 'failed' : 'retry',
                        result: null,

                        error: !live ? '所选剧情已变更' : terminalFailure ?? '状态生成或提交失败，可重试',
                        updatedAt: Date.now()
                    };
                    await T.status.put(taskKey, record).catch(() => {
                    });
                }
                else {
                    record = {
                        ...durable,
                        publicationState: 'retry',
                        publicationError: '状态结果已提交，发布待重试'
                    };
                    await T.status.put(taskKey, record).catch(() => {
                    });
                }
                if (terminalFailure) statusRetryCounts.delete(taskKey);
                const retries = (statusRetryCounts.get(taskKey) ?? 0) + 1;
                if (live && !terminalFailure && retries <= 3 && !statusDisposed && !signal?.aborted) {
                    statusRetryCounts.set(taskKey, retries);
                    const retrySignal = cancellation.retrySignal();
                    const timer = setTimeout(
                    () => {
                        statusRetryTimers.delete(taskKey);
                        if (retrySignal?.aborted)
                            return;
                        void(async()=>{await runStatusObligation(
                        session,
                            event,
                            'retry',
                            {
                                agent, signal: retrySignal
                            }
                        )})().catch(() => {
                        });
                    },
                        Math.max(1, Number(cfg.statusRetryMs) || 2000) * retries
                    );
                    timer.unref?.();
                    statusRetryTimers.set(taskKey, timer);
                }
                ctx.logger?.warn?.(`roleplay: status obligation ${record.state} turn=${source.turnId} seq=${event.seq}`);
                return cloneBranchRecord(T.status.get(taskKey)) ?? null;
            }
        }).finally(() => {
            cancellation.dispose();
            admitted(null);
            if (statusJobs.get(taskKey) === job)
                statusJobs.delete(taskKey);
        }) as StatusJob;
        job.admission = admission;
        job.cancellation = cancellation;
        statusJobs.set(taskKey, job);
        return job;
    }
    function queueStatusObligation(session: StatusSession, event: StatusEvent, via: string, agent?: TaskAgent,
         signal?: AbortSignal,
         purpose: 'settlement' | 'recovery' = 'settlement'): ReturnType<typeof runStatusObligation> {
        const report = () => {
            try {ctx.logger?.warn?.(`roleplay: status admission failed turn=${event?.data?.turn}`);}
            catch { /* Reporting cannot replace an ended or rejected job. */ }
        };
        let job: ReturnType<typeof runStatusObligation>;
        try {
            // The recovery scheduler already checked schema ownership.
            const run = purpose === 'recovery' ? runLegacyStatusObligation : runStatusObligation;
            job = run(session, event, via, {agent, signal}, purpose);
        }
        catch {
            report();
            return Promise.resolve(null);
        }
        // Observe background rejection without wrapping the actual job or
        // losing its admission/cancellation fields and settlement boundary.
        void job.catch(report);
        return job;
    }
    function recoverStatusObligations(session: StatusSession, via: string, agent?: TaskAgent, admitRecovery?:()=>boolean) {
        const jobs: ReturnType<typeof queueStatusObligation>[] = [];
        const latest = latestStatusEvent(session);
        const lastBoundary = eventsOf(session).findLast(event => event.type === 'turn/start' || event.type === 'turn/end');
        if (lastBoundary?.type === 'turn/start' && (!latest || latest.seq < lastBoundary.seq))
            return jobs;
        // A new worldline is about to replay its player input. Do not separately
        // backfill the inherited tail while its new story will settle that prefix.
        if (session.header?.parentSession && Number(latest?.seq) < Number(session.inheritedEventCount))
            return jobs;
        const runStart = statusRunStartSeq.get(session.id) ?? Infinity;
        let admitted: boolean | undefined;
        // Recover the latest turn and this run's completed turns. A newer
        // status settles the prefix without restarting older pending work.
        for (const entry of surfaceEntries(session)) {
            if (entry.kind !== 'assistant')
                continue;
            if (entry.seq === latest?.seq || entry.seq > runStart) {
                const event = canonicalAssistantForTurn(session, entry.turn);
                if (!event || deps.schemaMaintenance?.(session,event))
                    continue;
                const taskKey = statusTaskKey(session,event);
                if (!statusJobs.has(taskKey)) {
                    const stored = T.status.get(taskKey);
                    if (stored?.state === 'failed')
                        continue;
                    if (stored?.state === 'completed' && stored.inputBasis && stored.result
                        && stored.publicationState === 'published' && !stored.publicationError) {
                        const spec = T.status.get(keyOf(session.id, 'spec'));
                        // A missing template can still be restored from the import.
                        // A missing or changed panel still needs publication recovery.
                        if (spec?.text && spec.templateHtml
                            && recordSha256(T.status.get(keyOf(session.id, 'panel'))) === recordSha256(stored.result))
                            continue;
                    }
                }
                // Only a candidate owned by the legacy runner can need Source admission.
                if (!(admitted ??= admitRecovery?.() ?? true))
                    break;
                jobs.push(queueStatusObligation(session, event, via, agent, undefined, 'recovery'));
            }
        }
        return jobs;
    }
    const recoverStatusSpecFromImport = async (session: StatusSession) => {
        const edited = T.status.get(keyOf(session.id, 'spec'));
        if (edited?.editedFrom)
            return edited;
        const active = T.branch.get(importActiveKey(session.id)) as ImportPointer | undefined;
        const sourceSessionId = active?.sourceRecordSessionId ?? session.id;
        const record = (active?.importId ? T.branch.get(importRecordKey(sourceSessionId, active.importId)) : null) as ImportRecord | null;
        if (!record || typeof record.normalizedSource !== 'string')
            return null;
        const spans = (record.assignments ?? [])
            .filter((assignment) => assignment.target === 'status')
            .flatMap((assignment) => assignment.sourceSpans ?? []);
        if (!spans.length)
            return null;
        const restored = spans.map((span) => spanText(record, [span])).join('');
        if (!restored.trim())
            return null;
        const current = cloneBranchRecord(T.status.get(keyOf(session.id, 'spec'))) ?? {};
        const next = {
            ...current,
            text: restored,
            templateHtml: restored,
            recoveredFromImport: true,
            recoveredAt: Date.now(),
            importId: record.importId,
            normalizedSha256: record.normalizedSha256
        };
        await T.status.put(keyOf(session.id, 'spec'), next);
        return next;
    };
    return {
        readPendingOutputRows,
        readOwnedStatusControlFacts,
        statusFixedContext,
        runStatusObligation,
        textAlias,
        normalizeDecisionRecord,
        normalizeStatusOption,
        selectedStatusRecord,
        statusSource,
        normalizeStatusRecord,
        queueStatusObligation,
        statusRunStartSeq,
        recoverStatusObligations,
        statusRecoveredSessions,
        selectedStatusGeneration,
        latestStatusEvent,
        pending: () => statusJobs.size + statusRetryTimers.size,
        close
    };
}
