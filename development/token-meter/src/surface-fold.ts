/**
 * Positional pricing shared by measurement and the pressure/breakdown folds.
 * Measurement retains attachment details for route pricing; both projections
 * keep only retained prices, edit identities, and system classification.
 *
 * The fold is a plan/commit pair: {@link planSurfaceTokens} runs every
 * fallible step read-only and {@link commitSurfaceTokens} mutates in place,
 * so a throw leaves the caller's state untouched and the same malformed
 * event fails identically on every retry.
 * Nodes also carry durable attachment occurrences and their structural prices,
 * so `measure()` can price the request representation sent to the model.
 *
 * @module @deepseek-ai/dsh-token-meter/surface-fold
 */

import { deriveEventMessage, isSurfaceEvent, SessionSeq } from 'dsh-nexttavern-native-session'
import type { SessionEvent, SurfaceEvent } from 'dsh-nexttavern-native-session'
import type { ContentBlock, ImageBlock, Message } from 'dsh-nexttavern-native-llm'
import { z } from 'zod'
import { assertMessageEdit, isMessageEdit } from 'dsh-nexttavern-session-format/projection'
import { estimateContent, estimateMessage, estimateStructuralBlock } from 'dsh-nexttavern-native-llm/output-cap'

type FileAttachmentRef = Extract<ContentBlock, { type: 'file' }>['attachment']

// Edits replace top-level text only. Keep its price and identity, never a copy
// of the story; reasoning, nested tool output and attachments keep their price.
const editPriceSchema = z.object({
  role: z.enum(['user', 'assistant']),
  messageId: z.string().min(1),
  textTokens: z.number().int().nonnegative(),
}).strict()
type EditPrice = z.infer<typeof editPriceSchema>

export const retainedPriceSchema = z.object({
  seq: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).transform(SessionSeq),
  heuristicTokens: z.number().int().nonnegative(),
  system: z.boolean(),
  edit: editPriceSchema.optional(),
}).strict()
export type RetainedPrice = z.infer<typeof retainedPriceSchema>

function editablePrice(message: Message): EditPrice | undefined {
  if (message.role !== 'user' && message.role !== 'assistant') return undefined
  return {
    role: message.role,
    messageId: message.id,
    textTokens: estimateContent(message.content.filter(block => block.type === 'text')),
  }
}

/** One priced surface node with the image occurrences route pricing replaces. */
export interface MeterSurfaceNode {
  /** Durable sequence number of the surface event. */
  readonly seq: SessionSeq
  /** Fixed-heuristic price of the node's exact message. */
  readonly heuristicTokens: number
  /** Structural JSON price replaced when the routed request projects images. */
  readonly imageStructuralTokens: number
  /** Structural JSON price replaced when request assembly projects files to text. */
  readonly fileStructuralTokens: number
  /** Durable image blocks in message order, `offloaded` marks included; empty for image-free nodes. */
  readonly images: readonly ImageBlock[]
  /** Durable file occurrences in message order; empty for file-free nodes. */
  readonly files: readonly FileAttachmentRef[]
  readonly edit?: EditPrice
}

/** One validated surface transition that has not mutated the priced surface yet. */
export interface SurfaceTokenPlan<Node = MeterSurfaceNode> {
  /** Heuristic price of the event's own message; 0 when it derives none. */
  readonly tokens: number
  /** Signed change in the surface total: `tokens` minus anything shadowed. */
  readonly deltaTokens: number
  /** The priced node the commit inserts for this event. */
  readonly node: Node
  /** Commit position: `append`, or the inclusive replaced index range. */
  readonly target: 'append' | { readonly startIdx: number; readonly endIdx: number }
}

/** Collect projected attachment occurrences and their structural prices. */
function collectProjectedAttachments(
  blocks: readonly ContentBlock[],
  images: ImageBlock[],
  files: FileAttachmentRef[],
): { readonly imageTokens: number; readonly fileTokens: number } {
  let imageTokens = 0
  let fileTokens = 0
  for (const block of blocks) {
    if (block.type === 'image') {
      images.push(block)
      imageTokens += estimateStructuralBlock(block)
    } else if (block.type === 'file') {
      files.push(block.attachment)
      fileTokens += estimateStructuralBlock(block)
    }
  }
  return { imageTokens, fileTokens }
}

/** Build one priced node from a surface event's derived message. */
function analyzeNode(seq: SessionSeq, message: Message | null): MeterSurfaceNode {
  if (message === null) {
    return {
      seq,
      heuristicTokens: 0,
      imageStructuralTokens: 0,
      fileStructuralTokens: 0,
      images: [],
      files: [],
    }
  }
  const heuristicTokens = estimateMessage(message)
  const images: ImageBlock[] = []
  const files: FileAttachmentRef[] = []
  const structural = collectProjectedAttachments(message.content, images, files)
  return {
    seq,
    heuristicTokens,
    imageStructuralTokens: structural.imageTokens,
    fileStructuralTokens: structural.fileTokens,
    images,
    files,
    edit: editablePrice(message),
  }
}

/** Price an edit at its exact log position; never consult the Session's final projection. */
export function planMessageEdit<Node extends Pick<MeterSurfaceNode, 'seq' | 'heuristicTokens' | 'edit'>>(
  nodes: readonly Node[],
  event: SessionEvent<'roleplay/message-edit'>,
): SurfaceTokenPlan<Node> {
  assertMessageEdit(event.data)
  const edit = event.data
  const index = nodes.findIndex(node => node.seq === edit.targetSeq)
  const previous = nodes[index]
  if (event.ignorable || edit.targetSeq >= event.seq || previous?.edit?.role !== edit.role ||
    previous.edit.messageId !== edit.messageId) {
    throw Error(`token surface: edit at seq ${event.seq} has no matching current message`)
  }
  const textTokens = estimateContent([{type: 'text', text: edit.text}])
  const deltaTokens = textTokens - previous.edit.textTokens
  const node = {
    ...previous,
    heuristicTokens: previous.heuristicTokens + deltaTokens,
    edit: {...previous.edit, textTokens},
  }
  return {node, tokens: node.heuristicTokens, deltaTokens, target: {startIdx: index, endIdx: index}}
}

/** Shared retained-node plan for pure checkpoint folds; attachment details stay in the service. */
export function planRetainedSurface(
  nodes: readonly RetainedPrice[], event: SessionEvent,
): SurfaceTokenPlan<RetainedPrice> | undefined {
  if (isMessageEdit(event)) return planMessageEdit(nodes, event)
  if (!isSurfaceEvent(event)) return undefined
  const message = deriveEventMessage(event)
  const edit = message && editablePrice(message)
  return placePrice<RetainedPrice>(nodes, event, {
    seq: event.seq,
    heuristicTokens: message ? estimateMessage(message) : 0,
    system: event.type === 'system/message',
    ...(edit ? { edit } : {}),
  })
}

/** A pure projection keeps its previous checkpoint intact. Allocate the final
 * length directly, without growing or splicing a freshly copied array. */
export function nextRetainedPrices(nodes: readonly RetainedPrice[], {target, node}: SurfaceTokenPlan<RetainedPrice>) {
  return target === 'append'
    ? nodes.toSpliced(nodes.length, 0, node)
    : nodes.toSpliced(target.startIdx, target.endIdx - target.startIdx + 1, node)
}

/**
 * Validate and price one surface event without mutating the surface.
 * @param nodes - the priced surface preceding this event, in model-visible order.
 * @param event - the surface event to place.
 * @returns the plan for {@link commitSurfaceTokens}.
 * @throws when a replacement names a range absent from `nodes` — committed
 *   logs are surface-validated at append time, so an unresolvable range is log
 *   corruption and must fail loud rather than skip the event.
 */
export function planSurfaceTokens(
  nodes: readonly Pick<MeterSurfaceNode, 'seq' | 'heuristicTokens'>[],
  event: SurfaceEvent,
): SurfaceTokenPlan {
  return placePrice(nodes, event, analyzeNode(event.seq, deriveEventMessage(event)))
}

function placePrice<Node extends Pick<MeterSurfaceNode, 'seq' | 'heuristicTokens'>>(
  nodes: readonly Pick<MeterSurfaceNode, 'seq' | 'heuristicTokens'>[],
  event: SurfaceEvent,
  node: Node,
): SurfaceTokenPlan<Node> {
  const tokens = node.heuristicTokens
  const op = event.surfaceOp
  if (op === 'append') {
    return { tokens, deltaTokens: tokens, node, target: 'append' }
  }
  const startIdx = nodes.findIndex(candidate => candidate.seq === op.startSeq)
  const endIdx = nodes.findIndex(candidate => candidate.seq === op.endSeq)
  if (startIdx === -1 || endIdx === -1 || startIdx > endIdx) {
    throw new Error(
      `token surface: replace at seq ${event.seq} has invalid current range ${op.startSeq}-${op.endSeq}`,
    )
  }
  let removed = 0
  for (let index = startIdx; index <= endIdx; index++) removed += nodes[index]!.heuristicTokens
  return { tokens, deltaTokens: tokens - removed, node, target: { startIdx, endIdx } }
}

/**
 * Apply one validated plan to the priced surface in place; infallible, so it
 * cannot leave a half-applied surface behind.
 * @param nodes - the exact priced surface the plan was built against.
 * @param plan - the transition returned by {@link planSurfaceTokens}.
 */
export function commitSurfaceTokens<Node>(nodes: Node[], plan: SurfaceTokenPlan<Node>): void {
  if (plan.target === 'append') {
    nodes.push(plan.node)
    return
  }
  nodes.splice(plan.target.startIdx, plan.target.endIdx - plan.target.startIdx + 1, plan.node)
}
