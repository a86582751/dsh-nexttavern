import type * as ReactAPI from 'react';
import { fetchRoleplayText, updatePanelDraft } from './panel-state.js';
import {createCardImportPanel,type CardImportStateDependencies} from './card-import-panel.js';
import {createNativeCardConversionPanel} from './native-card-conversion-panel.js';
import {createCardImportRequestJournal} from './card-import-request.js';
import type {CardImportRequestStorage} from './card-import-request.js';
import type {PrepareOpeningSource} from './reader-submission-handoff.js';
import type { PanelDraft } from './panel-state.js';
import {
    buildModelSettings,
    buildReasoningEffortOptions,
    sortLibraryResources,
    isCardReadableResource,
} from './settings-projection.js';
const errorMessage = (error: unknown) => error && typeof error === 'object' && 'message' in error ? error.message : error;
export interface ModelRoute {
    provider?: string;
    model?: string;
    reasoningEffort?: string;
    main?: boolean;
}
interface ModelCatalogEntry extends ModelRoute {
    label?: string;
    reasoning?: {
        efforts?: {
            id: string;
            name?: string;
            description?: string;
        }[];
        defaultEffort?: string;
    };
}
interface ModelSettings {
    revision?: number;
    inherit?: boolean;
    allMain?: boolean;
    routes?: Record<string, ModelRoute | null>;
    main?: ModelRoute;
}
export interface ModelsReply {
    capability?: {state:string;reason?:string;staticReady:boolean};
    catalog?: ModelCatalogEntry[];
    main?: ModelRoute;
    effective?: ModelSettings;
    global?: ModelSettings;
    session?: ModelSettings;
    inheritedFrom?: string | null;
    purposes?: {
        id: string;
        label?: string;
    }[];
    error?: string;
}
interface ModelDraft extends PanelDraft {
    settings?: ModelSettings;
}
interface Resource {
    id: string;
    name?: string;
    type?: string;
    path: string;
    bytes?: number;
    modifiedAt?: string;
    updatedAt?: string;
    createdAt?: string;
    sources?: {
        kind?: string;
    }[];
    source?: {
        kind?: string;
    };
}
interface ResourcesReply {
    resources?: Resource[];
    pending?: {
        name?: string;
        reason?: string;
    }[];
    error?: string;
}
interface ResourcePreview {
    text?: string;
    resource: Resource;
}
interface ResourceImportJob {
    id?: string;
    status?: string;
    requestId?: string;
    error?: unknown;
    archiveWarning?: string;
}
interface ResourceImportFeedback {
    resourceId: string;
    phase: 'importing' | 'waiting' | 'opening' | 'complete' | 'error' | 'opening-error';
    message: string;
    retry?: {jobId: string; requestId: string};
}
interface ExportJob {
    id: string;
    kind: string;
    status: string;
    parentJobId?: string;
    actualRoute?: ModelRoute;
    execution?: string;
    resourceId?: string;
    createdAt?:number;
    completedAt?:number;
    updatedAt?:number;
    error?: unknown;
    progress?: {
        done?: number;
        total?: number;
        message?:string;
        stage?:string;
    };
}
interface ManagementDependencies extends CardImportStateDependencies {
    prepareSource?:PrepareOpeningSource;
    selectMainModel?(sessionId: string, route: {provider: string; model: string}): Promise<void>;
    modelPolicyChanged?(sessionId: string): void;
    importRequestStorage?: CardImportRequestStorage;
    uploadFile?(sessionId: string, file: Blob, name: string): Promise<{receiptId: string}>;
    React: typeof ReactAPI;
    sessionDrafts: Map<string, ModelDraft>;
    jsonFetch<T>(url: string, init?: RequestInit): Promise<T>;
    toast(text: string): void;
    confirmWithDialog(document: Document, message: string, options?: {
        title?: string;
        confirmLabel?: string;
    }): Promise<boolean>;
    btn(label: ReactAPI.ReactNode,
         onClick: ReactAPI.MouseEventHandler<HTMLButtonElement>,
         extra?: ReactAPI.ButtonHTMLAttributes<HTMLButtonElement>): ReactAPI.ReactElement;
}
export function createManagementPanels({
    React, sessionDrafts, jsonFetch, toast, confirmWithDialog, btn, importRequestStorage, uploadFile, selectMainModel,
    prepareSource, modelPolicyChanged, fetchState, invalidateState,
}: ManagementDependencies) {

    const importRequestJournal = createCardImportRequestJournal({storage: importRequestStorage});
    const NativeCardConversionPanel=createNativeCardConversionPanel({React,jsonFetch,toast});
    function AdvancedPanel({navigate,openImages,openMusic}:{navigate(tab:string):void;openImages():void;openMusic():void}) {
        const h=React.createElement;
        return h('div',{className:'dsh-rp-panel'},h('h3',null,'高级角色卡设置'),
            h('p',{className:'dsh-rp-muted'},'社区卡与转换后的原生卡使用相同的模板、脚本和媒体功能。这里集中提供对应管理入口。'),
            h('section',{className:'dsh-rp-item'},h('h4',null,'动态世界书与模板'),
                h('p',null,'编辑条目正文、触发条件与 EJS 模板；原作者的条件与执行顺序继续保留。'),
                btn('打开结构化世界书',()=>navigate('tavern-lore')),btn('编辑人物设定',()=>navigate('cards')),
                btn('世界书语义检索',()=>navigate('worldbook-retrieval')),
                btn('编辑核心设定',()=>navigate('core-rules'))),
            h('section',{className:'dsh-rp-item'},h('h4',null,'数值、分析与作者前端'),
                h('p',null,'MVU 数值在状态栏查看和编辑。Ruby 分析、作者脚本和交互前端沿用卡内声明及各自的操作入口。'),
                h('p',{className:'dsh-rp-muted'},'原生美化规则与社区作者脚本分别保存，修改一种不会覆盖另一种。'),
                btn('原生状态与美化规则',()=>navigate('settings')),btn('查看导入声明',()=>navigate('card-import'))),
            h('section',{className:'dsh-rp-item'},h('h4',null,'图片与背景音乐'),
                btn('图片、立绘与背景',openImages),btn('背景音乐',openMusic),btn('资源库',()=>navigate('resources'))));
    }
    const CardImportPanel = createCardImportPanel({React,jsonFetch,toast,confirmWithDialog,prepareSource,fetchState,invalidateState,
        storage: importRequestStorage,
        uploadFile: uploadFile ?? (async () => {throw new Error('文件上传服务尚未就绪');})});
    const modelListeners=new Set<()=>void>();
    const modelsChanged=()=>{for(const refresh of modelListeners)refresh()};
    function ModelPanel({ sessionId, purpose }: {
        sessionId: string;
        purpose?: string;
    }) {
        const [data, setData] = React.useState<ModelsReply | null>(null),
            [scope, setScope] = React.useState<'session' | 'global'>('session'),
            [saving, setSaving] = React.useState(false),
            [allMain, setAllMain] = React.useState(false),
            [routes, setRoutes] = React.useState<Record<string, ModelRoute | null>>({});
        const [showConversion,setShowConversion]=React.useState(false);
        const [mainChoice,setMainChoice]=React.useState('');
        const [mainStatus,setMainStatus]=React.useState('');
        const draftSection=purpose?`models-purpose-${purpose}`:`models-${scope}`;
        const draftKey=`${sessionId}:${draftSection}`;
        React.useEffect(() => {
            let live = true;
            let generation=0;
            const refresh=()=>{
                const request=++generation;
                void jsonFetch<ModelsReply>(`/api/roleplay/models?sessionId=${encodeURIComponent(sessionId)}`)
                    .then(value=>{if(live&&request===generation)setData(value)})
                    .catch(e=>{if(live&&request===generation)setData(prior=>prior??{error:String(errorMessage(e))})});
            };
            modelListeners.add(refresh);
            refresh();
            return () => {
                live = false;
                modelListeners.delete(refresh);
            };
        }, [sessionId]);
        React.useEffect(() => {
            if (!data)
                return;
            const draft = sessionDrafts.get(draftKey);
            const source = draft?.dirty
                ? draft.settings
                : purpose?data.effective:scope === 'global'
                    ? data.global
                    : data.session && !data.session.inherit
                        ? data.session
                        : data.effective;
            setAllMain(source?.allMain === true);
            setRoutes({
                ...(source?.routes ?? {})
            });
        }, [data, scope, purpose]);
        const rememberModel = (nextAllMain: boolean, nextRoutes: Record<string, ModelRoute | null>) => {
            const prior = sessionDrafts.get(draftKey);
            updatePanelDraft(sessionDrafts, sessionId, draftSection, {
                dirty: true,
                settings: buildModelSettings(nextAllMain, nextRoutes),
                baseRevision: prior?.dirty ? prior.baseRevision : data?.[scope]?.revision ?? 0
            });
            setAllMain(nextAllMain);
            setRoutes(nextRoutes);
        };
        const save = async () => {
            if (saving)
                return;
            setSaving(true);
            try {
                const settings = buildModelSettings(allMain, routes), draft = sessionDrafts.get(draftKey);
                const updated = await jsonFetch<ModelsReply>('/api/roleplay/models', {
                    method: 'POST',
                    headers: {
                        'content-type': 'application/json'
                    },
                    body: JSON.stringify({
                        sessionId, scope,
                        ...purpose?{purpose,route:routes[purpose]??null,expectedRevision:data?.session?.revision??0}
                            :{settings,expectedRevision:draft?.baseRevision??data?.[scope]?.revision??0}
                    })
                });
                if (sessionDrafts.get(draftKey) === draft)
                    sessionDrafts.delete(draftKey);
                setData(updated);
                modelsChanged();
                if(!purpose||purpose==='mvu-analysis')modelPolicyChanged?.(sessionId);
                toast(purpose ? '模型设置已保存' : '辅助任务路由已保存');
            }
            catch (e) {
                toast((purpose ? '模型保存失败' : '辅助任务路由保存失败') + '，草稿已保留。' + String(errorMessage(e)));
                modelsChanged();
            }
            finally {
                setSaving(false);
            }
        };
        const clearSession = async () => {
            if (scope !== 'session' || saving)
                return;
            setSaving(true);
            const prior = sessionDrafts.get(`${sessionId}:models-session`);
            try {
                const updated = await jsonFetch<ModelsReply>('/api/roleplay/models', {
                    method: 'POST',
                    headers: {
                        'content-type': 'application/json'
                    },
                    body: JSON.stringify({
                        sessionId, scope: 'session', settings: null, expectedRevision: data?.session?.revision ?? 0
                    })
                });
                if (sessionDrafts.get(`${sessionId}:models-session`) === prior)
                    sessionDrafts.delete(`${sessionId}:models-session`);
                setData(updated);
                modelsChanged();
                modelPolicyChanged?.(sessionId);
                toast('已恢复全局模型设置');
            }
            catch (e) {
                toast('恢复全局设置失败：' + String(errorMessage(e)));
            }
            finally {
                setSaving(false);
            }
        };
        if (!data)
            return React.createElement('div', {
                className: 'dsh-rp-muted'
            }, '加载模型…');
        if (data.error)
            return React.createElement('div', {
                className: 'dsh-rp-error'
            }, data.error);
        const catalog = Array.isArray(data.catalog) ? data.catalog : [];
        const routeValue = (route: ModelRoute | null) => route ? `${route.provider}\u0000${route.model}` : '';
        const parseRoute = (value: string) => {
            if (!value)
                return null;
            const [provider='', ...modelParts] = value.split('\u0000');
            return {
                provider, model: modelParts.join('\u0000')
            };
        };
        const mainRoute = data.main ?? data.effective?.main ?? {};
        const mvuAnalysisPurpose = purpose === 'mvu-analysis';
        const purposeLocked = !!purpose && !mvuAnalysisPurpose && data.effective?.allMain === true;
        const configuredPurposeRoute = purpose && !purposeLocked ? data.effective?.routes?.[purpose] : null;
        const effectivePurposeRoute = configuredPurposeRoute ?? mainRoute;
        const purposeUsesMain = mvuAnalysisPurpose ? !configuredPurposeRoute
            : effectivePurposeRoute.provider === mainRoute.provider && effectivePurposeRoute.model === mainRoute.model;
        const purposeEffort=(purposeUsesMain?mainRoute:effectivePurposeRoute).reasoningEffort??'模型默认';
        const routeScope = data.session && !data.session.inherit ? '当前会话覆盖'
            : data.inheritedFrom ? '继承父对话设置，保存将建立当前会话覆盖' : '继承全局设置，保存将建立当前会话覆盖';
        const purposeStatus = mvuAnalysisPurpose
            ? `${purposeUsesMain ? '跟随主模型' : '使用指定解析模型'}，仍发起独立请求。${routeScope}`
            : purposeLocked ? '统一跟随主模型' : routeScope;
        const currentMain=catalog.find(route=>route.provider===mainRoute.provider&&route.model===mainRoute.model);
        const selectedMainValue=mainChoice||routeValue(mainRoute);
        const pendingMain=selectedMainValue!==routeValue(mainRoute);
        const changeMain=async()=>{
            const route=parseRoute(selectedMainValue);
            if(!route||!selectMainModel||saving)return;
            setSaving(true);setMainStatus('正在切换当前对话主模型…');
            let confirmed=false;
            try{
                await selectMainModel(sessionId,route);
                confirmed=true;
                setData(value=>value?{...value,main:route}:value);setMainChoice('');
                const updated=await jsonFetch<ModelsReply>(`/api/roleplay/models?sessionId=${encodeURIComponent(sessionId)}`);
                setData(updated);
                modelsChanged();
                const message='主模型已切换。系统不会自动发送或重发，请按聊天中的提示继续。';
                setMainStatus(message);toast(message);
            }catch(error){
                const status=(error as {status?:number}|null)?.status;
                let message:string;
                if(confirmed)message='主模型已切换，但模型目录刷新失败。请刷新面板核对，无需再次切换。';
                else if(status!==undefined&&status>=400&&status<500)
                    message='主模型切换失败：'+String(errorMessage(error));
                else message='无法确认主模型切换结果，请重新打开模型面板核对。'+String(errorMessage(error));
                setMainStatus(message);toast(message);
            }
            finally{setSaving(false);}
        };
        return React.createElement('fieldset', {
            className: 'dsh-rp-panel', disabled: saving, style: {
                border: 0, margin: 0, minWidth: 0
            }
        }, React.createElement('h4', null, mvuAnalysisPurpose ? '额外模型' : '模型路由'),
        !purpose?React.createElement('section',{className:'dsh-rp-item','aria-label':'剧情主模型与协议兼容性'},
            React.createElement('h4',null,'剧情主模型'),
            React.createElement('p',{className:'dsh-rp-muted'},
                '酒馆按每回合需要的消息角色与位置组装剧情。渠道是否接受由实际响应决定。'),
            React.createElement('label',{className:'dsh-rp-row'},'当前对话主模型',React.createElement('select',{
                className:'dsh-rp-input','aria-label':'当前对话主模型',value:selectedMainValue,
                disabled:!selectMainModel,
                onChange:(event:ReactAPI.ChangeEvent<HTMLSelectElement>)=>{
                    setMainChoice(event.target.value);
                    setMainStatus('');
                }
            },!currentMain?React.createElement('option',{value:routeValue(mainRoute)},mainRoute.model??'请选择渠道'):null,
            catalog.map(route=>React.createElement('option',{key:routeValue(route),value:routeValue(route)},
                `${route.label??route.model} · ${route.provider}`)))),
            React.createElement('button',{className:'dsh-rp-btn',disabled:!selectMainModel||!pendingMain,
                onClick:changeMain},'切换当前对话主模型'),
            React.createElement('p',{className:'dsh-rp-muted',role:'status'},mainStatus||
                (pendingMain?'还没切换。请点击“切换当前对话主模型”，下方保存按钮只用于辅助任务。'
                    :'切换仅影响当前对话，不会自动发送或重发。')),
            !selectMainModel?React.createElement('p',{className:'dsh-rp-muted'},'当前宿主未提供模型切换接口，请使用聊天输入区的模型选择器。'):null):null,
        !purpose?React.createElement('h4',null,'辅助任务路由'):null,
        !mvuAnalysisPurpose&&data.capability&&(data.capability.reason||data.capability.state!=='ready')
            ?React.createElement('p',{className:'dsh-rp-muted'},data.capability.reason
                ??'当前卡尚未提供高级功能所需的原生分类。可保存模型偏好；角色集群及专用状态、决策生成将在转换并应用后启用。'):null,
        showConversion?React.createElement(NativeCardConversionPanel,{sessionId,onApplied:()=>{
            void jsonFetch<ModelsReply>(`/api/roleplay/models?sessionId=${encodeURIComponent(sessionId)}`).then(setData);
        }}):null,!purpose?React.createElement('label', {
            className: 'dsh-rp-row'
        }, '保存范围', React.createElement('select', {
            className: 'dsh-rp-input',
            value: scope,
            onChange: (e: ReactAPI.ChangeEvent<HTMLSelectElement>) => setScope(e.target.value as 'session' | 'global')
        }, React.createElement('option', {
            value: 'session'
        }, '当前会话'), React.createElement('option', {
            value: 'global'
        }, '全局'))):null, !purpose?React.createElement('label', {
            className: 'dsh-rp-row'
        }, React.createElement('input', {
            type: 'checkbox',
            checked: allMain,
            onChange: (e: ReactAPI.ChangeEvent<HTMLInputElement>) => rememberModel(e.target.checked, routes)
        }), '全部使用主模型（保留用途配置）',
          React.createElement('span',{className:'dsh-rp-muted'},'MVU 额外解析可单独设置。')):null, React.createElement('div', {
            className: 'dsh-rp-muted'
        }, `上次确认的主模型为 ${mainRoute.model??'未设置'}${mainRoute.provider?' · '+mainRoute.provider:''}`),
        purpose?React.createElement('p',{className:'dsh-rp-muted',role:'status'},
            `${purposeStatus}。当前生效模型 ${
                effectivePurposeRoute.model??'未设置'}，渠道 ${effectivePurposeRoute.provider??'未设置'}，思考等级 ${purposeEffort}。保存仅用于后续新任务；已有任务和重试继续使用原模型。`):null,
        (data.purposes ?? []).filter(item=>!purpose||item.id===purpose).map(item => {
            const id = item.id;
            const current = routes[id] ?? null;
            const model = catalog.find(route => route.provider === current?.provider && route.model === current?.model);
            const effortOptions = buildReasoningEffortOptions(model, current?.reasoningEffort);
            const followsMain = !current || id !== 'mvu-analysis' && (
                (purpose ? data.effective?.allMain : allMain) || current.provider === mainRoute.provider && current.model === mainRoute.model);
            const updateEffort = (effort: string) => rememberModel(allMain, {
                ...routes, [id]: {
                    ...current, reasoningEffort: effort || undefined
                }
            });
            return React.createElement('div', {
                className: 'dsh-rp-item', key: id
            }, React.createElement('div', {
                className: 'dsh-rp-item-head'
            }, item.label ?? id, React.createElement('span', {
                className: 'dsh-rp-muted'
            }, current?.model ?? '跟随主模型')), React.createElement('select', {
                className: 'dsh-rp-input',
                value: routeValue(current),
                'aria-label':`${item.label??id}模型`,
                disabled:purposeLocked,
                onChange: async (e: ReactAPI.ChangeEvent<HTMLSelectElement>) => {
                    const route=parseRoute(e.target.value);
                    rememberModel(allMain,{...routes,[id]:route});
                    if(route&&['status','decision'].includes(id)&&data.capability&&data.capability.state!=='ready'){
                        if(await confirmWithDialog(document,'此卡需要原生分类才能使用专用状态和决策生成。是否打开转换？模型偏好已保留在草稿中。',
                            {title:'准备原生分类',confirmLabel:'打开转换'}))setShowConversion(true);
                    }
                }
            }, React.createElement('option', {
                value: ''
            }, '跟随主模型'), catalog.map(route => React.createElement('option', {
                key: `${route.provider}:${route.model}`, value: `${route.provider}\u0000${route.model}`
            }, `${route.label ?? route.model} · ${route.provider}`))), React.createElement('label', {
                className: 'dsh-rp-row'
            }, '思考等级', React.createElement('select', {
                className: 'dsh-rp-input',
                value: current?.reasoningEffort ?? '',
                disabled: followsMain || !model,
                'aria-label': `${item.label ?? id}思考等级`,
                onChange: (e: ReactAPI.ChangeEvent<HTMLSelectElement>) => updateEffort(e.target.value)
            }, effortOptions.map(option => React.createElement('option', {
                key: option.id || 'default', value: option.id
            }, option.name as ReactAPI.ReactNode)))), followsMain ? React.createElement('span', {
                className: 'dsh-rp-muted'
            }, '跟随主模型思考等级（专用配置仍保留）') : !model && current?.reasoningEffort ? React.createElement('span', {
                className: 'dsh-rp-error'
            },
                 `当前思考等级“${current.reasoningEffort}”的模型不在目录中，已保留原设置；请选择模型后再调整。`) : current?.reasoningEffort
                && effortOptions.some(option => option.unknown) ? React.createElement('span',
                 {
                className: 'dsh-rp-error'
            }, '当前思考等级不在该模型目录中，已保留原设置；可选回模型默认。') : null);
        }), React.createElement('div', {
            className: 'dsh-rp-row'
        }, React.createElement('button', {
            className: 'dsh-rp-btn', disabled: saving || purposeLocked, onClick: () => save()
        }, saving ? '保存中…' : mvuAnalysisPurpose ? '保存 MVU 模型' : purpose === 'ruby-analysis' ? '保存 RUBY 模型' : '保存辅助任务路由'),
        !purpose&&scope === 'session' ? React.createElement('button', {
            className: 'dsh-rp-btn', disabled: saving, onClick: clearSession
        }, '清除会话覆盖') : null));
    }
    const resourceTypeLabels: Record<string, string> = {
        'image/png': '卡片 PNG',
        'application/json': '卡片 JSON',
        'text/markdown': 'Markdown',
        'text/plain': '文本',
        png: '卡片 PNG',
        json: '卡片 JSON',
        md: 'Markdown',
        markdown: 'Markdown',
        image: '图片',
        text: '文本'
    };
    const resourceTypeLabel = (type: unknown) => resourceTypeLabels[String(type ?? '').toLowerCase()] ?? String(type ?? '其他');
    function ResourcesPanel({ sessionId,prepareImportedOpening,onImported }: {
        sessionId: string;prepareImportedOpening?():Promise<void>;onImported?():void;
    }) {
        const [data, setData] = React.useState<ResourcesReply | null>(null),
            [query, setQuery] = React.useState(''),
            [type, setType] = React.useState('all'),
            [preview, setPreview] = React.useState<ResourcePreview | null>(null),
            [order, setOrder] = React.useState('time-desc'),
            [loading, setLoading] = React.useState(false),
            [importFeedback, setImportFeedback] = React.useState<ResourceImportFeedback | null>(null);
        const importOperation = React.useRef<AbortController | null>(null);
        // Tickets invalidate late list/preview responses after cleanup or a newer request.
        const listSequence = React.useRef(0), previewSequence = React.useRef(0);
        const load = React.useCallback(async () => {
            const ticket = ++listSequence.current;
            setLoading(true);
            try {
                const {
                    response,
                    raw,
                } = await fetchRoleplayText(`/api/roleplay/resources?sessionId=${encodeURIComponent(sessionId)}`);
                const value = JSON.parse(raw);
                if (!response.ok || value.ok === false)
                    throw new Error(value.error ?? '资源刷新失败');
                if (ticket === listSequence.current) {
                    // A refreshed listing can move the selected object to pending.
                    // Retire its prior bytes and any response still in flight.
                    previewSequence.current++;
                    setPreview(null);
                    setData(value);
                }
            }
            catch (e) {
                if (ticket === listSequence.current)
                    setData(previous => ({
                        ...previous, error: String(errorMessage(e))
                    }));
            }
            finally {
                if (ticket === listSequence.current)
                    setLoading(false);
            }
        }, [sessionId]);
        React.useEffect(() => {
            setData(null);
            setPreview(null);
            setImportFeedback(null);
            void load();
            return () => {
                listSequence.current++;
                previewSequence.current++;
                importOperation.current?.abort();
                importOperation.current = null;
            };
        }, [load]);
        const allResources = data?.resources ?? [];
        const types = [...new Set(allResources.map(r => String(r.type ?? '').toLowerCase()).filter(Boolean))];
        const resources = sortLibraryResources(allResources.filter(r => (type === 'all' || String(r.type ?? '').toLowerCase() === type)
            && (!query || `${r.name} ${r.type} ${r.path}`.toLowerCase().includes(query.toLowerCase()))), order);
        const view = async (resource: Resource) => {
            const ticket = ++previewSequence.current;
            setPreview(null);
            try {
                const value = await jsonFetch<ResourcePreview>(`/api/roleplay/resource?sessionId=${encodeURIComponent(sessionId)}&resourceId=${encodeURIComponent(resource.id)}`);
                if (ticket === previewSequence.current)
                    setPreview(value);
            }
            catch (e) {
                if (ticket === previewSequence.current)
                    toast('资源读取失败：' + String(errorMessage(e)));
            }
        };
        const importResource = async (resource: Resource, feedback: ResourceImportFeedback | null) => {
            if (importOperation.current) return;
            const controller = new AbortController();
            importOperation.current = controller;
            const {signal} = controller;
            const report = (phase: ResourceImportFeedback['phase'], message: string, retry?: ResourceImportFeedback['retry']) => {
                setImportFeedback({resourceId: resource.id, phase, message, retry});
            };
            const showOpening = async () => {
                report('opening', '角色卡已载入，正在准备开场…');
                try {
                    await prepareImportedOpening?.();
                    if (signal.aborted) return;
                    report('complete', '角色卡已载入。');
                    onImported?.();
                } catch (error) {
                    if (!signal.aborted) report('opening-error', '角色卡已载入，开场读取失败：' + String(errorMessage(error)));
                }
            };
            try {
                if (feedback?.phase === 'opening-error') {await showOpening();return;}
                if (!await confirmWithDialog(document, '载入会替换当前人设，确定继续？', {
                    title: '载入当前人设', confirmLabel: feedback?.retry ? '重试载入' : '确认载入'
                }) || signal.aborted) return;
                report('importing', '正在载入角色卡…');
                // Persist before admission, so a lost response and full reload
                // both replay the original server job instead of importing twice.
                const {index, reused} = importRequestJournal.prepare(sessionId, resource.id);
                const requestId = index.requestId;
                const retry = feedback?.retry;
                if (retry && retry.requestId !== requestId) {
                    throw new Error('原导入任务的恢复标识已变化，请重新核对当前角色卡');
                }
                const reply = await jsonFetch<{job?: ResourceImportJob}>('/api/roleplay/jobs', {
                    method: 'POST',
                    headers: {
                        'content-type': 'application/json'
                    },
                    body: JSON.stringify(retry ? {sessionId, action: 'retry', jobId: retry.jobId}
                        : {sessionId, kind: 'card-import', resourceId: resource.id, requestId})
                });
                if (signal.aborted) return;
                let job = reply.job;
                const inProgress = ['queued', 'running', 'waiting-main'];
                if (job?.id && job.requestId === requestId && inProgress.includes(job.status ?? '')) {
                    const jobId = job.id;
                    while (job && inProgress.includes(job.status ?? '')) {
                        report('waiting', job.status === 'queued' ? '角色卡载入任务排队中…'
                            : job.status === 'waiting-main' ? '等待主模型读取角色卡…' : '角色卡载入任务处理中…');
                        await new Promise(resolve => setTimeout(resolve, 3000));
                        if (signal.aborted) return;
                        const status = await jsonFetch<{jobs?: ResourceImportJob[]}>(
                            `/api/roleplay/jobs?sessionId=${encodeURIComponent(sessionId)}&cardWorkflowId=${encodeURIComponent(jobId)}`, {signal});
                        if (signal.aborted) return;
                        job = status.jobs?.find(row => row.id === jobId && row.requestId === requestId);
                    }
                }
                if (job?.status === 'completed') {
                    if (job.requestId !== requestId) {
                        throw new Error('导入完成回执与原请求标识不一致；已保留恢复标识，请核对原导入任务后重试');
                    }
                    if (!importRequestJournal.complete(index)) {
                        throw new Error('导入完成回执对应旧请求，当前恢复标识已变化；请核对当前角色卡和开场');
                    }
                    toast(reused ? '原导入任务已完成，请核对当前角色卡和开场' : '角色卡已导入，请选择开场');
                    if (onImported) {await showOpening();return;}
                    report('complete', '角色卡已载入。');
                } else if (job?.status === 'failed' || job?.status === 'cancelled') {
                    const message = job.status === 'failed' ? job.archiveWarning ?? `载入角色卡失败：${String(job.error ?? '原因未返回')}`
                        : '角色卡载入任务已取消。';
                    report('error', message, job.id && job.requestId === requestId ? {jobId: job.id, requestId} : undefined);
                    toast(message);
                } else {
                    const message = inProgress.includes(job?.status ?? '') ? '角色卡导入任务处理中；再次点击会确认同一任务'
                        : '导入任务状态无法确认；已保留恢复标识，请稍后再次点击确认同一任务';
                    report('error', message);
                    toast(message);
                }
                void load();
            }
            catch (e) {
                if (signal.aborted) return;
                const message = '角色卡导入：' + String(errorMessage(e));
                report('error', message);
                toast(message);
            }
            finally {
                if (importOperation.current === controller) importOperation.current = null;
            }
        };
        const importBusy = importFeedback?.phase === 'importing' || importFeedback?.phase === 'waiting'
            || importFeedback?.phase === 'opening';
        const pendingItems = Array.isArray(data?.pending) ? data.pending : [];
        return React.createElement('div', {
            className: 'dsh-rp-panel'
        }, React.createElement('div', {
            className: 'dsh-rp-row'
        }, React.createElement('h4', null, '资源库'), React.createElement('button', {
            className: 'dsh-rp-btn', disabled: loading, onClick: load
        }, loading ? '刷新中…' : '刷新资源库')), React.createElement('div', {
            className: 'dsh-rp-row'
        }, React.createElement('input', {
            className: 'dsh-rp-input',
            placeholder: '搜索资源',
            value: query,
            onChange: (e: ReactAPI.ChangeEvent<HTMLInputElement>) => setQuery(e.target.value)
        }), React.createElement('select', {
            className: 'dsh-rp-input',
            'aria-label': '资源类型',
            value: type,
            onChange: (e: ReactAPI.ChangeEvent<HTMLSelectElement>) => setType(e.target.value)
        }, React.createElement('option', {
            value: 'all'
        }, '全部类型'), types.map(value => React.createElement('option', {
            key: value, value
        }, resourceTypeLabel(value)))), React.createElement('select', {
            className: 'dsh-rp-input',
            'aria-label': '资源排序',
            value: order,
            onChange: (e: ReactAPI.ChangeEvent<HTMLSelectElement>) => setOrder(e.target.value)
        }, [
            ['time-desc', '修改时间：最新在前'], ['time-asc', '修改时间：最早在前'], ['name-asc', '名称：升序'], ['name-desc', '名称：降序']
        ].map(([value, label]) => React.createElement('option', {
            key: value, value
        }, label)))), loading && !data ? React.createElement('p', {
            className: 'dsh-rp-muted', role: 'status'
        }, '正在加载资源…') : null, pendingItems.length ? React.createElement('div', {
            className: 'dsh-rp-item'
        }, React.createElement('div', {
            className: 'dsh-rp-item-head'
        }, '待处理资源'), pendingItems.map((item, index) => React.createElement('div', {
            className: 'dsh-rp-row', key: index
        }, React.createElement('span', null, item.name ?? '未命名资源'), React.createElement('span', {
            className: 'dsh-rp-error'
        }, item.reason))), React.createElement('button', {
            className: 'dsh-rp-btn', onClick: load, disabled: loading
        }, '重新检查')) : null, preview && (preview.text !== undefined
            ? React.createElement('pre', {className: 'dsh-rp-item'}, preview.text)
            : React.createElement('p', {className: 'dsh-rp-item', role: 'status'},
                preview.resource.name, ' 无法预览为文本，请点击“下载”查看原文件。')), data?.error ? React.createElement('div', {
            className: 'dsh-rp-error', role: 'alert'
        }, data.error) : null, !loading && data && !data.error && !resources.length ? React.createElement('p', {
            className: 'dsh-rp-muted'
        }, '没有找到资源，可调整筛选或点击刷新。') : null, resources.map(resource => {
            const timestamp = resource.modifiedAt ?? resource.updatedAt ?? resource.createdAt;
            const feedback = importFeedback?.resourceId === resource.id ? importFeedback : null;
            const failed = feedback?.phase === 'error' || feedback?.phase === 'opening-error';
            const rowBusy = !!feedback && importBusy;
            return React.createElement('div', {
                className: 'dsh-rp-item', key: resource.id
            }, React.createElement('div', {
                className: 'dsh-rp-item-head'
            }, resource.name, React.createElement('span', {
                className: 'dsh-rp-muted'
            }, `${resourceTypeLabel(resource.type)} · ${resource.bytes} bytes`)), React.createElement('div', {
                className: 'dsh-rp-muted'
            }, '修改时间：', timestamp && Number.isFinite(Date.parse(timestamp)) ? new Date(timestamp).toLocaleString() : '未知'), React.createElement('div', {
                className: 'dsh-rp-row', 'aria-busy': rowBusy || undefined
            }, React.createElement('button', {
                className: 'dsh-rp-btn', onClick: () => view(resource)
            }, '查看'), React.createElement('button', {
                className: 'dsh-rp-btn',
                onClick: () => navigator.clipboard?.writeText(resource.path).then(() => toast('资源路径已复制')).catch(() => toast('复制失败'))
            }, '复制路径'), React.createElement('a', {
                className: 'dsh-rp-btn',
                href: `/api/roleplay/download?sessionId=${encodeURIComponent(sessionId)}&resourceId=${encodeURIComponent(resource.id)}`
            }, '下载'), isCardReadableResource(resource) ? React.createElement('button', {
                className: 'dsh-rp-btn', type: 'button', 'aria-disabled': importBusy || undefined,
                onClick: () => importResource(resource, feedback)
            }, feedback?.phase === 'opening-error' ? '重试读取开场' : feedback?.retry ? '重试载入' : '载入当前') : null),
            feedback ? React.createElement('div', {className: 'dsh-rp-import-feedback'},
                React.createElement('span', {role: failed ? 'alert' : 'status',
                    className: failed ? 'dsh-rp-error' : undefined}, feedback.message),
                rowBusy ? React.createElement('progress', {className: 'dsh-rp-import-progress',
                    'aria-label': '角色卡载入进度'}) : null) : null,
            isCardReadableResource(resource)?React.createElement('details',null,
                React.createElement('summary',null,'转化为原生卡'),
                React.createElement(NativeCardConversionPanel,{sessionId,resourceId:resource.id})):null);
        }));
    }
    function ExportPanel({ sessionId }: {
        sessionId: string;
    }) {
        const [jobs, setJobs] = React.useState<ExportJob[]>([]), [busy, setBusy] = React.useState(false);
        const [originalSourceKind,setOriginalSourceKind]=React.useState<'uploaded-original'|'authored-document'|undefined>(undefined);
        const refreshSequence = React.useRef(0), refreshInFlight = React.useRef(0), mutationBusy = React.useRef(false);
        const refresh = React.useCallback(() => {
            const ticket = ++refreshSequence.current;
            refreshInFlight.current++;
            return jsonFetch<{
                jobs?: ExportJob[];
                originalSourceKind?:'uploaded-original'|'authored-document';
            }>(`/api/roleplay/jobs?sessionId=${encodeURIComponent(sessionId)}&view=workflows`).then(d => {
                if (ticket === refreshSequence.current) {
                    setJobs(d.jobs ?? []);
                    setOriginalSourceKind(d.originalSourceKind);
                }
            }).catch(() => {
            }).finally(() => {
                refreshInFlight.current--;
            });
        }, [sessionId]);
        React.useEffect(() => {
            setJobs([]);
            setOriginalSourceKind(undefined);
            void refresh();
            const timer = setInterval(() => {
                if (!refreshInFlight.current)
                    void refresh();
            }, 3000);
            return () => {
                clearInterval(timer);
                refreshSequence.current++;
            };
        }, [refresh]);
        const start = async (kind:string,mode:'original'|'organized'='original') => {
            if (mutationBusy.current)
                return;
            mutationBusy.current = true;
            setBusy(true);
            try {
                await jsonFetch('/api/roleplay/jobs', {
                    method: 'POST', headers: {
                        'content-type': 'application/json'
                    }, body: JSON.stringify({
                        sessionId,kind,mode
                    })
                });
                await refresh();
                toast('已创建导出任务');
            }
            catch (e) {
                toast('导出任务失败：' + String(errorMessage(e)));
            }
            finally {
                mutationBusy.current = false;
                setBusy(false);
            }
        };
        const action = async (action: string, jobId: string) => {
            if (mutationBusy.current)
                return;
            mutationBusy.current = true;
            setBusy(true);
            try {
                await jsonFetch('/api/roleplay/jobs', {
                    method: 'POST',
                    headers: {
                        'content-type': 'application/json'
                    },
                    body: JSON.stringify({
                        sessionId, action, jobId
                    })
                });
                await refresh();
                toast(action === 'cancel' ? '任务已取消' : '任务已重试');
            }
            catch (e) {
                toast('任务操作失败：' + String(errorMessage(e)));
            }
            finally {
                mutationBusy.current = false;
                setBusy(false);
            }
        };
        const kindLabels: Record<string, string> = {
            memory: '记忆与场景整理',
            'card-import': '读取角色卡',
            'card-export': '导出角色卡',
            'card-convert': '转化为原生卡',
            status: '状态栏更新',
            decision: '决策建议',
            'novel-export': '导出完整小说'
        };
        const statusLabels: Record<string, string> = {
            queued: '排队中',
            running: '处理中',
            'waiting-main': '等待主模型',
            failed: '失败',
            cancelled: '已取消',
            stale: '分支已变化',
            completed: '已完成'
        };
        const canCancel = (status: string) => ['queued', 'running', 'waiting-main'].includes(status);
        const canRetry = (status: string) => ['failed', 'cancelled'].includes(status);
        const routeText = (job: ExportJob) => {
            if(job.execution==='deterministic')return job.kind==='novel-export'?'剧情原文 Markdown 导出':'程序合并原生设定';
            const route = job.actualRoute;
            const model = route?.provider
                && route?.model ? `${route.provider}/${route.model}${route.reasoningEffort ? ` · ${route.reasoningEffort}` : ''}` : '';
            return model ? `${job.execution === 'inline' ? '当前循环' : '专用模型'}：${model}` : (job.execution === 'inline' ? '当前循环' : '专用模型');
        };
        const exportKinds = new Set(['card-export','card-convert', 'novel-export']);
        const topJobs = jobs.filter(job => !job.parentJobId && exportKinds.has(job.kind));
        const exportJobIds = new Set(topJobs.map(job => job.id));
        const childJobs = jobs.filter(job => job.parentJobId && exportJobIds.has(job.parentJobId)), [showSteps, setShowSteps] = React.useState(false);
        const childrenByParent = new Map<string, ExportJob[]>();
        if (showSteps)
            for (const child of childJobs) {
                const siblings = childrenByParent.get(child.parentJobId!) ?? [];
                siblings.push(child);
                childrenByParent.set(child.parentJobId!, siblings);
            }
        const visibleJobs = showSteps ? topJobs.flatMap(job => [job, ...childrenByParent.get(job.id) ?? []]) : topJobs;
        const renderJob = (job: ExportJob) => React.createElement('div', {
            className: job.parentJobId ? 'dsh-rp-item dsh-rp-job-step' : 'dsh-rp-item', key: job.id
        },
             `${job.parentJobId ? '└─ ' : ''}${kindLabels[job.kind]
            ?? '任务'} · ${statusLabels[job.status]
            ?? '处理中'}`,
             ['queued','running','waiting-main'].includes(job.status)&&job.progress?.message ? React.createElement('p',{role:'status'},job.progress.message):null,
             canCancel(job.status)?React.createElement('progress',{'aria-label':'任务处理中'}):null,
             job.createdAt?React.createElement('small',null,`已用时 ${Math.max(0,Math.floor(((['queued','running','waiting-main'].includes(job.status)?Date.now():job.completedAt??job.updatedAt??job.createdAt)-job.createdAt)/1000))} 秒`):null,
             React.createElement('div',
             {
            className: 'dsh-rp-muted'
        }, routeText(job)), job.error ? React.createElement('div', {
            className: 'dsh-rp-error'
        }, String(job.error).slice(0, 500)) : null, job.status === 'stale' ? React.createElement('div', {
            className: 'dsh-rp-muted'
        }, '当前分支已变化，请重新导出') : null, React.createElement('div', {
            className: 'dsh-rp-row'
        }, job.status === 'completed' && job.resourceId ? React.createElement('a', {
            className: 'dsh-rp-btn',
            href: `/api/roleplay/download?sessionId=${encodeURIComponent(sessionId)}&resourceId=${encodeURIComponent(job.resourceId)}`
        }, '下载文件') : null, canRetry(job.status) ? React.createElement('button', {
            className: 'dsh-rp-btn', disabled: busy, onClick: () => action('retry', job.id)
        }, '重试') : null, canCancel(job.status) ? React.createElement('button', {
            className: 'dsh-rp-btn', disabled: busy, onClick: () => action('cancel', job.id)
        }, '取消') : null));
        return React.createElement('div', {
            className: 'dsh-rp-panel'
        }, React.createElement('h4', null, '导出'), React.createElement('div', {
            className: 'dsh-rp-row'
        }, React.createElement('a', {
            className:'dsh-rp-btn',href:`/api/roleplay/card-source?sessionId=${encodeURIComponent(sessionId)}`
        },originalSourceKind==='uploaded-original'?'下载上传原件'
            :originalSourceKind==='authored-document'?'导出作者文档':'导出源文档'),React.createElement('button', {
            className: 'dsh-rp-btn', disabled: busy, onClick: () => start('card-export')
        }, '导出 NextTavern 原生卡'), React.createElement('button', {
            className: 'dsh-rp-btn', disabled: busy, onClick: () => start('novel-export')
        }, '导出小说原文'), childJobs.length ? React.createElement('button', {
            className: 'dsh-rp-btn', onClick: () => setShowSteps(value => !value)
        }, showSteps ? '隐藏处理步骤' : '显示处理步骤') : null),
        React.createElement('p',{className:'dsh-rp-muted'},
          (originalSourceKind==='uploaded-original'?'上传原件保留最初上传的文件名与字节。'
            :originalSourceKind==='authored-document'?'作者文档来自互动写卡，不是上传原件。':'源文档来源尚未确认。')
          +'NextTavern 原生卡是包含当前已保存设定的派生导出；必要时调用模型分类，正文由程序原样拷贝。'),
        React.createElement('details',null,React.createElement('summary',null,'按语义重新编排（使用模型）'),
          React.createElement('p',{className:'dsh-rp-muted'},'仅在需要重新理解杂乱内容并划分章节时使用。'),
          React.createElement('div',{className:'dsh-rp-row'},
            React.createElement('button',{className:'dsh-rp-btn',disabled:busy,
              onClick:()=>start('card-export','organized')},'重新编排角色卡 Markdown'),
            React.createElement('button',{className:'dsh-rp-btn',disabled:busy,
              onClick:()=>start('novel-export','organized')},'重新编排小说章节'))),visibleJobs.map(renderJob));
    }
    return {
        ModelPanel, CardImportPanel, ResourcesPanel, ExportPanel,AdvancedPanel
    };
}
