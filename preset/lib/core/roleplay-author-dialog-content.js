// Generated from runtime/alpha3/src/core/roleplay-author-dialog-content.ts; edit the TypeScript source.
import { recordSha256, sha256 } from './roleplay-data.js';
import { captureRoleplayTavernPromptSourceDataV1, captureTavernEjsCurrentCharacterV1 } from './roleplay-tavern-prompt-source.js';
import { captureRoleplayTavernPromptScopesV1 } from './roleplay-tavern-prompt-scopes.js';
import { captureReadonlyAuthorDialogChatClockV1 } from './roleplay-tavern-chat-clock.js';
import { captureRoleplayTavernMaterialHistoryV1 } from './roleplay-tavern-material-history.js';
import { captureRoleplayTavernTimedHistoryV2 } from './roleplay-tavern-lore-timed-lineage.js';
import { produceRoleplayTavernMacroSnapshotV1, captureRoleplayTavernScopedRegexV1 } from './roleplay-tavern-prompt-macros.js';
import { prepareRoleplayTavernContentV1, produceTavernPromptVariableRefV1, readTavernWorldbookBudget, resolveTavernPromptSettingsV1 } from './roleplay-tavern-content.js';
import { ST_LORE_ENTRY_DEFAULTS_V1 } from './tavern-lore-fixed-profile.mjs';
import { freezeAuthorDialogPromptV1 } from './roleplay-author-dialog.js';
import { createRoleplayTavernEjsPreparation } from './roleplay-tavern-ejs-preparation.js';
import { createRoleplayTavernOrdinaryStage } from './roleplay-tavern-ordinary-stage.js';
import { createRoleplayTavernSharedScopeStageV1 } from './roleplay-tavern-shared-scope-stage.js';
import { authorChatContributionIdV3 } from './roleplay-author-chat-state.js';
import { readAcceptedPreparationPlanRecord } from './community-preset-settlement.js';
import { createRoleplayTavernInjectionRegistryV1, createTavernNativeInjectionConsumptionV1, releaseTavernNativeInjectionConsumptionV1, TAVERN_NATIVE_FILTER_RECAPTURE, TAVERN_NATIVE_FILTER_SOURCE_SUCCESSOR } from './roleplay-tavern-injections.js';
import { captureRoleplayTavernInjectionDefinitionsV1 } from './roleplay-tavern-injection-definitions.js';
import { communityRegexRules } from './community-regex.js';
import { communityChatHeading, communityExampleSections, createCommunityMacroEvaluator } from './community-preset-macros.js';
import { resolveCommunityPresetSamplingV1 } from './community-preset-sampling.js';
import { createTavernSourceRenderCatalogV1, tavernSourceTemplateActivationV1 } from './tavern-source-render-catalog.mjs';
import { createRoleplayTavernGenerateLoaderV1 } from './roleplay-tavern-generate-loader.js';
import { projectNativeMessageTextV2 } from 'dsh-nexttavern-native-agent-loop';
import { partitionCommunityRuleSlots, produceCommunityPresetCardMaterialV1 } from './community-preset-card-material.js';
import { selectCommunityEntriesV1 } from './community-preset-material.js';
import { currentDialogueExamplesV1, renderCommunityOverrideV1 } from './roleplay-author-contributions.js';
import { normalizeAuthorGenerationOptionsV1, consumeAuthorGenerationInjectionsV1, assembleAuthorGenerationMessagesV1, insertAuthorGenerationDepthMessagesV1, rolePrompt, literal, presetLayout, attachToHistory, projectAuthorMessage, squashAuthorSystemMessagesV1 } from './roleplay-author-generation-layout.js';
export { AUTHOR_GENERATION_DEFAULT_ORDER_V1, normalizeAuthorGenerationOptionsV1, consumeAuthorGenerationInjectionsV1, assembleAuthorGenerationMessagesV1, insertAuthorGenerationDepthMessagesV1 } from './roleplay-author-generation-layout.js';
import { createTavernPromptMacroProjectorV1 } from './tavern-prompt-transform-execution.mjs';
import { TAVERN_PROMPT_TRANSFORM_LIMITS_V1 } from './tavern-prompt-transform-types.mjs';
import { applyAuthorChatOverlayV3 } from './roleplay-author-chat-state-types.js';
import { mvuAnalysisLorePartition, mvuAnalysisStoryText } from './roleplay-mvu-analysis.js';
export const AUTHOR_DIALOG_CONTENT_POLICY_V1 = Object.freeze({ schemaVersion: 1,
    encoding: 'native-readonly-author-dialog-content-policy-v1', authority: 'consumer-data-only',
    fields: 'current-Source-and-Native-author-mapping; actual-persona-and-examples',
    lore: 'current-edits-initial-cache-macros-selected-EJS-and-WORLD_INFO-regex',
    scan: 'actual-completed-canonical-Native-prefix-and-explicit-scanning-injections',
    output: 'requested-ordered-role-material; only-listed-builtins',
    effects: 'accepted-ordinary-and-shared-contributions; staged-injection-and-regex-registry',
    timing: 'readonly-current-fold; no-timed-proposal-or-Native-material-publication',
    requests: { normal: 0, retry: 0, fallback: 0 } });
const policySha256 = recordSha256(AUTHOR_DIALOG_CONTENT_POLICY_V1);
function fail(code) { throw Error(code); }
function object(value) { return !!value && typeof value === 'object' && !Array.isArray(value); }
export function produceAuthorGenerationMaterialRecordsV1(input) {
    const { sessionId, operationId } = input, basis = { schemaVersion: 1, encoding: 'core-author-generation-material-record-v1',
        authority: 'consumer-data-only', sessionId, branchId: sessionId, operationId }, snapshot = { ...basis, kind: 'snapshot', payload: input.snapshot }, plan = { ...basis, kind: 'plan', payload: { promptPlan: input.plan } }, snapshotSha256 = recordSha256(snapshot), planSha256 = recordSha256(plan), prefix = `${sessionId}__author-generation-${recordSha256({ operationId })}`;
    return { snapshot, plan, material: { snapshot: { key: `${prefix}-snapshot-${snapshotSha256}`, sha256: snapshotSha256 },
            plan: { key: `${prefix}-plan-${planSha256}`, sha256: planSha256 }, captureSha256: input.captureSha256 } };
}
export function createRoleplayAuthorDialogContentV1(deps) {
    async function capturePrompt(sid, target, request, operationId, current, signal) {
        const consumption = createTavernNativeInjectionConsumptionV1(), invoke = target.invokeFilter, results = new Map();
        if (invoke)
            target = { ...target, invokeFilter(descriptor, consumer) {
                    const key = JSON.stringify([consumer, descriptor.realmId, descriptor.generationId, descriptor.callbackId]);
                    let result = results.get(key);
                    if (!result) {
                        result = invoke(descriptor, consumer);
                        results.set(key, result);
                    }
                    return result;
                } };
        const selection = await deps.prepareAuthorDialogRoute({ sessionId: sid, binding: target.binding, operationId, current, signal });
        const result = await preparePrompt(sid, target, request.options, operationId, current, signal, consumption, selection);
        if ('updateLore' in result)
            fail('AUTHOR_GENERATION_CONTENT_TARGET_CHANGED');
        return result;
    }
    async function captureMvuUpdateLore(sid, target, operationId, current, signal, selection) {
        const result = await preparePrompt(sid, { ...target, effects: 'readonly' }, {}, operationId, current, signal, createTavernNativeInjectionConsumptionV1(), selection);
        if (!('updateLore' in result) || !result.updateLore)
            fail('MVU_ANALYSIS_CONTENT_TARGET_CHANGED');
        return result.updateLore;
    }
    async function preparePrompt(sid, target, options, operationId, current, signal, consumption, selection) {
        const update = 'canonical' in target ? target : undefined, namespace = 'binding' in target ? target.binding.namespace : target.namespace, identity = 'binding' in target ? { binding: target.binding } : { namespace }, attemptId = `${update ? 'mvu-analysis' : 'author-dialog'}:${operationId}`, preparedRoute = { model: selection.actualRoute.model, configSha256: recordSha256(selection.actualRoute) };
        const assertMutationAllowed = () => {
            if (target.effects === 'readonly')
                fail('AUTHOR_GENERATION_READONLY_EFFECT');
        };
        if (!update)
            await deps.preflight(sid, signal);
        const session = deps.session(sid);
        if (!session)
            fail('AUTHOR_DIALOG_SESSION_INACTIVE');
        const assertOwner = () => {
            signal.throwIfAborted();
            if (!current() || deps.session(sid) !== session)
                fail('BROWSER_ATTACHMENT_REVOKED');
        };
        const read = await deps.withSourceLock(sid, async () => deps.inputState.captureAuthorDialog({ session, signal,
            assertOwnerFactsCurrent: assertOwner }, operationId, () => {
            const includeCardStyle = deps.includeCardStyle(sid), captured = captureRoleplayTavernPromptSourceDataV1(deps, sid, includeCardStyle);
            if (captured.kind === 'outside-declared-domain')
                fail('AUTHOR_DIALOG_SOURCE_UNAVAILABLE');
            const communityPolicy = deps.presets.policy(sid);
            if (update && (captured.source.sourceSha256 !== update.source.sourceSha256
                || captured.edits.dataSha256 !== update.source.editsSha256
                || captured.compilation.plan.planSha256 !== update.source.lorePlanSha256
                || captured.original.dataSha256 !== update.source.originalAuthorSha256
                || communityPolicy.fingerprint !== update.source.communityFingerprint))
                fail('MVU_ANALYSIS_SOURCE_CHANGED');
            const schema = deps.schemaScopes(sid), browser = schema?.authorBrowserV3, plain = schema ? undefined : deps.plainScopes(sid, captured.currentIdentitySha256);
            if (!schema && !plain)
                fail('AUTHOR_DIALOG_SOURCE_CHANGED');
            // Both reads occur inside this InputState operation. Its exact State2
            // head subscription includes an absent head and survives the model wait.
            const ordinaryChat = deps.captureOrdinaryChat(namespace), namespaceRootSha256 = recordSha256(ordinaryChat.root);
            const storyText = deps.captureStoryText?.(sid), messageView = schema?.ordinaryMessageView?.(), clock = captureReadonlyAuthorDialogChatClockV1({ session, inputState: deps.inputState,
                storyText,
                projections: deps.projections(), assertOwnerCurrent: assertOwner }), scopeData = captureRoleplayTavernPromptScopesV1({ source: captured.source,
                currentIdentitySha256: captured.currentIdentitySha256, schema, plain, selected: clock.selected,
                isStoryMessage: () => true, ordinaryChat,
                authorDialogScopes: browser?.scopes, assertOwnerCurrent: assertOwner }), history = captureRoleplayTavernMaterialHistoryV1({ sessionId: sid, table: deps.branch, inputState: deps.inputState, session,
                events: () => session.snapshotEvents(), projections: deps.projections, assertOwnerCurrent: assertOwner }), inherited = deps.inheritedTiming(sid, captured.source, assertOwner), timed = captureRoleplayTavernTimedHistoryV2({ sessionId: sid, source: captured.source, compilation: captured.compilation,
                inputState: deps.inputState, table: deps.branch, forkBookId: deps.forkBookId,
                ownHistory: history, clock, projections: deps.projections(), sourceLineage: inherited?.sourceLineage,
                inheritedHistory: inherited?.inheritedHistory, assertOwnerCurrent: assertOwner,
                assertSourceLineageCurrent: () => inherited?.assertCurrent() });
            const presetMode = !update && options.mode === 'preset', name = presetMode && typeof options.preset_name === 'string' && options.preset_name || 'in_use', currentPreset = presetMode && name === 'in_use' ? communityPolicy.preset : undefined, catalog = presetMode && !currentPreset ? deps.presets.authorCatalog(sid) : undefined, named = name === 'in_use' ? undefined : catalog?.presets.find(row => row.name === name), preset = name === 'in_use' ? catalog?.current.data : named?.data;
            if (presetMode && !currentPreset && !preset)
                fail('AUTHOR_GENERATION_PRESET_NOT_FOUND');
            const sampling = resolveCommunityPresetSamplingV1({
                applySampling: !update && !!communityPolicy.preset && communityPolicy.effective.applySampling,
                parameters: named ? deps.presets.savedParameters(named.presetId) : communityPolicy.preset?.parameters,
                purpose: named ? 'named' : options.mode === 'preset' ? 'current' : 'raw'
            });
            const shared = deps.variables.captureSharedScopes(sid, operationId, attemptId);
            // All three Helper paths use the selected live scope, including named
            // requests. Capture its head under the same input read as the preset.
            const livePreset = !update && communityPolicy.preset ? deps.capturePresetVariables(sid, current) : undefined;
            const cardMaterial = produceCommunityPresetCardMaterialV1({ captured, persona: deps.persona?.(),
                mappingScope: { sessionId: sid, conversationId: communityPolicy.conversationId },
                override: communityPolicy.effective.features.nativeCardMapping });
            if (cardMaterial.kind === 'mapping-required')
                fail('COMMUNITY_CARD_MAPPING_REQUIRED');
            return { captured, scopeData, clock, timed, ordinaryChat, namespaceRootSha256, includeCardStyle, history, preset, shared, communityPolicy,
                storyText, messageView, cardMaterial, sampling, currentPreset, named: !!named, livePreset,
                contentExecution: update ? undefined : deps.captureContentExecution?.(sid, captured.compilation.plan) };
        }), signal);
        let collector, accepted = false;
        try {
            read.assertCurrent();
            const { captured, scopeData, clock, timed, ordinaryChat, namespaceRootSha256, includeCardStyle, contentExecution, history, preset, shared, communityPolicy, storyText, messageView, cardMaterial, sampling, currentPreset, named, livePreset } = read.data, { source, compilation } = captured, assertCurrent = () => {
                assertOwner();
                if (accepted)
                    return;
                read.assertCurrent();
                contentExecution?.assertCurrent();
                clock.assertCurrent();
                if (messageView && !messageView.current())
                    fail('AUTHOR_GENERATION_MESSAGE_VIEW_CHANGED');
            }, seed = recordSha256({ policySha256, operationId,
                sourceSha256: source.sourceSha256, scopeEvidence: scopeData.evidence, namespaceRootSha256 }), clockEpochMs = Date.now(), settings = resolveTavernPromptSettingsV1(readTavernWorldbookBudget(deps.branch)), normalized = normalizeAuthorGenerationOptionsV1(options, sampling.sampling || sampling.modelPolicy
                ? { ...sampling.sampling, samplingSource: 'community-preset', ...sampling.modelPolicy ? { modelPolicy: sampling.modelPolicy } : {} } : undefined), overrides = object(options.overrides) ? options.overrides : {}, ordinaryStage = createRoleplayTavernOrdinaryStage({ inputId: operationId,
                assertMutationAllowed,
                contributionId: authorChatContributionIdV3(namespace, operationId), attemptId,
                replacesAttemptId: null, initialRoot: ordinaryChat.root, values: ordinaryChat.values,
                ...ordinaryChat.scopeRef !== undefined ? { expectedScopeRef: ordinaryChat.scopeRef } : {} }), sharedStage = createRoleplayTavernSharedScopeStageV1(shared, [], assertMutationAllowed), currentCardFields = { description: typeof overrides.char_description === 'string' ? overrides.char_description :
                    cardMaterial.markers.charDescription.map(part => part.text).join('\n\n'),
                personality: typeof overrides.char_personality === 'string' ? overrides.char_personality :
                    cardMaterial.markers.charPersonality.map(part => part.text).join('\n\n'),
                scenario: typeof overrides.scenario === 'string' ? overrides.scenario :
                    cardMaterial.markers.scenario.map(part => part.text).join('\n\n'),
                persona: typeof overrides.persona_description === 'string' ? overrides.persona_description :
                    cardMaterial.markers.personaDescription.map(part => part.text).join('\n\n'),
                mesExamplesRaw: currentDialogueExamplesV1(captured.residual.parts) }, declaredOutlets = compilation.plan.entries.flatMap(entry => {
                const semantic = { ...ST_LORE_ENTRY_DEFAULTS_V1, ...entry.semanticOverrides };
                return semantic.position === 'named-outlet' && semantic.outletName ? [semantic.outletName] : [];
            });
            const macrosFor = (scopes, outlets = []) => produceRoleplayTavernMacroSnapshotV1({
                source, cardData: captured.cardData, includeCardStyle,
                inputText: typeof options.user_input === 'string' ? options.user_input : null, scopes, outlets, declaredOutlets,
                presetVariables: livePreset ?? communityPolicy.helperVariables, currentCardFields,
                preparedRoute,
                messageVariables: scopeData.messageVariables, clockEpochMs, randomSeed: seed
            }).snapshot;
            const bindings = livePreset ? [...scopeData.bindings.filter(row => row.scope !== 'preset'), livePreset] : scopeData.bindings, macros = macrosFor(bindings), rules = communityRegexRules(communityPolicy, captureRoleplayTavernScopedRegexV1(captured.cardData, source.sourceSha256, true)), context = source.current.openingContext.context, scanRows = update ? [
                ...clock.scanRows.slice(update.playerInput ? -998 : -999)
                    .filter(row => row.id !== update.canonical.messageId && row.id !== update.playerInput?.id),
                ...update.playerInput ? [{ ...update.playerInput, role: 'user', authorMetadata: undefined }] : [],
                { id: update.canonical.messageId, role: 'assistant', messageSha256: update.canonical.versionSha256,
                    text: mvuAnalysisStoryText(update.canonical.narrative), authorMetadata: undefined },
            ] : clock.scanRows, visibleMessages = [...scanRows].reverse()
                .filter(row => row.authorMetadata?.is_hidden !== true).map(row => {
                const speakerName = row.authorMetadata?.name ?? (row.role === 'user' ? context.user : context.char), text = row.text, scanText = settings.includeNames ? `${speakerName}: ${text}` : text;
                return { messageId: row.id, versionSha256: row.messageSha256, role: row.role, speakerName, text, textSha256: sha256(text),
                    scanPolicy: 'owner-captured-st-message-string-v1', scanText, scanTextSha256: sha256(scanText) };
            }), runtime = await deps.loadEjs(signal), ejsContext = { user: context.user, char: context.char,
                messages: scanRows.map(row => ({ messageId: row.id, role: row.role, content: row.text, mes: row.text,
                    is_user: row.role === 'user', name: row.authorMetadata?.name ?? (row.role === 'user' ? context.user : context.char),
                    is_hidden: row.authorMetadata?.is_hidden ?? false, extra: row.authorMetadata?.extra ?? {} })) };
            assertCurrent();
            if (messageView)
                ordinaryStage.bindMessages({ captures: messageView.ordinaryMessages, state: deps.authorChat });
            const definitions = captureRoleplayTavernInjectionDefinitionsV1(source, compilation.plan, captured.residual);
            collector = createRoleplayTavernEjsPreparation({ identity: { preparationId: attemptId, attemptGeneration: attemptId,
                    scriptIdentity: recordSha256(definitions.definitions), sourceSnapshotSha256: source.sourceSha256 },
                programs: deps.ejsPrograms, context: ejsContext, worldInfoSettings: settings, signal, assertCurrent,
                resources: snapshot => snapshot.lore.map(row => ({ id: row.key, loreKey: row.key, sourcePointer: row.sourcePointer,
                    sourceSnapshotSha256: row.sourceSnapshotSha256, contentSha256: row.contentSha256, text: row.content })) });
            let injections;
            const currentCharacter = captureTavernEjsCurrentCharacterV1(captured, cardMaterial, communityPolicy.fingerprint);
            let helperMessages;
            const ejs = collector.beginPlan(ordinaryStage, { shared: sharedStage, namedQueues: () => injections.namedQueues(),
                generationModel: () => ({ model: selection.actualRoute.model, source: 'prepared-generation' }),
                readCaptured: deps.namedWorldInfo?.({ sessionId: sid, source, rules,
                    scriptOrder: communityPolicy.regexOrder, currentCharacter, assertCurrent }),
                currentCharacterReference: currentCharacter.reference,
                helperMessages: () => helperMessages ??= ({
                    rules,
                    scriptOrder: communityPolicy.regexOrder,
                    rows: scanRows.map((row, index) => ({ index, messageId: row.id, messageVersionSha256: row.messageSha256,
                        depth: scanRows.length - index - 1, name: row.authorMetadata?.name ?? (row.role === 'user' ? context.user : context.char),
                        nameSource: row.authorMetadata?.name !== undefined ? 'message' :
                            row.role === 'user' ? 'user' : 'character',
                        isUser: row.role === 'user', isSystem: false, text: row.text }))
                }),
                ordinaryMessageView: () => {
                    if (!messageView)
                        return undefined;
                    const messages = messageView.messages, last = messages.at(-1);
                    return { messages, captures: ordinaryStage.captureMessages(), current: last ? { message_id: last.index,
                            swipe_id: last.ordinary?.selectedTarget.identity.variant.kind === 'opening-variant'
                                ? last.ordinary.variants.findIndex(target => target === last.ordinary.selectedTarget) : 0 } : null };
                },
                presetCatalog: () => deps.presets.ejsPreset(sid) });
            injections = createRoleplayTavernInjectionRegistryV1({ sessionId: sid, turn: 0, step: 0, attemptId, history,
                auxiliaryOperationId: operationId,
                assertMutationAllowed,
                nativeConsumption: consumption,
                currentNativeCut: deps.inputState.nativeHistory?.cut
                    ? () => deps.inputState.nativeHistory.cut(session) : undefined,
                invokeNativeFilter: input => {
                    if (!deps.executeNativeFilter)
                        fail('INPUT_MATERIAL_NATIVE_FILTER_UNAVAILABLE');
                    return deps.executeNativeFilter(input, signal);
                }, afterNativeFilter: async () => { assertOwner(); return !read.current(); },
                retireNativeFilters: deps.retireNativeFilters,
                definitions: definitions.definitions, ejs: true,
                invokeEjs: input => ejs.invoke({ ...input, macros: ejs.macros(macros) }), retireEjs: deps.ejsPrograms.retire,
                assertCurrent, signal });
            injections.advanceRegex({ boundary: 'generation-start', phaseId: attemptId });
            const libraryReads = 'libraryReads' in target ? [...target.libraryReads] : [];
            const consumeRequestInjections = async (consumer) => {
                const result = await consumeAuthorGenerationInjectionsV1(normalized.injects, consumer, 'invokeFilter' in target ? target.invokeFilter : undefined);
                assertOwner();
                if (!read.current())
                    throw TAVERN_NATIVE_FILTER_RECAPTURE;
                assertCurrent();
                libraryReads.push(...result.libraryReads);
                return result.selected;
            };
            let regexOrdinal = 0, explicitScanConsumed = false, generateLoader;
            const sourceCatalog = createTavernSourceRenderCatalogV1({ source, plan: compilation.plan });
            const mvuLore = update ? mvuAnalysisLorePartition(captured, sourceCatalog) : undefined;
            if (update && !mvuLore)
                fail('MVU_ANALYSIS_SOURCE_CHANGED');
            const entries = currentPreset ? await selectCommunityEntriesV1(currentPreset, {
                type: 'normal', model: selection.actualRoute, clockEpochMs, randomSeed: seed,
                evaluateConditions: (input, signal) => runtime.evaluatePresetConditions(input, signal),
                // SPreset reads the existing chat. The Helper input is request-only.
                chat: () => visibleMessages.map(row => ({ is_user: row.role === 'user', is_system: false, name: row.speakerName, mes: row.text })).reverse(),
            }, signal) : undefined;
            if (entries)
                assertCurrent();
            const ruleSlots = entries ? partitionCommunityRuleSlots(captured, cardMaterial.residualRules, entries.slots).inputs : [];
            const layout = normalized.mode === 'preset' ? presetLayout(entries, ruleSlots, preset, named) : undefined;
            const ordered = layout?.order ?? normalized.order;
            const historyOverride = object(overrides.chat_history) ? overrides.chat_history : {}, maxHistory = normalized.maxChatHistory, selectedHistory = maxHistory === 'all' ? clock.selected.messages :
                maxHistory === 0 ? [] : clock.selected.messages.slice(-maxHistory);
            let historyPrompts;
            if (ordered.includes('chat_history') && historyOverride.prompts !== undefined) {
                if (!Array.isArray(historyOverride.prompts))
                    fail('AUTHOR_GENERATION_HISTORY_INVALID');
                const prompts = historyOverride.prompts.map(rolePrompt);
                historyPrompts = maxHistory === 'all' ? prompts : maxHistory === 0 ? [] : prompts.slice(-maxHistory);
            }
            const prepared = await prepareRoleplayTavernContentV1({ captured, scopeData: { ...scopeData, bindings },
                timed: timed.timed, settings, visibleMessages, macrosFor,
                currentCardFields,
                ...mvuLore ? { mvuAnalysis: { schemaVersion: 1, channel: 'update', excludedEntryIds: mvuLore.analysisExcluded } } : {},
                ...deps.worldbookVector ? { worldbookVector: { access: deps.worldbookVector, operationId: `${operationId}:worldbook`,
                        basisSha256: update ? recordSha256({ clock: clock.selected.sha256, reply: update.canonical.versionSha256 }) : clock.selected.sha256,
                        messages: count => {
                            if (update)
                                return visibleMessages.filter(row => row.text.trim()).slice(0, count)
                                    .map(row => ({ kind: 'native', messageId: row.messageId, versionSha256: row.versionSha256, role: row.role, text: row.text }));
                            const messages = [], request = (row, key) => {
                                if (row.role !== 'system' && row.content.trim())
                                    messages.push({ kind: 'request',
                                        messageId: `${operationId}:${key}`, versionSha256: recordSha256(row), role: row.role, text: row.content });
                            };
                            for (let index = ordered.length - 1; index >= 0 && messages.length < count; index--) {
                                const item = ordered[index];
                                if (typeof item !== 'string')
                                    request(item, `ordered:${index}`);
                                else if (item === 'user_input')
                                    request({ role: 'user',
                                        content: typeof options.user_input === 'string' ? options.user_input : '' }, `ordered:${index}:user-input`);
                                else if (item === 'chat_history') {
                                    if (historyPrompts) {
                                        for (let at = historyPrompts.length - 1; at >= 0 && messages.length < count; at--)
                                            request(historyPrompts[at], `history:${at}`);
                                    }
                                    else
                                        for (let at = selectedHistory.length - 1; at >= 0 && messages.length < count; at--) {
                                            const row = selectedHistory[at];
                                            if (row.message.authorMetadata?.is_hidden === true || row.role !== 'user' && row.role !== 'assistant')
                                                continue;
                                            const settled = row.eventSeq === null ? undefined : storyText?.blocks(row.eventSeq, row.message, row.messageSha256), text = row.message.content.flatMap((block, blockIndex) => block.type === 'text'
                                                ? [settled?.get(blockIndex) ?? block.text] : []).join('\n');
                                            if (text.trim())
                                                messages.push({ kind: 'native', messageId: row.id,
                                                    versionSha256: row.messageSha256, role: row.role, text });
                                        }
                                }
                            }
                            return messages;
                        } } } : {},
                ...contentExecution ? { execution: contentExecution.execution } : {},
                attempt: { attemptId, traceCounter: 0, provenance: produceTavernPromptVariableRefV1(`${sid}:${update ? 'actual-mvu-analysis' : 'actual-author-dialog'}`, recordSha256({ operationId, ...identity, namespaceRootSha256 }), { schemaVersion: 1,
                        encoding: update ? 'native-mvu-analysis-content-attempt-v1' : 'native-author-dialog-content-attempt-v1',
                        policySha256, operationId, ...identity,
                        namespaceRootSha256, nativeClockSha256: clock.data.clockSha256 }) },
                ...!update ? { beforeLore: async ({ render, bindings, excludedEntries }) => {
                        const phaseMacros = macrosFor(bindings);
                        generateLoader = createRoleplayTavernGenerateLoaderV1({ catalog: sourceCatalog, lookup: render.snapshot.lore,
                            authorsNoteDepth: 0, settings, phaseId: attemptId, seed, excludedEntries,
                            projectKey: (row, field, index, text) => render.projectGenerateKey(row, field, index, text, phaseMacros),
                            renderEntry: (row, call) => render.renderGenerateLoaderEntry(row, call, phaseMacros), assertCurrent, signal });
                        await generateLoader.startBefore();
                    } } : {},
                renderInput: { source, plan: compilation.plan, sourceCatalog, macros,
                    definitionFor: (pointer, entryId) => entryId ? definitions.definitionFor(pointer, entryId) : definitions.finalMessageDefinition,
                    ejs: { identity: runtime.identity, macros: ejs.macros,
                        getInitialValues: ejs.getInitialValues, bindInitial: ejs.bindInitial, async execute(input) {
                            const record = await ejs.execute(input);
                            injections.acceptEjsCreation(ejs.creationId(record), record, input.definition, input.phase);
                            return record;
                        } },
                    dynamicRegex: { hasBasic: () => injections.hasRegex('basic'), async apply(phase, snapshot, rows) {
                            const result = await injections.applyRegexBatch({ phase, phaseId: `render:${regexOrdinal++}`, snapshot, pieces: rows });
                            if (result.activationProposals.length)
                                fail('INPUT_MATERIAL_REGEX_ACTIVATION_REQUIRES_FEEDBACK');
                            return result.pieces;
                        } },
                    rules,
                    scriptOrder: communityPolicy.regexOrder, scopes: bindings,
                    authorsNoteDepth: 0, basis: { sessionId: sid, branchId: sid, revision: timed.timed.revision,
                        turnId: attemptId, attemptId, packageSha256: source.original.documentSha256,
                        sourceSnapshotSha256: source.sourceSha256, stateSnapshotSha256: scopeData.stateSnapshotSha256,
                        clockEpochMs, randomSeed: seed }, assertCurrent, signal },
                ...!update ? { loreProducer: (render, bindings) => ({ ...render.loreProducer, async consumeScan() {
                            const consumed = await injections.consume('scan', render.snapshot), selected = explicitScanConsumed ? [] : await consumeRequestInjections('scan'), explicit = selected.map((row, index) => ({
                                key: `author-generation-config:${operationId}:${index}`, content: row.content, depth: row.depth, role: row.role
                            })), texts = await render.transformInjectionContent([...explicit, ...consumed.prompts.map(row => ({ key: row.registrationSha256,
                                    content: row.prompt.content, depth: row.prompt.depth, role: row.prompt.role }))], macrosFor(bindings));
                            explicitScanConsumed = true;
                            return { contributions: texts.map(row => ({ identity: row.key, text: row.text, textSha256: row.textSha256 })),
                                activationProposals: consumed.activationProposals.map(proposal => {
                                    const entry = compilation.plan.entries.find(row => row.entryId === proposal.entryId);
                                    if (!entry || proposal.sourceSnapshotSha256 !== source.sourceSha256)
                                        fail('AUTHOR_GENERATION_ACTIVATION_CHANGED');
                                    return tavernSourceTemplateActivationV1(sourceCatalog, proposal);
                                }) };
                        } }) } : {} });
            assertCurrent();
            if (update) {
                const updateLore = { sourceSha256: source.sourceSha256, evaluationInputSha256: recordSha256(prepared.evaluated.input),
                    evaluationPlanSha256: recordSha256(prepared.evaluated.plan), finalLore: prepared.finalLore,
                    ...update.playerInput ? { playerInput: update.playerInput.text } : {} };
                collector.retire();
                contentExecution?.release();
                read.release();
                releaseTavernNativeInjectionConsumptionV1(consumption, history);
                return { updateLore };
            }
            if (!('binding' in target))
                fail('AUTHOR_GENERATION_CONTENT_TARGET_CHANGED');
            const { binding } = target;
            const finalById = new Map(prepared.finalLore.map(row => [row.entryId, row])), fields = { char_description: currentCardFields.description,
                char_personality: currentCardFields.personality, scenario: currentCardFields.scenario,
                persona_description: currentCardFields.persona,
                dialogue_examples: currentCardFields.mesExamplesRaw,
                user_input: typeof options.user_input === 'string' ? options.user_input : '' };
            for (const [slot, position] of [['world_info_before', 'before-character'], ['world_info_after', 'after-character']])
                fields[slot] = prepared.evaluated.plan.placements.filter(row => row.position === position)
                    .map(row => finalById.get(row.entryId)?.text ?? '').filter(Boolean).join('\n');
            const renderText = async (key, text, role, override) => {
                const output = await prepared.render.render(`/native/author-dialog/${key}`, ordinaryMacros.render(text), { macros: prepared.authorMacros, placement: role === 'user' ? 1 : 2, phase: 'late-author' });
                assertCurrent();
                if (output.activationProposals.length)
                    fail('AUTHOR_GENERATION_LATE_ACTIVATION_UNSUPPORTED');
                if (!override)
                    return output.renderedText;
                const card = await prepared.render.render(override.pointer, override.text, { macros: prepared.authorMacros, placement: 1, phase: 'late-author' });
                assertCurrent();
                if (card.activationProposals.length)
                    fail('AUTHOR_GENERATION_LATE_ACTIVATION_UNSUPPORTED');
                return renderCommunityOverrideV1(output.renderedText, card.renderedText);
            };
            const helperReads = [];
            let helperWork = 0;
            const helperBudget = (size) => {
                helperWork += size;
                if (helperWork > TAVERN_PROMPT_TRANSFORM_LIMITS_V1.workChars)
                    fail('PROMPT_TRANSFORM_LIMIT');
            };
            const macroAliases = Object.fromEntries([...Object.values(prepared.authorMacros.names),
                ...prepared.authorMacros.card ?? [], ...prepared.authorMacros.dynamic ?? []]
                .filter(row => row.value !== null).map(row => [row.key, row.value])), ordinaryMacros = createCommunityMacroEvaluator({ seed, pickSeed: sid, clockEpochMs, aliases: macroAliases,
                chat: {}, global: {}, ordinary: ordinaryStage, shared: sharedStage,
                outlets: Object.fromEntries(prepared.authorMacros.outlets.map(row => [row.key, row.value ?? ''])),
                resolveUnknown(body, _rawText, _offset, renderedPrefix) {
                    if (!/^(get|format)_(message|chat|character|preset|global)_variable::/i.test(body))
                        return undefined;
                    // Resolve against the real staged values now. A following setvar
                    // cannot change a helper read which already supplied earlier text.
                    let snapshot = ejs.macros(prepared.authorMacros);
                    if (body.toLowerCase().includes('_message_variable::') && messageView) {
                        const lastId = clock.selected.messages.at(-1)?.id, selected = messageView.messages.find(row => row.messageId === lastId)?.ordinary?.selectedTarget, staged = selected ? ordinaryStage.captureMessages().find(row => recordSha256(row.root.namespace.target) === recordSha256(selected)) : undefined, original = snapshot.variableScopes?.message;
                        if (staged) {
                            const values = applyAuthorChatOverlayV3(original?.values ?? {}, staged);
                            snapshot = { ...snapshot, variableScopes: { ...snapshot.variableScopes,
                                    message: { ...original, scope: 'message',
                                        ownerId: original?.ownerId ?? `${sid}:ordinary-message:${recordSha256(staged.root.namespace)}`,
                                        values, valuesSha256: recordSha256(values),
                                        versionSha256: recordSha256({ previous: original?.versionSha256, root: staged.root, values }) } } };
                        }
                    }
                    const projector = createTavernPromptMacroProjectorV1(snapshot, {
                        formatPrefix: renderedPrefix, issue: code => fail(code), recordRead: read => helperReads.push(read),
                        budget: { job: assertCurrent, work: helperBudget, output: size => {
                                if (size > TAVERN_PROMPT_TRANSFORM_LIMITS_V1.outputChars)
                                    fail('PROMPT_TRANSFORM_LIMIT');
                            }, match: assertCurrent }
                    });
                    return projector.project(`{{${body}}}`);
                } });
            const historyOriginals = new Map();
            const historyMessages = async () => {
                let rows;
                if (historyPrompts) {
                    rows = [];
                    const rendered = [];
                    for (const [index, row] of historyPrompts.entries())
                        rendered.push(literal({ ...row,
                            content: await renderText(`history-override/${index}`, row.content, row.role) }));
                    rows = rendered;
                }
                else {
                    const selected = selectedHistory, blocks = selected.flatMap((row, index) => {
                        const settled = row.eventSeq === null ? undefined : storyText?.blocks(row.eventSeq, row.message, row.messageSha256);
                        return row.message.content.flatMap((block, blockIndex) => block.type === 'text' ? [{
                                key: `${index}:${blockIndex}`, text: settled?.get(blockIndex) ?? block.text,
                                role: row.role === 'user' ? 'user' : 'assistant', depth: selected.length - index - 1
                            }] : []);
                    }), transformed = new Map((await prepared.render.transformHistoryContent(blocks, prepared.authorMacros))
                        .map(row => [row.key, row.text])), settledTexts = new Map(blocks.map(row => [row.key, row.text]));
                    rows = selected.map((row, index) => {
                        const edits = row.message.content.flatMap((block, blockIndex) => {
                            if (block.type !== 'text')
                                return [];
                            const key = `${index}:${blockIndex}`, replacementText = transformed.get(key) ?? settledTexts.get(key) ?? block.text;
                            return replacementText === block.text ? [] : [{ blockIndex, replacementText }];
                        }), projected = projectNativeMessageTextV2(row.message, edits);
                        historyOriginals.set(projected, row.message);
                        return projected;
                    });
                }
                return rows;
            };
            let historyWindow;
            // Non-overridden world info is already rendered by the lore owner.
            // All placements consume those exact bytes, including depth and attach.
            const renderBuiltin = async (item, role) => {
                const raw = typeof overrides[item] === 'string' ? overrides[item] : fields[item] ?? '';
                if ((item === 'world_info_before' || item === 'world_info_after') && overrides[item] === undefined)
                    return raw;
                return renderText(item, raw, role);
            };
            // Helper's named and raw conversions use the active completion settings.
            const completion = communityPolicy.preset?.parameters;
            const boundaries = completion?.squash_system_messages === true ? new Set() : undefined;
            const boundary = (content) => {
                const message = literal({ role: 'system', content });
                boundaries?.add(message);
                return message;
            };
            const orderedMessages = await assembleAuthorGenerationMessagesV1(ordered, async (item, start) => {
                if (item === 'chat_history') {
                    const rows = await historyMessages(), source = completion?.new_chat_prompt;
                    const filtered = !currentPreset && Array.isArray(historyOverride.prompts) && historyOverride.prompts.length === 0;
                    const heading = !filtered && typeof source === 'string' && communityChatHeading(source, ordinaryMacros.render);
                    // The dedicated system header is outside both depth and attachment counts.
                    if (heading)
                        start++;
                    historyWindow = { start, end: start + rows.length };
                    return heading ? [boundary(heading), ...rows] : rows;
                }
                const role = item === 'user_input' ? 'user' : layout?.markerRoles[item] ?? 'system';
                let text = await renderBuiltin(item, role);
                // JS-Slash-Runner raw (also named) emits examples without ST dividers.
                if (item === 'dialogue_examples') {
                    const { heading, blocks } = communityExampleSections(text, currentPreset?.parameters.new_example_chat_prompt, ordinaryMacros.render);
                    // ST gives example messages speaker names, so the system merger
                    // leaves each example intact even when there is no divider.
                    return blocks.flatMap(content => heading ? [boundary(heading), boundary(content)] : [boundary(content)]);
                }
                // Helper inputProcessor applies prompt regex to temporary player
                // input after substitution. Literal ordered prompts are not chat.
                if (item === 'user_input' && text) {
                    const [projected] = await prepared.render.transformHistoryContent([
                        { key: 'user_input', text, role: 'user', depth: 0 }
                    ], prepared.authorMacros);
                    text = projected?.text ?? text;
                }
                if (!text.length && !(item === 'user_input' && options.image !== undefined))
                    return [];
                // Current and converted named requests append their input to history.
                // Explicit raw user_input is an independent ordered collection.
                if (item === 'user_input' && layout && historyWindow)
                    historyWindow.end++;
                return [literal({ role, content: text, ...item === 'user_input' && options.image !== undefined ? { image: options.image } : {} })];
            }, async (text, role, index, override) => {
                const rendered = await renderText(`ordered/${index}`, text, role, override);
                return layout && !rendered.trim() ? undefined : rendered;
            }, boundaries);
            const adjacent = entries && layout?.attachments.length ? await attachToHistory(orderedMessages, historyWindow ?? { start: 0, end: 0 }, layout.attachments, historyOriginals, (row, marker) => marker ? renderBuiltin(marker, row.role) :
                renderText(`attached/${row.identifier}`, row.content, row.role, ruleSlots.find(slot => slot.slot === row.identifier)), entries.adaptations) : undefined;
            const injected = await injections.consume('chat', prepared.render.snapshot);
            if (injected.activationProposals.length)
                fail('AUTHOR_GENERATION_LATE_ACTIVATION_UNSUPPORTED');
            const insertions = [];
            const injectChat = !layout || historyWindow && !(named && historyPrompts?.length === 0);
            if (injectChat && historyOverride.with_depth_entries !== false)
                for (const row of prepared.evaluated.plan.placements) {
                    if (row.position === 'at-chat-depth')
                        insertions.push({ role: row.role, content: finalById.get(row.entryId)?.text ?? row.text,
                            depth: row.depth ?? 0 });
                }
            if (injectChat) {
                if (typeof historyOverride.author_note === 'string')
                    insertions.push({ role: 'system', content: historyOverride.author_note, depth: 0 });
                insertions.push(...await consumeRequestInjections('chat'));
                if (layout)
                    for (const row of layout.depth)
                        insertions.push(named ? { ...row, order: undefined } : row);
                for (const row of injected.prompts)
                    insertions.push(row.prompt);
            }
            const renderedInsertions = [];
            for (const [index, row] of insertions.entries())
                renderedInsertions.push({ ...row,
                    content: row.marker ? await renderBuiltin(row.marker, row.role) : await renderText(`injection/${index}`, row.content, row.role, row.override) });
            const orderedChat = insertAuthorGenerationDepthMessagesV1(orderedMessages, renderedInsertions, historyWindow, adjacent);
            const messages = boundaries ? squashAuthorSystemMessagesV1(orderedChat, boundaries) : orderedChat;
            injections.advanceRegex({ boundary: 'prompt-start', phaseId: attemptId });
            const slots = [], surface = { slots,
                messages: messages.map((message, messageOrdinal) => ({ messageOrdinal, role: message.role,
                    textSlots: message.content.flatMap((block, blockOrdinal) => {
                        if (block.type !== 'text')
                            return [];
                        const index = slots.length;
                        slots.push({ messageOrdinal, blockOrdinal, text: block.text, role: message.role,
                            provenance: { kind: 'insertion', contributionRef: `author-generation:${operationId}:${messageOrdinal}:${blockOrdinal}`,
                                sourceSha256: source.sourceSha256 } });
                        return [index];
                    }) })) };
            const finalOutputs = await generateLoader.finish(surface, async (slot, context) => {
                let text = slot.text;
                if (injections.hasRegex('generate')) {
                    const result = await injections.applyRegexBatch({ phase: 'generate', phaseId: `final:${regexOrdinal++}`,
                        snapshot: prepared.render.snapshot, pieces: [{ id: 'text', text,
                                ...slot.role === 'system' || slot.role === 'user' || slot.role === 'assistant' ? { role: slot.role } : {}, env: context }] });
                    if (result.activationProposals.length)
                        fail('AUTHOR_GENERATION_LATE_ACTIVATION_UNSUPPORTED');
                    text = result.pieces[0].text;
                }
                if (text.includes('<%')) {
                    const pointer = `derived:author-generate/${slot.messageOrdinal}/${slot.blockOrdinal}`, record = await ejs.execute({ snapshot: prepared.render.snapshot, macros: ejs.macros(prepared.authorMacros),
                        definition: definitions.finalMessageDefinition, phase: 'generate-final', context,
                        resource: { id: pointer, sourcePointer: pointer, sourceSnapshotSha256: source.sourceSha256,
                            contentSha256: sha256(text), text } });
                    if (record.creation.kind !== 'rendered')
                        fail(record.creation.diagnostic.code);
                    if (record.creation.output.activations.length)
                        fail('AUTHOR_GENERATION_LATE_ACTIVATION_UNSUPPORTED');
                    injections.acceptEjsCreation(ejs.creationId(record), record, definitions.finalMessageDefinition, 'generate-final');
                    text = record.creation.output.renderedText;
                }
                return text;
            });
            const finalByMessage = new Map();
            for (const output of finalOutputs) {
                let edits = finalByMessage.get(output.messageOrdinal);
                if (!edits) {
                    edits = new Map();
                    finalByMessage.set(output.messageOrdinal, edits);
                }
                edits.set(output.blockOrdinal, output.text);
            }
            for (const [ordinal, edits] of finalByMessage)
                messages[ordinal] = projectAuthorMessage(messages[ordinal], historyOriginals, edits);
            injections.advanceRegex({ boundary: 'prompt-complete', phaseId: attemptId });
            injections.advanceNamed();
            const ordinaryPreparationEvidence = prepared.render.ordinaryPreparationEvidence(), injectionTransaction = injections.transaction(), preparation = { ordinaryChat: ordinaryStage.plan(), sharedScopes: [sharedStage.plan()] }, { snapshot, plan, material } = produceAuthorGenerationMaterialRecordsV1({ sessionId: sid, operationId,
                snapshot: { source, scopes: scopeData.evidence, canonicalChatClock: clock.data, ejsPreparation: ejs.finish(),
                    tavernEvaluationInput: prepared.evaluated.input,
                    injections: injectionTransaction, render: prepared.render.audit(), helperReads, libraryReads },
                plan: { ...preparation, effects: target.effects, libraryReads, orderedMessages: messages, call: normalized.call, tavernEvaluationPlan: prepared.evaluated.plan,
                    ...sampling.adaptations.length ? { samplingAdaptations: sampling.adaptations } : {},
                    ...entries?.adaptations.length ? { promptAdaptations: entries.adaptations } : {},
                    finalLore: prepared.finalLore, injectionTransactionSha256: injectionTransaction.transactionSha256 },
                captureSha256: recordSha256({ source: source.sourceSha256, operationId, scopeEvidence: scopeData.evidence }) });
            for (const [key, row] of [[material.snapshot.key, snapshot], [material.plan.key, plan]]) {
                const done = read.expectOutput({ table: 'branch', key, value: row });
                try {
                    await deps.branch.put(key, row);
                }
                finally {
                    done();
                }
                assertCurrent();
            }
            const prompt = freezeAuthorDialogPromptV1({ binding, root: ordinaryChat.root, operationId, selection,
                generationId: typeof options.generation_id === 'string' ? options.generation_id : operationId,
                mode: normalized.mode, orderedMessages: messages, call: normalized.call, presentation: normalized.presentation, material,
                ...ordinaryPreparationEvidence ? { ordinaryPreparationEvidence } : {} });
            return { prompt, assertCurrent() { assertCurrent(); if (!accepted)
                    injections.assertCurrent(); },
                accept() { accepted = true; read.release(); },
                async onCheckpoint(checkpoint) {
                    assertCurrent();
                    if (!checkpoint.current())
                        fail('AUTHOR_GENERATION_ACCEPTANCE_CHANGED');
                    if (target.effects === 'readonly')
                        return;
                    const result = await deps.variables.commitPreparation({ ...preparation, acceptedMaterialRef: material.plan }, { current: () => checkpoint.current() && current() });
                    if (result.outcome === 'retired')
                        fail('AUTHOR_GENERATION_CONTRIBUTION_RETIRED');
                }, release() {
                    collector?.retire();
                    contentExecution?.release();
                    read.release();
                    releaseTavernNativeInjectionConsumptionV1(consumption, history);
                } };
        }
        catch (error) {
            collector?.retire();
            read.data.contentExecution?.release();
            read.release();
            if (error === TAVERN_NATIVE_FILTER_RECAPTURE || error === TAVERN_NATIVE_FILTER_SOURCE_SUCCESSOR)
                return preparePrompt(sid, target, options, operationId, current, signal, consumption, selection);
            releaseTavernNativeInjectionConsumptionV1(consumption, read.data.history);
            throw error;
        }
    }
    async function restorePrompt(sid, prompt, current, signal) {
        await deps.preflight(sid, signal);
        const session = deps.session(sid);
        if (!session)
            fail('AUTHOR_DIALOG_SESSION_INACTIVE');
        const assertOwner = () => {
            signal.throwIfAborted();
            if (!current() || deps.session(sid) !== session)
                fail('BROWSER_ATTACHMENT_REVOKED');
        };
        const read = await deps.withSourceLock(sid, async () => deps.inputState.captureAuthorDialog({ session, signal,
            assertOwnerFactsCurrent: assertOwner }, prompt.operationId, () => {
            const snapshot = deps.branch.get(prompt.material.snapshot.key), planRecord = deps.branch.get(prompt.material.plan.key), preparation = readAcceptedPreparationPlanRecord(planRecord, prompt.material.plan.sha256), captured = captureRoleplayTavernPromptSourceDataV1(deps, sid, deps.includeCardStyle(sid));
            if (recordSha256(snapshot) !== prompt.material.snapshot.sha256 || !preparation
                || captured.kind !== 'captured-data' || captured.source.sourceSha256 !== snapshot?.payload?.source?.sourceSha256)
                fail('AUTHOR_GENERATION_FROZEN_SOURCE_CHANGED');
            return { preparation, effects: planRecord?.payload?.promptPlan?.effects };
        }), signal);
        let accepted = false;
        const assertCurrent = () => { assertOwner(); if (!accepted)
            read.assertCurrent(); };
        return { prompt, assertCurrent, accept() { accepted = true; read.release(); },
            async onCheckpoint(checkpoint) {
                assertCurrent();
                if (!checkpoint.current())
                    fail('AUTHOR_GENERATION_ACCEPTANCE_CHANGED');
                if (read.data.effects === 'readonly')
                    return;
                const result = await deps.variables.commitPreparation({ ...read.data.preparation, acceptedMaterialRef: prompt.material.plan }, { current: () => checkpoint.current() && current() });
                if (result.outcome === 'retired')
                    fail('AUTHOR_GENERATION_CONTRIBUTION_RETIRED');
            }, release: read.release };
    }
    return { capturePrompt, captureMvuUpdateLore, restorePrompt };
}
