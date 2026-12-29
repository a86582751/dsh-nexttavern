/** One admitted Story obligation proposes variables and decision options. It
 * never applies an operation or owns a numerical publication/closing lease. */
import {recordSha256,sha256,textOf} from './roleplay-data.js'
import {canonicalAssistantForTurn} from './roleplay-context.js'
import {maintenancePrompt,InlinePending} from './tavern-task-context.js'
import {isInlinePending,untilAborted} from './tavern-task-primitives.js'
import {taskCancellation} from './roleplay-decision.js'
import {mvuAnalysisStoryText} from './roleplay-mvu-analysis.js'
import type {MvuAnalysisPlayerInputV1,MvuAnalysisSourceBasisV1} from './roleplay-mvu-analysis.js'
import {mvuSchemaMaintenanceAdmissionKey,mvuSchemaMaintenanceBasisKey,mvuSchemaMaintenanceTaskKey,
  mvuSchemaMaintenanceAnalysisKey,mvuSchemaMaintenanceRequiresProposal,
  sealMvuSchemaMaintenanceData,normalizeMvuSchemaMaintenanceResultV1} from './roleplay-mvu-schema-maintenance-types.js'
import type {MvuSchemaMaintenanceAdmissionV1,MvuSchemaMaintenanceBasisV1,MvuSchemaMaintenanceResultV1,
  MvuSchemaMaintenanceCandidateSourceV1,MvuSchemaMaintenanceTaskBindingV1,MvuSchemaMaintenanceDecisionV1,
  MvuSchemaMaintenanceAnalysisMaterialV1}
  from './roleplay-mvu-schema-maintenance-types.js'
import type {RoleplayNewInputWorkV1,RoleplaySchemaStoryWorkV1,RoleplaySchemaStoryExecutionOwnerV1,
  InputSourceObservation} from './roleplay-input-preparation.js'
import type {InputCompletionScope} from './roleplay-input-completion.js'
import type {MvuSchemaNumericalSnapshotV2,MvuSchemaStoryCanonical}
  from './roleplay-mvu-schema-story-types.js'
import type {AuthorNativeMvuCommandInfo} from './author-native-mvu-hook-types.js'
import type {StatusCancellation} from './roleplay-status-types.js'
import type {ContextSession,ContextEvent} from './roleplay-context.js'
import type {HostAgent,NativeTaskInput} from './roleplay-task-host-types.js'
import type {TaskJob,TaskSelection} from './tavern-task-types.js'
import type {TavernSourceMaterialPublicationV1} from './roleplay-tavern-source-inheritance-types.js'
import type {RoleplayInputMaterialScopeV1} from './roleplay-input-material.js'
import type {MaintenanceWorldbookSelection} from './tavern-task-worldbook.js'
import type {SessionSeq} from 'dsh-nexttavern-native-session'

interface Table {
  get(key:string):unknown
  put(key:string,value:unknown):Promise<unknown>
}
export interface MvuSchemaMaintenancePublishedMaterialV1 extends Readonly<MaintenanceWorldbookSelection> {
  readonly reference:TavernSourceMaterialPublicationV1
  /** The accepted first request was ordinary Story author material. */
  readonly firstStoryRequest?:true
  readonly authorGroups:readonly {readonly id:string;readonly text:string}[]
  readonly finalLore:MvuSchemaMaintenanceAnalysisMaterialV1['finalLore']
  readonly analysisSource?:MvuAnalysisSourceBasisV1
  readonly analysisPlayerInput?:MvuAnalysisPlayerInputV1
}
interface Dependencies {
  table:Table
  pendingTask(session:ContextSession,basisSha256:string):TaskJob|undefined
  eligible(sessionId:string):boolean
  work(session:ContextSession,turn:number):RoleplaySchemaStoryWorkV1|undefined
  executionOwner(session:ContextSession,turn:number,signal:AbortSignal):RoleplaySchemaStoryExecutionOwnerV1|undefined
  prepareCommands(owner:RoleplaySchemaStoryExecutionOwnerV1,canonical:MvuSchemaStoryCanonical):Promise<{
    base:MvuSchemaNumericalSnapshotV2;prepared:MvuSchemaMaintenanceBasisV1['prepared'];
    commands:readonly AuthorNativeMvuCommandInfo[]}>
  material(session:ContextSession,event:ContextEvent,work:RoleplaySchemaStoryWorkV1):MvuSchemaMaintenancePublishedMaterialV1
  extraSelection?(sessionId:string):PromiseLike<TaskSelection>|undefined
  extraMaterial?(input:{sessionId:string;canonical:MvuSchemaStoryCanonical;source:MvuAnalysisSourceBasisV1;
    playerInput?:MvuAnalysisPlayerInputV1;
    selection:TaskSelection;current():boolean;signal:AbortSignal}):Promise<MvuSchemaMaintenanceAnalysisMaterialV1>
  selection(session:ContextSession,agent?:HostAgent):PromiseLike<TaskSelection>
  request(input:NativeTaskInput<MvuSchemaMaintenanceResultV1>):Promise<MvuSchemaMaintenanceResultV1>
}
interface RunState {
  readonly kind:'schema-maintenance'
  readonly state:'completed'|'waiting-main'
}
export type MvuSchemaMaintenanceJob=Promise<RunState>&{admission:Promise<TaskJob|null>;cancellation:StatusCancellation}
const system='你是当前 Native-schema 剧情回合的变量与选项维护助手。只处理已冻结的真实作者规则、'
  +'原 schema values 和本轮已发生正文，不续写剧情，不输出状态栏、fields、time 或 HTML。'
  +'变量只提出候选，由原 schema owner 校验并结算；选项只是可能行动，不能当作已发生事实。'
  +'仅输出本任务要求的严格 JSON。变量候选不合规会终止本次任务，不另起修复或研究请求。'
const same=(left:unknown,right:unknown)=>recordSha256(left)===recordSha256(right)
function fail(code:string):never {throw Error(code)}
function canonical(event:ContextEvent):MvuSchemaStoryCanonical {
  const message=event.data?.message
  if(!message||typeof message.id!=='string')fail('SCHEMA_MAINTENANCE_CANONICAL_UNPROVEN')
  const narrative=textOf(message.content)
  return {seq:event.seq,messageId:message.id,versionSha256:recordSha256(message),narrative,narrativeSha256:sha256(narrative)}
}
export function createRoleplayMvuSchemaMaintenance(deps:Dependencies) {
  const jobs=new Map<string,MvuSchemaMaintenanceJob>()
  const firstStoryMaterials=new WeakMap<RoleplaySchemaStoryExecutionOwnerV1['session'],MvuSchemaMaintenanceBasisV1>()
  function continuationAuthorMaterial(scope:RoleplayInputMaterialScopeV1):TavernSourceMaterialPublicationV1|undefined {
    if(scope.stepToken.kind!=='maintenance')return
    const known=firstStoryMaterials.get(scope.session)
    if(!known||known.turn!==scope.turn||!same(known.currency,scope.currency))return
    // The live binder proved the current Work. The accepted Story publication
    // is immutable. Check only the subsequent Native events for a newer one.
    const {material}=known
    for(let seq=Number(scope.session.seq)-1;seq>material.nativeSeq;seq--) {
      const row=scope.session.eventAt(seq as SessionSeq)
      if(row?.type==='request/material'||row?.type==='roleplay/author-generation-effects'&&row.data.kind==='settled')return
    }
    return material
  }
  async function putExact(key:string,value:unknown):Promise<void> {
    const prior=deps.table.get(key)
    if(prior!==undefined&&!same(prior,value))fail('SCHEMA_MAINTENANCE_IDENTITY_CONFLICT')
    if(prior===undefined)await deps.table.put(key,value)
  }
  async function admitNewWork(work:RoleplayNewInputWorkV1):Promise<void> {
    if(work.source.kind!=='story'||work.source.headRef?.kind!=='schema-head'||!deps.eligible(work.sessionId))return
    const key=mvuSchemaMaintenanceAdmissionKey(work.sessionId,work.preparationId)
    const previous=deps.table.get(key) as MvuSchemaMaintenanceAdmissionV1|undefined
    const extraSelection=previous?previous.extraSelection:await deps.extraSelection?.(work.sessionId)
    const admission=sealMvuSchemaMaintenanceData({schemaVersion:1 as const,
      encoding:'native-mvu-schema-maintenance-admission-v1' as const,sessionId:work.sessionId,
      preparationId:work.preparationId,credentialSha256:work.credentialSha256,receiptGeneration:work.receiptGeneration,
      refs:work.refs,source:work.source,...extraSelection?{extraSelection}:{}},'admissionSha256')
    await putExact(key,admission)
  }
  function extraSelection(sessionId:string,preparationId:string) {
    const admitted=deps.table.get(mvuSchemaMaintenanceAdmissionKey(sessionId,preparationId)) as MvuSchemaMaintenanceAdmissionV1|undefined
    return admitted?.extraSelection
  }
  async function adoptSourceData(work:RoleplayNewInputWorkV1,from:InputSourceObservation):Promise<void> {
    const key=mvuSchemaMaintenanceAdmissionKey(work.sessionId,work.preparationId),
      previous=deps.table.get(key) as MvuSchemaMaintenanceAdmissionV1|undefined
    if(!previous)return
    if(previous.sessionId!==work.sessionId||previous.preparationId!==work.preparationId
      ||previous.credentialSha256!==work.credentialSha256||previous.receiptGeneration!==work.receiptGeneration
      ||!same(previous.refs,work.refs)||!same(previous.source,from))fail('SCHEMA_MAINTENANCE_ADMISSION_CHANGED')
    const {admissionSha256:_hash,...body}=previous,
      admission=sealMvuSchemaMaintenanceData({...body,source:work.source},'admissionSha256')
    // The input owner calls before preparing the successor step. No canonical
    // basis/task can yet consume this admission; the Work retains its complete
    // committed DATA chain, rather than treating old Source as current.
    await deps.table.put(key,admission)
    if(!same(deps.table.get(key),admission))fail('SCHEMA_MAINTENANCE_ADMISSION_WRITE_UNKNOWN')
  }
  function readAdmission(work:RoleplaySchemaStoryWorkV1):MvuSchemaMaintenanceAdmissionV1|undefined {
    const raw=deps.table.get(mvuSchemaMaintenanceAdmissionKey(work.sessionId,work.currency.preparationId))
    if(raw===undefined)return undefined
    const admission=raw as MvuSchemaMaintenanceAdmissionV1
    if(admission.encoding!=='native-mvu-schema-maintenance-admission-v1'
      ||admission.sessionId!==work.sessionId||admission.preparationId!==work.currency.preparationId
      ||admission.credentialSha256!==work.currency.credentialSha256)fail('SCHEMA_MAINTENANCE_ADMISSION_CHANGED')
    return admission
  }
  function readBasis(sessionId:string,seq:number):MvuSchemaMaintenanceBasisV1|undefined {
    return deps.table.get(mvuSchemaMaintenanceBasisKey(sessionId,seq)) as MvuSchemaMaintenanceBasisV1|undefined
  }
  function handles(session:ContextSession,event:ContextEvent|null|undefined):boolean {
    if(!event)return false
    if(readBasis(session.id,event.seq))return true
    const work=deps.work(session,Number(event.data?.turn))
    return !!work&&!!readAdmission(work)
  }
  async function captureBasis(session:ContextSession,event:ContextEvent,work:RoleplaySchemaStoryWorkV1,
    body:MvuSchemaStoryCanonical,prior:MvuSchemaMaintenanceBasisV1|undefined,signal?:AbortSignal) {
    if(canonicalAssistantForTurn(session,event.data?.turn)?.seq!==event.seq)fail('SCHEMA_MAINTENANCE_CANONICAL_CHANGED')
    const admission=readAdmission(work)
    if(!admission)fail('SCHEMA_MAINTENANCE_ADMISSION_MISSING')
    const snapshot=work.currency.snapshot&&deps.table.get(work.currency.snapshot.key) as
      {numericalState?:MvuSchemaNumericalSnapshotV2}|undefined,base=snapshot?.numericalState
    if(!base)fail('SCHEMA_MAINTENANCE_BASE_UNPROVEN')
    const analysisKey=mvuSchemaMaintenanceAnalysisKey(session.id,event.seq)
    const storedAnalysis=(prior?prior.analysisMaterialSha256:admission.extraSelection)
      ?deps.table.get(analysisKey) as {schemaVersion:1;admissionSha256:string;canonicalSha256:string;
        material:MvuSchemaMaintenanceAnalysisMaterialV1}|undefined
      :undefined
    if(prior) {
      if(prior.baseStateSnapshotSha256!==base.stateSnapshotSha256
        ||prior.analysisMaterialSha256!==undefined&&(!storedAnalysis||recordSha256(storedAnalysis)!==prior.analysisMaterialSha256))
        fail('SCHEMA_MAINTENANCE_BASIS_CHANGED')
      return {work,admission,basis:prior,body,base,material:undefined,
        analysis:prior.analysisMaterialSha256?storedAnalysis?.material:undefined}
    }
    const owner=signal&&deps.executionOwner(session,Number(event.data?.turn),signal)
    if(!owner||!same(owner.work,work))fail('SCHEMA_MAINTENANCE_WORK_UNPROVEN')
    const {narrative:_text,...reference}=body
    let material=admission.extraSelection?deps.material(session,event,work):undefined
    let analysis=admission.extraSelection&&material?.analysisSource?storedAnalysis:undefined
    // The accepted Main material decides whether the captured preference
    // applies. A Source successor can change eligibility before it is rendered.
    if(admission.extraSelection&&material?.analysisSource) {
      if(!deps.extraMaterial||!signal)fail('MVU_ANALYSIS_MATERIAL_UNAVAILABLE')
      const canonicalSha256=recordSha256(reference)
      if(analysis) {
        if(analysis.admissionSha256!==admission.admissionSha256||analysis.canonicalSha256!==canonicalSha256)
          fail('SCHEMA_MAINTENANCE_BASIS_CHANGED')
      }else{
        const extra=await deps.extraMaterial({sessionId:session.id,canonical:body,source:material.analysisSource,
          playerInput:material.analysisPlayerInput,
          selection:admission.extraSelection,current:()=>owner.current(),signal})
        if(!owner.current())fail('SCHEMA_MAINTENANCE_WORK_REVOKED')
        analysis={schemaVersion:1,admissionSha256:admission.admissionSha256,canonicalSha256,material:extra}
        await putExact(analysisKey,analysis)
      }
    }
    const update=await deps.prepareCommands(owner,body)
    if(!owner.current())fail('SCHEMA_MAINTENANCE_WORK_REVOKED')
    material??=deps.material(session,event,work)
    const basis=sealMvuSchemaMaintenanceData({schemaVersion:1 as const,
      encoding:'native-mvu-schema-maintenance-basis-v1' as const,sessionId:session.id,
      admissionSha256:admission.admissionSha256,currency:work.currency,workSha256:work.checkpoint.workSha256,
      turn:work.checkpoint.actualTurn,canonical:reference,baseStateSnapshotSha256:update.base.stateSnapshotSha256,
      material:material.reference,prepared:update.prepared,
      candidateKind:update.commands.length?'parsed' as const:'no-update' as const,
      ...analysis?{analysisMaterialSha256:recordSha256(analysis)}:{}},'basisSha256')
    await putExact(mvuSchemaMaintenanceBasisKey(session.id,event.seq),basis)
    if(material.firstStoryRequest)firstStoryMaterials.set(owner.session,basis)
    return {work,admission,basis,body,base:update.base,material,analysis:analysis?.material}
  }
  function proposalPrompt({base,body,analysis}:Awaited<ReturnType<typeof captureBasis>>,
    material:MvuSchemaMaintenancePublishedMaterialV1,requiresProposal:boolean) {
    // Keep the source IDs and authored whitespace in the frozen job. Inline
    // V2 proposals refer to these ordered occurrences by position.
    const current=analysis?.finalLore??material.finalLore
    const finalLore=current.map(({entryId,text})=>({entryId,text}))
    const context={authorGroups:material.authorGroups,finalLore,
      currentValues:base.values,...analysis?.playerInput!==undefined?{playerInput:analysis.playerInput}:{},
      completedStory:analysis?mvuAnalysisStoryText(body.narrative):body.narrative}
    const contract=!requiresProposal
      ?'正文已经包含有效变量更新候选。输出 {"schemaVersion":1}，可附行动建议，不再输出 variableCandidate。'
      :(analysis?'本轮由额外模型解析变量。':'正文没有变量更新容器。')
        +'按作者规则、当前 values 与已发生的正文结算。需要更新时输出'
        +'{"schemaVersion":1,"variableCandidate":{"kind":"commands","commands":['
        +'{"type":"set","args":["/player/hp",8],"reason":"已发生的原因"}]},'
        +'"options":[{"label":"行动","heart":false,"description":"可选简述"}]}。'
        +'commands 非空，type 使用 set/add/insert/delete。路径统一用 JSON Pointer，从 / 开始，各级以 / 分隔。键内 ~ 写 ~0，/ 写 ~1。'
        +'其余参数填 JSON 值，数字不加引号，字符串不重复引号。仅末项为 MVU 表达式时加 "expression":true。'
        +'JSON Patch 的 replace 转 set，args 为 [路径,新值]。'
        +'delta 转 add，仅对支持增量的已有字段用 [路径,增量]。remove 转 delete，用 [已有路径]。'
        +'新增字段或数组项用 insert，填 [父路径,键或索引,新值]，如 {"type":"insert","args":["/items","tea",{"count":1}]}。'
        +'向数组末尾追加时索引填 "-"。'
        +'确实没有变化时必须显式使用 "variableCandidate":{"kind":"unchanged"}。'
        +'不可省略 candidate，不以 options/fields/时间描述代替变量候选。'
    const prompt=maintenancePrompt(context,'本轮实际已投递作者贡献与 schema 基线：\n',
      '\n\n'+contract+' 有可行建议时可附上1至3项 options，label最多60字，description最多120字。只提出选项，不执行。','schema-maintenance')
    prompt.promptContext.stateSnapshotSha256=base.stateSnapshotSha256
    if(!analysis&&material.literalPrompts)prompt.promptContext.literalPrompts=material.literalPrompts
    if(!analysis&&material.recurringLore) {
      prompt.promptContext.recurringLore=material.recurringLore
      if(material.recurringKeywordStart!==undefined)prompt.promptContext.recurringKeywordStart=material.recurringKeywordStart
      if(material.recurringCommunity)prompt.promptContext.recurringCommunity=true
    }
    return prompt
  }
  function taskBinding(sessionId:string,seq:number):MvuSchemaMaintenanceTaskBindingV1|undefined {
    return deps.table.get(mvuSchemaMaintenanceTaskKey(sessionId,seq)) as MvuSchemaMaintenanceTaskBindingV1|undefined
  }
  function completedTask(sessionId:string,seq:number,basis:MvuSchemaMaintenanceBasisV1) {
    const binding=taskBinding(sessionId,seq)
    if(!binding||binding.basisSha256!==basis.basisSha256)fail('SCHEMA_MAINTENANCE_TASK_MISSING')
    const job=deps.table.get('tavern_job__'+binding.taskId) as TaskJob|undefined
    if(!job||job.sessionId!==sessionId||job.kind!=='schema-maintenance'||job.generation!==binding.generation)
      fail('SCHEMA_MAINTENANCE_TASK_REVOKED')
    if(job.status==='failed')fail('SCHEMA_MAINTENANCE_TASK_FAILED')
    if(job.status==='cancelled'||job.status==='stale')fail('SCHEMA_MAINTENANCE_TASK_REVOKED')
    if(job.status!=='completed')throw new InlinePending(job.id)
    if(typeof job.resultHash!=='string')fail('SCHEMA_MAINTENANCE_RESULT_UNPROVEN')
    return {job,result:job.result as MvuSchemaMaintenanceResultV1}
  }
  function run(session:ContextSession,event:ContextEvent,agent?:HostAgent,signal?:AbortSignal):MvuSchemaMaintenanceJob {
    const key=mvuSchemaMaintenanceBasisKey(session.id,event.seq),existing=jobs.get(key)
    if(existing){existing.cancellation.follow(signal);return existing}
    const cancellation=taskCancellation(signal)
    let admitted!:(job:TaskJob|null)=>void
    const admission=new Promise<TaskJob|null>(resolve=>{admitted=resolve})
    const job=Promise.resolve().then(async():Promise<RunState>=>{
      const prior=readBasis(session.id,event.seq),binding=taskBinding(session.id,event.seq)
      const work=deps.work(session,Number(event.data?.turn)),body=canonical(event)
      if(!work)fail(prior&&binding?'SCHEMA_MAINTENANCE_BASIS_CHANGED':'SCHEMA_MAINTENANCE_WORK_UNPROVEN')
      if(prior) {
        const {narrative:_text,...reference}=body
        if(!same(prior.currency,work.currency)||!same(prior.canonical,reference))
          fail('SCHEMA_MAINTENANCE_BASIS_CHANGED')
      }
      let pendingInput:TaskJob|undefined
      if(prior&&binding) {
        const task=deps.table.get('tavern_job__'+binding.taskId) as TaskJob|undefined,
          pendingSuccessor=task&&task.generation!==binding.generation&&['queued','running'].includes(task.status)
        // Tavern alone creates a fallback/retry generation. Re-enter its real
        // request to validate that pending task and bind the new admission;
        // never consume a completed result under the predecessor binding.
        if(!pendingSuccessor)try {
          const completed=completedTask(session.id,event.seq,prior)
          admitted(completed.job)
          return {kind:'schema-maintenance',state:'completed'}
        }catch(error) {if(!isInlinePending(error))throw error}
        // The frozen prompt contributes to the task ID. Rebuilding it on
        // upgrade could send an already admitted request a second time.
        pendingInput=task
      }else if(prior) {
        // Tavern persists the job before onAdmission writes its binding.
        // Only this interruption window needs the session's active index.
        pendingInput=deps.pendingTask(session,prior.basisSha256)
      }
      const captured=await captureBasis(session,event,work,body,prior,signal)
      const {admission:admittedWork,basis,material,analysis}=captured
      const requiresProposal=mvuSchemaMaintenanceRequiresProposal(basis)
      const rawArguments=pendingInput?.input.taskStage==='schema-maintenance-v1'
      const values=requiresProposal&&!rawArguments?captured.base.values:undefined
      const selection=pendingInput?undefined:(analysis?admittedWork.extraSelection:undefined)??await deps.selection(session,agent)
      const request:NativeTaskInput<MvuSchemaMaintenanceResultV1>={session,agent,kind:'schema-maintenance',format:'json',system,
          ...pendingInput?{user:pendingInput.input.user as string,promptContext:pendingInput.promptContext}
            :proposalPrompt(captured,material??deps.material(session,event,work),requiresProposal),
          source:{events:[{seq:event.seq,hash:body.narrativeSha256}],schemaMaintenance:{basisSha256:basis.basisSha256}},
          selection,signal:cancellation.signal,taskStage:rawArguments?'schema-maintenance-v1':'schema-maintenance-v2',
          maxTokens:6000,timeoutMs:45000,
          validationFailurePolicy:'terminal',...analysis?{fallbackToMain:false as const}:{},
          validate:value=>normalizeMvuSchemaMaintenanceResultV1(value,requiresProposal?'no-update':'parsed',rawArguments,values),
          onAdmission:async task=>{
            const binding:MvuSchemaMaintenanceTaskBindingV1={schemaVersion:1,
              encoding:'native-mvu-schema-maintenance-task-binding-v1',basisSha256:basis.basisSha256,
              taskId:task.id,generation:task.generation,selection:{execution:task.execution,main:task.main,actualRoute:task.actualRoute}}
            const bindingKey=mvuSchemaMaintenanceTaskKey(session.id,event.seq)
            if(!same(deps.table.get(bindingKey),binding))await deps.table.put(bindingKey,binding)
            admitted(task)
          },
        }
      try {
        await deps.request(request)
        completedTask(session.id,event.seq,basis)
        return {kind:'schema-maintenance',state:'completed'}
      }catch(error) {
        if(isInlinePending(error)) {
          const binding=taskBinding(session.id,event.seq),pending=binding
            &&deps.table.get('tavern_job__'+binding.taskId) as TaskJob|undefined
          if(binding&&pending&&pending.generation!==binding.generation&&['queued','running'].includes(pending.status)) {
            // A spawned request may fall back before Main can submit the new
            // inline generation. Bind through that same request owner now.
            try {await deps.request(request)}catch(next) {if(!isInlinePending(next))throw next}
          }
          return {kind:'schema-maintenance',state:'waiting-main'}
        }
        throw error
      }
    }).finally(()=>{
      admitted(null);cancellation.dispose()
      if(jobs.get(key)===job)jobs.delete(key)
    }) as MvuSchemaMaintenanceJob
    job.admission=admission;job.cancellation=cancellation;jobs.set(key,job)
    return job
  }
  async function waitActive(sessionId:string,seq:number,signal?:AbortSignal):Promise<void> {
    const job=jobs.get(mvuSchemaMaintenanceBasisKey(sessionId,seq))
    if(job)await (signal?untilAborted(job,signal):job)
  }
  async function completion(scope:InputCompletionScope,body:MvuSchemaStoryCanonical,
    signal?:AbortSignal):Promise<MvuSchemaMaintenanceCandidateSourceV1|undefined> {
    const sid=scope.receipt.checkpoint.sessionId,
      raw=deps.table.get(mvuSchemaMaintenanceAdmissionKey(sid,scope.currency.preparationId))
    if(raw===undefined)return undefined
    const admission=raw as MvuSchemaMaintenanceAdmissionV1
    await waitActive(sid,body.seq,signal)
    const basis=readBasis(sid,body.seq)
    if(!basis)fail('SCHEMA_MAINTENANCE_BASIS_MISSING')
    const {job,result}=completedTask(sid,body.seq,basis)
    return {schemaVersion:1,encoding:'native-mvu-schema-maintenance-candidate-source-v1',
      kind:mvuSchemaMaintenanceRequiresProposal(basis)?'task-result':'canonical',admission,basis,
      task:{taskId:job.id,generation:job.generation,resultHash:job.resultHash as string,
        actualRoute:job.actualRoute,execution:job.execution},result}
  }
  function decision(session:ContextSession,event:ContextEvent,onAdmission:()=>void,
    signal?:AbortSignal):Promise<MvuSchemaMaintenanceDecisionV1>|undefined {
    if(!handles(session,event))return undefined
    // The loop may still hold the child admission batch. Release that gate
    // before awaiting this same task; inline work yields instead of self-waiting.
    onAdmission()
    return (async()=>{
      await waitActive(session.id,event.seq,signal)
      const basis=readBasis(session.id,event.seq)
      if(!basis)fail('SCHEMA_MAINTENANCE_BASIS_MISSING')
      const {job,result}=completedTask(session.id,event.seq,basis)
      return {options:result.options,provenance:{taskId:job.id,generation:job.generation,
        actualRoute:job.actualRoute,execution:job.execution,reusedFrom:'schema-maintenance'}}
    })()
  }
  return {admitNewWork,adoptSourceData,extraSelection,handles,run,completion,decision,continuationAuthorMaterial}
}
