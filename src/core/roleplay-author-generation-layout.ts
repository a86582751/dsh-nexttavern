/** TavernHelper request layout. This owns the difference between the current
 * order, a named DTO and an explicit raw order. It never selects a provider,
 * publishes effects or writes to the Session. */
import type {RequestMessage,RequestOnlyMessageV1,ImageBlock,Message} from 'dsh-nexttavern-native-llm'
import {projectNativeMessageTextV2} from 'dsh-nexttavern-native-agent-loop'
import type {AdmittedAuthorDialogTarget,AuthorDialogCallV1} from './roleplay-author-dialog.js'
import type {AuthorNativeGenerationFilterV1} from './author-native-helper-types.js'
import type {partitionCommunityRuleSlots} from './community-preset-card-material.js'
import {createCommunityAttachmentTargetsV1,communityAttachmentBlockV1,isCommunitySystemBoundaryV1,
  joinCommunityAttachmentV1,type CommunityPromptSelectionV1} from './community-preset-execution.js'
import type {CommunityPresetDataV1,CommunityPresetPrompt} from './community-preset-types.js'

function fail(code:string):never {throw Error(code)}
export const AUTHOR_GENERATION_DEFAULT_ORDER_V1=['world_info_before','persona_description','char_description',
  'char_personality','scenario','world_info_after','dialogue_examples','chat_history','user_input'] as const
export type Builtin=typeof AUTHOR_GENERATION_DEFAULT_ORDER_V1[number]
export type RuleSlot=ReturnType<typeof partitionCommunityRuleSlots>['inputs'][number]
export type RolePrompt={readonly role:'system'|'user'|'assistant';readonly content:string;readonly image?:unknown
  readonly override?:RuleSlot;readonly identifier?:string}
export type DepthPrompt=RolePrompt&{readonly depth:number;readonly order?:number;readonly marker?:Builtin}
type GroupEdges={before:RolePrompt[];after:RolePrompt[]}
type OrderedPrompt=Builtin|RolePrompt
type GenerationInjection=RolePrompt&{readonly position:'in_chat'|'none';readonly depth:number;readonly shouldScan:boolean;
  readonly filter?:AuthorNativeGenerationFilterV1}
function object(value:unknown):value is Record<string,unknown>{return !!value&&typeof value==='object'&&!Array.isArray(value)}
export function rolePrompt(value:unknown):RolePrompt {
  if(!object(value)||!['system','user','assistant'].includes(String(value.role))||typeof value.content!=='string')
    fail('AUTHOR_GENERATION_PROMPT_INVALID')
  return {role:value.role as RolePrompt['role'],content:value.content,...value.image!==undefined?{image:value.image}:{}}
}
export function normalizeAuthorGenerationOptionsV1(options:Readonly<Record<string,unknown>>,preset:AuthorDialogCallV1={}) {
  if(options.custom_api!==undefined)fail('AUTHOR_GENERATION_CUSTOM_API_UNSUPPORTED')
  const mode:'preset'|'raw'=options.mode==='preset'?'preset':'raw',ordered=mode==='raw'?options.ordered_prompts:undefined,
    order:readonly OrderedPrompt[]=ordered===undefined?AUTHOR_GENERATION_DEFAULT_ORDER_V1:
      Array.isArray(ordered)?ordered.map(value=>typeof value==='string'
        ?AUTHOR_GENERATION_DEFAULT_ORDER_V1.includes(value as Builtin)?value as Builtin:fail('AUTHOR_GENERATION_BUILTIN_INVALID')
        :rolePrompt(value)):fail('AUTHOR_GENERATION_ORDER_INVALID'),
    max=options.max_chat_history??'all'
  if(max!=='all'&&(!Number.isSafeInteger(max)||Number(max)<0))fail('AUTHOR_GENERATION_HISTORY_LIMIT_INVALID')
  if(options.injects!==undefined&&!Array.isArray(options.injects))fail('AUTHOR_GENERATION_INJECTION_INVALID')
  const injects:readonly GenerationInjection[]=(options.injects as readonly unknown[]|undefined??[]).map(value=>{
    const prompt=rolePrompt(value)
    if(!object(value)||(value.position!=='in_chat'&&value.position!=='none')
      ||!Number.isSafeInteger(value.depth)||Number(value.depth)<0)fail('AUTHOR_GENERATION_INJECTION_INVALID')
    const filter=value.filter
    if(filter!==undefined&&(!object(filter)||filter.kind!=='author-generation-filter'
      ||Object.keys(filter).length!==5||['realmId','callbackId','generationId','operationId']
        .some(key=>typeof filter[key]!=='string'||!filter[key])))fail('AUTHOR_GENERATION_INJECTION_FILTER_INGRESS_REQUIRED')
    return {...prompt,position:value.position as 'in_chat'|'none',depth:Number(value.depth),shouldScan:value.should_scan===true,
      ...filter!==undefined?{filter:filter as unknown as AuthorNativeGenerationFilterV1}:{}}
  })
  const call:{-readonly [K in keyof AuthorDialogCallV1]:AuthorDialogCallV1[K]}={...preset}
  if(options.tools!==undefined) {
    if(!Array.isArray(options.tools)||options.json_schema!==undefined)fail('AUTHOR_GENERATION_TOOLS_INVALID')
    call.tools=options.tools.map(tool=>{
      if(!object(tool)||tool.type!=='function'||!object(tool.function)||typeof tool.function.name!=='string'
        ||!object(tool.function.parameters))fail('AUTHOR_GENERATION_TOOLS_INVALID')
      return {name:tool.function.name,description:typeof tool.function.description==='string'?tool.function.description:'',
        parameters:tool.function.parameters}
    })
  }
  const choice=options.tool_choice
  if(choice!==undefined) {
    if(choice==='auto'||choice==='none'||choice==='required')call.toolChoice=choice
    else if(object(choice)&&choice.type==='function'&&object(choice.function)&&typeof choice.function.name==='string')
      call.toolChoice={type:'function',function:{name:choice.function.name}}
    else fail('AUTHOR_GENERATION_TOOL_CHOICE_INVALID')
  }
  if(options.json_schema!==undefined) {
    const schema=options.json_schema
    if(!object(schema)||typeof schema.name!=='string'||!object(schema.value))fail('AUTHOR_GENERATION_SCHEMA_INVALID')
    call.responseFormat={type:'json_schema',jsonSchema:{name:schema.name,schema:schema.value,
      ...typeof schema.description==='string'?{description:schema.description}:{},
      ...typeof schema.strict==='boolean'?{strict:schema.strict}:{}}}
  }
  return {mode,order,maxChatHistory:max as 'all'|number,injects,call,
    presentation:{stream:options.should_stream===true,silence:options.should_silence===true,
      returnReasoning:options.should_return_reasoning===true}}
}
export async function consumeAuthorGenerationInjectionsV1(injects:readonly GenerationInjection[],
  consumer:'scan'|'chat',invokeFilter:AdmittedAuthorDialogTarget['invokeFilter']) {
  const selected:GenerationInjection[]=[],libraryReads:AdmittedAuthorDialogTarget['libraryReads'][number][]=[]
  for(const row of injects) {
    if(!row.content||(consumer==='scan'?!row.shouldScan:row.position!=='in_chat'))continue
    if(row.filter) {
      if(!invokeFilter)fail('AUTHOR_GENERATION_INJECTION_FILTER_UNAVAILABLE')
      const result=await invokeFilter(row.filter,consumer)
      libraryReads.push(...result.libraryReads)
      if(!result.accepted)continue
    }
    selected.push(row)
  }
  return {selected,libraryReads}
}

/** History occupies a slice of the ordered request. The raw zero-history
 * contract also permits explicit injections into an all-literal request. */
export function insertAuthorGenerationDepthMessagesV1(messages:readonly RequestMessage[],
  injections:readonly DepthPrompt[],window={start:0,end:messages.length},edges?:ReadonlyMap<number,GroupEdges>):RequestMessage[] {
  const groups=new Map<number,Map<number,DepthPrompt[]>>()
  for(const row of injections) {
    if(!row.content)continue
    let orders=groups.get(row.depth)
    if(!orders){orders=new Map();groups.set(row.depth,orders)}
    const order=row.order??100,group=orders.get(order)??[]
    group.push(row);orders.set(order,group)
  }
  const depths=[...groups.keys()].sort((a,b)=>b-a),result:RequestMessage[]=[]
  let nextDepth=0
  for(let index=0;index<=messages.length;index++) {
    while(nextDepth<depths.length&&Math.max(window.start,window.end-depths[nextDepth]!)===index) {
      const orders=groups.get(depths[nextDepth++]!)!
      for(const order of [...orders.keys()].sort((a,b)=>a-b)){
        const group=orders.get(order)!
        for(const role of ['assistant','user','system'] as const) {
          const content=group.filter(row=>row.role===role).map(row=>row.content).join('\n').trim()
          if(content)result.push(literal({role,content}))
        }
      }
    }
    if(index<messages.length){
      const edge=edges?.get(index)
      if(edge)for(let i=edge.before.length-1;i>=0;i--)result.push(literal(edge.before[i]!))
      result.push(messages[index]!)
      if(edge)for(const row of edge.after)result.push(literal(row))
    }
  }
  return result
}
export function literal(prompt:RolePrompt):RequestOnlyMessageV1 {
  const content:(RequestOnlyMessageV1['content'][number])[]=[{type:'text',text:prompt.content}]
  if(prompt.image!==undefined)for(const image of Array.isArray(prompt.image)?prompt.image:[prompt.image]) {
    // Ingress must have handed this image to the actual attachment owner.
    if(!object(image)||image.type!=='image'||!object(image.attachment))fail('AUTHOR_GENERATION_IMAGE_INGRESS_REQUIRED')
    content.push(image as unknown as ImageBlock)
  }
  return {role:prompt.role,content}
}
/** Expand only the caller's selected builtins. Literal role rows acquire no
 * durable Session identity and a missing user_input never adds a user phase. */
export async function assembleAuthorGenerationMessagesV1(order:readonly OrderedPrompt[],
  builtin:(name:Builtin,start:number)=>Promise<readonly RequestMessage[]>,
  render:(text:string,role:RolePrompt['role'],index:number,override?:RuleSlot)=>Promise<string|undefined>,
  boundaries?:Set<RequestMessage>) {
  const messages:RequestMessage[]=[],cache=new Map<Builtin,readonly RequestMessage[]>()
  for(const [index,item] of order.entries()) {
    if(typeof item!=='string') {
      const content=await render(item.content,item.role,index,item.override)
      if(content!==undefined) {
        const message=literal({...item,content})
        if(item.identifier&&isCommunitySystemBoundaryV1(item.identifier))boundaries?.add(message)
        messages.push(message)
      }
      continue
    }
    let value=cache.get(item)
    if(!value){value=await builtin(item,messages.length);cache.set(item,value)}
    messages.push(...value)
  }
  return messages
}

/** ST flattens the final order before coalescing system prompts. A real
 * Session row, media block or dedicated chat boundary retains its identity. */
export function squashAuthorSystemMessagesV1(messages:RequestMessage[],boundaries:ReadonlySet<RequestMessage>) {
  const result:RequestMessage[]=[]
  const parts:string[]=[]
  const flush=()=>{
    if(!parts.length)return
    result.push(literal({role:'system',content:parts.join('\n')}))
    parts.length=0
  }
  for(const message of messages) {
    const block=message.content[0]
    if(message.role==='system'&&message.id===undefined&&message.content.length===1&&block?.type==='text'
      &&!boundaries.has(message)) {
      if(block.text)parts.push(block.text)
    }else {
      flush()
      result.push(message)
    }
  }
  flush()
  return result
}
const presetMarkers:Readonly<Record<string,Builtin>>={worldInfoBefore:'world_info_before',
  personaDescription:'persona_description',charDescription:'char_description',charPersonality:'char_personality',
  scenario:'scenario',worldInfoAfter:'world_info_after',dialogueExamples:'dialogue_examples',chatHistory:'chat_history'}

/** The current preset retains ST slot and trigger semantics. A named request
 * is converted from enabled Helper entries, without switching the current
 * variable or regex sources. */
export function presetLayout(current:CommunityPromptSelectionV1|undefined,slots:readonly RuleSlot[],
  preset:CommunityPresetDataV1|undefined,named:boolean) {
  const order:OrderedPrompt[]=[],depth:DepthPrompt[]=[]
  const attachments:CommunityPresetPrompt[]=[]
  const markerRoles:Partial<Record<Builtin,RolePrompt['role']>>={}
  if(current){
    for(const row of current.prompts){
      const marker=row.marker?presetMarkers[row.marker]:undefined
      // History and examples own collections. The other builtins inherit the
      // role and position of their Prompt Manager entry before placement.
      if(marker==='chat_history'||marker==='dialogue_examples'){order.push(marker);continue}
      if(row.injectionPosition===2){attachments.push(row);continue}
      if(marker&&row.injectionPosition!==1){
        markerRoles[marker]=row.role
        order.push(marker)
        continue
      }
      const override=slots.find(slot=>slot.slot===row.identifier)
      const prompt={role:row.role,content:row.content,identifier:row.identifier,override}
      if(row.injectionPosition===1)depth.push({...prompt,marker,depth:row.injectionDepth,order:row.injectionOrder})
      else order.push(prompt)
    }
  }else if(preset){
    for(const row of preset.prompts){
      if(!row.enabled)continue
      const marker=presetMarkers[row.id],content=row.content??''
      // Named conversion partitions before expanding placeholders. An in-chat
      // placeholder has no DTO content and is filtered out with empty prompts.
      if(row.position?.type==='in_chat'){
        if(content.trim())depth.push({role:row.role,content,depth:row.position.depth,order:row.position.order})
      }else if(marker)order.push(marker)
      else if(content.trim())order.push({role:row.role,content})
    }
    // The raw conversion consumes order during sorting, then merges by role.
    depth.sort((a,b)=>a.depth-b.depth||a.order!-b.order!)
  }
  const history=order.indexOf('chat_history')
  if(history>=0)order.splice(history+1,0,'user_input')
  else if(named)order.push('user_input')
  return {order,depth,attachments,markerRoles}
}

export function projectAuthorMessage(message:RequestMessage,originals:Map<RequestMessage,Message>,edits:ReadonlyMap<number,string>) {
  const original=originals.get(message),content=message.content.map((block,index)=>block.type==='text'&&edits.has(index)
    ?{...block,text:edits.get(index)!}:block)
  if(!original)return {...message,content} as RequestMessage
  const projected=projectNativeMessageTextV2(original,content.flatMap((block,blockIndex)=>
    block.type==='text'&&block.text!==(original.content[blockIndex] as {text:string}).text
      ?[{blockIndex,replacementText:block.text}]:[]))
  originals.set(projected,original)
  return projected
}

/** Attach before calculating depth. Opaque provider messages keep their
 * original blocks and receive a separate message at the group edge. */
export async function attachToHistory(messages:RequestMessage[],window:{start:number;end:number},
  attachments:readonly CommunityPresetPrompt[],originals:Map<RequestMessage,Message>,
  render:(prompt:CommunityPresetPrompt,marker?:Builtin)=>Promise<string>,adaptations:CommunityPromptSelectionV1['adaptations']) {
  const rows=messages.slice(window.start,window.end).map((message,index)=>({role:message.role,index:window.start+index}))
  const resolve=createCommunityAttachmentTargetsV1(rows),edits=new Map<number,Map<number,string>>()
  const adjacent=new Map<number,GroupEdges>()
  const missing:string[]=[],defaults:string[]=[]
  for(const prompt of attachments){
    const match=resolve(prompt)
    if(!match){missing.push(prompt.identifier);continue}
    if(match.defaulted)defaults.push(prompt.identifier)
    const {target,start}=match,message=messages[target.index]!,original=originals.get(message)??message
    const addition=(await render(prompt,prompt.marker?presetMarkers[prompt.marker]:undefined)).trim()
    if(!addition)continue
    const index=communityAttachmentBlockV1(original,start)
    if(index<0){
      if(target.role!=='assistant'&&target.role!=='user'&&target.role!=='system'
        ||!start&&original.content.some(block=>block.type==='tool-call'))fail('AUTHOR_GENERATION_ATTACHMENT_TOOL_GROUP_UNSUPPORTED')
      const edge:GroupEdges=adjacent.get(target.index)??{before:[],after:[]}
      edge[start?'before':'after'].push({role:target.role,content:addition})
      adjacent.set(target.index,edge)
      continue
    }
    const block=message.content[index]!
    if(block.type!=='text')fail('AUTHOR_GENERATION_ATTACHMENT_TEXT_UNAVAILABLE')
    let changes=edits.get(target.index)
    if(!changes){changes=new Map();edits.set(target.index,changes)}
    changes.set(index,joinCommunityAttachmentV1(changes.get(index)??block.text,addition,start))
  }
  for(const [index,changes] of edits)messages[index]=projectAuthorMessage(messages[index]!,originals,changes)
  if(missing.length)adaptations.push({code:'attach-target-unavailable',identifiers:missing})
  if(defaults.length)adaptations.push({code:'attach-side-defaulted',identifiers:defaults})
  return adjacent
}
