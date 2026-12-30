/**
 * Durable projection state for the two loop-owned surface messages the system
 * prompt plugin forms: the system prompt (surface node 0 and any in-history
 * replacement) and the dynamic runtime-context snapshot.
 * @module @deepseek-ai/dsh-agent-loop/runtime-context
 */

import { createSystemMessage, createUserMessage } from 'dsh-nexttavern-native-llm'
import type { ContextFormed, ContextSnapshotSection, Message } from 'dsh-nexttavern-native-llm'
import type { Session, SessionEvent, SessionSeq, SurfaceIntent, SystemMessage, UserMessage } from 'dsh-nexttavern-native-session'
import { isReplacementSurfaceEvent } from 'dsh-nexttavern-native-session'
import type { Context } from '@deepseek-ai/cordis'
import { deepEqualJson } from '@deepseek-ai/dsh-util-values'
import {renderPrompt} from '@deepseek-ai/dsh-system-prompt'
import type {PromptAssembly} from '@deepseek-ai/dsh-system-prompt'
declare module 'dsh-nexttavern-native-llm/types' {
  interface MessageSourceMap {
    'runtime-context': { kind: 'runtime-context' } & ContextFormed
  }
}

const SOURCE = 'runtime-context'
const CLEARED = '<system-reminder>\nCurrent runtime context: none. Earlier runtime-context snapshots no longer apply.\n</system-reminder>'

function isOwned(message: UserMessage): boolean {
  return message.source.kind === SOURCE
}

/** Older runtime-context messages may omit the structured snapshot contributions. */
function sectionsOf(message: UserMessage): readonly ContextSnapshotSection[] | undefined {
  return message.source.kind === SOURCE && message.source.form === 'snapshot' ? message.source.sections : undefined
}

function textOf(message: Message): string | undefined {
  const [block] = message.content
  return message.content.length === 1 && block?.type === 'text' ? block.text : undefined
}

/** One uncommitted system-prompt surface operation for request admission or reconciliation. */
export interface SystemPromptCommit {
  /** Rendered prompt or empty content: an empty head records no prompt; empty tails are dormant. */
  message: SystemMessage
  /** `append` for a new system node, otherwise a replacement of one surviving system node. */
  intent: SurfaceIntent<'system/message'>
}

/** The request-series facts one prompt decision is made under. */
export interface SystemPromptDecisionInput {
  readonly attribution?:{readonly schemaVersion:1;readonly parts:readonly {readonly category:string;readonly characters:number}[]}
  /** Whether the prepared route for this attempt reads a later `system` message as the effective prompt. */
  inHistory: boolean
  /**
   * Whether prompt admission must consolidate: a pre-step listener declared a
   * new series, the surface changed since the last request, or assembled tools
   * changed on a route without tool-update support.
   */
  startsSeries: boolean
}

const AUTHOR_SECTIONS=new Set(['roleplay:cards','roleplay:rules','roleplay:examples','roleplay:community-preset',
  'roleplay:lore-before-character','roleplay:lore-after-character','roleplay:lore-before-examples','roleplay:lore-after-examples'])

/** RC5 already rendered each active section into its own block. Retirements,
 * supersession notices and other blocks stay with the fixed system cost. */
export function attributeSystemUpdate(message:SystemMessage):SystemMessage {
  let parts:{category:string;characters:number}[]|undefined
  for(const section of message.source.sections??[]) {
    if(section.state!=='active'||!AUTHOR_SECTIONS.has(section.name))continue
    const block=message.content[section.contentIndex]
    if(block?.type!=='text'||!block.text)continue
    parts??=message.content.map(row=>({category:'systemFixed',characters:row.type==='text'?row.text.length:0}))
    parts[section.contentIndex]!.category='authorEffective'
  }
  return parts?{...message,source:{...message.source,requestAttribution:{schemaVersion:1,parts}}} as SystemMessage:message
}

/** Render each real section once with the host renderer. Persist only part
 * character counts alongside the already-owned system message, never a
 * duplicate body. The host still owns interpolation and blank-line joining. */
export function renderAttributedSystemPrompt(assembly:PromptAssembly) {
  const sections=assembly.sections.map(section=>({...section,interpolate:false as const,
    text:renderPrompt({...assembly,sections:[section]})}))
  const parts=sections.filter(section=>section.text.length>0).flatMap((section,index)=>[
    ...index?[{category:'systemFixed',characters:2}]:[],
    {category:AUTHOR_SECTIONS.has(section.name)?'authorEffective':'systemFixed',characters:section.text.length}])
  return {text:renderPrompt({...assembly,sections}),attribution:{schemaVersion:1 as const,parts}}
}

/** Committed events from the newest backward; the restore scans stop at the first match. */
function eventsNewestFirst(session: Session): readonly SessionEvent[] {
  // oxlint-disable-next-line typescript/no-deprecated -- Existing Session history read; migration deferred.
  return session.snapshotEvents().toReversed()
}

/**
 * Decides how a rendered system prompt reaches the surface without owning the
 * commit. The first prompt, even empty, reserves surface node 0.
 * A capable continuing series appends changed nonempty text after the
 * cached history. An incapable route, broken series, or cleared prompt instead
 * normalizes the first system node and empties later active nodes. Dormant empty
 * tails do not supply effective text or require repeated replacements.
 */
export class SystemPromptProjection {
  constructor(private readonly session: Session) {}

  /** The surviving `system/message` nodes in surface order. */
  private systemNodes(): { seq: SessionSeq; text: string | undefined }[] {
    const nodes: { seq: SessionSeq; text: string | undefined }[] = []
    for (const {seq} of this.session.surface.systemNodes) {
      // oxlint-disable-next-line typescript/no-deprecated -- Existing Session history read; migration deferred.
      const event = this.session.eventAt(seq)
      if (event?.type !== 'system/message') continue
      const content = event.data.message.content
      const text = content.length === 0 ? '' : textOf(event.data.message)
      nodes.push({ seq, text })
    }
    return nodes
  }

  /** Reject an unreadable future system write before a caller consumes pending input. */
  assertCanProject(): void {
    const head = this.session.surface.nodes[0]
    if (head !== undefined && this.session.eventAt(head)?.type !== 'system/message') {
      throw new Error('session surface has no protected system prompt head')
    }
  }

  /**
   * Reconcile effective text and retained nodes with the prepared route and series.
   * @param rendered - the fully rendered system prompt; `''` when none is active.
   * @param input - the route capability and series facts for this step.
   * @returns ordered per-node updates; an empty list means no update is needed.
   */
  project(rendered: string, input: SystemPromptDecisionInput): SystemPromptCommit[] {
    this.assertCanProject()
    const nodes = this.systemNodes()
    const head = nodes[0]
    if (head === undefined) {
      return [{ message: this.message(rendered,input.attribution), intent: { surfaceOp: 'append' } }]
    }
    const latest = nodes.findLast(node => node.text !== '') ?? head
    if (!input.inHistory || input.startsSeries || rendered.length === 0) {
      const updates = nodes.slice(1).filter(node => node.text !== '')
        .map(node => this.replace(node.seq, ''))
      if (head.text !== rendered) updates.push(this.replace(head.seq, rendered,input.attribution))
      return updates
    }
    if (latest.text === rendered) return []
    return [{ message: this.message(rendered,input.attribution), intent: { surfaceOp: 'append' } }]
  }

  private message(text:string,attribution?:SystemPromptDecisionInput['attribution']):SystemMessage {
    const message=createSystemMessage(text)
    return attribution&&text?{...message,source:{...message.source,requestAttribution:attribution}} as SystemMessage:message
  }

  private replace(seq: SessionSeq, text: string,attribution?:SystemPromptDecisionInput['attribution']): SystemPromptCommit {
    return {
      message: this.message(text,attribution),
      intent: { surfaceOp: { op: 'replace', startSeq: seq, endSeq: seq }, sourceEventSeqs: [seq] },
    }
  }
}

/** Tracks the last retained runtime-context snapshot without owning its commit. */
export class RuntimeContextProjection {
  /** `undefined` means no snapshot ever existed; `null` means none is retained. */
  private retained: { seq: SessionSeq; sections: readonly ContextSnapshotSection[] | undefined } | null | undefined

  /**
   * Restore projection state once, then follow authoritative session events.
   * @param ctx - agent-scoped event context.
   * @param session - session receiving projected messages.
   */
  constructor(ctx: Context, session: Session) {
    const surface = new Set(session.surface.nodes)
    for (const event of eventsNewestFirst(session)) {
      if (event.type !== 'user/message' || !isOwned(event.data)) continue
      this.retained ??= null
      if (surface.has(event.seq)) {
        this.retained = { seq: event.seq, sections: sectionsOf(event.data) }
        break
      }
    }

    ctx.on('session/event', (subject, event) => {
      if (subject !== session) return
      if (event.type === 'user/message' && isOwned(event.data)) {
        this.retained = { seq: event.seq, sections: sectionsOf(event.data) }
      } else if (this.retained
        && isReplacementSurfaceEvent(event)
        && event.sourceEventSeqs?.includes(this.retained.seq) === true) {
        this.retained = null
      }
    })
  }

  /**
   * Create an uncommitted reminder only when the retained value differs.
   * The first snapshot omits supersession; later snapshots also override facts
   * retained in compaction summaries. Proposals do not advance committed state.
   * @param sections - named contributions that formed the current snapshot.
   * @returns a candidate user message, or `undefined` when no update is needed.
   */
  project(sections: readonly ContextSnapshotSection[]): UserMessage | undefined {
    const previous = this.retained?.sections
    if (this.retained === undefined && sections.length === 0) return
    if (previous !== undefined && deepEqualJson(previous, sections)) return
    const intro = this.retained === undefined
      ? 'The following information describes your current session:'
      : 'The following information describes your current session. It replaces earlier versions of this context, including any retained in conversation summaries.'
    const body = sections.map(section => section.text).join('\n\n')
      .replace(/<\/system-reminder\s*>/gi, tag => `<\\${tag.slice(1)}`)
    const snapshot = sections.length === 0
      ? CLEARED
      : `<system-reminder>\n${intro}\n\n${body}\n</system-reminder>`
    return createUserMessage({
      content: [{ type: 'text', text: snapshot }],
      source: { kind: SOURCE, form: 'snapshot', sections },
    })
  }
}
