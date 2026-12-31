/** Shared player choice identity is independent of Native edit completion. */
import {recordSha256,safeId} from './roleplay-data.js'
import type {ForkMember,PlayerVariant} from './roleplay-worldline-types.js'
import type {SchemaTaskEditOptionsV1,SchemaExistingUserEditRequestOrigin} from './roleplay-mvu-schema-task-edit-types.js'

export interface WorldlinePlayerSaveRefV1 {key:string;sha256:string}
type SaveBaseV1={currentSaveRef:WorldlinePlayerSaveRefV1}|{
  legacy:{textSha256:string;revision:number;schemaTaskEditOperationId?:string}
}
export interface WorldlinePlayerSaveIntentV1 {
  schemaVersion:1
  encoding:'nexttavern-worldline-player-save-intent-v1'
  groupId:string
  playerVariantId:string
  operationId:string
  requestSha256:string
  base:SaveBaseV1
  targetSessionIds:readonly string[]
}
interface SaveRequest {
  senderSessionId:string
  target:{sessionId:string;seq:number;messageId:string}
  text:string
  options:SchemaTaskEditOptionsV1
}
export const legacyWorldlinePlayerSaveIntentKey=(groupId:string,playerVariantId:string,operationId:string)=>
  `fork-player-save-${recordSha256({groupId,playerVariantId,operationId})}`
export function worldlinePlayerSaveGroupPrefix(groupId:string):string {
  const id=safeId(groupId)
  return `fork-player-save-v1-${id.length}-${id}-`
}
export const worldlinePlayerSaveIntentKey=(groupId:string,playerVariantId:string,operationId:string)=>
  worldlinePlayerSaveGroupPrefix(groupId)+recordSha256({playerVariantId,operationId})
export const isLegacyWorldlinePlayerSaveIntentKey=(key:string)=>/^fork-player-save-[a-f0-9]{64}$/.test(key)

function hasWorldlinePlayerSaveAddress(save:WorldlinePlayerSaveIntentV1|undefined):save is WorldlinePlayerSaveIntentV1 {
  return save?.schemaVersion===1&&save.encoding==='nexttavern-worldline-player-save-intent-v1'
    &&typeof save.groupId==='string'&&typeof save.playerVariantId==='string'&&typeof save.operationId==='string'
}

export function ownsLegacyWorldlinePlayerSaveIntent(groups:ReadonlySet<string>,key:string,row:unknown):boolean {
  const save=row as WorldlinePlayerSaveIntentV1|undefined
  return hasWorldlinePlayerSaveAddress(save)&&groups.has(save.groupId)
    &&key===legacyWorldlinePlayerSaveIntentKey(save.groupId,save.playerVariantId,save.operationId)
}

export function readWorldlinePlayerSaveIntent(branch:{get(key:string):unknown},ref:WorldlinePlayerSaveRefV1) {
  const save=branch.get(ref.key) as WorldlinePlayerSaveIntentV1|undefined
  if(!hasWorldlinePlayerSaveAddress(save)
    ||!Array.isArray(save.targetSessionIds)||save.targetSessionIds.some(id=>typeof id!=='string')
    ||ref.key!==worldlinePlayerSaveIntentKey(save.groupId,save.playerVariantId,save.operationId)
      &&ref.key!==legacyWorldlinePlayerSaveIntentKey(save.groupId,save.playerVariantId,save.operationId)
    ||recordSha256(save)!==ref.sha256)throw Error('SCHEMA_USER_EDIT_RECOVERY_SAVE_UNPROVEN')
  return save
}
export function assertWorldlinePlayerSaveRequest(save:WorldlinePlayerSaveIntentV1,sessionId:string,
  origin:SchemaExistingUserEditRequestOrigin,text:string) {
  const request:SaveRequest={senderSessionId:origin.sessionId,target:origin,text,
    options:{schemaVersion:1,operationId:save.operationId,suffix:'retain'}}
  if(!save.targetSessionIds.includes(sessionId)||!save.targetSessionIds.includes(origin.sessionId)
    ||recordSha256(request)!==save.requestSha256)throw Error('SCHEMA_USER_EDIT_RECOVERY_REQUEST_UNPROVEN')
}
const sameRef=(a:WorldlinePlayerSaveRefV1|undefined,b:WorldlinePlayerSaveRefV1)=>
  a?.key===b.key&&a.sha256===b.sha256
/** The failed reservation is kept for navigation. It never published a target
 * for shared player text, even if Native retained the failed turn's input. */
export function isUnpublishedFailedPlayerReservation(member:ForkMember):boolean {
  return member.failed===true&&!member.pending&&!member.userMessageId&&member.userSeq==null
    &&!member.assistantMessageId&&member.assistantSeq==null
}
function baseline(variant:PlayerVariant):SaveBaseV1 {
  return variant.currentSaveRef?{currentSaveRef:variant.currentSaveRef}:{legacy:{
    textSha256:recordSha256(variant.text),revision:variant.revision,
    ...(variant.schemaTaskEdit?{schemaTaskEditOperationId:variant.schemaTaskEdit.options.operationId}:{})}}
}
function isBase(variant:PlayerVariant,base:SaveBaseV1) {
  if('currentSaveRef' in base)return sameRef(variant.currentSaveRef,base.currentSaveRef)
  return !variant.currentSaveRef&&variant.revision===base.legacy.revision
    &&variant.schemaTaskEdit?.options.operationId===base.legacy.schemaTaskEditOperationId
    &&recordSha256(variant.text)===base.legacy.textSha256
}
export function createWorldlinePlayerSaves(branch:{get(key:string):unknown;put(key:string,value:object):Promise<unknown>}) {
  // The Surface owns the fork lock and publication. This owner writes only the
  // immutable admission record; a failed group put leaves its exact base current.
  function prepare(groupId:string,playerVariantId:string,variant:PlayerVariant,request:SaveRequest) {
    const operationId=request.options.operationId,key=worldlinePlayerSaveIntentKey(groupId,playerVariantId,operationId),
      requestSha256=recordSha256(request)
    let storedKey=key,stored=branch.get(key) as WorldlinePlayerSaveIntentV1|undefined
    if(!stored) {
      // The old operation can have a durable intent even before group publication.
      storedKey=legacyWorldlinePlayerSaveIntentKey(groupId,playerVariantId,operationId)
      stored=branch.get(storedKey) as WorldlinePlayerSaveIntentV1|undefined
    }
    if(stored&&stored.requestSha256!==requestSha256)throw Error('SCHEMA_TASK_EDIT_OPERATION_CONFLICT')
    const storedRef=stored?{key:storedKey,sha256:recordSha256(stored)}:undefined,
      current=!!storedRef&&sameRef(variant.currentSaveRef,storedRef)
    if(stored&&!current&&!isBase(variant,stored.base))throw Error('SCHEMA_TASK_EDIT_OPERATION_CONFLICT')
    return {current,targetSessionIds:stored?.targetSessionIds,async persist(targetSessionIds:readonly string[]) {
      if(storedRef)return storedRef
      // Membership is sealed only after Surface resolves every actual Native
      // target. Publication retries retain that cohort, including before group.put.
      const intent:WorldlinePlayerSaveIntentV1={schemaVersion:1,
        encoding:'nexttavern-worldline-player-save-intent-v1',groupId,playerVariantId,operationId,
        requestSha256,base:baseline(variant),targetSessionIds:[...targetSessionIds]}
      const ref={key,sha256:recordSha256(intent)}
      await branch.put(key,intent)
      return ref
    }}
  }
  return {prepare}
}
