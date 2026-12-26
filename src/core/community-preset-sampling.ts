import type {RequestLocalSamplingV1,RequestLocalModelPolicyV1} from 'dsh-nexttavern-native-llm'
import type {CommunityPresetV1,CommunityJson} from './community-preset-types.js'
import {communityPresetParameterV1} from './community-preset-import.js'

const numericFields=[
  ['max_completion_tokens','maxTokens'],
  ['temperature','temperature',0,2,1],
  ['top_p','topP',0,1,1],
  ['top_k','topK',0,100,0],
  ['frequency_penalty','frequencyPenalty',-2,2,0],
  ['presence_penalty','presencePenalty',-2,2,0],
] as const

/** Request intent only. A Helper editor view has defaults even for an empty
 * library. Only the selected raw parameters can establish an override. */
export function resolveCommunityPresetSamplingV1(input:{
  parameters:Readonly<Record<string,unknown>>|undefined
  applySampling:boolean
  purpose:'story'|'current'|'named'|'raw'
}):{sampling?:RequestLocalSamplingV1;modelPolicy?:RequestLocalModelPolicyV1;adaptations:{code:string;identifiers?:string[]}[]} {
  const {parameters,applySampling,purpose}=input,adaptations:{code:string;identifiers?:string[]}[]=[]
  if(!parameters||!applySampling)return {adaptations}
  const sampling:{-readonly [K in keyof RequestLocalSamplingV1]:RequestLocalSamplingV1[K]}={}
  for(const [source,target,min,max,sentinel] of numericFields) {
    const value=communityPresetParameterV1(parameters,source)
    if(value===undefined)continue
    if(typeof value!=='number'||!Number.isFinite(value)||target==='maxTokens'&&(!Number.isSafeInteger(value)||value<1)){
      adaptations.push({code:'invalid-sampling-value',identifiers:[source]})
      continue
    }
    // Only named generate goes through Helper's convertGenerateWithCustomPreset
    // and applyCustomApiOverrides. Its sentinel values delete those overrides.
    if(purpose==='named'&&min!==undefined) {
      const bounded=Math.max(min,Math.min(max,value))
      if(bounded!==value)adaptations.push({code:'named-sampling-clamped',identifiers:[source]})
      if(bounded===sentinel){
        adaptations.push({code:'named-sampling-unset',identifiers:[source]})
        continue
      }
      sampling[target]=bounded
    }else sampling[target]=value
  }
  if(purpose!=='named'&&parameters.stop!=null&&parameters.stop!==''){
    const stop=typeof parameters.stop==='string'?[parameters.stop]:parameters.stop
    if(Array.isArray(stop)&&stop.every(value=>typeof value==='string'&&value.length>0)){
      if(stop.length)sampling.stop=[...stop]
    }else adaptations.push({code:'invalid-sampling-value',identifiers:['stop']})
  }
  const modelPolicy:{maxContext?:number;reasoningEffort?:string}={}
  if(purpose!=='named'){
    const context=communityPresetParameterV1(parameters,'max_context'),effort=parameters.reasoning_effort
    if(typeof context==='number'&&Number.isSafeInteger(context)&&context>0)modelPolicy.maxContext=context
    else if(context!==undefined)adaptations.push({code:'invalid-sampling-value',identifiers:['max_context']})
    if(typeof effort==='string'&&effort&&effort!=='auto')modelPolicy.reasoningEffort=effort
  }
  return {adaptations,...Object.keys(sampling).length?{sampling}:{},...Object.keys(modelPolicy).length?{modelPolicy}:{}}
}

export function communityStorySettings(preset:CommunityPresetV1,applySampling:boolean):Record<string,CommunityJson> {
  const {sampling,modelPolicy}=resolveCommunityPresetSamplingV1({parameters:preset.parameters,applySampling,purpose:'story'})
  const settings:Record<string,CommunityJson>={}
  if(sampling){
    for(const [source,target] of numericFields){
      const value=sampling[target]
      if(value!==undefined)settings[source]=value
    }
    if(sampling.stop)settings.stop=[...sampling.stop]
  }
  if(modelPolicy?.maxContext!==undefined)settings.max_context=modelPolicy.maxContext
  if(modelPolicy?.reasoningEffort!==undefined)settings.reasoning_effort=modelPolicy.reasoningEffort
  return settings
}
