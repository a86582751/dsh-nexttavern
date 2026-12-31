/** Activation retains a detached execution history as immutable DATA. The
 * child's Native prefix and its current Source permission remain independent. */
import {recordSha256,sha256} from './roleplay-data.js'
import {createImmutableDescriptorValidator} from './roleplay-mvu-schema-descriptor-data.js'
import {freezeMvuSchemaStoryData,validateMvuSchemaNumericalSnapshot,sealMvuSchemaStoryFact}
  from './roleplay-mvu-schema-story-types.js'
import {schemaEpochExecution} from './roleplay-mvu-schema-journal.js'
import {validateSchemaGuestOutputForParsedProgramV4} from './tavern-mvu-schema-runner-v4.js'
import type {SchemaEpochRecord,SchemaExecutionBaseline,SchemaJournalRef}
  from './roleplay-mvu-schema-journal.js'
import type {SchemaFrozenOriginal,SchemaStorySourceFrame} from './roleplay-mvu-schema-source.js'
import type {MvuSchemaNumericalSnapshotV2} from './roleplay-mvu-schema-story-types.js'
import type {MvuSchemaOpeningActivationHeadV1,MvuSchemaStoryFrontier} from './roleplay-mvu-schema-story-types.js'
import type {MvuNativeOpeningReceipt} from './roleplay-mvu-initialization.js'
import type {MvuJsonObject} from './tavern-mvu-initvar.js'
import type {SchemaTraceStepRecord} from './roleplay-mvu-schema-executor-types.js'
import type {MvuScopeReadObjectV2} from './tavern-mvu-scope-view-v2.js'
import type {OpeningVariantContinuationV1} from './roleplay-opening-variant-continuation.js'
import type {OpeningVariantMessageV1} from './roleplay-opening-variant-types.js'
import type {OpeningSource} from './roleplay-opening-selection.js'
import type {OpeningVariantActivationHandoff,OpeningVariantMutationResult,OpeningVariantNavigation,OpeningVariantPrepared}
  from './roleplay-opening-variants.js'
import type {Session} from 'dsh-nexttavern-native-session'
import type {NativeProgrammaticOpeningAgentV1} from 'dsh-nexttavern-native-agent-loop'
import type {StoredBranchOperation} from './roleplay-branch-routes-types.js'
import {validateOpeningVariantSet} from './roleplay-opening-variant-types.js'
import type {OpeningVariantSetV1} from './roleplay-opening-variant-types.js'

export interface OpeningVariantDonorV1 {
  readonly schemaVersion:1
  readonly encoding:'native-opening-variant-donor-v1'
  readonly sessionId:string
  readonly nativeCut:number
  readonly original:SchemaFrozenOriginal
  readonly snapshot:MvuSchemaNumericalSnapshotV2
  readonly epoch:SchemaEpochRecord
  readonly prefix:readonly SchemaTraceStepRecord[]
  readonly scopeObjects:readonly MvuScopeReadObjectV2[]
  readonly material:SchemaStorySourceFrame['material']
  readonly donorSha256:string
}
export interface OpeningVariantActivationPacketV1 {
  readonly schemaVersion:1
  readonly encoding:'native-opening-variant-activation-packet-v1'
  readonly parentSessionId:string
  readonly operationId:string
  readonly operationSha256:string
  readonly source:OpeningSource
  readonly opening:OpeningVariantMessageV1
  readonly setRef:SchemaJournalRef
  readonly activeVariantId:string
  readonly candidateIndex:number
  readonly renderedText:string
  readonly renderedSha256:string
  readonly continuationRef:SchemaJournalRef|null
  readonly model:{readonly provider:string;readonly model:string;readonly reasoningEffort?:string}
  readonly packetSha256:string
}
export interface PlainOpeningVariantActivationPacketV2 extends Omit<OpeningVariantActivationPacketV1,
  'schemaVersion'|'encoding'|'setRef'|'activeVariantId'|'continuationRef'> {
  readonly schemaVersion:2
  readonly encoding:'native-plain-opening-variant-activation-packet-v2'
  readonly requestSha256:string
  readonly changed:boolean
  readonly continuationRef:null
}
type ActivationPacket=OpeningVariantActivationPacketV1|PlainOpeningVariantActivationPacketV2
type ActivationIdentity=Pick<OpeningVariantActivationHandoff['operation'],'sessionId'|'operationId'|'operationSha256'>
type ActivationHandoff=Omit<OpeningVariantActivationHandoff,'operation'>&{readonly operation:ActivationIdentity}
export type OpeningVariantParentAuthorization=(phase?:'reserved')=>Promise<void>
export interface OpeningVariantActivationEventV1 {
  readonly schemaVersion:1
  readonly encoding:'native-opening-variant-activation-event-v1'
  readonly sessionId:string
  readonly parentSessionId:string
  readonly operationId:string
  readonly packetRef:SchemaJournalRef
  readonly continuationRef:SchemaJournalRef
  readonly sourceSha256:string
  readonly realmEpoch:string
  readonly programSha256:string
  readonly eventId:string
  readonly native:MvuNativeOpeningReceipt
  readonly values:MvuJsonObject
  readonly valuesSha256:string
  readonly context:MvuJsonObject
  readonly frontier:MvuSchemaStoryFrontier
  readonly eventSha256:string
}
export interface OpeningVariantActivationSeedV1 {
  readonly schemaVersion:1
  readonly encoding:'native-opening-variant-activation-seed-v1'
  readonly sessionId:string
  readonly parentSessionId:string
  readonly operationId:string
  readonly packetRef:SchemaJournalRef
  readonly event:OpeningVariantActivationEventV1
  readonly head:MvuSchemaOpeningActivationHeadV1
  readonly snapshot:MvuSchemaNumericalSnapshotV2
  readonly seedSha256:string
}
export const openingVariantActivationPacketKey=(sid:string,id:string)=>`${sid}__opening-variant-activation-packet-${id}`
export const openingVariantActivationSeedKey=(sid:string)=>`${sid}__opening-variant-activation-seed`
export const openingVariantArchiveKey=(sid:string)=>`${sid}__opening-variant-archive`
export interface OpeningVariantArchiveV1 {
  readonly schemaVersion:1
  readonly encoding:'native-opening-variant-archive-v1'
  readonly sessionId:string
  readonly records:readonly {readonly ref:SchemaJournalRef;readonly value:unknown}[]
  readonly archiveSha256:string
}
const validateArchive=createImmutableDescriptorValidator((input:OpeningVariantArchiveV1)=>{
  const archive=freezeMvuSchemaStoryData(input),{archiveSha256,...body}=archive
  if(archive.schemaVersion!==1||archive.encoding!=='native-opening-variant-archive-v1'
    ||recordSha256(body)!==archiveSha256)fail()
  return archive
})
/** Each subject owns either live addresses or its retained immutable DATA.
 * Ancestor live tables are never a fallback for a missing retained fact. */
export function createOpeningVariantDataReader(read:(key:string)=>unknown,
  inherited?:(sid:string,key:string)=>unknown) {
  const indexes=new WeakMap<object,ReadonlyMap<string,unknown>>()
  return (sid:string,key:string):unknown=>{
    if(key.startsWith(sid+'__'))return read(key)
    const raw=read(openingVariantArchiveKey(sid))
    if(raw!==undefined) {
      let index=indexes.get(raw as object)
      if(!index) {
        const archive=validateArchive(raw as OpeningVariantArchiveV1)
        if(archive.sessionId!==sid)fail()
        index=new Map(archive.records.map(row=>[row.ref.key,row.value]))
        indexes.set(raw as object,index)
      }
      if(index.has(key))return index.get(key)
    }
    return inherited?.(sid,key)
  }
}
export const openingVariantActivationEventKey=(sid:string)=>`${sid}__mvu-state-opening-variant-activation-event`
export const openingVariantForkOperationId=(sid:string,id:string)=>'opening-variant-'+recordSha256({sessionId:sid,operationId:id})
export interface OpeningVariantForkReservation {
  readonly sourceSessionId:string
  readonly childSessionId:string
  readonly seedLength:0
  readonly workspaceId:string|null
}
interface OpeningVariantActivationIntentV1 {
  readonly schemaVersion:1
  readonly encoding:'native-opening-variant-activation-intent-v1'
  readonly parentSessionId:string
  readonly operationId:string
  readonly packetRef:SchemaJournalRef
  readonly reservation:OpeningVariantForkReservation|null
  readonly phase:'prepared'|'reserved'|'source-prepared'|'native-committed'|'completed'
  readonly nativeTurn:number|null
  readonly seedRef:SchemaJournalRef|null
  readonly swipe?:OpeningVariantNavigation['swipe']
  readonly intentSha256:string
}
interface ActivationCoordinatorDependencies {
  branch:{get(key:string):unknown;put(key:string,value:unknown):Promise<unknown>}
  withLock<T>(key:string,action:()=>Promise<T>):Promise<T>
  forkBeforeFirst(request:{sessionId:string;resume?:OpeningVariantForkReservation},
    beforePublish:(reservation:OpeningVariantForkReservation)=>Promise<void>):PromiseLike<{sessionId:string}>
  resolve(sid:string):Promise<{session:Session;agent:NativeProgrammaticOpeningAgentV1}|undefined>
  prepareSource(operation:StoredBranchOperation,reservation:OpeningVariantForkReservation):Promise<void>
  bootstrap(operation:StoredBranchOperation,child:Session,packet:ActivationPacket):Promise<void>
  bootstrapped(sessionId:string):boolean
  readNativeReceipt(packet:OpeningVariantActivationPacketV1,child:Session,turn:number):MvuNativeOpeningReceipt
  publishChild(packetRef:SchemaJournalRef,packet:OpeningVariantActivationPacketV1,child:Session,
    native:MvuNativeOpeningReceipt,checkReservation:()=>void):Promise<OpeningVariantActivationSeedV1>
  requiresBrowserSource(sessionId:string,index:number):Promise<boolean>
  initializeOriginal(packet:ActivationPacket,child:Session):Promise<{
    readonly nativeTurn:number;readonly intentRef:SchemaJournalRef;readonly swipe:NonNullable<OpeningVariantNavigation['swipe']>}>
  publishNavigation(operation:StoredBranchOperation,child:Session):Promise<void>
  reservationCurrent(reservation:OpeningVariantForkReservation,operationId:string):boolean
}
function fail():never {throw Error('OPENING_VARIANT_CONTINUATION_UNPROVEN')}
export const validateOpeningVariantDonor=createImmutableDescriptorValidator((input:OpeningVariantDonorV1)=>{
  const donor=freezeMvuSchemaStoryData(input),{donorSha256,...body}=donor
  if(donor.schemaVersion!==1||donor.encoding!=='native-opening-variant-donor-v1'
    ||recordSha256(body)!==donorSha256||donor.epoch.sessionId!==donor.original.sessionId
    ||donor.epoch.realmEpoch!==donor.original.realmEpoch||!donor.prefix.length
    ||donor.snapshot.sessionId!==donor.sessionId)fail()
  return donor
})
const validateContinuation=createImmutableDescriptorValidator((input:OpeningVariantContinuationV1)=>{
  const continuation=freezeMvuSchemaStoryData(input),{sha256,...body}=continuation
  if(continuation.schemaVersion!==1||continuation.encoding!=='opening-variant-continuation-v1'
    ||recordSha256(body)!==sha256)fail()
  return continuation
})
export const validateOpeningVariantActivationPacket=createImmutableDescriptorValidator((input:OpeningVariantActivationPacketV1)=>{
  const packet=freezeMvuSchemaStoryData(input),{packetSha256,...body}=packet
  if(packet.schemaVersion!==1||packet.encoding!=='native-opening-variant-activation-packet-v1'
    ||recordSha256(body)!==packetSha256||packet.parentSessionId!==packet.source.sessionId
    ||sha256(packet.renderedText)!==packet.renderedSha256)fail()
  return packet
})
const validatePlainOpeningVariantPacket=createImmutableDescriptorValidator((input:PlainOpeningVariantActivationPacketV2)=>{
  const packet=freezeMvuSchemaStoryData(input),{packetSha256,...body}=packet
  if(packet.schemaVersion!==2||packet.encoding!=='native-plain-opening-variant-activation-packet-v2'
    ||typeof packet.changed!=='boolean'||!/^[a-f0-9]{64}$/.test(packet.requestSha256)||packet.continuationRef!==null
    ||recordSha256(body)!==packetSha256||packet.parentSessionId!==packet.source.sessionId
    ||sha256(packet.renderedText)!==packet.renderedSha256)fail()
  return packet
})
const validateActivationPacket=(input:ActivationPacket)=>
  input.schemaVersion===2?validatePlainOpeningVariantPacket(input):validateOpeningVariantActivationPacket(input)
export const validateOpeningVariantActivationSeed=createImmutableDescriptorValidator((input:OpeningVariantActivationSeedV1)=>{
  const seed=freezeMvuSchemaStoryData(input),{seedSha256,...body}=seed,
    event=seed.event,{eventSha256,...eventBody}=event,snapshot=validateMvuSchemaNumericalSnapshot(seed.snapshot)
  if(seed.schemaVersion!==1||seed.encoding!=='native-opening-variant-activation-seed-v1'
    ||recordSha256(body)!==seedSha256||event.schemaVersion!==1
    ||event.encoding!=='native-opening-variant-activation-event-v1'||recordSha256(eventBody)!==eventSha256
    ||event.sessionId!==seed.sessionId||snapshot.sessionId!==seed.sessionId
    ||event.parentSessionId!==seed.parentSessionId||event.operationId!==seed.operationId
    ||event.native.sessionId!==seed.sessionId||event.native.flushed!==true
    ||recordSha256(seed.head)!==snapshot.headSha256||recordSha256(event.values)!==event.valuesSha256
    ||recordSha256(seed.head)!==recordSha256(snapshot.currentHead)
    ||seed.head.eventId!==event.eventId||seed.head.eventSha256!==eventSha256
    ||seed.head.valuesSha256!==event.valuesSha256||snapshot.valuesSha256!==event.valuesSha256
    ||recordSha256(snapshot.context)!==recordSha256(event.context)
    ||recordSha256(event.frontier)!==recordSha256(snapshot.schemaFrontier))fail()
  return seed
})

/** Frozen-prefix callers supply their own tracked archive reader. Reading the
 * same immutable facts through it enrolls donor dependencies in later forks. */
export function createOpeningVariantContinuationReader(read:(key:string)=>unknown) {
  const baselines=new WeakMap<OpeningVariantContinuationV1,SchemaExecutionBaseline>(),
    facts=new WeakMap<object,{sha256:string;value:object}>()
  function datum<T extends object>(raw:T,validate:(input:T)=>T) {
    if(!raw||typeof raw!=='object')fail()
    const known=facts.get(raw)
    if(known)return known as {sha256:string;value:T}
    // These owner-written addresses are immutable. A new Domain value object
    // receives a fresh admission, while repeated reads share the owned clone.
    const admitted={sha256:recordSha256(raw),value:validate(raw)}
    facts.set(raw,admitted)
    return admitted
  }
  function fact<T extends object>(ref:SchemaJournalRef,validate:(input:T)=>T):T {
    const admitted=datum(read(ref.key) as T,validate)
    if(admitted.sha256!==ref.sha256)fail()
    return admitted.value
  }
  function capture(ref:SchemaJournalRef) {
    const continuation=fact(ref,validateContinuation),donor=fact(continuation.donorRef,validateOpeningVariantDonor)
    let baseline=baselines.get(continuation)
    if(!baseline) {
      const {frameSha256,...receipt}=continuation.record,
        frame={...continuation.requested.frame,material:donor.material},
        step:SchemaTraceStepRecord={...receipt,frame},previous=donor.prefix.at(-1)!,
        {stepSha256,...stepBody}=step,execution=schemaEpochExecution(donor.epoch)
      if(step.eventId!==continuation.requested.eventId||frameSha256!==recordSha256(frame)
        ||step.ordinal!==donor.prefix.length+1||step.previousStepSha256!==previous.stepSha256
        ||recordSha256(stepBody)!==stepSha256||step.output.kind!=='accepted'
        ||step.frame.input.phase!=='external-pack-replacement')fail()
      validateSchemaGuestOutputForParsedProgramV4(step.output,execution.program,step.frame.input)
      const objects=new Map<string,MvuScopeReadObjectV2>()
      for(const object of [...donor.scopeObjects,...continuation.scopeObjects]) {
        const ref=object.ref,key=JSON.stringify([ref.ownerSessionId,ref.key,ref.sha256])
        if(!objects.has(key))objects.set(key,object)
      }
      const prefix=Object.freeze([...donor.prefix,step]),ids=new Set(prefix.map(row=>row.eventId))
      baseline=Object.freeze({ref,epoch:donor.epoch,length:prefix.length,tailSha256:stepSha256,
        scopeObjects:Object.freeze([...objects.values()]),hasEvent:(id:string)=>ids.has(id),materialize:()=>prefix})
      baselines.set(continuation,baseline)
    }
    return {donor,continuation,baseline}
  }
  function readSeed(sid:string,selected?:SchemaJournalRef) {
    const key=openingVariantActivationSeedKey(sid),raw=read(key)
    if(raw===undefined)return
    const admitted=datum(raw as OpeningVariantActivationSeedV1,validateOpeningVariantActivationSeed),seed=admitted.value
    if(seed.sessionId!==sid||selected&&(selected.key!==key||selected.sha256!==admitted.sha256))fail()
    const packet=fact(seed.packetRef,validateOpeningVariantActivationPacket),
      continuation=capture(seed.event.continuationRef)
    if(packet.parentSessionId!==seed.parentSessionId||packet.operationId!==seed.operationId
      ||recordSha256(packet.continuationRef)!==recordSha256(seed.event.continuationRef)
      ||seed.head.planSha256!==packet.packetSha256||seed.event.realmEpoch!==continuation.donor.epoch.realmEpoch
      ||seed.event.native.renderedSha256!==packet.renderedSha256)fail()
    return {seed,packet,...continuation,ref:{key,sha256:admitted.sha256}}
  }
  function captureSet(ref:SchemaJournalRef) {
    const records=new Map<string,{ref:SchemaJournalRef;value:unknown}>()
    function retain<T extends object>(selected:SchemaJournalRef,validate:(raw:T)=>T):T {
      const identity=JSON.stringify([selected.key,selected.sha256]),known=records.get(identity)
      if(known)return known.value as T
      const value=fact(selected,validate)
      records.set(identity,{ref:selected,value})
      return value
    }
    const set=retain<OpeningVariantSetV1>(ref,validateOpeningVariantSet)
    for(const entry of set.entries)if(entry.continuation) {
      const continuation=retain(entry.continuation,validateContinuation)
      retain(continuation.donorRef,validateOpeningVariantDonor)
    }
    return {set,records:[...records.values()]}
  }
  return {capture,captureSet,readSeed,resolve:(ref:SchemaJournalRef)=>capture(ref).baseline}
}

/** The parent Bank hands off before this coordinator starts. Each durable
 * phase keeps the same child identity through lost Native or Domain ACKs. */
export function createOpeningVariantActivation(deps:ActivationCoordinatorDependencies) {
  const intentKey=(sid:string,id:string)=>`${sid}__opening-variant-activation-intent-${id}`
  const operationKey=(id:string)=>`fork-op-${id}`
  const pendingSources=new Map<string,{
    readonly sourceSessionId:string;readonly index:number;readonly pending:true;readonly signal?:AbortSignal;current():boolean
  }>()
  async function put(key:string,value:unknown) {
    try {await deps.branch.put(key,value)}catch { /* Confirm the exact owner output after an ACK loss. */ }
    if(recordSha256(deps.branch.get(key))!==recordSha256(value))throw Error('OPENING_VARIANT_ACTIVATION_WRITE_UNKNOWN')
  }
  function readIntent(key:string):OpeningVariantActivationIntentV1|undefined {
    const raw=deps.branch.get(key)
    if(raw===undefined)return
    const intent=freezeMvuSchemaStoryData(raw as OpeningVariantActivationIntentV1),{intentSha256,...body}=intent
    if(intent.schemaVersion!==1||intent.encoding!=='native-opening-variant-activation-intent-v1'
      ||recordSha256(body)!==intentSha256)throw Error('OPENING_VARIANT_ACTIVATION_INTENT_UNPROVEN')
    return intent
  }
  function preparedOpening(intent:OpeningVariantActivationIntentV1,packet:ActivationPacket)
    :OpeningVariantPrepared {
    return {kind:'prepared',operationId:packet.operationId,childSessionId:intent.reservation!.childSessionId,index:packet.candidateIndex}
  }
  function readPrepared(operation:ActivationIdentity):OpeningVariantPrepared|undefined {
    const intent=readIntent(intentKey(operation.sessionId,operation.operationId))
    if(intent?.phase!=='source-prepared'||!intent.reservation)return
    const packet=validateActivationPacket(deps.branch.get(intent.packetRef.key) as ActivationPacket)
    if(recordSha256(packet)!==intent.packetRef.sha256||packet.operationSha256!==operation.operationSha256
      ||packet.continuationRef!==null)throw Error('OPENING_VARIANT_ACTIVATION_PACKET_UNPROVEN')
    return preparedOpening(intent,packet)
  }
  const plainHandoff=(packet:PlainOpeningVariantActivationPacketV2):ActivationHandoff=>{
    const {parentSessionId:sessionId,operationId,operationSha256}=packet
    return {kind:'activation-prepared',operation:{sessionId,operationId,operationSha256},
      packetRef:{key:openingVariantActivationPacketKey(sessionId,operationId),sha256:recordSha256(packet)},replayed:false}
  }
  function readPlainPacket(sessionId:string,operationId:string) {
    const raw=deps.branch.get(openingVariantActivationPacketKey(sessionId,operationId)) as ActivationPacket|undefined
    if(raw?.schemaVersion!==2)return
    const packet=validatePlainOpeningVariantPacket(raw)
    if(packet.parentSessionId!==sessionId||packet.operationId!==operationId)fail()
    return packet
  }
  async function registerPlainPacket(packet:PlainOpeningVariantActivationPacketV2,beforeRetain:()=>void):Promise<ActivationHandoff> {
    const handoff=plainHandoff(packet)
    return deps.withLock(handoff.packetRef.key,async()=>{
      const saved=readPlainPacket(packet.parentSessionId,packet.operationId)
      if(saved){
        if(saved.requestSha256!==packet.requestSha256)throw Error('OPENING_VARIANT_OPERATION_CONFLICT')
        return {...plainHandoff(saved),replayed:true}
      }
      if(deps.branch.get(handoff.packetRef.key)!==undefined)throw Error('OPENING_VARIANT_OPERATION_CONFLICT')
      beforeRetain()
      await put(handoff.packetRef.key,validatePlainOpeningVariantPacket(packet))
      return handoff
    })
  }
  function completedNavigation(intent:OpeningVariantActivationIntentV1,forkId:string,
    packet:ActivationPacket):OpeningVariantNavigation {
    const reservation=intent.reservation
    if(!reservation||!intent.seedRef||recordSha256(deps.branch.get(intent.seedRef.key))!==intent.seedRef.sha256)
      throw Error('OPENING_VARIANT_ACTIVATION_COMPLETION_UNPROVEN')
    if(packet.schemaVersion===2) {
      // Confirmation restores the durable acknowledgement even when the
      // destination has not been opened since process restart.
      const branch=deps.branch.get(operationKey(forkId)) as StoredBranchOperation|undefined
      if(branch?.operationId!==forkId||branch.state!=='ready'||!branch.consumed
        ||branch.anchor.sourceSessionId!==reservation.sourceSessionId
        ||branch.childSessionId!==reservation.childSessionId)
        throw Error('OPENING_VARIANT_ACTIVATION_COMPLETION_UNPROVEN')
    }else if(!deps.reservationCurrent(reservation,forkId))throw Error('OPENING_VARIANT_ACTIVATION_COMPLETION_UNPROVEN')
    return {sessionId:reservation.childSessionId,...intent.swipe?{swipe:intent.swipe}:{}}
  }
  function confirmPlain(packet:PlainOpeningVariantActivationPacketV2):OpeningVariantMutationResult|undefined {
    const operationId=packet.operationId
    if(!packet.changed)return {kind:'committed',operationId,replayed:true,changed:false}
    const handoff=plainHandoff(packet),intent=readIntent(intentKey(packet.parentSessionId,packet.operationId))
    if(!intent)return
    if(recordSha256(intent.packetRef)!==recordSha256(handoff.packetRef))fail()
    if(intent.phase==='completed')return {kind:'committed',operationId,replayed:true,changed:true,
      navigation:completedNavigation(intent,openingVariantForkOperationId(packet.parentSessionId,operationId),packet)}
    if(intent.phase==='source-prepared')return preparedOpening(intent,packet)
  }
  async function activate(handoff:ActivationHandoff,authorizeParent:OpeningVariantParentAuthorization,
    signal?:AbortSignal,resumeSource=false) {
    const {operation,packetRef}=handoff,key=intentKey(operation.sessionId,operation.operationId),
      forkId=openingVariantForkOperationId(operation.sessionId,operation.operationId)
    return deps.withLock(`opening-variant:${operation.sessionId}:${operation.operationId}`,async()=>{
      await authorizeParent()
      const packet=validateActivationPacket(deps.branch.get(packetRef.key) as ActivationPacket)
      if(recordSha256(packet)!==packetRef.sha256||packet.operationSha256!==operation.operationSha256)
        throw Error('OPENING_VARIANT_ACTIVATION_PACKET_UNPROVEN')
      let intent=readIntent(key)
      if(intent&&recordSha256(intent.packetRef)!==recordSha256(packetRef))throw Error('OPENING_VARIANT_ACTIVATION_PACKET_CHANGED')
      if(!intent) {
        intent=sealMvuSchemaStoryFact({schemaVersion:1 as const,encoding:'native-opening-variant-activation-intent-v1' as const,
          parentSessionId:operation.sessionId,operationId:operation.operationId,packetRef,reservation:null,
          phase:'prepared' as const,nativeTurn:null,seedRef:null},'intentSha256')
        await put(key,intent)
      }
      if(intent.phase==='completed')return completedNavigation(intent,forkId,packet)
      const parent=await deps.resolve(packet.parentSessionId)
      if(!parent)throw Error('OPENING_VARIANT_PARENT_UNAVAILABLE')
      const original=parent.session.snapshotEvents()[packet.opening.nativeSeq]
      if(original?.type!=='assistant/message'||original.data.message.id!==packet.opening.messageId
        ||recordSha256(original.data.message)!==packet.opening.messageVersionSha256)
        throw Error('OPENING_VARIANT_OPENING_UNPROVEN')
      let branch=deps.branch.get(operationKey(forkId)) as StoredBranchOperation|undefined
      if(!branch) {
        if(!packet.source.transactionId)throw Error('OPENING_VARIANT_SOURCE_UNPROVEN')
        branch={schemaVersion:2,operationId:forkId,kind:'opening-variant',promptText:'',
          ...packet.continuationRef===null?{carryOpeningChat:true as const}:{},
          anchor:{sourceSessionId:packet.parentSessionId,sourceAssistantMessageId:packet.opening.messageId,
            sourceAssistantSeq:packet.opening.nativeSeq,sourceAssistantTurn:original.data.turn,
            sourceTurn:original.data.turn,previousTurnEndSeq:null,nativeForkBeforeFirst:true,expectedSeedLength:0,
            promptText:'',openingOnly:true,openingSource:{schemaVersion:1,importId:packet.source.importId,
              normalizedSha256:packet.source.normalizedSha256,transactionId:packet.source.transactionId,
              renderedSha256:sha256(original.data.message.content.filter(block=>block.type==='text').map(block=>block.text).join(''))}},
          state:'prepared',consumed:false,createdAt:Date.now(),expiresAt:Number.MAX_SAFE_INTEGER}
        await put(operationKey(forkId),branch)
      }
      // Browser handoff happens after Native publication and Source bootstrap.
      // Reuse the live reservation for confirmation; a cold resume still goes
      // through the Native reservation callback and the Source recovery path.
      const preparedReservation=intent.phase==='source-prepared'?intent.reservation:null
      const live=preparedReservation&&branch.state==='preparing-opening-variant'
        &&branch.reservedChildSessionId===preparedReservation.childSessionId
        &&deps.bootstrapped(preparedReservation.childSessionId)&&deps.reservationCurrent(preparedReservation,forkId)
        ?await deps.resolve(preparedReservation.childSessionId):undefined
      let actual=live
      if(!actual) {
        const created=await deps.forkBeforeFirst({sessionId:packet.parentSessionId,
          ...(intent.reservation?{resume:intent.reservation}:{})},async reservation=>{
          await authorizeParent()
          if(intent!.reservation&&recordSha256(intent!.reservation)!==recordSha256(reservation))
            throw Error('OPENING_VARIANT_RESERVATION_CHANGED')
          // Fix child/workspace before any Source await. A failed reservation
          // resumes this address even when Native has not published a child yet.
          if(!intent!.reservation) {
            const {intentSha256:_prior,...body}=intent!
            intent=sealMvuSchemaStoryFact({...body,reservation,phase:'reserved' as const},'intentSha256')
            await put(key,intent)
          }
          branch={...branch!,reservedChildSessionId:reservation.childSessionId,state:'preparing-opening-variant'}
          await put(operationKey(forkId),branch)
          await deps.prepareSource(branch,reservation)
        })
        if(created.sessionId!==intent.reservation?.childSessionId)throw Error('OPENING_VARIANT_RESERVATION_CHANGED')
        actual=await deps.resolve(created.sessionId)
      }
      const reservation=intent.reservation
      if(!reservation||!actual||actual.session.id!==reservation.childSessionId
        ||actual.session.header.parentSession!==packet.parentSessionId||actual.session.inheritedEventCount!==0)
        throw Error('OPENING_VARIANT_CHILD_UNAVAILABLE')
      const childOperation=branch
      const childSession=actual.session
      if(!live)await deps.bootstrap(childOperation,childSession,packet)
      const checkReservation=()=>{
        if(!deps.reservationCurrent(reservation,forkId))throw Error('OPENING_VARIANT_RESERVATION_CHANGED')
      }
      checkReservation();await authorizeParent('reserved')
      const complete=async(nativeTurn:number,seedRef:SchemaJournalRef,swipe?:OpeningVariantNavigation['swipe'])=>{
        await authorizeParent('reserved');checkReservation()
        await deps.publishNavigation(childOperation,childSession)
        const {intentSha256:_committed,...committedBody}=intent!
        intent=sealMvuSchemaStoryFact({...committedBody,phase:'completed' as const,nativeTurn,seedRef,
          ...swipe?{swipe}:{}},'intentSha256')
        await put(key,intent)
        return {sessionId:childSession.id,...swipe?{swipe}:{}}
      }
      if(!packet.continuationRef) {
        if(intent.phase!=='source-prepared') {
          if(!await deps.requiresBrowserSource(childSession.id,packet.candidateIndex)) {
            const initialized=await deps.initializeOriginal(packet,childSession)
            return complete(initialized.nativeTurn,initialized.intentRef,initialized.swipe)
          }
          const {intentSha256:_reserved,...reservedBody}=intent
          intent=sealMvuSchemaStoryFact({...reservedBody,phase:'source-prepared' as const},'intentSha256')
          await put(key,intent)
          return preparedOpening(intent,packet)
        }
        if(!resumeSource)return preparedOpening(intent,packet)
        const sid=childSession.id
        const source={sourceSessionId:packet.parentSessionId,index:packet.candidateIndex,pending:true as const,signal,
          current:()=>pendingSources.get(sid)===source&&!signal?.aborted&&deps.reservationCurrent(reservation,forkId)}
        pendingSources.set(sid,source)
        try {
          const initialized=await deps.initializeOriginal(packet,childSession)
          return await complete(initialized.nativeTurn,initialized.intentRef,initialized.swipe)
        }finally{pendingSources.delete(sid)}
      }
      const literal={operationId:packet.operationId,messageId:`opening-variant-${packet.operationId}`,text:packet.renderedText,
        source:{kind:'programmatic' as const,schemaVersion:1 as const,producer:'dsh-nexttavern',
          origin:`card-opening:${packet.source.importId}`,operationId:packet.operationId}},
        lookup=await actual.agent.lookupProgrammaticAssistantCommit(literal)
      let turn:number
      if(lookup.status==='committed')turn=lookup.turn
      else {
        if(lookup.status!=='absent')throw Error('OPENING_VARIANT_NATIVE_PENDING')
        const committed=await actual.agent.commitProgrammaticAssistant(literal)
        if(committed.kind!=='committed')throw Error('OPENING_VARIANT_NATIVE_PENDING')
        turn=committed.turn
      }
      const {intentSha256:_prior,...body}=intent
      intent=sealMvuSchemaStoryFact({...body,phase:'native-committed' as const,nativeTurn:turn},'intentSha256')
      await put(key,intent)
      const native=deps.readNativeReceipt(packet,childSession,turn)
      checkReservation();await authorizeParent('reserved')
      const seed=await deps.publishChild(packetRef,packet,childSession,native,checkReservation)
      return complete(turn,{key:openingVariantActivationSeedKey(childSession.id),sha256:recordSha256(seed)})
    })
  }
  return {activate,readPrepared,registerPlainPacket,readPlainPacket,plainHandoff,confirmPlain,
    capturePendingSource:(sid:string)=>pendingSources.get(sid)}
}
