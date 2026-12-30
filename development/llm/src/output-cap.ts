/**
 * DSH request sizing for adapters and the token meter. Both consume the
 * same projected messages and tools. Images get route pricing in the meter.
 */
import type { ContentBlock, GenerateOptions, RequestMessage, ToolSchema } from './types.js'

/** Fixed text-density estimate used until exact tokenization is needed. */
const CHARS_PER_TOKEN = 4

/** Per-block structural overhead for JSON framing and type tags. */
const BLOCK_OVERHEAD = 4

/** Role-field framing overhead added to every priced message. */
export const ROLE_OVERHEAD = 4

/**
 * Structural JSON price of one block outside the typed pricing arms: the
 * fixed heuristic for merge-extended blocks and for image references, whose
 * request price is route-owned rather than fixed. Image offload marks do not
 * change this reference-only heuristic; route pricing owns their placeholders.
 * @param block - block to price without mutation.
 * @returns heuristic tokens for the block's JSON structure.
 */
export function estimateStructuralBlock(block: ContentBlock): number {
  if (block.type === 'image') {
    const { offloaded: _offloaded, ...reference } = block
    return BLOCK_OVERHEAD + Math.ceil(JSON.stringify(reference).length / CHARS_PER_TOKEN)
  }
  return BLOCK_OVERHEAD + Math.ceil(JSON.stringify(block).length / CHARS_PER_TOKEN)
}

/**
 * Price content blocks recursively under the fixed density heuristic.
 * @param blocks - content blocks to price without mutation.
 * @returns heuristic tokens including per-block structural overhead.
 */
export function estimateContent(blocks: readonly ContentBlock[]): number {
  let tokens = 0
  for (const block of blocks) {
    switch (block.type) {
      case 'text':
      case 'reasoning':
        tokens += Math.ceil(block.text.length / CHARS_PER_TOKEN) + BLOCK_OVERHEAD
        break
      case 'tool-call':
        tokens += Math.ceil(block.name.length / CHARS_PER_TOKEN)
          + Math.ceil(block.arguments.length / CHARS_PER_TOKEN)
          + BLOCK_OVERHEAD
        break
      default:
        // ContentBlockMap is merge-extensible; unknown blocks (and image
        // references, whose request price is route-owned) retain a
        // conservative structural JSON price under the fixed heuristic.
        tokens += estimateStructuralBlock(block)
    }
  }
  return tokens
}

/**
 * Price the rendered system prompt: the `system/message` surface node's text.
 * Adapters serialize the prompt as a plain string — a system-role message or
 * the request's system field — not as a typed content block, so the price is
 * trimmed text separated by blank lines, plus role framing with no per-block overhead.
 * Positioned request material goes to the wire verbatim, including padding.
 * @param message - system-role message to price without mutation.
 * @returns heuristic system-prompt tokens; 0 for empty content ("no system prompt").
 */
export function estimateSystemMessage(message: RequestMessage): number {
  const verbatim = message.source?.kind === 'request-material'
  let characters = 0
  for (const block of message.content) {
    const text = block.type === 'text' ? (verbatim ? block.text : block.text.trim()) : JSON.stringify(block)
    if (text.length === 0) continue
    if (characters > 0) characters += 2
    characters += text.length
  }
  return estimateSystemText(characters)
}

/** Shared system-string price for the one-shot slot and rendered system messages. */
export function estimateSystemText(characters: number, present = characters > 0): number {
  return present ? Math.ceil(characters / CHARS_PER_TOKEN) + ROLE_OVERHEAD : 0
}

/**
 * Heuristically price one model-visible message.
 * @param message - message to price without mutation.
 * @returns content and role-framing tokens under the fixed heuristic; a
 *   system-role message prices as {@link estimateSystemMessage}.
 */
export function estimateMessage(message: RequestMessage): number {
  if (message.role === 'system') return estimateSystemMessage(message)
  return estimateContent(message.content) + ROLE_OVERHEAD
}

function schemaTokens(characters: number): number {
  return characters === 0 ? 0 : Math.ceil(characters / CHARS_PER_TOKEN) + BLOCK_OVERHEAD
}

export function estimateToolsTokens(header: { readonly tools?: readonly ToolSchema[] } | undefined): number {
  return header?.tools?.length ? schemaTokens(JSON.stringify(header.tools).length) : 0
}

/** These numeric facts stay with this projection only. Never retain serialized tools. */
export function measureProjectedInput(options: Pick<GenerateOptions, 'system' | 'messages' | 'tools'>) {
  const systemTokens = estimateSystemText(options.system?.length ?? 0)
  const schemas = options.tools?.length ? JSON.stringify(options.tools) : ''
  const toolTokens = schemaTokens(schemas.length)
  let inputTokens = systemTokens + toolTokens
  const messageTokens = options.messages.map(message => {
    const tokens = estimateMessage(message)
    inputTokens += tokens
    return tokens
  })
  return Object.freeze({
    inputTokens, messageTokens: Object.freeze(messageTokens), systemTokens, toolTokens,
    schemaBytes: schemas ? Buffer.byteLength(schemas) : 0,
  })
}

const MARGIN_TOKENS = 32_768
/** The margin is one part in this many of the room, up to {@link MARGIN_TOKENS}. */
const MARGIN_ROOM_SHARE = 4

/** Smallest output cap a request is lowered to. */
const MIN_REQUEST_TOKENS = 1_024

/**
 * Output cap for one request.
 * @param maxTokens - configured cap.
 * @param contextWindow - context window of the request's model.
 * @param inputTokens - estimated input of the request.
 * @returns the configured cap, or the room minus its margin when that is smaller; never below 1,024 tokens unless the configured cap is.
 */
export function fittedRequestCap(maxTokens: number, contextWindow: number, inputTokens: number): number {
  const room = contextWindow - inputTokens
  const fitted = Math.min(maxTokens, Math.floor(room - Math.min(MARGIN_TOKENS, room / MARGIN_ROOM_SHARE)))
  return Math.max(Math.min(MIN_REQUEST_TOKENS, maxTokens), fitted)
}
