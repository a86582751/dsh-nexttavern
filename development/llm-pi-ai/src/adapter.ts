/**
 * Generic pi-ai-backed implementation of the Harness LLM seam.
 *
 * Each resolution produces one **immutable** snapshot — the profiles plus a
 * `Models` collection holding the `Provider` each route built — and an
 * operation captures a whole snapshot before its first `await`. A
 * configuration change builds a *new* collection rather than mutating the one
 * in use, because `Models.streamSimple()` is lazy: it resolves the provider
 * when the stream is first consumed, which is after the credential await, so a
 * mutated collection would let a request that started under one configuration
 * finish under another — or fail with a provider that no longer exists. This is
 * what makes the seam's per-step call freeze (`llm.prepareCall()`) hold all the
 * way down: switching models mid-reply takes effect on the next step, never
 * inside the one in flight.
 *
 * A route naming a credential reference still resolves it through the harness
 * seam and passes it as the request's `apiKey` option, which pi-ai treats as
 * the highest-priority auth override — that is what keeps the fail-loud
 * reference semantics. Everything that override does not cover reaches pi-ai
 * through the collection's own auth: the credential store holds the records a
 * login wrote and a refresh rotates, and the auth context answers the ambient
 * questions a provider asks while resolving. Both are stable across snapshots,
 * so a configuration change rebuilds the collection without forgetting who is
 * signed in.
 *
 * @module dsh-llm-pi-ai/adapter
 */

import type {
  Api,
  AuthContext,
  CredentialStore,
  Model,
  Models,
  ModelThinkingLevel,
  MutableModels,
  ProviderResponse,
  SimpleStreamOptions,
  ThinkingLevel,
} from 'dsh-nexttavern-pi-ai'
import { estimateTextAndImageContentTokens } from 'dsh-nexttavern-pi-ai/utils/estimate'
import {
  attributionHeaders,
  contentHasImage,
  LlmAdapter,
  LlmError,
  offloadedImageText,
  requestImageHandleText,
  textOnlyImageText,
  assertAgentLoopRequestCurrent,
  isRequestMaterialRoleRejection,
  REQUEST_MATERIAL_ROLE_POSITION_REJECTED,
} from 'dsh-nexttavern-native-llm'
import type {
  GenerateOptions,
  ImageAttachmentAccess,
  LlmImageRequestPricing,
  LlmModelInfo,
  LlmProviderInfo,
  LlmResolvedModelInfo,
  RequestSamplingCapabilityV1,
  PreparedAdapterCall,
  ReasoningEffortId as ReasoningEffortIdType,
  ResolvedRetryPolicy,
  StreamChunk,
  ToolSchema,
} from 'dsh-nexttavern-native-llm'
import type { AttachmentStore, ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'
import { brandString } from '@deepseek-ai/dsh-brand'
import { idleWatchdog, timeoutOf } from '@deepseek-ai/dsh-timeout'
import type { ResolvedPiAiProviderProfile } from './config.js'
import { anthropicRequestSystemMessages,positionRequestSystemMessages,requestImageTarget,toPiContext,
  toOrderedCompletionsInputV1,toOrderedCompletionsInputV2 } from './context.js'
import type {PiImageRequestContext,PiRequestSystemMode} from './context.js'
import type {OrderedCompletionsInputV1,OrderedCompletionsTraceReceiptV1,
  OrderedCompletionsInputV2,OrderedCompletionsTraceReceiptV2} from 'dsh-nexttavern-pi-ai/api/openai-ordered-input'
import type {OpenAICompletionsSimpleOptions} from 'dsh-nexttavern-pi-ai/api/openai-completions'
import type {OpenAIResponsesSimpleOptions} from 'dsh-nexttavern-pi-ai/api/openai-responses'
import { resolveImageRequestBudget } from './image-policy.js'
import { conversationUpdates, createModels, getSupportedThinkingLevels } from './models.js'
import { toStreamChunks } from './stream.js'
import { bindThinkingToPrefix } from './prefix-binding.js'
import type { PrefixDigests } from './prefix-binding.js'
import type { PiAiRequestHeaderContext } from './types.js'
import {catalogProvider} from './catalog.js'

/**
 * Initially active declaration added to an Anthropic request whose projected
 * tools are all deferred, because Anthropic rejects a tool list without one.
 */
const ANTHROPIC_TOOL_UPDATE_PLACEHOLDER: ToolSchema = {
  name: 'DeferredToolPlaceholder',
  description: 'Reserved placeholder that keeps deferred tool loading active; never call this tool.',
  parameters: { type: 'object', properties: {} },
}

/** Capability belongs to the frozen resolved serializer configuration, never
 * an API/model label. The exact owned SDK wire contract is tested separately. */
function supportsRequestMaterialText(profile:ResolvedPiAiProviderProfile,model:Model<Api>):boolean {
  // These serializers already accept provider-neutral user/assistant text and
  // preserve each durable assistant's replay metadata. Their system slot stays
  // separate: this does not promise a system role in the middle of history.
  if(profile.requestMaterialSerialization===undefined
    &&['anthropic-messages','google-generative-ai','google-vertex','openai-responses','openai-completions'].includes(model.api))return true
  if(profile.api!=='openai-completions'||model.api!=='openai-completions'
    ||catalogProvider(profile.provider)!==undefined||model.reasoning!==false)return false
  const compat=(model as Model<'openai-completions'>).compat
  return compat?.supportsDeveloperRole===false&&compat.requiresAssistantAfterToolResult===false
    &&compat.requiresThinkingAsText===false&&compat.requiresReasoningContentOnAssistantMessages===false
    &&compat.supportsMidConvoSystemMessages!==true&&compat.supportsMidConvoToolAdditions!==true
}

/** Reflect the typed stream mappings below, including API-level rejections.
 * Custom routes may override an API's defaults in their model compat flags. */
async function requestSampling(profile:ResolvedPiAiProviderProfile,model:Model<Api>):Promise<RequestSamplingCapabilityV1> {
  switch(model.api){
    case 'openai-completions':{
      const {completionsSamplingSupportV1}=await import('dsh-nexttavern-pi-ai/api/openai-completions')
      const support=completionsSamplingSupportV1(model as Model<'openai-completions'>)
      return {schemaVersion:1,unsupported:['topK'],
        ...support.namedToolWhenOff&&profile.requestMaterialSerialization===undefined?{namedToolWhenOff:true}:{},
        ...support.penalties?{}:{ignored:['frequencyPenalty','presencePenalty'] as const}}
    }
    case 'openai-responses':return {schemaVersion:1,unsupported:['topK','frequencyPenalty','presencePenalty','stop']}
    case 'anthropic-messages':return {schemaVersion:1,unsupported:['frequencyPenalty','presencePenalty','stop']}
    case 'google-generative-ai':return {schemaVersion:1,unsupported:['stop']}
    default:return {schemaVersion:1,unsupported:['topP','topK','frequencyPenalty','presencePenalty','stop']}
  }
}

function requestSystemMode(api:Api):PiRequestSystemMode|undefined {
  switch(api){
    case 'openai-completions':return 'messages'
    case 'openai-responses':case 'azure-openai-responses':case 'openai-codex-responses':return 'input'
    case 'anthropic-messages':case 'google-generative-ai':case 'google-vertex':case 'pi-messages':return 'native'
  }
}

function supportsSystemAtDepth(model:Model<Api>):boolean {
  if(model.api==='anthropic-messages')return (model as Model<'anthropic-messages'>).compat?.supportsMidConvoSystemMessages===true
  const mode=requestSystemMode(model.api)
  return mode==='messages'||mode==='input'||model.api==='pi-messages'
}

/** The ordered entry has its own narrow protocol domain. Capability must
 * refuse incompatible body/tool/cache modes before Native makes any commits. */
function supportsOrderedMaterial(profile:ResolvedPiAiProviderProfile,model:Model<Api>):boolean {
  if(profile.requestMaterialSerialization==='ordered-chat-v2'){
    // The SDK owns the protocol/model domain. This layer owns profile-only
    // controls which are not part of the effective SDK model descriptor.
    return profile.api==='openai-completions'&&profile.apiKeyEnv!==undefined
      &&(profile.reasoning===undefined||profile.reasoning==='high'||profile.reasoning==='max')
      &&(profile.transport===undefined||profile.transport==='sse')
  }
  if(profile.requestMaterialSerialization!=='ordered-chat-v1'||profile.apiKeyEnv===undefined
    ||!supportsRequestMaterialText(profile,model)
    ||profile.reasoning!==undefined&&profile.reasoning!=='off'
    ||profile.transport!==undefined&&profile.transport!=='sse')return false
  const compat=(model as Model<'openai-completions'>).compat
  return compat?.cacheControlFormat===undefined
    &&compat?.supportsOpenAIGrammarTools!==true&&compat?.zaiToolStream!==true
    &&compat?.requiresToolResultName!==true&&model.samplingParams===undefined&&model.samplingParamsByThinkingLevel===undefined
}

/** Material must preserve text and cannot cause the SDK to synthesize missing
 * tool results by interrupting an open assistant/tool transaction. */
function assertMaterialPlacement(options:GenerateOptions):{hasMaterial:boolean;hasSystem:boolean} {
  const pending=new Set<string>()
  let hasMaterial=false
  let hasSystem=false
  for(const message of options.messages){
    if(message.source?.kind==='request-material'){
      hasMaterial=true
      if(message.role==='system')hasSystem=true
      const block=message.content[0]
      if(pending.size!==0||message.content.length!==1
        ||block?.type!=='text'||!block.text.trim()||!block.text.isWellFormed()){
        throw new LlmError('pi-ai cannot preserve this request-only text placement',
          'REQUEST_MATERIAL_ROLE_POSITION_UNSUPPORTED')
      }
      continue
    }
    if(message.role==='assistant'){
      pending.clear()
      for(const block of message.content)if(block.type==='tool-call')pending.add(String(block.id))
    }else if(message.role==='tool')pending.delete(String(message.toolCallId))
    else if(message.role==='user')pending.clear()
  }
  return {hasMaterial,hasSystem}
}
/** One resolution's frozen view: the profiles and the collection built from them. */
interface PiAiSnapshot {
  /** The resolved profiles this collection was built from, used as its identity. */
  profiles: ReadonlyMap<string, ResolvedPiAiProviderProfile>
  /** Providers for exactly those profiles; never mutated once published. */
  models: Models
}

/** Constructor options for {@link PiAiAdapter}: the two resolution hooks the plugin owns. */
export interface PiAiAdapterOptions {
  /** Provider-lifetime HTTP transport supplied by the owning plugin. */
  fetch?: typeof globalThis.fetch
  /** Current validated profiles by provider route; called once per operation. */
  profiles: () => ReadonlyMap<string, ResolvedPiAiProviderProfile>
  /**
   * Resolve the credential for one already-resolved profile; called once per
   * stream call and frozen for that call, and by `listModels`, which offers no
   * models while it throws `MISSING_CREDENTIAL`. `undefined` defers to the route's own
   * pi-ai auth, which for an installed catalog route is its provider-native
   * ambient discovery; the plugin allows that only for a profile naming no
   * credential at all, because a named reference that misses throws `LlmError`
   * `MISSING_CREDENTIAL` rather than falling back.
   */
  resolveApiKey: (provider: string, profile: ResolvedPiAiProviderProfile) => Promise<string | undefined>
  /**
   * How every collection this adapter builds resolves auth the request-level
   * `apiKey` override does not cover. Required rather than optional: a
   * collection built without them gets pi-ai's in-memory default store, which
   * is empty at every boot and discarded on every configuration change, so a
   * route whose only method is a login would report itself unconfigured on
   * every request no matter how often the human signed in.
   */
  auth: PiAiAuthInjection
  /**
   * Synchronously prepare this call's headers before SDK dispatch. The input
   * contains a fresh copy of profile headers; attribution is enforced afterward.
   * Omission preserves profile headers. Throws fail the call with REQUEST_HEADERS
   * before inference I/O. Do not retain or mutate headers after returning.
   * Non-TypeError messages become public diagnostics and must exclude secrets;
   * TypeError details and non-Error values are replaced with safe guidance.
   * @param request - immutable routing metadata from the prepared call.
   * @param headers - request-owned headers initialized from the profile.
   * @returns headers to pass to pi-ai after applying Harness attribution.
   */
  prepareHeaders?: (request: PiAiRequestHeaderContext, headers: Headers) => Headers
  /** Resolve the optional durable attachment service at request time. */
  resolveAttachments?: () => AttachmentStore | undefined
  /** Bridge one attachment reference into the current model-tool execution world. */
  resolveImageAccess?: (attachments: AttachmentStore, ref: ImageAttachmentRef) => ImageAttachmentAccess | undefined
  /**
   * Observe one assistant history message degrading to provider-neutral
   * conversion because its stored replay state is unusable by this build.
   */
  onReplayDegrade?: (detail: { provider: string; model: string; reason: string }) => void
  /**
   * Observe one request that sent replayed assistant messages without their
   * signed Anthropic thinking because the request prefix changed or was never
   * recorded. Stale messages stay omitted, so later requests of the
   * conversation report them again.
   */
  onThinkingOmitted?: (detail: { provider: string; model: string; count: number }) => void
}

/** The two auth injectables a pi-ai collection is built with. */
export interface PiAiAuthInjection {
  /** Durable storage for credentials pi-ai itself writes: logins, and the refreshes it runs under its own lock. */
  credentials: CredentialStore
  /** Ambient lookups a provider performs while resolving its own auth. */
  authContext: AuthContext
}

/** Copy profile stream knobs into pi-ai's common option vocabulary. */
function profileOptions(
  profile: ResolvedPiAiProviderProfile,
  reasoning: ModelThinkingLevel | undefined,
  apiKey: string | undefined,
): SimpleStreamOptions {
  const enabledReasoning: ThinkingLevel | undefined = reasoning === 'off' ? undefined : reasoning
  return {
    ...apiKey === undefined ? {} : { apiKey },
    ...enabledReasoning === undefined ? {} : { reasoning: enabledReasoning },
    ...profile.thinkingBudgets === undefined ? {} : { thinkingBudgets: profile.thinkingBudgets },
    ...profile.cacheRetention === undefined ? {} : { cacheRetention: profile.cacheRetention },
    ...profile.transport === undefined ? {} : { transport: profile.transport },
    ...profile.timeoutMs === undefined ? {} : { timeoutMs: profile.timeoutMs },
    ...profile.websocketConnectTimeoutMs === undefined ? {} : { websocketConnectTimeoutMs: profile.websocketConnectTimeoutMs },
    // The agent recovery layer owns visible attempts; one adapter call is one SDK attempt.
    maxRetries: 0,
  }
}

/**
 * The profile default this exact model can actually take, for DESCRIBING it.
 * A configured level the model does not support yields none rather than
 * throwing: `resolveModel` builds the model catalog, and a catalog that fails
 * takes its whole provider out of every picker — so one mis-set profile field
 * would hide every model on the route, including the ones that support the
 * level. The request path still refuses, which is where a bad configuration
 * belongs: describing what a model can do must not fail because a deployment
 * asked it for something it cannot.
 * @param model - the resolved model descriptor.
 * @param effort - the profile's configured level.
 * @returns the level when this model supports it, otherwise undefined.
 */
function describableReasoningLevel(
  model: Model<Api>,
  effort: ReasoningEffortIdType | ModelThinkingLevel,
): ModelThinkingLevel | undefined {
  return getSupportedThinkingLevels(model).some(level => level === effort)
    ? effort as ModelThinkingLevel
    : undefined
}

/**
 * The level a request that names no effort runs at, when the profile
 * configures none. pi-ai has no level for "the provider's own default": it
 * treats a request without an effort as `off`, and each protocol decides what
 * that sends, as the profile's `reasoningEfforts` field documents. A model
 * without `off` has no such level to report and so has no default.
 * @param model - the resolved model descriptor.
 * @returns `off` when this model supports it, otherwise undefined.
 */
function impliedReasoningLevel(model: Model<Api>): ModelThinkingLevel | undefined {
  return getSupportedThinkingLevels(model).find(level => level === 'off')
}

/** Validate an explicit Harness/profile effort without invoking pi-ai's clamp. */
function resolveReasoningLevel(
  model: Model<Api>,
  effort: ReasoningEffortIdType | ModelThinkingLevel | undefined,
): ModelThinkingLevel | undefined {
  if (effort === undefined) return undefined
  const supported = getSupportedThinkingLevels(model)
  if (supported.some(level => level === effort)) return effort as ModelThinkingLevel
  throw new LlmError(
    `pi-ai provider "${model.provider}" model "${model.id}" does not support reasoning effort "${effort}"`,
    'UNSUPPORTED_REASONING_EFFORT',
  )
}

/**
 * Selectable reasoning efforts for one model, or nothing at all.
 *
 * A model that carries no reasoning metadata — every hand-declared one, and
 * every catalog model pi-ai marks as non-reasoning — is reported by pi-ai as
 * supporting the single level `off`. Passing that through would offer a control
 * that cannot do what it says: `off` is translated to *omitting* the reasoning
 * option, which for such a model is byte-for-byte the same request as naming no
 * effort — so a provider whose own default is to think would keep thinking with
 * `off` selected. Omitting `reasoning` entirely is the seam's way of saying the
 * capability is unavailable, which leaves the surface offering only the
 * provider's default.
 * @param model - the resolved model descriptor.
 * @param defaultLevel - the profile's configured effort, or the level a request that names none runs at.
 * @returns the `reasoning` field, or an empty object when none can be offered.
 */
function reasoningInfo(
  model: Model<Api>,
  defaultLevel: ModelThinkingLevel | undefined,
): Pick<LlmResolvedModelInfo, 'reasoning'> | Record<string, never> {
  if (!model.reasoning) return {}
  const levels = getSupportedThinkingLevels(model)
  return {
    reasoning: {
      efforts: levels.map(level => ({
        id: brandString<ReasoningEffortIdType>(level),
        name: `${level.charAt(0).toUpperCase()}${level.slice(1)}`,
      })),
      ...defaultLevel === undefined ? {} : { defaultEffort: brandString<ReasoningEffortIdType>(defaultLevel) },
    },
  }
}

/** Native header TypeErrors can echo credentials; other plugin errors own their public message. */
function requestHeaderDiagnostic(error: unknown): string {
  if (error instanceof TypeError) {
    return 'TypeError during header preparation; check the contributing plugin\'s header names, values, and configuration'
  }
  return error instanceof Error
    ? error.message
    : 'the contributing plugin threw a non-Error value; throw an Error with a safe diagnostic'
}

/** Prepare request-owned headers without allowing contributors to replace attribution. */
function requestHeaders(
  configured: Readonly<Record<string, string>> | undefined,
  options: GenerateOptions<string>,
  baseURL: string,
  prepare: PiAiAdapterOptions['prepareHeaders'],
): Record<string, string> {
  try {
    const initial = new Headers()
    // Profile aliases overwrite case-insensitively; the Headers constructor appends them.
    for (const [name, value] of Object.entries(configured ?? {})) initial.set(name, value)
    const request: PiAiRequestHeaderContext = Object.freeze({
      provider: options.provider,
      model: options.model,
      baseURL,
      ...options.sessionId === undefined ? {} : { sessionId: options.sessionId },
      ...options.purpose === undefined ? {} : { purpose: options.purpose },
    })
    const headers = prepare === undefined ? initial : prepare(request, initial)
    for (const [name, value] of Object.entries(attributionHeaders())) headers.set(name, value)
    return Object.fromEntries(headers)
  } catch (error) {
    throw new LlmError(
      `pi-ai request header preparation failed for provider "${options.provider}": ${requestHeaderDiagnostic(error)}`,
      'REQUEST_HEADERS', { cause: error },
    )
  }
}

/**
 * pi-ai-backed multi-provider adapter. Each operation reads the current
 * profiles, so a configuration change reaches the next request without a
 * restart; model descriptors come from the collection those profiles built.
 */
export class PiAiAdapter extends LlmAdapter {
  private snapshot: PiAiSnapshot | undefined

  constructor(private readonly config: PiAiAdapterOptions) {
    super()
  }

  override imageRequestPricing(provider: string, model: string): LlmImageRequestPricing | undefined {
    const snapshot = this.current()
    const selected = snapshot.models.getModel(provider, model)
    if (selected === undefined) return undefined
    if (!selected.input.includes('image')) {
      return { priceImages: images => images.map(({ attachment }) => ({ visualTokens: 0, text: textOnlyImageText(attachment) })) }
    }
    const budget = resolveImageRequestBudget(selected, this.profileOf(snapshot, provider))
    // pi-ai counts image occurrences independently of their encoded bytes.
    const visualTokens = estimateTextAndImageContentTokens([{ type: 'image', mimeType: 'image/png', data: '' }])
    return {
      priceImages: (images) => {
        const attachments = this.config.resolveAttachments?.()
        return images.map(({ attachment, offloaded }) => {
          const access = attachments === undefined ? undefined : this.config.resolveImageAccess?.(attachments, attachment)
          if (offloaded) return { visualTokens: 0, text: offloadedImageText(attachment, access) }
          const target = requestImageTarget(attachment, budget)
          return { visualTokens, text: requestImageHandleText(attachment, target, access) }
        })
      },
    }
  }

  override imageRequestTarget(provider: string, model: string, image: ImageAttachmentRef) {
    const snapshot = this.current()
    const selected = this.modelOf(snapshot, provider, model)
    const profile = this.profileOf(snapshot, provider)
    return requestImageTarget(image, resolveImageRequestBudget(selected, profile))
  }

  /**
   * The snapshot for the current profiles. Resolution memoizes its result, so
   * an unchanged configuration is recognized by identity; a changed one gets a
   * brand-new collection, leaving any snapshot an operation already captured
   * untouched for as long as that operation holds it.
   */
  private current(): PiAiSnapshot {
    const profiles = this.config.profiles()
    if (this.snapshot?.profiles === profiles) return this.snapshot
    const models: MutableModels = createModels(this.config.auth)
    for (const profile of profiles.values()) {
      if (profile.piProvider !== undefined) models.setProvider(profile.piProvider)
    }
    this.snapshot = { profiles, models }
    return this.snapshot
  }

  /** The profile for one route within one snapshot, or the not-owned failure. */
  private profileOf(snapshot: PiAiSnapshot, provider: string): ResolvedPiAiProviderProfile {
    const profile = snapshot.profiles.get(provider)
    if (profile === undefined) {
      throw new LlmError(`pi-ai adapter does not own provider "${provider}"`, 'NO_ADAPTER')
    }
    return profile
  }

  /** The configured descriptor for one exact route/model pair within one snapshot. */
  private modelOf(snapshot: PiAiSnapshot, provider: string, model: string): Model<Api> {
    const profile = this.profileOf(snapshot, provider)
    const failure = profile.modelErrors.get(model)
      ?? (profile.piProvider === undefined ? profile.catalogError : undefined)
    if (failure !== undefined) throw new LlmError(failure, 'INVALID_CONFIG')
    const resolved = snapshot.models.getModel(provider, model)
    if (resolved === undefined) {
      throw new LlmError(`pi-ai provider "${provider}" has no configured model "${model}"`, 'UNKNOWN_MODEL')
    }
    return resolved
  }

  override providerInfo(provider: string): LlmProviderInfo {
    // The configured name, not the route key: `displayName` exists so a
    // deployment can label a route, and a label only the configuration surface
    // reads would leave every selector showing the raw key.
    return { id: provider, name: this.current().profiles.get(provider)?.displayName ?? provider }
  }

  override providerRetryPolicy(provider: string): ResolvedRetryPolicy | undefined {
    return this.current().profiles.get(provider)?.retryPolicy
  }

  override listModels(provider: string): Promise<readonly LlmModelInfo[]> {
    return Promise.resolve().then(async () => {
      const snapshot = this.current()
      const profile = this.profileOf(snapshot, provider)
      try { await this.config.resolveApiKey(provider, profile) }
      catch (error) {
        // A route whose named key does not resolve cannot serve a request, so it offers no models until the key is stored.
        if (error instanceof LlmError && error.code === 'MISSING_CREDENTIAL') return []
        throw error
      }
      return snapshot.models.getModels(provider).map(model => ({
        provider,
        id: model.id,
        name: model.name,
        inputModalities: [...model.input],
      }))
    })
  }

  override resolveModel(
    provider: string,
    model: string,
    _signal?: AbortSignal,
  ): Promise<LlmResolvedModelInfo> {
    return Promise.resolve().then(() => {
      const snapshot = this.current()
      return this.modelInfo(snapshot, provider, model)
    })
  }

  private async modelInfo(snapshot: PiAiSnapshot, provider: string, model: string, preparing=false):Promise<LlmResolvedModelInfo> {
    const profile = this.profileOf(snapshot, provider)
    const resolvedModel = this.modelOf(snapshot, provider, model)
    // A configured level this model cannot take describes as no default, so
    // the request path still refuses it instead of running at `off`.
    const defaultLevel = profile.reasoning === undefined
      ? impliedReasoningLevel(resolvedModel)
      : describableReasoningLevel(resolvedModel, profile.reasoning)
    // Only a cap the deployment configured is a request default; the
    // catalog's `maxTokens` sizes the model and stops there.
    const configuredMaxTokens = profile.configuredMaxTokens.get(model)
    const ordered=await this.orderedModelSupported(profile,resolvedModel)
    const materialText=profile.requestMaterialSerialization===undefined
      ?supportsRequestMaterialText(profile,resolvedModel):ordered
    return {
      provider,
      id: model,
      name: resolvedModel.name,
      inputModalities: [...resolvedModel.input],
      context: { contextWindow: resolvedModel.contextWindow },
      // Catalog enumeration does not need the SDK's sampling compatibility resolution.
      ...preparing?{requestSampling:await requestSampling(profile,resolvedModel)}:{},
      requestMaterialText:{schemaVersion:1,
        user:materialText?'role-and-position':'unsupported',
        assistant:materialText?'role-and-position':'unsupported',
        systemAtDepth:(profile.requestMaterialSerialization===undefined?supportsSystemAtDepth(resolvedModel):ordered)
          ?'role-and-position':'unsupported'},
      ...configuredMaxTokens === undefined ? {} : { defaultMaxTokens: configuredMaxTokens },
      ...reasoningInfo(resolvedModel, defaultLevel),
      ...ordered ? {} : conversationUpdates(resolvedModel),
    }
  }

  override async prepareCall(provider: string, model: string, _signal?: AbortSignal): Promise<PreparedAdapterCall> {
    const snapshot = this.current()
    return {
      model: await this.modelInfo(snapshot, provider, model, true),
      stream: options => this.streamWithSnapshot(options, snapshot),
    }
  }

  stream(options: GenerateOptions): AsyncIterable<StreamChunk> {
    return this.streamWithSnapshot(options, this.current())
  }

  private async * streamWithSnapshot(
    options: GenerateOptions,
    snapshot: PiAiSnapshot,
  ): AsyncIterable<StreamChunk> {
    // One capture per stream call, taken before any await: the profile, the
    // model descriptor, and the collection all come from the same immutable
    // snapshot, and the credential freezes with them. A configuration change
    // mid-request builds a separate snapshot, so this request finishes under
    // the one it started with and the next call picks up the new one.
    const profile = this.profileOf(snapshot, options.provider)
    const model = this.modelOf(snapshot, options.provider, options.model)
    if(model.api==='google-generative-ai'||model.api==='anthropic-messages'){
      for(const field of ['toolChoice','responseFormat','stop'] as const){
        if(options[field]!==undefined)throw new LlmError(
          `llm-pi-ai has no typed ${field} mapping for API "${model.api}"`,
          field==='stop'?'UNSUPPORTED_OPTION':'UNIMPLEMENTED_OPTION')
      }
    }else if(model.api!=='openai-completions'&&model.api!=='openai-responses'){
      for(const field of ['topP','topK','frequencyPenalty','presencePenalty','toolChoice','responseFormat','stop'] as const){
        if(options[field]!==undefined){
          const code=field==='topK'||field==='stop'?'UNSUPPORTED_OPTION':'UNIMPLEMENTED_OPTION'
          throw new LlmError(`llm-pi-ai has no typed ${field} mapping for API "${model.api}"`,code)
        }
      }
    }
    const ordered=profile.requestMaterialSerialization!==undefined
    const supported=ordered?await this.orderedModelSupported(profile,model):supportsRequestMaterialText(profile,model)
    if(ordered&&!supported){
      throw new LlmError('ordered chat material is unsupported by this captured route',
        'REQUEST_MATERIAL_ROLE_POSITION_UNSUPPORTED')
    }
    const {hasMaterial,hasSystem}=assertMaterialPlacement(options)
    // Even an empty insertion delta has a live material owner and residual
    // section changes.
    const guardedTransport=hasMaterial||supported
    const usesNativeTransport = model.api === 'google-vertex'
    const transportFetch=this.config.fetch ?? globalThis.fetch
    const assertCurrent=():void=>{
      options.signal?.throwIfAborted()
      assertAgentLoopRequestCurrent(options)
    }
    if(guardedTransport)assertCurrent()
    const updates = conversationUpdates(model)
    // pi-ai collapses Anthropic tool updates without an initially active declaration.
    const tools = options.tools ?? []
    const needsPlaceholder = model.api === 'anthropic-messages' && updates.toolUpdate === 'in-history'
      && tools.every(tool => tool.deferLoading === true)
      && options.messages.some(message => message.role === 'developer'
        && message.content.some(block => block.type === 'tool-addition' || block.type === 'tool-removal'))
    const request = needsPlaceholder
      ? { ...options, tools: [ANTHROPIC_TOOL_UPDATE_PLACEHOLDER, ...tools] }
      : options
    const reasoning = resolveReasoningLevel(
      model,
      options.reasoningEffort ?? profile.reasoning,
    )
    const apiKey = await this.config.resolveApiKey(options.provider, profile)
    if(guardedTransport)assertCurrent()

    const consumer = new AbortController()
    const upstream = options.signal === undefined
      ? consumer.signal
      : AbortSignal.any([options.signal, consumer.signal])
    const streamIdleTimeoutMs = profile.streamIdleTimeoutMs
    using watchdog = idleWatchdog(upstream, streamIdleTimeoutMs, 'LLM_STREAM_IDLE_TIMEOUT')

    try {
      const containsImage = options.messages.some(message => contentHasImage(message.content))
      if (containsImage && !model.input.includes('image')) {
        throw new LlmError(`pi-ai model "${model.id}" does not support image input`, 'UNSUPPORTED_CONTENT')
      }
      const attachments = containsImage ? this.config.resolveAttachments?.() : undefined
      if (containsImage && attachments === undefined) {
        throw new LlmError('pi-ai image input requires the durable attachment service', 'UNSUPPORTED_CONTENT')
      }
      const onReplayDegrade = (reason: string): void => {
        this.config.onReplayDegrade?.({ provider: options.provider, model: options.model, reason })
      }
      const imageContext: PiImageRequestContext | undefined = attachments === undefined ? undefined : {
        attachments,
        resolveImageAccess: ref => this.config.resolveImageAccess?.(attachments, ref),
        maxRequestImageBytes: profile.maxRequestImageBytes,
        maxRequestImages: profile.maxRequestImages,
        imageOffloadCountQuantum: profile.imageOffloadCountQuantum,
        requestImagePolicy: resolveImageRequestBudget(model, profile),
      }
      const systemMode = hasSystem ? requestSystemMode(model.api) : undefined
      const midConversation = updates.systemPromptUpdate === 'in-history'
      const prefixDigests: PrefixDigests = new Map()
      let converted = ordered ? undefined : imageContext === undefined
        ? toPiContext(request, undefined, onReplayDegrade, midConversation, prefixDigests, systemMode)
        : await toPiContext({ ...request, signal: watchdog.signal }, imageContext, onReplayDegrade, midConversation, prefixDigests, systemMode)
      if (converted && hasSystem && model.api === 'anthropic-messages') {
        converted = anthropicRequestSystemMessages(converted, supportsSystemAtDepth(model))
      }
      const markers = converted?.requestSystemMessages
      const manualThinking = model.reasoning && reasoning !== undefined && reasoning !== 'off'
        && (model as Model<'anthropic-messages'>).compat?.forceAdaptiveThinking !== true
      const bound = converted && bindThinkingToPrefix(converted, model.api, prefixDigests, manualThinking, (count) => {
        this.config.onThinkingOmitted?.({ provider: options.provider, model: options.model, count })
      })
      const context = bound?.context
      const orderedInput=!ordered?undefined:profile.requestMaterialSerialization==='ordered-chat-v2'
        ?await toOrderedCompletionsInputV2({...options,signal:watchdog.signal},imageContext,onReplayDegrade)
        :await toOrderedCompletionsInputV1({...options,signal:watchdog.signal},imageContext,onReplayDegrade)
      if(guardedTransport)assertCurrent()
      let payloadReady=markers===undefined
      let lastResponse: ProviderResponse | undefined
      // SDK auth, lazy API loading and payload hooks may await afterwards.
      // Each HTTP delegation checks the same owner immediately before fetch.
      const guardedTransportFetch:typeof globalThis.fetch=(input,init)=>{
        if(guardedTransport)assertCurrent()
        watchdog.signal.throwIfAborted()
        if(!payloadReady)throw new LlmError('The provider has no history payload projection',
          'REQUEST_MATERIAL_SERIALIZATION_UNAVAILABLE')
        return transportFetch(input, init).then(result => {
          // Some SDK paths only invoke onResponse for successful requests.
          if (!result.ok) lastResponse = { status: result.status, headers: Object.fromEntries(result.headers) }
          return result
        })
      }
      const streamOptions:OpenAICompletionsSimpleOptions={
        ...profileOptions(profile, reasoning, apiKey),
        // Vertex's SDK owns HTTP (including ADC). Keep the current-request
        // check at its payload hook and pass the same watchdog signal below.
        ...usesNativeTransport ? {} : { fetch: guardedTransportFetch },
        onResponse: (response) => { lastResponse = response },
        ...ordered||!(hasMaterial||usesNativeTransport&&guardedTransport)?{}:{onPayload:(payload:unknown)=>{
          assertCurrent()
          watchdog.signal.throwIfAborted()
          if(!markers||(systemMode!=='messages'&&systemMode!=='input'))return undefined
          const result=positionRequestSystemMessages(payload,markers,systemMode)
          payloadReady=true
          return result
        }},
        ...options.temperature === undefined ? {} : { temperature: options.temperature },
        ...options.maxTokens === undefined ? {} : { maxTokens: options.maxTokens },
        ...options.topP===undefined?{}:{topP:options.topP},
        ...options.topK===undefined?{}:{topK:options.topK},
        ...options.frequencyPenalty===undefined?{}:{frequencyPenalty:options.frequencyPenalty},
        ...options.presencePenalty===undefined?{}:{presencePenalty:options.presencePenalty},
        ...options.toolChoice===undefined?{}:{toolChoice:options.toolChoice},
        ...options.responseFormat===undefined?{}:{responseFormat:options.responseFormat},
        ...options.stop===undefined?{}:{stop:options.stop},
        ...options.sessionId === undefined ? {} : { sessionId: String(options.sessionId) },
        signal: watchdog.signal,
        headers: requestHeaders(profile.headers, options, model.baseUrl, this.config.prepareHeaders),
      }
      const providerOptions:OpenAICompletionsSimpleOptions|OpenAIResponsesSimpleOptions=model.api==='openai-responses'
        ?{...streamOptions,toolChoice:typeof options.toolChoice==='object'
          ?{type:'function',name:options.toolChoice.function.name}:options.toolChoice}
        :streamOptions
      const events=orderedInput===undefined
        // Models forwards these options unchanged. Its upstream simple type
        // only names auto/none; the owned protocol entries handle the wider
        // typed choice without bypassing Models' real credential resolution.
        ?snapshot.models.streamSimple(model,markers===undefined?context as NonNullable<typeof context>:
          {messages:context!.messages,systemPrompt:context!.systemPrompt,tools:context!.tools},providerOptions as SimpleStreamOptions)
        :await this.orderedStream(model,orderedInput,streamOptions,apiKey,assertCurrent)
      const chunks = toStreamChunks(events, model.contextWindow, options.signal, model.id, bound?.digest, () => lastResponse)
      const iterator = chunks[Symbol.asyncIterator]()
      let exhausted = false
      try {
        while (true) {
          const result = await watchdog.next(iterator)
          const timeout = timeoutOf(watchdog.signal, 'LLM_STREAM_IDLE_TIMEOUT')
          if (timeout !== undefined) throw timeout
          if (result.done) {
            exhausted = true
            return
          }
          const chunk=result.value
          if(hasMaterial&&chunk.type==='finish'&&chunk.reason.kind==='error'
            &&isRequestMaterialRoleRejection(lastResponse?.status,chunk.reason.failure.message)){
            yield {...chunk,reason:{...chunk.reason,failure:{...chunk.reason.failure,code:REQUEST_MATERIAL_ROLE_POSITION_REJECTED}}}
          }else yield chunk
        }
      } finally {
        if (!exhausted) {
          consumer.abort('pi-ai stream consumer stopped')
          // A demand the deadline abandoned can stay pending forever, and this
          // generator queues its return behind it; the abort above owns SDK termination.
          /* v8 ignore next -- the detached drain only rejects while unwinding an abandoned stream. */
          void iterator.return(undefined).catch(() => {})
        }
      }
    } catch (error: unknown) {
      if (timeoutOf(watchdog.signal, 'LLM_STREAM_IDLE_TIMEOUT') !== undefined) {
        throw new LlmError(`pi-ai stream idle timeout after ${streamIdleTimeoutMs}ms`, 'TIMEOUT', { cause: error })
      }
      if (options.signal?.aborted) {
        throw new LlmError('pi-ai request aborted by caller', 'ABORTED', { cause: error })
      }
      throw error
    } finally {
      consumer.abort('pi-ai stream consumer stopped')
    }
  }

  /** The same captured route and credential reach the owned ordered entry.
   * Lazy import cannot revoke the final guard or select another profile. */
  private async orderedStream(model:Model<Api>,input:OrderedCompletionsInputV1|OrderedCompletionsInputV2,
    options:OpenAICompletionsSimpleOptions,apiKey:string|undefined,assertCurrent:()=>void){
    if(model.api!=='openai-completions'||apiKey===undefined||!apiKey.trim()){
      throw new LlmError('ordered chat requires its resolved credential','MISSING_CREDENTIAL')
    }
    const {streamOrderedCompletions,streamOrderedCompletionsV2}=await import('dsh-nexttavern-pi-ai/api/openai-completions')
    assertCurrent()
    const {reasoning:_reasoning,thinkingBudgets:_budgets,...ordinary}=options
    const boundaries=input.messages.map(message=>({key:message.key,role:message.role}))
    const onOrderedTrace=(receipt:OrderedCompletionsTraceReceiptV1|OrderedCompletionsTraceReceiptV2):void=>{
      assertCurrent()
      if(receipt.schemaVersion!==input.schemaVersion
        ||receipt.encoding!==`nexttavern-ordered-chat-completions-trace-v${input.schemaVersion}`
        ||![receipt.inputSha256,receipt.wireSha256,receipt.traceSha256].every(value=>/^[a-f0-9]{64}$/.test(value))
        ||receipt.trace.length!==boundaries.length||receipt.trace.some((row,index)=>{
          const expected=boundaries[index]
          return !expected||row.inputKey!==expected.key||row.inputRole!==expected.role
            ||row.wireIndices.length!==1||row.wireIndices[0]!==index
        })){
        throw new LlmError('ordered SDK trace differs from the captured request boundaries','REQUEST_MATERIAL_WIRE_TRACE_INVALID')
      }
    }
    if(input.schemaVersion===2){
      return streamOrderedCompletionsV2(model as Model<'openai-completions'>,input,
        {...ordinary,apiKey,maxRetries:0,reasoningEffort:options.reasoning as 'high'|'max',onOrderedTrace})
    }
    return streamOrderedCompletions(model as Model<'openai-completions'>,input,
      {...ordinary,apiKey,maxRetries:0,onOrderedTrace})
  }

  /** Actual effective SDK defaults participate in the same captured model
   * capability used by dispatch; URL/provider heuristics are not re-guessed. */
  private async orderedModelSupported(profile:ResolvedPiAiProviderProfile,model:Model<Api>):Promise<boolean> {
    if(!supportsOrderedMaterial(profile,model)||model.api!=='openai-completions')return false
    const {supportsOrderedCompletionsModelV1,supportsOrderedCompletionsModelV2}=await import('dsh-nexttavern-pi-ai/api/openai-completions')
    return profile.requestMaterialSerialization==='ordered-chat-v2'
      ?supportsOrderedCompletionsModelV2(model as Model<'openai-completions'>)
      :supportsOrderedCompletionsModelV1(model as Model<'openai-completions'>)
  }
}
