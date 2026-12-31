import type {SettingsRoutesDependencies} from './roleplay-settings-routes-types.js'
import type {CommunityPresets} from './community-presets.js'
import type {CommunityPresetLastRequestV1,CommunityPresetSamplingViewV1} from './community-preset-types.js'
import type {CommunityExecutionRecord} from './community-preset-execution.js'
import type {NativeStoryRequestPolicyV1} from 'dsh-nexttavern-native-agent-loop'
import type {RequestLocalSamplingV1} from 'dsh-nexttavern-native-llm'
import type {SessionEvent} from 'dsh-nexttavern-native-session'
// The tool registry supplies the nested dispatch events inspected by lastStoryRequest.
import type {} from '@deepseek-ai/dsh-tool-registry-ptc/types'
import type {HostSession} from './roleplay-task-host-types.js'
import {sessionHistoryCut} from './session-history.js'
import {isCardManagementCall} from './tavern-task-context.js'
import {jsonResponse} from './roleplay-state.js'
import {applyCommunityRegex,communityRegexEntry,communityRegexMacros} from './community-regex.js'
import {createCommunityPresetDisplay,communityDisplayPolicy} from './community-preset-display.js'
import type {CommunityDisplayInput} from './community-preset-display.js'

type PlanReader=Pick<SettingsRoutesDependencies['T']['branch'],'get'>
interface StoryPlan {
  sessionId:string
  payload:{promptPlan:{encoding?:string;community?:CommunityExecutionRecord};nativeTransform:{story?:NativeStoryRequestPolicyV1}}
}

function samplingView(options:RequestLocalSamplingV1):CommunityPresetSamplingViewV1 {
  const {temperature,maxTokens,topP,topK,frequencyPenalty,presencePenalty,stop}=options
  return {temperature,maxTokens,topP,topK,frequencyPenalty,presencePenalty,stopCount:stop?.length}
}

/** The resolved Session already owns the history cut. Only an explicit inspection
 * walks its local tail, then follows the exact plan and header of one attempt. */
export function lastStoryRequest(session:HostSession,branch:PlanReader,beforeSeq?:number):CommunityPresetLastRequestV1|null {
  const cut=sessionHistoryCut<SessionEvent>(session),start=session.inheritedEventCount??0
  const prefix=`${session.id}__tavern-prompt-v1-`
  // An earlier tool call may reclassify all later steps. Defer plan access
  // until the turn boundary so missing management material cannot hide a story.
  function* candidates(){
    const requests:Extract<SessionEvent,{type:'request/material'}>[]=[]
    let management=false
    for(let seq=(beforeSeq??cut.length)-1;seq>=start;seq--){
      const event=cut.at(seq)
      if(event?.type==='turn/start'){
        if(!management)yield* requests
        management=false
        requests.length=0
      }else if(!management&&event?.type==='request/material')requests.push(event)
      else if((event?.type==='tool/call'||event?.type==='tool/ptc-dispatch')&&isCardManagementCall(event.data))management=true
    }
    if(!management)yield* requests
  }
  for(const event of candidates()){
    if(event.data.schemaVersion===3||!event.data.plan.key.startsWith(prefix))continue
    const {seq}=event
    const {turn,step,header,plan,delta}=event.data
    const record=branch.get(plan.key) as StoryPlan|undefined
    if(record?.sessionId!==session.id)throw Error('本次剧情的请求材料不可用')
    // Auxiliary steps may project settled MVU text under the same key prefix.
    // Their plan is history-only and does not replace the last Story request.
    if(record.payload.promptPlan.encoding==='native-settled-story-text-plan-v1')continue
    const source=cut.at(header.seq)
    if(source?.type!=='request/header')throw Error('本次剧情的请求材料不可用')
    const {community}=record.payload.promptPlan,story=record.payload.nativeTransform.story
    const config=source.data.header.config,local=delta.requestLocalSampling,policy=story?.modelPolicy
    return {seq,turn,step,presetId:community?.presetId??null,
      entries:community?.prompts.map(({identifier,role,disposition,chars})=>({identifier,role,disposition,chars}))??[],
      adaptations:community?.adaptations??[],
      candidates:community&&story?.sampling?samplingView(story.sampling):null,
      ...policy?{modelPolicy:{reasoningEffort:policy.reasoningEffort,maxContext:policy.maxContext}}:{},
      prepared:{provider:config.provider,model:config.model,reasoningEffort:config.reasoningEffort,sampling:samplingView(config)},
      omitted:local?.omitted??[],reasoning:local?.reasoning,contextLimit:local?.contextLimit}
  }
  return null
}

export function registerCommunityPresetRoutes(deps:Pick<SettingsRoutesDependencies,'ctx'|'resolveRoleplaySession'>
  &{communityPresets:CommunityPresets;branch:PlanReader;displayInput?(sessionId:string):Promise<CommunityDisplayInput>;
    cardMappingInput?(sessionId:string):Promise<unknown>;
    configureVariables?(sessionId:string,presetId:string):Promise<void>}) {
  const {ctx,resolveRoleplaySession,communityPresets}=deps,display=createCommunityPresetDisplay()
  for(const kind of ['community-presets','regexes'] as const)ctx.effect(()=>ctx.connection.fetch.register({
    requestBody:'buffered',path:`/api/roleplay/${kind}`,methods:['GET','POST'],fetch:async request=>{
      try {
        const url=new URL(request.url),body=request.method==='POST'?await request.json() as Record<string,unknown>:null
        const id=String(body?.sessionId??url.searchParams.get('sessionId')??'')
        const session=await resolveRoleplaySession(id)
        if(!session)return jsonResponse(404,{ok:false,error:'角色扮演对话不存在'})
        await ctx.get('tavernConversations')?.ready
        const auxiliary=()=>kind==='community-presets'?{auxiliary:communityPresets.auxiliaryPolicy(session.id)}:{}
        if(!body) {
          const presetId=url.searchParams.get('presetId'),action=url.searchParams.get('action')
          if(kind==='community-presets'&&!action)await communityPresets.ensureControls(session.id,presetId??undefined)
          if(kind==='community-presets'&&action==='last-request')return jsonResponse(200,{ok:true,request:lastStoryRequest(session,deps.branch)})
          if(kind==='community-presets'&&action==='card-mapping')return jsonResponse(200,{ok:true,
            ...await deps.cardMappingInput?.(session.id) as Record<string,unknown>})
          if(kind==='community-presets'&&action==='export-working') {
            const scope=url.searchParams.get('scope')==='global'?'global':'conversation'
            return jsonResponse(200,{ok:true,data:communityPresets.exportWorking(session.id,scope)})
          }
          if(presetId&&action==='export')return jsonResponse(200,{ok:true,data:communityPresets.exportPreset(presetId)})
          if(presetId&&action==='export-plans')return jsonResponse(200,{ok:true,pack:communityPresets.exportPlanPack(presetId)})
          if(presetId) {
            const preset=communityPresets.savedPreset(presetId)
            return preset?jsonResponse(200,{ok:true,preset}):jsonResponse(404,{ok:false,error:'社区预设不存在'})
          }
          return jsonResponse(200,{ok:true,...communityPresets.policy(session.id),...auxiliary()})
        }
        if(kind==='community-presets'&&body.action==='select-auxiliary') {
          const updated=await communityPresets.selectAuxiliary(session.id,body)
          return jsonResponse(200,{ok:true,...communityPresets.policy(session.id),auxiliary:updated})
        }
        if(kind==='regexes'&&body.action==='preview') {
          const text=String(body.text??''),channel=body.channel==='prompt'?'prompt':'display',
            current=communityPresets.previewRegexPolicy(session.id,body.scope==='global'?'global':'conversation'),
            policy=channel==='display'?communityDisplayPolicy(current):current
          const placement=Number(body.placement??2) as 0|1|2|3|4|5|6,depth=body.depth===null?null:Number(body.depth??0)
          const output=await applyCommunityRegex(policy,[communityRegexEntry('preview',text,policy.fingerprint,{channel,placement,depth,isEdit:body.isEdit===true})],
            communityRegexMacros({user:'用户',char:'角色',input:text},{},{},policy.fingerprint),[],request.signal)
          return jsonResponse(200,{ok:true,result:{text:output[0]??text,[`${channel}Text`]:output[0]??text}})
        }
        if(kind==='regexes'&&body.action==='display') {
          if(!deps.displayInput)throw Error('社区显示通道尚未接入')
          const input=await deps.displayInput(session.id),refs=body.messages as {seq:number;messageId:string}[]
          return jsonResponse(200,{ok:true,...await display.render(communityPresets.policy(session.id),input,refs,request.signal)})
        }
        if(body.action==='preview-plans')return jsonResponse(200,{ok:true,preview:communityPresets.previewPlans(session.id,
          String(body.presetId),body.planIds as string[],body.scope==='global'?'global':'conversation',body.izumiLayout===true)})
        const policy=kind==='regexes'?await communityPresets.mutateRegex(session.id,body):await communityPresets.mutate(session.id,body)
        if(body.action==='control')await deps.configureVariables?.(session.id,String(body.presetId))
        return jsonResponse(200,{ok:true,...policy,...auxiliary()})
      }catch(error) {
        const message=error instanceof Error?error.message:String(error)
        return jsonResponse(message.includes('已更新')?409:400,{ok:false,error:message})
      }
    }}),`roleplay: ${kind} management`)
}
