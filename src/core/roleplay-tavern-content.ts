/** Captured content preparation is shared by Main and explicit author dialogue.
 * This owner computes variables, templates and selected lore. Its caller owns
 * injection publication, Native layout, timing writes and provider permission. */
import {estimateTokens,recordSha256,sha256} from './roleplay-data.js'
import {withTavernLock} from './tavern-task-support.js'
import {restoreRoleplayStorySnapshotV1} from './roleplay-input-material.js'
import {cloneRoleplayTavernLoreDataV1} from './roleplay-tavern-lore-data.js'
import {readTavernCardMacroFields} from './nexttavern-card.js'
import {captureRoleplayTavernInitialCatalogV1} from './roleplay-tavern-prompt-initial.js'
import {prepareRoleplayTavernPromptVariablesV1,prepareRoleplayTavernPromptVariablesV2} from './roleplay-tavern-prompt-variables.js'
import {currentPromptVariableInputV2} from './roleplay-tavern-prompt-variables-data.js'
import {prepareRoleplayTavernRenderCatalogV1} from './roleplay-tavern-prompt-render.js'
import {createRoleplayTavernTokenCountV1} from './roleplay-tavern-token-count.js'
import {summarizeTavernPublishedLoreV1} from './roleplay-tavern-lore-timed-history.js'
import type {TavernStoredLoreInputV1} from './roleplay-tavern-lore-timed-history.js'
import {prepareOwnedTavernLoreWithOwnerV1} from './tavern-lore-evaluator.mjs'
import {applyTavernLoreOrdinaryPreparationV1,composeTavernLoreEvaluationV1,createTavernLoreSourceEligibilityV1,
  resolveTavernLoreEvaluationContentV1,tavernLoreEvaluationSemanticV1}
  from './tavern-lore-derived.mjs'
import type {TavernLoreEvaluationCompositionV1} from './tavern-lore-derived.mjs'
import type {TavernSourceRenderCatalogV1} from './tavern-source-render-catalog.mjs'
import {sealTavernLoreSnapshotV1} from './tavern-lore-snapshot.mjs'
import {tavernLoreUsesGroupScoringV1} from './tavern-lore-scan.mjs'
import {prepareRoleplayWorldbookVectorsV1} from './roleplay-worldbook-vector.js'
import type {captureRoleplayTavernPromptSourceDataV1} from './roleplay-tavern-prompt-source.js'
import type {captureRoleplayTavernPromptScopesV1} from './roleplay-tavern-prompt-scopes.js'
import type {TavernTemplateScopeBindingV1} from './tavern-template-types.mjs'
import type {TavernPromptVariableAttemptV1,TavernPromptVariableProducerV1,TavernPromptVariableRefV1,TavernPromptVariableReadV1}
  from './roleplay-tavern-prompt-variables-types.js'
import type {TavernLoreFrozenSnapshotV1,TavernLoreTemplateProducerV1,TavernLoreVisibleMessageV1,
  TavernLoreBranchTimedInputV1,TavernLoreFrozenSettingsV1,TavernLoreEvaluationPlanV1,
  TavernLoreEvaluatorInputV1} from './tavern-lore-evaluator-types.mjs'
import type {TavernPromptMacroSnapshotV1} from './tavern-prompt-transform-types.mjs'
import type {MvuJsonObject} from './tavern-mvu-initvar.js'
import type {AuthorWorldbookCaptureV1} from './roleplay-author-worldbook-types.js'
import type {TavernLoreDeliveryV1,TavernNativeFinalLoreTextV1} from './roleplay-tavern-layout.js'
import type {NativeMaterialTextSurfaceV1,NativeRequestMaterialTransformV1} from 'dsh-nexttavern-native-agent-loop'
import type {SessionEvent} from 'dsh-nexttavern-native-session'
import type {SessionHistoryCut} from './session-history.js'

export const TAVERN_WORLDBOOK_BUDGET_KEY='worldbook-budget-global'
export const TAVERN_WORLDBOOK_DEFAULT_BUDGET=50_000
export const TAVERN_WORLDBOOK_MAX_BUDGET=10_000_000
export type TavernWorldbookBudgetRecord={schemaVersion:1;budgetTokens:number|null;revision:number}
type BudgetTable={get(key:string):unknown;put(key:string,value:unknown):unknown|PromiseLike<unknown>}
export interface TavernWorldbookBudgetStats {
  current:{books:number;entries:number;tokens:number}|null
  last:{turn:number;requested:{entries:number;tokens:number|null};sent:{entries:number;tokens:number};budgetTokens:number}|null
}

/** Archived character-book settings remain importer metadata. */
export const TAVERN_NATIVE_PROMPT_SETTINGS_V1:Readonly<TavernLoreFrozenSettingsV1>=Object.freeze({
  policy:'owned-st-bound-books-scan-feedback-v1',provenance:'explicit-native-fallback-v1',
  caseSensitive:false,matchWholeWords:false,scanDepth:2,useGroupScoring:false,recursiveScanning:true,
  minimumActivations:0,minimumActivationDepthMax:0,maxRecursionSteps:32,includeNames:true,
  characterStrategy:'ordered-bound-worldbooks-v1',budgetTokens:TAVERN_WORLDBOOK_DEFAULT_BUDGET,
  contentTransformPolicy:'no-world-info-output-regex-v1',macroPolicy:'frozen-key-alias-receipt-v2',
  seedPolicy:'sha256-counter-domain-separated-v1',budgetPolicy:'frozen-cumulative-token-ledger-st-gte-v1'})

type Render=Awaited<ReturnType<typeof prepareRoleplayTavernRenderCatalogV1>>
type SourceData=Exclude<ReturnType<typeof captureRoleplayTavernPromptSourceDataV1>,{kind:'outside-declared-domain'}>
export function readTavernWorldbookBudget(table:{get(key:string):unknown}):TavernWorldbookBudgetRecord|undefined {
  return table.get(TAVERN_WORLDBOOK_BUDGET_KEY) as TavernWorldbookBudgetRecord|undefined
}

export function tavernWorldbookBudgetPolicy(record: TavernWorldbookBudgetRecord|undefined) {
  return {budgetTokens:record?.budgetTokens??TAVERN_WORLDBOOK_DEFAULT_BUDGET,
    defaultTokens:TAVERN_WORLDBOOK_DEFAULT_BUDGET,maxTokens:TAVERN_WORLDBOOK_MAX_BUDGET,revision:record?.revision??0}
}

export async function saveTavernWorldbookBudget(table:BudgetTable,budget:unknown,expectedRevision:unknown,
  assertMayWrite?:()=>void) {
  if(budget!==null&&(typeof budget!=='number'||!Number.isSafeInteger(budget)||budget<1||budget>TAVERN_WORLDBOOK_MAX_BUDGET))
    return {ok:false as const,status:400,error:`世界书预算须为 1 到 ${TAVERN_WORLDBOOK_MAX_BUDGET} 的整数`}
  return withTavernLock(table,TAVERN_WORLDBOOK_BUDGET_KEY,async()=>{
    assertMayWrite?.()
    const revision=readTavernWorldbookBudget(table)?.revision??0
    if(expectedRevision!==revision)return {ok:false as const,status:409,error:'世界书预算已更新，请刷新后重试'}
    const saved:TavernWorldbookBudgetRecord={schemaVersion:1,budgetTokens:budget,revision:revision+1}
    await table.put(TAVERN_WORLDBOOK_BUDGET_KEY,saved)
    return {ok:true as const,...tavernWorldbookBudgetPolicy(saved)}
  })
}

export function summarizeBoundTavernWorldbooks(books:readonly AuthorWorldbookCaptureV1[]) {
  let entries=0,tokens=0
  for(const book of books)for(const member of book.membership.members) {
    entries++
    if(typeof member.rawEntry.content==='string')tokens+=estimateTokens(member.rawEntry.content)
  }
  return {books:books.length,entries,tokens}
}

type HistoryMaterial=Extract<SessionEvent,{type:'request/material'}>
function lastCompletedStoryMaterial(cut:SessionHistoryCut<SessionEvent>):HistoryMaterial|undefined {
  let completedTurn:number|undefined
  for(let seq=cut.length-1;seq>=0;seq--) {
    const event=cut.at(seq)
    if(event?.type==='turn/end')completedTurn=event.data.reason.kind==='completed'?event.data.turn:undefined
    else if(event?.type==='turn/start')completedTurn=undefined
    else if(event?.type==='request/material'&&event.data.turn===completedTurn&&event.data.step===1
      &&event.data.schemaVersion!==3&&event.data.plan.key.includes('__tavern-prompt-v1-'))return event
  }
  return undefined
}

function placedLoreBudget(plan:TavernLoreEvaluationPlanV1) {
  return {entries:plan.placements.length,tokens:plan.placements.reduce((total,row)=>total+estimateTokens(row.text),0)}
}

type PreparedLoreBudget={composition:TavernLoreEvaluationCompositionV1;sourceCatalog:TavernSourceRenderCatalogV1}
function requestedLore(plan:TavernLoreEvaluationPlanV1,frozen:TavernLoreEvaluatorInputV1|undefined,
  prepared?:PreparedLoreBudget) {
  const requested=new Map(plan.decisions.filter(row=>row.decision==='activated'||row.decision==='budget-excluded')
    .map(row=>[row.entryId,row]))
  const placements=new Map(plan.placements.map(row=>[row.entryId,row.text]))
  // A candidate rejected by budget can still have contributed raw scan feedback
  // before a later recursive pass updated its final decision.
  const scanOnly=new Map<string,string>()
  for(const pass of plan.scanTrace)for(const row of pass.scanOnly)scanOnly.set(row.entryId,row.pointer)
  const ids=new Set([...requested.keys(),...placements.keys(),...scanOnly.keys()])
  const rendered=new Map(frozen?.snapshot.renderedTexts.map(row=>[row.renderedSha256,row.renderedText]))
  let composition=prepared?.composition,entryPointers:Map<string,string>|undefined
  let tokens=0,known=true
  for(const entryId of ids) {
    const decision=requested.get(entryId),contentSha256=decision?.effectiveContentSha256
    let text=placements.get(entryId)??(contentSha256?rendered.get(contentSha256):undefined)
    const scanPointer=scanOnly.get(entryId)
    if(text===undefined&&prepared) {
      const raw=prepared.sourceCatalog.entryById.get(entryId)?.resolved
      if(raw&&(scanPointer?raw.pointer===scanPointer:raw.contentSha256===decision?.sourceContentSha256))
        text=raw.text
    }
    if(text===undefined&&frozen)try {
      // Build this only if the saved render evidence lacks a candidate's text.
      if(!composition) {
        const base=composeTavernLoreEvaluationV1(frozen.compilation.plan,frozen.derivedSnapshot)
        composition=frozen.ordinaryPreparation?applyTavernLoreOrdinaryPreparationV1(base,frozen.ordinaryPreparation):base
      }
      const pointer=scanPointer??(entryPointers??=new Map(composition.entries.map(entry=>
        [entry.entryId,tavernLoreEvaluationSemanticV1(entry).content.pointer]))).get(entryId)
      if(pointer)text=resolveTavernLoreEvaluationContentV1(composition,pointer).text
    }catch { /* Without a captured text witness the total is unavailable. */ }
    if(text===undefined)known=false
    else tokens+=estimateTokens(text)
  }
  return {entries:ids.size,tokens:known?tokens:null}
}

export function prepareTavernPublishedLoreV1(plan:TavernLoreEvaluationPlanV1,input:TavernLoreEvaluatorInputV1,
  prepared:PreparedLoreBudget) {
  // Without overflow every requested entry has a placement. Overflow can
  // leave unrendered requests; use the producer's existing composition once.
  return summarizeTavernPublishedLoreV1(input,plan,id=>prepared.sourceCatalog.entryById.get(id)?.entry,
    plan.budget.overflowed?requestedLore(plan,input,prepared):undefined)
}

const loreSections={'before-character':'roleplay:lore-before-character','after-character':'roleplay:lore-after-character',
  'before-examples':'roleplay:lore-before-examples','after-examples':'roleplay:lore-after-examples'} as const

export function publishTavernLoreDeliveryV1(input:{
  finalLore:readonly TavernNativeFinalLoreTextV1[]
  surface:NativeMaterialTextSurfaceV1
  rewritten:ReadonlySet<NativeMaterialTextSurfaceV1['slots'][number]>
  systemLore:readonly string[]
  communityMessages?:ReadonlyMap<string,readonly string[]>
  attachedLore?:ReadonlyMap<string,readonly {index:number;ids:readonly string[]}[]>
}):TavernLoreDeliveryV1 {
  const delivered=new Set<string>(),{surface,rewritten,systemLore,communityMessages}=input
  for(const slot of surface.slots) {
    // At this boundary Native has applied section suppression, resolved
    // every message anchor and kept the effective system head at ordinal 0.
    // A whole-slot rewrite has no per-entry ranges for attribution.
    if(rewritten.has(slot))continue
    const origin=slot.provenance
    if(origin.kind==='base'&&slot.messageOrdinal===0&&slot.role==='system') {
      for(const id of systemLore)delivered.add(id)
    }else if(origin.kind==='insertion') {
      const ref=origin.contributionRef
      if(ref.startsWith('lore-'))delivered.add(ref.slice(5))
      for(const id of communityMessages?.get(ref)??[])delivered.add(id)
    }else if(input.attachedLore?.size) {
      const targets=origin.kind==='group'?origin.targets:[origin.message]
      for(const target of targets)for(const attachment of input.attachedLore.get(target.id)??[]) {
        if(origin.kind==='group'||attachment.index===slot.blockOrdinal)for(const id of attachment.ids)delivered.add(id)
      }
    }
  }
  const entries=input.finalLore.flatMap(row=>{
    if(!delivered.has(row.entryId))return []
    const text=row.text.trim()
    return text?[{entryId:row.entryId,tokens:estimateTokens(text)}]:[]
  })
  return {schemaVersion:1,encoding:'native-tavern-lore-delivery-v1',entries}
}

export function summarizeLastTavernWorldbookRequest(cut:SessionHistoryCut<SessionEvent>,table:{get(key:string):unknown})
  :TavernWorldbookBudgetStats['last'] {
  const event=lastCompletedStoryMaterial(cut)
  if(!event)return null
  // The Native material event supplies the exact immutable Core keys. Reading
  // this presentation summary neither opens a request nor adopts its replay authority.
  const row=table.get(event.data.plan.key) as {payload?:{
    promptPlan?:{tavernEvaluationPlan?:TavernLoreEvaluationPlanV1;finalLore?:readonly TavernNativeFinalLoreTextV1[];
      loreDelivery?:TavernLoreDeliveryV1},
    nativeTransform?:NativeRequestMaterialTransformV1}}|undefined
  const plan=row?.payload?.promptPlan?.tavernEvaluationPlan,finalLore=row?.payload?.promptPlan?.finalLore
  const transform=row?.payload?.nativeTransform
  if(!plan||!finalLore||!transform)return null
  // A completed evaluation without overflow places every nonempty activation.
  // Only excluded candidates can require text from the historical snapshot.
  let requested:NonNullable<TavernWorldbookBudgetStats['last']>['requested']
  if(plan.budget.overflowed===false)requested=placedLoreBudget(plan)
  else {
    const snapshotKey=event.data.snapshot.key,stored=table.get(snapshotKey) as
      (Readonly<Record<string,unknown>>&{payload?:{tavernEvaluationInput?:TavernStoredLoreInputV1}})|undefined
    const frozen=stored&&restoreRoleplayStorySnapshotV1(table,snapshotKey,stored).payload?.tavernEvaluationInput
    requested=frozen?.encoding==='native-tavern-published-lore-input-v1'
      ?frozen.overflowRequested??placedLoreBudget(plan):requestedLore(plan,frozen)
  }
  const published=row.payload?.promptPlan?.loreDelivery
  if(published?.encoding==='native-tavern-lore-delivery-v1')return {turn:event.data.turn,budgetTokens:plan.budget.limitTokens,
    requested,sent:{entries:published.entries.length,tokens:published.entries.reduce((sum,entry)=>sum+entry.tokens,0)}}
  const sections=new Map(transform.sections.map(section=>[section.name,section.replacementText]))
  const placements=new Map(plan.placements.map(placement=>[placement.entryId,placement.position]))
  const insertions=new Set(event.data.placements.map(placement=>placement.contributionRef))
  // Old plans have direct lore placements and standalone slots, but cannot
  // identify a lore producer inside arbitrary community text.
  let entries=0,tokens=0
  for(const lore of finalLore) {
    const position=placements.get(lore.entryId),text=lore.text.trim()
    // Named outlets are macro inputs, not Native placements. Saved macro/EJS
    // reads and the final text outputs do not link an outlet's entry IDs to
    // surviving text ranges. A matching substring cannot prove that linkage.
    if(!position||position==='named-outlet'||!text)continue
    const section=loreSections[position as keyof typeof loreSections]
    if(!(section&&sections.get(section)?.includes(text))&&!insertions.has(`lore-${lore.entryId}`))continue
    entries++
    tokens+=estimateTokens(text)
  }
  return {turn:event.data.turn,budgetTokens:plan.budget.limitTokens,requested,sent:{entries,tokens}}
}

/** Freeze the current global policy into the new generation's own record. */
export function resolveTavernPromptSettingsV1(
  globalBudget?:TavernWorldbookBudgetRecord):Readonly<TavernLoreFrozenSettingsV1> {
  const budget=globalBudget?.budgetTokens
  return budget==null?TAVERN_NATIVE_PROMPT_SETTINGS_V1:
    {...TAVERN_NATIVE_PROMPT_SETTINGS_V1,provenance:'actual-runtime-settings',budgetTokens:budget}
}
type ScopeData=ReturnType<typeof captureRoleplayTavernPromptScopesV1>
type RenderInput=Parameters<typeof prepareRoleplayTavernRenderCatalogV1>[0]
/** A caller with an additional captured evaluation domain supplies both
 * execution operations from that same domain. Original Source uses the
 * existing renderer and two-argument evaluator directly. */
export interface TavernContentExecutionV1 {
  render(input:RenderInput):ReturnType<typeof prepareRoleplayTavernRenderCatalogV1>
  evaluate(input:Parameters<typeof prepareOwnedTavernLoreWithOwnerV1>[0],
    owner:Parameters<typeof prepareOwnedTavernLoreWithOwnerV1>[1],
    composition?:TavernLoreEvaluationCompositionV1):ReturnType<typeof prepareOwnedTavernLoreWithOwnerV1>
}
export function produceTavernPromptVariableRefV1(ownerId:string,versionSha256:string,
  ref:Record<string,unknown>):TavernPromptVariableRefV1 {
  const data=cloneRoleplayTavernLoreDataV1(ref,65_536,{nodes:4096,depth:16}) as MvuJsonObject
  return {ownerId,versionSha256,ref:data,refSha256:recordSha256(data)}
}
interface Dependencies {
  readonly captured:SourceData
  readonly ownsSource?:TavernPromptVariableProducerV1['ownsSource']
  readonly scopeData:Pick<ScopeData,'scopes'|'history'|'evidence'|'stateSnapshotSha256'|'messageSelection'>&{
    readonly bindings:readonly TavernTemplateScopeBindingV1[]
  }
  readonly attempt:TavernPromptVariableAttemptV1
  readonly timed:TavernLoreBranchTimedInputV1
  readonly visibleMessages:readonly TavernLoreVisibleMessageV1[]
  readonly scanMessageCount?:number
  readonly settings:Readonly<TavernLoreFrozenSettingsV1>
  readonly currentCardFields?:Readonly<Record<'description'|'personality'|'scenario'|'persona',string>>
  readonly renderInput:RenderInput
  readonly execution?:TavernContentExecutionV1
  readonly mvuAnalysis?:TavernLoreFrozenSnapshotV1['mvuAnalysis']
  readonly worldbookVector?:Omit<Parameters<typeof prepareRoleplayWorldbookVectorsV1>[0],
    'catalog'|'signal'|'current'|'eligible'|'project'>
  macrosFor(scopes:readonly TavernTemplateScopeBindingV1[],
    outlets?:readonly {name:string;text:string;versionSha256:string}[]):TavernPromptMacroSnapshotV1
  /** Main supplies its registry scan consumer. Readonly dialogue omits it;
   * the renderer then rejects any effects requiring a publication owner. */
  loreProducer?(render:Render,bindings:readonly TavernTemplateScopeBindingV1[]):TavernLoreTemplateProducerV1
  /** Main's early lifecycle runs after InitialVariables has supplied actual
   * scopes, before ordinary lore selection and its registry scan cut. */
  beforeLore?(input:{readonly render:Render;readonly bindings:readonly TavernTemplateScopeBindingV1[];
    readonly settings:Readonly<TavernLoreFrozenSettingsV1>;readonly excludedEntries?:ReadonlySet<string>}):Promise<void>
}
function fail(code:string):never {throw Error(code)}
export async function prepareRoleplayTavernContentV1(deps:Dependencies) {
  const {captured,scopeData,attempt,timed,settings,renderInput}=deps,
    {source,compilation}=captured,{basis,signal}=renderInput
  const assertCurrent=renderInput.assertCurrent
  const assertSignal=()=>signal.throwIfAborted()
  const render=await (deps.execution?.render??prepareRoleplayTavernRenderCatalogV1)({...renderInput,assertCurrent})
  const {mvuAnalysis}=deps
  const excludedEntries=mvuAnalysis?new Set(mvuAnalysis.excludedEntryIds):undefined
  assertCurrent()
  const initialCatalog=captureRoleplayTavernInitialCatalogV1({source,plan:compilation.plan,
    assertCurrent:assertSignal,signal})
  const variableProducer:TavernPromptVariableProducerV1={signal,assertCurrent,ownsSource:deps.ownsSource,
    getInitialValues:renderInput.ejs.getInitialValues,bindInitial:renderInput.ejs.bindInitial,
    async renderInitial(request:import('./roleplay-tavern-prompt-variables-types.js').TavernPromptInitialRenderRequestV1) {
      assertCurrent()
      const bindings=[...request.readonlyScopes,request.initialSoFar]
      const actual=await render.renderWithEvidence(request.entry.contentPointer,request.body,
        {entryId:request.entry.entryId,scopes:bindings,macros:deps.macrosFor(bindings),phase:'initial'})
      assertCurrent()
      const evidenceSha256=recordSha256(actual.evidence),ref=produceTavernPromptVariableRefV1,
        renderRef=ref(`${source.sessionId}:initial-render`,evidenceSha256,{
          schemaVersion:1,encoding:'native-initial-render-execution-ref-v1',requestSha256:request.requestSha256,
          executionSha256:evidenceSha256,featureRegexPolicy:initialCatalog.policySha256,
          sourceSha256:source.sourceSha256,scopeBindingsSha256:recordSha256(bindings)})
      const reads:TavernPromptVariableReadV1[]=[
        {kind:'source',identity:'actual-current-source',valueSha256:source.sourceSha256,
          provenance:ref(`${source.sessionId}:initial-source`,source.sourceSha256,{
            sourceSha256:source.sourceSha256,catalogSha256:initialCatalog.catalog.catalogSha256})},
        {kind:'scope',identity:'actual-render-scope-bindings',valueSha256:recordSha256(bindings),
          provenance:ref(`${source.sessionId}:initial-scope-bindings`,recordSha256(bindings),{
            scopeBindingsSha256:recordSha256(bindings),executionSha256:evidenceSha256,
            scopeFactsSha256:recordSha256(scopeData.evidence)})},
        {kind:'render',identity:'actual-macro-feature-regex-and-template-execution',valueSha256:evidenceSha256,
          provenance:renderRef}]
      return {schemaVersion:1,encoding:'owned-prompt-initial-render-output-v1',
        pipeline:'actual-macro-template-regex-ejs-v1',requestSha256:request.requestSha256,
        renderedText:actual.output.renderedText,renderedTextSha256:actual.output.renderedTextSha256,reads,renderRef}
    }}
  const variables=scopeData.messageSelection
    ?await prepareRoleplayTavernPromptVariablesV2(currentPromptVariableInputV2({schemaVersion:2,
      encoding:'owned-prompt-variable-input-v2',sessionId:source.sessionId,source,catalog:initialCatalog.catalog,
      scopes:scopeData.scopes,messageSelection:scopeData.messageSelection,attempt}),variableProducer)
    :await prepareRoleplayTavernPromptVariablesV1({schemaVersion:1,
      encoding:'owned-prompt-variable-input-v1',sessionId:source.sessionId,source,catalog:initialCatalog.catalog,
      scopes:scopeData.scopes,history:scopeData.history,attempt},variableProducer)
  assertCurrent()
  if(variables.kind!=='prepared')fail(variables.diagnostics[0]?.code??'INPUT_MATERIAL_VARIABLES_REFUSED')
  const bindings=[...scopeData.bindings,...[variables.packet.initial,variables.packet.cache]
    .flatMap(value=>value.kind==='bound'?[value.binding]:[])]
  render.bindVariableScopes(bindings)
  if(deps.beforeLore){await deps.beforeLore({render,bindings,settings,excludedEntries});assertCurrent()}
  const sourceEligibility=createTavernLoreSourceEligibilityV1(compilation),
    ordinaryPreparation=await render.prepareOrdinaryWorldInfo({phaseId:basis.attemptId,
      baseMacros:deps.macrosFor(bindings),sourceEligibility,excludedEntries}),
    composition=ordinaryPreparation
      ?applyTavernLoreOrdinaryPreparationV1(render.evaluationComposition,ordinaryPreparation):render.evaluationComposition
  assertCurrent()
  const vectorSelection=deps.worldbookVector?await prepareRoleplayWorldbookVectorsV1({
    ...deps.worldbookVector,catalog:render.sourceCatalog,signal,current:assertCurrent,
    eligible:excludedEntries?entry=>!excludedEntries.has(entry.entryId)&&sourceEligibility(entry):sourceEligibility,
    project:rows=>render.transformInjectionContent(rows,deps.macrosFor(bindings))}):undefined
  assertCurrent()
  const tokenCount=createRoleplayTavernTokenCountV1(assertSignal,signal),card=captured.cardData,
    text=(value:unknown)=>typeof value==='string'?value:'',
    aliases=readTavernCardMacroFields(card,source.original.decodedFormat),macros=renderInput.macros,
    globalScanData={personaDescription:macros.card?.find(value=>value.key==='persona')?.value??'',
      characterDescription:deps.currentCardFields?.description??text(aliases.description),
      characterPersonality:deps.currentCardFields?.personality??text(aliases.personality),
      characterDepthPrompt:macros.card?.find(value=>value.key==='charDepthPrompt')?.value??'',
      scenario:deps.currentCardFields?.scenario??text(aliases.scenario),creatorNotes:text(card.creator_notes)}
  const emptyCounts={schemaVersion:1 as const,encoding:'owned-frozen-token-count-ledger-v1' as const,
    identity:tokenCount.identity,implementationSha256:tokenCount.implementationSha256,method:tokenCount.method,counts:[]}
  const entries=composition.entries.map(entry=>({semantic:tavernLoreEvaluationSemanticV1(entry)}))
    .filter(row=>row.semantic.enabled)
  const needsHistory=!deps.renderInput.literalText||entries.some(({semantic})=>!semantic.constant
    ||tavernLoreUsesGroupScoringV1(semantic,entries,settings.useGroupScoring))
  // Literal execution keeps semantics fixed. A live template can activate a
  // disabled keyword entry later, so it retains the captured scan history.
  const visibleMessages=needsHistory?deps.visibleMessages:[],
    scanMessageCount=deps.scanMessageCount??(needsHistory?undefined:deps.visibleMessages.length)
  const body:Omit<TavernLoreFrozenSnapshotV1,'snapshotSha256'>={schemaVersion:1,
    encoding:'owned-st-lore-frozen-snapshot-v1',authority:'consumer-data-only',sessionId:source.sessionId,
    branchId:source.sessionId,revision:timed.revision,turnId:basis.turnId,attemptId:basis.attemptId,
    sourceSnapshotSha256:source.sourceSha256,stateSnapshotSha256:scopeData.stateSnapshotSha256,
    sourceReferenceSha256:compilation.plan.sourceReferenceSha256,packageSha256:basis.packageSha256,
    compilerPlanSha256:compilation.plan.planSha256,visibleMessages,
    ...vectorSelection?{vectorSelection}:{},
    ...scanMessageCount!==undefined?{scanHistory:{schemaVersion:1 as const,
      encoding:'owned-lore-scan-history-range-v1' as const,messageCount:scanMessageCount}}:{},
    messagesSha256:recordSha256(visibleMessages),settings,settingsSha256:recordSha256(settings),
    seed:basis.randomSeed,seedSha256:sha256(basis.randomSeed),globalScanData,globalScanDataSha256:recordSha256(globalScanData),
    timed,timedSha256:recordSha256(timed),tokenizer:emptyCounts,tokenizerSha256:recordSha256(emptyCounts),
    renderedTexts:[],renderedTextsSha256:recordSha256([]),
    ...mvuAnalysis?{mvuAnalysis}:{},
    ...initialCatalog.standaloneExclusionEntryIds.length?{standaloneExclusions:{schemaVersion:1 as const,
      encoding:'owned-lore-standalone-exclusions-v1' as const,entryIds:initialCatalog.standaloneExclusionEntryIds}}:{}}
  const snapshot=sealTavernLoreSnapshotV1(body),
    producer=deps.loreProducer?.(render,bindings)??render.loreProducer,
    evaluated=await (deps.execution?.evaluate??prepareOwnedTavernLoreWithOwnerV1)({schemaVersion:1,
      encoding:'owned-st-lore-evaluator-input-v1',compilation,snapshot,
      ...ordinaryPreparation?{ordinaryPreparation}:{}},
      {tokenCount,templates:producer,sourceEligibility,assertCurrent:render.assertCurrent},composition)
  assertCurrent()
  if(evaluated.kind!=='prepared')fail(evaluated.diagnostics[0]?.code??'INPUT_MATERIAL_LORE_REFUSED')
  const outlets=[...new Set(evaluated.plan.placements.filter(row=>row.position==='named-outlet').map(row=>row.outletName))]
    .map(name=>({name,text:evaluated.plan.placements.filter(row=>row.position==='named-outlet'&&row.outletName===name)
      .map(row=>row.text).join('\n'),versionSha256:evaluated.plan.planSha256}))
  const finalLore=await render.finalLore(evaluated.plan.placements,deps.macrosFor(bindings,outlets)),
    finalById=new Map(finalLore.map(row=>[row.entryId,row])),
    authorMacros=deps.macrosFor(bindings,outlets.map(outlet=>({...outlet,
      text:evaluated.plan.placements.filter(row=>row.position==='named-outlet'&&row.outletName===outlet.name)
        .map(row=>finalById.get(row.entryId)!.text).filter(Boolean).join('\n'),
      versionSha256:recordSha256({planSha256:evaluated.plan.planSha256,finalLore})})))
  return {render,initialCatalog,variables,bindings,evaluated,composition,finalLore,authorMacros}
}
