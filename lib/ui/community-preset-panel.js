// Generated from runtime/alpha3/src/ui/community-preset-panel.ts; edit the TypeScript source.
import { COMMUNITY_PRESET_ATTACHMENT_DEFAULTS as attachDefaults, communityRegexOccurrencesV1, communityBetweenOptions, communityPresetControlStateV1, communityPresetParameterValueV1, isAuxiliaryCommunityPrompt, orderedCommunityPresetPrompts } from '../core/community-preset-types.js';
export { communityBetweenOptions } from '../core/community-preset-types.js';
const object = (value) => value && typeof value === 'object' && !Array.isArray(value) ? value : {};
const list = (value) => Array.isArray(value) ? value : [];
const message = (error) => error instanceof Error ? error.message : String(error);
const mutationNotices = {
    import: '社区预设已导入预设库；点击“应用社区预设”后生效',
    'import-plans': '方案包已导入；预览后显式应用',
    select: '社区预设已应用，将用于后续生成',
    inherit: '已沿用全局社区预设',
    copy: '社区预设副本已保存到预设库，尚未应用',
    delete: '社区预设已删除',
    update: '预设库已保存。重新应用后更新当前副本。',
    'save-plan': '当前方案已保存',
    'apply-plans': '所选方案已应用',
};
export function downloadCommunityJson(value, name) {
    downloadCommunityText(JSON.stringify(value, null, 2), name);
}
function downloadCommunityText(text, name) {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = name;
    anchor.click();
    URL.revokeObjectURL(url);
}
const promptOrder = (preset) => orderedCommunityPresetPrompts(preset).map(row => row.identifier);
const orderChanged = (before, after) => before.length !== after.length || before.some((id, index) => id !== after[index]);
function editedPromptFields(prompt, original) {
    if (prompt === original || prompt.readOnly || prompt.configurationOnly)
        return [];
    const changes = {};
    for (const key of ['name', 'role', 'content', 'injectionPosition', 'injectionDepth', 'injectionOrder']) {
        if (prompt[key] !== original[key])
            changes[key] = prompt[key];
    }
    if (prompt.enabled !== original.enabled || prompt.unused !== original.unused)
        changes.enabled = prompt.enabled;
    if (prompt.injectionPosition === 2 && prompt.raw !== original.raw) {
        for (const [key, fallback] of Object.entries(attachDefaults)) {
            const value = prompt.raw[key] === '' ? fallback : prompt.raw[key] ?? fallback;
            if (String(value) !== String(original.raw[key] ?? fallback))
                changes[key] = key === 'attach_index' ? Number(value) : value;
        }
    }
    return Object.keys(changes).length ? [{ identifier: prompt.identifier, ...changes }] : [];
}
/** Keep local edits to surviving prompts. Added prompts and the new
 * order come from the refreshed library. */
function adoptLibraryOrder(draft, latest, order) {
    const prompts = [...latest.prompts], positions = new Map(prompts.map((row, index) => [row.identifier, index]));
    for (const [index, row] of draft.prompts.entries()) {
        const original = draft.base.prompts[index];
        const [edit] = editedPromptFields(row, original);
        if (!edit)
            continue;
        // Placement also changed the switch automatically. Use the refreshed state.
        if (row.unused !== original.unused)
            delete edit.enabled;
        const position = positions.get(row.identifier);
        if (position === undefined || prompts[position].readOnly || prompts[position].configurationOnly) {
            if (Object.keys(edit).length > 1)
                throw Error('有已编辑的条目被移除或改为只读。请先复制草稿内容，再取消编辑并重新打开。');
            continue;
        }
        const current = prompts[position];
        let raw = current.raw;
        for (const key of Object.keys(attachDefaults))
            if (key in edit) {
                raw = { ...raw, [key]: edit[key] };
                delete edit[key];
            }
        prompts[position] = { ...current, ...edit, raw };
    }
    return { base: latest, order, prompts, name: draft.name === draft.base.name ? latest.name : draft.name };
}
function regexSourceSummary(preset) {
    const source = { native: '原生预设', spreset: 'SPreset', legacy: '旧格式', none: '无' }[preset.regexSource];
    if (preset.regexSource !== 'native')
        return { source, conflicts: [] };
    const extensions = preset.extensions ?? object(preset.source.raw.extensions);
    const copies = list(object(object(extensions.SPreset).RegexBinding).regexes);
    if (!copies.length)
        return { source, conflicts: [] };
    const onlyAlternate = [], nextNative = communityRegexOccurrencesV1(preset.regexes);
    const conflicts = copies.flatMap((value, index) => {
        const copy = object(value), rule = typeof copy.id === 'string' && nextNative(copy.id);
        if (!rule) {
            onlyAlternate.push(String(copy.scriptName ?? copy.script_name ?? copy.id ?? `规则 ${index + 1}`));
            return [];
        }
        const fields = [];
        if (rule.findRegex !== (copy.findRegex ?? copy.find_regex ?? ''))
            fields.push('匹配式');
        if (rule.replaceString !== (copy.replaceString ?? copy.replace_string ?? ''))
            fields.push('替换内容');
        const trims = Array.isArray(copy.trimStrings) ? copy.trimStrings : copy.trimStrings ? [copy.trimStrings] : [];
        if (trims.length !== rule.trimStrings.length || trims.some((item, i) => item !== rule.trimStrings[i]))
            fields.push('修剪文本');
        if (rule.disabled !== (copy.disabled === true || copy.enabled === false))
            fields.push('启用状态');
        const placement = (Array.isArray(copy.placement) ? copy.placement : String(copy.placement ?? '').split(/[\s,]+/).filter(Boolean)).map(Number);
        if (placement.some(value => !rule.placement.includes(value)) || rule.placement.some(value => !placement.includes(value)))
            fields.push('运行位置');
        if (rule.minDepth !== (copy.minDepth ?? null) || rule.maxDepth !== (copy.maxDepth ?? null))
            fields.push('深度范围');
        if (rule.substituteRegex !== (copy.substituteRegex ?? 0))
            fields.push('宏替换模式');
        if (rule.markdownOnly !== (copy.markdownOnly === true) || rule.promptOnly !== (copy.promptOnly === true))
            fields.push('生效通道');
        if (rule.runOnEdit !== (copy.runOnEdit === true))
            fields.push('编辑时运行');
        return fields.length ? [`${rule.scriptName || rule.id}（${fields.join('、')}）`] : [];
    });
    return { source, conflicts, alternate: copies.length, onlyAlternate };
}
const requestFields = { temperature: '温度', maxTokens: '输出上限', topP: 'top_p', topK: 'top_k',
    frequencyPenalty: '频率惩罚', presencePenalty: '存在惩罚', stopCount: '停止串数量' };
const adaptationLabels = new Map([
    ['trigger-mismatch', '本次生成动作与触发条件不符，已跳过'],
    ['condition-failed', '条目条件执行失败，本次已关闭'],
    ['card-override', '已使用角色卡提供的覆盖内容'],
    ['marker-material-unavailable', '缺少占位符对应的材料，已跳过'],
    ['agent-marker-inactive', '当前生成未启用智能体占位符'],
    ['attach-target-unavailable', '找不到可附着的目标消息，已跳过'],
    ['attach-side-defaulted', '附着方向无效，已改用消息末尾'],
    ['native-system-material-owned-section', '系统提示已归入宿主的系统消息区'],
    ['native-system-head-precedes-role-material', '宿主将开头的系统提示放在角色消息之前'],
    ['invalid-sampling-value', '采样值无效，未采用'],
    ['sampling-disabled', '发送时预设采样已关闭，沿用模型设置'],
    ['sampling-empty', '预设没有可用的采样或模型偏好，沿用模型设置'],
]);
const dispositionLabels = new Map([
    ['attached', '已附着到已有消息'], ['attachment-skipped', '未附着'],
    ['marker', '占位符'], ['in-chat', '插入历史'], ['head', '历史之前'], ['tail', '历史之后'],
]);
function requestDetails(h, request) {
    const { prepared, candidates } = request;
    const fields = new Set([...Object.keys(candidates ?? {}), ...Object.keys(prepared.sampling)]);
    const values = (v, key) => v?.[key] ?? '—';
    return h('div', { 'aria-label': '上一轮主剧情请求', style: { overflowWrap: 'anywhere' } }, h('p', null, `回合 ${request.turn} · 步骤 ${request.step} · ${prepared.provider} / ${prepared.model}`), h('p', { className: 'dsh-rp-muted' }, request.presetId ? `预设 ID ${request.presetId}` : '该次请求未使用社区预设', '。下列值来自请求准备记录，渠道可能另外调整或忽略。'), fields.size > 0 && h('table', { style: { width: '100%', borderSpacing: '8px 6px', textAlign: 'left', fontVariantNumeric: 'tabular-nums' } }, h('thead', null, h('tr', null, ...['参数', '预设候选', '请求准备', '说明'].map(name => h('th', { key: name }, name)))), h('tbody', null, Array.from(fields, key => {
        const omitted = request.omitted.find(o => o.field === key);
        return h('tr', { key }, h('td', null, requestFields[key] ?? key), h('td', null, values(candidates, key)), h('td', null, values(prepared.sampling, key)), h('td', null, omitted ? (omitted.reason === 'ignored' ? '渠道忽略' : '协议不支持') : ''));
    }))), (request.modelPolicy?.reasoningEffort || prepared.reasoningEffort) && h('p', null, `思考档位　${request.modelPolicy?.reasoningEffort ?? '—'} → ${prepared.reasoningEffort ?? '渠道默认'}`, request.reasoning === 'explicit' ? '（玩家指定）' : request.reasoning === 'unsupported' ? '（预设档位不可用）' : ''), (request.contextLimit !== undefined || request.modelPolicy?.maxContext !== undefined) && h('p', null, `上下文上限　${request.modelPolicy?.maxContext ?? '渠道默认'} → ${request.contextLimit ?? '未记录'}`), request.adaptations.length > 0 && h('div', null, h('strong', null, '本次调整与省略'), h('ul', null, request.adaptations.map(({ code, identifiers }, index) => h('li', { key: index }, adaptationLabels.get(code) ?? code, identifiers?.length ? `（${identifiers.join('、')}）` : '')))), request.entries.length > 0 && h('details', null, h('summary', null, `提示条目（${request.entries.length}）`), h('ol', null, request.entries.map((item, index) => h('li', { key: index }, `${item.identifier} · ${item.role} · ${dispositionLabels.get(item.disposition) ?? item.disposition} · ${item.chars} 字符`)))));
}
export function createCommunityPresetPanel({ React, jsonFetch, toast }) {
    const h = React.createElement;
    return function CommunityPresetPanel({ sessionId, scope, onLocked, view = 'all', idPrefix }) {
        const showSelection = view === 'all' || view === 'selection';
        const showFeatures = view === 'all' || view === 'features';
        const showPrompts = view === 'all' || view === 'prompts';
        const [policy, setPolicy] = React.useState(null);
        const [selected, setSelected] = React.useState(''), [preset, setPreset] = React.useState(null);
        const [draft, setDraft] = React.useState(null), [query, setQuery] = React.useState('');
        const [showHidden, setShowHidden] = React.useState(false), [busy, setBusy] = React.useState(false), [error, setError] = React.useState('');
        const [readingFile, setReadingFile] = React.useState(''), [importStatus, setImportStatus] = React.useState('');
        const [values, setValues] = React.useState({}), [chosenPlans, setChosenPlans] = React.useState([]);
        const [preview, setPreview] = React.useState(null), [planName, setPlanName] = React.useState('');
        const [lastRequest, setLastRequest] = React.useState();
        const [planLayer, setPlanLayer] = React.useState('structure'), [planSection, setPlanSection] = React.useState('');
        const [izumiLayout, setIzumiLayout] = React.useState(false);
        const sequence = React.useRef(0), presetSequence = React.useRef(0), abort = React.useRef(null);
        const current = policy && (scope === 'global' ? policy.global : policy.effective);
        const auxiliary = scope === 'global' ? policy?.auxiliary?.global : policy?.auxiliary?.effective;
        const auxiliaryPrompts = auxiliary?.[selected] ?? [];
        const working = busy || !!readingFile;
        const api = `/api/roleplay/community-presets?sessionId=${encodeURIComponent(sessionId)}`;
        const loadPreset = async (id, signal) => {
            const ticket = ++presetSequence.current;
            if (!id) {
                setPreset(null);
                return;
            }
            const value = await jsonFetch(`${api}&presetId=${encodeURIComponent(id)}`, { signal });
            if (ticket === presetSequence.current)
                setPreset(value.preset);
        };
        const load = async (initial = false) => {
            const ticket = ++sequence.current;
            abort.current?.abort();
            const controller = new AbortController();
            abort.current = controller;
            setBusy(true);
            setError('');
            try {
                const value = await jsonFetch(api, { signal: controller.signal });
                if (ticket !== sequence.current)
                    return;
                // Never grant an old draft the new revision if fetching its rows failed.
                if (!initial)
                    await loadPreset(selected, controller.signal);
                if (ticket !== sequence.current)
                    return;
                setPolicy(value);
                setPreview(null);
                setLastRequest(undefined);
                if (initial)
                    setSelected((scope === 'global' ? value.global : value.effective).presetId ?? '');
            }
            catch (e) {
                if (ticket === sequence.current)
                    setError(message(e));
            }
            finally {
                if (ticket === sequence.current)
                    setBusy(false);
            }
        };
        React.useEffect(() => {
            setDraft(null);
            setPreset(null);
            setPolicy(null);
            setValues({});
            setChosenPlans([]);
            setPreview(null);
            setIzumiLayout(false);
            setLastRequest(undefined);
            setReadingFile('');
            setImportStatus('');
            void load(true);
            return () => { sequence.current++; presetSequence.current++; abort.current?.abort(); };
        }, [sessionId, scope]);
        React.useEffect(() => { onLocked?.(working || !!draft); return () => onLocked?.(false); }, [working, draft, onLocked]);
        React.useEffect(() => {
            const controller = new AbortController();
            setPreset(null);
            void loadPreset(selected, controller.signal).catch(e => {
                if (!controller.signal.aborted)
                    setError(message(e));
            });
            return () => { presetSequence.current++; controller.abort(); };
        }, [selected, sessionId, scope]);
        const mutate = async (body, clearDraft = false) => {
            if (!policy || busy)
                return null;
            const ticket = ++sequence.current;
            setBusy(true);
            setError('');
            try {
                const expectedRevision = body.action === 'select-auxiliary' ? policy.auxiliary?.revision : policy.revision;
                const value = await jsonFetch(api, { method: 'POST',
                    headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...body, sessionId, scope, expectedRevision }) });
                if (ticket !== sequence.current)
                    return null;
                if (body.action === 'preview-plans') {
                    setPreview(value.preview ?? null);
                    return value;
                }
                setPolicy(value);
                setPreview(null);
                if (clearDraft)
                    setDraft(null);
                if (value.importedId)
                    setSelected(value.importedId);
                if (body.action === 'delete') {
                    setSelected('');
                    setPreset(null);
                }
                if (body.action === 'select')
                    setImportStatus('社区预设已应用，将用于后续生成。');
                if (body.action === 'inherit') {
                    setSelected(value.effective.presetId ?? '');
                    setImportStatus('已沿用全局社区预设。');
                }
                if (body.action === 'update' || body.action === 'profile')
                    await loadPreset(selected);
                if (ticket !== sequence.current)
                    return null;
                toast(mutationNotices[String(body.action)] ?? '社区预设设置已保存');
                return value;
            }
            catch (e) {
                if (ticket === sequence.current)
                    setError(body.fileName ? `「${String(body.fileName)}」导入失败：${message(e)}` : message(e));
                return null;
            }
            finally {
                if (ticket === sequence.current)
                    setBusy(false);
            }
        };
        const button = (label, action, disabled = false) => h('button', { type: 'button', className: 'dsh-rp-btn', disabled: working || disabled, onClick: action }, label);
        const input = (label, value, onChange, type = 'text', disabled = false) => h('label', null, label, h('input', { className: 'dsh-rp-input', 'aria-label': label, type, value, disabled: working || disabled,
            onChange: (event) => onChange(event.target.value) }));
        const checkbox = (label, checked, onChange, disabled = false, accessibleLabel = label) => h('label', { key: label, className: 'dsh-rp-row' }, h('input', { type: 'checkbox', 'aria-label': accessibleLabel, checked, disabled: working || disabled,
            onChange: (event) => onChange(event.target.checked) }), label);
        const valueFor = (key, fallback = '') => values[key] ?? fallback;
        const setValue = (key, value) => setValues(before => ({ ...before, [key]: value }));
        const configure = (patch) => void mutate({ action: 'configure', patch });
        const scopedPreset = scope === 'global' ? policy?.globalPreset : policy?.preset;
        const workingPreset = current?.presetId === selected && scopedPreset?.id === selected ? scopedPreset
            : current?.presetId === selected && current.current?.id === selected ? current.current : preset;
        const featurePreset = showFeatures ? workingPreset : undefined;
        const controlAnswers = React.useMemo(() => featurePreset ? communityPresetControlStateV1(featurePreset) : {}, [featurePreset]);
        const promptEnabled = (prompt) => !prompt.unused && (draft ? prompt.enabled :
            current?.presetId === selected ? current.prompts[prompt.identifier] ?? prompt.enabled : prompt.enabled);
        const features = object(current?.features[workingPreset?.profile.id ?? '']);
        const feature = (path) => {
            let saved = features, base = object(workingPreset?.profile.configuration[workingPreset?.profile.id ?? '']);
            for (const key of path) {
                saved = object(saved)[key];
                base = object(base)[key];
            }
            return saved ?? base;
        };
        const setFeature = (path, value) => {
            if (!workingPreset || !current)
                return;
            const next = structuredClone(features);
            let cursor = next;
            for (const key of path.slice(0, -1)) {
                const child = { ...object(cursor[key]) };
                cursor[key] = child;
                cursor = child;
            }
            cursor[path.at(-1)] = value;
            configure({ features: { ...current.features, [workingPreset.profile.id]: next } });
        };
        const importFile = async (file, plans = false) => {
            if (!file)
                return;
            const ticket = sequence.current;
            setReadingFile(file.name);
            setImportStatus('');
            setError('');
            try {
                const rawText = await file.text();
                if (ticket !== sequence.current)
                    return;
                setReadingFile('');
                setImportStatus(`正在导入「${file.name}」…`);
                const result = await mutate({ action: plans ? 'import-plans' : 'import', presetId: selected, fileName: file.name, rawText });
                if (result)
                    setImportStatus(plans ? `「${file.name}」导入成功。预览后应用所选方案。`
                        : `「${file.name}」导入成功。检查下方内容后，点击“应用社区预设”使其生效。`);
                else
                    setImportStatus(`「${file.name}」导入失败，可重新选择文件重试。`);
            }
            catch (e) {
                if (ticket === sequence.current) {
                    setReadingFile('');
                    setError(`「${file.name}」导入失败：${message(e)}`);
                }
            }
        };
        const download = async (target) => {
            const ticket = sequence.current;
            try {
                const url = target === 'working' ? `${api}&action=export-working&scope=${scope}`
                    : `${api}&presetId=${encodeURIComponent(selected)}&action=${target === 'plans' ? 'export-plans' : 'export'}`;
                const value = await jsonFetch(url);
                if (ticket !== sequence.current)
                    return;
                const exported = target === 'plans' ? value.pack : value.data;
                if (!exported)
                    throw Error('所选范围没有可导出的内容');
                const name = target === 'working' ? scopedPreset?.name : preset?.name;
                downloadCommunityJson(exported, `${name ?? 'community'}-${target}.json`);
            }
            catch (e) {
                if (ticket === sequence.current)
                    setError(message(e));
            }
        };
        const inspectLastRequest = async () => {
            const ticket = ++sequence.current;
            setBusy(true);
            setError('');
            setLastRequest(undefined);
            try {
                const value = await jsonFetch(api + '&action=last-request');
                if (ticket === sequence.current)
                    setLastRequest(value.request);
            }
            catch (e) {
                if (ticket === sequence.current)
                    setError(message(e));
            }
            finally {
                if (ticket === sequence.current)
                    setBusy(false);
            }
        };
        const edit = () => preset && setDraft({ base: preset, name: preset.name, prompts: preset.prompts, order: promptOrder(preset) });
        const base = draft?.base;
        const refreshedOrder = React.useMemo(() => {
            if (!base || !preset || base === preset || base.id !== preset.id)
                return;
            const order = promptOrder(preset);
            return orderChanged(promptOrder(base), order) ? order : undefined;
        }, [base, preset]);
        const resetOrder = () => {
            if (!draft || !preset || !refreshedOrder)
                return;
            try {
                setDraft(adoptLibraryOrder(draft, preset, refreshedOrder));
                setError('');
            }
            catch (e) {
                setError(message(e));
            }
        };
        const saveDraft = () => {
            if (!draft || draft.base.id !== preset?.id || refreshedOrder)
                return;
            // A refresh can bring other edits into the library. Compare only to the
            // version the player opened, preserving unrelated fields and order.
            const moved = orderChanged(promptOrder(draft.base), draft.order);
            const prompts = draft.prompts.flatMap((prompt, index) => editedPromptFields(prompt, draft.base.prompts[index]));
            const renamed = draft.name !== draft.base.name;
            if (!renamed && !moved && !prompts.length) {
                setDraft(null);
                return;
            }
            void mutate({ action: 'update', presetId: draft.base.id, ...renamed ? { name: draft.name } : {},
                ...prompts.length ? { prompts } : {}, ...moved ? { order: draft.order } : {} }, true);
        };
        const changePrompt = (identifier, patch) => setDraft(before => before ? {
            ...before, prompts: before.prompts.map(prompt => prompt.identifier === identifier ? { ...prompt, ...patch } : prompt),
        } : before);
        const positionFields = (prompt) => {
            const { identifier, raw } = prompt, disabled = working || prompt.readOnly || prompt.configurationOnly;
            const select = (label, value, options, change) => h('label', null, label, h('select', { 'aria-label': `${label}：${identifier}`, value, disabled,
                onChange: (event) => change(event.target.value) }, !options.some(([key]) => key === value) && h('option', { value }, '无效值'), options.map(([key, title]) => h('option', { key, value: key }, title))));
            const patch = (key, value) => changePrompt(identifier, { raw: { ...raw, [key]: value } });
            return h(React.Fragment, null, select('插入位置', String(prompt.injectionPosition), [['0', '按发送顺序'], ['1', '按历史深度插入'], ['2', '附着到已有消息']], value => changePrompt(identifier, { injectionPosition: Number(value) })), prompt.injectionPosition === 2 && h('div', null, select('附着角色', String(raw.attach_role ?? attachDefaults.attach_role).trim(), [['user', '用户'], ['assistant', '助手'], ['system', '系统']], value => patch('attach_role', value)), raw.attach_role === 'system' && h('p', { className: 'dsh-rp-muted' }, '主剧情的聊天历史不含系统消息。此目标仅在提供系统历史的生成中可用。'), input(`附着序号：${identifier}`, String(raw.attach_index ?? attachDefaults.attach_index), value => patch('attach_index', value), 'number', disabled), h('p', { className: 'dsh-rp-muted' }, '按该角色的消息计数。1 或 0 指第一条，-1 指最后一条，超出范围时取最近的一端。留空恢复为 1。'), select('附着方向', String(raw.attach_side ?? attachDefaults.attach_side).trim(), [['start', '开头'], ['end', '末尾']], value => patch('attach_side', value))));
        };
        const movePrompt = (identifier, direction) => {
            if (!draft)
                return;
            const order = [...draft.order], index = order.indexOf(identifier), target = index + direction;
            if (index < 0 || target < 0 || target >= order.length)
                return;
            [order[index], order[target]] = [order[target], order[index]];
            setDraft({ ...draft, order });
        };
        const togglePrompt = (prompt, enabled) => {
            if (current)
                configure({ prompts: { ...current.prompts, [prompt.identifier]: enabled } });
        };
        const control = (groupId, optionId, enabled, value) => void mutate({ action: 'control', presetId: selected, groupId, optionId, enabled, ...(value === undefined ? {} : { value }) });
        // The draft keeps its base array positions while the player types.
        // Sort indices only when the source or the requested order changes.
        const promptIndices = React.useMemo(() => {
            const source = base ?? workingPreset;
            if (!showPrompts || !source)
                return [];
            const order = draft?.order ?? source.promptOrder.map(row => row.identifier);
            const rank = new Map(order.map((id, index) => [id, index]));
            const positions = source.prompts.map(p => rank.get(p.identifier) ?? Infinity);
            return positions.map((_, index) => index).sort((a, b) => positions[a] - positions[b]);
        }, [showPrompts, base, workingPreset, draft?.order]);
        const displayed = draft?.prompts ?? workingPreset?.prompts, search = query.toLowerCase();
        const promptRows = React.useMemo(() => displayed ? promptIndices.map(index => displayed[index]).filter(prompt => (showHidden || !prompt.hidden) && (!search || `${prompt.name} ${prompt.identifier} ${prompt.content}`.toLowerCase().includes(search))) : [], [displayed, promptIndices, showHidden, search]);
        const profileGroups = showFeatures ? workingPreset?.profile.groups.map(group => h('fieldset', { key: group.id, disabled: working || !!draft }, h('legend', null, group.label || group.id, group.mode === 'single' ? '（单选）' : '（多选）'), group.options.map(option => {
            const key = `${group.id}/${option.id}`, type = option.type;
            if (type === 'between') {
                const entries = communityBetweenOptions(workingPreset, option);
                return h('div', { key }, entries.length ? entries.map(prompt => h('label', { key: prompt.identifier, className: 'dsh-rp-row' }, h('input', { type: group.mode === 'single' ? 'radio' : 'checkbox', name: `community-${group.id}`,
                    'aria-label': `${group.label}：${prompt.name}`, checked: promptEnabled(prompt),
                    onChange: (event) => control(group.id, option.id, event.target.checked, prompt.identifier) }), prompt.name))
                    : h('p', { className: 'dsh-rp-muted' }, '未找到该分组边界，请在条目列表中查看。'));
            }
            if (type === 'var_input' || type === 'global_var_input')
                return h('div', { key }, input(option.label, valueFor(key), value => setValue(key, value)), button(`保存${option.label}`, () => control(group.id, option.id, true, valueFor(key))));
            if (type === 'parameters') {
                const variables = list(option.raw.variables).map(object), parameterValue = (variable) => valueFor(`${key}/${variable.name}`, String(communityPresetParameterValueV1(workingPreset, option, variable) ?? ''));
                return h('details', { key }, h('summary', null, option.label), variables.map(variable => {
                    const name = String(variable.name ?? ''), label = String(variable.displayName ?? name), field = `${key}/${name}`;
                    return h('label', { key: name }, label, h('textarea', { className: 'dsh-rp-input', 'aria-label': `${option.label}：${label}`,
                        value: parameterValue(variable),
                        onChange: (event) => setValue(field, event.target.value) }));
                }), button(`保存${option.label}参数`, () => control(group.id, option.id, true, Object.fromEntries(variables.map(variable => [String(variable.name), parameterValue(variable)])))));
            }
            if (type !== 'toggle')
                return h('p', { key, className: 'dsh-rp-muted' }, `${option.label}：宿主外部设置，暂不自动执行`);
            return h('label', { key, className: 'dsh-rp-row' }, h('input', { type: group.mode === 'single' ? 'radio' : 'checkbox',
                name: `community-${group.id}`, 'aria-label': `${group.label}：${option.label}`, checked: controlAnswers[option.id] === true,
                onChange: (event) => control(group.id, option.id, event.target.checked) }), option.label);
        }))) : undefined;
        const canConfigure = preset?.id === current?.presetId;
        const canManagePlans = canConfigure && scopedPreset?.id === selected;
        const pack = !canManagePlans ? null : scope === 'global' && policy?.preset?.id !== selected ? policy?.globalPlanPack : policy?.planPack;
        const transport = object(features.transport);
        const nativeTransport = featurePreset ? { ...featurePreset.profile.transport,
            ...object(Object.hasOwn(features, 'transport') ? features.transport : object(featurePreset.profile.configuration[featurePreset.profile.id]).transport) } : {};
        const nativeMode = String(workingPreset?.profile.transport.kind ?? 'standard');
        const settings = scope === 'global' ? policy?.globalStorySettings ?? policy?.storySettings : policy?.storySettings;
        const originalFields = featurePreset ? Object.keys(featurePreset.parameters) : [];
        const sourceSummary = React.useMemo(() => showSelection && preset ? regexSourceSummary(preset) : null, [showSelection, preset]);
        const panel = (part) => ({
            role: idPrefix ? 'tabpanel' : undefined, id: idPrefix ? `${idPrefix}-panel-${part}` : undefined,
            'aria-labelledby': idPrefix ? `${idPrefix}-tab-${part}` : undefined,
            hidden: view !== 'all' && view !== part, className: 'dsh-rp-preset-content',
        });
        return h('section', { 'aria-label': '社区预设', className: 'dsh-rp-community', 'aria-busy': working, hidden: view === 'hidden' }, h('div', { className: 'dsh-rp-preset-heading' }, h('div', null, h('h4', null, view === 'features' ? '功能与方案' : view === 'prompts' ? '提示词条目' : '社区预设'), h('p', { className: 'dsh-rp-muted' }, showSelection ? '导入酒馆 JSON 预设，选择后应用到当前范围。'
            : preset ? `正在查看：${preset.name}` : '先在“选择与导入”选择预设。')), button(draft ? '刷新版本，保留草稿' : '刷新社区预设', () => void load())), error && h('div', { role: 'alert', className: 'dsh-rp-error' }, error, draft ? '；本地草稿保留，可刷新版本后重试。' : ''), !policy && h('p', { role: 'status' }, busy ? '正在读取社区预设…' : '暂无社区预设数据'), h('div', panel('selection'), showSelection && h(React.Fragment, null, h('label', { className: 'dsh-rp-management-upload' }, h('strong', null, '导入社区预设 JSON'), h('span', { className: 'dsh-rp-muted' }, '导入后保存在共享预设库。'), h('input', { type: 'file', accept: '.json,application/json', 'aria-label': '导入社区预设JSON',
            disabled: working || !!draft || !policy, onChange: (event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                void importFile(file);
            } })), h('p', { role: 'status', 'aria-label': '社区预设导入状态', className: 'dsh-rp-preset-import-status' }, readingFile ? `正在读取「${readingFile}」…` : busy && importStatus === '' ? '正在处理…' : importStatus), policy && h('div', { className: 'dsh-rp-preset-content' }, h('p', { role: 'status', className: 'dsh-rp-muted' }, scope === 'global' ? '编辑全局社区预设，供未覆盖的对话继承。'
            : policy.local ? '该对话已有独立社区预设设置。' : '该对话继承全局社区预设。'), h('label', null, '社区预设选择', h('select', { className: 'dsh-rp-input', 'aria-label': '社区预设选择', value: selected,
            disabled: working || !!draft, onChange: (event) => {
                setSelected(event.target.value);
                setChosenPlans([]);
                setPreview(null);
                setValues({});
                setImportStatus('');
                setIzumiLayout(false);
            } }, h('option', { value: '' }, '停用社区预设'), policy.presets.map(item => h('option', { key: item.id, value: item.id }, `${item.name} · ${item.profile}`)))), h('div', { className: 'dsh-rp-row' }, button('应用社区预设', () => void mutate({ action: 'select', selection: {
                presetId: selected || null, applySampling: current?.applySampling ?? false,
                ...selected === current?.presetId ? { features: current.features, regexOrder: current.regexOrder } : {},
            } }), !!draft), scope === 'conversation' && button('社区预设沿用全局', () => void mutate({ action: 'inherit' }), !!draft || !policy.local)), scopedPreset && h('div', { className: 'dsh-rp-row' }, h('span', null, `正在使用　${scopedPreset.name}（${scope === 'global' ? '全局' : policy.local ? '对话覆盖' : '继承全局'}）`), button('导出当前生效副本', () => void download('working'))), scopedPreset && h('p', { className: 'dsh-rp-muted' }, '生效副本包含提示词和内嵌正则，已去除已知连接字段。不会附加聊天记录、独立正则库或宿主账号。分享前仍需检查第三方扩展内容。'), !policy.presets.length && h('p', { className: 'dsh-rp-preset-empty' }, '预设库还是空的。先选择上方 JSON 文件，再在这里应用。'), preset && h('div', null, h('p', { className: 'dsh-rp-muted' }, `库中版本 · ${preset.prompts.length} 条提示 · ${preset.regexes.length} 条正则（${sourceSummary?.source}）`, preset.source.fileName && ` · ${preset.source.fileName}`), sourceSummary?.alternate && h('div', { className: 'dsh-rp-muted', style: { overflowWrap: 'anywhere' } }, `库中版本采用原生正则，另保留 ${sourceSummary.alternate} 条 SPreset 规则。当前生效副本可能已有其他修改。`, !!sourceSummary.onlyAlternate?.length && h('details', null, h('summary', null, `仅在 SPreset 中保留，未启用（${sourceSummary.onlyAlternate.length}）`), h('ul', null, sourceSummary.onlyAlternate.map((label, index) => h('li', { key: index }, label)))), sourceSummary.conflicts.length > 0 && h('details', null, h('summary', null, `同 ID 规则差异（${sourceSummary.conflicts.length}）`), h('ul', null, sourceSummary.conflicts.map((item, index) => h('li', { key: index }, item))))), h('p', { className: 'dsh-rp-muted' }, '导入原文和库中版本可能保留代理地址、密码或自定义请求头。对外分享前请检查文件。'), h('div', { className: 'dsh-rp-row' }, button(preset.source.rawTextOrigin === 'text' ? '下载导入原文' : preset.source.rawTextOrigin === 'object' ? '下载导入对象（JSON）' : '下载初始记录', () => downloadCommunityText(preset.source.rawText, `${preset.name}-original.json`)), button('导出库中版本', () => void download('library')), button('复制社区预设', () => void mutate({ action: 'copy', presetId: selected }), !!draft), view === 'all' && button('编辑预设库条目', edit, !!draft), button('删除社区预设', () => void mutate({ action: 'delete', presetId: selected }), !!draft)))))), h('div', panel('features'), showFeatures && policy && h('div', { className: 'dsh-rp-preset-content' }, button('查看本分支最近一次主剧情请求', () => void inspectLastRequest()), h('p', { className: 'dsh-rp-muted' }, '这里显示本分支上次生成时的设置。切换预设或生效范围不会改变历史记录。'), lastRequest === null && h('p', { role: 'status' }, '本分支暂无可读取的主剧情请求记录。'), lastRequest && requestDetails(h, lastRequest)), showFeatures && preset && h('div', null, h('p', { className: 'dsh-rp-muted' }, `作者身份 ${workingPreset.profile.id} · Native 模式 ${nativeMode}`), !canConfigure && h('p', { className: 'dsh-rp-muted' }, '当前仅查看该库条目。应用到所选范围后，可修改分组与生成设置。'), h('fieldset', { disabled: working || !!draft || !canConfigure }, h('legend', null, '生成设置'), checkbox('应用预设采样参数', current?.applySampling ?? false, checked => configure({ applySampling: checked })), h('p', { className: 'dsh-rp-muted' }, '主剧情按当前渠道能力处理采样参数。openai_max_tokens 指输出上限。'), canConfigure && h('p', { className: 'dsh-rp-muted' }, current?.applySampling
            ? `主剧情候选　${Object.entries(settings ?? {}).map(([key, value]) => key === 'stop' ? `停止串 ${list(value).length} 条` : `${key}=${value}`).join('、') || '无'}`
            : '采样已关闭，沿用模型设置。'), originalFields.length > 0 && h('details', null, h('summary', null, `原始设置字段（${originalFields.length}）`), h('p', null, originalFields.join('、'))), (nativeMode === 'kemini' || nativeMode === 'reborn') && checkbox('合成函数传输', transport.enabled ?? nativeTransport.enabled === true, enabled => setFeature(['transport', 'enabled'], enabled)), nativeMode === 'izumi' && h('div', null, checkbox('advice转移', feature(['advice', 'enabled']) !== false, enabled => setFeature(['advice', 'enabled'], enabled)), h('label', null, 'advice放置位置', h('select', { 'aria-label': 'advice放置位置', className: 'dsh-rp-input',
            value: String(feature(['advice', 'position']) ?? 'tail'),
            onChange: (event) => setFeature(['advice', 'position'], event.target.value) }, h('option', { value: 'tail' }, '上一条回复末尾'), h('option', { value: 'head' }, '思考后、正文前'))), checkbox('移除模型旧advice', feature(['advice', 'stripModelAdvice']) !== false, enabled => setFeature(['advice', 'stripModelAdvice'], enabled)), input('advice继续指令', valueFor('advice-continue', String(feature(['advice', 'replacementText'])
            ?? feature(['advice', 'continueText']) ?? '')), value => setValue('advice-continue', value)), button('保存advice继续指令', () => setFeature(['advice', 'replacementText'], valueFor('advice-continue', String(feature(['advice', 'replacementText']) ?? feature(['advice', 'continueText']) ?? '')))), checkbox('关键词处理', feature(['sanitizer', 'enabled']) !== false, enabled => setFeature(['sanitizer', 'enabled'], enabled)), h('label', null, '关键词处理范围', h('select', { 'aria-label': '关键词处理范围', className: 'dsh-rp-input', value: String(feature(['sanitizer', 'scopeMode']) ?? 'first_x'),
            onChange: (event) => setFeature(['sanitizer', 'scopeMode'], event.target.value) }, [['first_x', '前N层'], ['forever', '始终'], ['none', '不处理历史']].map(([value, label]) => h('option', { key: value, value }, label)))), input('关键词处理层数', valueFor('sanitizer-threshold', String(feature(['sanitizer', 'threshold']) ?? 10)), value => setValue('sanitizer-threshold', value), 'number'), button('保存关键词层数', () => setFeature(['sanitizer', 'threshold'], Math.max(1, Math.min(9999, Number(valueFor('sanitizer-threshold', String(feature(['sanitizer', 'threshold']) ?? 10))) || 10)))), checkbox('超过范围后仅处理输入', feature(['sanitizer', 'inputOnlyAfterX']) !== false, enabled => setFeature(['sanitizer', 'inputOnlyAfterX'], enabled)), checkbox('回复还原关键词', feature(['sanitizer', 'reverseEnabled']) !== false, enabled => setFeature(['sanitizer', 'reverseEnabled'], enabled))), nativeMode === 'reborn' && h('div', null, checkbox('流式头行清洗', feature(['outputPreprocessing', 'enabled']) !== false, enabled => setFeature(['outputPreprocessing', 'enabled'], enabled)), checkbox('独立消息后处理', feature(['postscript', 'enabled']) !== false, enabled => setFeature(['postscript', 'enabled'], enabled))), nativeMode === 'dream' && h('div', null, checkbox('梦鲸消息整理', feature(['messageProcessing', 'enabled']) !== false, enabled => setFeature(['messageProcessing', 'enabled'], enabled)), h('label', null, '历史压缩方式', h('select', { 'aria-label': '历史压缩方式', value: String(feature(['messageProcessing', 'chat_history', 'type']) ?? 'squash_into_one'),
            onChange: (event) => setFeature(['messageProcessing', 'chat_history', 'type'], event.target.value) }, h('option', { value: 'squash_into_one' }, '合并全部历史'), h('option', { value: 'squash_nearby' }, '合并相邻同角色'))))), !!profileGroups?.length && h('fieldset', { disabled: working || !!draft || !canConfigure }, h('legend', null, '预设原生控制'), profileGroups), workingPreset.profile.actions.length > 0 && h('ul', null, workingPreset.profile.actions.map(action => h('li', { key: action.id }, `${action.id}：后续接入（${action.reason}）`))), h('fieldset', { disabled: working || !!draft || !canManagePlans }, h('legend', null, '分层方案 · Izumi V2'), !canManagePlans && h('p', { className: 'dsh-rp-muted' }, '应用所选预设后，可在这个范围中管理方案。'), h('label', null, '导入Izumi方案包', h('input', { type: 'file',
            accept: '.json,application/json', 'aria-label': '导入Izumi方案包',
            onChange: (event) => { const file = event.target.files?.[0]; event.target.value = ''; void importFile(file, true); } })), h('p', { className: 'dsh-rp-muted' }, '导入只保存方案。先预览条目和正则的变化，再应用到当前范围。'), scopedPreset?.profile.transport.kind !== 'izumi' && checkbox('按 Izumi 规则推断分区并联动正则', izumiLayout, enabled => { setIzumiLayout(enabled); setPreview(null); }), pack?.plans.map(plan => checkbox(`${plan.name}（${plan.layer}${plan.section ? '/' + plan.section : ''}）`, chosenPlans.includes(plan.id), enabled => { setChosenPlans(before => enabled ? [...before, plan.id] : before.filter(id => id !== plan.id)); setPreview(null); })), button('预览所选方案', () => void mutate({ action: 'preview-plans', presetId: selected, planIds: chosenPlans, izumiLayout }), !chosenPlans.length), preview && h('div', { role: 'status' }, h('p', null, `${scope === 'global' ? '全局' : '当前对话'} · 提示条目 ${preview.changed.length} 项 · 正则 ${preview.regexes.length} 项 · 未解析${preview.unresolved.length}项`), preview.unclassified > 0 && h('p', null, `有 ${preview.unclassified} 条发送条目未声明分层。只有方案明确点名时才会改动这些条目。`), preview.missingScopes.length > 0 && h('p', null, '以下方案缺少对应层或子区，只会切换明确匹配的条目，不会执行严格清理。', pack?.plans.filter(plan => preview.missingScopes.includes(plan.id)).map(plan => plan.name).join('、')), h('ul', null, preview.changed.map(change => h('li', { key: change.identifier }, `${change.name}（${change.identifier}）　${change.before ? '开' : '关'} → ${change.after ? '开' : '关'}`)), preview.regexes.map(change => h('li', { key: 'regex-' + change.id }, `正则 ${change.name}（${change.id}）　${change.before ? '开' : '关'} → ${change.after ? '开' : '关'}`)), preview.unresolved.map((entry, index) => h('li', { key: 'missing-' + index }, `未匹配　${entry.name ?? ''} ${entry.id ?? ''}（同名序号 ${entry.sameNameIndex + 1}）`))), button('应用已预览方案', () => void mutate({ action: 'apply-plans', presetId: selected, planIds: chosenPlans, izumiLayout }))), input('方案名称', planName, setPlanName), h('label', null, '方案层', h('select', { 'aria-label': '方案层', value: planLayer,
            onChange: (event) => { setPlanLayer(event.target.value); setPlanSection(''); } }, ['structure', 'function', 'style'].map(layer => h('option', { key: layer, value: layer }, layer)))), h('label', null, '方案子区', h('select', { 'aria-label': '方案子区', value: planSection,
            onChange: (event) => setPlanSection(event.target.value) }, h('option', { value: '' }, '整层'), (planLayer === 'structure' ? ['plain', 'tail', 'armor'] : planLayer === 'function' ? ['plain', 'tucao', 'thinking'] : ['plain'])
            .map(section => h('option', { key: section, value: section }, section)))), button('保存当前为方案', () => void mutate({ action: 'save-plan', presetId: selected, name: planName,
            layer: planLayer, section: planSection, strict: true, izumiLayout }), !planName.trim()), button('导出Izumi方案包', () => void download('plans'), !pack)))), h('div', panel('prompts'), showPrompts && preset && h('div', null, view !== 'all' && button('编辑预设库条目', edit, !!draft), h('h4', null, `${!draft && canConfigure ? '当前副本' : '库中版本'} · 提示条目（${draft?.prompts.length ?? workingPreset.prompts.length}）`), input('搜索提示条目', query, setQuery), checkbox('显示隐藏条目', showHidden, setShowHidden), draft && h('div', null, input('社区预设名称', draft.name, name => setDraft({ ...draft, name })), h('p', { className: 'dsh-rp-muted' }, '这里编辑库中版本。保存会保留当前工作副本，重新应用后才会替换它。'), refreshedOrder && h('div', { role: 'alert', className: 'dsh-rp-error' }, h('p', null, '预设库的发送顺序已更新。请采用最新顺序后重新排列。已编辑的正文会保留，草稿中的排序与移入移出操作会撤销。'), button('采用最新顺序，保留条目编辑', resetOrder)), button('保存预设库修改', saveDraft, !!refreshedOrder), button('取消预设库编辑', () => setDraft(null))), h('div', { className: 'dsh-rp-preset-prompts' }, promptRows.map(prompt => h('details', { key: prompt.identifier }, h('summary', null, prompt.name, prompt.marker ? ' [标记]' : '', prompt.unused ? ' [未使用]' : '', prompt.hidden ? ' [隐藏]' : '', prompt.readOnly ? ' [只读]' : ''), h('div', { className: 'dsh-rp-row' }, checkbox(`启用条目：${prompt.name}`, promptEnabled(prompt), enabled => draft ? changePrompt(prompt.identifier, { enabled }) : togglePrompt(prompt, enabled), prompt.unused || prompt.configurationOnly || (draft ? prompt.readOnly : !canConfigure)), checkbox('应用到后台任务', auxiliaryPrompts.includes(prompt.identifier), enabled => void mutate({ action: 'select-auxiliary', presetId: selected, promptId: prompt.identifier, enabled }), !!draft || !canConfigure || !policy?.auxiliary || !isAuxiliaryCommunityPrompt(prompt), `应用到后台任务：${prompt.name}`)), prompt.configurationOnly && h('p', { className: 'dsh-rp-muted' }, '插件配置条目，不作为提示词发送。'), draft && h('div', null, input(`名称：${prompt.identifier}`, prompt.name, name => changePrompt(prompt.identifier, { name }), 'text', prompt.readOnly || prompt.configurationOnly), h('label', null, '角色', h('select', { 'aria-label': `角色：${prompt.identifier}`, disabled: working || prompt.readOnly || prompt.configurationOnly, value: prompt.role,
            onChange: (event) => changePrompt(prompt.identifier, { role: event.target.value }) }, ['system', 'user', 'assistant'].map(role => h('option', { key: role, value: role }, role)))), positionFields(prompt), prompt.injectionPosition !== 2 && input(`深度：${prompt.identifier}`, String(prompt.injectionDepth), value => changePrompt(prompt.identifier, { injectionDepth: Number(value) }), 'number', prompt.readOnly || prompt.configurationOnly), prompt.injectionPosition !== 2 && input(`优先级：${prompt.identifier}`, String(prompt.injectionOrder), value => changePrompt(prompt.identifier, { injectionOrder: Number(value) }), 'number', prompt.readOnly || prompt.configurationOnly), button(`上移条目：${prompt.name}`, () => movePrompt(prompt.identifier, -1), prompt.readOnly || draft.order.indexOf(prompt.identifier) <= 0), button(`下移条目：${prompt.name}`, () => movePrompt(prompt.identifier, 1), prompt.readOnly || draft.order.indexOf(prompt.identifier) < 0
            || draft.order.indexOf(prompt.identifier) === draft.order.length - 1), !draft.order.includes(prompt.identifier) && button(`加入发送顺序：${prompt.name}`, () => setDraft({ ...draft,
            order: [prompt.identifier, ...draft.order], prompts: draft.prompts.map(item => item.identifier === prompt.identifier
                ? { ...item, unused: false, enabled: false } : item) }), prompt.readOnly || prompt.configurationOnly), draft.order.includes(prompt.identifier) && button(`移出发送顺序：${prompt.name}`, () => setDraft({ ...draft,
            order: draft.order.filter(id => id !== prompt.identifier),
            prompts: draft.prompts.map(item => item.identifier === prompt.identifier ? { ...item, unused: true } : item) }), prompt.readOnly || prompt.configurationOnly)), h('textarea', { className: 'dsh-rp-input', 'aria-label': `内容：${prompt.identifier}`, value: prompt.content,
            readOnly: !draft || prompt.readOnly || prompt.configurationOnly, disabled: working, style: { width: '100%', minHeight: 120 },
            onChange: (event) => draft && changePrompt(prompt.identifier, { content: event.target.value }) })))))));
    };
}
