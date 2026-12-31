import type {AuthorNativeRealmV1} from './author-native-program.mjs'
import type {ReaderRegexDocumentOriginV1} from './reader-regex-document-types.mjs'
import type {ReaderMessageEditOriginV1} from './roleplay-author-message-edit-types.js'
import type {NativeBrowserCharacterV1} from './roleplay-native-persona-types.js'
import type {MvuAnalysisMode} from './roleplay-mvu-analysis.js'
import type {TaskSelection} from './tavern-task-types.js'

// The pinned upstream manifest is 4.11.2. The suffix identifies this SDK
// adapter when an author reads the version from an isolated realm.
export const AUTHOR_NATIVE_HELPER_COMPAT_VERSION='4.11.2-nexttavern.1'

// ST uses the same avatar identifier for named character lookup and scoped
// regex permission. Imports without a filename already have a stable Source ID.
export function authorNativeCharacterAvatar(avatar:string|undefined,sourceId:string):string {
  return avatar&&avatar!=='none'?avatar:sourceId
}

/** SillyTavern's browser context nests public card metadata in `.data`. */
export function authorNativeContextMetadata(character:NativeBrowserCharacterV1|undefined,
  card:Readonly<Record<string,unknown>>|undefined,mvuMode:MvuAnalysisMode|undefined,
  selection?:Pick<TaskSelection,'actualRoute'|'main'>) {
  const version=typeof card?.character_version==='string'?card.character_version:''
  const route=mvuMode==='extra'?selection?.actualRoute:undefined,main=selection?.main
  // This legacy source means the same live connection AND the same chat model.
  // A distinct Host route can be queried through the read-only NextTavern SDK.
  const shared=route&&main&&route.provider===main.provider&&route.model===main.model
    &&route.reasoningEffort===main.reasoningEffort
  const avatar=character&&authorNativeCharacterAvatar(character.avatar,character.sourceId)
  return {
    ...character?{characters:[{...character,avatar,data:{name:character.name,character_version:version}}]}:{},
    extensionSettings:{
      // Core admits the current Source's scoped registry. Each rule still
      // owns its disabled flag, independently of this read-only permission.
      character_allowed_regex:card&&avatar?[avatar]:[],
      ...mvuMode?{mvu_settings:{更新方式:mvuMode==='extra'?'额外模型解析':'随AI输出',
        ...shared?{额外模型解析配置:{模型来源:'与插头相同',模型名称:route.model}}:{}}}:{},
    },
  }
}

export const AUTHOR_NATIVE_EVENTS_V1=Object.freeze({MESSAGE_UPDATED:'message_updated',MESSAGE_SWIPED:'message_swiped',
  MESSAGE_SENT:'message_sent',MESSAGE_RECEIVED:'message_received',MESSAGE_EDITED:'message_edited',
  MESSAGE_DELETED:'message_deleted',CHAT_CHANGED:'chat_id_changed',SETTINGS_UPDATED:'settings_updated',
  PERSONA_CHANGED:'persona_changed',PRESET_CHANGED:'preset_changed',
  USER_MESSAGE_RENDERED:'user_message_rendered',CHARACTER_MESSAGE_RENDERED:'character_message_rendered',
  GENERATION_AFTER_COMMANDS:'GENERATION_AFTER_COMMANDS',GENERATION_STOPPED:'generation_stopped',
  NUMERICAL_UPDATED:'nexttavern_numerical_updated'})
export const AUTHOR_NATIVE_GENERATION_EVENTS_V1=Object.freeze({GENERATION_REQUESTED:'js_generation_requested',
  GENERATION_STARTED:'js_generation_started',GENERATION_BEFORE_END:'js_generation_before_end',GENERATION_ENDED:'js_generation_ended',
  STREAM_TOKEN_RECEIVED_FULLY:'js_stream_token_received_fully',STREAM_TOKEN_RECEIVED_INCREMENTALLY:'js_stream_token_received_incrementally',
  REASONING_TOKEN_RECEIVED_FULLY:'js_reasoning_token_received_fully',
  REASONING_TOKEN_RECEIVED_INCREMENTALLY:'js_reasoning_token_received_incrementally'})

/** The attachment owner supplies its actual realm. This durable cause records
 * shared-realm provenance; it never substitutes for a live writer admission. */
export function authorNativeNamespaceCauseV1(programSha256:string,realm:AuthorNativeRealmV1) {
  return {schemaVersion:1 as const,encoding:'author-native-namespace-cause-v1' as const,
    programSha256,realmId:realm.realmId,groupId:realm.groupId}
}

/** The same literal Source permission witnesses Reader body and ordinary
 * writes. Render/program digests are ephemeral DATA, not a new principal. */
export function readerNativeSourceOriginV1(literal:ReaderRegexDocumentOriginV1):ReaderMessageEditOriginV1 {
  const source=literal.source
  return {principal:'reader-regex-document',sourceRecordSessionId:source.sourceRecordSessionId,
    importId:source.importId,rawSha256:source.rawSha256,descriptorSha256:literal.regex.descriptorSha256,
    htmlSha256:literal.htmlSha256,htmlSpan:literal.regex.htmlSpan,
    ...literal.regex.producer?{producer:literal.regex.producer}:{},
    carrier:{seq:literal.message.seq,messageId:literal.message.messageId}}
}

export function readerNativeNamespaceCauseV1(literal:ReaderRegexDocumentOriginV1) {
  return {schemaVersion:1 as const,encoding:'reader-native-namespace-cause-v1' as const,
    ...readerNativeSourceOriginV1(literal)}
}
