import { taskHash } from './tavern-task-primitives.js'

export interface StoryEntry { seq: number; role?: string; kind?: string; text?: string }
export interface NovelUnit { id: string; seq: number; role?: string; start: number; end: number; text: string; sha256: string }
export interface NovelParagraph { source_ids: string[]; text: string; [key: string]: unknown }
export interface NovelChunk { paragraphs: NovelParagraph[]; [key: string]: unknown }

function fail(message: string): never { throw new Error(message) }

export function novelUnits(entries: readonly StoryEntry[]): NovelUnit[] {
  const units: NovelUnit[] = []
  for (const entry of entries) {
    const text = String(entry.text ?? '')
    for (const match of text.matchAll(/[^\r\n]+(?:\r?\n(?!\r?\n)[^\r\n]+)*/g)) {
      let offset = 0
      while (offset < match[0].length) {
        const rest = match[0].slice(offset)
        const limit = rest.length > 10000 ? Math.max(5000, rest.lastIndexOf('。', 10000) + 1) : rest.length
        const part = rest.slice(0, limit), start = (match.index ?? 0) + offset
        units.push({ id: `seq-${entry.seq}-${start}`, seq: entry.seq, role: entry.role ?? entry.kind, start, end: start + part.length, text: part, sha256: taskHash(part) })
        offset += part.length
      }
    }
  }
  return units
}

const anchors = (text: string): string[] => [...(text.match(/“[^”\n]+”|「[^」\n]+」|「[^』\n]+』|\b\d+(?:[.,:]\d+)*\b|[一二三四五六七八九十百千万两]+(?:只|枚|个|瓶|把|盏|天|年|月|日|点|次|步|人|两)|(?:只有|除非|如果|必须|不得|不能)[^\n。！？]{1,150}[。！？]?/g) ?? [])]
const normalized = (text: string): string => text.replace(/[\s\p{P}\p{S}]/gu, '')

export function validateNovelChunk(units: readonly NovelUnit[], input: unknown): NovelChunk {
  if (!input || typeof input !== 'object' || !('paragraphs' in input) || !Array.isArray(input.paragraphs) || !input.paragraphs.length) fail('小说块没有完整段落')
  const value = structuredClone(input) as NovelChunk
  let covered = 0
  for (const paragraph of value.paragraphs) {
    if (!paragraph || !Array.isArray(paragraph.source_ids)) fail('小说段落来源无效')
    for (const id of paragraph.source_ids) {
      if (typeof id !== 'string') fail('小说段落来源无效')
      if (units[covered++]?.id !== id) fail('来源覆盖有遗漏、重复或顺序变化')
    }
  }
  if (covered !== units.length) fail('来源覆盖有遗漏、重复或顺序变化')

  let start = 0
  for (const paragraph of value.paragraphs) {
    const source = units.slice(start, start + paragraph.source_ids.length)
    start += source.length
    const original = source.map(unit => unit.text).join('\n\n')
    if (paragraph.text === undefined) paragraph.text = original
    if (typeof paragraph.text !== 'string' || !paragraph.text.trim()) fail('小说段落为空')
    // Ordered coverage proves a verbatim projection. Only supplied rewrites
    // need the dialogue, numeric and clause-preservation checks below.
    if (paragraph.text === original) continue
    for (const unit of source) {
      for (const anchor of anchors(unit.text)) if (!paragraph.text.includes(anchor)) fail('小说块遗漏对白、数量或条件细节')
    }
    const output = normalized(paragraph.text)
    let cursor = 0
    for (const unit of source) {
      for (const clause of unit.text.split(/[，,。.!?！？；;：:\n]+/)) {
        const required = normalized(clause); if (!required) continue
        const at = output.indexOf(required, cursor); if (at < 0) fail('小说块遗漏或改写了来源细节，请完整保留原句')
        cursor = at + required.length
      }
    }
  }
  return value
}
