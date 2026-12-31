// Generated from runtime/alpha3/compat/pi-ai/src/api/openai-completions.ts; edit the TypeScript source.
import OpenAI from "openai";
import type { ChatCompletionMessageParam } from "openai/resources/chat/completions.js";
import type { Model, OpenAICompletionsCompat, SimpleStreamOptions, StreamFunction, StreamOptions, ThinkingBudgets } from "../types.js";
import { AssistantMessageEventStream } from "../utils/event-stream.js";
import { type TranscriptContext } from "../utils/transcript.js";
import { type OrderedCompletionsInputV1, type OrderedCompletionsInputV2, type OrderedCompletionsTraceReceiptV1, type OrderedCompletionsTraceReceiptV2 } from "./openai-ordered-input.js";
export interface OpenAICompletionsOptions extends StreamOptions {
    toolChoice?: OpenAI.Chat.Completions.ChatCompletionToolChoiceOption;
    topP?: number;
    /** This API has no declared top-k capability. Explicit requests are refused. */
    topK?: number;
    frequencyPenalty?: number;
    presencePenalty?: number;
    stop?: string[];
    responseFormat?: {
        readonly type: "json_schema";
        readonly jsonSchema: {
            readonly name: string;
            readonly description?: string;
            readonly strict?: boolean;
            readonly schema: Record<string, unknown>;
        };
    };
    reasoningEffort?: "minimal" | "low" | "medium" | "high" | "xhigh" | "max";
    /** Token budgets per thinking level. Used when `compat.thinkingTokenBudgetField` or `compat.supportsThinkingTokenBudget` is set, or by `{ "$var": "thinking.budget" }`. */
    thinkingBudgets?: ThinkingBudgets;
}
/** The owned completions serializer accepts its complete typed tool choice. */
export type OpenAICompletionsSimpleOptions = Omit<SimpleStreamOptions, "toolChoice"> & Pick<OpenAICompletionsOptions, "toolChoice" | "topP" | "topK" | "frequencyPenalty" | "presencePenalty" | "stop" | "responseFormat">;
/** The key is already resolved by the existing owning adapter. This protocol
 * entry performs no Models auth, ambient credential lookup or Native admission. */
export interface OrderedCompletionsOptionsV1 extends OpenAICompletionsOptions {
    apiKey: string;
    maxRetries: 0;
    /** Synchronous data receipt; a throw refuses transport. It grants no authority. */
    onOrderedTrace?: (receipt: OrderedCompletionsTraceReceiptV1) => void;
}
export interface OrderedCompletionsOptionsV2 extends OpenAICompletionsOptions {
    apiKey: string;
    maxRetries: 0;
    reasoningEffort: "high" | "max";
    /** Synchronous data receipt; a throw refuses transport. It grants no authority. */
    onOrderedTrace?: (receipt: OrderedCompletionsTraceReceiptV2) => void;
}
/** Adapter preparation and dispatch share this exact effective SDK model
 * predicate, including provider/baseUrl detection. It reads no credentials. */
export declare function assertOrderedCompletionsModelV1(model: Model<"openai-completions">): void;
export declare function supportsOrderedCompletionsModelV1(model: Model<"openai-completions">): boolean;
export declare function assertOrderedCompletionsModelV2(model: Model<"openai-completions">): void;
export declare function supportsOrderedCompletionsModelV2(model: Model<"openai-completions">): boolean;
export interface ConvertCompletionsMessagesOptions {
    grammarToolInputProperties?: ReadonlyMap<string, string>;
}
type ResolvedOpenAICompletionsCompat = Omit<Required<OpenAICompletionsCompat>, "cacheControlFormat" | "supportsThinkingTokenBudget" | "promptCacheKeyMode" | "thinkingTokenBudgetField" | "supportsMidConvoSystemMessages" | "supportsMidConvoToolAdditions" | "vllmPriority"> & {
    cacheControlFormat?: OpenAICompletionsCompat["cacheControlFormat"];
    promptCacheKeyMode?: OpenAICompletionsCompat["promptCacheKeyMode"];
    supportsThinkingTokenBudget?: OpenAICompletionsCompat["supportsThinkingTokenBudget"];
    thinkingTokenBudgetField?: OpenAICompletionsCompat["thinkingTokenBudgetField"];
    supportsMidConvoSystemMessages?: OpenAICompletionsCompat["supportsMidConvoSystemMessages"];
    supportsMidConvoToolAdditions?: OpenAICompletionsCompat["supportsMidConvoToolAdditions"];
    vllmPriority?: OpenAICompletionsCompat["vllmPriority"];
};
export declare const stream: StreamFunction<"openai-completions", OpenAICompletionsOptions>;
/** Initial params come directly from the ordered serializer. Generic Pi
 * Context/Message and all other provider protocols keep their existing shape. */
export declare function streamOrderedCompletions(model: Model<"openai-completions">, input: OrderedCompletionsInputV1, options: OrderedCompletionsOptionsV1): AssistantMessageEventStream;
export declare function streamOrderedCompletionsV2(model: Model<"openai-completions">, input: OrderedCompletionsInputV2, options: OrderedCompletionsOptionsV2): AssistantMessageEventStream;
export declare const streamSimple: StreamFunction<"openai-completions", OpenAICompletionsSimpleOptions>;
export declare function convertMessages(model: Model<"openai-completions">, context: TranscriptContext, compat: ResolvedOpenAICompletionsCompat, options?: ConvertCompletionsMessagesOptions): ChatCompletionMessageParam[];
/** Match the serializer's explicit thinking.disabled path. A missing effort on
 * an ordinary compatible model does not prove that the server disables it. */
export declare function completionsSamplingSupportV1(model: Model<"openai-completions">): {
    penalties: boolean;
    namedToolWhenOff: boolean;
};
export declare function supportsCompletionsPenaltiesV1(model: Model<"openai-completions">): boolean;
export {};
