import {createHash} from 'node:crypto'
import {realpathSync} from 'node:fs'
import {extname, isAbsolute, join, relative, sep} from 'node:path'
import type {ContextSession} from './roleplay-context.js'
import type {CardWorkflowSession} from './roleplay-card-workflow-types.js'
import {TAVERN_LIBRARY_LIMITS, type createTavernLibrary, type LibraryTable} from './tavern-library.js'
import {libraryStableId, safeLibraryName} from './tavern-library-input.js'
import {CARD_LIMITS} from './tavern-card.js'
import {sha256, recordSha256} from './roleplay-data.js'
import {validateChatCardProof, chatCardProjection, type ChatCardProof} from './roleplay-chat-card-source.js'

export interface CardAttachmentSelector {receiptId: string}
export interface NativeFileRef {attachmentId: string; name: string; bytes: number}
export interface ArchivedOriginalFile {
  file:NativeFileRef
  resourceId:string
  sourceFile:string
}
export interface CardAttachmentAgent {
  session: ContextSession
  ctx: object
}
export interface CardAttachmentServices {
  fileUploads: {resolve(agent: CardAttachmentAgent, receiptId: string): NativeFileRef
    | {type:'file';attachment:NativeFileRef} | {type:'image';attachment:unknown} | undefined}
  attachments: {
    readFileStream(ref: NativeFileRef, signal?: AbortSignal): AsyncIterable<Uint8Array>
    fileHostPath?(ref:NativeFileRef):string|undefined
  }
}
export class UploadReceiptUnavailable extends Error {
  readonly code='CARD_UPLOAD_RECEIPT_UNAVAILABLE'
  constructor() {super('原上传回执已失效，未开始导入。请重新选择角色卡文件。')}
}
interface AdmissionFields {
  sessionId: string
  requestId: string
  workspaceRoot: string
  workspaceHash: string
  file: NativeFileRef
  authorizationSha256: string
  state: 'admitted' | 'archived'
  resourceId?: string
}
interface ReceiptAdmission extends AdmissionFields {schemaVersion: 1; receiptId: string}
interface ChatAdmission extends AdmissionFields {schemaVersion: 2; chatProof: ChatCardProof}
type Admission = ReceiptAdmission | ChatAdmission
interface Dependencies extends CardAttachmentServices {
  T: {branch: LibraryTable}
  libraryFor(session: CardWorkflowSession): Pick<ReturnType<typeof createTavernLibrary>, 'archive' | 'metadata' | 'describe'>
    & Partial<Pick<ReturnType<typeof createTavernLibrary>, 'archivalIdentity'>>
}
const PREFIX = 'tavern_card_attachment__'
const TYPES: Readonly<Record<string, string>> = Object.freeze({
  '.png': 'image/png', '.json': 'application/json', '.md': 'text/markdown', '.markdown': 'text/markdown', '.txt': 'text/plain',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
})
interface AttachmentPolicy {
  prefix: string
  types: Readonly<Record<string, string>>
  bytes: number
  sourceKind: string
  defaultName: string
  /** Cards retain per-upload formats even when the archive deduplicates bytes. */
  formatAuthority:'admission'|'archive'
}
const CARD_POLICY: AttachmentPolicy = Object.freeze({prefix: PREFIX, types: TYPES,
  bytes: CARD_LIMITS.bytes, sourceKind: 'native-attachment-import', defaultName: '角色卡',formatAuthority:'admission'})
const MUSIC_POLICY: AttachmentPolicy = Object.freeze({prefix: 'tavern_music_attachment__',
  types: Object.freeze({'.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg',
    '.m4a': 'audio/mp4', '.flac': 'audio/flac', '.webm': 'audio/webm'}),
  bytes: TAVERN_LIBRARY_LIMITS.bytes, sourceKind: 'native-music-attachment-import', defaultName: '音乐',formatAuthority:'archive'})
// Factories sharing a Host table also share admission serialization. Separate
// processes must retain the Host's single-writer contract; this is not a lease.
const locks = new WeakMap<object, Map<string, Promise<unknown>>>()

function fail(message: string): never {throw new Error(`角色卡附件：${message}`)}
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('记录或参数无效')
  return value as Record<string, unknown>
}
function identifier(value: unknown, field: string): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(value)) fail(`${field} 无效`)
  return value
}
function selectorOf(value: unknown): CardAttachmentSelector {
  const source = object(value)
  if (Object.keys(source).length !== 1 || !Object.hasOwn(source, 'receiptId')) fail('selector 仅接受 receiptId')
  return {receiptId: identifier(source.receiptId, 'receiptId')}
}
function fileOf(value: unknown, policy: AttachmentPolicy): NativeFileRef {
  const source = object(value)
  if (Object.keys(source).length !== 3 || !['attachmentId', 'name', 'bytes'].every(key => Object.hasOwn(source, key))) {
    fail('原生文件引用字段无效')
  }
  const {attachmentId, name, bytes} = source
  if (typeof attachmentId !== 'string' || !/^sha256:[a-f0-9]{64}$/.test(attachmentId)) fail('原件 SHA-256 无效')
  if (typeof name !== 'string' || !name || name.trim() !== name || /[\x00-\x1f\x7f<>:"/\\|?*]/.test(name)
    || /[. ]$/.test(name) || /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(name)
    || Buffer.byteLength(name, 'utf8') > 255 || !policy.types[extname(name).toLowerCase()]) {
    fail('原件名称或扩展名无效')
  }
  if (!Number.isSafeInteger(bytes) || Number(bytes) < 1 || Number(bytes) > policy.bytes) fail('原件大小超出限制')
  return Object.freeze({attachmentId, name, bytes: Number(bytes)})
}
function agentOf(value: unknown, session: CardWorkflowSession): CardAttachmentAgent {
  const agent = object(value)
  const owned = object(agent.session)
  if (owned.id !== session.id || (owned.header && object(owned.header).origin === 'subagent')) {
    fail('附件 Agent 与会话不一致')
  }
  object(agent.ctx)
  // Preserve the actual Agent object: FileUploads checks scopeOf(agent.ctx).
  return value as CardAttachmentAgent
}
function authorizationOf(row: Pick<AdmissionFields, 'sessionId' | 'requestId' | 'workspaceRoot' | 'workspaceHash' | 'file'>
  & ({schemaVersion:1;receiptId:string} | {schemaVersion:2;chatProof:ChatCardProof})): string {
  const identity = row.schemaVersion === 1 ? row.receiptId : row.chatProof.proofSha256
  return sha256(JSON.stringify([row.schemaVersion, row.sessionId, row.requestId, row.workspaceRoot,
    row.workspaceHash, identity, row.file.attachmentId, row.file.name, row.file.bytes]))
}
function sourceOf(row: Admission, policy: AttachmentPolicy): Record<string, string> {
  if (row.schemaVersion === 2) return {sessionId:row.sessionId,kind:'native-chat-attachment-import',requestId:row.requestId,
    attachmentId:row.file.attachmentId,intentMessageId:row.chatProof.intent.messageId,
    sourceMessageId:row.chatProof.source.messageId,proofSha256:row.chatProof.proofSha256}
  return {sessionId: row.sessionId, kind: policy.sourceKind, requestId: row.requestId,
    receiptId: row.receiptId, attachmentId: row.file.attachmentId}
}
function archiveName(file: NativeFileRef, policy: AttachmentPolicy): string {
  const extension = extname(file.name).toLowerCase()
  const stem = file.name.slice(0, -extension.length).normalize('NFC').slice(0, 150)
    .replace(/[\uD800-\uDBFF]$/, '').trim().replace(/[. ]+$/, '')
  return safeLibraryName(`${stem || policy.defaultName}${extension}`)
}
function admissionOf(value: unknown, expected: {
  sessionId: string; requestId: string; workspaceRoot: string; workspaceHash: string; receiptId?: string
}, policy: AttachmentPolicy, chatProof?: ChatCardProof): Admission {
  const record = object(value)
  const fields = ['schemaVersion', 'sessionId', 'requestId', 'workspaceRoot', 'workspaceHash',
    chatProof ? 'chatProof' : 'receiptId', 'file', 'authorizationSha256', 'state', 'resourceId']
  if (Object.keys(record).some(key => !fields.includes(key)) || record.schemaVersion !== (chatProof ? 2 : 1)
    || !['admitted', 'archived'].includes(String(record.state))) fail('准入记录版本或状态损坏')
  for (const [field, value] of Object.entries(expected)) {
    if (record[field] !== value) fail('requestId 已绑定不同会话、工作区或 receipt')
  }
  const file = fileOf(record.file, policy)
  if (chatProof) {
    const stored = validateChatCardProof(record.chatProof)
    if (stored.sessionId !== expected.sessionId || stored.requestId !== expected.requestId
      || recordSha256(stored) !== recordSha256(chatProof) || recordSha256(file) !== recordSha256(chatProof.file)) {
      fail('聊天来源与不可变授权不匹配')
    }
  }
  const row = {...record, file} as unknown as Admission
  if (typeof row.authorizationSha256 !== 'string' || row.authorizationSha256 !== authorizationOf(row)) {
    fail('不可变附件授权记录损坏')
  }
  const resourceId = libraryStableId(row.workspaceHash, file.attachmentId.slice(7))
  if (row.state === 'archived' ? row.resourceId !== resourceId : Object.hasOwn(row, 'resourceId')) {
    fail('归档资源身份损坏')
  }
  return row
}
async function serialized<Result>(table: object, key: string, work: () => Promise<Result>): Promise<Result> {
  let running = locks.get(table)
  if (!running) {running = new Map(); locks.set(table, running)}
  const prior = running.get(key) ?? Promise.resolve()
  const next = prior.catch(() => {}).then(work)
  running.set(key, next)
  try {return await next} finally {if (running.get(key) === next) running.delete(key)}
}

/** Authorize native bytes once, archive them, and leave activation to the existing workflow. */
function createAttachmentSources({T, libraryFor, fileUploads, attachments}: Dependencies, policy: AttachmentPolicy) {
  async function materializeSource(session: CardWorkflowSession, actualAgent: unknown,
    selector: unknown, requestedId: unknown, chat?: {proof:ChatCardProof;assertCurrent():void}):
    Promise<{sourceFile: string; resourceId: string}> {
    const receiptId = chat ? undefined : selectorOf(selector).receiptId
    const requestId = identifier(requestedId, 'requestId')
    if (typeof session.id !== 'string' || !session.id || session.id.length > 1024 || /[\x00-\x1f\x7f]/.test(session.id)) {
      fail('会话身份无效')
    }
    const agent = agentOf(actualAgent, session)
    // The owning plugin declares these services in inject, so Cordis owns their
    // lifecycle. Only attachment requests need these capabilities; AgentLoop
    // ctx is used solely by the provider to verify the actual Agent's scope.
    if ((!chat && typeof object(fileUploads).resolve !== 'function') || typeof object(attachments).readFileStream !== 'function') {
      fail('当前插件缺少原生文件服务')
    }
    const workspaceRoot = realpathSync(session.header.cwd)
    const workspaceHash = sha256(workspaceRoot)
    const expected = {sessionId: session.id, requestId, workspaceRoot, workspaceHash,
      ...(receiptId === undefined ? {} : {receiptId})}
    // The key deliberately excludes cwd: a changed workspace must conflict with
    // the existing authorization instead of silently creating another source.
    const key = `${policy.prefix}${sha256(JSON.stringify([session.id, requestId]))}`
    return serialized(T.branch, key, async () => {
      const assertContext = () => {
        chat?.assertCurrent()
        const ownedCwd = agent.session.header?.cwd
        if (agent.session.id !== expected.sessionId || session.id !== expected.sessionId
          || realpathSync(session.header.cwd) !== workspaceRoot || typeof ownedCwd !== 'string'
          || realpathSync(ownedCwd) !== workspaceRoot) fail('读取期间会话或工作区已变化')
      }
      assertContext()
      let row: Admission
      const previous = T.branch.get(key)
      if (previous !== undefined && previous !== null) row = admissionOf(previous, expected, policy, chat?.proof)
      else {
        const resolved = chat ? chat.proof.file : fileUploads.resolve(agent, receiptId!)
        // Only the absence of both this durable admission and its Host receipt
        // authorizes the panel to replace the pending request.
        if (resolved === undefined) throw new UploadReceiptUnavailable()
        if ('type' in resolved && resolved.type !== 'file') fail('上传回执没有指向原件文件')
        const file = fileOf('type' in resolved ? resolved.attachment : resolved, policy)
        const identity = chat ? {schemaVersion:2 as const,...expected,file,chatProof:chat.proof}
          : {schemaVersion:1 as const,...expected,file,receiptId:receiptId!}
        row = {...identity, authorizationSha256: authorizationOf(identity), state: 'admitted'}
        // Persist exact server-authorized ref before the volatile receipt can die.
        // No archive or activation is allowed if this write fails.
        await T.branch.put(key, structuredClone(row))
        assertContext()
      }
      const library = libraryFor(session)
      const verifiedResult = (resourceId: string) => {
        assertContext()
        const metadata = library.metadata(resourceId)
        const extension = extname(row.file.name).toLowerCase()
        const pathPart = relative(join(workspaceRoot, 'tavern-library', 'objects'), metadata.path)
        const source = sourceOf(row, policy)
        const sources = metadata.sources ?? [metadata.source]
        if (metadata.id !== libraryStableId(workspaceHash, row.file.attachmentId.slice(7))
          || metadata.workspaceHash !== workspaceHash || metadata.fullSha256 !== row.file.attachmentId.slice(7)
          || metadata.bytes !== row.file.bytes
          || (policy.formatAuthority==='archive'&&(metadata.type !== policy.types[extension]
            || extname(metadata.path).toLowerCase() !== extension))
          || isAbsolute(pathPart)
          || pathPart === '..' || pathPart.startsWith(`..${sep}`)
          || !sources.some(item => Object.entries(source).every(([key, value]) => item[key] === value))) {
          fail('资源库原件或来源身份不匹配')
        }
        return {sourceFile: metadata.path, resourceId}
      }
      if (row.state === 'archived') return verifiedResult(row.resourceId!)
      const chunks: Buffer[] = []
      const digest = createHash('sha256')
      let count = 0
      // Native provider verifies only after its final yield. A thrown EOF check
      // must reject this entire source, even when every byte was already seen.
      for await (const chunk of attachments.readFileStream(row.file)) {
        if (!(chunk instanceof Uint8Array)) fail('原件读取流不是字节')
        count += chunk.byteLength
        if (count > policy.bytes || count > row.file.bytes) fail('原件读取大小超出限制或授权值')
        const copy = Buffer.from(chunk)
        chunks.push(copy)
        digest.update(copy)
      }
      assertContext()
      if (count !== row.file.bytes || digest.digest('hex') !== row.file.attachmentId.slice(7)) {
        fail('原件完整 SHA-256 或大小不匹配')
      }
      const reread = admissionOf(T.branch.get(key), expected, policy, chat?.proof)
      if (reread.authorizationSha256 !== row.authorizationSha256 || reread.state !== 'admitted') fail('准入记录在读取期间变化')
      const resource = await library.archive({name: archiveName(row.file, policy), type: policy.types[extname(row.file.name).toLowerCase()],
        bytes: Buffer.concat(chunks, count), source: sourceOf(row, policy)})
      // If this final write fails, the same source is safely re-archived and
      // deduplicated on retry; an archive receipt is never card activation.
      const result = verifiedResult(resource.id)
      await T.branch.put(key, {...row, state: 'archived', resourceId: resource.id})
      assertContext()
      return result
    })
  }
  async function materialize(session: CardWorkflowSession, actualAgent: unknown, selector: unknown, requestedId: unknown) {
    return materializeSource(session,actualAgent,selector,requestedId)
  }
  async function materializeChat(session: CardWorkflowSession, actualAgent: unknown, value: unknown, assertCurrent: () => void) {
    const proof = validateChatCardProof(value)
    if (proof.sessionId !== session.id || typeof assertCurrent !== 'function') fail('聊天来源不属于当前会话')
    return materializeSource(session,actualAgent,null,proof.requestId,{proof,assertCurrent})
  }
  function readChatProof(session: CardWorkflowSession, requestId: string) {
    identifier(requestId,'requestId')
    const key = `${policy.prefix}${sha256(JSON.stringify([session.id,requestId]))}`
    const value = T.branch.get(key)
    if (value === undefined || value === null) return null
    if (object(value).schemaVersion !== 2) return null
    const proof = validateChatCardProof(object(value).chatProof)
    const workspaceRoot = realpathSync(session.header.cwd)
    const row = admissionOf(value,{sessionId:session.id,requestId,workspaceRoot,workspaceHash:sha256(workspaceRoot)},policy,proof)
    if (row.schemaVersion !== 2) return null
    return structuredClone(row.chatProof)
  }
  /** Historical admission identity, independent of volatile receipts and Agents.
   * The actual byte reader still owns content integrity and current activation. */
  function readOriginalFile(session:CardWorkflowSession,requestId:string):ArchivedOriginalFile|null {
    identifier(requestId,'requestId')
    const key=`${policy.prefix}${sha256(JSON.stringify([session.id,requestId]))}`
    const value=T.branch.get(key)
    if(value===undefined||value===null)return null
    const raw=object(value),workspaceRoot=realpathSync(session.header.cwd)
    // admissionOf validates the stored proof and its authorization together.
    const proof=raw.schemaVersion===2?raw.chatProof as ChatCardProof:undefined
    const row=admissionOf(value,{sessionId:session.id,requestId,workspaceRoot,workspaceHash:sha256(workspaceRoot),
      ...proof?{}:{receiptId:identifier(raw.receiptId,'receiptId')}},policy,proof)
    if(row.state!=='archived')return null
    const resource=libraryFor(session).describe(row.resourceId!),source=sourceOf(row,policy)
    if(resource.fullSha256!==row.file.attachmentId.slice(7)||resource.bytes!==row.file.bytes
      ||resource.workspaceHash!==row.workspaceHash
      ||(policy.formatAuthority==='archive'&&resource.type!==policy.types[extname(row.file.name).toLowerCase()])
      ||!resource.sources.some(item=>Object.entries(source).every(([key,value])=>item[key]===value))) {
      fail('原件归档与准入身份不匹配')
    }
    return {file:row.file,resourceId:row.resourceId!,sourceFile:resource.path}
  }
  function readChatProvenance(session: CardWorkflowSession, requestId: string) {
    const proof = readChatProof(session,requestId)
    if (!proof) return null
    const key = `${policy.prefix}${sha256(JSON.stringify([session.id,requestId]))}`
    const row = object(T.branch.get(key)) as unknown as ChatAdmission
    if (row.state !== 'archived') return null
    const library = libraryFor(session)
    const metadata = library.archivalIdentity?.(row.resourceId!) ?? library.metadata(row.resourceId!)
    const source = sourceOf(row, policy)
    const sources = metadata.sources
    if (metadata.fullSha256 !== proof.file.attachmentId.slice(7) || metadata.bytes !== proof.file.bytes
      || metadata.workspaceHash !== row.workspaceHash
      || (policy.formatAuthority==='archive'&&metadata.type !== policy.types[extname(row.file.name).toLowerCase()])
      || metadata.id !== libraryStableId(row.workspaceHash,proof.file.attachmentId.slice(7))
      || !sources.some(item => Object.entries(source).every(([key,value]) => item[key] === value))) fail('聊天原件归档已变化')
    // This identifies a historic admission. Core must separately check the current
    // job/active import/opening readiness before exposing a selectable opening.
    return chatCardProjection(row.chatProof)
  }
  return {materialize,materializeChat,readChatProof,readChatProvenance,readOriginalFile}
}

export function createCardAttachmentSources(dependencies: Dependencies) {
  return createAttachmentSources(dependencies, CARD_POLICY)
}

/** Explicit native audio uploads only; no card activation or chat discovery. */
export function createMusicAttachmentSources(dependencies: Dependencies) {
  const {materialize} = createAttachmentSources(dependencies, MUSIC_POLICY)
  return {materialize}
}
