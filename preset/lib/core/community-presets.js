// Generated from runtime/alpha3/src/core/community-presets.ts; edit the TypeScript source.
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { withTavernLock } from './tavern-task-support.js';
import { recordSha256 } from './roleplay-data.js';
import { parseCommunityPreset, normalizeCommunityRegexes, communityTavernRegexDto, communityRegexesFromTavernDto, communityPresetDataV1, communityDefaultPresetDataV1, communityPresetFromDataV1, communityPresetExtensionsV1, communityPresetHelperVariablesV1, exportCommunityPresetV1, communityTavernRegexRawV1 } from './community-preset-import.js';
import { parseCommunityIzumiPlanPack, applyCommunityIzumiPlans, annotateCommunityIzumiPrompts, captureCommunityPlanEntries, communityPlanPreview, exportCommunityIzumiPlanPack } from './community-preset-plans.js';
import { communityStorySettings } from './community-preset-sampling.js';
import { applyCommunityPresetControl, resolveCommunityPresetControls, communityPresetControlAnswers, captureCommunityProfileResolution, restoreCommunityProfileResolution } from './community-preset-controls.js';
import { extractCommunityPresetProfile, resolveCommunityProfileConfiguration } from './community-preset-profiles.js';
import { CommunityAuthorPresetRefusalV1, isAuxiliaryCommunityPrompt, orderedCommunityPresetPrompts } from './community-preset-types.js';
function editPrompt(prompt, change) {
    if (prompt.readOnly || prompt.configurationOnly)
        throw Error('只读或配置专用条目不可编辑');
    if (typeof change.enabled === 'boolean' && !prompt.unused)
        prompt.enabled = change.enabled;
    for (const key of ['name', 'content', 'role', 'injectionPosition', 'injectionDepth', 'injectionOrder']) {
        const value = change[key];
        if (value === undefined)
            continue;
        if (key === 'role' && !['system', 'user', 'assistant'].includes(String(value)))
            throw Error('提示角色无效');
        if ((key === 'name' || key === 'content') && typeof value !== 'string')
            throw Error('提示正文与名称必须为文本');
        if (key.startsWith('injection') && (!Number.isSafeInteger(value)
            || key === 'injectionDepth' && Number(value) < 0 || key === 'injectionPosition' && value !== 0 && value !== 1 && value !== 2))
            throw Error('提示位置无效');
        Object.assign(prompt, { [key]: value });
    }
    if (prompt.injectionPosition !== 2)
        return;
    const { attach_role, attach_index, attach_side } = change;
    if (attach_role === undefined && attach_index === undefined && attach_side === undefined)
        return;
    if (attach_role !== undefined && !['user', 'assistant', 'system'].includes(attach_role))
        throw Error('附着目标角色无效');
    if (attach_index !== undefined && !Number.isInteger(attach_index))
        throw Error('附着消息序号必须是整数');
    if (attach_side !== undefined && attach_side !== 'start' && attach_side !== 'end')
        throw Error('附着方向无效');
    // Imported rows may still share the source object. Never write into that original.
    prompt.raw = { ...prompt.raw, ...attach_role !== undefined ? { attach_role } : {},
        ...attach_index !== undefined ? { attach_index } : {}, ...attach_side !== undefined ? { attach_side } : {} };
}
export const COMMUNITY_PRESETS_KEY = 'community-presets-v1';
const AUXILIARY_PRESETS_KEY = 'community-auxiliary-presets-v1';
const emptySelection = () => ({ presetId: null, applySampling: false, prompts: {}, contents: {}, features: {}, regexes: {}, regexOrder: null });
const copy = (value) => structuredClone(value);
const object = (value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value))
        throw Error('配置必须是对象');
    return value;
};
const jsonObject = (value) => copy(object(value));
const text = (value) => typeof value === 'string' ? value : '';
function selection(value, state) {
    const raw = object(value), presetId = raw.presetId === null ? null : text(raw.presetId);
    if (presetId !== null && !state.presets.some(p => p.id === presetId))
        throw Error('社区预设不存在');
    const booleans = (value) => {
        const entries = Object.entries(object(value ?? {}));
        if (entries.some(([, value]) => typeof value !== 'boolean'))
            throw Error('条目开关必须为布尔值');
        return Object.fromEntries(entries);
    };
    const order = raw.regexOrder ?? null;
    if (order !== null && (!Array.isArray(order) || order.length !== 3
        || new Set(order).size !== 3 || order.some(value => !['global', 'preset', 'scoped'].includes(String(value))))) {
        throw Error('正则来源顺序必须包含全局、预设、角色卡各一次');
    }
    const contents = object(raw.contents ?? {});
    if (Object.values(contents).some(value => typeof value !== 'string'))
        throw Error('提示条目正文必须为文本');
    return { presetId, applySampling: raw.applySampling === true, prompts: booleans(raw.prompts), contents: copy(contents),
        features: jsonObject(raw.features ?? {}), regexes: booleans(raw.regexes), regexOrder: order };
}
const exportPreset = exportCommunityPresetV1;
function applySelectionContent(preset, current) {
    for (const prompt of preset.prompts) {
        if (Object.hasOwn(current.prompts, prompt.identifier))
            prompt.enabled = current.prompts[prompt.identifier];
        if (Object.hasOwn(current.contents, prompt.identifier))
            prompt.content = current.contents[prompt.identifier];
    }
    for (const row of preset.promptOrder)
        if (Object.hasOwn(current.prompts, row.identifier))
            row.enabled = current.prompts[row.identifier];
    for (const rule of preset.regexes)
        if (Object.hasOwn(current.regexes, rule.id))
            rule.disabled = !current.regexes[rule.id];
}
// While freezing a new JSON projection, reuse a published template only
// when all fields, including the order of extension keys, still match.
// Callers pass only an already frozen candidate. No digest or second walk.
function freezeData(value, template) {
    if (!value || typeof value !== 'object' || Object.isFrozen(value))
        return value;
    const array = Array.isArray(value);
    if (!template || typeof template !== 'object' || Array.isArray(template) !== array) {
        for (const child of Object.values(value))
            freezeData(child);
        return Object.freeze(value);
    }
    if (array) {
        const items = template;
        let same = value.length === items.length;
        for (let i = 0; i < value.length; i++) {
            const child = freezeData(value[i], items[i]);
            if (child !== value[i])
                value[i] = child;
            if (child !== items[i])
                same = false;
        }
        return same ? template : Object.freeze(value);
    }
    const keys = Object.keys(value), saved = Object.keys(template);
    const original = template, next = value;
    let same = keys.length === saved.length;
    for (let i = 0; i < keys.length; i++) {
        const key = keys[i], aligned = key === saved[i], prior = aligned ? original[key] : undefined;
        const child = freezeData(next[key], prior);
        if (child !== next[key])
            next[key] = child;
        if (!aligned || child !== prior)
            same = false;
    }
    return same ? template : Object.freeze(value);
}
/** One owner supplies both preset and independent regex state. Library edits
 * are shared; selection overrides belong to the selected conversation scope. */
export function createCommunityPresets(table, rootOf, runtime) {
    let policyRevision;
    const policies = new Map();
    const catalogEntries = new Map();
    const catalogs = new WeakMap();
    let namedPresets = [], namedDirty = true;
    // Scoped storage lends an unleased record through WeakRef. Keep one live
    // library per owner, not one per worldline. Always go through the table:
    // captures track this access, and a same-revision write can settle a receipt.
    let resident;
    function stored() {
        const raw = table.get(COMMUNITY_PRESETS_KEY);
        if (raw == null) {
            resident = undefined;
            return { schemaVersion: 1, revision: 0, presets: [], global: emptySelection(), conversations: {}, planPacks: {}, regexes: [], configurationWrites: [] };
        }
        if (raw === resident)
            return resident;
        const state = raw;
        if (state.schemaVersion !== 1)
            throw Error('社区预设存储版本不受支持，未覆盖原记录');
        resident = state;
        return state;
    }
    function read() {
        const { authorOperations: _receipts, authorPending: _pending, ...semantic } = stored();
        return copy(semantic);
    }
    async function finishPending() {
        const pending = stored().authorPending;
        if (!pending)
            return;
        if (!runtime)
            throw Error('COMMUNITY_AUTHOR_OPERATION_PENDING');
        await runtime.complete(pending.update);
        const { authorPending: _pending, ...settled } = stored();
        try {
            await table.put(COMMUNITY_PRESETS_KEY, settled);
        }
        catch (error) {
            if (stored().authorPending)
                throw error;
        }
    }
    const settleAuthorPending = () => withTavernLock(table, COMMUNITY_PRESETS_KEY, finishPending);
    function withAuthorRuntime(work) {
        return withTavernLock(table, COMMUNITY_PRESETS_KEY, async () => {
            await finishPending();
            return work();
        });
    }
    function effectivePreset(state, current) {
        const saved = state.presets.find(preset => preset.id === current.presetId), base = current.current ?? saved;
        if (!base)
            return null;
        const preset = copy(base);
        if (saved)
            preset.name = saved.name;
        applySelectionContent(preset, current);
        return preset;
    }
    function publishWorking(current, preset) {
        if (preset)
            current.current = preset;
        else
            delete current.current;
        current.prompts = {};
        current.contents = {};
        current.regexes = {};
    }
    function writeState() {
        // Writers publish new working copies. Only the selection shells change
        // here, so an unrelated conversation never copies the entire source file.
        const raw = stored(), state = { ...raw, presets: [...raw.presets], global: { ...raw.global },
            conversations: Object.fromEntries(Object.entries(raw.conversations).map(([id, current]) => [id, { ...current }])),
            planPacks: { ...raw.planPacks }, regexes: raw.regexes.map(library => ({ ...library })), configurationWrites: [...raw.configurationWrites] };
        // Older selected rows gain their detached copy before a named edit can
        // change its source library. This runs only under the existing writer FIFO.
        for (const current of [state.global, ...Object.values(state.conversations)]) {
            if (!current.current && current.presetId !== null)
                publishWorking(current, effectivePreset(state, current));
        }
        return state;
    }
    // The actual working document has a single public slot (preset/globalPreset).
    // Do not serialize it again under every selection or copy unrelated roots.
    function controlsOf({ current: _working, ...options }) { return copy(options); }
    function buildPolicy(sessionId, state, conversationId) {
        const local = state.conversations[conversationId] ?? null;
        const executionEnabled = runtime?.executionEnabled?.(sessionId) !== false, effective = executionEnabled ? local ?? state.global : emptySelection(), selectedId = effective.presetId;
        const preset = effectivePreset(state, effective), globalPreset = !executionEnabled ? null : local ? effectivePreset(state, state.global) : preset;
        // A text-only worldline keeps the real shared library readable. Its
        // execution policy also excludes future global additions, so disabling a
        // list of today's regex IDs cannot silently re-enable advanced behavior.
        const regexLibrary = copy(state.regexes);
        const libraries = executionEnabled ? regexLibrary.filter(item => item.binding.scope === 'global'
            || item.binding.scope === 'conversation' && item.binding.id === conversationId
            || item.binding.scope === 'preset' && item.binding.id === effective.presetId) : [];
        const defaultRegexOrder = (value) => value && ['kemini', 'reborn', 'izumi'].includes(String(value.profile.transport.kind))
            ? ['preset', 'global', 'scoped'] : ['global', 'preset', 'scoped'];
        const regexOrder = effective.regexOrder ?? defaultRegexOrder(preset), globalRegexOrder = state.global.regexOrder ?? defaultRegexOrder(globalPreset);
        const { current: _working, ...controls } = effective, fingerprint = recordSha256({ preset, selection: controls, regexes: libraries, regexOrder });
        let helperVariables = null;
        if (preset) {
            // These are the selected preset's own TavernHelper settings, not the
            // separate Community global-variable journal. Missing/invalid tables use
            // the upstream PresetSettings default; no selected preset stays absent.
            const values = communityPresetHelperVariablesV1(preset), valuesSha256 = recordSha256(values);
            helperVariables = { scope: 'preset', ownerId: `community:${preset.id}:tavern-helper`,
                versionSha256: recordSha256({ presetId: preset.id, revision: preset.contentRevision ?? preset.source.sha256 }), values, valuesSha256 };
        }
        const globalId = state.global.presetId, global = controlsOf(state.global), localOptions = local ? controlsOf(local) : null;
        const storySettings = preset ? communityStorySettings(preset, effective.applySampling) : {};
        return { revision: state.revision, conversationId, executionEnabled, global, local: localOptions,
            effective: executionEnabled ? localOptions ?? global : emptySelection(), preset, globalPreset,
            storySettings, ...local && globalPreset ? { globalStorySettings: communityStorySettings(globalPreset, state.global.applySampling) } : {},
            ...globalId && globalId !== selectedId ? { globalPlanPack: copy(state.planPacks[globalId] ?? null) } : {},
            helperVariables,
            presets: state.presets.map(p => ({ id: p.id, name: p.name, profile: p.profile.id, prompts: p.prompts.length, regexes: p.regexes.length })),
            planPack: selectedId ? copy(state.planPacks[selectedId] ?? null) : null, regexes: libraries, regexLibrary,
            regexOrder: [...regexOrder], globalRegexOrder: [...globalRegexOrder], fingerprint };
    }
    function policy(sessionId) { return policyFor(sessionId, stored()); }
    function policyFor(sessionId, source) {
        if (source.authorPending)
            throw Error('COMMUNITY_AUTHOR_OPERATION_PENDING');
        const root = rootOf(sessionId);
        if (source.revision !== policyRevision) {
            policies.clear();
            namedDirty = true;
            policyRevision = source.revision;
        }
        let value = policies.get(root);
        if (!value || value.executionEnabled !== (runtime?.executionEnabled?.(sessionId) !== false)) {
            value = buildPolicy(sessionId, source, root);
            policies.set(root, value);
        }
        return value;
    }
    function previewRegexPolicy(sessionId, scope) {
        const active = policy(sessionId);
        if (scope !== 'global' || !active.executionEnabled)
            return active;
        const preset = active.globalPreset;
        return { ...active, preset, effective: active.global, regexOrder: active.globalRegexOrder,
            regexes: active.regexLibrary.filter(row => row.binding.scope === 'global' ||
                row.binding.scope === 'preset' && row.binding.id === preset?.id) };
    }
    function auxiliaryState() {
        return table.get(AUXILIARY_PRESETS_KEY)
            ?? { schemaVersion: 1, revision: 0, global: {}, conversations: {} };
    }
    function auxiliaryPolicy(sessionId) {
        const state = auxiliaryState(), root = rootOf(sessionId);
        const local = state.conversations[root] ?? {};
        const enabled = (flags) => Object.keys(flags).filter(id => flags[id]);
        const global = Object.fromEntries(Object.entries(state.global).map(([id, flags]) => [id, enabled(flags)]));
        const effective = { ...global, ...Object.fromEntries(Object.entries(local).map(([id, flags]) => [id, enabled({ ...state.global[id], ...flags })])) };
        return { revision: state.revision, global, effective };
    }
    function selectAuxiliary(sessionId, body) {
        return withTavernLock(table, AUXILIARY_PRESETS_KEY, async () => {
            const current = auxiliaryState(), root = rootOf(sessionId);
            if (body.expectedRevision !== current.revision)
                throw Error('后台社区预设已更新，请刷新后重试');
            const preset = stored().presets.find(preset => preset.id === body.presetId);
            const prompt = preset?.prompts.find(prompt => prompt.identifier === body.promptId);
            if (!preset || !prompt || !isAuxiliaryCommunityPrompt(prompt))
                throw Error('该条目无法应用到后台任务');
            const local = body.scope === 'global' ? undefined : current.conversations[root] ?? {};
            const selection = local ?? current.global;
            const update = { [preset.id]: { ...selection[preset.id], [prompt.identifier]: body.enabled === true } };
            const next = { ...current, revision: current.revision + 1, ...local
                    ? { conversations: { ...current.conversations, [root]: { ...local, ...update } } }
                    : { global: { ...current.global, ...update } } };
            await table.put(AUXILIARY_PRESETS_KEY, next);
            return auxiliaryPolicy(sessionId);
        });
    }
    function auxiliaryPrompts(sessionId) {
        if (runtime?.executionEnabled?.(sessionId) === false)
            return [];
        const state = stored(), root = rootOf(sessionId), id = (state.conversations[root] ?? state.global).presetId;
        if (!id)
            return [];
        const auxiliary = auxiliaryState();
        const local = auxiliary.conversations[root]?.[id];
        const flags = local ? { ...auxiliary.global[id], ...local } : auxiliary.global[id];
        if (!flags)
            return [];
        const selected = new Set(Object.keys(flags).filter(id => flags[id]));
        if (!selected.size)
            return [];
        const { preset } = policy(sessionId);
        if (!preset)
            return [];
        return [...orderedCommunityPresetPrompts(preset), ...preset.prompts].filter(prompt => selected.delete(prompt.identifier) && isAuxiliaryCommunityPrompt(prompt));
    }
    const readonlyPresets = new WeakMap();
    const ejsPresets = new WeakMap();
    const globalRegexes = new WeakMap();
    function readonlyGlobalRegexes(sessionId) { return globalRegexesFor(policy(sessionId)); }
    function globalRegexesFor(current) {
        const saved = globalRegexes.get(current);
        if (saved)
            return saved;
        const result = current.regexes.filter(library => library.binding.scope === 'global')
            .flatMap(library => library.rules.map(communityTavernRegexDto));
        globalRegexes.set(current, result);
        return result;
    }
    function ejsPreset(sessionId, current = policy(sessionId)) {
        const saved = ejsPresets.get(current);
        if (saved)
            return saved;
        const preset = current.preset, result = preset ? {
            kind: 'available', id: preset.id, loadedName: preset.name, fingerprint: current.fingerprint,
            prompts: Object.freeze(preset.prompts.map((row, index) => Object.freeze({ name: row.name, content: row.content,
                sourcePointer: `/community/presets/${preset.id.replaceAll('~', '~0').replaceAll('/', '~1')}/prompts/${index}/content` })))
        }
            : { kind: 'none', fingerprint: current.fingerprint };
        Object.freeze(result);
        ejsPresets.set(current, result);
        return result;
    }
    // The Helper catalog and sampling-limited read publish one working document.
    // A named preset can have the same id yet contain different saved edits.
    const workingData = new WeakMap();
    function authorPresetData(preset) {
        let data = workingData.get(preset);
        if (!data) {
            data = freezeData(communityPresetDataV1(preset), catalogEntries.get(preset.id)?.data);
            workingData.set(preset, data);
        }
        return data;
    }
    function readonlyPreset(sessionId) {
        const current = policy(sessionId), saved = readonlyPresets.get(current);
        if (saved)
            return saved;
        const preset = current.preset;
        let result;
        if (!preset)
            result = { kind: 'none', fingerprint: current.fingerprint };
        else {
            const { prompts, prompts_unused, extensions } = authorPresetData(preset);
            result = { kind: 'available', loadedName: preset.name, fingerprint: current.fingerprint, settingsComplete: false,
                preset: { settings: current.storySettings, prompts, prompts_unused, extensions } };
        }
        freezeData(result);
        readonlyPresets.set(current, result);
        return result;
    }
    function scopeSelection(state, sessionId, scope) {
        if (scope === 'global')
            return state.global;
        const root = rootOf(sessionId);
        return state.conversations[root] ?? (state.conversations[root] = copy(state.global));
    }
    function deleteSavedPreset(state, id) {
        state.presets = state.presets.filter(preset => preset.id !== id);
        catalogEntries.delete(id);
        const fallback = state.presets[0] ?? null;
        for (const current of [state.global, ...Object.values(state.conversations)])
            if (current.presetId === id) {
                current.presetId = fallback?.id ?? null;
                current.features = {};
                current.regexOrder = null;
                publishWorking(current, fallback ? copy(fallback) : null);
            }
        delete state.planPacks[id];
        state.regexes = state.regexes.filter(library => library.binding.scope !== 'preset' || library.binding.id !== id);
        state.configurationWrites = state.configurationWrites.filter(row => row.presetId !== id);
    }
    function preparedPlans(state, sessionId, scope, preset, ids, izumiLayout) {
        const current = scope === 'global' ? state.global : state.conversations[rootOf(sessionId)] ?? state.global;
        const effective = current.presetId === preset.id ? current.current ?? effectivePreset(state, current) : preset;
        const pack = state.planPacks[preset.id];
        if (!pack)
            throw Error('请先导入方案包');
        const plans = pack.plans.filter(plan => ids.includes(plan.id));
        if (!plans.length)
            throw Error('请先选择当前方案包中的方案');
        return { effective, applied: applyCommunityIzumiPlans(effective, plans, { izumiLayout }) };
    }
    // Callers with cancellable ownership recheck synchronously at publication,
    // after the shared FIFO has released every preceding mutation.
    async function mutate(sessionId, value, callerCurrent) {
        const body = object(value);
        return withTavernLock(table, COMMUNITY_PRESETS_KEY, async () => {
            await finishPending();
            callerCurrent?.();
            const state = writeState();
            if (body.expectedRevision !== state.revision)
                throw Error('社区预设已更新，请刷新后重试');
            const scope = body.scope === 'global' ? 'global' : 'conversation';
            let result = {};
            const found = () => {
                const index = state.presets.findIndex(item => item.id === body.presetId);
                if (index < 0)
                    throw Error('社区预设不存在');
                const preset = copy(state.presets[index]);
                state.presets[index] = preset;
                return preset;
            };
            switch (body.action) {
                case 'profile': {
                    const preset = found(), id = text(body.profile);
                    if (!id.trim())
                        throw Error('原生适配类型无效');
                    const raw = exportPreset(preset), extensions = (raw.extensions ??= {});
                    const native = (extensions.nexttavern ?? {});
                    if (id !== preset.profile.id)
                        delete native.profileConfiguration;
                    extensions.nexttavern = { ...native, profile: id,
                        ...body.profileConfiguration !== undefined ? { profileConfiguration: body.profileConfiguration } : {} };
                    const { regex_scripts: _embedded, ...currentExtensions } = extensions;
                    preset.extensions = currentExtensions;
                    preset.profile = extractCommunityPresetProfile(raw);
                    await resolveCommunityProfileConfiguration(preset, runtime?.evaluateProfileConfiguration);
                    if (preset.profile.id !== id)
                        throw Error('该适配缺少已启用的声明配置');
                    if (preset.profile.transport.kind === 'izumi')
                        annotateCommunityIzumiPrompts(preset.prompts, preset.promptOrder);
                    preset.contentRevision = state.revision + 1;
                    break;
                }
                case 'import': {
                    const rawText = text(body.rawText), input = body.data ?? JSON.parse(rawText);
                    const preset = parseCommunityPreset(input, { id: `community-${randomUUID()}`, name: text(body.name) || text(body.fileName).replace(/\.json$/i, '') || '社区预设', fileName: text(body.fileName), rawText });
                    await resolveCommunityProfileConfiguration(preset, runtime?.evaluateProfileConfiguration);
                    preset.contentRevision = state.revision + 1;
                    state.presets.push(preset);
                    result = { importedId: preset.id };
                    break;
                }
                case 'copy': {
                    const source = found(), preset = copy(source);
                    preset.id = `community-${randomUUID()}`;
                    preset.name = text(body.name) || `${source.name} 副本`;
                    preset.contentRevision = state.revision + 1;
                    state.presets.push(preset);
                    if (state.planPacks[source.id])
                        state.planPacks[preset.id] = copy(state.planPacks[source.id]);
                    result = { importedId: preset.id };
                    break;
                }
                case 'update': {
                    const preset = found();
                    const byId = new Map(preset.prompts.map(prompt => [prompt.identifier, prompt]));
                    if (body.name !== undefined)
                        preset.name = text(body.name);
                    // Reorder before applying an explicit editor toggle. A newly placed
                    // row starts disabled unless the same edit opted it in.
                    if (body.order !== undefined) {
                        const ids = body.order;
                        if (!Array.isArray(ids))
                            throw Error('提示条目顺序无效');
                        const active = new Set(ids);
                        if (active.size !== ids.length)
                            throw Error('提示条目顺序无效');
                        preset.promptOrder = ids.map(identifier => {
                            const prompt = byId.get(identifier);
                            if (!prompt)
                                throw Error('提示条目顺序无效');
                            if (prompt.unused)
                                prompt.enabled = false;
                            return { identifier, enabled: prompt.enabled };
                        });
                        for (const prompt of preset.prompts)
                            prompt.unused = !active.has(prompt.identifier);
                    }
                    if (body.prompts !== undefined) {
                        for (const change of body.prompts) {
                            const prompt = change.identifier === undefined ? undefined : byId.get(change.identifier);
                            if (!prompt)
                                throw Error('提示条目不存在');
                            editPrompt(prompt, change);
                        }
                        for (const entry of preset.promptOrder) {
                            const prompt = byId.get(entry.identifier);
                            if (prompt)
                                entry.enabled = prompt.enabled;
                        }
                    }
                    preset.contentRevision = state.revision + 1;
                    break;
                }
                case 'delete': {
                    const preset = found();
                    deleteSavedPreset(state, preset.id);
                    break;
                }
                case 'select': {
                    const next = selection(body.selection, state);
                    publishWorking(next, effectivePreset(state, next));
                    if (scope === 'global')
                        state.global = next;
                    else
                        state.conversations[rootOf(sessionId)] = next;
                    break;
                }
                case 'configure': {
                    const current = scopeSelection(state, sessionId, scope);
                    const next = selection({ ...current, ...object(body.patch) }, state), same = next.presetId === current.presetId;
                    next.current = same ? effectivePreset(state, current) ?? undefined : undefined;
                    const effective = effectivePreset(state, next);
                    publishWorking(next, effective);
                    Object.assign(current, next);
                    if (!effective)
                        delete current.current;
                    break;
                }
                case 'inherit':
                    delete state.conversations[rootOf(sessionId)];
                    break;
                case 'import-plans': {
                    const preset = state.presets.find(item => item.id === body.presetId);
                    if (!preset)
                        throw Error('社区预设不存在');
                    const pack = parseCommunityIzumiPlanPack(body.data ?? JSON.parse(text(body.rawText)));
                    const prior = state.planPacks[preset.id];
                    if (prior) {
                        const merged = new Map(prior.plans.map(plan => [plan.id, plan]));
                        for (const plan of pack.plans) {
                            if (!merged.has(plan.id)) {
                                const name = plan.name;
                                let suffix = 2;
                                while ([...merged.values()].some(p => p.name === plan.name))
                                    plan.name = `${name} (${suffix++})`;
                            }
                            merged.set(plan.id, plan);
                        }
                        pack.plans = [...merged.values()];
                    }
                    state.planPacks[preset.id] = pack;
                    break;
                }
                case 'apply-plans': {
                    const preset = state.presets.find(item => item.id === body.presetId);
                    if (!preset)
                        throw Error('社区预设不存在');
                    const current = scopeSelection(state, sessionId, scope);
                    const { applied } = preparedPlans(state, sessionId, scope, preset, body.planIds, body.izumiLayout === true);
                    current.presetId = preset.id;
                    applied.preset.contentRevision = state.revision + 1;
                    publishWorking(current, applied.preset);
                    result = { applied: applied.applied, unresolved: applied.unresolved, missingScopes: applied.missingScopes };
                    break;
                }
                case 'save-plan': {
                    const preset = state.presets.find(item => item.id === body.presetId);
                    if (!preset)
                        throw Error('社区预设不存在');
                    const current = scope === 'global' ? state.global : state.conversations[rootOf(sessionId)] ?? state.global;
                    const active = current.presetId === preset.id ? current.current ?? effectivePreset(state, current) : preset;
                    const layer = text(body.layer) || 'function', section = text(body.section);
                    if (!['structure', 'function', 'style'].includes(layer))
                        throw Error('方案层无效');
                    const entries = captureCommunityPlanEntries(active, layer, section, body.izumiLayout === true);
                    if (!entries.length)
                        throw Error('这个范围内没有已分层的发送条目，请选择其他层或子区');
                    const pack = copy(state.planPacks[preset.id] ?? parseCommunityIzumiPlanPack({ schema: 'izumi-layer-plan-pack', version: 2, plans: [], active: {}, quickSlots: [] }));
                    const id = randomUUID();
                    pack.plans.push({ id, name: text(body.name) || '新方案', layer: layer, section,
                        strict: body.strict !== false, entries, raw: {} });
                    state.planPacks[preset.id] = pack;
                    result = { savedPlanId: id };
                    break;
                }
                case 'control': {
                    const preset = state.presets.find(item => item.id === body.presetId);
                    if (!preset)
                        throw Error('社区预设不存在');
                    const current = scopeSelection(state, sessionId, scope);
                    const effective = current.presetId === preset.id ? effectivePreset(state, current) : copy(preset);
                    await resolveCommunityPresetControls(effective);
                    const request = { groupId: text(body.groupId), optionId: text(body.optionId), enabled: body.enabled === true,
                        value: body.value, answers: body.answers };
                    const answers = communityPresetControlAnswers(effective, request), predicates = await resolveCommunityProfileConfiguration(effective, runtime?.evaluateProfileConfiguration, answers);
                    const previousPromptCount = effective.prompts.length, applied = applyCommunityPresetControl(effective, request, predicates, answers);
                    if (applied.preset.prompts.length !== previousPromptCount)
                        await resolveCommunityPresetControls(applied.preset);
                    current.presetId = preset.id;
                    applied.preset.contentRevision = state.revision + 1;
                    publishWorking(current, applied.preset);
                    if (applied.writes.length)
                        state.configurationWrites.push({ id: randomUUID(), presetId: preset.id,
                            conversationId: scope === 'global' ? null : rootOf(sessionId), writes: applied.writes });
                    result = { unresolved: applied.unresolved };
                    break;
                }
                default: throw Error('未知社区预设操作');
            }
            callerCurrent?.();
            if (['import', 'copy', 'select', 'update', 'profile'].includes(String(body.action))) {
                const selected = body.action === 'select' ? scopeSelection(state, sessionId, scope).presetId : undefined;
                const target = body.action === 'select' ? scopeSelection(state, sessionId, scope).current
                    : state.presets.find(preset => preset.id === (selected ?? result.importedId ?? body.presetId));
                if (target)
                    await resolveCommunityPresetControls(target, body.action === 'import');
            }
            callerCurrent?.();
            state.revision++;
            await table.put(COMMUNITY_PRESETS_KEY, state);
            return { ...policy(sessionId), ...result };
        });
    }
    async function mutateRegex(sessionId, value, callerCurrent) {
        const body = object(value);
        return withTavernLock(table, COMMUNITY_PRESETS_KEY, async () => {
            await finishPending();
            callerCurrent?.();
            const state = writeState();
            if (body.expectedRevision !== state.revision)
                throw Error('正则库已更新，请刷新后重试');
            if (body.action === 'import') {
                const bindingScope = body.bindingScope === 'preset' ? 'preset' : body.bindingScope === 'global' ? 'global' : 'conversation';
                const id = bindingScope === 'preset' ? text(body.presetId) : bindingScope === 'conversation' ? rootOf(sessionId) : null;
                if (bindingScope === 'preset' && !state.presets.some(p => p.id === id))
                    throw Error('绑定预设不存在');
                state.regexes.push({ id: `regex-${randomUUID()}`, name: text(body.name) || text(body.fileName) || '导入正则',
                    rules: normalizeCommunityRegexes(body.data ?? JSON.parse(text(body.rawText))), binding: { scope: bindingScope, id } });
            }
            else {
                const item = state.regexes.find(r => r.id === body.id);
                if (!item)
                    throw Error('正则不存在');
                if (body.action === 'delete')
                    state.regexes = state.regexes.filter(r => r.id !== item.id);
                else if (body.action === 'update') {
                    if (body.name !== undefined)
                        item.name = text(body.name);
                    if (body.rules !== undefined)
                        item.rules = normalizeCommunityRegexes(body.rules, 'editor');
                    if (body.bindingScope !== undefined) {
                        const bindingScope = body.bindingScope === 'preset' ? 'preset' : body.bindingScope === 'global' ? 'global' : 'conversation';
                        const id = bindingScope === 'preset' ? text(body.presetId) : bindingScope === 'conversation' ? rootOf(sessionId) : null;
                        if (bindingScope === 'preset' && !state.presets.some(p => p.id === id))
                            throw Error('绑定预设不存在');
                        item.binding = { scope: bindingScope, id };
                    }
                }
                else
                    throw Error('未知正则操作');
            }
            callerCurrent?.();
            state.revision++;
            await table.put(COMMUNITY_PRESETS_KEY, state);
            return policy(sessionId);
        });
    }
    async function ensureControls(sessionId, presetId) {
        const pending = (state) => {
            const id = presetId ?? (state?.conversations[rootOf(sessionId)] ?? state?.global)?.presetId;
            const selected = state?.conversations[rootOf(sessionId)] ?? state?.global, preset = presetId ? state?.presets.find(preset => preset.id === id) : selected?.current ?? state?.presets.find(preset => preset.id === id);
            return preset?.profile.groups.some(group => group.options.some(option => option.match
                && typeof option.raw.resolvedRangeBasis !== 'string')) ? preset : undefined;
        };
        // Ordinary reads consume the published range. Only a legacy record without
        // that publication enters the existing writer lock and gets migrated once.
        const raw = stored();
        if (!raw.authorPending && !pending(raw))
            return;
        await withTavernLock(table, COMMUNITY_PRESETS_KEY, async () => {
            await finishPending();
            const state = writeState(), preset = pending(state);
            if (!preset)
                return;
            const target = copy(preset);
            if (presetId)
                state.presets[state.presets.indexOf(preset)] = target;
            else
                (state.conversations[rootOf(sessionId)] ?? state.global).current = target;
            await resolveCommunityPresetControls(target);
            state.revision++;
            // Named Helper reads include the resolved range in the saved DTO.
            if (presetId)
                target.contentRevision = state.revision;
            await table.put(COMMUNITY_PRESETS_KEY, state);
        });
    }
    function savedAuthorPresets(state, working) {
        if (!namedDirty)
            return namedPresets;
        // A working edit changes the profile revision too. Keep the published
        // list when every named item still occupies the same slot.
        let same = namedPresets.length === state.presets.length;
        const next = state.presets.map((preset, index) => {
            const saved = catalogEntries.get(preset.id), revision = preset.contentRevision ?? 0;
            if (saved?.revision === revision && saved.name === preset.name) {
                if (saved !== namedPresets[index])
                    same = false;
                return saved;
            }
            same = false;
            // Helper can request the read-only projection before the first catalog.
            const candidate = working?.id === preset.id ? workingData.get(working) : undefined;
            const data = freezeData(communityPresetDataV1(preset), candidate);
            const entry = Object.freeze({ presetId: preset.id, name: preset.name, revision, data });
            catalogEntries.set(preset.id, entry);
            return entry;
        });
        if (!same)
            namedPresets = Object.freeze(next);
        namedDirty = false;
        return namedPresets;
    }
    function authorCatalog(sessionId) {
        const state = stored(), current = policyFor(sessionId, state), previous = catalogs.get(current);
        if (previous)
            return previous;
        const presets = savedAuthorPresets(state, current.preset);
        const loaded = presets.find(preset => preset.presetId === current.effective.presetId);
        const data = freezeData({ schemaVersion: 1, encoding: 'community-author-preset-catalog-v1',
            revision: state.revision, conversationId: current.conversationId, names: ['in_use', ...presets.map(preset => preset.name)],
            loaded: loaded ? { presetId: loaded.presetId, name: loaded.name } : null,
            current: { presetId: current.preset?.id ?? null, data: current.preset ? authorPresetData(current.preset) : communityDefaultPresetDataV1() },
            presets, globalRegexes: globalRegexesFor(current) });
        catalogs.set(current, data);
        return data;
    }
    function authorTarget(sessionId, name) {
        if (name === 'in_use')
            return { kind: 'in-use', conversationId: rootOf(sessionId) };
        const saved = stored().presets.find(preset => preset.name === name);
        return saved ? { kind: 'saved', presetId: saved.id } : null;
    }
    const operationPayload = (operation) => recordSha256({ schemaVersion: operation.schemaVersion,
        origin: operation.origin, expectedRevision: operation.expectedRevision, command: operation.command });
    function operationResult(operation, receipt, normalized) {
        const command = operation.command, full = command.kind === 'replace' || command.kind === 'create-or-replace'
            || command.kind === 'create' && receipt.result.kind === 'boolean' && receipt.result.value;
        let data = normalized;
        if (full && !data) {
            const supplied = 'data' in command ? command.data : undefined;
            const restored = communityPresetFromDataV1(supplied ?? communityDefaultPresetDataV1(), { id: receipt.target && 'presetId' in receipt.target ? receipt.target.presetId : '', name: 'in_use' }, path => {
                const id = receipt.assignedIds[path];
                if (id === undefined)
                    throw Error('PRESET_RECEIPT_ASSIGNED_ID_MISSING');
                return id;
            });
            if (receipt.profileResolution)
                restoreCommunityProfileResolution(restored.preset, receipt.profileResolution);
            data = restored.data;
        }
        const helper = data?.extensions.tavern_helper, variables = helper && typeof helper === 'object' && !Array.isArray(helper) ? helper.variables : undefined, desired = variables && typeof variables === 'object' && !Array.isArray(variables) ? variables : {}, runtimeTarget = receipt.target?.kind === 'in-use' ? receipt.target : undefined;
        return { receipt: copy(receipt), target: copy(receipt.target),
            ...receipt.result.kind === 'boolean' ? { value: receipt.result.value } : {}, ...data ? { data } : {},
            ...data && runtimeTarget ? { scopeVariables: { presetId: runtimeTarget.presetId, values: copy(desired) } } : {} };
    }
    function recoverAuthorOperation(operation) {
        const state = stored(), receipt = state.authorOperations?.[operation.operationId];
        if (!receipt)
            return;
        if (receipt.payloadSha256 !== operationPayload(operation))
            throw Error('PRESET_OPERATION_CONFLICT');
        if (state.authorPending?.operationId === operation.operationId)
            throw Error('COMMUNITY_AUTHOR_OPERATION_PENDING');
        return operationResult(operation, receipt);
    }
    async function manage(sessionId, operation, callerCurrent) {
        const payloadSha256 = operationPayload(operation);
        return withTavernLock(table, COMMUNITY_PRESETS_KEY, async () => {
            let mayHaveBeenAccepted = false;
            try {
                const existing = stored().authorOperations?.[operation.operationId];
                if (existing) {
                    mayHaveBeenAccepted = true;
                    if (existing.payloadSha256 !== payloadSha256)
                        throw Error('PRESET_OPERATION_CONFLICT');
                    await finishPending();
                    return operationResult(operation, existing);
                }
                await finishPending();
                callerCurrent();
                const state = writeState(), command = operation.command, assignedIds = {};
                if (operation.expectedRevision !== state.revision)
                    throw Error('PRESET_REVISION_CONFLICT');
                if (operation.schemaVersion !== 1 || operation.origin.sessionId !== sessionId)
                    throw Error('PRESET_OPERATION_ORIGIN_INVALID');
                const assign = (path) => assignedIds[path] ?? (assignedIds[path] = randomUUID()), selected = () => scopeSelection(state, sessionId, 'conversation'), resolve = (target) => {
                    if (target.kind === 'saved') {
                        const preset = state.presets.find(row => row.id === target.presetId);
                        if (!preset)
                            throw Error('PRESET_NOT_FOUND');
                        return preset;
                    }
                    if (target.conversationId !== rootOf(sessionId))
                        throw Error('PRESET_TARGET_UNAVAILABLE');
                    return effectivePreset(state, selected());
                };
                let target = null, result = { kind: 'void' }, normalized, changed = true, replaceVariables = false;
                let profileResolution;
                const acceptContent = async (next) => {
                    await resolveCommunityProfileConfiguration(next.preset, runtime?.evaluateProfileConfiguration);
                    await resolveCommunityPresetControls(next.preset);
                    next.preset.contentRevision = state.revision + 1;
                    profileResolution = captureCommunityProfileResolution(next.preset);
                    // A first inline regex edit can materialize an empty working preset.
                    // Its void response and variable scope stay the same as any later regex edit.
                    if (command.kind !== 'replace-preset-regexes')
                        normalized = next.data;
                };
                const replace = async (address, data) => {
                    const previous = resolve(address), id = previous?.id ?? `community-${assign('working-preset')}`, next = communityPresetFromDataV1(data, { id, name: previous?.name ?? 'in_use' }, assign, previous ?? undefined, command.kind === 'replace' ? command.explicitSettings : undefined);
                    await acceptContent(next);
                    if (address.kind === 'saved') {
                        state.presets[state.presets.findIndex(row => row.id === id)] = next.preset;
                        // A plan pack is an independent document. Keep unresolved entries
                        // for preview and for a later version which restores the prompt.
                        target = address;
                    }
                    else {
                        // Player sampling consent and scope settings aren't Helper DTO fields.
                        const current = selected();
                        // Compare the two content seeds, not the live scope. A later
                        // replaceVariables write may already have superseded both.
                        replaceVariables = !previous || !isDeepStrictEqual(communityPresetHelperVariablesV1(previous), communityPresetHelperVariablesV1(next.preset));
                        publishWorking(current, next.preset);
                        target = { ...address, presetId: id };
                    }
                };
                if (command.kind === 'create' || command.kind === 'create-or-replace') {
                    const saved = state.presets.find(preset => preset.name === command.name), inUse = command.name === 'in_use';
                    if (command.kind === 'create' && (saved || inUse)) {
                        result = { kind: 'boolean', value: false };
                        changed = false;
                        target = saved ? { kind: 'saved', presetId: saved.id } : null;
                    }
                    else if (saved || inUse) {
                        await replace(inUse ? { kind: 'in-use', conversationId: rootOf(sessionId) } : { kind: 'saved', presetId: saved.id }, command.data ?? communityDefaultPresetDataV1());
                        result = { kind: 'boolean', value: false };
                    }
                    else {
                        if (!command.name)
                            throw Error('PRESET_NAME_REQUIRED');
                        const id = `community-${assign('saved-preset')}`, next = communityPresetFromDataV1(command.data ?? communityDefaultPresetDataV1(), { id, name: command.name }, assign);
                        await acceptContent(next);
                        state.presets.push(next.preset);
                        target = { kind: 'saved', presetId: id };
                        result = { kind: 'boolean', value: true };
                    }
                }
                else if (command.kind === 'replace')
                    await replace(command.target, command.data);
                else if (command.kind === 'replace-preset-regexes') {
                    const previous = resolve(command.target);
                    if (!previous) {
                        const initial = communityDefaultPresetDataV1();
                        initial.extensions.regex_scripts = copy(command.rules);
                        await replace(command.target, initial);
                    }
                    else {
                        const next = copy(previous);
                        next.regexes = communityRegexesFromTavernDto(command.rules, previous.regexes);
                        if (next.regexSource === 'none' && next.regexes.length)
                            next.regexSource = 'native';
                        next.extensions = { ...communityPresetExtensionsV1(next) };
                        delete next.extensions.regex_scripts;
                        await resolveCommunityPresetControls(next);
                        next.contentRevision = state.revision + 1;
                        if (command.target.kind === 'saved') {
                            state.presets[state.presets.findIndex(row => row.id === next.id)] = next;
                            target = command.target;
                        }
                        else {
                            publishWorking(selected(), next);
                            target = { ...command.target, presetId: next.id };
                        }
                    }
                }
                else if (command.kind === 'replace-global-regexes') {
                    const globals = state.regexes.filter(library => library.binding.scope === 'global'), first = globals[0], prior = globals.flatMap(library => library.rules.map(row => ({ ...row, raw: communityTavernRegexRawV1(row) }))), rules = communityRegexesFromTavernDto(command.rules, prior);
                    target = { kind: 'global-regexes' };
                    if (!first && !rules.length)
                        changed = false;
                    else {
                        const replacement = { id: first?.id ?? `regex-${assign('global-regex-library')}`, name: first?.name ?? 'Global regexes', rules,
                            binding: { scope: 'global', id: null } };
                        let inserted = false;
                        state.regexes = state.regexes.flatMap(library => {
                            if (library.binding.scope !== 'global')
                                return [library];
                            if (inserted)
                                return [];
                            inserted = true;
                            return [replacement];
                        });
                        if (!inserted)
                            state.regexes.push(replacement);
                    }
                }
                else if (command.kind === 'delete' || command.kind === 'load' || command.kind === 'rename') {
                    const saved = command.name === 'in_use' || command.presetId === null ? undefined : state.presets.find(preset => preset.id === command.presetId);
                    result = { kind: 'boolean', value: !!saved };
                    changed = !!saved;
                    if (saved) {
                        target = { kind: 'saved', presetId: saved.id };
                        if (command.kind === 'delete')
                            deleteSavedPreset(state, saved.id);
                        else if (command.kind === 'load') {
                            const current = selected();
                            current.presetId = saved.id;
                            current.features = {};
                            current.regexOrder = null;
                            publishWorking(current, copy(saved));
                        }
                        else if (!command.newName || command.newName === 'in_use' || state.presets.some(row => row.id !== saved.id && row.name === command.newName)) {
                            result = { kind: 'boolean', value: false };
                            changed = false;
                        }
                        else if (saved.name === command.newName)
                            changed = false;
                        else
                            state.presets[state.presets.indexOf(saved)] = { ...saved, name: command.newName, contentRevision: state.revision + 1 };
                    }
                }
                else
                    throw Error('PRESET_COMMAND_INVALID');
                callerCurrent();
                if (changed)
                    state.revision++;
                const receipt = { schemaVersion: 1, operationId: operation.operationId, payloadSha256,
                    origin: copy(operation.origin), target, result, assignedIds, revision: state.revision, ...profileResolution ? { profileResolution } : {} };
                state.authorOperations = { ...state.authorOperations, [operation.operationId]: receipt };
                const accepted = operationResult(operation, receipt, normalized);
                // This seed is private to first publication. It never belongs to the
                // load/delete response or its retry, which only report their outcome.
                let preparation = accepted;
                if (result.kind === 'boolean' && result.value && (command.kind === 'load' || command.kind === 'delete')) {
                    const selection = state.conversations[rootOf(sessionId)] ?? state.global, current = effectivePreset(state, selection);
                    if (current)
                        preparation = { ...accepted,
                            scopeVariables: { presetId: current.id, values: copy(communityPresetHelperVariablesV1(current)) } };
                }
                const update = preparation.scopeVariables && (preparation.target?.kind !== 'in-use' || replaceVariables)
                    ? runtime?.prepare(preparation) : undefined;
                if (update)
                    state.authorPending = { schemaVersion: 1, operationId: operation.operationId, update: copy(update) };
                // Storage may accept this operation even when its acknowledgement fails.
                mayHaveBeenAccepted = true;
                try {
                    await table.put(COMMUNITY_PRESETS_KEY, state);
                }
                catch (error) {
                    const actual = stored().authorOperations?.[operation.operationId];
                    if (!actual || actual.payloadSha256 !== payloadSha256)
                        throw error;
                    await finishPending();
                    return operationResult(operation, actual, normalized);
                }
                await finishPending();
                return accepted;
            }
            catch (error) {
                if (mayHaveBeenAccepted)
                    throw error;
                throw new CommunityAuthorPresetRefusalV1(operation.operationId, error instanceof Error ? error.message : String(error));
            }
        });
    }
    // Named generation reads only the author's actual settings. The editor DTO
    // includes defaults that must never become request overrides by accident.
    function savedParameters(presetId) {
        return stored().presets.find(row => row.id === presetId)?.parameters;
    }
    return { read, policy, auxiliaryPolicy, selectAuxiliary, auxiliaryPrompts, readonlyPreset, ejsPreset, readonlyGlobalRegexes, mutate, mutateRegex, ensureControls,
        savedParameters, previewRegexPolicy,
        savedPreset(id) { return copy(stored().presets.find(item => item.id === id)); },
        authorCatalog, authorTarget, manage, recoverAuthorOperation, settleAuthorPending, withAuthorRuntime,
        configurations(sessionId, presetId) {
            const conversationId = rootOf(sessionId);
            return copy(stored().configurationWrites.filter(row => row.presetId === presetId).map(row => ({ ...row,
                writes: row.writes.filter(write => write.scope === 'global' || row.conversationId === null || row.conversationId === conversationId) })));
        }, summary(sessionId) {
            const value = policy(sessionId);
            return { revision: value.revision, fingerprint: value.fingerprint, presetId: value.preset?.id ?? null,
                name: value.preset?.name ?? null, regexes: value.regexes.length + (value.preset?.regexes.length ?? 0) };
        }, previewPlans(sessionId, presetId, planIds, scope = 'conversation', izumiLayout = false) {
            const state = stored(), preset = state.presets.find(p => p.id === presetId);
            if (!preset)
                throw Error('社区预设不存在');
            const { effective, applied } = preparedPlans(state, sessionId, scope, preset, planIds, izumiLayout);
            return communityPlanPreview(effective, applied);
        }, exportPlanPack(id) {
            const pack = stored().planPacks[id];
            return pack ? copy(exportCommunityIzumiPlanPack(pack)) : null;
        }, exportPreset(id) {
            const preset = stored().presets.find(p => p.id === id);
            if (!preset)
                throw Error('社区预设不存在');
            return exportPreset(preset);
        }, exportWorking(sessionId, scope) {
            const active = policy(sessionId), preset = scope === 'global' ? active.globalPreset : active.preset;
            if (!preset)
                throw Error('该范围没有正在使用的社区预设');
            return exportPreset(preset, 'working');
        } };
}
