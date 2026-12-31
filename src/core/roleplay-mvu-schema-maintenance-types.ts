/** Sealed DATA for a newly admitted schema Story obligation. These facts can
 * explain cold/fork history; only the original input/closing owners can write. */
import {recordSha256} from './roleplay-data.js'
import {taskHash} from './tavern-task-primitives.js'
import {normalizeStatusOption} from './roleplay-status-presentation.js'
import {mvuCommandPathFromPointer,mvuPatchValueCommandType} from './roleplay-mvu-update-v2.js'
import {assertMvu196CommandsV1} from './tavern-mvu-update-protocol-v1.js'
import type {AuthorNativeMvuCommandInfo} from './author-native-mvu-hook-types.js'
import type {SchemaJournalRef} from './roleplay-mvu-schema-journal.js'
import type {SchemaExecutionAssociation} from './roleplay-mvu-schema-replay.js'
import type {InputPreparationCurrency,RoleplayNewInputWorkV1} from './roleplay-input-preparation.js'
import type {InputCompletionScope} from './roleplay-input-completion.js'
import type {MvuSchemaNumericalSnapshotV2,MvuSchemaStoryCanonical} from './roleplay-mvu-schema-story-types.js'
import type {TaskJob,TaskRoute,TaskSelection} from './tavern-task-types.js'
import type {TavernSourceMaterialPublicationV1} from './roleplay-tavern-source-inheritance-types.js'
import type {DecisionOption} from './roleplay-decision-types.js'
import type {TavernNativeFinalLoreTextV1} from './roleplay-tavern-layout.js'

export interface MvuSchemaMaintenanceAdmissionV1 {
  readonly schemaVersion:1
  readonly encoding:'native-mvu-schema-maintenance-admission-v1'
  readonly sessionId:string
  readonly preparationId:string
  readonly credentialSha256:string
  readonly receiptGeneration:number
  readonly refs:RoleplayNewInputWorkV1['refs']
  readonly source:RoleplayNewInputWorkV1['source']
  readonly extraSelection?:TaskSelection
  readonly admissionSha256:string
}
export interface MvuSchemaMaintenanceAnalysisMaterialV1 {
  readonly sourceSha256:string
  readonly evaluationInputSha256:string
  readonly evaluationPlanSha256:string
  readonly finalLore:readonly TavernNativeFinalLoreTextV1[]
  readonly playerInput?:string
}
export interface MvuSchemaMaintenanceBasisV1 {
  readonly schemaVersion:1
  readonly encoding:'native-mvu-schema-maintenance-basis-v1'
  readonly sessionId:string
  readonly admissionSha256:string
  readonly currency:InputPreparationCurrency
  readonly workSha256:string
  readonly turn:number
  readonly canonical:Omit<MvuSchemaStoryCanonical,'narrative'>
  readonly baseStateSnapshotSha256:string
  readonly material:TavernSourceMaterialPublicationV1
  readonly prepared:{readonly start:SchemaJournalRef;readonly phase:SchemaExecutionAssociation}
  readonly candidateKind:'parsed'|'no-update'
  readonly analysisMaterialSha256?:string
  readonly basisSha256:string
}
export type MvuSchemaMaintenanceVariableCandidateV1=
  | {readonly kind:'commands';readonly commands:readonly AuthorNativeMvuCommandInfo[]}
  | {readonly kind:'unchanged'}
export interface MvuSchemaMaintenanceResultV1 {
  readonly schemaVersion:1
  readonly variableCandidate?:MvuSchemaMaintenanceVariableCandidateV1
  readonly options:readonly DecisionOption[]
}
export interface MvuSchemaMaintenanceTaskV1 {
  readonly taskId:string
  readonly generation:string
  readonly resultHash:string
  readonly actualRoute:TaskRoute
  readonly execution:TaskJob['execution']
}
export interface MvuSchemaMaintenanceCandidateSourceV1 {
  readonly schemaVersion:1
  readonly encoding:'native-mvu-schema-maintenance-candidate-source-v1'
  readonly kind:'canonical'|'task-result'
  readonly admission:MvuSchemaMaintenanceAdmissionV1
  readonly basis:MvuSchemaMaintenanceBasisV1
  readonly task:MvuSchemaMaintenanceTaskV1
  readonly result:MvuSchemaMaintenanceResultV1
}
export interface MvuSchemaMaintenanceTaskBindingV1 {
  readonly schemaVersion:1
  readonly encoding:'native-mvu-schema-maintenance-task-binding-v1'
  readonly basisSha256:string
  readonly taskId:string
  readonly generation:string
  readonly selection:TaskSelection
}
export interface MvuSchemaMaintenanceDecisionV1 {
  readonly options:readonly DecisionOption[]
  readonly provenance:Readonly<Record<string,unknown>>
}
export const mvuSchemaMaintenanceAdmissionKey=(sid:string,preparationId:string)=>
  `${sid}__mvu-schema-maintenance-admission-${preparationId}`
export const mvuSchemaMaintenanceBasisKey=(sid:string,seq:number)=>`${sid}__mvu-schema-maintenance-basis-${seq}`
export const mvuSchemaMaintenanceTaskKey=(sid:string,seq:number)=>`${sid}__mvu-schema-maintenance-task-${seq}`
export const mvuSchemaMaintenanceAnalysisKey=(sid:string,seq:number)=>`${sid}__mvu-schema-maintenance-analysis-${seq}`
export const mvuSchemaMaintenanceRequiresProposal=(basis:MvuSchemaMaintenanceBasisV1)=>
  basis.analysisMaterialSha256!==undefined||basis.candidateKind==='no-update'
export function sealMvuSchemaMaintenanceData<T extends object,K extends string>(body:T,field:K):T&Record<K,string> {
  return {...body,[field]:recordSha256(body)} as T&Record<K,string>
}
const object=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value)
function exact(value:unknown,required:readonly string[],optional:readonly string[]=[]):asserts value is Record<string,unknown> {
  if(!object(value)||required.some(key=>!Object.hasOwn(value,key))
    ||Object.keys(value).some(key=>!required.includes(key)&&!optional.includes(key)))throw Error('SCHEMA_MAINTENANCE_RESULT_INVALID')
}
/** Typed slash paths use the JSON Patch adapter even when the leading
 * slash is omitted. A later command can target a field inserted earlier
 * in the same batch. The updater alone resolves that ordered state. */
function proposalPath(path:string,values:unknown):string {
  if(path.startsWith('/'))return mvuCommandPathFromPointer(path)
  if(!path.includes('/')||/[.\[\]~]/.test(path)||!object(values)||Object.hasOwn(values,path))return path
  return mvuCommandPathFromPointer('/'+path)
}
/** The Task boundary owns proposal DATA and usable options. The one fixed
 * updater owns argument evaluation, operation semantics and schema acceptance. */
export function normalizeMvuSchemaMaintenanceResultV1(raw:unknown,candidateKind:'parsed'|'no-update',
  rawArguments=false,values?:MvuSchemaNumericalSnapshotV2['values']):MvuSchemaMaintenanceResultV1 {
  if(!object(raw)||raw.schemaVersion!==1)throw Error('SCHEMA_MAINTENANCE_RESULT_INVALID')
  // Decisions are optional UI. The variable proposal still goes through the
  // fixed updater and cannot be accepted on the strength of any option.
  const options=(Array.isArray(raw.options)?raw.options:[]).map(normalizeStatusOption)
    .filter(value=>value.label).slice(0,3)
    .map(value=>({label:value.label.slice(0,60),heart:value.heart===true,
      ...value.description?{description:value.description.slice(0,120)}:{}}))
  if(candidateKind==='parsed')return {schemaVersion:1,options}
  const proposal=raw.variableCandidate
  if(!object(proposal))throw Error('SCHEMA_MAINTENANCE_CANDIDATE_MISSING')
  if(proposal.kind==='unchanged') {
    return {schemaVersion:1,variableCandidate:{kind:'unchanged'},options}
  }
  if(proposal.kind!=='commands')throw Error('SCHEMA_MAINTENANCE_CANDIDATE_INVALID')
  // A Task supplies typed JSON, as in an upstream JSON Patch. Generate both
  // command fields from one source so a literal cannot become a math range.
  const commands=Array.isArray(proposal.commands)?proposal.commands.map(command=>{
    if(!object(command)||!Array.isArray(command.args))return command
    const {reason=''}=command,first=command.args[0]
    const path=!rawArguments&&typeof first==='string'?proposalPath(first,values):first
    // Only a pointer plus one literal has the same meaning in both forms.
    // Raw commands and expressions stay in the original command vocabulary.
    const patch=path!==first&&command.args.length===2&&command.expression!==true
      ?mvuPatchValueCommandType(command.type):undefined
    const type=patch??command.type
    const args=command.args.map((value,index,all)=>{
      if(rawArguments&&typeof value==='string')return value
      if(index===0)return JSON.stringify(path)
      if(index===all.length-1&&command.expression===true&&typeof value==='string')return value
      return JSON.stringify(value)
    })
    const full_match=rawArguments?command.full_match:`_.${type}(${args.join(',')});`
    // The fixed updater receives an unquoted path. Its JSON Patch marker
    // prevents a second pathFix pass from splitting literal dots in keys.
    if(args.length)args[0]=path
    return {type,full_match,args,reason:path!==first?'json_patch':reason}
  }):proposal.commands
  assertMvu196CommandsV1(commands)
  if(!commands.length)throw Error('SCHEMA_MAINTENANCE_COMMANDS_EMPTY')
  return {schemaVersion:1,variableCandidate:{kind:'commands',commands},options}
}
/** This sealed result never asks a hot Tavern job to become current and never
 * grants a child its ancestor's task or execution permission. */
export function validateMvuSchemaMaintenanceCandidateSourceV1(source:MvuSchemaMaintenanceCandidateSourceV1,
  input:{scope:InputCompletionScope;canonical:MvuSchemaStoryCanonical;base:MvuSchemaNumericalSnapshotV2}):void {
  exact(source,['schemaVersion','encoding','kind','admission','basis','task','result'])
  const {admission,basis,task,result}=source,{scope,canonical,base}=input
  exact(admission,['schemaVersion','encoding','sessionId','preparationId','credentialSha256',
    'receiptGeneration','refs','source','admissionSha256'],['extraSelection'])
  exact(basis,['schemaVersion','encoding','sessionId','admissionSha256','currency','workSha256','turn',
    'canonical','baseStateSnapshotSha256','material','prepared','candidateKind','basisSha256'],['analysisMaterialSha256'])
  exact(task,['taskId','generation','resultHash','actualRoute','execution'])
  exact(result,['schemaVersion','options'],['variableCandidate'])
  const {admissionSha256,...admissionBody}=admission,{basisSha256,...basisBody}=basis,
    {narrative:_narrative,...canonicalRef}=canonical
  if(source.schemaVersion!==1||source.encoding!=='native-mvu-schema-maintenance-candidate-source-v1'
    ||admission.schemaVersion!==1||admission.encoding!=='native-mvu-schema-maintenance-admission-v1'
    ||basis.schemaVersion!==1||basis.encoding!=='native-mvu-schema-maintenance-basis-v1'
    ||admissionSha256!==recordSha256(admissionBody)||basisSha256!==recordSha256(basisBody)
    ||basis.admissionSha256!==admissionSha256||admission.sessionId!==base.sessionId||basis.sessionId!==base.sessionId
    ||admission.preparationId!==scope.currency.preparationId||admission.credentialSha256!==scope.currency.credentialSha256
    ||admission.receiptGeneration!==scope.currency.receiptGeneration
    ||recordSha256(admission.refs)!==recordSha256(scope.receipt.checkpoint.refs)
    ||recordSha256(admission.source)!==recordSha256(scope.currency.source)
    ||recordSha256(basis.currency)!==recordSha256(scope.currency)
    ||basis.workSha256!==scope.receipt.checkpoint.workSha256||basis.turn!==scope.receipt.checkpoint.actualTurn
    ||recordSha256(basis.canonical)!==recordSha256(canonicalRef)
    ||basis.baseStateSnapshotSha256!==base.stateSnapshotSha256
    ||typeof task.taskId!=='string'||!task.taskId||typeof task.generation!=='string'||!task.generation
    ||task.resultHash!==taskHash(result)||!['inline','spawn'].includes(task.execution)
    ||result.schemaVersion!==1||!Array.isArray(result.options)
    ||basis.analysisMaterialSha256!==undefined&&(!admission.extraSelection||admission.extraSelection.execution!=='spawn'
      ||task.execution!=='spawn'||recordSha256(admission.extraSelection.actualRoute)!==recordSha256(task.actualRoute))
    ||source.kind==='canonical'&&(mvuSchemaMaintenanceRequiresProposal(basis)
      ||result.variableCandidate!==undefined)
    ||source.kind==='task-result'&&(!mvuSchemaMaintenanceRequiresProposal(basis)
      ||!result.variableCandidate)
    ||!['canonical','task-result'].includes(source.kind))throw Error('SCHEMA_MAINTENANCE_SOURCE_UNPROVEN')
  if(source.kind==='task-result') {
    const proposal=result.variableCandidate!
    if(proposal.kind==='commands')assertMvu196CommandsV1(proposal.commands)
    else if(proposal.kind!=='unchanged')throw Error('SCHEMA_MAINTENANCE_SOURCE_UNPROVEN')
  }
}
