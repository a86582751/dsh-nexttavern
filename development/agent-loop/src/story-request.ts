/** Story-only provider policy and response transport. Only a live material
 * owner may attach this to its actual request; stored records grant no hooks. */
import type {ContentBlock,LlmCallConfig,ToolSchema,StreamChunk,NativeStoryResponseOperationV1,RequestLocalSamplingV1} from 'dsh-nexttavern-native-llm'
import {LlmError,type PreparedLlmCall,type RequestLocalModelPolicyV1} from 'dsh-nexttavern-native-llm'
import type {NativeRequestMaterialRecordV1} from 'dsh-nexttavern-native-session'
import type {NativeStoryResponseMaterial,NativeStoryResponseFinalizationV1} from '../../llm/src/types.ts'
import {applyNativeStoryResponseOperationsV1,planNativeStoryResponseMaterialV1,nativeStoryResponseSha256V1,
  nativeStoryVisibleTextV1} from 'dsh-nexttavern-native-session'

export interface NativeStoryRequestPolicyV1 {
  readonly schemaVersion:1
  readonly sampling?:RequestLocalSamplingV1
  readonly samplingSource?:'community-preset'
  readonly modelPolicy?:RequestLocalModelPolicyV1
  readonly response?:{readonly transport:string;readonly selection?:'transport'|'longest'}
}
export interface NativeStoryTextTransformV1 {push(text:string):string;finish():string}
export interface NativeStoryMaterialHooksV1 {
  readonly schemaVersion:1
  /** Receives complete raw visible body once, after transport extraction. */
  normalizeText?(text:string):string
  /** Deterministic profile adapter may recover reasoning-only story output.
   * Native calls this only for an empty visible body without real tools. */
  recoverText?(blocks:readonly ContentBlock[]):string|undefined
  /** A new transformer per request attempt. Its output is transient UI only. */
  createTextTransform?():NativeStoryTextTransformV1
}
export interface NativeStoryMaterialHooksV2 extends Omit<NativeStoryMaterialHooksV1,'schemaVersion'> {
  readonly schemaVersion:2
  finalizeText(input:{readonly text:string;readonly signal:AbortSignal;
    readonly requestMaterialRef:{readonly seq:number;readonly sha256:string};readonly turn:number;readonly step:number}):
    Promise<{readonly text:string;readonly producerReceipt?:Readonly<Record<string,unknown>>}|undefined>
}
export type NativeStoryMaterialHooks=NativeStoryMaterialHooksV1|NativeStoryMaterialHooksV2
export interface NativeStoryRequestBindingV1 {
  readonly policy:NativeStoryRequestPolicyV1
  readonly hooks:NativeStoryMaterialHooks
  readonly requestMaterialRef?:{readonly seq:number;readonly sha256:string}
}
export function nativeStorySamplingConfigV1(config:LlmCallConfig,policy:NativeStoryRequestPolicyV1):LlmCallConfig {
  const {stop,...sampling}=policy.sampling??{}
  return {...config,...sampling,...stop===undefined?{}:{stop:[...stop]}}
}
type SamplingRecord=NonNullable<NativeRequestMaterialRecordV1['delta']['requestLocalSampling']>
export function nativeStorySamplingBaseV1(config:LlmCallConfig,omitted?:SamplingRecord['omitted'],
  defaults?:PreparedLlmCall['adapterDefaults']):SamplingRecord {
  const {provider,model,reasoningEffort,...sampling}=config
  // A temporary override can hide the default marker on the effective
  // header. Let the next binding supply its own cap in that case.
  if(defaults?.maxTokens)delete sampling.maxTokens
  return {schemaVersion:1,base:{...sampling,...config.stop===undefined?{}:{stop:[...config.stop]}},
    ...omitted?.length?{omitted}:{}}
}

/** Adapt only inherited preset values. The caller's original route controls
 * remain on the handle and are restored from the base on the next request. */
export function prepareCommunitySamplingV1(prepared:PreparedLlmCall,sampling:RequestLocalSamplingV1,
  policy?:RequestLocalModelPolicyV1) {
  const limits=prepared.requestSampling,options={...sampling}
  const omitted:NonNullable<SamplingRecord['omitted']>[number][]=[]
  for(const field of limits?.unsupported??[]){
    if(options[field]===undefined)continue
    // Input and opening owners preserve stable refusal codes in failed turns.
    if(field==='stop')throw new LlmError('COMMUNITY_PRESET_STOP_UNSUPPORTED','UNSUPPORTED_OPTION')
    omitted.push({field,reason:'unsupported'})
    delete options[field]
  }
  for(const field of limits?.ignored??[]){
    if(options[field]===undefined)continue
    omitted.push({field,reason:'ignored'})
    delete options[field]
  }
  const preparedCall=policy?prepared.withRequestModelPolicy?.(policy,options):
    Object.keys(options).length?prepared.withRequestLocalSampling?.(options):prepared
  if(!preparedCall)throw new LlmError('STORY_SAMPLING_UNSUPPORTED','UNSUPPORTED_OPTION')
  return {preparedCall,requestLocalSampling:{
    ...nativeStorySamplingBaseV1(prepared.config,omitted,prepared.adapterDefaults),...preparedCall.modelPolicyResult}}
}
export function restoreNativeStorySamplingV1(config:LlmCallConfig,
  sampling:NonNullable<NativeRequestMaterialRecordV1['delta']['requestLocalSampling']>):LlmCallConfig {
  const {temperature:_temperature,maxTokens:_maxTokens,stop:_stop,topP:_topP,topK:_topK,
    frequencyPenalty:_frequency,presencePenalty:_presence,toolChoice:_toolChoice,responseFormat:_responseFormat,...route}=config
  const {stop,...base}=sampling.base
  return {...route,...base,...stop?{stop:[...stop]}:{}}
}
export function nativeStoryTransportToolsV1(tools:readonly ToolSchema[],policy:NativeStoryRequestPolicyV1):ToolSchema[] {
  const name=policy.response?.transport
  if(!name)return [...tools]
  if(tools.some(tool=>tool.name===name))throw Error('STORY_TRANSPORT_TOOL_COLLISION')
  return [...tools,{name,description:'Return the complete story body in content.',
    parameters:{type:'object',properties:{content:{type:'string'}},required:['content'],additionalProperties:false}}]
}
/** Actual tools remain untouched. Removing only this request's declared
 * transport call lets a pure body finish without an extra model/tool round. */
export function normalizeNativeStoryResponseV1(blocks:readonly ContentBlock[],binding:NativeStoryRequestBindingV1):ContentBlock[] {
  return materializeNativeStoryResponseV1(blocks,binding).content
}
export function materializeNativeStoryResponseV1(blocks:readonly ContentBlock[],binding:NativeStoryRequestBindingV1) {
  const {plan,extracted}=prepareNativeStoryResponse(blocks,binding)
  const first=extracted.findIndex(block=>block.type==='text')
  if(first>=0&&binding.hooks.normalizeText) {
    const text=nativeStoryVisibleTextV1(extracted),normalized=binding.hooks.normalizeText(text)
    if(normalized!==text)plan.push({kind:'replace-text',expectedTextSha256:nativeStoryResponseSha256V1(text),text:normalized})
  }
  return planNativeStoryResponseMaterialV1(blocks,plan)
}

function prepareNativeStoryResponse(blocks:readonly ContentBlock[],binding:NativeStoryRequestBindingV1) {
  const response=binding.policy.response,transport=response?.transport
  const plan:NativeStoryResponseOperationV1[]=[]
  if(transport)plan.push({kind:'extract-transport',name:transport,selection:response!.selection??'longest'})
  let extracted=applyNativeStoryResponseOperationsV1(blocks,plan)
  if(!extracted.some(block=>block.type==='text'&&block.text.trim())
    &&!extracted.some(block=>block.type==='tool-call')&&binding.hooks.recoverText) {
    const recovered=binding.hooks.recoverText(blocks)
    if(recovered!==undefined) {
      const reasoning=blocks.flatMap((block,blockIndex)=>block.type==='reasoning'?[{blockIndex,text:block.text}]:[])
      const joined=reasoning.map(block=>block.text).join(''),start=joined.indexOf(recovered)
      if(start<0)throw Error('STORY_RECOVERY_SOURCE_RANGE_REQUIRED')
      let offset=0
      const ranges=reasoning.flatMap(block=>{
        const begin=Math.max(0,start-offset),end=Math.min(block.text.length,start+recovered.length-offset)
        offset+=block.text.length
        return begin<end?[{blockIndex:block.blockIndex,start:begin,end,
          sha256:nativeStoryResponseSha256V1(block.text.slice(begin,end))}]:[]
      })
      if(ranges.length) {
        plan.push({kind:'recover-reasoning',ranges})
        extracted=applyNativeStoryResponseOperationsV1(blocks,plan)
      }
    }
  }
  return {plan,extracted}
}

/** Await only the actual completed body; no hook runs while replaying DATA. */
export async function materializeNativeStoryResponse(blocks:readonly ContentBlock[],binding:NativeStoryRequestBindingV1,
  input:{signal:AbortSignal;turn:number;step:number}):Promise<{content:ContentBlock[];material:NativeStoryResponseMaterial}> {
  if(binding.hooks.schemaVersion===1)return materializeNativeStoryResponseV1(blocks,binding)
  const {plan,extracted}=prepareNativeStoryResponse(blocks,binding)
  if(!extracted.some(block=>block.type==='text'))return planNativeStoryResponseMaterialV1(blocks,plan)
  const original=nativeStoryVisibleTextV1(extracted)
  let text=binding.hooks.normalizeText?.(original)??original
  if(!binding.requestMaterialRef)throw Error('STORY_FINALIZATION_REQUEST_MATERIAL_REQUIRED')
  input.signal.throwIfAborted()
  const inputTextSha256=nativeStoryResponseSha256V1(text)
  const result=await binding.hooks.finalizeText({text,...input,requestMaterialRef:binding.requestMaterialRef})
  input.signal.throwIfAborted()
  let finalization:NativeStoryResponseFinalizationV1|undefined
  if(result!==undefined) {
    text=result.text
    finalization={schemaVersion:1,encoding:'native-story-response-finalization-v1',
      requestMaterialRef:binding.requestMaterialRef,turn:input.turn,step:input.step,inputTextSha256,
      outputTextSha256:nativeStoryResponseSha256V1(text),
      ...result.producerReceipt===undefined?{}:{producerReceipt:result.producerReceipt}}
  }
  // The operation starts before normalization and ends after finalization:
  // one replacement preserves the V1 interpreter and nontext block origins.
  if(text!==original)plan.push({kind:'replace-text',expectedTextSha256:nativeStoryResponseSha256V1(original),text})
  const output=planNativeStoryResponseMaterialV1(blocks,plan)
  return finalization?{content:output.content,material:{...output.material,schemaVersion:2,
    encoding:'native-story-response-material-v2',finalization}}:output
}

/** Raw chunks still enter Native's accumulator unchanged. Only UI frames pass
 * here. Tool argument JSON is held until complete so transport syntax never
 * becomes visible story text; actual tools retain their completed block. */
export function createNativeStoryStreamProjectionV1(binding:NativeStoryRequestBindingV1):(chunk:StreamChunk)=>StreamChunk[] {
  if(binding.policy.response)return transportStreamProjection(binding)
  const textBlocks=new Map<number,{transform?:NativeStoryTextTransformV1;text:string}>()
  const state=(index:number)=>{
    let current=textBlocks.get(index)
    if(!current){current={text:'',...binding.hooks.createTextTransform?{transform:binding.hooks.createTextTransform()}:{}}
      textBlocks.set(index,current)}
    return current
  }
  return chunk=>{
    if(chunk.type==='text-delta') {
      const current=state(chunk.index),text=current.transform?.push(chunk.text)??chunk.text
      current.text+=text
      return text?[{...chunk,text}]:[]
    }
    if(chunk.type==='block-end'&&chunk.block.type==='text') {
      const hadDeltas=textBlocks.has(chunk.index),current=state(chunk.index)
      if(!hadDeltas)current.text+=current.transform?.push(chunk.block.text)??chunk.block.text
      const tail=current.transform?.finish()??''
      current.text+=tail
      return [...tail?[{type:'text-delta' as const,index:chunk.index,text:tail}]:[],
        {...chunk,block:{type:'text',text:current.text}}]
    }
    return [chunk]
  }
}

/** Competing ordinary/transport bodies cannot be selected until complete.
 * Delay only their visible frames; raw accumulation keeps original timing. */
function transportStreamProjection(binding:NativeStoryRequestBindingV1):(chunk:StreamChunk)=>StreamChunk[] {
  const response=binding.policy.response!
  const raw:ContentBlock[]=[]
  let bodyIndex:number|undefined
  return chunk=>{
    if(chunk.type==='block-start'&&(chunk.blockType==='text'||chunk.blockType==='tool-call'))return []
    if(chunk.type==='text-delta'||chunk.type==='tool-call-delta')return []
    if(chunk.type==='block-end') {
      const block=chunk.block
      if(block.type==='text'||block.type==='tool-call'&&block.name===response.transport) {
        bodyIndex??=chunk.index
        raw.push(block)
        return []
      }
      if(block.type==='tool-call')return [{type:'block-start',index:chunk.index,blockType:'tool-call'},chunk]
    }
    if(chunk.type==='finish'&&chunk.reason.kind!=='error'&&chunk.reason.kind!=='aborted'&&bodyIndex!==undefined) {
      const selected=applyNativeStoryResponseOperationsV1(raw,[{kind:'extract-transport',name:response.transport,
        selection:response.selection??'longest'}])
      const body=nativeStoryVisibleTextV1(selected),transform=binding.hooks.createTextTransform?.()
      const text=transform?transform.push(body)+transform.finish():body
      return [{type:'block-start',index:bodyIndex,blockType:'text'},{type:'text-delta',index:bodyIndex,text},
        {type:'block-end',index:bodyIndex,block:{type:'text',text}},chunk]
    }
    return [chunk]
  }
}
