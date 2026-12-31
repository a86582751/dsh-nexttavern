/**
 * Conversation call configuration and freeze utilities. Provider routing,
 * model, reasoning effort, sampling and response controls are request-header state that
 * can affect cache reuse; request waterfalls replace them and the loop logs
 * changed snapshots instead of allowing silent per-call drift.
 * @module dsh-llm/call-config
 */

import type { GenerateOptions, LlmGenerationOptions, LlmResolvedModelInfo } from './types.js'
import type { ReasoningEffortId } from './brand.js'
import { deepEqualJson } from '@deepseek-ai/dsh-util-values'
import { isAgentLoopRequest } from './host-abi.js'
export { isAgentLoopRequest, markAgentLoopRequest } from './host-abi.js'

/** A material owner's synchronous assertion, associated with exact request
 * identity. It never appears in configuration, messages, headers or JSON. */
const AGENT_LOOP_REQUEST_GUARDS=new WeakMap<GenerateOptions,()=>void>()

/** Request controls are separate from the captured provider and model. */
export interface LlmCallControls extends LlmGenerationOptions {
  reasoningEffort?: ReasoningEffortId
  temperature?: number
  maxTokens?: number
  stop?: string[]
}

export interface LlmCallConfig extends LlmCallControls {
  provider: string
  model: string
}

/**
 * Synchronous, pure configuration of one call before defaults and validation.
 * Compose functions in the desired order; later writes replace earlier ones.
 * The returned controls cannot change the captured route. Errors reject
 * preparation before dispatch; only the resolved configuration is recordable.
 * @param controls - detached, deeply frozen proposed controls, without defaults.
 * @param model - detached, deeply frozen metadata from the captured adapter generation.
 * @returns concrete controls; omitted fields receive the route's defaults.
 */
export type ConfigureCall = (
  controls: Readonly<LlmCallControls>,
  model: Readonly<LlmResolvedModelInfo>,
) => LlmCallControls

/**
 * Effective config fields supplied by exact-model adapter resolution rather
 * than by the caller's request proposal.
 */
export interface LlmCallConfigAdapterDefaults {
  reasoningEffort?: true
  maxTokens?: true
}

/**
 * Field-wise equality over {@link LlmCallConfig} — the comparison a caller
 * runs to decide whether a proposed configuration is a real change (worth a
 * logged header snapshot) or the held one restated.
 * @param a - one configuration.
 * @param b - the other.
 * @returns whether all controls match, with ordered stops and key-order-independent JSON data.
 */
export function callConfigEquals(a: LlmCallConfig, b: LlmCallConfig): boolean {
  if (
    a.provider !== b.provider
    || a.model !== b.model
    || a.reasoningEffort !== b.reasoningEffort
    || a.temperature !== b.temperature
    || a.maxTokens !== b.maxTokens
    || a.topP !== b.topP
    || a.topK !== b.topK
    || a.frequencyPenalty !== b.frequencyPenalty
    || a.presencePenalty !== b.presencePenalty
    || !deepEqualJson(a.toolChoice,b.toolChoice)
    || !deepEqualJson(a.responseFormat,b.responseFormat)
  ) return false
  if (a.stop === undefined || b.stop === undefined) return a.stop === b.stop
  return a.stop.length === b.stop.length && a.stop.every((s, i) => s === b.stop?.[i])
}

/** Bind once after Native has frozen and branded the original request. A
 * serializable material record alone cannot create this hot association. */
export function bindAgentLoopRequestGuard(request:GenerateOptions,guard:()=>void):void {
  if(!isAgentLoopRequest(request)||!Object.isFrozen(request)||!Object.isFrozen(request.messages)
    ||typeof guard!=='function'||AGENT_LOOP_REQUEST_GUARDS.has(request)){
    throw Error('invalid Native request guard binding')
  }
  AGENT_LOOP_REQUEST_GUARDS.set(request,guard)
}

/** Adapter implementations claiming exact request material support must call
 * this again after awaited preflight and immediately before transport. */
export function assertAgentLoopRequestCurrent(request:GenerateOptions):void {
  const guard=AGENT_LOOP_REQUEST_GUARDS.get(request)
  if(guard){guard();return}
  if(request.messages.some(message=>message.source?.kind==='request-material')){
    throw Error('request material lacks a live Native request owner')
  }
}

/** Internal LLM projection carries liveness to its detached adapter envelope,
 * without marking that projected array as the durable Native request. */
export function forwardAgentLoopRequestGuard(source:GenerateOptions,target:GenerateOptions):void {
  const guard=AGENT_LOOP_REQUEST_GUARDS.get(source)
  if(guard)AGENT_LOOP_REQUEST_GUARDS.set(target,guard)
}
