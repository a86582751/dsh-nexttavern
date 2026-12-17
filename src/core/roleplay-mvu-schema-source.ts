/** Original author provenance and current story material are separate facts.
 * Neither descriptor can recreate Core's private Native publication owner. */
import {isDeepStrictEqual} from 'node:util'
import {recordSha256} from './roleplay-data.js'
import {readFrozenMvuEffectiveBookV1} from './roleplay-tavern-lore-edits.js'
import {validateMvuEffectiveLoreSourceV1} from './roleplay-tavern-lore-edits-data.js'
import type {TavernOpeningCandidate} from './tavern-card.js'
import {createRoleplayMvuSource,readMvuSchemaCurrentAuthorMaterial} from './roleplay-mvu-source.js'
import {freezeSchemaJournalData,createRoleplayMvuSchemaJournal,isAuthorHostJournalReadyV5}
  from './roleplay-mvu-schema-journal.js'
import {validateMvuSchemaOpeningPreparation,openingInitializationCut} from './roleplay-mvu-schema-opening-types.js'
import {captureSchemaMaterialV4,schemaRecordSha256} from './tavern-mvu-schema-data.js'
import {freezeImmutableSchemaDescriptorDataV4} from './roleplay-mvu-schema-descriptor-data.js'
import {combinedCompilationInputForProgram} from './tavern-author-combined-data.mjs'
import {buildSchemaScopeReadFrame,schemaScopeSource,schemaScopeVisibleMessages}
  from './roleplay-mvu-schema-scope-facts.js'
import type {WorldlineMessageEdits} from './roleplay-worldline-types.js'
import type {mvuSchemaMarkers} from 'dsh-nexttavern-session-format/mvu-schema-marker'
import type {SessionEvent} from 'dsh-nexttavern-native-session'
import type {MvuSourceDeps,MvuSchemaAuthorSource,MvuSchemaCurrentAuthorMaterial} from './roleplay-mvu-source.js'
import type {MvuSchemaOpeningPreparation} from './roleplay-mvu-schema-opening-types.js'
import type {SchemaJournalReady,SchemaJournalFrozenCut,SchemaJournalTable,AuthorHostJournalReadyV5}
  from './roleplay-mvu-schema-journal.js'
import type {SchemaAuthorCompilationInput} from './roleplay-mvu-schema-executor-types.js'
import type {AuthorFrozenOriginalV5,AuthorOpeningPreparationV6}
  from './roleplay-author-host-types-v5.js'
import type {AuthorHostEpochV5} from './roleplay-author-host-types-v5.js'
import type {OpeningVariantDonorV1} from './roleplay-opening-variant-activation.js'
import type {MvuJsonObject} from './tavern-mvu-initvar.js'
import type {RoleplayInputStateOwner,RoleplayInputStateRead,RoleplayInputSourceFrameRead} from './roleplay-input-state.js'
import type {RoleplayMvuScopeStoreV2} from './roleplay-mvu-scope-store-v2.js'
import {createAuthorScriptResourceReaderV1} from './roleplay-author-script-resources.js'
import type {AuthorScriptResourceReaderV1} from './roleplay-author-script-resources.js'

export type SchemaFrozenOriginal=AuthorFrozenOriginalV5
/** These projections consume Original DATA. They neither validate an external
 * plan nor create an execution/publication owner. Source owns checked capture. */
export const schemaOriginalSnapshot=(original:SchemaFrozenOriginal)=>original.preparation.sourceSnapshot
export const schemaOriginalCompilationInput=(original:SchemaFrozenOriginal):SchemaAuthorCompilationInput=>
  original.preparation.compilation.original
export const schemaOriginalProgramSha256=(original:SchemaFrozenOriginal)=>original.combinedProgramSha256
export const schemaOriginalReplayCompilationInput=(original:SchemaFrozenOriginal)=>original.preparation.compilation
export function schemaOriginalServerScripts(original:SchemaFrozenOriginal):SchemaAuthorCompilationInput['scripts'] {
  const scripts=original.preparation.compilation.original.scripts
  const server:typeof scripts[number][]=[]
  for(const row of original.executionPlan.scripts) {
    if(row.disposition==='server')server[row.serverIndex]=scripts[row.originalOrdinal]!
  }
  return server
}
export interface SchemaStorySourceFrame {
  schemaVersion:1
  encoding:'native-mvu-schema-story-source-frame-v1'
  sessionId:string
  material:MvuJsonObject
  materialSha256:string
  snapshot:MvuSchemaAuthorSource['snapshot']
  snapshotSha256:string
}
/** Read-only DATA suppliers for one synchronous Source-owned capture.
 * A supplied table or Native prefix cannot mint a live execution owner; the
 * actual Story/Tavern binder still owns currentness and publication. */
export interface SchemaCurrentOriginalRead {
  /** Original caller address; preparation does not choose the journal. */
  sessionId:string
  table:Pick<SchemaJournalTable,'get'|'entries'>
  events:readonly SessionEvent[]
  /** The same Core journal owner already selected the actual effective cut.
   * Source consumes that result instead of selecting Native markers again. */
  ready?:SchemaJournalReady
}
const same=(a:unknown,b:unknown)=>recordSha256(a)===recordSha256(b)
function fail(code:string):never {throw Error(code)}
const codeOf=(error:unknown)=>error instanceof Error&&/^[A-Z][A-Z0-9_]{0,95}$/.test(error.message)
  ?error.message:'SCHEMA_SOURCE_INVALID'
const hash=(input:unknown)=>typeof input==='string'&&/^[a-f0-9]{64}$/.test(input)
function exact(input:object,keys:readonly string[]) {
  const actual=Object.keys(input)
  if(actual.length!==keys.length||keys.some(key=>!actual.includes(key)))fail('SCHEMA_CURRENT_MATERIAL_INVALID')
}
// Frames with different settings can share the card and individual rows.
// Only the DATA owner's deeply frozen material reaches this digest map.
// Match each current reference and membership independently of the bytes.
const materialDigests=new WeakMap<object,string>()
function frozenSourceSha256(value:unknown):string {
  if(!value||typeof value!=='object')return recordSha256(value)
  const previous=materialDigests.get(value)
  if(previous)return previous
  const digest=recordSha256(value)
  materialDigests.set(value,digest)
  return digest
}
/** Bounded data validation only. A matching checksum does not establish the
 * original program, a current Source observation or publication permission. */
export function validateSchemaStorySourceFrame(input:SchemaStorySourceFrame):SchemaStorySourceFrame {
  try {
    const frame=freezeImmutableSchemaDescriptorDataV4(input,8*1048576)
    const {snapshot,material}=frame
    exact(frame,['schemaVersion','encoding','sessionId','material','materialSha256','snapshot','snapshotSha256'])
    exact(material,['card','rows','openingContext'])
    exact(snapshot,['schemaVersion','encoding','source','pointerSha256','importRecordSha256','coverageSha256','materialRows',
      'settings','bindings','selected','swipes','macroContext','documentSha256','snapshotSha256',
      ...Object.hasOwn(snapshot,'sourceProvenance')?['sourceProvenance']:[],
      ...Object.hasOwn(snapshot,'effectiveLore')?['effectiveLore']:[]])
    if(snapshot.effectiveLore)validateMvuEffectiveLoreSourceV1(snapshot.effectiveLore)
    const {snapshotSha256,...body}=snapshot
    if(frame.schemaVersion!==1||frame.encoding!=='native-mvu-schema-story-source-frame-v1'
      ||typeof frame.sessionId!=='string'||!/^[a-zA-Z0-9_-]{1,128}$/.test(frame.sessionId)
      ||snapshot.schemaVersion!==1||snapshot.encoding!=='native-mvu-author-source-snapshot-v1'
      ||snapshot.source.sessionId!==frame.sessionId||!hash(snapshotSha256)||recordSha256(body)!==snapshotSha256
      ||frame.snapshotSha256!==snapshotSha256||frame.materialSha256!==captureSchemaMaterialV4(material).sha256
      ||snapshot.documentSha256!==frozenSourceSha256(material.card)
      ||!Array.isArray(material.rows)||!Array.isArray(snapshot.materialRows)
      ||material.rows.length!==snapshot.materialRows.length||material.rows.length>4096) {
      fail('SCHEMA_CURRENT_MATERIAL_INVALID')
    }
    const refs=new Map(snapshot.materialRows.map(ref=>[`${ref.table}:${ref.key}`,ref]))
    if(refs.size!==snapshot.materialRows.length)fail('SCHEMA_CURRENT_MATERIAL_INVALID')
    const materialRefs=new Map(refs)
    for(const ref of refs.values())exact(ref,['table','key','exists','sha256'])
    for(const raw of material.rows) {
      if(!raw||typeof raw!=='object'||Array.isArray(raw))fail('SCHEMA_CURRENT_MATERIAL_INVALID')
      const row=raw as {table:string;key:string;exists:boolean;value:unknown}
      exact(row,['table','key','exists','value'])
      const ref=refs.get(`${row.table}:${row.key}`)
      if(!ref||!['branch','cards','worldbook','rules','status','opening'].includes(row.table)
        ||!row.key.startsWith(`${frame.sessionId}__`)||typeof row.exists!=='boolean'||ref.exists!==row.exists
        ||!row.exists&&row.value!==null||ref.sha256!==frozenSourceSha256(row.exists?row.value:undefined)) {
        fail('SCHEMA_CURRENT_MATERIAL_INVALID')
      }
      if((row.table==='branch'&&row.key!==`${frame.sessionId}__settings`)
        ||(row.table==='rules'&&row.key!==`${frame.sessionId}__spec`)
        ||(row.table==='status'&&row.key!==`${frame.sessionId}__spec`)
        ||(row.table==='opening'&&row.key!==`${frame.sessionId}__scene`))fail('SCHEMA_CURRENT_MATERIAL_INVALID')
      refs.delete(`${row.table}:${row.key}`)
    }
    if(refs.size)fail('SCHEMA_CURRENT_MATERIAL_INVALID')
    exact(snapshot.settings,['cards','worldbook','rules','settings','membershipSha256'])
    const {membershipSha256,...membership}=snapshot.settings
    if(membershipSha256!==recordSha256(membership))fail('SCHEMA_CURRENT_MATERIAL_INVALID')
    for(const table of ['cards','worldbook'] as const) {
      const declared=snapshot.settings[table]
      const actual=Object.fromEntries([...materialRefs.values()].filter(ref=>ref.table===table&&ref.exists)
        .map(ref=>[ref.key.slice(frame.sessionId.length+2),ref.sha256]))
      if(!same(actual,declared))fail('SCHEMA_CURRENT_MATERIAL_INVALID')
    }
    if(snapshot.settings.rules!==materialRefs.get(`rules:${frame.sessionId}__spec`)?.sha256
      ||snapshot.settings.settings!==materialRefs.get(`branch:${frame.sessionId}__settings`)?.sha256) {
      fail('SCHEMA_CURRENT_MATERIAL_INVALID')
    }
    const context=material.openingContext
    if(!context||typeof context!=='object'||Array.isArray(context)
      ||Object.keys(context).some(key=>!['user','char','user_gender'].includes(key))
      ||Object.values(context).some(value=>typeof value!=='string'||value.length>512))fail('SCHEMA_CURRENT_MATERIAL_INVALID')
    exact(snapshot.macroContext,['used','bindingSha256','valuesSha256'])
    if(typeof snapshot.macroContext.used!=='boolean'||(snapshot.macroContext.used
      ?!hash(snapshot.macroContext.bindingSha256)||snapshot.macroContext.valuesSha256!==recordSha256(context)
      :snapshot.macroContext.bindingSha256!==null||snapshot.macroContext.valuesSha256!==null)) {
      fail('SCHEMA_CURRENT_MATERIAL_INVALID')
    }
    return frame
  } catch(error) {fail(codeOf(error))}
}

export function createRoleplayMvuSchemaSource(deps:MvuSourceDeps&{
  inputState:RoleplayInputStateOwner;scopeStore?:RoleplayMvuScopeStoreV2
  observeOriginal?:import('./roleplay-tavern-lore-source.js').ObserveLoreOriginal},markers:typeof mvuSchemaMarkers,
  projectPrefix?:WorldlineMessageEdits['projectPrefix']) {
  // This marks only immutable DATA constructed by this factory's complete
  // parser. Version/currentness and all captured results belong to inputState.
  // It cannot recreate a Native execution or a publication lease.
  const parsedOriginals=new WeakMap<SchemaFrozenOriginal,{openingCandidates:readonly TavernOpeningCandidate[];
    read?:RoleplayInputStateRead<SchemaFrozenOriginal>}>()
  const openingVariantOriginals=new WeakMap<OpeningVariantDonorV1,AuthorFrozenOriginalV5>()
  type FrameCapture={readonly frame:SchemaStorySourceFrame;readonly macroInput?:MvuSchemaCurrentAuthorMaterial['macroInput']}
  const frameReads=new WeakMap<SchemaStorySourceFrame,{original:SchemaFrozenOriginal;
    read:RoleplayInputSourceFrameRead<FrameCapture>}>()
  const scriptResources=new WeakMap<SchemaStorySourceFrame,AuthorScriptResourceReaderV1>()
  function originalRecord(original:{sourceSnapshot:MvuSchemaAuthorSource['snapshot']}) {
    const source=original.sourceSnapshot.source
    const record=deps.readImportRecord(source.sourceRecordSessionId,source.importId)
    if(recordSha256(record)!==original.sourceSnapshot.importRecordSha256)fail('SCHEMA_ORIGINAL_SOURCE_CHANGED')
    return record
  }
  function historicalDeps(snapshot:MvuSchemaAuthorSource['snapshot'],material:MvuJsonObject):MvuSourceDeps {
    const sid=snapshot.source.sessionId
    const rows=material.rows
    if(!Array.isArray(rows)||!same(Object.keys(material).sort(),['card','openingContext','rows'])) {
      fail('SCHEMA_FROZEN_MATERIAL_INVALID')
    }
    const byKey=new Map<string,{exists:boolean;value:unknown}>()
    for(const raw of rows) {
      if(!raw||typeof raw!=='object'||Array.isArray(raw))fail('SCHEMA_FROZEN_MATERIAL_INVALID')
      const row=raw as {table:string;key:string;exists:boolean;value:unknown}
      if(!same(Object.keys(row).sort(),['exists','key','table','value'])||typeof row.exists!=='boolean'
        ||typeof row.table!=='string'||typeof row.key!=='string'||!row.key.startsWith(`${sid}__`)) {
        fail('SCHEMA_FROZEN_MATERIAL_INVALID')
      }
      const key=`${row.table}:${row.key}`
      if(byKey.has(key)||!row.exists&&row.value!==null)fail('SCHEMA_FROZEN_MATERIAL_INVALID')
      byKey.set(key,row)
    }
    // Catalog collections were admitted by Lore. Reuse its decoded ImportRecord
    // at the recorded address. Pointer, rows and book cuts stay historical.
    const frozenImport=snapshot.effectiveLore?.kind==='catalog-collection'
      ?deps.observeOriginal?.(sid,snapshot.source.sourceRecordSessionId,snapshot.source.importId).original:undefined
    return {...deps,frozenImport,
      captureOriginal:undefined,
      readAuthorCapture:undefined,
      readFrozenEffectiveLore:snapshot.effectiveLore?input=>{
        const cut=snapshot.effectiveLore!
        if(cut.kind==='catalog-collection') {
          const documentSha256=frozenImport?.documentSha256??recordSha256(input.decoded.document)
          if(!deps.readFrozenAuthorBook||documentSha256!==cut.originalDocumentSha256)
            fail('SCHEMA_FROZEN_MATERIAL_INVALID')
          const resolve=deps.readFrozenAuthorBook
          return {effectiveLore:cut,book:undefined,books:cut.books.map(book=>({binding:book.binding,
            book:resolve({profileId:cut.profileId,bookId:book.bookId,
              contentRef:book.contentRef,metadataRef:book.metadataRef})}))}
        }
        return {effectiveLore:cut,
          book:readFrozenMvuEffectiveBookV1({get:key=>deps.readRow('branch',key)},input,cut)}
      }:undefined,
      readActivePointer:()=>snapshot.source.pointer,
      readImportRecord:()=>deps.readImportRecord(snapshot.source.sourceRecordSessionId,snapshot.source.importId),
      readRow:(table,key)=>{
        const row=byKey.get(`${table}:${key}`)
        if(!row)fail('SCHEMA_FROZEN_MATERIAL_INVALID')
        return row.exists?row.value:undefined
      },
      recordVersionsFor:()=>snapshot.settings,
      readOpeningContext:()=>({context:material.openingContext as {user?:string;char?:string;user_gender?:string},
        bindingSha256:snapshot.macroContext.bindingSha256??recordSha256({})}),
      readFreshNativeBasis:()=>{fail('SCHEMA_FRESH_BASIS_UNSUPPORTED')},
    }
  }
  function reconstruct(preparation:MvuSchemaOpeningPreparation,material:MvuJsonObject) {
    const snapshot=preparation.sourceSnapshot,sid=preparation.identity.sessionId
    const historical=historicalDeps(snapshot,material)
    // Recover the original DATA without applying today's opening admission to
    // an already executed initialization. Journal owns its actual load inputs.
    const found=createRoleplayMvuSource(historical).readAuthorSource(sid,preparation.identity.index)
    if(found.kind!=='author-source'||!same(found.source.snapshot,snapshot)
      ||found.source.authorSourceSha256!==preparation.authorSourceSha256)fail('SCHEMA_ORIGINAL_SOURCE_UNPROVEN')
    return found
  }
  function readFrozenJournal(preparation:MvuSchemaOpeningPreparation,frozen:SchemaJournalFrozenCut,
    actualEvents:readonly SessionEvent[]):SchemaJournalReady {
    const sid=preparation.identity.sessionId
    const records=new Map(frozen.records.map(row=>[row.key,row.record]))
    const journal=createRoleplayMvuSchemaJournal({markers,recordOwner:deps.inputState.schemaJournal,table:{
      get:key=>records.get(key),entries:()=>records.entries(),put:async()=>{fail('SCHEMA_SOURCE_READ_ONLY')},
    }})
    if(frozen.nativeCut>actualEvents.length)fail('SCHEMA_NATIVE_CUT_UNPROVEN')
    const cut=actualEvents.slice(0,frozen.nativeCut)
    const actual=journal.validateFrozenReady(frozen,cut)
    if(actual.frozen.sessionId!==sid||actual.frozen.realmEpoch!==preparation.realmEpoch) {
      fail('SCHEMA_NATIVE_CUT_UNPROVEN')
    }
    return actual
  }
  /** Recovery owns the frozen Journal fold and Original reconstruction together.
   * The returned DATA carries no execution or publication permission. */
  function recoverFrozenOriginal(input:MvuSchemaOpeningPreparation,frozen:SchemaJournalFrozenCut,
    actualEvents:readonly SessionEvent[]):{ready:SchemaJournalReady;original:SchemaFrozenOriginal} {
    try {
      const preparation=validateMvuSchemaOpeningPreparation(input)
      const ready=readFrozenJournal(preparation,frozen,actualEvents)
      return {ready,original:originalFromCheckedJournal(preparation,ready,actualEvents)}
    } catch(error) {fail(codeOf(error))}
  }
  /** Consume the actual Journal owner's checked result. External frozen DATA
   * enters recoverFrozenOriginal before reaching this Source-only read. */
  function readFrozenOriginal(input:MvuSchemaOpeningPreparation,ready:SchemaJournalReady,
    actualEvents:readonly SessionEvent[]):SchemaFrozenOriginal {
    try {
      const preparation=validateMvuSchemaOpeningPreparation(input)
      return originalFromCheckedJournal(preparation,ready,actualEvents)
    } catch(error) {fail(codeOf(error))}
  }
  // Only consumption of a checked Journal or the complete frozen recovery
  // reaches this constructor; a persisted cut is not a checked ready result.
  function originalFromCheckedJournal(preparation:MvuSchemaOpeningPreparation,actual:SchemaJournalReady,
    actualEvents:readonly SessionEvent[]):SchemaFrozenOriginal {
    if(!isAuthorHostJournalReadyV5(actual))fail('SCHEMA_ORIGINAL_LOAD_UNPROVEN')
    return originalFromCheckedHostJournal(preparation,actual,actualEvents)
  }
  function originalFromCheckedHostJournal(preparation:AuthorOpeningPreparationV6,
    actual:AuthorHostJournalReadyV5,
    actualEvents:readonly SessionEvent[]):AuthorFrozenOriginalV5 {
    const sid=preparation.identity.sessionId,{epoch}=actual,first=actual.steps[0]!,cut=openingInitializationCut(preparation),
      {original,author,openingCandidates}=hostOriginalFromSource(preparation,epoch),
      load=epoch.server.loadFrame,frame=first.step.frame
    if(first.dispatch.batchId!==preparation.selector.batchId
      ||!same(first.dispatch.sourceNativeCut.anchor,preparation.selector.anchor)
      ||first.dispatchMarker.seq!==cut.nativeCut
      ||first.dispatch.sourceNativeCut.nativePrefixSha256!==cut.nativePrefixSha256
      ||first.dispatch.sourceNativeCut.sourceSnapshotSha256!==preparation.sourceSnapshot.snapshotSha256) {
      fail('SCHEMA_ORIGINAL_LOAD_UNPROVEN')
    }
    if(load.ownerSessionId!==sid||frame.ownerSessionId!==sid
      ||schemaRecordSha256(load.material)!==author.materialSha256
      ||first.dispatch.sourceNativeCut.materialSha256!==author.materialSha256
      ||!same(load.values,frame.input.values)||!same(load.context,frame.input.context)
      ||frame.input.phase!=='initialization'||frame.input.base!==null
      ||frame.sourceNativeCutSha256!==load.sourceNativeCutSha256
      ||load.clockEpochMs!==preparation.clockEpochMs||load.randomSeed!==preparation.randomSeed
      ||frame.input.clockEpochMs!==load.clockEpochMs||frame.input.randomSeed!==load.randomSeed) {
      fail('SCHEMA_ORIGINAL_LOAD_UNPROVEN')
    }
    if(frame.input.schemaVersion!==4||!load.scopeReadFrame||!frame.input.scopeReadFrame||!projectPrefix) {
      fail('SCHEMA_ORIGINAL_SCOPE_UNPROVEN')
    }
    const originalCut=first.dispatch.sourceNativeCut,scopeSource=schemaScopeSource(preparation.sourceSnapshot)
    // The checked Journal binds this dispatch to its Native cut and validates
    // both scope frames. Their published frame digests identify the full DATA.
    const expected=buildSchemaScopeReadFrame(scopeSource,frame.sourceNativeCutSha256,schemaOriginalServerScripts(original),
      load.scopeReadFrame.scopes.chat,
      schemaScopeVisibleMessages(actualEvents.slice(0,originalCut.nativeCut),projectPrefix,scopeSource,()=>sid,new Map()))
    if(load.scopeReadFrame.frameSha256!==expected.frameSha256||frame.input.scopeReadFrame.frameSha256!==expected.frameSha256) {
      fail('SCHEMA_ORIGINAL_SCOPE_UNPROVEN')
    }
    parsedOriginals.set(original,{openingCandidates})
    return original
  }
  /** Rebuild Original DATA from its actual frozen program and immutable Import.
   * Native initialization joins stay with the checked Journal caller above. */
  function hostOriginalFromSource(preparation:AuthorOpeningPreparationV6,epoch:AuthorHostEpochV5) {
    const sid=preparation.identity.sessionId,combined=epoch.program,program=combined.serverProgram
    if(!program||epoch.sessionId!==sid||epoch.realmEpoch!==preparation.realmEpoch||!same(epoch.host,preparation.host)
      ||!isDeepStrictEqual(preparation.compilation,combinedCompilationInputForProgram(combined)))fail('SCHEMA_ORIGINAL_LOAD_UNPROVEN')
    // Journal validated the recorded material against this binding. Reuse
    // that digest and the reconstructed Source's digest at their join.
    const {source:author,openingCandidates}=reconstruct(preparation,combined.original.source.material),binding=combined.original.source,
      source=author.snapshot.source
    if(binding.ownerSessionId!==sid||binding.importId!==source.importId||binding.sourceSha256!==source.rawSha256
      ||binding.importRecordSha256!==author.snapshot.importRecordSha256
      ||binding.sourceSnapshotSha256!==author.snapshot.snapshotSha256||binding.materialSha256!==author.materialSha256
      ||combined.sourceRecordSessionId!==source.sourceRecordSessionId
      ||!same(combined.original.scripts.map(({imports:_imports,...script})=>script),author.scripts)) {
      fail('SCHEMA_ORIGINAL_PROGRAM_UNPROVEN')
    }
    const body={schemaVersion:5 as const,encoding:'native-author-frozen-original-v5' as const,sessionId:sid,
      preparation,combinedProgramSha256:combined.combinedProgramSha256,executionPlan:combined.executionPlan,
      serverProgramSha256:program.programSha256,realmEpoch:epoch.realmEpoch},
      original=freezeSchemaJournalData({...body,originalSha256:recordSha256(body)})
    return {original,author,openingCandidates}
  }
  /** The immutable donor owner already selected historical execution. This
   * Source-only constructor neither reads parent Native nor grants publication. */
  function readOpeningVariantOriginal(donor:OpeningVariantDonorV1):SchemaFrozenOriginal {
    try {
      const known=openingVariantOriginals.get(donor)
      if(known) {
        if(!originalFactsCurrent(known))fail('SCHEMA_ORIGINAL_SOURCE_CHANGED')
        return known
      }
      if(donor.original.schemaVersion!==5||donor.epoch.schemaVersion!==5)fail('SCHEMA_HOST_ORIGINAL_UNPROVEN')
      const preparation=validateMvuSchemaOpeningPreparation(donor.original.preparation)
      const {original,openingCandidates}=hostOriginalFromSource(preparation,donor.epoch)
      if(!same(donor.original,original))fail('SCHEMA_ORIGINAL_SOURCE_UNPROVEN')
      parsedOriginals.set(original,{openingCandidates})
      openingVariantOriginals.set(donor,original)
      return original
    }catch(error){fail(codeOf(error))}
  }
  /** Capture and consume are one synchronous call. External/cold/fork frozen
   * inputs use recoverFrozenOriginal without requiring a live ancestor;
   * managed current/historical consumers retain their central Original owner. */
  function captureCurrentOriginal(input:MvuSchemaOpeningPreparation,current:SchemaCurrentOriginalRead,
    historical=false):{ready:SchemaJournalReady;original:SchemaFrozenOriginal} {
    try {
      const preparation=validateMvuSchemaOpeningPreparation(input),sid=current.sessionId
      const journal=createRoleplayMvuSchemaJournal({markers,recordOwner:deps.inputState.schemaJournal,
        nativeHistory:deps.inputState.nativeHistory,table:{
        get:key=>current.table.get(key),entries:(prefix,include)=>current.table.entries(prefix,include),
        put:async()=>{fail('SCHEMA_SOURCE_READ_ONLY')},
      }})
      // Preserve actual inventory/get order and the first complete Native
      // fold. Historical edit cuts retain the existing raw inventory budget
      // and duplicate/future-row failure contract; no merge is introduced.
      const events=current.events
      const ready=current.ready??journal.capture(sid,preparation.realmEpoch,events,null,historical)
      if(ready.kind!=='ready')fail(ready.code)
      // Join only after the original caller's inventory and Native checks, so
      // a foreign preparation cannot change journal addresses or first errors.
      if(ready.frozen.sessionId!==preparation.identity.sessionId
        ||ready.frozen.realmEpoch!==preparation.realmEpoch)fail('SCHEMA_NATIVE_CUT_UNPROVEN')
      const first=ready.steps[0]!,refs=[ready.epochRef,first.dispatchRef,first.completionRef],
        identity=recordSha256({preparation:preparation.preparationSha256,refs})
      // Each immutable Original has its own owner slot. Reading an older realm
      // therefore keeps the current realm's readers valid and shares these exact
      // Import/journal dependencies with the enclosing historical borrow.
      const originalRead=deps.inputState.captureOriginal(sid,identity,()=>{
        for(const ref of refs)current.table.get(ref.key)
        return originalFromCheckedJournal(preparation,ready,events)
      }),original=originalRead.data
      parsedOriginals.get(original)!.read=originalRead
      return {ready,original}
    } catch(error) {fail(codeOf(error))}
  }
  /** Immutable author identity can be checked without consulting the parent's
   * current pointer. A verified child basis freezes this identity at its real
   * Native cut; later parent activation must not rewrite the child's program. */
  function originalFactsCurrent(original:SchemaFrozenOriginal):boolean {
    try {
      const parsed=parsedOriginals.get(original)
      if(parsed) {
        // This same read already owns the exact Import dependency and connects
        // it to any outer capture. A dirty live read does not invalidate old
        // historical DATA; it only requires the actual Import fallback below.
        if(parsed.read?.current())return true
        // This factory already constructed or completely parsed the immutable
        // Original. Only its actual ImportRecord can change; historical rows,
        // pointer, settings and macros are captured DATA, not today's inputs.
        originalRecord({sourceSnapshot:schemaOriginalSnapshot(original)})
        return true
      }
      // Recovery enters through the checked Journal and its Original owner.
      return false
    } catch {return false}
  }
  function originalCurrent(original:SchemaFrozenOriginal):boolean {
    return originalFactsCurrent(original)
      &&same(deps.readActivePointer(original.sessionId),schemaOriginalSnapshot(original).source.pointer)
  }
  function sameAuthor(original:SchemaFrozenOriginal,author:Pick<MvuSchemaAuthorSource,'snapshot'|'scripts'>):boolean {
    const snapshot=schemaOriginalSnapshot(original),current=author.snapshot.source,source=snapshot.source
    const identity=['sourceRecordSessionId','importId','rawSha256','normalizedSha256','transactionId','coverageSha256'] as const
    return same(author.scripts,schemaOriginalCompilationInput(original).scripts.map(({imports:_imports,...script})=>script))
      &&identity.every(key=>current[key]===source[key])
      &&author.snapshot.importRecordSha256===snapshot.importRecordSha256
      &&(author.snapshot.effectiveLore?.originalDocumentSha256??author.snapshot.documentSha256)
        ===(snapshot.effectiveLore?.originalDocumentSha256??snapshot.documentSha256)
  }
  /** Reconstruct a recorded observation against the real immutable import. Its
   * captured row membership and macros are historical inputs; today's pointer
   * and material never supply authority for an old dispatch. */
  function verifyFrozenFrame(original:SchemaFrozenOriginal,input:SchemaStorySourceFrame):boolean {
    try {
      const frame=validateSchemaStorySourceFrame(input)
      if(!originalFactsCurrent(original))return false
      const found=readMvuSchemaCurrentAuthorMaterial(historicalDeps(frame.snapshot,frame.material),
        frame.sessionId,original.preparation.identity.index,true)
      return found.kind==='author-material'&&sameAuthor(original,found.source)
        &&same(found.source.snapshot,frame.snapshot)
        &&found.source.materialSha256===frame.materialSha256
    }catch {return false}
  }
  function captureFrameRead(input:SchemaFrozenOriginal,sessionId:string):RoleplayInputSourceFrameRead<FrameCapture> {
    const original=input
    if(!parsedOriginals.has(original)) {
      // Cold/fork callers recover against the real Journal and Native cut.
      fail('SCHEMA_HOST_ORIGINAL_UNPROVEN')
    }
    return deps.inputState.captureSourceFrame(sessionId,original.originalSha256,()=>{
      const found=readMvuSchemaCurrentAuthorMaterial(deps,sessionId,original.preparation.identity.index,
        true)
      if(found.kind!=='author-material')fail('SCHEMA_CURRENT_MATERIAL_INVALID')
      const author=found.source
      if(!sameAuthor(original,author)||(sessionId===original.sessionId
        &&!same(deps.readActivePointer(sessionId),schemaOriginalSnapshot(original).source.pointer))) {
        fail('SCHEMA_ORIGINAL_SOURCE_CHANGED')
      }
      // The actual material producer has already completed its DATA work.
      // This read owns Source lifetime; later envelopes consume its material.
      const frame={schemaVersion:1 as const,encoding:'native-mvu-schema-story-source-frame-v1' as const,
        sessionId,material:author.material,materialSha256:author.materialSha256,
        snapshot:author.snapshot,snapshotSha256:author.snapshot.snapshotSha256}
      return Object.freeze({frame:Object.freeze(frame),macroInput:author.macroInput})
    })
  }
  function captureFrame(original:SchemaFrozenOriginal,sessionId=original.sessionId):SchemaStorySourceFrame {
    try {
      const read=captureFrameRead(original,sessionId)
      frameReads.set(read.data.frame,{original,read})
      return read.data.frame
    } catch(error) {fail(codeOf(error))}
  }
  function frameCurrent(original:SchemaFrozenOriginal,frame:SchemaStorySourceFrame):boolean {
    try {
      const known=frameReads.get(frame)
      // Separate factory captures can produce the same immutable Original.
      // Its seal is the central frame's canonical key, not an execution lease.
      if(known&&parsedOriginals.has(original)&&known.original.originalSha256===original.originalSha256) {
        return known.read.current()
      }
      const validated=validateSchemaStorySourceFrame(frame),read=captureFrameRead(original,validated.sessionId)
      if(!same(validated,read.data.frame))return false
      // Caller-owned DTOs are DATA inputs, not the captured frame's identity.
      // Their comparison reads the central frame without reparsing Source.
      return read.current()
    } catch {return false}
  }
  /** Only this factory's actual frame registration can consume its identity.
   * A copied DTO and equal hashes cannot reconstruct this live owner. */
  function frameIdentityCurrent(frame:SchemaStorySourceFrame):boolean {
    return frameReads.get(frame)?.read.identityCurrent()===true
  }
  function captureMacroInput(frame:SchemaStorySourceFrame):MvuSchemaCurrentAuthorMaterial['macroInput'] {
    const known=frameReads.get(frame)
    if(!known||!known.read.current())fail('SCHEMA_CURRENT_MATERIAL_INVALID')
    return known.read.data.macroInput
  }
  function captureScriptResources(frame:SchemaStorySourceFrame):AuthorScriptResourceReaderV1 {
    const known=frameReads.get(frame)
    // Only this factory's actual Original supplies Source descriptor pins.
    // A copied DTO cannot establish the captured frame's live identity.
    if(!known||known.original.schemaVersion!==5)fail('AUTHOR_SCRIPT_RESOURCE_UNAVAILABLE')
    if(!known.read.current())fail('AUTHOR_SCRIPT_RESOURCE_SOURCE_CHANGED')
    let resources=scriptResources.get(frame)
    if(!resources) {
      resources=createAuthorScriptResourceReaderV1(frame,known.original.executionPlan.scripts.filter(row=>
        row.disposition==='native'||row.disposition==='disabled-source-retained'),known.original.executionPlan.scripts)
      scriptResources.set(frame,resources)
    }
    return resources
  }
  function readOriginalOpeningCandidates(original:SchemaFrozenOriginal):readonly TavernOpeningCandidate[] {
    // Source reconstruction compiled the full catalog with this Original's
    // frozen macro context. The initialization input owns the selected swipe.
    return parsedOriginals.get(original)?.openingCandidates??fail('SCHEMA_HOST_ORIGINAL_UNPROVEN')
  }
  return {readFrozenOriginal,recoverFrozenOriginal,captureCurrentOriginal,readOpeningVariantOriginal,captureFrame,originalCurrent,readOriginalOpeningCandidates,
    originalFactsCurrent,frameCurrent,frameIdentityCurrent,verifyFrozenFrame,captureScriptResources,captureMacroInput}
}
