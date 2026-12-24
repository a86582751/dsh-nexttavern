/**
 * Durable pi-ai replay metadata and assistant-history reconstruction.
 *
 * Harness content remains the durable source for text and tool calls. This
 * module stores only the provider-native metadata needed to reconstruct a
 * pi-ai assistant message on a later request.
 *
 * @module dsh-llm-pi-ai/replay
 */

import { LlmError } from 'dsh-nexttavern-native-llm'
import type { AssistantMessage as HarnessAssistantMessage, ContentBlock, ModelMessageSource, ReplayEnvelope, RequestMaterialMessageV1,
  RequestMessageTextProjectionV2, RequestMessage, RequestOnlyMessageV1 } from 'dsh-nexttavern-native-llm'
import type { Api, AssistantMessage, JsonObject, Usage as PiUsage } from 'dsh-nexttavern-pi-ai'
import type { PrefixDigests } from './prefix-binding.js'

/** Per-block half of the pi-ai replay envelope, one entry per content block. */
export type PiAiReplayBlock =
  | { type: 'text'; textSignature?: string }
  | { type: 'reasoning'; thinkingSignature?: string; redacted?: boolean }
  | { type: 'tool-call'; thoughtSignature?: string }

/** Versioned response-level half of the pi-ai replay envelope. */
export interface PiAiReplayResponse {
  kind: 'pi-ai'
  version: 2
  api: Api
  provider: string
  /** Requested model identity, matching the durable assistant source. */
  model: string
  /** Provider-reported model when it differs from the configured request model. */
  responseModel?: string
  responseId?: string
  /** Provider-native effort for historical replay; absence is preserved. */
  providerThinkingLevel?: string
  stopReason: AssistantMessage['stopReason']
  prefixDigest?: string
}

/** The validated halves of one pi-ai replay envelope. */
interface PiAiReplayState {
  response: PiAiReplayResponse
  blocks: PiAiReplayBlock[]
}

/** Parse tool-call argument JSON; tolerate model malformations with {}. */
function parseArguments(raw: string): JsonObject {
  try {
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
      return parsed as JsonObject
    }
  } catch {
    // fall through
  }
  return {}
}

/** Construct the zero usage value required by historical pi-ai messages. */
function emptyPiUsage(): PiUsage {
  return {
    input: 0,
    output: 0,
    cacheRead: 0,
    cacheWrite: 0,
    totalTokens: 0,
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
  }
}

/**
 * Project a successful pi-ai response into the minimal durable replay state.
 * The per-block half is index-aligned with the streamed blocks (pi-ai content
 * order), so `BlockAssembler` prunes an entry with its block whenever assembly
 * removes one.
 * @param message - completed native pi-ai assistant response.
 * @param requestedModel - request identity stored in the assistant source; defaults to the native model.
 * @returns the versioned lossless-JSON replay projection.
 */
export function toPiReplayState(message: AssistantMessage, requestedModel = message.model, prefixDigest?: string): ReplayEnvelope {
  const responseModel = message.api === 'anthropic-messages' && message.model !== requestedModel
    ? message.model : message.responseModel
  const response: PiAiReplayResponse = {
    kind: 'pi-ai',
    version: 2,
    api: message.api,
    provider: message.provider,
    model: requestedModel,
    ...responseModel === undefined ? {} : { responseModel },
    ...message.responseId === undefined ? {} : { responseId: message.responseId },
    ...message.providerThinkingLevel === undefined ? {} : { providerThinkingLevel: message.providerThinkingLevel },
    stopReason: message.stopReason,
    ...prefixDigest === undefined ? {} : { prefixDigest },
  }
  return {
    response,
    details:{...message.responseId===undefined?{}:{responseId:message.responseId},
      blocks:message.content.map(block=>block.type==='text'?{type:'text' as const,
        ...block.textSignature===undefined?{}:{signature:block.textSignature}}:block.type==='thinking'
        ?{type:'reasoning' as const,...block.thinkingSignature===undefined?{}:{signature:block.thinkingSignature},
          ...block.redacted===undefined?{}:{redacted:block.redacted}}
        :{type:'tool-call' as const,...block.thoughtSignature===undefined?{}:{signature:block.thoughtSignature}})},
    blocks: message.content.map((block): PiAiReplayBlock => {
      switch (block.type) {
        case 'text': return {
          type: 'text',
          ...block.textSignature === undefined ? {} : { textSignature: block.textSignature },
        }
        case 'thinking': return {
          type: 'reasoning',
          ...block.thinkingSignature === undefined ? {} : { thinkingSignature: block.thinkingSignature },
          ...block.redacted === undefined ? {} : { redacted: block.redacted },
        }
        case 'toolCall': return {
          type: 'tool-call',
          ...block.thoughtSignature === undefined ? {} : { thoughtSignature: block.thoughtSignature },
        }
      }
    }),
  }
}

function invalidReplay(message: string): never {
  throw new LlmError(`invalid pi-ai replay state: ${message}`, 'INVALID_REPLAY_STATE')
}

/** Validate the durable adapter-private envelope before it reaches pi-ai. */
function readReplayState(value: unknown): PiAiReplayState {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return invalidReplay('expected a replay envelope')
  const envelope = value as Record<string, unknown>
  const rawResponse = envelope['response']
  if (typeof rawResponse !== 'object' || rawResponse === null || Array.isArray(rawResponse)) return invalidReplay('expected a response object')
  const response = rawResponse as Record<string, unknown>
  if (response['kind'] !== 'pi-ai') return invalidReplay('unknown state kind')
  if (response['version'] !== 2) return invalidReplay(`unsupported version ${String(response['version'])}`)
  for (const key of ['api', 'provider', 'model'] as const) {
    if (typeof response[key] !== 'string' || response[key].length === 0) return invalidReplay(`${key} must be a non-empty string`)
  }
  if (!['stop', 'length', 'toolUse', 'error', 'aborted'].includes(String(response['stopReason']))) {
    return invalidReplay('unknown stopReason')
  }
  if (response['responseModel'] !== undefined && typeof response['responseModel'] !== 'string') return invalidReplay('responseModel must be a string')
  if (response['responseId'] !== undefined && typeof response['responseId'] !== 'string') return invalidReplay('responseId must be a string')
  if (response['providerThinkingLevel'] !== undefined && typeof response['providerThinkingLevel'] !== 'string') return invalidReplay('providerThinkingLevel must be a string')
  if (response['prefixDigest'] !== undefined && typeof response['prefixDigest'] !== 'string') return invalidReplay('prefixDigest must be a string')
  const blocks = envelope['blocks']
  if (!Array.isArray(blocks)) return invalidReplay('blocks must be an array')
  for (const [index, value] of blocks.entries()) {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return invalidReplay(`block ${index} must be an object`)
    const block = value as Record<string, unknown>
    if (!['text', 'reasoning', 'tool-call'].includes(String(block['type']))) return invalidReplay(`block ${index} has an unknown type`)
    for (const signature of ['textSignature', 'thinkingSignature', 'thoughtSignature'] as const) {
      if (block[signature] !== undefined && typeof block[signature] !== 'string') return invalidReplay(`block ${index} ${signature} must be a string`)
    }
    if (block['redacted'] !== undefined && typeof block['redacted'] !== 'boolean') return invalidReplay(`block ${index} redacted must be boolean`)
  }
  return {
    response: response as unknown as PiAiReplayResponse,
    blocks: blocks as PiAiReplayBlock[],
  }
}

/** Native's durable map names exactly which original blocks survived. New
 * body text never inherits a consumed transport call's provider signature. */
function messageReplayState(content:readonly ContentBlock[],source:ModelMessageSource):PiAiReplayState {
  const state=readReplayState(source.replayState)
  const material=source.responseMaterial
  if(!material)return state
  if(material.canonicalOrigins.length!==content.length)return invalidReplay('response projection origin count mismatch')
  const blocks=content.map((block,index):PiAiReplayBlock=>{
    const origin=material.canonicalOrigins[index]
    if(origin===null) {
      if(block.type!=='text')return invalidReplay('response projection manufactured a nontext block')
      return {type:'text'}
    }
    const replay=origin===undefined?undefined:state.blocks[origin]
    if(replay===undefined||replay.type!==block.type)return invalidReplay('response projection origin type mismatch')
    return replay
  })
  const toolCalls=content.some(block=>block.type==='tool-call')
  return {response:{...state.response,stopReason:toolCalls?'toolUse':state.response.stopReason==='toolUse'?'stop':state.response.stopReason},blocks}
}

/** Replay signatures belong to individual original blocks. Native carries the
 * original messages as request-only provenance; this adapter alone interprets
 * its envelope. Unsigned text may change without discarding signed thinking. */
export function assertPiRequestProjectionV1(message:RequestMessage):void {
  const marker='requestProjection' in message?message.requestProjection:undefined
  if(!marker)return
  for(const original of marker.originalMessages) {
    if(original.role!=='assistant'||original.source.kind!=='model'||original.source.replayState===undefined)continue
    let state:PiAiReplayState
    try {state=messageReplayState(original.content,original.source)}catch {
      throw new LlmError('Cannot project unknown assistant replay metadata','REQUEST_MATERIAL_ROLE_POSITION_UNSUPPORTED')
    }
    for(const [index,replay] of state.blocks.entries()) {
      const signed=replay.type==='text'?replay.textSignature!==undefined:replay.type==='reasoning'
        ?replay.thinkingSignature!==undefined||replay.redacted===true:replay.thoughtSignature!==undefined
      if(!signed)continue
      const old=original.content[index],current=message.content[index]
      if(marker.originalMessages.length!==1||message.role!=='assistant'
        ||message.source?.kind!=='model'||JSON.stringify(old)!==JSON.stringify(current)) {
        throw new LlmError('Cannot rewrite provider-signed blocks; use a separate text contribution',
          'REQUEST_MATERIAL_ROLE_POSITION_UNSUPPORTED')
      }
    }
  }
}

/** Convert provider-neutral blocks without trusting them as same-model replay. */
function foreignAssistant(message: HarnessAssistantMessage|RequestMessageTextProjectionV2|Extract<RequestOnlyMessageV1,{role:'assistant'}>): AssistantMessage {
  const source = message.source
  const content: AssistantMessage['content'] = []
  for (const block of message.content) {
    switch (block.type) {
      case 'text': content.push({ type: 'text', text: block.text }); break
      case 'reasoning': content.push({ type: 'thinking', thinking: block.text }); break
      case 'tool-call': content.push({
        type: 'toolCall',
        id: block.id,
        name: block.name,
        arguments: parseArguments(block.arguments),
      }); break
      case 'image':
        throw new LlmError('pi-ai chat history cannot represent structured assistant image output', 'UNSUPPORTED_CONTENT')
      default:
        // plugin-added block types are not representable in pi-ai.
        break
    }
  }
  return {
    role: 'assistant',
    content,
    // Deliberately never equals a catalog API: model output without replay
    // state and programmatic prose are both provider-neutral history.
    api: 'dsh-foreign',
    provider: source?.kind === 'model' ? source.provider : source?.kind==='request-material-projection'
      ?'dsh-request-material':'programmatic',
    model: source?.kind === 'model' ? source.model : source?.kind==='request-material-projection'
      ?'dsh-request-material-projection-v2':source?.origin??'author-generation',
    usage: emptyPiUsage(),
    stopReason: content.some(piece => piece.type === 'toolCall') ? 'toolUse' : 'stop',
    timestamp: 0,
  }
}

/** Recombine durable Harness content with validated pi-ai replay metadata. */
function replayedAssistant(message: HarnessAssistantMessage, source: ModelMessageSource, rawState: unknown,
  prefixDigests?: PrefixDigests): AssistantMessage {
  const state = messageReplayState(message.content,{...source,replayState:rawState})
  if (state.response.provider !== source.provider) return invalidReplay('provider does not match assistant source')
  if (state.response.model !== source.model) return invalidReplay('model does not match assistant source')
  if (state.blocks.length !== message.content.length) return invalidReplay('block count does not match assistant content')
  const content: AssistantMessage['content'] = message.content.map((block, index) => {
    const replay = state.blocks[index]
    if (replay === undefined || replay.type !== block.type) return invalidReplay(`block ${index} does not match assistant content`)
    switch (block.type) {
      case 'text': return {
        type: 'text',
        text: block.text,
        ...replay.type === 'text' && replay.textSignature !== undefined ? { textSignature: replay.textSignature } : {},
      }
      case 'reasoning': return {
        type: 'thinking',
        thinking: block.text,
        ...replay.type === 'reasoning' && replay.thinkingSignature !== undefined ? { thinkingSignature: replay.thinkingSignature } : {},
        ...replay.type === 'reasoning' && replay.redacted !== undefined ? { redacted: replay.redacted } : {},
      }
      case 'tool-call': return {
        type: 'toolCall',
        id: block.id,
        name: block.name,
        arguments: parseArguments(block.arguments),
        ...replay.type === 'tool-call' && replay.thoughtSignature !== undefined ? { thoughtSignature: replay.thoughtSignature } : {},
      }
      /* v8 ignore next -- readReplayState rejects unknown replay tags, so an equal plugin-added Harness tag cannot reach this switch */
      default: return invalidReplay(`block ${index} has an unsupported Harness type`)
    }
  })
  const assistant: AssistantMessage = {
    role: 'assistant',
    content,
    api: state.response.api,
    provider: state.response.provider,
    model: state.response.model,
    ...state.response.responseModel === undefined ? {} : { responseModel: state.response.responseModel },
    ...state.response.responseId === undefined ? {} : { responseId: state.response.responseId },
    ...state.response.providerThinkingLevel === undefined ? {} : { providerThinkingLevel: state.response.providerThinkingLevel },
    usage: emptyPiUsage(),
    stopReason: state.response.stopReason,
    timestamp: 0,
  }
  if (state.response.prefixDigest !== undefined) prefixDigests?.set(assistant, state.response.prefixDigest)
  return assistant
}

/**
 * Convert one durable Harness assistant message into pi-ai history.
 *
 * Durable content is the authoritative record; replay metadata only restores
 * native fidelity (ids, signatures). A replay state this build cannot use —
 * another adapter's kind, another version, a malformed value, or metadata that
 * no longer matches the content — therefore degrades the one message to
 * provider-neutral history instead of failing the request.
 * @param message - model-produced assistant content with provider, model, and optional adapter-owned replay metadata.
 * @param onDegrade - called with the diagnostic reason when an unusable replay
 *   state falls back to provider-neutral conversion.
 * @returns a native pi-ai assistant message reconstructed from durable content.
 */
export function toPiRequestMaterialAssistant(message:Extract<RequestMaterialMessageV1,{role:'assistant'}>):AssistantMessage {
  const source=message.source
  if(source.kind!=='request-material'||source.schemaVersion!==1
    ||source.encoding!=='native-request-material-message-v1'||message.content.length!==1
    ||message.content[0]?.type!=='text'||typeof message.content[0].text!=='string'){
    throw new LlmError('invalid request-only assistant text','UNSUPPORTED_CONTENT')
  }
  return {role:'assistant',content:[{type:'text',text:message.content[0].text}],
    api:'dsh-foreign',provider:'dsh-request-material',model:'dsh-request-material-v1',
    usage:emptyPiUsage(),stopReason:'stop',timestamp:0}
}

function isRequestMaterialAssistant(message:HarnessAssistantMessage|Extract<RequestMaterialMessageV1,{role:'assistant'}>|RequestMessageTextProjectionV2|Extract<RequestOnlyMessageV1,{role:'assistant'}>):
  message is Extract<RequestMaterialMessageV1,{role:'assistant'}> {
  return message.source?.kind==='request-material'
}

function isProjectedAssistant(message:HarnessAssistantMessage|RequestMessageTextProjectionV2|Extract<RequestOnlyMessageV1,{role:'assistant'}>):message is RequestMessageTextProjectionV2 {
  return message.source?.kind==='request-material-projection'
}
export function toPiAssistant(message: HarnessAssistantMessage|Extract<RequestMaterialMessageV1,{role:'assistant'}>|RequestMessageTextProjectionV2|Extract<RequestOnlyMessageV1,{role:'assistant'}>,
  onDegrade?: (reason: string) => void, prefixDigests?: PrefixDigests): AssistantMessage {
  if(isRequestMaterialAssistant(message))return toPiRequestMaterialAssistant(message)
  if(isProjectedAssistant(message)||message.source===undefined)return foreignAssistant(message)
  const source = message.source
  if (source.kind !== 'model' || source.replayState === undefined) return foreignAssistant(message)
  try {
    return replayedAssistant(message, source, source.replayState, prefixDigests)
  } catch (error: unknown) {
    /* v8 ignore next -- replayedAssistant throws only INVALID_REPLAY_STATE LlmErrors; the
       guard keeps a future non-replay failure loud instead of silently degrading it */
    if (!(error instanceof LlmError) || error.code !== 'INVALID_REPLAY_STATE') throw error
    onDegrade?.(error.message)
    return foreignAssistant(message)
  }
}
