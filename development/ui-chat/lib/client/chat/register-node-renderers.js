// Generated from runtime/alpha3/compat/ui-chat/src/client/chat/register-node-renderers.ts; edit the TypeScript source.
import { compactionRows } from "./compaction-preview.js";
import { NS } from "../locale.js";
import { AssistantNodeView } from "./AssistantNodeView.js";
import { sessionExecutionHost, sessionFilePath } from "../file-path.js";
import { CommandNodeView, ManualCompactionNodeView } from "./CommandNodeView.js";
import { CompactionNodeView, ContextMessageNodeView, InheritedHistoryNodeView, RetryNodeView, TurnErrorNodeView, TurnMaxTokensNodeView, UnknownNodeView, UserMessageNodeView, } from "./MessageItem.js";
import { DefaultReasoningBody, ReasoningContent } from "./ReasoningContent.js";
import { SystemPromptNodeView } from "./SystemPromptRow.js";
import { TurnProcessNodeView } from "./TurnProcessNodeView.js";
import { TurnTailNodeView } from "./TurnTailNodeView.js";
import { TurnTriggerNodeView } from "./TurnTriggerNodeView.js";
/**
 * Register this package's business renderers behind the keyed Chat Node seat.
 * @param ctx - owning UI Conversation context.
 * @param performanceUsage - live statistics detail preference.
 */
export function registerChatNodeRenderers(ctx, performanceUsage) {
    const injectCompaction = compactionRows(ctx);
    ctx.effect(() => ctx.slots.registerFactory({
        name: 'conversation.chat.reasoning.content',
        scope: 'root',
        locale: NS,
    }, ReasoningContent));
    ctx.slots.inject('conversation.chat.reasoning.body', () => ctx.slots.register({
        name: 'conversation.chat.reasoning.body',
        priority: 100,
    }, DefaultReasoningBody));
    ctx.slots.inject('conversation.chat.node', () => ctx.slots.register({
        name: 'conversation.chat.node', key: 'user', locale: NS,
        children: {
            'conversation.chat.user.before': { kind: 'chain', scope: 'session' },
            'conversation.chat.user-actions': { kind: 'list', scope: 'session' },
        },
    }, UserMessageNodeView));
    // Steering rows share the renderer without owning the message-source seat.
    ctx.slots.inject('conversation.chat.node', () => ctx.slots.register({
        name: 'conversation.chat.node', key: 'steering', locale: NS,
        inject: () => ({ renderSlotChain: () => null, renderSlot: () => null }),
    }, UserMessageNodeView));
    ctx.slots.inject('conversation.chat.node', () => ctx.slots.register({ name: 'conversation.chat.node', key: 'context', locale: NS }, ContextMessageNodeView));
    ctx.slots.inject('conversation.chat.node', () => ctx.slots.register({ name: 'conversation.chat.node', key: 'turn-trigger', locale: NS }, TurnTriggerNodeView));
    ctx.slots.inject('conversation.chat.node', () => ctx.slots.register({ name: 'conversation.chat.node', key: 'system-prompt', locale: NS }, SystemPromptNodeView));
    ctx.slots.inject('conversation.chat.node', () => ctx.slots.register({
        name: 'conversation.chat.node',
        key: 'assistant-step',
        locale: NS,
        children: {
            'conversation.chat.reasoning.body': { kind: 'single', scope: 'session' },
            'conversation.chat.message.images': { kind: 'single', scope: 'session' },
        },
        inject: (sessionId) => ({
            resolveFilePath: sessionFilePath(ctx, sessionId),
            resolveFileHost: () => sessionExecutionHost(ctx, sessionId)?.id,
            fileMentions: (owner, getFileTriggerProps) => ctx.get('chatFileMentions')?.forClosing(owner, sessionId, getFileTriggerProps),
        }),
    }, AssistantNodeView));
    ctx.slots.inject('conversation.chat.node', () => ctx.slots.register({
        name: 'conversation.chat.node',
        key: 'command',
        locale: NS,
        children: { 'conversation.chat.commandview': { kind: 'keyed', scope: 'session' } },
    }, CommandNodeView));
    ctx.slots.inject('conversation.chat.node', () => ctx.slots.register({ name: 'conversation.chat.node', key: 'manual-compaction', locale: NS, inject: injectCompaction }, ManualCompactionNodeView));
    ctx.slots.inject('conversation.chat.node', () => ctx.slots.register({ name: 'conversation.chat.node', key: 'compaction', locale: NS, inject: injectCompaction }, CompactionNodeView));
    ctx.slots.inject('conversation.chat.node', () => ctx.slots.register({ name: 'conversation.chat.node', key: 'inherited-history', locale: NS }, InheritedHistoryNodeView));
    ctx.slots.inject('conversation.chat.node', () => ctx.slots.register({ name: 'conversation.chat.node', key: 'model-retry', locale: NS }, RetryNodeView));
    ctx.slots.inject('conversation.chat.node', () => ctx.slots.register({ name: 'conversation.chat.node', key: 'turn-error', locale: NS }, TurnErrorNodeView));
    ctx.slots.inject('conversation.chat.node', () => ctx.slots.register({ name: 'conversation.chat.node', key: 'turn-max-tokens', locale: NS }, TurnMaxTokensNodeView));
    ctx.slots.inject('conversation.chat.node', () => ctx.slots.register({ name: 'conversation.chat.node', key: 'turn-process', locale: NS }, TurnProcessNodeView));
    ctx.slots.inject('conversation.chat.node', () => ctx.slots.register({
        name: 'conversation.chat.node',
        key: 'turn-tail',
        locale: NS,
        inject: () => ({ hooks: { performanceUsage } }),
        children: {
            'conversation.chat.turnTail': { kind: 'list', scope: 'session' },
            'conversation.chat.assistant-actions': { kind: 'list', scope: 'session' },
            'conversation.chat.roleplay-failure-actions': { kind: 'list', scope: 'session' },
        },
    }, TurnTailNodeView));
    ctx.slots.inject('conversation.chat.node', () => ctx.slots.register({ name: 'conversation.chat.node', key: 'unknown', locale: NS }, UnknownNodeView));
}
