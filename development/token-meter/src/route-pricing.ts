/**
 * Request-projected surface pricing: replaces attachment-block heuristics with
 * the image and file representations sent to the routed model.
 *
 * @module @deepseek-ai/dsh-token-meter/route-pricing
 */

import type { ContentBlock, ImageBlock, LlmImageRequestPricing, ProjectedLlmRequest } from 'dsh-nexttavern-native-llm'
import { estimateContent, estimateStructuralBlock, estimateSystemText, measureProjectedInput } from 'dsh-nexttavern-native-llm/output-cap'
import type { MeterSurfaceNode } from './surface-fold.js'
import type { TokenSurfaceNode, TokenRequestMeasurement } from './types.js'

/** Price the exact already-projected request once; toolHistory is projection input, never a second schema charge. */
export function priceRequest(request: ProjectedLlmRequest): TokenRequestMeasurement {
  const { options, imageRequestPricing } = request
  const estimate = request.inputEstimate ?? measureProjectedInput(options)
  const { systemTokens, toolTokens, schemaBytes } = estimate
  const images: ImageBlock[] = []
  const positions: number[] = []
  options.messages.forEach((message, index) => {
    for (const block of message.content) {
      if (block.type === 'image') {
        images.push(block)
        positions.push(index)
      }
    }
  })
  const imageCount = images.length
  let { inputTokens, messageTokens } = estimate
  if (imageCount && imageRequestPricing) {
    const prices = imageRequestPricing.priceImages(images)
    if (prices.length !== imageCount) throw Error('token meter: route image pricing count mismatch')
    const routed = [...messageTokens]
    for (const [i, price] of prices.entries()) {
      const delta = price.visualTokens + estimateContent([{ type: 'text', text: price.text }])
        - estimateStructuralBlock(images[i]!)
      const index = positions[i]!
      routed[index] = routed[index]! + delta
      inputTokens += delta
    }
    messageTokens = Object.freeze(routed)
  }
  const messageParts=options.messages.map((message,index)=>{
    const source=message.source as {kind?:string;requestAttribution?:{
      schemaVersion:1;parts:readonly {category:string;characters:number}[]}}|undefined
    if(message.role!=='system'||source?.kind!=='system-prompt'||!source.requestAttribution)return Object.freeze([])
    let characters=0,allocated=0
    const parts=source.requestAttribution.parts.map(part=>{
      const before=estimateSystemText(characters,true)
      characters+=part.characters
      const tokens=estimateSystemText(characters,true)-before
      allocated+=tokens
      return Object.freeze({category:part.category,tokens})
    })
    // Role framing and any adapter-visible residual have a single owner.
    parts.push(Object.freeze({category:'systemFixed',tokens:messageTokens[index]!-allocated}))
    return Object.freeze(parts)
  })
  return Object.freeze({
    inputTokens, messageTokens, messageParts: Object.freeze(messageParts), systemTokens, toolTokens, schemaBytes,
    toolCount: options.tools?.length ?? 0,
    imageCount,
    imagePricing: imageCount === 0 ? 'none' : imageRequestPricing === undefined ? 'unknown' : 'known',
  })
}

type FileAttachmentRef = Extract<ContentBlock, { type: 'file' }>['attachment']

/** One surface priced for a request route: public nodes plus their total. */
export interface PricedSurface {
  /** Positional nodes carrying both the route price and the fixed-heuristic price. */
  readonly nodes: TokenSurfaceNode[]
  /** Sum of the route prices across the surface. */
  readonly surfaceTokens: number
}

/**
 * Price one ordered surface under its model-request attachment projection.
 * @param nodes - the fold's current or snapshotted surface, in model-visible order.
 * @param pricing - the routed model's image pricing, or undefined to keep the fixed heuristic.
 * @param fileText - exact file handle projection used by the mounted LLM service.
 * @returns detached public nodes and their route-priced total.
 * @throws when the pricing answers a different occurrence count than it was
 *   asked — misalignment would silently misprice nodes, so it must fail loud.
 */
export function priceSurface(
  nodes: readonly MeterSurfaceNode[],
  pricing: LlmImageRequestPricing | undefined,
  fileText?: (ref: FileAttachmentRef) => string,
): PricedSurface {
  const images = pricing === undefined ? [] : nodes.flatMap(node => node.images)
  const hasFiles = fileText !== undefined && nodes.some(node => node.files.length > 0)
  if ((pricing === undefined || images.length === 0) && !hasFiles) {
    let surfaceTokens = 0
    const publicNodes = nodes.map((node) => {
      surfaceTokens += node.heuristicTokens
      return { seq: node.seq, tokens: node.heuristicTokens, heuristicTokens: node.heuristicTokens }
    })
    return { nodes: publicNodes, surfaceTokens }
  }
  const prices = pricing === undefined ? [] : pricing.priceImages(images)
  if (pricing !== undefined && prices.length !== images.length) {
    throw new Error(
      `token meter: route image pricing answered ${prices.length} prices for ${images.length} occurrences`,
    )
  }
  let cursor = 0
  let surfaceTokens = 0
  const publicNodes = nodes.map((node) => {
    let tokens = node.heuristicTokens
    if (fileText !== undefined && node.files.length > 0) {
      tokens -= node.fileStructuralTokens
      for (const file of node.files) {
        tokens += estimateContent([{ type: 'text', text: fileText(file) }])
      }
    }
    if (pricing !== undefined && node.images.length > 0) {
      tokens -= node.imageStructuralTokens
      for (let occurrence = 0; occurrence < node.images.length; occurrence += 1) {
        // oxlint-disable-next-line typescript/no-non-null-assertion -- length equality is asserted above
        const price = prices[cursor]!
        cursor += 1
        tokens += price.visualTokens + estimateContent([{ type: 'text', text: price.text }])
      }
    }
    surfaceTokens += tokens
    return { seq: node.seq, tokens, heuristicTokens: node.heuristicTokens }
  })
  return { nodes: publicNodes, surfaceTokens }
}
