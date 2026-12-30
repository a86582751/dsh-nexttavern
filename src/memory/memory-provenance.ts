import {sessionEvents} from '../core/session-history.js'
/** Scheduling/read-only setting work can accompany prose; synchronous edits are management turns. */
export function isSettingManagementCall(data: {
    name?: unknown;
    arguments?: unknown;
} | undefined) {
    if (data?.name !== 'rp_setting')
        return false;
    try {
        const args: unknown = typeof data.arguments === 'string' ? JSON.parse(data.arguments) : data.arguments;
        return !!args && typeof args === 'object' && 'action' in args
            && ['patch', 'append', 'create'].includes(String(args.action));
    }
    catch {
        return false;
    }
}
/** These calls reclassify even earlier messages in the same turn. */
export function isTaskManagementCall(data: {name?: string; arguments?: unknown} | undefined) {
    return /^(?:rp_card_export_(?:begin|chunk|finalize)|rp_novel_export|rp_diagnose|rp_preset|rp_card_draft_check)$/.test(data?.name ?? '')
        || isSettingManagementCall(data);
}
export interface BranchScope { isFork: boolean; seedLength: number | null }
const record = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value)
const eventsOf = (session: unknown): readonly Record<string, unknown>[] => {
  if (!record(session)) return []
  const events = sessionEvents<Record<string, unknown>>(session)
  return events.filter(record)
}
export function lastSeqOf(session: unknown): number {
  if (record(session) && Number.isSafeInteger(session.seq)) return Number(session.seq) - 1
  const events = eventsOf(session)
  return events.length > 0 ? Number(events.at(-1)?.seq ?? events.length - 1) : -1
}
export function estimateTokens(text: unknown): number { return Math.ceil(String(text ?? '').length / 2.5) }
export function textOf(content: unknown): string {
  if (!Array.isArray(content)) return ''
  return content.filter(record).filter(block => block.type === 'text' && typeof block.text === 'string').map(block => block.text as string).join('\n')
}
/** Only the current compactor's single literal summary is reusable as a
 * prefix. Other checkpoint layouts keep their ordinary full note input. */
export function checkpointSummaryBlock(content?: readonly {type?:unknown;text?:unknown}[]) {
  const block=content?.length===3?content[1]:undefined
  return block?.type==='text'&&typeof block.text==='string'?block.text:''
}
export function branchScope(session: unknown): BranchScope {
  const header = record(session) && record(session.header) ? session.header : null
  const parent = typeof header?.parentSession === 'string' ? header.parentSession.trim() : ''
  if (!parent) return { isFork: false, seedLength: null }
  const raw = record(session) ? session.inheritedEventCount : undefined
  return { isFork: true, seedLength: Number.isSafeInteger(raw) && Number(raw) >= 0 ? Number(raw) : null }
}
export function durableSeq(value: unknown): number | null { return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null }
export function provenanceSeqOf(item: unknown): number | null {
  if (!record(item)) return null
  const range = record(item.range) ? item.range : null
  for (const candidate of [item.atSeq, item.evidenceSeq, item.updatedAtSeq, item.checkpointSeq, item.summaryAtSeq, item.summarySeq, item.sourceSeq, item.seq, range?.end]) {
    const seq = durableSeq(candidate); if (seq !== null) return seq
  }
  return null
}
export function belongsToBranch(item: unknown, session: unknown, scope = branchScope(session)): boolean {
  if (!scope.isFork || !record(item)) return !scope.isFork
  const branchId = record(session) ? String(session.id ?? '') : ''
  const owners = [item.sessionId, item.branchId, item.ownerSessionId].map(value => String(value ?? '').trim()).filter(Boolean)
  if (branchId && owners.length > 0 && owners.every(owner => owner === branchId)) return true
  const seq = provenanceSeqOf(item)
  return scope.seedLength !== null && seq !== null && seq < scope.seedLength
}
export function scopedLedgerItems(items: unknown, session: unknown, scope = branchScope(session)): Record<string, unknown>[] {
  return (Array.isArray(items) ? items : []).filter(item => belongsToBranch(item, session, scope)).filter(record)
}
interface SummaryResult { text: string; seq: number | null; source: 'surface' | 'none' | 'ledger' | 'child-ledger' | 'seed-ledger' | 'inherited-ledger' | 'unproven' }
const summarySeqOf = (value: unknown): number | null => {
  if (!record(value)) return null
  for (const key of ['summaryAtSeq', 'summarySeq', 'surfaceCheckpointSeq', 'lastCompactedSeq']) {
    const seq = durableSeq(value[key]); if (seq !== null) return seq
  }
  return null
}
const inheritedSummaryIsSafe = (value: unknown, session: unknown, scope: BranchScope, seq: number | null): boolean => {
  if (!scope.isFork || scope.seedLength === null || !record(value) || !record(session)) return false
  const header = record(session.header) ? session.header : null
  const parent = typeof header?.parentSession === 'string' ? header.parentSession.trim() : ''
  const inheritedFrom = String(value.inheritedFrom ?? '').trim(), inheritedAt = value.inheritedAtSeedLength
  return Boolean(parent && inheritedFrom === parent && Number.isSafeInteger(inheritedAt) && inheritedAt === scope.seedLength && (seq === null || seq < scope.seedLength))
}
export function safeSummaryForBranch(value: unknown, session: unknown, checkpoint: unknown = null, scope = branchScope(session)): SummaryResult {
  const point = record(checkpoint) ? checkpoint : null, visibleText = String(point?.text ?? '').trim()
  if (visibleText) return { text: visibleText, seq: durableSeq(point?.seq), source: 'surface' }
  const summary = record(value) ? String(value.summary ?? '').trim() : ''
  if (!summary) return { text: '', seq: null, source: 'none' }
  const seq = summarySeqOf(value)
  if (!scope.isFork) return { text: summary, seq, source: 'ledger' }
  const branchId = record(session) ? String(session.id ?? '') : ''
  const owners = record(value) ? [value.summarySessionId, value.summaryBranchId].map(item => String(item ?? '').trim()).filter(Boolean) : []
  if (branchId && owners.length > 0 && owners.every(owner => owner === branchId)) return { text: summary, seq, source: 'child-ledger' }
  if (scope.seedLength !== null && seq !== null && seq < scope.seedLength) return { text: summary, seq, source: 'seed-ledger' }
  if (inheritedSummaryIsSafe(value, session, scope, seq)) return { text: summary, seq, source: 'inherited-ledger' }
  return { text: '', seq: null, source: 'unproven' }
}
export interface MemoryRecordProjection extends Record<string, unknown> {
  summary: string
  archives: Record<string, unknown>[]
  archiveDigests: Record<string, unknown>[]
  deltas: Record<string, unknown>[]
  pendingConfirmations: Record<string, unknown>[]
  lockedFacts: Record<string, unknown>[]
  styleNotes: Record<string, unknown>[]
  userPrefs: Record<string, unknown>[]
}
export function filterMemoryRecordForBranch(value: unknown, session: unknown, checkpoint: unknown = null): MemoryRecordProjection | null {
  const source = record(value) ? structuredClone(value) : {}
  if (!record(value) && !(record(checkpoint) && checkpoint.text)) return null
  const scope = branchScope(session), summary = safeSummaryForBranch(source, session, checkpoint, scope)
  const result: MemoryRecordProjection = { ...source, summary: summary.text,
    archives: scopedLedgerItems(source.archives, session, scope),
    archiveDigests: scopedLedgerItems(source.archiveDigests, session, scope),
    deltas: scopedLedgerItems(source.deltas, session, scope),
    pendingConfirmations: scopedLedgerItems(source.pendingConfirmations, session, scope),
    lockedFacts: scopedLedgerItems(source.lockedFacts, session, scope),
    styleNotes: scopedLedgerItems(source.styleNotes, session, scope),
    userPrefs: scopedLedgerItems(source.userPrefs, session, scope),
  }
  if (summary.seq !== null) result.surfaceCheckpointSeq = summary.seq
  else if (scope.isFork) result.surfaceCheckpointSeq = null
  if (scope.isFork) result.lastCompactedSeq = summary.seq ?? -1
  return result
}
/** Match the native result wrapper to its call; retain direct-text replay compatibility. */
export function adaptationToolResult(value: unknown): {text:string;failed:boolean}|null {
  if(!record(value)||!record(value.source)||typeof value.source.callId!=='string'||!Array.isArray(value.content))return null
  if(value.role==='tool'&&(value.source?.kind!=='tool'||value.toolCallId!==value.source.callId))return null
  const wrapped=value.content.filter(b=>record(b)&&b.type==='tool-result')
  if(wrapped.length&&(wrapped.length!==1||wrapped[0].toolCallId!==value.source.callId))return null
  const result=wrapped[0]??value
  if(!Array.isArray(result.content))return null
  return {text:(result.content as unknown[]).flatMap(b=>record(b)&&b.type==='text'&&typeof b.text==='string'?[b.text]:[]).join('\n'),failed:value.isError===true||result.isError===true}
}
/** Only a successful, explicit adaptation start opens research mode. Never infer it from novel/user text. */
export interface AdaptationActivityEvent {
  type:string
  data?:{turn?:unknown;name?:unknown;id?:unknown;callId?:unknown;message?:unknown;subCallId?:unknown;content?:unknown;isError?:unknown}
}
/** Read only a matched tool result. A PTC dispatch carries its own result. */
export function adaptationProof(event:AdaptationActivityEvent):Record<string,unknown>|undefined {
  const data=event.data
  const proof=adaptationToolResult(event.type==='tool/ptc-dispatch'
    ?{source:{callId:data?.subCallId},content:data?.content,isError:data?.isError}:data?.message)
  if(!proof||proof.failed)return
  try{
    const value:unknown=JSON.parse(proof.text)
    if(record(value))return value
  }catch{return}
}

export function isAuthoredActivation(result:Record<string,unknown>){
  return result.ok===true&&result.originalSourceKind==='authored-document'&&result.status==='active'
}

export function isSavedAuthoredCard(result:Record<string,unknown>):result is Record<string,unknown>&{name:string;resourceId:string} {
  return result.ok===true&&result.originalSourceKind==='authored-document'
    &&result.status==='saved'&&result.activated===false&&typeof result.resourceId==='string'&&typeof result.name==='string'
}

export function createAdaptationActivityCursor(onHandoff?:(mode:'authoring'|'roleplay'|'authored-document')=>void) {
  const turns=new Set<number>(),pending=new Map<string,{name:string;turn:number}>()
  let active=false,turn=-1
  let savedCard:{turn:number;resourceId:string;name:string}|undefined
  let presentedDecision:number|undefined
  const unchanged=new Set<number>()
  let changed=unchanged
  function mark(value:number,present=true) {
    if(present!==turns.has(value)){
      if(changed===unchanged)changed=new Set()
      changed.add(value)
    }
    if(present)turns.add(value);else turns.delete(value)
  }
  function advance(e:AdaptationActivityEvent):ReadonlySet<number> {
    changed=unchanged
    if(e.type==='turn/start'){
      savedCard=undefined
      presentedDecision=undefined
      turn=Number(e.data?.turn)
      if(active)mark(turn)
    }
    // Native separates a root call from its result. PTC logs both in one
    // settled sub-dispatch and the enclosing run_code owns a different result.
    const nested=e.type==='tool/ptc-dispatch'
    let call:{name:string;turn:number}|undefined
    if(e.type==='tool/call'||nested) {
      const name=String(e.data?.name),current=Number(e.data?.turn??turn)
      if(/^rp_source_/.test(name))mark(current)
      if(['rp_source_begin','rp_source_library','rp_commit_card','rp_card_import_begin','rp_source_close',
        'ask_user_decision_pr'].includes(name)) {
        call={name,turn:current}
        const id=e.data?.callId??e.data?.id
        if(!nested&&typeof id==='string')pending.set(id,call)
      }
    }
    if(e.type==='tool/result') {
      const message=e.data?.message as {source?:{callId?:string}}|undefined
      const id=message?.source?.callId
      if(id){call=pending.get(id);pending.delete(id)}
    }else if(!nested)return changed
    if(call){
      const result=adaptationProof(e)
      if(!result)return changed
      // A presented decision ends the request but does not end research or
      // reclassify accompanying story prose as administrative text.
      if(call.name==='ask_user_decision_pr'){
        if(result.ok===true&&result.presented===true)presentedDecision=call.turn
        return changed
      }
      // Opening or leaving research needs a successful result on either transport.
      if(call.name==='rp_source_begin'||call.name==='rp_source_library') {
        if(result?.sourceId&&(call.name==='rp_source_begin'||result.attached===true)){active=true;mark(call.turn)}
      }else if(result.ok===true&&(call.name!=='rp_source_close'||result.mode==='roleplay'||result.mode==='authoring')) {
        active=false
        // A portable draft ends research and the questionnaire without
        // activating a new card. Its confirmation stays out of the story.
        if(call.name==='rp_commit_card'&&isSavedAuthoredCard(result)){
          savedCard={turn:call.turn,resourceId:result.resourceId,name:result.name}
          mark(call.turn)
          onHandoff?.('authored-document')
          return changed
        }
        mark(call.turn,false)
        if(call.name==='rp_commit_card'&&isAuthoredActivation(result)) {
          savedCard=undefined
          onHandoff?.('authored-document')
        }else onHandoff?.(call.name==='rp_source_close'&&result.mode==='authoring'?'authoring':'roleplay')
      }
    }
    return changed
  }
  return {turns,get savedCard(){return savedCard},get presentedDecision(){return presentedDecision},
    get active(){return active},advance}
}
type ManagementEvent=AdaptationActivityEvent&{
  data?:{name?:string;arguments?:unknown;source?:{kind?:string;stage?:string;jobKind?:string}}
}

/** Questionnaires span turns, but collaboration tools belong only to the
 * active authoring turn. A failed handoff never closes either one. */
export function createManagementActivityCursor(){
  let questionnaire=false,authoringThisTurn=false
  let excluded:'turn'|'input'|undefined
  const research=createAdaptationActivityCursor(mode=>{
    authoringThisTurn=questionnaire=mode==='authoring'
    // A successful Native card receipt concludes the whole management turn.
    // Its assistant may have included confirmation text before the tool result.
    if(mode==='authored-document')excluded='turn'
  })
  return {
    turns:research.turns,
    get savedCard(){return research.savedCard},
    get presentedDecision(){return research.presentedDecision},
    get active(){return research.active},
    get authoringThisTurn(){return authoringThisTurn},
    get excluded(){return excluded},
    advance(event:ManagementEvent){
      excluded=undefined
      const dirty=research.advance(event),data=event.data
      if(event.type==='turn/start'||event.type==='turn/end')authoringThisTurn=false
      if(event.type==='tool/call'||event.type==='tool/ptc-dispatch'){
        if(data?.name==='rp_card_draft_check')authoringThisTurn=questionnaire=true
        // An import command can still hand off to a selected opening.
        if(data?.name==='rp_card_import_begin')excluded='input'
        else if(isTaskManagementCall(data)||questionnaire&&data?.name==='ask_user_question')excluded='turn'
      }else if(event.type==='user/message'&&data?.source?.kind==='roleplay-tasks'){
        if(data.source.stage==='after-story')authoringThisTurn=questionnaire=false
        if(data.source.jobKind==='card-export'||data.source.jobKind==='novel-export')excluded='turn'
      }
      return dirty
    },
  }
}

function adaptationActivity(events:readonly AdaptationActivityEvent[]) {
  const cursor=createAdaptationActivityCursor()
  for(const event of events)cursor.advance(event)
  return {turns:cursor.turns,active:cursor.active}
}
export const adaptationTurns=(events:Parameters<typeof adaptationActivity>[0])=>adaptationActivity(events).turns
export const adaptationIsActive=(events:Parameters<typeof adaptationActivity>[0])=>adaptationActivity(events).active

/** A questionnaire need not end a native turn. Only a verified activation and
 * its selected program opening phase can end management isolation mid-turn. */
export interface ImportedStoryEvent {seq:number;type:string;data?:{turn?:unknown;message?:unknown;source?:unknown};sourceEventSeqs?:unknown}
/** Shared interpreter: callers own the exact visible/receipt-ancestry cut. */
export function createImportedStorySelectionCursor(visible:(seq:number)=>boolean,selected:(seq:number)=>boolean) {
  const prose=new Set<number>(),boundaries:{turn:number;finalizeSeq:number;storyPhaseSeq:number;importId:string;normalizedSha256:string}[]=[];
  const calls=new Map<string,{name:string;turn:number}>();
  let turn=-1,begin:{id:string;hash:string}|null=null,final:{id:string;hash:string;seq:number}|null=null,story=false;
  function advance(event:ImportedStoryEvent) {
    if(event.type==='turn/start'){turn=Number(event.data?.turn);begin=null;final=null;story=false;calls.clear()}
    const message=record(event.data?.message)?event.data.message:null,source=record(event.data?.source)?event.data.source:null;
    if(event.type==='assistant/message'&&selected(event.seq)&&Array.isArray(message?.content))for(const block of message.content){
      if(!record(block)||block.type!=='tool-call'||typeof block.id!=='string'||typeof block.name!=='string')continue;
      if(/^(?:rp_card_|rp_source_|rp_preset$|rp_diagnose$)/.test(block.name))story=false;
      if(block.name==='rp_card_import_begin'){begin=null;final=null}
      if(['rp_card_import_begin','rp_card_import_finalize'].includes(block.name))calls.set(block.id,{name:block.name,turn});
    }
    if(event.type==='tool/result'&&selected(event.seq)&&record(message?.source)){
      const call=typeof message.source.callId==='string'?calls.get(message.source.callId):undefined;
      if(call&&call.turn===turn){
        calls.delete(String(message.source.callId));
        const decoded=adaptationToolResult(message);let proof:unknown;
        try{proof=decoded&&!decoded.failed?JSON.parse(decoded.text):null}catch{proof=null}
        if(record(proof)&&proof.ok===true&&typeof proof.importId==='string'&&/^[a-f0-9]{64}$/.test(String(proof.normalizedSha256))){
          if(call.name==='rp_card_import_begin')begin={id:proof.importId,hash:String(proof.normalizedSha256)};
          else if(begin?.id===proof.importId&&begin.hash===proof.normalizedSha256&&proof.coverage===1
            &&typeof proof.activatedAt==='number'&&Number.isFinite(proof.activatedAt)&&proof.activatedAt>0) {
            final={...begin,seq:event.seq};
          }
        }
      }
    }
    if(event.type==='user/message'&&visible(event.seq)&&source?.kind==='roleplay-tasks'&&source.form==='phase'){
      story=source.stage==='story'&&!!final&&source.openingImportId===final.id&&event.seq>final.seq;
      if(story&&final)boundaries.push({turn,finalizeSeq:final.seq,storyPhaseSeq:event.seq,importId:final.id,normalizedSha256:final.hash});
    }
    if(story&&visible(event.seq)&&event.type==='assistant/message'&&Number(event.data?.turn)===turn
      &&Array.isArray(message?.content)&&!message.content.some(b=>record(b)&&b.type==='tool-call')
      &&textOf(message.content).trim())prose.add(event.seq);
    if(event.type==='turn/end'){story=false;begin=null;final=null;calls.clear()}
  }
  return {prose,boundaries,advance};
}
export function importedStoryProjection(events:readonly ImportedStoryEvent[],nodes:readonly number[]) {
  const bySeq=new Map(events.map(event=>[event.seq,event])),selection=createImportedStorySelectionIndex(seq=>bySeq.get(seq))
  for(const seq of nodes)selection.setVisible(seq,true)
  const cursor=createImportedStorySelectionCursor(selection.visible,selection.selected)
  for(const event of events)cursor.advance(event)
  return {prose:cursor.prose,boundaries:cursor.boundaries};
}
/** Receipt ancestry is an accepted Native DAG (all cited seqs precede the
 * receipt). Removing one root retains ancestors still selected by another. */
export function createImportedStorySelectionIndex(eventAt:(seq:number)=>ImportedStoryEvent|undefined) {
  const visible=new Set<number>(),selected=new Set<number>(),references=new Map<number,number>()
  function changeVisible(removed:readonly number[],added:readonly number[]):ReadonlySet<number> {
    const changed=new Set<number>(),inserted:number[]=[],deleted:number[]=[]
    function visibleChanged(seq:number) {
      const event=eventAt(seq),source=record(event?.data?.source)?event.data.source:null
      if(event?.type==='assistant/message'||event?.type==='user/message'
        &&source?.kind==='roleplay-tasks'&&source.form==='phase')changed.add(seq)
    }
    for(const seq of added)if(!visible.has(seq)){visible.add(seq);inserted.push(seq);visibleChanged(seq)}
    for(const seq of removed)if(visible.has(seq)){visible.delete(seq);deleted.push(seq);visibleChanged(seq)}
    function update(roots:readonly number[]) {
      const queue=[...roots]
      for(let index=0;index<queue.length;index++) {
        const target=queue[index]!
        const next=visible.has(target)||(references.get(target)??0)>0
        if(next===selected.has(target))continue
        if(next)selected.add(target);else selected.delete(target)
        changed.add(target)
        const event=eventAt(target),source=record(event?.data?.source)?event.data.source:null
        if(event?.type!=='user/message'||source?.kind!=='roleplay-tasks'
          ||source.form!=='management-receipt'||!Array.isArray(event.sourceEventSeqs))continue
        for(const child of event.sourceEventSeqs)if(typeof child==='number'&&eventAt(child)) {
          const count=(references.get(child)??0)+(next?1:-1)
          if(count)references.set(child,count);else references.delete(child)
          queue.push(child)
        }
      }
    }
    // A replacement receipt may retain its old root as ancestry. Establish
    // new roots before retiring old ones so unchanged ancestry is not replayed.
    update(inserted);update(deleted)
    return changed
  }
  return {
    visible:(seq:number)=>visible.has(seq),selected:(seq:number)=>selected.has(seq),changeVisible,
    setVisible:(seq:number,present:boolean)=>present?changeVisible([],[seq]):changeVisible([seq],[]),
  }
}
