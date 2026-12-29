/** Actual fork reservation/commit owner for a schema numerical baseline.
 * Cold reads verify immutable facts and Native ancestry; they never complete a
 * partial reservation or recreate the parent's input/maintenance permissions. */
import {isDeepStrictEqual} from 'node:util'
import {recordSha256} from './roleplay-data.js'
import {withTavernLock} from './tavern-task-support.js'
import {schemaOpeningNativeAnchor} from './roleplay-mvu-schema-opening-types.js'
import {openingVariantActivationSeedKey} from './roleplay-opening-variant-activation.js'
import {createRoleplayMvuLineage} from './roleplay-mvu-lineage.js'
import {createRoleplayMvuFrozenLineage} from './roleplay-mvu-frozen-lineage.js'
import {frozenInheritanceRefV1,tavernSourceReadyKeyV1} from './roleplay-tavern-source-inheritance-data.js'
import type {MvuFrozenLineageDeps,MvuDerivedSourceProofUnion} from './roleplay-mvu-frozen-lineage.js'
import type {TavernSourceFrozenRefV1,TavernSourceInheritanceRefV1,TavernSourcePreparedV1,TavernSourceInheritanceReadyBindingV1}
  from './roleplay-tavern-source-inheritance-types.js'
import type {MvuSchemaPrefixInputClosure,FrozenInputsReadContext,RetainFrozenInputs}
  from './roleplay-mvu-schema-frozen-prefix-input.js'
import {prefixInputBinding,createRoleplayMvuSchemaPrefixInputs,validateMvuSchemaPrefixInputClosure,visitMvuSchemaArchiveClosureFiles}
  from './roleplay-mvu-schema-frozen-prefix-input.js'
import {createMvuNumericalPublicationOwner} from './roleplay-mvu-numerical-publication.js'
import {validateMvuSchemaDerivedPrepared,validateMvuSchemaDerivedBasis,resolveMvuSchemaDerivedBasis,
  createMvuSchemaDerivedPrepared,createMvuSchemaDerivedBasis,mvuSchemaDerivedGenesis,
  mvuSchemaJournalOwners,readMvuSchemaDerivedPrepared,
  mvuSchemaDerivedPreparedKey,mvuSchemaDerivedBasisKey,mvuSchemaDerivedEventKey,mvuSchemaDerivedHeadKey,
  mvuSchemaPrefixClosureKey,mvuSchemaPrefixStorageScope,sealMvuSchemaInheritanceFact,
  readMvuSchemaDerivedArchivePublication,readMvuSchemaDerivedRootPublication,readMvuSchemaDerivedRootDenialPublication,
  visitMvuSchemaStoredJournalReferences}
  from './roleplay-mvu-schema-derived-types.js'
import type {Session,SessionEvent} from 'dsh-nexttavern-native-session'
import {sessionEventPrefix,type SessionHistoryReader} from './session-history.js'
import type {MvuLineageDeps,MvuDerivedSourceProof} from './roleplay-mvu-lineage.js'
import type {MvuSchemaDerivedPrepared,MvuSchemaDerivedPreparedV2,MvuSchemaDerivedBasis,MvuSchemaDerivedGenesis,
  MvuSchemaFrozenPrefix,MvuSchemaStoredFrozenPrefix,MvuSchemaHistoryBasisRef,MvuSchemaPrefixClosureRef}
  from './roleplay-mvu-schema-derived-types.js'
import {validateMvuSchemaStoryRevisionBasis} from './roleplay-mvu-schema-story-types.js'
import type {MvuSchemaStoryRevisionBasis} from './roleplay-mvu-schema-story-types.js'
import type {ArchivedSourceRecord} from './roleplay-storage.js'
import type {ForkAnchor,ForkPreparationOperation} from './roleplay-worldline-types.js'
import type {ForkReservation} from './roleplay-branch-routes-types.js'
import type {SchemaJournalReady,SchemaJournalRecordOwner,SchemaJournalRef} from './roleplay-mvu-schema-journal.js'
import type {MvuSchemaPublishedRootProjectionV2} from './roleplay-mvu-schema-story-core.js'
import {isAuthorHostJournalReadyV5} from './roleplay-mvu-schema-journal.js'
import type {AuthorNativeProgramV1} from './author-native-program.mjs'

interface Table {get(key:string):unknown;put(key:string,value:unknown):Promise<unknown>;entries():Iterable<[string,unknown]>}
type DerivedSession=Pick<Session,'id'|'header'|'snapshotEvents'|'inheritedEventCount'>
type PublishedEpochRead={current():boolean;onInvalidated?(notify:()=>void):()=>void}
interface ForkPublicationRead {
  current():boolean
  onInvalidated(notify:()=>void):()=>void
  release():void
}
export interface MvuSchemaForkCapture {
  readonly prefix:MvuSchemaFrozenPrefix
  /** The same completed fold, for a live revision reader; never serialized. */
  readonly ready?:SchemaJournalReady
  readonly closure?:MvuSchemaPrefixInputClosure
  readonly assertCurrent?:()=>void
  readonly release?:()=>void
  readonly takePublicationRead?:()=>ForkPublicationRead|undefined
  /** Retain the selected DATA before publishing a basis or child closure. */
  readonly retainInputs?:RetainFrozenInputs
  readonly nativeProgram?:Readonly<{program:AuthorNativeProgramV1;epochRef:SchemaJournalReady['epochRef']}>
  readonly historical?:Readonly<{historyBasis:MvuSchemaHistoryBasisRef;parentSourceSha256:string;
    closure:MvuSchemaPrefixInputClosure;assertCurrent():void;retainInputs?:RetainFrozenInputs}>
}
export interface MvuSchemaDerivedDeps extends MvuLineageDeps {
  branch:Table
  status:Table
  recordOwner?:SchemaJournalRecordOwner
  session(sid:string):DerivedSession|undefined
  nativeHistory?:Pick<SessionHistoryReader,'events'>
  /** The DATA owner retains the historical result and its exact dependencies;
   * current Source checks remain in the consuming operation's capture. */
  captureRead?<T>(sid:string,compute:()=>T):{readonly data:T}
  reuseRead?<T>(sid:string,matches:(data:T)=>boolean):{readonly data:T}|undefined
  capturePublishedEpoch?(sid:string,read:()=>void):PublishedEpochRead
  sourceMutationPending?(sid:string):boolean
  withSourceLock<T>(sid:string,action:()=>Promise<T>):Promise<T>
  sourceInheritance?:MvuFrozenLineageDeps['sourceInheritance']
  readSourceDescriptor?:MvuFrozenLineageDeps['readSourceDescriptor']
  history:{
    captureForkPrefix(sid:string,nativeCut:number):MvuSchemaForkCapture
    captureReservedRootForkPrefix?(sid:string,nativeCut:number,anchor?:ForkAnchor):MvuSchemaForkCapture|undefined
    rootForkCutCurrent?(sid:string,nativeCut:number,nativePrefixSha256:string):boolean
    capturePublishedRootProjection?(prefix:MvuSchemaFrozenPrefix,ready:SchemaJournalReady):MvuSchemaPublishedRootProjectionV2|undefined
    recoverPublishedRootProjection?(stored:MvuSchemaStoredFrozenPrefix,projection:MvuSchemaPublishedRootProjectionV2):
      {prefix:MvuSchemaFrozenPrefix;ready:SchemaJournalReady;publish():void}|undefined
    publishedRootProjectionCurrent?(prefix:MvuSchemaFrozenPrefix):boolean
    captureRevisionForkPrefix?(sid:string,nativeCut:number):MvuSchemaForkCapture
    recoverForkPrefix(prefix:MvuSchemaFrozenPrefix,events:readonly SessionEvent[],
      initial?:MvuSchemaDerivedGenesis):SchemaJournalReady|undefined
    recoverFrozenForkPrefix?(prefix:MvuSchemaFrozenPrefix,events:readonly SessionEvent[],
      initial:MvuSchemaDerivedGenesis|undefined,closure:MvuSchemaPrefixInputClosure,
      subjectSessionId?:string,readContext?:FrozenInputsReadContext,storageScope?:string):SchemaJournalReady|undefined
    publishedForkPrefixCurrent?(ready:SchemaJournalReady,prefix:MvuSchemaFrozenPrefix,
      childId:string,parentId:string):boolean
    verifyForkPrefix(prefix:MvuSchemaFrozenPrefix,events:readonly SessionEvent[],
      initial?:MvuSchemaDerivedGenesis):boolean
    captureFrozenForkPrefix?(prefix:MvuSchemaFrozenPrefix,events:readonly SessionEvent[],
      initial?:MvuSchemaDerivedGenesis,capturedReady?:SchemaJournalReady):{closure:MvuSchemaPrefixInputClosure;assertCurrent():void;ready:SchemaJournalReady;
        retainInputs?:RetainFrozenInputs;release?():void}
    captureAncestorForkPrefix?(prefix:MvuSchemaFrozenPrefix,events:readonly SessionEvent[],
      initial:MvuSchemaDerivedGenesis|undefined,closure:MvuSchemaPrefixInputClosure,
      subjectSessionId?:string,storageScope?:string,checkedOpening?:SchemaJournalReady):
      {prefix:MvuSchemaFrozenPrefix;ready?:SchemaJournalReady;closure:MvuSchemaPrefixInputClosure;assertCurrent():void;
        retainInputs?:RetainFrozenInputs;nativeProgram?:MvuSchemaForkCapture['nativeProgram']}
    verifyFrozenForkPrefix?(prefix:MvuSchemaFrozenPrefix,events:readonly SessionEvent[],
      initial:MvuSchemaDerivedGenesis|undefined,closure:MvuSchemaPrefixInputClosure,subjectSessionId?:string):boolean
  }
}
const same=(left:unknown,right:unknown)=>left===right||recordSha256(left)===recordSha256(right)
// Both prefixes hold normalized JSON. Recutting changes their frontier, but
// their origin must match in full, including legacy inline author material.
function samePrefixOrigin(selected:MvuSchemaFrozenPrefix,prior:MvuSchemaFrozenPrefix):boolean {
  return selected.sessionId===prior.sessionId&&selected.inheritedEventCount===prior.inheritedEventCount
    &&selected.sourceSha256===prior.sourceSha256&&isDeepStrictEqual(selected.original,prior.original)
    &&isDeepStrictEqual(selected.seed,prior.seed)&&isDeepStrictEqual(selected.initial,prior.initial)
}
function fail(code:string):never {throw Error(code)}
interface PublishedRootForkReceiptV2 {
  schemaVersion:2
  encoding:'native-mvu-schema-published-root-fork-v2'
  ownerSessionId:string
  nativeCut:number
  nativePrefixSha256:string
  sourceSha256:string
  prefixSha256:string
  basis:SchemaJournalRef
  projection:MvuSchemaPublishedRootProjectionV2
}
const rootForkReceiptKey=(sid:string)=>`${sid}__mvu-schema-published-root-fork`
interface OrdinaryPrefixDonorV1 {
  schemaVersion:1
  encoding:'native-mvu-schema-ordinary-prefix-donor-v1'
  donorSessionId:string
  closureSha256:string
}
const ordinaryPrefixDonorKey=(sid:string,{nativeCut,nativePrefixSha256}:MvuSchemaFrozenPrefix['journal'])=>
  `${sid}__mvu-schema-ordinary-prefix-donor-${nativeCut}-${nativePrefixSha256}`

type ArchiveTable=Pick<Table,'get'>&{keysPrefix?(prefix:string):Iterable<string>}
type ArchiveSource={prepared:TavernSourcePreparedV1;binding:TavernSourceInheritanceReadyBindingV1}

/** Retain the actual stored generations and immutable status rows that a
 * surviving branch can reopen, including historical re-cuts. The Source
 * collector supplies only already joined transactions on its Native lineage. */
export function visitMvuSchemaArchiveRecords(tables:{branch:ArchiveTable;status:ArchiveTable},
  sessionId:string,sources:ReadonlyMap<string,ArchiveSource>,visit:(row:ArchivedSourceRecord)=>void) {
  const byBasis=new Map([...sources].map(([id,source])=>[mvuSchemaDerivedBasisKey(id),source]))
  const visited=new Map<string,string>(),genesis=new Set<string>(),closures=new Set<string>()
  const unavailable=()=>fail('ARCHIVE_PURGE_EXTERNAL_SOURCE')
  const include=(table:ArchivedSourceRecord['table'],ownerSessionId:string,key:string)=>visit({table,ownerSessionId,key})
  const statusJournal=(ownerSessionId:string,key:string)=>include('status',ownerSessionId,key)
  function history(ref:MvuSchemaHistoryBasisRef|null) {
    if(ref)basis(ref.basisKey,ref.basisSha256)
  }
  function seed(prefix:MvuSchemaStoredFrozenPrefix) {
    if(prefix.seed.kind==='derived')basis(prefix.seed.basisKey,prefix.seed.basisSha256,true)
  }
  function revision(raw:unknown,ref:SchemaJournalRef) {
    const selected=validateMvuSchemaStoryRevisionBasis(raw as MvuSchemaStoryRevisionBasis,ref)
    if(selected.schemaVersion===2)
      visitMvuSchemaStoredJournalReferences(selected.prefix,tables.status,new Set([selected.prefix.sessionId]),statusJournal)
    history(selected.historyBasis)
    seed(selected.prefix)
    return selected.closure
  }
  function basis(key:string,sha256?:string,needsGenesis=false) {
    const tx=byBasis.get(key)
    if(!tx)return unavailable()
    const sid=tx.prepared.childSessionId
    let digest=visited.get(key)
    if(digest===undefined) {
      const {basisSha256,prepared}=readMvuSchemaDerivedArchivePublication(tables.branch.get(key),{
        get(preparedKey){
          const raw=tables.branch.get(preparedKey)
          if(raw!==undefined)include('branch',sid,preparedKey)
          return raw
        },
      },frozenInheritanceRefV1(tx.prepared),tx.binding)
      if(prepared.childSessionId!==sid||tx.prepared.nativeCut.kind!=='native-fork'
        ||prepared.seedLength!==tx.prepared.nativeCut.seedLength)return unavailable()
      digest=basisSha256
      visited.set(key,digest)
      include('branch',sid,key)
      const {prefix,prefixClosureRef:ref}=prepared,scope=mvuSchemaPrefixStorageScope(sid,ref)
      visitMvuSchemaStoredJournalReferences(prefix,tables.status,mvuSchemaJournalOwners(tx.prepared),statusJournal)
      if(!closures.has(ref.key)) {
        closures.add(ref.key)
        visitMvuSchemaArchiveClosureFiles(tables,scope,ref,prefixInputBinding(prefix),include,revision)
      }
      if(prepared.schemaVersion===3)history(prepared.historyBasis)
      seed(prefix)
      // A later fork into this prefix's earlier Native range reopens the
      // container belonging to the generation that first published it.
      if(prefix.inheritedEventCount>0&&prefix.sessionId!==sid)basis(mvuSchemaDerivedBasisKey(prefix.sessionId))
    }
    if(sha256!==undefined&&digest!==sha256)return unavailable()
    if(needsGenesis&&!genesis.has(sid)) {
      const eventKey=mvuSchemaDerivedEventKey(sid),headKey=mvuSchemaDerivedHeadKey(sid)
      const event=tables.status.get(eventKey) as MvuSchemaDerivedGenesis['event']|undefined,
        head=tables.status.get(headKey) as MvuSchemaDerivedGenesis['head']|undefined
      if(event?.encoding!=='native-mvu-schema-derived-event-v1'||head?.encoding!=='native-mvu-schema-derived-head-v1'
        ||event.sessionId!==sid||head.sessionId!==sid||event.basisSha256!==digest||head.basisSha256!==digest
        ||head.eventId!==event.eventId||head.eventSha256!==event.eventSha256)return unavailable()
      genesis.add(sid)
      statusJournal(sid,eventKey);statusJournal(sid,headKey)
    }
  }
  basis(mvuSchemaDerivedBasisKey(sessionId),undefined,true)
}

export function createRoleplayMvuSchemaDerived(deps:MvuSchemaDerivedDeps) {
  const publication=createMvuNumericalPublicationOwner(deps.status)
  const prefixInputs=createRoleplayMvuSchemaPrefixInputs({branch:deps.branch,status:deps.status})
  type InputClosurePublication=NonNullable<ReturnType<typeof prefixInputs.readPublishedClosure>>
  const lineage=createRoleplayMvuLineage(deps)
  const frozenLineage=deps.sourceInheritance&&deps.readSourceDescriptor?createRoleplayMvuFrozenLineage({
    ...deps,sourceInheritance:deps.sourceInheritance,readSourceDescriptor:deps.readSourceDescriptor}):undefined
  type PendingCut={prefix:MvuSchemaFrozenPrefix;read:ForkPublicationRead}
  type ReservationOwner={prepared:MvuSchemaDerivedPrepared;record:object;ready:SchemaJournalReady;
    cut?:PendingCut;ordinaryDonor?:{key:string;receipt:OrdinaryPrefixDonorV1}}
  type PublishedCut=PendingCut&{storageScope:string;prefixClosureRef:MvuSchemaPrefixClosureRef;
    ready:SchemaJournalReady;epoch:PublishedEpochRead;release():void}
  const reservations=new Map<string,ReservationOwner>()
  let publishedRootCut:PublishedCut|undefined
  type PublishedGenesis=Pick<ReservationOwner,'prepared'|'record'|'ready'>&{genesis:MvuSchemaDerivedGenesis}
  // Keep the latest handoff alive between Native registration and the Reader's
  // first read. Earlier conversations may release their full numerical history.
  let latestBirth:{basis:object;publication:PublishedGenesis;unsubscribe?:()=>void}|undefined
  function releaseLatestBirth() {
    latestBirth?.unsubscribe?.()
    latestBirth=undefined
  }
  const publishedBirths=new WeakMap<object,{
    publication:WeakRef<PublishedGenesis>
    program:AuthorNativeProgramV1|null
    epochRead?:PublishedEpochRead
  }>()
  let disposed=false
  function prefix(session:DerivedSession,cut:number):readonly SessionEvent[] {
    const events=deps.nativeHistory?.events<SessionEvent>(session)??session.snapshotEvents()
    if(!Number.isSafeInteger(cut)||cut<1||cut>events.length) {
      fail('SCHEMA_DERIVED_PREFIX_UNPROVEN')
    }
    return sessionEventPrefix(events,cut)
  }
  function operationCurrent(prepared:MvuSchemaDerivedPrepared,stage:'preparing'|'reserved'='reserved'):boolean {
    const operation=deps.branch.get(`fork-op-${prepared.operationId}`) as ForkPreparationOperation & {
      reservedChildSessionId?:string;childSessionId?:string;state?:string;abortedAt?:number}|undefined
    if(!operation||operation.operationId!==prepared.operationId||operation.state==='failed'
      ||operation.state==='aborted'||operation.abortedAt
      ||operation.anchor.sourceSessionId!==prepared.parentSessionId)return false
    if(stage==='preparing') {
      // Native's reserve callback supplies the exact cut/child before the
      // route persists its reservation. Normalize only that cut field; every
      // other anchor field and any existing child selection must still agree.
      const anchor={...operation.anchor,expectedSeedLength:prepared.seedLength},
        child=operation.reservedChildSessionId??operation.childSessionId??prepared.childSessionId
      return child===prepared.childSessionId&&recordSha256(anchor)===prepared.anchorSha256
    }
    // Commit/publication and legacy cold verification require the actual
    // durable reservation, never the callback's preparation-only normalization.
    return operation.reservedChildSessionId===prepared.childSessionId
      &&recordSha256(operation.anchor)===prepared.anchorSha256
      &&operation.anchor.expectedSeedLength===prepared.seedLength
  }
  function nativeBasisCurrent(prepared:Pick<MvuSchemaDerivedPrepared,'parentSessionId'|'parentInheritedEventCount'>):boolean {
    return deps.readSession(prepared.parentSessionId)?.inheritedEventCount===prepared.parentInheritedEventCount
  }
  async function putExact(table:Table,key:string,value:unknown):Promise<void> {
    const existing=table.get(key)
    if(existing!==undefined) {
      if(existing!==value&&!same(existing,value))fail('SCHEMA_DERIVED_WRITE_CONFLICT')
      return
    }
    try {await table.put(key,value)}
    catch { /* Retain the original intent and confirm only exact committed bytes. */ }
    const committed=table.get(key)
    // Callers supply finalized immutable DATA. The same record returned by
    // storage after the write is already the exact object we submitted.
    if(committed!==value&&!same(committed,value))fail('SCHEMA_DERIVED_WRITE_UNCONFIRMED')
  }
  type Successor=MvuDerivedSourceProofUnion|TavernSourceFrozenRefV1
  type FrozenLineage=ReturnType<typeof createRoleplayMvuFrozenLineage>
  type FrozenPrepared=ReturnType<FrozenLineage['prepared']>
  type HistoricalSources=NonNullable<Parameters<FrozenLineage['historicalPrepared']>[3]>
  function historicalSource(prior:MvuDerivedSourceProofUnion,next:Successor,subjectSessionId:string,
    closedSources?:HistoricalSources):boolean {
    if(next.encoding==='native-tavern-source-inheritance-frozen-ref-v1')
      return frozenLineage?.historicalPrepared(prior,next,subjectSessionId,closedSources)===true
    if(next.schemaVersion!==1)return frozenLineage?.historical(prior,next,subjectSessionId)===true
    return prior.schemaVersion===1&&lineage.historical(prior,next)
  }
  function sourceCurrent(source:MvuDerivedSourceProofUnion,current:boolean,subjectSessionId:string):boolean {
    if(source.schemaVersion!==1)return frozenLineage
      ?current?frozenLineage.current(source):frozenLineage.verifyDenialBindingFacts(source,subjectSessionId):false
    return current?lineage.current(source):lineage.verifyDenialBindingFacts(source)
  }
  function verifyPrepared(input:MvuSchemaDerivedPrepared,history:readonly SessionEvent[]|(()=>readonly SessionEvent[]),
    source:Successor,seen:Set<string>,subjectSessionId:string,closedSource?:FrozenPrepared,
    readContext?:FrozenInputsReadContext,published?:SchemaJournalReady)
    :{prepared:MvuSchemaDerivedPrepared;ready:SchemaJournalReady;inputClosure?:InputClosurePublication} {
    const prepared=validateMvuSchemaDerivedPrepared(input)
    if(!nativeBasisCurrent(prepared)
      ||prepared.schemaVersion===1&&!operationCurrent(prepared))fail('SCHEMA_DERIVED_BASIS_UNPROVEN')
    let actualSource=closedSource
    if(prepared.schemaVersion!==1) {
      actualSource??=frozenLineage?.prepared(prepared.childSessionId)
      if(!actualSource||!same(actualSource.ref,prepared.sourcePreparedRef)
        ||actualSource.parentSourceSha256!==prepared.parentSourceSha256
        ||actualSource.frozen.nativeCut.parentInheritedEventCount!==prepared.parentInheritedEventCount)
        fail('SCHEMA_DERIVED_FROZEN_SOURCE_CHANGED')
    }
    let inputClosure:InputClosurePublication|undefined
    if(prepared.schemaVersion!==1) {
      const ref=prepared.prefixClosureRef
      inputClosure=prefixInputs.readPublishedClosure(mvuSchemaPrefixStorageScope(prepared.childSessionId,ref),ref)
      if(!inputClosure)fail('SCHEMA_DERIVED_HISTORY_UNPROVEN')
      // The reservation already folded the parent, including its own ancestors.
      // A child reading that published cut can consume the completed journal.
      if(published&&subjectSessionId===prepared.childSessionId
        &&deps.history.publishedForkPrefixCurrent?.(published,prepared.prefix,subjectSessionId,prepared.parentSessionId))
        return {prepared,ready:published,inputClosure}
    }
    const events=typeof history==='function'?history():history
    if(events.length!==prepared.seedLength)fail('SCHEMA_DERIVED_BASIS_UNPROVEN')
    const seed=prepared.prefix.seed
    const successor=prepared.schemaVersion!==1?prepared.sourcePreparedRef:source
    let initial:MvuSchemaDerivedGenesis|undefined
    if(prepared.schemaVersion===3) {
      const {basisKey,basisSha256}=prepared.historyBasis,
        {basis:container}=historyContainer(basisKey,events.length,subjectSessionId,basisSha256),
        prior=container.prepared.prefix,selected=prepared.prefix
      if(!samePrefixOrigin(selected,prior))fail('SCHEMA_DERIVED_PARENT_UNPROVEN')
      if(seed.kind==='derived')initial=readAncestorGenesis(selected.sessionId,events,seen,subjectSessionId,readContext)
    }else if(seed.kind==='derived')initial=readHistorical(prepared.parentSessionId,events,successor,seen,
      subjectSessionId,actualSource,readContext)
    if(seed.kind==='derived'&&(!initial||initial.basisKey!==seed.basisKey||initial.basisSha256!==seed.basisSha256)) {
      fail('SCHEMA_DERIVED_PARENT_UNPROVEN')
    }
    // The journal's recovery already verifies the actual Native cut against
    // its recorded prefix. A second digest here would serialize the same log.
    let ready:SchemaJournalReady|undefined
    if(prepared.schemaVersion!==1) {
      const ref=prepared.prefixClosureRef,storageScope=mvuSchemaPrefixStorageScope(prepared.childSessionId,ref)
      // Frozen history verifies the closure body and the selected Native cut.
      ready=deps.history.recoverFrozenForkPrefix?.(prepared.prefix,events,initial,inputClosure!.closure,
        subjectSessionId,ref.scope&&readContext?prefixInputs.readContextAtScope(readContext,storageScope):readContext,
        storageScope)
    }else ready=deps.history.recoverForkPrefix(prepared.prefix,events,initial)
    if(!ready)fail('SCHEMA_DERIVED_HISTORY_UNPROVEN')
    return {prepared,ready,inputClosure}
  }
  function assertReservationNative(prepared:MvuSchemaDerivedPrepared,session:DerivedSession) {
    if(!nativeBasisCurrent(prepared))fail('SCHEMA_DERIVED_BASIS_UNPROVEN')
    if(session.id===prepared.childSessionId) {
      // Native published this reservation's seed under the child ID, with the
      // actual parent and copied cut. The Source owner also closes this cut.
      if(session.header.parentSession!==prepared.parentSessionId||session.inheritedEventCount!==prepared.seedLength)
        fail('SCHEMA_DERIVED_BASIS_UNPROVEN')
    }else if(session.id!==prepared.parentSessionId)fail('SCHEMA_DERIVED_BASIS_UNPROVEN')
  }
  function verifyReservation(owner:ReservationOwner,session:DerivedSession):
    {prepared:MvuSchemaDerivedPrepared;ready:SchemaJournalReady} {
    const {prepared,ready}=owner
    assertReservationNative(prepared,session)
    if(prepared.schemaVersion!==1) {
      const actual=frozenLineage?.prepared(prepared.childSessionId)
      if(!actual||!same(actual.ref,prepared.sourcePreparedRef)
        ||actual.parentSourceSha256!==prepared.parentSourceSha256
        ||actual.frozen.nativeCut.parentInheritedEventCount!==prepared.parentInheritedEventCount)
        fail('SCHEMA_DERIVED_FROZEN_SOURCE_CHANGED')
    }
    // The reservation already owns this exact completed historical fold and
    // closure. Current Native/Source checks do not recreate its read scopes.
    return {prepared,ready}
  }
  function closedRows(basis:Parameters<typeof mvuSchemaDerivedGenesis>[0],ready:SchemaJournalReady,
    genesis:MvuSchemaDerivedGenesis=mvuSchemaDerivedGenesis(basis,ready)):MvuSchemaDerivedGenesis {
    const sid=genesis.sessionId
    // The prepared record was already resolved in the basis's branch view.
    // Event and head are the remaining independent publication rows.
    if(!same(deps.status.get(mvuSchemaDerivedEventKey(sid)),genesis.event)
      ||!same(deps.status.get(mvuSchemaDerivedHeadKey(sid)),genesis.head))fail('SCHEMA_DERIVED_GENESIS_UNPROVEN')
    return genesis
  }
  function basisAt(key:string,context?:FrozenInputsReadContext):MvuSchemaDerivedBasis {
    return resolveMvuSchemaDerivedBasis(deps.branch.get(key),deps.branch,deps.status,undefined,
      input=>prefixInputs.readRetainedOpening(input,context),deps.recordOwner)
  }
  /** Source calls this before its child commit and numerical genesis exist.
   * The checked frozen prefix supplies native Source DATA only; this read never
   * creates, spends or restores a numerical publication reservation. */
  function readPreparedInheritedNativeProgram(childId:string,sourcePreparedRef:TavernSourceInheritanceRefV1):
    Readonly<{program:AuthorNativeProgramV1;epochRef:SchemaJournalReady['epochRef']}>|undefined {
    if(disposed)fail('SCHEMA_DERIVED_OWNER_DISPOSED')
    const raw=deps.branch.get(mvuSchemaDerivedPreparedKey(childId))
    if(raw===undefined)return
    const owner=reservations.get(childId),source=owner?undefined:frozenLineage?.prepared(childId),
      readContext=owner?undefined:prefixInputs.createReadContext(childId),
      prepared=owner?.prepared??readMvuSchemaDerivedPrepared(raw,deps.status,source&&mvuSchemaJournalOwners(source.frozen),
        undefined,input=>prefixInputs.readRetainedOpening(input,readContext),deps.recordOwner)
    if(prepared.schemaVersion===1)return
    const ref=prepared.sourcePreparedRef.preparedRef,child=deps.session(childId)
    if(prepared.childSessionId!==childId||ref.key!==sourcePreparedRef.key||ref.sha256!==sourcePreparedRef.sha256)
      fail('SCHEMA_DERIVED_FROZEN_SOURCE_CHANGED')
    if(!child)fail('SCHEMA_DERIVED_BASIS_UNPROVEN')
    // Source has not committed this child yet. Its actual active parent owns
    // historical Source admission while the child supplies the Native prefix.
    const {ready}=owner?verifyReservation(owner,child)
      :verifyPrepared(prepared,prefix(child,prepared.seedLength),prepared.sourcePreparedRef,new Set([childId]),
        prepared.parentSessionId,source,readContext)
    if(!isAuthorHostJournalReadyV5(ready)||!ready.epoch.program.nativeProgram)return
    return Object.freeze({program:ready.epoch.program.nativeProgram,epochRef:ready.epochRef})
  }
  /** Validate an older generation against the actual descendant prefix and
   * the next frozen Source, never that ancestor's current pointer or head. */
  function readHistorical(sid:string,events:readonly SessionEvent[],successor:Successor,
    seen:Set<string>,subjectSessionId:string,closedSuccessor?:FrozenPrepared,
    context?:FrozenInputsReadContext):MvuSchemaDerivedGenesis|undefined {
    try {
      if(seen.size>=32||seen.has(sid))return
      seen.add(sid)
      // Siblings may publish the same logical row at different physical
      // addresses. Share only this synchronous read, rebased at each owner.
      const local=context&&prefixInputs.readContextAtScope(context,sid)
      const basis=basisAt(mvuSchemaDerivedBasisKey(sid),local)
      const closedSources:HistoricalSources={successor:closedSuccessor}
      if(basis.prepared.childSessionId!==sid||basis.prepared.seedLength>events.length
        ||!historicalSource(basis.source,successor,subjectSessionId,closedSources))return
      // The comparison retains both sides of this already closed Source lineage;
      // its DATA stays inside the same synchronous historical capture.
      const checked=verifyPrepared(basis.prepared,sessionEventPrefix(events,basis.prepared.seedLength),basis.source,seen,
        subjectSessionId,closedSources.prior,local)
      return closedRows(basis,checked.ready)
    }catch {return undefined}
  }
  /** Source proves that the container belongs to this real descendant. Its
   * later prefix is only frozen DATA and is never checked against a shorter log. */
  function historyContainer(basisKey:string,nativeCut:number,subjectSessionId:string,basisSha256?:string) {
    // Only the actual subject's genesis read owns these same physical branch,
    // Journal and Source inputs. Foreign ancestor cuts still resolve their own.
    const retained=basisKey===mvuSchemaDerivedBasisKey(subjectSessionId)
      ?deps.reuseRead?.<ReturnType<typeof captureGenesis>>(subjectSessionId,
        facts=>!!facts&&(basisSha256===undefined||facts.basis.basisSha256===basisSha256))?.data:undefined
    const basis=retained?.basis??basisAt(basisKey)
    if(basisKey!==mvuSchemaDerivedBasisKey(basis.prepared.childSessionId)
      ||basisSha256!==undefined&&basis.basisSha256!==basisSha256
      ||basis.source.schemaVersion===1||!frozenLineage||basis.prepared.prefix.journal.nativeCut<nativeCut)
      fail('SCHEMA_DERIVED_PARENT_UNPROVEN')
    if(!retained)frozenLineage.readHistorical(basis.source,subjectSessionId)
    return {basis,ready:retained?.genesis.inheritedReady}
  }
  function readAncestorGenesis(sid:string,events:readonly SessionEvent[],seen:Set<string>,
    subjectSessionId:string,context?:FrozenInputsReadContext):MvuSchemaDerivedGenesis|undefined {
    const local=context&&prefixInputs.readContextAtScope(context,sid)
    const basis=basisAt(mvuSchemaDerivedBasisKey(sid),local)
    if(basis.prepared.childSessionId!==sid||basis.prepared.seedLength>events.length
      ||basis.source.schemaVersion===1||!frozenLineage)return
    const source=frozenLineage.readHistorical(basis.source,subjectSessionId)
    const checked=verifyPrepared(basis.prepared,sessionEventPrefix(events,basis.prepared.seedLength),basis.source,seen,
      subjectSessionId,source.prepared,local)
    return closedRows(basis,checked.ready)
  }
  // The resolver passed to resolveMvuSchemaDerivedBasis closes over the
  // entire ancestry read. Create the long-lived reader in a separate scope
  // so it cannot retain that resolver's context through a shared closure.
  function inheritedFactReader(prepared:MvuSchemaDerivedPrepared,inputClosure?:InputClosurePublication) {
    let inheritedInputs:ReturnType<typeof prefixInputs.prepareClosed>|undefined,branchKeys:Set<string>|undefined
    return (key:string):unknown=>{
      if(!inputClosure)return
      if(!inheritedInputs) {
        const {closure,storageScope}=inputClosure
        inheritedInputs=prefixInputs.prepareClosed(closure,prefixInputBinding(prepared.prefix),
          prefixInputs.createReadContext(storageScope))
        branchKeys=new Set(closure.tables.find(table=>table.table==='branch')!.rows.map(row=>row.key))
      }
      return branchKeys!.has(key)?inheritedInputs.branch.get(key):undefined
    }
  }
  function captureGenesis(sid:string) {
    const session=deps.session(sid)
    if(!session)return
    const raw=deps.branch.get(mvuSchemaDerivedBasisKey(sid)),
      published=latestBirth&&latestBirth.basis===raw?latestBirth.publication:publishedBirths.get(raw as object)?.publication.deref(),
      baseContext=prefixInputs.createReadContext(sid)
    const basis=resolveMvuSchemaDerivedBasis(raw,deps.branch,deps.status,published,
      input=>prefixInputs.readRetainedOpening(input,baseContext),deps.recordOwner)
    if(basis.prepared.childSessionId!==sid||session.inheritedEventCount!==basis.prepared.seedLength)return
    let closedSource:FrozenPrepared|undefined
    if(basis.source.schemaVersion!==1) {
      if(!frozenLineage)return
      closedSource=frozenLineage.readHistorical(basis.source,sid).prepared
    }else if(!sourceCurrent(basis.source,false,sid))return
    const prepared=basis.prepared,readContext=prepared.schemaVersion===1?baseContext
      :prefixInputs.readContextAtScope(baseContext,mvuSchemaPrefixStorageScope(sid,prepared.prefixClosureRef))
    const checked=verifyPrepared(prepared,()=>prefix(session,prepared.seedLength),basis.source,new Set([sid]),sid,
      closedSource,readContext,published?.prepared===prepared?published.ready:undefined)
    const inputClosure=checked.inputClosure
    // Reuse the already published event, head and snapshot when this read
    // recovered the very same Journal. Still observe both current status rows.
    const publishedGenesis=published?.prepared===prepared&&published.genesis.inheritedReady===checked.ready
      ?published.genesis:undefined
    return Object.freeze({basis,genesis:closedRows(basis,checked.ready,publishedGenesis),
      inputClosure,readInheritedFact:inheritedFactReader(prepared,inputClosure)})
  }
  function readGenesisFacts(sid:string):ReturnType<typeof captureGenesis> {
    try {
      // Consume one historical DATA object. Reusing it preserves
      // inheritedReady's actual recovered-prefix association; today's Source
      // must never become a dependency of that frozen historical slot.
      const captured=deps.captureRead?deps.captureRead(sid,()=>captureGenesis(sid)).data:captureGenesis(sid)
      if(!captured)return
      if(latestBirth?.publication.genesis===captured.genesis)releaseLatestBirth()
      return captured
    }catch {return undefined}
  }
  function readGenesis(sid:string):MvuSchemaDerivedGenesis|undefined {
    return readGenesisFacts(sid)?.genesis
  }

  function readPublishedDenialBasis(sid:string) {
    try {
      if(disposed||deps.sourceMutationPending?.(sid)||!frozenLineage)return
      const session=deps.session(sid)
      if(!session?.inheritedEventCount)return
      const publication=readMvuSchemaDerivedRootPublication(deps.branch.get(mvuSchemaDerivedBasisKey(sid)),deps.branch)
      if(!publication)return
      const {prepared,source}=publication,{prefix,seedLength}=prepared
      if(prepared.childSessionId!==sid||session.header.parentSession!==prepared.parentSessionId
        ||session.inheritedEventCount!==seedLength||!nativeBasisCurrent(prepared)
        ||!deps.history.rootForkCutCurrent?.(sid,seedLength,prefix.journal.nativePrefixSha256))return
      const {prepared:closed}=frozenLineage.readHistorical(source,sid),native=closed.frozen.nativeCut
      if(native.kind!=='native-fork'||native.parentInheritedEventCount!==prepared.parentInheritedEventCount
        ||native.seedLength!==seedLength||native.prefixSha256!==prefix.journal.nativePrefixSha256
        ||!same(closed.ref,prepared.sourcePreparedRef))return
      const closureRef=prepared.prefixClosureRef
      const opening=prefixInputs.readRetainedOpening({storageScope:mvuSchemaPrefixStorageScope(sid,closureRef),
        closureRef,keys:prefix.seed,binding:prefixInputBinding(prefix)})
      const facts=readMvuSchemaDerivedRootDenialPublication(publication,opening)
      if(!facts||!same(deps.status.get(mvuSchemaDerivedEventKey(sid)),facts.event)
        ||!same(deps.status.get(mvuSchemaDerivedHeadKey(sid)),facts.head))return
      return {root:facts.root,editFloorSeq:seedLength}
    }catch {return undefined}
  }
  function readPublishedProgram(sid:string):AuthorNativeProgramV1|null|undefined {
    if(disposed||deps.sourceMutationPending?.(sid))return
    const birth=publishedBirths.get(deps.branch.get(mvuSchemaDerivedBasisKey(sid)) as object)
    try {
      if(birth?.epochRead?.current())return birth.program
    }catch { /* A new Native/Source owner must use the normal admission read. */ }
  }
  function readInheritedOpeningVariantFact(sid:string,key:string):unknown {
    return readGenesisFacts(sid)?.readInheritedFact(key)
  }
  function publishRootCut(cut:PendingCut,prepared:MvuSchemaDerivedPreparedV2,ready:SchemaJournalReady,epoch?:PublishedEpochRead):boolean {
    if(!epoch?.onInvalidated)return false
    try {if(!cut.read.current()||!epoch.current())return false}catch {return false}
    const previous=publishedRootCut
    const {prefixClosureRef}=prepared
    const storageScope=mvuSchemaPrefixStorageScope(prepared.childSessionId,prefixClosureRef)
    const next:PublishedCut={...cut,storageScope,prefixClosureRef,ready,epoch,
      release(){stopRoot();stopChild();cut.read.release()}}
    function expire() {
      if(publishedRootCut!==next)return
      publishedRootCut=undefined
      // A dirty frame still has parents to invalidate before it is detached.
      queueMicrotask(next.release)
    }
    const stopRoot=cut.read.onInvalidated(expire),stopChild=epoch.onInvalidated(expire)
    publishedRootCut=next
    previous?.release()
    return true
  }
  function readPublishedRootCut(sid:string,nativeCut:number,anchor?:ForkAnchor):MvuSchemaForkCapture|undefined {
    const published=publishedRootCut
    if(!published||published.prefix.sessionId!==sid||published.prefix.journal.nativeCut!==nativeCut||!published.epoch.current()
      ||!published.read.current()||!deps.history.rootForkCutCurrent?.(sid,nativeCut,published.prefix.journal.nativePrefixSha256)
      ||deps.readSourceSha256(sid)!==published.prefix.sourceSha256)return
    const {prefix,ready,storageScope,prefixClosureRef}=published,
      stored=prefixInputs.readPublishedClosure(storageScope,prefixClosureRef)
    if(!stored)return
    const {closure}=stored,
      retain=prefixInputs.retainClosed(stored,prefixInputBinding(prefix),prefixInputs.createReadContext(storageScope))
    function captureEquivalent() {
      const fresh=deps.history.captureReservedRootForkPrefix?.(sid,nativeCut,anchor)
      if(fresh?.prefix.prefixSha256===prefix.prefixSha256&&fresh.closure?.closureSha256===prefixClosureRef.closureSha256)
        return fresh
      fresh?.release?.()
      fail('SCHEMA_FROZEN_INPUT_CHANGED')
    }
    const nativeProgram=isAuthorHostJournalReadyV5(ready)&&ready.epoch.program.nativeProgram
      ?{program:ready.epoch.program.nativeProgram,epochRef:ready.epochRef}:undefined
    return {prefix,ready,closure,nativeProgram,assertCurrent(){
        if(published!==publishedRootCut||!published.read.current())captureEquivalent().release?.()
      },async retainInputs(storageScope,includeAddresses){
        try {return await retain(storageScope,includeAddresses)}catch(error) {
          // A concurrent purge can remove the independent donor. Retain from
          // the original root when it still selects the same closure.
          if(!(error instanceof Error)||error.message!=='SCHEMA_FROZEN_INPUT_OBJECT_MISSING')throw error
          const fresh=captureEquivalent()
          try {
            const retained=await fresh.retainInputs?.(storageScope,includeAddresses)
            fresh.assertCurrent?.()
            return retained
          }finally {fresh.release?.()}
        }
      }}
  }
  async function storeRootForkReceipt(prefix:MvuSchemaFrozenPrefix,ready:SchemaJournalReady,basis:MvuSchemaDerivedBasis) {
    const {prepared,basisSha256}=basis,sid=prefix.sessionId
    if(prepared.schemaVersion!==2||prepared.parentSessionId!==sid||!prepared.prefixClosureRef.scope)return
    const projection=deps.history.capturePublishedRootProjection?.(prefix,ready)
    if(!projection)return
    const {nativeCut,nativePrefixSha256}=prefix.journal
    const receipt:PublishedRootForkReceiptV2={schemaVersion:2,
      encoding:'native-mvu-schema-published-root-fork-v2',ownerSessionId:sid,nativeCut,nativePrefixSha256,
      sourceSha256:prefix.sourceSha256,prefixSha256:prefix.prefixSha256,
      basis:{key:mvuSchemaDerivedBasisKey(prepared.childSessionId),sha256:basisSha256},projection}
    await deps.branch.put(rootForkReceiptKey(sid),receipt)
  }
  function readRootForkReceipt(sid:string,nativeCut:number):MvuSchemaForkCapture|undefined {
    try {
      const row=deps.branch.get(rootForkReceiptKey(sid)) as PublishedRootForkReceiptV2|undefined
      if(row?.schemaVersion!==2||row.encoding!=='native-mvu-schema-published-root-fork-v2'
        ||row.ownerSessionId!==sid||row.nativeCut!==nativeCut
        ||deps.readSourceSha256(sid)!==row.sourceSha256)return
      const basis=readMvuSchemaDerivedRootPublication(deps.branch.get(row.basis.key),deps.branch)
      if(!basis)return
      const {prepared}=basis
      if(prepared.parentSessionId!==sid||row.basis.key!==mvuSchemaDerivedBasisKey(prepared.childSessionId)
        ||basis.basisSha256!==row.basis.sha256
        ||!prepared.prefixClosureRef.scope)return
      const {prefix:stored,prefixClosureRef:ref}=prepared
      if(stored.sessionId!==sid||stored.prefixSha256!==row.prefixSha256||stored.journal.nativeCut!==nativeCut
        ||stored.journal.nativePrefixSha256!==row.nativePrefixSha256||stored.sourceSha256!==row.sourceSha256)return
      const donor=frozenLineage?.prepared(prepared.childSessionId)
      if(!donor||!same(donor.ref,prepared.sourcePreparedRef))return
      const storageScope=mvuSchemaPrefixStorageScope(prepared.childSessionId,ref),
        context=prefixInputs.createReadContext(storageScope),publication=prefixInputs.readPublishedClosure(storageScope,ref)
      if(!publication)return
      validateMvuSchemaPrefixInputClosure(publication.closure,prefixInputBinding(stored))
      const recovered=deps.history.recoverPublishedRootProjection?.(stored,row.projection)
      if(!recovered)return
      const {prefix,ready}=recovered
      closedRows({...basis,prepared:{childSessionId:prepared.childSessionId,preparedSha256:basis.preparedSha256,prefix}},ready)
      const assertCurrent=()=>{
        if(!deps.history.publishedRootProjectionCurrent?.(prefix)||deps.readSourceSha256(sid)!==row.sourceSha256)
          fail('SCHEMA_FROZEN_INPUT_CHANGED')
      }
      const nativeProgram=isAuthorHostJournalReadyV5(ready)&&ready.epoch.program.nativeProgram
        ?{program:ready.epoch.program.nativeProgram,epochRef:ready.epochRef}:undefined
      const retainInputs=prefixInputs.retainClosed(publication,prefixInputBinding(prefix),context)
      recovered.publish()
      return {prefix,ready,closure:publication.closure,nativeProgram,assertCurrent,retainInputs}
    }catch{return undefined}
  }
  function readPrefix(subjectSessionId:string,nativeCut:number,revision=false,anchor?:ForkAnchor):MvuSchemaForkCapture {
    const parent=deps.session(subjectSessionId)
    if(parent&&nativeCut>0&&nativeCut===parent.inheritedEventCount) {
      // This generation already owns the selected cut. Its ordinary genesis
      // reader validates the Native prefix and original closure on a cold read.
      const exact=readGenesisFacts(subjectSessionId),prepared=exact?.basis.prepared,
        inputClosure=exact?.inputClosure,ready=exact?.genesis.inheritedReady
      if(exact&&ready&&prepared&&prepared.schemaVersion!==1&&exact.basis.source.schemaVersion!==1&&inputClosure
        &&prepared.prefix.journal.nativeCut===nativeCut&&prepared.prefix.inheritedEventCount<nativeCut) {
        const selected=prepared.prefix,{closure}=inputClosure,
          retainInputs=prefixInputs.retainClosed(inputClosure,prefixInputBinding(selected),
            prefixInputs.createReadContext(inputClosure.storageScope)),
          historyBasis={basisKey:exact.genesis.basisKey,basisSha256:exact.genesis.basisSha256},
          nativeProgram=isAuthorHostJournalReadyV5(ready)&&ready.epoch.program.nativeProgram
            ?{program:ready.epoch.program.nativeProgram,epochRef:ready.epochRef}:undefined
        return {prefix:selected,ready,closure,nativeProgram,retainInputs,historical:{historyBasis,
          parentSourceSha256:deps.readSourceSha256(subjectSessionId),closure,assertCurrent(){},retainInputs}}
      }
    }
    if(parent&&nativeCut<=parent.inheritedEventCount) {
      let events=prefix(parent,nativeCut)
      let sid:string=parent.id,container:ReturnType<typeof historyContainer>,historyBasis:MvuSchemaHistoryBasisRef
      // Each hop selects the generation that actually owned the target range;
      // a descendant's future snapshot/ordinal never initializes that range.
      do {
        const basisKey=mvuSchemaDerivedBasisKey(sid)
        container=historyContainer(basisKey,events.length,parent.id)
        historyBasis={basisKey,basisSha256:container.basis.basisSha256}
        sid=container.basis.prepared.prefix.sessionId
      }while(events.length<=container.basis.prepared.prefix.inheritedEventCount)
      const prepared=container.basis.prepared,selected=prepared.prefix
      if(prepared.schemaVersion===1)fail('SCHEMA_DERIVED_FROZEN_HISTORY_UNAVAILABLE')
      // A revision's numerical frontier can precede the opening's visible
      // publication. Its selected frozen generation owns that readable floor;
      // ordinary fork/copy captures retain their exact requested cut.
      if(revision&&selected.seed.kind==='opening') {
        const publicationCut=schemaOpeningNativeAnchor(selected.seed.event.native).turnEndSeq+1
        if(publicationCut>events.length)events=prefix(parent,publicationCut)
      }
      const initial=selected.seed.kind==='derived'?readAncestorGenesis(selected.sessionId,events,new Set(),parent.id):undefined
      const storageScope=mvuSchemaPrefixStorageScope(prepared.childSessionId,prepared.prefixClosureRef),
        inputClosure=prefixInputs.readPublishedClosure(storageScope,prepared.prefixClosureRef)
      if(!inputClosure)fail('SCHEMA_DERIVED_HISTORY_UNPROVEN')
      // A recut may share this basis's checked Journal DATA while its own
      // Native joins still run at the newly selected cut.
      const checkedOpening=selected.seed.kind==='opening'?container.ready:undefined
      const captured=deps.history.captureAncestorForkPrefix?.(selected,events,initial,inputClosure.closure,
        subjectSessionId,storageScope,checkedOpening)
      if(!captured)fail('SCHEMA_DERIVED_FROZEN_HISTORY_UNAVAILABLE')
      return {prefix:captured.prefix,ready:captured.ready,closure:captured.closure,
        nativeProgram:captured.nativeProgram,retainInputs:captured.retainInputs,historical:{historyBasis,
        parentSourceSha256:deps.readSourceSha256(parent.id),closure:captured.closure,
        assertCurrent:captured.assertCurrent,retainInputs:captured.retainInputs}}
    }
    if(revision) {
      const captured=deps.history.captureRevisionForkPrefix?.(subjectSessionId,nativeCut)
      if(!captured)fail('SCHEMA_DERIVED_FROZEN_HISTORY_UNAVAILABLE')
      return captured
    }
    return readPublishedRootCut(subjectSessionId,nativeCut,anchor)
      ??(anchor?readRootForkReceipt(subjectSessionId,nativeCut):undefined)
      ??deps.history.captureReservedRootForkPrefix?.(subjectSessionId,nativeCut,anchor)
      ??deps.history.captureForkPrefix(subjectSessionId,nativeCut)
  }
  function capture(operation:ForkPreparationOperation,reservation:ForkReservation):MvuSchemaForkCapture|undefined {
    if(disposed)fail('SCHEMA_DERIVED_OWNER_DISPOSED')
    if(operation.anchor.openingOnly||reservation.seedLength===0)return
    if(deps.branch.get(mvuSchemaDerivedPreparedKey(reservation.childSessionId))!==undefined)return
    // One historical replay supplies both native Source DATA and numerical
    // inheritance. The reservation coordinator supplies it within the Source lock.
    const anchor='kind' in operation&&operation.kind==='regenerate'&&'sourceAssistantSeq' in operation.anchor
      ?operation.anchor:undefined
    return readPrefix(reservation.sourceSessionId,reservation.seedLength,false,anchor)
  }
  /** Read baseline DATA for a same-branch revision. Its Source/Native owner
   * supplies publication authority; this read creates no fork reservation. */
  function captureRevisionPrefix(sid:string,nativeCut:number):MvuSchemaForkCapture {
    if(disposed)fail('SCHEMA_DERIVED_OWNER_DISPOSED')
    return readPrefix(sid,nativeCut,true)
  }
  /** The Native owner supplies this subject's actual prefix at the saved cut.
   * Core closes any prior revision; frozen recovery restores the existing
   * ready-to-scope association without granting publication authority. */
  function recoverRevisionPrefix(input:{subjectSessionId:string;events:readonly SessionEvent[];
    prefix:MvuSchemaFrozenPrefix;closure:MvuSchemaPrefixInputClosure;
    historyBasis:MvuSchemaHistoryBasisRef|null;closedRevision:SchemaJournalRef|null;readContext?:FrozenInputsReadContext;
    publishedReady?:SchemaJournalReady}):
    {prefix:MvuSchemaFrozenPrefix;ready:SchemaJournalReady} {
    if(disposed)fail('SCHEMA_DERIVED_OWNER_DISPOSED')
    const {subjectSessionId,events,prefix:capturedPrefix,closure,historyBasis}=input
    const {nativeCut}=capturedPrefix.journal
    if(nativeCut>events.length)fail('SCHEMA_DERIVED_HISTORY_UNPROVEN')
    if(historyBasis!==null) {
      const {basisKey,basisSha256}=historyBasis,
        {basis:container}=historyContainer(basisKey,nativeCut,subjectSessionId,basisSha256),
        prior=container.prepared.prefix
      if(!samePrefixOrigin(capturedPrefix,prior))fail('SCHEMA_DERIVED_PARENT_UNPROVEN')
    }
    // The same live revision already checked and retained precisely this cut.
    // Story enrolled its published marker, compact basis and retained inputs.
    if(input.publishedReady)return {prefix:capturedPrefix,ready:input.publishedReady}
    // This subject's genesis already belongs to its InputState read. Preserve
    // that result and its recovered-prefix association across revision bases;
    // foreign owners still consume their own historical Source and Native cut.
    const prefixEvents=nativeCut===events.length?events:sessionEventPrefix(events,nativeCut)
    let initial:MvuSchemaDerivedGenesis|undefined
    if(capturedPrefix.seed.kind==='derived') {
      initial=capturedPrefix.sessionId===subjectSessionId?readGenesis(subjectSessionId)
        :readAncestorGenesis(capturedPrefix.sessionId,prefixEvents,new Set(),subjectSessionId)
    }
    const ready=deps.history.recoverFrozenForkPrefix?.(capturedPrefix,prefixEvents,initial,closure,subjectSessionId,input.readContext)
    if(!ready)fail('SCHEMA_DERIVED_HISTORY_UNPROVEN')
    return {prefix:capturedPrefix,ready}
  }
  async function prepare(operation:ForkPreparationOperation,reservation:ForkReservation,
    capture:MvuSchemaForkCapture|undefined,conversationRoot?:string):Promise<void> {
    if(disposed)fail('SCHEMA_DERIVED_OWNER_DISPOSED')
    if(operation.anchor.openingOnly||reservation.seedLength===0)return
    const existing=deps.branch.get(mvuSchemaDerivedPreparedKey(reservation.childSessionId))
    if(existing!==undefined) {
      // A retry can retain the actual unspent owner. A persisted prepared row
      // cannot recreate that owner after teardown or a partial publication.
      await deps.withSourceLock(reservation.sourceSessionId,async()=>{
        const owner=reservations.get(reservation.childSessionId),parent=deps.session(reservation.sourceSessionId)
        if(disposed||!owner||!parent||owner.prepared.schemaVersion===1
          ||owner.prepared.prefixClosureRef.scope?.rootSessionId!==conversationRoot
          ||owner.prepared.operationId!==operation.operationId||!operationCurrent(owner.prepared,'preparing'))
          fail('SCHEMA_DERIVED_PUBLICATION_UNKNOWN')
        verifyReservation(owner,parent)
      })
      return
    }
    const frozen=capture!.prefix,historical=capture!.historical
    await deps.withSourceLock(reservation.sourceSessionId,async()=>{
      if(disposed)fail('SCHEMA_DERIVED_OWNER_DISPOSED')
      const parent=deps.session(reservation.sourceSessionId)
      if(!parent||parent.id!==operation.anchor.sourceSessionId||reservation.childSessionId===parent.id
        ||reservation.seedLength!==operation.anchor.expectedSeedLength)fail('SCHEMA_DERIVED_RESERVATION_INVALID')
      const parentSourceSha256=historical?.parentSourceSha256??frozen.sourceSha256
      if(parentSourceSha256!==deps.readSourceSha256(parent.id))fail('SCHEMA_DERIVED_SOURCE_CHANGED')
      // A completed capture already owns the folded events and its initial
      // state. Only a fallback fold needs to open the parent's history again.
      const initialForFold=()=>!historical&&frozen.seed.kind==='derived'?readGenesis(parent.id):undefined
      const fields={operationId:operation.operationId,
        anchorSha256:recordSha256(operation.anchor),parentSessionId:parent.id,childSessionId:reservation.childSessionId,
        seedLength:reservation.seedLength,parentInheritedEventCount:parent.inheritedEventCount,
        parentSourceSha256,prefix:frozen}
      let prepared:MvuSchemaDerivedPrepared,record:object,ready:SchemaJournalReady|undefined
      let ordinaryDonor:ReservationOwner['ordinaryDonor']
      if(frozenLineage) {
        const source=frozenLineage.prepared(reservation.childSessionId)
        if(source.parentSourceSha256!==parentSourceSha256
          ||source.frozen.operationId!==operation.operationId||source.frozen.anchorSha256!==fields.anchorSha256
          ||source.frozen.parentSessionId!==parent.id||source.frozen.nativeCut.seedLength!==reservation.seedLength
          ||source.frozen.nativeCut.parentInheritedEventCount!==parent.inheritedEventCount
          ||source.frozen.nativeCut.prefixSha256!==frozen.journal.nativePrefixSha256)fail('SCHEMA_DERIVED_SOURCE_CHANGED')
        const liveCapture=capture!.closure&&capture!.assertCurrent&&capture!.ready
          ?{closure:capture!.closure,assertCurrent:capture!.assertCurrent,ready:capture!.ready,
            retainInputs:capture!.retainInputs}:undefined
        const reusable=historical??liveCapture
        const fallback=reusable?undefined:deps.history.captureFrozenForkPrefix?.(
          frozen,prefix(parent,reservation.seedLength),initialForFold(),capture!.ready)
        const captured=reusable??fallback
        if(!captured)fail('SCHEMA_DERIVED_FROZEN_HISTORY_UNAVAILABLE')
        const closure=captured.closure,storageScope=conversationRoot??reservation.childSessionId
        const scope=conversationRoot?Object.freeze({schemaVersion:1 as const,kind:'conversation' as const,
          rootSessionId:conversationRoot}):undefined
        const prefixClosureRef:MvuSchemaPrefixClosureRef=Object.freeze({
          key:mvuSchemaPrefixClosureKey(storageScope,closure.closureSha256),closureSha256:closure.closureSha256,
          ...(scope?{scope}:{})})
        const donorKey=!scope&&'kind' in operation.anchor&&operation.anchor.kind==='native-fork'
          ?ordinaryPrefixDonorKey(parent.id,frozen.journal):undefined
        try {
          ready=historical?capture!.ready:('ready' in captured?captured.ready:undefined)
          if(!ready)fail('SCHEMA_DERIVED_HISTORY_UNPROVEN')
          // The closure owner must have all retained DATA before a child can
          // publish a reference. Family births can refer to the same version.
          const publishClosure=async()=>{
            const published=prefixInputs.readPublishedClosure(storageScope,prefixClosureRef)
            if(published) {
              validateMvuSchemaPrefixInputClosure(published.closure,prefixInputBinding(frozen))
              return
            }
            if(donorKey) {
              const donor=deps.branch.get(donorKey) as OrdinaryPrefixDonorV1|undefined
              if(donor?.schemaVersion===1&&donor.encoding==='native-mvu-schema-ordinary-prefix-donor-v1'
                &&donor.donorSessionId!==storageScope) {
                const retained=await prefixInputs.retainPublishedClosure(
                  donor.donorSessionId,donor.closureSha256,closure,storageScope).catch(()=>undefined)
                if(retained) {
                  await putExact(deps.branch,prefixClosureRef.key,retained)
                  return
                }
              }
            }
            const retained=await captured.retainInputs?.(storageScope,true)
            await putExact(deps.branch,prefixClosureRef.key,retained??closure)
            if(retained&&donorKey)ordinaryDonor={key:donorKey,receipt:{schemaVersion:1,
              encoding:'native-mvu-schema-ordinary-prefix-donor-v1',donorSessionId:storageScope,closureSha256:closure.closureSha256}}
          }
          if(scope)await withTavernLock(deps.branch,prefixClosureRef.key,publishClosure)
          else await publishClosure()
          captured.assertCurrent()
        }finally {fallback?.release?.()}
        const bindingBody={operationId:operation.operationId,
          anchor:Object.freeze({...operation.anchor}),reservation:Object.freeze({...reservation})},
          common={...fields,
            sourcePreparedRef:source.ref,parentNumericDescriptorSha256:source.parentSourceSha256,
            prefixClosureRef,
            forkReservationBinding:Object.freeze(bindingBody)}
        const body=historical?{schemaVersion:3 as const,encoding:'native-mvu-schema-derived-prepared-v3' as const,
          ...common,historyBasis:historical.historyBasis}
          :{schemaVersion:2 as const,encoding:'native-mvu-schema-derived-prepared-v2' as const,...common}
        const stored=createMvuSchemaDerivedPrepared(body,deps.status,mvuSchemaJournalOwners(source.frozen),closure)
        prepared=stored.prepared
        record=stored.record
      }else {
        ready=deps.history.recoverForkPrefix(frozen,prefix(parent,reservation.seedLength),initialForFold())
        if(!ready)fail('SCHEMA_DERIVED_HISTORY_UNPROVEN')
        prepared=sealMvuSchemaInheritanceFact({schemaVersion:1 as const,
          encoding:'native-mvu-schema-derived-prepared-v1' as const,...fields},'preparedSha256')
        record=prepared
      }
      if(!operationCurrent(prepared,'preparing'))fail('SCHEMA_DERIVED_OPERATION_CHANGED')
      await putExact(deps.branch,mvuSchemaDerivedPreparedKey(reservation.childSessionId),record)
      if(disposed)fail('SCHEMA_DERIVED_OWNER_DISPOSED')
      if(reservations.has(reservation.childSessionId))fail('SCHEMA_DERIVED_RESERVATION_CONFLICT')
      const read=prepared.schemaVersion===2?capture?.takePublicationRead?.():undefined
      reservations.set(reservation.childSessionId,{prepared,record,ready,ordinaryDonor,cut:read?{read,prefix:frozen}:undefined})
    })
  }
  async function commit(operation:ForkPreparationOperation,child:DerivedSession):Promise<void> {
    let pendingCut:PendingCut|undefined
    try {await deps.withSourceLock(child.id,async()=>{
      if(deps.branch.get(mvuSchemaDerivedBasisKey(child.id))!==undefined) {
        if(!readGenesis(child.id))fail('SCHEMA_DERIVED_READY_INVALID')
        return
      }
      if(deps.branch.get(mvuSchemaDerivedPreparedKey(child.id))===undefined)return
      const owner=reservations.get(child.id)
      if(disposed||!owner||owner.prepared.operationId!==operation.operationId
        ||deps.status.get(mvuSchemaDerivedEventKey(child.id))!==undefined
        ||deps.status.get(mvuSchemaDerivedHeadKey(child.id))!==undefined)fail('SCHEMA_DERIVED_PUBLICATION_UNKNOWN')
      const {prepared,ready}=owner
      const source=prepared.schemaVersion===3?frozenLineage?.capture(child.id,prepared.sourcePreparedRef,3)
        :prepared.schemaVersion===2?frozenLineage?.capture(child.id,prepared.sourcePreparedRef)
        :lineage.capture(prepared.parentSessionId,child.id,child.inheritedEventCount)
      if(!source)fail('SCHEMA_DERIVED_FROZEN_SOURCE_UNAVAILABLE')
      assertReservationNative(prepared,child)
      if(source.parentSourceSha256!==prepared.parentSourceSha256) {
        fail('SCHEMA_DERIVED_PARENT_SOURCE_CHANGED')
      }
      if(!operationCurrent(prepared))fail('SCHEMA_DERIVED_OPERATION_CHANGED')
      let basis:MvuSchemaDerivedBasis
      let record:object
      if(prepared.schemaVersion!==1) {
        if(source.schemaVersion!==prepared.schemaVersion)fail('SCHEMA_DERIVED_FROZEN_SOURCE_UNAVAILABLE')
        // The committed Source proof has already matched the exact prepared reference.
        if(source.parentInheritedEventCount!==prepared.parentInheritedEventCount)fail('SCHEMA_DERIVED_FROZEN_SOURCE_CHANGED')
        const created=createMvuSchemaDerivedBasis(prepared,source)
        basis=created.basis
        record=created.record
      }else {
        if(source.schemaVersion!==1)fail('SCHEMA_DERIVED_FROZEN_SOURCE_UNAVAILABLE')
        basis=validateMvuSchemaDerivedBasis(sealMvuSchemaInheritanceFact({schemaVersion:1 as const,
          encoding:'native-mvu-schema-derived-basis-v1' as const,prepared,source},'basisSha256'))
        record=basis
      }
      const genesis=mvuSchemaDerivedGenesis(basis,ready)
      const selection=prepared.prefix.openingVariants,childPrior=selection?publication.read(child.id):undefined
      // Incomplete event/head/basis publication remains an unknown reservation.
      // A GET or cold read cannot supply the missing writes.
      // Only the actual reservation callback can mint this private, single-use
      // owner. Persisted prepared/basis hashes cannot restore it after teardown.
      pendingCut=owner.cut
      reservations.delete(child.id)
      await putExact(deps.status,mvuSchemaDerivedEventKey(child.id),genesis.event)
      await putExact(deps.status,mvuSchemaDerivedHeadKey(child.id),genesis.head)
      if(selection&&childPrior) {
        const result=await publication.replaceVariants(childPrior,selection,genesis.head)
        if(result.kind!=='acknowledged')fail('SCHEMA_DERIVED_PUBLICATION_UNKNOWN')
      }
      if(!operationCurrent(prepared))fail('SCHEMA_DERIVED_OPERATION_CHANGED')
      await putExact(deps.branch,mvuSchemaDerivedBasisKey(child.id),record)
      // This reservation already verified the full prefix before publishing.
      // Only live Source/Native association and the closed rows can change
      // across these writes; cold/retry readers retain the full genesis check.
      try {
        const actualChild=deps.session(child.id)
        if(!actualChild||prepared.childSessionId!==child.id||actualChild.inheritedEventCount!==prepared.seedLength
          ||!nativeBasisCurrent(prepared)||!sourceCurrent(basis.source,true,child.id))fail('SCHEMA_DERIVED_READY_UNCONFIRMED')
        closedRows(basis,ready,genesis)
        // The exact committed basis and prepared records already own the
        // checked opening journal. Readers still observe its retained inputs.
        if(prepared.schemaVersion!==1) {
          const key=mvuSchemaDerivedBasisKey(child.id),observed=deps.branch.get(key) as object
          // Classification follows the acknowledged birth epoch. Source DATA
          // and the actual child Agent can change without rewriting that epoch.
          let epochRead:PublishedEpochRead|undefined
          try {
            epochRead=deps.capturePublishedEpoch?.(child.id,()=>{
              deps.branch.get(key)
              deps.status.get(mvuSchemaDerivedEventKey(child.id))
              deps.status.get(mvuSchemaDerivedHeadKey(child.id))
              deps.branch.get(deps.importActiveKey(child.id))
              deps.branch.get(tavernSourceReadyKeyV1(child.id))
              deps.branch.get(deps.importRecordKey(source.originalImport.ownerSessionId,source.originalImport.importId))
              if(deps.branch.get(openingVariantActivationSeedKey(child.id))!==undefined)
                fail('SCHEMA_DERIVED_EPOCH_SELECTION_CHANGED')
            })
          }catch { /* The completed numerical birth is independent of this advisory read. */ }
          const publication={prepared,record:owner.record,ready,genesis}
          const program=isAuthorHostJournalReadyV5(ready)?ready.epoch.program.nativeProgram??null:null
          releaseLatestBirth()
          latestBirth={basis:observed??record,publication}
          latestBirth.unsubscribe=epochRead?.onInvalidated?.(releaseLatestBirth)
          publishedBirths.set(latestBirth.basis,{publication:new WeakRef(publication),program,epochRead})
          if(pendingCut&&prepared.schemaVersion===2&&publishRootCut(pendingCut,prepared,ready,epochRead)) {
            pendingCut=undefined
            try {await storeRootForkReceipt(prepared.prefix,ready,basis)}catch { /* Optional acceleration after publication. */ }
          }
          if(owner.ordinaryDonor) {
            // A child owns its physical addresses after commit. The advisory
            // pointer serves only the next same-cut fork of its parent.
            const {key,receipt}=owner.ordinaryDonor
            try {await deps.branch.put(key,receipt)}catch { /* The child is independently recoverable. */ }
          }
        }
      }catch {fail('SCHEMA_DERIVED_READY_UNCONFIRMED')}
    })}finally {pendingCut?.read.release()}
  }
  return {capture,captureRevisionPrefix,recoverRevisionPrefix,prepare,commit,readGenesis,readPublishedDenialBasis,readPublishedProgram,
    readPreparedInheritedNativeProgram,
    readInheritedOpeningVariantFact,
    required:(sid:string)=>deps.branch.get(mvuSchemaDerivedPreparedKey(sid))!==undefined
      ||deps.branch.get(mvuSchemaDerivedBasisKey(sid))!==undefined,
    releaseReservation(childId:string):void {
      const cut=reservations.get(childId)?.cut
      reservations.delete(childId)
      cut?.read.release()
    },
    dispose():void {
      disposed=true
      releaseLatestBirth()
      for(const {cut} of reservations.values())cut?.read.release()
      reservations.clear()
      const previous=publishedRootCut
      publishedRootCut=undefined
      previous?.release()
    }}
}
