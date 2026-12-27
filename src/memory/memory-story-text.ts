import {createHash} from 'node:crypto'
import { selectedStoryHistorySnapshot, historySourceKeys, queryStoryHistory, readStoryHistory, StoryHistoryEntryUnavailable,
  selectedRetrievalHistory, type StorySession, type StoryRow, type StoryEvent, type StoryBlock } from './memory-history.js'
import { projectStoryEvent } from '../core/roleplay-message-view.js'
import type { MvuStructuredProtocol } from '../core/roleplay-mvu-display-facts.js'
import { storyProseOmissions } from '../core/roleplay-reader-narrative-display.js'
import {sessionEvents,sessionHistoryCut} from '../core/session-history.js'
import type {CaptureRoleplayStoryText,RoleplayStoryTextCapture} from '../core/roleplay-story-text.js'

/** This view changes consumption text only. The point read still supplies the
 * original selected Native message object, never a reconstructed proof/DTO. */
export interface MemoryStoryTextView {
  readonly owner:CaptureRoleplayStoryText|undefined
  readonly capture:RoleplayStoryTextCapture|undefined
  text(seq:number,originalText:string):string
  rows(entries:readonly Readonly<StoryRow>[]):readonly Readonly<StoryRow>[]
}
const effectiveRows=new WeakMap<Readonly<StoryRow>,{text:string;row:Readonly<StoryRow>}>()
const effectiveSourceKeys=new WeakMap<Readonly<StoryRow>,string>()
const ownedEffectiveRows=new WeakSet<Readonly<StoryRow>>()

export function captureMemoryStoryText(session:StorySession,captureStoryText?:CaptureRoleplayStoryText,
  previous?:MemoryStoryTextView):MemoryStoryTextView {
  // A retained accepted capture knows its invalidation. An absent capture must
  // be acquired again, because the first accepted body can appear after it.
  const capture=previous&&previous.owner===captureStoryText&&previous.capture?.current()
    ?previous.capture:captureStoryText?.(session.id)
  const cut=capture?.hasValues?sessionHistoryCut<StoryEvent>(session):undefined
  const text=(seq:number,originalText:string)=>{
    if(!capture?.hasValues||!cut)return originalText
    const event=cut.at(seq)
    if(event?.type!=='assistant/message')return originalText
    const message=session.deriveEventMessage?session.deriveEventMessage(event):event.data?.message
    if(!message)return originalText
    return capture.text(seq,message as Parameters<RoleplayStoryTextCapture['text']>[1],originalText)
  }
  return {owner:captureStoryText,capture,text,rows(entries){
    if(!capture?.hasValues)return entries
    let changed=false
    const result=entries.map(row=>{
      if(row.role!=='assistant')return row
      const value=text(row.seq,row.text)
      if(value===row.text)return row
      changed=true
      const cached=effectiveRows.get(row)
      if(cached?.text===value)return cached.row
      const effective=Object.freeze({...row,text:value})
      ownedEffectiveRows.add(effective)
      effectiveRows.set(row,{text:value,row:effective})
      return effective
    })
    return changed?Object.freeze(result):entries
  }}
}

/** Canonical rows keep the history owner's keys. Only accepted-body rows are
 * owned here, and their exact input key is computed once for that row version. */
export function memoryStorySourceKeys(entries:readonly Readonly<StoryRow>[]):string[] {
  return entries.map(row=>{
    const cached=effectiveSourceKeys.get(row)
    if(cached!==undefined)return cached
    const key=historySourceKeys([row])[0]!
    if(ownedEffectiveRows.has(row))effectiveSourceKeys.set(row,key)
    return key
  })
}

export interface SourceSpan { start: number; end: number }
export interface CleanStoryText { text: string; spans: SourceSpan[]; unresolved: boolean }
export type RetrievalRow = StoryRow & { rawText: string; spans: SourceSpan[]; unresolved: boolean }
export type RetrievalReadRow = Readonly<Omit<RetrievalRow, 'spans'>> & {readonly spans: readonly Readonly<SourceSpan>[]}

const retrievalSnapshots = new WeakMap<StorySession, {
  events: readonly StoryEvent[]; history: readonly Readonly<StoryRow>[]; id: string; rows: readonly RetrievalReadRow[]
  bySeq: ReadonlyMap<number, {raw: string; unresolved: boolean; protocol?:MvuStructuredProtocol; row: RetrievalReadRow}>
  storyText:MemoryStoryTextView
}>()
const ownedRetrievalRows = new WeakSet<RetrievalReadRow>()
const ownedRetrievalSnapshots = new WeakSet<readonly RetrievalReadRow[]>()
const rowHashes = new WeakMap<RetrievalReadRow, string>()
const rowLowerText = new WeakMap<RetrievalReadRow, string>()
const sourceFingerprints = new WeakMap<readonly RetrievalReadRow[], string>()
const hash = (text: string) => createHash('sha256').update(text).digest('hex')

function ownRetrievalRow(row:RetrievalReadRow):RetrievalReadRow {
  const owned=Object.freeze({...row,spans:Object.freeze(row.spans.map(span=>Object.freeze(span)))})
  ownedRetrievalRows.add(owned)
  return owned
}

export function retrievalRowHash(row: RetrievalReadRow): string {
  const cached = rowHashes.get(row)
  if (cached !== undefined) return cached
  const value = hash(row.text)
  if (ownedRetrievalRows.has(row)) rowHashes.set(row, value)
  return value
}
export function retrievalSourceFingerprint(rows: readonly RetrievalReadRow[]): string {
  const cached = sourceFingerprints.get(rows)
  if (cached !== undefined) return cached
  const value = hash(JSON.stringify(rows.map(row => [row.id, row.text])))
  if (ownedRetrievalSnapshots.has(rows)) sourceFingerprints.set(rows, value)
  return value
}
function lowerText(row: RetrievalReadRow): string {
  const cached = rowLowerText.get(row)
  if (cached !== undefined) return cached
  const value = row.text.toLocaleLowerCase()
  if (ownedRetrievalRows.has(row)) rowLowerText.set(row, value)
  return value
}

interface RetrievalOptions { query?: unknown; beforeSeq?: unknown; limit?: unknown; maxChars?: unknown }
interface ReadOptions { seq?: unknown; offset?: unknown; maxChars?: unknown }

const knownContainers = /^(?:status|state|details|decision|rp-status|rp-state|rp-decision)(?:$|[-_:])/i
const closing = /^(\/)?\s*([a-z][\w:-]*)/i
const voidTag = /^(?:area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/i
const inlineTag = /^(?:p|div|section|article|li|blockquote|h[1-6]|pre)$/i

function blockType(block: StoryBlock): string { return typeof block?.type === 'string' ? block.type.toLowerCase() : '' }
function blockText(block: StoryBlock): string { return typeof block?.text === 'string' ? block.text : '' }

function rawTextFor(session: StorySession, row: StoryRow, original: StoryEvent | null): { raw: string; unresolved: boolean } {
  const event = original ? projectStoryEvent(session, original) : null
  const content = event?.type === 'user/message'
    ? event.data?.content
    : event?.type === 'assistant/message' ? (event.data?.message?.content ?? event.data?.content) : undefined
  if (!Array.isArray(content)) return { raw: row.text, unresolved: false }
  let unresolved = false
  const pieces: string[] = []
  for (const block of content) {
    if (!block || typeof block !== 'object') { unresolved = true; continue }
    const type = blockType(block)
    // Native providers may keep private reasoning alongside the final prose.
    // It is neither story text nor an unresolved story attachment.
    if (['reasoning','thinking','redacted_thinking','reasoning_content'].includes(type)) continue
    if (type === 'tool-call' || type === 'tool-result' || type === 'tool_use' || type === 'tool_result' || type === 'image' || type === 'file') {
      if (row.role === 'assistant') return { raw: '', unresolved: false }
      continue
    }
    if (type === 'text' || type === 'input_text' || type === 'output_text') pieces.push(blockText(block))
    else if (blockText(block)) { unresolved = true; pieces.push(blockText(block)) }
    else unresolved = true
  }
  return { raw: pieces.join('\n'), unresolved }
}

function emit(out: string[], spans: SourceSpan[], value: string, start: number, end: number) {
  if (!value) return
  out.push(value)
  const previous = spans.at(-1)
  if (previous && previous.end === start) previous.end = end
  else spans.push({ start, end })
}

/** Deterministic HTML/CSS projection. Spans are source UTF-16 intervals per output code unit. */
export function cleanStoryText(text: string, role: StoryRow['role'] = 'assistant', protocol?:MvuStructuredProtocol): CleanStoryText {
  const source = String(text ?? ''), out: string[] = [], spans: SourceSpan[] = []
  const omissions = role === 'assistant' ? storyProseOmissions(source,protocol) : []
  let omitted = 0
  let unresolved = false, i = 0, suppressed = 0
  let fence = source.indexOf('```')
  const inline = /(?<!`)`{1,2}(?!`)/g
  let code = inline.exec(source)?.index ?? -1
  const stack: string[] = []
  while (i < source.length) {
    while (omissions[omitted] && omissions[omitted]!.end <= i) omitted++
    const exclusion = omissions[omitted]
    if (exclusion && exclusion.start <= i) { i = exclusion.end; continue }
    if (source.startsWith('```', i) && (i === 0 || source[i - 1] === '\n')) {
      const lineEnd = source.indexOf('\n', i + 3), headerEnd = lineEnd < 0 ? source.length : lineEnd
      const marker = source.slice(i + 3, headerEnd).trim().toLowerCase()
      if (marker === 'css' || marker === 'style' || marker === 'html') {
        const close = source.indexOf('```', headerEnd + (lineEnd < 0 ? 0 : 1))
        const fenceEnd = close < 0 ? source.length : close + 3
        const body = source.slice(headerEnd + (lineEnd < 0 ? 0 : 1), close < 0 ? source.length : close)
        if (marker !== 'html' || /(?:status|decision|details|state|\bst-card\b|<style|<script)/i.test(body)) {
          unresolved ||= close < 0
          i = fenceEnd
          continue
        }
      }
      // Ordinary code fences are story text. Consume their marker so the next
      // text interval cannot rediscover the same fence without advancing.
      if (suppressed === 0) emit(out, spans, '```', i, i + 3)
      i += 3
      continue
    }
    if (i === code) {
      let end = i + 1
      while (source[end] === '`') end++
      const delimiter = source.slice(i, end), close = source.indexOf(delimiter, end)
      if (close >= 0 && !source.slice(end, close).includes('\n')) end = close + delimiter.length
      if (suppressed === 0) emit(out, spans, source.slice(i, end), i, end)
      i = end
      continue
    }
    if (source[i] === '<') {
      const end = source.indexOf('>', i + 1)
      if (end < 0) { unresolved = true; emit(out, spans, source.slice(i), i, source.length); break }
      const rawTag = source.slice(i + 1, end), match = rawTag.match(closing)
      if (!match) { unresolved = true; i = end + 1; continue }
      const isClose = Boolean(match[1]), name = match[2]!.toLowerCase()
      if (isClose && stack.at(-1) === name && name !== 'style' && name !== 'script' && name !== 'noscript' && name !== 'template' && name !== 'svg' && name !== 'canvas') {
        while (stack.length && stack.pop() !== name) {}
        suppressed = stack.length
        i = end + 1; continue
      }
      if (name === 'style' || name === 'script' || name === 'noscript' || name === 'template' || name === 'svg' || name === 'canvas') {
        if (!isClose && !/\/\s*$/.test(rawTag)) { suppressed += 1; stack.push(name) }
        else if (isClose && stack.includes(name)) { while (stack.length && stack.pop() !== name) {} suppressed = stack.length }
        i = end + 1; continue
      }
      const classMatch = rawTag.match(/(?:class|id|data-[\w-]+)\s*=\s*["']([^"']*)/i)
      // The native author protocol puts state operations in this control container.
      const known = name === 'updatevariable' || name === 'statusplaceholderimpl' || knownContainers.test(name)
        || Boolean(classMatch && /(?:status|decision|details|state|\bst-card\b)/i.test(classMatch[1]!))
      if (known) {
        if (!isClose && !/\/\s*$/.test(rawTag)) { suppressed += 1; stack.push(name) }
        else if (isClose && stack.includes(name)) { while (stack.length && stack.pop() !== name) {} suppressed = stack.length }
        i = end + 1; continue
      }
      if (suppressed > 0 && !isClose && !voidTag.test(name)&&!/\/\s*$/.test(rawTag)) {stack.push(name);suppressed=stack.length}
      else if (suppressed === 0 && !isClose && !inlineTag.test(name) && !voidTag.test(name) && !/^(?:em|strong|b|i|u|span|a|code|mark)$/i.test(name)) {
        // Selected story prose remains readable inside custom markup. Unknown
        // markup still leaves semantic indexing unresolved; it does not erase text.
        unresolved = true
      }
      i = end + 1; continue
    }
    // Reuse both the next position and a failed search while consuming tags.
    if (fence >= 0 && fence < i) fence = source.indexOf('```', i)
    if (code >= 0 && code < i) {
      inline.lastIndex = i
      code = inline.exec(source)?.index ?? -1
    }
    const next = source.indexOf('<', i)
    const nextFence = fence >= 0 && (fence === 0 || source[fence - 1] === '\n') ? fence : source.length
    const end = Math.min(next < 0 ? source.length : next, nextFence, code < 0 ? source.length : code)
    if (suppressed === 0) emit(out, spans, source.slice(i, end), i, end)
    i = end
  }
  return { text: out.join(''), spans, unresolved }
}

export function selectedRetrievalRows(session: StorySession,captureStoryText?:CaptureRoleplayStoryText): RetrievalRow[] {
  return selectedRetrievalRowsSnapshot(session,captureStoryText).map(row => ({...row, spans: row.spans.map(span => ({...span}))}))
}

/** The story owner checks the actual log/selection/projection (including its
 * live getter) before this derived view can reuse cleaned text and offsets. */
export function selectedRetrievalRowsSnapshot(session: StorySession,captureStoryText?:CaptureRoleplayStoryText): readonly RetrievalReadRow[] {
  const { rows: history, retrievalInputs } = selectedRetrievalHistory(session)
  const events = sessionEvents(session)
  const cached = retrievalSnapshots.get(session)
  const storyText=captureMemoryStoryText(session,captureStoryText,cached?.storyText)
  if (cached?.history === history && cached.events === events && cached.id === session.id
    &&cached.storyText.capture===storyText.capture) return cached.rows
  const bySeq = new Map<number, {raw: string; unresolved: boolean; protocol?:MvuStructuredProtocol; row: RetrievalReadRow}>()
  const merged: RetrievalReadRow[] = []
  const append = (row: Readonly<StoryRow>) => {
    const source = rawTextFor(session, row, events[row.seq] ?? null)
    if (!source.raw) return
    source.raw = storyText.text(row.seq, source.raw)
    const prior = cached?.bySeq.get(row.seq),protocol=storyText.capture?.protocolAt?.(row.seq)
    if (prior?.raw === source.raw && prior.protocol===protocol && prior.unresolved === source.unresolved
      && prior.row.id === row.id && prior.row.turn === row.turn && prior.row.role === row.role
      && prior.row.messageId === row.messageId && prior.row.time === row.time) {
      bySeq.set(row.seq, prior)
      merged.push(prior.row)
      return
    }
    const cleaned = cleanStoryText(source.raw, row.role,protocol)
    if (!cleaned.text) return
    const effective = ownRetrievalRow({ ...row, text: cleaned.text, rawText: source.raw,
      spans: cleaned.spans, unresolved: source.unresolved || cleaned.unresolved })
    bySeq.set(row.seq, {...source, protocol,row: effective})
    merged.push(effective)
  }
  // Positions count selected rows before cleaning, even if markup removal
  // leaves a preceding row without searchable text.
  let cursor = 0
  for (const input of retrievalInputs) {
    while (cursor < input.precedingStories) append(history[cursor++]!)
    append(input.row)
  }
  while (cursor < history.length) append(history[cursor++]!)
  const rows = Object.freeze(merged)
  ownedRetrievalSnapshots.add(rows)
  retrievalSnapshots.set(session, {events, history, id: session.id, rows, bySeq, storyText})
  return rows
}

/** Raw-history consumers retain the original query/read contract. The normal
 * retrieval service separately owns markup cleaning and vector sources. */
export function queryMemoryStoryHistory(session:StorySession,options:Parameters<typeof queryStoryHistory>[1],
  captureStoryText?:CaptureRoleplayStoryText) {
  if(options?.scope&&options.scope!=='story')return queryStoryHistory(session,options)
  const view=captureMemoryStoryText(session,captureStoryText)
  if(!view.capture?.hasValues)return queryStoryHistory(session,options)
  return queryStoryHistory(session,options,view.rows(selectedStoryHistorySnapshot(session)))
}
export function readMemoryStoryHistory(session:StorySession,options:Parameters<typeof readStoryHistory>[1],
  captureStoryText?:CaptureRoleplayStoryText) {
  if(options?.scope&&options.scope!=='story')return readStoryHistory(session,options)
  const view=captureMemoryStoryText(session,captureStoryText)
  if(!view.capture?.hasValues)return readStoryHistory(session,options)
  return readStoryHistory(session,options,view.rows(selectedStoryHistorySnapshot(session)))
}

export function projectedSourceOffset(row: Pick<RetrievalReadRow, 'spans'>, index: number): number {
  let cursor = 0
  for (const span of row.spans) {
    const length = span.end - span.start
    if (index < cursor + length) return span.start + Math.max(0, index - cursor)
    cursor += length
  }
  return row.spans.at(-1)?.end ?? 0
}

function bounds(value: unknown, fallback: number, max: number) {
  const n = Number(value); return Number.isFinite(n) ? Math.max(1, Math.min(max, Math.floor(n))) : fallback
}
function publicRow(row: RetrievalReadRow, text: string, offset: number, truncated?: boolean) {
  return { id: row.id, seq: row.seq, turn: row.turn, role: row.role, messageId: row.messageId, text, time: row.time,
    textOffset: projectedSourceOffset(row, offset), ...(truncated === undefined ? {} : {truncated}) }
}

export function retrievalEnd(rows: readonly RetrievalReadRow[], beforeSeq: unknown) {
  if (!Number.isSafeInteger(beforeSeq)) return rows.length
  const end = rows.findIndex(row => row.seq === beforeSeq)
  if (end < 0) throw new Error('历史游标不属于当前选中分支')
  return end
}

function keywordMatches(rows: readonly RetrievalReadRow[], end: number, query: unknown, limit: number, countAll: boolean) {
  const terms = String(query ?? '').trim().toLocaleLowerCase().split(/\s+/).filter(Boolean)
  const matches: { index: number; position: number }[] = []
  const first = terms[0]
  let count = 0
  for (let index = end - 1; index >= 0; index--) {
    const text = first ? lowerText(rows[index]!) : ''
    const position = first ? text.indexOf(first) : 0
    if (position < 0 || !terms.every((term,i) => i === 0 || text.includes(term))) continue
    count++
    if (matches.length < limit) matches.push({index, position})
    if (matches.length === limit && (!first || !countAll)) break
  }
  return {matches, count: first ? count : end, termLength: first?.length ?? 0}
}

function excerpt(row: RetrievalReadRow, offset: number, budget: number) {
  const text = row.text.slice(offset, offset + budget)
  return publicRow(row, text, offset, offset > 0 || text.length < row.text.length)
}

// Coordinates stay in the cleaned text until the final excerpt is selected.
// A short final page should still contain the match, not just its lead-in.
function keywordStart(position: number, termLength: number, budget: number) {
  return Math.max(0, position - Math.min(240, Math.max(0, Math.floor((budget - termLength) / 2))))
}

export function queryRetrievalRows(rows: readonly RetrievalReadRow[], sessionId: string, options: RetrievalOptions = {}) {
  const limit = bounds(options.limit, 12, 100)
  let budget = Math.max(256, Math.min(60000, Number(options.maxChars) || 12000))
  const end = retrievalEnd(rows, options.beforeSeq)
  const {matches, count, termLength} = keywordMatches(rows, end, options.query, limit, true)
  const entries: ReturnType<typeof publicRow>[] = []
  for (const {index, position} of matches) {
    if (budget <= 0) break
    const item = excerpt(rows[index]!, keywordStart(position, termLength, budget), budget)
    entries.push(item)
    budget -= item.text.length
  }
  entries.reverse()
  return {sessionId, totalEntries: rows.length, matchedEntries: count, entries,
    nextBeforeSeq: count > entries.length ? entries[0]?.seq ?? null : null}
}

interface ScoredRow { id: string; offset: number; score: number }
interface RankedMatch {
  score: number
  offset: number
  semanticScore?: number
  position?: number
}

/** Fuse already authorized matches. Rank owns the budget, story order only
 * owns presentation. A lexical rescue must bring the matching passage. */
export function rankedRetrievalRows(rows: readonly RetrievalReadRow[], end: number, hits: readonly ScoredRow[],
  hybrid: boolean, options: RetrievalOptions) {
  const limit = bounds(options.limit, 8, 100)
  const ranked = new Map<string, RankedMatch>()
  hits.forEach((hit, i) => ranked.set(hit.id, {
    score: 1 / (61 + i), offset: hit.offset, semanticScore: hit.score,
  }))
  const lexical = hybrid ? keywordMatches(rows, end, options.query, 24, false) : null
  const required: string[] = []
  lexical?.matches.forEach(({index, position}, i) => {
    const id = rows[index]!.id, hit = ranked.get(id)
    ranked.set(id, {score: (hit?.score ?? 0) + 1 / (61 + i), offset: hit?.offset ?? 0,
      semanticScore: hit?.semanticScore, position})
    if (i < 2 && i < limit) required.push(id)
  })
  // Reserve places for exact matches without lifting a lower-scoring
  // rescue above a stronger match already in the result.
  let otherSlots = limit - required.length
  const best = Array.from(ranked.keys()).sort((a,b) => {
    const left = ranked.get(a)!, right = ranked.get(b)!
    return right.score - left.score || Number(right.position !== undefined) - Number(left.position !== undefined)
  }).filter(id => required.includes(id) || otherSlots-- > 0)
  const positions = new Map<string, number>()
  for (let i = 0; i < end && positions.size < best.length; i++) {
    const id = rows[i]!.id
    if (ranked.has(id) && best.includes(id)) positions.set(id, i)
  }
  let budget = Math.max(256, Math.min(60000, Number(options.maxChars) || 12000))
  const literal = String(options.query ?? '').trim().toLocaleLowerCase()
  const entries = []
  for (const id of best) {
    if (budget <= 0) break
    const hit = ranked.get(id)!, row = rows[positions.get(id)!]!
    const size = Math.min(2400, budget)
    // A vector points at the beginning of a chunk, not the exact phrase.
    // If the excerpt is shorter than the row, anchor on a literal occurrence
    // in the winning passage without changing the semantic ranking.
    const position = hit.position ?? (row.text.length > size ? lowerText(row).indexOf(literal, hit.offset) : -1)
    const offset = position < 0
      ? Math.max(0, hit.offset - Math.min(120, Math.floor(size / 4)))
      : keywordStart(position, hit.position === undefined ? literal.length : lexical!.termLength, size)
    const item = excerpt(row, offset, size)
    budget -= item.text.length
    entries.push({...item, rank: entries.length + 1, ...(hit.semanticScore === undefined ? {} : {score: hit.semanticScore})})
  }
  entries.sort((a,b) => positions.get(a.id)! - positions.get(b.id)!)
  return {matchedEntries: ranked.size, entries, nextBeforeSeq: null}
}

export function readRetrievalRows(rows: readonly RetrievalReadRow[], options: ReadOptions = {}) {
  const seq = Number.isSafeInteger(options.seq) ? Number(options.seq) : null, row = rows.find(item => item.seq === seq)
  if (!row) throw new StoryHistoryEntryUnavailable()
  const offset = Number.isSafeInteger(options.offset) ? Math.max(0, Number(options.offset)) : 0, budget = bounds(options.maxChars, 12000, 60000)
  let start = 0, cursor = 0
  while (start < row.spans.length && row.spans[start]!.end <= offset) { cursor += row.spans[start]!.end - row.spans[start]!.start; start += 1 }
  if (start < row.spans.length && offset > row.spans[start]!.start) cursor += offset - row.spans[start]!.start
  start = cursor
  const end = Math.min(row.text.length, start + budget)
  return { ...publicRow(row, row.text.slice(start, end), start), totalChars: row.text.length,
    nextOffset: end < row.text.length ? projectedSourceOffset(row, end) : null }
}
