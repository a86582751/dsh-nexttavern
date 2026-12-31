// Generated from runtime/alpha3/compat/ui-chat/src/client/apply.ts; edit the TypeScript source.
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store';
import { fileAddressFor } from '@deepseek-ai/dsh-util-workspace-path';
import { EMPTY_CHAT_SNAPSHOT } from "./contract/snapshot.js";
import { ApprovalCommand } from "./chat/ApprovalCommand.js";
import { sessionExecutionHost, sessionFilePath } from "./file-path.js";
import { ChatView } from "./chat/ChatView.js";
import { ChatFlow } from "./chat/ChatFlow.js";
import { registerChatNodeRenderers } from "./chat/register-node-renderers.js";
import { UserContent } from "./chat/UserContent.js";
import { ActivityPill, UsagePill } from "./chat/StatsPills.js";
import { registerConversationNodes } from "./conversation-nodes/register.js";
import { registerFenceLayers } from "./fence/register.js";
import { QuotaNoticeHost } from "./chat/QuotaNoticeHost.js";
import { en, ja, es, fr, de, ru, pt, NS, zh } from "./locale.js";
import { TranscriptViewRow } from "./settings/TranscriptViewRow.js";
import { createChatStore } from "./stores.js";
import { TranscriptViewPolicy } from "./transcript-view.js";
import { derivePresentationPolicy } from "./presentation-policy.js";
import { CHAT_SETTINGS_NAMESPACE, DEFAULT_LINK_OPENING, DEFAULT_TRANSCRIPT_VIEW_MODE } from "../chat-settings.js";
import { LinkOpeningRow } from "./settings/LinkOpeningRow.js";
import { PerformanceUsageRow } from "./settings/PerformanceUsageRow.js";
import { PerformanceUsagePolicy } from "./performance-usage.js";
import { useTurnDataValue } from "./chat/use-turn-data.js";
import { bindDisclosure } from "./chat/use-disclosure.js";
import { useFlowHidden, useMotionHidden } from "./chat/flow-motion.js";
/** Bind group and header visibility to the viewport of one flow render. */
export const CHAT_FLOW_INJECT = {
    hooks: {
        groupAction: (_standard, { motion }) => function useGroupAction(hidden, reveal) {
            return useFlowHidden(hidden, reveal, motion);
        },
        groupHeaderAction: (_standard, { motion }) => function useGroupHeaderAction(ref, hidden) {
            useMotionHidden(ref, hidden, motion);
        },
    },
};
/** Bind node-local sources and forward the flow's existing visibility hook. */
export const CHAT_NODE_INJECT = {
    hooks: {
        turnData: (_standard, { turnData }) => function useTurnData(key) {
            return useTurnDataValue(turnData, key);
        },
        disclosure: (_standard, { disclosureReset }) => bindDisclosure(disclosureReset),
        groupAction: (_standard, { useGroupAction }) => useGroupAction,
        presentation: (_standard, { usePresentation }) => usePresentation,
    },
};
/** Services required by the Chat target and its presentation registrations. */
export const inject = [
    'slots', 'sessions', 'uiWorkspace', 'uiSession', 'uiConversation', 'locale',
    'configForms', 'connection', 'remote', 'remote:session', 'sidebarRight', 'fileDrag',
];
/**
 * Mount all Chat-owned contributions.
 * @param ctx - Client root context.
 */
export function apply(ctx) {
    const quotaNotice = createSnapshotStore(null);
    let quotaNoticeSeq = 0;
    // Each hold is its own token, so a release can only drop the hold it was
    // issued for: one arriving after a dismissal or a later acquisition leaves
    // that newer hold alone.
    const quotaNoticeHolds = new Set();
    const chatSources = new WeakMap();
    const quotaSubscriptions = new Set();
    ctx.effect(() => async () => {
        await Promise.all([...quotaSubscriptions].map(dispose => dispose()));
    }, 'ui-chat: live quota notices');
    const chatSource = (binding) => {
        let source = chatSources.get(binding);
        if (source === undefined) {
            // One live quota failure publishes one frame-wide notice; history
            // replacement or paging never does, because an old failure scrolling
            // back into view is not news.
            const dispose = binding.ctx.effect(() => {
                // Live quota failures are reported only while a rendering reference retains the Session's Conversation.
                const retainInfo = ctx.sessions.retainInfo(binding.sessionId);
                const retained = () => ctx.sessions.binding(binding.sessionId) === binding
                    && (retainInfo.getSnapshot().retainedFacets?.conversation ?? 0) > 0;
                let stopEvents;
                const follow = () => {
                    if (!retained()) {
                        stopEvents?.();
                        stopEvents = undefined;
                        return;
                    }
                    stopEvents ??= binding.eventSource.subscribe(() => {
                        // A dispatch in progress keeps calling copied listeners after unsubscription.
                        if (!retained())
                            return;
                        const { change } = binding.eventSource.getSnapshot();
                        if (change.kind !== 'append')
                            return;
                        for (const { event } of change.entries) {
                            if (event.type !== 'turn/end' || event.data.reason.kind !== 'error')
                                continue;
                            const { code } = event.data.reason.error;
                            if (quotaNoticeHolds.size > 0 || (code !== 'QUOTA' && code !== 'ACCOUNT_QUOTA'))
                                continue;
                            quotaNotice.set({ code, seq: ++quotaNoticeSeq });
                        }
                    });
                };
                const stopRetained = retainInfo.subscribe(follow);
                follow();
                return () => {
                    stopRetained();
                    stopEvents?.();
                    chatSources.delete(binding);
                    quotaSubscriptions.delete(dispose);
                };
            }, 'ui-chat: Provider binding quota notices');
            quotaSubscriptions.add(dispose);
            const target = ctx.uiConversation.binding(binding).target('chat');
            source = {
                getSnapshot: () => target.getSnapshot() ?? EMPTY_CHAT_SNAPSHOT,
                subscribe: listener => target.subscribe(listener),
            };
            chatSources.set(binding, source);
        }
        return source;
    };
    registerConversationNodes(ctx);
    ctx.uiSession.provide({
        hooks: ['chat'],
        resolve: binding => ({ hooks: { chat: chatSource(binding) } }),
    });
    ctx.effect(() => ctx.locale.register(NS, { zh, en, ja, es, fr, de, ru, pt }), 'ui-chat: dictionaries');
    const t = ctx.locale.bind(NS);
    const chatStore = createChatStore();
    const chatScrollPositions = new Map();
    const chatSettings = ctx.configForms.get(CHAT_SETTINGS_NAMESPACE);
    const linkOpening = createSnapshotStore(chatSettings.getSnapshot().value?.linkOpening ?? DEFAULT_LINK_OPENING);
    ctx.effect(() => chatSettings.subscribe(() => {
        const accepted = chatSettings.getSnapshot().value?.linkOpening;
        if (accepted !== undefined)
            linkOpening.set(accepted);
    }));
    ctx.inject(['sidebarRightTabs'], (scope) => {
        const tabs = scope.sidebarRightTabs;
        const browserAvailable = {
            getSnapshot: () => tabs.get('browser') !== undefined,
            subscribe: listener => tabs.subscribe(listener),
        };
        scope.slots.inject('settings.general.group.interaction.item', () => scope.slots.register({
            name: 'settings.general.group.interaction.item',
            id: 'link-opening',
            order: 10,
            locale: NS,
            inject: () => ({
                hooks: { linkOpening, browserAvailable },
                setLinkOpening: (destination) => {
                    linkOpening.set(destination);
                    void chatSettings.set('linkOpening', destination).catch((_error) => {
                        // The local choice remains usable when persistence is unavailable.
                    });
                },
            }),
        }, LinkOpeningRow));
    });
    const transcriptView = new TranscriptViewPolicy(chatSettings, 'dshDesktop' in globalThis ? 'standard' : DEFAULT_TRANSCRIPT_VIEW_MODE);
    const presentation = derivePresentationPolicy(transcriptView.mode, transcriptView.collapseTiming, transcriptView.foldedReplies);
    const performancePolicy = new PerformanceUsagePolicy(chatSettings);
    ctx.effect(() => () => { transcriptView.dispose(); performancePolicy.dispose(); });
    const performanceUsage = performancePolicy.mode;
    registerChatNodeRenderers(ctx, performanceUsage);
    ctx.slots.registerFactory({
        name: 'conversation.chat.user.content', scope: 'session', locale: NS,
        children: { 'conversation.chat.user.images': { kind: 'single', scope: 'session' } },
    }, UserContent);
    ctx.slots.inject('settings.general.group.display.item', () => ctx.slots.register({
        name: 'settings.general.group.display.item',
        id: 'performance-usage',
        order: 30,
        locale: NS,
        inject: () => ({
            hooks: { performanceUsage },
            setPerformanceUsage: (mode) => { performancePolicy.setMode(mode); },
        }),
    }, PerformanceUsageRow));
    ctx.slots.inject('settings.general.group.display.item', () => ctx.slots.register({
        name: 'settings.general.group.display.item',
        id: 'transcript-view',
        order: 12,
        locale: NS,
        inject: () => ({
            hooks: {
                transcriptView: transcriptView.mode,
                collapseTiming: transcriptView.collapseTiming,
                foldedReplies: transcriptView.foldedReplies,
            },
            setTranscriptView: (mode) => { transcriptView.setMode(mode); },
            setCollapseTiming: (timing) => { transcriptView.setCollapseTiming(timing); },
            setFoldedReplies: (replies) => { transcriptView.setFoldedReplies(replies); },
        }),
    }, TranscriptViewRow));
    const connectionState = ctx.get('connection').state;
    const nodeSources = (binding) => {
        const chat = chatSource(binding);
        const conversation = ctx.uiConversation.binding(binding);
        return {
            keyedHooks: {
                chatNode: key => chat.getSnapshot().nodes.source(key),
                chatNodeBottom: key => chat.getSnapshot().nodes.bottomSource(key),
                chatNodeProcess: key => chat.getSnapshot().nodes.processSource(key),
                chatGroup: key => conversation.snapshot.getSnapshot().views.grouped('chat')?.groupSource(key),
            },
        };
    };
    ctx.slots.inject('conversation.chat.flow', () => ctx.slots.register({
        name: 'conversation.chat.flow', locale: NS, store: chatStore,
        children: {
            'conversation.chat.node': { kind: 'keyed', scope: 'session', inject: CHAT_NODE_INJECT },
        },
        inject: (sessionId) => {
            const binding = ctx.sessions.binding(sessionId);
            if (binding === undefined)
                throw new Error(`ui-chat: unknown session "${sessionId}"`);
            return { ...nodeSources(binding), hooks: { presentation, connectionState } };
        },
    }, ChatFlow));
    ctx.slots.inject('conversation.view', () => {
        const disposeView = ctx.slots.register({
            name: 'conversation.view',
            id: 'chat',
            order: 0,
            label: () => t('view.chat'),
            locale: NS,
            children: {
                'conversation.chat.flow': { kind: 'single', scope: 'session', inject: CHAT_FLOW_INJECT },
                'conversation.chat.text-interaction': { kind: 'keyed', scope: 'session' },
                'conversation.chat.markdown.fence': { kind: 'hoc', scope: 'session' },
                'conversation.chat.aside': { kind: 'single', scope: 'session' },
                'conversation.chat.roleplay-progress': { kind: 'list', scope: 'session' },
            },
            store: chatStore,
            inject: (sessionId) => {
                const binding = ctx.sessions.binding(sessionId);
                if (binding === undefined)
                    throw new Error(`ui-chat: unknown session "${sessionId}"`);
                const session = binding.session;
                const chat = chatSource(binding);
                return {
                    ...nodeSources(binding),
                    fileDrag: ctx.fileDrag.actions,
                    hooks: { presentation, interactionIds: ctx.uiConversation.interactions },
                    dispatchInteraction: gesture => ctx.uiConversation.interactions.dispatch(sessionId, gesture),
                    // Resolve relative paths against the Session directory at click time. The absolute address
                    // keeps the tab stable after directory changes. Pass line numbers separately so navigation
                    // reuses the tab.
                    openFile: async (path, options) => {
                        const host = sessionExecutionHost(ctx, sessionId);
                        const directory = host?.cwd ?? session.workingDirectory();
                        const url = fileAddressFor(sessionId, directory, path, host?.id);
                        if (options?.line === undefined)
                            ctx.sidebarRight.openResource(url);
                        else
                            ctx.sidebarRight.openResource(url, { params: { line: options.line } });
                        await Promise.resolve();
                    },
                    resolveFilePath: sessionFilePath(ctx, sessionId),
                    openExternalLink: (url) => {
                        if (linkOpening.getSnapshot() === 'sidebar' && ctx.get('sidebarRightTabs')?.get('browser') !== undefined) {
                            ctx.sidebarRight.openTab('browser', { params: { url } });
                        }
                        else {
                            window.open(url, '_blank', 'noopener,noreferrer');
                        }
                    },
                    loadOlder: () => { void session.loadOlder({ deferConsumption: true }); },
                    consumeOlder: () => session.consumeOlder(),
                    loadThrough: seq => session.loadThrough(seq),
                    loadImage: Object.assign((attachment) => ctx.uiConversation.imageUrl(sessionId, attachment), { peek: (attachment) => ctx.uiConversation.peekImageUrl(sessionId, attachment) }),
                    chatScroll: {
                        save: (position) => {
                            if (position === null)
                                chatScrollPositions.delete(sessionId);
                            else
                                chatScrollPositions.set(sessionId, position);
                        },
                        read: () => chatScrollPositions.get(sessionId) ?? null,
                    },
                    forkAt: (seq) => {
                        const turn = [...chat.getSnapshot().timeline.turns.values()].find(turn => turn.end?.seq === seq);
                        const messageId = turn?.data.get('turn-tail')?.closing?.finalNode.messageId;
                        ctx.uiWorkspace.forkSession(sessionId, (childId) => {
                            ctx.get('productAnalytics')?.track('branch_session_click', { session_id: childId, parent_session_id: sessionId, ...messageId === undefined ? {} : { parent_message_id: messageId }, click_position: 'footer' });
                        }, { atSeq: seq })
                            .then((childId) => { ctx.uiWorkspace.openSession(childId); })
                            .catch(() => {
                            // Fork or child-title failure leaves the source view unchanged.
                        });
                    },
                };
            },
        }, ChatView);
        return disposeView;
    });
    registerFenceLayers(ctx);
    // The quota notice host lives in the frame-wide layer so a notice outlives
    // the Chat panel that reported it. Its chain child lets a package with a
    // billing surface claim the one live notice without importing Chat.
    ctx.slots.inject('shell.overlay', () => ctx.slots.register({
        name: 'shell.overlay', id: 'chat.quota-notice', locale: NS,
        children: { 'shell.quota-notice': { kind: 'chain', scope: 'root' } },
        inject: () => ({
            hooks: { notice: quotaNotice },
            dismissNotice: () => { quotaNoticeHolds.clear(); quotaNotice.set(null); },
            keepNoticeOpen: () => {
                // Nothing live to retain: later failures must still publish.
                if (quotaNotice.getSnapshot() === null)
                    return () => { };
                const token = Symbol('ui-chat quota notice hold');
                quotaNoticeHolds.add(token);
                return () => { quotaNoticeHolds.delete(token); };
            },
        }),
    }, QuotaNoticeHost));
    // One dock entry per pill, so a plugin replaces or adds a single pill by id.
    const statPillInject = () => ({ hooks: { performanceUsage } });
    ctx.slots.inject('conversation.composer.dock', function* () {
        yield ctx.slots.register({
            name: 'conversation.composer.dock', id: 'activity', order: 0, locale: NS, inject: statPillInject,
        }, ActivityPill);
        yield ctx.slots.register({
            name: 'conversation.composer.dock', id: 'usage', order: 1, locale: NS, inject: statPillInject,
        }, UsagePill);
    });
    ctx.slots.inject('conversation.approval.detail', () => ctx.slots.register({ name: 'conversation.approval.detail' }, ApprovalCommand));
}
