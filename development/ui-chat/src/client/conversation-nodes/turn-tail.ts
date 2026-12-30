import type { Context } from '@deepseek-ai/cordis'
import type {
  ConversationLocation, ConversationMatch, ConversationNodeContext, ConversationNodeDefinition, TurnLocation,
} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-llm-retry/types'
import type { SessionEvent } from 'dsh-nexttavern-native-session/types'
import { deriveTurnTokenUsage } from 'dsh-nexttavern-token-meter/client'
import type {
  AssistantChatData, FinalAssistantChatData, TurnTailChatData,
} from '../contract/chat-nodes.ts'
import { CHAT_SYNTHETIC_SEQ_OFFSETS, chatNode } from './common.ts'
import { phaseFromMatches, roleplayPhase, roleplayStory } from './roleplay-story.ts'

declare module '../contract/chat-nodes.ts' {
  interface ChatNodeDataMap {
    /** Completed-turn actions and extension tail. */
    'turn-tail': TurnTailChatData
  }
}

declare module '@deepseek-ai/dsh-client-ui-conversation/client' {
  interface ConversationTurnDataMap {
    /** Closing Assistant and footer facts derived for this completed Turn. */
    'turn-tail': TurnTailChatData
  }
}

interface TurnTailState {
  readonly turn: number
  readonly end?: ConversationMatch
}

// Turn totals consume only the durable matches registered below. Live
// deltas belong to the streaming nodes and never participate in a footer.

function turnCoordinates(event: Parameters<ConversationNodeDefinition['match']>[0]): {
  readonly turn: number
  readonly step?: number
} | undefined {
  if (event.type === 'assistant/message'
    || event.type === 'assistant/attempt'
    || event.type === 'step/start'
    || event.type === 'step/end') {
    return { turn: event.data.turn, step: event.data.step }
  }
  if (event.type === 'llm/retry' || event.type === 'llm/retry-started') {
    return { turn: event.data.turn, step: event.data.step }
  }
  return undefined
}

function tailLocation(
  context: ConversationNodeContext<TurnTailState>,
): Extract<ConversationLocation, { kind: 'turn' | 'step' }> | undefined {
  const start = context.start?.location
  if (start?.kind === 'turn') return start
  // An after-story marker can precede every loaded Turn boundary in a partial window.
  const turn = Number(context.id)
  for (const { location } of context.matches) {
    if ((location.kind === 'turn' || location.kind === 'step') && location.turn.turn === turn) return location
  }
  return undefined
}

function hasText(data: AssistantChatData): data is FinalAssistantChatData {
  return data.finalNode !== undefined
    && data.blocks.some(block => block.kind === 'text' && block.text.trim() !== '')
}

function ordinaryClosing(turn: TurnLocation): Readonly<FinalAssistantChatData> | null {
  let closing: Readonly<FinalAssistantChatData> | null = null
  for (const step of turn.steps) {
    const data = step.data.get('assistant-step')
    if (data !== undefined && hasText(data) && (closing === null || data.finalNode.seq > closing.finalNode.seq)) closing = data
  }
  return closing
}

function tailData(context: ConversationNodeContext<TurnTailState>): TurnTailChatData | null {
  const end = context.state === undefined
    ? context.matches.find(match => match.event.type === 'turn/end')
    : context.state.end
  if (end?.event.type !== 'turn/end') return null
  const turn = tailLocation(context)?.turn
  if (turn === undefined) return null
  const phase = phaseFromMatches(context.matches)
  const closing = phase === undefined ? ordinaryClosing(turn) : roleplayStory(turn, phase)
  const tokenUsage = context.start?.event.type === 'turn/start'
    ? deriveTurnTokenUsage(context.matches.map(match => match.event as SessionEvent))
    : undefined
  return {
    turn: end.event.data.turn,
    seq: end.event.seq,
    time: end.event.time,
    closing,
    branchUnavailable: closing === null || end.event.data.reason.kind === 'interrupted',
    ...tokenUsage === undefined ? {} : { tokenUsage },
  }
}

/** Completed-turn footer Definition independent of any Assistant row. */
export const turnTailDefinition: ConversationNodeDefinition<TurnTailState> = {
  kind: 'turn-tail',
  target: 'chat',
  match: (event) => {
    if (event.type === 'turn/start') return { id: String(event.data.turn), role: 'start' }
    if (event.type === 'turn/end') return { id: String(event.data.turn), role: 'update' }
    const phase = roleplayPhase(event)
    if (phase !== undefined) return { id: String(phase.turn), role: 'update' }
    if (event.type === 'tool/call' || event.type === 'tool/result') {
      return { id: String(event.data.turn), role: 'update' }
    }
    const coordinates = turnCoordinates(event)
    if (coordinates !== undefined) return { id: String(coordinates.turn), role: 'update' }
    return null
  },
  start: (_context, match) => {
    if (match.event.type !== 'turn/start') throw new Error('turn-tail start requires turn/start')
    return { turn: match.event.data.turn }
  },
  update: (context, match) => match.event.type === 'turn/end'
    ? { ...context.state, end: match }
    : context.state,
  publication: match => match.event.type === 'turn/end' ? 'immediate' : 'none',
  buildLocationData: (context, scope) => {
    if (scope !== 'turn') return null
    const value = tailData(context)
    return value === null ? null : {
      kind: 'turn',
      turn: value.turn,
      key: 'turn-tail',
      value,
    }
  },
  buildViewNode: (context) => {
    const location = tailLocation(context)
    if (location === undefined) return null
    const data = location.turn.data.get('turn-tail')
    return data === undefined ? null : chatNode(
      context, 'turn-tail', data.seq + CHAT_SYNTHETIC_SEQ_OFFSETS.finalizedFollowup, data, { location, groupTree: 'turn' },
    )
  },
}

/**
 * Register completed-Turn footer data and its Chat node contribution.
 * @param ctx - owning UI Conversation context.
 */
export function registerTurnTailConversationNode(ctx: Context): void {
  const match = turnTailDefinition.match.bind(turnTailDefinition)
  ctx.uiConversation.events.register({
    ...turnTailDefinition,
    match: {
      'turn/start': match,
      'user/message': match,
      'turn/end': match,
      'tool/call': match,
      'tool/result': match,
      'assistant/message': match,
      'assistant/attempt': match,
      'step/start': match,
      'step/end': match,
      'llm/retry': match,
      'llm/retry-started': match,
    },
  })
}
