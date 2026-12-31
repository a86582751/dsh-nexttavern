import { createDecisionSeat, type SurfaceRoot } from './decision-seat.js';
import {createChatOpeningCard} from './chat-opening-card.js'
import type * as ReactAPI from 'react';
import type { StateChangeListener, StateInvalidationScope, StatePollRead, StateReply } from './state-store.js';
import type { ActivityComponents } from './activity-view.js';
import { createRefreshScheduler } from './panel-state.js';
import { normalizeDecision, normalizePanel, normalizeOption, normalizeField, renderUserVars, userValuesFromState } from './reader-model.js';
import {runReaderRegex} from './reader-regex.js';

import { sanitizeStatusHtml, scopeHtmlStyles } from './reader-rendering.js';
import { statusFactsHtml, decodeStatusTemplate } from './status-rendering.js';
import {createMvuStatePanel} from './mvu-state-panel.js';
import {createToolWindow} from './tool-window.js';
import type {MvuStateObservation} from '../core/roleplay-mvu-player-types.js';
import type {PrepareOpeningSource} from './reader-submission-handoff.js';
interface Position {left: number;top: number;}
interface Size {w: number;h: number;}
interface WindowPrefs extends Record<string, unknown> {pos?: Position | null;badgePos?: Position | null;size?: Size;}
interface InterruptedBranchLink {sessionId:string;direction:'source'|'child';ordinal:number;pending?:boolean}
export interface StatusSurfaceState extends StateReply {
    interruptedBranchLinks?: readonly InterruptedBranchLink[];
    programmaticOpeningActionAnchor?: {seq:number} | null;
    assistantActionAnchorsByTurn?: Record<string,{seq:number}>;
    numericalState?: MvuStateObservation;
    statusGeneration?: {kind?: string;state?: string;source?: {assistantSeq: number}};
    decision?: {seq?: unknown;};
    statusPanel?: {stale?: boolean;};
    statusSpec?: {regexRules?: {match: string;replace?: string;}[];};
}
interface SurfaceDependencies {
    prepareSource?:PrepareOpeningSource;
    React: typeof ReactAPI;
    createRoot(element: HTMLElement): SurfaceRoot;
    resolveActiveSessionId(): string | null;
    openNativeBranch(target:{sessionId:string},assertCurrent:()=>void):Promise<void>;
    useTavernActivity: ActivityComponents['useTavernActivity'];
    BackgroundNotesBanner: ActivityComponents['BackgroundNotesBanner'];
    fetchState(id: string, force?: boolean): Promise<StatusSurfaceState>;
    stateVersion(id: string): number;
    subscribeState(id: string, listener: StateChangeListener, poll?: (read?: StatePollRead) => void): () => void;
    invalidateState(id: string, scope?: StateInvalidationScope): void;
    applyImmersive(on: boolean): void;
    readImmersive(): boolean;
    runMaintenance(id: string, action: string): Promise<unknown>;
    toast(text: string): void;
    jsonFetch?<T>(url:string,init?:RequestInit):Promise<T>
    onSourceAccepted?(state: StatusSurfaceState): void;
}

export function createStatusSurface({
React,
     createRoot,
     resolveActiveSessionId,
     openNativeBranch,
     useTavernActivity,
     BackgroundNotesBanner,
     fetchState,
     stateVersion,
     subscribeState,
     invalidateState,
     applyImmersive,
     readImmersive,
     runMaintenance,
     toast,
     jsonFetch,
     prepareSource,
     onSourceAccepted
}: SurfaceDependencies) {
    const { DecisionCard, decisionSeat } = createDecisionSeat({ React, createRoot, resolveActiveSessionId, toast });
    const ChatOpeningCard = createChatOpeningCard({React,toast,invalidateState,prepareSource,
      jsonFetch:jsonFetch ?? (async () => {throw new Error('开场选择服务暂不可用')})})
    const {MvuStatePanel} = createMvuStatePanel({React,invalidateState})
    const ToolWindow = createToolWindow(React)
    let numericalOpened = false
    const numericalListeners = new Set<()=>void>()
    const numericalSeat = {
        open(value:boolean) {
            numericalOpened=value
            numericalListeners.forEach(listener=>listener())
        },
        toggle() { numericalSeat.open(!numericalOpened) },
        useOpen() {
            return React.useSyncExternalStore(listener=>{
                numericalListeners.add(listener)
                return ()=>{numericalListeners.delete(listener)}
            },()=>numericalOpened,()=>false)
        }
    }
    // Both conversation views share the native composer. Its dock consumes
    // the active overlay's accepted links without starting another state read.
    type DockOwner={sessionId:string}
    let branchDock:{owner:DockOwner;links:readonly InterruptedBranchLink[]}|null=null
    const listeners=new Set<()=>void>()
    const subscribeDock=(notify:()=>void)=>{listeners.add(notify);return ()=>{listeners.delete(notify)}}
    const publishDock=(next:typeof branchDock)=>{branchDock=next;listeners.forEach(notify=>notify())}
    const releaseDock=(owner:DockOwner)=>{if(branchDock?.owner===owner)publishDock(null)}
    function InterruptedBranchNavigation({sessionId}:{sessionId:string}) {
        const dock=React.useSyncExternalStore(subscribeDock,
            ()=>branchDock?.owner.sessionId===sessionId?branchDock:null,()=>null)
        const [switching,setSwitching]=React.useState<DockOwner|null>(null)
        if(!dock)return null
        const {owner,links}=dock
        let source:InterruptedBranchLink|undefined,pending=0
        const children:InterruptedBranchLink[]=[]
        for(const link of links){
            if(link.direction==='source')source=link
            else {
                children.push(link)
                if(link.pending)pending++
            }
        }
        const open=async(target:InterruptedBranchLink)=>{
            const current=()=>branchDock?.owner===owner&&resolveActiveSessionId()===sessionId
            if(!current())return
            setSwitching(owner)
            try {
                await openNativeBranch({sessionId:target.sessionId},()=>{
                    if(!current())throw Error('原世界线已切换')
                })
            }
            catch {if(current())toast('世界线切换失败，请重试。')}
            finally {setSwitching(current=>current===owner?null:current)}
        }
        const h=React.createElement
        const button=(link:InterruptedBranchLink,label:string)=>h('button',{key:link.sessionId,type:'button',
            className:'dsh-rp-btn',disabled:switching===owner,onClick:()=>void open(link)},label)
        const row:ReactAPI.CSSProperties={display:'flex',alignItems:'center',flexWrap:'wrap',gap:6}
        // Ordinals are local to a reply group. Two branches can both be version 2.
        const interrupted=children.length-pending
        const summary=pending&&interrupted?`待确认 ${pending} · 曾中断 ${interrupted}`
            :`${pending?'待确认':'曾中断'}的分支（${children.length}）`
        const buttons=children.map((link,i)=>{
            const status=link.pending?'待确认':'曾中断'
            if(children.length===1)return button(link,`查看${status}的第 ${link.ordinal} 版`)
            return button(link,`查看分支 ${i+1}（第 ${link.ordinal} 版${pending?'，'+status:''}）`)
        })
        const branches=children.length>1?h('details',null,
            h('summary',{className:'dsh-rp-btn'},summary),h('div',{style:row},buttons)):buttons
        return h('nav',{key:sessionId,'aria-label':pending||source?.pending?'世界线分支':'中断请求的世界线',style:{...row,
            alignSelf:'center',maxWidth:'var(--dsh-composer-card-max-width, 100%)',boxSizing:'border-box',
            paddingInline:'var(--dsh-composer-side-clearance, 8px)',maxHeight:'22vh',overflowY:'auto'}},
            source&&button(source,'返回原世界线'),branches,
            h('span',{className:'dsh-rp-muted'},
                source?.pending?'本分支的原请求结果尚未确定。返回原世界线不会取消请求。':null,
                source&&!source.pending?'本分支的原请求未完整结束。可返回原世界线重新生成，手动续写会保留在本分支。':null,
                interrupted?'分支里的原请求未完整结束。可查看已保留的内容，或从原回复重新生成。':null,
                pending?'待确认分支的原请求结果尚未确定，请先打开查看。':null))
    }

    function StatusOverlay({ sessionId: activeSessionId }: {sessionId: string}) {
        const numericalOpen = numericalSeat.useOpen()
        const [state, setState] = React.useState<StatusSurfaceState | null>(null);
        const [refreshing, setRefreshing] = React.useState(false);
        const refreshPanelRef = React.useRef<((manual?: boolean) => Promise<void>) | null>(null);
        const [minimized, setMinimizedRaw] = React.useState(() => {
            try {
                const saved = localStorage.getItem('dsh-roleplay-ui.statusCollapsed');
                return saved === null ? true : saved === '1';
            } catch {return true;}
        });
        const setMinimized = (value: boolean) => {
            const next = Boolean(value);
            setMinimizedRaw(next);
            try {localStorage.setItem('dsh-roleplay-ui.statusCollapsed', next ? '1' : '0');} catch { }
        };
        const loadFailureRef = React.useRef({ at: 0, message: '' });
        const backgroundActivity = useTavernActivity(activeSessionId, state?.activity);
        // 状态栏显示模式：float（悬浮窗，默认）⇄ side（左侧停靠面板）；持久化
        const [statusMode, setStatusModeRaw] = React.useState(() => {
            try {return localStorage.getItem('dsh-roleplay-ui.statusMode') === 'side' ? 'side' : 'float';} catch {return 'float';}
        });
        const setStatusMode = (m: 'float' | 'side') => {
            setStatusModeRaw(m);
            try {localStorage.setItem('dsh-roleplay-ui.statusMode', m);} catch { }
        };
        React.useEffect(
        () => {
            const toggle = () => setStatusMode(statusMode === 'side' ? 'float' : 'side');
            window.addEventListener('dsh-roleplay-status-mode', toggle);
            return () => window.removeEventListener('dsh-roleplay-status-mode', toggle);
        },
            [statusMode]
        );

        // 拖动 + 缩放（与小鲸鱼同款交互；位置/尺寸持久化）
        const WINDOW_PREF_KEY = 'dsh-roleplay-ui.windowPrefs';
        const loadPrefs = (): WindowPrefs => {
            try {return JSON.parse(localStorage.getItem(WINDOW_PREF_KEY) ?? 'null') ?? {};} catch {return {};}
        };
        const prefsRef = React.useRef(loadPrefs());
        const visiblePoint = (point: Position | null | undefined,
             margin = 40) => point
            && Number.isFinite(Number(point.left))
            && Number.isFinite(Number(point.top))
            &&
                Number(point.left) >= 0
            && Number(point.top) >= 0
            && Number(point.left) <= Math.max(0, window.innerWidth - margin)
            && Number(point.top) <= Math.max(0, window.innerHeight - margin)
            ? { left: Number(point.left), top: Number(point.top) }
            : null;
        const storedSize = prefsRef.current.size;
        const initialSize = storedSize && Number.isFinite(Number(storedSize.w)) && Number.isFinite(Number(storedSize.h))
            ? {
                w: Math.min(Math.max(200, Number(storedSize.w)), Math.max(200, window.innerWidth - 20)),

                h: Math.min(Math.max(160, Number(storedSize.h)), Math.max(160, window.innerHeight - 20)),
            }
            : { w: 280, h: 360 };
        const [pos, setPosRaw] = React.useState(visiblePoint(prefsRef.current.pos, 60)); // {left,top} | null=默认右下
        const [size, setSizeRaw] = React.useState(initialSize);
        const badgeClampWidth = () => Math.min(260, Math.max(72, window.innerWidth - 16));
        const [badgePos, setBadgePosRaw] = React.useState(visiblePoint(prefsRef.current.badgePos, badgeClampWidth())); // {left,top} | null=右侧中下
        const posRef = React.useRef(pos);
        const sizeRef = React.useRef(size);
        const badgePosRef = React.useRef(badgePos);
        const badgeDraggedRef = React.useRef(false);
        const setPosBoth = (v: Position | null) => { posRef.current = v; setPosRaw(v); };
        const setSizeBoth = (v: Size) => { sizeRef.current = v; setSizeRaw(v); };
        const setBadgePosBoth = (v: Position | null) => { badgePosRef.current = v; setBadgePosRaw(v); };
        const persistPrefs = (patch: Partial<WindowPrefs>) => {
            prefsRef.current = { ...prefsRef.current, ...patch };
            try {localStorage.setItem(WINDOW_PREF_KEY, JSON.stringify(prefsRef.current));} catch { }
        };
        const clampGeometry = () => {
            const currentSize = sizeRef.current ?? { w: 280, h: 360 };
            const nextSize = {
                w: Math.min(Math.max(200, Number(currentSize.w) || 280), Math.max(200, window.innerWidth - 20)),

                h: Math.min(Math.max(160, Number(currentSize.h) || 360), Math.max(160, window.innerHeight - 20)),
            };
            if (nextSize.w !== currentSize.w || nextSize.h !== currentSize.h) setSizeBoth(nextSize);
            const currentPos = posRef.current;
            if (currentPos) {
                const nextPos = {
                    left: Math.min(Math.max(0, Number(currentPos.left) || 0), Math.max(0, window.innerWidth - Math.min(nextSize.w, 60))),

                    top: Math.min(Math.max(0, Number(currentPos.top) || 0), Math.max(0, window.innerHeight - 60)),
                };
                if (nextPos.left !== currentPos.left || nextPos.top !== currentPos.top) setPosBoth(nextPos);
            }
            const currentBadge = badgePosRef.current;
            if (currentBadge) {
                const nextBadge = {
                    left: Math.min(Math.max(0, Number(currentBadge.left) || 0), Math.max(0, window.innerWidth - badgeClampWidth())),

                    top: Math.min(Math.max(0, Number(currentBadge.top) || 0), Math.max(0, window.innerHeight - 36)),
                };
                if (nextBadge.left !== currentBadge.left || nextBadge.top !== currentBadge.top) setBadgePosBoth(nextBadge);
            }
            persistPrefs({ pos: posRef.current, size: sizeRef.current, badgePos: badgePosRef.current });
        };
        React.useEffect(
        () => {
            clampGeometry();
            const onViewportChange = () => clampGeometry();
            window.addEventListener('resize', onViewportChange);
            window.addEventListener('orientationchange', onViewportChange);
            return () => {
                window.removeEventListener('resize', onViewportChange);
                window.removeEventListener('orientationchange', onViewportChange);
            };
        },
            []
        );
        const onHeaderPointerDown = (e: ReactAPI.PointerEvent<HTMLDivElement>) => {
            if (e.target && typeof (e.target as Element).closest === 'function' && (e.target as Element).closest('button')) return;
            e.preventDefault();
            const el = e.currentTarget && e.currentTarget.parentElement;
            if (!el) return;
            const rect = el.getBoundingClientRect();
            const start = { x: e.clientX, y: e.clientY, left: rect.left, top: rect.top };
            const move = (ev: PointerEvent) => {
                setPosBoth({
                    left: Math.min(Math.max(0, start.left + ev.clientX - start.x), window.innerWidth - 60),

                    top: Math.min(Math.max(0, start.top + ev.clientY - start.y), window.innerHeight - 60),
                });
            };
            const up = () => {
                persistPrefs({ pos: posRef.current });
                window.removeEventListener('pointermove', move);
                window.removeEventListener('pointerup', up);
            };
            window.addEventListener('pointermove', move);
            window.addEventListener('pointerup', up);
        };
        const onResizePointerDown = (e: ReactAPI.PointerEvent<HTMLDivElement>) => {
            e.preventDefault();
            e.stopPropagation();
            const start = { x: e.clientX, y: e.clientY, w: sizeRef.current.w, h: sizeRef.current.h };
            const move = (ev: PointerEvent) => {
                setSizeBoth({
                    w: Math.min(Math.max(200, start.w + ev.clientX - start.x), window.innerWidth - 20),

                    h: Math.min(Math.max(160, start.h + ev.clientY - start.y), window.innerHeight - 20),
                });
            };
            const up = () => {
                persistPrefs({ size: sizeRef.current });
                window.removeEventListener('pointermove', move);
                window.removeEventListener('pointerup', up);
            };
            window.addEventListener('pointermove', move);
            window.addEventListener('pointerup', up);
        };
        // 最小化徽标的拖动：按住任意位置移动；位移 <4px 视为点击（恢复窗口）
        const onBadgePointerDown = (e: ReactAPI.PointerEvent<HTMLDivElement>) => {
            if (e.button !== 0) return;
            e.preventDefault();
            badgeDraggedRef.current = false;
            const el = e.currentTarget;
            const rect = el.getBoundingClientRect();
            const start = { x: e.clientX, y: e.clientY, left: rect.left, top: rect.top };
            const move = (ev: PointerEvent) => {
                const dx = ev.clientX - start.x;
                const dy = ev.clientY - start.y;
                if (!badgeDraggedRef.current && Math.hypot(dx, dy) < 4) return;
                badgeDraggedRef.current = true;
                setBadgePosBoth({
                    left: Math.min(Math.max(0, start.left + dx), Math.max(0, window.innerWidth - rect.width - 8)),

                    top: Math.min(Math.max(0, start.top + dy), Math.max(0, window.innerHeight - rect.height - 8)),
                });
            };
            const up = () => {
                if (badgeDraggedRef.current) persistPrefs({ badgePos: badgePosRef.current });
                window.removeEventListener('pointermove', move);
                window.removeEventListener('pointerup', up);
            };
            window.addEventListener('pointermove', move);
            window.addEventListener('pointerup', up);
        };

        // Dismiss only for this visit. Reload/session/view activation restores it.
        const decision = React.useMemo(() => {
            if (!activeSessionId || state?.sessionId !== activeSessionId || state.preset !== 'roleplay') return null;
            const current = normalizeDecision(state.decision);
            if (!current || current.answered || current.superseded) return null;
            // ask_user_decision_pr can end the turn with just a free-form question.
            const freeInput = current.source === 'tool' && String(current.question ?? '').trim();
            return current.options.length || freeInput ? current : null;
        }, [activeSessionId, state?.sessionId, state?.preset, state?.decision]);
        const minimizeKey = `${activeSessionId}:${decision?.seq ?? ''}`;
        const [dismissedSeq, setDismissedSeq] = React.useState(-1);
        const [decisionDisplay, setDecisionDisplay] = React.useState({ key: '', minimized: true });
        const decisionMinimized = decisionDisplay.key !== minimizeKey || decisionDisplay.minimized;
        React.useEffect(
        () => {
            document.body.classList.toggle(
            'rp-composer-compact',
                state?.sessionId === activeSessionId && state?.preset === 'roleplay'
            );
            return () => document.body.classList.remove('rp-composer-compact');
        },
            [activeSessionId, state?.sessionId, state?.preset]
        );
        React.useEffect(
        () => {
            setDismissedSeq(-1);
            // Changing views restores a dismissed card. Session changes already
            // refresh the panel through its own subscription.
            const restore = () => setDismissedSeq(-1);
            window.addEventListener('dsh-roleplay-view-activated', restore);
            return () => window.removeEventListener('dsh-roleplay-view-activated', restore);
        },
            [minimizeKey]
        );
        const hidden = !!decision && Number(decision.seq) <= dismissedSeq;
        React.useEffect(() => {
            const toggle = () => {
                if (!decision) return toast('当前没有可显示的决策选项');
                if (!hidden && !decisionMinimized) return setDismissedSeq(Number(decision.seq));
                setDismissedSeq(-1);
                setDecisionDisplay({ key: minimizeKey, minimized: false });
            };
            window.addEventListener('dsh-roleplay-decision-toggle', toggle);
            return () => window.removeEventListener('dsh-roleplay-decision-toggle', toggle);
        }, [decision, hidden, decisionMinimized, minimizeKey]);
        React.useEffect(
        () => {
            if (!decision || hidden) {
                decisionSeat.update(null);
                return;
            }
            decisionSeat.update({
                sessionId: activeSessionId,
                decision,
                decisionMinimized,

                renderText: text => renderUserVars(text, state),

                onMinimize: next => {
                    setDecisionDisplay({ key: minimizeKey, minimized: next });
                },

                onDismiss: () => {
                    setDismissedSeq(Number(decision.seq));
                },
            });
        },
            [activeSessionId, state, decision, hidden, decisionMinimized, minimizeKey]
        );
        React.useEffect(() => () => decisionSeat.update(null), [activeSessionId]);
        React.useEffect(
        () => {
            let alive = true;
            const requestedSessionId = activeSessionId;
            let sourcePending = true;
            const load = async (manual = false, read?: StatePollRead) => {
                if (!alive || (!manual && typeof document !== 'undefined' && document.hidden)) return;
                const requestEpoch = stateVersion(requestedSessionId);
                // Invalidation already schedules the successor. Discard the
                // previous version's failures as well as its obsolete data.
                const current = () => alive && stateVersion(requestedSessionId) === requestEpoch;
                if (manual) setRefreshing(true);
                try {
                    const d = await (read ? read() : fetchState(requestedSessionId, true));
                    if (!d || !current()) return;
                    if (d?.sessionId !== requestedSessionId) {
                        setState(null);
                        return;
                    }
                    if (d?.preset === 'roleplay') applyImmersive(readImmersive());
                    // A display change still updates numerical state. Only a
                    // source refresh needs the image catalog and BGM selection.
                    if (sourcePending || manual) {
                        sourcePending = false;
                        onSourceAccepted?.(d);
                    }
                    loadFailureRef.current = { at: 0, message: '' };
                    setState(d);
                } catch (error) {
                    if (!current()) return;
                    const message = String(error && typeof error === 'object' && 'message' in error ? error.message : error);
                    const now = Date.now();
                    const previous = loadFailureRef.current;
                    // Keep the last good panel during a transient reconnect and avoid a
                    // new toast every five seconds. A changed error, or 30 seconds of
                    // continued failure, is enough to surface one concise warning.
                    if (message !== previous.message || now - previous.at >= 30000) {
                        loadFailureRef.current = { at: now, message };
                        toast('状态栏暂时无法刷新：' + message);
                    }
                } finally {
                    if (alive && manual) setRefreshing(false);
                }
            };
            let queuedPoll: StatePollRead | undefined;
            const scheduler = createRefreshScheduler(() => {
                const read = queuedPoll;
                queuedPoll = undefined;
                return load(false, read);
            });
            const refresh = (scope?: StateInvalidationScope) => {
                if (scope !== 'display') sourcePending = true;
                queuedPoll = undefined;
                scheduler.request();
            };
            refreshPanelRef.current = async (manual = false) => { if (manual) await load(true); else refresh(); };
            refresh();
            const unsubscribe = subscribeState(requestedSessionId, refresh, read => {
                sourcePending = true;
                queuedPoll = read;
                scheduler.request();
            });
            return () => {
                alive = false;
                refreshPanelRef.current = null;
                unsubscribe();
                scheduler.close();
            };
        },
            [activeSessionId]
        );
        const currentState = state?.sessionId === activeSessionId && state?.preset === 'roleplay' ? state : null;
        const links=currentState?.interruptedBranchLinks
        // A refreshed array updates the existing menu in place. Only the
        // owning mount can withdraw it, including across an A → B → A switch.
        const dockOwner=React.useMemo(()=>({sessionId:activeSessionId}),[activeSessionId])
        React.useLayoutEffect(()=>()=>releaseDock(dockOwner),[dockOwner])
        React.useLayoutEffect(()=>{
            if(!links?.length)releaseDock(dockOwner)
            else if(resolveActiveSessionId()===dockOwner.sessionId)publishDock({owner:dockOwner,links})
        },[dockOwner,links])
        const userValues = userValuesFromState(currentState);
        const prepared = React.useMemo(() => {
            if (!currentState) return null;
            const panel = normalizePanel(currentState.statusPanel);
            const fields = panel?.fields.map(normalizeField) ?? [];
            const options = panel?.options.map(normalizeOption) ?? [];
            const renderVars = (text: unknown) => renderUserVars(text, currentState);
            const texts = [renderVars(panel?.title || '状态栏'),
                ...fields.map(field => renderVars(field.value)),
                ...options.map(option => renderVars(option.label))];
            const htmlIndex = panel?.html ? texts.length : null;
            if (panel?.html) {
                // Scope author CSS before replacements, then sanitize the result.
                texts.push(renderVars(scopeHtmlStyles(decodeStatusTemplate(panel.html), [
                    '.dsh-rp-status-window .dsh-rp-status-author',
                    '.dsh-rp-status-dock .dsh-rp-status-author',
                ])));
            }
            const rules = Array.isArray(currentState.statusSpec?.regexRules) ? currentState.statusSpec.regexRules : [];
            const key = JSON.stringify([currentState.sessionId, texts, rules]);
            return {panel, fields, options, texts, rules, htmlIndex, optionStart: 1 + fields.length, key};
        }, [currentState?.sessionId, currentState?.statusPanel, currentState?.statusSpec?.regexRules,
            userValues.name, userValues.gender]);
        const packetKey = prepared?.key ?? '';
        const [projection, setProjection] = React.useState<{key: string; outputs: string[]; error?: string} | null>(null);
        React.useEffect(() => {
            if (!prepared || !prepared.rules.length) return;
            const controller = new AbortController();
            let alive = true;
            void runReaderRegex({op: 'status', texts: prepared.texts, rules: prepared.rules}, controller.signal).then(
                result => {if (alive) setProjection({key: packetKey, outputs: result.outputs});},
                error => {
                    if (alive && !controller.signal.aborted) setProjection({key: packetKey,
                        outputs: prepared.texts, error: String(error instanceof Error ? error.message : error)});
                });
            // Cancel only this projection's Worker ownership. A queued status
            // task cannot interrupt a Reader task that already owns the queue.
            return () => {alive = false; controller.abort();};
        }, [activeSessionId, packetKey]);
        const numericalWindow = numericalOpen ? React.createElement(ToolWindow,{
            id:'dsh-rp-values-panel',title:'状态机',subtitle:'当前世界线的游戏数值',icon:'values',
            initialSize:{w:460,h:640},onClose:()=>numericalSeat.open(false)
        },React.createElement(MvuStatePanel,{key:activeSessionId,sessionId:activeSessionId,
            observation:currentState?.numericalState,refresh:async()=>refreshPanelRef.current?.(true)})) : null;
        if (!currentState && state?.sessionId === activeSessionId) return numericalWindow;
        const renderLoadingBody = () => React.createElement(
        'div',
            { className: 'dsh-rp-status-empty', role: 'status', 'aria-live': 'polite' },
            '状态栏更新中…'
        );
        if (!currentState) {
            const loadingTitle = '状态栏更新中…';
            const loadingMain = statusMode === 'side' && !minimized
                ? React.createElement(
                'div',
                    { className: 'dsh-rp-status-dock' },

                    React.createElement(
                    'div',
                        { className: 'dsh-rp-status-dock-head' },
                        React.createElement('span', { className: 'dsh-rp-status-title' }, loadingTitle)
                    ),
                    renderLoadingBody()
                )
                : minimized
                    ? React.createElement(
                    'div',
                        { className: 'dsh-rp-status-badge', role: 'status', 'aria-live': 'polite' },

                        React.createElement('span', { className: 'dsh-rp-status-badge-icon' }, '✦'),

                        React.createElement('span', { className: 'dsh-rp-status-badge-label' }, loadingTitle),

                        React.createElement('span', { className: 'dsh-rp-status-badge-dot' })
                    )
                    : React.createElement(
                    'div',
                        {
                            className: 'dsh-rp-status-window',
                            style: {
                                width: size.w,
                                height: size.h,
                                ...(pos ? { left: pos.left, top: pos.top, right: 'auto', bottom: 'auto' } : {})
                            }
                        },

                        React.createElement(
                        'div',
                            { className: 'dsh-rp-status-head', onPointerDown: onHeaderPointerDown },
                            React.createElement('span', { className: 'dsh-rp-status-title' }, loadingTitle),
                            React.createElement(
                            'button',
                                { type: 'button', className: 'dsh-rp-status-min', title: '最小化', onClick: () => setMinimized(true) },
                                '—'
                            )
                        ),

                        renderLoadingBody(),
                        React.createElement(
                        'div',
                            { className: 'dsh-rp-status-resize', onPointerDown: onResizePointerDown, title: '拖动调整大小' }
                        )
                    );
            return React.createElement(React.Fragment, null, loadingMain, numericalWindow);
        }
        const {panel, fields} = prepared!;
        // 状态栏渲染模版：确定性替换 {{user}} / {{user_gender}}（优先级：用户信息
        // → 玩家角色卡 → 兜底「用户」），覆盖标题/字段名/字段值/html 渲染
        // 路径——不依赖模型写出真实名字；模型只需保留占位符。
        const renderVars = (text: unknown) => renderUserVars(text, currentState);
        const currentProjection = prepared!.rules.length && projection?.key === packetKey ? projection : null;
        // Pending and failed jobs render this state, never the previous panel.
        const texts = currentProjection?.outputs ?? prepared!.texts;
        const title = texts[0]!;
        const options = prepared!.options.map((option, i) => ({...option, label: texts[prepared!.optionStart + i]}));
        const html = prepared!.htmlIndex === null ? ''
            : sanitizeStatusHtml(statusFactsHtml(texts[prepared!.htmlIndex], options));
        const generation = currentState.statusGeneration;
        const activity = backgroundActivity ?? currentState.activity;
        // A failed turn can reach the overlay before its waiting obligation
        // is reconciled. Only the selected story can make this panel outdated.
        const missed = generation?.state === 'failed' || generation?.state === 'stale'
            || generation?.state === 'waiting-main' && (activity?.ending === 'error' || activity?.ending === 'aborted')
                && activity.storySeq === generation.source?.assistantSeq;
        const renderRefresh = () => React.createElement(
            'div', {className: panel ? 'dsh-rp-status-stale' : 'dsh-rp-status-empty', role: 'status'},
            React.createElement('div', null, missed ? '本轮状态栏未更新' : '当前分支暂无状态栏内容'),
            React.createElement('button', {
                type: 'button', className: 'dsh-rp-status-option',
                disabled: refreshing || activity?.running === true,
                onClick: async () => {
                    setRefreshing(true);
                    try {
                        await runMaintenance(activeSessionId, 'status-rebuild');
                        await refreshPanelRef.current?.(true);
                    } catch (error) {
                        toast('状态栏生成失败：' + String(error instanceof Error ? error.message : error));
                    } finally {
                        setRefreshing(false);
                    }
                },
            }, refreshing ? '刷新中…' : '刷新状态栏（会调用模型）')
        );
        const renderNarrativePanelBody = () => !panel
            ? renderRefresh()
            : React.createElement(
            React.Fragment,
                null,

                missed ? renderRefresh() : null,
                panel.stale === true || currentState.statusPanel?.stale === true
                    ? React.createElement('div', { className: 'dsh-rp-status-stale', role: 'status' }, '剧情已修改，状态栏待更新')
                    : null,

                React.createElement(
                'div',
                    { className: 'dsh-rp-status-author' },

                    html
                        ? React.createElement(
                        'div',
                            {
                                className: 'dsh-rp-status-html',

                                ref: (element: HTMLDivElement | null): void => {
                                    if (!element) return;
                                    const roots = Array.from(element.children).filter(child => !['STYLE', 'SCRIPT'].includes(child.tagName));
                                    for (const child of Array.from(element.children)) child.removeAttribute('data-dsh-status-fill-root');
                                    if (roots.length === 1
                                        && ['DIV',
                                         'SECTION',
                                         'ARTICLE',
                                         'ASIDE',
                                         'MAIN'].includes(roots[0]!.tagName)) roots[0]!.setAttribute('data-dsh-status-fill-root',
                                         '');
                                },

                                dangerouslySetInnerHTML: { __html: html },
                            }
                        )
                        : null,

                    !html && fields.length
                        ? fields.map((f, i) => React.createElement(
                        'div',
                            { key: i, className: 'dsh-rp-status-field' },

                            React.createElement('span', { className: 'dsh-rp-status-emoji' }, f.emoji ?? ''),
                            ' ',

                            React.createElement('span', null, f.label ? renderVars(f.label) + '：' : '', texts[i + 1])
                        ))
                        : null

                )

            );

        const renderPanelBody = () => currentState.statusGeneration?.kind === 'schema-maintenance' && !html && !fields.length
            ? React.createElement('div',{className:'dsh-rp-status-empty',role:'status'},
                '当前角色卡未提供独立叙事状态栏。游戏数值可从“状态机”打开。')
            : React.createElement(React.Fragment,null,
                currentProjection?.error ? React.createElement('div', {className: 'dsh-rp-status-stale', role: 'status'},
                    '状态栏美化暂不可用：' + currentProjection.error) : null,
                renderNarrativePanelBody());

        let main = null;
        // Keep the mode control mounted even while a malformed/empty panel is
        // being repaired; the user must still be able to switch modes.
        if (statusMode === 'side' && !minimized) {
            // 侧边停靠：固定在视口左侧的通栏面板（覆盖应用侧栏区域，随时可切回）
            main = React.createElement(
            'div',
                { className: 'dsh-rp-status-dock' },

                React.createElement(
                'div',
                    { className: 'dsh-rp-status-dock-head' },

                    React.createElement('span', { className: 'dsh-rp-status-title' }, title),

                    React.createElement(
                    'button',
                        {
                            type: 'button',
                            className: 'dsh-rp-status-min',
                            title: '折叠状态栏',
                            'aria-label': '折叠状态栏',
                            onClick: () => setMinimized(true)
                        },

                        React.createElement(
                        'svg',
                            {
                                width: 15,
                                height: 15,
                                viewBox: '0 0 24 24',
                                fill: 'none',
                                stroke: 'currentColor',
                                strokeWidth: 2,
                                strokeLinecap: 'round',
                                strokeLinejoin: 'round',
                                'aria-hidden': 'true'
                            },

                            React.createElement('rect', { x: 3, y: 4, width: 18, height: 16, rx: 2 }),

                            React.createElement('path', { d: 'M8 4v16' }),

                            React.createElement('path', { d: 'm14 9 3 3-3 3' })
                        )
                    )

                ),

                renderPanelBody()

            );
        } else if (minimized) {
            const badgeLabel = missed ? '状态栏未更新' : title.slice(0, 12);
            main = React.createElement(
            'div',
                {
                    className: 'dsh-rp-status-badge',

                    role: 'button',

                    tabIndex: 0,

                    'aria-expanded': 'false',

                    title: '恢复状态栏（可拖动）',

                    style: badgePos ? { left: badgePos.left, top: badgePos.top, right: 'auto', bottom: 'auto' } : undefined,

                    onPointerDown: onBadgePointerDown,

                    onKeyDown: (event) => {
                        if (event.key === 'Enter' || event.key === ' ') {event.preventDefault();setMinimized(false);}
                    },

                    onClick: () => {
                        if (badgeDraggedRef.current) {badgeDraggedRef.current = false;return;}
                        setMinimized(false);
                    },
                },

                React.createElement('span', { className: 'dsh-rp-status-badge-icon' }, '✦'),

                React.createElement('span', { className: 'dsh-rp-status-badge-label' }, badgeLabel),

                React.createElement('span', { className: 'dsh-rp-status-badge-dot' })

            );
        } else {
            main = React.createElement(
            'div',
                {
                    className: 'dsh-rp-status-window',

                    style: {
                        width: size.w,

                        height: size.h,

                        ...(pos ? { left: pos.left, top: pos.top, right: 'auto', bottom: 'auto' } : {}),
                    },
                },

                React.createElement(
                'div',
                    { className: 'dsh-rp-status-head', onPointerDown: onHeaderPointerDown },

                    React.createElement('span', { className: 'dsh-rp-status-title' }, title),

                    React.createElement(
                    'button',
                        { type: 'button', className: 'dsh-rp-status-min', title: '最小化', onClick: () => setMinimized(true) },
                        '—'
                    )

                ),

                renderPanelBody(),

                React.createElement(
                'div',
                    { className: 'dsh-rp-status-resize', onPointerDown: onResizePointerDown, title: '拖动调整大小' }
                )

            );
        }
        const completedOpening=currentState.programmaticOpeningActionAnchor
        const storyAfterOpening=completedOpening&&Object.values(currentState.assistantActionAnchorsByTurn??{})
            .some(message=>message.seq>completedOpening.seq)
        return React.createElement(
        React.Fragment,
            null,
            main,
            numericalWindow,
            React.createElement(ChatOpeningCard,{sessionId:activeSessionId,
              openingSource:storyAfterOpening || currentState.activity?.incompleteTurnRecovery || backgroundActivity?.incompleteTurnRecovery
                ? null : currentState.openingSource??null,
              refreshToken:activeSessionId ? stateVersion(activeSessionId) : 0}),
            React.createElement(BackgroundNotesBanner, { activity: backgroundActivity, sessionId: activeSessionId })
        );
    }


    return { DecisionCard, decisionSeat, StatusOverlay, numericalSeat, InterruptedBranchNavigation };
}
