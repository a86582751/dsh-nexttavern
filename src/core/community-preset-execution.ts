import {createHash} from 'node:crypto'
import {nativeInputSha256} from 'dsh-nexttavern-native-agent-loop'
import type {
  NativeMaterialSelectedBaseV1,NativeRequestMaterialPrepareInputV1,NativeRequestMaterialTransformV1,
  NativeMessageProjectionV1,NativeStoryRequestPolicyV1,NativeStoryMaterialHooksV1,
} from 'dsh-nexttavern-native-agent-loop'
import type {CommunityPresetPolicy} from './community-presets.js'
import type {CommunityVariableAttempt} from './community-preset-variables.js'
import type {CommunityJson,CommunityPresetPrompt,CommunityPromptRole,CommunityMarker} from './community-preset-types.js'
import {orderedCommunityPresetPrompts,COMMUNITY_PRESET_ATTACHMENT_DEFAULTS as attachDefaults} from './community-preset-types.js'
import {resolveCommunityPresetSamplingV1} from './community-preset-sampling.js'
import type {CommunityPresetConditionsResultV1} from './community-preset-profiles.js'
import type {produceRoleplayTavernLayoutV1,TavernNativeFinalLoreTextV1} from './roleplay-tavern-layout.js'
import type {TavernLoreEvaluationPlanV1} from './tavern-lore-evaluator-types.mjs'
import {communityChatHeading,communityExampleSections,createCommunityMacroEvaluator} from './community-preset-macros.js'
import type {CommunityMacroWrite} from './community-preset-macros.js'
import type {TavernOrdinaryPreparationStage} from './roleplay-tavern-ordinary-stage.js'
import type {TavernSharedScopePreparationStageV1} from './roleplay-tavern-shared-scope-stage.js'
import {createCommunitySanitizer,communityResponseHooks} from './community-preset-response.js'
import {renderCommunityOverrideV1} from './roleplay-author-contributions.js'
import {MAINTENANCE_BOOK_MIN_CHARS} from './tavern-task-worldbook.js'

type Data=Record<string,CommunityJson>
type Row=NativeMaterialSelectedBaseV1['messages'][number]
type Insertion=NativeRequestMaterialTransformV1['insertions'][number]
type Layout=Pick<ReturnType<typeof produceRoleplayTavernLayoutV1>,
  'requiredSections'|'sections'|'insertions'|'anchoredInsertions'>
  &Partial<Pick<ReturnType<typeof produceRoleplayTavernLayoutV1>,'loreSections'|'loreOutlets'>>
  &{layout:{readonly outlets:readonly {name:string;text:string}[]}}
type TextPart={role:CommunityPromptRole;text:string;prompt?:CommunityPresetPrompt;rank:number;loreEntryIds?:string[]
  source?:string;collectionRef?:string}
const roleRank:Record<CommunityPromptRole,number>={assistant:0,user:1,system:2}
const systemBoundary=new Set(['newMainChat','newChat','groupNudge'])
const agentMarkers=new Set(['agentSystemPrompt','agentTask','agentResults'])
export const isCommunitySystemBoundaryV1=(identifier:string)=>systemBoundary.has(identifier)
const squashable=(part:TextPart)=>part.role==='system'&&!!part.prompt
  &&(part.prompt.injectionPosition===1||!isCommunitySystemBoundaryV1(part.prompt.identifier))
function systemSection(parts:readonly TextPart[],squash:boolean) {
  return parts.map((part,index)=>{
    if(!index)return part.text
    const previous=parts[index-1]!
    const adjacent=part.rank===previous.rank+1&&previous.prompt?.injectionPosition!==1
      &&part.prompt?.injectionPosition!==1&&squashable(previous)&&squashable(part)
    return (squash&&adjacent?'\n':'\n\n')+part.text
  }).join('')
}

/** ST collects in-chat buckets at each depth, then reverses them into chat
 * order. Keep the original order inside a role bucket and leave tool cuts to
 * Native. Relative prompts never merge across the chat-history marker. */
function orderInjections(parts:TextPart[],squash:boolean,absolute:boolean) {
  if(absolute)parts.sort((a,b)=>b.prompt!.injectionDepth-a.prompt!.injectionDepth
    ||a.prompt!.injectionOrder-b.prompt!.injectionOrder||roleRank[a.role]-roleRank[b.role]||a.rank-b.rank)
  const sequence:TextPart[]=[]
  for(const part of parts) {
    const prior=sequence.at(-1)
    const samePlace=prior&&(!absolute||prior.prompt!.injectionDepth===part.prompt!.injectionDepth)
    if(prior&&samePlace&&prior.role===part.role&&(
      absolute&&prior.prompt!.injectionOrder===part.prompt!.injectionOrder
      ||squash&&squashable(prior)&&squashable(part))) {
      prior.source=(prior.source??prior.prompt?.content??prior.text)+'\n'+(part.prompt?.content??part.text)
      prior.text+='\n'+part.text
      if(part.loreEntryIds?.length)(prior.loreEntryIds??=[]).push(...part.loreEntryIds)
    }else sequence.push({...part,loreEntryIds:part.loreEntryIds?.slice()})
  }
  return sequence
}
const object=(value:unknown):Data=>value&&typeof value==='object'&&!Array.isArray(value)?value as Data:{}
const text=(value:unknown)=>typeof value==='string'?value:''
const sha=(value:string)=>createHash('sha256').update(value).digest('hex')
const rowRef=(row:Row)=>({id:row.id,messageSha256:row.messageSha256})
const rowText=(row:Row)=>row.message.content.filter(block=>block.type==='text').map(block=>block.text).join('\n')
const replayOwned=(row:Row)=>Object.hasOwn(object(row.message.source),'replayState')
const plain=(row:Row)=>['user','assistant'].includes(row.role)&&row.message.content.every(block=>
  block.type==='text'&&Object.keys(block).every(key=>key==='type'||key==='text'))
const clone=<T>(value:T):T=>structuredClone(value)

/** TauriTavern's attach-existing position addresses a chronological role
 * bucket. The caller supplies history only, before any request insertions. */
export function createCommunityAttachmentTargetsV1<T extends {readonly role:string}>(rows:readonly T[]) {
  const buckets=new Map<string,T[]>()
  for(const row of rows) {
    const matches=buckets.get(row.role)
    if(matches)matches.push(row)
    else buckets.set(row.role,[row])
  }
  return (prompt:CommunityPresetPrompt)=>{
    const role=String(prompt.raw.attach_role??attachDefaults.attach_role).trim(),matches=buckets.get(role)
    const index=Number(prompt.raw.attach_index??attachDefaults.attach_index)
    if(!matches||!Number.isInteger(index))return
    const position=index<0?Math.max(0,matches.length+index):Math.min(matches.length-1,(index||1)-1)
    const side=String(prompt.raw.attach_side??attachDefaults.attach_side).trim()
    return {target:matches[position]!,start:side==='start',defaulted:side!=='start'&&side!=='end'}
  }
}

/** Signed content must retain its original blocks. In this case the caller
 * inserts a separate message at the same edge of the group. */
export function communityAttachmentBlockV1(message:{readonly source?:unknown;readonly content:readonly {readonly type:string}[]},
  start:boolean):number {
  if(Object.hasOwn(object(message.source),'replayState'))return -1
  const index=start?message.content.findIndex(block=>block.type==='text'):message.content.findLastIndex(block=>block.type==='text')
  if(index<0||Object.keys(message.content[index]!).some(key=>key!=='type'&&key!=='text'))return -1
  return index
}

export function joinCommunityAttachmentV1(existing:string,addition:string,start:boolean):string {
  if(!existing)return addition
  return start?addition+'\n\n'+existing:existing+'\n\n'+addition
}

type Attachment={prompt:CommunityPresetPrompt;value:string;loreEntryIds:string[];result:CommunityExecutionRecord['prompts'][number]}
type BlockEdits=Map<string,Map<number,string>>
function projectBlock(edited:BlockEdits,row:Row,index:number,transform:(text:string)=>string) {
  const block=row.message.content[index]!
  if(block.type!=='text')return
  const changes=edited.get(row.id),before=changes?.get(index)??block.text,after=transform(before)
  if(after===before)return
  if(after===block.text) {
    changes?.delete(index)
    if(!changes?.size)edited.delete(row.id)
  }else if(changes)changes.set(index,after)
  else edited.set(row.id,new Map([[index,after]]))
}

function attachHistory(parts:Attachment[],rows:readonly Row[],edited:BlockEdits,adaptations:CommunityExecutionRecord['adaptations']) {
  const resolve=createCommunityAttachmentTargetsV1(rows)
  const before:Omit<NonNullable<Layout['anchoredInsertions']>[number],'stableOrder'>[]=[],after:typeof before=[]
  const lore=new Map<string,{index:number;ids:string[]}[]>(),anchoredLore=new Map<string,string[]>()
  const missing:string[]=[],defaulted:string[]=[]
  for(const {prompt,value,loreEntryIds,result} of parts) {
    const target=resolve(prompt),row=target?.target,role=row?.role
    if(!target||!row||role!=='user'&&role!=='assistant') {
      missing.push(prompt.identifier)
      result.disposition='attachment-skipped'
      continue
    }
    if(target.defaulted)defaulted.push(prompt.identifier)
    const index=communityAttachmentBlockV1(row.message,target.start)
    if(index<0) {
      const contributionRef=`community-${prompt.identifier}`
      const collection=target.start?before:after
      collection.push({contributionRef,sourceSha256:sha(prompt.content),renderedText:value,renderedSha256:result.sha256,
        requestedRole:role,anchor:{schemaVersion:1,encoding:'native-selected-message-anchor-v1',
          side:target.start?'before':'after',target:{...rowRef(row),role}}})
      if(loreEntryIds.length)anchoredLore.set(contributionRef,loreEntryIds)
    }else {
      projectBlock(edited,row,index,current=>joinCommunityAttachmentV1(current,value,target.start))
      if(loreEntryIds.length) {
        const entries=lore.get(row.id)??[]
        entries.push({index,ids:loreEntryIds})
        lore.set(row.id,entries)
      }
    }
  }
  if(missing.length)adaptations.push({code:'attach-target-unavailable',identifiers:missing})
  if(defaulted.length)adaptations.push({code:'attach-side-defaulted',identifiers:defaulted})
  // Repeated prepends put the last one first. Appends preserve source order.
  return {anchors:before.reverse().concat(after),lore,anchoredLore}
}

export function renderAuxiliaryPresetInstructions(prompts: readonly CommunityPresetPrompt[],
  createMacros: () => ReturnType<typeof createCommunityMacroEvaluator>): string | undefined {
  let macros: ReturnType<typeof createCommunityMacroEvaluator> | undefined
  const guidance = prompts.flatMap(prompt => {
    const source = prompt.content.trim()
    if (!source) return []
    if (!source.includes('{{')) return source
    try {
      return (macros ??= createMacros()).render(source).trim() || []
    } catch {
      // A story-only or malformed macro must not prevent auxiliary work.
      return []
    }
  }).join('\n\n')
  if (guidance) return '社区预设附加指令。仅采用适用于当前辅助任务的内容，下方任务的目标、工具与结果格式优先。\n\n' + guidance
}

type CommunityLoreMetadata=readonly {entryId:string;name:string;constant:boolean;dynamic:boolean}[]
export interface CommunityExecutionInput {
  policy:CommunityPresetPolicy
  selection?:CommunityPromptSelectionV1
  systemAtDepth?:boolean
  variableAttempt:CommunityVariableAttempt
  ordinary?:TavernOrdinaryPreparationStage
  shared?:TavernSharedScopePreparationStageV1
  selected:NativeMaterialSelectedBaseV1
  historyRows:readonly Row[]
  seed:string
  clockEpochMs:number
  inputText:string
  aliases:Record<string,string>
  cardData:unknown
  /** Capture-owned data is derived only when Dream consumes worldbook outlets. */
  loreEntries?:CommunityLoreMetadata|((neededIds:ReadonlySet<string>)=>CommunityLoreMetadata)
  promptHistoryTextEdits?:NativeMessageProjectionV1['textEdits']
}
export interface CommunityExecutionFinish {
  native:Pick<NativeRequestMaterialPrepareInputV1,'finalAssembly'>
  layout:Layout
  finalLore:readonly TavernNativeFinalLoreTextV1[]
  renderedAuthor:{cardsText:string;rulesText:string;examplesText:string}
  /** Already rendered once from mapped current fields. Omitted keys in this
   * object are deliberately empty; residual author sections stay independent. */
  renderedMarkers?:Partial<Record<CommunityMarker,string>>
  renderedOverrides?:Readonly<Partial<Record<'main'|'jailbreak',string>>>
  evaluation:Pick<TavernLoreEvaluationPlanV1,'placements'>
  /** One deterministic final expansion after all same-phase EJS effects. */
  finalizeText?(text:string):string
}
export interface CommunityExecutionRecord {
  schemaVersion:1
  presetId:string
  fingerprint:string
  attempt:CommunityVariableAttempt
  writes:CommunityMacroWrite[]
  randomDraws:number
  adaptations:{code:string;identifiers?:string[]}[]
  consumedMarkers:string[]
  prompts:{identifier:string;role:CommunityPromptRole;chars:number;sha256:string;disposition:string;fixedSlot?:true}[]
}

export interface CommunityPromptSelectionV1 {
  prompts:CommunityPresetPrompt[]
  /** Only a slot present in this order owns the corresponding ST card rule.
   * A disabled or locked slot must not leak through the residual author text. */
  slots:Partial<Record<'main'|'jailbreak','override'|'blocked'>>
  adaptations:CommunityExecutionRecord['adaptations']
}

export function communityGenerationTriggers(prompt:CommunityPresetPrompt){
  const triggers=prompt.raw.injection_trigger
  return Array.isArray(triggers)&&triggers.length?triggers:undefined
}

/** One decision for macro side effects, card fields, WI markers and layout.
 * Match ST PromptManager: an empty trigger list allows every generation. */
export function selectCommunityPromptsV1(ordered:readonly CommunityPresetPrompt[],type:'normal'|'regenerate',
  conditions?:CommunityPresetConditionsResultV1):CommunityPromptSelectionV1 {
  const prompts:CommunityPresetPrompt[]=[],slots:CommunityPromptSelectionV1['slots']={}
  const skipped:string[]=[],missing:string[]=[],inactive:string[]=[],adaptations:CommunityExecutionRecord['adaptations']=[]
  for(const prompt of ordered) {
    if(prompt.unused||prompt.configurationOnly)continue
    const id=prompt.identifier,triggers=communityGenerationTriggers(prompt)
    const enabled=conditions&&Object.hasOwn(conditions.decisions,id)?conditions.decisions[id]:prompt.enabled
    const match=!triggers||triggers.includes(type)
    if(id==='main'||id==='jailbreak') {
      slots[id]=enabled&&(match||id==='main')&&prompt.raw.forbid_overrides!==true?'override':'blocked'
    }
    if(!enabled)continue
    if(!match) {
      skipped.push(id)
      // The upstream main placeholder remains available for a card override.
      if(id==='main'&&slots.main==='override')prompts.push({...prompt,content:''})
      continue
    }
    if(agentMarkers.has(id)) {
      inactive.push(id)
      continue
    }
    if(!prompt.marker&&prompt.raw.marker===true&&!prompt.content&&id!=='main'&&id!=='jailbreak') {
      missing.push(id)
      continue
    }
    prompts.push(prompt)
  }
  if(skipped.length)adaptations.push({code:'trigger-mismatch',identifiers:skipped})
  if(missing.length)adaptations.push({code:'marker-material-unavailable',identifiers:missing})
  if(inactive.length)adaptations.push({code:'agent-marker-inactive',identifiers:inactive})
  if(conditions?.errors.length)adaptations.push({code:'condition-failed',identifiers:[...conditions.errors]})
  return {prompts,slots,adaptations}
}

/** Every history target comes from Native. A projection may not cross a real
 * tool/media/opaque row or an insertion boundary already owned by the layout. */
function historyRuns(rows:readonly Row[],selected:NativeMaterialSelectedBaseV1,insertions:readonly Insertion[],
  anchoredInsertions:NonNullable<NativeRequestMaterialTransformV1['anchoredInsertions']>) {
  const positions=new Map(selected.messages.map((row,index)=>[row.id,index]))
  const cuts=new Set(insertions.map(row=>selected.messages.length-row.requestedDepth))
  for(const row of anchoredInsertions)cuts.add(positions.get(row.anchor.target.id)!+(row.anchor.side==='after'?1:0))
  const runs:Row[][]=[];let current:Row[]=[]
  for(const row of rows){
    const index=positions.get(row.id)!,previous=current.at(-1)
    if(!plain(row)){
      if(current.length)runs.push(current)
      current=[];continue
    }
    if(previous&&(index!==positions.get(previous.id)!+1||cuts.has(index))){runs.push(current);current=[]}
    current.push(row)
  }
  if(current.length)runs.push(current)
  return runs
}

function adviceText(assistant:string,user:string,configuration:Data) {
  const advice=/<advice\b[^>]*>(?:(?!<advice\b|<\/(?:konatan_planning(?:~[^>]*)?|details|script|think(?:ing)?)\s*>)[\s\S])*?<\/advice\s*>/gi
  const head=configuration.position==='head'
  const source=head||configuration.stripModelAdvice!==false?assistant.replace(advice,''):assistant
  if(!head)return `${source.trimEnd()}${source.trimEnd()?'\n\n':''}<advice>${user}</advice>`
  const ending=[...source.matchAll(/<\/konatan_planning(?:~[^>]*)?\s*>/gi)].at(-1)
  if(!ending)return `<advice>${user}</advice>${source.trim()?'\n\n'+source.trim():''}`
  const split=ending.index!+ending[0].length
  return `${source.slice(0,split).trimEnd()}\n\n<advice>${user}</advice>${source.slice(split).trim()?'\n\n'+source.slice(split).trim():''}`
}

const escapePattern=(value:string)=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
function rebornFragments(role:CommunityPromptRole,content:string,userMarker:string,assistantMarker:string) {
  const fragments:{role:CommunityPromptRole;text:string}[]=[]
  const source=content
  let cursor=0,current=role
  const markers=[userMarker,assistantMarker].filter(Boolean).sort((a,b)=>b.length-a.length)
  if(!markers.length)return [{role,text:source.trim()}].filter(part=>part.text)
  const pattern=new RegExp(markers.map(escapePattern).join('|'),'g')
  for(const match of source.matchAll(pattern)){
    const before=source.slice(cursor,match.index).trim();if(before)fragments.push({role:current,text:before})
    current=match[0]===userMarker?'user':'assistant';cursor=match.index!+match[0].length
  }
  const tail=source.slice(cursor).trim();if(tail)fragments.push({role:current,text:tail})
  return fragments
}
const fake=(role:string,content:string)=>`{"role":${JSON.stringify(role)},"content":"${content}"}`

export function createCommunityPresetExecution(input:CommunityExecutionInput) {
  const preset=input.policy.preset
  if(!preset)throw Error('社区预设执行需要已选择的预设')
  const features=object(input.policy.effective.features[preset.profile.id])
  const baseConfiguration=object(preset.profile.configuration[preset.profile.id])
  const configuration={...baseConfiguration,...features}
  const transport={...preset.profile.transport,...object(configuration.transport)},toolEnabled=transport.enabled!==false
  let dreamMode=false,rebornMode=false,izumiMode=false,toolName='',controlPrompt=''
  switch(preset.profile.transport.kind??'standard') {
    case 'standard':
      break
    case 'dream':
      dreamMode=true
      break
    case 'izumi':
      izumiMode=true
      break
    case 'kemini':
      if(toolEnabled) {
        toolName=text(transport.toolName)||`emit_complete_response_${sha(input.seed).slice(0,24)}`
        controlPrompt=`Call the \`${toolName}\` function exactly once and put your complete final reply in its \`content\` argument. Do not write any of the final reply outside that call. Use any other available tools normally when they are needed.`
      }
      break
    case 'reborn':
      rebornMode=true
      if(toolEnabled)toolName=text(transport.toolName)||'game_content'
      break
    default:
      throw Error('COMMUNITY_PROFILE_TRANSPORT_UNSUPPORTED')
  }
  const outlets:Record<string,string>={}
  let renderingOverride=false
  const macros=createCommunityMacroEvaluator({seed:input.seed,pickSeed:input.variableAttempt.sessionId,clockEpochMs:input.clockEpochMs,
    aliases:{...input.aliases,lastUserMessage:input.inputText,input:input.inputText},
    chat:input.variableAttempt.chat,global:input.variableAttempt.global,outlets,
    resolveUnknown:body=>renderingOverride&&body.trim().toLowerCase()==='original'?'{{original}}':undefined,
    ordinary:input.ordinary,shared:input.shared})
  function renderPlainAuthor(value:string,override=false) {
    if(!override)return macros.render(value)
    // Only a proven card override can defer its parent to the prepared slot.
    renderingOverride=true
    try{return macros.render(value)}finally{renderingOverride=false}
  }
  const selection=input.selection??selectCommunityPromptsV1(orderedCommunityPresetPrompts(preset),'normal')
  const {prompts}=selection
  // An outlet reader moved ahead of WI is also a chronology boundary: later
  // writes must wait beside it until finish has bound the actual outlet text.
  const prefixStop=prompts.findIndex(prompt=>prompt.marker==='worldInfoBefore'||prompt.marker==='worldInfoAfter'
    ||!prompt.marker&&/\{\{\s*(?:outlet|压缩相邻消息)\s*::/i.test(prompt.content))
  const rendered=new Map<string,string>()
  let prefixed=false
  const bindings=()=>({chat:clone(macros.chat),global:clone(macros.global)})
  const prefix=()=>{
    if(!prefixed){
      for(const prompt of prompts.slice(0,prefixStop<0?prompts.length:prefixStop)){
        if(!prompt.marker)rendered.set(prompt.identifier,macros.render(prompt.content))
      }
      prefixed=true
    }
    return bindings()
  }
  return {prefix,renderPlainAuthor,get bindings(){return bindings()},finish(finish:CommunityExecutionFinish) {
    prefix()
    const {layout,native}=finish
    const adaptations=[...selection.adaptations],consumedMarkers:string[]=[]
    const results:CommunityExecutionRecord['prompts']=[]
    const loreSections=new Map(layout.loreSections?.map(row=>[row.name,row.entryIds])),
      loreOutlets=new Map(layout.loreOutlets?.map(row=>[row.name,row.entryIds])),
      loreMessages=new Map<string,readonly string[]>()
    const sections=layout.sections.map(section=>({...section}))
    const requiredSections=[...layout.requiredSections]
    let insertions:Insertion[]=[...layout.insertions]
    let anchoredInsertions=[...layout.anchoredInsertions]
    const sectionByName=new Map(sections.map(section=>[section.name,section]))
    const consumed=new Set<string>()
    const consumeSection=(name:string)=>{
      const section=sectionByName.get(name)
      if(!section||consumed.has(name))return ''
      consumed.add(name);const value=section.replacementText;section.replacementText='';return value
    }
    for(const outlet of layout.layout.outlets)outlets[outlet.name]=outlet.text
    const processingBase=object(baseConfiguration.messageProcessing)
    const processingOverrides=object(features.messageProcessing)
    const processing:Data={...processingBase,...processingOverrides,
      chat_history:{...object(processingBase.chat_history),...object(processingOverrides.chat_history)},
      entry_processing:{...object(processingBase.entry_processing),...object(processingOverrides.entry_processing)},
      delimiter:{...object(processingBase.delimiter),...object(processingOverrides.delimiter)}}
    const dream=dreamMode&&processing.enabled!==false
    if(dream&&object(processing.entry_processing).mode==='worldbook'){
      const placementById=new Map<string,typeof finish.evaluation.placements[number]>()
      for(const placement of finish.evaluation.placements) {
        // Evaluation order owns the first placement, just as the former find.
        if(!placementById.has(placement.entryId))placementById.set(placement.entryId,placement)
      }
      const neededIds=new Set(finish.finalLore.filter(row=>{
        const placement=placementById.get(row.entryId)
        return placement&&placement.position!=='named-outlet'
      }).map(row=>row.entryId))
      const entries=neededIds.size?(typeof input.loreEntries==='function'
        ?input.loreEntries(neededIds):input.loreEntries??[]):[]
      const metadata=new Map(entries.map(entry=>[entry.entryId,entry]))
      const staticLore:TavernNativeFinalLoreTextV1[]=[],dynamicLore:TavernNativeFinalLoreTextV1[]=[]
      const movedIds=new Set<string>()
      for(const row of finish.finalLore){
        const placement=placementById.get(row.entryId)
        if(!placement||placement.position==='named-outlet')continue
        const entry=metadata.get(row.entryId)
        ;(entry?.constant&&!entry.dynamic?staticLore:dynamicLore).push(row);movedIds.add(row.entryId)
      }
      for(const [name,rows] of [['lora_constant',staticLore],['lora_key',dynamicLore]] as const){
        outlets[name]=rows.map(row=>row.text).filter(Boolean).join('\n\n')
        loreOutlets.set(name,rows.map(row=>row.entryId))
      }
      for(const name of ['roleplay:lore-before-character','roleplay:lore-after-character',
        'roleplay:lore-before-examples','roleplay:lore-after-examples'])consumeSection(name)
      const movedRefs=new Set([...movedIds].map(id=>`lore-${id}`))
      insertions=insertions.filter(row=>!movedRefs.has(row.contributionRef))
      anchoredInsertions=anchoredInsertions.filter(row=>!movedRefs.has(row.contributionRef))
      if(movedIds.size&&!metadata.size)adaptations.push({code:'dream-lore-without-static-metadata',identifiers:[...movedIds]})
    }
    let controlPlaced=false,examplesConsumed=false,afterHistory=false,relativeIndex=0
    const head:TextPart[]=[],tail:TextPart[]=[],chat:TextPart[]=[],attachments:Attachment[]=[]
    const cardMarkers=new Set(['charDescription','charPersonality','scenario'])
    type CollectionRow={text:string;source?:string;loreEntryIds?:string[]}
    const collection=(marker:CommunityMarker,parts:CollectionRow[])=>{
      const group=afterHistory?tail:head,body=parts.map(row=>row.text).join('\n')
      results.push({identifier:marker,role:'system',chars:body.length,sha256:sha(body),disposition:'marker'})
      // These messages precede the history cut. Neither attachment ordinal
      // nor injection depth may count a heading as an authored chat message.
      for(const part of parts){
        const rank=relativeIndex++
        group.push({...part,role:'system',rank,collectionRef:`preset-collection-${marker}-${rank}`})
      }
    }
    for(const [rank,prompt] of prompts.entries()){
      if(!toolEnabled&&rebornMode&&prompt.identifier===transport.promptIdentifier)continue
      let value=''
      const loreEntryIds:string[]=[]
      const markerSection=(name:string)=>{
        const section=consumeSection(name)
        if(section)loreEntryIds.push(...loreSections.get(name)??[])
        return section
      }
      if(prompt.marker){
        consumedMarkers.push(prompt.marker)
        const renderHeading=(source:string)=>{
          const heading=macros.render(source,0,name=>loreEntryIds.push(...loreOutlets.get(name)??[]))
          return finish.finalizeText?.(heading)??heading
        }
        if(prompt.marker==='chatHistory'){
          const source=text(preset.parameters.new_chat_prompt)
          const heading=communityChatHeading(source,renderHeading)
          if(heading)collection(prompt.marker,[{text:heading,source,loreEntryIds}])
          afterHistory=true;relativeIndex++;continue
        }
        if(cardMarkers.has(prompt.marker)||prompt.marker==='personaDescription'){
          if(!finish.renderedMarkers)throw Error('COMMUNITY_RENDERED_CARD_MARKERS_REQUIRED')
          value=finish.renderedMarkers[prompt.marker]??''
        }else if(prompt.marker==='worldInfoBefore')value=markerSection('roleplay:lore-before-character')
        else if(prompt.marker==='worldInfoAfter')value=markerSection('roleplay:lore-after-character')
        else if(prompt.marker==='dialogueExamples'&&!examplesConsumed){
          const examples=finish.renderedAuthor.examplesText,source=text(preset.parameters.new_example_chat_prompt)
          consumeSection('roleplay:examples');examplesConsumed=true
          const sections=communityExampleSections(examples,source,renderHeading)
          // ST's named example messages never squash into nearby instructions.
          const parts:CollectionRow[]=[]
          const heading=sections.heading?{text:sections.heading,source,loreEntryIds}:undefined
          const addLore=(name:string)=>{
            const body=consumeSection(name)
            if(body.trim())parts.push({text:body,loreEntryIds:loreSections.get(name)?.slice()})
          }
          addLore('roleplay:lore-before-examples')
          for(const block of sections.blocks){
            if(heading)parts.push(heading)
            parts.push({text:block})
          }
          addLore('roleplay:lore-after-examples')
          collection(prompt.marker,parts)
          continue
        }
      }else value=rendered.get(prompt.identifier)??macros.render(prompt.content,0,name=>{
        loreEntryIds.push(...loreOutlets.get(name)??[])
      })
      const slot=prompt.identifier
      if((slot==='main'||slot==='jailbreak')&&selection.slots[slot]==='override') {
        const override=finish.renderedOverrides?.[slot]
        if(override!==undefined) {
          value=renderCommunityOverrideV1(value,override)
          adaptations.push({code:'card-override',identifiers:[slot]})
        }
      }
      if(controlPrompt&&!controlPlaced&&value.includes(String(transport.controlAnchor??'<format>'))){
        const anchor=String(transport.controlAnchor??'<format>'),index=value.indexOf(anchor)
        value=value.slice(0,index)+controlPrompt+'\n'+value.slice(index);controlPlaced=true
      }
      value=finish.finalizeText?.(value)??value
      const attached=prompt.injectionPosition===2
      const trimmed=value.trim()
      if(attached||!trimmed)value=trimmed
      const result={identifier:prompt.identifier,role:prompt.role,chars:value.length,sha256:sha(value),
        ...prompt.role!=='system'&&value.length>=MAINTENANCE_BOOK_MIN_CHARS&&!prompt.marker
          &&prompt.raw.spreset_condition_enabled!==true&&!communityGenerationTriggers(prompt)
          ?{fixedSlot:true as const}:{},
        disposition:attached?(value?'attached':'attachment-skipped'):prompt.marker?'marker'
          :prompt.injectionPosition===1?'in-chat':afterHistory?'tail':'head'}
      results.push(result)
      if(!value)continue
      if(attached){attachments.push({prompt,value,loreEntryIds,result});continue}
      const part={role:prompt.role,text:value,prompt,rank:prompt.injectionPosition===1?rank:relativeIndex++,loreEntryIds}
      if(prompt.injectionPosition===1)chat.push(part)
      else (afterHistory?tail:head).push(part)
    }
    // Disabled/absent markers must not leave their original slot injected.
    for(const name of ['roleplay:lore-before-character','roleplay:lore-after-character',
      'roleplay:lore-before-examples','roleplay:lore-after-examples','roleplay:examples'])consumeSection(name)
    if(controlPrompt&&!controlPlaced)tail.push({role:'system',text:controlPrompt,rank:prompts.length})
    const positioned=input.systemAtDepth===true&&preset.profile.transport.kind==='standard'
    const squash=preset.parameters.squash_system_messages===true
    const firstRole=head.findIndex(part=>part.role!=='system'||part.collectionRef!==undefined)
    const systemHead=positioned&&firstRole>=0?head.slice(0,firstRole):head.filter(part=>part.role==='system')
    const leading=positioned?head.slice(systemHead.length):head.filter(part=>part.role!=='system')
    const systemTail=positioned?[]:[...tail,...chat].filter(part=>part.role==='system')
    const systemParts=[...systemHead,...systemTail]
    const systemText=systemSection(systemParts,squash)
    let systemLore=systemParts.flatMap(part=>part.loreEntryIds??[])
    if(systemTail.length){
      adaptations.push({code:'native-system-material-owned-section',identifiers:systemTail.flatMap(part=>part.prompt?[part.prompt.identifier]:[])})
    }
    if(!positioned&&firstRole>=0&&head.slice(firstRole).some(part=>part.role==='system'))
      adaptations.push({code:'native-system-head-precedes-role-material'})
    const communitySection=native.finalAssembly.sections.find(section=>section.name==='roleplay:community-preset')
    if(!communitySection)throw Error('社区预设缺少原生系统材料插槽')
    const expected=nativeInputSha256(communitySection)
    requiredSections.push({name:'roleplay:community-preset',sha256:expected})
    const community={name:'roleplay:community-preset',expectedSectionSha256:expected,replacementText:systemText,interpolate:false as const}
    sections.push(community)
    let nextOrder=Math.max(-1,...insertions.map(row=>row.stableOrder),...anchoredInsertions.map(row=>row.stableOrder))+1
    const add=(ref:string,value:string,role:CommunityPromptRole,depth:number,source=value)=>{
      if(!value)return
      const renderedSha256=sha(value)
      insertions.push({contributionRef:ref,sourceSha256:source===value?renderedSha256:sha(source),
        renderedText:value,renderedSha256,requestedRole:role,requestedDepth:depth,stableOrder:nextOrder++})
    }
    const place=(parts:TextPart[],depth?:number)=>{
      for(const part of orderInjections(parts,squash,depth===undefined)){
        if(!positioned&&part.role==='system')continue
        const ref=part.collectionRef??`community-${part.prompt?.identifier??part.rank}`
        add(ref,part.text,part.role,depth??part.prompt!.injectionDepth,part.source??part.prompt?.content??part.text)
        if(part.loreEntryIds?.length)loreMessages.set(ref,part.loreEntryIds)
      }
    }
    place(leading,input.selected.messages.length)
    place(chat)
    place(tail,0)
    const projection:NativeMessageProjectionV1={schemaVersion:1,encoding:'native-request-message-projection-v1',groups:[],textEdits:[]}
    const groups:NativeMessageProjectionV1['groups'][number][]=[]
    const textEdits:NonNullable<NativeMessageProjectionV1['textEdits']>[number][]=[]
    const edited=new Map<string,Map<number,string>>((input.promptHistoryTextEdits??[])
      .map(edit=>[edit.target.id,new Map(edit.blocks.map(block=>[block.index,block.text]))]))
    const attached=attachments.length?attachHistory(attachments,input.historyRows,edited,adaptations):undefined
    if(attached) {
      for(const anchor of attached.anchors)anchoredInsertions.push({...anchor,stableOrder:nextOrder++})
      for(const [ref,ids] of attached.anchoredLore)loreMessages.set(ref,ids)
    }
    const editText=(row:Row,transform:(text:string,index:number)=>string)=>{
      row.message.content.forEach((_,index)=>projectBlock(edited,row,index,current=>transform(current,index)))
    }
    const effectiveText=(row:Row)=>row.message.content.flatMap((block,index)=>block.type==='text'?[edited.get(row.id)?.get(index)??block.text]:[]).join('\n')
    const sanitizer=createCommunitySanitizer(preset.profile,features)
    const strategy=sanitizer.strategy(Number(input.aliases.chatMessageCount??input.historyRows.length))
    let adviceRow:Row|undefined
    if(izumiMode){
      const advice={...object(baseConfiguration.advice),...object(features.advice)}
      const lastUser=input.historyRows.findLastIndex(row=>row.role==='user')
      const user=input.historyRows[lastUser],assistant=input.historyRows.slice(0,lastUser).findLast(row=>row.role==='assistant')
      if(advice.enabled!==false&&user&&assistant&&rowText(user)){
        // Advice moves the model-facing user text after regex projection;
        // scanner/macros keep the independently captured original input.
        const userText=edited.has(user.id)?effectiveText(user):input.inputText||rowText(user),
          lastText=assistant.message.content.findLastIndex(block=>block.type==='text')
        const opaqueText=assistant.message.content.some(block=>block.type==='text'
          &&Object.keys(block).some(key=>key!=='type'&&key!=='text'))
        if(lastText>=0||replayOwned(assistant)||!rowText(assistant)){
          if(replayOwned(assistant)||opaqueText||!rowText(assistant)){
            const value=adviceText('',strategy==='input_only'?sanitizer.forward(userText):userText,advice)
            anchoredInsertions.push({contributionRef:`community-advice-${user.id}`,sourceSha256:sha(input.inputText),
              renderedText:value,renderedSha256:sha(value),requestedRole:'assistant',stableOrder:nextOrder++,
              anchor:{schemaVersion:1,encoding:'native-selected-message-anchor-v1',side:'before',
                target:{...rowRef(user),role:'user'}}})
            adaptations.push({code:'native-independent-advice',identifiers:[assistant.id,user.id]})
          }else {
            editText(assistant,(value,index)=>index===lastText?adviceText(value,userText,advice):value)
            adviceRow=assistant
          }
          const firstText=user.message.content.findIndex(block=>block.type==='text')
          const replacement=text(advice.replacementText)||text(advice.continueText)||'按照advice继续吧。'
          editText(user,(_value,index)=>index===firstText?replacement:'')
        }
      }
      if(strategy==='all'){
        for(const section of sections)section.replacementText=sanitizer.forward(section.replacementText)
        for(const row of input.historyRows)editText(row,value=>sanitizer.forward(value))
        for(let index=0;index<insertions.length;index++){
          const row=insertions[index]!,renderedText=sanitizer.forward(row.renderedText)
          insertions[index]={...row,renderedText,renderedSha256:sha(renderedText)}
        }
        for(let index=0;index<anchoredInsertions.length;index++){
          const row=anchoredInsertions[index]!,renderedText=sanitizer.forward(row.renderedText)
          anchoredInsertions[index]={...row,renderedText,renderedSha256:sha(renderedText)}
        }
      }else if(strategy==='input_only'){
        if(adviceRow)editText(adviceRow,value=>value.replace(/<advice\b[^>]*>([\s\S]*?)<\/advice\s*>/gi,
          (_match,inner:string)=>`<advice>${sanitizer.forward(inner)}</advice>`))
        else {const user=input.historyRows.findLast(row=>row.role==='user');if(user)editText(user,value=>sanitizer.forward(value))}
      }
    }
    if(dream){
      const history=object(processing.chat_history),delimiter=text(object(processing.delimiter).value)||'\n\n'
      const positions=new Map(input.historyRows.map((row,index)=>[row.id,index]))
      for(const run of historyRuns(input.historyRows,input.selected,insertions,anchoredInsertions)){
        if(history.type==='squash_nearby'){
          let adjacent:Row[]=[]
          const flush=()=>{
            if(adjacent.length)groups.push({targets:adjacent.map(rowRef),role:adjacent[0]!.role as 'user'|'assistant',
              renderedText:adjacent.map(effectiveText).join(delimiter)})
            adjacent=[]
          }
          for(const row of run){if(adjacent.length&&adjacent[0]!.role!==row.role)flush();adjacent.push(row)}
          flush()
        }else {
          const wrapped=run.map(row=>{
            const role=row.role==='assistant'?'assistant':row.role==='system'?'system':'user',floor=positions.get(row.id)!
            const prefix=text(history[`${role}_prefix`]).replaceAll('${floor}',String(floor))
            return prefix+effectiveText(row)+text(history[`${role}_suffix`]).replaceAll('${floor}',String(floor))
          }).join(delimiter)
          const role=history.squash_role==='assistant'||history.squash_role==='system'?history.squash_role:'user'
          groups.push({targets:run.map(rowRef),role,renderedText:wrapped})
        }
      }
    }
    if(rebornMode){
      const postscript={...object(baseConfiguration.postscript),...object(features.postscript)}
      if(postscript.enabled!==false){
        const configured=(key:string,fallback:string)=>typeof postscript[key]==='string'?postscript[key] as string:fallback
        const userMarker=configured('userRoleMarker','|用户|'),assistantMarker=configured('assistantRoleMarker','|小猫之神|'),
          assistantRole=configured('fakeAssistantRole','soliumbra'),modelRole=configured('modelRole','model'),
          boundary=configured('noConvertMarker','<|no-convert|>'),thinkingTag=configured('prefillThinkingTag','prefill_thinking'),
          thinkingPattern=thinkingTag?new RegExp(
            `<${escapePattern(thinkingTag)}(?:\\s[^>]*)?>([\\s\\S]*?)</${escapePattern(thinkingTag)}>`, 'gi'):null,
          modelOpen=`{"role":${JSON.stringify(modelRole)},"content":"Pass`,
          assistantOpen=(key='content')=>`{"role":${JSON.stringify(assistantRole)},"${key}":"`
        const thoughts:string[]=[]
        const clean=(value:string)=>{
          const cleaned=thinkingPattern?value.replace(thinkingPattern,
            (_tag,thinking:string)=>{thoughts.push(thinking.trim());return ''}):value
          return boundary?cleaned.replaceAll(boundary,''):cleaned
        }
        const hasBoundary=!!boundary&&systemText.includes(boundary)
        // Reborn tail rules participate in its pseudo conversation even when
        // ChatSquash is off; they must not also survive in the system section.
        const tailSystem=tail.filter(part=>part.role==='system')
        const headParts=head.filter(part=>part.role==='system'),headOnly=headParts.map(part=>part.text).join('\n\n'),
          cleanedHead=clean(headOnly)
        systemLore=cleanedHead===headOnly?headParts.flatMap(part=>part.loreEntryIds??[]):[]
        community.replacementText=hasBoundary?cleanedHead:`<clear>\n[${fake('system',cleanedHead)},{"role":"fake_system","content":"`
        let isAssistantOpen=false
        for(const run of historyRuns(input.historyRows,input.selected,insertions,anchoredInsertions)){
          let pending:Row[]=[]
          const flush=(ending:boolean)=>{
            if(!pending.length)return
            const parts=pending.flatMap(row=>rebornFragments(
              row.role as CommunityPromptRole,clean(effectiveText(row)),userMarker,assistantMarker))
            const fragments:string[]=[]
            if(isAssistantOpen&&parts[0]?.role==='assistant')fragments.push(parts.shift()!.text+'"}')
            else fragments.push('"}')
            fragments.push(...parts.map(part=>fake(part.role==='assistant'?assistantRole:part.role,part.text)))
            const conversation=fragments.map((part,index)=>index===0?part:','+part).join('')
            groups.push({targets:pending.map(rowRef),role:'assistant',renderedText:conversation+','+modelOpen})
            const last=pending.at(-1)!,position=input.selected.messages.findIndex(row=>row.id===last.id)
            const depth=input.selected.messages.length-position-1
            const guide=`"},${assistantOpen(ending&&!tailSystem.length?'reasoning':'content')}`
            if(last.role==='user'){
              // Native may add its runtime-context row after this captured cut.
              // The original player anchor keeps the guide beside that user.
              anchoredInsertions.push({contributionRef:`community-reborn-guide-${last.id}`,sourceSha256:sha(guide),
                renderedText:guide,renderedSha256:sha(guide),requestedRole:'user',stableOrder:nextOrder++,
                anchor:{schemaVersion:1,encoding:'native-selected-message-anchor-v1',side:'after',
                  target:{...rowRef(last),role:'user'}}})
            }else add(`community-reborn-guide-${last.id}`,guide,'user',depth)
            isAssistantOpen=true;pending=[]
          }
          for(const row of run){pending.push(row);if(row.role==='user')flush(false)}
          flush(true)
        }
        if(tailSystem.length){
          const tailLore:string[]=[]
          const tails=tailSystem.map(part=>{
            const cleaned=clean(part.text)
            if(cleaned===part.text)tailLore.push(...part.loreEntryIds??[])
            return fake('system',cleaned)
          }).join(',')
          add('community-reborn-tail',`"},${tails},${modelOpen}`,'assistant',0)
          if(tailLore.length)loreMessages.set('community-reborn-tail',tailLore)
          add('community-reborn-final-guide',`"},${assistantOpen('reasoning')}${thoughts.length?thoughts.join('\n')+'","content":"':''}`,'user',0)
        }else {
          const guides=[...insertions,...anchoredInsertions].filter(row=>row.contributionRef.startsWith('community-reborn-guide-'))
          const lastGuide=guides.sort((a,b)=>a.stableOrder-b.stableOrder).at(-1)
          if(lastGuide){
            const renderedText=`"},${assistantOpen('reasoning')}${thoughts.length?thoughts.join('\n')+'","content":"':''}`
            const index=insertions.findIndex(row=>row.contributionRef===lastGuide.contributionRef)
            if(index>=0)insertions[index]={...insertions[index]!,renderedText,renderedSha256:sha(renderedText)}
            else {
              const index=anchoredInsertions.findIndex(row=>row.contributionRef===lastGuide.contributionRef)
              anchoredInsertions[index]={...anchoredInsertions[index]!,renderedText,renderedSha256:sha(renderedText)}
            }
          }
        }
        adaptations.push({code:'reborn-request-only-pseudo-conversation'})
      }
    }
    const grouped=new Set(groups.flatMap(group=>group.targets.map(target=>target.id)))
    if(edited.size)for(const row of input.historyRows){
      const blocks=edited.get(row.id)
      if(!blocks||grouped.has(row.id))continue
      textEdits.push({target:rowRef(row),blocks:[...blocks].map(([index,text])=>({index,text}))})
    }
    if(dream||rebornMode) {
      const opaque=input.historyRows.filter(row=>!plain(row))
      if(opaque.length)adaptations.push({code:'opaque-history-kept-native',identifiers:opaque.map(row=>row.id)})
    }
    const request=resolveCommunityPresetSamplingV1({parameters:preset.parameters,
      applySampling:input.policy.effective.applySampling,purpose:'story'})
    adaptations.push(...request.adaptations)
    if(!input.policy.effective.applySampling)adaptations.push({code:'sampling-disabled'})
    else if(!request.sampling&&!request.modelPolicy)adaptations.push({code:'sampling-empty'})
    const story:NativeStoryRequestPolicyV1={schemaVersion:1,
      ...toolName?{response:{transport:toolName,selection:rebornMode?'transport' as const:'longest' as const}}:{},
      ...request.sampling?{sampling:request.sampling}:{},
      ...request.modelPolicy?{modelPolicy:request.modelPolicy}:{},
      ...request.sampling||request.modelPolicy?{samplingSource:'community-preset' as const}:{}}
    const responseHooks:NativeStoryMaterialHooksV1=communityResponseHooks(preset.profile,features)
    const record:CommunityExecutionRecord={schemaVersion:1,presetId:preset.id,fingerprint:input.policy.fingerprint,
      attempt:clone(input.variableAttempt),writes:clone(macros.writes),randomDraws:macros.randomDraws,
      adaptations,consumedMarkers,prompts:results}
    return {...layout,requiredSections,sections,insertions,anchoredInsertions,systemLore,loreMessages,attachedLore:attached?.lore,
      ...(groups.length||textEdits.length?{messageProjection:{...projection,groups,...textEdits.length?{textEdits}:{}}}:{}),
      story,responseHooks,record}
  }}
}
