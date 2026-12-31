/**
 * Driver-owned durable agent inbox projection and command facade.
 *
 * @module @deepseek-ai/dsh-agent-loop/inbox
 */

import type { MessageId } from 'dsh-nexttavern-native-llm'
import type { ProjectionDefinition } from '@deepseek-ai/dsh-session-projection'
import {SessionLogOffset} from 'dsh-nexttavern-native-session'
import type { Session, SessionEvent, UserMessage } from 'dsh-nexttavern-native-session'
import type {
  AgentEventDispatch,
  Inbox as InboxContract,
  InboxState,
  InboxTarget,
  InboxWireState,
} from '@deepseek-ai/dsh-agent'
import { z } from 'zod'
import {deepFreeze} from '@deepseek-ai/dsh-util-values'
import {createNativeInboxHistoryOwner, nativeInputLink, nativeInputSha256} from './input-admission.js'
import {nativeCompletedInputReceipt} from './input-completion.js'
import {readNativeAuthorPublicationV1} from 'dsh-nexttavern-native-session/types'
import type {NativePublishedTriggerV1} from 'dsh-nexttavern-native-session/types'
import type {NativePublishedInboxSpliceV1,TriggeredBatch} from './published-input.js'
import type {NativeDurableInputWorkLookup, NativeDurableInputWorkReceiptV1, NativeDurableInputWorkSelector,
  NativeInputClaim, NativeInputOwnership, NativeInputProposal, NativeInputRef,
  NativeInputSupplementV1,NativeCompletedInputWorkReceiptV1} from './input-admission.js'

/** Process-local exact proof minted before the next native turn boundary. */
export interface NativeInputResumeProof {
  readonly proposal: NativeInputProposal
  readonly refs: readonly NativeInputRef[]
  readonly messages: readonly UserMessage[]
  readonly observedSeq: number
  readonly durable?: NativeDurableInputWorkReceiptV1
}

/** Wire validation for pending agent input reconstructed from durable inbox splices. */
export const inboxProjectionSchema = z.object({
  'next-turn': z.array(z.custom<UserMessage>()).readonly(),
  'next-step': z.array(z.custom<UserMessage>()).readonly(),
}).readonly()
const publishedInboxViews=new WeakMap<InboxState,InboxWireState>()
function inboxWireView(state:InboxState):InboxWireState {
  const retained=publishedInboxViews.get(state)
  if(retained)return retained
  const turn=state['next-turn'].filter(message=>!readNativeAuthorPublicationV1(message.source))
  const step=state['next-step'].filter(message=>!readNativeAuthorPublicationV1(message.source))
  const value=(turn.length===state['next-turn'].length&&step.length===state['next-step'].length
    ?state:{'next-turn':turn,'next-step':step}) as unknown as InboxWireState
  publishedInboxViews.set(state,value);return value
}

/** Claims for an unopened step: the current batch, and the batch an interrupted turn left behind. */
const messages=z.array(z.custom<UserMessage>()).readonly()
const inboxClaimSchema = z.object({
  pending: messages,
  interrupted: messages,
}).readonly()

/** `queues` is the wire view; one object lets the view reuse its reference across claim-only changes. */
const inboxStateSchema = z.object({
  queues: inboxProjectionSchema,
  claim: inboxClaimSchema,
}).readonly()

/** Pending queues and the claims for an unopened step. */
export type InboxProjectionState = z.infer<typeof inboxStateSchema>

type InboxSplice = SessionEvent<'agent/inbox/spliced'>['data']

/** Apply a normalized splice and check message identities across both queues. */
function spliceQueue(inbox: InboxState, splice: InboxSplice, removedCount: number) {
  const { target, start, inserted } = splice
  const queue = inbox[target].slice()
  const removed = queue.splice(start, removedCount, ...inserted)
  const queues = { ...inbox, [target]: queue }
  const ids = new Set<MessageId>()
  for (const pending of [queues['next-turn'], queues['next-step']]) {
    for (const { id } of pending) {
      if (ids.has(id)) throw new Error(`message "${id}" is already pending`)
      ids.add(id)
    }
  }
  return { queues, removed }
}

function foldInboxSplice(state: InboxProjectionState, event: SessionEvent<'agent/inbox/spliced'>): InboxProjectionState {
  const { data: splice, seq } = event
  try {
    const { start, target, inserted, outcome } = splice
    const removedCount = splice.removedCount ?? 0
    const length = state.queues[target].length
    if (!Number.isSafeInteger(start) || start < 0 || start > length
      || !Number.isSafeInteger(removedCount) || removedCount < 0 || start + removedCount > length) {
      throw new Error('invalid inbox splice')
    }
    const { queues, removed } = spliceQueue(state.queues, splice, removedCount)
    if (removed.length === 0) return { ...state, queues }
    const { claim } = state
    // A removal without an outcome records a claim.
    if (outcome !== 'canceled') {
      return { queues, claim: { ...claim, pending: [...claim.pending, ...removed] } }
    }

    const discarded = new Set(removed.map(message => message.id))
    for (const { id } of inserted) discarded.delete(id)
    const keep = (message: UserMessage) => !discarded.has(message.id)
    return { queues, claim: { pending: claim.pending.filter(keep), interrupted: claim.interrupted.filter(keep) } }
  } catch (error: unknown) {
    throw new Error(`invalid persisted inbox splice at session seq ${seq}`, { cause: error })
  }
}

/** Reconstruct the queues and claim settlement from the same validated splices. */
export const inboxProjectionDefinition = {
  key: 'inbox',
  stateSchema: inboxStateSchema,
  init: (): InboxProjectionState => ({
    queues: { 'next-turn': [], 'next-step': [] },
    claim: { pending: [], interrupted: [] },
  }),
  apply(state: InboxProjectionState, event): InboxProjectionState {
    switch (event.type) {
      case 'agent/inbox/spliced':
        return foldInboxSplice(state, event)
      case 'step/start':
        if (state.claim.pending.length === 0) return state
        return { ...state, claim: { ...state.claim, pending: [] } }
      case 'turn/end': {
        const { pending, interrupted } = state.claim
        if (pending.length === 0 && interrupted.length === 0) return state
        return { ...state, claim: { pending: [], interrupted: event.data.reason.kind === 'interrupted' ? pending : [] } }
      }
      case 'session/end-seed': {
        // A fork inherits its parent's queue, never a claim the parent's turn left unopened.
        const { pending, interrupted } = state.claim
        if (event.data.inherited !== true || (pending.length === 0 && interrupted.length === 0)) return state
        return { ...state, claim: { pending: [], interrupted: [] } }
      }
      default:
        // Other Session events leave the inbox unchanged.
        return state
    }
  },
  wire: {
    viewSchema: inboxProjectionSchema as unknown as z.ZodType<InboxWireState>,
    view: ({ queues }) => inboxWireView(queues),
  },
  stateVersion: 3,
} satisfies ProjectionDefinition<'inbox', InboxProjectionState>

/**
 * Driver-owned durable Inbox implementation used by ReactLoopAgent and focused
 * provider tests.
 * @param projections - registry with the standard Inbox projection registered by AgentLoop.
 * @param session - session whose durable events store pending input.
 * @param dispatch - agent-scoped notifications for Inbox lifecycle events.
 */
export class ReactLoopInbox implements InboxContract {
  private claimDiscarded=false
  private readonly proposals = new WeakSet<NativeInputProposal>()
  private readonly resumeProofs = new WeakSet<NativeInputResumeProof>()
  private readonly claims = new WeakSet<NativeInputClaim>()
  private historyOwner?: ReturnType<typeof createNativeInboxHistoryOwner>
  private historyOffset = 0
  constructor(
    private readonly readState: () => InboxProjectionState,
    private readonly session: Session,
    private readonly dispatch: AgentEventDispatch,
    observeAppends?: (observe: (event: SessionEvent) => void) => void,
  ) {
    observeAppends?.(event => {
      // A preceding synchronous observer may already have read this exact tail.
      if (!this.historyOwner || Number(event.seq) !== this.historyOffset) return
      try {
        this.historyOwner.append(event)
        this.historyOffset++
      } catch {
        // A partially interpreted malformed event cannot become cached proof.
        this.historyOwner = undefined
        this.historyOffset = 0
      }
    })
  }

  /** Prompts awaiting individual turns. */
  get nextTurn(): readonly UserMessage[] {
    return this.current()['next-turn']
  }

  /** Input awaiting the next step boundary. */
  get nextStep(): readonly UserMessage[] {
    return this.current()['next-step']
  }

  /**
   * Return the batch claimed for an unopened step to the next-turn head when
   * the turn ends before `step/start`, unless {@link clear} discarded it.
   * Call before `turn/end` settles the claim.
   * @throws when the Session refuses the return; the claim stays settled by `turn/end`.
   */
  returnClaims(): void {
    if (!this.claimDiscarded) this.returnClaim('pending')
  }

  /** Return the claim an interrupted turn left for an unopened step; a no-op after a completed turn. */
  restoreInterrupted(): void {
    this.returnClaim('interrupted')
  }

  /** Prepend one claim list in order, skipping any occurrence already queued. */
  private returnClaim(source: keyof InboxProjectionState['claim']): void {
    const state = this.readState()
    const claims = state.claim[source]
    if (claims.length === 0) return
    const queued = new Set([...state.queues['next-turn'], ...state.queues['next-step']].map(message => message.id))
    this.splice('next-turn', 0, 0, claims.filter(message => !queued.has(message.id)))
  }

  /** Whether either pending-message list contains work. */
  get hasPending(): boolean {
    const state = this.current()
    return state['next-turn'].length > 0 || state['next-step'].length > 0
  }

  /** Durably cancel all pending input, clearing next-step before next-turn. */
  clear(): void {
    this.claimDiscarded=true
    this.splice('next-step', 0, this.nextStep.length, [])
    this.splice('next-turn', 0, this.nextTurn.length, [])
  }

  /**
   * Remove and return the complete batch proposed for one step.
   * @param target - whether this boundary also consumes one queued turn.
   * @param turn - turn that will own the claimed batch.
   * @returns next-step input followed by the queued turn, when requested.
   */
  claim(target: InboxTarget, turn: number): UserMessage[] {
    this.claimDiscarded=false
    const claimed = this.mutate('next-step', 0, this.nextStep.length, [], false)
    if (target === 'next-turn') claimed.push(...this.mutate('next-turn', 0, 1, [], false))
    for (const message of claimed) this.dispatch.emit('agent/inbox/claimed', { message, turn })
    return claimed
  }

  /** Mint an exact proposal without consuming or assembling any input. */
  propose(target: InboxTarget): NativeInputProposal {
    const state = this.current(), history = this.history()
    const entries = [...history.pending['next-step'], ...(target === 'next-turn' ? history.pending['next-turn'].slice(0, 1) : [])]
    const messages = [...state['next-step'], ...(target === 'next-turn' ? state['next-turn'].slice(0, 1) : [])]
    if (nativeInputSha256(entries.map(entry => entry.message)) !== nativeInputSha256(messages)
      || entries.some(entry => history.ownership(entry.ref).status !== 'pending')) throw Error('native input ownership is unknown')
    const proposal = deepFreeze({target, revision: history.revision, stateSha256: nativeInputSha256(state),
      messages: structuredClone(messages), refs: entries.map(entry => structuredClone(entry.ref))})
    this.proposals.add(proposal)
    return proposal
  }

  matches(proposal: NativeInputProposal): boolean {
    return this.proposals.has(proposal) && proposal.revision === this.history().revision
      && proposal.stateSha256 === nativeInputSha256(this.current())
  }

  /** Exact consumption is checked between the two durable splices as well. */
  claimExact(proposal: NativeInputProposal, turn: number):
    | {kind: 'claimed'; claim: NativeInputClaim}
    | {kind: 'blocked'; claim: NativeInputClaim} {
    const removed: UserMessage[] = [], spliceSeqs: number[] = []
    const receipt = (): NativeInputClaim => {
      const claim = deepFreeze({proposal, turn, revision: spliceSeqs.at(-1) ?? proposal.revision,
        refs: proposal.refs.slice(0, removed.length), messages: structuredClone(removed), spliceSeqs: [...spliceSeqs], resumed: false})
      this.claims.add(claim)
      return claim
    }
    if (!this.matches(proposal)) return {kind: 'blocked', claim: receipt()}
    let expected = structuredClone(this.current()) as {'next-turn': UserMessage[]; 'next-step': UserMessage[]}
    const take = (target: InboxTarget, count: number) => {
      expected = {...expected, [target]: expected[target].slice(count)}
      removed.push(...this.mutate(target, 0, count, [], false, seq => spliceSeqs.push(seq)))
      return nativeInputSha256(this.current()) === nativeInputSha256(expected)
        && this.history().revision === (spliceSeqs.at(-1) ?? proposal.revision)
    }
    if (!take('next-step', proposal.messages.length - (proposal.target === 'next-turn' && expected['next-turn'].length ? 1 : 0))) {
      return {kind: 'blocked', claim: receipt()}
    }
    if (proposal.target === 'next-turn' && expected['next-turn'].length && !take('next-turn', 1)) {
      return {kind: 'blocked', claim: receipt()}
    }
    const claim = receipt()
    for (const message of claim.messages) this.dispatch.emit('agent/inbox/claimed', {message, turn})
    return {kind: 'claimed', claim}
  }

  matchesClaim(claim: NativeInputClaim): boolean {
    return this.claims.has(claim) && this.history().ownsClaim(claim)
  }

  lookupOwnership(ref: NativeInputRef): NativeInputOwnership {return this.history().ownership(ref)}
  publishedHistory(){return this.history().published}
  retryPublishedUsers(startSeq:number){return this.history().retryPublishedUsers(startSeq)}
  /** The trigger's insertion sequence identifies one immutable, ordered
   * batch. A queued follow-up also invalidates it at a next-step boundary. */
  onlyPendingRetry():TriggeredBatch|undefined {
    const history=this.history(),steps=history.pending['next-step']
    if(history.pending['next-turn'].length||!steps.length)return
    const trigger=history.published.pendingRetry([steps[0]!.ref])
    if(trigger&&steps.length===trigger.refs.length&&steps.every(({ref},i)=>
      ref.insertSeq===trigger.insertSeq&&ref.messageId===trigger.refs[i]!.messageId&&history.ownership(ref).status==='pending'))
      return trigger
  }
  isPublished(message:UserMessage,digest:string):boolean{return this.history().published.isPublished(message,digest)}
  insertPublished(messages:readonly UserMessage[],publishedInput:NativePublishedTriggerV1):void {
    this.mutate('next-step',Infinity,0,[...messages],false,undefined,undefined,publishedInput)
  }
  hasPromptRequest(requestId:string):boolean {return this.history().hasPromptRequest(requestId)}
  pendingOwnership(): {refs: readonly NativeInputRef[]; unknown: boolean} {
    const history = this.history(), refs: NativeInputRef[] = []
    let unknown = false
    for (const entry of [...history.pending['next-step'], ...history.pending['next-turn']]) {
      if (history.ownership(entry.ref).status !== 'pending') unknown = true
      refs.push(Object.freeze({...entry.ref}))
    }
    return {refs: Object.freeze(refs), unknown}
  }
  lookupDurableWork(selector: NativeDurableInputWorkSelector): NativeDurableInputWorkLookup {
    return deepFreeze(structuredClone(this.history().durableWork(selector)))
  }
  matchesLatestProviderFailure(checkpoint:NativeDurableInputWorkReceiptV1):boolean {
    const lookup=this.history().durableWork(checkpoint,checkpoint.startSeq)
    return lookup.status==='admitted'&&lookup.closedReason.kind==='error'
      &&nativeInputSha256(lookup.receipt)===nativeInputSha256(checkpoint)
  }
  linkReceipt(startSeq: number): NativeDurableInputWorkReceiptV1 | undefined {
    const receipt = this.history().linkReceipt(startSeq)
    return receipt && deepFreeze(structuredClone(receipt))
  }
  /** Read the same actual Session owner before/after the publisher await.
   * Pending inserts may extend it; a later turn, conflict or malformed tail
   * cannot keep an earlier closing proof current. No flush is performed here. */
  completedInputReceipt(checkpoint:NativeDurableInputWorkReceiptV1,claim:NativeInputClaim,
    supplement:NativeInputSupplementV1|undefined,end:SessionEvent):NativeCompletedInputWorkReceiptV1|undefined {
    if(!this.claims.has(claim)||supplement?.claims.some(owned=>!this.claims.has(owned.claim)))return undefined
    return nativeCompletedInputReceipt(this.history(),checkpoint,claim,supplement,end)
  }
  canResumeLinked(receipt: NativeDurableInputWorkReceiptV1): boolean {
    return this.history().resumeLinked(receipt) !== undefined
  }

  /** Native history supplies the original body; a caller supplies only identities. */
  prepareResume(proposal: NativeInputProposal, refs: readonly NativeInputRef[],
    durable?: NativeDurableInputWorkReceiptV1): NativeInputResumeProof | undefined {
    if (!this.matches(proposal)) return undefined
    if (durable && nativeInputSha256(durable.refs) !== nativeInputSha256(refs)) return undefined
    const work = durable ? this.history().resumeLinked(durable) : this.history().resume(refs)
    if (!work) return undefined
    const proof = deepFreeze({proposal, refs: structuredClone(refs), messages: work.messages,
      observedSeq: Number(this.session.seq) - 1, ...(durable ? {durable: structuredClone(durable)} : {})})
    this.resumeProofs.add(proof)
    return proof
  }

  resumeClaim(proof: NativeInputResumeProof, turn: number): NativeInputClaim | undefined {
    if (!this.resumeProofs.has(proof) || !this.matches(proof.proposal)) return undefined
    const later = this.session.snapshotEvents(SessionLogOffset(proof.observedSeq + 1))
    const boundary = later[0]
    if (later.length !== 1 || !boundary || boundary.type !== 'turn/start' || boundary.data.turn !== turn) return undefined
    if (proof.durable) {
      const marker = nativeInputLink(boundary.data.nativeInputLink, this.session.id)
      if (marker?.mode !== 'resume' || marker.previousStartSeq !== proof.durable.startSeq
        || marker.workSha256 !== proof.durable.workSha256
        || nativeInputSha256(marker.preparation) !== nativeInputSha256(proof.durable.preparation)
        || nativeInputSha256(marker.refs) !== nativeInputSha256(proof.refs)) return undefined
    }
    this.resumeProofs.delete(proof)
    const claim = deepFreeze({proposal: proof.proposal, turn, revision: proof.proposal.revision, refs: proof.refs, messages: proof.messages,
      spliceSeqs: [], resumed: true, ...(proof.durable ? {linkStartSeq: boundary.seq} : {})})
    this.claims.add(claim)
    return claim
  }

  canResume(refs: readonly NativeInputRef[]): boolean {return this.history().resume(refs) !== undefined}

  private history() {
    // Session exposes the actual inherited seed length. Parent input never
    // acquires child ownership merely by folding it under the current id.
    if (!this.historyOwner) {
      const boundary = this.session.inheritedEventCount
      const inheritedBoundary = Number.isSafeInteger(boundary) && boundary >= 0 ? boundary
        : this.session.header.parentSession !== undefined ? Number.NaN : 0
      const events = this.session.snapshotEvents()
      this.historyOwner = createNativeInboxHistoryOwner(this.session.id, events, inheritedBoundary)
      this.historyOffset = events.length
    } else if (this.historyOffset < Number(this.session.seq)) {
      // The actual Session cannot edit accepted events or shrink its private log.
      // Catch up before serving an observer that runs ahead of our append feed.
      const tail = this.session.snapshotEvents(SessionLogOffset(this.historyOffset))
      try {
        for (const event of tail) {
          this.historyOwner.append(event)
          this.historyOffset++
        }
      } catch (error) {
        this.historyOwner = undefined
        this.historyOffset = 0
        throw error
      }
    }
    return this.historyOwner.history
  }

  /**
   * Append one message to a pending list.
   * @param target - pending list to extend.
   * @param message - message to append.
   */
  append(target: InboxTarget, message: UserMessage): void {
    this.splice(target, this.current()[target].length, 0, [message])
  }

  /** Internal owner control: observe the actual insertion before live inbox
   * notifications. Does not wake a driver or change cancellation state. */
  insertTrackedNextStep(message: UserMessage, observe: (ref: NativeInputRef) => void): void {
    this.mutate('next-step', Infinity, 0, [message], false, undefined, (seq, inserted) => {
      const actual = inserted[0]
      if (!actual || inserted.length !== 1) throw Error('native continuation insertion is unknown')
      observe(Object.freeze({sessionId: this.session.id, insertSeq: seq,
        messageId: actual.id, messageSha256: nativeInputSha256(actual)}))
    })
  }

  /**
   * Prepend one message to a pending list.
   * @param target - pending list to extend.
   * @param message - message to prepend.
   */
  prepend(target: InboxTarget, message: UserMessage): void {
    this.splice(target, 0, 0, [message])
  }

  /**
   * Replace one pending message in place.
   * @param messageId - identity of the pending message to replace.
   * @param newMessage - replacement message.
   * @returns whether the message was still pending.
   */
  replace(messageId: MessageId, newMessage: UserMessage): boolean {
    const location = this.locate(messageId)
    if (location === undefined) return false
    this.splice(location.target, location.index, 1, [newMessage])
    return true
  }

  /**
   * Remove one pending message.
   * @param messageId - identity of the pending message to remove.
   * @returns whether the message was still pending.
   */
  remove(messageId: MessageId): boolean {
    const location = this.locate(messageId)
    if (location === undefined) return false
    this.splice(location.target, location.index, 1, [])
    return true
  }

  /**
   * Apply standard splice semantics and durably record the normalized result.
   * @param target - pending list to mutate.
   * @param start - splice position.
   * @param deleteCount - maximum number of messages to remove.
   * @param inserted - messages to insert at the resolved position.
   * @returns messages removed by the splice.
   */
  splice(
    target: InboxTarget,
    start: number,
    deleteCount: number,
    inserted: UserMessage[],
  ): UserMessage[] {
    return this.mutate(target, start, deleteCount, inserted, true)
  }

  /** Locate one pending identity across both owned lists. */
  private locate(messageId: MessageId): { target: InboxTarget; index: number } | undefined {
    const state = this.current()
    for (const target of ['next-turn', 'next-step'] as const) {
      const index = state[target].findIndex(message => message.id === messageId)
      if (index >= 0) return { target, index }
    }
    return undefined
  }

  /** Read the current durable projection state. */
  private current(): InboxState {
    return this.readState().queues
  }

  /** Commit one normalized mutation and publish its live events. */
  private mutate(
    target: InboxTarget,
    start: number,
    deleteCount: number,
    inserted: UserMessage[],
    discardRemoved: boolean,
    recordSeq?: (seq: number) => void,
    recordInserted?: (seq: number, messages: readonly UserMessage[]) => void,
    publishedInput?:NativePublishedTriggerV1,
  ): UserMessage[] {
    const state = this.current()
    const inbox = state[target]
    const truncatedStart = Math.trunc(start)
    const offset = Number.isNaN(truncatedStart) ? 0 : truncatedStart
    const actualStart = offset < 0
      ? Math.max(inbox.length + offset, 0)
      : Math.min(offset, inbox.length)
    const truncatedDeleteCount = Math.trunc(deleteCount)
    const actualDeleteCount = Math.min(
      Math.max(Number.isNaN(truncatedDeleteCount) ? 0 : truncatedDeleteCount, 0),
      inbox.length - actualStart,
    )
    if (actualDeleteCount === 0 && inserted.length === 0) return []
    const candidate = inbox.toSpliced(actualStart, actualDeleteCount, ...inserted)
    const ids = new Set<string>()
    for (const message of target === 'next-turn'
      ? [...candidate, ...state['next-step']]
      : [...state['next-turn'], ...candidate]) {
      if (ids.has(message.id)) throw new Error(`message "${message.id}" is already pending`)
      ids.add(message.id)
    }
    const outcome = discardRemoved && actualDeleteCount > 0 ? 'canceled' as const : undefined
    const splice: InboxSplice|NativePublishedInboxSpliceV1 = {
      target,
      start: actualStart,
      ...(actualDeleteCount === 0 ? {} : { removedCount: actualDeleteCount }),
      inserted,
      ...(outcome === undefined ? {} : { outcome }),
      ...publishedInput?{publishedInput}:{},
    }
    const removed = inbox.slice(actualStart, actualStart + actualDeleteCount)
    const event = this.session.append('agent/inbox/spliced', splice)
    recordSeq?.(event.seq)
    recordInserted?.(event.seq, event.data.inserted)
    if (discardRemoved) {
      for (const message of removed) this.dispatch.emit('agent/inbox/discarded', { message })
    }
    for (const message of event.data.inserted) {
      this.dispatch.emit('agent/inbox/inserted', { message })
    }
    return removed
  }
}
