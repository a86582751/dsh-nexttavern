// Canonical TypeScript source for the Tavern resource archive.
// Project-owned Tavern resource archive. It never exposes a filesystem path as an API.
import {recordsAtPrefix} from './roleplay-storage.js'
import { createHash, randomUUID } from 'node:crypto'
import { setImmediate as yieldToHost } from 'node:timers/promises'
import { constants,
     closeSync,
     fsyncSync,
     fstatSync,
     lstatSync,
     mkdirSync,
     openSync,
     readFileSync,
     readSync,
     realpathSync,
     renameSync,
     statSync,
     unlinkSync,
     writeSync } from 'node:fs'
import { basename, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { resourceErrorMessage, safeLibraryName as safeName,
     safeLibraryType as safeType,
     librarySource as sourceOf,
     createLibraryObjectName,
     libraryContentDisposition as contentDisposition,
     libraryStableId as stableId } from './tavern-library-input.js'
import { libraryRecordKey, libraryPendingKey, librarySourceKey, validatedLibraryObjectName } from './tavern-library-record.js'

export interface TavernResource {
  schemaVersion: 1
  id: string
  workspaceHash: string
  name: string
  type: string
  bytes: number
  fullSha256: string
  objectName: string
  createdAt: string
  verifiedAt: string
  source: Record<string, string>
  sources?: Record<string, string>[]
  [field: string]: unknown
}
export interface PendingResource {
  schemaVersion: 1
  id: string
  state: 'pending'
  resourceId?: string
  name: string
  type: string
  source: Record<string, unknown>
  sources?: Record<string, string>[]
  reason?: string
  [field: string]: unknown
}
export interface LibraryTable {
  get(key: string): unknown
  entries(): Iterable<[string, unknown]>
  entriesPrefix?(prefix:string):Iterable<[string,unknown]>
  put(key: string, value: unknown): unknown | PromiseLike<unknown>
}
export interface CompletedMigration {
  schemaVersion: 1
  id: string
  state: 'completed'
  source: Record<string, unknown>
  resourceId: string
  fullSha256: string
}
export interface ArchiveInput { name: unknown; type: unknown; bytes: unknown; source: unknown; expectedSha256?: unknown }
type ArchiveResult = TavernResource & { deduplicated: boolean }
type MigrationResult = { ok: true; resource: ArchiveResult } | { ok: false; pending: PendingResource }

export const TAVERN_LIBRARY_LIMITS = Object.freeze({ bytes: 20_000_000, nameCodeUnits: 160 })
const RECORD_PREFIX = 'tavern_library_resource__'
const PENDING_PREFIX = 'tavern_library_pending__'
const TEXT_TYPES = new Set(['text/plain', 'text/markdown', 'application/json', 'application/ld+json', 'text/csv'])
const digest = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex')
const copy = <T>(value: T): T => structuredClone(value)
function fail(message: string): never { throw new Error(message) }
const within = (root: string,
     candidate: string): boolean => { const part = relative(root,
     candidate);
     return part !== '..'
    && !part.startsWith(`..${sep}`)
    && !isAbsolute(part) }
const archiveLocks = new Map<string, Promise<unknown>>()
const keyFor = (workspaceHash: string, id: string): string => libraryRecordKey(RECORD_PREFIX, workspaceHash, id)
const sourceKey = (source: Record<string, string>): string => librarySourceKey(source)
const pendingKeyFor = (workspaceHash: string, id: string): string => libraryPendingKey(PENDING_PREFIX, workspaceHash, id)
// Input/path helpers are generated from tavern-library-input.ts.
async function lockArchive<T>(key: string,
     fn: () => PromiseLike<T>): Promise<T> { const prior = archiveLocks.get(key)
    ?? Promise.resolve();
     const next = prior.catch(() => {}).then(fn);
     archiveLocks.set(key,
     next);
     try { return await next } finally { if (archiveLocks.get(key) === next) archiveLocks.delete(key) } }


export function createTavernLibrary({ workspace, table }: { workspace: string; table: LibraryTable }) {
  if (typeof workspace !== 'string'
      || !isAbsolute(workspace)
      || !table
      || typeof table.get !== 'function'
      || typeof table.entries !== 'function'
      || typeof table.put !== 'function') fail('资源库初始化参数无效')
  const requestedRoot = resolve(workspace)
  if (lstatSync(requestedRoot).isSymbolicLink()) fail('工作区不能是符号链接或目录链接')
  const root = realpathSync(requestedRoot)
  if (root !== requestedRoot || !statSync(root).isDirectory()) fail('工作区必须是实际绝对目录')
  const workspaceHash = digest(Buffer.from(root, 'utf8'))
  const recordPrefix = `${RECORD_PREFIX}${workspaceHash}__`
  const pendingPrefix = `${PENDING_PREFIX}${workspaceHash}__`
  const libraryDir = join(root, 'tavern-library')
  const objectDir = join(libraryDir, 'objects')
  const assertDirectory = (path: string): void => {
    const node = lstatSync(path)
    if (node.isSymbolicLink() || !node.isDirectory() || realpathSync(path) !== path || !within(root, path)) {
      fail('资源库目录不能是符号链接、目录链接或工作区外路径')
    }
  }
  mkdirSync(libraryDir, { recursive: true })
  assertDirectory(libraryDir)
  mkdirSync(objectDir, { recursive: true })
  assertDirectory(objectDir)
  const ensureDirectories = () => { assertDirectory(libraryDir); assertDirectory(objectDir) }

  type IndexedResource = {key:string;record:TavernResource}
  const records = (typePrefix?: string) => {
    const result: IndexedResource[] = []
    for (const [key, raw] of recordsAtPrefix(table,recordPrefix)) {
      const record = raw as TavernResource | null | undefined
      if (record?.schemaVersion === 1 && (!typePrefix || record.type.startsWith(typePrefix))) result.push({key,record})
    }
    result.sort((left, right) => left.key.localeCompare(right.key, 'en'))
    return result
  }
  const pendingRecords = () => {
    const result: PendingResource[] = []
    for (const [, raw] of recordsAtPrefix(table,pendingPrefix)) {
      const value = raw as PendingResource | null | undefined
      if (value?.schemaVersion === 1 && value.state === 'pending') result.push(copy(value))
    }
    return result
  }
  const failedResource = (record: TavernResource, error: unknown): PendingResource => copy<PendingResource>({
    schemaVersion: 1, id: `resource-${record.id}`, resourceId: record.id,
    state: 'pending', name: record.name, type: record.type,
    source: record.source, sources: record.sources ?? [record.source], reason: resourceErrorMessage(error),
  })
  const resourceKey = (id: unknown) => {
    if (typeof id !== 'string' || !/^[a-f0-9]{64}$/i.test(id)) fail('资源 ID 无效')
    return keyFor(workspaceHash,id)
  }
  const recordFor = (id: unknown): TavernResource => {
    const record = table.get(resourceKey(id)) as TavernResource | null | undefined
    if (!record || record.schemaVersion !== 1 || record.id !== id) fail('资源不存在')
    // The whole record is detached here, including its provenance list.
    return copy(record)
  }
  const objectPath = (record: TavernResource): string => {
    const objectName = validatedLibraryObjectName(record, safeName, createLibraryObjectName)
    if (basename(objectName) !== objectName) fail('资源记录损坏')
    const path = join(objectDir, objectName)
    if (!within(objectDir, path)) fail('资源对象路径越界')
    return path
  }
  // Browsing needs a digest, not another whole buffer per file. Preview
  // and download consume the original bytes on this same checked descriptor.
  function verify(record:TavernResource):{path:string;modifiedAt:string;bytes:Buffer}
  function verify(record:TavernResource,block:Buffer):{path:string;modifiedAt:string}
  function verify(record:TavernResource,block?:Buffer) {
    ensureDirectories()
    const path = objectPath(record)
    const node = lstatSync(path)
    if (node.isSymbolicLink() || !node.isFile() || node.size !== record.bytes ||
        node.size < 1 || node.size > TAVERN_LIBRARY_LIMITS.bytes || realpathSync(path) !== path) {
      fail('资源文件缺失或不安全')
    }
    const fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
    try {
      const opened = fstatSync(fd)
      if (!opened.isFile() || opened.size !== record.bytes || opened.dev !== node.dev || opened.ino !== node.ino) {
        fail('资源文件在读取前改变')
      }
      const hash=createHash('sha256')
      let size=0,bytes:Buffer|undefined
      if(block) {
        while(size<record.bytes) {
          const count=readSync(fd,block,0,block.length,null)
          if(!count)break
          hash.update(block.subarray(0,count))
          size+=count
        }
      } else {
        bytes=readFileSync(fd)
        size=bytes.length
        hash.update(bytes)
      }
      if(size!==record.bytes||hash.digest('hex')!==record.fullSha256)fail('资源文件已损坏')
      return { path, bytes, modifiedAt: opened.mtime.toISOString() }
    } finally { closeSync(fd) }
  }
  const writeObject = (path: string, bytes: Uint8Array, hash: string): void => {
    ensureDirectories()
    if (bytes.length < 1 || bytes.length > TAVERN_LIBRARY_LIMITS.bytes) fail('资源大小超出限制')
    try {
      const existing = lstatSync(path)
      if (existing.isSymbolicLink()
          || !existing.isFile()
          || existing.size !== bytes.length
          || realpathSync(path) !== path
          || !within(objectDir, path)
          || digest(readFileSync(path)) !== hash) fail('同名资源对象冲突或已损坏')
      return
    } catch (error) {
      if ((error as NodeJS.ErrnoException | null)?.code !== 'ENOENT') throw error
    }
    const temporary = join(objectDir, `.${hash}.${process.pid}.${randomUUID()}.tmp`)
    let fd: number | undefined
    try {
      fd = openSync(temporary, constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY | (constants.O_NOFOLLOW ?? 0), 0o600)
      let offset = 0
      while (offset < bytes.length) offset += writeSync(fd, bytes, offset, bytes.length - offset)
      fsyncSync(fd); closeSync(fd); fd = undefined
      ensureDirectories()
      if (lstatSync(temporary).isSymbolicLink() || realpathSync(objectDir) !== objectDir) fail('资源暂存文件不安全')
      renameSync(temporary, path)
      const directoryFd = openSync(objectDir, constants.O_RDONLY)
      try { try { fsyncSync(directoryFd) } catch (error) { if (process.platform !== 'win32'
          || !['EPERM',
           'EINVAL'].includes((error as NodeJS.ErrnoException | null)?.code
          ?? '')) throw error } } finally { closeSync(directoryFd) }
      const reread = readFileSync(path)
      if (reread.length !== bytes.length || digest(reread) !== hash) fail('资源写入复核失败')
    } finally {
      if (fd !== undefined) closeSync(fd)
      try { unlinkSync(temporary) } catch (error) { if ((error as NodeJS.ErrnoException | null)?.code !== 'ENOENT') throw error }
    }
  }

  async function archive({ name, type, bytes, source, expectedSha256 }: ArchiveInput): Promise<ArchiveResult> {
    const cleanName = safeName(name), cleanType = safeType(type), cleanSource = sourceOf(source)
    if (!Buffer.isBuffer(bytes) && !(bytes instanceof Uint8Array)) fail('资源内容必须是字节')
    const body = Buffer.from(bytes)
    if (!body.length || body.length > TAVERN_LIBRARY_LIMITS.bytes) fail('资源大小超出限制')
    const fullSha256 = digest(body)
    if (expectedSha256 !== undefined && expectedSha256 !== fullSha256) fail('资源内容与原始记录的摘要不匹配')
    const id = stableId(workspaceHash, fullSha256)
    return lockArchive(`${workspaceHash}:${fullSha256}`, async () => {
      const existing = table.get(keyFor(workspaceHash, id)) as TavernResource | null | undefined
      if (existing) {
        const verified = copy(existing); verify(verified)
        const sources = Array.isArray(verified.sources) ? verified.sources.map(sourceOf) : [sourceOf(verified.source)]
        if (!sources.some(item => sourceKey(item) === sourceKey(cleanSource))) {
          const merged = { ...verified, sources: [...sources, cleanSource] }
          await table.put(keyFor(workspaceHash, id), copy(merged))
          return { ...merged, deduplicated: true }
        }
        return { ...verified, sources, deduplicated: true }
      }
      const objectName = createLibraryObjectName(fullSha256, cleanName)
      writeObject(join(objectDir, objectName), body, fullSha256)
      const now = new Date().toISOString()
      const record: TavernResource = { schemaVersion: 1,
           id,
           workspaceHash,
           name: cleanName,
           type: cleanType,
           bytes: body.length,
           fullSha256,
           objectName,
           createdAt: now,
           verifiedAt: now,
           source: cleanSource,
           sources: [cleanSource] }
      await table.put(keyFor(workspaceHash, id), copy(record))
      return { ...record, deduplicated: false }
    })
  }
  function metadataOf(record: TavernResource, { path, modifiedAt }: ReturnType<typeof verify>) {
    return { ...record, sources: record.sources ?? [record.source], path, modifiedAt, sha256: record.fullSha256 }
  }
  function metadata(id: unknown) {
    const record = recordFor(id)
    return metadataOf(record, verify(record))
  }
  /** Archive metadata only. Callers reading/importing bytes retain their own
   * integrity boundary; describing a filename must not reread the whole file. */
  function describe(id:unknown) {
    const record=recordFor(id)
    return {...record,path:objectPath(record),sha256:record.fullSha256,
      sources:record.sources??[record.source]}
  }
  /** Historical archive identity only. Polling this record must not reread a
   * large original; metadata/read/download still verify the complete file, and
   * import/opening transactions own current integrity and readiness checks. */
  function archivalIdentity(id: unknown) {
    const record = recordFor(id)
    return {id:record.id,workspaceHash:record.workspaceHash,type:record.type,
      bytes:record.bytes,fullSha256:record.fullSha256,
      sources:record.sources ?? [record.source]}
  }
  function listing(view:'all'|'resources'|'pending') {
    const resources: ReturnType<typeof metadata>[] = []
    const pending = view==='resources' ? [] : pendingRecords()
    let block:Buffer|undefined
    function inspect({key,record}:IndexedResource) {
      try {
        // Enumeration already supplies the indexed value. Preserve the ID
        // binding of recordFor without looking it up again under a second key.
        if(resourceKey(record.id)!==key)fail('资源不存在')
        const checked=verify(record,block??=Buffer.allocUnsafe(256*1024))
        if(view!=='pending')resources.push(metadataOf(copy(record),checked))
      } catch(error) {
        if(view!=='resources')pending.push(failedResource(record,error))
      }
    }
    function result() {
      pending.sort((a,b)=>a.id.localeCompare(b.id,'en'))
      return {resources,pending}
    }
    return {inspect,result}
  }
  function collect(view:'all'|'resources'|'pending') {
    const scan=listing(view)
    for(const record of records())scan.inspect(record)
    return scan.result()
  }
  const list=()=>collect('resources').resources
  const pending=()=>collect('pending').pending
  const listWithPending=()=>collect('all')
  // Desktop requests share the integrity and ordering rules of the sync API.
  // Let pending Host work run between objects, never while holding a file open.
  async function browse(kind?:'audio') {
    const scan=listing(kind?'resources':'all')
    for(const record of records(kind?'audio/':undefined)) {
      await yieldToHost()
      scan.inspect(record)
    }
    return scan.result()
  }
  const isText = (record: TavernResource) => TEXT_TYPES.has(record.type.split(';', 1)[0] ?? '')
  function decodedText(bytes: Buffer) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes) }
    catch { return undefined }
  }
  function readTextBytes(id: unknown) {
    const record = recordFor(id)
    if (!isText(record)) fail('该资源不是安全文本类型')
    return { record, bytes: verify(record).bytes }
  }
  function read(id: unknown) {
    const { record, bytes } = readTextBytes(id)
    const text = decodedText(bytes) ?? fail('资源文本不是有效 UTF-8')
    return { ...record, text }
  }
  function preview(id: unknown) {
    const record = recordFor(id)
    const file = verify(record)
    // A binary or non-UTF-8 resource still has valid metadata. Only a PNG
    // card needs its bytes handed to the format reader, never to JSON.
    return {
      resource: metadataOf(record, file),
      text: isText(record) ? decodedText(file.bytes) : undefined,
      png: record.type === 'image/png' ? file.bytes : undefined,
    }
  }
  function openDownload(id: unknown): Response {
    const record = recordFor(id)
    const { bytes } = verify(record)
    const stream = new ReadableStream<Uint8Array>({start(controller) {
      controller.enqueue(bytes)
      controller.close()
    }})
    return new Response(stream, { headers: {
      'content-type': record.type, 'content-length': String(record.bytes), 'content-disposition': contentDisposition(record.name),
      'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff', 'etag': `"${record.fullSha256}"`,
    } })
  }
  function completeMigration(id: string, source: Record<string, unknown>, resource: TavernResource) {
    const completed: CompletedMigration = { schemaVersion: 1, id, state: 'completed', source,
      resourceId: resource.id, fullSha256: resource.fullSha256 }
    return table.put(pendingKeyFor(workspaceHash, id), completed)
  }
  // This is historical identity. The list, download or publishing caller
  // verifies the current object, even when the workspace copy is gone.
  async function priorArchive(id: string, source: Record<string, string>, hash: unknown): Promise<string | undefined> {
    if (typeof hash !== 'string') return
    const saved = table.get(pendingKeyFor(workspaceHash, id)) as CompletedMigration | PendingResource | undefined
    if (saved?.state === 'completed' && saved.fullSha256 === hash && saved.source.sessionId === source.sessionId) {
      const row = table.get(keyFor(workspaceHash, saved.resourceId)) as TavernResource | undefined
      if (row?.fullSha256 === hash) return row.id
    }
    // The producer may have archived the bytes directly before the first
    // browse. A deduplicated object alone cannot establish this provenance.
    const row = table.get(keyFor(workspaceHash, stableId(workspaceHash, hash))) as TavernResource | undefined
    if (row?.fullSha256 !== hash) return
    const fields = Object.entries(source)
    if (!(row.sources ?? [row.source]).some(item => fields.every(([key, value]) => item[key] === value))) return
    if (saved?.state === 'pending') await completeMigration(id, { ...source, sha256: hash, migrationId: id }, row)
    return row.id
  }
  async function migrate(raw: unknown): Promise<MigrationResult> {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) fail('迁移记录无效')
    const input = raw as Record<string, unknown>
    const id = typeof input.id === 'string' && input.id ? input.id : randomUUID()
    const source: Record<string, unknown> = { ...(input.source && typeof input.source === 'object' ? input.source : {}), migrationId: id }
    let bytes: Buffer
    try {
      // Preserve Node's existing overload dispatch (string, array, buffer and
      // ArrayBuffer); invalid values must still enter the pending recovery path.
      if (input.bytes !== undefined) bytes = Buffer.from(input.bytes as Parameters<typeof Buffer.from>[0])
      else if (typeof input.path === 'string') {
        if (!input.path || !isAbsolute(input.path)) fail('迁移路径必须是工作区内绝对路径')
        const path = resolve(input.path)
        if (!within(root, path)) fail('迁移路径不安全')
        const info = lstatSync(path)
        if (info.isSymbolicLink() || realpathSync(path) !== path) fail('迁移路径不安全')
        if (!info.isFile() || info.size < 1 || info.size > TAVERN_LIBRARY_LIMITS.bytes) fail('迁移文件缺失或大小超限')
        bytes = readFileSync(path)
      } else fail('迁移必须提供明确 bytes 或受约束路径')
      const result = await archive({ name: input.name, type: input.type, bytes, source, expectedSha256: source.sha256 })
      await completeMigration(id, source, result)
      return { ok: true, resource: result }
    } catch (error) {
      const pendingRecord: PendingResource = { schemaVersion: 1,
           id,
           state: 'pending',
           source,
           name: typeof input.name === 'string' ? input.name : '',
           type: typeof input.type === 'string' ? input.type : '',
           reason: resourceErrorMessage(error) }
      // A missing or edited source is retried on every visit. Publish only
      // changes to the diagnostic, so a refresh cannot wake its own listeners.
      const key = pendingKeyFor(workspaceHash, id)
      const prior = table.get(key) as PendingResource | CompletedMigration | undefined
      if (prior?.state !== 'pending' || prior.name !== pendingRecord.name || prior.type !== pendingRecord.type ||
          prior.reason !== pendingRecord.reason || librarySourceKey(prior.source) !== librarySourceKey(source)) {
        await table.put(key, pendingRecord)
      }
      return { ok: false, pending: pendingRecord }
    }
  }
  return Object.freeze({ archive, list, listWithPending, browse, metadata, describe, archivalIdentity, read, readTextBytes, preview,
    openDownload, priorArchive, migrate, pending })
}
