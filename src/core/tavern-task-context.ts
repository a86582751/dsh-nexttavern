import { randomUUID } from 'node:crypto';
import { checkpointSummaryBlock, isTaskManagementCall, createManagementActivityCursor, importedStoryProjection,createImportedStorySelectionCursor,
    createImportedStorySelectionIndex } from '../memory/memory-provenance.js';
import type {SurfaceCursorTransition} from 'dsh-nexttavern-native-session/surface';
import { createTaskRetirement, maintenanceCallAccess, taskContextRecord, taskToolResultFailed } from './tavern-task-retirement.js';
import { taskHash, isInlinePending } from './tavern-task-primitives.js';
import { remainingValidationAttempts, taskValidationFailure } from './tavern-task-support.js';
import { fenceCardContent } from './tavern-card.js';
import {prepareMaintenanceWorldbook,type MaintenanceWorldbookSelection,type PreviousWorldbook} from './tavern-task-worldbook.js';
import type { StorySurfaceReplacement } from './roleplay-message-view.js';
import type { ContextEvent,StoryEntry } from './roleplay-context.js';
import { textOf } from './roleplay-data.js';
import {sessionEvents,sessionHistoryCut} from './session-history.js';
/** Optional transport description; full frozen input remains the audit/retry source. */
export interface MaintenancePromptContext extends MaintenanceWorldbookSelection {
    schemaVersion: 1;
    before: string;
    context: unknown;
    after: string;
    domain: string;
    notes?: {generationId:string;appendedToGenerationId?:string};
    stateSnapshotSha256?: string;
}
export function maintenancePrompt(context: unknown, before: string, after: string, domain = 'status') {
    const promptContext: MaintenancePromptContext = {
        schemaVersion: 1, before, context, after, domain
    };
    return {
        user: renderMaintenancePrompt(promptContext), promptContext
    };
}
function renderMaintenancePrompt(prompt: MaintenancePromptContext, context = prompt.context) {
    return prompt.before + fenceCardContent(JSON.stringify(context), prompt.domain, {
        stable: true
    }) + prompt.after;
}
function checkedPrompt(job: {
    input?: unknown;
    promptContext?: unknown;
}): MaintenancePromptContext | null {
    const value = job.promptContext as MaintenancePromptContext | undefined;
    if (!value || value.schemaVersion !== 1 || typeof value.before !== 'string' || typeof value.after !== 'string'
        || typeof value.domain !== 'string')
        return null;
    try {
        return (job.input as {
            user?: unknown;
        } | undefined)?.user === renderMaintenancePrompt(value) ? value : null;
    }
    catch {
        return null;
    }
}
function mapPromptStrings(value: unknown, visit: (text: string) => unknown, schema = false): unknown {
    if (typeof value === 'string')
        return visit(value);
    if (Array.isArray(value))
        return value.map(item => mapPromptStrings(item, visit));
    if (value && typeof value === 'object')
        return Object.fromEntries(Object.entries(value).map(([key, item]) => {
            // Only the inline V2 proposal refers to lore by position. Keep
            // duplicates in order, and leave source IDs in the frozen job.
            if (schema && key === 'finalLore')
                return [key, item.map(({text}: {text: string}) => ({text: visit(text)}))];
            return [key, mapPromptStrings(item, visit)];
        }));
    return value;
}
type ResidentParts = readonly {name:string;text:string}[]
type ResidentInput = ResidentParts | ((publishedAuthor:boolean) => ResidentParts)

type ResidentNotes = () => readonly ContextEvent[] | undefined;
type ResidentNumericalSnapshot = () => string | undefined;
type ResidentStatusStory = (seqs:readonly number[])=>readonly Pick<StoryEntry,'kind'|'seq'|'text'>[]|undefined;

/** The authoring request has already published the complete numerical base.
 * Bind to the version captured by the job, never to "latest" after an edit. */
function schemaPrompt(prompt:MaintenancePromptContext,read:ResidentNumericalSnapshot) {
    const context=taskContextRecord(prompt.context);
    if(!context?.currentValues||!prompt.stateSnapshotSha256||prompt.stateSnapshotSha256!==read())return prompt;
    return {...prompt,context:{...context,currentValues:{currentContextRef:'本轮原生数值状态完整 JSON 的 values'}}};
}

function countPromptStrings(value:unknown,counts:Map<string,number>):void {
    if(typeof value==='string'){
        if(value.length>=256)counts.set(value,(counts.get(value)??0)+1);
    }else if(Array.isArray(value)){
        for(const item of value)countPromptStrings(item,counts);
    }else if(value&&typeof value==='object'){
        for(const item of Object.values(value))countPromptStrings(item,counts);
    }
}

/** Only the decision task's transport may refer to the notes already in
 * this request. Keep the full input for reads, retries and other routes. */
function decisionPrompt(prompt:MaintenancePromptContext, read:ResidentNotes) {
    const context=taskContextRecord(prompt.context);
    const notes=prompt.notes, text=context?.directorNotes;
    if(!notes||typeof text!=='string'||text.length<256)return prompt;
    const parts=read(), tip=parts?.at(-1)?.data?.source;
    if(!parts||!tip||typeof tip.notesGenerationId!=='string')return prompt;
    const same=notes.generationId===tip.notesGenerationId;
    if(!same&&notes.appendedToGenerationId!==tip.notesGenerationId)return prompt;
    // Lengths are cumulative after player macro expansion. Compare each
    // visible segment to the frozen literal without concatenating history.
    let start=0;
    for(const part of parts) {
        const source=part.data?.source;
        if(source?.kind==='compact-checkpoint'){
            const base=checkpointSummaryBlock(part.data?.content);
            if(!base||!text.startsWith(base))return prompt;
            start=base.length;
            continue;
        }
        const end=source?.notesLength;
        if(source?.mode==='checkpoint'&&end===start)continue;
        if(typeof end!=='number'||end<=start||end>text.length
            ||!textOf(part.data?.content).endsWith(text.slice(start,end)))return prompt;
        start=end;
    }
    if(same!==(start===text.length))return prompt;
    const base=parts[0]?.data?.source?.kind==='compact-checkpoint'?'剧情记忆检查点':'完整底稿';
    const currentContextRef=`当前分支导演笔记，按顺序读取${base}和后续追加至版本 ${tip.notesHash}`;
    const directorNotes=same?{currentContextRef}:{currentContextRef,append:text.slice(start)};
    return {...prompt,context:{...context,directorNotes}};
}

/** Exact leaf equality only. No fuzzy merging of facts, branch IDs or instructions. */
type PromptJob = {input?:unknown;promptContext?:unknown}

/** Rebuilding a status panel may span the branch. Only reference the suffix
 * still present on this request's story surface, counting backwards from
 * this turn. Older compacted evidence and every player action stay literal. */
function statusPrompt(prompt:MaintenancePromptContext,read:ResidentStatusStory){
    const context=taskContextRecord(prompt.context),history=context?.selectedStorySinceStatus;
    if(!Array.isArray(history)||history.length<2)return prompt;
    const last=history.length-1;
    if(!history.some((row,i)=>i<last&&row.role==='assistant'&&row.text.length>=256))return prompt;
    const visible=read(history.filter(row=>row.role==='assistant').map(row=>row.seq));
    if(!visible)return prompt;
    let previous=visible.length-1,selected:typeof history|undefined;
    for(let i=last;i>=0&&previous>=0;i--){
        const row=history[i];
        if(row.role!=='assistant')continue;
        const entry=visible[previous]!;
        if(entry.kind!=='assistant'||entry.seq!==row.seq||entry.text!==row.text)break;
        const distance=visible.length-1-previous;
        previous--;
        if(i===last||row.text.length<256)continue;
        selected??=history.slice();
        selected[i]={...row,text:{currentContextRef:`本轮之前的剧情正文，按上文顺序倒数第 ${distance} 条`}};
    }
    return selected?{...prompt,context:{...context,selectedStorySinceStatus:selected}}:prompt;
}

function taskPrompts(jobs:readonly PromptJob[],directorNotes?:ResidentNotes,statusStory?:ResidentStatusStory) {
    return jobs.map(job=>{
        const prompt=checkedPrompt(job);
        if(statusStory&&prompt?.domain==='status')return statusPrompt(prompt,statusStory);
        return directorNotes&&prompt?.domain==='decision'?decisionPrompt(prompt,directorNotes):prompt;
    });
}
export function maintenanceTaskInputs(jobs:readonly PromptJob[],resident:ResidentInput=[],directorNotes?:ResidentNotes) {
    return renderTaskInputs(jobs,taskPrompts(jobs,directorNotes),resident);
}
function renderTaskInputs(jobs:readonly PromptJob[],prompts:readonly (MaintenancePromptContext|null)[],
    resident:ResidentInput,schemaIndex=-1,previousWorldbook?:PreviousWorldbook) {
    const counts=new Map<string,number>();
    let publishedAuthor=false;
    for(const prompt of prompts)if(prompt){
        if(prompt.domain==='schema-maintenance')publishedAuthor=true;
        countPromptStrings(prompt.context,counts);
    }
    const references = new Map<string, unknown>(), sharedContext: {
        id: string;
        text: string;
    }[] = [];
    let parts: ResidentParts = [];
    if (counts.size) parts = typeof resident === 'function' ? resident(publishedAuthor) : resident;
    for (const [text, count] of counts) {
        const present = parts.find(part => part.text.includes(text));
        if (present)
            references.set(text, {
                currentContextRef: present.name
            });
        else if (count > 1) {
            const id = `source-${sharedContext.length + 1}`;
            references.set(text, {
                sharedContextRef: id
            });
            sharedContext.push({
                id,
                text: fenceCardContent(text, 'source', {
                    stable: true
                })
            });
        }
    }
    let worldbook:string|undefined,inlineSchema:(()=>unknown)|undefined;
    const inputs = jobs.map((job,index)=>{
        const prompt=prompts[index];
        if(!prompt)return job.input;
        const context=mapPromptStrings(prompt.context,text=>references.get(text)??text,index===schemaIndex);
        if(index===schemaIndex){
            const book=prepareMaintenanceWorldbook(taskContextRecord(context),prompt,previousWorldbook);
            if(book){
                worldbook=book.text;
                inlineSchema=()=>{
                    book.restore();
                    return {...(job.input as Record<string,unknown>),user:renderMaintenancePrompt(prompt,context)};
                };
            }
        }
        return {...(job.input as Record<string,unknown>),user:renderMaintenancePrompt(prompt,context)};
    });
    return {inputs,sharedContext,prompts,worldbook,inlineSchema};
}
export { isTaskManagementCall, isSettingManagementCall } from '../memory/memory-provenance.js'
/** These tools select an authoring/management workflow. This decision
 * controls the current phase and request inspection, not historical import
 * text (which has its own handoff and selected-prose evidence). */
export function isCardManagementCall(data:{name?:string;arguments?:unknown}|undefined){
    return isTaskManagementCall(data)
        || /^(rp_source_|rp_card_(import|export|draft)|rp_commit_card|ask_user_question)/.test(data?.name??'')
}
/** Nested PTC dispatches have no turn field. The open Native turn is the
 * shared boundary for both casting and the end-of-turn reminder. */
export function currentTurnManagesCard(session:TaskContextSession) {
    const history=session.events??sessionHistoryCut<TaskEvent>(session);
    for(let index=history.length-1;index>=0;index--) {
        const event=history.at(index)!;
        if(event.type==='turn/start'||event.type==='turn/end')break;
        if(event.type!=='tool/call'&&event.type!=='tool/ptc-dispatch')continue;
        if(isCardManagementCall(event.data))return true;
    }
    return false;
}
// Native Session snapshots and accepted events are immutable. Stream chunks
// never change task/story ownership; keep their append-only audit out of these
// repeatedly computed projections. Mutable legacy/test snapshots are rebuilt.
const eventProjectionCache = new WeakMap<object, {
    length: number;
    first: TaskEvent | undefined;
    last: TaskEvent | undefined;
    events: readonly TaskEvent[];
}>();
export function taskProjectionEvents(session: TaskContextSession): readonly TaskEvent[] {
    const raw = sessionEvents(session), immutable = Object.isFrozen(raw), prior = immutable ? eventProjectionCache.get(session) : undefined;
    const appendOnly = !!prior && raw.length >= prior.length && raw[0] === prior.first
        && (prior.length === 0 || raw[prior.length - 1] === prior.last);
    if (appendOnly && raw.length === prior!.length)
        return prior!.events;
    const tail: TaskEvent[] = [];
    for (let i = appendOnly ? prior!.length : 0; i < raw.length; i++) {
        const e = raw[i];
        if (e && e.type !== 'assistant/chunk')
            tail.push(e);
    }
    const events = appendOnly && !tail.length ? prior!.events : Object.freeze([...(appendOnly ? prior!.events : []), ...tail]);
    if (immutable)
        eventProjectionCache.set(session, {
            length: raw.length, first: raw[0], last: raw.at(-1), events
        });
    return events;
}
const internalProjectionCache = new WeakMap<object, {
    events: readonly TaskEvent[];
    surfaceKey: string;
    hidden: ReadonlySet<number>;
    imports: ReturnType<typeof importedStoryProjection>;
    importTurns: ReadonlySet<number>;
}>();
const storyProjectionCache = new WeakMap<object, {
    events: readonly TaskEvent[];
    story: ReadonlySet<number>;
}>();
export interface TaskSource {
    kind?: string;
    form?: string;
    stage?: string;
    jobKind?: string;
    storySeq?: unknown;
    instructionHash?: string;
    callId?: string;
    provider?: string;
    model?: string;
    [key: string]: unknown;
}
export interface TaskBlock {
    type: string;
    id?: string;
    name?: string;
    text?: string;
    toolCallId?: string;
    isError?: boolean;
    content?: readonly TaskBlock[];
    [key: string]: unknown;
}
export interface TaskMessage {
    id?: unknown;
    source?: TaskSource;
    content?: readonly TaskBlock[];
    isError?: boolean;
    [key: string]: unknown;
}
export interface TaskEvent {
    seq: number;
    type: string;
    data?: {
        turn?: number;
        name?: string;
        label?: string;
        source?: TaskSource;
        message?: TaskMessage;
        reason?: {
            kind?: string;
        };
        [key: string]: unknown;
    };
    [key: string]: unknown;
}
export interface TaskContextSession {
    id: string;
    inheritedEventCount?: number;
    events?: readonly TaskEvent[];
    log?: readonly TaskEvent[];
    surface?: {
        nodes?: readonly number[];
    };
    header?: {
        origin?: string;
        seedLength?: unknown;
        cwd?: string;
    };
    append?(type: 'user/message', data: TaskMessage, options: {
        surfaceOp: StorySurfaceReplacement;
        sourceEventSeqs: number[];
    }): unknown;
}
export interface InlineContextJob {
    id: string;
    kind: string;
    sessionId: string;
    status: string;
    execution?: string;
    generation?: string;
    branchId?: string;
    sourceHash?: string;
    input?: unknown;
    promptContext?: MaintenancePromptContext;
    failure?: unknown;
    error?: unknown;
    validationFailures?: number;
    validationFailurePolicy?:'terminal';
}
interface InlineEnvelope {
    id: string;
    kind: string;
    generation?: string;
    branchId?: string;
    sourceHash?: string;
    failure?: unknown;
    remainingValidationAttempts?: number;
    input?: unknown;
    completeSource?: boolean;
    readWith?: string;
    totalChars?: number;
}
export class InlinePending extends Error {
    code: string;
    jobId: string;
    constructor(id: string) {
        super('当前循环有待完成的酒馆维护任务');
        this.code = 'TAVERN_INLINE_PENDING';
        this.jobId = id;
    }
}
// InlinePending is an admission signal, not failure of the whole batch. Let
// every sibling persist its task before the pre-step snapshots the pending
// queue, so the main loop receives all compatible obligations together.
export async function awaitTaskAdmissions<T>(jobs: Iterable<T | PromiseLike<T>>): Promise<Awaited<T>[]> {
    const results = await Promise.allSettled(jobs);
    const failure = results.find(r => r.status === 'rejected' && !isInlinePending(r.reason)) ?? results.find(r => r.status === 'rejected');
    if (failure?.status === 'rejected')
        throw failure.reason;
    return results.map(r => {
        if (r.status === 'rejected')
            throw r.reason;
        return r.value;
    });
}
interface InlineDelivery {instruction:string;worldbook?:string}
export function taskPhaseMessage(stage:string,delivery:string|InlineDelivery,extra:Record<string,unknown>={}) {
    const {instruction,worldbook}=typeof delivery==='string'?{instruction:delivery}:delivery;
    const content=[{type:'text',text:instruction}];
    if(worldbook)content.unshift({type:'text',text:worldbook});
    return {
        id: randomUUID(),
        role: 'user',
        content,
        source: {
            kind: 'roleplay-tasks',
            form: 'phase',
            schemaVersion: 1,
            stage,
            ...worldbook?{worldbookBlock:0}:{},
            ...extra
        }
    };
}
// Small maintenance inputs are already frozen and validated by the task
// service. Deliver them whole in the existing loop instead of making the model
// spend a round trip discovering every source. Large/card/novel workflows keep
// their explicit paginated read tools; no source is shortened to fit a budget.
const INLINE_TASK_MARKER = '\n待办：\n';
const INLINE_SHARED_MARKER = '\n资料引用：currentContextRef 指当前请求已有的同名上下文，不必重读；sharedContextRef 指以下公共资料，分别应用各任务规则。\n';
export function inlineTaskEnvelope(text: string): unknown {
    const start = text.indexOf(INLINE_TASK_MARKER);
    if (start < 0)
        return null;
    const payload = text.slice(start + INLINE_TASK_MARKER.length), suffix = payload.indexOf(INLINE_SHARED_MARKER);
    if (suffix < 0)
        return JSON.parse(payload);
    // Both writer values are JSON.stringify output: raw newline delimiters cannot
    // occur inside an encoded string, even when source text quotes this marker.
    // Validate the complete tail too; never retire a malformed or truncated input.
    const shared: unknown = JSON.parse(payload.slice(suffix + INLINE_SHARED_MARKER.length));
    if (!Array.isArray(shared)
        || shared.some(item => {
            const row = taskContextRecord(item);
            return !row || typeof row.id !== 'string' || typeof row.text !== 'string'
                || Object.keys(row).some(key => key !== 'id' && key !== 'text');
        }))
        throw Error('Invalid inline shared context');
    return JSON.parse(payload.slice(0, suffix));
}
/** Host snapshots are user-role messages but do not begin a new activity.
 * The reminder owner and live/replayed usage see the same effective input. */
export function isTaskPhaseInput(event:TaskEvent|undefined) {
    if(event?.type!=='user/message')return false;
    const kind=event.data?.source?.kind;
    return kind!=='runtime-context'&&kind!=='skill-catalog';
}
/** A retry without a submission can reuse the visible instructions, including
 * across successful reads. A write attempt or failed read needs a fresh dispatch. */
export function unansweredInlineReminder(session:TaskContextSession,turn:number,fingerprint:string) {
    const nodes=session.surface?.nodes
    if(!nodes)return
    const events=session.events??sessionHistoryCut<TaskEvent>(session)
    let answered=false,reads:Set<string>|undefined
    for(let index=nodes.length-1;index>=0;index--){
        const event=events.at(nodes[index]!)!
        if(event.type==='assistant/message'){
            if(event.data?.turn!==turn||event.data.interrupted)return
            let called=false
            for(const call of event.data.message?.content??[]){
                if(call.type!=='tool-call')continue
                if(!call.id||!reads?.delete(call.id)||maintenanceCallAccess(call)!=='read')return
                called=true
            }
            if(reads?.size)return
            if(!called)answered=true
            continue
        }
        if(event.type==='tool/result'){
            const message=event.data?.message,callId=message?.source?.callId
            if(!answered||event.data?.turn!==turn||!callId||taskToolResultFailed(message))return
            reads??=new Set()
            reads.add(callId)
            continue
        }
        if(!isTaskPhaseInput(event))continue
        const message=event.data as TaskMessage,source=message.source
        if(!answered||reads?.size||source?.kind!=='roleplay-tasks'||source.form!=='phase'||source.stage!=='after-story'
            ||source.turn!==turn||source.dispatchFingerprint!==fingerprint)return
        // A third attempt must refer directly to the still-visible full input.
        if(source.reminder)continue
        const text=textOf(message.content)
        if(!text)return
        const tasks=inlineTaskEnvelope(text) as InlineEnvelope[]|null
        if(!tasks?.length||tasks.some(task=>!task.completeSource||!task.input))return
        const input={currentContextRef:'本轮此前完整待办中同一任务的 input'}
        return '上一步未提交待办。现在调用原生函数 rp_task_submit。'
            + '按上文完整待办和工具定义填写参数，把结果放进 result。回复正文保持为空。'
            + '普通文字中的 XML、JSON 或代码块不会执行。'
            + INLINE_TASK_MARKER+JSON.stringify(tasks.map(task=>({...task,input})))
    }
}
function inlineInputs(jobs:readonly InlineContextJob[],budget:number,resident:ResidentInput,
    directorNotes?:ResidentNotes,numericalSnapshot?:ResidentNumericalSnapshot,previousWorldbook?:PreviousWorldbook,
    statusStory?:ResidentStatusStory) {
    const prompts=taskPrompts(jobs,directorNotes,statusStory);
    if(!prompts.some((prompt,i)=>prompt&&jobs[i]!.kind!=='memory'))return;
    const index=numericalSnapshot?prompts.findIndex((prompt,i)=>prompt?.domain==='schema-maintenance'
        &&taskContextRecord(jobs[i]!.input)?.taskStage==='schema-maintenance-v2'):-1;
    const fit=(selected:readonly (MaintenancePromptContext|null)[],schemaIndex=-1)=>{
        const {inputs,sharedContext,worldbook,inlineSchema}=renderTaskInputs(jobs,selected,resident,schemaIndex,previousWorldbook);
        const shared=JSON.stringify(sharedContext),sizes=inputs.map(input=>JSON.stringify(input)?.length);
        const length='{"inputs":[],"sharedContext":}'.length+shared.length+(worldbook?.length??0)
            +sizes.length-1+sizes.reduce<number>((size,n)=>size+(n??4),0);
        if(length<=budget)return {inputs,shared,worldbook,sizes};
        if(worldbook&&inlineSchema){
            // Only the Schema frame changes. Keep numeric and author references
            // and the other tasks' already rendered inputs and measured sizes.
            inputs[schemaIndex]=inlineSchema();
            const size=JSON.stringify(inputs[schemaIndex]).length;
            if(length-worldbook.length-sizes[schemaIndex]!+size<=budget){
                sizes[schemaIndex]=size;
                return {inputs,shared,sizes,worldbook:undefined};
            }
        }
    };
    if(index>=0&&numericalSnapshot){
        const selected=prompts.slice();
        selected[index]=schemaPrompt(prompts[index]!,numericalSnapshot);
        const layout=fit(selected,index);
        if(layout||selected[index]===prompts[index])return layout;
        // A very small values object may itself be shorter than its reference.
    }
    return fit(prompts,index);
}
interface InlineOptions {
    sessionId?: string;
    maxChars?: number;
    resident?: ResidentInput;
    directorNotes?:ResidentNotes;
    numericalSnapshot?:ResidentNumericalSnapshot;
    previousWorldbook?:PreviousWorldbook;
    statusStory?:ResidentStatusStory;
}
export function inlineTaskInstruction(jobs:readonly InlineContextJob[],options:InlineOptions={}) {
    const {instruction,worldbook}=inlineTaskDelivery(jobs,options);
    return worldbook?worldbook+'\n'+instruction:instruction;
}
export function inlineTaskDelivery(jobs:readonly InlineContextJob[],{
    sessionId, maxChars = 128000, resident = [], directorNotes, numericalSnapshot, previousWorldbook, statusStory
}:InlineOptions={}):InlineDelivery {
    let remaining = Math.max(0, Math.min(128000, Number(maxChars) || 0));
    const eligible = jobs.filter(job => job.execution === 'inline' && ['queued', 'running'].includes(job.status)
        && (!sessionId || job.sessionId === sessionId));
    const embeds = (job: InlineContextJob) => ['status', 'decision', 'memory', 'schema-maintenance'].includes(job.kind);
    // Card/novel work reads pages by ID. Don't reconstruct or search its prompt.
    const compact=eligible.every(embeds)&&eligible.some(job=>job.kind!=='memory'&&job.promptContext)
        ?inlineInputs(eligible,remaining,resident,directorNotes,numericalSnapshot,previousWorldbook,statusStory):undefined;
    const shared=compact?.shared??'';
    remaining-=shared.length+(compact?.worldbook?.length??0);
    const tasks: InlineEnvelope[] = [];
    for (const [index,job] of eligible.entries()) {
        const failure = taskValidationFailure(job);
        const task: InlineEnvelope = {
            id: job.id,
            kind: job.kind,
            generation: job.generation,
            branchId: job.branchId,
            sourceHash: job.sourceHash,
            ...(failure ? {
                failure,
                remainingValidationAttempts: remainingValidationAttempts(job)
            } : {})
        };
        const input = compact ? compact.inputs[index] : job.input;
        const length = compact ? compact.sizes[index] : JSON.stringify(input)?.length;
        if (embeds(job) && length !== undefined && length <= remaining) {
            task.input = input;
            task.completeSource = true;
            remaining -= length;
        }
        else {
            task.readWith = 'rp_task_read';
            task.totalChars = length ?? 0;
        }
        tasks.push(task);
    }
    const instruction='当前为维护阶段。回复正文保持为空，使用原生工具调用 rp_task_submit 逐项提交。'
        + '各任务的 system 和 format 只约束工具的 result 参数，JSON 直接作为参数值。'
        + '普通回复中的 XML 标签或 JSON 文本不会执行。completeSource=true 时用已附的完整来源直接提交，'
        + '仅缺少 input 时先用 rp_task_read 分页读全。同一步可提交多项。不要续写剧情、复述资料、改变模型或检查实现代码。'
        + INLINE_TASK_MARKER + JSON.stringify(tasks) + (shared ? INLINE_SHARED_MARKER + shared : '');
    return {instruction,...compact?.worldbook?{worldbook:compact.worldbook}:{}};
}
export function inlineTaskMessages(session: TaskContextSession, stage: string, jobs: readonly InlineContextJob[], { force = false, maxChars, resident }: {
    force?: boolean;
    maxChars?: number;
    resident?: ResidentInput;
} = {}) {
    const content = inlineTaskInstruction(jobs, {
        sessionId: session.id, maxChars, resident
    }), instructionHash = taskHash({
        stage, content
    });
    // Only the tail of this turn can supersede the next instruction.
    const events = force ? [] : session.events ?? sessionHistoryCut<TaskEvent>(session);
    for (let index = events.length - 1; index >= 0; index--) {
        const event = events.at(index)!;
        if (event.type === 'turn/start' || event.type === 'turn/end')
            break;
        const source = event.type === 'user/message' ? event.data?.source : null;
        if (source?.kind === 'roleplay-tasks' && source.form === 'phase') {
            if (source.stage === stage && source.instructionHash === instructionHash)
                return [];
            break;
        }
    }
    return [taskPhaseMessage(stage, content, {
            instructionHash
        })];
}
export function taskStorySeqs(session: TaskContextSession) {
    const events = taskProjectionEvents(session), previous = storyProjectionCache.get(session);
    if (previous?.events === events)
        return new Set(previous.story);
    const cursor = createTaskStoryCursor();
    for (const event of events) cursor.advance(event);
    const result = cursor.story;
    storyProjectionCache.set(session, {
        events, story: result
    });
    return result;
}
export function createTaskStoryCursor() {
    const story = new Set<number>();
    return {story, advance(event: TaskEvent) {
        const source = event.type === 'user/message' ? event.data?.source : undefined;
        if (source?.kind === 'roleplay-tasks' && source.stage === 'after-story'
            && typeof source.storySeq === 'number' && Number.isSafeInteger(source.storySeq)) {
            const changed = !story.has(source.storySeq);
            story.add(source.storySeq);
            return changed ? source.storySeq : undefined;
        }
        return undefined;
    }};
}
export type TaskProjectionTurn = number | null | undefined;
/** One append-only owner for task, authoring and adaptation classification.
 * Imported-story selection is supplied separately from the exact surface cut. */
export function createTaskActivityCursor() {
    const management = new Set<TaskProjectionTurn>(), internalSeqs = new Set<number>();
    const turns = new Map<number, TaskProjectionTurn>();
    let internal = false, turn: TaskProjectionTurn = null;
    const adaptation = createManagementActivityCursor();
    const isManagementTurn = (value: TaskProjectionTurn) =>
        management.has(value) || typeof value === 'number' && adaptation.turns.has(value);
    return {internalSeqs, turns, isManagementTurn,
        workflows: {
            get authoringThisTurn() {return adaptation.authoringThisTurn},
            get adapting() {return adaptation.active},
            get savedCard() {return adaptation.savedCard},
            get presentedDecision() {return adaptation.presentedDecision},
            adaptingAt: (turn: number) => adaptation.turns.has(turn),
        },
        effectiveTurn(event: TaskEvent): TaskProjectionTurn {return event.data?.turn ?? turns.get(event.seq)},
        isInternal(event: TaskEvent, importedProse: boolean) {
            const actualTurn = event.data?.turn ?? turns.get(event.seq);
            return internalSeqs.has(event.seq) || !importedProse && isManagementTurn(actualTurn)
                && (event.type === 'assistant/message' || event.type === 'user/message' && event.data?.source?.kind === 'user');
        },
        advance(event: TaskEvent) {
            const dirty = new Set<TaskProjectionTurn>(adaptation.advance(event));
            function mark(value: TaskProjectionTurn) {
                if (!management.has(value)) {management.add(value); dirty.add(value)}
            }
            if (event.type === 'turn/start') turn = event.data?.turn;
            turns.set(event.seq, turn);
            if (adaptation.excluded === 'turn') mark(event.data?.turn ?? turn);
            if (event.type === 'turn/start' || event.type === 'turn/end') internal = false;
            if (event.type === 'user/message' && event.data?.source?.kind === 'roleplay-tasks' && event.data.source.form === 'phase') {
                internal = event.data.source.stage !== 'story';
            }
            if (event.type === 'user/message' && event.data?.source?.kind === 'roleplay-tasks'
                && event.data.source.form === 'management-receipt' && event.data.source.jobKind === 'card-import') internal = true;
            if (internal && event.type === 'assistant/message') internalSeqs.add(event.seq);
            if (event.type === 'turn/end') turn = null;
            return dirty;
        },
    };
}
/** One incremental task/receipt interpretation over an exact visible cut.
 * Selection owners keep their distinct message policies and output ordering. */
export function createTaskHistoryClassification(eventAt:(seq:number)=>TaskEvent|undefined) {
    const activity=createTaskActivityCursor(),story=createTaskStoryCursor(),selection=createImportedStorySelectionIndex(eventAt)
    type ImportCursor=ReturnType<typeof createImportedStorySelectionCursor>
    interface Segment {events:TaskEvent[];cursor:ImportCursor;processed:number}
    const bySeq=new Map<number,Segment>()
    const make=():Segment=>({events:[],processed:-1,cursor:createImportedStorySelectionCursor(selection.visible,selection.selected)})
    let current=make(),storyCommitted=false
    return {
        workflows:activity.workflows,
        currentTurnIsManagementOnly:(turn:number)=>!storyCommitted&&activity.isManagementTurn(turn),
        canSettleWithoutStory(turn:number,answered:boolean) {
            if(storyCommitted)return false
            const {presentedDecision,savedCard}=activity.workflows
            return presentedDecision===turn||activity.isManagementTurn(turn)&&(answered||savedCard?.turn===turn)
        },
        committed:(seq:number)=>story.story.has(seq),
        effective:(event:TaskEvent)=>activity.effectiveTurn(event),
        internal:(event:TaskEvent)=>activity.isInternal(event,bySeq.get(event.seq)?.cursor.prose.has(event.seq)??false),
        advance(event:TaskEvent,transition:SurfaceCursorTransition|undefined) {
            const dirty=new Set<TaskProjectionTurn>(),changedSeqs=new Set<number>(),replay=new Set<Segment>()
            const relevant=event.type!=='assistant/chunk'
            if(relevant) {
                if(event.type==='turn/start'){current=make();storyCommitted=false}
                current.events.push(event);bySeq.set(event.seq,current)
                for(const turn of activity.advance(event))dirty.add(turn)
                const storySeq=story.advance(event)
                if(storySeq!==undefined){storyCommitted=true;changedSeqs.add(storySeq)}
            }
            const removed=transition?.kind==='replace'?transition.removed:[],
                added=transition?.kind==='append'||transition?.kind==='replace'?[transition.seq]:[]
            for(const seq of selection.changeVisible(removed,added)) {
                const row=eventAt(seq),source=row?.type==='user/message'?row.data?.source:undefined
                if(row?.type!=='assistant/message'&&row?.type!=='tool/result'
                    &&!(source?.kind==='roleplay-tasks'&&source.form==='phase'))continue
                const segment=bySeq.get(seq)
                if(segment&&seq<=segment.processed)replay.add(segment)
            }
            for(const segment of replay) {
                const prior=segment.cursor.prose
                segment.cursor=createImportedStorySelectionCursor(selection.visible,selection.selected)
                for(const row of segment.events)segment.cursor.advance(row)
                segment.processed=segment.events.at(-1)?.seq??-1
                for(const seq of prior)if(!segment.cursor.prose.has(seq))changedSeqs.add(seq)
                for(const seq of segment.cursor.prose)if(!prior.has(seq))changedSeqs.add(seq)
            }
            if(relevant&&!replay.has(current)) {
                current.cursor.advance(event);current.processed=event.seq
                if(current.cursor.prose.has(event.seq))changedSeqs.add(event.seq)
            }
            return {dirty,changedSeqs}
        },
    }
}
// The same selected import receipt determines visibility, status provenance
// and which openings must omit the earlier authoring instructions.
function taskProjection(session: TaskContextSession) {
    const events = taskProjectionEvents(session), previous = internalProjectionCache.get(session);
    const surface = [...(session.surface?.nodes ?? [])], surfaceKey = surface.join(',');
    if (previous?.events === events && previous.surfaceKey === surfaceKey)
        return previous;
    const activity = createTaskActivityCursor(), importTurns = new Set<number>();
    for (const event of events) {
        activity.advance(event);
        if (event.type === 'tool/call' && event.data?.name === 'rp_card_import_begin')
            importTurns.add(Number(event.data.turn));
    }
    // Keep the explicit maintenance sequence order before adding inferred
    // management rows. This cursor is local and will not advance again.
    const hidden = activity.internalSeqs, imports = importedStoryProjection(events, surface);
    for (const event of events)
        if (activity.isInternal(event, imports.prose.has(event.seq))) hidden.add(event.seq);
    const projection = {events, surfaceKey, hidden, imports, importTurns};
    internalProjectionCache.set(session, projection);
    return projection;
}
export function internalTaskSeqs(session: TaskContextSession) {
    return new Set(taskProjection(session).hidden);
}
export function taskStoryOrigin(session: TaskContextSession, event: TaskEvent) {
    const {hidden, imports, importTurns} = taskProjection(session);
    const turn = Number(event.data?.turn);
    const opening = imports.prose.has(event.seq) ? imports.boundaries.findLast(
        item => item.turn === turn && item.storyPhaseSeq < event.seq) : undefined;
    return {internal: hidden.has(event.seq), openingSeq: opening?.storyPhaseSeq, excludeUserText: !!opening || importTurns.has(turn)};
}
const keyOf = (id: string) => `tavern_job__${id}`;
const delegationTools = new Set(['subagent', 'spawn', 'fork', 'send_message', 'list_agents', 'wait_agent', 'interrupt_agent']);
export function admitsTaskTool(name: unknown): name is string {
    return typeof name === 'string' && name !== 'rp_status_set' && !delegationTools.has(name);
}
export function tavernTaskToolBoundary(table: {
    get(key: string): unknown;
}, agent: {
    session?: TaskContextSession;
    options?: {
        subagentDepth?: unknown;
        tavernTaskId?: string;
    };
} | null | undefined) {
    const session = agent?.session;
    if (!session)
        return null;
    if (!(Number(agent.options?.subagentDepth) > 0) && session.header?.origin !== 'subagent')
        return null;
    const descriptor = sessionEvents(session).findLast(event => event.type === 'subagent/descriptor'
        && Number(event.seq) >= Number(session.inheritedEventCount
        ?? 0));
    const match = /^Tavern:([a-f0-9]{64}):/.exec(descriptor?.data?.label ?? '');
    const earlyId = Number(agent.options?.subagentDepth) > 0 && /^[a-f0-9]{64}$/.test(agent.options?.tavernTaskId ?? '') ? agent.options?.tavernTaskId : null;
    const id = earlyId ?? match?.[1], job = id ? taskContextRecord(table.get(keyOf(id))) : undefined;
    return job ? new Set((Array.isArray(job.allowedTools) ? job.allowedTools : []).filter(admitsTaskTool)) : null;
}
// Old imports share the same projection owner and append-only retirement implementation.
export const { retireCompletedTaskContexts, retireSettledInlineContexts, retireUsedStoryReads } = createTaskRetirement({
    internalTaskSeqs, inlineTaskEnvelope,createClassification:createTaskHistoryClassification
});
