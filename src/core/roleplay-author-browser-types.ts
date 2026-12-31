/** Browser HTTP payloads locate a private Core attachment. None is a Native
 * execution lease or a replacement for the numerical writer's own reservation. */
import type {AuthorNativeBindingV1,AuthorNativeSourceEventV1} from './author-native-helper-types.js'
import type {AuthorNativeProgramV1} from './author-native-program.mjs'
import type {AuthorNativeHelperSnapshotV1,AuthorNativeSnapshotDataV1} from './author-native-helper-types.js'
import type {ReaderDisplayFragment,ReaderDisplayResponse,ReaderDisplayRow} from './roleplay-reader-display.js'
import type {TavernPromptDisplayPartV1} from './tavern-prompt-transform-types.mjs'
import type {MvuPlayerEditRequest,MvuPlayerEditResponse} from './roleplay-mvu-player-types.js'
import type {AuthorDialogTaskRefV1} from './roleplay-author-dialog.js'
import type {MvuJsonObject} from './tavern-mvu-initvar.js'
import type {AuthorWorldbookMutationV1,AuthorWorldbookReadTargetV1,AuthorWorldbookRetryLocatorV1,
  AuthorWorldbookResultV1,AuthorWorldbookManagementV1} from './roleplay-author-worldbook-data.js'
import type {AuthorWorldbookHelperCaptureV1,AuthorWorldbookBindingCaptureV1,
  AuthorWorldbookReadErrorV1} from './roleplay-author-worldbook-types.js'
import type {WorldbookEntryWireV1} from './tavern-named-worldbook-data.js'
import type {NativePersonaMutationV1,NativePersonaMutationResultV1} from './roleplay-native-persona-types.js'
import type {BrowserCallbackRegistration,BrowserAuthorInvocation,BrowserGenerationResult,BrowserPromptCleanupRequestV3,
  BrowserMvuHookCompletion}
  from './roleplay-author-browser-generation-types.js'
import type {MvuJsonValue} from './tavern-mvu-initvar.js'
import type {AuthorScriptResourceRequestV1} from './roleplay-author-script-resources.js'
import type {OpeningVariantMutationRequestV1} from './roleplay-opening-variant-types.js'
import type {OpeningVariantMutationResult} from './roleplay-opening-variants.js'
import type {AuthorNativeCommandRequestV1,AuthorNativeCommandResultV1} from './roleplay-author-commands.js'
import type {AuthorMessageBodyRequestV1,AuthorMessageEditResultV1} from './roleplay-author-message-edit-types.js'
import type {OrdinaryAuthorChatBatchReceiptV3,OrdinaryAuthorChatBatchCommitV3}
  from './roleplay-author-chat-state-types.js'
import type {AuthorSharedScopeSelectorV1,AuthorOrdinaryNamespaceOperationV1} from './roleplay-author-scope-owner.js'
import type {AuthorPersistentScopeCommitV1,AuthorPersistentScopeReceiptV1} from './roleplay-author-scope-types.js'
import type {CommunityAuthorPresetCatalogV1,CommunityAuthorPresetOperationV1,CommunityAuthorPresetResultV1}
  from './community-preset-types.js'
import type {AuthorCharacterLibraryPacketV1} from './roleplay-author-character-library.js'
import type {AuthorSourceContextRegistrationV1} from './roleplay-author-source-context.js'
import type {AuthorWorldbookRefV1} from './roleplay-author-worldbook-types.js'
import type {TavernAuthorMetadataMutationResultV1,TavernAuthorMetadataRetryResultV1}
  from './roleplay-tavern-lore-edits-types.js'

export interface AuthorNativeCharacterLibraryTargetV1 extends AuthorNativeCallerV1 {
  readonly operationId:string
  readonly ownerSessionId:string
  readonly target:AuthorSourceContextRegistrationV1
}
export interface AuthorNativeCharacterRegexRequestV1 extends AuthorNativeCharacterLibraryTargetV1 {
  readonly epoch?:string
  /** The current-character path carries a full Source basis. A named entry
   * carries its original identity and journal revision from the directory. */
  readonly expectedSourceSha256?:string
  readonly expectedRevision:number
  readonly identitySha256:string
  readonly rules:readonly Readonly<Record<string,MvuJsonValue>>[]
}
export interface AuthorNativeNamedCharacterWorldbookRequestV1 extends AuthorNativeCharacterLibraryTargetV1 {
  readonly epoch:string
  readonly expectedHead:AuthorWorldbookRefV1|null
  readonly selection:Extract<AuthorWorldbookBindingCaptureV1['selection'],{kind:'character'}>
}
export type AuthorNativeCharacterLibraryMutationV1=
  |{readonly kind:'character-regex-replace';readonly request:AuthorNativeCharacterRegexRequestV1}
  |{readonly kind:'named-character-worldbook-bind';readonly request:AuthorNativeNamedCharacterWorldbookRequestV1}
export type AuthorNativeCharacterLibraryMutationResultV1=AuthorWorldbookResultV1|TavernAuthorMetadataMutationResultV1
  |TavernAuthorMetadataRetryResultV1

export interface AuthorLibraryOfferV1 {
  readonly characterEpoch?:string
  readonly characterEntriesEpoch?:string
  readonly characterRuleRefsV1?:true
}

export interface AuthorLibraryDeliveryV1 {
  readonly characterLibrary?:AuthorCharacterLibraryPacketV1
  /** Only this wire form can use a numeric replace_string. Each index
   * points into the preceding long strings in this packet. */
  readonly indexedCharacterLibraryV1?:AuthorCharacterLibraryPacketV1
  readonly retainedCharacterEpoch?:string
  readonly characterLibraryCatalog?:Omit<AuthorCharacterLibraryPacketV1,'entries'>
}

/** Both endpoints deliver the same profile owner's current packet. Only the
 * HTTP copy may refer to a packet held by the requesting Reader. */
export function encodeCharacterLibrary(packet:AuthorCharacterLibraryPacketV1|undefined,
  offer:AuthorLibraryOfferV1):AuthorLibraryDeliveryV1 {
  if(!packet)return {}
  if(packet.epoch===offer.characterEpoch)return {retainedCharacterEpoch:packet.epoch}
  const {profileId,epoch,entriesEpoch,catalog}=packet
  if(entriesEpoch&&entriesEpoch===offer.characterEntriesEpoch)
    return {characterLibraryCatalog:{profileId,epoch,entriesEpoch,catalog}}
  if(offer.characterRuleRefsV1){
    const entries=indexCharacterText(packet.entries)
    if(entries!==packet.entries)return {indexedCharacterLibraryV1:{...packet,entries}}
  }
  return {characterLibrary:packet}
}

export function decodeCharacterLibrary(data:AuthorLibraryDeliveryV1,retained?:AuthorCharacterLibraryPacketV1) {
  if(data.characterLibrary)return data.characterLibrary
  const packet=data.indexedCharacterLibraryV1
  if(packet)return {...packet,entries:mapCharacterText(packet.entries,restoreText())}
  if(retained&&data.retainedCharacterEpoch===retained.epoch)return retained
  const catalog=data.characterLibraryCatalog
  if(retained?.entriesEpoch&&catalog?.entriesEpoch===retained.entriesEpoch&&catalog.profileId===retained.profileId)
    return {...catalog,entries:retained.entries}
}

// Catalogs belong to a conversation policy. Saved entries belong to the
// profile. A numeric revision alone identifies neither across roots or restarts.
interface PresetEpochs {
  readonly catalog:string
  readonly entries:string
}
interface PresetWireOffer {
  readonly presetRefsV1?:Partial<PresetEpochs>
}
export interface RetainedPresetLibrary {
  readonly epochs:PresetEpochs
  readonly catalog:CommunityAuthorPresetCatalogV1
}
export interface PresetLibraryOffer {
  readonly presets?:RetainedPresetLibrary
  retainPresets?(packet:RetainedPresetLibrary):void
}
type PresetRead=Extract<AuthorNativeSnapshotDataV1['readonlyPreset'],{kind:'available'}>
type PresetView={readonly presetLibrary?:CommunityAuthorPresetCatalogV1
  readonly snapshot?:Pick<AuthorNativeSnapshotDataV1,'readonlyPreset'>}
type PresetDraft=CommunityAuthorPresetCatalogV1['current']
type PresetDraftRef={readonly entry:number;readonly edits?:Partial<PresetDraft['data']>}
interface PresetDelivery {
  readonly presetRefsV1?:{
    readonly epochs:PresetEpochs
    readonly catalog?:Omit<CommunityAuthorPresetCatalogV1,'presets'|'current'>&{
      readonly current:PresetDraft|PresetDraftRef
      readonly presets:CommunityAuthorPresetCatalogV1['presets']|null}
    readonly read?:Omit<PresetRead,'preset'>&{readonly settings:PresetRead['preset']['settings']}
  }
}
// Process-local HTTP identities only. They never enter an author command,
// a persisted record or the checks that admit a read or a write.
const presetEpochs=new WeakMap<object,string>()
function presetEpoch(owner:object) {
  let epoch=presetEpochs.get(owner)
  if(!epoch){epoch=globalThis.crypto.randomUUID();presetEpochs.set(owner,epoch)}
  return epoch
}

// A matching id locates the template only. Share individual columns solely
// by the owner's frozen identity, e.g. a prompt edit can keep large extensions.
function encodeDraft({presets,current}:CommunityAuthorPresetCatalogV1):PresetDraft|PresetDraftRef {
  const entry=presets.findIndex(row=>row.presetId===current.presetId)
  if(entry<0)return current
  const saved=presets[entry]!.data
  if(saved===current.data)return {entry}
  const edits:Partial<PresetDraft['data']>={...current.data}
  for(const key of Object.keys(edits) as (keyof typeof edits)[]) {
    if(edits[key]===saved[key])delete edits[key]
  }
  return {entry,edits}
}

// Only the HTTP view is shortened. Core has already bound the complete
// library to its read owner. Keep the sampling-limited settings separate.
export function encodePresetDelivery<T extends PresetView>(view:T,offer:PresetWireOffer):T&PresetDelivery {
  const {presetLibrary:library,snapshot}=view,prior=offer.presetRefsV1
  if(!prior||!library)return view
  const epochs={catalog:presetEpoch(library),entries:presetEpoch(library.presets)}
  let catalog:NonNullable<PresetDelivery['presetRefsV1']>['catalog']
  if(prior.catalog!==epochs.catalog) {
    // Keep the key in place when referencing an offered list so its
    // position also survives JSON serialization and restoration.
    catalog={...library,current:encodeDraft(library),presets:prior.entries===epochs.entries?null:library.presets}
  }
  const value=snapshot?.readonlyPreset,data=library.current.data
  if(value?.kind==='available'&&value.preset.prompts===data.prompts
      &&value.preset.prompts_unused===data.prompts_unused&&value.preset.extensions===data.extensions) {
    const {preset,...metadata}=value
    return {...view,presetLibrary:undefined,snapshot:{...snapshot,readonlyPreset:undefined},
      presetRefsV1:{epochs,catalog,read:{...metadata,settings:preset.settings}}}
  }
  return {...view,presetLibrary:undefined,presetRefsV1:{epochs,catalog}}
}

export function decodePresetDelivery<T extends PresetView>(view:T&PresetDelivery,offer?:PresetLibraryOffer):T {
  if(!view.presetRefsV1)return view
  const {presetRefsV1:packet,...rest}=view
  const {epochs,catalog,read}=packet
  // Absence refers to the packet captured before this fetch. A later tab
  // switch may already have replaced the next offer.
  const retained=offer!.presets?.catalog
  let presetLibrary=retained!
  if(catalog) {
    const presets=catalog.presets??retained!.presets
    let current=catalog.current
    if('entry' in current) {
      const {presetId,data}=presets[current.entry]!
      current={presetId,data:current.edits?{...data,...current.edits}:data}
    }
    presetLibrary={...catalog,presets,current}
  }
  offer!.retainPresets!({epochs,catalog:presetLibrary})
  if(!read)return {...rest,presetLibrary} as T
  const {settings,...metadata}=read
  const {prompts,prompts_unused,extensions}=presetLibrary.current.data
  const readonlyPreset:PresetRead={...metadata,preset:{settings,prompts,prompts_unused,extensions}}
  return {...rest,presetLibrary,snapshot:{...view.snapshot,readonlyPreset}} as T
}

export const AUTHOR_BROWSER_SNAPSHOT_HEADER='x-nexttavern-snapshot-v1'
export interface BrowserSnapshotOfferV1 extends PresetWireOffer,AuthorLibraryOfferV1 {
  readonly worldbookCatalog?:true
  readonly characterAvatarSha256?:string
  readonly worldbookDataSha256?:string
  /** A mounted Helper keeps its program and the exact DATA and presentation offered for this refresh. */
  readonly mountedV1?:Pick<AuthorBrowserSnapshot,'readRevision'|'presentationRevision'>
  /** Offered on attach, including a refresh with a changed snapshot. Null requests a first delivery. */
  readonly scriptVariablesV1?:string|null
}

export interface BrowserScriptVariablesDeliveryV1 {
  readonly identity:string
  readonly retained?:true
}

export interface ReaderSnapshotOfferV1 extends AuthorLibraryOfferV1,PresetWireOffer {
  readonly characterAvatarSha256?:string
}

export interface AuthorBrowserAttachmentV3 extends AuthorLibraryDeliveryV1 {
  readonly schemaVersion:1
  readonly encoding:'author-native-helper-attachment-v1'
  readonly binding:AuthorNativeBindingV1
  readonly program:AuthorNativeProgramV1
  readonly snapshot:AuthorBrowserSnapshot
  readonly parentOrigins:Readonly<Record<string,string>>
  readonly authorScene?:import('./author-native-helper-types.js').AuthorNativeSceneV1
  readonly sceneTopOffsets?:Readonly<Record<number,readonly number[]>>
  readonly presetLibrary?:CommunityAuthorPresetCatalogV1
}
export type AuthorBrowserAttachment=AuthorBrowserAttachmentV3
export type AuthorBrowserSnapshot=AuthorNativeHelperSnapshotV1&{
  /** Order deliveries within one read basis without expiring in-flight author writes. */
  readonly presentationRevision?:number
}
type AvatarPaths=NonNullable<AuthorBrowserSnapshot['avatarPaths']>
type Formatter=NonNullable<AuthorBrowserSnapshot['formatter']>
type MacroSnapshot=Formatter['macros']
type MacroBinding=MacroSnapshot['dynamic'][number]
type AvatarMacroReference=Omit<MacroBinding,'value'>&{readonly valueFromAvatarPath:keyof AvatarPaths}
type Rule=Formatter['rules'][number]
type RuleWithTextRef=Omit<Rule,'replaceString'>&{readonly replaceString:string|number}
export type AuthorBrowserSnapshotWithRefsV1<T extends AuthorNativeSnapshotDataV1=AuthorBrowserSnapshot>=
  Omit<T,'avatarPaths'|'formatter'>&{
  /** Replace only the text column, in rule order, from this delivery's library. */
  readonly characterTextSource?:number
  readonly avatarPaths:Pick<AvatarPaths,'user'>&Partial<Pick<AvatarPaths,'character'>>
  readonly formatter:Omit<Formatter,'macros'|'rules'>&{
    readonly rules:readonly RuleWithTextRef[]
    readonly macros:Omit<MacroSnapshot,'dynamic'>&{readonly dynamic:readonly (MacroBinding|AvatarMacroReference)[]}
  }
}
type ReaderExecution=NonNullable<ReaderDisplayResponse['execution']>
type ReaderProgram=ReaderExecution['program']
type DeliveryDocument=Omit<ReaderProgram['documents'][number],'html'>&{readonly html:string|number}
type DeliveryProgram=Omit<ReaderProgram,'documents'>&{readonly documents:readonly DeliveryDocument[]}
type ReaderHttpExecution=Omit<ReaderExecution,'characterLibrary'|'snapshot'|'program'>&AuthorLibraryDeliveryV1&PresetDelivery&{
  readonly program:DeliveryProgram
  readonly snapshot:ReaderExecution['snapshot']|AuthorBrowserSnapshotWithRefsV1<ReaderExecution['snapshot']>
}
type ReferencedPart<P=TavernPromptDisplayPartV1>=P extends {text:string}?Omit<P,'text'>&{readonly text:number}:never
type DeliveryPart=TavernPromptDisplayPartV1|ReferencedPart
type DeliveryRow=Omit<ReaderDisplayRow<DeliveryPart>,'rawText'|'displayText'>&{
  readonly rawText:string|number
  readonly displayText:string|null
}
export type ReaderDisplayPayloadV1=Omit<ReaderDisplayResponse,'execution'|'rows'>&(
  |{readonly execution:ReaderHttpExecution;readonly rows:readonly DeliveryRow[]}
  |{readonly execution?:undefined;readonly rows:ReaderDisplayResponse['rows']})

// Only long strings are worth indexing. The position, never a script name or
// a digest, refers to the exact string within this one immutable HTTP reply.
const MIN_INDEXED_TEXT=256
function indexText(texts:readonly unknown[]) {
  const seen=new Map<string,number>()
  for(const [index,text] of texts.entries())if(typeof text==='string'&&text.length>=MIN_INDEXED_TEXT)seen.set(text,index)
  return seen
}

function referenceText(rules:readonly string[]=[]) {
  const seen=indexText(rules)
  let next=rules.length
  return (text:string)=>{
    if(text.length>=MIN_INDEXED_TEXT) {
      const index=seen.get(text)
      if(index!==undefined)return index
      seen.set(text,next++)
    }
    return text
  }
}

function restoreText(texts:string[]=[]) {
  return (text:string|number)=>{
    if(typeof text==='number')return texts[text]!
    if(text.length>=MIN_INDEXED_TEXT)texts.push(text)
    return text
  }
}

type CharacterEntries=AuthorCharacterLibraryPacketV1['entries']
// Rules are normalized DTOs. Share only exact replacement strings, never
// a character identity, flags, registration, mutation head or write address.
function mapCharacterText(entries:CharacterEntries,project:(value:string|number)=>string|number):CharacterEntries {
  let edited:CharacterEntries[number][]|undefined
  entries.forEach((entry,index)=>{
    const rules=entry.regex.rules
    let changed:(typeof rules)[number][]|undefined
    rules.forEach((rule,i)=>{
      const text=rule.replace_string as string|number
      const next=project(text)
      if(text===next)return
      changed??=rules.slice()
      changed[i]={...rule,replace_string:next}
    })
    if(!changed)return
    edited??=entries.slice()
    edited[index]={...entry,regex:{...entry.regex,rules:changed}}
  })
  return edited??entries
}

// Initial Reader and Helper calls run concurrently. Both may need this
// publication before either can offer its epoch. Reuse the immutable view.
const indexedLibraries=new WeakMap<CharacterEntries,CharacterEntries>()
function indexCharacterText(entries:CharacterEntries) {
  let indexed=indexedLibraries.get(entries)
  if(!indexed){
    const reference=referenceText()
    indexed=mapCharacterText(entries,t=>typeof t==='string'?reference(t):t)
    indexedLibraries.set(entries,indexed)
  }
  return indexed
}

export function encodeSnapshotRefs<T extends AuthorNativeSnapshotDataV1>(snapshot:T,characterAvatarSha256?:string,
  library?:AuthorCharacterLibraryPacketV1)
  :AuthorBrowserSnapshotWithRefsV1<T>|undefined {
  const {avatarPaths,formatter}=snapshot
  if(!avatarPaths||!formatter)return undefined
  let referenced=false,reuseCharacter=false
  const dynamic=formatter.macros.dynamic.map(binding=>{
    const path=binding.key==='userAvatarPath'?'user':binding.key==='charAvatarPath'?'character':undefined
    if(path===undefined||binding.value!==avatarPaths[path]||!binding.value?.startsWith('data:'))return binding
    const {value:_,...read}=binding
    referenced=true
    // The formatter owner already hashed this exact, currently admitted path.
    if(path==='character'&&characterAvatarSha256!==undefined&&characterAvatarSha256===binding.valueSha256)reuseCharacter=true
    return {...read,valueFromAvatarPath:path} as const
  })
  const character=snapshot.tavernRegexes?.character
  const replacements=character&&indexText(character.rules.map(rule=>rule.replace_string))
  const rules=!replacements?.size?formatter.rules:formatter.rules.map(rule=>{
    if(rule.replaceString.length<MIN_INDEXED_TEXT)return rule
    const index=replacements.get(rule.replaceString)
    if(index===undefined)return rule
    referenced=true
    return {...rule,replaceString:index}
  })
  // Name only selects a candidate. The open character can be a different
  // import or an edited branch. Never inherit an ID, flag or revision from it.
  let column:Pick<AuthorBrowserSnapshotWithRefsV1,'characterTextSource'|'tavernRegexes'>|undefined
  if(replacements?.size&&character&&library) {
    const index=library.entries.findIndex(entry=>entry.descriptor.name===character.name)
    const source=library.entries[index]?.regex.rules
    if(source?.length===character.rules.length&&character.rules.every((rule,i)=>
      typeof rule.replace_string==='string'&&rule.replace_string===source[i]!.replace_string)) {
      column={characterTextSource:index,tavernRegexes:{...snapshot.tavernRegexes,character:{...character,
        rules:character.rules.map(rule=>({...rule,replace_string:null}))}}}
    }
  }
  if(referenced||column)return {...snapshot,...column,avatarPaths:reuseCharacter?{user:avatarPaths.user}:avatarPaths,
    formatter:{...formatter,rules,macros:{...formatter.macros,dynamic}}}
}

function restoreCharacterText<T extends AuthorNativeSnapshotDataV1>(snapshot:T|AuthorBrowserSnapshotWithRefsV1<T>,
  library?:AuthorCharacterLibraryPacketV1) {
  if('characterTextSource' in snapshot&&snapshot.characterTextSource!==undefined) {
    const {characterTextSource,...base}=snapshot
    const source=library!.entries[characterTextSource]!.regex.rules,character=base.tavernRegexes!.character!
    const rules=character.rules.map((rule,i)=>({...rule,replace_string:source[i]!.replace_string!}))
    return {...base,tavernRegexes:{...base.tavernRegexes,character:{...character,rules}}}
  }
  return snapshot
}

export interface RetainedCharacterAvatar {readonly value:string;readonly sha256:string}
export interface SnapshotAvatarOffer {
  readonly characterAvatar?:RetainedCharacterAvatar
  retainAvatar?(avatar:RetainedCharacterAvatar|undefined):void
}
export function decodeSnapshotRefs<T extends AuthorNativeSnapshotDataV1=AuthorBrowserSnapshot>(
  snapshot:T|AuthorBrowserSnapshotWithRefsV1<T>,offer?:SnapshotAvatarOffer,library?:AuthorCharacterLibraryPacketV1):T {
  const {avatarPaths,formatter}=snapshot
  if(!avatarPaths||!formatter)return snapshot as T
  // An absent character path references the exact image offered with this
  // request. An explicit null is a current avatar removal.
  const reused=avatarPaths.character===undefined
  const paths={user:avatarPaths.user,character:reused?offer!.characterAvatar!.value:avatarPaths.character}
  let next=reused?offer!.characterAvatar:undefined
  const dynamic=formatter.macros.dynamic.map(binding=>{
    if(!reused&&binding.key==='charAvatarPath'&&paths.character?.startsWith('data:')&&binding.valueSha256
        &&('valueFromAvatarPath' in binding?binding.valueFromAvatarPath==='character':binding.value===paths.character))
      next={value:paths.character,sha256:binding.valueSha256}
    if(!('valueFromAvatarPath' in binding))return binding
    const {valueFromAvatarPath,...read}=binding
    return {...read,value:paths[valueFromAvatarPath]}
  })
  // Formatter references resolve against the restored character, then
  // Reader fragment references resolve against that formatter.
  const current=restoreCharacterText(snapshot,library)
  const rules=formatter.rules.map(rule=>typeof rule.replaceString==='string'?rule:
    {...rule,replaceString:current.tavernRegexes!.character!.rules[rule.replaceString]!.replace_string as string})
  offer?.retainAvatar?.(next)
  return {...current,avatarPaths:paths,formatter:{...formatter,rules,macros:{...formatter.macros,dynamic}}} as T
}

// A text reference is local to one response. The formatter comes first,
// then document HTML and fragment parts in wire order. A reference never
// replaces a document's origin, write permission, plan hash or attribute data.
function mapReaderFragments<P,Q>(fragments:readonly ReaderDisplayFragment<P>[],project:(part:P)=>Q)
  :readonly ReaderDisplayFragment<Q>[] {
  return fragments.map(fragment=>fragment.kind==='text'?fragment:{...fragment,parts:fragment.parts.map(project)})
}

function* displaySegments(fragments:readonly ReaderDisplayFragment[]) {
  for(const fragment of fragments) {
    if(fragment.kind==='text')yield fragment.text
    // Worldbook pages wrap the message. Only regex replacements belong to
    // the display string, including the results of macros and captures.
    else if('ruleId' in fragment.origin)for(const part of fragment.parts)yield part.text
  }
}

function matchesDisplay({displayText,fragments,rawText}:ReaderDisplayRow) {
  if(!fragments)return displayText===rawText
  let offset=0
  for(const text of displaySegments(fragments)) {
    if(!displayText.startsWith(text,offset))return false
    offset+=text.length
  }
  return offset===displayText.length
}

export function encodeReaderContent(rows:ReaderDisplayResponse['rows'],{snapshot,program}:ReaderExecution) {
  const reference=referenceText(snapshot.formatter?.rules.map(rule=>rule.replaceString))
  const documents=program.documents.map(document=>{
    const html=reference(document.html)
    return typeof html==='string'?document:{...document,html}
  })
  const encoded=rows.map(row=>{
    const {rawText,displayText,fragments}=row
    // Depth is a hint, not an identity. Hidden messages and openings can
    // shift positions. Keep the literal on a miss without scanning history.
    const index=snapshot.messages.length-1-row.depth
    return {...row,
      rawText:rawText.length>=MIN_INDEXED_TEXT&&snapshot.messages[index]?.message===rawText?index:rawText,
      displayText:displayText.length>=MIN_INDEXED_TEXT&&matchesDisplay(row)?null:displayText,
      ...fragments?{fragments:mapReaderFragments(fragments,part=>{
        const text=reference(part.text)
        return typeof text==='string'?part:{...part,text}
      })}:{}}
  })
  return {rows:encoded,program:{...program,documents}}
}

function referencedPart(part:DeliveryPart):part is ReferencedPart {
  return typeof part.text==='number'
}
export function decodeReaderContent(rows:readonly DeliveryRow[],program:DeliveryProgram,snapshot:ReaderExecution['snapshot']) {
  const resolve=restoreText(snapshot.formatter?.rules.map(rule=>rule.replaceString))
  const documents=program.documents.map(document=>({...document,html:resolve(document.html)}))
  const decoded=rows.map(row=>{
    const rawText=typeof row.rawText==='string'?row.rawText:snapshot.messages[row.rawText]!.message
    const {fragments,...fields}=row
    if(!fragments)return {...fields,rawText,displayText:row.displayText??rawText}
    const restored=mapReaderFragments(fragments,part=>{
      if(referencedPart(part))return {...part,text:resolve(part.text)}
      resolve(part.text)
      return part
    })
    return {...fields,rawText,fragments:restored,displayText:row.displayText??[...displaySegments(restored)].join('')}
  })
  return {rows:decoded,program:{...program,documents}}
}

/** The four reply envelopes can carry the same snapshot. Map it at the HTTP
 * boundary only, leaving operations, receipts and Source data untouched. */
export function mapBrowserSnapshot<T>(reply:Extract<AuthorBrowserReply,{ok:true}>,map:(snapshot:AuthorBrowserSnapshot)=>T) {
  if(reply.kind==='attached')return {...reply,attachment:{...reply.attachment,snapshot:map(reply.attachment.snapshot)}}
  if(reply.kind==='generation-invocation') {
    const {invocation}=reply
    if('snapshot' in invocation&&invocation.snapshot)return {...reply,invocation:{...invocation,snapshot:map(invocation.snapshot)}}
  }else if('snapshot' in reply&&reply.snapshot)return {...reply,snapshot:map(reply.snapshot)}
  else if('reply' in reply&&'snapshot' in reply.reply&&reply.reply.snapshot)
    return {...reply,reply:{...reply.reply,snapshot:map(reply.reply.snapshot)}}
  return reply
}
export type AuthorBrowserWriteProgram=AuthorNativeProgramV1
/** Core selects the retained program and live realm. This address does not
 * claim which of that realm's mutually callable scripts made an async call. */
export interface AuthorNativeCallerV1 {readonly realmId:string}
export interface AuthorNativeNamespaceRequestV1 extends AuthorNativeCallerV1 {
  readonly operationId:string
  readonly read:{readonly kind:'snapshot';readonly readRevision:number}|{readonly kind:'generation';readonly invocationId:string}
  readonly nextVariables:Readonly<Record<string,MvuJsonValue>>
  readonly selector?:{readonly type:'message';readonly message_id?:number|'latest'}|{readonly type:'script'}|AuthorSharedScopeSelectorV1
}
export type AuthorNativeNamespaceReplyV1=OrdinaryAuthorChatBatchCommitV3|AuthorPersistentScopeCommitV1
export type AuthorNativeNamespaceReceiptV1=OrdinaryAuthorChatBatchReceiptV3|AuthorPersistentScopeReceiptV1
export interface AuthorNativeGenerateRawRequestV1 extends AuthorNativeCallerV1 {
  readonly options:MvuJsonObject
  readonly operationId:string
  readonly libraryReads?:readonly import('./author-native-helper-types.js').AuthorNativeRealmLibraryReadV1[]
}
export interface AuthorNativeGeneratedTaskV1 {
  readonly text:string
  readonly task:AuthorDialogTaskRefV1
  readonly details:{readonly content:string;readonly reasoning?:string;readonly reasoning_signature?:string;
    readonly tool_calls?:readonly {readonly id:string;readonly type:'function';
      readonly function:{readonly name:string;readonly arguments:string};readonly thought_signature?:string}[]}
}
export interface AuthorNativeGenerationUpdateV1 {
  readonly cursor:number
  readonly deltas:readonly {readonly kind:'text'|'reasoning';readonly delta:string}[]
  readonly settled:boolean
  readonly result?:AuthorNativeGeneratedTaskV1
  readonly error?:string
  readonly filter?:{readonly invocationId:string;
    readonly descriptor:import('./author-native-helper-types.js').AuthorNativeGenerationFilterV1;readonly consumer:'scan'|'chat'}
}
export interface AuthorNativeWorldbookRequestV1 extends AuthorNativeCallerV1 {
  readonly name:string
  readonly operationId:string
  readonly expectedDataSha256:string
  readonly target:AuthorWorldbookReadTargetV1
  readonly read:AuthorNativeNamespaceRequestV1['read']
  readonly mutation:AuthorWorldbookMutationV1
}
export interface AuthorNativeWorldbookReplyV1 {
  readonly result:AuthorWorldbookResultV1
  readonly readError?:AuthorWorldbookReadErrorV1
  /** The returned entries belong to the accompanying snapshot's captured book. */
  readonly worldbookReadCurrent?:true
  readonly target?:AuthorWorldbookReadTargetV1
  readonly worldbook?:readonly WorldbookEntryWireV1[]
  readonly new_entries?:readonly WorldbookEntryWireV1[]
  readonly deleted_entries?:readonly WorldbookEntryWireV1[]
  readonly deletedBookId?:string
  readonly bindings?:AuthorWorldbookBindingCaptureV1
}
export interface AuthorNativeWorldbookManagementRequestV1 extends AuthorNativeCallerV1 {
  readonly operationId:string
  readonly expectedDataSha256:string
  readonly read:AuthorNativeNamespaceRequestV1['read']
  readonly mutation:AuthorWorldbookManagementV1
}
export interface AuthorNativePersonaRequestV1 extends AuthorNativeCallerV1 {
  readonly operationId:string
  readonly expectedDataSha256:string
  readonly mutation:NativePersonaMutationV1
}
export interface AuthorNativePersonaReplyV1 {readonly result:NativePersonaMutationResultV1}
export interface AuthorNativeSaveRequestV1 extends AuthorNativeCallerV1 {
  readonly requestId:number
  readonly generation:string
  readonly readRevision:number
}
export type AuthorBrowserWorldbookMutationReply=AuthorNativeWorldbookReplyV1
  &{readonly snapshot?:AuthorBrowserSnapshot}
export type AuthorBrowserPersonaMutationReply=AuthorNativePersonaReplyV1
  &{readonly snapshot?:AuthorBrowserSnapshot}
export type AuthorBrowserRequest=
  |{action:'mvu-trial';binding:AuthorNativeBindingV1;realmId:string;
    request:import('./roleplay-author-mvu-trial.js').AuthorMvuTrialRequestV1}
  |{action:'ack-library-reads';binding:AuthorNativeBindingV1;
    captures:readonly (import('./author-native-helper-types.js').AuthorNativeLibraryReadCaptureV1&{readonly realmId:string})[]}
  |{action:'character-regex-replace';binding:AuthorNativeBindingV1;request:AuthorNativeCharacterRegexRequestV1}
  |{action:'named-character-worldbook-bind';binding:AuthorNativeBindingV1;request:AuthorNativeNamedCharacterWorldbookRequestV1}
  |{action:'retry-character-library';sessionId:string;operation:AuthorNativeCharacterLibraryMutationV1}
  |{action:'mutate-script-buttons';binding:AuthorNativeBindingV1;
    request:import('./author-native-helper-types.js').AuthorNativeScriptButtonsRequestV1}
  |{action:'mutate-script-info';binding:AuthorNativeBindingV1;
    request:import('./author-native-helper-types.js').AuthorNativeScriptInfoRequestV1}
  |{action:'mutate-message-body';binding:AuthorNativeBindingV1;realmId:string;
    read:AuthorNativeNamespaceRequestV1['read'];request:AuthorMessageBodyRequestV1}
  |{action:'confirm-message-body';sessionId:string;operationId:string}
  |{action:'retry-message-body';binding:AuthorNativeBindingV1;realmId:string;
    sourceProgramSha256:string;request:AuthorMessageBodyRequestV1}
  |{action:'mutate-prompts';binding:AuthorNativeBindingV1;request:import('./author-native-helper-types.js').AuthorNativePromptMutationRequestV1}
  |{action:'filter-complete';binding:AuthorNativeBindingV1;result:import('./roleplay-author-browser-generation-types.js').BrowserFilterCompletion}
  |{action:'attach';sessionId:string;binding?:AuthorNativeBindingV1;characterEpoch?:string;characterEntriesEpoch?:string;
    presetRevision?:number;openingIndex?:number}
  |{action:'capture';binding:AuthorNativeBindingV1}
  |{action:'save';binding:AuthorNativeBindingV1;
    request:AuthorNativeSaveRequestV1;operation:MvuPlayerEditRequest}
  |{action:'mutate-opening-variants';binding:AuthorNativeBindingV1;realmId:string;
    read:AuthorNativeNamespaceRequestV1['read'];request:OpeningVariantMutationRequestV1}
  |{action:'confirm';operation:MvuPlayerEditRequest}
  |{action:'retry';operation:MvuPlayerEditRequest}
  |{action:'dispose';binding:AuthorNativeBindingV1}
  |{action:'generation-requirement';sessionId:string}
  |{action:'generation-readiness';binding:AuthorNativeBindingV1}
  |{action:'generation-wait';binding:AuthorNativeBindingV1;registrations:readonly BrowserCallbackRegistration[];
    registrationRevision?:number;sourceCursor?:string}
  |{action:'generation-registrations';binding:AuthorNativeBindingV1;registrations:readonly BrowserCallbackRegistration[];
    registrationRevision:number}
  |{action:'generation-complete';binding:AuthorNativeBindingV1;result:BrowserGenerationResult}
  |{action:'mvu-hook-complete';binding:AuthorNativeBindingV1;result:BrowserMvuHookCompletion}
  |{action:'generate-raw';binding:AuthorNativeBindingV1;request:AuthorNativeGenerateRawRequestV1}
  |{action:'start-author-generation';binding:AuthorNativeBindingV1;request:AuthorNativeGenerateRawRequestV1}
  |{action:'author-generation-next';binding:AuthorNativeBindingV1;
    request:{readonly realmId:string;readonly operationId:string;readonly cursor:number}}
  |{action:'stop-author-generation';binding:AuthorNativeBindingV1;
    request:{readonly realmId:string;readonly operationId:string}}
  |{action:'author-generation-filter-result';binding:AuthorNativeBindingV1;
    request:{readonly realmId:string;readonly operationId:string;readonly invocationId:string;readonly accepted:boolean;
      readonly error?:string;readonly libraryReads?:readonly import('./author-native-helper-types.js').AuthorNativeRealmLibraryReadV1[]}}
  |{action:'execute-commands';binding:AuthorNativeBindingV1;realmId:string;request:AuthorNativeCommandRequestV1}
  |{action:'read-source-resource';binding:AuthorNativeBindingV1;request:AuthorScriptResourceRequestV1&AuthorNativeCallerV1}
  |{action:'mutate-worldbook';binding:AuthorNativeBindingV1;request:AuthorNativeWorldbookRequestV1}
  |{action:'manage-worldbook';binding:AuthorNativeBindingV1;request:AuthorNativeWorldbookManagementRequestV1}
  |{action:'manage-preset';binding:AuthorNativeBindingV1;realmId:string;operation:CommunityAuthorPresetOperationV1}
  |{action:'read-worldbook';binding:AuthorNativeBindingV1;realmId:string;name:string;
    expectedDataSha256:string;read:AuthorNativeNamespaceRequestV1['read']}
  |{action:'retry-worldbook';sessionId:string;operationId:string;locator?:AuthorWorldbookRetryLocatorV1}
  |{action:'mutate-persona';binding:AuthorNativeBindingV1;request:AuthorNativePersonaRequestV1}
  |{action:'retry-persona';sessionId:string;operationId:string}
  |{action:'cleanup-prompts';binding:AuthorNativeBindingV1;request:BrowserPromptCleanupRequestV3}
  |{action:'mutate-author-namespace';binding:AuthorNativeBindingV1;request:AuthorNativeNamespaceRequestV1}
  |{action:'confirm-author-namespace';sessionId:string;operation:AuthorOrdinaryNamespaceOperationV1}
  |{action:'retry-author-namespace';binding:AuthorNativeBindingV1;realmId:string;operation:AuthorOrdinaryNamespaceOperationV1}
type ScriptButtonMutationReply=Pick<import('./roleplay-author-script-buttons-core.js').AuthorScriptButtonResultV1,
  'schemaVersion'|'kind'|'receipt'>

export type AuthorBrowserReply<ReadBook=AuthorWorldbookHelperCaptureV1>=(
  |{ok:true;kind:'mvu-trial';result:import('./roleplay-author-mvu-trial.js').AuthorMvuTrialReplyV1}
  |{ok:true;kind:'library-reads-acknowledged'}
  |{ok:true;kind:'character-library-mutated';value:AuthorNativeCharacterLibraryMutationResultV1;snapshot?:AuthorBrowserSnapshot}
  |{ok:true;kind:'script-buttons-mutated'|'script-info-mutated';result:ScriptButtonMutationReply;
    snapshot?:AuthorBrowserSnapshot}
  |{ok:true;kind:'message-body-mutated';result:AuthorMessageEditResultV1;snapshot?:AuthorBrowserSnapshot}
  |{ok:true;kind:'message-body-confirmed';result:AuthorMessageEditResultV1}
  |{ok:true;kind:'prompts-mutated';retiredFilterCallbackIds?:readonly string[];snapshot?:AuthorBrowserSnapshot}
  |{ok:true;kind:'attached';attachment:AuthorBrowserAttachment}
  |{ok:true;kind:'inactive';code:string}
  |{ok:true;kind:'snapshot';snapshot:AuthorBrowserSnapshot}
  |{ok:true;kind:'saved';result:MvuPlayerEditResponse;snapshot?:AuthorBrowserSnapshot;
    sourceEvents?:readonly AuthorNativeSourceEventV1[]}
  |{ok:true;kind:'opening-variants-mutated';result:OpeningVariantMutationResult;snapshot?:AuthorBrowserSnapshot}
  |{ok:true;kind:'confirmed';result:MvuPlayerEditResponse}
  |{ok:true;kind:'disposed'}
  |{ok:true;kind:'generation-requirement';requiresReader:boolean}
  |{ok:true;kind:'generation-ready'}
  |{ok:true;kind:'generation-invocation';invocation:BrowserAuthorInvocation}
  |{ok:true;kind:'generation-acknowledged'}
  |{ok:true;kind:'generated';result:AuthorNativeGeneratedTaskV1;snapshot?:AuthorBrowserSnapshot}
  |{ok:true;kind:'generation-started';operationId:string;generationId:string}
  |{ok:true;kind:'generation-update';update:AuthorNativeGenerationUpdateV1;snapshot?:AuthorBrowserSnapshot}
  |{ok:true;kind:'generation-stopped';stopped:boolean}
  |{ok:true;kind:'generation-filter-acknowledged'}
  |{ok:true;kind:'commands-executed';result:AuthorNativeCommandResultV1;snapshot?:AuthorBrowserSnapshot}
  |{ok:true;kind:'source-resource';value:MvuJsonValue}
  |{ok:true;kind:'worldbook-mutated';reply:AuthorBrowserWorldbookMutationReply}
  |{ok:true;kind:'worldbook-managed';reply:AuthorBrowserWorldbookMutationReply}
  |{ok:true;kind:'preset-managed';result:CommunityAuthorPresetResultV1;catalog:CommunityAuthorPresetCatalogV1;
    snapshot?:AuthorBrowserSnapshot}
  |{ok:true;kind:'preset-refused';operationId:string;code:string}
  |{ok:true;kind:'worldbook-read';book:ReadBook}
  |{ok:true;kind:'worldbook-retried';result:AuthorNativeWorldbookReplyV1['result']}
  |{ok:true;kind:'persona-mutated';reply:AuthorBrowserPersonaMutationReply}
  |{ok:true;kind:'persona-retried';result:AuthorNativePersonaReplyV1['result']}
  |{ok:false;code:string;error?:string}
  |{ok:true;kind:'prompts-cleaned'}
  |{ok:true;kind:'author-namespace-mutated';reply:AuthorNativeNamespaceReplyV1;snapshot?:AuthorBrowserSnapshot}
  |{ok:true;kind:'author-namespace-confirmed';receipt:AuthorNativeNamespaceReceiptV1}
)&{readonly characterLibrary?:AuthorCharacterLibraryPacketV1}
