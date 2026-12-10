import type {ScopedPerRecordDomain,ScopedRecordSelection} from 'dsh-nexttavern-native-storage-json'
import type {ImportPointer,ImportRecord} from './roleplay-import-types.js'
import {keyOf,recordSha256,safeId} from './roleplay-data.js'
import type {TavernSourceCommitV1,TavernSourceEditBaselineSlotV1,TavernSourcePreparedV1}
  from './roleplay-tavern-source-inheritance-types.js'
import type {TavernLoreEditHeadV1,TavernLoreJournalEventV2} from './roleplay-tavern-lore-edits-types.js'
import {SIDE_CHAT_BINDING_PREFIX,sideChatBindingKey} from './roleplay-side-chat-bridge.js'
import type {AuthorCharacterDirectoryV1,AuthorSourceContextRegistrationV1} from './roleplay-author-source-context.js'
import type {AuthorPersistentScopeAddressV1} from './roleplay-author-scope-types.js'
import type {AuthorWorldbookRefV1,AuthorWorldbookWriteAddressV1} from './roleplay-author-worldbook-types.js'
import type {AuthorWorldbookEventV1} from './roleplay-author-worldbook-journal.js'
import type {CommunityPresetStateV1,CommunityVariableConfiguration} from './community-presets.js'
import type {ForkGroup} from './roleplay-worldline-types.js'
import {isLegacyWorldlinePlayerSaveIntentKey,ownsLegacyWorldlinePlayerSaveIntent,worldlinePlayerSaveGroupPrefix}
  from './roleplay-worldline-player-save.js'
import type {LegacyForkOperation} from './tavern-conversations.js'
import type {StoredTask} from './tavern-task-types.js'
import type {LogRecord,StoredCall} from './tavern-telemetry.js'
import type {TextOnlyContinuationProgressV3,TextOnlyContinuationSnapshotRecordV1} from './roleplay-text-only-continuation.js'

export const tavernSourcePreparedKeyV1=(sid:string)=>keyOf(sid,'tavern-source-prepared-v1')
export const tavernSourceCommitKeyV1=(sid:string)=>keyOf(sid,'tavern-source-commit-v1')
export const roleplayRecordTables=['branch','cards','worldbook','memory','scene','rolls','status','rules',
  'opening','drafts','userinfo','decision'] as const
export const tavernTaskRecordPrefixes=['tavern_job__','tavern_cardjob__','tavern_novel__'] as const
export const isTavernTaskRecordKey=(key:string)=>tavernTaskRecordPrefixes.some(prefix=>key.startsWith(prefix))
// Activity addresses are global metadata, outside the session's program-input namespace.
const taskLocatorPrefix='tavern-task-locator-v1__',taskLocatorInfix='__record__'
export const tavernTaskLocatorKey=(sessionId:string,taskKey:string)=>taskLocatorPrefix+sessionId+taskLocatorInfix+taskKey
export function readTavernTaskLocatorAddress(key:string) {
  if(!key.startsWith(taskLocatorPrefix))return undefined
  const start=key.lastIndexOf(taskLocatorInfix)
  if(start<=taskLocatorPrefix.length)return undefined
  const taskKey=key.slice(start+taskLocatorInfix.length)
  return isTavernTaskRecordKey(taskKey)?{sessionId:key.slice(taskLocatorPrefix.length,start),taskKey}:undefined
}

export interface RoleplayRecordDeletionDomain {
  table(name:typeof roleplayRecordTables[number]):{
    keys():Iterable<string>
    keysPrefix?(prefix:string):Iterable<string>
    get(key:string):unknown
    purgeMany(keys:readonly string[]):Promise<void>
  }
}

export interface RoleplayArchiveOwner {
  updateArchivedRecord:UpdatePurgeRecord
  retireArchivedWorldbooks:RetireArchivedWorldbooks
  purgeArchiveVectorRecords(sessionIds:readonly string[],bookIds:readonly string[],
    story?:{rootSessionId:string;cwd:string}):Promise<void>
}

// The host and the copied preset load separate modules in the same Node process.
// They share the storage handle, so use its identity across both module instances.
const archiveRegistryKey=Symbol.for('dsh-nexttavern.roleplay.archive-owner.v1')
const archiveProcess=process as NodeJS.Process&{[archiveRegistryKey]?:{
  owners:WeakMap<object,RoleplayArchiveOwner>;listeners:Set<()=>void>
}}
const {owners:archiveOwners,listeners:archiveOwnerListeners}=archiveProcess[archiveRegistryKey]??={
  owners:new WeakMap(),listeners:new Set(),
}

export function registerRoleplayArchiveOwner(domain:object,owner:RoleplayArchiveOwner):()=>void {
  archiveOwners.set(domain,owner)
  for(const ready of archiveOwnerListeners)ready()
  return ()=>{if(archiveOwners.get(domain)===owner)archiveOwners.delete(domain)}
}

export const readRoleplayArchiveOwner=(domain:object)=>archiveOwners.get(domain)

export function onRoleplayArchiveOwnerReady(ready:()=>void):()=>void {
  archiveOwnerListeners.add(ready)
  return ()=>{archiveOwnerListeners.delete(ready)}
}

type ReadPurgeRecord=(key:string)=>unknown|Promise<unknown>
type UpdatePurgeRecord=(key:string,update:(current:unknown)=>unknown)=>Promise<void>
function* recordNamespaceOwners(key:string):IterableIterator<string> {
  for(let boundary=key.indexOf('__');boundary>=0;boundary=key.indexOf('__',boundary+1))
    yield key.slice(0,boundary)
}

const TASK_PREFIX='tavern_job__',MODEL_POLICY_NAMESPACE='tavern_policy'
const LORE_EDIT_PREFIX='tavern_loreedit_v1__',CHARACTER_PRIVATE_MEMORY_PREFIX='character_private_v1__'
export const TAVERN_STATIC_WORLDBOOK_PREFIX='tavern-static-worldbook-v1__'
export const TAVERN_STATIC_WORLDBOOK_BINDING_PREFIX=`${TAVERN_STATIC_WORLDBOOK_PREFIX}binding__`
const SESSION_OWNER_PREFIXES=['tavern_cardjob__','tavern_novel__','tavern_card_attachment__','tavern_music_attachment__']
const TELEMETRY_PREFIXES=['tavern_usage__','tavern_usage_session__','tavern_log__']
const SHARED_RECORD_PREFIXES=[TASK_PREFIX,taskLocatorPrefix,keyOf(MODEL_POLICY_NAMESPACE,''),SIDE_CHAT_BINDING_PREFIX,
  ...SESSION_OWNER_PREFIXES,...TELEMETRY_PREFIXES,'tavern_library_resource__','tavern_library_pending__',
  LORE_EDIT_PREFIX,TAVERN_STATIC_WORLDBOOK_PREFIX,'character-cluster-settings__','character-offscreen__','character-offscreen-batch__',
  'character_private_service__','character_private_perception__','character_private_offscreen__',CHARACTER_PRIVATE_MEMORY_PREFIX,
  'fork-op-']
const namespaceSpelling=(id:string)=>process.platform==='win32'?id.toLowerCase():id

/** A path-safe Native ID can include the Roleplay delimiter. If its full
 * prefix overlaps another owner, the persisted filenames cannot settle ownership. */
export function assertRoleplayConversationPurgeNamespaces(sessionIds:readonly string[],durableIds:ReadonlySet<string>):void {
  const members=new Set(sessionIds),ownedNamespaces=new Set(sessionIds.map(namespaceSpelling))
  const foreignNamespaces=new Set([...durableIds].filter(id=>!members.has(id)).map(namespaceSpelling))
  const overlaps=(id:string,namespaces:ReadonlySet<string>)=>{
    for(const owner of recordNamespaceOwners(keyOf(id,'')))if(namespaces.has(owner))return true
    return false
  }
  for(const id of ownedNamespaces) {
    const namespace=keyOf(id,'')
    if(overlaps(id,foreignNamespaces)
      ||SHARED_RECORD_PREFIXES.some(prefix=>namespace.startsWith(prefix)||prefix.startsWith(namespace)))
      throw Error('ARCHIVE_PURGE_ADDRESS_CONFLICT')
  }
  for(const id of foreignNamespaces)
    if(overlaps(id,ownedNamespaces))throw Error('ARCHIVE_PURGE_ADDRESS_CONFLICT')
}

const forkChild=(row:LegacyForkOperation|undefined)=>row?.reservedChildSessionId??row?.childSessionId

/** Imported Source can be shared by an ordinary Native fork in another conversation.
 * The import pointer and frozen fork packet are its durable references. */
export async function findRoleplayConversationSourceReference(domain:RoleplayRecordDeletionDomain,
  sessionIds:readonly string[],readShared:ReadPurgeRecord,externalSessionIds?:ReadonlySet<string>) {
  for await(const ref of roleplayConversationSourceReferences(domain,sessionIds,readShared,externalSessionIds))return ref
}

export async function* roleplayConversationSourceReferences(domain:RoleplayRecordDeletionDomain,
  sessionIds:readonly string[],readShared:ReadPurgeRecord,externalSessionIds?:ReadonlySet<string>) {
  const members=new Set(sessionIds),keys=[...domain.table('branch').keys()]
  const external=(id:string)=>!members.has(id)&&(!externalSessionIds||externalSessionIds.has(id))
  const owns=(id:string|undefined)=>id!==undefined&&members.has(id)
  const externalPrepared=new Set<string>()
  const activeSuffix='__import-active',preparedSuffix=tavernSourcePreparedKeyV1('')
  for(const key of keys) {
    if(key.startsWith(TAVERN_STATIC_WORLDBOOK_BINDING_PREFIX)) {
      const sessionId=key.slice(TAVERN_STATIC_WORLDBOOK_BINDING_PREFIX.length)
      if(external(sessionId)) {
        const ref=await readShared(key) as {ownerSessionId?:string;encoding?:string}|undefined
        if(ref?.encoding==='native-tavern-worldbook-base-ref-v1'&&owns(ref.ownerSessionId))yield {sessionId,key}
      }
      continue
    }
    const suffix=key.endsWith(activeSuffix)?activeSuffix:key.endsWith(preparedSuffix)?preparedSuffix:undefined
    if(!suffix)continue
    const sessionId=key.slice(0,-suffix.length)
    if(!external(sessionId))continue
    if(suffix===preparedSuffix){externalPrepared.add(key);continue}
    const pointer=await readShared(key) as (ImportPointer&{inheritedFrom?:string})|undefined
    if(pointer?.importId&&(owns(pointer.sourceRecordSessionId)||owns(pointer.inheritedFrom)))yield {sessionId,key}
  }
  if(!externalPrepared.size)return
  // The reservation is written before the frozen packet. Read only the
  // packets whose reservation actually names a source in the family.
  for(const operationKey of keys) {
    if(!operationKey.startsWith('fork-op-'))continue
    const operation=await readShared(operationKey) as LegacyForkOperation|undefined
    const sessionId=forkChild(operation)
    if(!sessionId||!owns(operation?.anchor?.sourceSessionId))continue
    const key=tavernSourcePreparedKeyV1(sessionId)
    if(!externalPrepared.has(key))continue
    const packet=await readShared(key) as TavernSourcePreparedV1|undefined
    if(packet?.encoding==='native-tavern-source-inheritance-prepared-v1'&&packet.childSessionId===sessionId
      &&packet.operationKey===operationKey&&owns(packet.parentSessionId))yield {sessionId,key}
  }
}

export interface ArchivedSourceRecordV1 {readonly ownerSessionId:string;readonly key:string}
export interface ArchivedSourceRecord extends ArchivedSourceRecordV1 {readonly table:'branch'|'status'}
const archiveSourceRetentionSuffix='__archive-source-retention-v1'
export const archiveSourceRetentionKey=(id:string)=>id+archiveSourceRetentionSuffix
interface ArchivedSourceRetentionV1 {
  readonly schemaVersion:1
  readonly encoding:'tavern-archive-source-retention-v1'
  readonly sessionId:string
  readonly records:readonly ArchivedSourceRecordV1[]
}
interface ArchivedSourceRetentionV2 {
  readonly schemaVersion:2
  readonly encoding:'tavern-archive-source-retention-v2'
  readonly sessionId:string
  readonly records:readonly ArchivedSourceRecord[]
}
function readArchiveSourceRetention(id:string,raw:unknown):readonly ArchivedSourceRecord[] {
  const saved=raw as ArchivedSourceRetentionV1|ArchivedSourceRetentionV2|undefined
  if(saved?.sessionId!==id||!Array.isArray(saved.records)
    ||saved.records.some(row=>typeof row?.ownerSessionId!=='string'||row.ownerSessionId===id||typeof row.key!=='string'))
    throw Error('ARCHIVE_PURGE_SOURCE_RETENTION_INVALID')
  if(saved.schemaVersion===1&&saved.encoding==='tavern-archive-source-retention-v1')
    return saved.records.map(row=>({...row,table:'branch'}))
  if(saved.schemaVersion===2&&saved.encoding==='tavern-archive-source-retention-v2'
    &&saved.records.every(row=>row.table==='branch'||row.table==='status'))return saved.records
  throw Error('ARCHIVE_PURGE_SOURCE_RETENTION_INVALID')
}
const sourceRecordIdentity=(row:ArchivedSourceRecord)=>row.table+':'+row.key
export async function retainRoleplayArchiveSourceRecords(id:string,
  records:readonly (ArchivedSourceRecordV1|ArchivedSourceRecord)[],
  readShared:ReadPurgeRecord,updateShared:UpdatePurgeRecord) {
  if(!records.length)return
  const key=archiveSourceRetentionKey(id)
  let expected:ArchivedSourceRetentionV1|ArchivedSourceRetentionV2|undefined
  try {
    await updateShared(key,current=>{
      const earlier=current===undefined?[]:readArchiveSourceRetention(id,current)
      const merged=new Map(earlier.map(record=>[sourceRecordIdentity(record),record]))
      for(const record of records) {
        const row:ArchivedSourceRecord='table' in record?record:{...record,table:'branch'}
        const identity=sourceRecordIdentity(row),prior=merged.get(identity)
        if(prior&&prior.ownerSessionId!==record.ownerSessionId)throw Error('ARCHIVE_PURGE_SOURCE_RETENTION_INVALID')
        merged.set(identity,row)
      }
      if(merged.size===earlier.length)return expected=current as ArchivedSourceRetentionV1|ArchivedSourceRetentionV2
      return expected={schemaVersion:2,encoding:'tavern-archive-source-retention-v2',sessionId:id,records:[...merged.values()]}
    })
  }catch(error) {
    if(!expected||recordSha256(await readShared(key))!==recordSha256(expected))throw error
  }
}

const CONTINUATION_OPERATION='text_only_continuation_operation_'
const CONTINUATION_SNAPSHOT='text_only_continuation_snapshot_'
const COMMUNITY_PRESETS='community-presets-v1'
const PRESET_SELECTION_KEYS=new Set([COMMUNITY_PRESETS,'community-auxiliary-presets-v1','narrative-presets-v1'])
export const AUTHOR_WORLDBOOK_EVENT_PREFIX='author-worldbook-v1-event_'
export const AUTHOR_WORLDBOOK_HEAD_PREFIX='author-worldbook-v1-head_'

export interface ArchivedWorldbookScope {
  root:string
  sessionIds:ReadonlySet<string>
  discardsBinding(address:AuthorWorldbookWriteAddressV1):boolean
}
type ArchivedWorldbooks={bookIds:readonly string[];keys:readonly string[]}
export type RetireArchivedWorldbooks=(scope:ArchivedWorldbookScope)=>Promise<ArchivedWorldbooks>

type PresetSelections=Pick<CommunityPresetStateV1,'schemaVersion'|'revision'>
  &{conversations:Record<string,unknown>}&Partial<Pick<CommunityPresetStateV1,'configurationWrites'>>

function prunePresetConversationRecords(key:string,value:unknown,members:ReadonlySet<string>) {
  const row=value as PresetSelections|undefined
  if(row?.schemaVersion!==1||!row.conversations)return value
  let conversations=row.conversations
  for(const id of members) {
    if(!Object.hasOwn(conversations,id))continue
    if(conversations===row.conversations)conversations={...conversations}
    delete conversations[id]
  }
  const ownsChatWrites=(configuration:CommunityVariableConfiguration)=>configuration.conversationId!==null
    &&members.has(configuration.conversationId)&&configuration.writes.some(write=>write.scope==='chat')
  const configurationWrites=key===COMMUNITY_PRESETS&&row.configurationWrites?.some(ownsChatWrites)
    ?row.configurationWrites.flatMap(configuration=>{
      if(!ownsChatWrites(configuration))return [configuration]
      const writes=configuration.writes.filter(write=>write.scope==='global')
      // An existing global receipt hashes the configuration source, including
      // this conversation ID. Preserve it and the ordering of its writes.
      return writes.length?[{...configuration,writes}]:[]
    }):row.configurationWrites
  if(conversations===row.conversations&&configurationWrites===row.configurationWrites)return value
  return {...row,revision:row.revision+1,conversations,
    ...configurationWrites===row.configurationWrites?{}:{configurationWrites}}
}

const characterOwnerKey=(profileId:string,characterId:string)=>JSON.stringify([profileId,characterId])
const AUTHOR_SCOPE_PREFIXES=['author-scope-v1-head-','author-scope-v1-event-','author-scope-v1-publication-']

type RetirableCharacterIdentity=Pick<AuthorSourceContextRegistrationV1,'profileId'|'characterId'>
  &{encoding:'author-character-identity-v1';origin:{sourceRecordSessionId:string}}

type LoreEditIdentityRow=Pick<TavernLoreEditHeadV1|TavernLoreJournalEventV2|TavernSourceEditBaselineSlotV1,
  'identity'|'identitySha256'>
type LoreEditNamespace={keys:string[];firstEvent?:string}

function characterPrivateMemoryOwner(key:string):string|undefined {
  if(!key.startsWith(CHARACTER_PRIVATE_MEMORY_PREFIX))return
  const encoded=key.slice(CHARACTER_PRIVATE_MEMORY_PREFIX.length)
  try {
    const scope:unknown=JSON.parse(Buffer.from(encoded,'base64url').toString('utf8'))
    if(Array.isArray(scope)&&scope.length===2&&typeof scope[0]==='string'&&typeof scope[1]==='string'
      &&Buffer.from(JSON.stringify(scope)).toString('base64url')===encoded)return scope[0]
  }catch{ /* A non-canonical address has no proven owner. */ }
}

/** Remove the archived family's session namespaces and owner-backed records. */
export async function deleteRoleplayConversationRecords(domain:RoleplayRecordDeletionDomain,
  sessionIds:readonly string[],readShared:ReadPurgeRecord,updateShared?:UpdatePurgeRecord,
  archive?:{root:string;durableIds?:ReadonlySet<string>;retireWorldbooks:RetireArchivedWorldbooks;
    purgeVectors(bookIds:readonly string[]):Promise<void>}) {
  const members=new Set(sessionIds),owns=(id:string|null|undefined)=>id!=null&&members.has(id)
  const branch=domain.table('branch'),branchKeys=new Set(branch.keys())
  const retainedSourceKeys={branch:new Set<string>(),status:new Set<string>()}
  const releasedSourceKeys:ArchivedSourceRecord[]=[],retiredSourceRetentions=new Set<string>()
  const related=new Set(sessionIds.map(sideChatBindingKey)),loreEdits=new Map<string,LoreEditNamespace>()
  const retiredGroups=new Set<string>()
  const authorHeads:string[]=[],authorEvents:string[]=[],authorScopes:string[]=[]
  const taskOwners=new Map<string,string|null>(),retiredTaskLocators=new Set<string>()
  for(const key of branchKeys) {
    const address=readTavernTaskLocatorAddress(key)
    if(!address)continue
    if(owns(address.sessionId))retiredTaskLocators.add(key)
    const previous=taskOwners.get(address.taskKey)
    taskOwners.set(address.taskKey,previous===undefined||previous===address.sessionId?address.sessionId:null)
  }
  const characterIdentities=new Map<string,{owner:string;origin:string}>(),survivingCharacters=new Set<string>()
  const memberRegistrations:string[]=[],memberCharacters=new Set<string>()
  for(const sessionId of members)if(namespaceSpelling(sessionId)!=='global')related.add(keyOf(MODEL_POLICY_NAMESPACE,sessionId))
  const ownsKey=(key:string)=>{
    for(const owner of recordNamespaceOwners(key))if(owns(owner))return true
    return false
  }
  const ownsAlias=(entry:AuthorCharacterDirectoryV1['entries'][number])=>owns(entry.locator.ownerSessionId)
    &&entry.locator.ownerSessionId===entry.locator.sourceRecordSessionId
  for(const key of branchKeys) {
    if(archive?.durableIds&&key.endsWith(archiveSourceRetentionSuffix)) {
      const id=key.slice(0,-archiveSourceRetentionSuffix.length),discard=owns(id)
      if(!discard&&!archive.durableIds.has(id))continue
      const retention=readArchiveSourceRetention(id,await readShared(key))
      if(discard) {
        retiredSourceRetentions.add(key)
        releasedSourceKeys.push(...retention)
      }else for(const record of retention)retainedSourceKeys[record.table].add(record.key)
      continue
    }
    if(ownsKey(key))continue
    if(key.startsWith(TAVERN_STATIC_WORLDBOOK_PREFIX)) {
      const match=/^(?:binding__([A-Za-z0-9_-]+)|base__([A-Za-z0-9_-]+)__[a-f0-9]{64}(?:__[0-9]+)?)$/
        .exec(key.slice(TAVERN_STATIC_WORLDBOOK_PREFIX.length))
      if(match&&owns(match[1]??match[2]))related.add(key)
    }else if(key.startsWith(LORE_EDIT_PREFIX)) {
      const match=/^([a-f0-9]{64})__(head|inherited_baseline_v1|event__[a-f0-9]{64})$/.exec(key.slice(LORE_EDIT_PREFIX.length))
      if(!match)continue
      const identitySha256=match[1]!,kind=match[2]!
      let journal=loreEdits.get(identitySha256)
      if(!journal){journal={keys:[]};loreEdits.set(identitySha256,journal)}
      journal.keys.push(key)
      if(kind.startsWith('event__'))journal.firstEvent??=key
    }else if(key.startsWith('fork-group-')&&!key.includes('__')) {
      const group=await readShared(key) as ForkGroup|undefined
      if(owns(group?.rootSessionId)) {
        related.add(key)
        retiredGroups.add(group?.groupId??key.slice('fork-group-'.length))
      }
    }else if(key.startsWith('fork-op-')) {
      const operation=await readShared(key) as LegacyForkOperation|undefined
      if(owns(forkChild(operation)??operation?.anchor?.sourceSessionId))related.add(key)
    }else if(isTavernTaskRecordKey(key)) {
      const owner=taskOwners.get(key)
      if(owner&&!owns(owner))continue
      const task=await readShared(key) as StoredTask|undefined
      if(owns(task?.sessionId??task?.branchId))related.add(key)
    }else if(SESSION_OWNER_PREFIXES.some(prefix=>key.startsWith(prefix))) {
      const row=await readShared(key) as {sessionId:string}|undefined
      if(owns(row?.sessionId))related.add(key)
    }else if(TELEMETRY_PREFIXES.some(prefix=>key.startsWith(prefix))) {
      const row=await readShared(key) as Pick<StoredCall|LogRecord,'ownerSessionId'|'sessionId'>|undefined
      if(owns(row?.ownerSessionId??row?.sessionId))related.add(key)
    }else if(key.includes('__')) {
      // Author/profile and continuation keys below use fixed hash addresses.
      continue
    }else if(key.startsWith(CONTINUATION_OPERATION)) {
      const operation=await readShared(key) as TextOnlyContinuationProgressV3|undefined
      if(owns(operation?.sourceSessionId)||owns(operation?.childSessionId)) {
        related.add(key)
        related.add(CONTINUATION_SNAPSHOT+key.slice(CONTINUATION_OPERATION.length))
      }
    }else if(key.startsWith(CONTINUATION_SNAPSHOT)) {
      // The snapshot is written first. The compact operation identifies the
      // owner in all cases except interruption before that operation exists.
      if(branchKeys.has(CONTINUATION_OPERATION+key.slice(CONTINUATION_SNAPSHOT.length)))continue
      const snapshot=await readShared(key) as TextOnlyContinuationSnapshotRecordV1|undefined
      if(owns(snapshot?.sourceSessionId)||owns(snapshot?.childSessionId))related.add(key)
    }else if(key.startsWith('author-source-context-v1-')) {
      const registration=await readShared(key) as AuthorSourceContextRegistrationV1|undefined
      const member=owns(registration?.locator.ownerSessionId)
      if(registration?.encoding==='author-source-context-registration-v1') {
        const owner=characterOwnerKey(registration.profileId,registration.characterId)
        if(member) {
          memberRegistrations.push(key)
          memberCharacters.add(owner)
        }else survivingCharacters.add(owner)
      }else if(member)related.add(key)
    }else if(key.startsWith('author-character-v1-')) {
      const identity=await readShared(key) as RetirableCharacterIdentity|undefined
      if(identity?.encoding==='author-character-identity-v1') {
        const origin=identity.origin.sourceRecordSessionId
        if(owns(origin)||archive?.durableIds&&!archive.durableIds.has(origin))
          characterIdentities.set(key,{owner:characterOwnerKey(identity.profileId,identity.characterId),origin})
      }
    }else if(AUTHOR_SCOPE_PREFIXES.some(prefix=>key.startsWith(prefix))) {
      authorScopes.push(key)
    }else if(updateShared&&key.startsWith('author-character-directory-v1-')) {
      const directory=await readShared(key) as AuthorCharacterDirectoryV1|undefined
      if(directory?.encoding==='author-character-directory-v1'&&directory.entries.some(ownsAlias)) {
        await updateShared(key,current=>{
          const row=current as AuthorCharacterDirectoryV1
          return {...row,entries:row.entries.filter(entry=>!ownsAlias(entry))}
        })
      }
    }else if(updateShared&&PRESET_SELECTION_KEYS.has(key)) {
      const saved=await readShared(key),next=prunePresetConversationRecords(key,saved,members)
      if(next!==saved)await updateShared(key,current=>current===saved?next:prunePresetConversationRecords(key,current,members))
    }else if(key.startsWith(AUTHOR_WORLDBOOK_HEAD_PREFIX)) {
      authorHeads.push(key)
    }else if(key.startsWith(AUTHOR_WORLDBOOK_EVENT_PREFIX)&&/^[a-f0-9]{64}$/.test(key.slice(AUTHOR_WORLDBOOK_EVENT_PREFIX.length))) {
      authorEvents.push(key)
    }
  }
  const retiredCharacters=new Set<string>(),retiredIdentities:string[]=[]
  for(const [key,{owner,origin}] of characterIdentities) {
    if(survivingCharacters.has(owner)||!owns(origin)&&!memberCharacters.has(owner))continue
    retiredCharacters.add(owner)
    retiredIdentities.push(key)
  }
  if(retiredCharacters.size)for(const key of authorScopes) {
    const row=await readShared(key) as {address?:AuthorPersistentScopeAddressV1}|undefined
    const address=row?.address
    if(address?.scope==='character'&&retiredCharacters.has(characterOwnerKey(address.profileId,address.characterId)))
      related.add(key)
  }
  function ownsBinding(address:AuthorWorldbookWriteAddressV1|undefined) {
    if(address?.kind!=='bindings')return false
    const owner=address.owner
    if(owner?.kind==='chat')return owns(owner.namespace?.sessionId)
    if(owner?.kind!=='character')return false
    if(owner.sourceBranchId!==undefined)return owns(owner.sourceBranchId)
    return retiredCharacters.has(characterOwnerKey(address.profileId,owner.characterId))
  }
  const releasedRows=releasedSourceKeys.filter(record=>!archive?.durableIds?.has(record.ownerSessionId))
  if(archive) {
    const worldbookOwners=new Set([...members,...releasedRows.flatMap(record=>record.table==='branch'?[record.ownerSessionId]:[])])
    const retired=await archive.retireWorldbooks({root:archive.root,sessionIds:worldbookOwners,discardsBinding:ownsBinding})
    await archive.purgeVectors(retired.bookIds)
    for(const key of retired.keys)related.add(key)
  }
  for(const key of authorHeads) {
    const head=await readShared(key) as {owner:AuthorWorldbookWriteAddressV1;event:AuthorWorldbookRefV1}|undefined
    if(!head||!ownsBinding(head.owner))continue
    related.add(key)
    // Profile catalogs and book bodies have their own journal owners.
    for(let ref:AuthorWorldbookRefV1|null=head.event;ref&&!related.has(ref.key);) {
      const event=await readShared(ref.key) as AuthorWorldbookEventV1<unknown>|undefined
      if(!event||!ownsBinding(event.owner))break
      related.add(ref.key)
      ref=event.previous
    }
  }
  // Binding writers persist the operation before its head. Its hash key
  // carries no session ID, and a failed publication leaves no owner index.
  for(const key of authorEvents) {
    if(related.has(key))continue
    const event=await readShared(key) as AuthorWorldbookEventV1<unknown>|undefined
    if(event?.schemaVersion===1&&event.encoding==='author-worldbook-event-v1'
      &&ownsBinding(event.owner)&&typeof event.operationId==='string'
      &&key===AUTHOR_WORLDBOOK_EVENT_PREFIX+recordSha256({owner:event.owner,operationId:event.operationId}))related.add(key)
  }
  for(const [identitySha256,journal] of loreEdits) {
    const prefix=keyOf(LORE_EDIT_PREFIX+identitySha256,'')
    // A head or inherited slot proves the namespace for every event. An
    // interrupted first publication has only its event to establish ownership.
    for(const key of [prefix+'head',prefix+'inherited_baseline_v1',journal.firstEvent]) {
      if(!key||!branchKeys.has(key))continue
      const row=await readShared(key) as LoreEditIdentityRow|undefined
      if(row?.identitySha256!==identitySha256||typeof row.identity?.sessionId!=='string'
        ||recordSha256(row.identity)!==identitySha256)continue
      if(owns(row.identity.sessionId))for(const owned of journal.keys)related.add(owned)
      break
    }
  }
  if(retiredGroups.size) {
    const playerSaves:string[]=[]
    for(const groupId of retiredGroups) {
      const prefix=worldlinePlayerSaveGroupPrefix(groupId)
      for(const key of branch.keysPrefix?.(prefix)??branchKeys)
        if(key.startsWith(prefix))playerSaves.push(key)
    }
    // RC2 addressed these receipts by a global hash. Read only compact legacy
    // intents; new receipts belong to the group by their physical address.
    for(const key of branchKeys)if(isLegacyWorldlinePlayerSaveIntentKey(key)
      &&ownsLegacyWorldlinePlayerSaveIntent(retiredGroups,key,await readShared(key)))playerSaves.push(key)
    // Keep the group discoverable until its last receipt deletion is durable.
    if(playerSaves.length)await branch.purgeMany(playerSaves)
  }
  for(const name of roleplayRecordTables) {
    const table=domain.table(name)
    const keys=[...(name==='branch'?branchKeys:table.keys())]
      .filter(key=>ownsKey(key)||name==='memory'&&owns(characterPrivateMemoryOwner(key)))
    // Keep the character identity discoverable until all of its dependents
    // have been purged, so an interrupted deletion can locate the remainder.
    if(name==='branch') {
      keys.push(...related,...retiredIdentities)
    }
    if(name==='branch'||name==='status')for(const record of releasedRows)if(record.table===name)keys.push(record.key)
    const deletable=name==='branch'
      ?keys.filter(key=>!retainedSourceKeys.branch.has(key)&&!retiredSourceRetentions.has(key)&&!retiredTaskLocators.has(key))
      :name==='status'?keys.filter(key=>!retainedSourceKeys.status.has(key)):keys
    // Pending intents identify the family. A previous unlink can have erased
    // its last discoverable address before the table directory was synced.
    if(deletable.length||archive)await table.purgeMany(deletable)
  }
  // A retry needs the registration and Source claims to rediscover
  // dependents whose original Native owner has already been purged.
  // Retain task addresses until their canonical bodies are gone, including
  // when an interrupted archive cleanup must retry the same family.
  if(memberRegistrations.length||retiredSourceRetentions.size||retiredTaskLocators.size)
    await branch.purgeMany([...memberRegistrations,...retiredSourceRetentions,...retiredTaskLocators])
}

/** Query a record namespace before resolving its document bodies. */
export function* recordsAtPrefix<T>(table:{
  entries():Iterable<[string,T]>
  entriesPrefix?(prefix:string|readonly string[]):Iterable<[string,T]>
},prefix:string|readonly string[]):IterableIterator<[string,T]> {
  if(table.entriesPrefix) {
    yield* table.entriesPrefix(prefix)
    return
  }
  const prefixes=typeof prefix==='string'?[prefix]:prefix
  for(const [key,value] of table.entries()) {
    if(prefixes.some(part=>key.startsWith(part)))yield [key,value]
  }
}
interface StorageBranch {
  id: string
  header?: { parentSession?: string | null }
}

interface BranchStorageMeta {
  freshBranchFrom?: string
  inheritedFrom?: string
}

/** The caller owns the live Native session. Residency confers no authority to
 * use its documents: Source and MVU consumers still verify their own cuts. */
export async function acquireRoleplayBranchRecords(domain:ScopedPerRecordDomain,session:StorageBranch,
  tables:readonly string[]) {
  const lease=domain.acquire(),branch=domain.table('branch'),selected:ScopedRecordSelection[]=[]
  const one=(key:string):ScopedRecordSelection=>({table:'branch',key})
  const importKey=(id:string,importId:string)=>keyOf(id,`import-${safeId(importId)}`)
  const subject=session.id
  const pending=new Set([subject])
  const visited=new Set<string>()
  try {
    while(pending.size) {
      const id=pending.values().next().value!
      pending.delete(id)
      if(visited.has(id))continue
      visited.add(id)
      const metaKey=keyOf(id,'meta'),activeKey=keyOf(id,'import-active'),
        preparedKey=tavernSourcePreparedKeyV1(id),commitKey=tavernSourceCommitKeyV1(id)
      const controls=[metaKey,activeKey,preparedKey,commitKey].map(one)
      await lease.load(controls)
      const meta=branch.get(metaKey) as BranchStorageMeta|undefined
      const active=branch.get(activeKey) as ImportPointer|undefined
      const prepared=branch.get(preparedKey) as TavernSourcePreparedV1|undefined
      const commit=branch.get(commitKey) as TavernSourceCommitV1|undefined
      if(id===subject&&!prepared) {
        const parent=session.header?.parentSession??meta?.freshBranchFrom??meta?.inheritedFrom
        if(parent)pending.add(parent)
      }else if(!prepared) {
        const parent=meta?.freshBranchFrom??meta?.inheritedFrom
        if(parent)pending.add(parent)
      }
      if(active?.importId)selected.push(one(importKey(active.sourceRecordSessionId??id,active.importId)))
      // Frozen inheritance names the historical packets explicitly. A mutable
      // parent import head or unrelated older story is outside that closure.
      if(prepared?.encoding==='native-tavern-source-inheritance-prepared-v1') {
        const {originalBinding}=prepared
        selected.push(one(prepared.operationKey),one(originalBinding.importRecordRef.key))
        for(const ancestor of prepared.ancestors) {
          for(const ref of [ancestor.preparedRef,ancestor.applyIntentRef,ancestor.commitRef,ancestor.readyRef])
            selected.push(one(ref.key))
        }
        for(const publication of prepared.materialPublications)
          selected.push(one(publication.snapshotRef.key),one(publication.planRef.key))
        for(const layer of prepared.editLayers)
          for(const ref of layer.journalRefs)selected.push(one(ref.key))
      }
      if(commit?.encoding==='native-tavern-source-inheritance-commit-v1')
        for(const ref of [commit.editBaselineRef,commit.editBaselineSlotRef,commit.materialBaselineRef])
          selected.push(one(ref.key))
      for(const table of tables)selected.push({table,prefix:`${id}__`})
    }
    await lease.load(selected)
    const active=branch.get(keyOf(subject,'import-active')) as ImportPointer|undefined
    const record=active?.importId===undefined?undefined:
      branch.get(importKey(active.sourceRecordSessionId??subject,active.importId)) as ImportRecord|undefined
    if(record?.workflowId)await lease.load([one(keyOf('tavern_cardjob',record.workflowId))])
    return lease
  }catch(error) {
    lease.release()
    throw error
  }
}
