// Generated from runtime/alpha3/src/core/community-preset-material.ts; edit the TypeScript source.
import { createCommunityPresetExecution, selectCommunityPromptsV1 } from './community-preset-execution.js';
import { orderedCommunityPresetPrompts } from './community-preset-types.js';
import { applyCommunityRegex, communityRegexEntry, communityRegexMacros, communityRegexRules } from './community-regex.js';
import { recordSha256 } from './roleplay-data.js';
import { createRoleplaySourceMessageProcessorV1, roleplaySourceMessageRulesV1 } from './roleplay-source-message.js';
/** Current Helper and Main use the same prompt manager selection. A named
 * Helper request only converts its enabled DTO entries to raw messages. */
export async function selectCommunityEntriesV1(preset, context, signal) {
    const ordered = orderedCommunityPresetPrompts(preset);
    // SPreset evaluates conditions in declaration order before PromptManager
    // applies triggers and display order. Earlier scripts can seed later ones.
    const conditional = preset.prompts.filter(prompt => prompt.raw.spreset_condition_enabled === true && !prompt.unused && !prompt.configurationOnly);
    if (!conditional.length && !ordered.some(p => Array.isArray(p.raw.injection_trigger) && p.raw.injection_trigger.length)) {
        return selectCommunityPromptsV1(ordered, 'normal');
    }
    const type = typeof context.type === 'function' ? context.type() : context.type;
    if (!conditional.length)
        return selectCommunityPromptsV1(ordered, type);
    // The script receives only this generation's selected player-visible text
    // and public route identifiers. Do not marshal Tool or provider records.
    const model = context.model;
    const decisions = model && context.evaluateConditions ? await context.evaluateConditions({
        clockEpochMs: context.clockEpochMs, randomSeed: context.randomSeed, type,
        provider: { source: model.provider, model: model.model },
        entries: conditional.map(entry => ({ ...entry.raw, identifier: entry.identifier, name: entry.name, content: entry.content,
            role: entry.role, enabled: entry.enabled, injection_position: entry.injectionPosition,
            injection_depth: entry.injectionDepth, injection_order: entry.injectionOrder })),
        // The condition worker requests this captured view only on first access.
        get chat() { return context.chat(); },
    }, signal) : { decisions: Object.fromEntries(conditional.map(row => [row.identifier, false])),
        errors: conditional.map(row => row.identifier) };
    return selectCommunityPromptsV1(ordered, type, decisions);
}
/** The bridge freezes one profile/variable attempt and batches actual Native
 * history text through the same ST Worker as worldbook rendering. The pure
 * profile executor subsequently owns Advice and history wrapping. */
export async function prepareCommunityPresetMaterial(deps, input, signal) {
    const policy = input.policy ?? deps.presets.policy(input.session.id);
    const helperVariableScopes = input.helperVariableScopes ?? { preset: policy.helperVariables };
    const variableAttempt = policy.preset ? (input.variableAttempt
        ?? deps.variables.capture(policy.preset.id, input.session.id, input.inputId, input.attemptId)) : null;
    const promptHistoryTextEdits = [];
    const historyText = (row) => {
        if (!row)
            return '';
        const original = row.message.content.filter(block => block.type === 'text').map(block => block.text).join('\n');
        return row.eventSeq === null ? original : input.storyText?.text(row.eventSeq, row.message, original, row.messageSha256) ?? original;
    };
    const aliases = { ...input.aliases, model: input.preparation?.boundModel?.model ?? deps.modelName(input.session.id),
        input: input.inputText, lastUserMessage: input.inputText,
        lastMessage: historyText(input.historyRows.at(-1)), lastCharMessage: historyText(input.historyRows.findLast(row => row.role === 'assistant')) };
    const selection = policy.preset ? await selectCommunityEntriesV1(policy.preset, {
        type: () => {
            const native = input.preparation, source = native && 'admission' in native
                ? native.admission.proposal.messages.findLast(message => message.source.kind === 'user')?.source : undefined;
            const requestId = source && 'rpcId' in source && typeof source.rpcId === 'string' ? source.rpcId : undefined;
            const openingId = native && 'owner' in native ? native.owner.identity.operationId : undefined;
            return deps.isRegenerationRequest?.(input.session.id, requestId, openingId) ? 'regenerate' : 'normal';
        },
        model: input.preparation?.boundModel, clockEpochMs: input.clockEpochMs, randomSeed: input.seed,
        evaluateConditions: deps.evaluateConditions,
        chat: () => input.historyRows.flatMap(row => (row.role === 'user' || row.role === 'assistant') && row.message.authorMetadata?.is_hidden !== true ? [{
                is_user: row.role === 'user', is_system: false, mes: historyText(row),
                name: row.message.authorMetadata?.name ?? (row.role === 'user' ? input.aliases.user ?? '' : input.aliases.char ?? '')
            }] : []),
    }, signal) : undefined;
    const executor = policy.preset && variableAttempt ? createCommunityPresetExecution({ ...input, aliases, policy, variableAttempt, selection,
        systemAtDepth: input.preparation?.boundModel?.systemAtDepth,
        promptHistoryTextEdits }) : null;
    const prefix = executor?.prefix();
    const chat = prefix?.chat ?? variableAttempt?.chat ?? {}, global = input.shared?.values ?? prefix?.global ?? variableAttempt?.global ?? {};
    const entries = input.historyRows.flatMap((row, index) => {
        const settled = row.eventSeq === null ? undefined : input.storyText?.blocks(row.eventSeq, row.message, row.messageSha256);
        return row.message.content.flatMap((block, blockIndex) => block.type === 'text'
            ? [{ row, blockIndex, originalText: block.text, entry: communityRegexEntry(`history-${index}-${blockIndex}`, settled?.get(blockIndex) ?? block.text, policy.fingerprint, { channel: 'prompt', placement: row.role === 'user' ? 1 : 2, depth: input.historyRows.length - index - 1 }) }] : []);
    });
    const rules = communityRegexRules(policy, input.scopedRules);
    const output = await applyCommunityRegex(policy, entries.map(row => row.entry), { ...communityRegexMacros(aliases, chat, global, policy.fingerprint, helperVariableScopes),
        ...input.deferredMacroFamilies ? { deferredMacroFamilies: input.deferredMacroFamilies } : {} }, { historyRegistry: rules }, signal);
    let stageValues = input.ordinary.values, sharedValues = input.shared?.values, scopeCache = new WeakMap();
    function scopes(base) {
        if (stageValues !== input.ordinary.values || sharedValues !== input.shared?.values) {
            stageValues = input.ordinary.values;
            sharedValues = input.shared?.values;
            scopeCache = new WeakMap();
        }
        const values = { chat: stageValues, global: sharedValues ?? executor?.bindings.global ?? {} };
        const merged = base.map(binding => {
            if (binding.scope !== 'chat' && binding.scope !== 'global')
                return binding;
            if (binding.scope === 'global' && input.shared)
                return input.shared.binding();
            const prior = scopeCache.get(binding);
            if (prior)
                return prior;
            if (binding.scope === 'global' && !executor)
                return binding;
            const projected = binding.scope === 'chat' ? input.ordinary.chatBinding(binding) : undefined, combined = projected?.values ?? { ...binding.values, ...values.global };
            const result = { ...binding, values: combined, valuesSha256: projected?.valuesSha256 ?? recordSha256(combined),
                versionSha256: recordSha256({ version: projected?.versionSha256 ?? binding.versionSha256,
                    preset: policy.fingerprint, ...projected ? {} : { values: combined } }) };
            scopeCache.set(binding, result);
            scopeCache.set(result, result);
            return result;
        });
        for (const scope of ['chat', 'global'])
            if ((scope === 'chat' || executor || input.shared) && !merged.some(binding => binding.scope === scope)) {
                if (scope === 'global' && input.shared) {
                    merged.push(input.shared.binding());
                    continue;
                }
                const hash = recordSha256(values[scope]);
                merged.push({ scope, ownerId: scope === 'chat' ? input.session.id : `community:${policy.preset.id}:${scope}`,
                    values: values[scope], valuesSha256: hash, versionSha256: hash });
            }
        return merged;
    }
    // Source scripts rewrite the stored AI message once, at the actual write.
    // The capture is frozen with this attempt so a retry never sees new rules.
    const sourceRules = roleplaySourceMessageRulesV1(rules, 2);
    const sourceMessage = sourceRules.length ? createRoleplaySourceMessageProcessorV1({ schemaVersion: 1,
        encoding: 'nexttavern-source-message-capture-v1', authority: 'consumer-data-only',
        sourceSnapshotSha256: policy.fingerprint, placement: 2, isEdit: false, depth: null, pipeline: 'regex-only',
        rules: sourceRules, macros: communityRegexMacros(aliases, chat, global, policy.fingerprint, helperVariableScopes),
        scriptOrder: policy.regexOrder }) : undefined;
    return { scopes, selection, renderPlainAuthor: (value, override = false) => executor?.renderPlainAuthor(value, override) ?? value,
        rules, regexOrder: policy.regexOrder,
        preset: policy.preset, cardMapping: policy.effective.features.nativeCardMapping,
        finish(finish) {
            // Regex/macros already ran once. Only the material owner's final named
            // outlet expansion waits for all later EJS upserts in this assembly.
            const historyEdits = new Map();
            for (const [index, row] of entries.entries()) {
                const projected = input.projectHistoryText ? input.projectHistoryText(row.row.id, output[index]) : output[index], text = finish.finalizeText?.(projected) ?? projected;
                if (text === row.originalText)
                    continue;
                let edit = historyEdits.get(row.row.id);
                if (!edit) {
                    edit = { target: { id: row.row.id, messageSha256: row.row.messageSha256 }, blocks: [] };
                    historyEdits.set(row.row.id, edit);
                }
                edit.blocks.push({ index: row.blockIndex, text });
            }
            promptHistoryTextEdits.push(...historyEdits.values());
            const transformed = executor?.finish(finish);
            const projection = promptHistoryTextEdits.length
                ? { schemaVersion: 1, encoding: 'native-request-message-projection-v1', groups: [], textEdits: promptHistoryTextEdits } : undefined;
            const result = transformed ?? { ...finish.layout, ...projection ? { messageProjection: projection } : {}, record: undefined,
                systemLore: undefined, loreMessages: undefined, attachedLore: undefined,
                responseHooks: undefined,
                // Native binds write-time finalization to a story policy. A standalone
                // Source regex needs that binding even without any preset options.
                story: sourceMessage ? { schemaVersion: 1 } : undefined };
            return { ...result, responseHooks: sourceMessageHooks(result.responseHooks, sourceMessage) };
        } };
}
function sourceMessageHooks(hooks, processor) {
    if (!processor)
        return hooks;
    const { schemaVersion: _version, ...shared } = hooks ?? { schemaVersion: 1 };
    return { ...shared, schemaVersion: 2,
        finalizeText: ({ text, signal }) => processor.finalize(text, signal, () => signal.throwIfAborted()) };
}
