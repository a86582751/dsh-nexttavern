import {recordSha256,sha256} from './roleplay-data.js'
import {IMPORT_NORMALIZER} from './roleplay-import-record.js'
import {eventsOf} from './roleplay-context.js'
import {tavernSourcePreparedKeyV1} from './roleplay-storage.js'
import type {TavernSourcePreparedV1} from './roleplay-tavern-source-inheritance-types.js'
import {createRoleplayMvuSource} from './roleplay-mvu-source.js'
import {createRoleplayMvuBasis} from './roleplay-mvu-basis.js'
import {createRoleplayMvuNative} from './roleplay-mvu-native.js'
import type {RoleplayMvuNativeDeps} from './roleplay-mvu-native.js'
import {createRoleplayMvuInitialization, prepareNativeMvuOpeningInitialization} from './roleplay-mvu-initialization.js'
import {openingIntentKey,readRetainedPlainOpeningV4} from './roleplay-opening-selection.js'
import {createRoleplayTavernLoreSourceV1} from './roleplay-tavern-lore-source.js'
import {createRoleplayMvuSchemaCore} from './roleplay-mvu-schema-core.js'
import {createRoleplayMvuSchemaOpening} from './roleplay-mvu-schema-opening.js'
import {mvuStructuredProtocol,type MvuStructuredProtocol} from './roleplay-mvu-display-facts.js'
import {mvuSchemaGuest} from './tavern-mvu-schema-types.js'
import {createRoleplayMvuSchemaSource} from './roleplay-mvu-schema-source.js'
import {createRoleplayMvuSchemaStoryCore} from './roleplay-mvu-schema-story-core.js'
import {createRoleplayMvuSchemaPlayerCore} from './roleplay-mvu-schema-player-core.js'
import {createRoleplayOpeningVariantCore} from './roleplay-opening-variant-core.js'
import {createRoleplayMvuScopeStoreV2} from './roleplay-mvu-scope-store-v2.js'
import type {MvuSchemaStoryCoreDeps} from './roleplay-mvu-schema-story-core.js'
import type {SchemaPromptScopeSelection,SchemaPromptScopeCaptureV1,SchemaPromptScopeCaptureV2,SchemaPromptScopeCaptureV3}
  from './roleplay-mvu-schema-story-core.js'
import {mvuInitializationHeadKey} from './roleplay-mvu-initialization.js'
import type {MvuSchemaCoreDeps} from './roleplay-mvu-schema-core.js'
import type {mvuPlayerMarkers} from 'dsh-nexttavern-session-format/mvu-player-marker'
import type {MvuStateObservation} from './roleplay-mvu-player-types.js'
import type {SchemaOpeningSelectionAdapter,SchemaOpeningRootFacts} from './roleplay-mvu-schema-opening-types.js'
import type {Session,SessionEvent} from 'dsh-nexttavern-native-session'
import type {MvuSourceDeps} from './roleplay-mvu-source.js'
import type {MvuOpeningIdentity} from './roleplay-mvu-initialization.js'
import type {OpeningCatalog, OpeningIntent, OpeningSelectionDeps} from './roleplay-opening-selection.js'
import type {ReadBranchSession, WorldlineMessageEdits} from './roleplay-worldline-types.js'
import type {TavernOpeningContext} from './tavern-card.js'
import type {InputObservation} from './roleplay-input-preparation.js'
import type {RoleplayInputStateOwner} from './roleplay-input-state.js'
import {verifyProgrammaticCardCopySpanV1} from './roleplay-program-copy-span.js'
import {openingVariantActivationSeedKey} from './roleplay-opening-variant-activation.js'
import type {OpeningVariantActivationHandoff} from './roleplay-opening-variants.js'
import type {OpeningVariantParentAuthorization} from './roleplay-opening-variant-activation.js'
import type {OpeningVariantActivationPacketV1} from './roleplay-opening-variant-activation.js'
import type {OpeningIntentV6} from './roleplay-prompt-template-only-types.js'
import type {OpeningIntentV7} from './roleplay-program-opening-records.js'
import type {MvuNumericalAuthority,VerifiedMvuGenesis} from './roleplay-mvu-state.js'
import type {MvuSchemaDerivedGenesis} from './roleplay-mvu-schema-derived-types.js'
import {describeRoleplayInputSourceV1} from './roleplay-input-source-data.js'
import {createRoleplayPromptTemplateOnlySourceV1} from './roleplay-prompt-template-only-source.js'
import {createRoleplayPromptInheritedSourceV2,readPromptNonNumericalInventoryV2} from './roleplay-prompt-template-inherited-source.js'
import type {TavernLoreSourceDepsV1} from './roleplay-tavern-lore-source-types.js'
import {PROMPT_TEMPLATE_ONLY_CODES_V1,clonePromptTemplateOnlyDataV1,freezePromptTemplateOnlyDataV1,
  validatePromptTemplateOnlyOpeningIntentV6,validatePromptTemplateOnlySourceProofV1} from './roleplay-prompt-template-only-data.js'
import type {PromptTemplateOnlyRuntimeOwnerV1,PromptTemplateOnlySourceProofV1,PromptTemplateOnlyCodeV1,
  PromptTemplateOnlyScopeFactsV1,PromptTemplateOnlyInheritedReadOwnerV2,
  PromptInheritedSourceProofV2,PromptInheritedScopeFactsV2,PromptTemplateOnlySourceDepsV1}
  from './roleplay-prompt-template-only-types.js'

interface ReadTable {get(key:string):unknown;entries():Iterable<[string,unknown]>;
  entriesPrefix?(prefix:string):Iterable<[string,unknown]>}
interface WritableTable extends ReadTable {put(key:string,value:unknown):Promise<unknown>}
export interface MvuOpeningDependencies {
  readAuthorCapture?:MvuSourceDeps['readAuthorCapture']
  observeOriginal?:import('./roleplay-tavern-lore-source.js').ObserveLoreOriginal
  readFrozenAuthorBook?:MvuSourceDeps['readFrozenAuthorBook']
  includeCardStyle?(sid:string):boolean
  inputState:RoleplayInputStateOwner
  tables:Record<'cards' | 'worldbook' | 'rules' | 'opening',ReadTable> & Record<'branch' | 'status',WritableTable>
  session(sessionId:string):ReadBranchSession | undefined
  inheritedNativeObservation?:RoleplayMvuNativeDeps['getInheritedNativeObservation']
  branchReady(sessionId:string):boolean
  openingVariantParent?(sessionId:string):string|undefined
  importActiveKey(sessionId:string):string
  importRecordKey(ownerSessionId:string,importId:string):string
  withSourceLock<T>(sessionId:string,work:()=>Promise<T>):Promise<T>
  recordVersionsFor:MvuSourceDeps['recordVersionsFor']
  openingContext(sessionId:string):{context:TavernOpeningContext;bindingSha256:string}
  messageEdits:WorldlineMessageEdits
  projections:()=>readonly import('dsh-nexttavern-native-session/surface').SessionMessageProjection[]
  deletedMessageIds(session:ReadBranchSession):readonly string[]
  archivedMessage?(session:ReadBranchSession,seq:number):boolean|undefined
  /** Actual owning Agent lookup/idle/flush; never called inside native admission or while holding source lock. */
  nativeLookup(identity:MvuOpeningIdentity,text:string):Promise<{status:'committed';turn:number} | {status:'absent' | 'unknown'}>
  catalog(sessionId:string):OpeningCatalog
  activateOpeningVariant?(handoff:OpeningVariantActivationHandoff,authorizeParent:OpeningVariantParentAuthorization,signal?:AbortSignal,
    resumeSource?:boolean):Promise<import('./roleplay-opening-variants.js').OpeningVariantActivationResult>
  readPreparedOpeningVariant?:import('./roleplay-opening-variants.js').OpeningVariantsDeps['readPreparedActivation']
  openingVariantModelSelection?(sid:string):OpeningVariantActivationPacketV1['model']
  readOpeningIntent?(source:OpeningCatalog['source']):OpeningIntent | null
  readOpeningIntentForObservation?(sessionId:string):OpeningIntent|null
  legacyImportPending?(sessionId:string,activeRecordKey?:string):boolean
  readNumericalAuthority?(sessionId:string):MvuNumericalAuthority
  readProgramOpeningObservation?(sessionId:string,sourceSha256:string):InputObservation|undefined
  readProgramOpeningRoot?(sessionId:string,selection?:{realmEpoch?:string;importId?:string}):SchemaOpeningRootFacts|undefined
  derivedBasisRequired?(sessionId:string):boolean
  schemaDerivedRequired?(sessionId:string):boolean
  readSchemaDerivedGenesis?(sessionId:string):MvuSchemaDerivedGenesis|undefined
  readSchemaDerivedDenialBasis?:MvuSchemaStoryCoreDeps['readDerivedDenialBasis']
  readPublishedDerivedProgram?:MvuSchemaStoryCoreDeps['readPublishedDerivedProgram']
  readInheritedOpeningVariantFact?(sessionId:string,key:string):unknown
  captureSchemaRevisionPrefix?:MvuSchemaStoryCoreDeps['captureRevisionPrefix']
  recoverSchemaRevisionPrefix?:MvuSchemaStoryCoreDeps['recoverRevisionPrefix']
  readSchemaEditInvalidation?:MvuSchemaStoryCoreDeps['readEditInvalidation']
  prepareMvuHook?:import('./roleplay-mvu-browser-hook.js').PrepareRoleplayMvuBrowserHook
  awaitBrowserSource?(sessionId:string,programSha256:string,signal:AbortSignal):Promise<void>
  readMvuHookInterests?(sessionId:string,nativeProgramSha256:string):
    readonly import('./tavern-mvu-update-protocol-v1.js').Mvu196HookStage[]
  /** Private actual product/Native owner. No persisted capability satisfies it. */
  promptTemplateRuntime?:PromptTemplateOnlyRuntimeOwnerV1
  /** Private frozen inheritance reader for the independent v2 domain. It
   * cannot make this module's own-root v1 producer accept a child. */
  readInheritedPromptTemplateSource?:PromptTemplateOnlyInheritedReadOwnerV2['read']
  readSourceInheritance?:TavernLoreSourceDepsV1['readSourceInheritance']
  schema?:Pick<MvuSchemaCoreDeps,'agent'|'resolveAgent'|'active'|'markers'|'flush'|'profileContext'>&{
    playerMarkers:typeof mvuPlayerMarkers
    observe(sid:string):Promise<MvuStateObservation>
    appendOpeningOnAgent(request:Parameters<OpeningSelectionDeps['appendOpening']>[0],
      agent:NonNullable<ReturnType<MvuSchemaCoreDeps['agent']>>):ReturnType<OpeningSelectionDeps['appendOpening']>
  }
}
const same = (a:unknown,b:unknown) => recordSha256(a) === recordSha256(b)

/** Binds actual source, numerical ownership and original native acknowledgement for opening selection. */
export function createRoleplayMvuOpening(deps:MvuOpeningDependencies) {
  const readIntent = (sessionId:string,importId:string) =>
    deps.tables.branch.get(openingIntentKey(sessionId,importId)) as OpeningIntent | undefined
  const native = createRoleplayMvuNative({getSession:deps.session,getInheritedNativeObservation:deps.inheritedNativeObservation,
    readIntent,messageEdits:deps.messageEdits,archivedMessage:deps.archivedMessage,
    deletedMessageIds:deps.deletedMessageIds,lookup:deps.nativeLookup})
  const basis = createRoleplayMvuBasis({branch:deps.tables.branch,numerical:deps.tables.status,
    session:deps.session,branchReady:deps.branchReady,openingVariantParent:deps.openingVariantParent,nativeCurrent:native.current})
  const sourceDeps:MvuSourceDeps={
    readAuthorCapture:deps.readAuthorCapture,
    readFrozenAuthorBook:deps.readFrozenAuthorBook,
    readActivePointer:id => deps.tables.branch.get(deps.importActiveKey(id)),
    readImportRecord:(id,importId) => deps.tables.branch.get(deps.importRecordKey(id,importId)),
    readRow:(table,key) => deps.tables[table].get(key),
    recordVersionsFor:deps.recordVersionsFor,readOpeningContext:deps.openingContext,readFreshNativeBasis:basis.fresh,
  }
  const source = createRoleplayMvuSource({...sourceDeps,captureOriginal:deps.inputState.captureOriginal})
  const scopeStore=deps.schema?createRoleplayMvuScopeStoreV2({table:deps.tables.status,inputState:deps.inputState}):undefined
  const promptDomainDeps:PromptTemplateOnlySourceDepsV1={...sourceDeps,
    session:deps.session,branchReady:deps.branchReady,
    entries:(table,prefix)=>deps.tables[table].entriesPrefix?.(prefix)??deps.tables[table].entries(),
    readInheritedPromptTemplateSource:deps.readInheritedPromptTemplateSource,readSourceInheritance:deps.readSourceInheritance}
  const promptTemplateSource=createRoleplayPromptTemplateOnlySourceV1(promptDomainDeps)
  const legacyPlainSource=createRoleplayTavernLoreSourceV1(promptDomainDeps)
  const inheritedPromptSource=createRoleplayPromptInheritedSourceV2(promptDomainDeps)
  const observedIntent=(id:string)=>deps.readOpeningIntentForObservation
    ?deps.readOpeningIntentForObservation(id):deps.readOpeningIntent?.(deps.catalog(id).source)
  const templateCaptures=new Map<string,{session:ReadBranchSession;intentKey:string;intentSha256:string;
    intent:OpeningIntentV6;proof:PromptTemplateOnlySourceProofV1;assertCurrent():void}>()
  function captureTemplateObservation(sessionId:string) {
    const pointer=deps.tables.branch.get(deps.importActiveKey(sessionId)) as {importId?:string}|undefined,
      key=pointer?.importId?openingIntentKey(sessionId,pointer.importId):undefined,
      raw=key?deps.tables.branch.get(key) as OpeningIntent|undefined:undefined
    if(!key||raw?.schemaVersion!==6)return
    const session=deps.session(sessionId)
    if(!session)throw Error('PROMPT_TEMPLATE_SOURCE_CHANGED')
    const intentSha256=recordSha256(raw),previous=templateCaptures.get(sessionId)
    if(previous?.session===session&&previous.intentKey===key&&previous.intentSha256===intentSha256) {
      try {previous.assertCurrent();return previous}
      catch { /* This operation expired; a new current capture owns the next request. */ }
    }
    const intent=freezePromptTemplateOnlyDataV1(validatePromptTemplateOnlyOpeningIntentV6(raw))
    if(intent.status!=='completed'||!intent.nativeReceipt)throw Error(intent.initializationCode??'OPENING_NOT_READY')
    const initialNative=callbacks.readNativeOpening!(intent)
    if(initialNative.kind!=='ready'||!same(initialNative.receipt,intent.nativeReceipt))throw Error('NATIVE_NOT_COMMITTED')
    const live=promptTemplateSource.captureCurrent(intent.promptTemplateSourceProof),proof=live.proof
    const {sourceRecordSessionId,importId}=proof.sourceSnapshot.source
    const activeRecordKey=deps.importRecordKey(sourceRecordSessionId,importId)
    const assertCurrent=()=>{
      if(deps.session(sessionId)!==session||recordSha256(deps.tables.branch.get(key))!==intentSha256
        ||deps.legacyImportPending?.(sessionId,activeRecordKey)
        ||hasSchemaOpening(sessionId)||deps.derivedBasisRequired?.(sessionId)) {
        throw Error('PROMPT_TEMPLATE_SOURCE_CHANGED')
      }
      live.assertCurrent()
      if(!promptTemplateRuntimeObserved(proof))throw Error('PROMPT_TEMPLATE_RUNTIME_REQUIRED')
      // The completed intent was fully checked once and its complete actual row
      // remains pinned. Re-read original Native bytes/projections independently;
      // data equality never restores an Agent or a current input permission.
      const matched=verifyProgrammaticCardCopySpanV1({identity:{sessionId,importId:intent.source.importId,
        operationId:intent.operationId,requestedMessageId:intent.messageId,renderedText:intent.renderedText,
        renderedSha256:intent.renderedSha256},acknowledgedTurn:intent.committedTurn!,
        observation:{id:session.id,header:session.header,inheritedEventCount:Number(session.inheritedEventCount),
          seq:session.seq,events:eventsOf(session),surfaceNodes:session.surface?.nodes,
          archivedMessage:seq=>deps.archivedMessage?.(session,seq),deletedMessageIds:()=>deps.deletedMessageIds(session),
          ...(session.deriveEventMessage?{deriveEventMessage:(event:import('./roleplay-worldline-types.js').StoryEvent)=>
            session.deriveEventMessage!(event)}:{})},messageEdits:deps.messageEdits})
      if(matched.kind!=='matched'||!same({...matched.facts,flushed:true},intent.nativeReceipt))throw Error('NATIVE_NOT_COMMITTED')
    }
    assertCurrent()
    const captured={session,intentKey:key,intentSha256,intent,proof,assertCurrent}
    templateCaptures.set(sessionId,captured)
    return captured
  }
  const runtimeRequest=(proof:PromptTemplateOnlySourceProofV1)=>({sessionId:proof.sourceSnapshot.source.sessionId,
    sourceProofSha256:proof.proofSha256,required:proof.requiredPromptRuntime})
  function promptTemplateRuntimeCurrent(proof:PromptTemplateOnlySourceProofV1):boolean {
    try {return deps.promptTemplateRuntime?.current(runtimeRequest(validatePromptTemplateOnlySourceProofV1(proof)))===true}
    catch{return false}
  }
  function promptTemplateRuntimeObserved(proof:PromptTemplateOnlySourceProofV1):boolean {
    try {
      const owner=deps.promptTemplateRuntime,request=runtimeRequest(validatePromptTemplateOnlySourceProofV1(proof))
      return (owner?.observe?owner.observe(request):owner?.current(request))===true
    }catch{return false}
  }
  async function preflightPromptTemplateRuntime(proof:PromptTemplateOnlySourceProofV1,signal?:AbortSignal):Promise<void> {
    const saved=validatePromptTemplateOnlySourceProofV1(proof),id=saved.sourceSnapshot.source.sessionId
    signal?.throwIfAborted()
    if(!deps.promptTemplateRuntime)throw Error('PROMPT_TEMPLATE_RUNTIME_REQUIRED')
    // Asset load/Agent material readiness must not hold the Source FIFO. The
    // callback is an actual owner method, not a serialized generation claim.
    // Pending selection owns Source equality around this await; a retained
    // completed receipt does not expire when current prompt rows change.
    await deps.promptTemplateRuntime.preflight(runtimeRequest(saved),signal)
    signal?.throwIfAborted()
    await deps.withSourceLock(id,async()=>{
      if(!promptTemplateRuntimeCurrent(saved))throw Error('PROMPT_TEMPLATE_PROTOCOL_UNAVAILABLE')
    })
  }
  const schemaCore=deps.schema?createRoleplayMvuSchemaCore({...deps.schema,branch:deps.tables.branch,
    includeCardStyle:deps.includeCardStyle,
    awaitBrowserSource:deps.awaitBrowserSource,
    prepareHook:deps.prepareMvuHook,readHookInterests:deps.readMvuHookInterests,
    status:deps.tables.status,recordOwner:deps.inputState.schemaJournal,nativeHistory:deps.inputState.nativeHistory,source,scopeStore,
    live:{session:id=>deps.session(id),observeDomainChanges:deps.inputState.observeDomainChanges,
      captureClosedData:deps.inputState.captureClosedData,readDataInventory:deps.inputState.readDataInventory},
    readProgramOpeningRoot:deps.readProgramOpeningRoot,
    session:id=>deps.session(id) as unknown as Session|undefined,
    withSourceLock:deps.withSourceLock,projectPrefix:events=>deps.messageEdits.projectPrefix(events),
    nativeRead:(identity,turn)=>native.read(identity,turn)}):undefined
  let schemaSelection:SchemaOpeningSelectionAdapter|undefined
  let schemaStory:ReturnType<typeof createRoleplayMvuSchemaStoryCore>|undefined
  let schemaPlayer:ReturnType<typeof createRoleplayMvuSchemaPlayerCore>|undefined
  let schemaVariants:ReturnType<typeof createRoleplayOpeningVariantCore>|undefined
  function createSchemaStory(completion:Pick<MvuSchemaStoryCoreDeps,'closingView'|'verifyNative'|'verifyConsumedScope'|'readCanonical'
    |'readConsumedCanonical'|'awaitOwnedCompletion'|'authorChat'|'captureOrdinaryChatNamespace'|'readOrdinaryScopeFork'
    |'maintenanceCompletion'|'recoverTaskEdit'>) {
    if(!schemaCore||!deps.schema)return undefined
    const schemaSource=createRoleplayMvuSchemaSource({...sourceDeps,observeOriginal:deps.observeOriginal,
      inputState:deps.inputState,scopeStore},
      deps.schema.markers,events=>deps.messageEdits.projectPrefix(events))
    const common={...deps.schema,branch:deps.tables.branch,status:deps.tables.status,inputState:deps.inputState,
      projections:deps.projections,
      source:schemaSource,scopeStore,session:(id:string)=>deps.session(id) as unknown as Session|undefined,
      readProgramOpeningRoot:deps.readProgramOpeningRoot,
      sourceSha256:(id:string)=>inputSource(id).sourceSha256,
      protectedRuntime:schemaCore.protectedRuntime,withSourceLock:deps.withSourceLock}
    schemaStory??=createRoleplayMvuSchemaStoryCore({...completion,...common,inputState:deps.inputState,
      openingVariantParent:deps.openingVariantParent,prepareHook:deps.prepareMvuHook,
      readHookInterests:deps.readMvuHookInterests,
      includeCardStyle:deps.includeCardStyle,
      manualPendingCode:(id:string)=>schemaVariants?.pendingCode(id)??schemaPlayer?.pendingCode(id),
      captureManualLedger:(id:string)=>{
        const ledger=schemaPlayer?.captureLedger(id),code=schemaVariants?.pendingCode(id)
        return code?{code,completedByEventKey:ledger?.completedByEventKey??new Map()}:ledger
      },
      manualEditBlockCode:(id:string)=>schemaVariants?.pendingCode(id)??schemaPlayer?.editBlockCode(id),
      readOpeningVariantPacks:(id,initial,variables)=>schemaVariants!.readPacks(id,initial,variables),
      readOpeningVariantAddresses:(source,message,selectedPosition,swipes)=>
        schemaVariants!.readAddresses(source,message,selectedPosition,swipes),
      derivedRequired:deps.schemaDerivedRequired,readDerivedGenesis:deps.readSchemaDerivedGenesis,
      readDerivedDenialBasis:deps.readSchemaDerivedDenialBasis,
      readPublishedDerivedProgram:deps.readPublishedDerivedProgram,
      readInheritedOpeningVariantFact:deps.readInheritedOpeningVariantFact,
      captureRevisionPrefix:deps.captureSchemaRevisionPrefix,
      recoverRevisionPrefix:deps.recoverSchemaRevisionPrefix,
      readEditInvalidation:deps.readSchemaEditInvalidation,
      projectPrefix:events=>deps.messageEdits.projectPrefix(events),editProtocol:deps.messageEdits,
      currentEdits:session=>deps.messageEdits.current(session as never,session.snapshotEvents() as never) as unknown as readonly SessionEvent[],
      activePointer:id=>deps.tables.branch.get(deps.importActiveKey(id)),sourceSha256:id=>inputSource(id).sourceSha256,
      protectedRuntime:schemaCore.protectedRuntime,withSourceLock:deps.withSourceLock})
    schemaPlayer??=createRoleplayMvuSchemaPlayerCore({...common,...schemaStory.playerTables,story:schemaStory,
      observe:deps.schema.observe,playerMarkers:deps.schema.playerMarkers,
      readInheritedOpeningVariantFact:deps.readInheritedOpeningVariantFact})
    schemaVariants??=createRoleplayOpeningVariantCore({...common,story:schemaStory,catalog:deps.catalog,
      activatePrepared:deps.activateOpeningVariant,modelSelection:deps.openingVariantModelSelection,
      readPreparedActivation:deps.readPreparedOpeningVariant,
      readInheritedOpeningVariantFact:deps.readInheritedOpeningVariantFact})
    return schemaStory
  }
  function createSchemaSelection(nativeDeps:Pick<OpeningSelectionDeps,'withLock'|'appendOpening'|'findOpeningByOperationId'>) {
    if(!schemaCore)return undefined
    const transaction=createRoleplayMvuSchemaOpening({...schemaCore,branch:deps.tables.branch,status:deps.tables.status,
      withLock:nativeDeps.withLock,
      appendOpening:request=>deps.schema!.appendOpeningOnAgent(request,schemaCore.openingAgent(request)),
      lookupNativeOpening:nativeDeps.findOpeningByOperationId,
      readNativeOpening:intent=>{
        const found=native.read({sessionId:intent.sessionId,source:intent.source,operationId:intent.operationId,
          messageId:intent.messageId,index:intent.index,sourcePointer:intent.sourcePointer,sourceSha256:intent.sourceSha256,
          renderedSha256:intent.renderedSha256},intent.committedTurn)
        return found.status==='committed'?{kind:'ready',receipt:found.receipt}:{kind:'blocked',code:'NATIVE_NOT_COMMITTED'}
      }})
    schemaSelection={...transaction,readVerified:async(source,purpose)=>{
      // A normal completed read shares the numerical owner's accepted seed.
      // Only the explicit recovery command requests independent historical
      // execution; neither path restores a fresh publication permission.
      if(purpose==='historical')return transaction.readVerified(source)
      return schemaStory?.readCompletedOpening(source)??{kind:'blocked',code:'SCHEMA_RUNTIME_UNAVAILABLE'}
    },handles:request=>{
      const author=source.readAuthorSource(request.identity.sessionId,request.identity.index)
      return author.kind==='author-source'
    }}
    return schemaSelection
  }
  function hasSchemaOpening(sessionId:string):boolean {
    return deps.tables.branch.get(openingVariantActivationSeedKey(sessionId))!==undefined
      ||deps.schemaDerivedRequired?.(sessionId)===true||browserOpeningSelection(sessionId)!==undefined
  }
  function browserOpeningSelection(sessionId:string) {
    // The intent can contain the entire initialization proof. Keep only the
    // selection, watching both the pointer and its exact intent (even if absent).
    const read=()=>{
      const pointer=deps.tables.branch.get(deps.importActiveKey(sessionId)) as {importId?:string}|undefined,
        intent=pointer?.importId?deps.tables.branch.get(openingIntentKey(sessionId,pointer.importId)) as
          OpeningIntent|OpeningIntentV7|undefined:undefined
      if(intent?.schemaVersion===5||intent?.schemaVersion===7&&intent.schemaOpening) {
        const preparation=intent.schemaVersion===5?intent.preparation:intent.schemaOpening!.preparation
        let displayProtocol:MvuStructuredProtocol|undefined
        // The selected compiler input precedes both streaming and publication.
        // An unreadable identity must not hide the selection or guess a scanner.
        try {displayProtocol=mvuStructuredProtocol(mvuSchemaGuest(preparation.compilation.original.libraries))}
        catch {displayProtocol=undefined}
        return {index:intent.index,pending:intent.status!=='completed',displayProtocol}
      }
      return undefined
    }
    return deps.session(sessionId)
      ?deps.inputState.captureClosedHistoricalFacts(sessionId,'schema-opening-selection',read).data:read()
  }
  function selectedDisplayProtocol(sid:string) {
    if(deps.tables.branch.get(openingVariantActivationSeedKey(sid))!==undefined||deps.schemaDerivedRequired?.(sid))
      return schemaStory?.branchDisplayProtocol(sid)
    return browserOpeningSelection(sid)?.displayProtocol
  }
  async function readSchemaInitialization(sessionId:string) {
    if(!schemaSelection)return {kind:'blocked' as const,code:'SCHEMA_RUNTIME_UNAVAILABLE'}
    try {return await schemaSelection.readVerified(deps.catalog(sessionId).source)}
    catch {return {kind:'blocked' as const,code:'SCHEMA_OPENING_RECORD_INVALID'}}
  }
  function sourceCurrent(identity:MvuOpeningIdentity,lifetime:'publication'|'completed'='publication'):boolean {
    try {
      const actual = deps.catalog(identity.sessionId)
      const selected = actual.candidates.find(candidate => candidate.index === identity.index)
      return same(actual.source,identity.source) && selected?.sourcePointer === identity.sourcePointer
        && selected.sourceSha256 === identity.sourceSha256
        && (lifetime==='completed'||sha256(selected.renderedText) === identity.renderedSha256)
    } catch {return false}
  }
  const initialization = createRoleplayMvuInitialization({table:deps.tables.status,
    withSourceLock:deps.withSourceLock,isCurrent:sourceCurrent,isSourceSnapshotCurrent:source.current,
    isOpeningCurrent:(plan,turn) => {
      const row = readIntent(plan.identity.sessionId,plan.identity.source.importId)
      return !!row && (row.schemaVersion === 3 && plan.schemaVersion === 1 || row.schemaVersion === 4 && plan.schemaVersion === 2)
        && (row.status === 'native-committed' || row.status === 'completed') && row.committedTurn === turn
        && row.operationId === plan.identity.operationId && row.messageId === plan.identity.messageId
        && row.index === plan.identity.index && row.sourcePointer === plan.identity.sourcePointer
        && row.sourceSha256 === plan.identity.sourceSha256 && row.renderedSha256 === plan.identity.renderedSha256
        && same(row.source,plan.identity.source) && 'initialization' in row && same(row.initialization,plan)
    },
    isBasisCurrent:basis.current,isNativeCurrent:native.current,verifyNative:native.verify,
  })
  const callbacks:Pick<OpeningSelectionDeps,'prepareInitialization' | 'finishInitialization' | 'readInitialization'
    | 'isSourceSnapshotCurrent' | 'readNativeOpening' | 'legacyPendingAllowed'
    | 'preflightPromptTemplateRuntime'
    | 'isPromptTemplateOnlySourceCurrent' | 'isPromptTemplateRuntimeCurrent'> = {
    prepareInitialization:({catalog,candidate,identity}) => {
      const decision = source.produce({catalog,candidate})
      if (decision.kind === 'legacy-v2') return {kind:'legacy-v2',absenceScopeProof:decision.absenceScopeProof}
      if (decision.kind === 'unsupported') {
        return {schemaVersion:2,kind:'unsupported',diagnostics:decision.diagnostics.map(({code,pointer})=>({code,pointer}))}
      }
      return prepareNativeMvuOpeningInitialization(identity,decision.candidate)
    },
    finishInitialization:async intent => intent.initialization && Number.isSafeInteger(intent.committedTurn)
      ? initialization.publish(intent.initialization,intent.committedTurn!) : {kind:'blocked',code:'RECORD_INVALID'},
    readInitialization:initialization.read,isSourceSnapshotCurrent:source.current,
    preflightPromptTemplateRuntime,
    isPromptTemplateOnlySourceCurrent:promptTemplateSource.current,
    isPromptTemplateRuntimeCurrent:promptTemplateRuntimeCurrent,
    readNativeOpening:intent => {
      const found = native.read({sessionId:intent.sessionId,source:intent.source,operationId:intent.operationId,
        messageId:intent.messageId,index:intent.index,sourcePointer:intent.sourcePointer,sourceSha256:intent.sourceSha256,
        renderedSha256:intent.renderedSha256},intent.committedTurn)
      return found.status === 'committed' ? {kind:'ready',receipt:found.receipt}
        : {kind:'blocked',code:'NATIVE_NOT_COMMITTED'}
    },
    legacyPendingAllowed:intent => {
      try {
        const catalog = deps.catalog(intent.sessionId)
        const candidate = catalog.candidates.find(item => item.index === intent.index)
        if (!candidate || !same(catalog.source,intent.source) || candidate.sourceSha256 !== intent.sourceSha256
          || sha256(candidate.renderedText) !== intent.renderedSha256) return false
        const decision = source.produce({catalog,candidate})
        return decision.kind === 'legacy-v2' && source.current(decision.absenceScopeProof.sourceSnapshot)
      } catch {return false}
    },
  }
  function inputSource(sessionId:string) {
    return deps.inputState.captureSource(sessionId,'input-source',()=>captureInputSource(sessionId)).data
  }
  function captureInputSource(sessionId:string) {
    const pointer = deps.tables.branch.get(deps.importActiveKey(sessionId)) as Record<string,unknown> | undefined
    const owner = typeof pointer?.['sourceRecordSessionId'] === 'string' ? pointer['sourceRecordSessionId'] : sessionId
    const key=typeof pointer?.['importId']==='string'?deps.importRecordKey(owner,pointer['importId']):undefined
    const imported=key?deps.tables.branch.get(key) as Record<string,unknown>|undefined:undefined
    // Source currency excludes input ledgers, native history, volatile jobs and
    // the numerical head. Publishing our own checkpoint/head cannot change it.
    const versions = deps.recordVersionsFor(sessionId)
    const captured={sessionId,pointer,imported,versions,
      statusSpecSha256:recordSha256(deps.tables.status.get(`${sessionId}__spec`)),
      openingSha256:recordSha256(deps.tables.opening.get(`${sessionId}__scene`)),
      openingContextBindingSha256:pointer?deps.openingContext(sessionId).bindingSha256:null}
    // Input needs the identity and routing decision, never the transport or
    // execution JSON. The actual pointer and row stay in the read footprint.
    const descriptor=describeRoleplayInputSourceV1(captured)
    return {descriptor,sourceSha256:recordSha256(descriptor),kind:pointer?importKind(imported):'missing' as const,
      activeRecordKey:imported?.['status']==='active'?key:undefined}
  }
  function importKind(imported:Record<string,unknown>|undefined):'invalid'|'text'|'card' {
    if(imported?.['status']!=='active')return 'invalid'
    const envelope=imported['sourceEnvelope'] as {extension?:unknown}|undefined
    if(!envelope) {
      // DOCX stores the original binary identity separately from extracted Markdown.
      const extraction=imported['extractedSource'] as {encoding?:unknown}|undefined
      const extractedText=imported['schemaVersion']===7&&imported['normalizer']===IMPORT_NORMALIZER
        &&extraction?.encoding==='docx-markdown-v1'
      return Number(imported['schemaVersion'])>=4&&!extractedText?'invalid':'text'
    }
    switch(String(envelope.extension).toLowerCase()) {
      case '.png':case '.json':return 'card'
      case '.md':case '.txt':case '.docx':return 'text'
      default:return 'invalid'
    }
  }
  function hasLegacyNumericalOpening(sessionId:string):boolean {
    const pointer=deps.tables.branch.get(deps.importActiveKey(sessionId)) as {importId?:unknown}|undefined
    const raw=typeof pointer?.importId==='string'?readIntent(sessionId,pointer.importId):undefined
    return raw?.schemaVersion===4&&raw.mode==='native-json'
  }
  function readGenesis(sessionId:string):VerifiedMvuGenesis|undefined {
    try {
      if(!hasLegacyNumericalOpening(sessionId))return
      const catalog=deps.catalog(sessionId),intent=deps.readOpeningIntent?.(catalog.source)
      if(intent?.schemaVersion!==4||intent.status!=='completed'||intent.mode!=='native-json'||!intent.initialization)return
      const ready=initialization.read(intent.initialization)
      if(ready.kind!=='ready')return
      return {sessionId,sourceSha256:inputSource(sessionId).sourceSha256,initEvent:ready.event,initHead:ready.head}
    } catch {return undefined}
  }
  function captureLegacyPlainOpening(sessionId:string,capturedSourceSha256?:string) {
    try {
      const session=deps.session(sessionId)
      if(!session||session.inheritedEventCount===0)return
      const pointer=deps.tables.branch.get(deps.importActiveKey(sessionId)) as {inheritedFrom?:unknown}|undefined
      if(typeof pointer?.inheritedFrom!=='string')return
      const captured=legacyPlainSource.capture(sessionId)
      if(captured.kind!=='captured-data')return
      const source=captured.source,copy=source.legacyInheritance
      if(!copy)return
      const original=source.original,intent=readRetainedPlainOpeningV4(deps.tables.branch,source.sourceRecordSessionId,
        original.activePointer.importId)
      if(!intent||!intent.nativeReceipt||!intent.absenceScopeProof)return
      const snapshot=intent.absenceScopeProof.sourceSnapshot,identity=intent.source
      if(identity.sourceRecordSessionId!==source.sourceRecordSessionId||identity.importId!==original.activePointer.importId
        ||identity.rawSha256!==original.rawSha256||identity.normalizedSha256!==original.normalizedSha256
        ||identity.transactionId!==original.transactionId||identity.coverageSha256!==original.coverageSha256
        ||snapshot.importRecordSha256!==original.importRecordRef.sha256
        ||!same(original.activePointer,{...identity.pointer,inheritedFrom:copy.parentSessionId,
          sourceRecordSessionId:source.sourceRecordSessionId}))return
      const actual=deps.inheritedNativeObservation?.(sessionId),events=actual?.events??eventsOf(session),
        receipt=intent.nativeReceipt,prefixSha256=recordSha256(events.slice(0,copy.seedLength)),
        intentRef={key:openingIntentKey(intent.sessionId,intent.source.importId),sha256:recordSha256(intent)},
        frozenOpening={ownerSessionId:intent.sessionId,intent,nativeReceipt:receipt},
        actualChildCut={sessionId,parentSessionId:copy.parentSessionId,inheritedEventCount:copy.seedLength,
          cut:{kind:'native-fork' as const,seedLength:copy.seedLength,prefixSha256},childPrefixSha256:prefixSha256,
          openingEventSeq:receipt.assistantSeq,openingEventSha256:recordSha256(events[receipt.assistantSeq]),
          originalMessageVersionSha256:receipt.messageVersion.eventSha256},
        input={childSessionId:sessionId,parentSessionId:copy.parentSessionId,frozenOpening,actualChildCut}
      if(native.readInheritedOpeningSpan(input).status!=='committed')return
      const sourceSha256=capturedSourceSha256??inputSource(sessionId).sourceSha256,
        absenceScopeRef={kind:'plain-absence' as const,
          sha256:recordSha256({absence:intent.absenceScopeProof.proofSha256,native:receipt})}
      const current=()=>{
        try {return deps.session(sessionId)===session&&legacyPlainSource.current(source)
          &&recordSha256(deps.tables.branch.get(intentRef.key))===intentRef.sha256
          &&native.readInheritedOpeningSpan(input).status==='committed'}catch{return false}
      }
      return {intent,intentRef,sourceSha256,absenceScopeRef,current}
    }catch{return undefined}
  }
  type InheritedRead={capture?:Extract<ReturnType<typeof inheritedPromptSource.produce>,{kind:'ready'}>}
  function readInputObservation(sessionId:string,inheritedRead?:InheritedRead):InputObservation {
    const {kind,sourceSha256,activeRecordKey}=inputSource(sessionId)
    const management = (reason:string):InputObservation => ({kind:'management',sourceSha256,reason})
    const program=deps.readProgramOpeningObservation?.(sessionId,sourceSha256)
    if(program)return program
    // A schema opening has its own readonly genesis. Its v5 intent cannot
    // fall through schemaVersion !== 4 into the old legacy story permission.
    if(hasSchemaOpening(sessionId))return schemaStory?.observation(sessionId)??management('SCHEMA_STORY_PREFLIGHT_REQUIRED')
    if(deps.legacyImportPending?.(sessionId,activeRecordKey))return {kind:'legacy',sourceSha256,reason:'LEGACY_SEMANTIC_IMPORT'}
    if (kind==='missing') {
      const prefix=`${sessionId}__`
      const hasLegacyMaterial=[deps.tables.cards,deps.tables.worldbook].some(table=>{
        for(const [key] of table.entriesPrefix?.(prefix)??table.entries()) {
          if(key.startsWith(prefix)&&key!==`${prefix}user`)return true
        }
        return false
      })
      return hasLegacyMaterial ? {kind:'legacy',sourceSha256,reason:'LEGACY_MANUAL_MATERIAL'} : management('NO_ACTIVE_SOURCE')
    }
    if(kind==='invalid')return management('ACTIVE_SOURCE_INVALID')
    if(kind==='text')return {kind:'legacy',sourceSha256,reason:'LEGACY_TEXT_IMPORT'}
    // Non-numerical inheritance has its own frozen opening domain. Its child
    // cannot request a fresh opening or borrow a numerical derived genesis.
    const held=inheritedRead?.capture
    const inherited=held??deps.readInheritedPromptTemplateSource?.(sessionId)
    if(inherited?.kind==='ready') {
      const found='proof' in inherited?inherited:inheritedPromptSource.produce(sessionId,inherited)
      if(found.kind!=='ready')return management(found.code)
      if(held&&!held.current())return management('PROMPT_TEMPLATE_SOURCE_CHANGED')
      if(inheritedRead)inheritedRead.capture=found
      const proof=found.proof
      if(proof.mode==='prompt-template-only'&&!inheritedPromptRuntimeObserved(proof)) {
        return management('PROMPT_TEMPLATE_RUNTIME_REQUIRED')
      }
      return {kind:'story',sourceSha256,absenceScopeRef:{kind:'inherited-prompt-domain',
        sha256:recordSha256({schemaVersion:2,encoding:'native-prompt-inherited-domain-ref-v2',
          sourceProofSha256:proof.proofSha256,native:proof.input.frozenOpening.nativeReceipt,
          scopeInventorySha256:proof.childInventory.inventorySha256})}}
    }
    const legacyPlain=captureLegacyPlainOpening(sessionId,sourceSha256)
    if(legacyPlain)return {kind:'story',sourceSha256,absenceScopeRef:legacyPlain.absenceScopeRef}
    // A Native child uses its own derived root. Missing/partial/corrupt basis
    // cannot fall back to selecting another author opening or empty values.
    if (deps.derivedBasisRequired?.(sessionId)) {
      const authority=deps.readNumericalAuthority?.(sessionId)
      return authority?.kind==='ready'?{kind:'story',sourceSha256,
        headRef:{kind:'numerical-head',sha256:authority.snapshot.headSha256}}
        :management(authority?.kind==='blocked'?authority.code:'DERIVED_BASIS_NOT_READY')
    }
    try {
      const captured=captureTemplateObservation(sessionId)
      if(captured) {
        const proof=captured.intent.promptTemplateSourceProof,inventory=captured.proof.sourceSnapshot.scopeInventory
        return {kind:'story',sourceSha256,absenceScopeRef:{kind:'prompt-template-only-domain',
          sha256:recordSha256({schemaVersion:1,encoding:'native-prompt-template-only-domain-ref-v1',
            sourceProofSha256:proof.proofSha256,native:captured.intent.nativeReceipt,
            scopeInventorySha256:inventory.inventorySha256})}}
      }
      const selectedIntent=observedIntent(sessionId)
      if (!selectedIntent) return management('OPENING_REQUIRED')
      if(selectedIntent.schemaVersion===6) {
        // Selection may return a readonly blocked view retaining its Native
        // receipt. Such a projection is not a replacement durable v6 record.
        if(selectedIntent.status!=='completed'||!selectedIntent.nativeReceipt)return management(
          selectedIntent.initializationCode??'OPENING_NOT_READY')
        validatePromptTemplateOnlyOpeningIntentV6(selectedIntent)
        const proof=selectedIntent.promptTemplateSourceProof
        if(!promptTemplateSource.current(proof))return management('PROMPT_TEMPLATE_SOURCE_CHANGED')
        if(!promptTemplateRuntimeObserved(proof))return management('PROMPT_TEMPLATE_RUNTIME_REQUIRED')
        const receipt=callbacks.readNativeOpening!(selectedIntent)
        if(receipt.kind!=='ready'||!same(receipt.receipt,selectedIntent.nativeReceipt))return management('NATIVE_NOT_COMMITTED')
        const inventory=promptTemplateSource.readScopeInventory(sessionId)
        if(!same(inventory,proof.sourceSnapshot.scopeInventory))return management('PROMPT_TEMPLATE_NUMERICAL_STATE_PRESENT')
        return {kind:'story',sourceSha256,absenceScopeRef:{kind:'prompt-template-only-domain',
          sha256:recordSha256({schemaVersion:1,encoding:'native-prompt-template-only-domain-ref-v1',
            sourceProofSha256:proof.proofSha256,native:receipt.receipt,scopeInventorySha256:inventory.inventorySha256})}}
      }
      if (selectedIntent.schemaVersion !== 4) return {kind:'legacy',sourceSha256,reason:'LEGACY_OPENING_SCHEMA'}
      if (selectedIntent.status !== 'completed' || !selectedIntent.nativeReceipt) return management('OPENING_NOT_READY')
      if (selectedIntent.mode === 'native-json' && selectedIntent.initialization) {
        if(deps.readNumericalAuthority) {
          const authority=deps.readNumericalAuthority(sessionId)
          return authority.kind==='ready'?{kind:'story',sourceSha256,
            headRef:{kind:'numerical-head',sha256:authority.snapshot.headSha256}}:management(authority.code)
        }
        const readiness = initialization.read(selectedIntent.initialization)
        return readiness.kind === 'ready' ? {kind:'story',sourceSha256,
          headRef:{kind:'numerical-head',sha256:recordSha256(readiness.head)}} : management(readiness.code)
      }
      if (selectedIntent.mode === 'plain' && selectedIntent.absenceScopeProof) {
        // Selection owns the completed receipt and active import identity. Author
        // edits supply current prose through history; they do not undo this
        // plain opening or initialize numerical state.
        return {kind:'story',sourceSha256,absenceScopeRef:{kind:'plain-absence',
          sha256:recordSha256({absence:selectedIntent.absenceScopeProof.proofSha256,native:selectedIntent.nativeReceipt})}}
      }
      return management('OPENING_AUTHORITY_UNPROVEN')
    } catch(error) {
      const code=error instanceof Error?error.message:''
      return management(PROMPT_TEMPLATE_ONLY_CODES_V1.includes(code as PromptTemplateOnlyCodeV1)?code:'SOURCE_OBSERVATION_UNKNOWN')
    }
  }
  function inheritedPromptRuntimeRequest(proof:PromptInheritedSourceProofV2) {
    if(proof.mode!=='prompt-template-only'||!proof.requiredPromptRuntime)throw Error('PROMPT_TEMPLATE_PROTOCOL_UNAVAILABLE')
    return {sessionId:proof.sessionId,sourceProofSha256:proof.proofSha256,required:proof.requiredPromptRuntime}
  }
  function inheritedPromptRuntimeCurrent(proof:PromptInheritedSourceProofV2):boolean {
    if(proof.mode==='plain')return true
    try{return deps.promptTemplateRuntime?.current(inheritedPromptRuntimeRequest(proof))===true}catch{return false}
  }
  function inheritedPromptRuntimeObserved(proof:PromptInheritedSourceProofV2):boolean {
    if(proof.mode==='plain')return true
    try {
      const owner=deps.promptTemplateRuntime,request=inheritedPromptRuntimeRequest(proof)
      return (owner?.observe?owner.observe(request):owner?.current(request))===true
    }catch{return false}
  }
  async function preflightInheritedPrompt(sessionId:string,signal?:AbortSignal):Promise<void> {
    const read=deps.readInheritedPromptTemplateSource
    if(!read||!deps.session(sessionId)?.inheritedEventCount)return
    // The prepared row only routes this preflight. Capture the actual owner
    // once, after any queued Source edit, and use it for the same proof.
    const prepared=deps.tables.branch.get(tavernSourcePreparedKeyV1(sessionId)) as TavernSourcePreparedV1|undefined
    const packet=prepared?.frozenNonNumericalOpeningV1
    if(!packet||packet.kind==='not-inherited')return
    const initial=await deps.withSourceLock(sessionId,async()=>{
      const owner=read(sessionId)
      if(owner.kind==='ready')return inheritedPromptSource.produce(sessionId,owner)
    })
    if(!initial)return
    if(initial.kind!=='ready')throw Error(initial.code)
    const saved=initial.proof
    if(saved.mode==='plain')return
    signal?.throwIfAborted()
    if(!deps.promptTemplateRuntime)throw Error('PROMPT_TEMPLATE_RUNTIME_REQUIRED')
    await deps.promptTemplateRuntime.preflight(inheritedPromptRuntimeRequest(saved),signal)
    signal?.throwIfAborted()
    await deps.withSourceLock(sessionId,async()=>{
      if(!initial.current())throw Error('PROMPT_TEMPLATE_SOURCE_CHANGED')
      if(!inheritedPromptRuntimeCurrent(saved))throw Error('PROMPT_TEMPLATE_PROTOCOL_UNAVAILABLE')
    })
  }
  function captureInheritedPromptScopeFacts(sessionId:string,read:InheritedRead={},known?:InputObservation) {
    try {
      const observation=known??readInputObservation(sessionId,read)
      if(observation.kind!=='story'||observation.absenceScopeRef?.kind!=='inherited-prompt-domain')return
      const found=read.capture
      if(!found)return
      const proof=found.proof,body={schemaVersion:2 as const,encoding:'native-prompt-inherited-scope-facts-v2' as const,
        authority:'consumer-data-only' as const,sessionId,sourceSha256:observation.sourceSha256,mode:proof.mode,
        domainRef:{kind:'inherited-prompt-domain' as const,sha256:observation.absenceScopeRef.sha256},
        sourceProof:proof,nativeOpening:proof.input.frozenOpening.nativeReceipt,inventory:proof.childInventory,
        variables:{global:'readonly-absent' as const,chat:'readonly-absent' as const,card:'readonly-absent' as const,
          script:'unavailable-no-executing-script' as const,messages:'readonly-uninitialized-selected-cut' as const}}
      const data:PromptInheritedScopeFactsV2=freezePromptTemplateOnlyDataV1({...body,factsSha256:recordSha256(body)})
      const current=()=>{
        // Keep this specific observation only for its lifetime. Source,
        // Native, routing and runtime remain live at every handoff.
        try {const now=readInputObservation(sessionId,read)
          return now.kind==='story'&&now.sourceSha256===data.sourceSha256
            &&same(now.absenceScopeRef,data.domainRef)}catch{return false}
      }
      return {data,current}
    }catch{return undefined}
  }
  function capturePromptTemplateOnlyScopeFacts(sessionId:string,known?:InputObservation) {
    try {
      const observation=known??readInputObservation(sessionId)
      if(observation.kind!=='story'||observation.absenceScopeRef?.kind!=='prompt-template-only-domain')return undefined
      const captured=captureTemplateObservation(sessionId)
      if(!captured)return undefined
      const {intent,proof}=captured,inventory=proof.sourceSnapshot.scopeInventory
      const body={schemaVersion:1 as const,encoding:'native-prompt-template-only-scope-facts-v1' as const,
        authority:'consumer-data-only' as const,sessionId,sourceSha256:observation.sourceSha256,sourceIdentity:intent.source,
        domainRef:{kind:'prompt-template-only-domain' as const,sha256:observation.absenceScopeRef.sha256},
        sourceProof:intent.promptTemplateSourceProof,nativeOpening:intent.nativeReceipt!,inventory,
        variables:{global:'readonly-absent' as const,chat:'readonly-absent' as const,card:'readonly-absent' as const,
          script:'unavailable-no-executing-script' as const,messages:'readonly-uninitialized-selected-cut' as const}}
      const data:PromptTemplateOnlyScopeFactsV1=freezePromptTemplateOnlyDataV1({...body,factsSha256:recordSha256(body)})
      const current=()=>{
        try {
          const now=readInputObservation(sessionId)
          captured.assertCurrent()
          return now.kind==='story'
            &&now.sourceSha256===data.sourceSha256&&same(now.absenceScopeRef,data.domainRef)
        }catch{return false}
      }
      return current()?{data,current}:undefined
    }catch{return undefined}
  }
  function capturePlainPromptScopeFacts(id:string,known?:InputObservation) {
    try {
      const legacy=captureLegacyPlainOpening(id)
      if(legacy) {
        const {intent,intentRef}=legacy
        const data={schemaVersion:1 as const,encoding:'native-plain-prompt-scope-facts-v1' as const,
          authority:'consumer-data-only' as const,sessionId:id,sourceSha256:legacy.sourceSha256,
          absenceScopeRef:legacy.absenceScopeRef,absenceScopeProof:intent.absenceScopeProof!,nativeOpening:intent.nativeReceipt!}
        return {data,current:legacy.current,opening:{intent,intentRef}}
      }
      const observation=known??readInputObservation(id)
      if(observation.kind!=='story'||observation.absenceScopeRef?.kind!=='plain-absence')return undefined
      const intent=observedIntent(id)
      if(intent?.schemaVersion!==4||intent.status!=='completed'||intent.mode!=='plain'||!intent.absenceScopeProof)return undefined
      const proof=structuredClone(intent.absenceScopeProof),opening=intent.nativeReceipt
      if(!opening)return undefined
      const data={schemaVersion:1 as const,encoding:'native-plain-prompt-scope-facts-v1' as const,
        authority:'consumer-data-only' as const,sessionId:id,sourceSha256:observation.sourceSha256,
        absenceScopeRef:observation.absenceScopeRef,absenceScopeProof:proof,nativeOpening:opening}
      // This is the existing completed opening's factual absence proof. The
      // prompt adapter must declare its own empty namespace policy; copying
      // this record never grants a schema guest or a Native execution cut.
      const current=()=>{const now=readInputObservation(id)
        return now.kind==='story'
          &&now.sourceSha256===observation.sourceSha256&&same(now.absenceScopeRef,observation.absenceScopeRef)}
      return current()?{data,current,opening:{intent,
        intentRef:{key:openingIntentKey(intent.sessionId,intent.source.importId),sha256:recordSha256(intent)}}}:undefined
    }catch{return undefined}
  }
  function captureNonnumericalPromptScopeFacts(id:string) {
    try {
      // All three domains share the same Source observation. Only the
      // selected domain builds a proof. Its current() reads fresh facts.
      const read:InheritedRead={},observation=readInputObservation(id,read)
      if(observation.kind==='story') {
        if(observation.absenceScopeRef?.kind==='inherited-prompt-domain')
          return captureInheritedPromptScopeFacts(id,read,observation)
        if(observation.absenceScopeRef?.kind==='prompt-template-only-domain')
          return capturePromptTemplateOnlyScopeFacts(id,observation)
      }
      return capturePlainPromptScopeFacts(id,observation)
    }catch{return undefined}
  }
  function captureSchemaPromptScopes(id:string):SchemaPromptScopeCaptureV1|undefined
  function captureSchemaPromptScopes(id:string,selection:SchemaPromptScopeSelection):SchemaPromptScopeCaptureV1|SchemaPromptScopeCaptureV2|SchemaPromptScopeCaptureV3|undefined
  function captureSchemaPromptScopes(id:string,selection?:SchemaPromptScopeSelection):SchemaPromptScopeCaptureV1|SchemaPromptScopeCaptureV2|SchemaPromptScopeCaptureV3|undefined
  function captureSchemaPromptScopes(id:string,selection?:SchemaPromptScopeSelection):SchemaPromptScopeCaptureV1|SchemaPromptScopeCaptureV2|SchemaPromptScopeCaptureV3|undefined {
    return schemaStory?.capturePromptScopes(id,selection)
  }
  return {callbacks,sourceCurrent,readInitialization:initialization.read,nativeCurrent:native.current,
    readNative:(identity:MvuOpeningIdentity,turn?:number) => native.read(identity,turn),
    readInputObservation:(id:string)=>readInputObservation(id),
    readGenesis,hasLegacyNumericalOpening,readSourceSha256:(sessionId:string)=>inputSource(sessionId).sourceSha256,
    readSourceDescriptor:(sessionId:string)=>inputSource(sessionId).descriptor,
    inheritedPromptSource,
    readInheritedOpeningSpan:(input:Parameters<typeof native.readInheritedOpeningSpan>[0])=>native.readInheritedOpeningSpan(input),
    preflightInheritedPrompt,captureNonnumericalPromptScopeFacts,
    captureInheritedPromptScopeFacts:(id:string)=>captureInheritedPromptScopeFacts(id),
    readNonNumericalInventory:(sid:string)=>readPromptNonNumericalInventoryV2(promptDomainDeps,sid),
    hasPromptTemplateOpening:(sessionId:string)=>{
      try {const catalog=deps.catalog(sessionId);return readIntent(sessionId,catalog.source.importId)?.schemaVersion===6}
      catch{return false}
    },
    preflightPromptTemplate:async(sessionId:string,signal?:AbortSignal)=>{
      // The v6 owner preflights only its own intent. Completed semantic MD
      // imports have no structured envelope and remain valid legacy inputs.
      const pointer=deps.tables.branch.get(deps.importActiveKey(sessionId)) as {importId?:string}|undefined,
        intent=pointer?.importId?readIntent(sessionId,pointer.importId):undefined
      if(intent?.schemaVersion!==6)return
      deps.catalog(sessionId)
      const checked=validatePromptTemplateOnlyOpeningIntentV6(intent)
      await preflightPromptTemplateRuntime(checked.promptTemplateSourceProof,signal)
    },
    capturePromptTemplateOnlyScopeFacts:(id:string)=>capturePromptTemplateOnlyScopeFacts(id),
    readAuthorSource:source.readAuthorSource,authorSourceCurrent:source.authorSourceCurrent,
    prepareBrowserSource:(id:string,index:number)=>schemaCore?.prepareBrowserSource(id,index)??Promise.resolve(undefined),
    prepareTrialSource:(...args:Parameters<ReturnType<typeof createRoleplayMvuSchemaCore>['prepareTrialSource']>)=>{
      if(!schemaCore)throw Error('SCHEMA_RUNTIME_UNAVAILABLE')
      return schemaCore.prepareTrialSource(...args)
    },
    createSchemaSelection,hasSchemaOpening,browserOpeningSelection,selectedDisplayProtocol,readSchemaInitialization,
    generatedOpening:schemaCore?{
      catalog:deps.catalog,
      prepareGeneratedSource:schemaCore.prepareGeneratedSource,beginGeneratedOpening:schemaCore.beginGeneratedOpening,
      finishGeneratedOpening:schemaCore.finishGeneratedOpening,releaseGeneratedOpening:schemaCore.releaseGeneratedOpening}:undefined,
    createSchemaStory,readSchemaSnapshot:(id:string)=>schemaStory?.readSnapshot(id),
    readSchemaObservation:(id:string)=>schemaStory?.readSchemaObservation(id),
    readSchemaDisplayUpdates:(id:string)=>schemaStory?.readSchemaDisplayUpdates(id),
    captureSettledStoryMessages:(id:string,selection?:{nativeCut:number;historical?:true})=>schemaStory?.captureSettledStoryMessages(id,selection),
    captureReaderStoryMessages:(id:string)=>schemaStory?.captureReaderStoryMessages(id),
    captureReaderDisplayScopes:(id:string)=>schemaStory?.captureReaderDisplayScopes(id),
    captureSchemaPromptScopes,
    captureSchemaBrowserFacts:(id:string,attachSignal?:AbortSignal)=>schemaStory?.captureBrowserFacts(id,attachSignal)??Promise.resolve(undefined),
    captureReaderDocumentFacts:(id:string,presentationSignal?:AbortSignal)=>schemaStory?.captureReaderDocumentFacts(id,presentationSignal)
      ??Promise.resolve(undefined),
    mutateOpeningVariants:(...args:Parameters<ReturnType<typeof createRoleplayOpeningVariantCore>['mutate']>)=>{
      if(!schemaVariants)throw Error('OPENING_VARIANT_RUNTIME_UNAVAILABLE')
      return schemaVariants.mutate(...args)
    },
    confirmOpeningVariants:(sid:string,operationId:string)=>schemaVariants?.confirm(sid,operationId)
      ??{kind:'unknown' as const,operationId,code:'OPENING_VARIANT_RUNTIME_UNAVAILABLE'},
    retryOpeningVariants:(sid:string,operationId:string,signal?:AbortSignal,resumeSource=false)=>{
      if(!schemaVariants)throw Error('OPENING_VARIANT_RUNTIME_UNAVAILABLE')
      return schemaVariants.retry(sid,operationId,signal,resumeSource)
    },
    publishOpeningVariantActivation:(...args:Parameters<ReturnType<typeof createRoleplayOpeningVariantCore>['publishActivation']>)=>{
      if(!schemaVariants)throw Error('OPENING_VARIANT_RUNTIME_UNAVAILABLE')
      return schemaVariants.publishActivation(...args)
    },
    templateEjsRuntime:(...args:Parameters<ReturnType<typeof createRoleplayMvuSchemaCore>['templateEjsRuntime']>)=>{
      if(!schemaCore)throw Error('TEMPLATE_EJS_RUNTIME_UNAVAILABLE')
      return schemaCore.templateEjsRuntime(...args)
    },
    templateEjsCurrent:()=>schemaCore?.templateEjsCurrent(),
    templateEjsCheckCurrentSync:(checks:()=>void)=>{
      if(!schemaCore)throw Error('TEMPLATE_EJS_RUNTIME_UNAVAILABLE')
      schemaCore.templateEjsCheckCurrentSync(checks)
    },
    capturePlainPromptScopeFacts:(id:string)=>capturePlainPromptScopeFacts(id),
    readSchemaEditBasis:(id:string)=>schemaStory?.readEditBasis(id),
    reconcileSchemaStoryEdit:(id:string,editSeq:number)=>hasSchemaOpening(id)
      ?schemaStory?.reconcileAcceptedEdit(id,editSeq)??Promise.resolve(false):Promise.resolve(true),
    submitSchemaPlayer:(input:unknown,current?:false|(()=>boolean))=>schemaPlayer?.submit(input,current)??Promise.resolve({ok:false,
      code:'SCHEMA_PLAYER_UNAVAILABLE',error:'SCHEMA_PLAYER_UNAVAILABLE'}),
    confirmSchemaPlayer:(input:unknown)=>schemaPlayer?.confirm(input)??Promise.resolve({ok:false,
      code:'SCHEMA_PLAYER_UNAVAILABLE',error:'SCHEMA_PLAYER_UNAVAILABLE'}),
    readSchemaPlayerRequest:(id:string,operationId:string)=>schemaPlayer?.readSavedRequest(id,operationId),
    schemaPlayerEditBlockCode:(id:string)=>schemaPlayer?schemaPlayer.editBlockCode(id):'SCHEMA_PLAYER_UNAVAILABLE',
    awaitSchemaPlayerBarrier:(session:{id:string},signal:AbortSignal)=>schemaPlayer?.awaitMutationBarrier(session,signal)??Promise.resolve(),
    schemaPlayerMutationBlockCode:(session:{id:string})=>schemaPlayer?.mutationBlockCode(session),
    preflightSchema:(id:string,signal?:AbortSignal)=>hasSchemaOpening(id)&&schemaStory
      ?schemaStory.preflight(id,signal):Promise.resolve(),
    preflightSchemaPresentation:(id:string,signal:AbortSignal)=>hasSchemaOpening(id)&&schemaStory
      ?schemaStory.preflightPresentation(id,signal):Promise.resolve(),
    requiresBrowserGeneration:(id:string)=>{
      if(!hasSchemaOpening(id))return false
      if(!schemaStory)throw Error('SCHEMA_RUNTIME_UNAVAILABLE')
      return schemaStory.requiresBrowserGeneration(id)
    },
    captureSchemaAuthorDataPublicationBasis:(id:string)=>schemaStory?.captureAuthorDataPublicationBasis(id),
    releaseSchemaClosing:(lease:object)=>schemaStory?.releaseClosing(lease),
    checkSchemaTextEdit:(id:string,targetSeq:number)=>hasSchemaOpening(id)&&schemaStory
      ?schemaStory.checkTextEdit(id,targetSeq):Promise.resolve(),
    invalidateSchemaAgent:(agent:object)=>{
      schemaCore?.invalidateAgent(agent)
      schemaStory?.invalidateAgent(agent)
      schemaPlayer?.invalidateAgent(agent)
    },
    invalidateSchemaSession:(id:string)=>{schemaCore?.invalidateSession(id);schemaStory?.invalidateSession(id);schemaPlayer?.invalidateSession(id)},
    disposeSchema:()=>{schemaVariants?.dispose();schemaPlayer?.dispose();schemaStory?.dispose();scopeStore?.dispose();return schemaCore?.dispose()}}
}
