import { createReaderBeautyCache } from './reader-beauty.js';
import {AUTHOR_NATIVE_EVENTS_V1} from '../core/author-native-origin.js';
import type {RoleplayExtensionFailureV1} from '../core/roleplay-extension-types.js';
import type { ReaderBeautyTask, FetchReaderDisplay,FetchReaderRenderHtml,ReleaseReaderPhase } from './reader-beauty.js';
import type {ReaderNativeLibraryV1} from '../core/reader-native-document-types.js';
import type {ReaderNativeBeautyExecutionV1} from '../core/reader-native-beauty-types.js';
import type { MvuAcceptedDisplayUpdate, MvuStructuredProtocol } from '../core/roleplay-mvu-display-facts.js';
import { AUTHOR_FRAME_MAX_ROWS } from './author-runtime.js';
export { createAuthorRuntime } from './author-runtime.js';
import type * as ReactAPI from 'react';
import type { createMessageActionComponents } from './message-actions.js';
import type { StateChangeListener, StatePollRead, StateReply } from './state-store.js';
import { turnRecovery, type ActivityState, type ActivityComponents } from './activity-view.js';
import { normalizeConversationNodes, readerNodeSeq, readerMessageId, readerText, readerTime, usageTokens, formatReaderTime } from './reader-model.js';
import { scopeReaderCss, READER_BASE_CSS,renderReaderNarrative } from './reader-rendering.js';
import {createAuthorBrowserSession,createReaderAuthorBrowserTransport,createReaderDisplayTransport,
    type AuthorBrowserStatus,type AuthorBrowserTransport,type AuthorBrowserWorldbookStatus}
    from './author-browser-session.js';
import {createAuthorNativeSessionEventRouter,createAuthorNativeNavigationOwner} from './author-native-session-events.js';
import {createReaderRegexDocumentSession,readerRegexDocumentTransportV1,type ReaderRegexDocumentStatusV1}
    from './reader-regex-document-session.js';
import {createAuthorReaderSurface} from '../core/tavern-author-reader-surface.js';
import type {AuthorReaderSurface,AuthorReaderSurfaceLayout} from '../core/tavern-author-reader-surface.js';
import type {AuthorNativeComposerAccessV1} from '../core/author-native-helper-types.js';
import {mountStaticAuthorDocument, type AuthorFrameFragment} from './author-runtime.js';
import type {AuthorBrowserPersonaPendingV1,
    MessageBodyPendingV1,AuthorBrowserCharacterLibraryPendingV1} from './author-browser-pending.js';
import type {AuthorBrowserOrdinaryPending} from './author-browser-ordinary-pending.js';
import type {createSessionImages} from './session-images.js';
import {createReaderCommunityCache,createCommunityOptionsRenderer,COMMUNITY_READER_CSS,type ReaderCommunityTask} from './reader-community.js';
import {COMMUNITY_READER_WINDOW_MESSAGES} from '../core/community-preset-types.js';


import type { ReaderRule } from './reader-regex.js';
import type {ReaderSubmissionClaim,ReaderSubmissionHandoff} from './reader-submission-handoff.js';
import {createReaderFrontendSettings,type ReaderFrontendSettings} from './reader-frontend-settings.js';
import {visibleComposerInput} from './decision-seat.js';


interface ReaderNode extends Record<string, unknown> {
    kind?: string;visibility?: string;
    data?: {status?: string;turn?: number;step?: number;blocks?: {kind?: string;text?: string;}[];usage?: unknown;tokenUsage?: unknown;tokensPerSecond?: number;closing?: {finalNode?: {messageId?: string;};};};
    location?: {turn?: {start?: {time?: number;};end?: {time?: number;};};};
}
interface TurnMeta {usage: unknown;runMs: number | null;tokensPerSecond: number;}
interface ReaderPart {
    kind: 'user' | 'narrator';text: string;time: number;
    seq?: number;messageId?: string;turn?: number;failedTurn?: number;
    usage?: unknown;turnMeta?: TurnMeta | null;transient?: boolean;streamKey?: string;
    transcript?: boolean;
}
type ReaderSurfacePage = Readonly<{document: string; live?: string; addresses: readonly (number|undefined)[]; layout?: string}>;
interface ReaderPageRow {
    key: string;
    kind: ReaderPart['kind'];
    task: ReaderBeautyTask;
    transcript?: boolean;
    userSource?: string;
}

function samePageRow(a: ReaderPageRow, b: ReaderPageRow) {
    // The key includes the row kind. The action metadata is read live.
    if (a.key !== b.key || a.transcript !== b.transcript || a.userSource !== b.userSource) return false;
    const x = a.task, y = b.task;
    if (typeof x === 'string' || typeof y === 'string') return x === y;
    return x.text === y.text && x.canonicalText === y.canonicalText && x.schemaOwned === y.schemaOwned && x.displayProtocol === y.displayProtocol
        && x.seq === y.seq && x.messageId === y.messageId
        && (x.displayUpdate === y.displayUpdate || JSON.stringify(x.displayUpdate) === JSON.stringify(y.displayUpdate));
}
interface ReaderActionProps extends Pick<ReaderPart,
    'kind' | 'text' | 'time' | 'seq' | 'messageId' | 'turn' | 'failedTurn' | 'transient' | 'transcript'> {
    sessionId: string;
    tokens: number | null;
    runMs: number | null | undefined;
    tokensPerSecond: number | undefined;
}
interface ReaderMessageProps extends ReaderActionProps {
    html: string;readerKey: string;fragments?: readonly AuthorFrameFragment[];fill?: (text: string) => void;
}
interface HistoryAnchor {
    sessionId: string | null;key: string | null;top: number;headKey: string | null | undefined;count: number;
    resetIfMissing?: boolean;
    layoutChanged?: boolean;
}
interface ReaderState extends StateReply {
    displayContext?:string|null;
    recordVersions?:Readonly<Record<string,string|null>>;
    communityPresets?:{fingerprint:string;presetId:string|null;regexes:number}|null;
    activity?: ActivityState;
    rules?: {beauty?: {regexRules?: ReaderRule[];css?: string;js?: string;};};
    surfaceNodes?: {seq?: number;turn?: number;}[];
    readerTranscript?: readonly {seq:number;messageId:string}[];
    readerDisplay?: {enabled: boolean;schemaStory?: boolean;};
    readerBeauty?:ReaderNativeBeautyExecutionV1;
    failedTurnRecoveryByTurn?: Record<string, unknown>;
    // Reader consumes only these display fields; numerical snapshots and
    // server execution contracts belong to the state producer.
    numericalState?: {
        sessionId: string;
        kind: string;
        storyTextBlockCode?:string;
        snapshot?: {revision?: number;stateSnapshotSha256?: string;valuesSha256?: string;sourceSha256?: string;};
        displayUpdates?: readonly MvuAcceptedDisplayUpdate[];
        displayProtocol?: MvuStructuredProtocol;
    } | null;
}
interface ChatSnapshot {order?: string[];nodes?: {get(key: string): ReaderNode | undefined;};}
interface ReaderSessionSnapshot {
    loadingOlder?: boolean;hasMore?: boolean;running?: boolean;
    pendingSubmissions?: readonly {requestId: string; placement: string}[];
}
interface ReaderViewProps {
    sessionId?: string;scope?: {sessionId?: string;};
    useChat?(selector: (value: ChatSnapshot) => ChatSnapshot): ChatSnapshot;
    useConversation?(selector: (value: unknown) => unknown): unknown;
    useSession?(selector: (value: ReaderSessionSnapshot) => ReaderSessionSnapshot): ReaderSessionSnapshot;
    snapshot?: unknown;conversation?: unknown;
    loadOlder?(): unknown | PromiseLike<unknown>;
}
type MessageComponents = ReturnType<typeof createMessageActionComponents>;
interface ReaderDependencies extends Pick<MessageComponents, 'UserActions' | 'AssistantActions' | 'actionIconButton' | 'ICONS'> {
    reportExtensionFailure?(failure:RoleplayExtensionFailureV1,reloadPage?:()=>boolean):void;
    authorTransport?:AuthorBrowserTransport;
    React: typeof ReactAPI;
    resolveActiveSessionId(): string | null;
    isRoleplaySession(id: string): boolean;
    useTavernActivity: ActivityComponents['useTavernActivity'];
    fetchState(id: string, force?: boolean): Promise<ReaderState>;
    invalidateState?(id:string,scope:'display'):void;
    fetchReaderDisplay?: FetchReaderDisplay;
    fetchReaderRenderHtml?:FetchReaderRenderHtml;
    releaseReaderPhase?:ReleaseReaderPhase;
    nativeLibraries?:readonly ReaderNativeLibraryV1[];
    jsonFetch?<T>(url:string,init?:RequestInit):Promise<T>;
    subscribeState(id: string, listener: StateChangeListener, poll?: (read?: StatePollRead) => void): () => void;
    sessionsService: {
        list?: {subscribe(listener: () => void): () => void};
        using<T>(id: string, options: {source: 'nexttavernReader'},
            operation: (reference: {binding: {session: {loadOlder(): Promise<void>}}}) => T | Promise<T>): Promise<T>;
    };
    toast(text: string): void;
    pendingPlayerBubble: ActivityComponents['pendingPlayerBubble'];
    ActivityBanner: ActivityComponents['ActivityBanner'];
    ACTIVITY_CSS: string;
    images?: Pick<ReturnType<typeof createSessionImages>, 'acceptBrowserImages' | 'releaseBrowserImages'>;
    readerHandoff?: Pick<ReaderSubmissionHandoff,'mount'|'pendingChildSubmission'>;
    startPendingOpeningSource?:import('./pending-opening-source-host.js').StartPendingOpeningSource;
    frontendSettings?: ReaderFrontendSettings;
    navigate?(sessionId:string):Promise<unknown>|void;
}

/** The UI alone owns the real editor. A guest receives only this narrow
 * capability; it cannot traverse Main DOM or dispatch a send action. */
export function createReaderComposerAccess(document:Document,current:()=>boolean,sessionId?:string|null):AuthorNativeComposerAccessV1 {
    const editor=()=>{
        if(!current())throw Error('BROWSER_COMPOSER_SESSION_CHANGED');
        const value=visibleComposerInput(document,sessionId);
        if(!value)throw Error('BROWSER_COMPOSER_UNAVAILABLE');
        return value;
    };
    const text=(value:HTMLElement)=>{
        const content=value.innerText??value.textContent??'';
        // Chromium leaves a placeholder BR after deleting the last character.
        return content==='\n'&&!value.textContent?'':content;
    };
    const replace=(target:HTMLElement,value:string)=>{
        target.focus();
        const selection=document.defaultView!.getSelection();
        if(!selection)throw Error('BROWSER_COMPOSER_SELECTION_UNAVAILABLE');
        const range=document.createRange();range.selectNodeContents(target);
        selection.removeAllRanges();selection.addRange(range);
        if(!document.execCommand('insertText',false,value))throw Error('BROWSER_COMPOSER_REPLACE_FAILED');
    };
    return {
        read:()=>text(editor()),
        replace(value,expectedText){
            const target=editor();
            if(text(target)!==expectedText)throw Error('BROWSER_COMPOSER_CHANGED');
            replace(target,value);
        },
        overwrite:value=>replace(editor(),value),
        dispatch:type=>{editor().dispatchEvent(new document.defaultView!.Event(type,{bubbles:true}));},
        focus:()=>editor().focus(),
    };
}

export function createReaderView({
React,
     resolveActiveSessionId,
     isRoleplaySession,
     useTavernActivity,
     fetchState,
     invalidateState,
     jsonFetch,
     reportExtensionFailure,
     nativeLibraries,
     fetchReaderDisplay,
     fetchReaderRenderHtml,
     releaseReaderPhase=async(binding)=>{
         await globalThis.fetch('/api/roleplay/state',{method:'POST',headers:{'content-type':'application/json'},
             body:JSON.stringify({action:'reader-release-phase',sessionId:binding.sessionId,binding})});
     },
     subscribeState,
     sessionsService,
     toast,
     UserActions,
     AssistantActions,
     actionIconButton,
     ICONS,
     pendingPlayerBubble,
     ActivityBanner,
     ACTIVITY_CSS,
     images,
     readerHandoff,
     startPendingOpeningSource,
     authorTransport = createReaderAuthorBrowserTransport(),
     frontendSettings = createReaderFrontendSettings(),
     navigate
}: ReaderDependencies) {
    const displayTransport=authorTransport.reader??createReaderDisplayTransport();
    const navigationOwner=createAuthorNativeNavigationOwner();
    const noopSnapshotHook = () => null;
    const subscribePresets = (notify: () => void) => sessionsService.list?.subscribe(notify) ?? (() => {});
    const actionProps = (part: ReaderPart, sessionId: string): ReaderActionProps => ({
        sessionId, kind: part.kind, text: part.text, time: part.time,
        seq: part.seq, messageId: part.messageId, turn: part.turn,
        failedTurn: part.failedTurn, transient: part.transient, transcript:part.transcript,
        tokens: usageTokens(part.turnMeta?.usage ?? part.usage),
        runMs: part.turnMeta?.runMs, tokensPerSecond: part.turnMeta?.tokensPerSecond,
    });
    const copyReaderText = async (text: string) => {
        try {
            await navigator.clipboard.writeText(String(text ?? ''));
            toast('已复制');
        } catch {toast('复制失败');}
    };
    const renderReaderActions = (part: ReaderActionProps) => {
        if (part.transient) return null;
        const {sessionId} = part;
        const sourceView = 'roleplay-reader' as const;
        // Reader is a first-class long-lived view. Instantiate controls directly:
        // an empty-but-non-null host slot must not suppress edit/branch actions.
        const extensionActions = part.transcript ? null : part.kind === 'user'
            ? Number.isSafeInteger(part.failedTurn)
                ? React.createElement(AssistantActions,
                    {sessionId, sourceView, messageId: undefined, turn: part.failedTurn, text: part.text})
                : React.createElement(UserActions, {sessionId, sourceView, seq: part.seq, text: part.text})
            : React.createElement(AssistantActions, {
                sessionId, sourceView, messageId: part.messageId, turn: part.turn, text: part.text,
            });
        const meta = [
            part.tokens !== null ? `用量 ${part.tokens.toLocaleString()} tok` : '',
            Number.isFinite(part.runMs) ? `用时 ${(part.runMs! / 1000).toFixed(1)} 秒` : '',
            Number.isFinite(part.tokensPerSecond) ? `${part.tokensPerSecond!.toFixed(1)} tok/s` : '',
            formatReaderTime(part.time),
        ].filter(Boolean).join(' · ');
        return React.createElement('div', {className: 'rp-reader-actions'},
            actionIconButton('复制', ICONS.copy, () => copyReaderText(part.text)),
            extensionActions,
            meta ? React.createElement('span', {className: 'rp-reader-meta'}, meta) : null);
    };
    function ReaderStaticDocument({html,fill}: {html: string;fill?: (text: string) => void}) {
        const host=React.useRef<HTMLDivElement>(null),latestFill=React.useRef(fill);
        latestFill.current=fill;
        React.useEffect(()=>{
            const mounted=mountStaticAuthorDocument(host.current!,html,{
                current:()=>true,fill:text=>latestFill.current?.(text),layout(){},
            });
            return ()=>mounted.dispose();
        },[html]);
        return React.createElement('div',{ref:host});
    }
    // The parent reads live mutable nodes on every update and passes their actual presentation.
    const ReaderMessage = React.memo(function ReaderMessage(part: ReaderMessageProps) {
        const className=part.kind==='user'?'rp-user-line':'rp-reader-narrative';
        const prefix=part.kind==='user'?'◈ 你：':'';
        const body=part.fragments
            ?React.createElement('div',{className},prefix,...part.fragments.map((fragment,index)=>
                fragment.kind==='author-document'
                    ?React.createElement(ReaderStaticDocument,{key:index,html:fragment.html,fill:part.fill})
                    :React.createElement('div',{key:index,dangerouslySetInnerHTML:{__html:fragment.html}})))
            :React.createElement('div',{className,dangerouslySetInnerHTML:{__html:prefix+part.html}});
        return React.createElement('section', {
            className: 'rp-reader-message',
            'data-kind': part.kind === 'user' ? 'user' : 'assistant',
            'data-reader-key': part.readerKey,
        }, body, renderReaderActions(part));
    });
    function ReaderView(props: ReaderViewProps) {
        // Scoped provider identity is authoritative, including a secondary view.
        const sessionId = props.sessionId ?? props.scope?.sessionId ?? null;
        // The scoped view can mount before its catalog row, including in a
        // secondary pane that the main selection watcher never invalidates.
        const eligible = React.useSyncExternalStore(subscribePresets, () => !!sessionId && isRoleplaySession(sessionId));
        React.useEffect(
        () => {
            const restore = () => window.dispatchEvent(new Event('dsh-roleplay-view-activated'));
            restore();
            return () => { restore(); };
        },
            [sessionId]
        );
        const [loadedState, setState] = React.useState<ReaderState | null>(null);
        const state = eligible && loadedState?.sessionId === sessionId ? loadedState : null;
        const [preparingChild, setPreparingChild] = React.useState<string | null>(null);
        const hasReaderState = state?.preset === 'roleplay';
        const preparingAuthor = !!sessionId && preparingChild === sessionId;
        const mountAuthor = hasReaderState || preparingAuthor;
        const [loadError, setLoadError] = React.useState<string | null>(null);
        const [readerStart, setReaderStart] = React.useState<number | null>(null);
        const [awayFromTail, setAwayFromTail] = React.useState(false);
        const [loadingOlder, setLoadingOlder] = React.useState(false);
        const [historyError, setHistoryError] = React.useState<string | null>(null);
        const holdDocumentLayoutAnchorRef = React.useRef<() => void>(() => {});
        const subscribeDocumentLayout = React.useCallback((notify: () => void) => frontendSettings.subscribe(() => {
            holdDocumentLayoutAnchorRef.current();
            notify();
        }), []);
        const readerDocumentMode = React.useSyncExternalStore(subscribeDocumentLayout, frontendSettings.getMode, frontendSettings.getMode);
        const useSession = props.useSession ?? noopSnapshotHook;
        const historySnapshot = useSession(value => value);
        const submissionId = historySnapshot?.pendingSubmissions?.findLast(item => item.placement !== 'queued')?.requestId;
        const nativeBusy = Boolean(submissionId || historySnapshot?.running);
        const activity = useTavernActivity(eligible ? sessionId : null, state?.activity, nativeBusy);
        const recoveryState = turnRecovery(activity, nativeBusy);
        const showRecovery = recoveryState?.visible || (!nativeBusy && !activity?.running
          && (!!activity?.inputFailure?.archive || activity?.retryPublishedTurn != null));
        const [beautyRevision, refreshBeauty] = React.useState(0);
        const [communityReload,reloadCommunity]=React.useState(0);
        const [readerCompilationReload,reloadReaderCompilation]=React.useState(0);
        const [sceneSessionId,setSceneSessionId]=React.useState<string|null>(null);
        const beautyCacheRef = React.useRef<ReturnType<typeof createReaderBeautyCache> | null>(null);
        beautyCacheRef.current ??= createReaderBeautyCache({reportExtensionFailure});
        const communityCacheRef=React.useRef<ReturnType<typeof createReaderCommunityCache>|null>(null);
        if(jsonFetch)communityCacheRef.current??=createReaderCommunityCache(jsonFetch,reportExtensionFailure);
        const communityOptionsRef=React.useRef<ReturnType<typeof createCommunityOptionsRenderer>|null>(null);
        communityOptionsRef.current??=createCommunityOptionsRenderer();
        const plainMarkdownCacheRef=React.useRef(new Map<string,string>());
        const historyRequestRef = React.useRef<object | null>(null);
        const historyAnchorRef = React.useRef<HistoryAnchor | null>(null);
        const readerSessionRef = React.useRef(sessionId);
        const navigationTargetRef=React.useRef<ReturnType<typeof navigationOwner.select>|null>(null);
        const nativeEventRouteRef=React.useRef<ReturnType<typeof createAuthorNativeSessionEventRouter>|null>(null);
        const browserContainerRef = React.useRef<HTMLDivElement>(null);
        const browserControllerRef = React.useRef<ReturnType<typeof createAuthorBrowserSession> | null>(null);
        const readerSubmissionRef = React.useRef<ReaderSubmissionClaim | null>(null);
        const readerDocumentContainerRef = React.useRef<HTMLDivElement>(null);
        const readerDocumentControllerRef = React.useRef<ReturnType<typeof createReaderRegexDocumentSession> | null>(null);
        const readerSurfaceRef = React.useRef<AuthorReaderSurface | null>(null);
        const readerActionLayerRef = React.useRef<HTMLDivElement>(null);
        const readerSurfacePageRef = React.useRef<ReaderSurfacePage | null>(null);
        const [readerSurfaceLayout,setReaderSurfaceLayout] = React.useState<{
            surface:AuthorReaderSurface;page:ReaderSurfacePage|null;value:AuthorReaderSurfaceLayout;
        } | null>(null);
        const readerSurfaceFactoryRef = React.useRef<(() => AuthorReaderSurface) | null>(null);
        const [readerSurfaceEpoch, setReaderSurfaceEpoch] = React.useState(0);
        const readerSurfaceRevisionRef = React.useRef(0);
        const browserObservedStateRef = React.useRef<ReaderState | null>(null);
        const [browserStatus, setBrowserStatus] = React.useState<AuthorBrowserStatus>({kind: 'loading'});
        const [auxiliaryGenerations,setAuxiliaryGenerations]=React.useState<readonly {generationId:string;silence:boolean}[]>([]);
        const [readerDocumentStatus, setReaderDocumentStatus] = React.useState<ReaderRegexDocumentStatusV1>({kind: 'inactive'});
        const streamLeaseRef = React.useRef<{sessionId: string;turn: number;step: number;} | null>(null);
        readerSessionRef.current = sessionId;
        if (streamLeaseRef.current?.sessionId !== sessionId) streamLeaseRef.current = null;
        const showStateError = (error: unknown) => {
            const message = error && typeof error === 'object' && 'message' in error ? error.message : error;
            setLoadError(String(message));
        };
        const acceptState = (data: ReaderState, requestedSessionId: string) => {
            if (data.ok === false || data.sessionId !== requestedSessionId || data.preset !== 'roleplay') {
                const code = String(data.error ?? '角色扮演状态不可用');
                setLoadError(code);
                if (data.ok !== false && data.sessionId === requestedSessionId) setState(data);
                return;
            }
            setLoadError(null);
            setState(data);
        };
        React.useEffect(
        () => {
            setState(null);
            setLoadError(null);
            setReaderStart(null);
            setAwayFromTail(false);
            setLoadingOlder(false);
            setHistoryError(null);
            setBrowserStatus({kind:'loading'});
            historyRequestRef.current = null;
            historyAnchorRef.current = null;
            if (!sessionId || !eligible) return;
            const readerSubmission=readerHandoff?.mount(sessionId,async index=>{
                const controller=browserControllerRef.current;
                if(readerSessionRef.current!==sessionId||!controller)
                    throw Error('酒馆阅读视图尚未就绪，请打开后再操作。');
                await controller.prepareSource(index);
            });
            readerSubmissionRef.current=readerSubmission??null;
            let alive = true;
            let projectionAllowed = false;
            type PendingProjection = {needsAuthorRefresh: boolean; needsSuccessor: boolean; missedPoll?: StatePollRead};
            let pendingProjection: PendingProjection | undefined;
            const requestedSessionId = sessionId;
            const load = (observedAuthor?: ReturnType<typeof createAuthorBrowserSession>, needsAuthorRefresh = false,
                read: StatePollRead = () => fetchState(requestedSessionId, true)) => {
                if (!alive || !projectionAllowed) return;
                const projection: PendingProjection = {needsAuthorRefresh, needsSuccessor: false};
                pendingProjection = projection;
                read().then((d) => {
                    if (!d || !alive || pendingProjection !== projection || projection.needsSuccessor) return;
                    if (!needsAuthorRefresh && observedAuthor && browserControllerRef.current === observedAuthor)
                        browserObservedStateRef.current = d;
                    acceptState(d, requestedSessionId);
                }).catch(error => {
                    if (!alive || pendingProjection !== projection || projection.needsSuccessor) return;
                    if (projection.missedPoll && !document.hidden) {
                        load(undefined, needsAuthorRefresh, projection.missedPoll);
                        return;
                    }
                    showStateError(error);
                }).finally(() => {
                    if (!alive || pendingProjection !== projection) return;
                    pendingProjection = undefined;
                    if (projection.needsSuccessor) load(undefined, true);
                });
            };
            const refreshProjection = () => {
                // A refresh without a store invalidation would otherwise join
                // the old cut's in-flight request. Read again after it settles.
                if (pendingProjection) pendingProjection.needsSuccessor = true;
                else load(undefined, true);
            };
            const pollProjection = (read?: StatePollRead) => {
                if (pendingProjection) pendingProjection.missedPoll = read;
                else load(undefined, false, read);
            };
            const pendingSubmission = readerHandoff?.pendingChildSubmission(requestedSessionId);
            if (pendingSubmission) {
                void pendingSubmission.authorRequired.then(required => {
                    if (required && alive && resolveActiveSessionId() === requestedSessionId)
                        setPreparingChild(requestedSessionId);
                });
                void pendingSubmission.displayReady.then(() => {
                    projectionAllowed = true;
                    if (resolveActiveSessionId() === requestedSessionId) load();
                });
            }
            projectionAllowed = !pendingSubmission;
            setPreparingChild(null);
            if (projectionAllowed && !document.hidden) load(undefined, false, () => fetchState(requestedSessionId, false));
            window.addEventListener('dsh-community-preset-changed', refreshProjection);
            const unsubscribe = subscribeState(requestedSessionId, (scope, cause) => {
                // Wait for the post-Stop or post-publication cut before
                // attaching a Helper. Leaving this Reader cancels its refresh.
                if (cause === 'activity' && scope === 'full') return refreshProjection();
                const author = browserControllerRef.current;
                // The store's new epoch serves any queued refresh. A display
                // invalidation alone has not reconciled the Helper for it.
                const needsAuthorRefresh = scope === 'display' &&
                    (pendingProjection?.needsAuthorRefresh || pendingProjection?.needsSuccessor);
                if (scope !== 'display') void author?.refresh();
                load(author ?? undefined, needsAuthorRefresh);
            }, pollProjection);
            return () => { alive = false; unsubscribe();
                beautyCacheRef.current?.dispose();communityCacheRef.current?.dispose();
                readerSubmission?.dispose();
                if(readerSubmissionRef.current===readerSubmission)readerSubmissionRef.current=null;
                window.removeEventListener('dsh-community-preset-changed', refreshProjection); };
        },
            [sessionId, eligible]
        );
        // useChat activates and subscribes the authoritative chat target. A
        // conversation view can otherwise open with no chat snapshot after refresh.
        const useChat = typeof props.useChat === 'function' ? props.useChat : noopSnapshotHook;
        const chat = useChat((value) => value);
        const useConv = typeof props.useConversation === 'function' ? props.useConversation : noopSnapshotHook;
        const snapshot = useConv((value) => value) ?? props.snapshot ?? props.conversation ?? null;
        const readerRef = React.useRef<HTMLDivElement>(null);
        const scrollRef = React.useRef<HTMLDivElement>(null);
        const contentRef = React.useRef<HTMLDivElement>(null);
        const feedbackRef = React.useRef<HTMLDivElement>(null);
        const followingTail = React.useRef(false);
        // The target belongs to Main. Exit from a full-screen page can yield
        // several provisional heights before the saved offset is reachable.
        const requestedOffset = React.useRef<number | null>(null);
        const [readerViewportHeight, setReaderViewportHeight] = React.useState<number | null>(null);

        React.useLayoutEffect(() => {
            const scroller = scrollRef.current;
            const content = contentRef.current;
            const feedback = feedbackRef.current;
            if (!scroller || !content || !feedback) return;
            const view = scroller.ownerDocument.defaultView!;
            const reducedMotion = view.matchMedia('(prefers-reduced-motion: reduce)');
            let frame: number | undefined;
            const follow = () => {
                frame = undefined;
                if (!followingTail.current) return;
                const distance = scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop;
                if (distance <= 0) return;
                // Each frame approaches the current tail. Stream chunks can
                // update it without restarting a browser smooth-scroll animation.
                scroller.scrollTop += reducedMotion.matches || distance <= 1 ? distance : Math.max(1, distance * .4);
                requestedOffset.current = scroller.scrollTop;
                if (!reducedMotion.matches && distance > 1) frame = view.requestAnimationFrame(follow);
            };
            // Only the host's available content box drives document viewports.
            // Measuring author scrollHeight here would feed 100vh back into itself.
            const observer = new view.ResizeObserver(entries => {
                const viewport = entries.find(entry => entry.target === scroller);
                if (viewport && viewport.contentRect.height > 0) setReaderViewportHeight(viewport.contentRect.height);
                if (scroller.hasAttribute('data-author-page')) return;
                if (!followingTail.current) {
                    const offset = requestedOffset.current;
                    if (offset !== null) {
                        if (scroller.scrollTop < offset) scroller.scrollTop = offset;
                        if (scroller.scrollTop >= offset) requestedOffset.current = null;
                    }
                    setAwayFromTail(scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop >= 32);
                } else if (frame === undefined) frame = view.requestAnimationFrame(follow);
            });
            observer.observe(scroller);
            observer.observe(content);
            observer.observe(feedback);
            return () => {
                observer.disconnect();
                if (frame !== undefined) view.cancelAnimationFrame(frame);
                followingTail.current = false;
                requestedOffset.current = null;
            };
        }, [sessionId, state?.sessionId, state?.preset]);
        const followTail = () => {
            const scroller = scrollRef.current;
            if (!scroller) return;
            historyAnchorRef.current = null;
            followingTail.current = true;
            scroller.scrollTop = scroller.scrollHeight;
            requestedOffset.current = scroller.scrollTop;
            setAwayFromTail(false);
        };
        React.useLayoutEffect(() => {
            if (!submissionId) return;
            setReaderStart(null);
            followTail();
        }, [sessionId, state?.sessionId, submissionId]);
        // Paging can outlive a view switch, so retain its exact Session through
        // the native pager's completion. Rendering belongs to the slot owner.
        const loadOlder = sessionId ? () => sessionsService.using(sessionId,
            {source: 'nexttavernReader'}, reference => reference.binding.session.loadOlder()) : null;

        const fillComposer = (text: string, allowClipboard = true) => {
            if (!sessionId || resolveActiveSessionId() !== sessionId) {
                toast('请先切换到此对话，再填入输入框');
                return;
            }
            const editor = visibleComposerInput(document,sessionId);
            if (editor) {
                try {
                    editor.focus();
                    const sel = window.getSelection();
                    if (sel && typeof sel.removeAllRanges === 'function') {
                        sel.removeAllRanges();
                        const range = document.createRange();
                        range.selectNodeContents(editor);
                        range.collapse(false);
                        sel.addRange(range);
                    }
                    if (document.execCommand('insertText', false, text)) {
                        toast('已填入输入框');
                        return;
                    }
                } catch { }
            }
            if (allowClipboard && navigator.clipboard) {
                navigator.clipboard.writeText(text).then(() => toast('输入框不可达，已复制到剪贴板')).catch(() => { });
            }
        };

        const beauty = state?.rules?.beauty ?? null;
        const rules = Array.isArray(beauty?.regexRules) ? beauty.regexRules : [];
        const authorCss = String(beauty?.css ?? '');
        const nativeBeauty=state?.sessionId===sessionId&&state.readerBeauty?.source.sessionId===sessionId
            &&state.readerBeauty.source.rulesRecordSha256===state.recordVersions?.rules?state.readerBeauty:undefined;
        const numerical = state?.sessionId === sessionId ? state.numericalState : undefined;
        const displayEnabled = state?.sessionId === sessionId && state.readerDisplay?.enabled === true;
        // A notes publication affects the next prompt, not the visible
        // documents. Keep the writer's basis and all other Source versions.
        // Stream deltas reuse the same state until a new projection arrives.
        const beautyScope = React.useMemo(() => {
            const versions = state?.recordVersions;
            return sessionId + '\0' + JSON.stringify([rules,state?.communityPresets?.fingerprint, displayEnabled
                ? [state.surfaceNodes, versions && {...versions,memory:undefined},state.displayContext,
                    numerical?.kind,numerical?.storyTextBlockCode,numerical?.snapshot?.revision,
                    numerical?.snapshot?.stateSnapshotSha256,numerical?.snapshot?.valuesSha256,
                    numerical?.snapshot?.sourceSha256]
                : null]);
        }, [sessionId,state]);
        const beautyCache = beautyCacheRef.current;
        beautyCache.selectScope(beautyScope);
        const helperHasFrame = browserControllerRef.current?.hasFrame() === true;
        const actualBrowserFramed = helperHasFrame
            && browserStatus.kind !== 'failed' && browserStatus.kind !== 'inactive';
        const actualReaderFramed = readerDocumentControllerRef.current?.hasFrame() === true
            && readerDocumentStatus.kind !== 'failed' && readerDocumentStatus.kind !== 'inactive';
        const actualSharedFramed = actualReaderFramed || !!nativeBeauty || !!sessionId&&sceneSessionId===sessionId;
        const authorWindow = actualSharedFramed || beautyCache.hasDocuments() || !!beautyCache.execution();

        // Collect only the authoritative surface of this Session.  The Chat
        // target may retain audit/shadow nodes after a replacement, and sibling
        // Sessions may be resident in the client cache; neither belongs in the
        // selected branch's reader or memory view.
        const parts: ReaderPart[] = [];
        const surfaceNodesBySeq = new Map<number, {turn: number | undefined; index: number}>();
        for (const entry of state?.surfaceNodes ?? []) {
            const seq = Number(entry?.seq);
            if (!Number.isSafeInteger(seq)) continue;
            // A duplicate seq keeps its first position and last metadata, as Map
            // construction did. Depth is derived only for the visible page below.
            const index = surfaceNodesBySeq.get(seq)?.index ?? surfaceNodesBySeq.size;
            surfaceNodesBySeq.set(seq, {turn: entry.turn, index});
        }
        const nodes: ReaderNode[] = [];
        const selectedNodes: ReaderNode[] = [];
        const selectedNodeSeqs = new Set<number>();
        const transcriptBySeq=state?.readerTranscript?.length&&state.sessionId===sessionId
            ?new Map(state.readerTranscript.map(reply=>[reply.seq,reply.messageId] as const)):undefined;
        const turnMetaByMessageId = new Map<string, TurnMeta>();
        const collectNode = (node: ReaderNode | undefined) => {
            if (!node || node.visibility === 'hidden') return;
            nodes.push(node);
            if (node.kind === 'turn-tail') {
                const messageId = String(node.data?.closing?.finalNode?.messageId ?? '');
                if (messageId) {
                    const startTime = Number(node.location?.turn?.start?.time);
                    const endTime = Number(node.location?.turn?.end?.time);
                    turnMetaByMessageId.set(messageId, {
                        usage: node.data?.tokenUsage,
                        runMs: Number.isFinite(startTime) && Number.isFinite(endTime)
                            ? Math.max(0, endTime - startTime) : null,
                        tokensPerSecond: Number(node.data?.tokensPerSecond),
                    });
                }
                return;
            }
            const kind = String(node?.kind ?? '');
            if (!['user', 'assistant-step', 'assistant', 'narrator'].includes(kind)) return;
            // A multi-step turn can project several assistant-step nodes whose
            // finalNode points at the same closing assistant message. Reader is a
            // prose surface, so keep only settled/final material and dedupe by the
            // server-authoritative surface sequence.
            if (kind === 'assistant-step' && node?.data?.status && node.data.status !== 'settled') return;
            const seq = readerNodeSeq(node);
            if (seq === null || selectedNodeSeqs.has(seq)) return;
            const transcriptId=kind==='user'?undefined:transcriptBySeq?.get(seq);
            if (!surfaceNodesBySeq.has(seq)&&(!transcriptId||transcriptId!==readerMessageId(node))) return;
            selectedNodeSeqs.add(seq);
            selectedNodes.push(node);
        };
        if (Array.isArray(chat?.order) && chat.nodes && typeof chat.nodes.get === 'function') {
            for (const key of chat.order) collectNode(chat.nodes.get(key));
        } else {
            for (const node of normalizeConversationNodes(snapshot) as ReaderNode[]) collectNode(node);
        }
        // Source-backed display expands each Native row before rendering. Its
        // body, author documents and native actions share this small page.
        const nativePageRows = displayEnabled ? 16 : COMMUNITY_READER_WINDOW_MESSAGES;
        const windowStart = readerStart === null
            ? Math.max(0, selectedNodes.length - nativePageRows)
            : Math.min(Math.max(0, readerStart), Math.max(0, selectedNodes.length - 1));
        const authorHistoryPage = (authorWindow || displayEnabled)
            && windowStart < Math.max(0, selectedNodes.length - nativePageRows);
        const readerNodes = displayEnabled ? selectedNodes.slice(windowStart, windowStart + nativePageRows)
            : selectedNodes.slice(windowStart);
        const failedTurnByUserSeq = new Map<number, number>();
        if (!(activity?.sessionId === sessionId && activity.running === true)) {
            for (const [turnKey, recoverySeq] of Object.entries(state?.failedTurnRecoveryByTurn ?? {})) {
                const turn = Number(turnKey);
                if (!Number.isSafeInteger(turn) || turn < 0 || typeof recoverySeq !== 'number'
                    || !Number.isSafeInteger(recoverySeq)
                    || recoverySeq < 0) continue;
                failedTurnByUserSeq.set(recoverySeq, turn);
            }
        }
        for (const node of readerNodes) {
            // One additional readable row determines whether to offer a newer page.
            if(authorHistoryPage&&!displayEnabled&&parts.length>AUTHOR_FRAME_MAX_ROWS)break;
            if (!node || typeof node !== 'object') continue;
            const text = readerText(node);
            if (!text) continue;
            const seq = readerNodeSeq(node)!;
            const messageId = readerMessageId(node);
            if (node.kind === 'user') {
                parts.push({ kind: 'user', text, seq, messageId, time: readerTime(node), failedTurn: failedTurnByUserSeq.get(seq) });
            } else if (node.kind === 'assistant-step' || node.kind === 'assistant' || node.kind === 'narrator') {
                parts.push({
                    kind: 'narrator',
                    text,
                    seq,
                    messageId,
                    turn: surfaceNodesBySeq.get(seq)?.turn,
                    time: readerTime(node),
                    transcript:transcriptBySeq?.has(seq),

                    usage: node.data?.usage,
                    turnMeta: turnMetaByMessageId.get(messageId) ?? null,
                });
            }
        }
        // A running story step is a transient reader-only projection.  It must
        // come from the exact text block and the current activity coordinates;
        // it has no Session seq/message identity and therefore cannot acquire
        // history or branch actions.
        if (streamLeaseRef.current
            && (streamLeaseRef.current.sessionId !== sessionId

                || (activity?.sessionId === sessionId && Number.isSafeInteger(activity.turn)
                    && activity.turn !== streamLeaseRef.current.turn))) streamLeaseRef.current = null;
        if (sessionId && activity?.sessionId === sessionId && activity.running && activity.stage === 'story'

            && typeof activity.turn === 'number'
            && Number.isSafeInteger(activity.turn)
            && typeof activity.storyStep === 'number'
            && Number.isSafeInteger(activity.storyStep)) {
            streamLeaseRef.current = { sessionId, turn: activity.turn!, step: activity.storyStep! };
        }
        let stream: ReaderPart | undefined;
        const streamLease = streamLeaseRef.current;
        if (streamLease?.sessionId === sessionId && !authorHistoryPage) {
            const streamTurn = streamLease.turn;
            const streamStep = streamLease.step;
            const settled=readerNodes.some(node=>node.kind==='assistant-step'&&node.data?.status==='settled'
                &&node.data.turn===streamTurn&&node.data.step===streamStep);
            if(settled)streamLeaseRef.current=null;
            else {
                const candidates = [];
                for (const node of nodes) {
                    if (node?.kind !== 'assistant-step' || !['running', 'settled'].some(status => status === node?.data?.status)) continue;
                    if (node.data?.turn !== streamTurn || node.data?.step !== streamStep) continue;
                    const blocks = node.data?.blocks;
                    const text = Array.isArray(blocks)
                        ? blocks.filter(block => block?.kind === 'text' && typeof block.text === 'string').map(block => block.text).filter(Boolean).join('\n')
                        : '';
                    if (text) candidates.push({ node, text });
                }
                const candidate = candidates.find(item => item.node.data?.status === 'settled') ?? candidates[0];
                if (candidate) {
                    stream={
                        kind: 'narrator',
                        text: candidate.text,
                        time: readerTime(candidate.node),
                        transient: true,
                        streamKey: `stream:${streamTurn}:${streamStep}`
                    };
                }
            }
        }

        // Author frames, native action rows and beauty work share one window.
        // A current stream owns one slot; older pages never mix in live prose.
        const committedParts = authorWindow&&!displayEnabled
            ? parts.slice(0,AUTHOR_FRAME_MAX_ROWS-(stream?1:0)) : parts;
        const visibleParts=stream?[...committedParts,stream]:committedParts;
        const readerPartKey = (part: ReaderPart) => part.transient
            ? part.streamKey ?? 'stream:unknown'
            : `${part.kind}:${part.seq ?? ''}:${part.messageId ?? ''}`;

        const displayUpdates = numerical?.sessionId === sessionId
            && (numerical.kind === 'ready' || numerical.kind === 'schema-ready')
            && Array.isArray(numerical.displayUpdates) ? numerical.displayUpdates : [];
        const displayByMessage = new Map<string, MvuAcceptedDisplayUpdate | null>();
        for (const update of displayUpdates) {
            if (!update?.canonical) continue;
            const key = JSON.stringify([update.canonical.seq, update.canonical.messageId]);
            // Even equal-looking facts with different owners are ambiguous to
            // this selected surface; omission leaves the original text visible.
            displayByMessage.set(key, displayByMessage.has(key) ? null : update);
        }
        const displayProtocol=numerical?.sessionId===sessionId?numerical.displayProtocol:undefined;
        const schemaStory=state?.sessionId===sessionId&&(state.readerDisplay?.schemaStory===true
            ||numerical?.sessionId===sessionId&&numerical.kind==='schema-ready');
        const communityCache=communityCacheRef.current;
        const communityScope=sessionId+'\0'+(state?.communityPresets?.fingerprint??'unselected');
        const communityDepth = (seq: number) => {
            const selected = surfaceNodesBySeq.get(seq);
            return selected ? surfaceNodesBySeq.size - selected.index - 1 : 0;
        };
        communityCache?.selectScope(communityScope);
        // Source-backed messages consume the effective community/card registry
        // once on the server, retaining document and mapped-output provenance.
        const communityTasks:ReaderCommunityTask[]=[];
        // Only committed display inputs belong to this page. Action metadata
        // (notably failed-turn recovery) must still follow the current render.
        const pageRows=committedParts.map(part=>{
            const {kind,seq,messageId,transcript}=part;
            let text=part.text;
            if(communityCache&&!displayEnabled&&!transcript&&seq!==undefined&&messageId){
                const input={seq,messageId,text,depth:communityDepth(seq)};
                communityTasks.push(input);
                text=communityCache.textFor(input);
            }
            const accepted=kind==='narrator'&&displayByMessage.size
                ?displayByMessage.get(JSON.stringify([seq,messageId])):undefined;
            const task:ReaderBeautyTask=transcript||kind==='user'&&!displayEnabled?text:{
                text,seq,messageId,
                ...(kind==='narrator'&&schemaStory?{schemaOwned:true,displayProtocol}:{}),
                ...(text===part.text?{}:{canonicalText:part.text}),
                ...(accepted?{displayUpdate:accepted}:{})};
            const userSource=kind==='user'&&text!==part.text?part.text:undefined;
            return {key:readerPartKey(part),kind,task,transcript,userSource};
        });
        const communityInput=communityCache?.versionFor(communityTasks)??0;
        React.useEffect(()=>sessionId?communityCache?.run(communityScope,sessionId,communityTasks,()=>refreshBeauty(n=>n+1)):undefined,
            [communityScope,communityInput,communityReload]);
        // Streaming and layout receipts do not change the committed prose.
        // Reuse the page by its actual inputs, including edits at the same seq.
        const priorPage = React.useRef<readonly ReaderPageRow[]>([]);
        const previousRows = priorPage.current;
        if (pageRows.length !== previousRows.length || pageRows.some((row,i) => !samePageRow(row, previousRows[i]!))) {
            priorPage.current = pageRows;
        }
        const beautyInput = priorPage.current;
        const beautyTasks = React.useMemo(() => beautyInput.flatMap(row => typeof row.task === 'string' ? [] : [row.task]),
            [beautyInput]);
        React.useEffect(
        () => beautyCache.run(beautyScope, beautyTasks, rules, () => refreshBeauty(n => n + 1),
            displayEnabled && sessionId ? {sessionId, read:fetchReaderDisplay??displayTransport.read,
                renderHtml:fetchReaderRenderHtml??displayTransport.renderHtml,releasePhase:releaseReaderPhase,
                releaseBinding:async binding=>{await readerRegexDocumentTransportV1({action:'release-reader-binding',binding});}} : undefined),

            [beautyScope, beautyInput,readerCompilationReload]
        );
        const plainHtml=(text:string)=>{
            const cache=plainMarkdownCacheRef.current;
            let html=cache.get(text);
            if(html===undefined)html=renderReaderNarrative(text,[]);
            else cache.delete(text);
            cache.set(text,html);
            while(cache.size>COMMUNITY_READER_WINDOW_MESSAGES)cache.delete(cache.keys().next().value!);
            return html;
        };
        const framePart=(key:string,kind:ReaderPart['kind'],text:string,html:string,
            fragments?:ReturnType<typeof beautyCache.readerFragmentsFor>)=>
            kind==='user'&&!displayEnabled?{key,kind,text}:{key,kind,html,
                fragments:fragments?.map(fragment=>fragment.kind==='text'
                    ?{...fragment,html:communityOptionsRef.current!(fragment.html).frameHtml}:fragment)};
        // Reuse the settled prose and frame input across stream and layout
        // events. An asynchronous display completion changes beautyRevision.
        const helperSnapshot=actualBrowserFramed?browserControllerRef.current?.selectedSnapshot():undefined;
        const projection=React.useMemo(()=>beautyCache.pageFor(beautyTasks),[beautyScope,beautyTasks,beautyRevision]);
        const readerExecution=projection.execution,readerAuthorCss=authorCss+'\n'+projection.css;
        const messages=helperSnapshot?.messages??readerExecution?.snapshot.messages;
        const previousAddresses=React.useRef<readonly (number|undefined)[]>([]);
        const addresses=React.useMemo(()=>{
            // Use the author's absolute indices. The common suffix lookup costs
            // one read per visible row. Hidden or replacement rows may leave
            // gaps, so resolve unmatched keys together against the same owner.
            const last=messages?.findLast(row=>row.nativeSeq!=null);
            const seq=last?.nativeSeq;
            const tail=seq==null?undefined:surfaceNodesBySeq.get(seq)?.index;
            const missing=new Map<number,number>();
            const next=beautyInput.map(({task,transcript},index)=>{
                const part=committedParts[index]!;
                if(!messages||part.seq===undefined||transcript
                    ||displayEnabled&&!projection.entries.get(task))return undefined;
                const position=surfaceNodesBySeq.get(part.seq)?.index;
                if(tail!==undefined&&position!==undefined){
                    if(position>tail)return undefined;
                    const row=messages[last!.index+position-tail];
                    if(row?.nativeSeq===part.seq&&row.messageId===part.messageId)return row.index;
                }
                missing.set(part.seq,index);
            });
            if(messages&&missing.size)for(let i=messages.length-1;i>=0&&missing.size;i--){
                const row=messages[i]!;
                if(row.nativeSeq==null)continue;
                const index=missing.get(row.nativeSeq);
                if(index===undefined)continue;
                if(row.messageId===committedParts[index]!.messageId)next[index]=row.index;
                missing.delete(row.nativeSeq);
            }
            // A same-address snapshot (e.g. memory only) has no effect on
            // rendered content or the stable stream prefix.
            const prior=previousAddresses.current;
            if(prior.length===next.length&&next.every((value,index)=>value===prior[index]))return prior;
            previousAddresses.current=next;
            return next;
        },[beautyInput,projection,messages,state?.surfaceNodes,displayEnabled]);
        const page=React.useMemo(()=>{
            const rows=beautyInput.map(({task,key,kind,transcript,userSource},index)=>{
                const rendered=projection.entries.get(task);
                const html=typeof task==='string'?plainHtml(task):rendered?.html??beautyCache.htmlFor(task,displayEnabled);
                const display=transcript?{html,frameHtml:html,options:[]}:communityOptionsRef.current!(html);
                const {fragments,readerFragments}=rendered??{};
                const frame=framePart(key,kind,committedParts[index]!.text,display.frameHtml,readerFragments);
                return {html:display.html,frameHtml:display.frameHtml,communityOptions:display.options,
                    fragments:fragments?.map(fragment=>fragment.kind==='text'
                        ?{...fragment,html:communityOptionsRef.current!(fragment.html).html}:fragment),
                    nativeUserProjection:kind==='user'&&(userSource!==undefined||display.options.length>0),
                    frame};
            });
            const documents=rows.map(row=>row.frame);
            return {rows,documents,payload:JSON.stringify(documents)};
        },[beautyInput,projection]);
        const beautyError=projection.errors,readerCompilerError=projection.compilerError;
        const beautyFailed=!!beautyError;
        const renderedParts=committedParts.map((part,index)=>({...part,...page.rows[index]!}));
        if(stream){
            // Live rows never enter the committed page. Reuse the last fallback
            // on reasoning-only updates without building a key for the full text.
            const html=beautyCache.fallbackHtmlFor(schemaStory
                ?{text:stream.text,schemaOwned:true,displayProtocol}:{text:stream.text});
            const display=communityOptionsRef.current!(html);
            renderedParts.push({...stream,html:display.html,frameHtml:display.frameHtml,communityOptions:[],
                nativeUserProjection:false,fragments:undefined,
                frame:framePart(readerPartKey(stream),stream.kind,stream.text,display.frameHtml)});
        }
        if (state !== null && selectedNodes.length === 0) {
            console.warn(
            '[roleplay-reader] selected surface empty',
                {
                    sessionId,

                    allNodeCount: nodes.length,

                    surfaceSeqs: [...surfaceNodesBySeq.keys()].slice(-12),

                    snapshotType: typeof snapshot,

                    snapshotKeys: snapshot && typeof snapshot === 'object' ? Object.keys(snapshot).slice(0, 12) : null,
                }
            );
        }
        const historyBusy = loadingOlder || historySnapshot?.loadingOlder === true;
        const canLoadOlder = windowStart > 0 || (!!loadOlder && historySnapshot?.hasMore === true);
        const canLoadNewer = displayEnabled ? windowStart + readerNodes.length < selectedNodes.length
            : authorWindow && committedParts.length < parts.length;
        const canLoadLatest = (authorWindow || displayEnabled) && readerStart !== null;
        const renderedHeadKey = renderedParts.length ? readerPartKey(renderedParts[0]!) : null;
        const activeReaderLayout = readerSurfaceLayout?.surface === readerSurfaceRef.current
            ? readerSurfaceLayout?.value : undefined;
        const restoreHistoryAnchor = () => {
            const held=historyAnchorRef.current,scroller=scrollRef.current;
            if(!held||!scroller||held.sessionId!==sessionId)return;
            if(!held.layoutChanged&&held.headKey===renderedHeadKey&&held.count===renderedParts.length)return;
            const row=Array.from(scroller.querySelectorAll('[data-reader-key]'))
                .find(element=>element.getAttribute('data-reader-key')===held.key);
            if(row)scroller.scrollTop+=row.getBoundingClientRect().top-scroller.getBoundingClientRect().top-held.top;
            else if(held.resetIfMissing)scroller.scrollTop=0;
            historyAnchorRef.current=null;
        };
        // Frozen frames retain complete user DATA. Their duplicate projected
        // row is hidden while native Reader owns community option controls.
        const browserUserKeys=renderedParts.filter(part=>part.nativeUserProjection&&!part.transient)
            .map(part=>`[data-reader-key=${JSON.stringify(readerPartKey(part))}]`);
        const readerDefaultCss='@layer dsh-roleplay-reader-default {\n'+READER_BASE_CSS+'\n'+COMMUNITY_READER_CSS+'\n}';
        const readerBaseCss=readerDefaultCss+'\n'+readerAuthorCss;
        const sharedReaderCss=readerBaseCss
            +(browserUserKeys.length?'\n'+browserUserKeys.map(key=>key+' > .rp-user-line').join(',')
                +'{display:none!important}':'');
        const readerDocumentPayload=page.payload;
        const live=stream?renderedParts.at(-1)!.frame:undefined;
        const liveKey = live ? JSON.stringify(live) : undefined;
        const frameParts=React.useMemo(()=>live?[...page.documents,live]:page.documents,[page.documents,liveKey]);
        // Match layout receipts to both layers without copying the committed
        // page into another string on each stream update.
        const layout=nativeBeauty?.source.rulesRecordSha256;
        // Keep indices on the surface even for isolated beauty.js. A failed
        // script can fall back to the shared body without a new page render.
        const readerSurfacePayload = React.useMemo(() => ({
            document:readerDocumentPayload,live:liveKey,addresses,layout,
        }),[readerDocumentPayload,liveKey,addresses,layout]);
        // Document rows announce their own successful startup. Plain rows can
        // notify the same listeners once the shared scene has laid out the DOM,
        // not on every layout, streamed token or unrelated memory refresh.
        type PaintedProse={index:number;content:string};
        const paintedProse=React.useRef(new Map<string,PaintedProse>());
        const paintedPage=activeReaderLayout&&readerSurfaceLayout?.page?.document===readerDocumentPayload
            &&readerSurfaceLayout.page.addresses===addresses&&readerSurfaceLayout.page.layout===layout;
        const helperGeneration=helperSnapshot?.generation;
        React.useEffect(()=>{
            if(!sessionId||sceneSessionId!==sessionId){paintedProse.current.clear();return;}
            if(!paintedPage||!helperGeneration&&browserStatus.kind!=='inactive'&&browserStatus.kind!=='failed')return;
            const current=new Map<string,PaintedProse>();
            for(const [position,part] of page.documents.entries()){
                if(part.fragments?.some(fragment=>fragment.kind!=='text'&&fragment.kind!=='static-document'))continue;
                const key=(helperGeneration??'')+':'+(layout??'')+':'+part.key;
                const previous=paintedProse.current.get(key);
                const index=addresses[position];
                if(index===undefined){
                    if(previous)current.set(key,previous);
                    continue;
                }
                const content=part.html??part.text;
                if(previous?.index===index&&previous.content===content){current.set(key,previous);continue;}
                current.set(key,{index,content});
                const event=part.kind==='user'?AUTHOR_NATIVE_EVENTS_V1.USER_MESSAGE_RENDERED
                    :AUTHOR_NATIVE_EVENTS_V1.CHARACTER_MESSAGE_RENDERED;
                void nativeEventRouteRef.current?.emit(event,[index]).catch(error=>{
                    if(readerSessionRef.current===sessionId)console.warn('[roleplay-reader] Message rendered:',error);
                });
            }
            paintedProse.current=current;
        },[sessionId,sceneSessionId,layout,paintedPage,page.documents,addresses,helperGeneration,browserStatus.kind]);
        const beautyRunKey = React.useMemo(() =>
            (nativeBeauty?.source.rulesRecordSha256??'')+'\0'+readerDocumentPayload,
            [nativeBeauty?.source.rulesRecordSha256,readerDocumentPayload]);
        const composer=React.useMemo(()=>createReaderComposerAccess(document,
            ()=>!!sessionId&&resolveActiveSessionId()===sessionId,sessionId),[sessionId]);
        const offerDraft=(text:string)=>{
            try {
                composer.replace(text,'');
            } catch(error) {
                toast(error instanceof Error&&error.message==='BROWSER_COMPOSER_CHANGED'
                    ?'输入框已有草稿。请先处理草稿，再从作者页面填入。'
                    :'未能填入当前对话。请切回原对话后重试。');
                return;
            }
            toast('已填入输入框，请检查后发送');
        };
        React.useEffect(() => {
            if (!sessionId || !mountAuthor || !readerDocumentContainerRef.current) return;
            const container = readerDocumentContainerRef.current;
            let active = true, surface: AuthorReaderSurface | undefined;
            let releaseAuthorControls: (() => void) | undefined;
            const acquire = () => {
                if (surface) return surface;
                const outer = container.ownerDocument.createElement('iframe');
                outer.className = 'rp-author-guard-frame';outer.title = '作者交互阅读内容';container.append(outer);
                const created = createAuthorReaderSurface(outer,{
                    sessionId:sessionId??undefined,reportExtensionFailure,
                    nativeDocuments:true,offerDraft,
                    sceneChanged:(value,scene)=>{
                        releaseAuthorControls?.();releaseAuthorControls=undefined;
                        if(!active)return;
                        setSceneSessionId(value?sessionId:null);
                        if(scene)releaseAuthorControls=frontendSettings.bindAuthorControls(sessionId,{
                            getSnapshot:scene.getControls,subscribe:scene.subscribeControls,activate:scene.activateControl,
                        });
                    },
                    suspendStory: () => {
                        const scroller=scrollRef.current!;
                        const offset=requestedOffset.current??scroller.scrollTop,wasFollowing=followingTail.current;
                        // A page may appear before React has mounted the story toolbars.
                        // Keep them measurable but out of the author's pointer targets.
                        scroller.setAttribute('data-author-page','');
                        followingTail.current=false;
                        requestedOffset.current=null;
                        scroller.scrollTop=0;
                        return () => {
                            scroller.removeAttribute('data-author-page');
                            if(!active)return;
                            followingTail.current=wasFollowing;
                            scroller.scrollTop=wasFollowing?scroller.scrollHeight:offset;
                            requestedOffset.current=wasFollowing?scroller.scrollTop:offset;
                            if(wasFollowing)setAwayFromTail(false);
                        };
                    },
                    current: () => active && readerSessionRef.current === sessionId && readerSurfaceRef.current === created,
                    layout: value => setReaderSurfaceLayout({surface:created,page:readerSurfacePageRef.current,value}),
                    mountStaticDocument: (node,html,layout) => mountStaticAuthorDocument(node,html,{
                        current: () => active && readerSurfaceRef.current === created,
                        fill: text => fillComposer(text, false),layout}),
                });
                surface = created;readerSurfaceRef.current = created;readerSurfaceRevisionRef.current = 0;
                setReaderSurfaceEpoch(value => value + 1);
                return created;
            };
            readerSurfaceFactoryRef.current = acquire;
            return () => {
                active = false;
                releaseAuthorControls?.();releaseAuthorControls=undefined;
                setSceneSessionId(current=>current===sessionId?null:current);
                readerDocumentControllerRef.current?.dispose();browserControllerRef.current?.dispose();
                surface?.dispose();surface?.outer.remove();
                if (readerSurfaceRef.current === surface) readerSurfaceRef.current = null;
                if (readerSurfaceFactoryRef.current === acquire) readerSurfaceFactoryRef.current = null;
            };
        }, [sessionId,mountAuthor]);
        React.useLayoutEffect(() => {
            const surface = readerSurfaceRef.current;
            if (!surface) return;
            surface.documentLayout.set({mode:readerDocumentMode,viewportHeight:readerViewportHeight??600});
        }, [readerSurfaceEpoch, readerViewportHeight, readerDocumentMode]);
        // Position receipts arrive on each streamed chunk. ResizeObserver
        // already covers width, font and content changes on mounted controls.
        const actionSlots=actualSharedFramed&&activeReaderLayout
            ?JSON.stringify(renderedParts.filter(({frame})=>activeReaderLayout.rows[frame.key]).map(({frame})=>frame.key)):null;
        const measureActions=(surface:AuthorReaderSurface,layer:HTMLElement)=>
            surface.setActionHeights(Object.fromEntries(Array.from(layer.children,row=>
                [row.getAttribute('data-reader-key')!,row.getBoundingClientRect().height])));
        React.useLayoutEffect(() => {
            const surface=readerSurfaceRef.current,layer=readerActionLayerRef.current;
            if(!surface||!layer||actionSlots===null)return;
            const observer=new layer.ownerDocument.defaultView!.ResizeObserver(()=>{measureActions(surface,layer);});
            for(const row of Array.from(layer.children))observer.observe(row);
            return ()=>observer.disconnect();
        }, [readerSurfaceEpoch,actionSlots]);
        React.useLayoutEffect(() => {
            const surface=readerSurfaceRef.current,layer=readerActionLayerRef.current;
            if(!historyAnchorRef.current||!actualSharedFramed||!surface||!layer||readerSurfaceLayout?.surface!==surface
                ||readerSurfaceLayout.value.renderRevision!==readerSurfaceRevisionRef.current
                ||readerSurfaceLayout.page!==readerSurfacePayload)return;
            // Restore only when the visible document has acknowledged the
            // measured controls for the newly committed page.
            if(!measureActions(surface,layer))restoreHistoryAnchor();
        }, [actualSharedFramed,activeReaderLayout,readerSurfacePayload]);
        React.useEffect(() => {
            const route=createAuthorNativeSessionEventRouter();nativeEventRouteRef.current=route;
            const target=sessionId&&resolveActiveSessionId()===sessionId?navigationOwner.select(sessionId,route,
                ()=>readerSessionRef.current===sessionId&&resolveActiveSessionId()===sessionId):null;
            navigationTargetRef.current=target;
            const unsubscribe=route.subscribeGenerations(()=>setAuxiliaryGenerations(route.generationStatus()));
            setAuxiliaryGenerations([]);
            return ()=>{target?.dispose();unsubscribe();route.dispose();
                if(nativeEventRouteRef.current===route)nativeEventRouteRef.current=null;};
        },[sessionId]);
        React.useEffect(() => {
            if (!sessionId || state?.sessionId !== sessionId || state?.preset !== 'roleplay'
                || !readerDocumentContainerRef.current) return;
            const controller = createReaderRegexDocumentSession({sessionId,container: readerDocumentContainerRef.current,nativeLibraries,
                reportExtensionFailure,startPendingOpeningSource,
                commandUi:{input:(text,defaultValue)=>window.prompt(text,defaultValue)??'',echo:text=>toast(text)},
                eventRouter:nativeEventRouteRef.current??undefined,
                fill: text => fillComposer(text, false),
                navigate:(target,intent)=>navigationOwner.navigate(sessionId,target,intent,()=>navigate?.(target)),
                adopted:snapshot=>{
                    if(readerSessionRef.current===sessionId&&resolveActiveSessionId()===sessionId)
                        navigationTargetRef.current?.adopt(snapshot);
                },
                requestRecapture:()=>{beautyCache.retryCompilation();reloadReaderCompilation(value=>value+1);},
                requestVariableDisplay:()=>{
                    // Unlike a Helper write, only the Reader has adopted this receipt.
                    void browserControllerRef.current?.refresh();
                    invalidateState?.(sessionId,'display');
                },
                surface: () => readerSurfaceFactoryRef.current!(),
                current: () => readerSessionRef.current === sessionId && readerDocumentControllerRef.current === controller,
                status: setReaderDocumentStatus,
                images: (owner,pageId,values) => images?.acceptBrowserImages(sessionId,owner,pageId,values),
                releaseImages: owner => images?.releaseBrowserImages(owner)});
            readerDocumentControllerRef.current = controller;
            setReaderDocumentStatus({kind: 'inactive'});
            return () => {controller.dispose();if (readerDocumentControllerRef.current === controller) readerDocumentControllerRef.current = null;};
        }, [sessionId,state?.sessionId,state?.preset]);
        const scopedReaderCss=React.useMemo(()=>scopeReaderCss(sharedReaderCss),[sharedReaderCss]);
        React.useEffect(() => {
            const surface=readerSurfaceRef.current??(nativeBeauty?readerSurfaceFactoryRef.current?.():undefined);
            // A stream or address-only update must not restart a failed script.
            surface?.setNativeBeauty(nativeBeauty,beautyRunKey,text=>fillComposer(text,false));
        },[readerSurfaceEpoch,beautyRunKey,nativeBeauty?.parentOrigin]);
        React.useEffect(() => {
            readerSurfacePageRef.current=readerSurfacePayload;
            readerSurfaceRef.current?.render({renderRevision: ++readerSurfaceRevisionRef.current,addresses,
                css:scopedReaderCss,parts:frameParts});
        },[readerSurfaceEpoch,readerSurfacePayload,scopedReaderCss,nativeBeauty?.parentOrigin]);
        React.useEffect(() => {
            const controller = readerDocumentControllerRef.current;
            if (!controller) return;
            if (!readerExecution) {controller.invalidate();return;}
            controller.update(readerExecution,{css: sharedReaderCss,parts: page.documents});
        }, [readerExecution,readerDocumentPayload,sharedReaderCss]);
        React.useEffect(() => {
            if (!sessionId || !mountAuthor || !browserContainerRef.current) return;
            const readerSubmission=readerSubmissionRef.current;
            const controller = createAuthorBrowserSession({
                sessionId, container: browserContainerRef.current,nativeLibraries,
                transport: authorTransport,
                requestVariableDisplay:()=>invalidateState?.(sessionId,'display'),
                reportExtensionFailure,startPendingOpeningSource,
                readerOpeningTransition:()=>readerDocumentControllerRef.current?.openingTransition()?.then(()=>
                    readerSessionRef.current===sessionId&&resolveActiveSessionId()===sessionId),
                navigate:(target,intent)=>navigationOwner.navigate(sessionId,target,intent,()=>navigate?.(target)),
                adopted:snapshot=>{
                    if(readerSessionRef.current===sessionId&&resolveActiveSessionId()===sessionId)
                        navigationTargetRef.current?.adopt(snapshot);
                },
                commandUi:{input:(text,defaultValue)=>window.prompt(text,defaultValue)??'',echo:text=>toast(text)},
                eventRouter:nativeEventRouteRef.current??undefined,
                documentLayout:readerSurfaceFactoryRef.current!().documentLayout,
                scene:source=>readerSurfaceFactoryRef.current!().authorScene(source),
                releaseScene:scene=>readerSurfaceFactoryRef.current?.().releaseAuthorScene(scene),
                composer,
                current: () => readerSessionRef.current === sessionId && browserControllerRef.current === controller,
                status: setBrowserStatus,
                preparation: value=>readerSubmission?.publish(value),
            });
            browserControllerRef.current = controller;
            browserObservedStateRef.current = state;
            void controller.start();
            return () => {
                controller.dispose();
                if (browserControllerRef.current === controller) browserControllerRef.current = null;
            };
        }, [sessionId, mountAuthor]);
        React.useEffect(() => {
            // Core decides whether a changed cut is merely a read revision or a
            // new author generation. React never derives that from body text.
            if (state?.sessionId === sessionId && browserObservedStateRef.current !== state) {
                const previous = browserObservedStateRef.current;
                browserObservedStateRef.current = state;
                // A deferred display projection arrives after an independently
                // admitted author attachment. Its first read is only for display.
                if (previous || !preparingAuthor) void browserControllerRef.current?.refresh();
            }
        }, [state, sessionId, preparingAuthor]);
        React.useEffect(()=>{
            readerDocumentControllerRef.current?.setSourceEventsEnabled(
                browserStatus.kind==='inactive'||browserStatus.kind==='failed');
        },[sessionId,browserStatus.kind,readerExecution]);
        // Native history prepends must not push the paragraph under the pointer
        // off-screen. Keep a DOM row anchor, not a scrollHeight approximation:
        // author HTML can change height after the response arrives.
        React.useLayoutEffect(
        () => {
            if(actualSharedFramed)return;
            restoreHistoryAnchor();
        },
            [readerDocumentPayload, renderedHeadKey, renderedParts.length, sessionId,actualSharedFramed,readerDocumentMode]
        );

        const holdHistoryAnchor = (resetIfMissing = false, layoutChanged = false) => {
            const scroller = scrollRef.current;
            followingTail.current = false;
            requestedOffset.current = null;
            const viewportTop = scroller?.getBoundingClientRect().top ?? 0;
            const anchor = scroller
                && Array.from(scroller.querySelectorAll('[data-reader-key]'))
                    .find((element) => element.getBoundingClientRect().bottom > viewportTop + 1);
            historyAnchorRef.current = anchor ? {
                sessionId,
                key: anchor.getAttribute('data-reader-key'),

                top: anchor.getBoundingClientRect().top - viewportTop,

                headKey: renderedHeadKey,
                count: renderedParts.length,
                resetIfMissing,
                layoutChanged,
            } : null;
        };
        holdDocumentLayoutAnchorRef.current = () => {
            holdHistoryAnchor(false,true);
            readerSurfaceRef.current?.documentLayout.set({mode:frontendSettings.getMode(),viewportHeight:readerViewportHeight??600},true);
        };
        const requestOlder = async () => {
            if (!canLoadOlder || historyBusy || historyRequestRef.current) return;
            const requestedSessionId = sessionId;
            const request = {};
            historyRequestRef.current = request;
            setHistoryError(null);
            holdHistoryAnchor(authorWindow);
            setLoadingOlder(true);
            try {
                if (windowStart > 0) {
                    setReaderStart(Math.max(0, windowStart - nativePageRows));
                } else {
                    // A zero local slice offset is not the server's end-of-history.
                    // Once paging starts keep the loaded branch window visible.
                    setReaderStart(0);
                    await loadOlder?.();
                }
            } catch (error) {
                if (readerSessionRef.current !== requestedSessionId) return;
                historyAnchorRef.current = null;
                setHistoryError(String(error && typeof error === 'object' && 'message' in error ? error.message : error));
            } finally {
                if (historyRequestRef.current === request) {
                    historyRequestRef.current = null;
                    setLoadingOlder(false);
                }
            }
        };
        const requestNewer = () => {
            if (!canLoadNewer || historyBusy || historyRequestRef.current) return;
            // Overlap the pages so an on-screen original-seq row can stay put.
            const next = visibleParts[Math.max(0, visibleParts.length - (displayEnabled ? 1 : 100))];
            const nextStart = selectedNodes.findIndex(node => readerNodeSeq(node) === next?.seq);
            if (nextStart <= windowStart) return;
            holdHistoryAnchor(true);
            setHistoryError(null);
            setReaderStart(nextStart);
        };
        // The existing page control keeps a long opening readable from its
        // start. Only an explicit jump or a new submission should follow the tail.
        const requestLatest = (position: 'start' | 'tail') => {
            if (historyBusy || historyRequestRef.current) return;
            setHistoryError(null);
            setReaderStart(null);
            if (position === 'tail') return followTail();
            historyAnchorRef.current = null;
            followingTail.current = false;
            requestedOffset.current = null;
            if (scrollRef.current) scrollRef.current.scrollTop = 0;
        };
        // Scope the two sheets independently, then append author CSS last so the
        // card can reliably override defaults even when its own CSS is malformed.
        // Cascade layer makes the built-in paper theme a true fallback: even a
        // low-specificity author selector such as `h2 { ... }` wins merely by
        // appearing as unlayered author CSS. Inline styles from the card remain
        // authoritative as usual.
        const scopedSheets=React.useMemo(()=>scopeReaderCss(readerDefaultCss)+'\n'+scopeReaderCss(readerAuthorCss),
            [readerDefaultCss,readerAuthorCss]);
        const scopedCss = scopedSheets + `
/* Like DSH's full-width overlay views, Reader owns the column. Chat's
   resize strips would otherwise intercept author and reply controls. */
[data-conversation-content]:has(.rp-reader-view) [data-width-handle] { display: none; }
.rp-reader-view { overflow-anchor: none; }
.rp-reader-tail-slot { position: sticky; bottom: 0; z-index: 3; flex: 0 0 0; width: 0; }
.rp-reader-tail-slot > button {
    position: absolute; bottom: 8px; left: -17px; width: 34px; height: 34px;
    display: grid; place-items: center; padding: 0; cursor: pointer;
    border: 1px solid var(--dsw-alias-border-default, rgba(128,128,128,.3)); border-radius: 50%;
    background: var(--dsw-alias-bg-layer-1, Canvas); color: var(--dsw-alias-label-primary, CanvasText);
    box-shadow: 0 2px 8px rgba(0,0,0,.12);
}
.rp-reader-tail-slot > button:hover { color: var(--dsw-alias-brand-primary, #4c7dff); }
.rp-reader-tail-slot svg { transform: rotate(90deg); width: 18px; height: 18px; }
.rp-author-frame-host { position: relative; width: min(1500px, 100%); align-self: center; overflow: hidden; }
.rp-reader-content { display: flex; flex-direction: column; align-items: center; flex-shrink: 0; }
.rp-reader-feedback { width: min(1500px, 100%); flex-shrink: 0; }
.rp-reader-content > .rp-author-frame-host, .rp-reader-content > .rp-reader { width: 100%; flex-shrink: 0; }

.rp-author-guard-frame { display: block; width: 100%; height: 150px; border: 0; }
.rp-author-action-layer { position: absolute; inset: 0; pointer-events: none; }
.rp-author-shared-action-row { position: absolute; display: flow-root; box-sizing: border-box;
  color: var(--rp-reader-ink); }
.rp-author-shared-action-row :is(button, a[href], .rp-reader-meta) { pointer-events: auto; }
.rp-author-shared-action-layer { z-index: 1; }
.rp-reader-view[data-author-page] :is(.rp-author-shared-action-layer, .rp-reader-tail-slot) { visibility: hidden; }
`;

        // Keep every hook above all exits; otherwise switching between loading,
        // non-roleplay and roleplay states changes the hook count and crashes React.
        if (!sessionId) return null;
        if (state === null && !preparingAuthor) {
            return React.createElement(
            'div',
                { className: 'rp-reader-view' },

                React.createElement('div', { className: 'rp-reader-empty' }, '正在加载阅读视图…')
            );
        }
        if (state && !hasReaderState && !preparingAuthor) {
            return React.createElement(
            'div',
                { className: 'rp-reader-view' },

                React.createElement('div', { className: 'rp-reader-empty' }, '「阅读」视图仅在角色扮演会话中可用')
            );
        }

        const renderFramedPart = (part:typeof renderedParts[number],index:number) => {
            const key=readerPartKey(part),slot=activeReaderLayout?.rows[key];
            if(actualSharedFramed&&!slot)return null;
            return React.createElement('section', {
                className:'rp-reader-message'+(actualSharedFramed?' rp-author-shared-action-row':''),
                'data-kind':actualSharedFramed?(part.kind==='user'?'user':'assistant'):undefined,'data-reader-key':key,
                key:`${part.kind}:${part.seq??index}:${part.messageId??''}`,
                style:actualSharedFramed?{top:slot!.top,left:slot!.left,width:slot!.width}:undefined,
            }, part.transient&&!actualSharedFramed||part.nativeUserProjection?React.createElement('div',{
                className:part.kind==='user'?'rp-user-line':'rp-reader-narrative',
                dangerouslySetInnerHTML:{__html:part.kind==='user'?'◈ 你：'+part.frameHtml:part.html}}):null,
            !part.transient&&part.communityOptions.length?React.createElement('div',{className:'community-options'},
                React.createElement('p',null,'选择内容会追加到输入草稿'),
                part.communityOptions.map(option=>React.createElement('button',{type:'button',className:'community-option',
                    key:option.id,onClick:()=>fillComposer(option.text,false)},option.label))):null,
            renderReaderActions(actionProps(part, sessionId)));
        };

        const renderWorldbookOperation = (operation: AuthorBrowserWorldbookStatus) => {
            let outcome: string;
            if (operation.inFlight) {
                outcome = operation.inFlight === 'saving' ? '正在保存…' : '正在恢复同一次修改…';
            } else if (operation.result?.kind === 'committed') {
                outcome = `已保存，修订 ${operation.result.receipt.revision}。`;
            } else if (operation.state === 'terminal' && operation.code === 'AUTHOR_WORLDBOOK_OPERATION_NOT_RECORDED') {
                outcome = '这次修改尚未提交，无法恢复；请重新打开交互视图后再修改。';
            } else if (operation.state === 'terminal') {
                outcome = '修改已拒绝：';
                if (operation.result?.kind === 'refused') {
                    outcome += operation.result.diagnostics.map(value => value.code).join('、');
                }
            } else {
                outcome = '保存结果尚未确认，已保留操作记录。';
                if (operation.result?.kind === 'refused') {
                    outcome += ' ' + operation.result.diagnostics.map(value => value.code).join('、');
                } else if (operation.code) outcome += ' ' + operation.code;
            }
            return React.createElement('div', {
                className: 'rp-reader-empty', role: 'status', key: operation.operationId,
            }, `世界书「${operation.name}」 · ${operation.operationId}：${outcome}`,
            operation.state !== 'terminal' && !operation.inFlight ? React.createElement('button', {
                type: 'button', onClick: () => void browserControllerRef.current?.retryWorldbook(operation.operationId),
            }, '恢复同一次世界书修改') : null);
        };

        const renderOrdinaryOperation=(envelope:AuthorBrowserOrdinaryPending)=>{
            const operation=envelope.operation;
            const controller=()=>envelope.principal==='reader-regex-document'
                ?readerDocumentControllerRef.current:browserControllerRef.current;
            const outcome=envelope.code==='AUTHOR_CHAT_RECEIPT_PENDING'
                ?'保存记录已写入，当前状态尚未接续。'
                :envelope.code==='READER_NAMESPACE_DOCUMENT_UNAVAILABLE'
                    ?'原交互页面已不可用，当前页面不能重试；原请求仍已保留。'
                :envelope.code==='AUTHOR_CHAT_RECOVERY_SOURCE_CHANGED'
                    ?'原来源已变化，当前页面不能重试；原请求仍已保留。'
                    :envelope.code==='AUTHOR_CHAT_READ_BASIS_UNAVAILABLE'
                        ?'原读取基础已不可用，也没有可接续的保存记录。请保留记录并显示当前页面后重新操作。'
                    :'保存结果尚未确认，已保留原请求。';
            return React.createElement('div',{className:'rp-reader-empty',role:'status',key:operation.operationId},
                `作者变量保存。${outcome}`,
                React.createElement('button',{type:'button',onClick:()=>void controller()
                    ?.confirmOrdinary(operation.operationId)},'确认这次保存'),
                React.createElement('button',{type:'button',onClick:()=>void controller()
                    ?.retryOrdinary(operation.operationId)},'重试同一次保存'),
                !envelope.manualReleased?React.createElement('button',{type:'button',onClick:()=>void controller()
                    ?.showCurrentPageWithOrdinaryUnknown(operation.operationId)},'保留记录，显示当前页面'):null);
        };

        const renderCharacterLibraryOperation=(envelope:AuthorBrowserCharacterLibraryPendingV1)=>{
            const {operation,result}=envelope,request=operation.request,
                domain=operation.kind==='character-regex-replace'?'角色正则':'角色世界书绑定',
                outcome=result?.kind==='committed'||result?.kind==='edited-data'
                    ?`已保存，修订 ${result.receipt.revision}。`
                    :envelope.state==='terminal'?'原操作未提交，请重新打开交互视图后修改。'
                        :'保存结果尚未确认，已保留原请求。',
                detail=result?.kind==='refused'?result.diagnostics.map(row=>row.code).join('、'):envelope.code;
            return React.createElement('div',{className:'rp-reader-empty',role:'status',key:request.operationId},
                `${domain} · ${request.target.characterId} · ${request.target.locator.ownerSessionId} · ${request.operationId}。${outcome}`,
                detail?' '+detail:null,
                envelope.state!=='terminal'?React.createElement('button',{type:'button',onClick:()=>void browserControllerRef.current
                    ?.retryCharacterLibrary(request.operationId)},'恢复同一次角色修改'):null);
        };

        const renderPersonaOperation = (operation: AuthorBrowserPersonaPendingV1) => {
            const outcome=operation.result?.kind==='committed'
                ? operation.result.receipt.result===false
                    ? '创建未完成：角色名称或标识不可用。'
                    : operation.result.receipt.changed
                    ? `已保存，修订 ${operation.result.receipt.revision}。`
                    : `已确认，无需更改，修订 ${operation.result.receipt.revision}。`
                : operation.code==='NATIVE_PERSONA_OPERATION_NOT_RECORDED'
                    ? '没有找到已提交的操作记录；请重新连接后再修改。'
                    : operation.state==='terminal'
                        ? '修改已拒绝：'+operation.code
                        : '保存结果尚未确认，已保留操作身份。';
            return React.createElement('div',{className:'rp-reader-empty',role:'status',key:operation.operationId},
                `用户设定 · ${operation.operationId}：${outcome}`,
                operation.state!=='terminal'?React.createElement('button',{
                    type:'button',onClick:()=>void browserControllerRef.current?.retryPersona(operation.operationId),
                },'确认同一次用户设定修改'):null);
        };

        const renderMessageBodyOperation=(operation:MessageBodyPendingV1)=>{
            const result=operation.result,pending=operation.state!=='terminal',outcome=pending
                ?'正文保存结果尚未确认，已保留原操作。'
                :result?.kind==='committed'?result.superseded?'这次正文修改已保存，当前消息已有后续修改。':'正文已保存。'
                    :result?.kind==='unchanged'?'正文没有变化。'
                    :'正文修改已拒绝：'+(result&&'code' in result?result.code:operation.code??'');
            const controller=()=>operation.encoding==='reader-message-body-pending-v1'
                ?readerDocumentControllerRef.current:browserControllerRef.current;
            return React.createElement('div',{className:'rp-reader-empty',role:'status',key:operation.request.operationId},
                outcome,pending?React.createElement('button',{type:'button',onClick:()=>void controller()
                    ?.confirmMessageBody(operation.request.operationId)},'确认正文保存结果'):null,
                pending?React.createElement('button',{type:'button',onClick:()=>void controller()
                    ?.retryMessageBody(operation.request.operationId)},'重试同一次正文修改'):null);
        };

        return React.createElement(
        'div',
            {
                className: 'rp-reader-view',

                ref: scrollRef,

                onScroll: (event) => {
                    const viewport = event.currentTarget;
                    if (viewport.hasAttribute('data-author-page')) return;
                    const bottom = viewport.scrollHeight - viewport.clientHeight;
                    // Our previous write can emit its event after the next
                    // chunk has changed the tail distance or clamped the offset.
                    if (requestedOffset.current !== null
                        && viewport.scrollTop === Math.min(requestedOffset.current, bottom)) return;
                    requestedOffset.current = null;
                    const away = bottom - viewport.scrollTop >= 32;
                    followingTail.current = readerStart === null && !historyAnchorRef.current && !away;
                    if (away !== awayFromTail) setAwayFromTail(away);
                },

                onWheel: (event) => {
                    if (event.currentTarget.hasAttribute('data-author-page')) return;
                    requestedOffset.current = null;
                    if (event.deltaY < 0) followingTail.current = false;
                    // Saves, layout and latest navigation also scroll this view.
                    // Only an explicit upward gesture requests an earlier page.
                    if (event.deltaY < 0 && event.currentTarget.scrollTop < 140 && !historyError) void requestOlder();
                },
            },

            React.createElement('style', null, scopedCss + ACTIVITY_CSS),
            showRecovery ? React.createElement('div', {className: 'rp-reader-history rp-protocol-failure-actions'},
                React.createElement('button', {
                    type: 'button', className: 'dsh-rp-btn', onClick: () => {
                        // Feedback belongs to every page. Keep the selected history window.
                        followTail();
                        feedbackRef.current?.focus({preventScroll: true});
                    },
                }, '前往恢复操作')) : null,
            !hasReaderState && !loadError ? React.createElement('div', {className:'rp-reader-empty'}, '正在加载阅读视图…') : null,
            browserStatus.kind === 'pending' && browserStatus.pending?.state === 'unknown' && !readerDocumentStatus.numerical
                ? React.createElement('div', {className: 'rp-reader-empty', role: 'status'},
                '作者数值保存尚未确认，已保留原请求。',
                React.createElement('button', {type: 'button', onClick: () => void browserControllerRef.current?.confirm()}, '确认保存结果'),
                React.createElement('button', {type: 'button', onClick: () => void browserControllerRef.current?.retry()}, '重试同一次保存')) : null,
            browserStatus.worldbooks?.map(renderWorldbookOperation),
            auxiliaryGenerations.filter(row=>!row.silence).map(row=>React.createElement('div',{
                key:row.generationId,className:'rp-reader-operation',role:'status'},
                '辅助生成进行中 ',React.createElement('button',{type:'button',onClick:()=>
                    nativeEventRouteRef.current?.stopGeneration(row.generationId),'aria-label':'停止辅助生成'},'停止'))),
            browserStatus.characterLibraries?.map(renderCharacterLibraryOperation),
            browserStatus.personas?.map(renderPersonaOperation),
            browserStatus.ordinary?.map(renderOrdinaryOperation),
            readerDocumentStatus.ordinary?.map(renderOrdinaryOperation),
            browserStatus.messageBodies?.map(renderMessageBodyOperation),
            readerDocumentStatus.messageBodies?.map(renderMessageBodyOperation),
            browserStatus.opening&&browserStatus.opening.state!=='terminal'
                ?React.createElement('div',{className:'rp-reader-empty',role:'status'},
                    '作者开场候选修改尚未确认，已保留原操作。',
                    React.createElement('button',{type:'button',onClick:()=>void browserControllerRef.current?.confirmOpening()},
                        '确认修改结果'),
                    React.createElement('button',{type:'button',onClick:()=>void browserControllerRef.current?.retryOpening()},
                        '重试同一次修改'),
                    !browserStatus.opening.manualReleased?React.createElement('button',{type:'button',onClick:()=>
                        browserControllerRef.current?.showCurrentPageWithOpeningUnknown()},'保留记录，显示当前页面'):null):null,
            readerDocumentStatus.kind==='pending'&&readerDocumentStatus.pending
                ?React.createElement('div',{className:'rp-reader-empty',role:'status'},
                    '开场候选修改尚未确认，已保留原操作。'+(readerDocumentStatus.code??''),
                    React.createElement('button',{type:'button',disabled:readerDocumentStatus.busy,onClick:()=>{
                        void readerDocumentControllerRef.current?.confirm().then(confirmed=>{
                            if(confirmed){beautyCache.retryCompilation();reloadReaderCompilation(value=>value+1);}
                        });
                    }},'确认修改结果'),
                    React.createElement('button',{type:'button',disabled:readerDocumentStatus.busy,onClick:()=>{
                        void readerDocumentControllerRef.current?.retry().then(confirmed=>{
                            if(confirmed){beautyCache.retryCompilation();reloadReaderCompilation(value=>value+1);}
                        });
                    }},'重试已保存操作'),
                    React.createElement('button',{type:'button',disabled:readerDocumentStatus.busy,onClick:()=>{
                        try {
                            readerDocumentControllerRef.current?.releasePending();
                            beautyCache.retryCompilation();reloadReaderCompilation(value=>value+1);
                        }catch(error){toast(error instanceof Error?error.message:'操作记录暂时无法释放');}
                    }},'查看当前状态并重新打开')):null,
            readerDocumentStatus.kind==='pending'&&readerDocumentStatus.numerical
                ?React.createElement('div',{className:'rp-reader-empty',role:'status'},
                    '数值保存尚未确认，已保留原操作。'+(readerDocumentStatus.code??''),
                    React.createElement('button',{type:'button',disabled:readerDocumentStatus.busy,onClick:()=>{
                        void readerDocumentControllerRef.current?.confirm().then(confirmed=>{
                            if(confirmed){beautyCache.retryCompilation();reloadReaderCompilation(value=>value+1);}
                        });
                    }},'确认保存结果'),
                    React.createElement('button',{type:'button',disabled:readerDocumentStatus.busy,onClick:()=>{
                        void readerDocumentControllerRef.current?.retry().then(confirmed=>{
                            if(confirmed){beautyCache.retryCompilation();reloadReaderCompilation(value=>value+1);}
                        });
                    }},'重试同一次保存')):null,
            browserStatus.kind === 'failed' ? React.createElement('div', {className: 'rp-reader-empty', role: 'status'},
                '作者交互视图不可用：' + browserStatus.code,
                React.createElement('button', {type: 'button', onClick: () => void browserControllerRef.current?.confirm()}, '重新连接')) : null,


            beautyFailed ? React.createElement('div', { className: 'rp-reader-empty', role: 'status' },
                '部分美化规则未能安全完成，已保留可读正文和原生操作。'+beautyError,
                React.createElement('button',{type:'button',onClick:()=>{
                    beautyCache.retryCompilation();reloadReaderCompilation(value=>value+1);
                }},'重试显示')) : null,
            readerCompilerError?React.createElement('div',{className:'rp-reader-empty',role:'status'},
                '作者文档编译服务暂不可用：'+readerCompilerError,
                React.createElement('button',{type:'button',onClick:()=>{
                    beautyCache.retryCompilation();reloadReaderCompilation(n=>n+1);
                }},'重试显示编译')):null,
            readerDocumentStatus.kind === 'failed'
                ? React.createElement('div', {className: 'rp-reader-empty',role: 'status'},
                    '作者正则文档未执行：' + readerDocumentStatus.code) : null,
            communityCache?.failed()?React.createElement('div',{className:'rp-reader-empty',role:'status'},'社区显示规则未能完成，已保留原文。',
                React.createElement('button',{type:'button',onClick:()=>reloadCommunity(n=>n+1)},'重试显示规则')):null,

            hasReaderState && (canLoadOlder || historyBusy || historyError || canLoadNewer || canLoadLatest)
                ? React.createElement(
                'div',
                    { className: 'rp-reader-history', role: 'status', 'aria-live': 'polite' },

                    canLoadOlder || historyBusy || historyError ? React.createElement(
                    'button',
                        { type: 'button', className: 'rp-reader-load-older', onClick: requestOlder, disabled: historyBusy },

                        historyBusy ? React.createElement('span', { className: 'rp-reader-spinner', 'aria-hidden': 'true' }) : null,

                        historyBusy ? '正在加载更早剧情…' : historyError ? '加载失败，点击重试' : '加载更早剧情'
                    ) : null,
                    canLoadNewer ? React.createElement('button', {
                        type: 'button', className: 'rp-reader-load-newer', onClick: requestNewer, disabled: historyBusy,
                    }, '查看较新剧情') : null,
                    canLoadLatest ? React.createElement('button', {
                        type: 'button', className: 'rp-reader-load-latest', onClick: () => requestLatest('start'), disabled: historyBusy,
                    }, '回到最新剧情') : null,
                    authorWindow ? React.createElement('span', {className: 'rp-reader-page-info'},
                        `${authorHistoryPage ? '较早剧情' : '最新剧情'} · 本页 ${visibleParts.length} 段`) : null
                )
                : null,

            loadError ? React.createElement('div', { className: 'rp-reader-empty' }, '阅读器加载失败：' + loadError) : null,

            !loadError && hasReaderState && selectedNodes.length === 0
                ? React.createElement('div', { className: 'rp-reader-empty' }, '暂无可阅读的正文')
                : null,

            React.createElement('div', {className: 'rp-reader-content', ref:contentRef,
                style: {width: '100%', maxWidth: '1500px'}},
            React.createElement('div', {className: 'rp-author-frame-host',
                style: {display: actualSharedFramed ? undefined : 'none'}},
                React.createElement('div',{ref:readerDocumentContainerRef}),
                actualSharedFramed?React.createElement('div',{
                    className:'rp-author-action-layer rp-author-shared-action-layer',ref:readerActionLayerRef,
                },renderedParts.map(renderFramedPart)):null),
            actualSharedFramed ? null
                : React.createElement('div', {
                    className: 'rp-reader', ref: readerRef,
                    onClick: (event: ReactAPI.MouseEvent<HTMLDivElement>) => {
                        const f = event.target
                            && typeof (event.target as Element).closest === 'function' ? (event.target as Element).closest<HTMLElement>('[data-community-option],.f') : null;
                        if (f) {
                            event.preventDefault();
                            event.stopPropagation();
                            fillComposer(f.dataset.communityOption??f.innerText??f.textContent??'');
                        }
                    },
                }, renderedParts.map((part, index) => React.createElement(ReaderMessage, {
                    ...actionProps(part, sessionId),
                    html: part.html, readerKey: readerPartKey(part), fragments:part.fragments,
                    fill:part.fragments?text=>fillComposer(text,false):undefined,
                    key: `${part.kind}:${part.seq ?? index}:${part.messageId ?? ''}`,
                }))),
            React.createElement('div', {className: 'rp-author-frame-host', ref: browserContainerRef,
                style: {display: actualBrowserFramed ? undefined : 'none'}})),

            React.createElement('div', {className:'rp-reader-feedback',ref:feedbackRef,tabIndex:showRecovery?-1:undefined},
                pendingPlayerBubble(activity, nodes),
                React.createElement(ActivityBanner, {activity, awaitingActivity:nativeBusy, recoveryState})),

            hasReaderState && !showRecovery && (awayFromTail || canLoadLatest)
                ? React.createElement('div', {className: 'rp-reader-tail-slot'},
                    React.createElement('button', {
                        type: 'button', title: '跳到最新正文', 'aria-label': '跳到最新正文', disabled: historyBusy,
                        onClick: () => requestLatest('tail'),
                    }, ICONS.chevronRight))
                : null

        );
    }


    return ReaderView;
}
