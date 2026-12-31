import {extname,isAbsolute,relative} from 'node:path'
import {recordSha256} from './roleplay-data.js'
import {CARD_LIMITS} from './tavern-card.js'
import type {ImportExec, ImportSession} from './roleplay-import-types.js'
import type {NativeFileRef, createCardAttachmentSources} from './roleplay-card-attachment.js'

/** Natural filename selection only; native references never come from tool arguments. */
export interface ChatCardSelector {name?: string}
interface ChatCardOccurrence {sourceSeq:number;attachmentIndex:number}
export interface ChatCardPathAlias extends ChatCardOccurrence {name:string}
export interface ChatCardNativeMessage {
  seq: number
  /** Actual native turn owning this user event, derived by Core from its event range. */
  turn: number
  originalMessage: unknown
  currentMessage: unknown
}
/** Core constructs this from the actual Agent's observed, visible native messages.
 * It must bind the executing call and current intent, rather than accepting a client DTO. */
export interface ChatCardNativeContext {
  sessionId: string
  inheritedEventCount: number
  turn: number
  call: {id: string; turn: number; name: 'rp_card_import_begin'}
  intent: ChatCardNativeMessage
  messages: readonly ChatCardNativeMessage[]
}
export interface ChatCardMessageIdentity {seq: number; turn: number; messageId: string; messageSha256: string}
export interface ChatCardNativeMessages {
  sessionId: string
  inheritedEventCount: number
  messages: readonly ChatCardNativeMessage[]
}
export interface ChatCardProof {
  schemaVersion: 1
  channel: 'chat-attachment'
  sessionId: string
  requestId: string
  intent: ChatCardMessageIdentity
  source: ChatCardMessageIdentity
  attachmentIndex: number
  file: NativeFileRef
  proofSha256: string
}
/** Safe response metadata; complete author content and physical paths are excluded. */
export interface ChatCardImportProjection {
  channel: 'chat-attachment'
  requestId: string
  intentMessageId: string
  sourceMessageId: string
  sourceMessageSeq: number
  sourceSha256: string
}
export interface ChatCardSourceResult {
  sourceFile: string
  resourceId: string
  requestId: string
  cardImport: ChatCardImportProjection
}
export interface ChatCardSourceDependencies {
  sources: Pick<ReturnType<typeof createCardAttachmentSources>, 'materializeChat' | 'readChatProof'>
  readNativeContext(session: ImportSession, exec: ImportExec): ChatCardNativeContext
  /** Same actual observed surface reader, without requiring a currently executing call. */
  readNativeMessages(session: ImportSession): ChatCardNativeMessages
}
type JsonRecord = Record<string, unknown>
const hashPattern = /^[a-f0-9]{64}$/
const fileTypes = new Set(['.png','.json','.md','.markdown','.txt','.docx'])
function fail(code: string): never {throw new Error(`聊天角色卡：${code}`)}
function object(value: unknown): JsonRecord {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('消息或来源记录无效')
  return value as JsonRecord
}
function exact(value: JsonRecord, keys: readonly string[]) {
  if (Object.keys(value).length !== keys.length || keys.some(key => !Object.hasOwn(value,key))) fail('来源字段无效')
}
function id(value: unknown): string {
  if (typeof value !== 'string' || !value || value.length > 256 || /[\x00-\x1f\x7f]/.test(value)) fail('消息身份无效')
  return value
}
function seq(value: unknown): number {
  if (!Number.isSafeInteger(value) || Number(value) < 0) fail('消息游标无效')
  return Number(value)
}
export function chatCardSelector(value: unknown): ChatCardSelector {
  const selector = object(value)
  if (Object.keys(selector).some(key => key !== 'name')) fail('附件仅接受自然文件名选择')
  if (selector.name === undefined) return {}
  if (typeof selector.name !== 'string' || !selector.name.trim() || selector.name !== selector.name.trim()
    || Buffer.byteLength(selector.name,'utf8') > 255 || /[\x00-\x1f\x7f/\\]/.test(selector.name)) fail('附件名称无效')
  return {name:selector.name}
}
function file(value: unknown): NativeFileRef {
  const ref = object(value)
  exact(ref,['attachmentId','name','bytes'])
  if (typeof ref.attachmentId !== 'string' || !/^sha256:[a-f0-9]{64}$/.test(ref.attachmentId)) fail('原件哈希无效')
  if (typeof ref.name !== 'string' || !ref.name.trim() || ref.name !== ref.name.trim()
    || /[\x00-\x1f\x7f<>:"/\\|?*]/.test(ref.name) || /[. ]$/.test(ref.name)
    || /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(ref.name)
    || Buffer.byteLength(ref.name,'utf8') > 255 || !fileTypes.has(extname(ref.name).toLowerCase())) fail('原件类型或名称无效')
  if (!Number.isSafeInteger(ref.bytes) || Number(ref.bytes) < 1 || Number(ref.bytes) > CARD_LIMITS.bytes) fail('原件大小超限')
  return {attachmentId:ref.attachmentId,name:ref.name,bytes:Number(ref.bytes)}
}
/** A model may echo the Host's attachment path. It can only identify an
 * original file on the current player's message, never grant filesystem access. */
export function chatCardPathAlias(intent:ChatCardNativeMessage,path:string,
  fileHostPath:(ref:NativeFileRef)=>string|undefined):ChatCardPathAlias|undefined {
  if(!isAbsolute(path))return
  const content=object(intent.originalMessage).content
  if(!Array.isArray(content))return
  for(const [attachmentIndex,value] of content.entries()) {
    const part=object(value)
    if(part.type!=='file')continue
    const ref=object(part.attachment)
    if(typeof ref.name!=='string'||!fileTypes.has(extname(ref.name).toLowerCase()))continue
    let original:NativeFileRef
    try {original=file(ref)}catch {continue}
    const hostPath=fileHostPath(original)
    if(hostPath&&isAbsolute(hostPath)&&relative(path,hostPath)==='')
      return {name:original.name,sourceSeq:intent.seq,attachmentIndex}
  }
}
function messageIdentity(value: unknown): ChatCardMessageIdentity {
  const identity = object(value)
  exact(identity,['seq','turn','messageId','messageSha256'])
  if (typeof identity.messageSha256 !== 'string' || !hashPattern.test(identity.messageSha256)) fail('消息哈希无效')
  if (seq(identity.turn) < 1) fail('消息回合无效')
  return {seq:seq(identity.seq),turn:Number(identity.turn),messageId:id(identity.messageId),messageSha256:identity.messageSha256}
}
function requestIdentity(proof: Omit<ChatCardProof,'requestId'|'proofSha256'>): string {
  return `chat-card-${recordSha256(proof)}`
}
/** Revalidate durable metadata before using it for recovery or a server projection. */
export function validateChatCardProof(value: unknown): ChatCardProof {
  const proof = object(value)
  exact(proof,['schemaVersion','channel','sessionId','requestId','intent','source','attachmentIndex','file','proofSha256'])
  if (proof.schemaVersion !== 1 || proof.channel !== 'chat-attachment') fail('来源版本无效')
  const content = {schemaVersion:1 as const,channel:'chat-attachment' as const,sessionId:id(proof.sessionId),
    intent:messageIdentity(proof.intent),source:messageIdentity(proof.source),attachmentIndex:seq(proof.attachmentIndex),file:file(proof.file)}
  if (content.source.seq > content.intent.seq || content.attachmentIndex > 1023
    || proof.requestId !== requestIdentity(content) || proof.proofSha256 !== recordSha256({...content,requestId:proof.requestId})) {
    fail('不可变来源身份无效')
  }
  return {...content,requestId:proof.requestId as string,proofSha256:proof.proofSha256 as string}
}
export function chatCardProjection(value: unknown): ChatCardImportProjection {
  const proof = validateChatCardProof(value)
  return {channel:proof.channel,requestId:proof.requestId,intentMessageId:proof.intent.messageId,
    sourceMessageId:proof.source.messageId,sourceMessageSeq:proof.source.seq,sourceSha256:proof.file.attachmentId.slice(7)}
}
function nativeMessage(row: ChatCardNativeMessage, inherited: number) {
  if (!row || seq(row.seq) < inherited) fail('不能读取继承消息的附件')
  const original = object(row.originalMessage), current = object(row.currentMessage)
  if (recordSha256(original) !== recordSha256(current)) fail('消息已编辑或版本已变化')
  if (current.role !== 'user' || object(current.source).kind !== 'user' || !Array.isArray(current.content)
    || current.content.length > 1024) fail('不是实际玩家消息')
  if (seq(row.turn) < 1) fail('消息回合无效')
  return {identity:{seq:row.seq,turn:row.turn,messageId:id(current.id),messageSha256:recordSha256(current)},content:current.content}
}
function capture(session: ImportSession, exec: ImportExec, context: ChatCardNativeContext,
  selector: ChatCardSelector, occurrence?:ChatCardOccurrence): ChatCardProof {
  if (!exec.agent || exec.agent.session !== session || session.header.origin === 'subagent'
    || Number(exec.agent.options?.subagentDepth) > 0) fail('附件不属于当前主会话')
  if (context.sessionId !== session.id || !Number.isSafeInteger(context.inheritedEventCount)
    || context.inheritedEventCount < 0 || !Number.isSafeInteger(context.turn) || context.turn < 1
    || context.call?.id !== exec.callId || !exec.callId || context.call.name !== 'rp_card_import_begin'
    || context.call.turn !== context.turn || !Array.isArray(context.messages) || context.messages.length > 2048) fail('当前导入调用未证实')
  const intent = nativeMessage(context.intent,context.inheritedEventCount)
  if (context.intent.turn !== context.turn) fail('导入意图不属于当前工具回合')
  if (!intent.content.some(block => object(block).type === 'text' && typeof object(block).text === 'string'
    && String(object(block).text).trim())) fail('上传本身不授权导入，请明确告诉我是否导入')
  const ordered = context.messages.map(row => {
    if (seq(row.seq) < context.inheritedEventCount) fail('可见候选包含继承消息')
    return {row,content:object(row.currentMessage).content}
  })
  if (new Set(ordered.map(item => item.row.seq)).size !== ordered.length) fail('可见消息身份不唯一')
  const latest = ordered.toSorted((a,b) => b.row.seq-a.row.seq)[0]
  if (!latest || recordSha256(nativeMessage(latest.row,context.inheritedEventCount).identity)
    !== recordSha256(intent.identity)) fail('当前导入请求已变化或不可见')
  const attachments = ordered.filter(item => item.row.seq <= intent.identity.seq
    && Array.isArray(item.content) && item.content.some(block => object(block).type === 'file' || object(block).type === 'image'))
    .toSorted((a,b) => b.row.seq-a.row.seq)
  if (!attachments.length) fail('当前会话没有可见原件，请上传角色卡')
  // "This card" stays bound to the latest attachment message, including an
  // ordinary image. An explicit natural filename can select an older owned,
  // visible original; duplicate occurrences remain ambiguous.
  const candidates = occurrence ? attachments.filter(item => item.row.seq === occurrence.sourceSeq)
    : selector.name === undefined ? attachments.slice(0,1) : attachments
  const files = candidates.flatMap(source => (source.content as unknown[]).flatMap((block,index) => {
    const part = object(block)
    return part.type === 'file'&&(!occurrence||index===occurrence.attachmentIndex)
      ? [{source,index,file:object(part.attachment)}] : []
  }))
  const selected = selector.name === undefined ? files : files.filter(item => item.file.name === selector.name)
  if (selected.length !== 1) fail(selected.length ? '存在多个附件，请说明要导入的文件名' : '没有匹配的原件，不能读取图片预览')
  const sourceMessage = nativeMessage(selected[0]!.source.row,context.inheritedEventCount)
  const content = {schemaVersion:1 as const,channel:'chat-attachment' as const,sessionId:session.id,
    intent:intent.identity,source:sourceMessage.identity,attachmentIndex:selected[0]!.index,file:file(selected[0]!.file)}
  const bound = {...content,requestId:requestIdentity(content)}
  return {...bound,proofSha256:recordSha256(bound)}
}
/** No upload, semantic classification, persistence tree or background queue is owned here. */
export function createChatCardSources({sources,readNativeContext,readNativeMessages}: ChatCardSourceDependencies) {
  const current = (session: ImportSession, exec: ImportExec, expected: ChatCardProof): void => {
    exec.signal?.throwIfAborted()
    // Select the same immutable source occurrence, never a path or a newer upload.
    let actual:ChatCardProof
    try {actual = capture(session,exec,readNativeContext(session,exec),{name:expected.file.name},
      {sourceSeq:expected.source.seq,attachmentIndex:expected.attachmentIndex})}
    catch (cause) {
      throw new Error('聊天角色卡：原导入请求或附件已隐藏、编辑或失效',{cause})
    }
    if (recordSha256(actual) !== recordSha256(expected)) fail('导入请求或附件消息已变化')
  }
  function assertCurrent(session: ImportSession, requestId: string): void {
    const proof = sources.readChatProof(session,requestId)
    if (!proof) fail('缺少原聊天附件准入身份')
    const view = readNativeMessages(session)
    if (view.sessionId !== session.id || proof.sessionId !== session.id
      || !Number.isSafeInteger(view.inheritedEventCount) || view.inheritedEventCount < 0
      || !Array.isArray(view.messages) || view.messages.length > 2048) fail('当前消息观察未证实')
    // Later user turns/uploads must not replace the durable intent or source.
    for (const identity of [proof.intent,proof.source]) {
      const matches = view.messages.filter(row => row.seq === identity.seq)
      if (matches.length !== 1 || recordSha256(nativeMessage(matches[0]!,view.inheritedEventCount).identity)
        !== recordSha256(identity)) fail('原导入请求或附件已隐藏、编辑或失效')
    }
    const source = nativeMessage(view.messages.find(row => row.seq === proof.source.seq)!,view.inheritedEventCount)
    const selected = object(source.content[proof.attachmentIndex])
    if (selected.type !== 'file' || recordSha256(file(selected.attachment)) !== recordSha256(proof.file)) fail('原件引用已变化')
  }
  async function resolve(session: ImportSession, exec: ImportExec, selected: unknown,occurrence?:ChatCardOccurrence): Promise<ChatCardSourceResult> {
    const proof = capture(session,exec,readNativeContext(session,exec),chatCardSelector(selected),occurrence)
    const result = await sources.materializeChat(session,exec.agent,proof,() => current(session,exec,proof))
    current(session,exec,proof)
    return {...result,requestId:proof.requestId,cardImport:chatCardProjection(proof)}
  }
  return {resolve,assertCurrent}
}
