// Generated from runtime/alpha3/compat/llm-pi-ai/src/config.ts; edit the TypeScript source.
import z from '@deepseek-ai/schemastery';
import { credentialRef } from '@deepseek-ai/dsh-credentials';
import { MAX_TIMER_DELAY_MS } from '@deepseek-ai/dsh-timeout';
import { resolveRetryPolicy, RetryPolicySchema } from 'dsh-nexttavern-native-llm';
import { deepEqualJson } from '@deepseek-ai/dsh-util-values';
import { CACHE_CONTROL_FORMATS, CHAT_TEMPLATE_VARS, GOOGLE_THINKING_CONFIGS, MAX_TOKENS_FIELDS, MODALITIES, PiAiCatalogError, PROMPT_CACHE_KEY_MODES, resolveRouteModels, SUPPORTED_THINKING_FORMATS, THINKING_LEVELS, THINKING_TOKEN_BUDGET_FIELDS, } from './catalog.js';
import { buildProvider, supportedProtocols } from './provider.js';
/** Default maximum idle interval while an adapter stream read is outstanding. */
export const DEFAULT_STREAM_IDLE_TIMEOUT_MS = 300_000;
/**
 * Default cap on aggregate base64 image payload, excluding text, tools, and
 * JSON overhead. Retained image count depends on actual encoded sizes;
 * per-image catalog targets do not raise this cap. Deployments keep it below
 * the gateway's complete request-size limit to leave room for other content.
 */
export const DEFAULT_MAX_REQUEST_IMAGE_BYTES = 20 * 1024 * 1024;
/**
 * Default request-level bound on retained image occurrences: Azure OpenAI's
 * documented limit of 50 images per GPT-4o and GPT-4.1 request
 * (https://learn.microsoft.com/azure/foundry/openai/quotas-limits). Routes
 * whose provider accepts more images raise it.
 */
export const DEFAULT_MAX_REQUEST_IMAGES = 50;
/**
 * Default number of oldest occurrences one count overflow offloads, so a
 * saturated route rewrites its request prefix once per ten new images rather
 * than once per image.
 */
export const DEFAULT_IMAGE_OFFLOAD_COUNT_QUANTUM = 10;
/** Number of equal image allocations used to derive the default hard per-image byte limit. */
export const DEFAULT_REQUEST_IMAGE_BUDGET_COUNT = 20;
/** Matches the attachment normalizer's default total-pixel budget of 2048 × 2048 pixels. */
export const DEFAULT_REQUEST_IMAGE_PIXEL_BUDGET = 2048 * 2048;
/** Maximum image width in pixels when neither the route nor the catalog specifies it. */
export const DEFAULT_REQUEST_IMAGE_MAX_WIDTH = 2000;
/** Maximum image height in pixels when neither the route nor the catalog specifies it. */
export const DEFAULT_REQUEST_IMAGE_MAX_HEIGHT = 2000;
/** Fallback hard per-image byte cap when the catalog declares none, before sharing the aggregate budget. */
export const DEFAULT_REQUEST_IMAGE_MAX_BYTES = 1024 * 1024;
/** Context capacity assumed for a model neither configuration nor the catalog sizes. */
export const DEFAULT_CONTEXT_WINDOW = 1_000_000;
/** Output capability assumed for a model neither configuration nor the catalog sizes. */
export const DEFAULT_MAX_TOKENS = 128_000;
/**
 * Modalities assumed for a model neither configuration nor the catalog
 * declares. Text is the floor every supported protocol certainly carries, so
 * this is the absence of a declaration rather than a guess at the endpoint:
 * nothing can interrogate a gateway for its modalities, and the two wrong
 * answers do not cost the same. Under-claiming refuses the image before it is
 * attached, naming the model. Over-claiming admits one the provider then
 * rejects mid-turn, after the message is durable, leaving the session
 * repeating a request that cannot succeed.
 */
export const DEFAULT_INPUT = ['text'];
const thinkingBudgets = z.object({
    minimal: z.number(),
    low: z.number(),
    medium: z.number(),
    high: z.number(),
});
/**
 * One `chat_template_kwargs` or `chat_template_args` value. The `$var` member
 * is pi-ai's placeholder for a value dispatch fills from the request's
 * thinking state, which makes a template-driven gateway configurable without
 * restating its template.
 */
const chatTemplateKwarg = z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.const(null),
    z.object({
        $var: z.union(CHAT_TEMPLATE_VARS).required(),
        omitWhenOff: z.boolean(),
    }),
]);
const compatProfile = z.object({
    supportsStore: z.boolean(),
    supportsDeveloperRole: z.boolean(),
    supportsReasoningEffort: z.boolean(),
    supportsUsageInStreaming: z.boolean(),
    supportsFinishReason: z.boolean(),
    maxTokensField: z.union(MAX_TOKENS_FIELDS),
    requiresToolResultName: z.boolean(),
    requiresAssistantAfterToolResult: z.boolean(),
    requiresNonNullAssistantContent: z.boolean(),
    requiresToolsWithToolHistory: z.boolean(),
    requiresThinkingAsText: z.boolean(),
    requiresReasoningContentOnAssistantMessages: z.boolean(),
    thinkingFormat: z.union(SUPPORTED_THINKING_FORMATS),
    chatTemplateKwargs: z.dict(chatTemplateKwarg),
    chatTemplateArgs: z.dict(chatTemplateKwarg),
    supportsThinkingTokenBudget: z.boolean(),
    thinkingTokenBudgetField: z.union(THINKING_TOKEN_BUDGET_FIELDS),
    vllmPriority: z.number().step(1),
    supportsMaxOutputTokens: z.boolean(),
    supportsStrictMode: z.boolean(),
    thinkingConfig: z.union(GOOGLE_THINKING_CONFIGS),
    requiresToolCallId: z.boolean(),
    cacheControlFormat: z.union(CACHE_CONTROL_FORMATS),
    promptCacheKeyMode: z.union(PROMPT_CACHE_KEY_MODES),
    supportsLongCacheRetention: z.boolean(),
    supportsEagerToolInputStreaming: z.boolean(),
    supportsCacheControlOnTools: z.boolean(),
    supportsTemperature: z.boolean(),
    forceAdaptiveThinking: z.boolean(),
    allowEmptySignature: z.boolean(),
    supportsStrictTools: z.boolean(),
    supportsMessageThreads: z.boolean(),
    supportsMidConvoSystemMessages: z.boolean(),
    supportsMidConvoToolChanges: z.boolean(),
});
/**
 * The schema validates only present dictionary keys and accepts null before member checks. Resolve
 * empty values per route and model so diagnostics can identify the offending level.
 */
const reasoningEfforts = z.dict(z.union([z.string(), z.const(null)]), z.union(THINKING_LEVELS));
/** The fields a `models` entry and a `modelOverrides` value share; only the id's home differs. */
const modelFields = {
    name: z.string(),
    contextWindow: z.number().step(1).min(1),
    maxTokens: z.number().step(1).min(1),
    // No explicit default, unlike the route's `defaultInput`: schemastery
    // materializes `[]` for an absent array, and resolution reads that as "no
    // answer here" so the catalog entry below still applies.
    input: z.array(z.union(MODALITIES)),
    // The union, not a bare dict: schemastery materializes an absent dict as
    // `{}`, and absent must stay distinguishable — it means "inherit the
    // installed catalog's capability", while `false` disables reasoning.
    reasoningEfforts: z.union([z.const(false), reasoningEfforts]),
    compat: compatProfile,
};
const modelProfile = z.object({
    id: z.string().required(),
    ...modelFields,
});
/** A {@link modelProfile} whose id lives in the `modelOverrides` dict key. */
const modelOverride = z.object(modelFields);
const profile = z.object({
    apiKeyEnv: z.string().role('credential-ref'),
    displayName: z.string(),
    api: z.union(supportedProtocols()),
    requestMaterialSerialization: z.union(['ordered-chat-v1', 'ordered-chat-v2']),
    baseURL: z.string(),
    models: z.array(modelProfile),
    modelOverrides: z.dict(modelOverride),
    compat: compatProfile,
    defaultContextWindow: z.number().step(1).min(1).default(DEFAULT_CONTEXT_WINDOW),
    defaultMaxTokens: z.number().step(1).min(1).default(DEFAULT_MAX_TOKENS),
    defaultInput: z.array(z.union(MODALITIES)).default([...DEFAULT_INPUT]),
    headers: z.dict(z.string()),
    reasoning: z.union(THINKING_LEVELS),
    // A missing object must stay absent: an empty budget object is still an
    // explicit request option and is outside ordered nonreasoning material.
    thinkingBudgets: z.union([thinkingBudgets]),
    cacheRetention: z.union(['none', 'short', 'long']),
    transport: z.union(['sse', 'websocket', 'websocket-cached', 'auto']),
    timeoutMs: z.natural(),
    websocketConnectTimeoutMs: z.natural(),
    streamIdleTimeoutMs: z.number().min(Number.MIN_VALUE).max(MAX_TIMER_DELAY_MS).default(DEFAULT_STREAM_IDLE_TIMEOUT_MS),
    maxRequestImageBytes: z.number().step(1).min(1).default(DEFAULT_MAX_REQUEST_IMAGE_BYTES),
    maxRequestImages: z.number().step(1).min(1).default(DEFAULT_MAX_REQUEST_IMAGES),
    imageOffloadCountQuantum: z.number().step(1).min(1),
    requestImageBudgetCount: z.number().step(1).min(1).max(Number.MAX_SAFE_INTEGER).default(DEFAULT_REQUEST_IMAGE_BUDGET_COUNT),
    requestImagePixelBudget: z.number().step(1).min(1).default(DEFAULT_REQUEST_IMAGE_PIXEL_BUDGET),
    requestImageMaxDimension: z.number().step(1).min(1).max(Number.MAX_SAFE_INTEGER),
    requestImageMaxBytes: z.number().step(1).min(1).max(Number.MAX_SAFE_INTEGER),
    retryPolicy: RetryPolicySchema,
});
/** Runtime schema for {@link Config}. */
export const Config = z.object({
    providers: z.dict(profile).default({}).volatile(),
});
/** Field schemas of one route's profile, which an entry of the `providers` dict and a provider row share. */
const profileFields = profile.dict;
/**
 * Runtime schema of one provider row, written flat: the route key in `provider`, then the profile fields of a
 * `providers` entry. A changed profile field updates the running route in place; a changed `provider` restarts
 * the row.
 */
export const ProviderConfig = z.object({
    provider: z.string().required(),
    ...Object.fromEntries(Object.entries(profileFields).map(([field, schema]) => [field, schema.volatile()])),
});
/**
 * Read the profile a provider row configures.
 * @param config - the row's parsed config.
 * @returns the profile fields that have a value, without the route key.
 */
export function rowProfile(config) {
    return Object.fromEntries(Object.entries(config).flatMap(([field, value]) => {
        if (field === 'provider')
            return [];
        const current = Object.hasOwn(profileFields, field) ? value.get() : value;
        return current === undefined ? [] : [[field, current]];
    }));
}
/**
 * Reject new or changed provider profiles that cannot be served. Unchanged
 * stored profiles may need repair after a catalog upgrade and do not block
 * edits to another provider. Removed profiles require no catalog validation.
 * @param config - the resolved section to check.
 * @param previous - current resolved section; omission checks every provider.
 * @throws Error naming the route and configuration entry that cannot be served.
 */
export function assertServiceable(config, previous) {
    const changed = Object.fromEntries(Object.entries(config.providers ?? {}).filter(([provider, profile]) => !deepEqualJson(profile, previous?.providers?.[provider])));
    resolveProfiles(changed);
}
/** Reject removed pre-release profile fields and name their replacements. */
function rejectRemovedFields(provider, source) {
    const legacy = source;
    if ('provider' in legacy) {
        throw new Error(`llm-pi-ai: provider "${provider}" sets "provider", which moved to the providers dict key`);
    }
    if ('maxRetries' in legacy || 'maxRetryDelayMs' in legacy) {
        throw new Error(`llm-pi-ai: provider "${provider}" sets maxRetries or maxRetryDelayMs, which were removed;`
            + ' compose agent recovery with dsh-llm-retry');
    }
}
/** Reject a profile header that Fetch cannot put on a provider request. */
function assertValidHeaders(provider, headers) {
    for (const [name, value] of Object.entries(headers ?? {})) {
        try {
            new Headers([[name, value]]);
        }
        catch {
            throw new Error(`llm-pi-ai: provider "${provider}" header "${name}" is not valid for Fetch;`
                + ' use a valid HTTP field name and a single-line value representable as bytes');
        }
    }
}
/**
 * Resolve scalar defaults and materialize each route's serviceable models.
 * Deferred catalog validation retains diagnostics without deleting configured
 * routes. An omitted dict resolves to the empty, dormant route set.
 * @param providers - configured provider profiles keyed by route.
 * @param validation - writes require a complete catalog; stored reads retain catalog diagnostics.
 * @returns validated profiles in configuration order.
 */
export function resolveProfiles(providers, validation = 'strict') {
    if (Array.isArray(providers)) {
        throw new Error('llm-pi-ai: providers is now a dict keyed by provider route, not an array of profiles');
    }
    const entries = Object.entries(providers ?? {});
    const resolved = new Map();
    for (const [provider, source] of entries) {
        rejectRemovedFields(provider, source);
        if (source.requestMaterialSerialization !== undefined
            && (!['ordered-chat-v1', 'ordered-chat-v2'].includes(source.requestMaterialSerialization) || source.api !== 'openai-completions'
                || source.apiKeyEnv === undefined)) {
            throw Error(`llm-pi-ai: provider "${provider}" ordered chat material requires openai-completions and a credential reference`);
        }
        if ('imageTargetBytes' in source) {
            throw new Error('llm-pi-ai: imageTargetBytes is not configurable; pi uses the effective per-image cap as the target');
        }
        if ('maxImageBytes' in source) {
            throw new Error(`llm-pi-ai: provider "${provider}" must use requestImageMaxBytes to set the per-image cap; maxImageBytes is internal`);
        }
        if (provider.length === 0)
            throw new Error('llm-pi-ai: provider names must be non-empty');
        if (source.baseURL !== undefined && source.baseURL.length === 0) {
            throw new Error(`llm-pi-ai: provider "${provider}" has an empty baseURL`);
        }
        if (source.displayName !== undefined && source.displayName.length === 0) {
            throw new Error(`llm-pi-ai: provider "${provider}" has an empty displayName`);
        }
        assertValidHeaders(provider, source.headers);
        const streamIdleTimeoutMs = source.streamIdleTimeoutMs ?? DEFAULT_STREAM_IDLE_TIMEOUT_MS;
        if (!Number.isFinite(streamIdleTimeoutMs)
            || streamIdleTimeoutMs <= 0
            || streamIdleTimeoutMs > MAX_TIMER_DELAY_MS) {
            throw new Error(`llm-pi-ai: provider "${provider}" streamIdleTimeoutMs must be a positive finite number no greater than ${MAX_TIMER_DELAY_MS}`);
        }
        const maxRequestImageBytes = source.maxRequestImageBytes ?? DEFAULT_MAX_REQUEST_IMAGE_BYTES;
        if (!Number.isSafeInteger(maxRequestImageBytes) || maxRequestImageBytes <= 0) {
            throw new Error(`llm-pi-ai: provider "${provider}" maxRequestImageBytes must be a positive integer`);
        }
        const requestImageBudgetCount = source.requestImageBudgetCount ?? DEFAULT_REQUEST_IMAGE_BUDGET_COUNT;
        if (!Number.isSafeInteger(requestImageBudgetCount) || requestImageBudgetCount <= 0) {
            throw new Error(`llm-pi-ai: provider "${provider}" requestImageBudgetCount must be a positive safe integer`);
        }
        if (requestImageBudgetCount > Math.floor(maxRequestImageBytes / 4)) {
            throw new Error(`llm-pi-ai: provider "${provider}" maxRequestImageBytes must allow four base64 bytes per requestImageBudgetCount`);
        }
        const maxRequestImages = source.maxRequestImages ?? DEFAULT_MAX_REQUEST_IMAGES;
        if (!Number.isSafeInteger(maxRequestImages) || maxRequestImages <= 0) {
            throw new Error(`llm-pi-ai: provider "${provider}" maxRequestImages must be a positive safe integer`);
        }
        const imageOffloadCountQuantum = source.imageOffloadCountQuantum ?? Math.min(DEFAULT_IMAGE_OFFLOAD_COUNT_QUANTUM, maxRequestImages);
        if (!Number.isSafeInteger(imageOffloadCountQuantum) || imageOffloadCountQuantum <= 0 || imageOffloadCountQuantum > maxRequestImages) {
            throw new Error(`llm-pi-ai: provider "${provider}" imageOffloadCountQuantum must be a positive safe integer no greater than maxRequestImages`);
        }
        const requestImagePixelBudget = source.requestImagePixelBudget ?? DEFAULT_REQUEST_IMAGE_PIXEL_BUDGET;
        if (!Number.isSafeInteger(requestImagePixelBudget) || requestImagePixelBudget <= 0) {
            throw new Error(`llm-pi-ai: provider "${provider}" requestImagePixelBudget must be a positive safe integer`);
        }
        for (const field of ['requestImageMaxDimension', 'requestImageMaxBytes']) {
            const value = source[field];
            if (value !== undefined && (!Number.isSafeInteger(value) || value <= 0)) {
                throw new Error(`llm-pi-ai: provider "${provider}" ${field} must be a positive safe integer`);
            }
        }
        // Detached from the configuration object because pi-ai types `Model.input`
        // mutable. The schema's explicit default covers an absent key, so an empty
        // list here is always one someone typed — and unlike an entry's, nothing
        // below it can answer instead — so it is refused rather than read as "no
        // answer".
        const defaultInput = [...source.defaultInput ?? DEFAULT_INPUT];
        if (defaultInput.length === 0) {
            throw new Error(`llm-pi-ai: provider "${provider}" defaultInput must name at least one modality`);
        }
        // The route key, not the installed provider's own name: the directory has
        // always shown route keys, and a catalog route must not silently rename
        // itself on every configuration surface just because it gained a profile.
        const displayName = source.displayName ?? provider;
        let catalog;
        let piProvider;
        let catalogError;
        try {
            catalog = resolveRouteModels({
                provider,
                ...source.api === undefined ? {} : { api: source.api },
                ...source.baseURL === undefined ? {} : { baseURL: source.baseURL },
                ...source.models === undefined ? {} : { models: source.models },
                ...source.modelOverrides === undefined ? {} : { modelOverrides: source.modelOverrides },
                ...source.compat === undefined ? {} : { compat: source.compat },
                defaultInput,
                defaultContextWindow: source.defaultContextWindow ?? DEFAULT_CONTEXT_WINDOW,
                defaultMaxTokens: source.defaultMaxTokens ?? DEFAULT_MAX_TOKENS,
            }, validation);
            catalogError = catalog.modelErrors.values().next().value;
            piProvider = buildProvider({
                provider,
                displayName,
                ...source.api === undefined ? {} : { api: source.api },
                ...source.baseURL === undefined ? {} : { baseURL: source.baseURL },
                models: catalog.models,
                namesCredential: source.apiKeyEnv !== undefined,
            });
        }
        catch (error) {
            if (validation === 'strict' || !(error instanceof PiAiCatalogError))
                throw error;
            catalogError ??= error.message;
        }
        const { apiKeyEnv, retryPolicy, models: _models, displayName: _displayName, requestImageMaxBytes, ...rest } = source;
        // V2 needs an enabled effort in both model defaults and the captured call.
        const reasoning = source.reasoning
            ?? (source.requestMaterialSerialization === 'ordered-chat-v2' ? 'high' : undefined);
        resolved.set(provider, {
            ...rest,
            ...reasoning === undefined ? {} : { reasoning },
            ...requestImageMaxBytes === undefined ? {} : { maxImageBytes: requestImageMaxBytes },
            provider,
            displayName,
            ...apiKeyEnv === undefined ? {} : { apiKeyEnv: credentialRef(apiKeyEnv) },
            streamIdleTimeoutMs,
            maxRequestImageBytes,
            maxRequestImages,
            imageOffloadCountQuantum,
            requestImagePixelBudget,
            requestImageBudgetCount,
            retryPolicy: resolveRetryPolicy(retryPolicy, `llm-pi-ai: provider "${provider}" retryPolicy`),
            ...rest.headers === undefined ? {} : { headers: { ...rest.headers } },
            ...rest.thinkingBudgets === undefined ? {} : { thinkingBudgets: { ...rest.thinkingBudgets } },
            configuredMaxTokens: catalog?.configuredMaxTokens ?? new Map(),
            modelErrors: catalog?.modelErrors ?? new Map(),
            ...piProvider === undefined ? {} : { piProvider },
            ...catalogError === undefined ? {} : { catalogError },
        });
    }
    return resolved;
}
