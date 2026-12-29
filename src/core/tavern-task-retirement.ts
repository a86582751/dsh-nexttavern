import {sessionEvents} from './session-history.js'
import { randomUUID } from 'node:crypto';
import { taskHash } from './tavern-task-primitives.js';
import { retireFinishedAdaptation, retireDeliveredDraft,retireCoarseResearchReads,retireAdaptationReads } from './card-adaptation-context.js';
import type {AdaptationProgress} from './card-adaptation-context.js'
import { taskValidationFailure, taskFailureDetails, FAILURE_LABELS } from './tavern-task-support.js';
import type { TaskContextSession, TaskEvent, TaskBlock, TaskMessage, InlineContextJob } from './tavern-task-context.js';
import type {createTaskHistoryClassification} from './tavern-task-context.js'
import {createRetirementHistory,isInlinePhase,isStoryRead} from './tavern-task-retirement-history.js'
import type {RetirementHistoryOptions,RetirementTurn,RetirementHistoryAccess} from './tavern-task-retirement-history.js'
interface TurnGroup {
    turn?: number;
    export: boolean;
    story: boolean;
    completed: boolean;
}
export const taskContextRecord = (value: unknown): Record<string,
     unknown> | undefined => value !== null
    && typeof value === 'object' ? value as Record<string,
     unknown> : undefined;

// The live guard and the recorded result classifier share the after-story
// actions. A repair hands work to the background and cannot be treated as a read.
export function maintenanceSettingAccess(value:unknown) {
    const action=String(value);
    if (action === 'repair') return 'may-write';
    if (action === 'list' || action === 'read' || action === 'jobs') return 'read';
}

/** The same recorded calls determine which completed phases can retire and
 * whether a retry can refer to the visible input. Only reads qualify for both. */
export function maintenanceCallAccess(block: TaskBlock) {
    if (block.name === 'rp_task_read') return 'read';
    if (block.name === 'rp_task_submit' || block.name === 'run_code') return 'may-write';
    if (block.name !== 'rp_setting') return;
    try {
        const args = taskContextRecord(typeof block.arguments === 'string' ? JSON.parse(block.arguments) : block.arguments);
        return maintenanceSettingAccess(args?.action);
    } catch { return; }
}

export function taskToolResultFailed(message:TaskMessage|undefined) {
    return message?.isError || message?.content?.some(block=>block.type==='tool-result'&&block.isError);
}

/** Only a completed, exact begin/result pair from the active structured import may
 * classify earlier prose in that turn as management rather than an opening. */
export function provenImportPreludeAssistants(session: TaskContextSession, activeImport: {
    importId: string; normalizedSha256: string;
} | null | undefined, {includeOpenTurn = false}: {includeOpenTurn?: boolean} = {}): Set<number> {
    const ignored = new Set<number>();
    if (!activeImport) return ignored;
    const events = sessionEvents(session);
    let turn: number | null = null;
    let candidates: number[] = [];
    let beginCall = '';
    let proved = false;
    let story = false;
    let priorBody = false;
    for (const event of events) {
        if (event.type === 'turn/start') {
            turn = Number(event.data?.turn);
            candidates = [];
            beginCall = '';
            proved = false;
            story = false;
            priorBody = false;
        }
        if (turn === null) continue;
        if (event.type === 'user/message' && event.data?.source?.kind === 'roleplay-tasks'
            && event.data.source.form === 'phase') {
            // Core injects the initial story phase before the player can ask to
            // import. It is a prompt instruction, not evidence of a story body.
            if (event.data.source.stage === 'story' && proved) story = true;
            if (event.data.source.stage === 'after-story') {
                if (!proved) priorBody = true;
                story = true;
            }
        }
        if (event.type === 'assistant/message' && !story) {
            candidates.push(event.seq);
            const calls = (event.data?.message?.content ?? []).filter(block => block.type === 'tool-call'
                && block.name === 'rp_card_import_begin' && typeof block.id === 'string');
            if (calls.length === 1) beginCall = calls[0]!.id!;
        }
        if (event.type === 'tool/result' && beginCall && event.data?.message?.source?.callId === beginCall) {
            const message = event.data.message;
            if (!message) continue;
            const wrapped = (message.content ?? []).filter(block => block.type === 'tool-result');
            const result = wrapped.length === 1 && wrapped[0]?.toolCallId === beginCall
                ? wrapped[0]! : message;
            try {
                const proof = taskContextRecord(JSON.parse((result.content ?? [])
                    .filter(block => block.type === 'text').map(block => block.text).join('\n')));
                proved = !priorBody && !message.isError && !result.isError && proof?.ok === true
                    && proof.status === 'active' && proof.resumed === true
                    && taskContextRecord(proof.job)?.status === 'completed'
                    && proof.importId === activeImport.importId
                    && proof.normalizedSha256 === activeImport.normalizedSha256
                    && typeof proof.activatedAt === 'number' && proof.activatedAt > 0
                    && proof.coverage === 1;
            } catch { proved = false; }
        }
        if (event.type === 'turn/end') {
            if (proved && event.data?.reason?.kind === 'completed')
                for (const seq of candidates) ignored.add(seq);
            turn = null;
        }
    }
    // The stopping hook must classify a proven management acknowledgement
    // before it can create an after-story anchor for that same acknowledgement.
    if (includeOpenTurn && turn !== null && proved)
        for (const seq of candidates) ignored.add(seq);
    return ignored;
}
/** Share the owning projection cache while keeping all receipt writes in one implementation. */
export function createTaskRetirement({ internalTaskSeqs, inlineTaskEnvelope,projections,createClassification }: {
    internalTaskSeqs(session: TaskContextSession): Set<number>;
    inlineTaskEnvelope(text: string): unknown;
    createClassification?:typeof createTaskHistoryClassification
    projections?:RetirementHistoryOptions['projections']
}) {
    const readHistory:RetirementHistoryAccess=createClassification
        ?createRetirementHistory({createClassification,...projections?{projections}:{}}):()=>undefined
    /** The most recent read still explains its story. Settled maintenance
     * is already represented by accepted state and notes, including on replay. */
    function retireSuccessfulReceipts(session: TaskContextSession, form: string) {
        const native=readHistory(session),lookup=native?.lookup??new Map(sessionEvents(session).map(event => [event.seq, event]));
        const successful = (native?native.selected(form as 'maintenance-receipt'|'read-evidence-receipt')
            :[...(session.surface?.nodes ?? [])]).filter(seq => {
            const event = lookup.get(seq), source = event?.type === 'user/message' ? event.data?.source : undefined;
            if (source?.kind !== 'roleplay-tasks' || source.form !== form || source.schemaVersion !== 1)
                return false;
            // Empty replacement markers are already retired, not new receipts.
            if ((event!.data as TaskMessage).content?.length === 0) return false;
            if (form === 'maintenance-receipt')
                return Array.isArray(source.attempts) && source.attempts.length > 0
                    && source.attempts.every(attempt => taskContextRecord(attempt)?.state === 'completed');
            // Earlier receipts predate explicit failure metadata. Their source
            // events, rather than a later successful read, prove their outcome.
            return Array.isArray(event!.sourceEventSeqs) && event!.sourceEventSeqs.length > 0
                && event!.sourceEventSeqs.every((seq: number) => {
                    const result = lookup.get(seq);
                    return !!result && (result.type !== 'tool/result' || !taskToolResultFailed(result.data?.message));
                });
        });
        const expired = form === 'maintenance-receipt' ? successful : successful.slice(0, -1);
        for (const seq of expired) {
            session.append!('user/message', {
                id: randomUUID(),
                role: 'user',
                source: {
                    kind: 'roleplay-tasks', form, schemaVersion: 1,
                    sessionId: session.id, sourceReceiptSeq: seq
                },
                content: []
            }, {surfaceOp: {op: 'replace', startSeq: seq, endSeq: seq}, sourceEventSeqs: [seq]});
        }
        return expired.length;
    }

    function completedImportSpan(nodes: number[], lookup: Pick<ReadonlyMap<number,TaskEvent>,'get'>) {
        const callsOf = (e: TaskEvent | undefined) => e?.type === 'assistant/message' ? (e.data?.message?.content
            ?? []).filter(b => b.type === 'tool-call') : [];
        const begin = nodes.findIndex(seq => callsOf(lookup.get(seq)).some(b => b.name === 'rp_card_import_begin'));
        if (begin < 0)
            return null;
        const calls = new Map<string,
             string>(),
             results = new Set<string>(),
             allowed = /^(?:skill|rp_card_import_(?:begin|chunk|stage|finalize)|rp_task_(?:read|submit))$/;
        for (let i = begin; i < nodes.length; i++) {
            const e = lookup.get(nodes[i]!);
            if (e?.type === 'assistant/message') {
                const blocks = callsOf(e);
                if (!blocks.length)
                    return null;
                for (const b of blocks) {
                    if (!allowed.test(b.name ?? '') || !b.id || calls.has(b.id))
                        return null;
                    calls.set(b.id, b.name!);
                }
            }
            else if (e?.type === 'tool/result') {
                const m = e.data?.message, id = m?.source?.callId;
                if (!m || !id || !calls.has(id) || results.has(id))
                    return null;
                if (m.role === 'tool' && (m.source?.kind !== 'tool' || m.toolCallId !== id))
                    return null;
                results.add(id);
                const completingCall = calls.get(id);
                if (completingCall === 'rp_card_import_finalize' || completingCall === 'rp_card_import_begin') {
                    const wrapped = (m.content ?? []).filter(b => b.type === 'tool-result');
                    if (wrapped.length && (wrapped.length !== 1 || wrapped[0]!.toolCallId !== id))
                        return null;
                    const result = wrapped[0] ?? m;
                    let proof: Record<string, unknown> | undefined;
                    try {
                        proof = taskContextRecord(JSON.parse((result.content ?? []).filter(b => b.type === 'text').map(b => b.text).join('\n')));
                    }
                    catch {
                        if (completingCall === 'rp_card_import_begin') continue;
                        return null;
                    }
                    // Native finalize's `status` is the presence of a status template,
                    // not the import lifecycle. Activation time/hash prove the commit.
                    if (completingCall === 'rp_card_import_begin'
                        && (proof?.ok !== true || proof.status !== 'active' || proof.resumed !== true
                            || taskContextRecord(proof.job)?.status !== 'completed')) continue;
                    const committed = !m.isError && !result.isError && proof?.ok === true
                        && typeof proof.activatedAt === 'number' && proof.activatedAt > 0
                        && Number.isFinite(proof.activatedAt)
                        && /^[a-f0-9]{64}$/.test(String(proof.normalizedSha256 ?? ''))
                        && proof.coverage === 1 && !!proof.importId
                        && calls.size === results.size;
                    if (!committed || !proof) {
                        if (completingCall === 'rp_card_import_begin') continue;
                        return null;
                    }
                    return {
                        nodes: nodes.slice(begin, i + 1),
                        importId: proof.importId,
                        normalizedSha256: proof.normalizedSha256,
                        directBegin: completingCall === 'rp_card_import_begin'
                    };
                }
            }
            else if (e?.type !== 'user/message' || e.data?.source?.kind !== 'roleplay-tasks'
                || e.data.source.form !== 'phase'
                || ['story', 'after-story'].includes(e.data.source.stage ?? ''))
                return null;
        }
        return null;
    }
    /** Retire completed export-only turns and proven import tool preludes once. Ordinary story/maintenance prefixes
     * stay byte-identical until hard-window eviction. The audit log is never edited. */
    function retireCompletedTaskContexts(session: TaskContextSession, currentTurn: number, activeImport?: {
        importId: string;
        normalizedSha256: string;
        opening: string;
        openingChoicePending?: boolean;
    }) {
        if (typeof session?.append !== 'function')
            return 0;
        const retiredResearch = retireDeliveredDraft(session, currentTurn,readHistory)
            + retireFinishedAdaptation(session, currentTurn, activeImport,readHistory);
        const native=readHistory(session),events=native?undefined:sessionEvents(session),
             groups: TurnGroup[] = native?.managementTurns()??[],
             rawBySeq = new Map<number,TurnGroup>(),rawLookup = new Map<number,TaskEvent>(),
             bySeq=native?{get:(seq:number)=>native.group(seq)}:rawBySeq,
             lookup=native?.lookup??rawLookup;
        let group: TurnGroup | null = null;
        if(!native)for (const e of events!) {
            if (!e)
                continue;
            rawLookup.set(e.seq, e);
            if (e.type === 'turn/start') {
                group = {
                    turn: e.data?.turn, export: false, story: false, completed: false
                };
                groups.push(group);
            }
            if (group)
                rawBySeq.set(e.seq, group);
            const source = e.type === 'user/message' ? e.data?.source : null;
            if (group && source?.kind === 'roleplay-tasks') {
                if (['card-export', 'novel-export'].includes(source.jobKind ?? ''))
                    group.export = true;
                if (source.form === 'phase' && ['story', 'after-story'].includes(source.stage ?? ''))
                    group.story = true;
            }
            if (group && e.type === 'tool/call'
                && /^(?:rp_card_export_(?:begin|chunk|finalize)|rp_novel_export)$/.test(e.data?.name ?? ''))
                group.export = true;
            if (group && e.type === 'turn/end') {
                group.completed = e.data?.reason?.kind === 'completed';
                group = null;
            }
        }
        const visible = native?[]:[...(session.surface?.nodes ?? [])], nodesByGroup = new Map<TurnGroup, number[]>(), positions = new Map<number, number>();
        for (let index = 0; index < visible.length; index++) {
            const seq = visible[index]!;
            if (!positions.has(seq))
                positions.set(seq, index);
            const owner = bySeq.get(seq);
            if (owner) {
                if (!nodesByGroup.has(owner))
                    nodesByGroup.set(owner, []);
                nodesByGroup.get(owner)!.push(seq);
            }
        }
        let retired = retiredResearch;
        for (const candidate of groups) {
            const currentImport = !!activeImport && candidate.turn === currentTurn;
            if ((!candidate.completed || candidate.turn === currentTurn) && !currentImport)
                continue;
            const groupNodes = native?native.nodes(candidate as RetirementTurn):nodesByGroup.get(candidate) ?? [];
            const imported = completedImportSpan(groupNodes, lookup);
            if (imported?.directBegin && (!activeImport
                || imported.importId !== activeImport.importId
                || imported.normalizedSha256 !== activeImport.normalizedSha256))
                continue;
            if (currentImport
                && (!imported || imported.importId !== activeImport!.importId
                    || imported.normalizedSha256 !== activeImport!.normalizedSha256))
                continue;
            if (!imported && (!candidate.export || candidate.story))
                continue;
            const selected = imported?.nodes ?? groupNodes;
            if (!selected.length)
                continue;
            const start = selected[0]!, end = selected.at(-1)!, first = positions.get(start)!, last = positions.get(end)!;
            // A branch-local replacement/checkpoint can interleave nodes from another
            // turn. Never consume a foreign story to retire management material.
            if (native?!native.contiguous(selected):last - first + 1 !== selected.length)
                continue;
            let contiguous = true;
            for (const seq of native?selected:visible.slice(first,last+1)) {
                if (!lookup.has(seq) || bySeq.get(seq) !== candidate) {
                    contiguous = false;
                    break;
                }
            }
            if (!contiguous)
                continue;
            const receipt = {
                schemaVersion: 1,
                kind: 'roleplay-tasks',
                form: 'management-receipt',
                sessionId: session.id,
                sourceTurn: candidate.turn,
                sourceSha256: taskHash(selected.map(seq => lookup.get(seq))),
                start,
                end,
                ...(imported ? {
                    jobKind: 'card-import', importId: imported.importId
                } : {})
            };
            let importContinuation = '以下继续剧情。';
            if (currentImport) importContinuation = activeImport!.openingChoicePending
                ? '玩家将在聊天中的开场选择窗口确认作者开场。本轮只确认导入完成，不展示、改写或续写开场。'
                : '作者原始开场（原样展示，不提前续写）：\n' + activeImport!.opening;
            const text = imported
                ? `读卡已完整激活。设定由当前角色扮演栏目提供，原始读卡消息与工具结果保存在历史 seq ${start}–${end}。${importContinuation}`
                : `导出操作已结束。原始消息与工具结果保存在历史 seq ${start}–${end}，导出文件可在资源库查看。以下继续剧情。`;
            session.append('user/message', {
                id: randomUUID(),
                role: 'user',
                source: receipt,
                content: [
                    {
                        type: 'text',
                        text
                    }
                ]
            }, {
                surfaceOp: {
                    op: 'replace', startSeq: start, endSeq: end
                },
                sourceEventSeqs: selected
            });
            retired += selected.length;
        }
        return retired;
    }
    /** Program-selected prompt retention. Terminal task attempts become receipts;
     * durable source data, validation results and every raw event stay recoverable. */
    function retireSettledInlineContexts(session: TaskContextSession, currentTurn: number,
        jobs: readonly InlineContextJob[]|((id:string,ownerId:string)=>InlineContextJob|undefined),
        inheritedOwnerForSeq?: (seq:number)=>string|undefined) {
        if (!session.append)
            return 0;
        const native=readHistory(session),events=native?undefined:sessionEvents(session),
             lookup = native?.lookup??new Map(events!.map(e => [e.seq,e])),
             rawOwners=new Map<number,number>(),owners=native?.owner??rawOwners,
             ended = native?.ended??new Set<number>();
        let turn: number | undefined;
        if(!native)for (const e of events!) {
            if (e.type === 'turn/start')
                turn = e.data?.turn;
            if (turn !== undefined)
                rawOwners.set(e.seq, turn);
            if (e.type === 'turn/end') {
                if (turn !== undefined)
                    ended.add(turn);
                turn = undefined;
            }
        }
        const internal = native?.internal??internalTaskSeqs(session), phases=native?.selected('phase')??[];
        const rawResults = new Map<string, number[]>(),visibleResults=native?.visibleResults??rawResults;
        const following=native?undefined:new Map<number,number>();
        let previous:number|undefined;
        if(following)for(const seq of session.surface?.nodes??[]) {
            const event=lookup.get(seq)!;
            if(previous!==undefined)following.set(previous,seq);
            previous=seq;
            if(isInlinePhase(event))phases.push(seq);
            const callId = event.type === 'tool/result' ? event.data?.message?.source?.callId : undefined;
            if (typeof callId === 'string') {
                const results = rawResults.get(callId);
                if (results) results.push(seq);
                else rawResults.set(callId, [seq]);
            }
        }
        const next=(seq:number)=>native?native.next(seq):following!.get(seq);
        const jobById = typeof jobs==='function'?undefined:new Map(jobs.map(j => [j.id, j])),
            readJob=typeof jobs==='function'?jobs:(id:string)=>jobById!.get(id),
            terminal = new Set(['completed', 'failed', 'cancelled', 'stale']);
        let retired = 0;
        for(const start of phases) {
            const owner=owners.get(start);
            if(owner===undefined||owner>=currentTurn||!ended.has(owner))continue;
            const instruction=lookup.get(start)?.data,phase=instruction?.source
            // Only the leading phase can be a user node in an inline span.
            // A plain management instruction (including public rc.2) lasts
            // one turn. Keep the player's exchange and every workflow wake.
            let tasks:unknown
            try {
                const text=(instruction?.content as readonly TaskBlock[] | undefined ?? [])
                    .filter(block=>block.type==='text').map(block=>block.text??'').join('\n')
                tasks=inlineTaskEnvelope(text)
            } catch {continue}
            if (tasks===null) {
                if (phase?.stage!=='management'||phase.jobId||phase.jobKind||phase.instructionHash)continue
                session.append('user/message', {
                    id: randomUUID(), role: 'user', content: [],
                    source: {kind: 'roleplay-tasks', form: 'maintenance-receipt', schemaVersion: 1,
                        sessionId: session.id, sourceTurn: owner, sourcePhaseSeq: start},
                }, {surfaceOp: {op: 'replace', startSeq: start, endSeq: start}, sourceEventSeqs: [start]})
                retired++
                continue
            }
            // A new tool step can publish host metadata between the dispatch
            // and the response. Keep it on the surface, outside replaced spans.
            const spans:number[][]=[[start]];
            let tail:number[]|undefined=spans[0];
            for(let seq=next(start);seq!==undefined&&owners.get(seq)===owner;seq=next(seq)) {
                const event=lookup.get(seq)!;
                const source=event.data?.source;
                if(event.type==='developer/message'&&event.data?.message?.source?.kind==='tool-registry'
                    || event.type==='user/message'&&(source?.kind==='skill-catalog'&&source.form==='catalog'
                        ||source?.kind==='runtime-context'&&source.form==='snapshot')) {
                    tail=undefined;
                    continue;
                }
                if(event.type!=='tool/result'&&(event.type!=='assistant/message'||!internal.has(seq)))break;
                if(!tail)spans.push(tail=[]);
                tail.push(seq);
            }
            const selected=spans.length===1?spans[0]!:spans.flat();
            const attempts = new Map<string, {
                id: string;
                generation: string;
                sourceHash: string;
                kind: string;
                state: string;
                failure?: string;
            }>(), calls = new Set<string>(), results = new Set<string>();
            let valid = true;
            for (const seq of selected) {
                const e = lookup.get(seq)!;
                if (e.type === 'user/message') {
                    const source = e.data?.source;
                    // A fork can inherit the work but omit the next turn's retirement receipt.
                    // Only a closed Story in the seed can supply a successful ancestor attempt.
                    const inherited = seq < (session.inheritedEventCount ?? 0);
                    if (inherited && (source?.stage !== 'after-story' || !native?.group(seq)?.completed)) {
                        valid = false;
                        break;
                    }
                    if (source?.storySeq !== undefined) {
                        const story = lookup.get(Number(source.storySeq));
                        if (!story || !Number.isSafeInteger(source.storySeq) || source.turn !== owners.get(seq)
                            || story.type !== 'assistant/message'
                            || owners.get(story.seq) !== owners.get(seq)
                            || internal.has(story.seq)
                            || story.seq >= seq) {
                            valid = false;
                            break;
                        }
                    }
                    const ownerId = inherited ? inheritedOwnerForSeq?.(seq) : session.id;
                    if (!ownerId || !Array.isArray(tasks) || !tasks.length) {
                        valid = false;
                        break;
                    }
                    for (const raw of tasks) {
                        const task = taskContextRecord(raw);
                        const job: InlineContextJob|undefined = typeof task?.id === 'string' ? readJob(task.id,ownerId) : undefined;
                        if (!task || !job || job.sessionId !== ownerId || job.execution !== 'inline'
                            || !['status', 'decision', 'memory', 'schema-maintenance'].includes(job.kind)
                            || job.kind !== task.kind
                            || typeof task.generation !== 'string'
                            || !task.generation
                            || !job.generation
                            || !job.sourceHash
                            || job.sourceHash !== task.sourceHash) {
                            valid = false;
                            break;
                        }
                        const same = job.generation === task.generation;
                        // A local retry supersedes its prior attempt. A later retry on
                        // another branch cannot establish how this inherited attempt ended.
                        if (inherited ? !same || job.status !== 'completed' : same && !terminal.has(job.status)) {
                            valid = false;
                            break;
                        }
                        const category = taskContextRecord(job.failure)?.category;
                        const failure = job.status === 'failed'
                            ? taskValidationFailure(job)
                                ? '任务结果校验失败'
                                : typeof category === 'string'
                                    && Object.hasOwn(FAILURE_LABELS, category)
                                    ? FAILURE_LABELS[category as keyof typeof FAILURE_LABELS]
                                    : taskFailureDetails(job.error).label
                            : job.status === 'stale'
                                ? '来源已变化，旧结果不可使用'
                                : undefined;
                        attempts.set(`${job.id}:${task.generation}`, {
                            id: job.id,
                            generation: task.generation,
                            sourceHash: job.sourceHash,
                            kind: job.kind,
                            state: same || ['cancelled', 'stale', 'failed'].includes(job.status) ? job.status : 'superseded',
                            ...(failure ? {
                                failure
                            } : {})
                        });
                    }
                    if (!valid)
                        break;
                }
                else if (e.type === 'assistant/message') {
                    for (const b of e.data?.message?.content ?? [])
                        if (b.type === 'tool-call') {
                            if (typeof b.id !== 'string' || calls.has(b.id)
                                || !maintenanceCallAccess(b)) {
                                valid = false;
                                break;
                            }
                            calls.add(b.id);
                        }
                }
                else if (e.type === 'tool/result') {
                    const id = e.data?.message?.source?.callId;
                    if (typeof id !== 'string' || !calls.has(id) || results.has(id)) {
                        valid = false;
                        break;
                    }
                    results.add(id);
                }
                if (!valid)
                    break;
            }
            if (!valid || !attempts.size)
                continue;
            // A stopped attempt can have no result. It is safe to retire the call only
            // when no still-visible result elsewhere would become orphaned.
            const selectedSet = new Set(selected);
            if ([...calls].some(callId => [...(visibleResults.get(callId)??[])].some(seq => !selectedSet.has(seq))))
                continue;
            const details = [...attempts.values()], sourceTurn = owners.get(selected[0]!)!;
            // Preserve generations and source evidence on the same replacement.
            // Do not add a transient success summary to the next story prefix.
            const completed = details.every(attempt => attempt.state === 'completed');
            const content: TaskBlock[] = [];
            if (!completed) {
                const hasFailures = details.some(a => a.state === 'failed'),
                    stale = details.some(a => a.state === 'stale');
                const summary = details.slice(0, 8).map(({id,kind,state,failure}) => ({
                    id, kind, state, ...(failure ? {failure} : {})
                }));
                const text = `先前维护尝试已结束或被新尝试替代，完整参数、输出与错误记录保留在历史 seq ${selected[0]}–${selected.at(-1)}。成功结果采用最新状态及笔记；失败、取消或过期不是剧情事实。任务概况：${JSON.stringify(summary)}`
                    + (details.length > 8 ? `；其余 ${details.length - 8} 项见酒馆管理日志。` : '')
                    + (hasFailures ? '失败后请按原操作的提示恢复，只有提供重试入口时才可直接重试。需要完整来源时用 rp_task_read(id)，不要依据旧尝试继续提交。' : '')
                    + (stale ? '过期任务须由酒馆管理按当前来源重新发起，不能重交旧快照；详情可用 rp_task_read(id) 查阅。' : '');
                content.push({type:'text', text});
            }
            // Retire complete response spans first. A write failure leaves
            // the task input in place so the owner can finish on recovery.
            for(let index=spans.length-1;index>0;index--) {
                const span=spans[index]!;
                session.append('user/message',{id:randomUUID(), role:'user',content:[],
                    source:{kind:'roleplay-tasks',form:'maintenance-receipt',schemaVersion:1,
                        sessionId:session.id,sourceTurn,sourcePhaseSeq:start}
                },{surfaceOp:{op:'replace',startSeq:span[0]!,endSeq:span.at(-1)!},sourceEventSeqs:span});
            }
            session.append('user/message', {
                id: randomUUID(),
                role: 'user',
                source: {
                    kind: 'roleplay-tasks',
                    form: 'maintenance-receipt',
                    schemaVersion: 1,
                    sessionId: session.id,
                    sourceTurn,
                    ...(completed ? {sourcePhaseSeq:start} : {}),
                    attempts: details,
                    sourceSha256: taskHash(selected.map(seq => lookup.get(seq)))
                },
                content
            }, {
                surfaceOp: {
                    op: 'replace', startSeq: start, endSeq: spans[0]!.at(-1)!
                },
                sourceEventSeqs: selected
            });
            retired += selected.length;
        }
        return retired + retireSuccessfulReceipts(session, 'maintenance-receipt');
    }
    /** Read evidence survives the request that needs it. At a later player turn,
     * the final story or a diagnostic answer supplies the earlier read boundary. */
    function retireUsedStoryReads(session: TaskContextSession, currentTurn: number) {
        if (!session.append)
            return 0;
        const native=readHistory(session),events=native?undefined:sessionEvents(session),
             lookup = native?.lookup??new Map(events!.map(e => [e.seq,e])),
             nodes = native?native.selected('read'):[...(session.surface?.nodes??[])],
             positions=native?undefined:new Map(nodes.map((seq,index)=>[seq,index])),
             next=(seq:number)=>native?native.next(seq):nodes[positions!.get(seq)!+1],
             rawOwners=new Map<number,number>(),owners=native?.owner??rawOwners,
             completed = native?.completed??new Set<number>(),
             bodies = native?.bodies??new Map<number,number>();
        let turn: number | undefined;
        if(!native)for (const e of events!) {
            if (e.type === 'turn/start')
                turn = e.data?.turn;
            if (turn !== undefined)
                rawOwners.set(e.seq, turn);
            const source = e.type === 'user/message' ? e.data?.source : undefined;
            if (turn !== undefined && source?.kind === 'roleplay-tasks'
                && source.form === 'phase'
                && source.stage === 'after-story'
                && source.turn === turn
                && Number.isSafeInteger(source.storySeq)) {
                const body = lookup.get(Number(source.storySeq));
                if (body?.type === 'assistant/message' && owners.get(body.seq) === turn && body.seq < e.seq)
                    bodies.set(turn, body.seq);
            }
            if (e.type === 'turn/end') {
                if (turn !== undefined && e.data?.reason?.kind === 'completed')
                    completed.add(turn);
                turn = undefined;
            }
        }
        const internal=native?.internal??internalTaskSeqs(session)
        let retired=0
        function retireReads(seqs:readonly number[],purpose:'story'|'diagnosis') {
          const diagnosis=purpose==='diagnosis'
          for(const seq of seqs) {
            const e=lookup.get(seq)!,owner=owners.get(seq)
            if(e.type!=='assistant/message'||owner===undefined||owner>=currentTurn||!completed.has(owner))continue
            const body=diagnosis?native?.group(seq)?.managementReply:bodies.get(owner)
            if(body===undefined||body<=seq)continue
            if(diagnosis ? !native?.visible(body) : internal.has(body))continue
            const blocks=(e.data?.message?.content??[]).filter(b=>b.type!=='reasoning'
                &&!(b.type==='text'&&!String(b.text??'').trim()))
            // Native classifies whole groups on selection. Non-Native fixtures
            // expose only raw story rows, so they still need the tool filter.
            if(!blocks.length||blocks.some(b=>b.type!=='tool-call'||!b.id||!native&&!isStoryRead(b)))continue
            const selected=[seq],pending=new Set(blocks.map(b=>b.id!)),failedCalls:string[]=[]
            if(pending.size!==blocks.length)continue
            let following=next(e.seq);
            while(following!==undefined&&pending.size) {
                const result = lookup.get(following)!, id = result.data?.message?.source?.callId;
                if (result.type !== 'tool/result' || owners.get(result.seq) !== owner || result.seq >= body || !id
                    || !pending.has(id))
                    break;
                if(taskToolResultFailed(result.data?.message))failedCalls.push(id)
                pending.delete(id)
                selected.push(result.seq)
                following=next(following)
            }
            if(pending.size||diagnosis&&failedCalls.length)continue
            const start=seq,end=selected.at(-1)!,tools=diagnosis?[]:[...new Set(blocks.map(b=>b.name!))]
            session.append!('user/message', {
                id: randomUUID(),
                role: 'user',
                source: diagnosis ? {
                    kind: 'roleplay-context', form: 'retired', schemaVersion: 1, retiredForm: 'diagnosis-read',
                    retiredAtTurn: currentTurn, branchId: session.id, sourceSeq: start,
                } : {
                    kind: 'roleplay-tasks',
                    form: 'read-evidence-receipt',
                    schemaVersion: 1,
                    sessionId: session.id,
                    sourceTurn: owner,
                    bodySeq: body,
                    tools,
                    ...(failedCalls.length ? {failedCalls} : {}),
                    sourceSha256: taskHash(selected.map(seq => lookup.get(seq)))
                },
                // The question and answer remain useful. Native omits the
                // retired context entirely, unlike a blank read receipt.
                content: diagnosis ? [] : [
                    {
                        type: 'text',
                        text: `先前 ${tools.join(' / ')} 读取已完成本轮使用；原始调用与结果保留于历史 seq ${start}–${end}。需要旧事实或世界知识时重新按当前世界线查阅，读取记录本身不是已发生剧情；失败结果不作事实依据。${failedCalls.length ? `读取失败调用：${failedCalls.slice(0, 8).join(' / ')}${failedCalls.length > 8 ? '；其余见原始历史' : ''}。需要该证据时按当前世界线重新调用原工具。` : ''}`
                    }
                ]
            }, {
                surfaceOp: {
                    op: 'replace', startSeq: start, endSeq: end
                },
                sourceEventSeqs: selected
            });
            retired += selected.length;
          }
        }
        retireReads(nodes,'story')
        if(native)retireReads(native.selected('diagnosis-read'),'diagnosis')
        return retired + retireSuccessfulReceipts(session, 'read-evidence-receipt');
    }
    return {
        retireCompletedTaskContexts, retireSettledInlineContexts, retireUsedStoryReads,
        workflows:(session:TaskContextSession)=>readHistory(session)?.workflows,
        internal:(session:TaskContextSession)=>readHistory(session)?.internal??internalTaskSeqs(session),
        retireDeliveredDraft:(session:TaskContextSession,turn:number)=>retireDeliveredDraft(session,turn,readHistory),
        retireCoarseResearchReads:(session:TaskContextSession,owner:string)=>retireCoarseResearchReads(session,owner,readHistory),
        retireAdaptationReads:(session:TaskContextSession,
            notes:{sourceId:string;segment:number;seq:number;progress?:AdaptationProgress}[])=>retireAdaptationReads(session,notes,readHistory),
    };
}
