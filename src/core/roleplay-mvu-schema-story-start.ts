/** A Native maintenance update starts under its real running Work. This DATA
 * identifies that one computation without manufacturing a completed receipt. */
import {recordSha256,sha256} from './roleplay-data.js'
import {schemaRecordSha256} from './tavern-mvu-schema-data.js'
import {freezeMvuSchemaStoryData,validateMvuSchemaNumericalSnapshot} from './roleplay-mvu-schema-story-types.js'
import {validateSchemaStorySourceFrame} from './roleplay-mvu-schema-source.js'
import {schemaEpochKey,sameSchemaMaterial,validateSchemaSourceCut,type SchemaJournalRecordOwner} from './roleplay-mvu-schema-journal.js'
import {validateMvuScopeReadRefV2} from './tavern-mvu-scope-view-v2.js'
import {createImmutableDescriptorValidator} from './roleplay-mvu-schema-descriptor-data.js'
import type {MvuSchemaStoryPlanV13,MvuSchemaStoryEventV2,MvuSchemaStoryRevisionPlanV14,MvuSchemaStoryRevisionEventV2}
  from './roleplay-mvu-schema-story-types.js'
import type {MvuSchemaPlayerPlanV1,MvuSchemaPlayerEventV1,MvuSchemaPlayerRevisionPlanV1,MvuSchemaPlayerRevisionEventV1}
  from './roleplay-mvu-schema-player-types.js'
import type {RoleplaySchemaStoryWorkV1} from './roleplay-input-preparation.js'

export interface MvuSchemaStoryStartV1 extends Omit<MvuSchemaStoryPlanV13,
  'schemaVersion'|'encoding'|'scope'|'candidate'|'planSha256'|'executionStart'|'maintenance'> {
  readonly schemaVersion:1
  readonly encoding:'native-mvu-196-story-start-v1'
  readonly work:RoleplaySchemaStoryWorkV1
  readonly startSha256:string
}

export const mvuSchemaStoryStartKey=(sessionId:string,preparationId:string,canonicalSeq:number)=>
  `${sessionId}__mvu-schema-maintenance-start-${preparationId}-${canonicalSeq}`

type StoredPlan=MvuSchemaStoryStartV1|MvuSchemaPlayerPlanV1|MvuSchemaStoryRevisionPlanV14|MvuSchemaPlayerRevisionPlanV1
type StoredEvent=MvuSchemaStoryEventV2|MvuSchemaPlayerEventV1|MvuSchemaStoryRevisionEventV2|MvuSchemaPlayerRevisionEventV1

// Only the physical row replaces material. Story, manual player writes and
// edited suffixes keep their full logical plans, events and public digests.
const epochMaterial=Object.freeze({schemaVersion:1,encoding:'native-mvu-schema-epoch-material-v1'} as const)
export function createMvuSchemaStoryStorage(journal:SchemaJournalRecordOwner) {
  // A cold prefix owns its own epoch. Resolve through the selected table even
  // on a hit so an old live publication can never fill a missing child row.
  const opened=new WeakMap<object,{epoch:object;row:unknown}>()
  // The scoped JSON table may keep only a WeakRef to the compressed row.
  // A publisher holding its projection across an await must keep that exact row
  // alive too. Both sides become collectible once neither has a live reader.
  const backingRows=new WeakMap<object,object>()
  return function project(value:unknown,status:{get(key:string):unknown},writing=false) {
    const row=value as StoredPlan|StoredEvent|undefined
    let input:StoredPlan|MvuSchemaStoryPlanV13
    switch(row?.encoding) {
      case 'native-mvu-196-story-start-v1':
      case 'native-mvu-schema-player-plan-v10-scope-ref-v2':
      case 'native-mvu-196-story-revision-plan-v1':
      case 'native-mvu-schema-player-revision-plan-v1':
        input=row
        break
      case 'native-mvu-schema-story-event-v2':
      case 'native-mvu-schema-player-event-v1':
      case 'native-mvu-schema-story-revision-event-v2':
      case 'native-mvu-schema-player-revision-event-v1':
        input=row.plan
        break
      default:return value
    }
    if(!input)return value
    const frame=input.currentFrame,material=frame?.material
    if(!writing&&material?.encoding!==epochMaterial.encoding)return value
    const reference=input.epoch
    // Derived sessions and opening variants can replay a donor's epoch from
    // their closed genesis. They own no such live row, so keep their frame.
    if(reference.key!==schemaEpochKey(frame.sessionId,input.realmEpoch)) {
      if(writing)return value
      throw Error('SCHEMA_STORY_EPOCH_UNPROVEN')
    }
    const epoch=journal.read(reference.key,status.get(reference.key))
    if(!epoch||!('server' in epoch)||epoch.recordSha256!==reference.sha256)
      throw Error('SCHEMA_STORY_EPOCH_UNPROVEN')
    const original=epoch.server.loadFrame.material
    if(writing) {
      if(!sameSchemaMaterial(material,original))return value
    }else {
      const cached=opened.get(row)
      if(cached?.epoch===epoch)return cached.row
      if(material.schemaVersion!==1||Object.keys(material).length!==2)throw Error('SCHEMA_STORY_EPOCH_UNPROVEN')
    }
    const plan={...input,currentFrame:{...frame,material:writing?epochMaterial:original}}
    const projected=input===row?plan:{...row,plan}
    if(!writing) {
      opened.set(row,{epoch,row:projected})
      backingRows.set(projected,row)
    }
    return projected
  }
}

const same=(left:unknown,right:unknown)=>recordSha256(left)===recordSha256(right)
function fail():never {throw Error('SCHEMA_STORY_START_INVALID')}

type StoryStartInput=Omit<MvuSchemaStoryStartV1,'schemaVersion'|'encoding'|'selectors'|'randomSeed'|'startSha256'>

/** Generation and historical comparison describe the same durable start. */
export function sealMvuSchemaStoryStart(input:StoryStartInput):MvuSchemaStoryStartV1 {
  const identity=recordSha256({work:input.work,canonical:input.canonical,realmEpoch:input.realmEpoch}),
    body={...input,schemaVersion:1 as const,encoding:'native-mvu-196-story-start-v1' as const,
      randomSeed:identity,
      selectors:[{sessionId:input.work.sessionId,batchId:`story-${identity}-1`,anchor:input.initialCut.anchor}]}
  return {...body,startSha256:schemaRecordSha256(body)}
}

export function makeMvuSchemaStoryStart(input:StoryStartInput):MvuSchemaStoryStartV1 {
  return validateMvuSchemaStoryStart(sealMvuSchemaStoryStart(input))
}

/** Only the descriptor boundary checks these bytes. Actual Work, Native history
 * and current Source remain the running/closing owner's responsibilities. */
const validateStartDescriptor=createImmutableDescriptorValidator(validateStartUncached)
export function validateMvuSchemaStoryStart(input:MvuSchemaStoryStartV1):MvuSchemaStoryStartV1 {
  return validateStartDescriptor(input)
}
function validateStartUncached(input:MvuSchemaStoryStartV1):MvuSchemaStoryStartV1 {
  const value=freezeMvuSchemaStoryData(input),{startSha256,...body}=value
  const fields=['schemaVersion','encoding','executorVersion','work','canonical','base','currentFrame',
    'realmEpoch','programSha256','initialCut','clockEpochMs','randomSeed','selectors','epoch','serverProgramSha256',
    'scopeReadRef','startSha256',...Object.hasOwn(value,'errorPolicy')?['errorPolicy']:[]]
  if(Object.keys(value).length!==fields.length||fields.some(field=>!Object.hasOwn(value,field))
    ||value.schemaVersion!==1||value.encoding!=='native-mvu-196-story-start-v1'||value.executorVersion!==4
    ||startSha256!==schemaRecordSha256(body))fail()
  const {work,canonical,base,currentFrame,initialCut}=value,checkpoint=work.checkpoint,currency=work.currency
  validateMvuSchemaNumericalSnapshot(base)
  validateSchemaStorySourceFrame(currentFrame)
  validateSchemaSourceCut(initialCut)
  validateMvuScopeReadRefV2(value.scopeReadRef)
  const anchor={kind:'story',preparationId:currency.preparationId,attemptGeneration:currency.attemptGeneration,
    receiptGeneration:currency.receiptGeneration,turn:checkpoint.actualTurn,canonicalSeq:canonical.seq,
    messageId:canonical.messageId,messageVersionSha256:canonical.versionSha256},
    identity=recordSha256({work,canonical,realmEpoch:value.realmEpoch})
  if(work.sessionId!==base.sessionId||checkpoint.sessionId!==work.sessionId||currentFrame.sessionId!==work.sessionId
    ||work.workKey!==`${work.sessionId}__native-input-v2-work-${recordSha256(checkpoint.refs)}`
    ||!same(work.refs,checkpoint.refs)||checkpoint.preparation.credentialSha256!==currency.credentialSha256
    ||currency.source.kind!=='story'||currency.source.headRef?.kind!=='schema-head'
    ||currency.source.sourceSha256!==base.sourceSha256||canonical.narrativeSha256!==sha256(canonical.narrative)
    ||initialCut.sessionId!==work.sessionId||initialCut.ownerSessionId!==work.sessionId
    ||initialCut.sourceSnapshotSha256!==currentFrame.snapshotSha256||initialCut.materialSha256!==currentFrame.materialSha256
    ||initialCut.nativeCut<=canonical.seq||!same(initialCut.anchor,anchor)
    ||value.scopeReadRef.sourceNativeCutSha256!==recordSha256(initialCut)
    ||value.randomSeed!==identity||!same(value.selectors,[{sessionId:work.sessionId,
      batchId:`story-${identity}-1`,anchor}]))fail()
  return value
}
