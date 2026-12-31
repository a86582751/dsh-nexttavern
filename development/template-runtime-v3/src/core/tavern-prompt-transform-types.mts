import type {TavernTemplateReadV1,TavernTemplateScopeBindingV1} from './tavern-template-types.mjs'

export const TAVERN_PROMPT_TRANSFORM_LIMITS_V1=Object.freeze({
  entries:4096,rules:256,bindings:4096,inputChars:8_000_000,outputChars:2_000_000,
  workChars:16_000_000,jobs:1_000_000,matches:20_000,patternChars:4096,
  receipts:65_536,receiptChars:8_000_000,
  replacementChars:65_536,deadlineMs:250,concurrentWorkers:4,
})
export const TAVERN_PROMPT_CARD_ORDER_V1=Object.freeze(['charPrompt','charJailbreak','charInstruction',
  'description','personality','scenario','persona','mesExamples','mesExamplesRaw','charVersion',
  'char_version','charDepthPrompt','creatorNotes'])
export const TAVERN_PROMPT_POST_ORDER_V1=Object.freeze(['maxPrompt','maxPromptTokens','maxContext',
  'maxContextTokens','maxResponse','maxResponseTokens','lastMessage','lastMessageId','lastUserMessage',
  'lastCharMessage','firstIncludedMessageId','firstDisplayedMessageId','lastSwipeId','currentSwipeId',
  'allChatRange','time','date','weekday','isotime','isodate','idle_duration'])
export const TAVERN_PROMPT_INSTRUCT_ORDER_V1=Object.freeze(['instructStoryStringPrefix','instructStoryStringSuffix',
  'instructInput|instructUserPrefix','instructUserSuffix','instructOutput|instructAssistantPrefix',
  'instructSeparator|instructAssistantSuffix','instructSystemPrefix','instructSystemSuffix',
  'instructFirstOutput|instructFirstAssistantPrefix','instructLastOutput|instructLastAssistantPrefix',
  'instructStop','instructUserFiller','instructSystemInstructionPrefix','instructFirstInput|instructFirstUserPrefix',
  'instructLastInput|instructLastUserPrefix','systemPrompt','defaultSystemPrompt|instructSystem|instructSystemPrompt',
  'chatSeparator','chatStart'])
export const TAVERN_PROMPT_HELPER_VARIABLE_SCOPES_V1=Object.freeze([
  'message','chat','character','preset','global',
] as const)
export const TAVERN_PROMPT_TRANSFORM_POLICY_V1=Object.freeze({schemaVersion:1,
  encoding:'owned-st-legacy-prompt-transform-policy-v1',upstreamCommit:'06bde939fb1e9c4c8d8641d810f0a916b5bce127',
  unit:'utf16-code-units',limits:TAVERN_PROMPT_TRANSFORM_LIMITS_V1,macroEngine:'legacy-frozen-read-only',
  random:'captured-attempt-sha256-stream; pick-chat-content-offset; no-ambient-entropy',
  scriptOrder:Object.freeze(['global','preset','scoped']),capture:'st-callback-full-numeric-and-named-trim-macro',
  unknown:'selected-refusal-catalog-deferred',outlet:'explicit-read-only-macro-consumption',
  messageHelpers:Object.freeze({upstreamCommit:'519599bc68247d8e759cc844a983f8f5252941a8',
    scopes:TAVERN_PROMPT_HELPER_VARIABLE_SCOPES_V1,
    macros:Object.freeze(['get_message_variable','format_message_variable','get_chat_variable','format_chat_variable',
      'get_character_variable','format_character_variable','get_preset_variable','format_preset_variable',
      'get_global_variable','format_global_variable']),
    values:'owned-captured-scopes; path-read; omit-private-subtree',
    format:'literal-block-YAML; expanded-inline-prefix-indentation'}),
  pipelines:Object.freeze(['macro-only','regex-only','macro-then-regex','regex-then-macro']),
  authority:'consumer-data-only',additionalModelRequests:Object.freeze({normal:0,retry:0,fallback:0}),
})
export type TavernPromptHelperVariableScopeV1=typeof TAVERN_PROMPT_HELPER_VARIABLE_SCOPES_V1[number]
export interface TavernPromptHelperVariableScopesV1 {
  readonly message?:TavernTemplateScopeBindingV1|null
  readonly chat?:TavernTemplateScopeBindingV1|null
  readonly character?:TavernTemplateScopeBindingV1|null
  readonly preset?:TavernTemplateScopeBindingV1|null
  readonly global?:TavernTemplateScopeBindingV1|null
}
/** All character limits count UTF-16 code units. No entry is truncated. */
export type TavernPromptPipelineV1='macro-only'|'regex-only'|'macro-then-regex'|'regex-then-macro'
export type TavernPromptChannelV1='source'|'prompt'|'display'
export type TavernRegexPlacementV1=0|1|2|3|4|5|6
export interface TavernPromptBindingV1 {
  readonly key:string
  /** Owner has already applied ST's string conversion. Null is an explicit absent read. */
  readonly value:string|null
  readonly valueSha256:string|null
  readonly read:TavernTemplateReadV1
}
export interface TavernPromptNamesV1 {
  readonly user:TavernPromptBindingV1
  readonly char:TavernPromptBindingV1
  readonly group:TavernPromptBindingV1
  readonly charIfNotGroup:TavernPromptBindingV1
  readonly groupNotMuted:TavernPromptBindingV1
  readonly notChar:TavernPromptBindingV1
  readonly model:TavernPromptBindingV1
}
export interface TavernPromptMacroSnapshotV1 {
  readonly schemaVersion:1
  readonly engine:'legacy'|'experimental'
  readonly authority:'consumer-data-only'
  readonly sourceSnapshotSha256:string
  readonly names:TavernPromptNamesV1
  /** Replayable attempt entropy and stable chat identity, captured by owner. */
  readonly random?:{readonly seed:string;readonly pickSeed:string}
  /** Fixed ST order: charPrompt, charJailbreak, charInstruction, description,
   * personality, scenario, persona, mesExamples, mesExamplesRaw, charVersion,
   * char_version, charDepthPrompt, creatorNotes. Missing card is explicit null. */
  readonly card:readonly TavernPromptBindingV1[]|null
  readonly input:TavernPromptBindingV1
  /** Fixed alias groups, resolved enabled/default values captured by owner. */
  readonly instruct:readonly TavernPromptBindingV1[]
  readonly dynamic:readonly TavernPromptBindingV1[]
  readonly registered:readonly TavernPromptBindingV1[]
  /** A consumer may retain unknown tokens for its own later substitution.
   * Known ST macros and their binding/error contracts still execute first. */
  readonly preserveUnknownMacros?:boolean
  /** Closed families whose final substitution belongs to the actual material
   * owner. This does not accept arbitrary unknown author macros. */
  readonly deferredMacroFamilies?:readonly 'ejs-named-queue-outlet'[]
  /** Owner-captured structured variable scopes for helper get/format_*_variable
   * macros. Structured reads use variableScopes; flat ST getvar/getglobalvar macros
   * continue reading localVariables/globalVariables. Missing/null scopes refuse on read. */
  readonly variableScopes?:TavernPromptHelperVariableScopesV1
  readonly localVariables:readonly TavernPromptBindingV1[]
  readonly globalVariables:readonly TavernPromptBindingV1[]
  readonly outlets:readonly TavernPromptBindingV1[]
  /** Only these fixed post-env aliases are accepted; no implicit clock/DOM read. */
  readonly post:readonly TavernPromptBindingV1[]
  /** Data owner captures complete alternate group/notChar results for trim
   * name2Override. The worker does not infer them from one speaker string. */
  readonly characterOverrides:readonly {readonly name:string;readonly names:TavernPromptNamesV1}[]
}
export interface TavernPromptRegexRuleV1 {
  readonly id:string
  readonly sourcePointer:string
  readonly sourceSnapshotSha256:string
  readonly origin:'global'|'preset'|'scoped'
  readonly allowed:boolean
  readonly disabled:boolean
  readonly findRegex:string
  readonly replaceString:string
  readonly trimStrings:readonly string[]
  readonly placement:readonly TavernRegexPlacementV1[]
  readonly promptOnly:boolean
  readonly markdownOnly:boolean
  readonly runOnEdit:boolean
  readonly minDepth:number|null
  readonly maxDepth:number|null
  readonly substituteRegex:0|1|2
}
export interface TavernPromptTransformEntryV1 {
  readonly key:string
  readonly bookId:string|null
  readonly entryId:string|null
  readonly sourcePointer:string
  readonly sourceSnapshotSha256:string
  readonly rawText:string
  readonly storyText:string
  readonly inputText:string
  readonly pipeline:TavernPromptPipelineV1
  readonly channel:TavernPromptChannelV1
  readonly placement:TavernRegexPlacementV1
  readonly depth:number|null
  readonly isEdit:boolean
  readonly characterOverride:string|null
  /** False is catalog staging only. Its deferred diagnostics must be admitted
   * by assertTavernPromptProjectionReadyV1 before selecting a prompt entry. */
  readonly required:boolean
}
export interface TavernPromptTransformInputV1 {
  readonly schemaVersion:1
  readonly encoding:'owned-tavern-prompt-transform-v1'
  readonly authority:'consumer-data-only'
  readonly sourceSnapshotSha256:string
  readonly regexDisabled:boolean
  /** The effective registry owns source order. Omitted inputs retain ST order. */
  readonly scriptOrder?:readonly ('global'|'preset'|'scoped')[]
  readonly macros:TavernPromptMacroSnapshotV1
  /** Owner supplies authorized scripts in ST global/preset/scoped order. */
  readonly rules:readonly TavernPromptRegexRuleV1[]
  readonly entries:readonly TavernPromptTransformEntryV1[]
}
export interface TavernPromptTransformDiagnosticV1 {
  readonly schemaVersion:1
  readonly code:string
  readonly entryKey:string|null
  readonly ruleId:string|null
  readonly macro:string|null
  readonly limit:{readonly field:string;readonly observed:number;readonly maximum:number}|null
}
export interface TavernPromptRuleReceiptV1 {
  readonly ruleId:string
  readonly sourcePointer:string
  readonly status:'applied'|'skipped'|'deferred'
  readonly reason:string|null
  readonly matches:number
}
export interface TavernPromptStageReceiptV1 {
  readonly stage:'macro'|'regex'
  readonly inputSha256:string
  readonly outputSha256:string
}
export interface TavernPromptProjectionV1 extends TavernPromptTransformEntryV1 {
  readonly schemaVersion:1
  readonly encoding:'owned-tavern-prompt-projection-v1'
  readonly authority:'consumer-data-only'
  readonly batchInputSha256:string
  readonly policySha256:string
  readonly rawSha256:string
  readonly storySha256:string
  readonly inputSha256:string
  readonly outputText:string
  readonly outputSha256:string
  readonly stages:readonly TavernPromptStageReceiptV1[]
  readonly rules:readonly TavernPromptRuleReceiptV1[]
  readonly readDependencies:readonly TavernTemplateReadV1[]
  readonly deferredDiagnostics:readonly TavernPromptTransformDiagnosticV1[]
  readonly projectionSha256:string
}
export interface TavernPromptTransformOutputV1 {
  readonly schemaVersion:1
  readonly encoding:'owned-tavern-prompt-transform-output-v1'
  readonly authority:'consumer-data-only'
  readonly inputSha256:string
  readonly policySha256:string
  readonly entries:readonly TavernPromptProjectionV1[]
  readonly totals:{readonly inputChars:number;readonly outputChars:number;readonly workChars:number;
    readonly jobs:number;readonly matches:number;readonly compiledRules:number;
    readonly receipts:number;readonly receiptChars:number}
  readonly outputSha256:string
}
export type TavernPromptDisplayPartV1={readonly kind:'literal'|'capture';readonly text:string}
  |{readonly kind:'macro';readonly text:string;readonly sourceText:string;
    readonly sourceSpan:{readonly start:number;readonly end:number}}
export interface TavernPromptDisplayReplacementV1 {
  readonly ruleId:string
  readonly sourcePointer:string
  readonly sourceSnapshotSha256:string
  readonly start:number
  readonly end:number
  readonly parts:readonly TavernPromptDisplayPartV1[]
  /** Ordered deletions in the original parts. start/end on the replacement
   * itself locate the final text. Only the Reader knows the raw-text bodies. */
  readonly erasures?:readonly {readonly start:number;readonly end:number}[]
}
/** Ephemeral Reader transport only; never part of a canonical projection/hash. */
export interface TavernPromptDisplayProvenanceV1 {
  readonly entryKey:string
  readonly replacements:readonly TavernPromptDisplayReplacementV1[]
}
export type TavernPromptTransformResultV1={readonly kind:'transformed';readonly output:TavernPromptTransformOutputV1;
  readonly displayProvenance?:readonly TavernPromptDisplayProvenanceV1[]}
  |{readonly kind:'refused'|'cancelled';readonly diagnostics:readonly TavernPromptTransformDiagnosticV1[]}
/** Internal Worker reply only. The bounded transport owner retains these
 * admitted strings; canonical projections and their hashes remain complete. */
export type TavernPromptTransformWorkerResultV1={readonly kind:'transformed';readonly output:
  Omit<TavernPromptTransformOutputV1,'entries'> & {readonly entries:readonly
    Omit<TavernPromptProjectionV1,'rawText'|'storyText'|'inputText'>[]};
    readonly displayProvenance?:readonly TavernPromptDisplayProvenanceV1[]}
  |Extract<TavernPromptTransformResultV1,{readonly kind:'refused'|'cancelled'}>
/** Pool reply, using the same monotonic process clock as the caller. */
export interface TavernPromptTransformWorkerCompletionV1 {
  readonly completedAt:number
  readonly result:TavernPromptTransformWorkerResultV1
}
export interface TavernPromptTransformDependenciesV1 {
  /** Actual owner assertion is retained by reference outside the data snapshot.
   * It must be synchronous. Replay hashes never replace this check. */
  readonly assertCurrent:()=>void
  readonly signal?:AbortSignal
  readonly displayProvenance?:true
}
export interface TavernPromptTransformWorkerInputV1 {
  readonly input:TavernPromptTransformInputV1
  readonly inputSha256:string
  readonly policySha256:string
  readonly inputChars:number
  /** Opt-in transport metadata, outside canonical input and persisted DATA.
   * Direct Worker consumers without it retain the complete legacy reply. */
  readonly projectionTransport?:'input-backed'
  readonly displayProvenance?:true
}
