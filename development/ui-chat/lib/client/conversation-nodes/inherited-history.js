// Generated from runtime/alpha3/compat/ui-chat/src/client/conversation-nodes/inherited-history.ts; edit the TypeScript source.
import { chatNode } from "./common.js";
/**
 * One divider at the latest inherited `session/end-seed` marker in the loaded
 * window. Ordered Context matches supply its position, including after older
 * pages load. A cut inside a Turn stays outside that Turn's process disclosure.
 */
export const inheritedHistoryDefinition = {
    kind: 'inherited-history',
    target: 'chat',
    match: event => event.type === 'session/end-seed' && event.data.inherited === true
        ? { id: 'inherited-history', role: 'start' }
        : null,
    start: () => null,
    update: () => null,
    buildViewNode: (context) => {
        const latest = context.matches.at(-1);
        /* v8 ignore next -- this Context exists only after matching a durable inherited marker. */
        if (latest === undefined)
            return null;
        return chatNode(context, 'inherited-history', latest.event.seq, {}, {
            location: latest.location, groupTree: 'turn',
        });
    },
};
/**
 * Register the inherited-history divider contribution.
 * @param ctx - owning UI Conversation context.
 */
export function registerInheritedHistoryConversationNode(ctx) {
    ctx.uiConversation.events.register(inheritedHistoryDefinition);
}
