import { createHash, randomUUID } from 'node:crypto'
import { mkdirSync, lstatSync, realpathSync, openSync, writeFileSync, closeSync, readFileSync, constants, fsyncSync, linkSync, unlinkSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fenceCardContent } from './tavern-card.js'
import { recordsAtPrefix } from './roleplay-storage.js'
import {
  exportSnapshot, renderOrganizedExport, stableJson, safeHeading, sourceLines,
  type ExportMaterial, type ExportSnapshot, type ExportSection,
} from './card-export-projection.js'

export { exportSnapshot, renderOrganizedExport, stableJson }

type Session = { id: string; header: { cwd: string } }
type Table = {
  get(key: string): unknown
  entries(): Iterable<[string, unknown]>
  entriesPrefix?(prefix: string | readonly string[]): Iterable<[string, unknown]>
  put(key: string, value: unknown): unknown | PromiseLike<unknown>
}
type ExportRecord = ExportSnapshot & { exportId: string; workflowId?: string; workflowGeneration?: unknown; material: ExportMaterial[]; snapshotKey?: string; nextCursor: number | null; lastCursor?: number; reviewComplete: boolean; status: 'reviewing' | 'committing' | 'completed'; createdAt: number; resultHash?: string; sections?: unknown; title?: unknown; preparedAt?: number; file?: string; completedAt?: number }
type ExportControl = Omit<ExportRecord, 'schemaVersion' | 'material' | 'units' | 'text' | 'snapshotKey'> & { schemaVersion: 2; snapshotKey: string }
type ExportStatic = ExportSnapshot & { encoding: 'card-export-static-v1'; material: ExportMaterial[] }
type ToolArgs = Record<string, unknown>
type ToolExec = { agent?: { session?: Session } }
type ToolRun = (session: Session, args: ToolArgs) => unknown | PromiseLike<unknown>
type SimpleTool = (name: string, description: string, parameters: unknown, execute: (args: ToolArgs, exec: ToolExec) => unknown) => unknown
type Context = { effect: (work: () => unknown, description?: string) => unknown; tools: { register: (tool: unknown) => unknown } }
type Options = {
  simpleTool: SimpleTool
  sessionOf: (exec: ToolExec) => Session | PromiseLike<Session>
  table: Table
  collect: (session: Session) => ExportMaterial[] | PromiseLike<ExportMaterial[]>
  lock: (sessionId: string, name: string, work: () => unknown | PromiseLike<unknown>) => unknown | PromiseLike<unknown>
  onCompleted?: (session: Session, record: ExportRecord, markdown: string) => { id?: string; name?: string } | undefined | PromiseLike<{ id?: string; name?: string } | undefined>
  workflowOf?: (session: Session) => string | undefined
  workflowGeneration?: (session: Session) => unknown
  beforeBegin?: (session: Session, exec: ToolExec) => unknown | PromiseLike<unknown>
  assertWorkflow?: (session: Session, record: ExportRecord | undefined) => void
  classificationGuide?: string
}
const hash = (value: string | Uint8Array): string => createHash('sha256').update(value).digest('hex')
const recordOf = (value: unknown): ToolArgs => value !== null && typeof value === 'object' ? value as ToolArgs : {}

async function writeExport(cwd: string, id: string, markdown: string): Promise<string> {
  if (!/^[a-f0-9-]{36}$/.test(id)) throw new Error('导出标识无效')
  const root = realpathSync(resolve(cwd)), directory = join(root, '.dsh-card-exports')
  try { mkdirSync(directory) } catch (error: unknown) { if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST')) throw error }
  if (lstatSync(directory).isSymbolicLink() || realpathSync(directory) !== directory) throw new Error('导出目录不能是符号链接')
  const file = join(directory, `${id}.md`); let fd: number | undefined; let directoryFd: number | undefined; let temporary: string | undefined
  try {
    if (process.platform === 'linux' || process.platform === 'android') directoryFd = openSync(directory, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW)
    const accessDirectory = directoryFd === undefined ? directory : `/proc/self/fd/${directoryFd}`
    if (realpathSync(accessDirectory) !== directory) throw new Error('导出目录在写入前改变')
    const target = join(accessDirectory, `${id}.md`); temporary = join(accessDirectory, `${id}.${randomUUID()}.tmp`)
    fd = openSync(temporary, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW ?? 0), 0o600)
    writeFileSync(fd, markdown, 'utf8'); fsyncSync(fd); closeSync(fd); fd = undefined
    try {
      if (process.platform === 'android') {
        const {publishNoReplace} = await import('@deepseek-ai/node-addon-system/atomic')
        await publishNoReplace(temporary, target)
      } else linkSync(temporary, target)
    } catch (error: unknown) {
      if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST')) throw error
      if (lstatSync(target).isSymbolicLink() || hash(readFileSync(target)) !== hash(markdown)) throw new Error('导出文件已存在且内容不同，拒绝覆盖')
    }
    if (realpathSync(directory) !== directory || realpathSync(accessDirectory) !== directory) throw new Error('导出目录在写入期间改变')
    if (directoryFd !== undefined) fsyncSync(directoryFd)
  } finally { if (fd !== undefined) closeSync(fd); if (temporary) try { unlinkSync(temporary) } catch {} ; if (directoryFd !== undefined) closeSync(directoryFd) }
  return file
}

export function registerCardExport(ctx: Context, options: Options): void {
  const { simpleTool, sessionOf, table, collect, lock, onCompleted, workflowOf, workflowGeneration, beforeBegin, assertWorkflow, classificationGuide = '' } = options
  const key = (session: Session, id: string): string => `${session.id}__export-${id}`
  const snapshotKey = (session: Session, id: string): string => `${session.id}__export-source-${id}`
  // Domain's KvTable returns shared immutable DATA, including through InputState's
  // facade. It does not clone or Object.freeze rows. Only the exact decoded or
  // owner-produced object can reuse its static materialization; a cold instance
  // or an external put supplies an unknown identity and must be decoded below.
  const materialized = new WeakSet<ExportSnapshot & { material: ExportMaterial[] }>()
  const put = async (session: Session, id: string, value: ExportRecord): Promise<string> => {
    const { material, units, text, schemaVersion: _version, snapshotKey: existingKey, ...control } = value
    const sourceKey = existingKey ?? snapshotKey(session, id)
    if (!existingKey) {
      const source: ExportStatic = { schemaVersion: 1, encoding: 'card-export-static-v1', branchId: value.branchId, sourceHash: value.sourceHash, material, units, text }
      // Publish the immutable body before its small control row. A failed second
      // write leaves a legacy row readable and its cursor unacknowledged.
      await table.put(sourceKey, source)
      materialized.add(source)
    }
    await table.put(key(session, id), { ...control, schemaVersion: 2, snapshotKey: sourceKey } satisfies ExportControl)
    return sourceKey
  }
  const decode = <T extends ExportSnapshot & { material: ExportMaterial[] }>(record: T): T => {
    if (!materialized.has(record)) {
      const expected = exportSnapshot(record.branchId, record.material)
      if (record.sourceHash !== expected.sourceHash) throw new Error('导出快照损坏')
      if (record.text !== expected.text || JSON.stringify(record.units) !== JSON.stringify(expected.units)) throw new Error('导出正文或来源映射损坏')
      materialized.add(record)
    }
    return record
  }
  const get = (session: Session, id: unknown): ExportRecord => {
    if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/.test(id)) throw new Error('export_id 无效')
    const record = table.get(key(session, id)) as ExportRecord | ExportControl | undefined
    assertWorkflow?.(session, record as ExportRecord | undefined)
    if (!record || record.branchId !== session.id) throw new Error('当前分支没有该导出')
    if (record.schemaVersion === 1) return decode(record)
    if (record.schemaVersion !== 2 || record.snapshotKey !== snapshotKey(session, id)) throw new Error('当前分支没有该导出')
    const source = table.get(record.snapshotKey) as ExportStatic | undefined
    if (source?.schemaVersion !== 1 || source.encoding !== 'card-export-static-v1' || source.branchId !== session.id || source.sourceHash !== record.sourceHash) throw new Error('导出快照损坏')
    const { encoding: _encoding, ...snapshot } = decode(source)
    return { ...record, ...snapshot, schemaVersion: 1 }
  }
  const tool = (name: string, description: string, properties: unknown, required: string[], run: ToolRun): void => { ctx.effect(() => ctx.tools.register(simpleTool(name, description, { type: 'object', properties, required, additionalProperties: false }, async (args, exec) => {
    const session = await sessionOf(exec)
    if (name === 'rp_card_export_begin' && beforeBegin) { const diverted = await beforeBegin(session, exec); if (diverted) return diverted }
    try { return await lock(session.id, 'export', () => run(session, args)) } catch (error: unknown) { const failure = recordOf(error); return { ok: false, error: failure.code ? '导出文件写入失败，请检查工作区权限' : String(failure.message) } }
  })), `roleplay: tool ${name}`) }
  tool('rp_card_export_begin', '仅在玩家明确要求重新按语义编排角色卡时开始逆向组卡：冻结当前分支已编辑设定，分页审阅后组织 Markdown。普通导出请用 rp_card_export，由程序生成保真 JSON。', {}, [], async session => {
    const workflowId = workflowOf?.(session)
    let prior: ExportRecord | undefined
    if (workflowId) for (const [, value] of recordsAtPrefix(table, key(session, ''))) {
      const candidate = value as ExportRecord | null | undefined
      if (candidate?.workflowId === workflowId && candidate.exportId) { prior = get(session, candidate.exportId); break }
    }
    if (prior) return { ok: true, exportId: prior.exportId, sourceHash: prior.sourceHash, totalChars: prior.text.length, nextCursor: prior.nextCursor, reviewComplete: prior.reviewComplete, sources: prior.units.map(({ id, label, text, sha256 }) => ({ id, label, chars: text.length, sha256 })), resumed: true }
    const material = await collect(session), snapshot = exportSnapshot(session.id, material), id = randomUUID()
    const value: ExportRecord = { ...snapshot, exportId: id, workflowId, workflowGeneration: workflowGeneration?.(session), material, nextCursor: 0, reviewComplete: false, status: 'reviewing', createdAt: Date.now() }
    await put(session, id, value)
    return { ok: true, exportId: id, sourceHash: snapshot.sourceHash, totalChars: snapshot.text.length, nextCursor: 0, sources: snapshot.units.map(({ id: sourceId, label, text, sha256 }) => ({ id: sourceId, label, chars: text.length, sha256 })) }
  })
  tool('rp_card_export_chunk', '连续审阅导出快照；按 nextCursor 读到 null。全文读完后，可传 source_id/start_line/max_lines 回看单个来源的带行号原文，用于按创作语义拆分混合内容。', { export_id: { type: 'string' }, cursor: { type: 'integer' }, source_id: { type: 'string' }, start_line: { type: 'integer', minimum: 1 }, max_lines: { type: 'integer', minimum: 1, maximum: 200 } }, ['export_id'], async (session, args) => {
    const value = get(session, args.export_id), cursor = args.cursor
    if (args.source_id !== undefined) {
      if (!value.reviewComplete) throw new Error('拆分来源前必须连续审阅完整快照')
      const unit = value.units.find(item => item.id === args.source_id); if (!unit) throw new Error('来源不存在')
      const lines = sourceLines(unit.text), start = args.start_line ?? 1, max = Math.min(200, Math.max(1, Number(args.max_lines ?? 100)))
      if (!Number.isSafeInteger(start) || (start as number) < 1 || (start as number) > lines.length || !Number.isSafeInteger(max)) throw new Error('来源行号无效')
      let end = (start as number) - 1, size = 0; while (end < lines.length && end < (start as number) + (max as number) - 1 && size + lines[end]!.length < 16000) { size += lines[end]!.length; end++ }
      if (end < (start as number)) throw new Error('此来源单行超过带行号预览上限；请使用已审阅快照，将完整 source_id 归入合适章节')
      return { ok: true, sourceId: unit.id, sha256: unit.sha256, lineCount: lines.length, startLine: start, endLine: end, nextLine: end < lines.length ? end + 1 : null, text: fenceCardContent(lines.slice((start as number) - 1, end).map((line, index) => `${(start as number) + index}: ${line}`).join(''), 'source') }
    }
    if (!Number.isSafeInteger(cursor) || (cursor as number) < 0 || (cursor as number) >= value.text.length) throw new Error('导出 cursor 无效')
    if (!value.reviewComplete && cursor !== value.nextCursor && cursor !== value.lastCursor) throw new Error('导出审阅不能跳页')
    const end = Math.min(value.text.length, (cursor as number) + 16000), text = value.text.slice(cursor as number, end), next = { ...value, lastCursor: cursor as number, nextCursor: end === value.text.length ? null : end, reviewComplete: end === value.text.length || value.reviewComplete }
    if (cursor === value.nextCursor) await put(session, args.export_id as string, next)
    return { ok: true, text: fenceCardContent(text, 'source'), nextCursor: cursor === value.nextCursor ? next.nextCursor : value.nextCursor, sourceHash: value.sourceHash, reviewComplete: next.reviewComplete }
  })
  tool('rp_card_export_finalize', '提交 LLM 完整审阅后的章节结构。按内容语义重组，用户新增镜头语言归入叙事规则，不照搬存储栏目。完整来源用 source_ids；混合来源先 chunk(source_id) 读行号，再用 source_parts 按行拆到不同章节。每项每行必须恰好覆盖一次；后端原样物化，不接受摘要替换。\n' + classificationGuide, {
    export_id: { type: 'string' }, expected_sha256: { type: 'string' }, title: { type: 'string' },
    sections: { type: 'array', items: { type: 'object', properties: {
      heading: { type: 'string' }, source_ids: { type: 'array', items: { type: 'string' } },
      source_parts: { type: 'array', items: { type: 'object', properties: { source_id: { type: 'string' }, start_line: { type: 'integer' }, end_line: { type: 'integer' } }, required: ['source_id', 'start_line', 'end_line'], additionalProperties: false } },
    }, required: ['heading'], additionalProperties: false } },
  }, ['export_id', 'expected_sha256', 'title', 'sections'], async (session, args) => {
    let value = get(session, args.export_id)
    if (!value.reviewComplete || value.nextCursor !== null) throw new Error('导出前必须完整审阅')
    if (args.expected_sha256 !== value.sourceHash) throw new Error('导出来源哈希不匹配')
    if (!['committing', 'completed'].includes(value.status) && hash(stableJson(await collect(session))) !== value.sourceHash) throw new Error('设定在导出期间已修改，请重新开始以保留最新编辑')
    const markdown = renderOrganizedExport(value, args.title, args.sections as ExportSection[]), resultHash = hash(markdown)
    if (value.resultHash && value.resultHash !== resultHash) throw new Error('已完成导出不能被不同章节方案覆盖，请重新开始')
    if (value.status !== 'completed') {
      const sourceKey = await put(session, value.exportId, { ...value, status: 'committing', resultHash, sections: args.sections, title: args.title, preparedAt: value.preparedAt ?? Date.now() })
      value = { ...value, snapshotKey: sourceKey }
    }
    assertWorkflow?.(session, value)
    const file = await writeExport(session.header.cwd, value.exportId, markdown)
    await put(session, value.exportId, { ...value, status: 'completed', resultHash, file, title: args.title, sections: args.sections, completedAt: value.completedAt ?? Date.now() })
    assertWorkflow?.(session, value)
    const resource = await onCompleted?.(session, { ...value, title: args.title, file, resultHash }, markdown), filename = resource?.name ?? `${safeHeading(args.title).replace(/[\x00-\x1f<>:"/\\|?*]/g, '-').slice(0, 90)}.md`
    return { ok: true, exportId: value.exportId, file, filename, resourceId: resource?.id, ...(resource?.id ? { downloadUrl: `/api/roleplay/download?sessionId=${encodeURIComponent(session.id)}&resourceId=${encodeURIComponent(resource.id)}` } : {}), displayInstruction: '向玩家展示 filename 和下载链接；内部 file/UUID 仅用于归档，不作为文件名回复。文件已存入酒馆资源库，可按名称查找。', sha256: resultHash, sourceHash: value.sourceHash, coverage: 1, bytes: Buffer.byteLength(markdown), sourceCount: value.units.length }
  })
}
