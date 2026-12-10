/** Frozen schema inheritance is a factual baseline. None of these versioned
 * records carries a Native input capability, live lease or publication token. */
import {recordSha256} from './roleplay-data.js'
import {COMBINED_AUTHOR_DATA_BOUNDS_V8} from './tavern-author-combined-types-v8.mjs'
import {sealMvuSchemaStoryFact,validateMvuSchemaNumericalSnapshot}
  from './roleplay-mvu-schema-story-types.js'
import {validateSchemaOpeningRootFacts}
  from './roleplay-mvu-schema-opening-types.js'
import {validateMvuDerivedSourceProof} from './roleplay-mvu-lineage.js'
import {validateMvuDerivedSourceProofUnion,validateMvuPreparedSourceRefV1} from './roleplay-mvu-frozen-lineage.js'
import {freezeImmutableSchemaDescriptorDataV4} from './roleplay-mvu-schema-descriptor-data.js'
import {inheritanceFreezeV1} from './roleplay-tavern-source-inheritance-data.js'
import {schemaOriginalProgramSha256,schemaOriginalSnapshot} from './roleplay-mvu-schema-source.js'
import {openingIntentKey} from './roleplay-opening-selection.js'
import {mvuInitializationEventKey,mvuInitializationHeadKey} from './roleplay-mvu-initialization.js'
import type {SchemaOpeningRootFacts} from './roleplay-mvu-schema-opening-types.js'
import type {SchemaFrozenOriginal} from './roleplay-mvu-schema-source.js'
import type {MvuSchemaPrefixInputClosure,MvuSchemaRetainedOpeningKeys,MvuSchemaRetainedOpeningReader}
  from './roleplay-mvu-schema-frozen-prefix-input.js'
import {freezeSchemaJournalCut,schemaJournalKey} from './roleplay-mvu-schema-journal.js'
import type {SchemaJournalFrozenCut,SchemaJournalReady,SchemaJournalRecordOwner,SchemaJournalRow} from './roleplay-mvu-schema-journal.js'
import type {MvuSchemaNumericalSnapshotV2,MvuSchemaDerivedHeadV1,MvuSchemaStoryFrontier}
  from './roleplay-mvu-schema-story-types.js'
import type {MvuDerivedSourceProof} from './roleplay-mvu-lineage.js'
import type {MvuDerivedSourceProofV2,MvuDerivedSourceProofV3} from './roleplay-mvu-frozen-lineage.js'
import type {TavernSourceFrozenRefV1,TavernSourceInheritanceReadyBindingV1} from './roleplay-tavern-source-inheritance-types.js'
import type {ForkPreparationOperation} from './roleplay-worldline-types.js'
import type {ForkReservation} from './roleplay-branch-routes-types.js'
import type {MvuJsonObject} from './tavern-mvu-initvar.js'
import type {SchemaJournalRef} from './roleplay-mvu-schema-journal.js'
import type {MvuOpeningVariantSelectionV1} from './roleplay-mvu-numerical-publication.js'

export type MvuSchemaPrefixSeed=
  | ({kind:'opening'}&SchemaOpeningRootFacts)
  | {kind:'derived';basisKey:string;basisSha256:string}
  | {kind:'activation';activationRef:SchemaJournalRef}
export interface MvuSchemaFrozenPrefix {
  schemaVersion:1|2
  encoding:'native-mvu-schema-frozen-prefix-v1'|'native-mvu-schema-frozen-prefix-v2'
  sessionId:string
  inheritedEventCount:number
  sourceSha256:string
  original:SchemaFrozenOriginal
  seed:MvuSchemaPrefixSeed
  initial:MvuSchemaNumericalSnapshotV2
  journal:SchemaJournalFrozenCut
  eventKeys:readonly string[]
  snapshot:MvuSchemaNumericalSnapshotV2
  consumed:readonly {planSha256:string;closureSha256:string}[]
  openingVariants?:MvuOpeningVariantSelectionV1
  prefixSha256:string
}
export interface MvuSchemaFrozenPrefixV1 extends MvuSchemaFrozenPrefix {
  schemaVersion:1
  encoding:'native-mvu-schema-frozen-prefix-v1'
}
export interface MvuSchemaFrozenPrefixV2 extends MvuSchemaFrozenPrefix {
  schemaVersion:2
  encoding:'native-mvu-schema-frozen-prefix-v2'
}
export interface MvuSchemaDerivedPreparedV1 {
  schemaVersion:1
  encoding:'native-mvu-schema-derived-prepared-v1'
  operationId:string
  anchorSha256:string
  parentSessionId:string
  childSessionId:string
  seedLength:number
  parentInheritedEventCount:number
  parentSourceSha256:string
  prefix:MvuSchemaFrozenPrefix
  // Legacy full-record digest, or the versioned storage binding projected
  // into the same logical plan identity on read.
  preparedSha256:string
}
export interface MvuSchemaDerivedBasisV1 {
  schemaVersion:1
  encoding:'native-mvu-schema-derived-basis-v1'
  prepared:MvuSchemaDerivedPreparedV1
  source:MvuDerivedSourceProof
  basisSha256:string
}
export interface MvuSchemaDerivedPreparedV2 extends Omit<MvuSchemaDerivedPreparedV1,'schemaVersion'|'encoding'> {
  schemaVersion:2
  encoding:'native-mvu-schema-derived-prepared-v2'
  sourcePreparedRef:TavernSourceFrozenRefV1
  parentNumericDescriptorSha256:string
  // Older envelopes retain their original field when decoding their own digest.
  prefixClosureRef:MvuSchemaPrefixClosureRef
  forkReservationBinding:{operationId:string;anchor:ForkPreparationOperation['anchor'];reservation:ForkReservation;
    bindingSha256?:string}
}
export interface MvuSchemaPrefixClosureRef {
  key:string
  closureSha256:string
  sha256?:string
  scope?:{schemaVersion:1;kind:'conversation';rootSessionId:string}
}
export interface MvuSchemaDerivedBasisV2 {
  schemaVersion:2
  encoding:'native-mvu-schema-derived-basis-v2'
  prepared:MvuSchemaDerivedPreparedV2
  source:MvuDerivedSourceProofV2
  basisSha256:string
}
export interface MvuSchemaHistoryBasisRef {basisKey:string;basisSha256:string}
/** The actual parent keeps its Source/Native identity. The selected prefix
 * belongs to an older owner inside this Source-proven frozen DATA container. */
export interface MvuSchemaDerivedPreparedV3 extends Omit<MvuSchemaDerivedPreparedV2,'schemaVersion'|'encoding'> {
  schemaVersion:3
  encoding:'native-mvu-schema-derived-prepared-v3'
  historyBasis:MvuSchemaHistoryBasisRef
}
export interface MvuSchemaDerivedBasisV3 {
  schemaVersion:3
  encoding:'native-mvu-schema-derived-basis-v3'
  prepared:MvuSchemaDerivedPreparedV3
  source:MvuDerivedSourceProofV3
  basisSha256:string
}
export type MvuSchemaDerivedPrepared=MvuSchemaDerivedPreparedV1|MvuSchemaDerivedPreparedV2|MvuSchemaDerivedPreparedV3
type ModernPrepared=MvuSchemaDerivedPreparedV2|MvuSchemaDerivedPreparedV3
type PreparedBody=Omit<MvuSchemaDerivedPreparedV2,'preparedSha256'>|Omit<MvuSchemaDerivedPreparedV3,'preparedSha256'>
type StoredJournal<Cut=SchemaJournalFrozenCut>=Cut extends SchemaJournalFrozenCut
  ?Omit<Cut,'records'>&{records:readonly (SchemaJournalRow|SchemaJournalRef)[]}:never
type InlineOpeningPrefix=Omit<MvuSchemaFrozenPrefix,'journal'>&{journal:StoredJournal}
type OriginalImportIdentity=Omit<MvuDerivedSourceProof['originalImport'],'activationSha256'>
type ReferencedOpeningPrefix=Omit<InlineOpeningPrefix,'original'|'seed'>&{
  original:Omit<SchemaFrozenOriginal,'preparation'>
  seed:{kind:'opening'}&MvuSchemaRetainedOpeningKeys
  originalImport:OriginalImportIdentity
}
export type MvuSchemaStoredFrozenPrefix=InlineOpeningPrefix|ReferencedOpeningPrefix
type PreparedWithStoredPrefix<Prefix,Prepared extends ModernPrepared=ModernPrepared>=Prepared extends ModernPrepared
  ?Omit<Prepared,'prefix'|'preparedSha256'>&{prefix:Prefix}:never
type PreparedWithStoredJournal=PreparedWithStoredPrefix<InlineOpeningPrefix>
type ReferencedPrepared=PreparedWithStoredJournal&{
  journalStorage:'native-mvu-schema-journal-refs-v1'
  preparedSha256:string
}
const preparedStorageV2='native-mvu-schema-derived-prepared-storage-v2' as const
const preparedStorageV3='native-mvu-schema-derived-prepared-storage-v3' as const
type BoundPreparedV2=PreparedWithStoredJournal&{
  storageEncoding:typeof preparedStorageV2
  preparedBindingSha256:string
}
type ReferencedOpeningPrepared=PreparedWithStoredPrefix<ReferencedOpeningPrefix>&{storageEncoding:typeof preparedStorageV3}
type BoundPreparedV3=ReferencedOpeningPrepared&{preparedBindingSha256:string}
type BoundPrepared=BoundPreparedV2|BoundPreparedV3
type PreparedStorage=MvuSchemaDerivedPrepared|ReferencedPrepared|BoundPrepared
type JournalStatus={get(key:string):unknown}
type MvuSchemaInlineDerivedBasis=MvuSchemaDerivedBasisV1|MvuSchemaDerivedBasisV2|MvuSchemaDerivedBasisV3
interface MvuSchemaDerivedBasisRecordV4 {
  schemaVersion:4
  encoding:'native-mvu-schema-derived-basis-v4'
  preparedRef:{key:string;sha256:string}
  source:MvuDerivedSourceProofV2|MvuDerivedSourceProofV3
  basisSha256:string
}
type MvuSchemaResolvedDerivedBasisV4=MvuSchemaDerivedBasisRecordV4&{
  prepared:MvuSchemaDerivedPreparedV2|MvuSchemaDerivedPreparedV3
}
export type MvuSchemaStoredDerivedBasis=MvuSchemaInlineDerivedBasis|MvuSchemaDerivedBasisRecordV4
export type MvuSchemaDerivedBasis=MvuSchemaInlineDerivedBasis|MvuSchemaResolvedDerivedBasisV4
export interface MvuSchemaDerivedEventV1 {
  schemaVersion:1
  encoding:'native-mvu-schema-derived-event-v1'
  sessionId:string
  sourceSha256:string
  revision:1
  eventId:string
  basisSha256:string
  planSha256:string
  values:MvuJsonObject
  valuesSha256:string
  context:MvuJsonObject
  contextSha256:string
  frontier:MvuSchemaStoryFrontier
  eventSha256:string
}
export interface MvuSchemaDerivedGenesis {
  sessionId:string
  basisKey:string
  basisSha256:string
  original:SchemaFrozenOriginal
  inheritedCut:SchemaJournalFrozenCut
  /** Non-enumerable read association; no persisted record/hash contains it. */
  readonly inheritedReady?:SchemaJournalReady
  event:MvuSchemaDerivedEventV1
  head:MvuSchemaDerivedHeadV1
  snapshot:MvuSchemaNumericalSnapshotV2
}
export const mvuSchemaDerivedPreparedKey=(sid:string)=>`${sid}__mvu-schema-derived-prepared`
export const mvuSchemaPrefixClosureKey=(sid:string,sha:string)=>`${sid}__mvu-schema-prefix-input-${sha}`
export const mvuSchemaPrefixStorageScope=(childSessionId:string,ref:MvuSchemaPrefixClosureRef)=>
  ref.scope?.rootSessionId??childSessionId
export const mvuSchemaDerivedBasisKey=(sid:string)=>`${sid}__mvu-schema-derived-basis`
export const mvuSchemaDerivedEventKey=(sid:string)=>`${sid}__mvu-state-schema-derived-event`
export const mvuSchemaDerivedHeadKey=(sid:string)=>`${sid}__mvu-state-schema-derived-head`
const hash=(value:unknown)=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value)
const id=(value:unknown)=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(value)
const integer=(value:unknown)=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0&&!Object.is(value,-0)
const same=(left:unknown,right:unknown)=>recordSha256(left)===recordSha256(right)
// Cold prefix, prepared, basis and closed table inputs have independent raw
// DATA admission budgets. A live owner assembling already admitted children
// does not charge them again; Source material keeps its existing material codec.
const inheritanceBounds={nodes:COMBINED_AUTHOR_DATA_BOUNDS_V8.descriptorNodes,
  depth:COMBINED_AUTHOR_DATA_BOUNDS_V8.descriptorDepth,
  arrayLength:COMBINED_AUTHOR_DATA_BOUNDS_V8.descriptorArrayLength}
const inheritanceClones=new WeakSet<object>()
function rememberInheritanceClone<T>(value:T):T {
  if(value&&typeof value==='object') {
    inheritanceClones.add(value)
    // These concrete child records were charged in full by the parent's clone.
    // Their validators still establish their own shapes and correlations.
    const record=value as {prefix?:object;prepared?:{prefix?:object}}
    if(record.prefix&&typeof record.prefix==='object')inheritanceClones.add(record.prefix)
    if(record.prepared&&typeof record.prepared==='object') {
      inheritanceClones.add(record.prepared)
      if(record.prepared.prefix&&typeof record.prepared.prefix==='object')inheritanceClones.add(record.prepared.prefix)
    }
  }
  return value
}
export function freezeMvuSchemaInheritanceData<T>(input:T):T {
  if(input&&typeof input==='object'&&inheritanceClones.has(input))return input
  return rememberInheritanceClone(freezeImmutableSchemaDescriptorDataV4(input,67_108_864,inheritanceBounds))
}
export function sealMvuSchemaInheritanceFact<T extends object,K extends string>(body:T,key:K):T&Record<K,string> {
  // This full-record sealing entry admits the complete DATA record, including
  // its checksum. Live basis assembly below instead retains its owned children.
  let sealed=freezeMvuSchemaInheritanceData({...body,[key]:recordSha256(body)}) as T&Record<K,string>
  const children=body as {prefix?:object;prepared?:object}
  for(const field of ['prefix','prepared'] as const)if(children[field]&&inheritanceClones.has(children[field]!)) {
    sealed=retainInheritanceChild(sealed,field as keyof typeof sealed,children[field] as (typeof sealed)[keyof typeof sealed])
  }
  return sealed
}
function inheritanceValidator<T extends object>(validate:(input:T)=>T) {
  const successes=new WeakMap<object,T>()
  const remember=(input:T,result:T):T=>{
    if(input&&inheritanceClones.has(input))successes.set(input,result)
    successes.set(result,result)
    return result
  }
  return Object.assign((input:T):T=>{
    if(input&&inheritanceClones.has(input)) {
      const prior=successes.get(input)
      if(prior)return prior
    }
    return remember(input,validate(input))
  },{remember,peek:(input:T)=>successes.get(input)})
}
function retainInheritanceChild<T extends object,K extends keyof T>(bounded:T,key:K,child:T[K]):T {
  // The envelope metadata and child DATA have their own admission owners.
  // Preserve the concrete immutable child rather than cloning its graph again.
  return rememberInheritanceClone(Object.freeze({...bounded,[key]:child}))
}

type FrozenPrefixBody=Omit<MvuSchemaFrozenPrefix,'schemaVersion'|'encoding'|'journal'|'prefixSha256'>
function frozenPrefixV2Sha256(body:FrozenPrefixBody,journal:StoredJournal) {
  const {original,seed,initial,snapshot,...selection}=body
  const seedIdentity=seed.kind==='opening'?{kind:seed.kind,preparationSha256:seed.preparation.preparationSha256,
    eventSha256:seed.event.eventSha256,head:seed.head}:seed
  const journalIdentity={schemaVersion:journal.schemaVersion,sessionId:journal.sessionId,realmEpoch:journal.realmEpoch,
    nativeCut:journal.nativeCut,nativePrefixSha256:journal.nativePrefixSha256,
    frontierSha256:journal.frontierSha256,rows:journal.records.map(row=>
      ({key:row.key,sha256:'record' in row?row.record.recordSha256:row.sha256})),
    revisions:'revisions' in journal?journal.revisions.map(({descriptor:{value:_,...descriptor},...revision})=>({...revision,descriptor})):[],
    scopeObjects:'scopeObjects' in journal?journal.scopeObjects.map(({ref})=>ref):[],
    ...'executionBaseline' in journal?{executionBaseline:journal.executionBaseline}:{}}
  return recordSha256({encoding:'native-mvu-schema-frozen-prefix-identity-v2',
    ...selection,originalSha256:original.originalSha256,seed:seedIdentity,
    initialSha256:initial.stateSnapshotSha256,snapshotSha256:snapshot.stateSnapshotSha256,journal:journalIdentity})
}
export function createMvuSchemaFrozenPrefix(body:FrozenPrefixBody,ready:Pick<SchemaJournalReady,'frozen'>):MvuSchemaFrozenPrefixV2 {
  // The closure binds the opening, snapshots, and Journal by their published identities.
  const journal=ready.frozen,prefixSha256=frozenPrefixV2Sha256(body,journal)
  const bounded=freezeMvuSchemaInheritanceData({...body,schemaVersion:2 as const,
    encoding:'native-mvu-schema-frozen-prefix-v2' as const,prefixSha256})
  return rememberInheritanceClone(Object.freeze({...bounded,journal}))
}
function fail():never {throw Error('SCHEMA_DERIVED_RECORD_INVALID')}
function exact(value:object,keys:readonly string[]) {
  const actual=Object.keys(value)
  if(actual.length!==keys.length||keys.some(key=>!actual.includes(key)))fail()
}
const validateFrozenPrefixDescriptor=inheritanceValidator(validateFrozenPrefixUncached)
export function validateMvuSchemaFrozenPrefix(input:MvuSchemaFrozenPrefix):MvuSchemaFrozenPrefix {
  return validateFrozenPrefixDescriptor(input)
}
function validateFrozenPrefixUncached(input:MvuSchemaFrozenPrefix):MvuSchemaFrozenPrefix {
  return validateFrozenPrefixFields(freezeMvuSchemaInheritanceData(input))
}
function validateFrozenPrefixFields(prefix:MvuSchemaFrozenPrefix):MvuSchemaFrozenPrefix {
  exact(prefix,['schemaVersion','encoding','sessionId','inheritedEventCount','sourceSha256','original',
    'seed','initial','journal','eventKeys','snapshot','consumed','prefixSha256',
    ...Object.hasOwn(prefix,'openingVariants')?['openingVariants']:[]])
  if(Object.hasOwn(prefix,'openingVariants')) {
    const selection=prefix.openingVariants!
    exact(selection,['setRef','activeVariantId'])
    exact(selection.setRef,['key','sha256'])
    if(typeof selection.setRef.key!=='string'||!/^[A-Za-z0-9_-]{1,256}$/.test(selection.setRef.key)
      ||!hash(selection.setRef.sha256)||!id(selection.activeVariantId))fail()
  }
  const initial=validateMvuSchemaNumericalSnapshot(prefix.initial),snapshot=validateMvuSchemaNumericalSnapshot(prefix.snapshot)
  if((prefix.schemaVersion===1?prefix.encoding!=='native-mvu-schema-frozen-prefix-v1'
    :prefix.schemaVersion!==2||prefix.encoding!=='native-mvu-schema-frozen-prefix-v2')||!id(prefix.sessionId)
    ||!integer(prefix.inheritedEventCount)||!hash(prefix.sourceSha256)||!hash(prefix.prefixSha256)
    ||initial.sessionId!==prefix.sessionId||snapshot.sessionId!==prefix.sessionId
    ||initial.sourceSha256!==prefix.sourceSha256||snapshot.sourceSha256!==prefix.sourceSha256
    ||!same(initial.root,snapshot.root)||prefix.journal.sessionId!==prefix.sessionId
    ||prefix.journal.realmEpoch!==prefix.original.realmEpoch
    ||schemaOriginalProgramSha256(prefix.original)!==snapshot.root.programSha256
    ||prefix.original.realmEpoch!==snapshot.root.realmEpoch||prefix.inheritedEventCount>prefix.journal.nativeCut
    ||!Array.isArray(prefix.eventKeys)||new Set(prefix.eventKeys).size!==prefix.eventKeys.length
    ||prefix.eventKeys.some(key=>typeof key!=='string')
    ||!Array.isArray(prefix.consumed)||prefix.consumed.length!==prefix.eventKeys.length
    ||new Set(prefix.consumed.map(item=>item.planSha256)).size!==prefix.consumed.length)fail()
  for(const item of prefix.consumed) {
    exact(item,['planSha256','closureSha256'])
    if(!hash(item.planSha256)||!hash(item.closureSha256))fail()
  }
  if(prefix.seed.kind==='opening') {
    exact(prefix.seed,['kind','intent','preparation','plan','native','event','head'])
    validateSchemaOpeningRootFacts(prefix.seed)
    if(prefix.inheritedEventCount!==0||initial.root.derived)fail()
  }else if(prefix.seed.kind==='derived') {
    exact(prefix.seed,['kind','basisKey','basisSha256'])
    if(prefix.seed.basisKey!==mvuSchemaDerivedBasisKey(prefix.sessionId)||!hash(prefix.seed.basisSha256)
      ||initial.root.derived?.basisSha256!==prefix.seed.basisSha256)fail()
  }else if(prefix.seed.kind==='activation') {
    exact(prefix.seed,['kind','activationRef']);exact(prefix.seed.activationRef,['key','sha256'])
    if(prefix.inheritedEventCount!==0||!hash(prefix.seed.activationRef.sha256)
      ||prefix.seed.activationRef.key!==`${prefix.sessionId}__opening-variant-activation-seed`
      ||!initial.root.activation)fail()
  }else fail()
  return prefix
}
const validateDerivedPreparedDescriptor=inheritanceValidator(validateDerivedPreparedUncached)
export function validateMvuSchemaDerivedPrepared(input:MvuSchemaDerivedPrepared):MvuSchemaDerivedPrepared {
  return validateDerivedPreparedDescriptor(input)
}
function validateDerivedPreparedUncached(input:MvuSchemaDerivedPrepared):MvuSchemaDerivedPrepared {
  return validateDerivedPreparedFields(readDerivedPreparedData(input))
}
function readDerivedPreparedData(input:MvuSchemaDerivedPrepared,recordOwner?:SchemaJournalRecordOwner):MvuSchemaDerivedPrepared {
  const {prefix:rawPrefix,...metadata}=input
  const bounded=freezeMvuSchemaInheritanceData(metadata),{journal,...prefixFields}=rawPrefix
  // A later compact child may have opened the actual status rows this older
  // prepared record embeds. Its separately owned Journal need not be copied
  // through the legacy prefix envelope before Native admits the ancestor cut.
  const retained=recordOwner?.retained&&Array.isArray(journal?.records)&&journal.records.length>0
    &&journal.records.every(({key,record})=>recordOwner.retained!({key,sha256:record.recordSha256}))
  const prefix=retained?rememberInheritanceClone(Object.freeze({...freezeMvuSchemaInheritanceData(prefixFields),
    journal:freezeSchemaJournalCut(journal,recordOwner)})):freezeMvuSchemaInheritanceData(rawPrefix)
  return retainInheritanceChild({...bounded,prefix},'prefix',prefix) as MvuSchemaDerivedPrepared
}
function validateDerivedPreparedFields(bounded:MvuSchemaDerivedPrepared):MvuSchemaDerivedPrepared {
  const prefix=validateFrozenPrefixDescriptor.peek(bounded.prefix)??validateFrozenPrefixFields(bounded.prefix)
  const prepared=retainInheritanceChild(bounded,'prefix',prefix)
  exact(prepared,['schemaVersion','encoding','operationId','anchorSha256','parentSessionId','childSessionId',
    'seedLength','parentInheritedEventCount','parentSourceSha256','prefix','preparedSha256',
    ...(prepared.schemaVersion!==1?['sourcePreparedRef','parentNumericDescriptorSha256','prefixClosureRef','forkReservationBinding']:[]),
    ...(prepared.schemaVersion===3?['historyBasis']:[])])
  if((prepared.schemaVersion===1?prepared.encoding!=='native-mvu-schema-derived-prepared-v1'
      :prepared.schemaVersion===2?prepared.encoding!=='native-mvu-schema-derived-prepared-v2'
      :prepared.schemaVersion!==3||prepared.encoding!=='native-mvu-schema-derived-prepared-v3')
    ||!hash(prepared.preparedSha256)||![prepared.operationId,prepared.parentSessionId,prepared.childSessionId].every(id)
    ||prepared.parentSessionId===prepared.childSessionId||!hash(prepared.anchorSha256)
    ||!integer(prepared.seedLength)||prepared.seedLength<1||!integer(prepared.parentInheritedEventCount)
    ||!hash(prepared.parentSourceSha256)||prefix.journal.nativeCut!==prepared.seedLength)fail()
  if(prepared.schemaVersion===3) {
    exact(prepared.historyBasis,['basisKey','basisSha256'])
    if(prepared.parentInheritedEventCount<prepared.seedLength||prefix.sessionId===prepared.parentSessionId
      ||prefix.inheritedEventCount>=prepared.seedLength||!hash(prepared.historyBasis.basisSha256)
      ||!/^[A-Za-z0-9_-]+__mvu-schema-derived-basis$/.test(prepared.historyBasis.basisKey))fail()
  }else if(prepared.parentInheritedEventCount>=prepared.seedLength||prefix.sessionId!==prepared.parentSessionId
    ||prefix.inheritedEventCount!==prepared.parentInheritedEventCount||prefix.sourceSha256!==prepared.parentSourceSha256)fail()
  if(prepared.schemaVersion!==1) {
    const ref=validateMvuPreparedSourceRefV1(prepared.sourcePreparedRef),binding=prepared.forkReservationBinding
    const closureRef=prepared.prefixClosureRef
    exact(closureRef,['key','closureSha256',...('sha256' in closureRef?['sha256']:[]),...('scope' in closureRef?['scope']:[])])
    if('scope' in closureRef) {
      const scope=closureRef.scope
      if(!scope||scope.schemaVersion!==1||scope.kind!=='conversation'||!id(scope.rootSessionId))fail()
      exact(scope,['schemaVersion','kind','rootSessionId'])
    }
    exact(binding,'bindingSha256' in binding?['operationId','anchor','reservation','bindingSha256']
      :['operationId','anchor','reservation'])
    if(ref.childSessionId!==prepared.childSessionId||ref.parentSessionId!==prepared.parentSessionId
      ||ref.operationId!==prepared.operationId||ref.anchorSha256!==prepared.anchorSha256
      ||ref.seedLength!==prepared.seedLength||ref.prefixSha256!==prefix.journal.nativePrefixSha256
      ||prepared.parentNumericDescriptorSha256!==prepared.parentSourceSha256
      ||('sha256' in closureRef&&!hash(closureRef.sha256))||!hash(closureRef.closureSha256)
      ||closureRef.key!==mvuSchemaPrefixClosureKey(
        mvuSchemaPrefixStorageScope(prepared.childSessionId,closureRef),closureRef.closureSha256)
      ||binding.operationId!==prepared.operationId||recordSha256(binding.anchor)!==prepared.anchorSha256
      ||!same(binding.reservation,{sourceSessionId:prepared.parentSessionId,
        childSessionId:prepared.childSessionId,seedLength:prepared.seedLength}))fail()
  }
  validateFrozenPrefixDescriptor.remember(bounded.prefix,prefix)
  return prepared
}

const referencesJournal=(value:PreparedStorage|undefined):value is ReferencedPrepared=>
  (value as ReferencedPrepared|undefined)?.journalStorage==='native-mvu-schema-journal-refs-v1'
const referencesOpening=(value:unknown):value is ReferencedOpeningPrepared=>
  (value as ReferencedOpeningPrepared|undefined)?.storageEncoding===preparedStorageV3
const hasPreparedBinding=(value:PreparedStorage|undefined):value is BoundPrepared=>
  (value as BoundPrepared|undefined)?.storageEncoding===preparedStorageV2||referencesOpening(value)

function preparedBindingSha256(prepared:PreparedWithStoredJournal|ReferencedOpeningPrepared) {
  // Source's frozen ref binds the actual operation, child, parent and Native
  // cut. The closure binds the selected numerical prefix and its retained inputs.
  const history=prepared.schemaVersion===3?prepared.historyBasis:undefined,closure=prepared.prefixClosureRef
  const encoding=closure.scope?'native-mvu-schema-derived-prepared-binding-v3':'native-mvu-schema-derived-prepared-binding-v2'
  return recordSha256({encoding,schemaVersion:prepared.schemaVersion,
    sourceFrozenRefSha256:prepared.sourcePreparedRef.frozenRefSha256,
    closureSha256:closure.closureSha256,
    ...(closure.scope?{closureStorage:{key:closure.key,scope:closure.scope}}:{}),
    ...(history?{basisKey:history.basisKey,basisSha256:history.basisSha256}:{}),
    ...(referencesOpening(prepared)?{opening:{storageEncoding:prepared.storageEncoding,
      seed:prepared.prefix.seed,originalImport:prepared.prefix.originalImport}}:{})})
}
export function readMvuSchemaDerivedPreparedIdentity(raw:unknown):string {
  const stored=raw as PreparedStorage|undefined
  if(!stored)fail()
  if(!hasPreparedBinding(stored))return stored.preparedSha256
  if(stored.preparedBindingSha256!==preparedBindingSha256(stored))fail()
  return stored.preparedBindingSha256
}

function journalReferenceRecord(status:JournalStatus,key:string,sha256:string,owners:ReadonlySet<string>) {
  if(!hash(sha256)||![...owners].some(owner=>key.startsWith(`${owner}__mvu-schema-`)))return
  const value=status.get(key) as SchemaJournalRow['record']|undefined
  if(value?.recordSha256===sha256&&owners.has(value.sessionId)&&schemaJournalKey(value)===key)return value
}

function originalImportIdentity(original:SchemaFrozenOriginal):OriginalImportIdentity {
  const snapshot=schemaOriginalSnapshot(original),source=snapshot.source
  return {ownerSessionId:source.sourceRecordSessionId,importId:source.importId,rawSha256:source.rawSha256,
    normalizedSha256:source.normalizedSha256,coverageSha256:source.coverageSha256,transactionId:source.transactionId,
    recordSha256:snapshot.importRecordSha256}
}
function sameOriginalImport(left:OriginalImportIdentity,right:OriginalImportIdentity):boolean {
  return left.ownerSessionId===right.ownerSessionId&&left.importId===right.importId
    &&left.rawSha256===right.rawSha256&&left.normalizedSha256===right.normalizedSha256
    &&left.coverageSha256===right.coverageSha256&&left.transactionId===right.transactionId
    &&left.recordSha256===right.recordSha256
}

function referenceOpeningPrefix(prefix:InlineOpeningPrefix,closure:MvuSchemaPrefixInputClosure):ReferencedOpeningPrefix|undefined {
  const {sessionId,seed,original,...fields}=prefix
  if(seed.kind!=='opening'||seed.preparation.preparationSha256!==original.preparation.preparationSha256)return
  const intentKey=openingIntentKey(sessionId,seed.intent.source.importId),
    eventKey=mvuInitializationEventKey(sessionId,seed.event.eventId),headKey=mvuInitializationHeadKey(sessionId)
  const has=(name:'branch'|'status',key:string)=>closure.tables.find(table=>table.table===name)?.rows
    .some(row=>row.key===key&&row.exists)
  if(!has('branch',intentKey)||!has('status',eventKey)||!has('status',headKey))return
  const {preparation:_,...originalFields}=original
  return {...fields,sessionId,original:originalFields,seed:{kind:'opening',intentKey,eventKey,headKey},
    originalImport:originalImportIdentity(original)}
}
const hasRetainedOpening=(prefix:MvuSchemaStoredFrozenPrefix):prefix is ReferencedOpeningPrefix=>'originalImport' in prefix

/** Only a retained Journal owner can supply a stored row. The opening is
 * referenced only when its exact facts already belong to the selected closure. */
export function storeMvuSchemaFrozenPrefix(prefix:MvuSchemaFrozenPrefix,status:JournalStatus,owners:ReadonlySet<string>,
  closure:MvuSchemaPrefixInputClosure):MvuSchemaStoredFrozenPrefix {
  const saved=prefix.journal.records.map(row=>{
    const {key,record:{recordSha256:sha256}}=row
    return journalReferenceRecord(status,key,sha256,owners)?Object.freeze({key,sha256}):row
  })
  const stored={...prefix,journal:{...prefix.journal,records:saved}}
  return referenceOpeningPrefix(stored,closure)??stored
}
export function createMvuSchemaDerivedPrepared(body:PreparedBody,status:JournalStatus,owners:ReadonlySet<string>,
  closure:MvuSchemaPrefixInputClosure) {
  const prefix=storeMvuSchemaFrozenPrefix(body.prefix,status,owners,closure)
  const storage=hasRetainedOpening(prefix)?{...body,prefix,storageEncoding:preparedStorageV3}
    :{...body,prefix,storageEncoding:preparedStorageV2}
  const preparedSha256=preparedBindingSha256(storage)
  // Admit exactly what a cold read must decode. A compact record only pays
  // for the references and any truly inline rows at this boundary.
  const record:BoundPrepared=freezeMvuSchemaInheritanceData({...storage,preparedBindingSha256:preparedSha256})
  const compact=hasRetainedOpening(prefix)||prefix.journal.records.some(row=>!('record' in row))
  const live=compact?body:{...body,prefix:record.prefix as MvuSchemaFrozenPrefix}
  const prepared=validateDerivedPreparedFields(readDerivedPreparedData({...live,preparedSha256})) as ModernPrepared
  return {prepared:validateDerivedPreparedDescriptor.remember(prepared,prepared) as ModernPrepared,record}
}

/** Materialize only for numerical recovery. Journal still owns row/cut validation. */
type PublishedPrepared={record:object;prepared:MvuSchemaDerivedPrepared}
export function readMvuSchemaDerivedPrepared(raw:unknown,status?:JournalStatus,owners?:ReadonlySet<string>,
  published?:PublishedPrepared,readOpening?:MvuSchemaRetainedOpeningReader,recordOwner?:SchemaJournalRecordOwner) {
  return materializePrepared(raw as PreparedStorage|undefined,status,owners,published,readOpening,undefined,recordOwner)
}
type ReadRetainedOpeningFacts=(keys:MvuSchemaRetainedOpeningKeys)=>ReturnType<MvuSchemaRetainedOpeningReader>
function restoreOpeningPrefix(stored:ReferencedOpeningPrefix,readOpening?:ReadRetainedOpeningFacts):InlineOpeningPrefix {
  if(!readOpening)fail()
  const {original,originalImport,seed:{kind,...keys},...fields}=stored
  const raw=readOpening(keys)
  const {intent,event,head}=raw as Pick<SchemaOpeningRootFacts,'intent'|'event'|'head'>
  const preparation=intent?.schemaVersion===7?intent.schemaOpening?.preparation:intent?.preparation
  if(!preparation||!event||!head)fail()
  const restored={...original,preparation}
  if(!sameOriginalImport(originalImport,originalImportIdentity(restored)))fail()
  return {...fields,original:Object.freeze(restored),seed:Object.freeze({kind,intent,preparation,plan:event.plan,
    native:event.native,event,head})}
}
function resolveStoredJournalReference(row:SchemaJournalRef,status?:JournalStatus,owners?:ReadonlySet<string>) {
  exact(row,['key','sha256'])
  const record=status&&owners&&journalReferenceRecord(status,row.key,row.sha256,owners)
  if(!record)fail()
  return record
}
/** The persisted publisher owns these absolute addresses even when the rest
 * of the historical inputs are copied into another physical scope. */
export function visitMvuSchemaStoredJournalReferences(prefix:MvuSchemaStoredFrozenPrefix,status:JournalStatus,
  owners:ReadonlySet<string>,visit:(ownerSessionId:string,key:string)=>void) {
  for(const row of prefix.journal.records)if(!('record' in row)) {
    const record=resolveStoredJournalReference(row,status,owners)
    visit(record.sessionId,row.key)
  }
}
export function readMvuSchemaStoredFrozenPrefix(stored:MvuSchemaStoredFrozenPrefix,status?:JournalStatus,owners?:ReadonlySet<string>,
  readOpening?:ReadRetainedOpeningFacts,recordOwner?:SchemaJournalRecordOwner):MvuSchemaFrozenPrefix {
  const prefix=hasRetainedOpening(stored)?restoreOpeningPrefix(stored,readOpening):stored
  const frozen=prefix.journal,records=frozen.records.map(row=>{
    if('record' in row)return row
    const raw=resolveStoredJournalReference(row,status,owners)
    const record=recordOwner?recordOwner.read(row.key,raw):freezeMvuSchemaInheritanceData(raw)
    if(!record)fail()
    return Object.freeze({key:row.key,record})
  })
  const journal=Object.freeze({...frozen,records:Object.freeze(records)}) as SchemaJournalFrozenCut
  return rememberInheritanceClone(Object.freeze({...prefix,journal}))
}
function materializePrepared(stored:PreparedStorage|undefined,status?:JournalStatus,owners?:ReadonlySet<string>,
  published?:PublishedPrepared,readOpening?:MvuSchemaRetainedOpeningReader,checkedBinding?:string,
  recordOwner?:SchemaJournalRecordOwner) {
  if(!referencesJournal(stored)&&!hasPreparedBinding(stored)) {
    if(!recordOwner)return validateMvuSchemaDerivedPrepared(stored as MvuSchemaDerivedPrepared)
    const prepared=validateDerivedPreparedFields(readDerivedPreparedData(stored as MvuSchemaDerivedPrepared,recordOwner))
    return validateDerivedPreparedDescriptor.remember(prepared,prepared)
  }
  if(published?.record===stored) {
    for(const row of stored.prefix.journal.records)
      if(!('record' in row)&&(!status||!owners||!journalReferenceRecord(status,row.key,row.sha256,owners)))fail()
    return published.prepared
  }
  const preparedSha256=checkedBinding??readMvuSchemaDerivedPreparedIdentity(stored)
  const bounded=freezeMvuSchemaInheritanceData(stored)
  let body:PreparedWithStoredPrefix<MvuSchemaStoredFrozenPrefix>
  if(hasPreparedBinding(bounded)) {
    const {storageEncoding:_,preparedBindingSha256:__,...fields}=bounded
    body=fields
  }else {
    const {journalStorage:_,preparedSha256:__,...fields}=bounded
    body=fields
  }
  const open=referencesOpening(bounded)&&readOpening?((keys:MvuSchemaRetainedOpeningKeys)=>{
    const {journal,sessionId,inheritedEventCount,sourceSha256,prefixSha256}=bounded.prefix
    const closureRef=bounded.prefixClosureRef
    return readOpening({storageScope:mvuSchemaPrefixStorageScope(bounded.childSessionId,closureRef),closureRef,keys,
      binding:{sessionId,inheritedEventCount,sourceSha256,prefixSha256,nativeCut:journal.nativeCut,
        nativePrefixSha256:journal.nativePrefixSha256}})
  }):undefined
  const prefix=readMvuSchemaStoredFrozenPrefix(body.prefix,status,owners,open,recordOwner)
  const prepared=validateDerivedPreparedFields(retainInheritanceChild({...body,prefix,preparedSha256},'prefix',prefix))
  return validateDerivedPreparedDescriptor.remember(prepared,prepared)
}

const validateDerivedBasisDescriptor=inheritanceValidator(validateDerivedBasisUncached)
export function validateMvuSchemaDerivedBasis(input:MvuSchemaInlineDerivedBasis):MvuSchemaInlineDerivedBasis {
  return validateDerivedBasisDescriptor(input)
}
function validateDerivedBasisUncached(input:MvuSchemaInlineDerivedBasis):MvuSchemaInlineDerivedBasis {
  const {prepared:rawPrepared,source:rawSource,...metadata}=input
  const bounded=freezeMvuSchemaInheritanceData(metadata),
    prepared=validateDerivedPreparedDescriptor.peek(rawPrepared)??readDerivedPreparedData(rawPrepared)
  const source=inheritanceFreezeV1(bounded.schemaVersion!==1
    ?validateMvuDerivedSourceProofUnion(rawSource):validateMvuDerivedSourceProof(rawSource))
  const basis=rememberInheritanceClone(Object.freeze({...bounded,prepared,source})) as MvuSchemaInlineDerivedBasis
  exact(basis,['schemaVersion','encoding','prepared','source','basisSha256'])
  if(!hash(basis.basisSha256))fail()
  const checked=validateDerivedPreparedDescriptor.peek(prepared)??validateDerivedPreparedFields(prepared),
    retained=retainInheritanceChild(basis,'prepared',checked)
  if(basis.schemaVersion!==checked.schemaVersion||basis.encoding!==`native-mvu-schema-derived-basis-v${basis.schemaVersion}`)fail()
  validateDerivedBasisJoins(checked,source)
  validateDerivedPreparedDescriptor.remember(rawPrepared,checked)
  return retained
}
function validateDerivedBasisJoins(prepared:PreparedStorage,
  source:MvuDerivedSourceProof|MvuDerivedSourceProofV2|MvuDerivedSourceProofV3) {
  if(prepared.schemaVersion!==source.schemaVersion
    ||source.parentSessionId!==prepared.parentSessionId||source.childSessionId!==prepared.childSessionId
    ||source.expectedSeedLength!==prepared.seedLength||source.parentSourceSha256!==prepared.parentSourceSha256)fail()
  const original=referencesOpening(prepared)?prepared.prefix.originalImport:originalImportIdentity(prepared.prefix.original)
  if(!sameOriginalImport(source.originalImport,original))fail()
}
function readCompactBasis(raw:unknown,branch:{get(key:string):unknown}) {
  const {source:rawSource,...metadata}=raw as MvuSchemaDerivedBasisRecordV4
  const record=freezeMvuSchemaInheritanceData(metadata),ref=record.preparedRef
  exact(record,['schemaVersion','encoding','preparedRef','basisSha256'])
  exact(ref,['key','sha256'])
  const source=inheritanceFreezeV1(validateMvuDerivedSourceProofUnion(rawSource))
  if(record.encoding!=='native-mvu-schema-derived-basis-v4'||!hash(record.basisSha256)||source.schemaVersion===1
    ||ref.key!==mvuSchemaDerivedPreparedKey(source.childSessionId)||!hash(ref.sha256))fail()
  const stored=branch.get(ref.key) as PreparedStorage|undefined
  if(!stored||stored.schemaVersion===1||readMvuSchemaDerivedPreparedIdentity(stored)!==ref.sha256)fail()
  return {record,source,stored}
}

export function mvuSchemaJournalOwners(source:{parentSessionId:string;ancestors:readonly {parentSessionId:string}[]}) {
  return new Set([source.parentSessionId,...source.ancestors.map(row=>row.parentSessionId)])
}

/** Resolve a compact basis against the same branch view that supplied it. */
export function resolveMvuSchemaDerivedBasis(raw:unknown,branch:{get(key:string):unknown},status?:JournalStatus,
  published?:PublishedPrepared,readOpening?:MvuSchemaRetainedOpeningReader,recordOwner?:SchemaJournalRecordOwner):MvuSchemaDerivedBasis {
  if((raw as {schemaVersion?:unknown}|undefined)?.schemaVersion!==4)
    return validateMvuSchemaDerivedBasis(raw as MvuSchemaInlineDerivedBasis)
  const {record,source,stored}=readCompactBasis(raw,branch)
  const prepared=materializePrepared(stored,status,mvuSchemaJournalOwners(source.sourceInheritance),published,readOpening,
    record.preparedRef.sha256,recordOwner)
  if(prepared.schemaVersion===1)fail()
  validateDerivedBasisJoins(prepared,source)
  return Object.freeze({...record,prepared,source})
}

function readMvuSchemaDerivedPublication(raw:unknown,branch:{get(key:string):unknown}) {
  if((raw as {schemaVersion?:unknown}|undefined)?.schemaVersion===4) {
    const {record,source,stored}=readCompactBasis(raw,branch)
    const prepared=referencesJournal(stored)||hasPreparedBinding(stored)?stored:validateMvuSchemaDerivedPrepared(stored)
    validateDerivedBasisJoins(prepared,source)
    return {basisSha256:record.basisSha256,prepared,source}
  }
  return validateMvuSchemaDerivedBasis(raw as MvuSchemaInlineDerivedBasis)
}

/** A root already owns the live Journal and Opening at this cut. The donor
 * only supplies the committed cut identity and the retained input addresses. */
export function readMvuSchemaDerivedRootPublication(raw:unknown,branch:{get(key:string):unknown}) {
  if((raw as {schemaVersion?:unknown}|undefined)?.schemaVersion!==4)return
  const {record,source,stored}=readCompactBasis(raw,branch)
  if(stored.schemaVersion!==2||stored.parentInheritedEventCount!==0||!referencesOpening(stored))return
  validateDerivedBasisJoins(stored,source)
  return {basisSha256:record.basisSha256,preparedSha256:record.preparedRef.sha256,prepared:stored,source}
}

/** Scope/display only consume the basis and cut identities in their closed
 * branch view. They do not reopen the Journal's retained status addresses. */
export function readMvuSchemaDerivedPrefixIdentity(raw:unknown,branch:{get(key:string):unknown}) {
  const {basisSha256,prepared}=readMvuSchemaDerivedPublication(raw,branch)
  const {prefix,childSessionId}=prepared
  return {basisSha256,childSessionId,prefixSha256:prefix.prefixSha256,ownerSessionId:prefix.sessionId,
    nativeCut:prefix.journal.nativeCut,nativePrefixSha256:prefix.journal.nativePrefixSha256}
}

/** Project dependency edges from an actual Source-bound numerical publication. */
export function readMvuSchemaDerivedArchivePublication(raw:unknown,branch:{get(key:string):unknown},
  ref:TavernSourceFrozenRefV1,binding:TavernSourceInheritanceReadyBindingV1) {
  const {basisSha256,prepared,source}=readMvuSchemaDerivedPublication(raw,branch)
  if(prepared.schemaVersion===1||source.schemaVersion===1
    ||recordSha256(prepared.sourcePreparedRef)!==recordSha256(ref)
  )fail()
  const owner=source.sourceInheritance
  if((['preparedRef','applyIntentRef','commitRef','readyRef'] as const)
    .some(key=>owner[key].key!==binding[key].key||owner[key].sha256!==binding[key].sha256))fail()
  return {basisSha256,prepared}
}

/** The live reservation already owns the prepared row and the Source proof. */
export function createMvuSchemaDerivedBasis(prepared:MvuSchemaDerivedPreparedV2|MvuSchemaDerivedPreparedV3,
  source:MvuDerivedSourceProofV2|MvuDerivedSourceProofV3) {
  validateDerivedBasisJoins(prepared,source)
  const body={schemaVersion:4 as const,encoding:'native-mvu-schema-derived-basis-v4' as const,
    preparedRef:Object.freeze({key:mvuSchemaDerivedPreparedKey(prepared.childSessionId),sha256:prepared.preparedSha256}),
    source:inheritanceFreezeV1(source)}
  const record=Object.freeze({...body,basisSha256:recordSha256(body)})
  return {record,basis:Object.freeze({...record,prepared})}
}
type MvuSchemaGenesisBasis=Pick<MvuSchemaDerivedBasis,'basisSha256'>&{
  source:Pick<MvuSchemaDerivedBasis['source'],'childSourceSha256'>
  prepared:Pick<MvuSchemaDerivedPrepared,'childSessionId'|'preparedSha256'|'prefix'>
}
type GenesisPublicationBasis=Omit<MvuSchemaGenesisBasis,'prepared'>&{
  prepared:Pick<MvuSchemaGenesisBasis['prepared'],'childSessionId'|'preparedSha256'>&{
    prefix:Pick<MvuSchemaFrozenPrefix,'snapshot'>}
}
function mvuSchemaDerivedGenesisPublication(basis:GenesisPublicationBasis) {
  const prepared=basis.prepared,sid=prepared.childSessionId
  const sourceSha256=basis.source.childSourceSha256,parent=prepared.prefix.snapshot
  const eventId=recordSha256({encoding:'native-mvu-schema-derived-event-identity-v1',sessionId:sid,basisSha256:basis.basisSha256})
  const event=sealMvuSchemaStoryFact({schemaVersion:1 as const,encoding:'native-mvu-schema-derived-event-v1' as const,
    sessionId:sid,sourceSha256,revision:1 as const,eventId,basisSha256:basis.basisSha256,planSha256:prepared.preparedSha256,
    values:parent.values,valuesSha256:parent.valuesSha256,context:parent.context,contextSha256:recordSha256(parent.context),
    frontier:parent.schemaFrontier},'eventSha256')
  const head:MvuSchemaDerivedHeadV1={schemaVersion:1,encoding:'native-mvu-schema-derived-head-v1',sessionId:sid,
    sourceSha256,revision:1,eventId,eventSha256:event.eventSha256,planSha256:prepared.preparedSha256,
    basisSha256:basis.basisSha256,valuesSha256:parent.valuesSha256}
  // The derived root references the separately stored head, avoiding a circular
  // head/root digest while retaining the original author epoch and program.
  const {derived:_previousDerived,...originalRoot}=parent.root
  const root={...originalRoot,derived:{schemaVersion:1 as const,encoding:'native-mvu-schema-derived-root-v1' as const,
    eventId,eventSha256:event.eventSha256,headSha256:recordSha256(head),basisSha256:basis.basisSha256}}
  return {event,head,root}
}

/** Check the published root prefix identity using retained addresses. A denial
 * needs the genesis root and cut, without replaying its numerical Journal. */
export function readMvuSchemaDerivedRootDenialPublication(
  publication:NonNullable<ReturnType<typeof readMvuSchemaDerivedRootPublication>>,
  opening:ReturnType<ReadRetainedOpeningFacts>,
) {
  const {prepared,preparedSha256,basisSha256,source}=publication
  const {journal,prefixSha256,schemaVersion,encoding,...prefix}=restoreOpeningPrefix(prepared.prefix,()=>opening)
  if(schemaVersion!==2||encoding!=='native-mvu-schema-frozen-prefix-v2'||prefix.sessionId!==prepared.parentSessionId
    ||prefix.inheritedEventCount!==0||prefix.sourceSha256!==prepared.parentSourceSha256
    ||journal.sessionId!==prefix.sessionId||journal.nativeCut!==prepared.seedLength
    ||frozenPrefixV2Sha256(prefix,journal)!==prefixSha256)return
  validateMvuSchemaNumericalSnapshot(prefix.snapshot)
  return mvuSchemaDerivedGenesisPublication({basisSha256,source,prepared:{...prepared,preparedSha256,prefix}})
}

export function mvuSchemaDerivedGenesis(basis:MvuSchemaGenesisBasis,
  inheritedReady?:SchemaJournalReady):MvuSchemaDerivedGenesis {
  const prepared=basis.prepared,sid=prepared.childSessionId,parent=prepared.prefix.snapshot,
    sourceSha256=basis.source.childSourceSha256,{event,head,root}=mvuSchemaDerivedGenesisPublication(basis)
  const snapshot=validateMvuSchemaNumericalSnapshot(sealMvuSchemaStoryFact({schemaVersion:2 as const,
    encoding:'native-mvu-schema-state-snapshot-v2' as const,sessionId:sid,sourceSha256,root,currentHead:head,
    revision:1,headSha256:recordSha256(head),values:parent.values,valuesSha256:parent.valuesSha256,
    context:parent.context,schemaFrontier:parent.schemaFrontier},'stateSnapshotSha256'))
  // Genesis is a read container, not another persisted descriptor. Its validated
  // basis and numerical facts already own the immutable data and budgets.
  const genesis={sessionId:sid,basisKey:mvuSchemaDerivedBasisKey(sid),basisSha256:basis.basisSha256,
    original:prepared.prefix.original,inheritedCut:prepared.prefix.journal,
    event,head:Object.freeze(head),snapshot}
  // Only the current Derived read owner supplies this genuine Journal result.
  // It expires with the read container and cannot be recovered from its hashes.
  if(inheritedReady)Object.defineProperty(genesis,'inheritedReady',{value:inheritedReady})
  return Object.freeze(genesis)
}
