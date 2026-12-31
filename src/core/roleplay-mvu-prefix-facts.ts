/** Historical Native completion facts over the child's actual frozen prefix.
 * No Session, inbox ownership, hot token, flush acknowledgement or new Native
 * receipt is created here. Core verifies child lineage and original owner rows. */
import {createHash} from 'node:crypto'
import {recordSha256, sha256, textOf} from './roleplay-data.js'
import {sessionReplayOwner} from './session-history.js'
import type {MessageEdit, editMessageText} from 'dsh-nexttavern-session-format/projection'
import type {NativeCompletedInputWorkReceiptV1, NativeInputRef, NativePreparationReceiptV1}
  from 'dsh-nexttavern-native-agent-loop'
import {createNativePublishedInputHistory,type TriggeredBatch} from 'dsh-nexttavern-native-agent-loop/published-input'
import type {SessionEvent as NativeSessionEvent} from 'dsh-nexttavern-native-session'
import type {NativePublishedInputAssociationV1} from 'dsh-nexttavern-native-session/types'

export interface MvuInheritedPrefixEvent {seq: number; type: string; data?: unknown}
export interface MvuInheritedCompletedFactRequest {
  ownerSessionId: string
  /** Actual original owner's Native boundary; never substitute the child seed. */
  ownerInheritedEventCount: number
  events: readonly MvuInheritedPrefixEvent[]
  receipt: NativeCompletedInputWorkReceiptV1
  canonical: {seq: number; messageId: string; versionSha256: string; narrativeSha256: string}
}
export interface MvuInheritedMessageEditProtocol {
  assertMessageEdit:(value:unknown)=>asserts value is MessageEdit
  editMessageText:typeof editMessageText
}
export interface MvuInheritedCompletedFactDeps {
  /** Select the actual story canonical for this original turn, excluding owned
   * maintenance/retired/internal messages, then project its frozen prefix edits.
   * This is a selection operation, never projection of a caller-nominated seq. */
  readProjectedCanonical(events: readonly MvuInheritedPrefixEvent[], turn: number):
    {seq: number; messageId: string; versionSha256: string; narrative: string} | undefined
  /** The actual format owner's protocol; never the selector's asserted body. */
  editProtocol?:MvuInheritedMessageEditProtocol
}
const integer = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value)
  && value >= 0 && !Object.is(value, -0)
const hash = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
function refusal(): never {throw new Error('INHERITED_NATIVE_FACT_UNPROVEN')}
function exact(value: unknown, fields: readonly string[]): asserts value is Record<string, unknown> {
  if (!object(value) || Object.keys(value).length !== fields.length || fields.some(field => !Object.hasOwn(value, field))) refusal()
}

/** Native identity differs deliberately from Core's persisted-record encoding:
 * undefined object fields remain present and encode as the literal undefined.
 * This bounded descriptor reader reproduces the actual Native algorithm without
 * invoking getters or allowing cycles, sparse arrays or exotic prototypes. */
function nativeEncoding(input: unknown): string {
  let nodes = 0, bytes = 0
  const ancestors = new Set<object>()
  function visit(value: unknown, depth: number): string {
    if (++nodes > 128_000 || depth > 64) refusal()
    if (value === null || value === undefined || typeof value === 'boolean') return JSON.stringify(value) ?? 'undefined'
    if (typeof value === 'number') {
      if (!Number.isFinite(value)) refusal()
      return JSON.stringify(value)
    }
    if (typeof value === 'string') {
      bytes += Buffer.byteLength(value, 'utf8')
      if (bytes > 16_777_216) refusal()
      return JSON.stringify(value)
    }
    if (!value || typeof value !== 'object' || ancestors.has(value)) refusal()
    const array = Array.isArray(value), prototype = Object.getPrototypeOf(value)
    if ((array ? prototype !== Array.prototype : ![Object.prototype, null].includes(prototype))
      || Object.getOwnPropertySymbols(value).length) refusal()
    const descriptors = Object.getOwnPropertyDescriptors(value), names = Object.keys(descriptors)
    if (array && (value.length > 100_000 || names.length !== value.length + 1)) refusal()
    ancestors.add(value)
    const children: string[] = []
    for (const name of array ? Array.from({length: value.length}, (_, index) => String(index)) : names.sort()) {
      const descriptor = descriptors[name]
      if (!descriptor || !('value' in descriptor) || !descriptor.enumerable
        || ['__proto__', 'constructor', 'prototype'].includes(name)) refusal()
      bytes += Buffer.byteLength(name, 'utf8')
      if (bytes > 16_777_216) refusal()
      const child = visit(descriptor.value, depth + 1)
      children.push(array ? child : `${JSON.stringify(name)}:${child}`)
    }
    ancestors.delete(value)
    return array ? `[${children.join(',')}]` : `{${children.join(',')}}`
  }
  return visit(input, 0)
}
const nativeHash = (value: unknown) => createHash('sha256').update(nativeEncoding(value)).digest('hex')
const same = (left: unknown, right: unknown) => nativeHash(left) === nativeHash(right)
function data(event: MvuInheritedPrefixEvent): Record<string, unknown> {
  if (!object(event.data)) refusal()
  return event.data
}
function preparation(value: unknown): NativePreparationReceiptV1 {
  exact(value, ['schemaVersion', 'namespace', 'preparationKeySha256', 'credentialSha256'])
  if (value.schemaVersion !== 1 || typeof value.namespace !== 'string' || !/^[\x21-\x7e]{1,64}$/.test(value.namespace)
    || !hash(value.preparationKeySha256) || !hash(value.credentialSha256)) refusal()
  return value as unknown as NativePreparationReceiptV1
}
function refs(value: unknown, sessionId: string): readonly NativeInputRef[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 64) refusal()
  const ids = new Set<string>()
  for (const ref of value) {
    exact(ref, ['sessionId', 'insertSeq', 'messageId', 'messageSha256'])
    if (ref.sessionId !== sessionId || !integer(ref.insertSeq) || typeof ref.messageId !== 'string' || !ref.messageId.length
      || /[\u0000-\u001f\u007f-\u009f]/.test(ref.messageId) || !hash(ref.messageSha256) || ids.has(ref.messageId)) refusal()
    ids.add(ref.messageId)
  }
  return value as NativeInputRef[]
}
interface Marker {
  mode: 'claim' | 'resume'
  preparation: NativePreparationReceiptV1
  refs: readonly NativeInputRef[]
  workSha256: string
  proposal?: {target: 'next-turn' | 'next-step'; revision: number; stateSha256: string}
  previousStartSeq?: number
}
function marker(value: unknown, owner: string): Marker {
  if (!object(value)) refusal()
  exact(value, ['schemaVersion', 'encoding', 'preparation', 'refs', 'workSha256', 'mode',
    value.mode === 'claim' ? 'proposal' : 'previousStartSeq'])
  const prep = preparation(value.preparation), linkedRefs = refs(value.refs, owner)
  if (value.schemaVersion !== 1 || value.encoding !== 'native-input-link-v1'
    || !hash(value.workSha256) || value.workSha256 !== nativeHash({schemaVersion: 1,
      encoding: 'native-input-work-v1', sessionId: owner, preparation: prep, refs: linkedRefs})) refusal()
  if (value.mode === 'claim') {
    exact(value.proposal, ['target', 'revision', 'stateSha256'])
    if (!['next-turn', 'next-step'].includes(String(value.proposal.target))
      || !integer(value.proposal.revision) || !hash(value.proposal.stateSha256)) refusal()
  } else if (value.mode !== 'resume' || !integer(value.previousStartSeq)) refusal()
  if (Buffer.byteLength(JSON.stringify(value), 'utf8') > 32_768) refusal()
  return value as unknown as Marker
}
interface Entry {
  ref: NativeInputRef
  message: Record<string, unknown>
  claimSeq?: number
  claimTurn?: number
  cancelled?: boolean
  conflict?: boolean
  userSeq?: number
  userTurn?: number
  published?: NativePublishedInputAssociationV1
}
interface Turn {
  turn: number
  startSeq: number
  marker?: Marker
  proposalMatches: boolean
  firstStepStartSeq?: number
  openStep?: number
  lastStep: number
  end?: MvuInheritedPrefixEvent
  claims?: readonly Entry[]
}

/** Idle compaction publishes its checkpoint outside a player turn. The writer
 * cites its start and summary, then closes the replacement synchronously. */
function idleCompactionCheckpoint(events: readonly MvuInheritedPrefixEvent[], event: NativeSessionEvent<'user/message'>) {
  const source: unknown = event.data.source, op = event.surfaceOp
  if (!object(source) || source.kind !== 'compact-checkpoint' || !object(op) || op.op !== 'replace') return false
  const [startSeq, summarySeq] = event.sourceEventSeqs ?? []
  if (startSeq === undefined || summarySeq !== event.seq - 1 || startSeq >= summarySeq) return false
  const start = events[startSeq], summary = events[summarySeq], end = events[event.seq + 1]
  if (start?.type !== 'compaction/start' || summary?.type !== 'compaction/summary' || end?.type !== 'compaction/end') return false
  const id = source.compactionId, opened = data(start), archived = data(summary), closed = data(end)
  const range = archived.shadowedRange
  return typeof id === 'string' && !!id && opened.turn === null && opened.compactionId === id
    && archived.compactionId === id && object(range) && range.start === op.startSeq && range.end === op.endSeq
    && closed.compactionId === id && closed.turn === null && closed.error === undefined
}

// A replay is valid only for this exact inherited event array and its original
// owner boundary. Standalone inputs remain mutable and are folded on every read.
const replays = new WeakMap<object, {
  ownerSessionId: string
  ownerInheritedEventCount: number
  starts: ReadonlyMap<number, Turn>
}>()

function replayClaims(input: Pick<MvuInheritedCompletedFactRequest,
  'ownerSessionId' | 'ownerInheritedEventCount' | 'events'>): ReadonlyMap<number, Turn> | undefined {
  const {ownerSessionId, ownerInheritedEventCount, events} = input
  const owner = sessionReplayOwner(events)
  const prior = owner && replays.get(owner)
  if (prior?.ownerSessionId === ownerSessionId && prior.ownerInheritedEventCount === ownerInheritedEventCount)
    return prior.starts
  if (events.some((event, index) => !object(event) || event.seq !== index || typeof event.type !== 'string')) return
  const queues: Record<'next-turn' | 'next-step', Entry[]> = {'next-turn': [], 'next-step': []}
  const entriesByMessageId = new Map<string, Entry[]>(), turns = new Map<number, Turn>(), starts = new Map<number, Turn>()
  const publications=createNativePublishedInputHistory(input.ownerSessionId,input.ownerInheritedEventCount,nativeHash)
  let open: Turn | undefined, lastStart: number | undefined, revision = -1
  const initialClaims: Entry[] = []
  // Reuse the prefix replay's queue and claim facts. A retry marker alone
  // cannot make an earlier, already dispatched turn into a refused one.
  function verifyPublishedRetry(startSeq:number,users:TriggeredBatch['users']) {
    const prior=starts.get(startSeq)
    if(lastStart!==startSeq||open||!prior?.end||!prior.proposalMatches||prior.firstStepStartSeq!==undefined
      ||revision>=prior.end.seq||queues['next-turn'].length||queues['next-step'].length
      ||publications.hasPending()||publications.hasIncomplete())refusal()
    const refs=prior.marker!.refs
    if (publications.retryUsers(startSeq, refs) !== users
      || refs.some(ref => !entriesByMessageId.get(ref.messageId)?.some(entry => entry.ref.insertSeq === ref.insertSeq
        && entry.ref.messageSha256 === ref.messageSha256 && entry.claimTurn === prior.turn))) refusal()
  }
  // Replay both actual queues across the complete prefix, while freezing the
  // entries for each original claim at its own closing boundary.
  // Later claims/cancellations cannot mutate this old completed comparison.
  for (const event of input.events) {
    if (event.type === 'turn/start') {
      const row = data(event)
      if (open || !integer(row.turn) || turns.has(row.turn)) return
      // Inherited starts retain the ancestor's original refs and owner. They
      // participate in ordinary queue/turn replay, not this owner's marker
      // authorization. Its selected work must still begin after the boundary.
      const linked = event.seq >= input.ownerInheritedEventCount && Object.hasOwn(row, 'nativeInputLink')
        ? marker(row.nativeInputLink, input.ownerSessionId) : undefined
      const target = linked?.mode === 'claim' ? linked.proposal!.target : 'next-turn'
      const offered = [...queues['next-step'], ...(target === 'next-turn' ? queues['next-turn'].slice(0, 1) : [])]
      const state = {'next-turn': queues['next-turn'].map(entry => entry.message),
        'next-step': queues['next-step'].map(entry => entry.message)}
      open = {turn: row.turn, startSeq: event.seq, marker: linked,
        proposalMatches: linked?.mode === 'claim' && linked.proposal!.revision === revision
          && linked.proposal!.stateSha256 === nativeHash(state) && same(linked.refs, offered.map(entry => entry.ref)),
        lastStep: 0}
      lastStart = event.seq
      turns.set(open.turn, open)
      starts.set(open.startSeq, open)
    } else if (event.type === 'step/start' || event.type === 'step/end') {
      const row = data(event)
      if (!open || row.turn !== open.turn || !integer(row.step) || row.step === 0) return
      if (event.type === 'step/start') {
        if (open.openStep !== undefined || row.step !== open.lastStep + 1) return
        open.openStep = row.step
        if (row.step === 1) open.firstStepStartSeq = event.seq
      } else {
        if (open.openStep !== row.step) return
        open.lastStep = row.step
        open.openStep = undefined
      }
    } else if (event.type === 'turn/end') {
      const row = data(event)
      if (!open || row.turn !== open.turn || open.openStep !== undefined) return
      if (open.firstStepStartSeq === undefined || open.lastStep < 1) {
        // Core may append preparation context before a refused first step.
        // Its later no-step abort cannot revoke this older completed fact.
        const reason = row.reason
        const noStepAdmissionAbort = open.firstStepStartSeq === undefined && open.lastStep === 0
          && object(reason) && reason.kind === 'aborted'
          && object(reason.reason) && reason.reason.kind === 'hook'
          && reason.reason.reason === 'native-input-admission-before-message'
        if (!noStepAdmissionAbort) return
      }
      open.end = event
      if (open.marker?.mode === 'claim') open.claims = initialClaims.map(entry => ({...entry}))
      initialClaims.length = 0
      open = undefined
    } else if (event.type === 'agent/inbox/spliced') {
      const row = data(event), target = row.target
      if ((target !== 'next-turn' && target !== 'next-step') || !integer(row.start)
        || !Array.isArray(row.inserted) || (row.outcome !== undefined && row.outcome !== 'canceled')) return
      const queue = queues[target], removedCount = row.removedCount ?? 0
      if (!integer(removedCount) || row.start > queue.length || row.start + removedCount > queue.length) return
      for (const entry of queue.slice(row.start, row.start + removedCount)) {
        if (row.outcome === 'canceled') entry.cancelled = true
        else {
          if (!open || entry.claimSeq !== undefined) return
          entry.claimSeq = event.seq; entry.claimTurn = open.turn
          // Splices arrive in sequence order and remove entries in queue order.
          if (open.marker?.mode === 'claim' && open.firstStepStartSeq === undefined) initialClaims.push(entry)
          if(entry.published)entry.userTurn=open.turn
        }
      }
      const inserted: Entry[] = [],fingerprints:string[]=[]
      for (const message of row.inserted) {
        if (!object(message) || typeof message.id !== 'string' || !message.id.length || message.role !== 'user') return
        const fingerprint=nativeHash(message)
        fingerprints.push(fingerprint)
        const ref = {sessionId: input.ownerSessionId, insertSeq: event.seq,
          messageId: message.id, messageSha256: fingerprint}
        const entry = {ref, message}
        // Pending IDs are unique across both queues below. Keep past insertions
        // too, since a later trigger can reuse a previously claimed ID.
        const sameId = entriesByMessageId.get(message.id)
        if (sameId) sameId.push(entry)
        else entriesByMessageId.set(message.id, [entry])
        inserted.push(entry)
      }
      // Native's publication owner consumes the same message fingerprints.
      // It alone proves the source batch and its actual inbox trigger.
      publications.append(event as NativeSessionEvent,fingerprints,verifyPublishedRetry)
      for(const entry of inserted){
        const published=publications.association(entry.ref)
        if(published){entry.published=published;entry.userSeq=published.userSeq}
      }
      queue.splice(row.start, removedCount, ...inserted)
      const pendingIds = [...queues['next-turn'], ...queues['next-step']].map(entry => entry.ref.messageId)
      if (new Set(pendingIds).size !== pendingIds.length) return
      revision = event.seq
    } else if (event.type === 'user/message') {
      const row = data(event)
      // Native/Core can append internal user context between closed steps.
      // Original admitted refs remain bound below to their actual claim/hash,
      // unique user seq and first-step/completed-end interval; a step being
      // open at every context append is not part of that Native contract.
      if (typeof row.id !== 'string') return
      const candidates = entriesByMessageId.get(row.id)
      // The publication owner hashes a pre-trigger user on demand. Ordinary
      // context has no inbox identity and can leave its body untouched.
      const fingerprint = candidates ? nativeHash(row) : undefined
      publications.append(event as NativeSessionEvent, fingerprint === undefined ? undefined : [fingerprint])
      if (!open && !publications.hasUser(event.seq)
        && !idleCompactionCheckpoint(input.events, event as NativeSessionEvent<'user/message'>)) return
      if (!candidates) continue
      const matches = candidates.filter(entry => entry.ref.messageSha256 === fingerprint)
      for (const entry of candidates) if (entry.ref.messageSha256 !== fingerprint) entry.conflict = true
      if (matches.length > 1) for (const entry of matches) entry.conflict = true
      if (matches.length === 1) {
        const entry = matches[0]!
        // Supplemental admissions are permitted, but a pending/canceled or
        // already admitted inbox entry cannot appear as a new Native user.
        if (entry.userSeq !== undefined || entry.cancelled || entry.claimSeq === undefined) return
        entry.userSeq = event.seq; entry.userTurn = open?.turn
      }
    } else if (event.type === 'assistant/message') {
      const row = data(event)
      if (!open || open.openStep === undefined || row.turn !== open.turn || row.step !== open.openStep) return
    }
  }
  if (owner) replays.set(owner, {ownerSessionId, ownerInheritedEventCount, starts})
  return starts
}

export function verifyInheritedCompletedFact(input: MvuInheritedCompletedFactRequest,
  deps?: MvuInheritedCompletedFactDeps): boolean {
  try {
    // Native owns the event data. Replay the actual queues and receipt links;
    // later headers do not impose a new aggregate budget on an old completion.
    exact(input, ['ownerSessionId', 'ownerInheritedEventCount', 'events', 'receipt', 'canonical'])
    if (typeof input.ownerSessionId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(input.ownerSessionId)
      || !integer(input.ownerInheritedEventCount) || !Array.isArray(input.events) || input.events.length > 100_000
      || input.ownerInheritedEventCount > input.events.length) return false
    const receipt = input.receipt
    exact(receipt, ['schemaVersion', 'checkpoint', 'turnEndSeq', 'turnEndSha256', 'admittedUsers', 'flushed'])
    const checkpoint = receipt.checkpoint
    exact(checkpoint, ['schemaVersion', 'sessionId', 'workSha256', 'preparation', 'refs', 'actualTurn',
      'startSeq', 'firstStepStartSeq', 'claimSpliceSeqs'])
    const selectedRefs = refs(checkpoint.refs, input.ownerSessionId)
    preparation(checkpoint.preparation)
    if (receipt.schemaVersion !== 1 || receipt.flushed !== true || checkpoint.schemaVersion !== 1
      || checkpoint.sessionId !== input.ownerSessionId || !integer(checkpoint.actualTurn) || !integer(checkpoint.startSeq)
      || checkpoint.startSeq < input.ownerInheritedEventCount || !integer(checkpoint.firstStepStartSeq)
      || !integer(receipt.turnEndSeq) || receipt.turnEndSeq >= input.events.length || !hash(receipt.turnEndSha256)
      || !Array.isArray(checkpoint.claimSpliceSeqs) || !checkpoint.claimSpliceSeqs.length
      || checkpoint.claimSpliceSeqs.some(seq => !integer(seq)) || !Array.isArray(receipt.admittedUsers)
      || receipt.admittedUsers.length !== selectedRefs.length) return false
    exact(input.canonical, ['seq', 'messageId', 'versionSha256', 'narrativeSha256'])
    if (!integer(input.canonical.seq) || typeof input.canonical.messageId !== 'string'
      || !hash(input.canonical.versionSha256) || !hash(input.canonical.narrativeSha256)) return false
    const starts = replayClaims(input)
    const selected = starts?.get(checkpoint.startSeq), end = input.events[receipt.turnEndSeq]
    const original = selected?.claims
    if (!original || !selected || selected.turn !== checkpoint.actualTurn || selected.end !== end || !end
      || end.type !== 'turn/end' || !same(data(end).reason, {kind: 'completed'}) || nativeHash(end) !== receipt.turnEndSha256
      || selected.firstStepStartSeq !== checkpoint.firstStepStartSeq || !selected.marker) return false
    const origin = selected
    if (origin.marker?.mode !== 'claim' || !origin.proposalMatches || origin.startSeq < input.ownerInheritedEventCount
      || origin.firstStepStartSeq === undefined || !same(selected.marker.preparation, checkpoint.preparation)
      || !same(selected.marker.refs, selectedRefs) || selected.marker.workSha256 !== checkpoint.workSha256) return false
    if (!same(original.map(entry => entry.ref), selectedRefs) || original.some(entry => entry.conflict || entry.cancelled
      || entry.ref.insertSeq < input.ownerInheritedEventCount || entry.claimSeq! < input.ownerInheritedEventCount)
      || !same([...new Set(original.map(entry => entry.claimSeq!))], checkpoint.claimSpliceSeqs)) return false
    for (const [index, entry] of original.entries()) {
      const admitted = receipt.admittedUsers[index]
      exact(admitted, ['ref', 'userSeq',...entry.published?['published']:[]])
      if (!same(admitted.ref, entry.ref) || admitted.userSeq !== entry.userSeq || entry.userTurn !== selected.turn
        || entry.userSeq === undefined || entry.userSeq <= checkpoint.firstStepStartSeq && !entry.published
        || entry.userSeq >= receipt.turnEndSeq
        || entry.published&&!same(admitted.published,entry.published)) return false
    }
    if (!original.some(entry => object(entry.message.source) && entry.message.source.kind === 'user')) return false
    const canonical = input.canonical, assistant = input.events[canonical.seq]
    if (!assistant || assistant.type !== 'assistant/message' || canonical.seq <= checkpoint.firstStepStartSeq
      || canonical.seq >= receipt.turnEndSeq || data(assistant).turn !== selected.turn || data(assistant).interrupted === true) return false
    const message = data(assistant).message
    if (!object(message) || message.role !== 'assistant' || message.id !== canonical.messageId || !Array.isArray(message.content)) return false
    const edits = input.events.filter(event => event.type === 'roleplay/message-edit'
      && object(event.data) && (event.data.targetSeq === canonical.seq || event.data.messageId === canonical.messageId))
    if (!deps) {
      // Without Core's actual task/story selector only the strict raw-last body
      // is provable; edited or maintenance-interleaved selection needs that owner.
      const bodies = input.events.slice(checkpoint.startSeq, receipt.turnEndSeq).filter(event => event.type === 'assistant/message'
        && data(event).turn === selected.turn && data(event).interrupted !== true && object(data(event).message)
        && textOf((data(event).message as Record<string, unknown>).content).trim())
      if (bodies.at(-1)?.seq !== canonical.seq || edits.length) return false
    }
    // Bind the selector's claimed version back to actual original message bytes
    // and the maintained edit protocol over this frozen prefix. A selector hash
    // alone cannot authorize an invented body, non-text block change or edit.
    let actualMessage = message as unknown as Parameters<typeof editMessageText>[0]
    const protocol:MvuInheritedMessageEditProtocol | undefined=deps?.editProtocol
    for (const event of edits) {
      if(!protocol)return false
      const edit = data(event)
      const assertEdit:(value:unknown)=>asserts value is MessageEdit=protocol.assertMessageEdit
      assertEdit(edit)
      if (edit.targetSeq !== canonical.seq || edit.messageId !== canonical.messageId || edit.role !== 'assistant'
        || event.seq <= canonical.seq || Object.getOwnPropertyDescriptor(event, 'ignorable')?.value === true) return false
      actualMessage = protocol.editMessageText(actualMessage, edit)
    }
    const actualVersionSha256 = recordSha256(actualMessage), actualNarrative = textOf(actualMessage.content)
    let projected: {seq: number; messageId: string; versionSha256: string; narrative: string} | undefined
    if (deps) projected = deps.readProjectedCanonical(input.events, selected.turn)
    else {
      projected = {seq: assistant.seq, messageId: canonical.messageId, versionSha256: actualVersionSha256, narrative: actualNarrative}
    }
    if (!projected) return false
    nativeEncoding(projected)
    exact(projected, ['seq', 'messageId', 'versionSha256', 'narrative'])
    return projected.seq === canonical.seq && projected.messageId === canonical.messageId
      && projected.versionSha256 === actualVersionSha256 && projected.versionSha256 === canonical.versionSha256
      && projected.narrative === actualNarrative && typeof projected.narrative === 'string'
      && !!projected.narrative.trim() && sha256(projected.narrative) === canonical.narrativeSha256
  } catch {return false}
}
