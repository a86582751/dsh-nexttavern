import type {ForkPreparationOperation} from './roleplay-worldline-types.js'
import type {ForkReservation} from './roleplay-branch-routes-types.js'
import type {ImportPointer} from './roleplay-import-types.js'
import type {TavernOpeningContext} from './tavern-card.js'
import type {RoleplayInputSourceCaptureV1} from './roleplay-input-source-data.js'
import type {TavernLoreSourceCaptureV1,TavernLoreSourceDataV1,TavernLoreSourcePrimaryV1}
  from './roleplay-tavern-lore-source-types.js'
import type {TavernLoreBookAbsenceProofV1,TavernLoreCurrentNativeOverlayV1} from './tavern-lore-plan-types.mjs'
import type {TavernLoreEditIdentityV1,TavernLoreEditHeadV1,TavernLoreJournalEventV2,
  TavernLoreEditRefV1,TavernLoreEditHeadRefV1} from './roleplay-tavern-lore-edits-types.js'
import type {LoreEditJournalV1} from './roleplay-tavern-lore-edits-journal.js'
import type {PromptTemplateOnlyInheritedSourceInputV2} from './roleplay-prompt-template-only-types.js'
import type {ProgramAbsenceOpeningClosureV1} from './roleplay-program-absence-inheritance-data.js'
import type {ProgramAbsenceInventoryV1} from './roleplay-program-absence-inventory.js'
import type {AuthorChatForkBaseV3,AuthorChatRefV1,AuthorChatNamespaceV3,AuthorChatScopeBasesV1} from './roleplay-author-chat-state-types.js'
import type {NativeCardConversionForkSeedV1} from './native-card-advanced.js'

export type TavernSourceStaticTableV1='cards'|'worldbook'|'rules'|'opening'|'status'|'branch'
export interface TavernSourceInheritanceTableV1 {
  get(key:string):unknown
  versionOf?(key:string,value:unknown):object|undefined
  entries():Iterable<[string,unknown]>
  entriesPrefix?(prefix:string):Iterable<[string,unknown]>
  put(key:string,value:object):PromiseLike<unknown>
}
export interface TavernSourceInheritanceRefV1 {readonly key:string;readonly sha256:string}
export interface TavernSourceWorldbookBaseRefV1 {
  readonly schemaVersion:1
  readonly encoding:'native-tavern-worldbook-base-ref-v1'
  readonly ownerSessionId:string
  readonly membershipSha256:string
}
export interface TavernSourceStaticRowV1 {
  readonly table:TavernSourceStaticTableV1
  readonly key:string
  readonly exists:boolean
  readonly sha256:string|'missing'
  readonly value:Readonly<Record<string,unknown>>|null
  readonly reference?:'native-tavern-worldbook-base-member-v1'
}
type TavernSourcePrimaryIdentity<Primary extends TavernLoreSourcePrimaryV1=TavernLoreSourcePrimaryV1>=
  Primary extends TavernLoreSourcePrimaryV1?Omit<Primary,'value'|'entries'>:never
export interface TavernSourceParentProjectionV1 extends Omit<TavernLoreSourceDataV1,'encoding'|'original'|'current'> {
  readonly encoding:'native-tavern-source-parent-projection-v1'
  readonly original:Omit<TavernLoreSourceDataV1['original'],'primary'>&{readonly primary:TavernSourcePrimaryIdentity}
}
export type TavernSourcePreparedParent=TavernLoreSourceDataV1|TavernSourceParentProjectionV1
export interface TavernSourceStaticWriteV1 {
  readonly table:TavernSourceStaticTableV1
  readonly parentKey:string
  readonly childKey:string
  readonly prior:TavernSourceStaticRowV1
  readonly next:TavernSourceStaticRowV1
  readonly policy:'exact-static-copy'|'parent-settings-then-explicit-child-fields'
}
/** Actual inputs for Root's sole observation-v1 body constructor. No inferred
 * numeric SHA, stripped fieldProof, latest numerical head or lore journal. */
interface TavernSourceNumericalCaptureData {
  readonly inputSource:RoleplayInputSourceCaptureV1
  readonly sessionId:string
  readonly pointer:Readonly<ImportPointer>
  readonly importIdentity:{readonly importId:string;readonly rawSha256:string;readonly normalizedSha256:string;
    readonly fieldProof?:unknown;readonly activation:unknown}
  readonly recordVersions:{readonly cards:Readonly<Record<string,string>>;readonly worldbook:Readonly<Record<string,string>>;
    readonly rules:string;readonly settings:string}
  readonly statusSpec:TavernSourceStaticRowV1
  readonly openingScene:TavernSourceStaticRowV1
  readonly openingContext:{readonly context:TavernOpeningContext;readonly bindingSha256:string}
  readonly staticRows:readonly TavernSourceStaticRowV1[]
}
interface TavernSourceNumericalCaptureV1 extends TavernSourceNumericalCaptureData {
  readonly schemaVersion:1
  readonly encoding:'native-tavern-numerical-source-capture-v1'
  readonly captureSha256:string
}
interface TavernSourceNumericalCaptureV2 extends TavernSourceNumericalCaptureData {
  readonly schemaVersion:2
  readonly encoding:'native-tavern-numerical-source-capture-v2'
}
interface TavernSourceNumericalCaptureV3 extends TavernSourceNumericalCaptureData {
  readonly schemaVersion:3
  readonly encoding:'native-tavern-numerical-source-capture-v3'
}
export type TavernSourceNumericalCapture=TavernSourceNumericalCaptureV1|TavernSourceNumericalCaptureV2|TavernSourceNumericalCaptureV3
/** Supplied only by Core's actual live/retained Native Session lookup. This
 * reference is never accepted in an operation body or deserialized from a row. */
export interface TavernSourceNativeSessionV1 {
  readonly id:string
  readonly header:{readonly id?:unknown;readonly parentSession?:unknown;readonly isSeeded?:unknown}
  readonly inheritedEventCount:unknown
  snapshotEvents():readonly {readonly seq:number;readonly type:string;readonly data?:unknown}[]
}
export type TavernSourceNativeCutV1={
  readonly kind:'native-fork'
  readonly seedLength:number
  readonly parentInheritedEventCount:number
  readonly prefixEncoding:'record-sha256-native-events-prefix-v1'
  readonly prefixSha256:string
} | {
  readonly kind:'reserved-fresh-branch'
  readonly seedLength:0
  readonly parentInheritedEventCount:number
  readonly prefixEncoding:'record-sha256-native-events-prefix-v1'
  readonly prefixSha256:string
}
export interface TavernSourceOriginalBindingV1 {
  readonly sourceRecordSessionId:string
  readonly importId:string
  readonly rawSha256:string
  readonly normalizedSha256:string
  readonly coverageSha256:string
  readonly transactionId:string
  readonly normalizer:'tavern-fields-v1'|'tavern-fields-v2'|'nexttavern-fields-v1'
  readonly documentSha256:string
  readonly dataSha256:string
  readonly importRecordRef:TavernSourceInheritanceRefV1
  readonly activationSha256:string
  /** Historical original pointer; never reread the ancestor's current head. */
  readonly originalPointer:Readonly<ImportPointer>
  readonly originalPointerRef:{readonly table:'branch';readonly key:string;readonly exists:true;readonly sha256:string}
  /** A pre-transaction writer retained the actual child's pointer, not the
   * original import owner's former active head. Keep that observed address. */
  readonly legacyCopy?:TavernSourceLegacyCopyV1
}
/** Completed copies made before reservation-time Source transactions existed.
 * Current child rows remain Source-owned; this DATA grants no MVU authority. */
export interface TavernSourceLegacyCopyV1 {
  readonly schemaVersion:1
  readonly encoding:'native-tavern-source-legacy-copy-v1'
  readonly childSessionId:string
  readonly parentSessionId:string
  readonly seedLength:number
  /** The old writer copied static config into a fresh Native Session, whose
   * header has no Native parent; parentSessionId names the static Source. */
  readonly freshFirstTurn?:true
}
interface TavernSourceMaterialPublicationBaseV1 {
  readonly ownerSessionId:string
  readonly nativeSeq:number
  readonly nativeEventSha256:string
  readonly snapshotRef:TavernSourceInheritanceRefV1
  readonly planRef:TavernSourceInheritanceRefV1
  readonly nativeRecordSha256:string
}
export type TavernSourceMaterialPublicationV1=TavernSourceMaterialPublicationBaseV1&(
  {readonly kind?:never}|{readonly kind:'author-generation-effects';
    readonly acceptedRef:import('dsh-nexttavern-session-format').AuthorGenerationEffectsRefV1})
export interface TavernSourceFrozenPromptScopeRecordV1 {
  readonly schemaVersion:1
  readonly encoding:'native-tavern-frozen-prompt-scope-record-v1'
  readonly authority:'consumer-data-only'
  readonly childSessionId:string
  readonly parentSessionId:string
  readonly scopeFacts:unknown
  readonly scopeFactsSha256:string
  readonly recordSha256:string
}
export interface TavernSourceFrozenOpeningEventSpanV1 {
  readonly turnStartSeq:number
  readonly assistantSeq:number
  readonly turnEndSeq:number
  readonly turnStartSha256:string
  readonly assistantSha256:string
  readonly turnEndSha256:string
}
export type TavernSourceFrozenNonNumericalOpeningV1 = {
  readonly schemaVersion:1
  readonly encoding:'native-tavern-source-nonnumerical-opening-v1'
  readonly kind:'plain'|'prompt-template-only'
  readonly frozenOpening:PromptTemplateOnlyInheritedSourceInputV2['frozenOpening'] & {
    readonly scopeFactsRecord:TavernSourceFrozenPromptScopeRecordV1
  }
  readonly openingEventSpan:TavernSourceFrozenOpeningEventSpanV1
  readonly frozenSha256:string
} | {
  readonly schemaVersion:1
  readonly encoding:'native-tavern-source-nonnumerical-opening-v1'
  readonly kind:'not-inherited'
  readonly reason:'fresh-cut-zero'
  readonly frozenSha256:string
}
/** Core captures actual facts. Source adds a genuinely persisted envelope ref;
 * a naked facts checksum cannot stand in for that persisted row. */
type TavernSourceFrozenInheritedOpeningV1=Exclude<TavernSourceFrozenNonNumericalOpeningV1,{kind:'not-inherited'}>
export type TavernSourceFrozenNonNumericalOpeningCaptureV1 =
  Omit<TavernSourceFrozenInheritedOpeningV1,'frozenSha256'|'frozenOpening'> & {
    readonly frozenOpening:Omit<TavernSourceFrozenInheritedOpeningV1['frozenOpening'],'scopeFactsRef'|'scopeFactsRecord'>
  } | Omit<Extract<TavernSourceFrozenNonNumericalOpeningV1,{kind:'not-inherited'}>,'frozenSha256'>
/** This child-addressed archive owns storage provenance only. Original closure
 * records keep their original owner and never refer back to prepared. */
export interface TavernSourceProgramAbsenceOpeningRecordV1 {
  readonly schemaVersion:1
  readonly encoding:'native-tavern-source-program-absence-opening-record-v1'
  readonly authority:'consumer-data-only'
  readonly childSessionId:string
  readonly parentSessionId:string
  readonly closure:ProgramAbsenceOpeningClosureV1
  readonly closureSha256:string
  readonly recordSha256:string
}
export type TavernSourceFrozenProgramAbsenceOpeningV1 = {
  readonly schemaVersion:1
  readonly encoding:'native-tavern-source-program-absence-opening-v1'
  readonly kind:'not-inherited'
  readonly reason:'fresh-cut-zero'
  readonly frozenSha256:string
} | {
  readonly schemaVersion:1
  readonly encoding:'native-tavern-source-program-absence-opening-v1'
  readonly kind:'program-absence'
  readonly record:TavernSourceProgramAbsenceOpeningRecordV1
  readonly recordRef:TavernSourceInheritanceRefV1
  readonly frozenSha256:string
}
export interface TavernSourcePublishedEditLayerV1 {
  readonly ownerSessionId:string
  readonly sourceSha256:string
  readonly identity:TavernLoreEditIdentityV1
  readonly identitySha256:string
  readonly head:TavernLoreEditHeadV1
  readonly headRef:TavernLoreEditHeadRefV1
  readonly journalRefs:readonly TavernLoreEditRefV1[]
  readonly journalSha256:string
  readonly events:readonly {readonly ref:TavernLoreEditRefV1;readonly value:TavernLoreJournalEventV2}[]
  readonly overlay:TavernLoreCurrentNativeOverlayV1
  readonly layerSha256:string
}
export interface TavernSourceInheritanceLayerRefV1 {
  readonly childSessionId:string
  readonly parentSessionId:string
  readonly operationId:string
  readonly nativeCut:TavernSourceNativeCutV1
  readonly preparedRef:TavernSourceInheritanceRefV1
  readonly applyIntentRef:TavernSourceInheritanceRefV1
  readonly commitRef:TavernSourceInheritanceRefV1
  readonly readyRef:TavernSourceInheritanceRefV1
}
/** Source consumer data only. Own-source packets omit this field entirely. */
export interface TavernSourceInheritanceDescriptorV1 extends TavernSourceInheritanceLayerRefV1 {
  readonly schemaVersion:1
  readonly encoding:'native-tavern-source-inheritance-data-v1'
  readonly authority:'consumer-data-only'
  readonly anchorSha256:string
  readonly parentSourceSha256:string
  readonly parentInventorySha256:string
  readonly originalBinding:TavernSourceOriginalBindingV1
  readonly childPointerAtCommitSha256:string
  readonly editBaselineRef:TavernSourceInheritanceRefV1
  readonly editBaselineSlotRef:TavernSourceInheritanceRefV1
  readonly materialBaselineRef:TavernSourceInheritanceRefV1
  readonly ancestors:readonly TavernSourceInheritanceLayerRefV1[]
  readonly inheritanceSha256:string
}
export interface TavernSourceEditBaselineV1 {
  readonly schemaVersion:1
  readonly encoding:'native-tavern-source-edit-baseline-v1'
  readonly childSessionId:string
  readonly preparedRef:TavernSourceInheritanceRefV1
  readonly layers:readonly TavernSourcePublishedEditLayerV1[]
  readonly effectiveOverlay:TavernLoreCurrentNativeOverlayV1
  readonly baselineSha256:string
}
export interface TavernSourceEditBaselineSlotV1 {
  readonly schemaVersion:1
  readonly encoding:'native-tavern-source-edit-baseline-slot-v1'
  readonly identity:TavernLoreEditIdentityV1
  readonly identitySha256:string
  readonly preparedRef:TavernSourceInheritanceRefV1
  readonly baselineRef:TavernSourceInheritanceRefV1
  readonly slotSha256:string
}
export interface TavernSourceMaterialBaselineV1 {
  readonly schemaVersion:1
  readonly encoding:'native-tavern-source-material-baseline-v1'
  readonly childSessionId:string
  readonly preparedRef:TavernSourceInheritanceRefV1
  readonly nativeCut:TavernSourceNativeCutV1
  readonly publications:readonly TavernSourceMaterialPublicationV1[]
  readonly baselineSha256:string
}
/** Selected numerical scope provenance frozen alongside ordinary fork roots.
 * Source's prepared cut binds this DATA; the numerical owner resolves refs. */
export interface AuthorChatScopeForkBaseV1 {
  readonly schemaVersion:1
  readonly namespace:AuthorChatNamespaceV3
  readonly originNamespace:AuthorChatNamespaceV3
  readonly scopeRef:AuthorChatRefV1|null
}
/** Finite facts supplied by the numerical owner's accepted ordinary fold. */
type AuthorChatScopeBirthKeyV1=AuthorChatScopeBasesV1['keys'] extends ReadonlyMap<string,infer V>?V:never
export interface AuthorChatScopeBirthEntryV1 extends AuthorChatScopeForkBaseV1 {
  readonly reset:AuthorChatScopeBasesV1['reset']
  readonly keys:readonly ({readonly key:string}&AuthorChatScopeBirthKeyV1)[]
}
export interface AuthorChatScopeBirthRecordV1 {
  readonly schemaVersion:1
  readonly encoding:'native-mvu-ordinary-scope-birth-v1'
  readonly authority:'consumer-data-only'
  readonly childSessionId:string
  readonly parentSessionId:string
  readonly operationId:string
  readonly nativeCut:TavernSourceNativeCutV1
  readonly entries:readonly AuthorChatScopeBirthEntryV1[]
  readonly recordSha256:string
}
export interface TavernSourcePreparedV1 {
  readonly authorContextForkV1?:import('./roleplay-author-source-context.js').AuthorContextForkV1
  readonly frozenCharacterPrivateV1?:import('./roleplay-character-private.js').CharacterPrivateForkV1
  readonly schemaVersion:1
  readonly encoding:'native-tavern-source-inheritance-prepared-v1'
  readonly origin:'core-reservation'
  readonly operationId:string
  readonly operationKey:string
  readonly anchorSha256:string
  readonly parentSessionId:string
  readonly childSessionId:string
  readonly nativeCut:TavernSourceNativeCutV1
  readonly parentSource:TavernSourcePreparedParent
  readonly parentNumericalSource:TavernSourceNumericalCapture
  readonly originalBinding:TavernSourceOriginalBindingV1
  readonly originalAbsenceProof:TavernLoreBookAbsenceProofV1|null
  readonly parentInventory:readonly TavernSourceStaticRowV1[]
  readonly parentInventorySha256:string
  readonly worldbookBaseV1?:TavernSourceWorldbookBaseRefV1
  readonly childPointer:Readonly<ImportPointer>&{readonly inheritedFrom:string;readonly sourceRecordSessionId:string}
  readonly editLayers:readonly TavernSourcePublishedEditLayerV1[]
  readonly materialPublications:readonly TavernSourceMaterialPublicationV1[]
  readonly frozenNonNumericalOpeningV1?:TavernSourceFrozenNonNumericalOpeningV1
  readonly frozenProgramAbsenceOpeningV1?:TavernSourceFrozenProgramAbsenceOpeningV1
  readonly authorChatForkBasesV3?:readonly AuthorChatForkBaseV3[]
  readonly authorScriptButtonsV1?:import('./roleplay-author-script-buttons-core.js').AuthorScriptButtonPinV1
  readonly authorChatScopeForkBasesV1?:readonly AuthorChatScopeForkBaseV1[]
  readonly authorChatScopeBirthV1?:{readonly record:AuthorChatScopeBirthRecordV1;readonly recordRef:TavernSourceInheritanceRefV1}
  readonly frozenNativeCardConversionSeedV1?:NativeCardConversionForkSeedV1
  readonly ancestors:readonly TavernSourceInheritanceLayerRefV1[]
  readonly preparedSha256:string
}
export interface TavernSourceApplyIntentV1 {
  readonly schemaVersion:1
  readonly encoding:'native-tavern-source-inheritance-apply-intent-v1'
  readonly childSessionId:string
  readonly preparedRef:TavernSourceInheritanceRefV1
  readonly createdAt:number
  readonly worldbookStorage?:'native-tavern-source-worldbook-member-refs-v1'
  readonly nativeSetup:{readonly eventCount:number;readonly prefixSha256:string}|null
  readonly priorMeta:TavernSourceStaticRowV1
  readonly priorPointer:TavernSourceStaticRowV1
  readonly writes:readonly TavernSourceStaticWriteV1[]
  readonly childInventorySha256:string
  readonly applyIntentSha256:string
}
export interface TavernSourceCommitV1 {
  readonly schemaVersion:1
  readonly encoding:'native-tavern-source-inheritance-commit-v1'
  readonly childSessionId:string
  readonly preparedRef:TavernSourceInheritanceRefV1
  readonly applyIntentRef:TavernSourceInheritanceRefV1
  readonly editBaselineRef:TavernSourceInheritanceRefV1
  readonly editBaselineSlotRef:TavernSourceInheritanceRefV1
  readonly materialBaselineRef:TavernSourceInheritanceRefV1
  readonly childInventorySha256:string
  readonly childPointerSha256:string
  readonly childNumericalSource:TavernSourceNumericalCapture
  readonly commitSha256:string
}
export interface TavernSourceReadyV1 {
  readonly schemaVersion:1
  readonly encoding:'native-tavern-source-inheritance-ready-v1'
  readonly childSessionId:string
  readonly binding:{readonly schemaVersion:1;readonly preparedRef:TavernSourceInheritanceRefV1;
    readonly applyIntentRef:TavernSourceInheritanceRefV1;readonly commitRef:TavernSourceInheritanceRefV1}
  readonly priorMeta:TavernSourceStaticRowV1
  readonly metadata:Readonly<Record<string,unknown>>
  readonly readySha256:string
}
export type TavernSourceInheritanceReadyBindingV1 = TavernSourceReadyV1['binding'] & {
  readonly readyRef:TavernSourceInheritanceRefV1
}
/** Minimal numerical-prepare reference. This never grants a Native capability. */
export interface TavernSourceFrozenRefV1 {
  readonly schemaVersion:1
  readonly encoding:'native-tavern-source-inheritance-frozen-ref-v1'
  readonly childSessionId:string
  readonly parentSessionId:string
  readonly operationId:string
  readonly anchorSha256:string
  readonly seedLength:number
  readonly prefixSha256:string
  readonly parentSourceSha256:string
  readonly parentInventorySha256:string
  readonly originalIdentitySha256:string
  readonly preparedRef:TavernSourceInheritanceRefV1
  readonly frozenRefSha256:string
}
export type TavernSourceInheritancePreparationV1={readonly kind:'legacy-unchanged'}
  |{readonly kind:'prepared-data';readonly disposition:'created'|'replayed';
    assertCanPublish():void}
export type TavernSourceInheritanceReadV1={readonly kind:'committed-data';readonly data:TavernSourceInheritanceDescriptorV1;
  readonly originalAbsenceProof:TavernLoreBookAbsenceProofV1|null;
  readonly sourceLineage?:TavernSourceCommittedLineageV1;
  readonly editBaseline:TavernSourceEditBaselineV1;readonly materialBaseline:TavernSourceMaterialBaselineV1}
  |{readonly kind:'legacy-copy-data';readonly data:TavernSourceLegacyCopyV1}
  |{readonly kind:'refused';readonly code:TavernSourceInheritanceCodeV1;readonly missingEvidence:readonly string[]}
export type TavernSourceInheritanceCodeV1='SOURCE_INHERITANCE_INVALID'|'SOURCE_INHERITANCE_MISSING'
  |'SOURCE_INHERITANCE_BUDGET'|'SOURCE_INHERITANCE_NATIVE_UNAVAILABLE'|'SOURCE_INHERITANCE_NATIVE_CHANGED'
  |'SOURCE_INHERITANCE_OPERATION_CHANGED'|'SOURCE_INHERITANCE_SOURCE_CHANGED'|'SOURCE_INHERITANCE_ORIGINAL_CHANGED'
  |'SOURCE_INHERITANCE_NUMERICAL_CAPTURE_UNAVAILABLE'
  |'SOURCE_INHERITANCE_OPENING_UNAVAILABLE'|'SOURCE_INHERITANCE_OPENING_INVALID'
  |'SOURCE_INHERITANCE_JOURNAL_PENDING'|'SOURCE_INHERITANCE_JOURNAL_INVALID'|'SOURCE_INHERITANCE_MATERIAL_INVALID'
  |'SOURCE_INHERITANCE_CHILD_CONFLICT'|'SOURCE_INHERITANCE_WRITE_UNCONFIRMED'|'SOURCE_INHERITANCE_NOT_READY'
  |'SOURCE_INHERITANCE_STATIC_OWNER_UNSUPPORTED'|'SOURCE_INHERITANCE_REQUIRES_NEW_SOURCE_ACTIVATION'
export interface TavernSourceInheritanceDepsV1 {
  readonly captureAuthorScriptButtons?:import('./roleplay-author-script-buttons-core.js').AuthorScriptButtonProjection
  readonly tables:Readonly<Record<TavernSourceStaticTableV1,TavernSourceInheritanceTableV1>>
  readonly worldbookBases?:{
    freeze(parent:string,rows:readonly TavernSourceStaticRowV1[],retainedOwners?:ReadonlySet<string>):
      Promise<TavernSourceWorldbookBaseRefV1|undefined>
    install(child:string,ref:TavernSourceWorldbookBaseRefV1):Promise<void>
    assertChild(child:string,ref:TavernSourceWorldbookBaseRefV1|undefined,installed:boolean):void
  }
  /** InputState tracks prepared inputs separately from the closed transaction.
   * The consumer still checks the current Native carrier and namespace. */
  readonly captureClosedRead?:<T>(sessionId:string,compute:()=>T,phase?:'prepared')=>{
    readonly data:T;current():boolean;assertCurrent():void
  }
  /** Same actual Source FIFO as import/editor. No lock spans parent and child. */
  readonly withSourceLock:<T>(sessionId:string,work:()=>Promise<T>)=>Promise<T>
  readonly readNativeSession:(sessionId:string)=>TavernSourceNativeSessionV1|undefined
  readonly source:{capture(sessionId:string):TavernLoreSourceCaptureV1}
  readonly readOpeningContext:(sessionId:string)=>{readonly context:TavernOpeningContext;readonly bindingSha256:string}
  readonly readForkUserValues:(userCard:Readonly<Record<string,unknown>> | null | undefined)=>{name:string;gender:string}
  /** Root's actual observation-v1 supplier. Missing data is refusal, never a
   * guessed numeric descriptor assembled from the unrelated lore Source SHA. */
  readonly readNumericalSourceCapture?:(sessionId:string)=>RoleplayInputSourceCaptureV1
  readonly readPublishedLocalEditJournal:(source:TavernLoreSourceDataV1)=>LoreEditJournalV1
  /** Actual Native reconstruction and Core material ownership remain in Core. */
  readonly captureMaterialPublications:(sessionId:string,seedLength:number)=>readonly TavernSourceMaterialPublicationV1[]
  readonly assertMaterialPublications:(childSessionId:string,publications:readonly TavernSourceMaterialPublicationV1[])=>void
  readonly captureNonNumericalOpening?:(parentSessionId:string,cut:TavernSourceNativeCutV1)=>
    TavernSourceFrozenNonNumericalOpeningCaptureV1|undefined
  readonly assertNonNumericalOpening?:(childSessionId:string,packet:TavernSourceFrozenNonNumericalOpeningV1,
    cut:TavernSourceNativeCutV1)=>void
  /** Root proves current complete parent namespace, actual Source and complete
   * retained Native prefix. Source only freezes the returned inert closure. */
  readonly captureProgramAbsenceOpening?:(parentSessionId:string,cut:TavernSourceNativeCutV1)=>
    ProgramAbsenceOpeningClosureV1|undefined
  /** Actual child's complete namespace/Native cut and original Source joins.
   * Called within Source's closed read; must not recursively re-enter it. */
  readonly assertProgramAbsenceOpening?:(childSessionId:string,packet:TavernSourceFrozenProgramAbsenceOpeningV1,
    cut:TavernSourceNativeCutV1,sourceRows:TavernSourceOwnedRowFactsV1,
    closedOpening?:TavernSourceProgramAbsenceObservationV1)=>TavernSourceProgramAbsenceObservationV1|void
  /** Ordinary namespaces are captured at the same locked Source reservation. */
  readonly captureAuthorChatScopeForkV1?:(parentSessionId:string,childSessionId:string,
    operationId:string,cut:TavernSourceNativeCutV1,source:TavernLoreSourceDataV1)=>{
      readonly bases:readonly AuthorChatScopeForkBaseV1[];readonly entries:readonly AuthorChatScopeBirthEntryV1[]}|undefined
  readonly captureAuthorChatForkBasesV3?:(parentSessionId:string,childSessionId:string,
    operationId:string,cut:TavernSourceNativeCutV1,source:TavernLoreSourceDataV1,
    scopeForkBases?:readonly AuthorChatScopeForkBaseV1[],carryOpeningChat?:true)=>readonly AuthorChatForkBaseV3[]|undefined
  readonly applyAuthorChatForkBasesV3?:(bases:readonly AuthorChatForkBaseV3[],preparedRef:AuthorChatRefV1,
    prepared:TavernSourcePreparedV1,sourceCurrent:()=>boolean)=>PromiseLike<unknown>
  readonly captureAuthorContextFork?:(source:TavernLoreSourceDataV1)=>import('./roleplay-author-source-context.js').AuthorContextForkV1
  readonly applyAuthorContextFork?:(frozen:import('./roleplay-author-source-context.js').AuthorContextForkV1,
    prepared:TavernSourcePreparedV1,sourceCurrent:()=>boolean)=>PromiseLike<unknown>
  /** Sidecar classification is frozen at the same author cut, but remains
   * outside Source's static inventory and never replaces execution rows. */
  readonly captureNativeCardConversionForkSeed?:(parentSessionId:string)=>NativeCardConversionForkSeedV1|undefined
  readonly applyNativeCardConversionForkSeed?:(childSessionId:string,seed:NativeCardConversionForkSeedV1)=>PromiseLike<unknown>
  readonly captureCharacterPrivateFork?:(parentSessionId:string,cut:TavernSourceNativeCutV1,
    publications:readonly TavernSourceMaterialPublicationV1[])=>Promise<import('./roleplay-character-private.js').CharacterPrivateForkV1|undefined>
  readonly applyCharacterPrivateFork?:(childSessionId:string,operationId:string,
    frozen:import('./roleplay-character-private.js').CharacterPrivateForkV1)=>PromiseLike<unknown>
  /** Called before the parent FIFO, never from an already-locked body. */
  readonly ensureParentBranch:(sessionId:string)=>Promise<void>
}
export interface TavernSourceStaticTransactionV1 {
  readonly prepared:TavernSourcePreparedV1
  readonly applyIntent:TavernSourceApplyIntentV1
  readonly commit:TavernSourceCommitV1
  readonly ready:TavernSourceReadyV1
  readonly inheritance:TavernSourceInheritanceDescriptorV1
  readonly editBaseline:TavernSourceEditBaselineV1
  readonly materialBaseline:TavernSourceMaterialBaselineV1
}
/** DATA produced by the original Native/namespace reader in this closed read.
 * It retains no Source frame, callback or dispatch permission. */
export interface TavernSourceProgramAbsenceObservationV1 {
  readonly closure:ProgramAbsenceOpeningClosureV1
  readonly inventory?:ProgramAbsenceInventoryV1
}
/** Historical inspection/control data. Its Source binding does not prove an
 * original Native writer ACK or authorize any migration/recovery action. */
export interface TavernSourceLegacyMigrationRecordV1 extends Readonly<Record<string,unknown>> {
  readonly schemaVersion:1
  readonly encoding:'native-tavern-source-legacy-migration-v1'
  readonly childSessionId:string
  readonly evidenceSha256:string
  readonly priorMeta:TavernSourceStaticRowV1
  readonly readyBinding:TavernSourceInheritanceReadyBindingV1
  readonly migrationSha256:string
}
/** Inert observations. Only this factory's active synchronous frame is live
 * evidence; its JSON body, hashes and frozen state confer no permission. */
export interface TavernSourceOwnedRowFactsV1 {
  readonly schemaVersion:1
  readonly encoding:'native-tavern-source-owned-row-facts-v1'
  readonly subjectSessionId:string
  readonly recordSessionId:string
  readonly purpose:'subject'|'lineage-dependency'
  readonly phase:'prepared'|'apply-partial'|'closed-unpublished'|'closed-ready'
  readonly preparedRef:TavernSourceInheritanceRefV1
  readonly validatedRecords:readonly TavernSourceStaticRowV1[]
  readonly missingRecords:readonly TavernSourceStaticRowV1[]
  /** Mutable values are observations and are never owned-record exemptions. */
  readonly observations:readonly TavernSourceStaticRowV1[]
  /** Exact, strictly parsed control bytes associated with this closed Source.
   * These are not whole-row Native writer/publication provenance. */
  readonly associatedControlRecords?:readonly TavernSourceStaticRowV1[]
}
export interface TavernSourceCommittedLineageV1 {
  readonly current:TavernSourceStaticTransactionV1
  readonly ancestors:readonly TavernSourceStaticTransactionV1[]
  /** Joins a historical consumer to the same closed Source publication. */
  assertClosedRowsCurrent?():void
}
export interface TavernSourceInheritanceOwnerV1 {
  prepareSourceInheritance(operation:ForkPreparationOperation,reservation:ForkReservation,
    captureAuthorScopes?:TavernSourceInheritanceDepsV1['captureAuthorChatScopeForkV1']):Promise<TavernSourceInheritancePreparationV1>
  readPreparedFrozenSourceRef(childSessionId:string):TavernSourceFrozenRefV1
  readPreparedSourceInheritance(childSessionId:string):TavernSourcePreparedV1
  readInheritedScriptButtons(inheritance:TavernSourceInheritanceDescriptorV1):TavernSourcePreparedV1['authorScriptButtonsV1']
  readCommittedStaticSourceInheritance(childSessionId:string):TavernSourceStaticTransactionV1
  /** Historical configuration DATA from the published Source transaction. */
  readCommittedParentSessionId(childSessionId:string):string|undefined
  readCommittedSourceLineage(childSessionId:string,consume?:(lineage:TavernSourceCommittedLineageV1,
    sourceRows:TavernSourceOwnedRowFactsV1,opening:TavernSourceProgramAbsenceObservationV1|undefined)=>void)
    :TavernSourceCommittedLineageV1
  /** Dependency-only historical read. Optional subject is an actual caller
   * context, never a stored packet flag or mutable ancestor authorization. */
  readFrozenParent(committedRef:TavernSourceInheritanceRefV1,subjectSessionId?:string):TavernSourceNumericalCapture
  assertOwnedRowFactsCurrent(sourceRows:TavernSourceOwnedRowFactsV1):void
  /** Synchronous consumer only; frames expire before this method returns. */
  withOwnedRowFacts<T>(childSessionId:string,consume:(sourceRows:TavernSourceOwnedRowFactsV1,
    transaction:TavernSourceStaticTransactionV1,opening:TavernSourceProgramAbsenceObservationV1|undefined)=>T):T
  applyPreparedSourceInheritance(childSessionId:string):Promise<
    TavernSourceInheritanceReadyBindingV1|TavernSourceLegacyCopyV1|null>
  publishSourceInheritanceReady(childSessionId:string,metadata:Readonly<Record<string,unknown>>):Promise<void>
  readCommittedSourceInheritance(childSessionId:string):TavernSourceInheritanceReadV1
  assertSourceInheritanceReady(childSessionId:string):void
  migrateProvenLegacyInheritance(childSessionId:string,expectedEvidenceSha256:string):Promise<
    {readonly kind:'migrated-data';readonly readyBinding:TavernSourceInheritanceReadyBindingV1}
    |{readonly kind:'requires-new-source-activation'|'conflict';readonly evidenceSha256:string;
      readonly missingEvidence:readonly string[]}>
  inspectLegacySourceInheritance(childSessionId:string):{readonly kind:'provable'|'requires-new-source-activation'|'conflict';
    readonly evidenceSha256:string;readonly missingEvidence:readonly string[]}
}
