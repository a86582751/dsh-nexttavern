import { createHash } from 'node:crypto'
import { extname } from 'node:path'

// Native file errors include absolute paths and JSON parse errors quote the
// request. Preserve actionable application diagnostics at the same boundary.
export function resourceErrorMessage(error: unknown): string {
  if (error instanceof SyntaxError) return '内容格式无效，请检查输入'
  const failure = error as NodeJS.ErrnoException | null
  if (failure?.code === 'ENOENT') return '资源文件缺失，请恢复原件后重试'
  if (failure?.syscall || failure?.path) return '资源文件无法读写，请检查工作区权限后重试'
  return String(failure?.message ?? error)
}

export const LIBRARY_NAME_LIMIT = 160
const cleanLabel=(label:string)=>label.toWellFormed().normalize('NFC').replace(/[\x00-\x1f<>:"/\\|?*]/g,'-').trim()
const truncateLabel=(label:string,limit:number)=>label.slice(0,limit).replace(/[\uD800-\uDBFF]$/,'').trimEnd()

/** Generated titles reserve their own extension. Keep the published 90-unit
 * stem limit independently of the archive's complete filename limit. */
export function libraryExportName(title:unknown,extension='.md') {
  const stem=truncateLabel(cleanLabel(String(title??'')),90).replace(/[. ]+$/,'')
  return (stem||'角色卡')+extension
}
/** Derive a storage label without changing the original upload name or the
 * author-facing catalog. A truncated label must still be valid for download. */
export function libraryArchiveName(label:string,fallback='角色卡'):string {
  const clean=cleanLabel(label)
  let name=clean
  if(clean.length>LIBRARY_NAME_LIMIT) {
    const extension=extname(clean)
    const suffix=extension.length<LIBRARY_NAME_LIMIT?extension:''
    name=truncateLabel(clean,LIBRARY_NAME_LIMIT-suffix.length)+suffix
  }
  return !name||name==='.'||name==='..'?fallback:name
}

export const safeLibraryName = (value: unknown): string => {
  if (typeof value !== 'string') throw new Error('资源名称无效')
  const name = value.normalize('NFC').trim()
  if (!name || name.length > LIBRARY_NAME_LIMIT || /[\x00-\x1f<>:"/\\|?*]/.test(name) || name === '.' || name === '..') throw new Error('资源名称包含不安全字符')
  return name
}
export const safeLibraryType = (value: unknown): string => {
  if (typeof value !== 'string'
      || !/^[a-z]+\/[a-z0-9!#$&^_.+-]+(?:;\s*charset=(?:utf-8|us-ascii))?$/i.test(value)
      || value.length > 128) throw new Error('资源类型无效')
  return value.toLowerCase()
}
export const librarySource = (value: unknown): Record<string, string> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('资源来源无效')
  const source: Record<string, string> = {}
  for (const [key, item] of Object.entries(value)) {
    if (!/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(key) || typeof item !== 'string' || item.length > 1024) throw new Error('资源来源字段无效')
    source[key] = item
  }
  if (!source.sessionId) throw new Error('资源来源必须包含 sessionId')
  return source
}
export const createLibraryObjectName = (sha256: string, name: string): string => `${sha256}--${safeLibraryName(name)}`
// Keep the old public helper name for callers outside the archive owner.
export const libraryObjectName = createLibraryObjectName
export const libraryContentDisposition = (name: string): string => {
  const fallback = name.normalize('NFKD').replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_') || 'download'
  // RFC 8187 reserves the apostrophe as a separator. Chromium falls back
  // to the ASCII name if it sees one inside the UTF-8 value.
  const encoded = encodeURIComponent(name.toWellFormed())
    .replace(/['()*]/g, char => '%' + char.charCodeAt(0).toString(16).toUpperCase())
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encoded}`
}
export const libraryStableId = (workspaceHash: string,
     fullSha256: string): string => createHash('sha256').update(`tavern-library\0${workspaceHash}\0${fullSha256}`).digest('hex')
