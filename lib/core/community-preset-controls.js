// Generated from runtime/alpha3/src/core/community-preset-controls.ts; edit the TypeScript source.
import { boundedRegexNameMatrix, worldbookRegex } from './bounded-regex.js';
import { communityBetweenOptions, communityPresetControlStateV1, communityPresetConfiguredPromptV1, communityPresetParameterSpanV1, orderedCommunityPresetPrompts } from './community-preset-types.js';
export { communityBetweenOptions } from './community-preset-types.js';
const object = (value) => value && typeof value === 'object' && !Array.isArray(value) ? value : {};
const list = (value) => Array.isArray(value) ? value : [];
const text = (value) => typeof value === 'string' ? value : '';
const strings = (value) => list(value).filter((value) => typeof value === 'string');
function rangeBasis(preset) {
    const prompts = orderedCommunityPresetPrompts(preset);
    const basis = JSON.stringify(prompts.map(prompt => [prompt.identifier, prompt.name, prompt.marker, prompt.configurationOnly]));
    return { prompts, identity: (option) => JSON.stringify([basis, option.match]) };
}
/** Replay refers to the submitted command's group order, independent of later
 * library edits. Save the resulting IDs without duplicating any script text. */
export function captureCommunityProfileResolution(preset) {
    const declaration = object(object(preset.extensions?.nexttavern).profileConfiguration);
    if (declaration.kind === 'module')
        return { kind: 'module', clockEpochMs: declaration.clockEpochMs,
            randomSeed: declaration.randomSeed,
            // A module can supply initial answers absent from the submitted DTO.
            ...declaration.controlAnswers === undefined && preset.profile.controlAnswers ? { controlAnswers: preset.profile.controlAnswers } : {} };
    if (!preset.profile.groups.length)
        return;
    const matches = preset.profile.groups.flatMap((row, group) => row.options.flatMap(({ raw, match }, option) => match ? [{ group, option, ids: raw.resolvedPromptIds }] : []));
    if (matches.length)
        return { kind: 'ranges', matches };
}
export function restoreCommunityProfileResolution(preset, resolution) {
    if (resolution.kind === 'module') {
        const declaration = object(object(preset.extensions?.nexttavern).profileConfiguration);
        declaration.clockEpochMs = resolution.clockEpochMs;
        declaration.randomSeed = resolution.randomSeed;
        if (resolution.controlAnswers)
            preset.profile.controlAnswers = resolution.controlAnswers;
        else if (declaration.controlAnswers !== undefined)
            preset.profile.controlAnswers = object(declaration.controlAnswers);
        return;
    }
    const { identity } = rangeBasis(preset);
    for (const row of resolution.matches) {
        const option = preset.profile.groups[row.group].options[row.option];
        option.raw.resolvedPromptIds = row.ids;
        option.raw.resolvedRangeBasis = identity(option);
    }
}
export async function resolveCommunityPresetControls(preset, imported = false) {
    const candidates = preset.profile.groups.flatMap(group => group.options).filter(option => option.match);
    if (!candidates.length)
        return;
    const { prompts, identity } = rangeBasis(preset);
    const options = candidates.flatMap(option => {
        const key = identity(option);
        return imported || option.raw.resolvedRangeBasis !== key ? [{ option, key }] : [];
    });
    if (!options.length)
        return;
    const patterns = [], positions = new Map();
    const position = (source) => {
        const pattern = worldbookRegex(source, true), key = JSON.stringify(pattern);
        let index = positions.get(key);
        if (index === undefined) {
            index = patterns.length;
            positions.set(key, index);
            patterns.push(pattern);
        }
        return index;
    };
    const boundaries = options.map(({ option }) => [position(option.match.below), position(option.match.above)]);
    const matrix = await boundedRegexNameMatrix(patterns, prompts.map(prompt => prompt.name));
    for (const [index, { option, key }] of options.entries()) {
        const [lower, upper] = boundaries[index];
        const below = matrix[lower].indexOf(true);
        const above = below < 0 ? -1 : matrix[upper].findIndex((match, at) => at > below && match);
        option.raw.resolvedPromptIds = above < 0 ? [] : prompts.slice(below + 1, above)
            .filter(prompt => !prompt.marker && !prompt.configurationOnly).map(prompt => prompt.identifier);
        option.raw.resolvedRangeBasis = key;
    }
}
export function communityPresetControlAnswers(preset, request) {
    const group = preset.profile.groups.find(group => group.id === request.groupId);
    if (!group)
        throw Error('功能组不存在');
    const option = group.options.find(option => option.id === request.optionId);
    if (!option)
        throw Error('功能选项不存在');
    const answers = Object.assign(Object.create(null), communityPresetControlStateV1(preset), request.answers, object(request.value));
    if (group.mode === 'single' && request.enabled)
        for (const other of group.options)
            if (other !== option)
                answers[other.id] = false;
    if (option.type !== 'parameters')
        answers[option.id] = request.enabled;
    return answers;
}
/** The caller supplies detached working content. This owner publishes its control answers with the actual edits. */
export function applyCommunityPresetControl(next, request, predicates = [], answers = communityPresetControlAnswers(next, request)) {
    const group = next.profile.groups.find(group => group.id === request.groupId);
    if (!group)
        throw Error('功能组不存在');
    const option = group.options.find(option => option.id === request.optionId);
    if (!option)
        throw Error('功能选项不存在');
    if (!next.promptOrder.length)
        next.promptOrder = orderedCommunityPresetPrompts(next)
            .map(prompt => ({ identifier: prompt.identifier, enabled: prompt.enabled }));
    const writes = [], unresolved = [];
    const resolve = (key) => next.prompts.filter(prompt => prompt.identifier === key || prompt.name === key);
    const toggle = (key, enabled) => {
        const prompts = resolve(key);
        if (!prompts.length) {
            unresolved.push(key);
            return;
        }
        for (const prompt of prompts) {
            prompt.enabled = enabled;
            const row = next.promptOrder.find(row => row.identifier === prompt.identifier);
            if (row)
                row.enabled = enabled;
            else if (enabled) {
                next.promptOrder.push({ identifier: prompt.identifier, enabled });
                prompt.unused = false;
            }
        }
    };
    const enable = (keys, enabled) => keys.forEach(key => toggle(key, enabled));
    const optionTargets = (item) => {
        if (item.type !== 'between')
            return item.enable;
        return communityBetweenOptions(next, item).map(prompt => prompt.identifier);
    };
    if (group.mode === 'single' && request.enabled) {
        enable(group.disableGroup, false);
        enable(group.enableGroup, true);
        for (const other of group.options)
            enable(optionTargets(other), false);
    }
    if (option.type === 'between') {
        const selected = typeof request.value === 'string' ? request.value : '';
        if (!optionTargets(option).includes(selected))
            throw Error('所选条目不在该功能组范围内');
        toggle(selected, request.enabled);
    }
    else if (option.type === 'var_input' || option.type === 'global_var_input') {
        writes.push({ scope: option.type === 'global_var_input' ? 'global' : 'chat', key: option.variableId ?? option.id,
            operation: 'set', value: request.value ?? '' });
        enable(option.enable, request.enabled);
        if (request.enabled)
            enable(option.disable, false);
    }
    else {
        enable(option.enable, request.enabled);
        if (request.enabled)
            enable(option.disable, false);
    }
    const config = object(next.profile.configuration[next.profile.id]), registry = list(config.configurablePrompts).map(object), submitted = { ...request.answers, ...object(request.value) };
    const findRegistered = (key) => registry.find(item => item.key === key);
    const findPrompt = (item) => communityPresetConfiguredPromptV1(next, item);
    const createPrompt = (item) => {
        let prompt = findPrompt(item);
        if (prompt)
            return prompt;
        const creation = object(item.createFrom), reference = findPrompt(object(creation.template));
        if (!reference)
            return undefined;
        const name = text(creation.name) || text(item.displayName) || text(item.key);
        const content = typeof creation.initialContent === 'string' ? creation.initialContent : reference.content;
        prompt = { ...structuredClone(reference), identifier: text(item.stableId) || `custom-${text(item.key)}`,
            name, content, enabled: true, unused: false };
        prompt.raw = { ...prompt.raw, identifier: prompt.identifier, name, content };
        next.prompts.push(prompt);
        const before = findPrompt(object(creation.insertBefore)), after = findPrompt(object(creation.insertAfter));
        const anchor = before ?? after ?? reference, position = next.promptOrder.findIndex(row => row.identifier === anchor.identifier);
        next.promptOrder.splice(position < 0 ? next.promptOrder.length : position + (before ? 0 : 1), 0, { identifier: prompt.identifier, enabled: true });
        return prompt;
    };
    const setRegistered = (key, enabled) => {
        const item = findRegistered(key);
        if (!item) {
            toggle(key, enabled);
            return;
        }
        const prompt = findPrompt(item) ?? (enabled ? createPrompt(item) : undefined);
        if (prompt)
            toggle(prompt.identifier, enabled);
        else
            unresolved.push(text(item.stableId) || key);
    };
    const predicate = (when) => {
        if (when.kind === 'module-predicate' && when.schemaVersion === 1) {
            const result = predicates[Number(when.index)];
            if (typeof result !== 'boolean')
                throw Error('COMMUNITY_PROFILE_PREDICATE_UNAVAILABLE');
            return result;
        }
        return Object.entries(when).every(([key, expected]) => {
            if (key === 'hasText')
                return String(answers[text(expected)] ?? '').trim() !== '';
            const actual = answers[key];
            return Array.isArray(expected) ? expected.includes(actual ?? null) : actual === expected;
        });
    };
    for (const rule of list(config.configurationRules).map(object)) {
        if (!predicate(object(rule.when)))
            continue;
        for (const action of list(rule.actions).map(object)) {
            if (action.type === 'setPromptEnabled')
                setRegistered(text(action.promptId), action.enabled === true);
            else if (action.type === 'setRegexEnabled') {
                const item = list(config.configurableRegexes).map(object).find(item => item.key === action.regexId);
                for (const regex of next.regexes) {
                    if (regex.id === item?.stableId || strings(item?.nameFallbacks).includes(regex.scriptName))
                        regex.disabled = action.enabled !== true;
                }
            }
        }
    }
    const parameterTargets = option.type === 'parameters' ? registry.filter(item => item.key === option.id) : registry;
    for (const item of parameterTargets)
        for (const variable of list(item.variables).map(object)) {
            const key = text(variable.name) || text(variable.key);
            if (!Object.hasOwn(submitted, key))
                continue;
            const prompt = findPrompt(item) ?? createPrompt(item);
            const value = String(submitted[key] ?? '');
            if (!prompt)
                throw Error(`提示词参数无法定位条目或创建模板：${text(item.displayName) || text(item.key)}`);
            if (variable.wholeContent === true) {
                prompt.content = value;
                continue;
            }
            const macroKey = text(variable.variable) || text(variable.id) || key;
            const opener = `{{setvar::${macroKey}::`, span = communityPresetParameterSpanV1(prompt.content, macroKey);
            if (span) {
                prompt.content = prompt.content.slice(0, span.start) + opener + value + '}}' + prompt.content.slice(span.end);
            }
            else
                prompt.content += `\n${opener}${value}}}`;
        }
    next.profile.controlAnswers = answers;
    return { preset: next, writes, unresolved: [...new Set(unresolved)] };
}
