// Generated from runtime/alpha3/src/ui/client.ts; edit the TypeScript source.
import { ROLEPLAY_UI_CSS } from './roleplay-ui-styles.js';
import { READER_NATIVE_DOCUMENT_LIBRARIES } from './reader-native-document-libraries.js';
import { createConversationPresentation } from './conversation-presentation.js';
import { createSideChat } from './side-chat.js';
import { createExtensionFailureDialog } from './extension-failure-dialog.js';
import { preserveCardPngComposerUploads } from './card-import-request.js';
const errorMessage = (error) => String(error && typeof error === 'object' && 'message' in error ? error.message : error);
import { createTelemetryPanels } from './telemetry-panels.js';
import { createUserInfoSettings } from './user-info.js';
import { createManagementPanels } from './management-panels.js';
import { createPresetPanel, presetConversationChoices } from './preset-panel.js';
import { createActivityComponents, ACTIVITY_CSS, tavernActivityPresentation } from './activity-view.js';
export { tavernActivityPresentation, backgroundNotesPresentation } from './activity-view.js';
import { createAuthorPanels } from './author-panels.js';
import { createMemoryRetrievalPanel, MEMORY_RETRIEVAL_CSS } from './memory-retrieval-panel.js';
import { createRubyAnalysisPanel } from './ruby-analysis-panel.js';
import { createMvuAnalysisPanel } from './mvu-analysis-panel.js';
import { createCharacterClusterPanel, createCharacterPanelAPI, createCharacterOffscreenRunsPanel } from './character-cluster-panel.js';
import { createCharacterClusterSettingsPanels } from './character-cluster-settings-panel.js';
import { characterClusterStyles } from './character-cluster-styles.js';
import { createCardAdaptationPanel, CARD_ADAPTATION_CSS } from './card-adaptation-panel.js';
import { createReaderView } from './reader-view.js';
import { createReaderFrontendSettings, createReaderFrontendPanel } from './reader-frontend-settings.js';
import { createStatusSurface } from './status-surface.js';
import { createSessionBgm, createSessionBgmControls } from './session-bgm.js';
import { createSessionImages, createSessionImageComponents } from './session-images.js';
import { createToastController, confirmWithDialog } from './message-actions.js';
export { createToastController, confirmWithDialog } from './message-actions.js';
import { createMessageActionComponents } from './message-actions.js';
import { createRoleplayActions } from './session-actions.js';
import { createPendingOpeningSourceHost } from './pending-opening-source-host.js';
import { createReaderAuthorBrowserTransport } from './author-browser-session.js';
import { createReaderSubmissionHandoff } from './reader-submission-handoff.js';
import { createRoleplayStateStore } from './state-store.js';
import { updatePanelDraft } from './panel-state.js';
export { fetchRoleplayText, startActivityPolling, createRefreshScheduler, updatePanelDraft, buildRulesSaveBody, buildCustomRulesSaveBody, markPanelDraftFields, settlePanelDraftFields } from './panel-state.js';
export { sortLibraryResources, buildModelSettings, buildReasoningEffortOptions, formatFallbackText, isCardReadableResource, normalizePricingSettings, usageCostPresentation, MODEL_PURPOSE_IDS } from './settings-projection.js';
// dsh-roleplay-ui 浏览器半 v2（源文件，构建产物 ../lib/client.js）。
// 变更：操作按钮从会话头部移到消息操作行（与复制/反馈同列），含重新生成
// 版本翻页（k/N）；角色扮演面板由原生 sidebar slots 统一管理。
export const inject = ['slots', 'remote.commands', 'remote.session', 'sessions', 'workspaces', 'uiSession', 'uiWorkspace', 'fileUpload'];
const DSH_ROLEPLAY_UI_PATCH = 'dsh-roleplay-ui-bundle-v2';
const IMMERSIVE_KEY = 'dsh-roleplay-ui.immersive';
export function apply(ctx) {
    const React = require('react');
    const slots = ctx.get('slots');
    const mainSelection = ctx.get('uiSession').adapter.current;
    const readerHandoff = createReaderSubmissionHandoff(mainSelection);
    const authorTransport = createReaderAuthorBrowserTransport();
    ctx.effect(() => () => readerHandoff.dispose(), 'roleplay-ui: Reader submission handoff');
    const sessionBgm = createSessionBgm();
    ctx.effect(() => () => sessionBgm.dispose(), 'roleplay-ui: session background music');
    const uploadFile = async (sessionId, file, name) => {
        const result = await ctx.fileUpload.upload(sessionId, file, name);
        if (!result.ok)
            throw new Error('文件上传未完成，请重试');
        return result.value;
    };
    const navigation = ctx.get('uiWorkspace');
    const sessionsService = ctx.get('sessions');
    const workspacesService = ctx.get('workspaces');
    let remoteSession = null;
    try {
        remoteSession = ctx.get('remote.session');
    }
    catch { }
    const { acceptConversations, loadConversations, recordOrdinaryFork, recordSideChatSession, TavernWorkspacePresentation } = createConversationPresentation({
        React,
        sessionsService,
        errorMessage,
        // The native slot is registered before toast initialization, as before.
        // Resolve notification lazily when an open action actually fails.
        toast: message => toast(message),
    });
    if (slots !== undefined) {
        ctx.effect(() => ctx.on('session-controller/client-forked', recordOrdinaryFork), 'roleplay-ui: ordinary fork sidebar row');
        slots.inject('sidebar.workspaces.presentation', () => slots.register({ name: 'sidebar.workspaces.presentation', id: 'tavern-conversation-presentation' }, TavernWorkspacePresentation));
    }
    // The main-view owner publishes explicit absence when archived or released.
    // Secondary SessionProvider views keep their own scoped props.
    const resolveActiveSessionId = () => mainSelection.getSnapshot().key ?? null;
    const useMainSessionId = () => React.useSyncExternalStore(notify => mainSelection.subscribe(notify), resolveActiveSessionId, () => null);
    // The roleplay UI is mounted at the application level, while agent preset
    // identity is already available in the native session-list projection. Do
    // not probe roleplay REST routes (or wake a session) merely because the user
    // selected a standard/minimal conversation. Unknown rows are treated as
    // non-roleplay until the native projection says otherwise; this prevents a
    // 404 storm during list refresh and keeps standard sessions untouched.
    const sessionListRow = (sessionId) => {
        if (!sessionId)
            return undefined;
        try {
            return sessionsService?.list?.getSnapshot?.()?.byId?.[sessionId];
        }
        catch {
            return undefined;
        }
    };
    const presetFromRow = (row) => {
        const preset = row?.projectionValues?.agentPreset ?? row?.agentPreset;
        return typeof preset === 'string' && preset.trim() ? preset.trim() : null;
    };
    const sessionPresetOf = (sessionId) => presetFromRow(sessionListRow(sessionId));
    const isRoleplaySession = (sessionId) => sessionPresetOf(sessionId) === 'roleplay';
    ctx.effect(() => preserveCardPngComposerUploads(ctx.fileUpload, isRoleplaySession), 'roleplay-ui: raw card PNG upload');
    const style = document.createElement('style');
    style.setAttribute('data-plugin', 'dsh-nexttavern');
    style.setAttribute('data-plugin-css', 'dsh-roleplay-ui');
    style.textContent = ROLEPLAY_UI_CSS + MEMORY_RETRIEVAL_CSS + CARD_ADAPTATION_CSS + characterClusterStyles;
    document.head.appendChild(style);
    ctx.effect(() => () => style.remove(), 'roleplay-ui: styles');
    const toast = createToastController(document);
    const runCommand = async (sessionId, line) => {
        const commands = ctx.get('remote.commands');
        if (commands === undefined) {
            const error = new Error('命令服务尚未就绪');
            toast('命令失败：' + errorMessage(error));
            return { ok: false, error };
        }
        try {
            // alpha.3 direct remote signature is (sessionId, line, images, signal?).
            // The third business argument is required and strictly validated as an
            // array: omitting it reports arity=2, while undefined is rejected as
            // invalid images. This matches the official composer implementation.
            const remoteResult = await commands.execute(sessionId, line, []);
            if (!remoteResult?.ok) {
                const code = remoteResult?.error?.code ? String(remoteResult.error.code) + ': ' : '';
                throw new Error(code + String(remoteResult?.error?.message ?? '远端命令调用失败'));
            }
            if (remoteResult.value === undefined)
                throw new Error('未知或格式错误的命令：' + line);
            const outcome = remoteResult.value?.result;
            if (outcome?.kind === 'error')
                throw new Error(String(outcome.text ?? '命令处理失败'));
            return { ok: true, value: outcome ?? remoteResult.value };
        }
        catch (error) {
            toast('命令失败：' + errorMessage(error));
            return { ok: false, error };
        }
    };
    // ── 共享状态缓存（/api/roleplay/state）─────────────────────────────────────
    const { fetchState, fetchReaderState, selectSession, subscribeState, invalidateState, wakeSessionForState, peekState, stateVersion } = createRoleplayStateStore({
        sessionsService,
        isRoleplaySession,
        beforeProjection: sessionId => readerHandoff.pendingChildSubmission(sessionId)?.displayReady,
    });
    let openRepairSideChat = () => { };
    const extensionFailureDialog = createExtensionFailureDialog({
        React, document, currentSessionId: resolveActiveSessionId,
        repair: (sessionId, draft) => openRepairSideChat(sessionId, draft),
        openContinuation: async (result) => {
            const childSessionId = result.childSessionId;
            if (!childSessionId)
                return;
            await sessionsService.refresh();
            await loadConversations();
            invalidateState(result.sourceSessionId);
            invalidateState(childSessionId);
            if (resolveActiveSessionId() !== result.sourceSessionId)
                return;
            await openNativeBranch({ sessionId: childSessionId, draftText: result.draftText });
            if (result.attachmentCount > 0)
                toast(`请重新添加 ${result.attachmentCount} 个附件后自行发送草稿`);
        },
    });
    const { reportExtensionFailure, replaceActivityFailures } = extensionFailureDialog;
    const { useTavernActivity, ActivityBanner, BackgroundNotesBanner, pendingPlayerBubble, DeferredPlayerInput } = createActivityComponents({
        React,
        isRoleplaySession,
        peekState,
        invalidateState,
        replaceActivityFailures,
        retryStoryArchive: (sessionId, turnStartSeq) => retryStoryArchive(sessionId, turnStartSeq),
        retryPublishedInput: (sessionId, turnStartSeq) => retryPublishedInput(sessionId, turnStartSeq),
        prepareCleanWorldline: (sessionId, recoveryKey) => prepareCleanWorldline(sessionId, recoveryKey),
        readCleanWorldline: sessionId => readCleanWorldline(sessionId),
        openPreparedWorldline: async (childSessionId, sourceSessionId) => {
            if (resolveActiveSessionId() !== sourceSessionId)
                throw Error('请回到原世界线后重试。');
            await openSessionPreservingView(childSessionId, sourceSessionId);
        }
    });
    if (slots !== undefined)
        slots.inject('conversation.chat.roleplay-progress', () => slots.register({ name: 'conversation.chat.roleplay-progress', id: 'roleplay-progress', order: 10, inject: sessionId => ({ sessionId }) }, DeferredPlayerInput));
    const pendingOpeningHosts = new Map();
    ctx.effect(() => () => {
        for (const { host } of pendingOpeningHosts.values())
            host.dispose();
        pendingOpeningHosts.clear();
    }, 'roleplay-ui: pending opening Source hosts');
    const startPendingOpeningSource = input => {
        const key = JSON.stringify([input.operationId, input.childSessionId]);
        let owned = pendingOpeningHosts.get(key);
        if (!owned) {
            const host = createPendingOpeningSourceHost(input, { document, authorTransport,
                reportExtensionFailure,
                current: () => resolveActiveSessionId() === input.sourceSessionId,
                subscribeCurrent: listener => mainSelection.subscribe(listener),
                nativeLibraries: READER_NATIVE_DOCUMENT_LIBRARIES,
                commandUi: { input: (text, defaultValue) => window.prompt(text, defaultValue) ?? '', echo: text => toast(text) },
                failed: code => toast(`开场作者脚本失败（${input.operationId}）：${code}`) });
            owned = { host, leases: 0 };
            pendingOpeningHosts.set(key, owned);
            host.start();
        }
        const lease = owned;
        lease.leases++;
        let released = false;
        return { signal: lease.host.signal, dispose() {
                if (released)
                    return;
                released = true;
                if (--lease.leases === 0) {
                    lease.host.dispose();
                    if (pendingOpeningHosts.get(key) === lease)
                        pendingOpeningHosts.delete(key);
                }
            } };
    };
    const { saveState, runMaintenance, replaceMessage, readAssistantEditText, forkAndPrompt, regenerateProgrammaticOpening, forkWithoutUserTurn, openNativeBranch, retryBranchMutation, prepareCleanWorldline, readCleanWorldline, retryStoryArchive, retryPublishedInput, openSessionPreservingView } = createRoleplayActions({
        sessionsService,
        workspacesService,
        openSession: id => navigation.openSession(id),
        remoteSession,
        resolveActiveSessionId,
        isRoleplaySession,
        wakeSessionForState,
        invalidateState,
        acceptConversations,
        loadConversations,
        readerHandoff,
        startPendingOpeningSource,
        toast
    });
    const readImmersive = () => {
        try {
            const v = localStorage.getItem(IMMERSIVE_KEY);
            return v === null ? true : v === '1';
        }
        catch {
            return true;
        }
    };
    const applyImmersive = (on) => {
        if (typeof document === 'undefined')
            return;
        document.body.classList.toggle('rp-immersive', on);
        try {
            localStorage.setItem(IMMERSIVE_KEY, on ? '1' : '0');
        }
        catch { }
    };
    // ── 消息操作行：版本翻页 + 重新生成/导出（仅 roleplay 会话渲染；
    //     分支复用原版自带按钮）─────────────────────────────────────────────
    // Lucide 风格内联图标（ISC 许可的开放路径，stroke=currentColor）
    const { ICONS, actionIconButton, UserActions, AssistantActions } = createMessageActionComponents({
        React,
        isRoleplaySession,
        fetchState,
        subscribeState,
        invalidateState,
        applyImmersive,
        readImmersive,
        toast,
        confirmWithDialog,
        runCommand,
        replaceMessage,
        readAssistantEditText,
        forkAndPrompt,
        regenerateProgrammaticOpening,
        forkWithoutUserTurn,
        openNativeBranch,
        retryBranchMutation
    });
    if (slots !== undefined) {
        slots.inject('conversation.chat.roleplay-failure-actions', () => slots.register({
            name: 'conversation.chat.roleplay-failure-actions', id: 'roleplay-failure-actions', order: 30,
            inject: sessionId => ({ sessionId }),
        }, AssistantActions));
        slots.inject('conversation.chat.assistant-actions', () => slots.register({
            name: 'conversation.chat.assistant-actions',
            id: 'roleplay-actions',
            order: 30,
            inject: (sessionId) => ({ sessionId }),
        }, AssistantActions));
        slots.inject('conversation.chat.user-actions', () => slots.register({
            name: 'conversation.chat.user-actions',
            id: 'roleplay-user-actions',
            order: 30,
            inject: (sessionId) => ({ sessionId }),
        }, UserActions));
    }
    const UserInfoSettings = createUserInfoSettings({ React, toast });
    // ── 原生 sidebar slot 驱动的单一角色扮演管理面板 ──────────────────────────
    {
        const sessionDrafts = new Map();
        const jsonFetch = async (url, init) => {
            const response = await fetch(url, init);
            const data = await response.json();
            if (!response.ok || data?.ok === false) {
                const error = Object.assign(new Error(data?.error ?? `请求失败 ${response.status}`), {
                    status: response.status, code: data?.code, details: data?.details,
                    outcome: data?.outcome, operationId: data?.operationId, receipt: data?.receipt,
                });
                throw error;
            }
            return data;
        };
        const prepareSource = async (sessionId, index) => {
            const reply = await jsonFetch(`/api/roleplay/openings?sessionId=${encodeURIComponent(sessionId)}&authorIndex=${index}`);
            if (!reply.requiresAuthorBrowser)
                return;
            if (readerHandoff.hasReader(sessionId))
                return readerHandoff.prepareSource(sessionId, index);
            const operationId = crypto.randomUUID(), key = JSON.stringify([operationId, sessionId]);
            const host = createPendingOpeningSourceHost({ sourceSessionId: sessionId, childSessionId: sessionId, operationId }, {
                authorTransport,
                reportExtensionFailure,
                document, current: () => resolveActiveSessionId() === sessionId,
                subscribeCurrent: listener => mainSelection.subscribe(listener),
                nativeLibraries: READER_NATIVE_DOCUMENT_LIBRARIES,
                commandUi: { input: (text, defaultValue) => window.prompt(text, defaultValue) ?? '', echo: text => toast(text) },
            });
            pendingOpeningHosts.set(key, { host, leases: 1 });
            const close = () => { host.dispose(); pendingOpeningHosts.delete(key); };
            try {
                const prepared = await host.prepareOpening(index, readerHandoff);
                // Keep this Source realm available throughout the select POST's hooks.
                return { ...prepared, close() { prepared.close(); close(); } };
            }
            catch (error) {
                close();
                throw error;
            }
        };
        const sessionImages = createSessionImages(jsonFetch);
        const sideChat = createSideChat({
            React, Menu: require('@deepseek-ai/dsh-client-ui-primitives').Menu, sessions: sessionsService, jsonFetch,
            recordSideChatSession,
            confirm: message => confirmWithDialog(document, message, { title: '重置侧聊', confirmLabel: '重置', cancelLabel: '保留侧聊' }),
        });
        openRepairSideChat = (sessionId, draft) => {
            if (resolveActiveSessionId() === sessionId)
                sideChat.openWithDraft(sessionId, draft);
        };
        function ExtensionFailureHost() {
            const sessionId = useMainSessionId();
            return sessionId && isRoleplaySession(sessionId)
                ? React.createElement(extensionFailureDialog.Host, { key: sessionId, sessionId }) : null;
        }
        function SideChatHost(props) {
            const sessionId = useMainSessionId();
            const opened = sideChat.useOpen();
            return opened && sessionId && isRoleplaySession(sessionId)
                ? React.createElement(sideChat.Panel, { key: sessionId, sessionId, scope: {
                        SessionProvider: props.SessionProvider,
                        renderSession: (binding, controls) => props.renderSlot('roleplay.side-chat.session', { binding, controls }),
                    } }) : null;
        }
        if (slots !== undefined) {
            slots.inject('shell.overlay', () => slots.register({
                name: 'shell.overlay', id: 'roleplay-extension-failure-overlay', order: 36,
            }, ExtensionFailureHost));
            slots.inject('shell.overlay', () => slots.register({
                name: 'shell.overlay', id: 'roleplay-side-chat-overlay', order: 35,
                children: { 'roleplay.side-chat.session': { kind: 'single', scope: 'session' } },
            }, SideChatHost));
            slots.inject('roleplay.side-chat.session', () => slots.register({
                name: 'roleplay.side-chat.session', id: 'roleplay-side-chat-session',
            }, sideChat.Session));
        }
        ctx.effect(() => () => sessionImages.dispose(), 'roleplay-ui: session image resources');
        const { btn, MemoryPanel, WorldbookPanel, TavernLoreEditorPanel, CardsPanel, CoreRulesPanel, PlotGuidancePanel, StyleSpecializationPanel, SettingsPanel } = createAuthorPanels({
            React,
            sessionDrafts,
            fetchState,
            invalidateState,
            saveState,
            runMaintenance,
            jsonFetch,
            toast
        });
        const { MemoryPanel: MemoryRetrievalMemoryPanel, EmbeddingPanel, WorldbookPanel: WorldbookRetrievalPanel, RebuildPrompt } = createMemoryRetrievalPanel({ React, jsonFetch, toast });
        const CardAdaptationPanel = createCardAdaptationPanel({ React, jsonFetch, toast, confirmWithDialog });
        const panelTabs = [
            ['cards', '人物设定', CardsPanel],
            ['worldbook', '世界书', WorldbookPanel],
            ['tavern-lore', '结构化世界书', TavernLoreEditorPanel],
            ['memory', '记忆', MemoryPanel],
            ['core-rules', '核心设定', CoreRulesPanel],
            ['plot-guidance', '剧情指引', PlotGuidancePanel],
            ['style-specialization', '文风特化', StyleSpecializationPanel],
            ['settings', '自定义规则', SettingsPanel],
        ];
        const { ModelPanel, CardImportPanel, ResourcesPanel, AdvancedPanel, ExportPanel } = createManagementPanels({
            React,
            sessionDrafts,
            jsonFetch,
            fetchState, invalidateState,
            prepareSource,
            toast,
            confirmWithDialog,
            uploadFile,
            modelPolicyChanged: invalidateState,
            selectMainModel: async (sessionId, route) => {
                await jsonFetch('/api/roleplay/model-selection', {
                    method: 'POST', headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({ sessionId, selection: route }),
                });
                invalidateState(sessionId);
            },
            btn
        });
        const { OffscreenSettingsPanel, ModelsPanel: CharacterModelsPanel } = createCharacterClusterSettingsPanels({ React, sessionDrafts, jsonFetch });
        const OffscreenRunsPanel = createCharacterOffscreenRunsPanel({ React, jsonFetch });
        const CharacterClusterPanel = createCharacterClusterPanel({ React, sessionDrafts, api: createCharacterPanelAPI(jsonFetch),
            renderOffscreenSettings: sessionId => React.createElement(OffscreenSettingsPanel, { sessionId }),
            renderOffscreenRuns: (sessionId, selectCharacter) => React.createElement(OffscreenRunsPanel, { sessionId, selectCharacter }),
            renderModels: (sessionId, scope) => React.createElement(CharacterModelsPanel, { sessionId, scope }) });
        const RubyAnalysisPanel = createRubyAnalysisPanel({ React, jsonFetch,
            renderModelSettings: sessionId => React.createElement(ModelPanel, { sessionId, purpose: 'ruby-analysis' }),
            openModelSettings: sessionId => {
                window.dispatchEvent(new CustomEvent('dsh-roleplay-needs-config', {
                    detail: { sessionId, action: 'configure-story-model' }
                }));
            } });
        const MvuAnalysisPanel = createMvuAnalysisPanel({ React, jsonFetch, invalidateState,
            renderModelSettings: sessionId => React.createElement(ModelPanel, { sessionId, purpose: 'mvu-analysis' }) });
        const PresetPanel = createPresetPanel({
            React,
            jsonFetch,
            toast,
            confirmWithDialog,
            conversations: async () => {
                const catalog = await loadConversations(), snapshot = sessionsService?.list?.getSnapshot?.() ?? {};
                return presetConversationChoices(snapshot, catalog, isRoleplaySession);
            }
        });
        const { TelemetryPanel } = createTelemetryPanels({ React, sessionDrafts, jsonFetch, toast });
        function RoleplayManager({ sessionId, onClose }) {
            const draftKey = `${sessionId ?? 'none'}:panel`;
            const savedDraft = sessionDrafts.get(draftKey) ?? {};
            const [tab, setTabRaw] = React.useState(typeof managerState.requestedTab === 'string' ? managerState.requestedTab : (typeof savedDraft.tab === 'string' ? savedDraft.tab : 'cards'));
            const setTab = (next) => {
                const previous = sessionDrafts.get(draftKey) ?? {};
                updatePanelDraft(sessionDrafts, sessionId, 'panel', { tab: next, version: Number(previous.version ?? 0) + 1 });
                setTabRaw(next);
            };
            const roleplay = isRoleplaySession(sessionId);
            React.useEffect(() => {
                const onNeedsConfig = (event) => {
                    const detail = event.detail;
                    if (detail?.sessionId && detail.sessionId !== sessionId)
                        return;
                    if (detail?.action === 'configure-story-model')
                        setTab('models');
                    else if (detail?.action === 'configure-community-preset')
                        setTab('presets');
                    else if (detail?.action === 'configure-adaptation-model')
                        setTab('card-adaptation');
                    else if (detail?.action === 'configure-ruby-analysis')
                        setTab('ruby-analysis');
                };
                window.addEventListener('dsh-roleplay-needs-config', onNeedsConfig);
                return () => window.removeEventListener('dsh-roleplay-needs-config', onNeedsConfig);
            }, [sessionId]);
            const dialogRef = React.useRef(null);
            React.useLayoutEffect(() => {
                const dialog = dialogRef.current;
                if (!dialog)
                    return;
                try {
                    if (!dialog.matches?.(':modal')) {
                        if (dialog.open)
                            dialog.close?.();
                        dialog.showModal?.();
                    }
                }
                catch { }
                return () => {
                    if (dialog.open)
                        dialog.close?.();
                };
            }, []);
            const dialogProps = {
                ref: dialogRef,
                className: 'dsh-rp-dialog',
                onCancel: (event) => {
                    event.preventDefault();
                    onClose();
                }
            };
            if (!roleplay || !sessionId)
                return React.createElement('dialog', dialogProps, React.createElement('div', { className: 'dsh-rp-muted' }, '当前会话不是角色扮演会话'), React.createElement('button', { className: 'dsh-rp-btn', onClick: onClose }, '关闭'));
            const openImportedCard = () => {
                invalidateState(sessionId);
                if (managerState.open && managerState.sessionId === sessionId)
                    onClose();
            };
            const prepareImportedOpening = async () => {
                invalidateState(sessionId);
                await fetchState(sessionId);
            };
            const closeAfterResourceImport = () => {
                if (managerState.open && managerState.sessionId === sessionId)
                    onClose();
            };
            const selected = panelTabs.find(([id]) => id === tab);
            const Body = selected?.[2] ?? CardsPanel;
            const primaryTabs = [
                ['core-rules', '核心设定'],
                ['cards', '人物设定'],
                ['worldbook', '世界书'],
                ['plot-guidance', '剧情指引'],
                ['style-specialization', '文风特化'],
                ['settings', '自定义规则'],
                ['advanced', '高级'],
                ['memory', '记忆'],
                ['character-cluster', '角色集群'],
                ['card-adaptation', '长文本转角色卡']
            ];
            const secondaryTabs = [
                ['presets', '预设'],
                ['resources', '资源库'],
                ['card-import', '角色卡导入'],
                ['models', '模型'],
                ['embedding', 'Embedding 模型设置'],
                ['worldbook-retrieval', '世界书语义检索'],
                ['ruby-analysis', 'Ruby额外分析'],
                ['mvu-analysis', 'MVU 解析'],
                ['usage', '使用统计'],
                ['export', '导出'],
                ['userinfo', '用户信息'],
                ['logs', '日志']
            ];
            const tabButton = ([id, label]) => React.createElement('button', {
                className: 'dsh-rp-btn',
                key: id,
                'aria-current': tab === id ? 'page' : undefined,
                'aria-selected': tab === id,
                onClick: () => setTab(id)
            }, label);
            const tabs = React.createElement('nav', { className: 'dsh-rp-dialog-tabs' }, React.createElement('div', { className: 'dsh-rp-dialog-tab-row' }, primaryTabs.map(tabButton)), React.createElement('div', { className: 'dsh-rp-dialog-tab-divider', 'aria-hidden': 'true' }), React.createElement('div', { className: 'dsh-rp-dialog-tab-row' }, secondaryTabs.map(tabButton)));
            // Each tab renders one panel; keep special props next to that panel.
            const body = (() => {
                switch (tab) {
                    case 'advanced':
                        return React.createElement(AdvancedPanel, { navigate: setTab,
                            openImages: () => { onClose(); sessionBgm.open(false); sessionImages.open(true); },
                            openMusic: () => { onClose(); sessionImages.open(false); sessionBgm.open(true); } });
                    case 'card-adaptation':
                        return React.createElement(CardAdaptationPanel, {
                            key: sessionId + ':card-adaptation',
                            sessionId,
                            focusModelSettings: managerState.requestedTab === 'card-adaptation',
                            focusModelSettingsNonce: managerState.requestedFocusNonce ?? 0,
                        });
                    case 'presets':
                        return React.createElement(PresetPanel, { key: `${sessionId}:presets`, sessionId });
                    case 'character-cluster':
                        return React.createElement(CharacterClusterPanel, { key: `${sessionId}:character-cluster`, sessionId });
                    case 'logs':
                    case 'usage':
                        return React.createElement(TelemetryPanel, { key: `${sessionId}:${tab}`, sessionId, mode: tab });
                    case 'userinfo':
                        return React.createElement('div', { className: 'dsh-rp-panel' }, React.createElement(UserInfoSettings));
                    case 'models':
                        return React.createElement(ModelPanel, { key: `${sessionId}:models`, sessionId });
                    case 'embedding':
                        return React.createElement(EmbeddingPanel, { key: `${sessionId}:embedding`, sessionId });
                    case 'worldbook-retrieval':
                        return React.createElement(WorldbookRetrievalPanel, { key: `${sessionId}:worldbook-retrieval`, sessionId });
                    case 'ruby-analysis':
                        return React.createElement(RubyAnalysisPanel, { key: `${sessionId}:ruby-analysis`, sessionId });
                    case 'mvu-analysis':
                        return React.createElement(MvuAnalysisPanel, { key: `${sessionId}:mvu-analysis`, sessionId });
                    case 'resources':
                        return React.createElement(ResourcesPanel, { key: `${sessionId}:resources`, sessionId,
                            prepareImportedOpening, onImported: closeAfterResourceImport });
                    case 'card-import':
                        return React.createElement(CardImportPanel, { key: `${sessionId}:card-import`, sessionId, onImported: openImportedCard });
                    case 'export':
                        return React.createElement(ExportPanel, { key: `${sessionId}:export`, sessionId });
                    case 'memory':
                        return React.createElement(MemoryRetrievalMemoryPanel, {
                            key: `${sessionId}:${tab}`, sessionId, LegacyPanel: MemoryPanel,
                        });
                    default:
                        return React.createElement(Body, { key: `${sessionId}:${tab}`, scope: { sessionId }, visible: true });
                }
            })();
            return React.createElement('dialog', dialogProps, React.createElement('div', { className: 'dsh-rp-dialog-head' }, React.createElement('strong', null, '酒馆管理'), React.createElement('button', { className: 'dsh-rp-btn', onClick: onClose }, '关闭')), tabs, body);
        }
        function ManagerEntry({ useSessions }) {
            const currentSessionId = useMainSessionId();
            React.useEffect(() => {
                if (managerState.open && managerState.sessionId !== currentSessionId) {
                    managerState = { ...managerState, sessionId: currentSessionId };
                    renderManager();
                }
            }, [currentSessionId]);
            return null;
        }
        let managerState = {
            sessionId: null,
            open: false
        };
        const managerHost = document.createElement('div');
        document.body.appendChild(managerHost);
        const managerRoot = require('react-dom/client').createRoot(managerHost);
        const renderManager = () => managerRoot.render(managerState.open
            ? React.createElement(React.Fragment, null, React.createElement(ManagerEntry, { useSessions: managerState.useSessions }), React.createElement(RoleplayManager, {
                key: `${managerState.sessionId}:${managerState.open}`,
                sessionId: managerState.sessionId,
                onClose: () => {
                    managerState.open = false;
                    renderManager();
                }
            }))
            : null);
        const openManager = (sessionId, useSessions, requestedTab, requestedFocusNonce = 0) => {
            managerState = { sessionId, useSessions, open: true, requestedTab, requestedFocusNonce };
            renderManager();
        };
        const onNeedsConfig = (event) => {
            const detail = event.detail;
            if (detail?.forwarded || !detail?.sessionId)
                return;
            const requestedTab = detail.action === 'configure-story-model' ? 'models'
                : detail.action === 'configure-community-preset' ? 'presets'
                    : detail.action === 'configure-adaptation-model' ? 'card-adaptation'
                        : detail.action === 'configure-ruby-analysis' ? 'ruby-analysis' : null;
            if (!requestedTab)
                return;
            if (managerState.open && managerState.sessionId === detail.sessionId) {
                managerState.requestedTab = requestedTab;
                managerState.requestedFocusNonce = (managerState.requestedFocusNonce ?? 0) + 1;
                renderManager();
                window.dispatchEvent(new CustomEvent('dsh-roleplay-needs-config', { detail: { ...detail, forwarded: true } }));
            }
            else
                openManager(detail.sessionId, undefined, requestedTab, 1);
        };
        window.addEventListener('dsh-roleplay-needs-config', onNeedsConfig);
        ctx.effect(() => () => window.removeEventListener('dsh-roleplay-needs-config', onNeedsConfig), 'roleplay-ui: adaptation model notice');
        ctx.effect(() => () => {
            managerRoot.unmount();
            managerHost.remove();
        }, 'roleplay-ui: panel manager');
        const sidebarIconPaths = {
            tavern: 'M2 7 8 2l6 5M3.5 6v7.5h9V6M6.5 13.5V9h3v4.5',
            chat: 'M13.75 7.5A5.75 5.75 0 1 0 8 13.25h5.75l-1.42-2.13A5.72 5.72 0 0 0 13.75 7.5Z'
                + 'M8 4.75v5.5M5.25 7.5h5.5',
            decision: 'M2 2.5h12v9H8l-3.5 3v-3H2zM4.5 5.5h7M4.5 8h5',
            status: 'M2 2.5h12v11H2zM10 2.5v11M4 5h3M4 8h3',
            values: 'M2 5h12M2 11h12M5 2v6M11 8v6',
            frontend: 'M2 2.5h12v9H2zM5 14h6M8 11.5V14M2 5h12',
            music: 'M6 11.5V4l7-1.5V10M6 6.5l7-1.5M6 11.5a2 1.5 0 1 1-4 0 2 1.5 0 0 1 4 0Z'
                + 'm7-1.5a2 1.5 0 1 1-4 0 2 1.5 0 0 1 4 0Z',
            images: 'M2 2.5h12v11H2zM2 10l3.5-3.5L9 10l2-2 3 3M11.5 5a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0Z',
        };
        const sidebarIcon = (kind) => React.createElement('svg', {
            viewBox: '0 0 16 16',
            fill: 'none',
            stroke: 'currentColor',
            strokeWidth: 1.3,
            strokeLinecap: 'round',
            strokeLinejoin: 'round',
            'aria-hidden': true
        }, React.createElement('path', { d: sidebarIconPaths[kind] }));
        // The workspace owner already loads primitives. Resolve its shared Tooltip
        // when this slot renders so native hover/focus behavior and theme stay exact.
        const sidebarTooltip = (props, label, button) => React.createElement(require('@deepseek-ai/dsh-client-ui-primitives').Tooltip, { label, side: props?.wide === false ? 'right' : 'bottom', delayMs: 500 }, button);
        const managerButton = (props) => {
            const sessionId = useMainSessionId();
            return sidebarTooltip(props, '酒馆管理', React.createElement('button', {
                type: 'button',
                className: 'dsh-rp-nav-entry' + (props.wide === false ? ' dsh-rp-nav-rail' : ''),
                'data-dsh-part': 'sidebar-entry',
                disabled: !isRoleplaySession(sessionId),
                'aria-label': '酒馆管理',
                onClick: () => openManager(sessionId, props.useSessions)
            }, React.createElement('span', { className: 'dsh-rp-nav-icon' }, sidebarIcon('tavern')), props?.wide === false ? null : React.createElement('span', { className: 'dsh-rp-nav-label' }, '酒馆管理')));
        };
        const SideChatButton = (props) => {
            const sessionId = useMainSessionId();
            const opened = sideChat.useOpen();
            return sidebarTooltip(props, '酒馆侧聊', React.createElement('button', {
                type: 'button', className: 'dsh-rp-nav-entry' + (props.wide === false ? ' dsh-rp-nav-rail' : ''),
                'data-dsh-part': 'sidebar-entry', 'aria-label': '酒馆侧聊',
                'aria-expanded': opened && !!sessionId && isRoleplaySession(sessionId), 'aria-controls': 'dsh-rp-side-chat',
                disabled: !isRoleplaySession(sessionId), onClick: sideChat.toggle,
            }, React.createElement('span', { className: 'dsh-rp-nav-icon' }, sidebarIcon('chat')), props.wide === false ? null : React.createElement('span', { className: 'dsh-rp-nav-label' }, '酒馆侧聊')));
        };
        const mediaPanelPosition = (button, width) => {
            const anchor = button.getBoundingClientRect();
            return {
                left: Math.max(16, Math.min(anchor.left, window.innerWidth - width - 16)),
                // Leave the native settings row reachable below the scrollable panel.
                top: Math.min(anchor.bottom + 8, Math.max(16, window.innerHeight - 200)),
            };
        };
        const ImageButton = (props) => {
            const sessionId = useMainSessionId();
            const state = React.useSyncExternalStore(sessionImages.subscribe, sessionImages.getSnapshot, sessionImages.getSnapshot);
            return sidebarTooltip(props, '角色卡图片', React.createElement('button', {
                type: 'button', className: 'dsh-rp-tool-button', disabled: !isRoleplaySession(sessionId),
                'aria-label': '角色卡图片', 'aria-expanded': state.opened, 'aria-controls': 'dsh-rp-images-panel',
                onClick: (event) => {
                    const opened = !sessionImages.getSnapshot().opened;
                    if (opened)
                        sessionBgm.open(false);
                    sessionImages.open(opened, mediaPanelPosition(event.currentTarget, 380));
                },
            }, sidebarIcon('images'), props.wide === false ? null
                : React.createElement('span', { className: 'dsh-rp-tool-label' }, '图片')));
        };
        const BgmButton = (props) => {
            const sessionId = useMainSessionId();
            const state = React.useSyncExternalStore(sessionBgm.subscribe, sessionBgm.getSnapshot, sessionBgm.getSnapshot);
            return sidebarTooltip(props, '背景音乐', React.createElement('button', {
                type: 'button', className: 'dsh-rp-tool-button', disabled: !isRoleplaySession(sessionId),
                'aria-label': '背景音乐', 'aria-expanded': state.opened, 'aria-controls': 'dsh-rp-bgm-panel',
                onClick: (event) => {
                    const opened = !sessionBgm.getSnapshot().opened;
                    if (opened)
                        sessionImages.open(false);
                    sessionBgm.open(opened, mediaPanelPosition(event.currentTarget, 360));
                },
            }, sidebarIcon('music'), props.wide === false ? null
                : React.createElement('span', { className: 'dsh-rp-tool-label' }, '音乐')));
        };
        const StatusModeButton = (props) => {
            const sessionId = useMainSessionId();
            return sidebarTooltip(props, '切换状态栏模式', React.createElement('button', {
                type: 'button',
                className: 'dsh-rp-tool-button',
                disabled: !isRoleplaySession(sessionId),
                'aria-label': '切换状态栏模式',
                onClick: () => window.dispatchEvent(new Event('dsh-roleplay-status-mode'))
            }, sidebarIcon('status'), props.wide === false ? null : React.createElement('span', { className: 'dsh-rp-tool-label' }, '状态')));
        };
        const DecisionButton = (props) => {
            const sessionId = useMainSessionId();
            return sidebarTooltip(props, '显示或隐藏决策卡', React.createElement('button', {
                type: 'button',
                className: 'dsh-rp-tool-button',
                disabled: !isRoleplaySession(sessionId),
                'aria-label': '显示或隐藏决策卡',
                onClick: () => window.dispatchEvent(new Event('dsh-roleplay-decision-toggle'))
            }, sidebarIcon('decision'), props.wide === false ? null : React.createElement('span', { className: 'dsh-rp-tool-label' }, '决策')));
        };
        const NumericalButton = (props) => {
            const sessionId = useMainSessionId();
            const opened = numericalSeat.useOpen();
            return sidebarTooltip(props, '状态机：查看和编辑游戏数值', React.createElement('button', {
                type: 'button', className: 'dsh-rp-tool-button', disabled: !isRoleplaySession(sessionId),
                'aria-label': '状态机：游戏数值', 'aria-expanded': opened, 'aria-controls': 'dsh-rp-values-panel',
                onClick: () => numericalSeat.toggle()
            }, sidebarIcon('values'), props.wide === false ? null : React.createElement('span', { className: 'dsh-rp-tool-label' }, '状态机')));
        };
        const frontendSettings = createReaderFrontendSettings();
        const FrontendSettingsPanel = createReaderFrontendPanel(React, frontendSettings);
        const FrontendButton = (props) => {
            const sessionId = useMainSessionId();
            const opened = React.useSyncExternalStore(frontendSettings.subscribeOpen, frontendSettings.getOpen, frontendSettings.getOpen);
            return sidebarTooltip(props, '前端设置', React.createElement('button', {
                type: 'button', className: 'dsh-rp-tool-button', disabled: !isRoleplaySession(sessionId),
                'aria-label': '前端设置', 'aria-expanded': opened, 'aria-controls': 'dsh-rp-frontend-panel',
                onClick: () => frontendSettings.open(!frontendSettings.getOpen())
            }, sidebarIcon('frontend'), props.wide === false ? null : React.createElement('span', { className: 'dsh-rp-tool-label' }, '前端')));
        };
        const RoleplayTools = (props) => {
            const cell = (key, component) => React.createElement('div', { key, className: 'dsh-rp-tool-cell' }, React.createElement(component, props));
            return React.createElement('div', {
                className: 'dsh-rp-tools' + (props.wide === false ? ' dsh-rp-tools-rail' : ''),
                role: 'group', 'aria-label': '酒馆工具',
            }, cell('images', ImageButton), cell('music', BgmButton), cell('status', StatusModeButton), cell('decision', DecisionButton), cell('values', NumericalButton), cell('frontend', FrontendButton));
        };
        if (slots !== undefined) {
            slots.inject('sidebar.workspaces.before', () => slots.register({ name: 'sidebar.workspaces.before', id: 'roleplay-panel-entry', order: 20, inject: () => ({}) }, managerButton));
            slots.inject('sidebar.workspaces.before', () => slots.register({ name: 'sidebar.workspaces.before', id: 'roleplay-side-chat-entry', order: 21, inject: () => ({}) }, SideChatButton));
            slots.inject('sidebar.workspaces.before', () => slots.register({ name: 'sidebar.workspaces.before', id: 'roleplay-tools', order: 22, inject: () => ({}) }, RoleplayTools));
        }
        // ── 状态栏悬浮窗（仅 roleplay 会话；可最小化）────────────────────────────
        const SessionBgmControls = createSessionBgmControls({ React, player: sessionBgm, jsonFetch, uploadFile });
        const { Controls: SessionImageControls, Scene: SessionImageScene } = createSessionImageComponents({ React, images: sessionImages });
        const { decisionSeat, StatusOverlay, numericalSeat, InterruptedBranchNavigation } = createStatusSurface({
            React,
            createRoot: require('react-dom/client').createRoot,
            resolveActiveSessionId,
            openNativeBranch,
            useTavernActivity,
            BackgroundNotesBanner,
            onSourceAccepted: state => {
                sessionBgm.acceptSource(state);
                sessionImages.acceptState(state);
            },
            fetchState,
            stateVersion,
            subscribeState,
            invalidateState,
            applyImmersive,
            readImmersive,
            runMaintenance,
            toast,
            jsonFetch,
            prepareSource
        });
        ctx.effect(() => () => decisionSeat.dispose(), 'roleplay-ui: composer decision seat');
        if (slots !== undefined)
            slots.inject('conversation.input.dock', () => slots.register({
                name: 'conversation.input.dock', id: 'roleplay-interrupted-branches', order: 10,
                inject: sessionId => ({ sessionId }),
            }, InterruptedBranchNavigation));
        // ── 沉浸阅读视图（conversation.view 新视图；仅 roleplay 会话可用）────────
        // 渲染管线：正文正则 → HTML/Markdown → 未命中正则回退 → 作用域 CSS（默认
        // 奶油纸感 + 作者 CSS 追加）→ 有作者 JS 时在隔离 frame 渲染正文，
        // 只通过受控桥填入文本；原生操作行由宿主保留。
        const ReaderView = createReaderView({
            React,
            authorTransport,
            reportExtensionFailure,
            frontendSettings,
            nativeLibraries: READER_NATIVE_DOCUMENT_LIBRARIES,
            images: sessionImages,
            readerHandoff,
            startPendingOpeningSource,
            navigate: sessionId => openNativeBranch({ sessionId }),
            resolveActiveSessionId,
            isRoleplaySession,
            useTavernActivity,
            fetchState: fetchReaderState,
            invalidateState,
            jsonFetch,
            subscribeState,
            sessionsService,
            toast,
            UserActions,
            AssistantActions,
            actionIconButton,
            ICONS,
            pendingPlayerBubble,
            ActivityBanner,
            ACTIVITY_CSS
        });
        const ReaderImageView = (props) => React.createElement(SessionImageScene, { sessionId: props.sessionId }, React.createElement(ReaderView, props));
        // ReaderView is registered through the native conversation slot only
        // after the declaration is in scope; the previous outer registration built
        // into a reference to an undefined ReaderView while esbuild renamed this
        // block-local declaration to ReaderView2.
        if (slots !== undefined) {
            slots.inject('conversation.view', () => slots.register({
                name: 'conversation.view',
                id: 'roleplay-reader',
                order: 5,
                label: '酒馆',
                inject: (sessionId) => ({ sessionId }),
            }, ReaderImageView));
        }
        const { createRoot } = require('react-dom/client');
        const overlayHost = document.createElement('div');
        document.body.appendChild(overlayHost);
        const overlayRoot = createRoot(overlayHost);
        // Keep the status panel and its activity poll owned by the same catalog
        // membership as the other main-view controls. A missing row releases all
        // of them, even when the host retains its selected session ID.
        const renderOverlay = (sessionId) => {
            overlayRoot.render(sessionId ? React.createElement(React.Fragment, null, React.createElement(StatusOverlay, { key: sessionId, sessionId }), React.createElement(SessionBgmControls, { key: `bgm:${sessionId}`, sessionId }), React.createElement(SessionImageControls, { key: `images:${sessionId}` }), React.createElement(FrontendSettingsPanel), React.createElement(RebuildPrompt, { key: `rebuild:${sessionId}`, sessionId })) : null);
        };
        ctx.effect(() => () => {
            overlayRoot.unmount();
            overlayHost.remove();
        }, 'roleplay-ui: status overlay');
        // A released main view clears its overlays, even if a sidebar retains B.
        let lastSessionId = null;
        let lastSessionPreset = null;
        let lastSessionRunning;
        const onMainSelection = () => {
            const sid = resolveActiveSessionId();
            const row = sessionListRow(sid);
            const preset = presetFromRow(row);
            const running = row?.running;
            const sameSession = sid === lastSessionId;
            const settled = lastSessionRunning && running === false;
            lastSessionRunning = running ?? (sameSession ? lastSessionRunning : undefined);
            // Native turn settlement includes management tools such as import,
            // which do not necessarily enter Tavern's story activity stages.
            // An incoming catalog row can also be the first sign of a completed turn.
            if (sid && sameSession && preset === 'roleplay' && (settled || lastSessionPreset !== preset)) {
                invalidateState(sid);
            }
            if (sid === lastSessionId && preset === lastSessionPreset)
                return;
            if (sid !== lastSessionId) {
                selectSession(sid);
                sessionBgm.setSession(sid);
                sessionImages.setSession(sid);
                frontendSettings.setSession(sid);
                lastSessionId = sid;
            }
            document.body.classList.toggle('rp-immersive', preset === 'roleplay' && readImmersive());
            // Native selection can arrive before its catalog preset. Refresh that
            // mount decision without resetting the current session's image/music owner.
            lastSessionPreset = preset;
            renderOverlay(preset === 'roleplay' ? sid : null);
        };
        onMainSelection();
        ctx.effect(() => mainSelection.subscribe(onMainSelection), 'roleplay-ui: main view watch');
        ctx.effect(() => sessionsService.list?.subscribe(onMainSelection), 'roleplay-ui: main session metadata watch');
        ctx.effect(() => () => document.body.classList.remove('rp-immersive'), 'roleplay-ui: immersive state');
    }
}
