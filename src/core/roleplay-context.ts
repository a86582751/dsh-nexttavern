import { fenceCardContent } from './tavern-card.js'
import { randomUUID } from 'node:crypto'
import type {NativeInputLinkV1} from 'dsh-nexttavern-native-session'
import { internalTaskSeqs, taskStorySeqs } from './tavern-tasks.js'
import { taskProjectionEvents } from './tavern-task-context.js'
import { textOf, estimateTokens, sha256 } from './roleplay-data.js'
import type { TaskBlock, TaskEvent, TaskMessage, TaskContextSession } from './tavern-task-context.js'
import { projectStoryEvent, messageViewGeneration, type MessageViewSession, type StorySurfaceOp } from './roleplay-message-view.js'
import {sessionEvents,nativeSessionClassification} from './session-history.js'
import type {SessionClassificationData} from './session-history.js'
import {branchScope,createAdaptationActivityCursor} from '../memory/memory-provenance.js'

export interface ContextMessage extends TaskMessage {
  role?: string
  callId?: unknown
  message?: { id?: unknown }
}
export interface ContextEvent extends TaskEvent {
  time?: number
  surfaceOp?: StorySurfaceOp
  sourceEventSeqs?: number[]
  data?: NonNullable<TaskEvent['data']> & {
    id?: unknown
    content?: readonly TaskBlock[]
    message?: ContextMessage
    step?: number
    reason?: {kind?:string;error?:{code?:string;message?:string}}
    interrupted?: boolean
    callId?: unknown
    agentPreset?: string
    title?: unknown
    compactionId?: string
    nativeTask?: unknown
    taskReceipt?: {schemaVersion: 1; taskId: string}
    usage?: unknown
    error?: unknown
    failure?: unknown
    isError?: boolean
    result?: { isError?: boolean }
    header?: { config?: { provider?: string | null; model?: string | null } }
    chunk?: { type: string; usage?: unknown; reason?: { kind?: string } | null }
    provider?: string
    model?: string
  }
}
export interface ContextSession extends MessageViewSession<ContextEvent> {
  id: string
  seq?: number
  inheritedEventCount?: number
  events?: readonly ContextEvent[]
  log?: readonly ContextEvent[]
  surface?: { nodes?: readonly number[]; contentGeneration?: number }
  header?: {id?:string;isSeeded?:boolean;origin?:string;seedLength?:unknown;cwd?:string;agentPreset?:string}
}
export function assertWorkspaceSession(session: ContextSession): asserts session is ContextSession & { header: { cwd: string } } {
  if (typeof session.header?.cwd !== 'string' || !session.header.cwd) throw new Error('会话工作目录不可用')
}
export interface ContextPreparation {
  sessionId: string
  turn: number
  status: string
  messages?: readonly ContextMessage[]
  createdAt?: number
}
export interface ActivityJob {
  sessionId: string
  status: string
  kind: string
  execution?: string
  createdAt?: number
  background?: boolean
}
export interface StoryEntry {
  seq: number
  kind: 'user' | 'assistant'
  text: string
  messageId: string
  time: number
  turn?: number
  step?: number
}
/** Selected DATA only; current task, branch and Native permissions stay with
 * their existing consumers. Raw callers keep the full compatibility parser. */
export interface ContextStoryEntryReader {
  currentTurn(session:ContextSession):number|undefined
  surfaceEntriesAt(session:ContextSession,seqs:readonly number[]):readonly StoryEntry[]
  surfaceEntriesForTurn(session:ContextSession,turn:number):readonly StoryEntry[]
  directorNotesForTurn(session:ContextSession,turn:number):readonly ContextEvent[]|undefined
  numericalSnapshotForTurn(session:ContextSession,turn:number):string|undefined
}


export function eventsOf(session: ContextSession | null | undefined): readonly ContextEvent[] {
  return sessionEvents(session)
}

/**
 * Classification predicates run for every agent, including sessions this
 * product does not own. There is no live observation to await then, and the
 * alpha.6 predicate answered from the header instead of failing; only a read
 * that needs the actual events must await readiness first.
 */
export function sessionEventsIfReady<E>(session: {events?: readonly E[]; log?: readonly E[]} | null | undefined): readonly E[] | null {
  try {
    return sessionEvents<E>(session)
  } catch (error) {
    if ((error as {code?: unknown} | null)?.code === 'SESSION_HISTORY_NOT_READY') return null
    throw error
  }
}

/** Classification only: no surface or selected-story initialization. Raw
 * loaded views retain their original event-array semantics and scan cost. */
export function readSessionClassification(session:object|null|undefined):SessionClassificationData {
  const native=nativeSessionClassification(session)
  if(native)return native
  const loaded=session as {inheritedEventCount?:number;events?:readonly ContextEvent[];log?:readonly ContextEvent[]}|null|undefined
  let hasPresetSelection=false,lastSelectedPreset:unknown,lastTruthySelectedPreset:unknown,localSubagentDescriptor=false
  const seed=Number(loaded?.inheritedEventCount??0)
  for(const event of sessionEvents(loaded)) {
    if(event?.type==='agent-preset/selected') {
      hasPresetSelection=true;lastSelectedPreset=event.data?.agentPreset
      if(lastSelectedPreset)lastTruthySelectedPreset=lastSelectedPreset
    } else if(event?.type==='subagent/descriptor'&&Number(event.seq)>=seed)localSubagentDescriptor=true
  }
  return {hasPresetSelection,lastSelectedPreset,lastTruthySelectedPreset,localSubagentDescriptor}
}

/** Predicates that previously answered from the header before observation
 * keep that fallback; strict event consumers use readSessionClassification. */
export function readSessionClassificationIfReady(session:object|null|undefined):SessionClassificationData|null {
  try {return readSessionClassification(session)}catch(error) {
    if((error as {code?:unknown}|null)?.code==='SESSION_HISTORY_NOT_READY')return null
    throw error
  }
}

export function lastSeq(session: ContextSession) {
  if (Number.isSafeInteger(session?.seq)) return Number(session.seq) - 1
  const events = eventsOf(session)
  return events.length > 0 ? events.length - 1 : -1
}
// ── 表面折叠（正文原文窗口）──────────────────────────────────────────────────

/**
 * 按模型真实可见的 surface 顺序读取当前分支正文。
 *
 * Session 的 log 是不可变审计日志：被重生、删除或分支切换遮蔽的旧消息仍会
 * 永久留在其中。剧情回忆、记忆、导出若扫描整个 log，就会把未选分支重新
 * 混回正史。`session.surface.nodes` 才是下一次请求真正会发送的唯一投影。
 */
export function surfaceEvents(session: ContextSession) {
  const log = eventsOf(session)
  const nodes = session?.surface?.nodes
  if (!log.length || !nodes || typeof nodes[Symbol.iterator] !== 'function') return []
  const out = []
  for (const seq of nodes) {
    const e = log[Number(seq)]
    if (e) out.push(projectStoryEvent(session, e))
  }
  return out
}

// Only ephemeral Phase-A projections are superseded. Replacing each exact
// source node preserves native request reconstruction and every audit event;
// no story/tool range is flattened and current fixed settings stay complete.
// Keep identical author system sections byte-identical across requests. The
// content-derived fence belongs to this exact content, not to a model step or
// process. Bound memoization without changing rendered bytes on eviction.
export const promptSafeAuthorText = (text: unknown) => String(text).replace(/\{\{(?:user|user_gender|char)\}\}|\{\{|\}\}/g,
  token => token==='{{'?'⟦':token==='}}'?'⟧':token)
export function createStableRoleplayFence(options:{interpolate?:boolean}={}) {
  const entries=new Map<string, string>();let size=0
  return (body: string,kind: string)=>{
    const key=sha256(`${kind}\0${body}`),cached=entries.get(key)
    if(cached){entries.delete(key);entries.set(key,cached);return cached}
    // Literal Native replacements already disable interpolation. Preserve
    // their published tokens instead of escaping them a second time.
    const text=options.interpolate===false?body:promptSafeAuthorText(body),
      fenced=fenceCardContent(text,kind,{stable:true})
    entries.set(key,fenced);size+=fenced.length
    while(entries.size>64||size>8_000_000){const oldest=entries.keys().next().value!;size-=entries.get(oldest)!.length;entries.delete(oldest)}
    return fenced
  }
}
// The same hook can abort a continuation. Only a turn with no committed
// step proves that the first request was never dispatched.
function admissionHookRefused(end:ContextEvent|undefined) {
  const reason=end?.data?.reason
  const cause=reason?.kind==='aborted'?(reason as {reason?:{kind:string;reason?:string}}).reason:undefined
  return cause?.kind==='hook'&&cause.reason==='native-input-admission-before-message'
}

export function refusedBeforeFirstStep(end:ContextEvent|undefined,step:ContextEvent|undefined) {
  return !step&&admissionHookRefused(end)
}

export function linkedPlayerMessages(events:readonly ContextEvent[],link:NativeInputLinkV1) {
  return link.refs.flatMap(ref=>{
    const inserted=events[ref.insertSeq]?.data?.inserted as readonly ContextMessage[]|undefined
    return inserted?.filter(message=>message.id===ref.messageId&&message.source?.kind==='user')??[]
  })
}
export function readRoleplayActivity(session: ContextSession,preparation: ContextPreparation | null | undefined,jobs: readonly ActivityJob[]=[],now=Date.now()) {
  const events=eventsOf(session),startIndex=events.findLastIndex(e=>e.type==='turn/start'),start=events[startIndex],turn=start?.data?.turn??null
  const timestamp=(value:number|undefined)=>typeof value==='number'&&Number.isFinite(value)?value:null
  // Read the current turn once without copying its potentially large chunk
  // tail. Keep the latest marker of each kind, including unexposed phases.
  let end: ContextEvent | undefined
  let phase: ContextEvent | undefined
  let step: ContextEvent | undefined
  let proof: ContextEvent | undefined
  let authored=false
  for (let index = events.length - 1; startIndex >= 0 && index > startIndex; index--) {
    const event = events[index]!
    const type = event.type
    if (!end && type === 'turn/end' && event.data?.turn === turn) end = event
    if (!step && type === 'step/start') step = event
    if((type==='tool/call'||type==='tool/ptc-dispatch')&&event.data?.name==='rp_commit_card')authored=true
    if (type === 'user/message') {
      const source = event.data?.source
      if (!phase && source?.kind === 'roleplay-tasks' && source.form === 'phase') phase = event
      if (!proof && source?.kind === 'roleplay-tasks' &&
        source.stage === 'after-story' && Number.isSafeInteger(source.storySeq)) proof = event
    }
    if (end && phase && step && proof) break
  }
  // Quiet notes may span turns; they never extend the player's foreground wait.
  const backgroundJobs: ActivityJob[] = []
  const work: ActivityJob[] = []
  for (const job of jobs) {
    if (job.sessionId !== session.id || (job.status !== 'queued' && job.status !== 'running')) continue
    if (job.background === true) backgroundJobs.push(job)
    else if (Number(job.createdAt) >= (start?.time ?? 0)) work.push(job)
  }
  const running=Boolean(start&&!end||work.some(j=>j.execution==='spawn'&&j.status==='running'))
  const admitted=phase?.data?.source?.stage==='story'||phase?.data?.source?.stage==='after-story'
  const preparing=!admitted&&preparation?.sessionId===session.id&&preparation.turn===turn&&preparation.status==='preparing'
  const original=preparing?preparation.messages?.findLast(m=>m.role==='user'&&m.source?.kind==='user'):null
  const visibleNodes=new Set(session?.surface?.nodes??[])
  let observed = false
  if (original && startIndex >= 0) {
    for (let index = startIndex + 1; index < events.length; index++) {
      const event = events[index]!
      if (visibleNodes.has(event.seq) && event.type === 'user/message' &&
        event.data?.id === original.id && event.data?.source?.kind === 'user') {
        observed = true
        break
      }
    }
  }
  const pendingPlayer=original&&!observed?{messageId:original.id??null,text:textOf(original.content),
    attachmentCount:(original.content??[]).filter(b=>b.type==='image'||b.type==='file').length,time:timestamp(preparation?.createdAt)}:null
  let stage=!running?'done':preparing?'prepare':phase?.data?.source?.stage==='story'?'story':work.some(j=>j.kind==='memory')?'memory':work.some(j=>j.kind==='status')?'status':work.some(j=>j.kind==='decision')?'decision':phase?'management':'story'
  if(!running&&(pendingPlayer||work.length))stage='paused'
  const stepNumber=step?.data?.step
  const storyStep=running&&!end&&stage==='story'&&phase?.data?.source?.stage==='story'&&typeof stepNumber==='number'&&Number.isSafeInteger(stepNumber)?stepNumber:null
  const proofBody=proof ? events[proof.data!.source!.storySeq as number] : undefined
  const provenSeq=proofBody?.type==='assistant/message'&&proofBody.data?.turn===turn&&visibleNodes.has(proofBody.seq)?proofBody.seq:null
  const reason=end?.data?.reason
  const error=reason?.kind==='error'?reason.error:undefined
  const refused=admissionHookRefused(end)
  const providerRoleRejection=error?.code==='REQUEST_MATERIAL_ROLE_POSITION_REJECTED'
    ?{code:error.code,reason:error.message?.slice(0,400)??null}:undefined
  const startedAt=timestamp(start?.time)
  let savedCard:ReturnType<typeof createAdaptationActivityCursor>['savedCard']
  if(authored&&reason?.kind==='completed'&&turn!==null){
    const live=canonicalPointReaders.get(session)?.savedCard
    if(live)savedCard=live(turn)
    else{
      // An unloaded Agent has no live task cursor. Replay just the last
      // management turn in event order, including any failed first attempt.
      const cursor=createAdaptationActivityCursor()
      for(let i=startIndex;i<events.length;i++)cursor.advance(events[i]!)
      savedCard=cursor.savedCard
    }
  }
  return {schemaVersion:1,sessionId:session.id,turn,turnStartSeq:start?.seq??null,running,stage,
    ending:reason?.kind??null,startedAt,
    ...(savedCard?{savedCard:{resourceId:savedCard.resourceId,name:savedCard.name}}:{}),
    ...(error&&!step?{failedBeforeStep:true}:{}),
    ...(refused&&!step?{inputRefusedBeforeStep:true}:{}),
    ...(refused&&step?{inputRefusedAfterStep:true}:{}),
    ...(providerRoleRejection?{providerRoleRejection}:{}),
    ...(error?.code==='STORY_REASONING_ONLY'?{emptyStory:true}:{}),
    phaseSeq:phase?.seq??null,storyStep,
    elapsedMs:startedAt===null?0:Math.max(0,(running?now:timestamp(end?.time)??now)-startedAt),observedAt:now,pendingPlayer,
    storySeq:provenSeq??(end?canonicalAssistantForTurn(session,turn)?.seq??null:null),
    jobs:work.map(j=>({kind:j.kind,status:j.status,execution:j.execution??null})),
    backgroundJobs:backgroundJobs.map(j=>({kind:j.kind,status:j.status,execution:j.execution??null,createdAt:timestamp(j.createdAt)}))}
}
/** A window may retain a tail of the previous notes. Only an uninterrupted
 * chain rooted in a visible full message or its selected archive can back
 * a reference or an update. The latter includes the checkpoint itself. */
export function visibleDirectorNotes(events:readonly ContextEvent[],session:ContextSession) {
  // A fork owns its selected seed. The sequence is the Native surface node,
  // never a pointer supplied by the note or an event in the live parent.
  const seed=branchScope(session).seedLength??0
  const parts: ContextEvent[] = []
  let checkpoint:ContextEvent|undefined
  for (const event of events) {
    const source = event.type === 'user/message' ? event.data?.source : undefined
    if (source?.kind === 'compact-checkpoint') {
      checkpoint=event
      if (parts.length && parts[0]!.seq < event.seq) parts.length=0
      continue
    }
    if (source?.kind !== 'roleplay-context' || source.form !== 'director-notes'
      || source.schemaVersion!==1 || (source.branchId!==session.id&&event.seq>=seed)) continue
    if (source.mode === 'full') {
      parts.length = 0
      // A newer archive can replace an earlier surface span while this
      // complete note survives farther down the surface. Rebase once so
      // preparation can reuse the literal prefix or issue a fresh full note.
      if (checkpoint && checkpoint.seq > event.seq) continue
    }
    else if (source.mode === 'checkpoint') {
      parts.length=0
      if(!checkpoint||source.notesCheckpointSeq!==checkpoint.seq)continue
      parts.push(checkpoint)
    } else if (source.mode === 'append') {
      const previous = parts.at(-1)
      if (!previous || previous.seq !== source.previousNotesSeq || previous.data?.source?.notesHash !== source.previousNotesHash) {
        parts.length = 0
        continue
      }
    } else continue
    parts.push(event)
  }
  return parts
}
export function retireRoleplayContexts(session: ContextSession & Pick<TaskContextSession,'append'>,turn: number,
  prepared:readonly ContextMessage[]=[],options:{retireNumerical?:boolean;completePhaseA?:true}={}) {
  // Phase A supplies replacements; an exact management scope can instead
  // explicitly revoke numerical anchors without inventing a replacement. Preserve
  // the backing for a reference or append; never guess a replacement
  // from an unfinished preparation or remove legacy/fixed-setting injections.
  if(!session.append||!Number.isSafeInteger(turn))return 0
  const visible=surfaceEvents(session)
  let retired=0
  for(const form of ['director-notes','state','native-mvu-state']) {
    const field=form==='native-mvu-state'?'stateSnapshotSha256':form==='state'?'stateHash':'notesHash'
    const valid=(source:TaskMessage['source'])=>source?.kind==='roleplay-context'
      &&source.schemaVersion===1&&source.form===form
      &&(source.mode==='full'||source.mode==='reference'||form==='director-notes'&&(source.mode==='append'||source.mode==='checkpoint'))
      &&typeof source.branchId==='string'&&/^[a-f0-9]{64}$/.test(String(source[field]??''))
    const next=prepared.filter(m=>valid(m.source)&&m.source?.branchId===session.id&&textOf(m.content).trim())
    // A complete Story preparation also authoritatively publishes absence.
    // Partial and management calls must never clear unrelated context.
    const clearMissing=next.length===0&&(
      (form==='state'&&options.completePhaseA)
      ||(form==='native-mvu-state'&&(options.completePhaseA||options.retireNumerical===true
        ||prepared.some(message=>message.source?.kind==='roleplay-context'
          &&message.source.branchId===session.id&&message.source.mode==='full'))))
    if(next.length!==1&&!clearMissing)continue
    const source=next[0]?.source
    if(form==='native-mvu-state'&&source&&source.mode!=='full')continue
    const old=visible.filter(e=>e.type==='user/message'&&valid(e.data?.source))
    let backing: ContextEvent[] = []
    if(form==='director-notes'&&(source?.mode==='reference'||source?.mode==='append')){
      backing=visibleDirectorNotes(visible,session)
      const tip=backing.at(-1)
      if(!tip)continue
      const previous=tip.data?.source?.notesHash
      if(source.mode==='append'
        ? source.previousNotesSeq!==tip.seq||source.previousNotesHash!==previous
        : source.notesHash!==previous)continue
    }else if(source?.mode==='reference'){
      const anchor=old.findLast(e=>e.data?.source?.branchId===session.id
        &&e.data.source.mode==='full'&&e.data.source[field]===source[field])
      if(!anchor)continue
      backing.push(anchor)
    }
    // Archive lifetime belongs to the surface, never to context retirement.
    let retained=backing[0]?.data?.source?.kind==='compact-checkpoint'?1:0
    for(const event of old) {
      if(event===backing[retained]){retained++;continue}
      session.append('user/message',{id:randomUUID(),role:'user',source:{kind: 'roleplay-context',form:'retired',schemaVersion:1,
        retiredForm:form,retiredAtTurn:turn,branchId:session.id,sourceSeq:event.seq},content:[]},
        {surfaceOp:{op:'replace',startSeq:event.seq,endSeq:event.seq},sourceEventSeqs:[event.seq]})
      retired++
    }
  }
  return retired
}

/** Shared DTO/payload policy for full and accepted-tail surface readers. */
export function surfaceStoryEntry(event:ContextEvent,internal:boolean):StoryEntry|undefined {
  if(internal)return
  if(event.type==='user/message') {
    const source=event.data?.source
    if(source?.kind!=='user'&&!(source?.kind==='roleplay'&&source.form==='branch-user'))return
    const text=textOf(event.data?.content)
    if(text.trim())return {seq:event.seq,kind:'user',text,messageId:String(event.data?.id??''),time:Number(event.time)||0}
  }else if(event.type==='assistant/message'&&event.data?.interrupted!==true) {
    const text=textOf(event.data?.message?.content)
    if(text.trim())return {seq:event.seq,kind:'assistant',text,messageId:String(event.data?.message?.id??''),
      turn:Number(event.data?.turn),step:Number(event.data?.step),time:Number(event.time)||0}
  }
}
export function surfaceStoryTurnAllowed(event:ContextEvent,ended:ReadonlySet<number>,completed:ReadonlySet<number>,committed:boolean) {
  const turn=Number(event.data?.turn)
  return !ended.has(turn)||completed.has(turn)||committed
}
export function surfaceEntries(session: ContextSession): StoryEntry[] {
  const surface = surfaceEvents(session)
  const internal = internalTaskSeqs(session)
  const committedStory = taskStorySeqs(session)
  // Turn boundaries are log-only in alpha.6, never members of surface.nodes.
  const boundaries = eventsOf(session).filter(event => event.type === 'turn/end')
  const ended = new Set(boundaries.map(event => Number(event.data?.turn)))
  const completed = new Set(boundaries
    .filter((event) => isCompletedTurnEnd(event))
    .map((event) => Number(event.data?.turn))
    .filter(Number.isSafeInteger))
  // One turn may contain several assistant/message events (tool preambles,
  // retries, and the final prose). Expose only the last visible, non-interrupted
  // prose message for that turn. The audit log still retains every event.
  const canonicalByTurn = new Map<number | string, ContextEvent>()
  for (const event of surface) {
    if (event?.type !== 'assistant/message' || !surfaceStoryEntry(event,internal.has(event.seq))) continue
    const turn = Number(event.data?.turn)
    const key = Number.isSafeInteger(turn) ? turn : `seq:${event.seq}`
    if (surfaceStoryTurnAllowed(event,ended,completed,committedStory.has(event.seq))) canonicalByTurn.set(key, event)
  }
  const out: StoryEntry[] = []
  for (const e of surface) {
    if (e.type === 'user/message') {
      const entry=surfaceStoryEntry(e,internal.has(e.seq))
      if(entry)out.push(entry)
    } else if (e.type === 'assistant/message') {
      const turn = Number(e.data?.turn)
      const key = Number.isSafeInteger(turn) ? turn : `seq:${e.seq}`
      if (canonicalByTurn.get(key) === e) {
        const entry=surfaceStoryEntry(e,false)
        if(entry)out.push(entry)
      }
    }
  }
  return out
}

export function isCompletedTurnEnd(event: ContextEvent | null | undefined) {
  return event?.type === 'turn/end' && event.data?.reason?.kind === 'completed'
}

const canonicalAssistantCache = new WeakMap<ContextSession, {
  events: readonly ContextEvent[]; length: number; last: ContextEvent | undefined
  raw: readonly ContextEvent[]; rawLength: number; rawLast: ContextEvent | undefined
  surfaceKey: string; generation: number; byTurn: Map<number, ContextEvent>
}>()
type SavedCardReader=(turn:number)=>ReturnType<typeof createAdaptationActivityCursor>['savedCard']
const canonicalPointReaders=new WeakMap<ContextSession,{read(turn:number):ContextEvent|null;savedCard?:SavedCardReader}>()
/** The live Core owns Native history and its projection definitions. Generic
 * Context views retain their raw reader; this binding supplies only DATA. */
export function bindCanonicalAssistantPointReader(session:ContextSession,read:(turn:number)=>ContextEvent|null,
  savedCard?:SavedCardReader):()=>void {
  const binding={read,savedCard}
  canonicalPointReaders.set(session,binding)
  // A retiring Core/Agent must not remove a newer binding on the same object.
  return ()=>{if(canonicalPointReaders.get(session)===binding)canonicalPointReaders.delete(session)}
}
/** Read the current text of a final reply, whether or not it belongs to Story. */
export function finalAssistantProse(session:ContextSession,event:ContextEvent) {
  const message=projectStoryEvent(session,event).data?.message
  if(event.data?.interrupted===true||!message?.id
    ||message.content?.some(block=>block.type==='tool-call')||!textOf(message.content).trim())return
  return message
}
/** Native request completion only. Management replies remain excluded from story projections.
 * A terminal internal worker, hidden/empty reply or unfinished turn cannot complete a fork. */
export function completedAssistantReceiptForTurn(session: ContextSession, turn: unknown) {
  if(session.header?.origin==='subagent')return null
  const target=Number(turn),visible=new Set(session.surface?.nodes??[])
  if(!Number.isSafeInteger(target))return null
  let current: number|null=null,internal=false,candidate: ContextEvent|null=null,completed=false
  for(const event of eventsOf(session)) {
    if(event.type==='turn/start'){current=Number(event.data?.turn);internal=false;if(current===target){candidate=null;completed=false}}
    if(current!==target)continue
    const source=event.type==='user/message'?event.data?.source:null
    if(source?.kind==='roleplay-tasks'&&source.form==='phase')internal=source.stage!=='story'
    if(event.type==='assistant/message'&&Number(event.data?.turn)===target) {
      // Completion fallbacks must agree with the current visible body. Keep
      // the original receipt identity, but an edit to empty prose cannot land a fork.
      candidate=!internal&&visible.has(event.seq)&&finalAssistantProse(session,event)?event:null
    }
    if(event.type==='turn/end'){completed=isCompletedTurnEnd(event);current=null}
  }
  return completed?candidate:null
}
/** Canonical story replies for one synchronous read. Retained maps do not track edits. */
export function canonicalAssistantByTurn(session: ContextSession): ReadonlyMap<number, ContextEvent> {
  const raw=eventsOf(session),nodes=Array.from(session?.surface?.nodes??[]),surfaceKey=nodes.join(',')
  const generation = messageViewGeneration(session)
  const prior = canonicalAssistantCache.get(session)
  const cached = generation !== null && prior?.generation === generation ? prior : undefined
  if(cached?.raw===raw&&cached.rawLength===raw.length&&cached.rawLast===raw.at(-1)&&cached.surfaceKey===surfaceKey)return cached.byTurn
  const events=taskProjectionEvents(session)
  if(cached?.events===events&&cached.length===events.length&&cached.last===events.at(-1)&&cached.surfaceKey===surfaceKey)return cached.byTurn
  const completed = new Set(events.filter(isCompletedTurnEnd).map(e=>Number(e.data?.turn)))
  const internal = internalTaskSeqs(session)
  const committedStory = taskStorySeqs(session)
  const visible = new Set(nodes.map(Number)),byTurn=new Map<number, ContextEvent>()
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const original = events[index],numericTurn=Number(original?.data?.turn)
    if (original?.type !== 'assistant/message' || byTurn.has(numericTurn)) continue
    const event = projectStoryEvent(session, original)
    if (!visible.has(Number(event.seq)) || event.data?.interrupted === true || internal.has(event.seq)) continue
    if (!completed.has(numericTurn) && !committedStory.has(event.seq)) continue
    if (textOf(event.data?.message?.content).trim()) byTurn.set(numericTurn,event)
  }
  if (generation !== null) canonicalAssistantCache.set(session, {
    events, length: events.length, last: events.at(-1), raw, rawLength: raw.length,
    rawLast: raw.at(-1), surfaceKey, generation, byTurn,
  })
  return byTurn
}
export function canonicalAssistantForTurn(session: ContextSession, turn: unknown) {
  const owned=canonicalPointReaders.get(session)
  if(owned)return owned.read(Number(turn))
  return canonicalAssistantByTurn(session).get(Number(turn))??null
}

export function visibleCompactionCheckpoint(session: ContextSession) {
  for (const event of [...surfaceEvents(session)].reverse()) {
    if (event?.type !== 'user/message' || event.data?.source?.kind !== 'compact-checkpoint') continue
    const raw = textOf(event.data?.content)
    const match = raw.match(/<compacted-summary>\s*([\s\S]*?)\s*<\/compacted-summary>/i)
    if (match?.[1]?.trim()) return { text: match[1].trim(), seq: Number(event.seq) }
  }
  return null
}

/** 最近 ~budgetTokens 的正文窗口（拼接文本）。 */
export function recentWindow(session: ContextSession, budgetTokens: number) {
  const entries = surfaceEntries(session)
  const picked = []
  let used = 0
  for (let i = entries.length - 1; i >= 0; i--) {
    const cost = estimateTokens(entries[i]!.text)
    if (used + cost > budgetTokens && picked.length > 0) break
    picked.push(entries[i]!)
    used += cost
    if (used >= budgetTokens) break
  }
  picked.reverse()
  return picked.map((e) => `[seq ${e.seq}] (${e.kind === 'user' ? '用户' : '正文'})\n${e.text}`).join('\n\n')
}

/**
 * Read only the selected branch's story after a roleplay context-window
 * boundary.  The append-only session log remains the source of truth; this
 * projection is deliberately suffix-only so a sibling branch can never leak
 * into the new model-visible window.
 */
export function recentWindowSince(session: ContextSession, startSeq: unknown, budgetTokens: number) {
  const boundary = Number.isSafeInteger(Number(startSeq)) ? Number(startSeq) : -1
  const entries = surfaceEntries(session).filter((entry) => Number(entry.seq) > boundary)
  const picked = []
  let used = 0
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    const cost = estimateTokens(entries[index]!.text)
    if (picked.length > 0 && used + cost > budgetTokens) break
    picked.push(entries[index]!)
    used += cost
    if (used >= budgetTokens) break
  }
  picked.reverse()
  return picked.map((entry) => `[seq ${entry.seq}] (${entry.kind === 'user' ? '用户' : '正文'})\n${entry.text}`).join('\n\n')
}

function roleplayMessageText(message: ContextMessage | undefined) {
  return Array.isArray(message?.content)
    ? message.content.filter((block) => block?.type === 'text' && typeof block.text === 'string').map((block) => block.text).join('\n')
    : ''
}

function roleplayMessageIsStory(message: ContextMessage | undefined) {
  if (!message || typeof message !== 'object') return false
  // Assistant messages carry provider/model metadata rather than a
  // `source?.kind === "model"` marker in Harness. Treat every assistant
  // message as narrative here; tool calls/results remain separate messages.
  if (message.role === 'assistant') return true
  return message.role === 'user' && message.source?.kind === 'user'
}

function messageIdOf(message: ContextMessage | undefined) {
  const value = message?.id ?? message?.message?.id
  return value === undefined || value === null ? '' : String(value)
}

function internalMaintenanceMessageIds(session: ContextSession) {
  const ids = new Set(), calls = new Set()
  const events = taskProjectionEvents(session), internal = internalTaskSeqs(session)
  let inMaintenance = false
  for (const event of events) {
    if (event?.type === 'turn/start' || event?.type === 'turn/end') inMaintenance = false
    const source = event?.type === 'user/message' ? event.data?.source : null
    if (source?.kind === 'roleplay-tasks' && source.form === 'phase') {
      inMaintenance = source.stage !== 'story'
    }
    // A tool can classify the player's question as management after it was
    // admitted. Keep the live question, but never select it as a story variable owner.
    if ((event.type === 'assistant/message' || event.type === 'user/message') && internal.has(event.seq)) {
      const id = messageIdOf(event.type === 'user/message' ? event.data : event.data?.message)
      if (id) ids.add(id)
      for (const block of event.data?.message?.content ?? []) {
        if (block?.type === 'tool-call' && block.id !== undefined && block.id !== null) calls.add(String(block.id))
      }
    }
    if (inMaintenance && event?.type === 'tool/call') {
      const callId = event.data?.callId ?? event.data?.id
      if (callId !== undefined && callId !== null) calls.add(String(callId))
    }
    // Native appends a result only after its own call.
    if (event.type !== 'tool/result') continue
    const callId = event.data?.message?.source?.callId ?? event.data?.callId
    if (callId === undefined || callId === null || !calls.has(String(callId))) continue
    const id = messageIdOf(event.data?.message)
    if (id) ids.add(id)
  }
  return { ids, calls }
}

/** Prompt variables and display need the full selected story. Only window
 * rollover requests the newest complete tail within a token budget. */
export function retainRoleplayWindowContinuity<M extends ContextMessage>(
  session: ContextSession, messages: readonly M[], budgetTokens?: number,
): M[] {
  const maintenance = internalMaintenanceMessageIds(session)
  const list: readonly M[] = Array.isArray(messages) ? messages : []
  const selected = list.filter((message) => {
    const source = message?.source
    if ((source?.kind === 'roleplay-tasks' || source?.kind === 'roleplay-context')) return false
    const id = messageIdOf(message)
    if (id && maintenance.ids.has(id)) return false
    const callId = source?.callId ?? message?.callId
    if (callId !== undefined && callId !== null && maintenance.calls.has(String(callId))) return false
    // A tool-call assistant message cannot be carried without its paired tool
    // result. This window needs prose continuity, so retain neither half.
    if ((message?.content ?? []).some((block) => block?.type === 'tool-call' || block?.type === 'tool-result')) return false
    return roleplayMessageIsStory(message)
  })
  if (budgetTokens === undefined) return selected
  let used = 0
  for (let index = selected.length - 1; index >= 0; index--) {
    const cost = estimateTokens(roleplayMessageText(selected[index]))
    if (index < selected.length - 1 && used + cost > budgetTokens) return selected.slice(index + 1)
    used += cost
  }
  return selected
}

/** Collapse preceding window notices only across the spent story delimiters
 * between them. A real interaction, open maintenance prompt or author message
 * is a boundary. Native retains tool definitions in the append-only log. */
export function roleplayWindowCutStartIndex(surface: readonly ContextEvent[], storyStartIndex: unknown) {
  let start = Math.max(0, Number(storyStartIndex) || 0)
  while (start > 0) {
    const event = surface[start-1]
    if (event?.type !== 'user/message' || event.data?.source?.kind !== 'roleplay-context') break
    start--
  }
  for (let i = start - 1; i >= 0; i--) {
    const event = surface[i]!
    if (event.type === 'developer/message' && event.data?.message?.source?.kind === 'tool-registry') continue
    if (event.type !== 'user/message') break
    const source = event.data?.source
    if (source?.kind === 'roleplay-context-window') {
      start = i
      continue
    }
    if (source?.kind === 'roleplay-context') continue
    if (source?.kind !== 'roleplay-tasks') break
    if (source.form === 'phase' && (source.stage === 'story'
      || source.stage === 'after-story' && typeof source.storySeq === 'number')) continue
    if ((source.form === 'maintenance-receipt' || source.form === 'read-evidence-receipt')
      && event.data?.content?.length === 0) continue
    break
  }
  return start
}

/** 指定 seq 集合的表面原文（供记忆引擎压缩时取文）。 */
export function surfaceTextForSeqs(session: ContextSession, seqs: Iterable<number>) {
  const want = new Set(seqs)
  const parts = []
  for (const e of surfaceEntries(session)) {
    if (want.has(e.seq)) parts.push(e.text)
  }
  return parts.join('\n\n')
}
