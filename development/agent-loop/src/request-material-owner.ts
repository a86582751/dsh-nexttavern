/** Typed extension of the one existing Native v2 input owner. Serializable
 * material is data; the active registration and actual v2 work remain the
 * only dispatch permission. */
import {types as utilTypes} from 'node:util'
import {deepFreeze} from '@deepseek-ai/dsh-util-values'
import type {Message, PreparedLlmCall,AssistantMessage} from 'dsh-nexttavern-native-llm'
import type {PromptAssembly} from '@deepseek-ai/dsh-system-prompt'
export type NativeMaterialAssembly=Omit<PromptAssembly,'systemUpdates'>
import type {SessionRequestPreview} from 'dsh-nexttavern-native-session'
import type {NativeOpeningIdentityV1,NativeOpeningEventRefV1,NativeGeneratedOpeningReceiptV1,SessionEvent}
  from 'dsh-nexttavern-native-session'
import type {NativeInputAdmissionCheckV2} from './input-admission.js'
import type {NativeMaterialDataRefV1, NativeMaterialInsertionV1,NativeMaterialMessageTextProjectionV2} from './request-material.js'
export type {NativeMaterialMessageTextEditV2,NativeMaterialMessageTextProjectionV2} from './request-material.js'
import {nativeInputSha256} from './input-admission.js'
import type {NativeMessageProjectionV1} from 'dsh-nexttavern-native-session'
import type {NativeMaterialFinalTextProjectionV1,NativeMaterialTextOutputV1,NativeMaterialMessageRefV1}
  from 'dsh-nexttavern-native-session'
export type {NativeMaterialFinalTextProjectionV1,NativeMaterialTextOutputV1} from 'dsh-nexttavern-native-session'
import type {NativeStoryMaterialHooks,NativeStoryMaterialHooksV1,NativeStoryMaterialHooksV2,NativeStoryRequestPolicyV1} from './story-request.ts'
import type {NativeRequestMeasurementV1} from './request-budget.js'

export interface NativeMaterialSelectedMessageV1 {
  readonly origin:'surface'|'pending-decision'
  readonly eventSeq:number|null
  readonly id:string
  readonly role:Message['role']
  readonly messageSha256:string
  readonly message:Message
}
export interface NativeMaterialSelectedBaseV1 {
  readonly contentGeneration:number
  readonly boundarySeq:number
  readonly surfaceNodes:readonly number[]
  readonly messages:readonly NativeMaterialSelectedMessageV1[]
  readonly sha256:string
}
/** Initial selection DATA before planned system/header/user appends. Existing
 * surface bodies are reconstructed at this exact cut; pending input has no
 * durable event yet and must remain complete even if preparation is cancelled. */
export interface NativeMaterialSelectedCaptureV2 {
  readonly schemaVersion:2
  readonly encoding:'native-selected-capture-v2'
  readonly sessionId:string
  readonly boundarySeq:number
  readonly selectedSha256:string
  readonly pendingMessages:readonly Message[]
}
/** Serializable observations only. These values never issue a Native lease,
 * Source scope, dispatch token or permission to manufacture selected objects. */
export interface NativeMaterialSelectionEventV1 {
  readonly kind:'native-append'|'image-offload-recovery'
  readonly seq:number
  readonly type:string
  readonly sha256:string
  readonly beforeBoundarySha256:string
  readonly afterBoundarySha256:string
  readonly admitted?:{readonly pendingIndex:number;readonly id:string;readonly role:'user';readonly messageSha256:string}
  readonly failureSha256?:string
  readonly offloadImages?:number
  readonly targets?:readonly {readonly seq:number;readonly imageIndexes:readonly number[]}[]
}
export interface NativeMaterialSelectionEvidenceV1 {
  readonly schemaVersion:1
  readonly encoding:'native-request-material-selection-lineage-v1'
  readonly sessionId:string
  readonly turn:number
  readonly step:number
  readonly initialSha256:string
  readonly currentSha256:string
  readonly boundarySeq:number
  readonly contentGeneration:number
  readonly pendingMessages:number
  readonly revision:number
  readonly checkpointSha256?:string
  readonly events:readonly NativeMaterialSelectionEventV1[]
}
export interface NativeRequestMaterialInputV1 {
  readonly schemaVersion:1
  readonly admission:NativeInputAdmissionCheckV2
  readonly turn:number
  readonly step:number
  readonly firstAttempt:boolean
  readonly signal:AbortSignal
  readonly preparedRoute:{readonly configSha256:string;
    readonly requestMaterialText?:PreparedLlmCall['requestMaterialText'];
    readonly systemPromptUpdate?:PreparedLlmCall['systemPromptUpdate'];readonly toolUpdate?:PreparedLlmCall['toolUpdate']}
  readonly finalAssembly:Readonly<NativeMaterialAssembly>
  readonly assemblySha256:string
  readonly selected:NativeMaterialSelectedBaseV1
  readonly selectedCaptureV2?:NativeMaterialSelectedCaptureV2
}
/** One actual final step decision, before Native appends step/start. The
 * owning Core has already begun its opaque step and finished Phase A. Route
 * capability is checked later by the synchronous transform after prepareCall. */
export interface NativeMaterialCandidateBasisV1 {
  readonly selected:NativeMaterialSelectedBaseV1
  readonly selectedCaptureV2?:NativeMaterialSelectedCaptureV2
  readonly finalAssembly:Readonly<NativeMaterialAssembly>
  readonly assemblySha256:string
  readonly preparedRoute:NativeRequestMaterialInputV1['preparedRoute']
}
export interface NativeOpeningMaterialCandidateBasisV1 extends NativeMaterialCandidateBasisV1 {
  /** The first request attempt this actual opening work will append for this
   * step. Candidate DATA does not reserve or publish that attempt. */
  readonly attempt:number
}
export interface NativeMaterialCandidatePreviewV1 {
  readonly measurement?:NativeRequestMeasurementV1
  /** Prices from the final adapter projection. A grouped price is allocated
   * by original text length for checkpoint selection, not measured per story.
   * The next full projection remains the authoritative capacity decision. */
  readonly messageCosts:readonly {readonly id:string;readonly eventSeq:number|null;readonly tokens:number;
    readonly allocation?:'group-text-length-estimate';readonly groupId?:string}[]
}
export interface NativeMaterialTextSurfaceV1 {
  /** Final transport order, including messages with no editable text. Tool
   * payloads remain opaque; their headers never point into text slots. */
  readonly messages:readonly {
    readonly messageOrdinal:number
    readonly role:Message['role']
    readonly textSlots:readonly number[]
  }[]
  readonly slots:readonly {
    readonly messageOrdinal:number
    readonly blockOrdinal:number|null
    readonly text:string
    readonly role:Message['role']
    readonly provenance:
      |{readonly kind:'base';readonly message:NativeMaterialMessageRefV1}
      |{readonly kind:'insertion';readonly contributionRef:string;readonly sourceSha256:string}
      |{readonly kind:'group';readonly targets:readonly NativeMaterialMessageRefV1[]}
  }[]
}
type DraftStructure<T>=Omit<T,'kind'|'snapshot'|'plan'|'captureSha256'|'finalTextProjection'>
export type NativeMaterialTextDraftStructureV1=DraftStructure<NativeRequestMaterialTransformV1>
  |DraftStructure<NativeRequestMaterialTransformV2>
export interface NativeMaterialTextDraftV1 {
  readonly kind:'text-draft'
  readonly structure:NativeMaterialTextDraftStructureV1
  finalize(surface:NativeMaterialTextSurfaceV1):Promise<{
    readonly snapshot:NativeMaterialDataRefV1;readonly plan:NativeMaterialDataRefV1;
    readonly captureSha256:string;readonly finalTextProjection?:NativeMaterialFinalTextProjectionV1
  }>
}
export type NativeRequestMaterialPrepareInputV1=Omit<NativeRequestMaterialInputV1,'preparedRoute'|'firstAttempt'>&{
  /** Live binding for conditional prompt material. No connection configuration
   * or prepared handle crosses the material-owner boundary. */
  readonly boundModel?:{readonly provider:string;readonly model:string;readonly systemAtDepth?:boolean;
    readonly namedToolChoice?:true}
  /** Hot, call-local planning only. Native captures the selected basis before
   * invoking the builder; this function grants no dispatch permission. */
  readonly candidate?:{
    preview(messages:readonly import('dsh-nexttavern-native-session').UserMessage[],
      build:(basis:NativeMaterialCandidateBasisV1)=>Promise<NativeRequestMaterialTransform|NativeMaterialTextDraftV1|{readonly kind:'unchanged'}>)
      :Promise<NativeMaterialCandidatePreviewV1>
  }
}
export type NativeRequestMaterialPrepareDecisionV1={readonly kind:'prepared'}|{readonly kind:'unchanged'}
  |{readonly kind:'blocked';readonly code:string}
export interface NativeOwnedSectionPreconditionV1 {readonly name:string;readonly sha256:string}
export interface NativeOwnedSectionReplacementV1 {
  readonly name:string
  readonly expectedSectionSha256:string
  readonly replacementText:string
  readonly interpolate:false
}
/** An owner names a message it actually received in selected. Only Native's
 * real preview resolves this intent; it contains no guessed seq or index. */
export interface NativeOwnedMaterialAnchorV1 {
  readonly schemaVersion:1
  readonly encoding:'native-selected-message-anchor-v1'
  readonly side:'before'|'after'
  readonly target:{readonly id:string;readonly role:'user'|'assistant';readonly messageSha256:string}
}
export type NativeOwnedMaterialAnchoredInsertionV1=Omit<NativeMaterialInsertionV1,'requestedDepth'>
  &{readonly anchor:NativeOwnedMaterialAnchorV1}
export interface NativeRequestMaterialTransformV1 {
  readonly kind:'transform'
  readonly schemaVersion:1
  readonly encoding:'native-request-material-owner-transform-v1'
  readonly snapshot:NativeMaterialDataRefV1
  readonly plan:NativeMaterialDataRefV1
  readonly captureSha256:string
  readonly expectedAssemblySha256:string
  readonly expectedSelectedBaseSha256:string
  readonly requiredSections:readonly NativeOwnedSectionPreconditionV1[]
  readonly sections:readonly NativeOwnedSectionReplacementV1[]
  readonly insertions:readonly NativeMaterialInsertionV1[]
  /** Versioned consumer intent. Durable Native v1 stores resolved depths;
   * its bound Core plan retains these original explanatory anchor records. */
  readonly anchoredInsertions?:readonly NativeOwnedMaterialAnchoredInsertionV1[]
  readonly messageProjection?:NativeMessageProjectionV1
  /** One named choice on the first dispatch of a newly claimed continuation.
   * This is independent of Story response transforms and does not grant tools. */
  readonly requestTool?:string
  readonly story?:NativeStoryRequestPolicyV1
  readonly finalTextProjection?:NativeMaterialFinalTextProjectionV1
}
export type NativeRequestMaterialDecisionV1={readonly kind:'unchanged'}
  | {readonly kind:'blocked';readonly code:string}|NativeRequestMaterialTransformV1
export interface NativeRequestMaterialOwnerV1 {
  readonly schemaVersion:1
  readonly story?:NativeStoryMaterialHooks
  /** Names owned by this actual registration. Final assembly must have one
   * exact surviving section per required precondition; ambiguous names refuse. */
  readonly sectionNames:readonly string[]
  /** Program data preparation under this same captured owner. It may await
   * bounded deterministic workers, but may not mutate the Native request cut. */
  prepare?(input:NativeRequestMaterialPrepareInputV1):Promise<NativeRequestMaterialPrepareDecisionV1>
  transform(input:NativeRequestMaterialInputV1):NativeRequestMaterialDecisionV1
  check(input:{readonly admission:NativeInputAdmissionCheckV2;
    readonly phase:'planned-precommit'|'committed-predispatch';readonly decision:NativeRequestMaterialTransformV1;
    /** Present only after this actual owner's prepare returned prepared. Each
     * phase receives a fresh exact current cut, including remaining pending input. */
    readonly selected?:NativeMaterialSelectedBaseV1;
    readonly materialRef?:{readonly seq:number;readonly sha256:string}}):
    {readonly kind:'allow'}|{readonly kind:'blocked';readonly code:string}
}
export type NativeRequestMaterialTransformV2=Omit<NativeRequestMaterialTransformV1,'schemaVersion'|'encoding'> & {
  readonly schemaVersion:2
  readonly encoding:'native-request-material-owner-transform-v2'
  readonly messageTextProjections:readonly NativeMaterialMessageTextProjectionV2[]
}
export type NativeRequestMaterialDecision=NativeRequestMaterialDecisionV1|NativeRequestMaterialTransformV2
export type NativeRequestMaterialTransform=NativeRequestMaterialTransformV1|NativeRequestMaterialTransformV2
export interface NativeRequestMaterialOwnerV2 extends Omit<NativeRequestMaterialOwnerV1,'transform'|'check'> {
  transform(input:NativeRequestMaterialInputV1):NativeRequestMaterialDecision
  check(input:Omit<Parameters<NativeRequestMaterialOwnerV1['check']>[0],'decision'> & {
    readonly decision:NativeRequestMaterialTransform
  }):ReturnType<NativeRequestMaterialOwnerV1['check']>
}
/** Separate no-player authority. The original player input type above and its
 * serialization are unchanged; opening data never supplies admission/claim. */
export interface NativeOpeningOwnerIdentityV1 {
  readonly kind:'programmatic-opening'
  readonly identity:NativeOpeningIdentityV1
  readonly invocationRef:NativeOpeningEventRefV1
}
export type NativeOpeningMaterialInputV1=Omit<NativeRequestMaterialInputV1,'admission'> & {
  readonly owner:NativeOpeningOwnerIdentityV1
  readonly attempt:number
  readonly noPlayer:{readonly kind:'no-player';readonly selectedUserMessageIds:readonly []}
}
export type NativeOpeningMaterialPrepareInputV1=Omit<NativeOpeningMaterialInputV1,
  'preparedRoute'|'firstAttempt'|'attempt'>&{
    readonly boundModel?:NativeRequestMaterialPrepareInputV1['boundModel']
    /** This no-player preview cannot replace pending input or borrow a player
     * admission. Native supplies only the actual opening selection. */
    readonly candidate?:{
      preview(build:(basis:NativeOpeningMaterialCandidateBasisV1)=>Promise<
        NativeRequestMaterialTransform|NativeMaterialTextDraftV1>):Promise<NativeMaterialCandidatePreviewV1>
    }
  }
/** Identity gates bracket actual Native reservation persistence. The reserved
 * phase carries only the live work's exact invocation ref, before Phase-A. */
export type NativeOpeningMaterialCheckV1={readonly identity:NativeOpeningIdentityV1;
  readonly phase:'invocation-reservation'|'cold-closing-recovery'|'closing-precommit';readonly signal:AbortSignal}
  |{readonly identity:NativeOpeningIdentityV1;readonly phase:'invocation-reserved';
    readonly invocationRef:NativeOpeningEventRefV1;readonly signal:AbortSignal}
  |{readonly owner:NativeOpeningOwnerIdentityV1;readonly phase:'prepared-precheckpoint';
    readonly selected:NativeMaterialSelectedBaseV1;readonly assemblySha256:string}
  |{readonly owner:NativeOpeningOwnerIdentityV1;readonly phase:'planned-precommit'|'committed-predispatch';
    readonly decision:NativeRequestMaterialTransform;readonly selected:NativeMaterialSelectedBaseV1;
    readonly materialRef?:NativeOpeningEventRefV1}
export interface NativeOpeningClosingInputV1 {
  readonly schemaVersion:1
  readonly owner:NativeOpeningOwnerIdentityV1
  readonly generatedReceiptRef:NativeOpeningEventRefV1
  readonly receipt:NativeGeneratedOpeningReceiptV1
  readonly originalModelMessages:readonly {readonly eventRef:NativeOpeningEventRefV1;readonly message:AssistantMessage}[]
  readonly toolEvents:readonly SessionEvent<'tool/call'|'tool/result'>[]
  readonly signal:AbortSignal
}
export type NativeOpeningClosingAcknowledgementV1={readonly kind:'settled';readonly receiptSha256:string;
  readonly ownerReceiptSha256:string}|{readonly kind:'blocked'|'unknown';readonly receiptSha256:string;readonly code:string}
export interface NativeOpeningMaterialOwnerV1 {
  readonly schemaVersion:1
  readonly story?:NativeStoryMaterialHooks
  readonly sectionNames:readonly string[]
  prepare(input:NativeOpeningMaterialPrepareInputV1):Promise<NativeRequestMaterialPrepareDecisionV1>
  transform(input:NativeOpeningMaterialInputV1):NativeRequestMaterialDecision
  check(input:NativeOpeningMaterialCheckV1):{readonly kind:'allow'}|{readonly kind:'blocked';readonly code:string}
  closing(input:NativeOpeningClosingInputV1):Promise<NativeOpeningClosingAcknowledgementV1>
}
/** One actual owner is captured and bound. JSON packets cannot create this
 * registration; the Agent/factory verify their live constructor identity. */
export function nativeOpeningMaterialOwnerRegistrationV1(value:unknown):NativeOpeningMaterialOwnerV1 {
  const ownsStory=value!==null&&typeof value==='object'&&!utilTypes.isProxy(value)&&Object.hasOwn(value,'story')
  const row=object(value,['schemaVersion','sectionNames','prepare','transform','check','closing',...ownsStory?['story']:[]])
  if(row['schemaVersion']!==1||['prepare','transform','check','closing'].some(key=>typeof row[key]!=='function'))return fail()
  const sectionNames=array(row['sectionNames'],NATIVE_REQUEST_OWNER_BOUNDS.sections).map(identity)
  if(!sectionNames.length||new Set(sectionNames).size!==sectionNames.length)return fail()
  return Object.freeze({schemaVersion:1,sectionNames:Object.freeze(sectionNames),
    ...ownsStory?{story:storyHooks(row['story'])}:{},
    prepare:(row['prepare'] as NativeOpeningMaterialOwnerV1['prepare']).bind(value),
    transform:(row['transform'] as NativeOpeningMaterialOwnerV1['transform']).bind(value),
    check:(row['check'] as NativeOpeningMaterialOwnerV1['check']).bind(value),
    closing:(row['closing'] as NativeOpeningMaterialOwnerV1['closing']).bind(value)})
}
export function nativeOpeningClosingAcknowledgementV1(value:unknown,receiptSha256:string):NativeOpeningClosingAcknowledgementV1 {
  if(value===null||typeof value!=='object'||utilTypes.isProxy(value))return fail()
  const kind=Object.getOwnPropertyDescriptor(value,'kind')
  if(!kind||!Object.hasOwn(kind,'value'))return fail()
  if(kind.value==='settled') {
    const row=object(value,['kind','receiptSha256','ownerReceiptSha256'])
    if(row['receiptSha256']!==receiptSha256)return fail()
    return Object.freeze({kind:'settled',receiptSha256,ownerReceiptSha256:sha(row['ownerReceiptSha256'])})
  }
  if(kind.value!=='blocked'&&kind.value!=='unknown')return fail()
  const row=object(value,['kind','receiptSha256','code'])
  if(row['receiptSha256']!==receiptSha256||typeof row['code']!=='string'||!/^[A-Z][A-Z0-9_]{0,95}$/.test(row['code']))return fail()
  return Object.freeze({kind:kind.value,receiptSha256,code:row['code']})
}
export const NATIVE_REQUEST_OWNER_BOUNDS=Object.freeze({sections:32,sectionChars:1_048_576,
  sectionBytes:4_194_304,insertions:128,textChars:65_536,renderedBytes:1_048_576})
function fail():never {throw Error('REQUEST_MATERIAL_OWNER_DATA_INVALID')}
const object=(value:unknown,fields:readonly string[]):Record<string,unknown>=>{
  if(value===null||typeof value!=='object'||Array.isArray(value)||utilTypes.isProxy(value))return fail()
  const prototype=Object.getPrototypeOf(value),keys=Reflect.ownKeys(value)
  if(prototype!==Object.prototype&&prototype!==null||keys.length!==fields.length
    ||keys.some(key=>typeof key!=='string'||!fields.includes(key)))return fail()
  const row:Record<string,unknown>={}
  for(const field of fields){const descriptor=Object.getOwnPropertyDescriptor(value,field)
    if(!descriptor||!Object.hasOwn(descriptor,'value')||!descriptor.enumerable)return fail()
    row[field]=descriptor.value}
  return row
}
const array=(value:unknown,max:number):unknown[]=>{
  if(!Array.isArray(value)||utilTypes.isProxy(value)||value.length>max
    ||Reflect.ownKeys(value).length!==value.length+1)return fail()
  const result:unknown[]=[]
  for(let index=0;index<value.length;index++){
    const descriptor=Object.getOwnPropertyDescriptor(value,String(index))
    if(!descriptor||!Object.hasOwn(descriptor,'value')||!descriptor.enumerable)return fail()
    result.push(descriptor.value)
  }
  return result
}
const identity=(value:unknown):string=>{
  if(typeof value!=='string'||!value.length||value.length>256||value!==value.trim()
    ||/[\u0000-\u001f\u007f-\u009f]/.test(value))return fail()
  return value
}
const sha=(value:unknown):string=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value)?value:fail()
const count=(value:unknown,max=4096):number=>typeof value==='number'&&Number.isSafeInteger(value)
  &&value>=0&&value<=max&&!Object.is(value,-0)?value:fail()
const ref=(value:unknown):NativeMaterialDataRefV1=>{const row=object(value,['key','sha256'])
  return {key:identity(row['key']),sha256:sha(row['sha256'])}}
const text=(value:unknown,max:number):string=>typeof value==='string'&&value.length<=max?value:fail()

/** Capture callbacks once at registration. A later property mutation cannot
 * substitute another material owner under an already captured v2 work. */
export function nativeRequestMaterialOwnerRegistrationV1(value:NativeRequestMaterialOwnerV1):NativeRequestMaterialOwnerV1
export function nativeRequestMaterialOwnerRegistrationV1(value:unknown):NativeRequestMaterialOwnerV2
export function nativeRequestMaterialOwnerRegistrationV1(value:unknown):NativeRequestMaterialOwnerV2 {
  const ownsPrepare=value!==null&&typeof value==='object'&&!utilTypes.isProxy(value)&&Object.hasOwn(value,'prepare')
  const ownsStory=value!==null&&typeof value==='object'&&!utilTypes.isProxy(value)&&Object.hasOwn(value,'story')
  const row=object(value,['schemaVersion','sectionNames','transform','check',...ownsPrepare?['prepare']:[],...ownsStory?['story']:[]])
  if(row['schemaVersion']!==1||typeof row['transform']!=='function'||typeof row['check']!=='function')return fail()
  if(ownsPrepare&&typeof row['prepare']!=='function')return fail()
  const sectionNames=array(row['sectionNames'],NATIVE_REQUEST_OWNER_BOUNDS.sections).map(identity)
  if(!sectionNames.length||new Set(sectionNames).size!==sectionNames.length)return fail()
  return Object.freeze({schemaVersion:1,sectionNames:Object.freeze(sectionNames),
    ...ownsStory?{story:storyHooks(row['story'])}:{},
    ...ownsPrepare?{prepare:(row['prepare'] as NonNullable<NativeRequestMaterialOwnerV1['prepare']>).bind(value)}:{},
    transform:row['transform'].bind(value) as NativeRequestMaterialOwnerV2['transform'],
    check:row['check'].bind(value) as NativeRequestMaterialOwnerV2['check']})
}

export function nativeRequestMaterialPrepareDecisionV1(value:unknown):NativeRequestMaterialPrepareDecisionV1 {
  if(value===null||typeof value!=='object'||utilTypes.isProxy(value))return fail()
  const descriptor=Object.getOwnPropertyDescriptor(value,'kind')
  if(!descriptor||!Object.hasOwn(descriptor,'value'))return fail()
  if(descriptor.value==='prepared'||descriptor.value==='unchanged') {
    object(value,['kind']);return Object.freeze({kind:descriptor.value})
  }
  if(descriptor.value!=='blocked')return fail()
  const row=object(value,['kind','code']),code=row['code']
  if(typeof code!=='string'||!/^[A-Z][A-Z0-9_]{0,95}$/.test(code))return fail()
  return Object.freeze({kind:'blocked',code})
}

export function nativeRequestMaterialOwnerCheckV1(value:unknown):ReturnType<NativeRequestMaterialOwnerV1['check']> {
  if(value===null||typeof value!=='object'||utilTypes.isProxy(value))return fail()
  const descriptor=Object.getOwnPropertyDescriptor(value,'kind')
  if(!descriptor||!Object.hasOwn(descriptor,'value'))return fail()
  if(descriptor.value==='allow'){object(value,['kind']);return Object.freeze({kind:'allow'})}
  if(descriptor.value!=='blocked')return fail()
  const row=object(value,['kind','code']),code=row['code']
  if(typeof code!=='string'||!/^[A-Z][A-Z0-9_]{0,95}$/.test(code))return fail()
  return Object.freeze({kind:'blocked',code})
}

/** Only detached exact data crosses from the callback to Native's planner.
 * The original return object is never used as a capability or live row cache. */
export function nativeRequestMaterialDecisionV1(value:NativeRequestMaterialDecisionV1):NativeRequestMaterialDecisionV1
export function nativeRequestMaterialDecisionV1(value:unknown):NativeRequestMaterialDecision
export function nativeRequestMaterialDecisionV1(value:unknown):NativeRequestMaterialDecision {
  if(value===null||typeof value!=='object'||utilTypes.isProxy(value))return fail()
  const kindDescriptor=Object.getOwnPropertyDescriptor(value,'kind')
  if(!kindDescriptor||!Object.hasOwn(kindDescriptor,'value'))return fail()
  const kind=kindDescriptor.value
  if(kind==='unchanged'){object(value,['kind']);return Object.freeze({kind})}
  if(kind==='blocked'){const row=object(value,['kind','code']),code=row['code']
    if(typeof code!=='string'||!/^[A-Z][A-Z0-9_]{0,95}$/.test(code))return fail()
    return Object.freeze({kind,code})}
  if(kind!=='transform')return fail()
  return nativeMaterialTransformData(value,false) as NativeRequestMaterialTransform
}
export function nativeMaterialTextDraftV1(value:unknown):NativeMaterialTextDraftV1 {
  const row=object(value,['kind','structure','finalize'])
  if(row['kind']!=='text-draft'||typeof row['finalize']!=='function')return fail()
  const structure=nativeMaterialTransformData(row['structure'],true) as NativeMaterialTextDraftStructureV1
  return Object.freeze({kind:'text-draft',structure,
    finalize:(row['finalize'] as NativeMaterialTextDraftV1['finalize']).bind(value)})
}
function nativeMaterialTransformData(value:unknown,draft:boolean) {
  if(value===null||typeof value!=='object'||utilTypes.isProxy(value))return fail()
  const hasAnchors=Object.hasOwn(value,'anchoredInsertions')
  const version=Object.getOwnPropertyDescriptor(value,'schemaVersion')?.value
  const hasProjection=Object.hasOwn(value,'messageProjection'),hasStory=Object.hasOwn(value,'story'),
    hasRequestTool=Object.hasOwn(value,'requestTool'),
    hasFinalText=Object.hasOwn(value,'finalTextProjection')
  const row=object(value,[...draft?[]:['kind','snapshot','plan','captureSha256'],'schemaVersion','encoding',
    'expectedAssemblySha256','expectedSelectedBaseSha256','requiredSections','sections','insertions',
    ...hasAnchors?['anchoredInsertions']:[],...version===2?['messageTextProjections']:[],
    ...hasProjection?['messageProjection']:[],...hasRequestTool?['requestTool']:[],
    ...hasStory?['story']:[],...hasFinalText?['finalTextProjection']:[]])
  if(!(version===1&&row['encoding']==='native-request-material-owner-transform-v1'
    ||version===2&&row['encoding']==='native-request-material-owner-transform-v2'))return fail()
  const requiredSections=array(row['requiredSections'],NATIVE_REQUEST_OWNER_BOUNDS.sections).map(item=>{
    const section=object(item,['name','sha256']);return {name:identity(section['name']),sha256:sha(section['sha256'])}})
  let sectionBytes=0
  const sections=array(row['sections'],NATIVE_REQUEST_OWNER_BOUNDS.sections).map(item=>{
    const section=object(item,['name','expectedSectionSha256','replacementText','interpolate'])
    if(section['interpolate']!==false)return fail()
    const replacementText=text(section['replacementText'],NATIVE_REQUEST_OWNER_BOUNDS.sectionChars)
    sectionBytes+=Buffer.byteLength(replacementText,'utf8')
    if(sectionBytes>NATIVE_REQUEST_OWNER_BOUNDS.sectionBytes)return fail()
    return {name:identity(section['name']),expectedSectionSha256:sha(section['expectedSectionSha256']),
      replacementText,interpolate:false as const}})
  let renderedBytes=0
  // A preset can place an entire world-info slot after a non-system message.
  // Keep its role, order and text intact under the existing shared byte budget.
  function insertionText(value:unknown):string {
    if(typeof value!=='string'||!value.trim()||!value.isWellFormed())return fail()
    renderedBytes+=Buffer.byteLength(value,'utf8')
    if(renderedBytes>NATIVE_REQUEST_OWNER_BOUNDS.renderedBytes)return fail()
    return value
  }
  const insertions=array(row['insertions'],NATIVE_REQUEST_OWNER_BOUNDS.insertions).map((item):NativeMaterialInsertionV1=>{
    const insertion=object(item,['contributionRef','sourceSha256','renderedText','renderedSha256',
      'requestedRole','requestedDepth','stableOrder']),role=insertion['requestedRole']
    if(role!=='system'&&role!=='user'&&role!=='assistant')return fail()
    const renderedText=insertionText(insertion['renderedText'])
    return {contributionRef:identity(insertion['contributionRef']),sourceSha256:sha(insertion['sourceSha256']),
      renderedText,renderedSha256:sha(insertion['renderedSha256']),requestedRole:role,
      requestedDepth:count(insertion['requestedDepth']),stableOrder:count(insertion['stableOrder'],Number.MAX_SAFE_INTEGER)}})
  const anchoredInsertions=hasAnchors?array(row['anchoredInsertions'],NATIVE_REQUEST_OWNER_BOUNDS.insertions)
    .map((item):NativeOwnedMaterialAnchoredInsertionV1=>{
      const insertion=object(item,['contributionRef','sourceSha256','renderedText','renderedSha256',
        'requestedRole','stableOrder','anchor']),role=insertion['requestedRole']
      if(role!=='system'&&role!=='user'&&role!=='assistant')return fail()
      const renderedText=insertionText(insertion['renderedText'])
      const anchor=object(insertion['anchor'],['schemaVersion','encoding','side','target'])
      if(anchor['schemaVersion']!==1||anchor['encoding']!=='native-selected-message-anchor-v1'
        ||anchor['side']!=='before'&&anchor['side']!=='after')return fail()
      const target=object(anchor['target'],['id','role','messageSha256'])
      if(target['role']!=='user'&&target['role']!=='assistant')return fail()
      return {contributionRef:identity(insertion['contributionRef']),sourceSha256:sha(insertion['sourceSha256']),
        renderedText,renderedSha256:sha(insertion['renderedSha256']),requestedRole:role,
        stableOrder:count(insertion['stableOrder'],Number.MAX_SAFE_INTEGER),
        anchor:{schemaVersion:1,encoding:'native-selected-message-anchor-v1',side:anchor['side'],
          target:{id:identity(target['id']),role:target['role'],messageSha256:sha(target['messageSha256'])}}}
    }):undefined
  if(insertions.length+(anchoredInsertions?.length??0)>NATIVE_REQUEST_OWNER_BOUNDS.insertions)return fail()
  if(new Set(requiredSections.map(item=>item.name)).size!==requiredSections.length
    ||new Set(sections.map(item=>item.name)).size!==sections.length)return fail()
  const messageTextProjections=version===2?array(row['messageTextProjections'],4096)
    .map((value):NativeMaterialMessageTextProjectionV2=>{
      const projection=object(value,['target','textEdits','projectionSha256']),
        target=object(projection['target'],['id','role','messageSha256'])
      if(target['role']!=='user'&&target['role']!=='assistant')return fail()
      const textEdits=array(projection['textEdits'],4096).map(value=>{
        const edit=object(value,['blockIndex','replacementText']),replacementText=text(edit['replacementText'],NATIVE_REQUEST_OWNER_BOUNDS.textChars)
        if(!replacementText.isWellFormed())return fail()
        renderedBytes+=Buffer.byteLength(replacementText,'utf8')
        if(renderedBytes>NATIVE_REQUEST_OWNER_BOUNDS.renderedBytes)return fail()
        return {blockIndex:count(edit['blockIndex'],4095),replacementText}
      })
      if(!textEdits.length||new Set(textEdits.map(edit=>edit.blockIndex)).size!==textEdits.length)return fail()
      return {target:{id:identity(target['id']),role:target['role'],messageSha256:sha(target['messageSha256'])},
        textEdits,projectionSha256:sha(projection['projectionSha256'])}
    }):undefined
  if(messageTextProjections&&new Set(messageTextProjections.map(item=>item.target.id)).size!==messageTextProjections.length)return fail()
  const common={...draft?{}:{kind:'transform' as const,
    snapshot:ref(row['snapshot']),plan:ref(row['plan']),captureSha256:sha(row['captureSha256'])},
    expectedAssemblySha256:sha(row['expectedAssemblySha256']),expectedSelectedBaseSha256:sha(row['expectedSelectedBaseSha256']),
    requiredSections,sections,insertions,...anchoredInsertions?{anchoredInsertions}:{},
    ...hasProjection?{messageProjection:messageProjection(row['messageProjection'])}:{},
    ...hasRequestTool?{requestTool:identity(row['requestTool'])}:{},
    ...hasStory?{story:storyPolicy(row['story'])}:{},
    ...hasFinalText?{finalTextProjection:finalTextProjection(row['finalTextProjection'])}:{}}
  return messageTextProjections?deepFreeze({...common,schemaVersion:2,encoding:'native-request-material-owner-transform-v2',messageTextProjections}):
    deepFreeze({...common,schemaVersion:1,encoding:'native-request-material-owner-transform-v1'})
}

function finalTextProjection(value:unknown):NativeMaterialFinalTextProjectionV1 {
  const row=object(value,['schemaVersion','encoding','textOutputs'])
  if(row['schemaVersion']!==1||row['encoding']!=='native-request-final-text-projection-v1')return fail()
  return {schemaVersion:1,encoding:'native-request-final-text-projection-v1',
    textOutputs:array(row['textOutputs'],131072).map(value=>{
      const output=object(value,['messageOrdinal','blockOrdinal','text']),replacement=text(output['text'],16_777_216)
      if(!replacement.isWellFormed())return fail()
      return {messageOrdinal:count(output['messageOrdinal'],4351),
        blockOrdinal:output['blockOrdinal']===null?null:count(output['blockOrdinal'],4095),text:replacement}
    })}
}

function messageProjection(value:unknown):NativeMessageProjectionV1 {
  const hasTextEdits=value!==null&&typeof value==='object'&&!utilTypes.isProxy(value)&&Object.hasOwn(value,'textEdits')
  const row=object(value,['schemaVersion','encoding','groups',...hasTextEdits?['textEdits']:[]])
  if(row['schemaVersion']!==1||row['encoding']!=='native-request-message-projection-v1')return fail()
  return {schemaVersion:1,encoding:'native-request-message-projection-v1',
    groups:array(row['groups'],4096).map(value=>{
      const group=object(value,['targets','role','renderedText']),role=group['role']
      if(role!=='system'&&role!=='user'&&role!=='assistant')return fail()
      return {role,renderedText:text(group['renderedText'],4_194_304),
        targets:array(group['targets'],4096).map(value=>{const target=object(value,['id','messageSha256'])
          return {id:identity(target['id']),messageSha256:sha(target['messageSha256'])}})}
    }),...hasTextEdits?{textEdits:array(row['textEdits'],4096).map(value=>{
      const edit=object(value,['target','blocks']),target=object(edit['target'],['id','messageSha256'])
      return {target:{id:identity(target['id']),messageSha256:sha(target['messageSha256'])},
        blocks:array(edit['blocks'],4096).map(value=>{const block=object(value,['index','text'])
          return {index:count(block['index']),text:text(block['text'],4_194_304)}})}
    })}:{}}
}
function storyHooks(value:unknown):NativeStoryMaterialHooks {
  const version=value!==null&&typeof value==='object'?(value as {schemaVersion?:unknown}).schemaVersion:undefined
  const fields=['normalizeText','recoverText','createTextTransform'].filter(field=>value!==null&&typeof value==='object'
    &&!utilTypes.isProxy(value)&&Object.hasOwn(value,field))
  const row=object(value,['schemaVersion',...fields,...version===2?['finalizeText']:[]])
  if(version!==1&&version!==2||fields.some(field=>typeof row[field]!=='function')
    ||version===2&&typeof row['finalizeText']!=='function')return fail()
  const shared={...row['normalizeText']?{
    normalizeText:(row['normalizeText'] as NonNullable<NativeStoryMaterialHooksV1['normalizeText']>).bind(value)}:{},
    ...row['recoverText']?{recoverText:(row['recoverText'] as NonNullable<NativeStoryMaterialHooksV1['recoverText']>).bind(value)}:{},
    ...row['createTextTransform']?{createTextTransform:(row['createTextTransform'] as
      NonNullable<NativeStoryMaterialHooksV1['createTextTransform']>).bind(value)}:{}}
  return version===2?Object.freeze({...shared,schemaVersion:2,
    finalizeText:(row['finalizeText'] as NativeStoryMaterialHooksV2['finalizeText']).bind(value)}):
    Object.freeze({...shared,schemaVersion:1})
}
function storyPolicy(value:unknown):NativeStoryRequestPolicyV1 {
  const fields=['sampling','samplingSource','modelPolicy','response'].filter(field=>value!==null&&typeof value==='object'
    &&!utilTypes.isProxy(value)&&Object.hasOwn(value,field))
  const row=object(value,['schemaVersion',...fields])
  if(row['schemaVersion']!==1)return fail()
  let sampling:NativeStoryRequestPolicyV1['sampling']
  if(row['sampling']!==undefined) {
    const raw=row['sampling'],keys=['temperature','maxTokens','stop','topP','topK','frequencyPenalty','presencePenalty',
      'toolChoice','responseFormat'].filter(field=>raw!==null&&typeof raw==='object'
      &&!utilTypes.isProxy(raw)&&Object.hasOwn(raw,field))
    const data=object(raw,keys),temperature=data['temperature'],maxTokens=data['maxTokens']
    if(temperature!==undefined&&(typeof temperature!=='number'||!Number.isFinite(temperature)))return fail()
    if(maxTokens!==undefined&&(typeof maxTokens!=='number'||!Number.isSafeInteger(maxTokens)||maxTokens<1))return fail()
    sampling={...data,...temperature===undefined?{}:{temperature:temperature as number},...maxTokens===undefined?{}:{maxTokens:maxTokens as number},
      ...data['stop']===undefined?{}:{stop:array(data['stop'],128).map(value=>text(value,65_536))}}
  }
  let response:NativeStoryRequestPolicyV1['response']
  if(row['response']!==undefined) {
    const raw=row['response'],fields=['transport',...raw!==null&&typeof raw==='object'
      &&!utilTypes.isProxy(raw)&&Object.hasOwn(raw,'selection')?['selection']:[]],data=object(raw,fields),
      transport=data['transport'],selection=data['selection']
    if(typeof transport!=='string'||!transport.trim()
      ||selection!==undefined&&selection!=='transport'&&selection!=='longest')return fail()
    response={transport,...selection===undefined?{}:{selection}}
  }
  const samplingSource=row['samplingSource']
  if(samplingSource!==undefined&&samplingSource!=='community-preset')return fail()
  let modelPolicy:NativeStoryRequestPolicyV1['modelPolicy']
  if(row['modelPolicy']!==undefined){
    const raw=row['modelPolicy'],keys=['maxContext','reasoningEffort'].filter(key=>raw!==null&&typeof raw==='object'
      &&!utilTypes.isProxy(raw)&&Object.hasOwn(raw,key)),data=object(raw,keys)
    const maxContext=data['maxContext'],reasoningEffort=data['reasoningEffort']
    if(samplingSource!=='community-preset'
      ||maxContext!==undefined&&(typeof maxContext!=='number'||!Number.isSafeInteger(maxContext)||maxContext<1)
      ||reasoningEffort!==undefined&&typeof reasoningEffort!=='string')return fail()
    modelPolicy={...maxContext===undefined?{}:{maxContext},...reasoningEffort===undefined?{}:{reasoningEffort}}
  }
  return {schemaVersion:1,...sampling?{sampling}:{},...samplingSource?{samplingSource}:{},
    ...modelPolicy?{modelPolicy}:{},...response?{response}:{}}
}

/** Internal, data-only resolver called once on the actual Session preview.
 * The caller retains registration/claim/selected/current checks. This cannot
 * register a selection or recreate a live owner from stored anchor JSON. */
export function resolveNativeOwnedMaterialAnchorsV1(plan:NativeRequestMaterialTransform|NativeMaterialTextDraftStructureV1,
  selected:NativeMaterialSelectedBaseV1,preview:SessionRequestPreview,protectedPrefixLength:number) {
  const insertions:NativeMaterialInsertionV1[]=[...plan.insertions]
  const resolutions:{contributionRef:string;baseIndex:number}[]=[]
  for(const intent of plan.anchoredInsertions??[]) {
    const target=intent.anchor.target
    const candidates=selected.messages.filter(row=>row.id===target.id&&row.role===target.role
      &&row.messageSha256===target.messageSha256)
    if(candidates.length!==1)throw Error('REQUEST_MATERIAL_ANCHOR_SELECTED_UNPROVEN')
    const captured=candidates[0]!
    const matches=preview.messageNodes.map((node,index)=>({node,index})).filter(({node})=>
      node.message.id===target.id&&node.message.role===target.role
      &&nativeInputSha256(node.message)===target.messageSha256)
    if(matches.length!==1)throw Error('REQUEST_MATERIAL_ANCHOR_PREVIEW_UNPROVEN')
    const {node,index}=matches[0]!
    if(captured.origin==='surface') {
      if(captured.eventSeq!==Number(node.seq))throw Error('REQUEST_MATERIAL_ANCHOR_SURFACE_CHANGED')
    }else {
      const events=preview.events.filter(event=>event.type==='user/message'&&Number(event.seq)===Number(node.seq)
        &&nativeInputSha256(event.data)===target.messageSha256)
      if(events.length!==1)throw Error('REQUEST_MATERIAL_ANCHOR_PENDING_UNPROVEN')
    }
    const baseIndex=index+(intent.anchor.side==='after'?1:0)
    if(baseIndex<protectedPrefixLength)throw Error('REQUEST_MATERIAL_ANCHOR_PREFIX_PROTECTED')
    const {anchor:_anchor,...data}=intent
    insertions.push({...data,requestedDepth:preview.messages.length-baseIndex})
    resolutions.push({contributionRef:intent.contributionRef,baseIndex})
  }
  return {insertions,resolutions}
}

const assemblyFacts=new WeakMap<NativeMaterialAssembly,{
  sha256:string
  sections:Map<string,NativeMaterialAssembly['sections'][number][]>
  sectionSha256:WeakMap<NativeMaterialAssembly['sections'][number],string>
}>()

/** Live Session callbacks belong to the step, never to a material preimage. */
function materialAssemblyData({systemUpdates: _updates,...data}:PromptAssembly):NativeMaterialAssembly {
  return data
}

export function nativeMaterialAssemblySha256(source:PromptAssembly):string {
  return nativeInputSha256(materialAssemblyData(source))
}

/** Native captures the mutable assembled input once for one planning attempt.
 * Only this private producer association can reuse its immutable preimages. */
export function captureNativeMaterialAssemblyV1(source:PromptAssembly):{
  readonly assembly:NativeMaterialAssembly;readonly sha256:string
} {
  const assembly=deepFreeze(structuredClone(materialAssemblyData(source))),sha256=nativeInputSha256(assembly)
  const sections=new Map<string,NativeMaterialAssembly['sections'][number][]>()
  for(const section of assembly.sections){
    const matches=sections.get(section.name)
    if(matches)matches.push(section)
    else sections.set(section.name,[section])
  }
  assemblyFacts.set(assembly,{sha256,sections,sectionSha256:new WeakMap()})
  return Object.freeze({assembly,sha256})
}

/** Replacing a whole surviving owned section preserves its full preimage;
 * prose substrings and marker text cannot grant a lost slot permission. */
export function applyNativeOwnedSectionsV1(assembly:NativeMaterialAssembly,decision:NativeRequestMaterialTransform|NativeMaterialTextDraftStructureV1,
  sectionNames:readonly string[]):NativeMaterialAssembly {
  const facts=assemblyFacts.get(assembly)
  if((facts?.sha256??nativeInputSha256(assembly))!==decision.expectedAssemblySha256)throw Error('REQUEST_MATERIAL_ASSEMBLY_CHANGED')
  const required=new Map(decision.requiredSections.map(item=>[item.name,item.sha256]))
  for(const [name,expected] of required){
    const matches=facts?.sections.get(name)??assembly.sections.filter(section=>section.name===name)
    const section=matches[0]
    let sha256=section&&facts?.sectionSha256.get(section)
    if(section&&!sha256){sha256=nativeInputSha256(section);facts?.sectionSha256.set(section,sha256)}
    if(!sectionNames.includes(name)||matches.length!==1||sha256!==expected){
      throw Error('REQUEST_MATERIAL_SECTION_SUPPRESSED_OR_CHANGED')
    }
  }
  const edits=new Map(decision.sections.map(item=>[item.name,item]))
  for(const edit of edits.values()){
    if(!sectionNames.includes(edit.name)||required.get(edit.name)!==edit.expectedSectionSha256){
      throw Error('REQUEST_MATERIAL_SECTION_PRECONDITION_MISSING')
    }
  }
  return deepFreeze({...assembly,sections:assembly.sections.map(section=>{
    const edit=edits.get(section.name)
    return edit?{...section,text:edit.replacementText,interpolate:false}:section
  })})
}
