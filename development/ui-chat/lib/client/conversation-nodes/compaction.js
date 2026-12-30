// Generated from runtime/alpha3/compat/ui-chat/src/client/conversation-nodes/compaction.ts; edit the TypeScript source.
import { chatNode, contextLocation } from "./common.js";
import { compactSource, compactSummary, updateCompactionState } from "./command.js";
function fallbackState(context) {
    const ended = context.matches.find(match => match.event.type === 'compaction/end');
    const summary = context.matches.find(match => match.event.type === 'compaction/summary');
    const checkpoint = context.matches.find(match => compactSource(match.event) !== undefined);
    return {
        ...ended === undefined ? {} : { ended },
        ...summary === undefined ? {} : { summary },
        ...checkpoint === undefined ? {} : { checkpoint },
    };
}
/** Automatic compaction lifecycle and landed checkpoint Definition. */
export const compactionDefinition = {
    kind: 'compaction',
    target: 'chat',
    match: (event) => {
        const checkpoint = compactSource(event);
        if (checkpoint !== undefined && checkpoint.sourceCommandId === undefined) {
            return { id: checkpoint.compactionId, role: 'update' };
        }
        if (event.type === 'compaction/start'
            || event.type === 'compaction/summary'
            || event.type === 'compaction/end') {
            if (event.data.sourceCommandId !== undefined)
                return null;
            const compactionId = event.data.compactionId;
            if (typeof compactionId !== 'string' || compactionId === '')
                return null;
            return { id: compactionId, role: event.type === 'compaction/start' ? 'start' : 'update' };
        }
        return null;
    },
    start: () => ({}),
    update: (context, match) => match.event.type === 'compaction/end'
        ? { ...context.state, ended: match }
        : updateCompactionState(context.state, match),
    buildViewNode: (context) => {
        const state = context.state ?? fallbackState(context);
        if (state.checkpoint === undefined) {
            const anchor = context.start ?? state.ended;
            if (anchor === undefined)
                return null;
            const location = contextLocation(context);
            const closed = (location.kind === 'turn' || location.kind === 'step') && location.turn.status === 'closed';
            const ended = state.ended?.event;
            const progress = ended?.type === 'compaction/end'
                ? { kind: 'compaction-progress', status: 'ended', ...ended.data.error === undefined ? {} : { error: ended.data.error } }
                : { kind: 'compaction-progress', status: closed ? 'interrupted' : 'running' };
            return chatNode(context, 'compaction', anchor.event.seq, progress);
        }
        const marker = compactSummary(state.summary, state.checkpoint);
        return chatNode(context, 'compaction', marker.seq, marker);
    },
};
/**
 * Register the automatic-compaction business contribution.
 * @param ctx - owning UI Conversation context.
 */
export function registerCompactionConversationNode(ctx) {
    ctx.uiConversation.events.register(compactionDefinition);
}
