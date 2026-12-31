import {createHash} from 'node:crypto'
import {recordSha256} from './roleplay-data.js'
import {assertImportRecordIntegrity, importCoverage,type readStructuredImportDataV1} from './roleplay-import-record.js'
import {compileTavernOpeningCandidates} from './tavern-card.js'
import type {ImportPointer, ImportRecord} from './roleplay-import-types.js'
import type {OpeningCatalog, OpeningSource} from './roleplay-opening-selection.js'
import type {TavernOpeningCandidate, TavernOpeningContext} from './tavern-card.js'
import {isFreshNativeBranchBasis,selectNativeMvuInitializationPolicy} from './tavern-mvu-initvar.js'
import {NATIVE_MVU_SOURCE_POLICY,isNativeMvuSourcePolicy,isNativeMvuYamlSourcePolicy} from './roleplay-mvu-source-policy.js'
import type {NativeMvuSourcePolicy} from './roleplay-mvu-source-policy.js'
import {cloneSchemaData,schemaTextSha256,captureSchemaMaterialV4} from './tavern-mvu-schema-data.js'
import type {MvuJsonObject,SchemaMvuInitDataSource} from './tavern-mvu-initvar.js'
import type {MvuSchemaAuthorScript} from './tavern-mvu-schema-types.js'
import type {RoleplayInputStateOwner} from './roleplay-input-state.js'
import type {NextTavernCardData} from './nexttavern-card.js'
import type {AuthorWorldbookCaptureV1,AuthorWorldbookRefV1} from './roleplay-author-worldbook-types.js'
import type {MvuAuthorCaptureV1,MvuEffectiveLoreSourceV1,MvuFrozenEffectiveLoreInputV1}
  from './roleplay-tavern-lore-edits-types.js'
export {NATIVE_MVU_SOURCE_POLICY,NATIVE_MVU_YAML_SOURCE_POLICY,isNativeMvuSourcePolicy,isNativeMvuYamlSourcePolicy}
  from './roleplay-mvu-source-policy.js'
export type {NativeMvuSourcePolicy} from './roleplay-mvu-source-policy.js'

const sha = (value: string) => createHash('sha256').update(value).digest('hex')
const hashPattern = /^[a-f0-9]{64}$/
const idPattern = /^[a-zA-Z0-9_-]{1,128}$/
const keyPattern = /^[a-zA-Z0-9_-]{1,256}$/
const MAX_BYTES = 1_048_576
const MAX_ROWS = 4096
type JsonObject = Record<string, unknown>
export type MvuSourceTable = 'branch' | 'cards' | 'worldbook' | 'rules' | 'status' | 'opening'
export interface MvuSourceRowRef {table: MvuSourceTable; key: string; exists: boolean; sha256: string}

/** Original activated author inputs, not a claim that any script is supported
 * or that an author realm has been loaded. Compiler assets and Native load
 * ownership are supplied separately by Core. */
export interface MvuSchemaAuthorSource {
  schemaVersion:1
  encoding:'native-mvu-author-source-v1'
  snapshot:Omit<MvuSourceSnapshot,'policy'|'encoding'|'snapshotSha256'> & {
    encoding:'native-mvu-author-source-snapshot-v1'
    documentSha256:string
    snapshotSha256:string
  }
  scripts:readonly Omit<MvuSchemaAuthorScript,'imports'>[]
  material:MvuJsonObject
  materialSha256:string
  /** Hash of this complete author descriptor; raw source bytes have their own hash. */
  authorSourceSha256:string
}
/** Current frame consumers need these inputs, not another complete original
 * descriptor checksum. The actual Source read retains their live ownership. */
export type MvuSchemaCurrentAuthorMaterial=Pick<MvuSchemaAuthorSource,
  'snapshot'|'scripts'|'material'|'materialSha256'>&{
    readonly macroInput?:Pick<Parameters<typeof import('./roleplay-tavern-prompt-macros.js').produceRoleplayTavernMacroSnapshotV1>[0],
      'source'|'cardData'>
  }
const openingMacroInputs=new WeakMap<MvuSchemaAuthorSource,NonNullable<MvuSchemaCurrentAuthorMaterial['macroInput']>>()
export type MvuSchemaCurrentAuthorMaterialDecision=
  |{kind:'author-material';source:MvuSchemaCurrentAuthorMaterial}
  |Exclude<MvuSchemaAuthorSourceDecision,{kind:'author-source'}>
export type MvuSchemaAuthorSourceDecision={kind:'author-source';source:MvuSchemaAuthorSource;
  openingCandidates:readonly TavernOpeningCandidate[]}
  |{kind:'absent'}|{kind:'unsupported';diagnostics:readonly MvuSourceDiagnostic[]}
/** Raw initialization data only. The surrounding author card is a separate
 * schema program, so this descriptor never grants native-json permissions. */
export type MvuSchemaOpeningInitSource=SchemaMvuInitDataSource
export interface MvuSchemaOpeningSource {
  authorSource:MvuSchemaAuthorSource
  initSource:MvuSchemaOpeningInitSource
  freshNativeBasisProof:FreshNativeBasisProof
}
export type MvuSchemaOpeningSourceDecision={kind:'schema-opening-source';source:MvuSchemaOpeningSource}
  |{kind:'absent'}|{kind:'unsupported';diagnostics:readonly MvuSourceDiagnostic[]}
export type MvuSchemaOpeningDataDecision={kind:'schema-opening-data';authorSource:MvuSchemaAuthorSource;
  initSource:MvuSchemaOpeningInitSource}|{kind:'absent'}|{kind:'unsupported';diagnostics:readonly MvuSourceDiagnostic[]}

export interface MvuSourceSnapshot {
  schemaVersion: 1
  encoding: 'native-mvu-source-snapshot-v1'
  policy: NativeMvuSourcePolicy
  source: OpeningSource
  pointerSha256: string
  importRecordSha256: string
  coverageSha256: string
  materialRows: readonly MvuSourceRowRef[]
  settings: {
    cards: Readonly<Record<string, string>>
    worldbook: Readonly<Record<string, string>>
    rules: string
    settings: string
    membershipSha256: string
  }
  bindings: {global: readonly []; primary: {pointer: string; sha256: string} | null; additional: readonly []}
  selected: {index: number; pointer: string; sourceSha256: string; renderedSha256: string}
  swipes: readonly {identity: string; index: number; pointer: string; sourceSha256: string; renderedSha256: string}[]
  macroContext: {used: boolean; bindingSha256: string | null; valuesSha256: string | null}
  sourceProvenance?: {
    transportSha256:string;transportBytes:number;transportResourceId:string|null
    executionSha256:string;executionBytes:number
  }
  effectiveLore?:MvuEffectiveLoreSourceV1
  snapshotSha256: string
}
export interface MvuAbsenceScopeProof {
  schemaVersion: 1
  encoding: 'native-mvu-absence-scope-proof-v1'
  reason: 'closed-native-scope-no-initialization'
  sourceSnapshot: MvuSourceSnapshot
  proofSha256: string
}
export interface FreshNativeBasisFacts {
  schemaVersion: 1
  encoding: 'native-mvu-fresh-basis-facts-v1'
  sessionId: string
  ownerSessionId: string
  branch: {metaKey:string;metaSha256:string;inheritedPrefixLength:0;ready:true}&(
    {inheritance:'root';parentSessionId:null}|{inheritance:'opening-variant';parentSessionId:string})
  numerical: {
    headKey: string; headExists: false; eventMembershipSha256: string; eventCount: 0; opaqueStateExists: false
  }
  native: {
    observedThroughSeq: number; historyVersionSha256: string; committedOpeningCount: 0; inheritedMessageCount: 0
  }
  basis: {bookStatData: JsonObject; swipes: readonly {identity: string; sourceSha256: string; statData: JsonObject}[]}
}
export interface FreshNativeBasisProof {
  schemaVersion: 1
  encoding: 'native-mvu-fresh-basis-proof-v1'
  sessionId: string
  ownerSessionId: string
  branch: FreshNativeBasisFacts['branch']
  numerical: FreshNativeBasisFacts['numerical']
  native: FreshNativeBasisFacts['native']
  bookStatDataSha256: string
  swipes: readonly {identity: string; sourceSha256: string; statDataSha256: string}[]
  factsSha256: string
  proofSha256: string
}
export interface NativeMvuJsonCandidate {
  schemaVersion: 1
  encoding: 'native-mvu-json-source-candidate-v1'
  policy: NativeMvuSourcePolicy
  sourceSnapshot: MvuSourceSnapshot
  freshNativeBasisProof: FreshNativeBasisProof
  /** These strings are compiler input only; persist the frozen compilation, not this source descriptor. */
  books: readonly {
    identity: string; binding: 'global'|'primary'|'additional'|'chat'; sourcePointer: string; sourceSha256: string
    entries: readonly {
      identity: string; sourcePointer: string; comment: string; enabled: boolean
      content: string; contentSha256: string; renderedContent: string; renderedContentSha256: string
    }[]
  }[]
  bookStatData: JsonObject
  initializedBooks: readonly []
  messageIndex: 0
  selectedSwipeIdentity: string
  swipes: readonly {
    identity: string; sourcePointer: string; sourceSha256: string; rawOpening: string
    renderedOpening: string; renderedSha256: string; statData: JsonObject
    materialization?:'template'|'materialized'
  }[]
  capabilities: {macros: 'none' | 'verified-identity-rendering'; schema: 'json-object-subset-v1'; callbacks: 'none'}
}
export type MvuSourceCode = 'REQUEST_INVALID' | 'SOURCE_INVALID' | 'SOURCE_CHANGED' | 'MATERIAL_INVALID'
  | 'MEMBERSHIP_INVALID' | 'SOURCE_BUDGET' | 'FIELD_UNSUPPORTED' | 'EXTENSION_UNSUPPORTED'
  | 'STATE_SYNTAX_UNSUPPORTED' | 'INITVAR_OUTSIDE_BINDING' | 'INITVAR_INVALID' | 'PRIMARY_REQUIRED'
  | 'MACRO_UNSUPPORTED' | 'BASIS_UNPROVEN' | 'BASIS_INVALID' | 'SNAPSHOT_INVALID'
export interface MvuSourceDiagnostic {code: MvuSourceCode; pointer: string; valueSha256?: string}
export type MvuSourceDecision =
  | {schemaVersion:1; kind:'legacy-v2'; absenceScopeProof:MvuAbsenceScopeProof}
  | {schemaVersion:1; kind:'native-json'; candidate:NativeMvuJsonCandidate}
  | {schemaVersion:1; kind:'unsupported'; diagnostics:readonly MvuSourceDiagnostic[]}
export interface MvuSourceRequest {catalog: OpeningCatalog; candidate: TavernOpeningCandidate}
export interface MvuSourceDeps {
  readAuthorCapture?(sessionId:string):MvuAuthorCaptureV1|undefined
  /** Only the historical Source factory binds a recorded cut here. */
  frozenImport?:ReturnType<import('./roleplay-tavern-lore-source.js').ObserveLoreOriginal>['original']
  readFrozenEffectiveLore?(input:MvuFrozenEffectiveLoreInputV1):{
    book:Record<string,unknown>|undefined;effectiveLore:MvuEffectiveLoreSourceV1;books?:MvuAuthorCaptureV1['books']}
  readFrozenAuthorBook?(input:{profileId:string;bookId:string;contentRef:AuthorWorldbookRefV1;
    metadataRef:AuthorWorldbookRefV1}):AuthorWorldbookCaptureV1
  /** Core supplies its actual Original owner. Pure readers without an owner
   * retain the uncached re-read contract. */
  captureOriginal?:RoleplayInputStateOwner['captureOriginal']
  readActivePointer(sessionId: string): unknown
  readImportRecord(ownerSessionId: string, importId: string): unknown
  readRow(table: MvuSourceTable, key: string): unknown
  recordVersionsFor(sessionId: string): {
    cards: Readonly<Record<string, string>>; worldbook: Readonly<Record<string, string>>; rules: string; settings: string
  }
  /** Actual producer values/binding revision. No client-supplied verified/rendered claim is accepted. */
  readOpeningContext(sessionId: string): {context: TavernOpeningContext; bindingSha256: string}
  readFreshNativeBasis(sessionId: string, swipes: MvuSourceSnapshot['swipes']):
    {kind:'fresh'; facts:FreshNativeBasisFacts} | {kind:'unknown' | 'not-fresh'}
}

class SourceFailure extends Error {
  constructor(readonly diagnostic: MvuSourceDiagnostic) { super(diagnostic.code) }
}
function fail(code: MvuSourceCode, pointer: string, value?: unknown): never {
  throw new SourceFailure({code, pointer, ...(value === undefined ? {} : {valueSha256:recordSha256(value)})})
}
const isObject = (value: unknown): value is JsonObject => !!value && typeof value === 'object' && !Array.isArray(value)
const isHash = (value: unknown): value is string => typeof value === 'string' && hashPattern.test(value)
const isVersion = (value: unknown): value is string => value === 'missing' || isHash(value)
const same = (a: unknown, b: unknown) => recordSha256(a) === recordSha256(b)
const pointerPart = (value: string) => value.replace(/~/g,'~0').replace(/\//g,'~1')
const numericalChannel=(key:string)=>/^(?:stat_data|statData|mvu_data|mvu|state|opaqueState|variables|schema|scripts?|callbacks?)$/i.test(key)
  ||key.startsWith('$')
const plainEmpty = (value: unknown) => isObject(value) && [Object.prototype,null].includes(Object.getPrototypeOf(value))
  && Object.keys(value).length === 0
function requireKeys(value: JsonObject, keys: readonly string[], pointer: string, code: MvuSourceCode) {
  for (const key of Object.keys(value)) if (!keys.includes(key)) fail(code,pointer, value)
}
function hashMap(value: unknown, pointer: string): Record<string,string> {
  if (!isObject(value) || Object.keys(value).length > MAX_ROWS) fail('MEMBERSHIP_INVALID',pointer)
  const result: Record<string,string> = Object.create(null)
  for (const [key,hash] of Object.entries(value)) {
    if (!idPattern.test(key) || !isHash(hash)) fail('MEMBERSHIP_INVALID',pointer)
    result[key] = hash
  }
  return result
}
function withPolicy(snapshot:MvuSourceSnapshot,policy:NativeMvuSourcePolicy):MvuSourceSnapshot {
  if(same(snapshot.policy,policy))return snapshot
  const {snapshotSha256:_old,...content}=snapshot
  const next={...content,policy}
  return {...next,snapshotSha256:recordSha256(next)}
}

// Whole input walk is bounded and never calls accessors, regexes supplied by the
// author, JS, schema callbacks, loaders or network/model fallbacks.
function boundedData(value: unknown, code: MvuSourceCode, pointer: string, budget = {nodes:0,bytes:0}) {
  const visit = (item: unknown, depth: number) => {
    if (++budget.nodes > 32_000 || depth > 32) fail('SOURCE_BUDGET',pointer)
    if (typeof item === 'string') budget.bytes += Buffer.byteLength(item,'utf8')
    else if (typeof item === 'number') {
      if (!Number.isFinite(item) || Math.abs(item) > Number.MAX_SAFE_INTEGER) fail(code,pointer)
    } else if (item !== null && typeof item !== 'boolean' && typeof item !== 'object') fail(code,pointer)
    if (budget.bytes > MAX_BYTES) fail('SOURCE_BUDGET',pointer)
    if (item && typeof item === 'object') {
      if (Array.isArray(item) && item.length > 4096) fail('SOURCE_BUDGET',pointer)
      if (!Array.isArray(item) && ![Object.prototype,null].includes(Object.getPrototypeOf(item))) fail(code,pointer)
      for (const [key,descriptor] of Object.entries(Object.getOwnPropertyDescriptors(item))) {
        if (Array.isArray(item) && key === 'length') continue
        if (!('value' in descriptor) || ['__proto__','prototype','constructor'].includes(key)) fail(code,pointer)
        budget.bytes += Buffer.byteLength(key,'utf8')
        visit(descriptor.value,depth + 1)
      }
    }
  }
  visit(value,0)
}
function stateSyntax(text: string): boolean {
  return /<script\b|<%|\b(?:registerMvuSchema|getAllVariables|updateVariables|replaceVariables|insertOrAssignVariables)\s*\(/i.test(text)
    || /\b(?:eval|Function|fetch|import|require)\s*\(|\bon[a-z]+\s*=|javascript:|<iframe\b/i.test(text)
    || /<\/?(?:updatevariable|variableupdate|mvu-update)\b|\b_\.(?:get|set|merge|assign|unset)\s*\(/i.test(text)
    || /\b(?:stat_data|mvu_data)\s*(?:[.\[=]|\()/i.test(text)
    || /\{\{\s*(?:getvar|setvar|addvar|incvar|decvar|run|eval|execute|script)\b/i.test(text)
    || /\$(?:meta|schema|template|required|default)\b|VARIABLE_(?:INIT|UPDATE)|MVU_(?:INIT|UPDATE)/.test(text)
}
const initSyntax = (text: string) => /\[initvar\]|<\/?initvar\b/i.test(text)
function render(text: string, context: TavernOpeningContext, requireResolved: boolean, overrideField=false): string {
  let cursor = 0, result = ''
  for (;;) {
    const start = text.indexOf('{{',cursor)
    // Closing JSON object braces are data, not an unmatched macro instruction.
    if (start < 0) return result + text.slice(cursor)
    const end = text.indexOf('}}',start + 2)
    if (end < 0) fail('MACRO_UNSUPPORTED','/macros')
    const name = text.slice(start + 2,end)
    // In an ST system/post-history field this refers to the preset slot,
    // which is selected later. It is never an opening or InitVar input.
    if(overrideField&&name.trim().toLowerCase()==='original'&&text[start-1]!=='{'&&text[end+2]!=='}') {
      result+=text.slice(cursor,end+2)
      cursor=end+2
      continue
    }
    if (!['user','char','user_gender'].includes(name) || text[start - 1] === '{' || text[end + 2] === '}') {
      fail('MACRO_UNSUPPORTED','/macros')
    }
    const value = context[name as keyof TavernOpeningContext]
    if (requireResolved && (typeof value !== 'string' || !value || value.length > 512)) fail('MACRO_UNSUPPORTED','/macros')
    result += text.slice(cursor,start) + (typeof value === 'string' && value && value.length <= 512
      ? value : text.slice(start,end + 2))
    cursor = end + 2
  }
}
function openingBlocks(text: string, pointer: string): boolean {
  const tags = /<\/?initvar>/gi
  let open: {start: number; content: number} | null = null, found = false
  for (let tag = tags.exec(text); tag; tag = tags.exec(text)) {
    if (tag[0][1] !== '/') {
      if (open) fail('INITVAR_INVALID',pointer,text)
      open = {start:tag.index,content:tag.index + tag[0].length}
    } else {
      if (!open) fail('INITVAR_INVALID',pointer,text)
      // Classification only locates the declaration. The native-policy compiler
      // owns exact payload capture, strict JSON validation and merge semantics.
      open = null; found = true
    }
  }
  if (open || /<\/?initvar\b/i.test(text) && !found) fail('INITVAR_INVALID',pointer,text)
  return found
}

function extensions(value: unknown, pointer: string, authorSchema=false) {
  if (value === undefined) return
  if (!isObject(value)) fail('EXTENSION_UNSUPPORTED',pointer,value)
  for(const key of Object.keys(value))if(numericalChannel(key)) {
    fail('EXTENSION_UNSUPPORTED',pointer)
  }
  if(value.tavern_helper!==undefined) {
    const helper=value.tavern_helper
    if(!isObject(helper))fail('EXTENSION_UNSUPPORTED',pointer)
    // Empty exported Helper containers declare no effects. Active scripts are
    // admitted only by authorSource/compiler; uploaded variable values have no
    // initialization owner and cannot be silently discarded into plain mode.
    requireKeys(helper,['scripts','variables'],pointer,'EXTENSION_UNSUPPORTED')
    if(!authorSchema&&helper.scripts!==undefined
      &&(!Array.isArray(helper.scripts)||helper.scripts.length))fail('EXTENSION_UNSUPPORTED',pointer)
    if(helper.variables!==undefined&&!plainEmpty(helper.variables))fail('EXTENSION_UNSUPPORTED',pointer)
  }
  if (value.depth_prompt !== undefined) {
    const depth = value.depth_prompt
    if (!isObject(depth)) fail('EXTENSION_UNSUPPORTED',pointer,value)
    // Empty exported prompts provide no initialization input, regardless of placement metadata.
    if (depth.prompt === '') return
    requireKeys(depth,['prompt','depth','role'],pointer,'EXTENSION_UNSUPPORTED')
    if (typeof depth.prompt !== 'string' || !Number.isSafeInteger(depth.depth) || Number(depth.depth) < 0
      || !['system','user','assistant'].includes(String(depth.role))) fail('EXTENSION_UNSUPPORTED',pointer,value)
    if (!authorSchema&&(initSyntax(depth.prompt)||stateSyntax(depth.prompt))) fail('STATE_SYNTAX_UNSUPPORTED',pointer,value)
  }
}

/** Existing strict literal policy, exposed for the separate template Source
 * domain. No allow-EJS switch is added to this module's old classifier. */
export function assertMvuLiteralSourceTextV1(text:string,context:TavernOpeningContext,pointer:string):void {
  if(typeof text!=='string')fail('FIELD_UNSUPPORTED',pointer)
  if(stateSyntax(text)||initSyntax(text))fail('STATE_SYNTAX_UNSUPPORTED',pointer,text)
  render(text,context,false,pointer==='/data/system_prompt'||pointer==='/data/post_history_instructions')
}
export function assertMvuNonSchemaSourceExtensionsV1(value:unknown,pointer:string):void {
  // The separate NoBook template proof retains its original closed domain.
  // Numerical classification does not treat unrelated extension metadata as a
  // state declaration, but this public proof's supported protocol is unchanged.
  if(value!==undefined) {
    if(!isObject(value))fail('EXTENSION_UNSUPPORTED',pointer,value)
    requireKeys(value,['fav','talkativeness','depth_prompt'],pointer,'EXTENSION_UNSUPPORTED')
  }
  extensions(value,pointer)
}

interface Captured {
  snapshot: MvuSourceSnapshot
  document: JsonObject
  documentSha256?:string
  data: JsonObject
  context: TavernOpeningContext
  candidates: TavernOpeningCandidate[]
  rows: readonly {ref: MvuSourceRowRef; value: unknown}[]
  activationRows: ReadonlySet<string>
  ownedRows?:boolean
  macroInput?:MvuSchemaCurrentAuthorMaterial['macroInput']
  books?:MvuAuthorCaptureV1['books']
}
interface MvuInitializationClassification {
  entries:NativeMvuJsonCandidate['books'][number]['entries'][number][]
  books:NativeMvuJsonCandidate['books']
  candidates:TavernOpeningCandidate[]
  hasInit:boolean
  policy:NativeMvuSourcePolicy
}
const schemaInitializations=new WeakMap<Captured,MvuInitializationClassification>()
function classifyInitialization(captured:Captured,authorSchema:boolean):MvuInitializationClassification {
  const known=authorSchema?schemaInitializations.get(captured):undefined
  if(known)return known
  // The opening updater consumes the selected original greeting. The full
  // catalog stays in the author snapshot and fresh Native basis.
  const candidates=authorSchema
    ?captured.candidates.filter(candidate=>candidate.index===captured.snapshot.selected.index)
    :captured.candidates
  const {data,context,snapshot}=captured,nativeCard=captured.document.spec==='nexttavern_card',book=data.character_book
  const entries:MvuInitializationClassification['entries']=[],books:NativeMvuJsonCandidate['books'][number][]=[],
    initBudget={nodes:0,bytes:0}
  const inputs=captured.books?.map(({book,binding})=>({identity:book.address.bookId,binding,
    sourcePointer:`/books/${pointerPart(book.address.bookId)}`,sourceSha256:book.content.sha256,
    members:book.membership.members.map((member,index)=>({raw:member.rawEntry,
      identity:recordSha256({bookId:book.address.bookId,member:member.identity}),
      pointer:`/books/${pointerPart(book.address.bookId)}/members/${index}/rawEntry`}))}))
    ??(book===undefined?[]:[{identity:'embedded-primary',binding:'primary' as const,
      sourcePointer:snapshot.bindings.primary!.pointer,sourceSha256:snapshot.bindings.primary!.sha256,
      members:isObject(book)&&(Array.isArray(book.entries)||nativeCard&&isObject(book.entries))
        ?Object.entries(book.entries).map(([key,raw],index)=>({raw,identity:`entry-${index}`,
          pointer:`${snapshot.bindings.primary!.pointer}/entries/${pointerPart(key)}`})):null}])
  for(const input of inputs) {
    const local:MvuInitializationClassification['entries']=[]
    if(input.members===null)fail('FIELD_UNSUPPORTED','/data/character_book',book)
    for(const {raw,pointer,identity} of input.members) {
      if(!isObject(raw))continue
      const comment=typeof raw.comment==='string'?raw.comment:''
      if(!comment.toLowerCase().includes('[initvar]')) {
        // MVU discovers declarations by comment. In schema mode the prompt
        // owner can consume ordinary lore that references the InitVar marker.
        if(!authorSchema&&typeof raw.content==='string'&&initSyntax(raw.content)) {
          fail('INITVAR_OUTSIDE_BINDING',pointer,raw.content)
        }
        continue
      }
      if(typeof raw.content!=='string')fail('FIELD_UNSUPPORTED',pointer)
      boundedData(raw.content,'FIELD_UNSUPPORTED',pointer,initBudget)
      requireKeys(raw,['id','name','comment','content','keys','key','secondary_keys','keysecondary','enabled','disable',
        'constant','selective','case_sensitive','use_regex','insertion_order','order','position','extensions'],pointer,'FIELD_UNSUPPORTED')
      for(const key of ['enabled','disable','constant','selective','case_sensitive','use_regex']) {
        if(raw[key]!==undefined&&typeof raw[key]!=='boolean')fail('FIELD_UNSUPPORTED',pointer)
      }
      for(const key of ['keys','key','secondary_keys','keysecondary'])if(raw[key]!==undefined
        &&(!Array.isArray(raw[key])||(raw[key] as unknown[]).some(item=>typeof item!=='string'))) {
        fail('FIELD_UNSUPPORTED',pointer)
      }
      for(const key of ['name','position'])if(raw[key]!==undefined&&typeof raw[key]!=='string')fail('FIELD_UNSUPPORTED',pointer)
      if(raw.id!==undefined&&typeof raw.id!=='string'&&typeof raw.id!=='number')fail('FIELD_UNSUPPORTED',pointer)
      for(const key of ['insertion_order','order'])if(raw[key]!==undefined
        &&(typeof raw[key]!=='number'||!Number.isFinite(raw[key])))fail('FIELD_UNSUPPORTED',pointer)
      // The authored initializer parses its payload as bounded data. A YAML
      // comment or scalar containing syntax-like text cannot execute here.
      if(!authorSchema&&[raw.content,raw.comment,raw.name].some(value=>
        typeof value==='string'&&stateSyntax(value))) {
        fail('STATE_SYNTAX_UNSUPPORTED',pointer)
      }
      const rendered=render(raw.content,context,true)
      local.push({identity,sourcePointer:pointer,comment,
        enabled:raw.enabled!==false&&raw.disable!==true,content:raw.content,contentSha256:sha(raw.content),
        renderedContent:rendered,renderedContentSha256:sha(rendered)})
    }
    entries.push(...local)
    books.push({identity:input.identity,binding:input.binding,sourcePointer:input.sourcePointer,
      sourceSha256:input.sourceSha256,entries:local})
  }
  const selection=selectNativeMvuInitializationPolicy({books,
    swipes:candidates.map(item=>({rawOpening:item.rawText,renderedOpening:item.renderedText,
      ...(item.materialization?{materialization:item.materialization}:{})}))})
  if(selection.kind==='unsupported')fail('INITVAR_INVALID',selection.diagnostics[0]!.pointer)
  const classification={entries,books,candidates,hasInit:selection.hasInitialization,policy:selection.policy}
  if(authorSchema)schemaInitializations.set(captured,classification)
  return classification
}
const authorFieldNames=['name','description','personality','scenario','mes_example','system_prompt',
  'post_history_instructions'] as const
function authorFields(captured:Captured):{key:string;pointer:string;value:unknown;schemaOwned:boolean}[] {
  if(captured.document.spec!=='nexttavern_card')return authorFieldNames.map(key=>({key,
    pointer:`/data/${key}`,value:captured.data[key],schemaOwned:key!=='name'}))
  const author=captured.data as NextTavernCardData,aliases=author.compatibility?.sillytavernMacroFields
  // These retain the community fields' declared roles. Actual execution cards
  // are already checked by the common captured-row pass below, including its
  // schema content-owner exemption.
  return authorFieldNames.map(key=>({key,pointer:key==='name'?'/data/name'
    :`/data/compatibility/sillytavernMacroFields/${key}`,value:key==='name'?author.name:aliases?.[key],
    schemaOwned:key!=='name'}))
}
/** Core owns the existing source/import lock. All reads are synchronous; this
 * module neither acquires a second lock nor writes any Domain/native record. */
// In decoded JSON two opening braces can occur only inside a key or a
// string value. Stop at the first match without serializing the whole card.
function containsMacroOpening(value:unknown):boolean {
  if(typeof value==='string')return value.includes('{{')
  if(Array.isArray(value))return value.some(containsMacroOpening)
  if(!isObject(value))return false
  for(const key of Object.keys(value))if(key.includes('{{')||containsMacroOpening(value[key]))return true
  return false
}

function captureSource(deps: MvuSourceDeps, sessionId: string, selectedIndex: number,
  currentMaterial = false,authorMaterial=false): Captured {
  if (!idPattern.test(sessionId) || !Number.isSafeInteger(selectedIndex) || selectedIndex < 0) fail('REQUEST_INVALID','')
  const packet=deps.readAuthorCapture?.(sessionId),owned=packet?.captured,input=owned?.contributionInput
  const frozen=authorMaterial?deps.readFrozenEffectiveLore:undefined
  const materialCurrent=currentMaterial||!!packet?.effectiveLore||!!frozen
  const pointer = (input?.activePointer??deps.readActivePointer(sessionId)) as ImportPointer
  if (!owned&&(!pointer || !idPattern.test(pointer.importId) || !isHash(pointer.normalizedSha256)
    || !isHash(pointer.coverageSha256) || typeof pointer.transactionId !== 'string')) fail('SOURCE_INVALID','/source')
  const pointerKeys=['importId','sourceRecordSessionId','normalizedSha256',
    'transactionId','coverageSha256','activatedAt']
  if(!owned)requireKeys(pointer as unknown as JsonObject,materialCurrent?[...pointerKeys,'inheritedFrom']:pointerKeys,
    '/source','SOURCE_INVALID')
  const inheritedFrom=(pointer as ImportPointer&{inheritedFrom?:unknown}).inheritedFrom
  if(!owned&&materialCurrent&&Object.hasOwn(pointer,'inheritedFrom')
    &&(typeof inheritedFrom!=='string'||!idPattern.test(inheritedFrom)||inheritedFrom===sessionId)) {
    fail('SOURCE_INVALID','/source/inheritedFrom')
  }
  if (!owned&&!idPattern.test(pointer.transactionId!)) fail('SOURCE_INVALID','/source')
  const owner = pointer.sourceRecordSessionId ?? sessionId
  if (!owned&&!idPattern.test(owner)) fail('SOURCE_INVALID','/source')
  const observed=frozen?deps.frozenImport:undefined
  const fields=input?.activeImport??observed?.record
  const raw=fields?undefined:deps.readImportRecord(owner,pointer.importId) as ImportRecord
  const record=fields??raw!
  if (!owned&&(!record || ![4,5,6].includes(record.schemaVersion) || record.status !== 'active'
    || record.sessionId !== owner || record.importId !== pointer.importId
    || record.normalizedSha256 !== pointer.normalizedSha256 || record.activation?.transactionId !== pointer.transactionId)) {
    fail('SOURCE_INVALID','/source')
  }
  let structured!:ReturnType<typeof readStructuredImportDataV1>
  // Integrity already decoded this structured record. Consume its matching
  // execution data and provenance instead of decoding the same source again.
  try {
    if(owned)structured={decoded:input!.rawDecoded,provenance:owned.sourceProvenance}
    else if(observed)structured={decoded:observed.rawDecoded,provenance:observed.sourceProvenance}
    else assertImportRecordIntegrity(raw!,(_decoded,data)=>{structured=data!})
  }
  catch { fail('SOURCE_INVALID','/source') }
  let {decoded}=structured
  const {provenance}=structured
  const nativeCard=decoded.format==='json-nexttavern-v1'
  const original=owned?.source.original??observed
  let coverageSha256:string
  if(original)coverageSha256=original.coverageSha256
  else {
    const coverage=importCoverage(raw!)
    if(coverage.coverage!==1||coverage.uncovered.length||coverage.overlaps.length)fail('SOURCE_INVALID','/source/coverage')
    coverageSha256=recordSha256(coverage)
  }
  if(!owned&&coverageSha256!==pointer.coverageSha256)fail('SOURCE_INVALID','/source/coverage')
  const rows: {ref:MvuSourceRowRef; value:unknown}[] = []
  const seen = new Set<string>()
  const ownedRowMap=owned?new Map((packet!.effectiveLore?owned.currentIdentityRows:owned.source.current.rows)
    .map(row=>[`${row.ref.table}:${row.ref.key}`,row])):undefined
  const read = (table: MvuSourceTable, key: string, expected?: string) => {
    const id = `${table}:${key}`
    if(ownedRowMap) {
      const row=ownedRowMap.get(id)!
      // Without a new effective-book cut, retain the historical opening's
      // original activation contract. Source admission owns today's rows.
      if(expected!==undefined&&row.ref.sha256!==expected)fail('MATERIAL_INVALID','/material')
      if(!seen.has(id)){rows.push({ref:row.ref,value:row.ref.exists?row.value:undefined});seen.add(id)}
      return row.ref
    }
    if (!keyPattern.test(key) || !key.startsWith(`${sessionId}__`) || rows.length >= MAX_ROWS) fail('MATERIAL_INVALID','/material')
    const value = deps.readRow(table,key)
    if (value !== undefined && !isObject(value)) fail('FIELD_UNSUPPORTED','/settings')
    // These values come from Core's actual JSONDomain tables. Their DATA parser
    // owns descriptor safety; the numerical Source owns this exact row binding.
    const ref = {table,key,exists:value !== undefined,sha256:recordSha256(value)}
    if (expected !== undefined && ref.sha256 !== expected) fail('MATERIAL_INVALID','/material')
    if (!seen.has(id)) {rows.push({ref,value}); seen.add(id)}
    return ref
  }
  const digests = record.activation!.writeDigests
  const activationRows = new Set<string>()
  if (!owned&&(!Array.isArray(digests) || !digests.length || digests.length > MAX_ROWS)) fail('MATERIAL_INVALID','/material')
  for (const digest of digests) {
    if (!owned&&(!digest || !['branch','cards','worldbook','rules','status','opening'].includes(digest.tableName)
      || !isVersion(digest.sha256))) fail('MATERIAL_INVALID','/material')
    let materialKey=digest.key
    if(materialCurrent) {
      // The original import keeps ancestor-owned activation keys. Verified
      // inheritance retains their suffixes in this session's own material;
      // neither current reads nor schema frames may borrow ancestor rows.
      if(!owned&&(typeof materialKey!=='string'||!materialKey.startsWith(`${owner}__`)))fail('MATERIAL_INVALID','/material')
      materialKey=`${sessionId}__${materialKey.slice(owner.length+2)}`
    }
    if (!owned&&materialCurrent && ((digest.tableName === 'branch' && materialKey !== `${sessionId}__settings`)
      || (digest.tableName === 'rules' && materialKey !== `${sessionId}__spec`)
      || (digest.tableName === 'status' && materialKey !== `${sessionId}__spec`)
      || (digest.tableName === 'opening' && materialKey !== `${sessionId}__scene`))) {
      fail('MATERIAL_INVALID','/material')
    }
    read(digest.tableName as MvuSourceTable,materialKey,materialCurrent ? undefined : digest.sha256)
    activationRows.add(`${digest.tableName}:${materialKey}`)
  }
  const versions = owned?.source.current??deps.recordVersionsFor(sessionId)
  const cards = owned?versions.cards:hashMap(versions.cards,'/settings/cards'),
    worldbook = owned?versions.worldbook:hashMap(versions.worldbook,'/settings/worldbook')
  if (!owned&&(!isVersion(versions.rules) || !isVersion(versions.settings))) fail('MEMBERSHIP_INVALID','/settings')
  for (const [id,expected] of Object.entries(cards)) read('cards',`${sessionId}__${id}`,owned?undefined:expected)
  for (const [id,expected] of Object.entries(worldbook)) read('worldbook',`${sessionId}__${id}`,owned?undefined:expected)
  const rules = read('rules',`${sessionId}__spec`), settings = read('branch',`${sessionId}__settings`)
  if (!owned&&(rules.sha256 !== versions.rules || settings.sha256 !== versions.settings)) fail('MEMBERSHIP_INVALID','/settings')
  // A source rule added after import must invalidate even an originally absent
  // record. These are author inputs, unlike dynamic panel/init-head/event output.
  read('status',`${sessionId}__spec`)
  read('opening',`${sessionId}__scene`)
  const context = owned?.source.current.openingContext??deps.readOpeningContext(sessionId)
  if (!owned&&(!context || !isObject(context.context) || !isHash(context.bindingSha256))) fail('MACRO_UNSUPPORTED','/macros')
  if(!owned)requireKeys(context.context as JsonObject,['user','char','user_gender'],'/macros','MACRO_UNSUPPORTED')
  for (const value of owned?[]:Object.values(context.context)) {
    if (typeof value !== 'string' || value.length > 512) fail('MACRO_UNSUPPORTED','/macros')
  }
  const importRecordSha256=original?.importRecordRef.sha256??recordSha256(raw)
  const effective=packet?.effectiveLore?{book:packet.book,books:packet.books,effectiveLore:packet.effectiveLore}
    :frozen?.({sessionId,pointer,record,importRecordSha256,decoded,worldbook,
      rows:rows.map(row=>({ref:row.ref,value:row.ref.exists?row.value as Record<string,unknown>:null}))})
  if(effective&&effective.effectiveLore.kind!=='catalog-collection') {
    const data={...decoded.data,...effective.book===undefined?{}:{character_book:effective.book}}
    if(effective.book===undefined)delete data.character_book
    decoded={...decoded,data,document:{...decoded.document,data}}
  }
  // The import's real decoder has already parsed the entire original document.
  // Numerical classification below consumes only its actual declarations.
  const candidates = compileTavernOpeningCandidates(decoded,context.context)
  const selected = candidates.find(item => item.index === selectedIndex)
  if (!selected) fail('REQUEST_INVALID','/selected')
  const source: OpeningSource = {sessionId,importId:pointer.importId,sourceRecordSessionId:owner,
    rawSha256:record.rawSha256,normalizedSha256:record.normalizedSha256,transactionId:pointer.transactionId!,
    coverageSha256:pointer.coverageSha256!,pointer:{...pointer}}
  const root = decoded.document.data === decoded.data ? '/data' : ''
  const used = containsMacroOpening(nativeCard?decoded.data:decoded.document)
    ||rows.some(item=>containsMacroOpening(item.value))
    ||(effective?.books?.some(({book})=>book.membership.members.some(member=>
      typeof member.rawEntry.content==='string'&&member.rawEntry.content.includes('{{')))??false)
  const membership = {cards,worldbook,rules:versions.rules,settings:versions.settings}
  const content = {
    schemaVersion:1 as const,encoding:'native-mvu-source-snapshot-v1' as const,policy:NATIVE_MVU_SOURCE_POLICY,
    source,pointerSha256:owned?.source.original.activePointerRef.sha256??recordSha256(pointer),
    importRecordSha256,
    coverageSha256,
    materialRows:rows.map(item => item.ref).sort((a,b) => {
      const left = `${a.table}:${a.key}`, right = `${b.table}:${b.key}`
      return left < right ? -1 : left > right ? 1 : 0
    }),
    settings:{...membership,membershipSha256:recordSha256(membership)},
    bindings:{global:[] as [],primary:decoded.data.character_book === undefined ? null
      : {pointer:`${root}/character_book`,sha256:recordSha256(decoded.data.character_book)},additional:[] as []},
    selected:{index:selected.index,pointer:selected.sourcePointer,sourceSha256:selected.sourceSha256,
      renderedSha256:sha(selected.renderedText)},
    swipes:candidates.map(item => ({identity:`swipe-${item.index}`,index:item.index,pointer:item.sourcePointer,
      sourceSha256:item.sourceSha256,renderedSha256:sha(item.renderedText)})),
    macroContext:{used,bindingSha256:used ? context.bindingSha256 : null,valuesSha256:used ? recordSha256(context.context) : null},
    ...(record.schemaVersion===6?{sourceProvenance:provenance}:{}),
    ...effective?{effectiveLore:effective.effectiveLore}:{},
  }
  return {snapshot:{...content,snapshotSha256:recordSha256(content)},document:decoded.document,
    documentSha256:decoded===structured.decoded?original?.documentSha256:undefined,
    data:decoded.data,context:context.context,candidates,rows,activationRows,
    ...effective?.books?{books:effective.books}:{},
    ...owned?{ownedRows:true,macroInput:{source:owned.source,cardData:input!.rawDecoded.data}}:{}}
}


/** Freezes producer-owned DATA; execution envelopes retain their own budgets. */
function freezeAuthorSourceData<T>(value:T):T {
  // Internal constructors also consume Lore Source's already deeply frozen
  // rows/document. Reuse that owner result rather than walking it again.
  if(value!==null&&typeof value==='object'&&!Object.isFrozen(value)) {
    for(const child of Object.values(value))freezeAuthorSourceData(child)
    Object.freeze(value)
  }
  return value
}

function authorSourceOf(captured:Captured):MvuSchemaAuthorSourceDecision
function authorSourceOf(captured:Captured,current:{executionV4:boolean}):MvuSchemaCurrentAuthorMaterialDecision
function authorSourceOf(captured:Captured,current?:{executionV4:boolean}):
  MvuSchemaAuthorSourceDecision|MvuSchemaCurrentAuthorMaterialDecision {
  try {
    const extension=captured.data.extensions
    if(extension!==undefined&&!isObject(extension))fail('EXTENSION_UNSUPPORTED','/extensions')
    const helper=extension?.tavern_helper
    if(helper!==undefined&&!isObject(helper))fail('EXTENSION_UNSUPPORTED','/extensions/tavern_helper')
    if(helper?.scripts!==undefined&&!Array.isArray(helper.scripts)) {
      fail('FIELD_UNSUPPORTED','/extensions/tavern_helper/scripts')
    }
    const root=captured.document.data===captured.data?'/data':''
    const scripts:Omit<MvuSchemaAuthorScript,'imports'>[]=[]
    const leaf=(raw:unknown,pointer:string,parentEnabled:boolean)=>{
      if(!isObject(raw)||raw.type!=='script'||typeof raw.enabled!=='boolean'||typeof raw.content!=='string') {
        fail('FIELD_UNSUPPORTED',pointer)
      }
      if(scripts.length>=64)fail('FIELD_UNSUPPORTED','/extensions/tavern_helper/scripts')
      scripts.push({identity:`script-${scripts.length}`,pointer,enabled:parentEnabled&&raw.enabled,source:raw.content,
        sourceSha256:schemaTextSha256(raw.content)})
    }
    const rawScripts=(helper?.scripts??[]) as unknown[]
    rawScripts.forEach((raw,index)=>{
      const pointer=`${root}/extensions/tavern_helper/scripts/${index}`
      // Standard TH folders contain Script leaves. Keep every leaf in source
      // order, even when disabled; only the execution flag inherits the folder
      // switch. Raw trees, IDs and resource DATA remain untouched in material.
      if(isObject(raw)&&raw.type==='folder') {
        if(typeof raw.enabled!=='boolean'||!Array.isArray(raw.scripts))fail('FIELD_UNSUPPORTED',pointer)
        raw.scripts.forEach((child,childIndex)=>leaf(child,`${pointer}/scripts/${childIndex}`,raw.enabled as boolean))
      }else leaf(raw,pointer,true)
    })
    if(!scripts.some(script=>script.enabled)&&!classifyInitialization(captured,true).hasInit)return {kind:'absent'}
    const {policy:_policy,encoding:_encoding,snapshotSha256:_sha,...scope}=captured.snapshot
    const snapshotBody={...scope,encoding:'native-mvu-author-source-snapshot-v1' as const,
      documentSha256:captured.documentSha256??recordSha256(captured.document)}
    const snapshot={...snapshotBody,snapshotSha256:recordSha256(snapshotBody)}
    // Decoder DATA belongs to this capture. Domain get() returns its shared
    // logical row, so detach each row once before freezing the derived Source.
    // The combined descriptor is not another guest execution input.
    const materialInput={card:captured.document,
      rows:captured.rows.map(({ref,value})=>({table:ref.table,key:ref.key,exists:ref.exists,
        value:current?.executionV4||captured.ownedRows?value??null:structuredClone(value??null)})),
      openingContext:{...captured.context}} as unknown as MvuJsonObject
    // Execution material is detached, budgeted, hashed and frozen by the same
    // DATA owner that later envelopes consume. Raw/legacy Source keeps its
    // existing read contract rather than gaining an execution admission gate.
    const owned=current?.executionV4?captureSchemaMaterialV4(materialInput):undefined
    const material=owned?.value??materialInput,materialSha256=owned?.sha256??recordSha256(material)
    if(current)return {kind:'author-material',source:Object.freeze({
      snapshot:freezeAuthorSourceData(snapshot),scripts:freezeAuthorSourceData(scripts),
      material:owned?.value??freezeAuthorSourceData(material),materialSha256,
      ...captured.macroInput?{macroInput:captured.macroInput}:{}})}
    const body={schemaVersion:1 as const,encoding:'native-mvu-author-source-v1' as const,
      snapshot,scripts,material,materialSha256}
    const source=freezeAuthorSourceData({...body,authorSourceSha256:recordSha256(body)})
    if(captured.macroInput)openingMacroInputs.set(source,captured.macroInput)
    return {kind:'author-source',source,openingCandidates:freezeAuthorSourceData(captured.candidates)}
  } catch(error) {
    return {kind:'unsupported',diagnostics:[error instanceof SourceFailure
      ?error.diagnostic:{code:'SOURCE_INVALID',pointer:'/source'}]}
  }
}

/** Current story material is read with exact current membership/version checks.
 * Original activation digests are checked separately by the schema provenance
 * verifier; this explicit mode never changes the opening capture contract. */
export function readMvuSchemaCurrentAuthorSource(deps: MvuSourceDeps, sessionId: string,
  selectedIndex: number): MvuSchemaAuthorSourceDecision {
  try {return authorSourceOf(captureSource(deps,sessionId,selectedIndex,true,true))}
  catch(error) {return {kind:'unsupported',diagnostics:[error instanceof SourceFailure
    ?error.diagnostic:{code:'SOURCE_INVALID',pointer:'/source'}]}}
}
/** The frame owner consumes this narrower capture. Only execution-v4 frames
 * select the material codec; inspector/original/legacy callers remain separate. */
export function readMvuSchemaCurrentAuthorMaterial(deps:MvuSourceDeps,sessionId:string,
  selectedIndex:number,executionV4:boolean):MvuSchemaCurrentAuthorMaterialDecision {
  try {return authorSourceOf(captureSource(deps,sessionId,selectedIndex,true,true),{executionV4})}
  catch(error) {return {kind:'unsupported',diagnostics:[error instanceof SourceFailure
    ?error.diagnostic:{code:'SOURCE_INVALID',pointer:'/source'}]}}
}
export function createRoleplayMvuSource(deps: MvuSourceDeps) {
  const capture = (sessionId: string, selectedIndex: number):Captured => deps.captureOriginal
    ?deps.captureOriginal(sessionId,`mvu-source:${selectedIndex}`,()=>captureSource(deps,sessionId,selectedIndex)).data
    :captureSource(deps,sessionId,selectedIndex)
  const captureAuthor=(sessionId:string,selectedIndex:number):Captured=>deps.captureOriginal
    ?deps.captureOriginal(sessionId,`mvu-author-material:${selectedIndex}`,
      ()=>captureSource(deps,sessionId,selectedIndex,false,true)).data
    :captureSource(deps,sessionId,selectedIndex,false,true)
  const classify = (captured: Captured, authorSchema=false) => {
    const {data,context,snapshot} = captured
    const nativeCard=captured.document.spec==='nexttavern_card'
    // The decoder owns the complete envelope, including compatibility mirrors
    // and opaque metadata. Only supported prompt inputs and explicit numerical
    // channels participate in this classifier's initialization decision.
    for(const key of Object.keys(captured.document))if(numericalChannel(key))fail('FIELD_UNSUPPORTED','/document')
    for(const key of Object.keys(data))if(numericalChannel(key))fail('FIELD_UNSUPPORTED','/data')
    extensions(data.extensions,'/data/extensions',authorSchema)
    const depthPrompt = (data.extensions as JsonObject | undefined)?.depth_prompt as JsonObject | undefined
    if (depthPrompt&&!authorSchema) render(depthPrompt.prompt as string,context,false)
    // creator_notes is retained archive DATA, not a runtime initialization field.
    for (const {key,pointer,value,schemaOwned} of authorFields(captured)) {
      if(value===undefined)continue
      if (typeof value !== 'string') {
        fail('FIELD_UNSUPPORTED',pointer,value)
      }
      // Schema execution hands these original templates to the content owner.
      // They do not supply initialization entries or rendered greetings here.
      if(authorSchema&&schemaOwned)continue
      if (stateSyntax(value) || initSyntax(value)) fail('STATE_SYNTAX_UNSUPPORTED',pointer,value)
      render(value,context,false,key==='system_prompt'||key==='post_history_instructions')
    }
    const initialization=classifyInitialization(captured,authorSchema),{entries,candidates}=initialization
    let openingInit=false
    if(!authorSchema)for(const candidate of candidates) {
      if(nativeCard&&candidate.materialization==='materialized')continue
      if(stateSyntax(candidate.rawText))fail('STATE_SYNTAX_UNSUPPORTED',candidate.sourcePointer,candidate.rawText)
      if(openingBlocks(candidate.renderedText,candidate.sourcePointer))openingInit=true
      render(candidate.rawText,context,entries.length>0||openingInit)
    }
    // The immutable decoder inputs above own the original card fields and
    // InitVar declarations. A verified original rules row can also contain
    // ordinary constant lore; its templates belong to the Prompt owner.
    const primaryRows = captured.activationRows
    const selectedMaterialized=nativeCard&&candidates.some(candidate=>candidate.index===snapshot.selected.index
      &&candidate.materialization==='materialized')
    for (const {ref,value} of captured.rows) {
      if(!isObject(value))continue
      for(const key of Object.keys(value))if(numericalChannel(key)) {
        fail('STATE_SYNTAX_UNSUPPORTED','/settings')
      }
      // Current character prose is the content owner's input too; classifying
      // its projected copy here would reject the same accepted template again.
      if(authorSchema&&ref.table==='cards')continue
      const original=primaryRows.has(`${ref.table}:${ref.key}`)
      const fields=ref.table==='cards'||ref.table==='worldbook'?['content']
        :ref.table==='rules'?['core','plot','narrative','reply','style']
        :ref.table==='status'||ref.table==='opening'?['text']:[]
      if(ref.table==='worldbook') {
        for(const text of [value.name,value.comment,value.content])if(typeof text==='string'
          &&initSyntax(text)&&!original)fail('INITVAR_OUTSIDE_BINDING','/settings',text)
        continue
      }
      // Schema content already owns templates in these original author rows.
      if(original&&(ref.table==='rules'||authorSchema&&ref.table==='cards'))continue
      // The selected raw greeting owns this initialization. Its hash-bound activated
      // opening copy is retained Source material, not a second init interpreter.
      if(ref.table==='opening'&&original&&(authorSchema||openingInit||selectedMaterialized))continue
      for(const field of fields) {
        const text=value[field]
        if(typeof text!=='string')continue
        if(stateSyntax(text))fail('STATE_SYNTAX_UNSUPPORTED','/settings',text)
        render(text,context,false,ref.table==='rules'&&(field==='narrative'||field==='reply'))
        if(initSyntax(text)&&!original)fail('INITVAR_OUTSIDE_BINDING','/settings',text)
      }
    }
    return initialization
  }

  const fresh = (snapshot: MvuSourceSnapshot): {proof:FreshNativeBasisProof; facts:FreshNativeBasisFacts} => {
    const observed = deps.readFreshNativeBasis(snapshot.source.sessionId,snapshot.swipes)
    if (!observed || observed.kind !== 'fresh') fail('BASIS_UNPROVEN','/basis')
    const facts = observed.facts
    boundedData(facts,'BASIS_INVALID','/basis')
    if (!isObject(facts)) fail('BASIS_INVALID','/basis')
    requireKeys(facts as unknown as JsonObject,
      ['schemaVersion','encoding','sessionId','ownerSessionId','branch','numerical','native','basis'],'/basis','BASIS_INVALID')
    for (const [value,keys] of [
      [facts.branch,['metaKey','metaSha256','inheritance','parentSessionId','inheritedPrefixLength','ready']],
      [facts.numerical,['headKey','headExists','eventMembershipSha256','eventCount','opaqueStateExists']],
      [facts.native,['observedThroughSeq','historyVersionSha256','committedOpeningCount','inheritedMessageCount']],
      [facts.basis,['bookStatData','swipes']],
    ] as const) {
      if (!isObject(value)) fail('BASIS_INVALID','/basis')
      requireKeys(value as unknown as JsonObject,keys,'/basis','BASIS_INVALID')
    }
    if (!facts || facts.schemaVersion !== 1 || facts.encoding !== 'native-mvu-fresh-basis-facts-v1'
      || facts.sessionId !== snapshot.source.sessionId || facts.ownerSessionId !== facts.sessionId
      || facts.branch?.metaKey !== `${facts.sessionId}__meta` || !isHash(facts.branch.metaSha256)
      || !isFreshNativeBranchBasis(facts.branch,facts.sessionId)
      || facts.numerical?.headExists !== false || facts.numerical.eventCount !== 0 || facts.numerical.opaqueStateExists !== false
      || !idPattern.test(facts.numerical.headKey) || !facts.numerical.headKey.startsWith(`${facts.sessionId}__`)
      || !isHash(facts.numerical.eventMembershipSha256) || !isHash(facts.native?.historyVersionSha256)
      || !Number.isSafeInteger(facts.native.observedThroughSeq) || facts.native.observedThroughSeq < -1
      || facts.native.committedOpeningCount !== 0 || facts.native.inheritedMessageCount !== 0
      || !plainEmpty(facts.basis?.bookStatData) || !Array.isArray(facts.basis.swipes)
      || facts.basis.swipes.length !== snapshot.swipes.length) fail('BASIS_INVALID','/basis')
    const actualMeta = deps.readRow('branch',facts.branch.metaKey)
    if (actualMeta === undefined || recordSha256(actualMeta) !== facts.branch.metaSha256
      || deps.readRow('status',facts.numerical.headKey) !== undefined) fail('BASIS_INVALID','/basis')
    for (const [index,swipe] of facts.basis.swipes.entries()) {
      const source = snapshot.swipes[index]!
      requireKeys(swipe as unknown as JsonObject,['identity','sourceSha256','statData'],'/basis/swipes','BASIS_INVALID')
      if (swipe.identity !== source.identity || swipe.sourceSha256 !== source.sourceSha256 || !plainEmpty(swipe.statData)) {
        fail('BASIS_INVALID','/basis/swipes')
      }
    }
    const content = {schemaVersion:1 as const,encoding:'native-mvu-fresh-basis-proof-v1' as const,
      sessionId:facts.sessionId,ownerSessionId:facts.ownerSessionId,branch:structuredClone(facts.branch),
      numerical:structuredClone(facts.numerical),native:structuredClone(facts.native),
      bookStatDataSha256:recordSha256(facts.basis.bookStatData),
      swipes:facts.basis.swipes.map(item => ({identity:item.identity,sourceSha256:item.sourceSha256,
        statDataSha256:recordSha256(item.statData)})),factsSha256:recordSha256(facts)}
    return {proof:{...content,proofSha256:recordSha256(content)},facts}
  }
  const produce = (request: MvuSourceRequest): MvuSourceDecision => {
    try {
      if (!isObject(request)) fail('REQUEST_INVALID','')
      boundedData(request,'REQUEST_INVALID','')
      requireKeys(request as unknown as JsonObject,['catalog','candidate'],'','REQUEST_INVALID')
      const captured = capture(request.catalog.source.sessionId,request.candidate.index)
      const selected = captured.candidates.find(item => item.index === request.candidate.index)!
      if (!same(captured.snapshot.source,request.catalog.source) || !same(captured.candidates,request.catalog.candidates)
        || !same(selected,request.candidate)) fail('SOURCE_CHANGED','/selected')
      const {entries,books,hasInit,policy} = classify(captured)
      const snapshot = withPolicy(captured.snapshot,policy)
      if (!hasInit) {
        const proof = {schemaVersion:1 as const,encoding:'native-mvu-absence-scope-proof-v1' as const,
          reason:'closed-native-scope-no-initialization' as const,sourceSnapshot:snapshot}
        return {schemaVersion:1,kind:'legacy-v2',absenceScopeProof:{...proof,proofSha256:recordSha256(proof)}}
      }
      if (!books.length || !entries.length) fail('PRIMARY_REQUIRED','/bindings/primary')
      const {proof,facts} = fresh(snapshot)
      return {schemaVersion:1,kind:'native-json',candidate:{schemaVersion:1,encoding:'native-mvu-json-source-candidate-v1',
        policy,sourceSnapshot:snapshot,freshNativeBasisProof:proof,
        books,bookStatData:structuredClone(facts.basis.bookStatData),
        initializedBooks:[],messageIndex:0,selectedSwipeIdentity:`swipe-${request.candidate.index}`,
        swipes:captured.candidates.map((item,index) => ({identity:`swipe-${item.index}`,sourcePointer:item.sourcePointer,
          sourceSha256:item.sourceSha256,rawOpening:item.rawText,renderedOpening:item.renderedText,
          renderedSha256:sha(item.renderedText),statData:structuredClone(facts.basis.swipes[index]!.statData),
          ...(item.materialization?{materialization:item.materialization}:{})})),
        capabilities:{macros:snapshot.macroContext.used ? 'verified-identity-rendering' : 'none',
          schema:'json-object-subset-v1',callbacks:'none'}}}
    } catch (error) {
      return {schemaVersion:1,kind:'unsupported',diagnostics:[error instanceof SourceFailure
        ? error.diagnostic : {code:'SOURCE_INVALID',pointer:'/source'}]}
    }
  }
  const current = (snapshot: MvuSourceSnapshot): boolean => {
    try {
      boundedData(snapshot,'SNAPSHOT_INVALID','/snapshot')
      const {snapshotSha256,...content} = snapshot
      if (!isHash(snapshotSha256) || recordSha256(content) !== snapshotSha256
        || !isNativeMvuSourcePolicy(snapshot.policy)) return false
      // Re-read the whole declared scope, including membership. Do not compare
      // memory/native history/numerical head: our own successful publication must
      // not invalidate an input-source snapshot. Fresh basis has a separate owner.
      const actual=capture(snapshot.source.sessionId,snapshot.selected.index)
      return same(snapshot,withPolicy(actual.snapshot,classify(actual).policy))
    } catch { return false }
  }
  function readAuthorSource(sessionId:string,selectedIndex:number):MvuSchemaAuthorSourceDecision {
    try {
      const compute=()=>authorSourceOf(captureAuthor(sessionId,selectedIndex))
      return deps.captureOriginal
        ?deps.captureOriginal(sessionId,`mvu-author-source:${selectedIndex}`,()=>Object.freeze(compute())).data:compute()
    }
    catch(error) {return {kind:'unsupported',diagnostics:[error instanceof SourceFailure
      ?error.diagnostic:{code:'SOURCE_INVALID',pointer:'/source'}]}}
  }
  function schemaOpeningData(captured:Captured) {
    const author=deps.captureOriginal
      ?readAuthorSource(captured.snapshot.source.sessionId,captured.snapshot.selected.index):authorSourceOf(captured)
    if(author.kind!=='author-source')return author
    const {books,candidates,policy}=classify(captured,true)
    const body={schemaVersion:1 as const,encoding:'native-mvu-schema-opening-init-source-v1' as const,
      grammar:isNativeMvuYamlSourcePolicy(policy)?'yaml-1.2-json-data-v1' as const:'strict-json-object-v1' as const,
      books,
      bookStatData:{},initializedBooks:[] as [],messageIndex:0 as const,
      selectedSwipeIdentity:`swipe-${captured.snapshot.selected.index}`,
      swipes:candidates.map(item=>({identity:`swipe-${item.index}`,sourcePointer:item.sourcePointer,
        sourceSha256:item.sourceSha256,rawOpening:item.rawText,renderedOpening:item.renderedText,
        renderedSha256:sha(item.renderedText),statData:{},...(item.materialization?{materialization:item.materialization}:{})})),
      macros:captured.snapshot.macroContext.used?'verified-identity-rendering' as const:'none' as const}
    const initSource:MvuSchemaOpeningInitSource={...body,initSourceSha256:recordSha256(body)}
    return {kind:'schema-opening-data' as const,authorSource:author.source,initSource}
  }
  function captureSchemaOpeningData(sessionId:string,selectedIndex:number):MvuSchemaOpeningDataDecision {
    const compute=()=>schemaOpeningData(captureAuthor(sessionId,selectedIndex))
    if(!deps.captureOriginal)return compute()
    return deps.captureOriginal(sessionId,`mvu-schema-opening:${selectedIndex}`,()=>{
      const data=compute()
      if(data.kind!=='schema-opening-data')return freezeAuthorSourceData(data)
      freezeAuthorSourceData(data.initSource)
      return Object.freeze(data)
    }).data
  }
  /** Original raw descriptors only: no fresh-basis observation, numerical
   * capability, Native owner or publication side effect is created here. */
  function readSchemaOpeningData(sessionId:string,selectedIndex:number):MvuSchemaOpeningDataDecision {
    try {return captureSchemaOpeningData(sessionId,selectedIndex)}
    catch(error) {return {kind:'unsupported',diagnostics:[error instanceof SourceFailure
      ?error.diagnostic:{code:'SOURCE_INVALID',pointer:'/source'}]}}
  }
  function readSchemaOpeningSource(request:MvuSourceRequest):MvuSchemaOpeningSourceDecision {
    try {
      const captured=captureAuthor(request.catalog.source.sessionId,request.candidate.index)
      if(!same(captured.snapshot.source,request.catalog.source)||!same(captured.candidates,request.catalog.candidates)
        ||!same(captured.candidates.find(item=>item.index===request.candidate.index),request.candidate)) {
        fail('SOURCE_CHANGED','/selected')
      }
      const data=deps.captureOriginal
        ?captureSchemaOpeningData(request.catalog.source.sessionId,request.candidate.index):schemaOpeningData(captured)
      if(data.kind!=='schema-opening-data')return data
      const {proof}=fresh(captured.snapshot)
      return {kind:'schema-opening-source',source:{authorSource:data.authorSource,initSource:data.initSource,
        freshNativeBasisProof:proof}}
    } catch(error) {return {kind:'unsupported',diagnostics:[error instanceof SourceFailure
      ?error.diagnostic:{code:'SOURCE_INVALID',pointer:'/source'}]}}
  }
  function schemaOpeningSourceCurrent(expected:{authorSourceSha256:string;
    sourceSnapshot:MvuSchemaAuthorSource['snapshot'];initSource:MvuSchemaOpeningInitSource}):boolean {
    try {
      // Do not recapture an empty basis after our own dispatch/opening writes.
      // Original fresh-basis and current Native publication have distinct owners.
      if(deps.captureOriginal) {
        const author=readAuthorSource(expected.sourceSnapshot.source.sessionId,expected.sourceSnapshot.selected.index)
        if(author.kind!=='author-source'||author.source.authorSourceSha256!==expected.authorSourceSha256)return false
      }
      const data=captureSchemaOpeningData(expected.sourceSnapshot.source.sessionId,expected.sourceSnapshot.selected.index)
      if(data.kind!=='schema-opening-data')return false
      // The actual Original owner already owns parsing, immutable DATA and its
      // row/membership lifetime. Checkpoints consume those captured identities.
      return deps.captureOriginal
        ?data.authorSource.snapshot.snapshotSha256===expected.sourceSnapshot.snapshotSha256
          &&data.initSource.initSourceSha256===expected.initSource.initSourceSha256
        :data.authorSource.authorSourceSha256===expected.authorSourceSha256
          &&same(data.authorSource.snapshot,expected.sourceSnapshot)&&same(data.initSource,expected.initSource)
    } catch {return false}
  }
  function authorSourceCurrent(expected:MvuSchemaAuthorSource):boolean {
    try {
      if(deps.captureOriginal) {
        const actual=readAuthorSource(expected.snapshot.source.sessionId,expected.snapshot.selected.index)
        return actual.kind==='author-source'&&actual.source.authorSourceSha256===expected.authorSourceSha256
      }
      const saved=cloneSchemaData(expected,8*MAX_BYTES)
      const actual=readAuthorSource(saved.snapshot.source.sessionId,saved.snapshot.selected.index)
      return actual.kind==='author-source'&&same(saved,actual.source)
    } catch {return false}
  }
  return {produce,current,readAuthorSource,authorSourceCurrent,readSchemaOpeningData,
    openingMacroInput:(author:MvuSchemaAuthorSource)=>openingMacroInputs.get(author),
    readSchemaOpeningSource,schemaOpeningSourceCurrent}
}
