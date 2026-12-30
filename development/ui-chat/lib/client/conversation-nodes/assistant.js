// Generated from runtime/alpha3/compat/ui-chat/src/client/conversation-nodes/assistant.ts; edit the TypeScript source.
import { isAppendSurfaceEvent } from 'dsh-nexttavern-native-session/surface';
import { CHAT_SYNTHETIC_SEQ_OFFSETS, chatNode } from "./common.js";
import { emptyAssistantBlock, toAssistantBlock, toAssistantBlocks, } from "./event-projection.js";
function initialState(turn, step) {
    return {
        turn,
        step,
        blocks: [],
        visibleByIndex: [],
        visibleBlocks: 0,
        firstVisibleSeq: undefined,
        firstVisibleTime: undefined,
        final: undefined,
        usage: undefined,
    };
}
function compactBlocks(blocks) {
    return blocks.filter((block) => block !== undefined);
}
function blockIsVisible(block) {
    if (block === undefined || block.kind === 'tool-call')
        return false;
    if (block.kind === 'text' || block.kind === 'reasoning')
        return block.text.trim() !== '';
    return true;
}
function hasVisibleContent(blocks) {
    return blocks.some(blockIsVisible);
}
function hasInterruptionEvidence(blocks) {
    return blocks.some((block) => {
        if (block.kind === 'text' || block.kind === 'reasoning')
            return block.text.trim() !== '';
        return true;
    });
}
function updateChunk(state, chunk, seq, time) {
    if (chunk.type === 'tool-call-delta') {
        const previous = state.blocks[chunk.index];
        if (previous?.kind === 'tool-call' && previous.callId !== ''
            && (chunk.name === undefined || chunk.name === previous.name))
            return state;
    }
    const blocks = [...state.blocks];
    let changedIndex = -1;
    let previousVisible = false;
    let nextVisible = false;
    switch (chunk.type) {
        case 'block-start':
            changedIndex = chunk.index;
            previousVisible = state.visibleByIndex[chunk.index] === true;
            blocks[chunk.index] = emptyAssistantBlock(chunk.blockType);
            nextVisible = blockIsVisible(blocks[chunk.index]);
            break;
        case 'text-delta': {
            const previous = blocks[chunk.index];
            changedIndex = chunk.index;
            previousVisible = state.visibleByIndex[chunk.index] === true;
            blocks[chunk.index] = { kind: 'text', text: (previous?.kind === 'text' ? previous.text : '') + chunk.text };
            nextVisible = (previous?.kind === 'text' && previousVisible) || chunk.text.trim() !== '';
            break;
        }
        case 'reasoning-delta': {
            const previous = blocks[chunk.index];
            changedIndex = chunk.index;
            previousVisible = state.visibleByIndex[chunk.index] === true;
            blocks[chunk.index] = { kind: 'reasoning', text: (previous?.kind === 'reasoning' ? previous.text : '') + chunk.text };
            nextVisible = (previous?.kind === 'reasoning' && previousVisible) || chunk.text.trim() !== '';
            break;
        }
        case 'tool-call-delta': {
            const previous = blocks[chunk.index];
            changedIndex = chunk.index;
            previousVisible = state.visibleByIndex[chunk.index] === true;
            // Tool Nodes own streamed arguments; Assistant protocol blocks retain identity until full settlement.
            blocks[chunk.index] = {
                kind: 'tool-call',
                callId: (previous?.kind === 'tool-call' ? previous.callId : '') || String(chunk.id),
                name: chunk.name ?? (previous?.kind === 'tool-call' ? previous.name : ''),
                argsRaw: previous?.kind === 'tool-call' ? previous.argsRaw : '',
            };
            break;
        }
        case 'block-end':
            changedIndex = chunk.index;
            previousVisible = state.visibleByIndex[chunk.index] === true;
            blocks[chunk.index] = toAssistantBlock(chunk.block);
            nextVisible = blockIsVisible(blocks[chunk.index]);
            break;
        case 'usage':
            return { ...state, usage: chunk.usage };
        default:
            return state;
    }
    const visibleBlocks = state.visibleBlocks
        - Number(previousVisible)
        + Number(nextVisible);
    let visibleByIndex = state.visibleByIndex;
    if (previousVisible !== nextVisible) {
        const next = [...visibleByIndex];
        next[changedIndex] = nextVisible;
        visibleByIndex = next;
    }
    return {
        ...state,
        blocks,
        visibleByIndex,
        visibleBlocks,
        ...visibleBlocks > 0 && state.firstVisibleSeq === undefined
            ? { firstVisibleSeq: seq, firstVisibleTime: time }
            : {},
    };
}
function settleMessage(state, match, event) {
    if (!isAppendSurfaceEvent(event))
        return state;
    const blocks = toAssistantBlocks(event.data.message.content);
    const visibleByIndex = blocks.map(blockIsVisible);
    return {
        ...state,
        blocks,
        visibleByIndex,
        visibleBlocks: visibleByIndex.reduce((count, visible) => count + Number(visible), 0),
        final: match,
        usage: event.data.usage,
    };
}
function closedBoundary(location) {
    if (location.kind === 'step' && location.step.status === 'closed' && location.step.end !== undefined) {
        return location.step.end;
    }
    if ((location.kind === 'step' || location.kind === 'turn')
        && location.turn.status === 'closed' && location.turn.end !== undefined) {
        return location.turn.end;
    }
    return undefined;
}
function finalNode(state, context) {
    const final = state.final;
    if (final?.event.type === 'assistant/message') {
        const event = final.event;
        return {
            kind: 'assistant',
            seq: event.seq,
            messageId: event.data.message.id,
            time: event.time,
            turn: state.turn,
            step: state.step,
            blocks: toAssistantBlocks(event.data.message.content),
            usage: event.data.usage,
            ...event.data.interrupted === true ? { interrupted: true } : {},
        };
    }
    const location = context.start?.location ?? context.matches.at(-1)?.location;
    const boundary = location === undefined ? undefined : closedBoundary(location);
    if (boundary === undefined)
        return undefined;
    const blocks = compactBlocks(state.blocks);
    if (!hasInterruptionEvidence(blocks))
        return undefined;
    return {
        kind: 'assistant',
        seq: boundary.seq + CHAT_SYNTHETIC_SEQ_OFFSETS.interruptedAssistant,
        time: boundary.time,
        turn: state.turn,
        step: state.step,
        blocks,
        interrupted: true,
    };
}
function fallbackState(context) {
    let state;
    for (const match of context.matches) {
        if (match.event.type === 'assistant/live-chunk') {
            state ??= initialState(match.event.data.turn, match.event.data.step);
            state = updateChunk(state, match.event.data.chunk, match.event.seq, match.event.time);
            continue;
        }
        if (match.event.type === 'assistant/message') {
            state ??= initialState(match.event.data.turn, match.event.data.step);
            state = settleMessage(state, match, match.event);
            continue;
        }
        if (match.event.type === 'llm/retry' && state !== undefined) {
            state = initialState(state.turn, state.step);
        }
    }
    return state;
}
function projectAssistant(context) {
    const state = context.state ?? fallbackState(context);
    if (state === undefined)
        return undefined;
    const settled = finalNode(state, context);
    const presentationSeq = (settled?.interrupted === true ? settled.seq : state.firstVisibleSeq ?? settled?.seq)
        ?? context.matches[0]?.event.seq ?? 0;
    let status = 'running';
    if (settled !== undefined)
        status = settled.interrupted === true ? 'interrupted' : 'settled';
    return {
        status,
        turn: state.turn,
        step: state.step,
        blocks: settled?.blocks ?? compactBlocks(state.blocks),
        time: state.firstVisibleTime ?? settled?.time ?? context.matches[0]?.event.time ?? 0,
        presentationSeq,
        ...state.usage === undefined ? {} : { usage: state.usage },
        ...settled === undefined ? {} : { finalNode: settled },
    };
}
function publishedAssistantData(context) {
    const location = context.start?.location ?? context.matches.at(-1)?.location;
    return location?.kind === 'step' ? location.step.data.get('assistant-step') : undefined;
}
/** Per-step Assistant lifecycle; materialized keys survive cleared stream content as hidden Nodes. */
export const assistantDefinition = {
    kind: 'assistant-step',
    target: 'chat',
    match: (event) => {
        if (event.type === 'step/start')
            return { id: `${event.data.turn}:${event.data.step}`, role: 'start' };
        if (event.type === 'assistant/live-chunk'
            || (event.type === 'assistant/message' && isAppendSurfaceEvent(event))) {
            return { id: `${event.data.turn}:${event.data.step}`, role: 'update' };
        }
        if (event.type === 'llm/retry') {
            return { id: `${event.data.turn}:${event.data.step}`, role: 'update' };
        }
        return null;
    },
    start: (_context, match) => {
        if (match.event.type !== 'step/start')
            throw new Error('assistant-step start requires step/start');
        return initialState(match.event.data.turn, match.event.data.step);
    },
    update: (context, match) => {
        if (match.event.type === 'assistant/live-chunk') {
            return updateChunk(context.state, match.event.data.chunk, match.event.seq, match.event.time);
        }
        if (match.event.type === 'assistant/message')
            return settleMessage(context.state, match, match.event);
        if (match.event.type === 'llm/retry') {
            return initialState(context.state.turn, context.state.step);
        }
        return context.state;
    },
    publication: (match) => {
        if (match.event.type === 'step/start')
            return 'none';
        if (match.event.type !== 'assistant/live-chunk')
            return 'immediate';
        const type = match.event.data.chunk.type;
        return type === 'usage' || type === 'finish' ? 'none' : 'animation-frame';
    },
    buildLocationData: (context, scope) => {
        if (scope !== 'step')
            return null;
        const projected = projectAssistant(context);
        if (projected === undefined)
            return null;
        return {
            kind: 'step',
            turn: projected.turn,
            step: projected.step,
            key: 'assistant-step',
            value: projected,
        };
    },
    buildViewNode: (context) => {
        const current = context.current.get('chat');
        const state = context.state ?? fallbackState(context);
        const data = publishedAssistantData(context);
        if (state === undefined || data === undefined) {
            return current == null ? null : { ...current, visibility: 'hidden' };
        }
        const settled = data.finalNode;
        const visible = settled === undefined ? state.visibleBlocks > 0 : hasVisibleContent(data.blocks);
        if (settled === undefined && !visible && current == null)
            return null;
        // A successful message retains its live anchor alongside pending Tool calls.
        return chatNode(context, 'assistant-step', data.presentationSeq, data, {
            visibility: settled?.interrupted === true || visible ? 'visible' : 'hidden',
        });
    },
};
/**
 * Register the Assistant lifecycle business contribution.
 * @param ctx - owning UI Conversation context.
 */
export function registerAssistantConversationNode(ctx) {
    const match = assistantDefinition.match.bind(assistantDefinition);
    ctx.uiConversation.events.register({
        ...assistantDefinition,
        match: {
            'step/start': match,
            'assistant/live-chunk': match,
            'assistant/message': match,
            'llm/retry': match,
        },
    });
}
