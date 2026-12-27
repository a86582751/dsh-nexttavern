/** Owns the read baseline and the captured data of an actual Core input.
 * Domain records are immutable until a durable put/update/delete publishes a
 * change. Hot checks use that change feed; only capture/recovery reads history.
 * These process-local reads never recreate Native admission after a restart. */
import type {DomainChanged} from '@deepseek-ai/dsh-storage-domain'
import {recordSha256} from './roleplay-data.js'
import {schemaRecordSha256} from './tavern-mvu-schema-data.js'
import {validateSchemaJournalRecord,schemaJournalKey,schemaJournalFullStepSha256} from './roleplay-mvu-schema-journal.js'
import type {SchemaJournalRecord,SchemaJournalRecordOwner,SchemaDispatchRecord} from './roleplay-mvu-schema-journal.js'
import type {SessionHistoryReader} from './session-history.js'
import type {MvuSchemaStoryEventV2,MvuSchemaStoryRevisionEvent} from './roleplay-mvu-schema-story-types.js'
import type {MvuSchemaPlayerEventV1,MvuSchemaPlayerRevisionEventV1} from './roleplay-mvu-schema-player-types.js'
import {isAuthorChatRowSuffixV3} from './roleplay-author-chat-state.js'

interface SchemaHistoryRecords {
  story:MvuSchemaStoryEventV2
  player:MvuSchemaPlayerEventV1
  revision:MvuSchemaStoryRevisionEvent|MvuSchemaPlayerRevisionEventV1
}
type SchemaHistoryCodecs={readonly [Kind in keyof SchemaHistoryRecords]:
  (input:SchemaHistoryRecords[Kind])=>SchemaHistoryRecords[Kind]}

// Only the physical table can name the committed version of the exact value.
// Replacement changes that token, including a put of the same input object.
const publishedRowDigests=new WeakMap<object,string>()
export function publishedRecordSha256(value:unknown,version?:object,sealedValueSha256?:string):string {
  // The publisher can supply the digest it computed for this exact immutable
  // object before put. A decoded or replaced value must supply its own bytes.
  if(!version)return sealedValueSha256??recordSha256(value)
  const previous=publishedRowDigests.get(version)
  if(previous!==undefined)return previous
  const digest=sealedValueSha256??recordSha256(value)
  publishedRowDigests.set(version,digest)
  return digest
}

/** Source currency excludes only the three counters published by the current
 * turn's ordinary completion. Frozen audit rows retain their complete bytes. */
export function roleplaySourceMetadataValue(value:Readonly<Record<string,unknown>>):Record<string,unknown> {
  const source={...value}
  delete source.lastTurn;delete source.lastSeq;delete source.surfaceTokens
  return source
}
function sourceMetadataSha256(value:unknown):string {
  return recordSha256(value&&typeof value==='object'&&!Array.isArray(value)
    ?roleplaySourceMetadataValue(value as Record<string,unknown>):value)
}

type Slot='schema'|'source'|'author-identity'|'observation'|'history'|'closed-data'|'control'|'input'|'closing'
export type RoleplaySourceRead='legacy-author'|'tavern-author'|'input-source'|'program-origin'|'card-export'|'reader-display-author'
  |'tavern-author-metadata'|'tavern-author-presentation'
  |'opening-catalog'
  |'author-worldbook'
  |'author-source-registration'
  |'author-worldbook-editor'
  |'author-shared-scope-data'
  |'author-formatter'
  |'ordinary-chat-source'
  |'community-preset'
  |'source-images'
  |'source-music'
  |'native-card-conversion'
  |'text-only-source'
  |'tavern-inheritance'
  |'schema-derived-genesis'|'schema-revision-basis'
  |`program-opening:${number}:${boolean}:${string}`
export interface RoleplayInputStateSession {readonly id:string}
export interface RoleplayInputStateRead<T> {
  readonly data:T
  current():boolean
  assertCurrent():void
}
export interface RoleplayInputSourceFrameRead<T> extends RoleplayInputStateRead<T> {
  /** This actual capture's author identity survives account DATA refresh. */
  identityCurrent():boolean
}
export interface RoleplayInputStateScope {
  readonly session:RoleplayInputStateSession
  readonly signal:AbortSignal
  /** Producer-declared outputs of this actual capture; these are DATA roles,
   * not permission to create or resume a Native transaction. */
  readonly outputRows?:readonly {readonly table:string;readonly key:string}[]
  /** Original input/step/stop identity, without rebuilding Source/history. */
  assertOwnerFactsCurrent():void
}
interface ReadTable {
  get(key:string):unknown
  versionOf?(key:string,value:unknown):object|undefined
  keys?():Iterable<string>
  keysPrefix?(prefix:string):Iterable<string>
  entries?(exactPrefix?:string|readonly string[]):Iterable<[string,unknown]>
  entriesPrefix?(prefix:string|readonly string[]):Iterable<[string,unknown]>
}
interface TablePrefixIndex {prefixes:readonly string[];keys:Set<string>}
type PendingVariantFact=boolean|'unknown'
interface DomainSelectionRead {
  kind:'pending-variant'|'selected-data'
  frame:Frame
  reader:()=>unknown
  value:unknown
  rows:Set<string>
}
interface ProgramFactFootprint {
  rows:Set<string>
  namespaces:Set<string>
  prefixes:Set<string>
}
interface ProgramFactRead extends ProgramFactFootprint {
  kind:'absence'|'opening-preparation'
  frame:Frame
  session:RoleplayInputStateSession
  agent:object|undefined
  scopeIdentity:string|undefined
  outputRows:ReadonlySet<string>
  active:boolean
  data?:unknown
}
type CapturedOwner=Pick<Frame,'session'|'agent'|'scopeIdentity'>
interface CurrentOwner {
  readonly agent:object|undefined
  scope?:{readonly identity:string|undefined}
}
interface Frame {
  slot:Slot
  session:RoleplayInputStateSession
  agent:object|undefined
  dirty:boolean
  rows:Set<string>
  activeRows:Set<string>
  sourceMetadataRows:Map<string,string>
  selections:Map<object,DomainSelectionRead>
  programFacts:Set<ProgramFactRead>
  namespaces:Set<string>
  prefixes:Set<string>
  sessions:Set<string>
  children:Set<Frame>
  parents:Set<Frame>
  onInvalidate?:()=>void
  releases?:Set<()=>void>
  identity?:string
  scopeIdentity?:string
  outputRows:ReadonlySet<string>
  data?:unknown
}
const address=(table:string,key:string)=>table+'\0'+key
const namespace=(table:string,sid:string)=>table+'\0'+sid
function forkSubjects(value:unknown):string[] {
  const group=value as {rootSessionId?:unknown;anchor?:{sourceSessionId?:unknown};
    members?:readonly {sessionId?:unknown;returnSessionId?:unknown}[]}|undefined
  const subjects=[group?.rootSessionId,group?.anchor?.sourceSessionId]
  if(Array.isArray(group?.members))for(const member of group.members)subjects.push(member?.sessionId,member?.returnSessionId)
  return [...new Set(subjects.filter((id):id is string=>typeof id==='string'))]
}
const sessionOf=(key:string)=>{
  const split=key.indexOf('__')
  return split>0?key.slice(0,split):undefined
}

/** Current input/control outputs and lifecycle metadata are not additions to
 * consumed numerical history. A reader that consumes their content uses an
 * exact get; that row stays watched and later replacement invalidates it. */
function explanatorySuffix(suffix:string,table='branch'):boolean {
  // Frozen row copies do not add execution history. Their consumers watch
  // the exact object address; publishing another copy cannot revoke a lease.
  if(table==='branch'||table==='status')if(suffix.startsWith('mvu-prefix-input-object-v2-')
    ||suffix.startsWith('mvu-scope-object-v2-'))return true
  if(table!=='branch')return false
  return suffix==='meta'||suffix.startsWith('native-input-v2-work-')
    ||suffix.startsWith('mvu-schema-ordinary-prefix-donor-')
    ||suffix==='native-input-v2-current'
    ||suffix.startsWith('native-input-v2-blocked-')
    ||suffix.startsWith('task-input-snapshot-')
    ||suffix.startsWith('task-snapshot-')
    ||suffix==='task-preparation'||suffix==='context-window'
    ||suffix.startsWith('task-steering-')||suffix.startsWith('maintenance-timing-')
    ||suffix.startsWith('mvu-schema-maintenance-')
    ||suffix.startsWith('tavern-prompt-v1-')
    // Canonical ordinary-chat outputs have their own State currency. Source
    // membership does not consume Browser declarations or EJS namespace logs.
    ||suffix.startsWith('author-chat-head-v2-')||suffix.startsWith('author-chat-event-v2-')
    ||isAuthorChatRowSuffixV3(suffix)
    ||suffix.startsWith('program-opening-material-')
    // Reconciliation may first publish this display index while starting a
    // child input. Actual text edits use Native message-edit invalidation.
    ||suffix.startsWith('player-projection-')
    ||suffix.startsWith('fork-anchor-')||suffix.startsWith('fork-pending-')
    ||suffix.startsWith('phasea-')||suffix.startsWith('phaseb-')||suffix.startsWith('phasec-')
}
function membershipChange(frame:Frame,table:string,key:string):boolean {
  // Exact consumers still watch their row. Namespace membership alone must
  // not treat a producer's predeclared output as a new consumed input.
  if(frame.outputRows.has(address(table,key)))return false
  const sid=sessionOf(key)
  if(!sid||!frame.namespaces.has(namespace(table,sid)))return false
  const suffix=key.slice(sid.length+2)
  if(explanatorySuffix(suffix,table))return false
  // Staged schema work belongs to the actual closing transaction. Its new
  // journal entries do not change the published state consumed by this input.
  // Replacing an already consumed entry still invalidates its exact row read.
  if(table==='status'&&/^(mvu-schema-(epoch|dispatch|completion|unavailable)-)/.test(suffix))return false
  if(table==='status'&&(suffix==='panel'||/^turn-[0-9]+-[0-9]+$/.test(suffix)))return false
  return true
}

export function createRoleplayInputStateOwner(deps:{
  readonly domainName:string
  readonly nativeHistory?:SessionHistoryReader
  session(id:string):RoleplayInputStateSession|undefined
  agent(session:RoleplayInputStateSession):object|undefined
  active(session:RoleplayInputStateSession):boolean
  /** Cheap current worldline selection/cwd stamp, with no history projection. */
  scopeIdentity?(session:RoleplayInputStateSession):string
  /** Native checks the continued availability of its projection definitions.
   * Ordinary system/window replacement cannot change a closed historical cut. */
  assertHistoryAvailable?(session:RoleplayInputStateSession):void
}) {
  let disposed=false
  let capturing:Frame|undefined
  let capturingInputSession:RoleplayInputStateSession|undefined
  let capturingInputOutputRows:ReadonlySet<string>|undefined
  let readingActive=false
  let readingSelection:DomainSelectionRead|undefined
  let readingProgramFact:ProgramFactRead|undefined
  let programFactFootprint:ProgramFactFootprint|undefined
  let standaloneProgramAbsenceAudit=false
  let standaloneProgramAbsenceReentrant=false
  const slots=new Map<string,Frame>()
  const frames=new Set<Frame>()
  const sessionReleaseObservers=new Set<(id:string)=>void>()
  const handles=new WeakMap<object,Frame>()
  const rowReaders=new Map<string,Set<Frame>>()
  const activeRowReaders=new Map<string,Set<Frame>>()
  const namespaceReaders=new Map<string,Set<Frame>>()
  const forkGroupMembership=new Map<string,{order:number;subjects:readonly string[]}>()
  const forkGroupsBySubject=new Map<string,Set<string>>()
  const scopedForkSubjects=new Set<string>()
  let forkAddressOrder:Map<string,number>|undefined
  let nextForkGroupOrder=0,allForkGroupsLoaded=false
  const prefixReaders=new Map<string,Set<Frame>>()
  const selectionRows=new Map<string,Set<DomainSelectionRead>>()
  const pendingVariantGroups=new Set<DomainSelectionRead>()
  const programFactRows=new Map<string,Set<ProgramFactRead>>()
  const programFactNamespaces=new Map<string,Set<ProgramFactRead>>()
  const programFactPrefixes=new Map<string,Set<ProgramFactRead>>()
  const expectedPublications=new Map<string,Map<ReadonlySet<string>,unknown>>()
  const sessionReaders=new Map<string,Set<Frame>>()
  let statusVersionOf:ReadTable['versionOf']
  const schemaJournalRows=new Map<string,{version?:object;raw?:WeakRef<object>;record:SchemaJournalRecord;dispatchFrameSha256?:string;
    fullStep?:{dispatch:SchemaDispatchRecord;sha256:string}}>()
  const decodedJournalRecords=new WeakSet<SchemaJournalRecord>()
  const schemaHistoryRows=new Set<Map<string,WeakMap<object,unknown>>>()
  const domainObservers=new Set<(change:DomainChanged)=>void>()
  const tablePrefixIndexes=new Map<string,Set<Map<string,TablePrefixIndex>>>()
  function schemaHistoryReader(codecs:SchemaHistoryCodecs) {
    function reader<T>(decode:(input:T)=>T) {
      const rows=new Map<string,WeakMap<object,unknown>>()
      schemaHistoryRows.add(rows)
      return (key:string,raw:unknown):T=>{
        if(disposed)throw Error('INPUT_STATE_OWNER_DISPOSED')
        // Only actual Domain/frozen-prefix rows enter this reader. Each fixed
        // codec owns its DATA result; a frozen copy at the same status address
        // has a separate raw identity and cannot borrow the live row's parse.
        if(!raw||typeof raw!=='object')return decode(raw as T)
        let identities=rows.get(key)
        const retained=identities?.get(raw)
        if(retained!==undefined)return retained as T
        const record=decode(raw as T)
        if(!identities)rows.set(key,identities=new WeakMap())
        identities.set(raw,record)
        return record
      }
    }
    return {story:reader(codecs.story),player:reader(codecs.player),revision:reader(codecs.revision)}
  }
  function decodeJournalRecord(input:SchemaJournalRecord):SchemaJournalRecord {
    if(disposed)throw Error('INPUT_STATE_OWNER_DISPOSED')
    if(decodedJournalRecords.has(input))return input
    const record=validateSchemaJournalRecord(input)
    // Address invalidation cannot change this codec's own immutable DATA.
    // Detached storage readback still enters the complete parser as a new row.
    decodedJournalRecords.add(record)
    return record
  }
  const schemaJournal:SchemaJournalRecordOwner={decode:decodeJournalRecord,read(key,raw) {
    if(disposed)throw Error('INPUT_STATE_OWNER_DISPOSED')
    if(raw===undefined){schemaJournalRows.delete(key);return}
    const version=statusVersionOf?.(key,raw),retained=schemaJournalRows.get(key)
    if(retained&&(version!==undefined?retained.version===version:retained.raw?.deref()===raw))return retained.record
    const record=decodeJournalRecord(raw as SchemaJournalRecord)
    if(schemaJournalKey(record)!==key)throw Error('SCHEMA_JOURNAL_MEMBERSHIP_INVALID')
    // Domain can rehydrate the same publication after its raw value is collected.
    // Detached data lacks that token and can reuse only its exact object identity.
    schemaJournalRows.set(key,version!==undefined?{version,record}:{raw:new WeakRef(raw as object),record})
    return record
  },retained({key,sha256}) {
    if(disposed)throw Error('INPUT_STATE_OWNER_DISPOSED')
    const record=schemaJournalRows.get(key)?.record
    return record?.recordSha256===sha256?record:undefined
  },
  // RC1/RC2 hosts pass only the dispatch, whose frame is always inline.
  dispatchFrameSha256(record,resolved) {
    const retained=schemaJournalRows.get(schemaJournalKey(record))
    if(!retained||retained.record!==record)return
    // Core and Host consume the same immutable row. Keep its derived frame
    // hash with that row; replacement/deletion already invalidates the entry.
    return retained.dispatchFrameSha256??=schemaRecordSha256(resolved??record.requestedStep.frame)
  },fullStepSha256(completion,dispatch,resolved) {
    const retained=schemaJournalRows.get(schemaJournalKey(completion))
    const frame=schemaJournalRows.get(schemaJournalKey(dispatch))
    if(!retained||retained.record!==completion||!frame||frame.record!==dispatch)return
    // The same two immutable DATA objects have the same complete body hash.
    // Journal still joins them to each actual Native prefix on every fold.
    if(retained.fullStep?.dispatch!==dispatch)retained.fullStep={dispatch,
      sha256:schemaJournalFullStepSha256(completion,dispatch,resolved)}
    return retained.fullStep.sha256
  }}
  const metrics={schemaCaptures:0,sourceCaptures:0,observationCaptures:0,historicalCaptures:0,controlCaptures:0,inputCaptures:0,closingCaptures:0,
    reusedReads:0,checkpoints:0,recordReads:0,inventoryRows:0,invalidations:0}

  function subscribe<T>(index:Map<string,Set<T>>,key:string,frame:T):void {
    let readers=index.get(key)
    if(!readers)index.set(key,readers=new Set())
    readers.add(frame)
  }
  function dependSession(frame:Frame,sid:string):void {
    if(frame.sessions.has(sid))return
    frame.sessions.add(sid);subscribe(sessionReaders,sid,frame)
  }
  function dependRow(frame:Frame,table:string,key:string,value?:unknown):void {
    const ref=address(table,key)
    if(!frame.rows.has(ref)){frame.rows.add(ref);subscribe(rowReaders,ref,frame)}
    const sid=sessionOf(key)
    // Input/history/Source/closing consumers read this row for origin and
    // inheritance facts, including the schema reader's direct lineage checks.
    // A ledger that consumes the mutable counters retains full row currency.
    if(frame.slot!=='control'&&table==='branch'&&sid&&key===`${sid}__meta`) {
      frame.sourceMetadataRows.set(ref,sourceMetadataSha256(value))
    }
    if(sid)dependSession(frame,sid)
  }
  function dependActiveRow(frame:Frame,table:string,key:string):void {
    const ref=address(table,key)
    if(!frame.activeRows.has(ref)) {
      frame.activeRows.add(ref);subscribe(activeRowReaders,ref,frame)
    }
    const sid=sessionOf(key)
    if(sid) {
      dependSession(frame,sid)
      // Missing ancestor pointers also consult that ancestor's fork groups.
      // A later group can introduce a tombstone without changing this key.
      const ref=namespace('active-'+table,sid)
      if(!frame.namespaces.has(ref)) {
        frame.namespaces.add(ref);subscribe(namespaceReaders,ref,frame)
      }
    }
  }
  function markDirty(frame:Frame):void {
    const pending=[frame]
    while(pending.length) {
      const next=pending.pop()!
      if(next.dirty)continue
      next.dirty=true;metrics.invalidations++
      next.onInvalidate?.()
      for(const parent of next.parents)pending.push(parent)
    }
  }
  function forgetSelection(read:DomainSelectionRead):void {
    for(const row of read.rows) {
      const readers=selectionRows.get(row)
      readers?.delete(read)
      if(!readers?.size)selectionRows.delete(row)
    }
    read.rows.clear();pendingVariantGroups.delete(read)
  }
  function dependSelectionRow(read:DomainSelectionRead,table:string,key:string):void {
    const ref=address(table,key)
    read.rows.add(ref);subscribe(selectionRows,ref,read)
    const sid=sessionOf(key)
    if(sid)dependSession(read.frame,sid)
  }
  function evaluateSelection(read:DomainSelectionRead):unknown {
    const outer=readingSelection
    readingSelection=read
    try {return read.reader()}
    finally {readingSelection=outer}
  }
  function readPendingVariantFacts(id:string,reader:()=>PendingVariantFact):PendingVariantFact {
    const frame=capturing
    if(!frame)return reader()
    // The actual edit gate consumes a three-state fact, not all navigation
    // timestamps/receipt IDs. Keep its real parser and all fallback lookups.
    const read:DomainSelectionRead={kind:'pending-variant',frame,reader,value:'unknown',rows:new Set()}
    frame.selections.set(read,read);dependSession(frame,id)
    read.value=evaluateSelection(read)
    return read.value as PendingVariantFact
  }
  function readSelectedData<T>(reader:()=>T):T {
    const frame=capturing
    if(!frame)return reader()
    const previous=frame.selections.get(reader)
    if(previous)return previous.value as T
    // A selected immutable owner value can survive unrelated publications in
    // its shared row. The same owner resolves it only on actual Domain changes.
    const read:DomainSelectionRead={kind:'selected-data',frame,reader,value:undefined,rows:new Set()}
    frame.selections.set(reader,read)
    read.value=evaluateSelection(read)
    return read.value as T
  }
  function removeProgramFactSubscriptions(read:ProgramFactRead,footprint:ProgramFactFootprint):void {
    for(const [index,keys] of [[programFactRows,footprint.rows],
      [programFactNamespaces,footprint.namespaces],[programFactPrefixes,footprint.prefixes]] as const) {
      for(const key of keys) {
        const readers=index.get(key)
        readers?.delete(read)
        if(!readers?.size)index.delete(key)
      }
    }
  }
  function forgetProgramFact(read:ProgramFactRead):void {
    read.active=false
    removeProgramFactSubscriptions(read,read)
    read.rows.clear();read.namespaces.clear();read.prefixes.clear()
  }
  function programFactDependency(kind:keyof ProgramFactFootprint,key:string):void {
    const read=readingProgramFact,footprint=programFactFootprint
    if(!read||!footprint)return
    footprint[kind].add(key)
    const index=kind==='rows'?programFactRows:kind==='namespaces'?programFactNamespaces:programFactPrefixes
    // Subscribe during the initial audit so publications cannot disappear
    // between reading an address and completing the capture.
    subscribe(index,key,read)
  }
  function programFactError(kind:ProgramFactRead['kind'],reason:string):Error {
    return Error(`INPUT_STATE_PROGRAM_${kind==='absence'?'ABSENCE':'OPENING'}_${reason}`)
  }
  function synchronousProgramFact<T>(kind:ProgramFactRead['kind'],value:T):T {
    if(value!==null&&(typeof value==='object'||typeof value==='function')&&'then' in value) {
      throw programFactError(kind,'ASYNC_AUDIT')
    }
    return value
  }
  function auditProgramFact<T>(read:ProgramFactRead,audit:()=>T):T {
    if(readingProgramFact||standaloneProgramAbsenceAudit) {
      if(readingProgramFact)markDirty(readingProgramFact.frame)
      markDirty(read.frame);throw programFactError(read.kind,'REENTRANT_AUDIT')
    }
    if(!nominalCurrent(read.frame)||!programFactOwnerCurrent(read)) {
      markDirty(read.frame);throw Error('INPUT_STATE_CAPTURE_CHANGED')
    }
    const outer=capturing,active=readingActive,variant=readingSelection
    capturing=undefined;readingActive=false;readingSelection=undefined
    readingProgramFact=read;programFactFootprint=read
    try {
      const data=synchronousProgramFact(read.kind,audit())
      if(!nominalCurrent(read.frame)||!programFactOwnerCurrent(read)) {
        throw programFactError(read.kind,'AUDIT_CHANGED')
      }
      read.data=data
      return data
    }catch(error) {
      forgetProgramFact(read);markDirty(read.frame)
      throw error
    }finally {
      readingProgramFact=undefined;programFactFootprint=undefined
      capturing=outer;readingActive=active;readingSelection=variant
    }
  }
  /** DATA is audited once. Notifications revoke its captured inputs; exact
   * outputs declared by the producer do not trigger another owner audit. */
  function readProgramAbsenceNamespaceFacts<T>(actualSession:RoleplayInputStateSession,
    initialAudit:()=>T):T {
    return readProgramFacts('absence',actualSession,initialAudit)
  }
  /** Only the actual synchronous input capture may consume this DATA fact.
   * Its initial audit belongs to the Program opening supplier; this read
   * does not recreate Native admission or ready. */
  function readProgramOpeningPreparationFacts<T>(actualSession:RoleplayInputStateSession,
    initialAudit:()=>T):T {
    return readProgramFacts('opening-preparation',actualSession,initialAudit)
  }
  function readProgramFacts<T>(kind:ProgramFactRead['kind'],actualSession:RoleplayInputStateSession,
    initialAudit:()=>T):T {
    if(disposed)throw Error('INPUT_STATE_OWNER_DISPOSED')
    if(readingProgramFact||standaloneProgramAbsenceAudit) {
      if(readingProgramFact)markDirty(readingProgramFact.frame)
      if(standaloneProgramAbsenceAudit)standaloneProgramAbsenceReentrant=true
      throw programFactError(kind,'REENTRANT_AUDIT')
    }
    const frame=capturing
    if(kind==='opening-preparation'&&(!frame||capturingInputSession!==actualSession
      ||frame.session!==actualSession)) {
      if(frame)markDirty(frame)
      throw programFactError(kind,'CAPTURE_REQUIRED')
    }
    if(deps.session(actualSession.id)!==actualSession) {
      if(capturing)markDirty(capturing)
      throw programFactError(kind,'SESSION_CHANGED')
    }
    if(!frame) {
      standaloneProgramAbsenceAudit=true;standaloneProgramAbsenceReentrant=false
      try {
        const data=synchronousProgramFact(kind,initialAudit())
        if(standaloneProgramAbsenceReentrant)throw programFactError(kind,'REENTRANT_AUDIT')
        return data
      }finally {standaloneProgramAbsenceAudit=false;standaloneProgramAbsenceReentrant=false}
    }
    if(kind==='absence') {
      // One complete namespace audit belongs to this actual Frame/Session.
      // New callback closures consume its DATA and original subscriptions;
      // they cannot reinterpret a revoked capture or enroll another footprint.
      const previous=[...frame.programFacts].find(read=>read.kind==='absence'&&read.session===actualSession)
      if(previous) {
        if(!nominalCurrent(frame)||!programFactOwnerCurrent(previous)) {
          markDirty(frame);throw Error('INPUT_STATE_CAPTURE_CHANGED')
        }
        return previous.data as T
      }
    }
    const read:ProgramFactRead={kind,frame,session:actualSession,agent:deps.agent(actualSession),
      scopeIdentity:deps.scopeIdentity?.(actualSession),outputRows:frame.outputRows,active:true,
      rows:new Set(),namespaces:new Set(),prefixes:new Set()}
    frame.programFacts.add(read);dependSession(frame,actualSession.id)
    return auditProgramFact(read,initialAudit)
  }
  function forget(frame:Frame):void {
    frames.delete(frame)
    for(const release of frame.releases??[])release()
    frame.releases?.clear()
    for(const read of frame.selections.values())forgetSelection(read)
    frame.selections.clear()
    for(const read of frame.programFacts)forgetProgramFact(read)
    frame.programFacts.clear()
    for(const [index,keys] of [[rowReaders,frame.rows],[activeRowReaders,frame.activeRows],
      [namespaceReaders,frame.namespaces],[prefixReaders,frame.prefixes],
      [sessionReaders,frame.sessions]] as const) {
      for(const key of keys) {
        const readers=index.get(key)
        readers?.delete(frame)
        if(!readers?.size)index.delete(key)
      }
    }
    for(const child of frame.children)child.parents.delete(frame)
    for(const parent of frame.parents)parent.children.delete(frame)
  }
  function readCurrentOwner(session:RoleplayInputStateSession):CurrentOwner|undefined {
    if(deps.session(session.id)===session)return {agent:deps.agent(session)}
  }
  function ownerMatches(captured:CapturedOwner,includeScope:boolean,readOwner:typeof readCurrentOwner):boolean {
    const current=readOwner(captured.session)
    if(!current||current.agent!==captured.agent)return false
    if(!includeScope)return true
    current.scope??={identity:deps.scopeIdentity?.(captured.session)}
    return current.scope.identity===captured.scopeIdentity
  }
  function nominalCurrent(frame:Frame,readOwner=readCurrentOwner):boolean {
    const valid=!disposed&&!frame.dirty&&ownerMatches(frame,frame.slot!=='closed-data',readOwner)
    if(valid&&(frame.slot==='history'||frame.slot==='closed-data'))deps.assertHistoryAvailable?.(frame.session)
    return valid
  }
  function programFactOwnerCurrent(read:ProgramFactRead,readOwner=readCurrentOwner):boolean {
    return read.active&&ownerMatches(read,true,readOwner)
  }
  function current(frame:Frame):boolean {
    // Completed independent reads may supply DATA to an audit. Its own Frame
    // cannot prove itself current, including through a dependency cycle.
    const visiting=new Set<Frame>(),completed=new Set<Frame>(),
      pending:{frame:Frame;exit:boolean}[]=[{frame,exit:false}]
    // All frames still compare their own captured identities. This synchronous
    // walk can share the registry observation for the same actual Session.
    const owners=new Map<RoleplayInputStateSession,CurrentOwner>()
    const observeOwner:typeof readCurrentOwner=session=>{
      const observed=owners.get(session)
      if(observed)return observed
      const owner=readCurrentOwner(session)
      if(owner)owners.set(session,owner)
      return owner
    }
    while(pending.length) {
      const next=pending.pop()!,candidate=next.frame
      if(next.exit) {
        for(const read of candidate.programFacts) {
          if(!programFactOwnerCurrent(read,observeOwner)) {markDirty(candidate);return false}
        }
        // Entry already checked identity; these dependency reads are synchronous.
        visiting.delete(candidate);completed.add(candidate)
      }else {
        if(completed.has(candidate))continue
        if(candidate===readingProgramFact?.frame||!nominalCurrent(candidate,observeOwner)||visiting.has(candidate)) {
          markDirty(candidate);return false
        }
        visiting.add(candidate);pending.push({frame:candidate,exit:true})
        if(candidate.slot!=='closed-data') {
          for(const child of [...candidate.children].reverse())pending.push({frame:child,exit:false})
        }
      }
    }
    return true
  }
  function check(frame:Frame):void {
    metrics.checkpoints++
    if(!current(frame))throw Error('INPUT_STATE_CAPTURE_CHANGED')
  }
  function connect(frame:Frame):void {
    const parent=capturing??readingProgramFact?.frame
    if(parent&&parent!==frame) {
      // A closed proof may retain other closed facts, never the mutable
      // current schema/head/Source read. Their invalidation lifetime differs.
      if(parent.slot==='closed-data'&&frame.slot!=='closed-data')throw Error('CLOSED_DATA_DEPENDENCY_NOT_CLOSED')
      parent.children.add(frame);frame.parents.add(parent)
    }
  }
  function handle<T>(frame:Frame,data:T):RoleplayInputStateRead<T> {
    const result={data,current:()=>{
      const valid=current(frame)
      if(valid)connect(frame)
      return valid
    },assertCurrent:()=>{check(frame);connect(frame)}}
    handles.set(result,frame)
    return result
  }
  function reuse<T>(slot:'schema'|'source',id:string,key:string,matches:(data:T)=>boolean):
    RoleplayInputStateRead<T>|undefined {
    const frame=slots.get(slot+'\0'+id+'\0'+key)
    if(!frame||!current(frame)||!matches(frame.data as T))return
    connect(frame)
    return handle(frame,frame.data as T)
  }
  function read<T>(slot:Slot,id:string,key:string,compute:()=>T,cache:boolean,identity?:string,
    sourceOutputs?:RoleplayInputStateScope['outputRows'],prepare?:()=>void)
    :RoleplayInputStateRead<T> {
    if(disposed)throw Error('INPUT_STATE_OWNER_DISPOSED')
    const session=deps.session(id)
    if(!session)throw Error('INPUT_STATE_SESSION_INACTIVE')
    const slotKey=slot+'\0'+id+'\0'+key,previous=cache?slots.get(slotKey):undefined,
      declaredOutputs=sourceOutputs&&new Set(sourceOutputs.map(row=>address(row.table,row.key)))
    if(previous&&previous.identity===identity&&(!declaredOutputs
      ||declaredOutputs.size===previous.outputRows.size&&[...declaredOutputs].every(row=>previous.outputRows.has(row)))
      &&current(previous)) {
      metrics.reusedReads++;connect(previous)
      return handle(previous,previous.data as T)
    }
    // Audit table reads belong to its Program footprint. Computing a new
    // Frame here would leave that new read without its own dependencies.
    if(readingProgramFact||standaloneProgramAbsenceAudit) {
      if(readingProgramFact)markDirty(readingProgramFact.frame)
      if(standaloneProgramAbsenceAudit)standaloneProgramAbsenceReentrant=true
      throw programFactError(readingProgramFact?.kind??'absence','REENTRANT_AUDIT')
    }
    if(previous){markDirty(previous);forget(previous);slots.delete(slotKey)}
    if(prepare) {
      // Populate prerequisite slots on a miss without enrolling every prefix
      // into the caller. compute must read its actual direct dependencies.
      const outer=capturing
      capturing=undefined
      try {prepare()}finally {capturing=outer}
    }
    const frame:Frame={slot,session,agent:deps.agent(session),dirty:false,rows:new Set(),activeRows:new Set(),
      sourceMetadataRows:new Map(),selections:new Map(),programFacts:new Set(),namespaces:new Set(),
      prefixes:new Set(),sessions:new Set(),children:new Set(),parents:new Set(),identity,
      outputRows:declaredOutputs??(capturingInputSession===session?capturingInputOutputRows??new Set():new Set()),
      scopeIdentity:deps.scopeIdentity?.(session)}
    frames.add(frame);dependSession(frame,id)
    const outer=capturing
    capturing=frame
    try {
      // This is the sole projection of active/deleted branch facts for a read
      // baseline. Its Domain dependencies are collected with the data below.
      if(slot!=='history'&&slot!=='closed-data') {
        readingActive=true
        try {if(!deps.active(session))throw Error('INPUT_STATE_SESSION_INACTIVE')}
        finally {readingActive=false}
      }
      const data=compute()
      if(data&&typeof data==='object'&&'then' in data)throw Error('INPUT_STATE_ASYNC_CAPTURE')
      frame.data=data;check(frame)
      if(cache)slots.set(slotKey,frame)
      metrics[slot==='schema'?'schemaCaptures':slot==='source'?'sourceCaptures':
        slot==='observation'?'observationCaptures':slot==='history'?'historicalCaptures':slot==='control'?'controlCaptures':
        slot==='closing'?'closingCaptures':'inputCaptures']++
      const result=handle(frame,data)
      capturing=outer;connect(frame)
      return result
    }catch(error){markDirty(frame);forget(frame);throw error}
    finally {capturing=outer}
  }

  /** Reuse only the Domain footprint of the completed Source capture. The
   * identity owns its subscriptions; it never keeps the replaceable DATA read
   * as a child, reparses material, or restores an already dirty owner. */
  function copySourceIdentityFootprint(identity:Frame,source:Frame,seen=new Set<Frame>()):void {
    if(source.slot==='author-identity'||seen.has(source))return
    seen.add(source)
    for(const [index,keys,owned] of [[rowReaders,source.rows,identity.rows],
      [activeRowReaders,source.activeRows,identity.activeRows],
      [namespaceReaders,source.namespaces,identity.namespaces],
      [prefixReaders,source.prefixes,identity.prefixes],
      [sessionReaders,source.sessions,identity.sessions]] as const) {
      for(const key of keys)if(!owned.has(key)){owned.add(key);subscribe(index,key,identity)}
    }
    for(const [key,sha256] of source.sourceMetadataRows)identity.sourceMetadataRows.set(key,sha256)
    for(const read of source.selections.values()) {
      // Pending edit/navigation gates belong to replaceable DATA. Only
      // selected author material contributes to the lasting Source identity.
      if(read.kind!=='selected-data'||identity.selections.has(read.reader))continue
      const copied:DomainSelectionRead={...read,frame:identity,rows:new Set(read.rows)}
      identity.selections.set(read.reader,copied)
      for(const row of copied.rows)subscribe(selectionRows,row,copied)
    }
    for(const child of source.children)copySourceIdentityFootprint(identity,child,seen)
  }
  function captureSourceFrame<T>(id:string,identity:string,compute:()=>T):RoleplayInputSourceFrameRead<T> {
    const readout=read('source',id,'schema-frame',compute,true,identity),dataFrame=handles.get(readout)!
    const slotKey='author-identity\0'+id+'\0schema-frame'
    let author=slots.get(slotKey)
    if(author&&(author.identity!==identity||!current(author))) {
      markDirty(author);forget(author);slots.delete(slotKey);author=undefined
    }
    if(!author) {
      author={slot:'author-identity',session:dataFrame.session,agent:dataFrame.agent,dirty:false,
        rows:new Set(),activeRows:new Set(),sourceMetadataRows:new Map(),selections:new Map(),
        programFacts:new Set(),namespaces:new Set(),prefixes:new Set(),sessions:new Set(),
        children:new Set(),parents:new Set(),identity,scopeIdentity:dataFrame.scopeIdentity,
        outputRows:dataFrame.outputRows}
      frames.add(author);slots.set(slotKey,author)
    }
    copySourceIdentityFootprint(author,dataFrame)
    // Invalidation flows from author identity to DATA, never the reverse.
    dataFrame.children.add(author);author.parents.add(dataFrame)
    const capturedIdentity=author
    return Object.assign(readout,{identityCurrent:()=>{
      const valid=current(capturedIdentity)
      if(valid)connect(capturedIdentity)
      return valid
    }})
  }

  /** Core keeps these read views for all consumers. Only reads during a
   * capture register dependencies; put/update/delete remain the Domain's own
   * ordered methods, and its change event is the single invalidation source. */
  function table<T extends ReadTable>(name:string,actual:T):T&Pick<ReadTable,'entries'>&{
    entriesPrefix(prefix:string|readonly string[]):Iterable<[string,unknown]>
    keysPrefix(prefix:string):IterableIterator<string>
  } {
    if(name==='status')statusVersionOf=actual.versionOf?.bind(actual)
    const methods=new Map<PropertyKey,unknown>()
    const indexes=new Map<string,TablePrefixIndex>()
    function* tableKeys():IterableIterator<string> {
      if(actual.keys)yield* actual.keys()
      else for(const [key] of actual.entries!())yield key
    }
    function indexedKeys(prefixes:readonly string[]):Iterable<string> {
      const identity=JSON.stringify(prefixes)
      let index=indexes.get(identity)
      if(!index) {
        const keys=new Set<string>()
        if(prefixes.length)for(const key of tableKeys()) {
          metrics.inventoryRows++
          if(prefixes.some(prefix=>key.startsWith(prefix)))keys.add(key)
        }
        index={prefixes,keys}
        indexes.set(identity,index)
        let tables=tablePrefixIndexes.get(name)
        if(!tables)tablePrefixIndexes.set(name,tables=new Set())
        tables.add(indexes)
      }
      return index.keys
    }
    function* prefixRows(prefixes:readonly string[]):IterableIterator<[string,unknown]> {
      if(actual.entriesPrefix)yield* actual.entriesPrefix(prefixes)
      else for(const key of indexedKeys(prefixes))yield [key,actual.get(key)]
    }
    return new Proxy(actual,{
      get(target,property) {
        // Source captures compare installed reader identities. Reuse these
        // facade functions, while reading the active capture at call time.
        if(property==='get') {
          if(methods.has(property))return methods.get(property)
          const trackedGet=(key:string)=>{
            metrics.recordReads++
            const value=target.get(key)
            if(readingProgramFact)programFactDependency('rows',address(name,key))
            else if(readingSelection&&(readingSelection.kind==='selected-data'||name==='branch'
              &&(key.startsWith('fork-group-')||key.includes('__fork-anchor-')))) {
              dependSelectionRow(readingSelection,name,key)
            }else if(capturing) {
              if(readingActive)dependActiveRow(capturing,name,key)
              else dependRow(capturing,name,key,value)
            }
            return value
          }
          methods.set(property,trackedGet)
          return trackedGet
        }
        if((property==='entries'||property==='entriesPrefix'||property==='keysPrefix')&&target.entries) {
          if(methods.has(property))return methods.get(property)
          const observeEnumeration=(exactPrefix?:string|readonly string[],queryPrefixes?:readonly string[])=>{
            const prefixes=typeof exactPrefix==='string'?[exactPrefix]:exactPrefix
            const frame=capturing,activeProjection=readingActive,
              variant=name==='branch'&&readingSelection?.kind==='pending-variant'?readingSelection:undefined,
              audit=readingProgramFact
            if(audit) {
              // Full subject membership has no explanatory-row exemption.
              // Additional prefixes and explicit foreign get addresses stay
              // subscribed, including missing rows later read with get.
              if(name==='branch'||name==='status') {
                programFactDependency('namespaces',namespace(name,audit.session.id))
              }
              for(const prefix of prefixes??[])programFactDependency('prefixes',address(name,prefix))
            }else if(variant) {
              // Pointer recovery and ancestor lookup can discover a new group
              // before an anchor exists. Watch the complete navigation namespace.
              pendingVariantGroups.add(variant)
            }else if(frame) {
              // The active-branch projection enumerates the Domain only to find
              // fork tombstones. Its iterator must not make staged numerical
              // work a dependency of frozen author data or a maintenance lease.
              if(exactPrefix!==undefined&&!(queryPrefixes!==undefined&&activeProjection)) {
                // Identity-addressed journals declare their complete namespace,
                // including an absent head and newly appended pending intents.
                for(const prefix of prefixes!) {
                  const ref=address(name,prefix)
                  frame.prefixes.add(ref);subscribe(prefixReaders,ref,frame)
                }
              }else {
                const ref=namespace(activeProjection?'active-'+name:name,frame.session.id)
                frame.namespaces.add(ref);subscribe(namespaceReaders,ref,frame)
              }
            }
            return {prefixes,frame,activeProjection,variant,audit}
          }
          if(property==='keysPrefix') {
            const readKeys=function*(prefix:string) {
              // Subscriptions include future insertions into an empty prefix. An
              // address lookup must never deserialize the payload of a matching row.
              const {frame,audit}=observeEnumeration(prefix,[prefix])
              for(const key of target.keysPrefix?.(prefix)??indexedKeys([prefix])) {
                metrics.inventoryRows++
                if(audit)programFactDependency('rows',address(name,key))
                else if(frame){const sid=sessionOf(key);if(sid)dependSession(frame,sid)}
                yield key
              }
            }
            methods.set(property,readKeys)
            return readKeys
          }
          const trackedEntries=function*(exactPrefix?:string|readonly string[],queryPrefixes?:readonly string[]) {
            const {prefixes,frame,activeProjection,variant,audit}=observeEnumeration(exactPrefix,queryPrefixes)
            const matches=(key:string)=>prefixes?.some(prefix=>key.startsWith(prefix))===true
            for(const [key,value] of queryPrefixes===undefined?target.entries!():prefixRows(queryPrefixes)) {
              metrics.inventoryRows++
              // A table-wide iterator may also include other worldlines. The
              // actual parser still sees them; only this subject's membership
              // and exact records it consumes belong to the capture's lifetime.
              // Global fork groups are navigation, outside numerical/author
              // namespaces. Consumers of a group's data use its exact get.
              const suffix=frame?key.slice(frame.session.id.length+2):''
              if(audit) {
                if(sessionOf(key)===audit.session.id||matches(key)) {
                  programFactDependency('rows',address(name,key))
                }
              }else if(variant&&key.startsWith('fork-group-'))dependSelectionRow(variant,name,key)
              else if(!variant&&frame&&matches(key)) {
                // The subscribed prefix already owns every put/delete in this
                // range. Retain foreign Session lifetime without a second
                // row subscription for each entry in every inventory reader.
                const sid=sessionOf(key)
                if(sid)dependSession(frame,sid)
              }
              else if(!variant&&frame&&exactPrefix===undefined&&!activeProjection&&sessionOf(key)===frame.session.id
                &&!explanatorySuffix(suffix,name)
                &&!(name==='status'&&(suffix==='panel'||/^turn-[0-9]+-[0-9]+$/.test(suffix)))) {
                dependRow(frame,name,key)
              }
              if(frame&&activeProjection&&name==='branch'&&key.startsWith('fork-group-')
                &&forkSubjects(value).includes(frame.session.id)) {
                dependActiveRow(frame,name,key)
              }
              yield [key,value] as [string,unknown]
            }
          }
          const reader=property==='entriesPrefix'?(prefix:string|readonly string[])=>{
            const prefixes=typeof prefix==='string'?[prefix]:[...prefix]
            return trackedEntries(prefixes,prefixes)
          }
            :(prefix?:string|readonly string[])=>trackedEntries(prefix)
          methods.set(property,reader)
          return reader
        }
        const value=Reflect.get(target,property,target)
        if(typeof value!=='function')return value
        if(!methods.has(property))methods.set(property,value.bind(target))
        return methods.get(property)
      },
    }) as T&Pick<ReadTable,'entries'>&{entriesPrefix(prefix:string|readonly string[]):Iterable<[string,unknown]>;
      keysPrefix(prefix:string):IterableIterator<string>}
  }
  function changeForkGroupMembership(key:string,value:unknown) {
    const previous=forkGroupMembership.get(key),subjects=forkSubjects(value)
    for(const sid of previous?.subjects??[]) {
      const groups=forkGroupsBySubject.get(sid)!
      groups.delete(key)
      if(!groups.size)forkGroupsBySubject.delete(sid)
    }
    if(value===undefined){forkGroupMembership.delete(key);forkAddressOrder?.delete(key)}
    else forkGroupMembership.set(key,{order:previous?.order??nextForkGroupOrder++,subjects})
    for(const sid of subjects) {
      let groups=forkGroupsBySubject.get(sid)
      if(!groups)forkGroupsBySubject.set(sid,groups=new Set())
      groups.add(key)
    }
    return new Set([...(previous?.subjects??[]),...subjects])
  }
  function forkGroupKeys(subjects:readonly string[],load:()=>Iterable<[string,unknown]>,
    scoped?:(subjects:readonly string[])=>Iterable<[string,unknown]>|undefined,
    addressOrder?:()=>Iterable<string>):readonly string[] {
    const missing=allForkGroupsLoaded?[]:subjects.filter(sid=>!scopedForkSubjects.has(sid))
    if(missing.length) {
      const outer=capturing,selection=readingSelection
      capturing=undefined;readingSelection=undefined
      try {
        const rows=scoped?.(missing)
        // Keep the previous lookup's tie order using addresses only. The
        // compact catalog and scoped pointers narrow the actual value reads.
        if(rows&&!forkAddressOrder&&addressOrder){
          forkAddressOrder=new Map()
          for(const key of addressOrder())if(key.startsWith('fork-group-'))forkAddressOrder.set(key,nextForkGroupOrder++)
        }
        for(const [key,value] of rows??load())if(value!==undefined)changeForkGroupMembership(key,value)
        if(rows)for(const sid of missing)scopedForkSubjects.add(sid)
        else allForkGroupsLoaded=true
      }
      finally {capturing=outer;readingSelection=selection}
    }
    if(readingSelection?.kind==='pending-variant')pendingVariantGroups.add(readingSelection)
    const keys=new Set<string>()
    for(const sid of subjects) {
      for(const key of forkGroupsBySubject.get(sid)??[])keys.add(key)
      if(capturing&&(readingActive||readingSelection?.kind!=='pending-variant')) {
        // The pending-edit gate already tracks the selected fact across group publications.
        const ref=namespace(readingActive?'active-branch':'fork-group',sid)
        capturing.namespaces.add(ref);subscribe(namespaceReaders,ref,capturing)
      }
    }
    const order=(key:string)=>forkAddressOrder?.get(key)??forkGroupMembership.get(key)!.order
    return [...keys].sort((left,right)=>order(left)-order(right))
  }
  function domainChanged(change:DomainChanged):void {
    if(disposed||change.domain!==deps.domainName)return
    const changedForkSubjects=change.table==='branch'&&change.key.startsWith('fork-group-')
      ?changeForkGroupMembership(change.key,change.operation==='put'?change.value:undefined):undefined
    // Domain changes arrive after its in-memory table update. Refresh built
    // query memberships before any observer or captured branch predicate reads.
    for(const indexes of tablePrefixIndexes.get(change.table)??[])for(const {prefixes,keys} of indexes.values()){
      if(prefixes.some(prefix=>change.key.startsWith(prefix))) {
        if(change.operation==='put')keys.add(change.key)
        else keys.delete(change.key)
      }
    }
    if(change.table==='status') {
      schemaJournalRows.delete(change.key)
      for(const rows of schemaHistoryRows)rows.delete(change.key)
    }
    // Incremental consumers retain their own semantic cursor. This owner is
    // the sole source of actual Domain row changes; consumers do not poll old
    // rows or invent a second publication/version stream to detect mutation.
    for(const observe of domainObservers)observe(change)
    const ref=address(change.table,change.key)
    const expected=expectedPublications.get(ref),published=new Set<ReadonlySet<string>>()
    if(change.operation==='put'&&expected)for(const [owner,value] of expected)if(value===change.value) {
      published.add(owner);expected.delete(owner)
    }
    if(expected&&!expected.size)expectedPublications.delete(ref)
    const audits=new Set(programFactRows.get(ref)),subject=sessionOf(change.key)
    if(subject)for(const read of programFactNamespaces.get(namespace(change.table,subject))??[])audits.add(read)
    for(const [prefix,readers] of programFactPrefixes)if(ref.startsWith(prefix)) {
      for(const read of readers)audits.add(read)
    }
    // Audits are synchronous/read-only. Conservatively reject a publication
    // during one, even before it has discovered that new dependency address.
    if(readingProgramFact)audits.add(readingProgramFact)
    for(const read of audits)if(read.active) {
      // An audit is read-only even at its own declared output. After capture,
      // only producer-declared exact addresses can be output publications;
      // unknown namespace members and prior material are captured inputs.
      if(read===readingProgramFact||!read.outputRows.has(ref)&&!published.has(read.outputRows))markDirty(read.frame)
    }
    for(const [prefix,readers] of prefixReaders)if(ref.startsWith(prefix)) {
      for(const frame of readers)if(!published.has(frame.outputRows))markDirty(frame)
    }
    let sourceMetadata:string|undefined
    for(const frame of rowReaders.get(ref)??[]) {
      if(published.has(frame.outputRows))continue
      const expected=frame.sourceMetadataRows.get(ref)
      if(expected!==undefined) {
        sourceMetadata??=sourceMetadataSha256(change.operation==='put'?change.value:undefined)
        if(sourceMetadata===expected)continue
      }
      markDirty(frame)
    }
    const sid=sessionOf(change.key)
    if(sid)for(const frame of namespaceReaders.get(namespace(change.table,sid))??[]) {
      if(!published.has(frame.outputRows)&&membershipChange(frame,change.table,change.key))markDirty(frame)
    }
    const selectionReads=new Set(selectionRows.get(ref))
    if(change.table==='branch'&&change.key.startsWith('fork-group-')) {
      for(const read of pendingVariantGroups)selectionReads.add(read)
    }
    const outer=capturing
    capturing=undefined
    try {
      for(const read of selectionReads) {
        if(!nominalCurrent(read.frame))continue
        // Refresh unchanged selections too. Their next publication may use a
        // different row. A dirty frame never regains its old write permission.
        forgetSelection(read)
        try {if(evaluateSelection(read)!==read.value)markDirty(read.frame)}
        catch {markDirty(read.frame)}
      }
    }finally {capturing=outer}
    const activeReaders=new Set(activeRowReaders.get(address(change.table,change.key)))
    if(changedForkSubjects||!sid&&change.table==='branch'&&change.key.startsWith('fork-group-')&&change.operation==='put') {
      for(const subject of changedForkSubjects??forkSubjects(change.value)) {
        for(const frame of namespaceReaders.get(namespace('fork-group',subject))??[])
          if(!published.has(frame.outputRows))markDirty(frame)
        for(const frame of namespaceReaders.get(namespace('active-branch',subject))??[])activeReaders.add(frame)
      }
    }
    // Completing a pending fork publishes navigation IDs and timestamps, while
    // the consumed branch remains active. Re-evaluate the actual tombstone
    // predicate once per affected Session only on its durable navigation write;
    // checkpoints still use the captured result without projecting history.
    // Exact group/pointer reads outside this predicate retain full row currency.
    const active=new Map<RoleplayInputStateSession,boolean>()
    capturing=undefined
    try {
      for(const frame of activeReaders) {
        if(!nominalCurrent(frame))continue
        if(!active.has(frame.session)) {
          try {active.set(frame.session,deps.active(frame.session))}
          catch {active.set(frame.session,false)}
        }
        if(!active.get(frame.session))markDirty(frame)
      }
    }finally {capturing=outer}
  }
  function invalidateSession(id:string):void {
    // Control/Native changes revoke state and input captures. Frozen author
    // data has its own exact Domain dependencies and survives a plot edit.
    for(const frame of sessionReaders.get(id)??[])if(frame.slot!=='source'&&frame.slot!=='author-identity'
      &&frame.slot!=='closed-data')markDirty(frame)
  }
  function nativeChanged(session:RoleplayInputStateSession,event:{readonly type:string}):void {
    if(event.type==='roleplay/message-edit'||event.type==='roleplay/author-injection-cleanup')invalidateSession(session.id)
    if(event.type==='compaction/end')for(const frame of sessionReaders.get(session.id)??[]) {
      if(frame.slot==='input')markDirty(frame)
    }
  }
  function releaseSession(id:string):void {
    invalidateSession(id)
    for(const key of schemaJournalRows.keys())if(sessionOf(key)===id)schemaJournalRows.delete(key)
    for(const rows of schemaHistoryRows)for(const key of rows.keys())if(sessionOf(key)===id)rows.delete(key)
    for(const [key,frame] of slots)if(frame.session.id===id){markDirty(frame);forget(frame);slots.delete(key)}
    for(const frame of [...frames])if(frame.session.id===id){markDirty(frame);forget(frame)}
    // Derived readers share this real lifecycle, including a normal detach
    // after their last reservation has already completed.
    for(const observer of sessionReleaseObservers)observer(id)
  }
  function configurationChanged():void {
    // Account configuration replaces consumed DATA, not immutable author
    // identity. Its Domain and Native subscriptions keep their normal currency.
    for(const frame of frames)if(frame.slot!=='author-identity'&&frame.slot!=='closed-data')markDirty(frame)
  }
  function schemaPublished(id:string):void {
    // Historical verification can make a formerly unavailable in-memory view
    // readable without a Domain write. Revoke that negative observation once;
    // warm reads of the already published view do not repeat this transition.
    for(const frame of sessionReaders.get(id)??[]) {
      if(frame.session.id===id&&frame.slot==='observation')markDirty(frame)
    }
  }
  function expectPublication(valueOwner:ReadonlySet<string>,row:{readonly table:string;readonly key:string;readonly value:unknown}) {
    const ref=address(row.table,row.key)
    let owners=expectedPublications.get(ref)
    if(!owners){owners=new Map();expectedPublications.set(ref,owners)}
    // Only this exact producer's own committed Domain emission can be skipped.
    owners.set(valueOwner,row.value)
    return ()=>{
      if(owners.get(valueOwner)===row.value)owners.delete(valueOwner)
      if(!owners.size&&expectedPublications.get(ref)===owners)expectedPublications.delete(ref)
    }
  }
  function captureActualOperation<T>(scope:RoleplayInputStateScope,identity:string,compute:()=>T)
    :RoleplayInputStateRead<T>&{
      readCurrent<R>(compute:()=>R):R
      expectOutput(row:{readonly table:string;readonly key:string;readonly value:unknown}):()=>void
      release():void
    } {
    scope.signal.throwIfAborted();scope.assertOwnerFactsCurrent()
    const outputRows=new Set((scope.outputRows??[]).map(row=>address(row.table,row.key)))
    const readout=read('input',scope.session.id,identity,()=>{
      // Dynamic scope follows the real compute call, including same-session
      // Source children. Cached Source data cannot enroll a fresh opening fact.
      const outer=capturingInputSession,outerOutputs=capturingInputOutputRows
      capturingInputSession=scope.session;capturingInputOutputRows=outputRows
      capturing!.outputRows=outputRows
      try{return compute()}
      finally{capturingInputSession=outer;capturingInputOutputRows=outerOutputs}
    },false)
    const own=handles.get(readout)!
    const assertCurrent=()=>{
      scope.signal.throwIfAborted();scope.assertOwnerFactsCurrent();readout.assertCurrent()
    }
    return {data:readout.data,current:()=>{
      try{assertCurrent();return true}catch{return false}
    },assertCurrent,readCurrent<R>(compute:()=>R):R {
      assertCurrent()
      const outer=capturing,outerSession=capturingInputSession,outerOutputs=capturingInputOutputRows
      // A deferred synchronous DATA read belongs to this same operation's
      // footprint. It cannot create a fresh input or revive a released frame.
      capturing=own;capturingInputSession=scope.session;capturingInputOutputRows=outputRows
      let value:R
      try {value=compute()}
      finally {capturing=outer;capturingInputSession=outerSession;capturingInputOutputRows=outerOutputs}
      assertCurrent()
      return value
    },expectOutput(row){
      assertCurrent()
      return expectPublication(outputRows,row)
    },release(){
      for(const [ref,owners] of expectedPublications) {
        owners.delete(outputRows)
        if(!owners.size)expectedPublications.delete(ref)
      }
      markDirty(own);forget(own)
    }}
  }
  function captureClosing<T>(id:string,compute:()=>T):RoleplayInputStateRead<T>&{release():void} {
    // This fresh basis includes the just-completed Native body. It expires
    // before the transaction writes its own rows; it never grants permission
    // or shares the cached published-state slot with an unfinished commit.
    const readout=read('closing',id,'completion-basis',compute,false),own=handles.get(readout)
    return {...readout,release(){if(own){markDirty(own);forget(own)}}}
  }
  function borrowHistorical<T>(id:string,compute:()=>T,slot:'schema'|'history'='schema'):
    RoleplayInputStateRead<T>&{onInvalidated(notify:()=>void):()=>void;release():void} {
    // Each waiter owns its exact historical dependencies. A different cut or
    // another waiter's release cannot replace this read through a shared slot.
    const readout=read(slot,id,'historical-cut',compute,false),own=handles.get(readout)
    return {...readout,onInvalidated(notify){
      if(!own||own.dirty)return ()=>{}
      own.onInvalidate=notify
      return ()=>{if(own.onInvalidate===notify)own.onInvalidate=undefined}
    },release(){if(own){markDirty(own);own.onInvalidate=undefined;forget(own)}}}
  }
  function captureClosedData<T>(id:string,compute:()=>T) {
    // Each collector starts independently. A caller explicitly uses the fact
    // after the whole finite closure has passed, rather than inheriting the
    // current schema frame/head as a dependency during its construction.
    const outer=capturing
    let readout:RoleplayInputStateRead<T>
    capturing=undefined
    try {readout=read('closed-data',id,'closed-data',compute,false)}finally {capturing=outer}
    const own=handles.get(readout)!,invalidators=new Set<()=>void>()
    own.onInvalidate=()=>{for(const notify of invalidators)notify()}
    // Dependency invalidation is propagated eagerly by markDirty. There is
    // no recursive walk of earlier terminal proofs on a hot gate read.
    return {data:readout.data,current:()=>nominalCurrent(own),use(){
      if(!nominalCurrent(own))throw Error('CLOSED_DATA_FACT_CHANGED')
      connect(own)
      return readout.data
    },onInvalidated(notify:()=>void) {
      invalidators.add(notify)
      return ()=>{invalidators.delete(notify)}
    },dispose(){
      markDirty(own);invalidators.clear();own.onInvalidate=undefined;forget(own)
    }}
  }
  function captureSourceLease<T>(id:string,compute:()=>T) {
    // A live calculation borrows current Source, including shared Source
    // reads. Its private frame expires without retiring those shared reads.
    const outer=capturing
    let readout:RoleplayInputStateRead<T>
    capturing=undefined
    try {readout=read('source',id,'source-lease',compute,false)}finally {capturing=outer}
    const own=handles.get(readout)!,invalidators=new Set<()=>void>()
    own.onInvalidate=()=>{for(const notify of invalidators)notify()}
    return {data:readout.data,current:readout.current,onInvalidated(notify:()=>void) {
      invalidators.add(notify)
      return ()=>{invalidators.delete(notify)}
    },dispose(){
      markDirty(own);invalidators.clear();own.onInvalidate=undefined;forget(own)
    }}
  }
  return {
    table,schemaJournal,schemaHistoryReader,forkGroupKeys,nativeHistory:deps.nativeHistory,
    observeDomainChanges(observe:(change:DomainChanged)=>void) {
      domainObservers.add(observe)
      return ()=>{domainObservers.delete(observe)}
    },
    domainChanged,nativeChanged,configurationChanged,schemaPublished,invalidateSession,releaseSession,
    observeSessionRelease(observer:(id:string)=>void){
      sessionReleaseObservers.add(observer)
      return ()=>{sessionReleaseObservers.delete(observer)}
    },
    captureInput:<T>(scope:RoleplayInputStateScope,compute:()=>T)=>captureActualOperation(scope,'actual-input',compute),
    /** Explicit author-dialogue captures share change-feed/currentness while
     * retaining a separate operation address from the Main input owner. */
    captureAuthorDialog:<T>(scope:RoleplayInputStateScope,operationId:string,compute:()=>T)=>
      captureActualOperation(scope,`author-dialog:${operationId}`,compute),
    /** Ruby's Source/configuration and selected prose are independent of the
     * Main preparation. Each serial task captures its current output inputs. */
    captureRuby:<T>(scope:RoleplayInputStateScope,operationId:string,compute:()=>T)=>
      captureActualOperation(scope,`ruby-analysis:${operationId}`,compute),
    captureClosing,borrowHistorical,captureClosedData,captureSourceLease,readPendingVariantFacts,readSelectedData,
    readProgramAbsenceNamespaceFacts,
    readDataInventory<T>(compute:()=>T):T {
      // The inventory discovers new work. Each selected closed fact captures
      // its own exact reads; the discovery namespace is not a dependency of
      // every prior pair/terminal that merely shares this caller.
      const outer=capturing
      capturing=undefined
      try {return compute()}finally {capturing=outer}
    },
    useClosedDataProof(proof:{current():boolean;onInvalidated(notify:()=>void):()=>void}) {
      if(!proof.current())throw Error('CLOSED_DATA_FACT_CHANGED')
      const frame=capturing
      if(!frame)return
      frame.releases??=new Set()
      frame.releases.add(proof.onInvalidated(()=>markDirty(frame)))
    },
    readProgramOpeningPreparationFacts,
    captureSchema:<T>(id:string,compute:()=>T)=>read('schema',id,'verified-history',compute,true),
    // Only the matching historical cut borrows the current read's dependencies.
    reuseSchema:<T>(id:string,matches:(data:T)=>boolean)=>reuse('schema',id,'verified-history',matches),
    reuseSource:<T>(id:string,kind:RoleplaySourceRead,matches:(data:T)=>boolean)=>reuse('source',id,kind,matches),
    captureSource:<T>(id:string,kind:RoleplaySourceRead,compute:()=>T,
      outputs?:RoleplayInputStateScope['outputRows'],identity?:string)=>{
      const captured=read('source',id,kind,compute,true,identity,outputs),owner=handles.get(captured)!
      return {...captured,expectOutput(row:{readonly table:string;readonly key:string;readonly value:unknown}) {
        captured.assertCurrent()
        return expectPublication(owner.outputRows,row)
      }}
    },
    captureOriginal:<T>(id:string,identity:string,compute:()=>T)=>
      read('source',id,`schema-original:${identity}`,compute,true),
    captureSourceFrame,
    captureObservation:<T>(id:string,compute:()=>T,purpose='input-observation')=>
      read('observation',id,purpose,compute,true),
    /** Reusable historical DATA has no admission or active-branch authority.
     * Exact reads inside compute register the dependencies of this proof. */
    captureHistoricalFacts:<T>(id:string,purpose:string,compute:()=>T,prepare?:()=>void)=>
      read('history',id,purpose,compute,true,undefined,undefined,prepare),
    /** Immutable Native/Domain DATA whose exact dependencies are closed facts.
     * Eager invalidation covers their ancestors; current Source and selected
     * head authority stay with the enclosing live consumer. */
    captureClosedHistoricalFacts:<T>(id:string,purpose:string,compute:()=>T,prepare?:()=>void,identity?:string)=>
      read('closed-data',id,purpose,compute,true,identity,undefined,prepare),
    capturePlayerLedger:<T>(id:string,compute:()=>T)=>read('control',id,'schema-player-ledger',compute,true),
    currentSession:(id:string)=>[...(sessionReaders.get(id)??[])].some(frame=>frame.session.id===id&&current(frame)),
    diagnostics:()=>({...metrics}),
    dispose(){
      disposed=true
      for(const frame of [...frames]){markDirty(frame);forget(frame)}
      slots.clear();schemaJournalRows.clear();statusVersionOf=undefined
      forkGroupMembership.clear();forkGroupsBySubject.clear()
      scopedForkSubjects.clear();forkAddressOrder?.clear()
      expectedPublications.clear()
      for(const rows of schemaHistoryRows)rows.clear()
      schemaHistoryRows.clear()
      domainObservers.clear()
      for(const tables of tablePrefixIndexes.values())for(const indexes of tables)indexes.clear()
      tablePrefixIndexes.clear()
      sessionReleaseObservers.clear()
    },
  }
}
export type RoleplayInputStateOwner=ReturnType<typeof createRoleplayInputStateOwner>
