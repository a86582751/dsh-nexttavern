// Generated from runtime/alpha3/src/core/community-preset-import.ts; edit the TypeScript source.
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { extractCommunityPresetProfile } from './community-preset-profiles.js';
import { annotateCommunityIzumiPrompts } from './community-preset-plans.js';
import { COMMUNITY_PRESET_DEFAULT_SETTINGS_V1 as defaultSettings, communityRegexOccurrencesV1, orderedCommunityPresetPrompts } from './community-preset-types.js';
export { communityDefaultPresetDataV1 } from './community-preset-types.js';
export const COMMUNITY_PRESET_MARKERS = [
    'worldInfoBefore', 'worldInfoAfter', 'charDescription', 'charPersonality',
    'scenario', 'personaDescription', 'dialogueExamples', 'chatHistory',
];
const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value) ? value : {};
const array = (value) => Array.isArray(value) ? value : [];
const text = (value, fallback = '') => typeof value === 'string' ? value : fallback;
const number = (value, fallback) => typeof value === 'number' ? value : fallback;
function injectionPosition(value) {
    const position = Number(value);
    return position === 1 || position === 2 ? position : 0;
}
export function normalizeCommunityRegexes(value, origin = 'document') {
    const rules = Array.isArray(value) ? value : [value];
    return rules.filter(item => item && typeof item === 'object').map((item, index) => {
        const values = record(item), raw = origin === 'editor' ? record(values.raw) : values;
        const placement = Array.isArray(values.placement) ? values.placement : String(values.placement ?? '').split(/[\s,]+/).filter(Boolean);
        const trims = Array.isArray(values.trimStrings) ? values.trimStrings : [values.trimStrings];
        return {
            id: text(values.id, `regex-${index + 1}`), scriptName: text(values.scriptName ?? values.script_name ?? values.name, `Regex ${index + 1}`),
            findRegex: text(values.findRegex ?? values.find_regex), replaceString: text(values.replaceString ?? values.replace_string),
            trimStrings: trims.filter((v) => typeof v === 'string' && v !== ''),
            placement: placement.map(Number), disabled: values.disabled === true || values.enabled === false,
            markdownOnly: values.markdownOnly === true, promptOnly: values.promptOnly === true, runOnEdit: values.runOnEdit === true,
            substituteRegex: number(values.substituteRegex, 0), minDepth: typeof values.minDepth === 'number' ? values.minDepth : null,
            maxDepth: typeof values.maxDepth === 'number' ? values.maxDepth : null, raw,
        };
    });
}
/** Fixed TavernHelper DTO projection of the original library rule, before
 * execution adds its origin-specific identity or filters active placements. */
export function communityTavernRegexDto(row) {
    return { id: row.id, script_name: row.scriptName, enabled: !row.disabled,
        find_regex: row.findRegex, trim_strings: [...row.trimStrings], replace_string: row.replaceString,
        source: { user_input: row.placement.includes(1), ai_output: row.placement.includes(2),
            slash_command: row.placement.includes(3), world_info: row.placement.includes(5), reasoning: row.placement.includes(6) },
        destination: { display: row.markdownOnly, prompt: row.promptOnly }, run_on_edit: row.runOnEdit,
        min_depth: row.minDepth, max_depth: row.maxDepth };
}
export function communityTavernRegexRawV1({ raw, ...rule }) {
    // Both callers already own these fields. Merging the document only writes top-level keys.
    return { ...raw, ...rule };
}
const placements = [[1, 'user_input'], [2, 'ai_output'], [3, 'slash_command'], [5, 'world_info'], [6, 'reasoning']];
function setDisabled(raw, disabled) {
    if ((raw.disabled === true || raw.enabled === false) === disabled)
        return;
    if ('enabled' in raw)
        raw.enabled = !disabled;
    if ('disabled' in raw || !('enabled' in raw))
        raw.disabled = disabled;
}
/** Only the five named placements and the management fields are editable in Helper. */
function regexDocuments(value, previous = []) {
    const previousRule = communityRegexOccurrencesV1(previous);
    return value.map((rule, index) => {
        const old = previousRule(text(rule.id)), source = record(rule.source), destination = record(rule.destination);
        const placement = placements.filter(([, name]) => source[name] === true).map(([id]) => id);
        const raw = old ? { ...old.raw } : { id: text(rule.id, `regex-${index + 1}`), substituteRegex: 0 };
        if (!old || placements.some(([id]) => old.placement.includes(id) !== placement.includes(id))) {
            if (old)
                placement.push(...old.placement.filter(id => !placements.some(([known]) => known === id)));
            raw.placement = placement;
        }
        setDisabled(raw, rule.enabled === false);
        const fields = {
            scriptName: rule.script_name, findRegex: rule.find_regex, replaceString: rule.replace_string, trimStrings: rule.trim_strings,
            markdownOnly: destination.display === true, promptOnly: destination.prompt === true, runOnEdit: rule.run_on_edit === true,
            minDepth: rule.min_depth, maxDepth: rule.max_depth,
        };
        for (const key of Object.keys(fields)) {
            const current = fields[key];
            if (current !== undefined && (!old || old[key] !== current && !isDeepStrictEqual(old[key], current)))
                raw[key] = current;
        }
        return raw;
    });
}
export function communityRegexesFromTavernDto(value, previous) {
    return normalizeCommunityRegexes(regexDocuments(value, previous));
}
const systemPrompts = new Set(['main', 'nsfw', 'jailbreak', 'enhanceDefinitions']);
export const isCommunityPresetSystemPrompt = (prompt) => systemPrompts.has(prompt.id);
export const isCommunityPresetPlaceholderPrompt = (prompt) => COMMUNITY_PRESET_MARKERS.includes(prompt.id);
export const isCommunityPresetNormalPrompt = (prompt) => !isCommunityPresetSystemPrompt(prompt) && !isCommunityPresetPlaceholderPrompt(prompt);
const settingFields = {
    max_context: 'openai_max_context', max_completion_tokens: 'openai_max_tokens', reply_count: 'n', should_stream: 'stream_openai',
    temperature: 'temperature', frequency_penalty: 'frequency_penalty', presence_penalty: 'presence_penalty',
    repetition_penalty: 'repetition_penalty', top_p: 'top_p', min_p: 'min_p', top_k: 'top_k', top_a: 'top_a', seed: 'seed',
    squash_system_messages: 'squash_system_messages', reasoning_effort: 'reasoning_effort', request_thoughts: 'show_thoughts',
    request_images: 'request_images', enable_function_calling: 'function_calling', enable_web_search: 'enable_web_search',
    allow_sending_videos: 'video_inlining', wrap_user_messages_in_quotes: 'wrap_in_quotes',
};
const runtimeSettings = { temperature: 'temp_openai', frequency_penalty: 'freq_pen_openai',
    presence_penalty: 'pres_pen_openai', repetition_penalty: 'repetition_penalty_openai', top_p: 'top_p_openai',
    min_p: 'min_p_openai', top_k: 'top_k_openai', top_a: 'top_a_openai' };
export function communityPresetParameterV1(parameters, key) {
    const field = settingFields[key] ?? key, alias = runtimeSettings[key];
    return parameters[field] ?? (alias ? parameters[alias] : undefined) ?? parameters[key];
}
const parameterFields = new Set([...Object.keys(settingFields), ...Object.values(settingFields), ...Object.values(runtimeSettings),
    'max_context_unlocked', 'image_inlining', 'inline_image_quality', 'names_behavior']);
export function communityPresetExtensionsV1(preset) {
    const extensions = preset.extensions ?? record(preset.source.raw.extensions), native = record(extensions.nexttavern);
    if (record(native.profileConfiguration).kind === 'module') {
        const { controlAnswers: _initial, ...declaration } = record(native.profileConfiguration);
        return { ...extensions, nexttavern: { ...native, profileConfiguration: { ...declaration,
                    ...preset.profile.controlAnswers !== undefined ? { controlAnswers: preset.profile.controlAnswers } : {} } } };
    }
    if (preset.profile.id === 'standard' && !preset.profile.groups.length && !preset.profile.actions.length
        && !Object.keys(preset.profile.configuration).length && preset.profile.transport.kind === 'standard'
        && Object.keys(preset.profile.transport).length === 1)
        return extensions;
    const declaration = record(native.profileConfiguration), value = record(declaration.value);
    const profile = { ...preset.profile };
    if (value.id === undefined)
        delete profile.id;
    if (value.version === undefined)
        delete profile.version;
    return { ...extensions, nexttavern: { ...native, profile: preset.profile.id,
            profileConfiguration: { ...declaration, schemaVersion: 1, kind: 'data', value: profile } } };
}
export function communityPresetHelperVariablesV1(preset) {
    return record(record((preset.extensions ?? record(preset.source.raw.extensions)).tavern_helper).variables);
}
function helperSettings(parameters) {
    const settings = { ...defaultSettings, ...Object.fromEntries(Object.entries(parameters).filter(([key]) => !parameterFields.has(key))) };
    for (const key of Object.keys(settingFields)) {
        const value = communityPresetParameterV1(parameters, key);
        if (value !== undefined)
            settings[key] = value;
    }
    if (parameters.image_inlining !== undefined)
        settings.allow_sending_images = parameters.image_inlining === false
            ? 'disabled' : parameters.inline_image_quality ?? 'auto';
    if (parameters.names_behavior !== undefined)
        settings.character_name_prefix =
            { '-1': 'none', '0': 'default', '2': 'content', '1': 'completion' }[String(parameters.names_behavior)] ?? 'none';
    return settings;
}
export function communityPresetDataV1(preset) {
    const settings = structuredClone(helperSettings(preset.parameters)), prompt = (row) => ({ id: row.identifier, name: row.name,
        enabled: row.enabled, role: row.role, ...!systemPrompts.has(row.identifier) ? { position: row.injectionPosition === 1
                ? { type: 'in_chat', depth: row.injectionDepth, order: row.injectionOrder } : { type: 'relative' } } : {},
        ...!row.marker ? { content: row.content } : {}, ...row.raw.extra ? { extra: structuredClone(record(row.raw.extra)) } : {} });
    const ordered = orderedCommunityPresetPrompts(preset), extensions = structuredClone(communityPresetExtensionsV1(preset));
    extensions.regex_scripts = preset.regexes.map(communityTavernRegexDto);
    return { settings, prompts: ordered.map(prompt), prompts_unused: preset.prompts.filter(row => row.unused).map(prompt), extensions };
}
export function normalizeCommunityPresetDataV1(value, assignId) {
    if (!value || !Array.isArray(value.prompts) || !Array.isArray(value.prompts_unused))
        throw Error('PRESET_PROMPTS_REQUIRED');
    const used = new Set(), prompts = (rows, collection) => rows.map((row, index) => {
        let id = text(row.id);
        if (!id || used.has(id)) {
            if (id && !isCommunityPresetNormalPrompt({ id }))
                throw Error('PRESET_DUPLICATE_SYSTEM_PROMPT');
            id = assignId(`${collection}/${index}`);
        }
        used.add(id);
        const placeholder = isCommunityPresetPlaceholderPrompt({ id }), system = isCommunityPresetSystemPrompt({ id });
        return { id, name: text(row.name, id), enabled: row.enabled !== false,
            role: row.role === 'assistant' || row.role === 'user' ? row.role : 'system',
            ...!system ? { position: row.position?.type === 'in_chat'
                    ? { type: 'in_chat', depth: row.position.depth, order: row.position.order } : { type: 'relative' } } : {},
            ...!placeholder ? { content: text(row.content) } : {}, ...row.extra ? { extra: structuredClone(record(row.extra)) } : {} };
    }), active = prompts(value.prompts, 'prompts'), unused = prompts(value.prompts_unused, 'prompts_unused');
    return { settings: { ...defaultSettings, ...structuredClone(record(value.settings)) },
        prompts: active, prompts_unused: unused, extensions: structuredClone(record(value.extensions)) };
}
// A full DTO contains editor defaults. A patch can explicitly supply the
// same value, including zero, even when the imported file omitted the field.
function presetParameters(settings, previous, explicitSettings) {
    const baseline = previous && helperSettings(previous);
    const parameters = {
        ...previous ? Object.fromEntries(Object.entries(previous).filter(([key]) => parameterFields.has(key))) : { max_context_unlocked: true },
        ...Object.fromEntries(Object.entries(settings).filter(([key]) => !Object.hasOwn(defaultSettings, key))),
    };
    for (const [key, value] of Object.entries(settings)) {
        if (!Object.hasOwn(defaultSettings, key))
            continue;
        if (baseline && baseline[key] === value && !explicitSettings?.includes(key))
            continue;
        if (key === 'allow_sending_images') {
            parameters.image_inlining = value !== 'disabled';
            parameters.inline_image_quality = value === 'disabled' ? 'auto' : value;
        }
        else if (key === 'character_name_prefix') {
            parameters.names_behavior = { none: -1, default: 0, content: 2, completion: 1 }[String(value)] ?? -1;
        }
        else {
            const alias = runtimeSettings[key], field = settingFields[key];
            if (key in parameters)
                parameters[key] = value;
            if (field in parameters || !(key in parameters) && !(alias && alias in parameters))
                parameters[field] = value;
            if (alias && alias in parameters)
                parameters[alias] = value;
        }
    }
    return parameters;
}
function promptDocument(row, grouped, index) {
    const raw = { ...row.raw };
    if (row.identifier !== text(raw.identifier, `prompt-${index + 1}`))
        raw.identifier = row.identifier;
    if (row.name !== text(raw.name, row.identifier))
        raw.name = row.name;
    if (row.content !== text(raw.content))
        raw.content = row.content;
    const role = raw.role === 'user' || raw.role === 'assistant' ? raw.role : 'system';
    if (row.role !== role)
        raw.role = row.role;
    if (row.injectionPosition !== injectionPosition(raw.injection_position))
        raw.injection_position = row.injectionPosition;
    if (row.injectionDepth !== number(raw.injection_depth, 4))
        raw.injection_depth = row.injectionDepth;
    if (row.injectionOrder !== number(raw.injection_order, 100))
        raw.injection_order = row.injectionOrder;
    // Active group switches belong to the order, not the shared prompt body.
    if ((!grouped || row.unused) && row.enabled !== (raw.enabled !== false))
        raw.enabled = row.enabled;
    return raw;
}
function helperPrompts(data, previous, grouped) {
    const prior = new Map(previous?.prompts.map(row => [row.identifier, row]));
    const byId = new Map(data.prompts.map(row => [row.id, row]));
    // Retain the author's body layout independently of the edited order. Removed
    // IDs never enter the result. The unused array has its own author-defined order.
    const unused = new Set(data.prompts_unused.map(row => row.id));
    const layout = [];
    let nextUnused = 0;
    if (previous && grouped) {
        for (const old of previous.prompts) {
            if (unused.has(old.identifier) && nextUnused < data.prompts_unused.length) {
                layout.push(data.prompts_unused[nextUnused++]);
                continue;
            }
            const row = byId.get(old.identifier);
            if (!row)
                continue;
            layout.push(row);
            byId.delete(row.id);
        }
    }
    layout.push(...byId.values(), ...data.prompts_unused.slice(nextUnused));
    return layout.map((row, index) => {
        const old = prior.get(row.id), position = row.position;
        if (!old)
            return { identifier: row.id, name: row.name, enabled: row.enabled, role: row.role,
                system_prompt: !isCommunityPresetNormalPrompt(row), marker: isCommunityPresetPlaceholderPrompt(row),
                ...!isCommunityPresetSystemPrompt(row) && !['dialogueExamples', 'chatHistory'].includes(row.id)
                    ? { injection_position: position?.type === 'in_chat' ? 1 : 0,
                        injection_depth: position?.type === 'in_chat' ? position.depth : 4,
                        injection_order: position?.type === 'in_chat' ? position.order : 100 } : {},
                ...!isCommunityPresetPlaceholderPrompt(row) ? { content: row.content ?? '' } : {}, ...row.extra ? { extra: row.extra } : {}, forbid_overrides: false };
        // Helper has no attached position. Its relative view can clear an absolute
        // position, but must not silently detach an existing message attachment.
        const raw = promptDocument({ ...old, name: row.name, role: row.role, content: row.content ?? old.content,
            enabled: row.enabled, unused: unused.has(row.id),
            injectionPosition: position?.type === 'in_chat' ? 1 : position && old.injectionPosition === 1 ? 0 : old.injectionPosition,
            injectionDepth: position?.type === 'in_chat' ? position.depth : old.injectionDepth,
            injectionOrder: position?.type === 'in_chat' ? position.order : old.injectionOrder }, grouped, index);
        if (row.extra)
            raw.extra = row.extra;
        else if (raw.extra)
            delete raw.extra;
        return raw;
    });
}
function writeRegexes(parameters, extensions, source, rules) {
    if (source === 'spreset') {
        const spreset = record(extensions.SPreset);
        extensions.SPreset = { ...spreset, RegexBinding: { ...record(spreset.RegexBinding), regexes: rules } };
    }
    else if (source === 'legacy') {
        if (Array.isArray(parameters.regex_scripts))
            parameters.regex_scripts = rules;
        else if (Array.isArray(extensions.regexes))
            extensions.regexes = rules;
        else
            parameters.regexes = rules;
    }
    else if (source === 'native' || rules.length)
        extensions.regex_scripts = rules;
}
function hasOrder(preset) {
    return preset.characterId !== null || preset.promptOrder.length > 0 || preset.prompts.some(row => row.unused);
}
export function communityPresetFromDataV1(value, options, assignId, previous, explicitSettings) {
    const data = normalizeCommunityPresetDataV1(value, assignId), parameters = presetParameters(data.settings, previous?.parameters, explicitSettings);
    const grouped = !previous || hasOrder(previous) || data.prompts_unused.length > 0;
    // Helper addresses the effective rules through regex_scripts. Keep the other
    // containers as supplied, including on receipt replay without the prior file.
    const extensions = data.extensions, rules = extensions.regex_scripts;
    // JS-Slash-Runner fromPreset detects the wire format from the first rule,
    // not from incidental extension fields on later native documents.
    if (Array.isArray(rules) && Object.hasOwn(record(rules[0]), 'source'))
        extensions.regex_scripts = regexDocuments(rules.map(record), previous?.regexes);
    const raw = { ...parameters, prompts: helperPrompts(data, previous, grouped), extensions,
        ...grouped ? { prompt_order: [{ character_id: previous?.characterId ?? 100001,
                    order: data.prompts.map(row => ({ identifier: row.id, enabled: row.enabled })) }] } : {} };
    const preset = readPreset(raw, options, previous?.source);
    if (previous && Array.isArray(rules) && (previous.regexSource !== 'none' || !rules.length))
        preset.regexSource = previous.regexSource;
    // Profile resolution can still change the DTO before the state owner publishes it.
    return { preset, get data() { return communityPresetDataV1(preset); } };
}
function selectedGroup(orders) {
    return orders.find(order => String(order.character_id) === '100001') ?? orders[0];
}
function exportOrder(preset) {
    const original = preset.source.raw.prompt_order;
    if (!hasOrder(preset))
        return original;
    const groups = array(original).map(record), selected = selectedGroup(groups);
    const byId = new Map(preset.prompts.map(row => [row.identifier, row]));
    const entries = new Map(array(selected?.order).map(item => [text(record(item).identifier), record(item)]));
    const order = preset.promptOrder.map(row => {
        const old = entries.get(row.identifier), prompt = byId.get(row.identifier), enabled = prompt?.enabled ?? row.enabled;
        if (!old)
            return { identifier: row.identifier, enabled };
        const initial = old.enabled ?? prompt?.raw.enabled ?? true;
        return initial === enabled ? old : { ...old, enabled };
    });
    if (!selected)
        return [{ character_id: preset.characterId ?? 100001, order }];
    const removed = new Set();
    if (groups.length > 1)
        array(preset.source.raw.prompts).forEach((item, index) => {
            const id = text(record(item).identifier, `prompt-${index + 1}`);
            if (!byId.has(id))
                removed.add(id);
        });
    return groups.map(group => {
        if (group === selected)
            return order.length || Array.isArray(group.order) ? { ...group, order } : group;
        if (!removed.size || !Array.isArray(group.order))
            return group;
        return { ...group, order: group.order.filter(item => !removed.has(text(record(item).identifier))) };
    });
}
// SillyTavern openai.js sensitiveFields at 06bde93. Working exports exclude
// connection details; original and library exports preserve author data.
const connectionFields = ['reverse_proxy', 'proxy_password', 'custom_url', 'custom_include_body', 'custom_exclude_body',
    'custom_include_headers', 'vertexai_region', 'vertexai_express_project_id', 'azure_base_url', 'azure_deployment_name',
    'workers_ai_account_id'];
export function exportCommunityPresetV1(preset, target = 'library') {
    const extensions = { ...communityPresetExtensionsV1(preset) }, native = record(extensions.nexttavern), extra = record(preset.profile.configuration.extraParameters), parameters = { ...preset.parameters };
    if (target === 'working')
        for (const field of connectionFields)
            delete parameters[field];
    if (typeof extra.enabled === 'boolean')
        extensions.nexttavern = { ...native, extraParameters: extra.enabled };
    const rules = preset.regexes.map(rule => {
        const raw = { ...rule.raw };
        setDisabled(raw, rule.disabled);
        return raw;
    });
    writeRegexes(parameters, extensions, preset.regexSource, rules);
    const order = exportOrder(preset), grouped = Array.isArray(order) && order.length > 0;
    const prompts = preset.prompts.map((row, index) => promptDocument(row, grouped, index));
    return structuredClone({ ...parameters, prompts, ...order !== undefined ? { prompt_order: order } : {},
        ...Object.keys(extensions).length || preset.source.raw.extensions !== undefined ? { extensions } : {} });
}
export function parseCommunityPreset(input, options) {
    return readPreset(record(input), options);
}
function importedSource(raw, options) {
    const rawText = options.rawText || JSON.stringify(raw);
    return { fileName: options.fileName ?? '', sha256: createHash('sha256').update(rawText).digest('hex'),
        version: raw.version ?? raw.preset_version ?? null, rawText, raw, rawTextOrigin: options.rawText ? 'text' : 'object' };
}
function readPreset(raw, options, source) {
    if (!Array.isArray(raw.prompts))
        throw Error('社区预设需要 prompts 数组');
    const selected = selectedGroup(array(raw.prompt_order).map(record));
    const entries = array(selected?.order).map(record);
    const promptOrder = entries.map(entry => ({ identifier: text(entry.identifier), enabled: entry.enabled !== false }));
    const ordered = new Map(promptOrder.map((entry, index) => [entry.identifier, index]));
    const prompts = raw.prompts.map((item, index) => {
        const p = record(item), identifier = text(p.identifier, `prompt-${index + 1}`), orderIndex = ordered.get(identifier);
        let enabled = p.enabled !== false;
        if (orderIndex !== undefined) {
            if (entries[orderIndex].enabled == null)
                promptOrder[orderIndex].enabled = enabled;
            else
                enabled = promptOrder[orderIndex].enabled;
        }
        return {
            identifier, name: text(p.name, identifier), content: text(p.content),
            role: p.role === 'user' || p.role === 'assistant' ? p.role : 'system', enabled,
            marker: COMMUNITY_PRESET_MARKERS.includes(identifier) ? identifier : null,
            injectionPosition: injectionPosition(p.injection_position), injectionDepth: number(p.injection_depth, 4),
            injectionOrder: number(p.injection_order, 100), readOnly: p.readOnly === true, hidden: p.spreset_hidden === true,
            configurationOnly: /^spreset(?:[_\s-]|$)/i.test(identifier) || /^SPreset(?:配置|设置|$)/i.test(text(p.name)),
            unused: selected !== undefined && orderIndex === undefined, raw: p,
        };
    });
    const extensions = record(raw.extensions), spreset = record(extensions.SPreset);
    const candidates = [
        ['native', extensions.regex_scripts], ['spreset', record(spreset.RegexBinding).regexes],
        ['legacy', raw.regex_scripts ?? extensions.regexes ?? raw.regexes],
    ];
    const chosen = candidates.find(([, value]) => Array.isArray(value));
    const parameters = Object.fromEntries(Object.entries(raw).filter(([key]) => !['prompts', 'prompt_order', 'extensions'].includes(key)));
    const profile = extractCommunityPresetProfile(raw);
    if (profile.transport.kind === 'izumi')
        annotateCommunityIzumiPrompts(prompts, promptOrder);
    const { regex_scripts: _inline, ...extraExtensions } = extensions;
    return {
        schema: 'community-presets.v1', version: 1, id: options.id, name: options.name,
        source: source ?? importedSource(raw, options),
        prompts, promptOrder, characterId: selected ? Number(selected.character_id) : null,
        regexes: chosen ? normalizeCommunityRegexes(chosen[1]) : [], regexSource: chosen?.[0] ?? 'none', parameters,
        // On a Helper edit the DTO is already detached from the original source.
        extensions: source ? extraExtensions : structuredClone(extraExtensions), profile,
    };
}
