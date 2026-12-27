import type * as ReactAPI from 'react';
import type { StateReply, StateView } from './state-store.js';
import type { MaintenanceJob } from './session-actions.js';
import type { BackgroundNotesJob } from '../core/roleplay-job-routes-types.js';
import {
    createRefreshScheduler,
    updatePanelDraft,
    markPanelDraftFields,
    settlePanelDraftFields,
    buildRulesSaveBody,
    buildCustomRulesSaveBody,
} from './panel-state.js';
import type { PanelDraft } from './panel-state.js';
import {createTavernLoreEditorPanelV1} from './tavern-lore-editor.js';
import {createWorldbookLibraryPanelV1, hasWorldbookLibraryRecoveryV1} from './worldbook-library.js';
const errorMessage = (error: unknown) => error && typeof error === 'object' && 'message' in error ? error.message : error;
interface RecordVersions extends Record<string, unknown> {
    cards?: Record<string, unknown>;
    worldbook?: Record<string, unknown>;
}
interface WorldbookEntry {
    id: string;
    name?: string;
    kind?: string;
    content?: string;
    keywords?: string[];
    priority?: number;
    tokenBudget?: number;
    alwaysOn?: boolean;
    locked?: boolean;
    enabled?: boolean;
}
interface CardEntry {
    id: string;
    name?: string;
    kind?: string;
    content?: string;
    locked?: boolean;
    version?: number;
}
interface WorldbookForm {
    id: string;
    name?: string;
    kind?: string;
    content?: string;
    keywords: string;
    priority: number | string;
    token_budget: number | string;
    always_on: boolean;
    locked: boolean;
}
interface CardForm {
    card_id: string;
    name?: string;
    kind?: string;
    content?: string;
    locked: boolean;
}
interface AuthorDraft extends PanelDraft {
    form?: WorldbookForm | CardForm;
    values?: Record<string, number | null>;
}
interface WorldbookBudgetStats {
    current: {books: number; entries: number; tokens: number} | null;
    last: {
        turn: number;
        requested: {entries: number; tokens: number | null};
        sent: {entries: number; tokens: number};
        budgetTokens: number;
    } | null;
}
interface WorldbookBudget {
    budgetTokens: number;
    defaultTokens: number;
    maxTokens: number;
    revision: number;
    stats?: WorldbookBudgetStats;
    statsError?: string;
}
interface MemoryPolicy {
    defaults: Record<string, number>;
    global: {
        settings: Record<string, number | null>;
        revision: unknown;
    };
    session: {
        settings: Record<string, number | null>;
        revision: unknown;
    };
}
export interface AuthorState extends StateReply {
    recordVersions?: RecordVersions;
    directorNotes?: {
        text?: string;
        sourceEntryCount?: number;
        pendingEntries?: number;
    } | null;
    memory?: {
        summary?: string;
        lockedFacts?: (string | {
            text: string;
        })[];
        deltas?: {
            evidenceSeq?: number;
            status?: string;
            summary?: string;
        }[];
    };
    worldbook?: WorldbookEntry[];
    cards?: CardEntry[];
    rules?: {
        core?: string;
        coreOrigin?: 'legacy-projection'|'independent-author'|'legacy-edited-unsplit';
        plot?: string;
        style?: string;
        narrative?: string;
        reply?: string;
        beauty?: {
            regexRules?: unknown[];
            css?: string;
            js?: string;
        };
    };
    statusSpec?: {
        text?: string;
    };
    opening?: {
        text?: string;
    };
}
// The server orders entries by unique table key. The version map covers
// every key, including disabled entries, so additions and removals also matter.
function sameWorldbook(previous: AuthorState, current: AuthorState): boolean {
    const before = previous.recordVersions?.worldbook;
    const after = current.recordVersions?.worldbook;
    if (!before || !after) return false;
    const ids = Object.keys(before);
    return ids.length === Object.keys(after).length && ids.every(id => before[id] === after[id]);
}

interface PanelProps {
    scope?: {
        sessionId: string;
    };
    visible?: boolean;
    retrievalControls?: ReactAPI.ReactNode;
}
interface ShellProps {
    title: string;
    children?: ReactAPI.ReactNode;
    visible?: boolean;
    sessionId?: string;
    error?: unknown;
    loading?: boolean;
    refresh(): void;
    extra?: ReactAPI.ReactNode;
}
interface AuthorDependencies {
    React: typeof ReactAPI;
    sessionDrafts: Map<string, AuthorDraft>;
    fetchState(id: string, force?: boolean, view?: StateView): Promise<AuthorState>;
    invalidateState(id: string | undefined): void;
    saveState(body: Record<string, unknown>, view: StateView): Promise<AuthorState & {
        recordVersions: RecordVersions;
    }>;
    runMaintenance(id: string | undefined, action: 'notes'): Promise<MaintenanceJob>;
    jsonFetch<T>(url: string, init?: RequestInit): Promise<T>;
    toast(text: string): void;
}
export function createAuthorPanels({ React, sessionDrafts, fetchState, invalidateState, saveState, runMaintenance, jsonFetch, toast }: AuthorDependencies) {
    const TavernLoreEditorPanel=createTavernLoreEditorPanelV1({React,jsonFetch,toast});
    const WorldbookLibraryPanel=createWorldbookLibraryPanelV1({React,jsonFetch,storage:()=>globalThis.sessionStorage});
    const btn = (
        label: ReactAPI.ReactNode,
        onClick: ReactAPI.MouseEventHandler<HTMLButtonElement>,
        extra: ReactAPI.ButtonHTMLAttributes<HTMLButtonElement> & ReactAPI.Attributes = {}
    ) => React.createElement('button', {
        type: 'button', className: 'dsh-rp-btn', onClick, ...extra
    }, label);
    const useRoleplayState = (sessionId: string | undefined, visible: boolean | undefined, view: StateView = 'display') => {
        const [data, setData] = React.useState<AuthorState | null>(null);
        const [error, setError] = React.useState<unknown>(null);
        const [loading, setLoading] = React.useState(false);
        const [rev, setRev] = React.useState(0);
        const loadedSession = React.useRef(sessionId);
        React.useEffect(() => {
            if (!visible || !sessionId)
                return;
            let alive = true;
            if (loadedSession.current !== sessionId) {
                loadedSession.current = sessionId;
                setData(null);
                setError(null);
            }
            setLoading(true);
            const page = globalThis.document;
            let previous = view === 'full' && data?.sessionId === sessionId && data.worldbook ? data : undefined;
            let timer: ReturnType<typeof setInterval> | undefined;
            // Resuming during an older read needs a fresh cut once that request
            // settles. A concurrent forced fetch would join the pre-hide read.
            let refreshOnResume = rev > 0;
            const scheduler = createRefreshScheduler(async () => {
                if (!alive || page?.hidden) return;
                const force = refreshOnResume;
                refreshOnResume = false;
                try {
                    const retained = previous;
                    let next = await fetchState(sessionId, force, retained ? 'display' : view);
                    if (!alive || refreshOnResume) return;
                    // A poll already brings the authoritative entry revisions. Reuse the
                    // displayed rows only for that same book. Changes need one full cut.
                    if (retained && next.ok && next.sessionId === sessionId && !next.worldbook) {
                        if (sameWorldbook(retained, next)) next = {...next, worldbook: retained.worldbook};
                        else next = await fetchState(sessionId, false, 'full');
                        if (!alive || refreshOnResume) return;
                    }
                    if (next.sessionId !== sessionId) {
                        setError('会话数据与当前选择不一致，请重新加载');
                        return;
                    }
                    previous = view === 'full' && next.worldbook ? next : undefined;
                    setData(next);
                    setError(next.ok ? null : (next.error ?? '会话不存在或非角色扮演会话'));
                } catch (error) {
                    if (alive && !refreshOnResume) setError(String(errorMessage(error)));
                } finally {
                    if (alive && !refreshOnResume) setLoading(false);
                }
            });
            const schedule = () => {
                clearInterval(timer);
                if (page?.hidden) return;
                scheduler.request();
                timer = setInterval(scheduler.request, 10000);
            };
            const resume = () => {
                refreshOnResume = true;
                schedule();
            };
            schedule();
            page?.addEventListener('visibilitychange', resume);
            return () => {
                alive = false;
                scheduler.close();
                clearInterval(timer);
                page?.removeEventListener('visibilitychange', resume);
            };
        }, [sessionId, visible, rev, view]);
        // Maintenance already invalidates the shared store on completion.
        const reload = () => setRev((r) => r + 1);
        const refresh = () => {
            invalidateState(sessionId);
            reload();
        };
        const accepted = (saved: AuthorState) => {
            // /set returns the committed panel view. Keep it during invalidation
            // so a failed refresh cannot roll the form back to its pre-save text.
            if (saved.sessionId === sessionId) setData(saved);
            refresh();
        };
        const save = (body: Record<string, unknown>) => saveState(body, view);
        return {data: data?.sessionId === sessionId ? data : null, error, loading, refresh, reload, save, accepted};
    };
    const PanelShell = ({ title, children, visible, sessionId, error, loading, refresh, extra }: ShellProps) => React.createElement('div', {
        className: 'dsh-rp-panel'
    }, React.createElement('div', {
        className: 'dsh-rp-row'
    }, React.createElement('h4', {
        style: {
            margin: 0, flex: 1
        }
    }, title), extra, btn('刷新', refresh)), loading ? React.createElement('div', {
        className: 'dsh-rp-muted', role: 'status'
    }, '加载设定中…') : null, error ? React.createElement('div', {
        className: 'dsh-rp-error', role: 'alert'
    }, `设定加载失败：${error}`, React.createElement('button', {
        type: 'button', className: 'dsh-rp-btn', onClick: refresh
    }, '重新加载')) : null, children);
    // ── 记忆面板 ──
    function MemorySettingsControls({ sessionId, visible, onSaved, retrievalControls }: {
        sessionId?: string;
        visible?: boolean;
        onSaved?(): void;
        retrievalControls?: ReactAPI.ReactNode;
    }) {
        const [scope, setScope] = React.useState<'session' | 'global'>('session'),
            [policyValue, setPolicy] = React.useState<MemoryPolicy | null>(null),
            [values, setValues] = React.useState<Record<string, number | null>>({}),
            [error, setError] = React.useState<string | null>(null),
            [saving, setSaving] = React.useState(false),
            [revision, setRevision] = React.useState(0);
        // Draft values remain local until save so a refresh cannot overwrite unsaved edits.
        const policy = policyValue!;
        const draftKey = `${sessionId}:memory-settings-${scope}`;
        React.useEffect(() => {
            if (!visible || !sessionId)
                return;
            let live = true;
            setPolicy(null);
            setError(null);
            jsonFetch<MemoryPolicy>('/api/roleplay/memory-settings?sessionId=' + encodeURIComponent(sessionId)).then(p => {
                if (!live)
                    return;
                setPolicy(p);
                setValues(sessionDrafts.get(draftKey)?.values ?? p[scope].settings);
            }).catch(e => {
                if (live)
                    setError(String(errorMessage(e)));
            });
            return () => {
                live = false;
            };
        }, [sessionId, scope, visible, revision]);
        const change = (field: string, value: string) => {
            const next = {
                ...values, [field]: value === '' ? null : Number(value)
            };
            setValues(next);
            sessionDrafts.set(draftKey, {
                values: next, expectedRevision: sessionDrafts.get(draftKey)?.expectedRevision ?? policy[scope].revision
            });
        };
        const fields: Array<[
            string,
            string,
            number
        ]> = [
            ['contextWindowTokens', '窗口大小', 1000],
            ['continuityTailTokens', '窗口尾部连续正文保留量', 1000],
            ['autoNotesEveryTurns', '后台笔记更新频率', 1]
        ];
        const legacy: Array<[
            string,
            string,
            number
        ]> = [['targetContextTokens', '超出模型上下文前的兼容整理阈值', 1], ['archiveTokens', '每次兼容归档量', 1]];
        const save = async (reset = false) => {
            if (!policy)
                return;
            const settings = Object.fromEntries(
                [...fields, ...legacy]
                    .filter(([f]) => reset || Object.prototype.hasOwnProperty.call(values, f))
                    .map(([f]) => [f, reset ? null : values[f]])
            );
            for (const [f, , min] of [...fields, ...legacy])
                if (settings[f] != null && (!Number.isSafeInteger(settings[f]) || settings[f] < min)) {
                    setError('请输入有效整数；留空表示继承');
                    return;
                }
            setSaving(true);
            setError(null);
            try {
                const p = await jsonFetch<MemoryPolicy>('/api/roleplay/memory-settings', {
                    method: 'POST',
                    headers: {
                        'content-type': 'application/json'
                    },
                    body: JSON.stringify({
                        sessionId,
                        scope,
                        settings,
                        expectedRevision: sessionDrafts.get(draftKey)?.expectedRevision ?? policy[scope].revision
                    })
                });
                sessionDrafts.delete(draftKey);
                setPolicy(p);
                setValues(p[scope].settings);
                onSaved?.();
                toast(scope === 'global' ? '全局记忆设置已保存' : '会话记忆设置已保存');
            }
            catch (e) {
                setError(String(errorMessage(e)));
                toast('记忆设置保存失败：' + String(errorMessage(e)));
            }
            finally {
                setSaving(false);
            }
        };
        const input = ([field, label, min]: [
            string,
            string,
            number
        ]) => {
            const inherited = scope === 'global' ? policy.defaults[field] : (policy.global.settings[field] ?? policy.defaults[field]);
            return React.createElement('label', {
                key: field, className: 'dsh-rp-field', style: {
                    flex: '1 1 200px', minWidth: 0
                }
            }, label, React.createElement('input', {
                className: 'dsh-rp-input',
                type: 'number',
                min,
                step: 1,
                disabled: saving,
                value: values[field] ?? '',
                placeholder: `继承：${inherited}`,
                onChange: (e: ReactAPI.ChangeEvent<HTMLInputElement>) => change(field, e.target.value)
            }), React.createElement('small', {
                className: 'dsh-rp-muted'
            }, field === 'autoNotesEveryTurns'
                ? `每 ${values[field] ?? inherited} 个正史剧情轮次；重新生成不计数`
                : `${values[field] ?? inherited} tokens${values[field] == null ? ' · 继承' : ''}`));
        };
        return React.createElement('section', {
            'data-roleplay-memory-settings': scope
        }, React.createElement('h4', null, '窗口与后台笔记'), React.createElement('div', {
            className: 'dsh-rp-row', role: 'group', 'aria-label': '记忆设置范围'
        }, (['session', 'global'] as const).map(s => React.createElement('button', {
            key: s,
            type: 'button',
            className: 'dsh-rp-btn' + (scope === s ? ' dsh-rp-primary' : ''),
            'aria-pressed': scope === s,
            disabled: saving,
            onClick: () => setScope(s)
        }, s === 'session' ? '本会话' : '全局默认'))), React.createElement('p', {
            className: 'dsh-rp-muted'
        }, scope === 'session' ? '留空的项目沿用全局设置；仅影响当前会话。' : '作为所有未单独覆盖会话的默认设置。留空恢复软件默认值。'), error ? React.createElement('div', {
            role: 'alert', className: 'dsh-rp-error'
        }, error, React.createElement('button', {
            className: 'dsh-rp-btn', onClick: () => setRevision(v => v + 1)
        }, '重新加载')) : null, policy ? React.createElement(React.Fragment, null, React.createElement('div', {
            className: 'dsh-rp-row', style: {
                alignItems: 'flex-start', flexWrap: 'wrap'
            }
        }, fields.map(input)), React.createElement('p', {
            className: 'dsh-rp-muted'
        }, '窗口即将淘汰旧正文时，会先确认检查点已保存；后台整理频率不取消这道保存关口。'), retrievalControls, React.createElement('details', null, React.createElement('summary', {
            style: {
                cursor: 'pointer', padding: '12px 0'
            }
        }, '高级兼容选项'), React.createElement('p', {
            className: 'dsh-rp-muted'
        }, '旧压缩模式的兼容保护参数，仅用于模型上下文压力兜底；不控制日常硬切窗口和后台笔记频率。'), React.createElement('div', {
            className: 'dsh-rp-row', style: {
                flexWrap: 'wrap'
            }
        }, legacy.map(input))), React.createElement('div', {
            className: 'dsh-rp-row'
        }, React.createElement('button', {
            className: 'dsh-rp-btn dsh-rp-primary', disabled: saving || !sessionDrafts.has(draftKey), onClick: () => save()
        }, saving ? '保存中…' : '保存记忆设置'), React.createElement('button', {
            className: 'dsh-rp-btn', disabled: saving, onClick: () => save(true)
        }, scope === 'session' ? '恢复全局设置' : '恢复默认值'))) : !error ? React.createElement('p', {
            className: 'dsh-rp-muted'
        }, '正在读取记忆设置…') : null);
    }
    function MemoryPanel(props: PanelProps) {
        const { scope, visible } = props;
        const sessionId = scope?.sessionId;
        const state = useRoleplayState(sessionId, visible);
        const {data, loading, error, refresh} = state;
        const record = useRecordEditor(sessionId, state);
        const memory = record('memory');
        const summary = memory.input('summary', data?.directorNotes?.text ?? data?.memory?.summary, 14, {
            placeholder: '尚无导演笔记',
            style: {minHeight: '260px', height: 'clamp(260px, 45vh, 460px)', resize: 'vertical'},
        });
        const [work, setWork] = React.useState<'organize' | 'lookup' | 'retry' | null>(null);
        const [lookup, setLookup] = React.useState<{revision: unknown; job?: BackgroundNotesJob} | null>(null);
        const active = React.useRef(sessionId);
        React.useLayoutEffect(() => {
            active.current = sessionId;
            return () => { active.current = undefined; };
        }, [sessionId]);
        const revision = data?.recordVersions?.memory;
        const latest = lookup?.revision === revision ? lookup : null;
        const batch = latest?.job;
        const disabled = !!work || memory.saving || loading || !data;
        const run = async (action: NonNullable<typeof work>) => {
            if (disabled || !sessionId || active.current !== sessionId) return;
            setWork(action);
            setLookup(null);
            try {
                if (action === 'lookup') {
                    const url = '/api/roleplay/jobs?sessionId=' + encodeURIComponent(sessionId) + '&view=background-notes';
                    const {jobs} = await jsonFetch<{jobs: BackgroundNotesJob[]}>(url, {cache: 'no-store'});
                    if (active.current === sessionId) setLookup({revision, job: jobs[0]});
                    return;
                }
                if (action === 'retry') {
                    if (!batch?.retryable) return;
                    await jsonFetch('/api/roleplay/jobs', {
                        method: 'POST', headers: {'content-type': 'application/json'},
                        body: JSON.stringify({sessionId, action: 'retry', jobId: batch.id})
                    });
                    invalidateState(sessionId);
                    if (active.current !== sessionId) return;
                    state.reload();
                    toast('这批导演笔记已保存');
                    return;
                }
                const job = await runMaintenance(sessionId, 'notes');
                if (active.current !== sessionId) return;
                // An organizer publishes a separate revision. Leave any manual
                // draft at its own base so the user can compare both texts.
                state.reload();
                const result = job.kind === 'notes' ? job.result : undefined;
                if (!result) toast('导演笔记整理已结束');
                else if (result.changed) toast('导演笔记已保存');
                else toast(result.reason === 'no-completed-story' ? '当前分支暂无已完成的剧情' : '导演笔记已是最新状态');
            }
            catch (error) {
                if (active.current !== sessionId) return;
                if (action === 'lookup') toast('暂时无法查看后台笔记任务');
                else if (action === 'retry') {
                    const code = (error as {code?: string})?.code;
                    if (code === 'BACKGROUND_NOTES_RETRY_FAILED' && batch) {
                        setLookup({revision, job: {...batch, failureLabel: String(errorMessage(error))}});
                        toast('这批笔记重试失败，本次请求可能已收费。');
                        return;
                    }
                    refresh();
                    toast(code === 'BACKGROUND_NOTES_SOURCE_CHANGED'
                        ? '这批笔记的来源已变化，请按当前剧情重新整理。'
                        : '未能确认保存结果，请重新查看后台笔记任务。');
                } else toast('记忆整理失败：' + String(errorMessage(error)));
            }
            finally {
                if (active.current === sessionId) setWork(null);
            }
        };
        const {sourceEntryCount, pendingEntries} = data?.directorNotes ?? {};
        const progress = [
            typeof sourceEntryCount === 'number' && `已整理 ${sourceEntryCount} 条`,
            typeof pendingEntries === 'number' && `待整理 ${pendingEntries} 条`
        ].filter(Boolean).join(' · ');
        const failed = batch?.status === 'failed';
        const taskRow = React.createElement('div', {className: 'dsh-rp-row'},
            progress && React.createElement('span', {className: 'dsh-rp-muted'}, progress),
            btn(work === 'lookup' ? '查询中…' : '查看后台笔记任务', () => run('lookup'), {disabled}),
            latest && React.createElement('span', {role: 'status', className: failed ? 'dsh-rp-error' : 'dsh-rp-muted'},
                batch ? `最近一批（${batch.entries} 条）` : '暂无已结束的后台笔记任务',
                batch && (failed ? `整理失败，${batch.failureLabel}` : '已生成'),
                batch && !batch.retryable && '。这批笔记已覆盖或暂时无法恢复。'),
            batch?.retryable && btn(failed ? '仅重试这批（可能收费）' : '恢复已生成结果', () => run('retry'), {disabled}),
            work === 'retry' && React.createElement('span', {role: 'status'}, '正在处理这批笔记…'));
        const facts = data?.memory?.lockedFacts ?? [];
        const deltas = data?.memory?.deltas ?? [];
        return React.createElement(PanelShell, {
            title: '记忆',
            visible,
            sessionId,
            error,
            refresh,
            loading,
            extra: btn(work === 'organize' ? '整理中…' : '立即整理', () => run('organize'), {disabled}),
        }, taskRow, summary.node, memory.submit('保存总结', [summary], () =>
            ({summary: summary.value, directorNotes: true}), '记忆已保存', !!work),
        React.createElement('h4', null, '锁定事实（压缩时永不被改写）'), facts.length
            ? facts.map((f, i) => React.createElement('div', {
                key: i, className: 'dsh-rp-item'
            }, typeof f === 'string' ? f : f.text))
            : React.createElement('div', {
                className: 'dsh-rp-muted'
            }, '（无；/memory lock <事实> 或角色卡锁定）'), React.createElement(MemorySettingsControls, {
            sessionId, visible, onSaved: refresh, retrievalControls: props.retrievalControls
        }), React.createElement('h4', null, '最近增量（' + deltas.length + ' 条）'), deltas.slice(-12).reverse().map((d, i) => React.createElement('div', {
            key: i, className: 'dsh-rp-item'
        }, React.createElement('div', {
            className: 'dsh-rp-muted'
        }, 'seq ' + d.evidenceSeq + ' · ' + (d.status ?? '')), d.summary)));
    }
    function WorldbookBudgetPanel({sessionId}: {sessionId?: string}) {
        const endpoint = '/api/roleplay/worldbook-budget';
        const [settings, setSettings] = React.useState<WorldbookBudget>();
        const [usage, setUsage] = React.useState<Pick<WorldbookBudget, 'stats' | 'statsError'>>({});
        const [draft, setDraft] = React.useState<string | null>(null);
        const [loading, setLoading] = React.useState(true);
        const [saving, setSaving] = React.useState(false);
        const [error, setError] = React.useState('');
        const input = draft ?? settings?.budgetTokens.toString() ?? '';
        const load = async (signal?: AbortSignal) => {
            setError('');
            setLoading(true);
            try {
                const url = sessionId ? `${endpoint}?sessionId=${encodeURIComponent(sessionId)}` : endpoint;
                const next = await jsonFetch<WorldbookBudget>(url, {signal});
                if (signal?.aborted) return;
                setSettings(next);
                setUsage({stats: next.stats, statsError: next.statsError});
            } catch (e) {
                if (!signal?.aborted) setError(String(errorMessage(e)));
            } finally {
                if (!signal?.aborted) setLoading(false);
            }
        };
        React.useEffect(() => {
            const controller = new AbortController();
            void load(controller.signal);
            return () => controller.abort();
        }, [sessionId]);
        const save = async (budgetTokens: number | null) => {
            if (!settings) return;
            setError('');
            setSaving(true);
            try {
                setSettings(await jsonFetch<WorldbookBudget>(endpoint, {method: 'POST',
                    headers: {'Content-Type': 'application/json'},
                    body: JSON.stringify({budgetTokens, expectedRevision: settings.revision})}));
                setDraft(null);
                if (sessionId) invalidateState(sessionId);
                toast('全局世界书预算已保存');
            } catch (e) {
                setError(String(errorMessage(e)));
            } finally {
                setSaving(false);
            }
        };
        const h = React.createElement;
        const disabled = loading || saving || !settings;
        const format = (number: number) => number.toLocaleString('zh-CN');
        const {stats, statsError} = usage;
        const last = stats?.last;
        const ratio = last && last.budgetTokens > 0 ? last.sent.tokens / last.budgetTokens : null;
        const percent = ratio === null ? undefined : ratio.toLocaleString('zh-CN', {
            style: 'percent', maximumFractionDigits: 1
        });
        const metric = (label: string, row: {entries: number; tokens: number | null} | null | undefined,
            detail?: string) => h('div', {className: 'dsh-rp-worldbook-budget-metric'}, h('dt', null, label),
            h('dd', null, row ? h(React.Fragment, null, h('strong', null, `${format(row.entries)} 条`),
                h('span', {className: 'dsh-rp-muted'}, row.tokens === null ? 'token 暂无数据' : `约 ${format(row.tokens)} token`))
                : h('span', {className: 'dsh-rp-muted'}, '暂无数据'),
                detail && h('span', {className: 'dsh-rp-muted'}, detail)));
        const settingsForm = h('form', {className: 'dsh-rp-item dsh-rp-worldbook-budget', onSubmit: (event: ReactAPI.FormEvent) => {
            event.preventDefault();
            void save(Number(input));
        }}, h('h4', null, '全局世界书预算'),
        h('p', {className: 'dsh-rp-muted', id: 'dsh-rp-worldbook-budget-help'},
            '限制每次生成自动注入的世界书条目总量。保存后对所有对话的后续生成生效。'),
        h('label', {className: 'dsh-rp-worldbook-budget-field'}, '预算（token）',
            h('input', {className: 'dsh-rp-input', type: 'number', inputMode: 'numeric', required: true,
                min: 1, max: settings?.maxTokens, step: 1, value: input, disabled,
                'aria-describedby': 'dsh-rp-worldbook-budget-help',
                onChange: (e: ReactAPI.ChangeEvent<HTMLInputElement>) => setDraft(e.target.value)})),
        settings && h('p', {className: 'dsh-rp-muted'},
            `当前全局 ${format(settings.budgetTokens)} token · 默认 ${format(settings.defaultTokens)} token`),
        error && h('p', {role: 'alert', className: 'dsh-rp-error'}, error),
        h('div', {className: 'dsh-rp-row'},
            h('button', {className: 'dsh-rp-btn dsh-rp-primary', type: 'submit', disabled},
                saving ? '保存中…' : '保存预算'),
            btn('恢复默认', () => save(null), {disabled})));
        return h('div', {className: 'dsh-rp-worldbook-budget-grid'},
            h('section', {className: 'dsh-rp-item dsh-rp-worldbook-budget', 'aria-label': '当前对话的世界书用量',
                'aria-busy': loading},
                h('div', {className: 'dsh-rp-item-head'}, h('h4', null, '当前对话的世界书用量'),
                    btn('刷新用量', () => load(), {disabled: loading || saving})),
                loading && h('p', {role: 'status', className: 'dsh-rp-muted'}, '正在读取世界书预算与用量…'),
                statsError && h('p', {role: 'alert', className: 'dsh-rp-error'}, statsError),
                (stats || !statsError) && h('dl', {className: 'dsh-rp-worldbook-budget-metrics'},
                    metric('当前激活世界书', stats?.current,
                        stats?.current ? `共 ${format(stats.current.books)} 本，含额外绑定的世界书` : undefined),
                    metric('上一轮按激活规则拟发送', last?.requested),
                    metric('上一轮实际发送', last?.sent),
                    h('div', {className: 'dsh-rp-worldbook-budget-metric'},
                        h('dt', null, '上一轮实际发送占预算'),
                        h('dd', null, ratio !== null && last ? h(React.Fragment, null,
                            h('strong', null, percent),
                            h('progress', {max: 1, value: Math.min(ratio, 1), 'aria-label': '上一轮实际发送占预算',
                                'aria-valuetext': percent}),
                            h('span', {className: 'dsh-rp-muted'}, `当轮预算 ${format(last.budgetTokens)} token`))
                            : h('span', {className: 'dsh-rp-muted'}, '暂无数据')))),
                (stats || !statsError) && h('p', {className: 'dsh-rp-muted'}, last ? `上一轮记录来自第 ${format(last.turn)} 轮剧情。`
                    : '暂无可统计的剧情轮次。',
                    ' 实际发送量按可归因的自动注入统计。token 为估算，超预算的候选条目可能按源文估算。')),
            settingsForm);
    }
    // ── 世界书面板 ──
    function WorldbookPanel(props: PanelProps) {
        const { scope, visible } = props;
        const sessionId = scope?.sessionId;
        const [loreRefresh, setLoreRefresh] = React.useState(0);
        const scrollPanel = React.useRef<HTMLElement>(null);
        const [worldbookView, setWorldbookView] = React.useState<{
            sessionId: string | undefined;
            kind: 'supplemental' | 'structured' | 'library' | 'budget';
            visitedLibrary: boolean;
            visitedStructured: boolean;
        }>(() => {
            const recovering = !!sessionId && hasWorldbookLibraryRecoveryV1(sessionId);
            return {sessionId, kind: recovering ? 'library' : 'supplemental', visitedLibrary: recovering, visitedStructured: false};
        });
        // The manager keys panels by Session. This render guard also hides the
        // previous editor before effects if another caller keeps the panel mounted.
        const view = worldbookView.sessionId === sessionId ? worldbookView.kind : 'supplemental';
        const { data, error, loading, refresh, accepted, save: saveBook } = useRoleplayState(sessionId, view === 'supplemental' && visible, 'full');
        const [editing, setEditing] = React.useState<WorldbookEntry | WorldbookForm | 'new' | null>(null);
        const [formValue, setFormState] = React.useState<WorldbookForm | null>(null);
        // Editing and form are initialized together before these controls mount.
        const form = formValue!;
        const [saving, setSaving] = React.useState(false);
        const setForm = (next: WorldbookForm) => {
            setFormState(next);
            const prior = sessionDrafts.get(sessionId + ':worldbook');
            updatePanelDraft(sessionDrafts, sessionId, 'worldbook', {
                form: next,
                dirty: true,
                baseVersion: prior?.dirty ? prior.baseVersion : data?.recordVersions?.worldbook?.[next?.id] ?? 'missing'
            });
        };
        const rememberForm = setForm;
        React.useEffect(() => {
            const draft = sessionDrafts.get(`${sessionId}:worldbook`);
            if (draft?.dirty && draft.form) {
                setFormState(draft.form as WorldbookForm);
                setEditing(draft.form as WorldbookForm);
            }
        }, [sessionId]);
        const entries = data?.worldbook;
        const startEdit = (entry: WorldbookEntry | 'new') => {
            rememberForm(entry === 'new'
                ? {
                    id: '',
                    name: '',
                    kind: 'place',
                    content: '',
                    keywords: '',
                    priority: 0,
                    token_budget: 400,
                    always_on: false,
                    locked: false
                }
                : {
                    id: entry.id,
                    name: entry.name,
                    kind: entry.kind,
                    content: entry.content,
                    keywords: (entry.keywords ?? []).join('、'),
                    priority: entry.priority ?? 0,
                    token_budget: entry.tokenBudget ?? 400,
                    always_on: entry.alwaysOn === true,
                    locked: entry.locked === true,
                });
            setEditing(entry);
        };
        const save = async () => {
            setSaving(true);
            const draftAtSubmit = sessionDrafts.get(sessionId + ':worldbook');
            try {
                const updated = await saveBook({
                    sessionId,
                    kind: 'worldbook',
                    id: String(form.id).trim(),
                    name: form.name,
                    entry_kind: form.kind,
                    content: form.content,
                    keywords: String(form.keywords ?? '').split(/[、,\s]+/).filter(Boolean),
                    priority: Number(form.priority) || 0,
                    token_budget: Number(form.token_budget) || 400,
                    always_on: form.always_on === true,
                    locked: form.locked === true,
                    expectedRevision: draftAtSubmit?.baseVersion ?? data?.recordVersions?.worldbook?.[form.id] ?? 'missing',
                });
                toast('世界书条目已保存');
                if (sessionDrafts.get(sessionId + ':worldbook') === draftAtSubmit)
                    sessionDrafts.delete(sessionId + ':worldbook');
                setEditing(null);
                accepted(updated);
            }
            catch (e) {
                toast('保存失败：' + String(errorMessage(e)));
            }
            finally {
                setSaving(false);
            }
        };
        const remove = async (id: string) => {
            try {
                const updated = await saveBook({
                    sessionId, kind: 'worldbook-delete', id,
                    expectedRevision: data?.recordVersions?.worldbook?.[id] ?? 'missing'
                });
                toast('已删除');
                accepted(updated);
            }
            catch (e) {
                toast('删除失败：' + String(errorMessage(e)));
            }
        };
        const field = (label: string, value: string | number | undefined, onChange: (value: string) => void, type = 'text') => React.createElement('label', {
            className: 'dsh-rp-row'
        }, React.createElement('span', {
            className: 'dsh-rp-muted', style: {
                width: '64px'
            }
        }, label), React.createElement('input', {
            className: 'dsh-rp-input',
            type,
            value: value ?? '',
            onChange: (e: ReactAPI.ChangeEvent<HTMLInputElement>) => onChange(e.target.value)
        }));
        if (!visible) return null;
        const modes = React.createElement('div', {
            className: 'dsh-rp-subtabs', role: 'group', 'aria-label': '世界书管理方式'
        }, ([['supplemental', '补充条目'], ['structured', '结构化世界书'], ['library', '世界书库'],
            ['budget', '世界书预算']] as const)
            .map(([kind, label]) => btn(label, () => {
                if (scrollPanel.current) scrollPanel.current.scrollTop = 0;
                setWorldbookView(previous => ({
                    sessionId, kind,
                    visitedLibrary: kind === 'library' || previous.sessionId === sessionId && previous.visitedLibrary,
                    visitedStructured: kind === 'structured' || previous.sessionId === sessionId && previous.visitedStructured
                }));
            }, {
                key: kind, disabled: saving || (!sessionId && kind !== 'budget'), 'aria-pressed': view === kind
            })));
        const library = sessionId && worldbookView.sessionId === sessionId && worldbookView.visitedLibrary
            ? React.createElement('div', {hidden: view !== 'library', key: sessionId},
                React.createElement(WorldbookLibraryPanel, {
                    sessionId, onSaved: () => invalidateState(sessionId), onBindingsSaved: () => setLoreRefresh(value => value + 1)
                }))
            : null;
        const structured = worldbookView.sessionId === sessionId && worldbookView.visitedStructured
            ? React.createElement('div', {hidden: view !== 'structured', key: 'structured:' + sessionId},
                React.createElement(TavernLoreEditorPanel, {scope, visible, refreshVersion: loreRefresh}))
            : null;
        const content=view==='supplemental' ? React.createElement(PanelShell, {
            title: '补充条目与旧记录',
            visible, sessionId, error, loading, refresh,
            extra: btn('＋ 新增', () => startEdit('new'), {
                disabled: saving || loading || !entries || !!editing
            }),
        }, React.createElement('p', {
            className: 'dsh-rp-muted'
        }, '在这里添加补充资料。原卡条目的内容、启用和常驻状态可在「结构化世界书」中编辑。'), editing
            ? React.createElement('fieldset', {
                disabled: saving || loading || !entries, style: {
                    border: 0, padding: 0, margin: 0
                }
            }, React.createElement('div', {
                className: 'dsh-rp-item'
            }, field('id', form.id, (v) => rememberForm({
                ...form, id: v
            })), field('名称', form.name, (v) => rememberForm({
                ...form, name: v
            })), field('类型', form.kind, (v) => rememberForm({
                ...form, kind: v
            })), field('关键词', form.keywords, (v) => rememberForm({
                ...form, keywords: v
            })), React.createElement('textarea', {
                className: 'dsh-rp-textarea',
                value: form.content ?? '',
                onChange: (e: ReactAPI.ChangeEvent<HTMLTextAreaElement>) => rememberForm({
                    ...form, content: e.target.value
                }),
                placeholder: '条目内容（触发时以隐藏上下文注入）'
            }), React.createElement('div', {
                className: 'dsh-rp-row'
            }, field('优先级', form.priority, (v) => rememberForm({
                ...form, priority: v
            }), 'number'), field('token预算', form.token_budget, (v) => rememberForm({
                ...form, token_budget: v
            }), 'number'), React.createElement('label', null, React.createElement('input', {
                type: 'checkbox',
                checked: form.always_on === true,
                onChange: (e: ReactAPI.ChangeEvent<HTMLInputElement>) => rememberForm({
                    ...form, always_on: e.target.checked
                })
            }), '旧卡常驻兼容（建议整理到核心设定）'), React.createElement('span', {
                className: 'dsh-rp-muted'
            }, '新背景资料放核心设定；普通世界书按查询读取。'), React.createElement('label', null, React.createElement('input', {
                type: 'checkbox',
                checked: form.locked === true,
                onChange: (e: ReactAPI.ChangeEvent<HTMLInputElement>) => rememberForm({
                    ...form, locked: e.target.checked
                })
            }), '锁定')), React.createElement('div', {
                className: 'dsh-rp-row'
            }, btn(saving ? '保存中…' : '保存', save), btn('取消', () => {
                sessionDrafts.delete(sessionId + ':worldbook');
                setEditing(null);
            }))))
            : !entries ? null : entries.length
                ? entries.map((e) => React.createElement('div', {
                    key: e.id, className: 'dsh-rp-item'
                }, React.createElement('div', {
                    className: 'dsh-rp-item-head'
                }, React.createElement('span', {
                    className: 'dsh-rp-item-title'
                }, e.name + (e.locked ? ' 🔒' : '')), React.createElement('span', {
                    className: 'dsh-rp-muted'
                }, e.kind + ' · 优先级' + e.priority + (e.alwaysOn ? ' · 常驻' : ''))), React.createElement('div', {
                    className: 'dsh-rp-muted', style: {
                        margin: '2px 0'
                    }
                }, String(e.content ?? '').slice(0, 120)), React.createElement('div', {
                    className: 'dsh-rp-row'
                }, btn('编辑', () => startEdit(e), {disabled: loading}), btn('删除', () => remove(e.id), {disabled: loading}))))
                : React.createElement('div', {
                    className: 'dsh-rp-muted'
                }, '暂无补充条目。点击「＋ 新增」添加。')) : null;
        return React.createElement('section', {
            ref: scrollPanel, className: 'dsh-rp-panel dsh-rp-management-page dsh-rp-worldbook',
            'aria-label': '世界书', tabIndex: 0
        }, React.createElement('h3', {className: 'dsh-rp-management-title'}, '世界书'), modes, library, structured,
            view === 'budget' ? React.createElement(WorldbookBudgetPanel, {sessionId}) : content);
    }
    // ── 角色卡面板 ──
    function CardsPanel(props: PanelProps) {
        const { scope, visible } = props;
        const sessionId = scope?.sessionId;
        const { data, error, loading, refresh, accepted, save: saveCard } = useRoleplayState(sessionId, visible);
        const [editing, setEditing] = React.useState<CardEntry | CardForm | 'new' | null>(null);
        const [formValue, setFormState] = React.useState<CardForm | null>(null);
        // Editing and form are initialized together before these controls mount.
        const form = formValue!;
        const [saving, setSaving] = React.useState(false);
        const setForm = (next: CardForm) => {
            setFormState(next);
            const prior = sessionDrafts.get(sessionId + ':cards');
            updatePanelDraft(sessionDrafts, sessionId, 'cards', {
                form: next,
                dirty: true,
                baseVersion: prior?.dirty ? prior.baseVersion : data?.recordVersions?.cards?.[next?.card_id] ?? 'missing'
            });
        };
        const rememberForm = setForm;
        React.useEffect(() => {
            const draft = sessionDrafts.get(`${sessionId}:cards`);
            if (draft?.dirty && draft.form) {
                setFormState(draft.form as CardForm);
                setEditing(draft.form as CardForm);
            }
        }, [sessionId]);
        const cards = data?.cards;
        const startEdit = (card: CardEntry | 'new') => {
            rememberForm(card === 'new'
                ? {
                    card_id: '', name: '', kind: 'npc', content: '', locked: false
                }
                : {
                    card_id: card.id, name: card.name, kind: card.kind, content: card.content, locked: card.locked === true
                });
            setEditing(card);
        };
        const save = async () => {
            setSaving(true);
            const draftAtSubmit = sessionDrafts.get(sessionId + ':cards');
            try {
                const updated = await saveCard({
                    sessionId,
                    kind: 'card',
                    card_id: String(form.card_id).trim(),
                    name: form.name,
                    card_kind: form.kind,
                    content: form.content,
                    locked: form.locked === true,
                    expectedRevision: draftAtSubmit?.baseVersion ?? data?.recordVersions?.cards?.[form.card_id] ?? 'missing',
                });
                toast('人物设定已保存');
                if (sessionDrafts.get(sessionId + ':cards') === draftAtSubmit)
                    sessionDrafts.delete(sessionId + ':cards');
                setEditing(null);
                accepted(updated);
            }
            catch (e) {
                toast('保存失败：' + String(errorMessage(e)));
            }
            finally {
                setSaving(false);
            }
        };
        const field = (label: string, value: string | undefined, onChange: (value: string) => void) => React.createElement('label', {
            className: 'dsh-rp-row'
        }, React.createElement('span', {
            className: 'dsh-rp-muted', style: {
                width: '64px'
            }
        }, label), React.createElement('input', {
            className: 'dsh-rp-input',
            value: value ?? '',
            onChange: (e: ReactAPI.ChangeEvent<HTMLInputElement>) => onChange(e.target.value)
        }));
        return React.createElement(PanelShell, {
            title: '人物设定',
            visible, sessionId, error, loading, refresh,
            extra: btn('＋ 新增人物', () => startEdit('new'), {
                disabled: saving || loading || !cards || !!editing
            }),
        }, editing
            ? React.createElement('fieldset', {
                disabled: saving || loading || !cards, style: {
                    border: 0, padding: 0, margin: 0
                }
            }, React.createElement('div', {
                className: 'dsh-rp-item'
            }, field('card_id', form.card_id, (v) => rememberForm({
                ...form, card_id: v
            })), field('名称', form.name, (v) => rememberForm({
                ...form, name: v
            })), React.createElement('label', {
                className: 'dsh-rp-row'
            }, React.createElement('span', {
                className: 'dsh-rp-muted', style: {
                    width: '64px'
                }
            }, '类型'), React.createElement('select', {
                className: 'dsh-rp-input',
                value: form.kind,
                onChange: (e: ReactAPI.ChangeEvent<HTMLSelectElement>) => rememberForm({
                    ...form, kind: e.target.value
                })
            }, React.createElement('option', {
                value: 'user'
            }, 'user（玩家角色）'), React.createElement('option', {
                value: 'npc'
            }, 'npc'), React.createElement('option', {
                value: 'other'
            }, 'other'))), React.createElement('textarea', {
                className: 'dsh-rp-textarea',
                value: form.content ?? '',
                onChange: (e: ReactAPI.ChangeEvent<HTMLTextAreaElement>) => rememberForm({
                    ...form, content: e.target.value
                }),
                placeholder: '人设正文（性格/口吻/动机/秘密/外貌/能力/价值底线）'
            }), React.createElement('label', null, React.createElement('input', {
                type: 'checkbox',
                checked: form.locked === true,
                onChange: (e: ReactAPI.ChangeEvent<HTMLInputElement>) => rememberForm({
                    ...form, locked: e.target.checked
                })
            }), ' 锁定事实（压缩时永不被改写）'), React.createElement('div', {
                className: 'dsh-rp-row'
            }, btn(saving ? '保存中…' : '保存', save), btn('取消', () => {
                sessionDrafts.delete(sessionId + ':cards');
                setEditing(null);
            }))))
            : !cards ? null : cards.length
                ? cards.map((c) => React.createElement('div', {
                    key: c.id, className: 'dsh-rp-item'
                }, React.createElement('div', {
                    className: 'dsh-rp-item-head'
                }, React.createElement('span', {
                    className: 'dsh-rp-item-title'
                }, c.name + (c.locked ? ' 🔒' : '')), React.createElement('span', {
                    className: 'dsh-rp-muted'
                }, c.kind + ' · v' + c.version)), React.createElement('div', {
                    className: 'dsh-rp-muted', style: {
                        margin: '2px 0'
                    }
                }, String(c.content ?? '').slice(0, 120)), React.createElement('div', {
                    className: 'dsh-rp-row'
                }, btn('编辑', () => startEdit(c), {disabled: loading}))))
                : React.createElement('div', {
                    className: 'dsh-rp-muted'
                }, '（暂无人物设定；点击「＋ 新增人物」或让 AI 用 rp_card_set 写入）'));
    }
    // Tabs share a rules record. Reviewing one field must not authorize an
    // older draft in another tab, even when both will write the same record.
    function useRecordEditor(sessionId: string | undefined, state: ReturnType<typeof useRoleplayState>) {
        const {data, loading, accepted} = state;
        const [, edited] = React.useState(0);
        const [saving, setSaving] = React.useState(false);
        const h = React.createElement;
        return function record(kind: 'rules' | 'status' | 'opening' | 'memory') {
            const tab = 'settings:' + kind;
            const key = `${sessionId}:${tab}`;
            const draft = sessionDrafts.get(key);
            const revision = data?.recordVersions?.[kind] ?? 'missing';

            function input(field: string, stored: string | undefined, rows: number,
                appearance?: Pick<ReactAPI.TextareaHTMLAttributes<HTMLTextAreaElement>, 'placeholder' | 'style'>) {
                const pending = draft?.[field];
                const value = typeof pending === 'string' ? pending : stored ?? '';
                const conflict = !!data && pending !== undefined && draft?.baseVersions?.[field] !== revision;
                const edit = (text: string, reviewed = false) => {
                    const next = markPanelDraftFields(sessionDrafts, sessionId, tab, {[field]: text});
                    if (pending === undefined || reviewed)
                        next.baseVersions = {...next.baseVersions, [field]: revision};
                    edited(n => n + 1);
                };
                const node = h(React.Fragment, null,
                    h('textarea', {
                        className: 'dsh-rp-textarea', value, disabled: loading || !data,
                        style: {minHeight: rows * 20 + 'px'}, ...appearance,
                        onChange: (event: ReactAPI.ChangeEvent<HTMLTextAreaElement>) => edit(event.target.value)
                    }),
                    conflict && h('div', {className: 'dsh-rp-item', role: 'alert'},
                        h('p', null, kind === 'memory' ? '导演笔记' : '设定',
                            '已在别处更新。上方保留了你的草稿，请对照下方最新内容合并后再保存。'),
                        h('pre', {style: {whiteSpace: 'pre-wrap', overflowWrap: 'anywhere'}}, stored || '（空）'),
                        btn('保留草稿，按此版本继续编辑', () => edit(value, true), {disabled: saving || loading})));
                return {field, value, conflict, node};
            }

            function submit(label: string, inputs: ReturnType<typeof input>[],
                build: () => Record<string, unknown> | undefined, message: string, busy = false) {
                const disabled = busy || saving || loading || !data || inputs.some(item => item.conflict);
                const save = async () => {
                    if (disabled) return;
                    const body = build();
                    if (!body) return;
                    const fields = inputs.map(item => item.field);
                    // An untouched field may receive its first edit while the POST is in flight.
                    const submitted = Object.fromEntries(fields.map(field => [field, draft?.fieldSeqs?.[field] ?? 0]));
                    setSaving(true);
                    try {
                        const updated = await state.save({sessionId, ...body, kind, expectedRevision: revision});
                        // Only drafts at the submitted revision follow our own partial write.
                        const bases = sessionDrafts.get(key)?.baseVersions;
                        const advanced = Object.fromEntries(Object.entries(bases ?? {})
                            .filter(([, base]) => base === revision)
                            .map(([field]) => [field, updated.recordVersions[kind]]));
                        settlePanelDraftFields(sessionDrafts, sessionId, tab, fields, advanced, submitted);
                        toast(message);
                        accepted(updated);
                    } catch (error) {
                        toast('保存失败：' + String(errorMessage(error)));
                    } finally {
                        setSaving(false);
                    }
                };
                return h('div', {className: 'dsh-rp-row'}, btn(saving ? '保存中…' : label, save, {disabled}));
            }
            return {input, submit, saving};
        };
    }

    function RuleSlicePanel({ scope, visible, field, title, guidance, rows }: PanelProps & {
        field: 'core' | 'plot' | 'styleKw';
        title: string;
        guidance: string;
        rows: number;
    }) {
        const sessionId = scope?.sessionId;
        const view = field === 'core' ? 'full' : 'display';
        const state = useRoleplayState(sessionId, visible, view);
        const {data, error, loading, refresh} = state;
        const record = useRecordEditor(sessionId, state);
        const rules = record('rules');
        const entry = rules.input(field, data?.rules?.[field === 'styleKw' ? 'style' : field], rows);
        const legacyEntries = field === 'core' ? data?.worldbook?.filter(entry => entry.enabled !== false && entry.alwaysOn === true) ?? [] : [];
        return React.createElement(PanelShell, {
            title, visible, sessionId, error, loading, refresh
        }, React.createElement('p',null,guidance),
        field==='core'&&data?.rules?.coreOrigin==='legacy-edited-unsplit'
          ?React.createElement('p',{className:'dsh-rp-muted'},
            '这份旧核心正文曾整段修改，尚未分离世界书内容；此处保存会将全文作为独立核心设定。'):null,
        entry.node,
             legacyEntries.length ? React.createElement('details',
             null,
             React.createElement('summary',
             null,
             `核心设定·旧卡常驻标记兼容投影（${legacyEntries.length}）`),
             React.createElement('p',
             {
            className: 'dsh-rp-muted'
        }, '原件未改写、可在世界书管理旧记录。以下为只读全文；不会自动迁移、删除或修改数据。'), legacyEntries.map(entry => React.createElement('div', {
            key: entry.id, className: 'dsh-rp-item'
        }, React.createElement('div', {
            className: 'dsh-rp-item-title'
        }, entry.name || entry.id || '未命名条目'), React.createElement('pre', {
            style: {
                whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', margin: '8px 0 0'
            }
        }, String(entry.content ?? ''))))) : null,
        rules.submit(`保存${title}`, [entry], () => buildRulesSaveBody(field, entry.value), `${title}已保存`));
    }
    function CoreRulesPanel(props: PanelProps) {
        return React.createElement(RuleSlicePanel, {
            ...props,field:'core',title:'核心设定',rows:10,
            guidance:'独立的世界基础、核心威胁、长期矛盾；常驻世界书条目在世界书编辑器维护。'
        });
    }
    function PlotGuidancePanel(props: PanelProps) {
        return React.createElement(RuleSlicePanel, {
            ...props, field: 'plot', title: '剧情指引', rows: 10, guidance: '路线/条件/可能结局是未发生的作者指引，不是当前剧情事实。'
        });
    }
    function StyleSpecializationPanel(props: PanelProps) {
        return React.createElement(RuleSlicePanel, {
            ...props, field: 'styleKw', title: '文风特化', rows: 10, guidance: '完整保留风格要求和写作示例，示例不视作当前剧情。'
        });
    }
    // ── 自定义规则面板（状态栏 / 叙事规则 / 回复规则 / 初始剧情）──
    function SettingsPanel({ scope, visible }: PanelProps) {
        const sessionId = scope?.sessionId;
        const state = useRoleplayState(sessionId, visible);
        const {data, error, loading, refresh} = state;
        const record = useRecordEditor(sessionId, state);
        const status = record('status'), opening = record('opening'), rules = record('rules');
        const statusText = status.input('statusText', data?.statusSpec?.text, 8);
        const openingText = opening.input('opening', data?.opening?.text, 8);
        const narrative = rules.input('narrative', data?.rules?.narrative, 5);
        const reply = rules.input('reply', data?.rules?.reply, 5);
        const beauty = data?.rules?.beauty;
        const css = rules.input('beautyCss', beauty?.css, 10);
        const js = rules.input('beautyJs', beauty?.js, 6);
        const serialized = React.useMemo(() => JSON.stringify(beauty?.regexRules ?? [], null, 2), [beauty?.regexRules]);
        const patterns = rules.input('beautyRules', serialized, 8);
        const beautyBody = () => {
            let regexRules;
            try {
                regexRules = JSON.parse(patterns.value);
            } catch {
                toast('正则规则不是合法 JSON');
                return;
            }
            if (!Array.isArray(regexRules)) {
                toast('正则规则必须是数组');
                return;
            }
            return {beauty: {regexRules, css: css.value, js: js.value}};
        };
        return React.createElement(PanelShell, {
            title: '自定义规则', visible, sessionId, error, loading, refresh
        },
            React.createElement('h4', null, '状态栏设定（正文后生成状态栏的格式）'),
        statusText.node,
        status.submit('保存状态栏', [statusText], () => ({text: statusText.value}), '状态栏已保存'),
            React.createElement('h4', null, '叙事规则'),
        narrative.node,
            React.createElement('h4', null, '回复规则'),
        reply.node,
        rules.submit('保存规则', [narrative, reply], () => buildCustomRulesSaveBody(narrative.value, reply.value), '规则已保存'),
            React.createElement('h4', null, '初始剧情（仅故事开始时注入一次）'),
        openingText.node,
        opening.submit('保存开场', [openingText], () => ({text: openingText.value}), '开场已保存'),
            React.createElement('h4', null, '排版美化 · 正则规则（阅读视图正文特效；JSON 数组 [{match, replace}]）'),
            React.createElement('p', null,
                '先匹配原文；未命中时匹配 Markdown 渲染后的 HTML。中文双引号规则也兼容正文中的成对直引号，不改写剧情记录。'),
        React.createElement('details', null, React.createElement('summary', null, '查看规则示例'),
            React.createElement('pre', {style: {whiteSpace: 'pre-wrap', overflowWrap: 'anywhere'}},
                '[\n  { "match": "【心理】([\\\\s\\\\S]+?)【/心理】", "replace": "<span class=\\"rp-thought\\">$1</span>" }\n]')),
        patterns.node,
            React.createElement('h4', null, '排版美化 · CSS（选择器自动加 .rp-reader-view 作用域；可覆盖默认奶油纸感主题）'),
        css.node,
            React.createElement('h4', null, '排版美化 · JS（渲染后执行；沙箱参数 root=阅读容器, fill=填入输入框）'),
        js.node,
        rules.submit('保存排版美化', [patterns, css, js], beautyBody, '排版美化已保存')
        );
    }
    return {
        btn,
        PanelShell,
        MemoryPanel,
        WorldbookPanel,
        TavernLoreEditorPanel,
        CardsPanel,
        CoreRulesPanel,
        PlotGuidancePanel,
        StyleSpecializationPanel,
        SettingsPanel
    };
}
