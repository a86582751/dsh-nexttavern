// Generated from runtime/alpha3/src/core/roleplay-state.ts; edit the TypeScript source.
import { keyOf, recordSha256, textOf } from './roleplay-data.js';
import { publishedRecordSha256 } from './roleplay-input-state.js';
import { eventsOf, canonicalAssistantByTurn, finalAssistantProse, isCompletedTurnEnd, linkedPlayerMessages, readRoleplayActivity, surfaceEntries } from './roleplay-context.js';
import { internalTaskSeqs } from './tavern-tasks.js';
import { importActiveKey, activeOpeningSource } from './roleplay-import.js';
import { provenImportPreludeAssistants } from './tavern-task-retirement.js';
import { sdkWorldbookSnapshot, sdkWorldbookRead } from './roleplay-author-worldbook-data.js';
import { encodeSnapshotRefs, encodeReaderContent, encodeCharacterLibrary } from './roleplay-author-browser-types.js';
import { createSelectedHistoryReader } from '../memory/memory-history.js';
// Project only after the full current packet is bound to its read/write owner.
// Calls without an offer keep the complete Reader response.
function readerPayload(display, offer) {
    if (!offer || !display.execution)
        return display;
    const { characterLibrary, snapshot: full, ...execution } = display.execution;
    const snapshot = sdkWorldbookSnapshot(full);
    const { rows, program } = encodeReaderContent(display.rows, display.execution);
    return { ...display, rows, execution: { ...execution, program, ...encodeCharacterLibrary(characterLibrary, offer),
            snapshot: encodeSnapshotRefs(snapshot, offer.characterAvatarSha256, characterLibrary) ?? snapshot } };
}
const jsonHeaders = { 'content-type': 'application/json; charset=utf-8' };
export const jsonResponse = (status, value) => new Response(JSON.stringify(value), { status, headers: jsonHeaders });
/** Source readers consume exactly these author versions. Runtime memory and
 * panel state have different owners and are not part of Source membership. */
export function captureRoleplaySourceRecordVersionsV1(T, sessionId, observe) {
    const prefix = `${sessionId}__`;
    const version = (table, key, value) => {
        const publication = T[table].versionOf?.(key, value);
        const sha256 = publishedRecordSha256(value, publication);
        observe?.(table, key, value, sha256, publication);
        return sha256;
    };
    const versionsForRows = (table) => Object.fromEntries(sessionRows(T[table], prefix).map(([key, value]) => [key.slice(prefix.length), version(table, key, value)]));
    const settingsKey = keyOf(sessionId, 'settings'), rulesKey = keyOf(sessionId, 'spec');
    return {
        cards: versionsForRows('cards'),
        worldbook: versionsForRows('worldbook'),
        settings: version('branch', settingsKey, T.branch.get(settingsKey)),
        rules: version('rules', rulesKey, T.rules.get(rulesKey)),
    };
}
function sessionRows(table, prefix) {
    return table.entriesPrefix ? [...table.entriesPrefix(prefix)] : [...table.entries()].filter(([key]) => key.startsWith(prefix));
}
/** Actual table versions are available as soon as Core opens its domain.
 * Readers during cold Agent attachment must not wait for state-route wiring. */
export function captureRoleplayRecordVersionsV1(T, sessionId, observe) {
    return { ...captureRoleplaySourceRecordVersionsV1(T, sessionId, observe), ...runtimeVersions(T, sessionId) };
}
export function stateRowRevision(table, key) {
    const value = table.get(key);
    return publishedRecordSha256(value, table.versionOf?.(key, value));
}
function runtimeVersions(T, sessionId) {
    return {
        memory: stateRowRevision(T.memory, keyOf(sessionId, 'head')),
        status: stateRowRevision(T.status, keyOf(sessionId, 'spec')),
        opening: stateRowRevision(T.opening, keyOf(sessionId, 'scene')),
    };
}
/** A display-only view of direct player requests in a room without story material.
 * Use Host's selected surface and completion so tools, hidden edits and worker
 * messages cannot acquire a Reader row. */
function createReaderTranscript(session, internal) {
    const visible = new Set(session.surface?.nodes);
    const replies = [];
    let turn, player = false, management = false, reply;
    return { replies, observe(event) {
            const data = event.data;
            if (event.type === 'turn/start') {
                turn = data?.turn;
                player = false;
                management = false;
                reply = undefined;
            }
            else if (event.type === 'user/message' && turn !== undefined) {
                const source = data?.source;
                if (source?.kind === 'roleplay-tasks')
                    management = source.form === 'phase' && source.stage === 'management' && !source.jobKind && !source.jobId;
                else if (source?.kind === 'user' && visible.has(event.seq) && !internal.has(event.seq))
                    player = true;
            }
            else if (event.type === 'assistant/message' && turn !== undefined && data?.turn === turn) {
                const message = player && management && visible.has(event.seq) ? finalAssistantProse(session, event) : undefined;
                reply = message ? { seq: event.seq, messageId: String(message.id) } : undefined;
            }
            else if (event.type === 'turn/end' && turn !== undefined && data?.turn === turn) {
                if (reply && management && isCompletedTurnEnd(event))
                    replies.push(reply);
                turn = undefined;
            }
        } };
}
/** Claim keeps the player input in the Native inbox. Before the first
 * step a failed archive can be retried even when the task was already
 * terminal, so no new child catalog was emitted. Only a visible, closed
 * checkpoint after the interruption can tell the player to send again. */
function interruptedArchive(session, events, start) {
    const turn = events[start]?.data?.turn;
    let failed = false, closed, ready = false;
    for (let i = events.length - 1; i > start; i--) {
        const { type, data } = events[i];
        if (type === 'step/start' || type === 'user/message' && data?.source?.kind === 'user')
            return;
        if (type === 'compaction/end') {
            if (data?.turn === turn && data?.error)
                failed = true;
            else if (!data?.error && !failed)
                closed = data?.compactionId;
        }
        if (type === 'user/message' && closed && data?.source?.kind === 'compact-checkpoint'
            && data.source.compactionId === closed && session.surface?.nodes?.includes(events[i].seq))
            ready = true;
    }
    return failed ? { turnStartSeq: start, status: ready ? 'completed' : 'failed' } : undefined;
}
export function createRoleplayState({ ctx, T, inputState, archivedMessage, awaitImportBarrier, ensureBranch, carryTruncationBoundary, buildForkLookupIndex, reconcileCanonicalPlayerVariants, statusRecoveredSessions, recoverStatusObligations, nativeBranchGroupsFor, nativePlayerGroupsFor, assistantMessageId, userForkContext, locatePlayerRecoveryTarget, failedForkMembership, isRecoverySourceMember, backfillRecoverySourceMember, importRecordKey, preparationRecordKey, tavernTasks, contextProjection, cloneContextWindow, contextWindowFor, selectedStatusRecord, selectedStatusGeneration, latestStatusEvent, importSummary, chatImportProjection, numericalState, taskArtifact, readerDisplay, readerDocument, readerBeauty, readerRenderHtml, readerReleasePhase, communityPresets, readInputDiagnostic, canRetryPublishedInput, retryPublishedInput, extensionFailures, getMaintenanceJob, deletedBranchMessageIdsFor, normalizeDecisionRecord, userValues, svc, resolveRoleplaySession }) {
    const readAuthorRows = (sessionId) => {
        const cards = [], worldbookRows = [];
        let currentRules, settings;
        const versions = captureRoleplaySourceRecordVersionsV1(T, sessionId, (table, key, value) => {
            if (!value)
                return;
            if (table === 'cards')
                cards.push(value);
            else if (table === 'worldbook')
                worldbookRows.push([key, value]);
            else if (table === 'rules')
                currentRules = value;
            else
                settings = value;
        });
        // JSON cold loading can change Map insertion order; public lists use stable table-key order.
        const worldbook = worldbookRows.sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0).map(([, value]) => value);
        return { cards, worldbook, versions, currentRules, settings };
    };
    const collectBranchRecords = (session) => {
        // Read after numerical recovery. The same prefix subscriptions cover
        // edits, new members, deletions and inherited book pages. Runtime heads
        // change independently and must not make every refresh walk the book.
        const id = session.id;
        const { versions, ...data } = inputState.captureClosedHistoricalFacts(id, 'state-author-rows', () => readAuthorRows(id)).data;
        return { ...data, recordVersions: { ...versions, ...runtimeVersions(T, id) } };
    };
    function readImportDisplay(key, rules) {
        const record = T.branch.get(key);
        if (!record)
            return;
        // Retain only the displayed summary and the provenance needed to look up
        // the current attachment. Workflow state and cancellation remain live.
        const { sessionId, importId, status, workflowId, workflowGeneration, rawSha256, normalizedSha256, activation } = record;
        const { authorCoreData, ...summary } = importSummary(record, rules);
        return { sessionId, importId, status, workflowId, workflowGeneration, rawSha256, normalizedSha256, activation,
            summary, authorCoreData, hasRegex: record.extensionInventory?.entries.some(entry => entry.key === 'regex_scripts' && entry.valueType === 'array') ?? false };
    }
    const recordVersionsFor = (session) => captureRoleplayRecordVersionsV1(T, session.id);
    const readActivity = (session) => {
        const activity = { ...readRoleplayActivity(session, T.branch.get(preparationRecordKey(session.id)), tavernTasks.activity(session)),
            extensionFailures: extensionFailures?.(session) ?? [] };
        // An older turn can close at the provider with no Story to settle.
        // Only that case needs the same point lookup as an interrupted turn.
        const missingStory = activity.ending === 'completed' && activity.storySeq === null;
        if (activity.running || !missingStory && !['aborted', 'error'].includes(activity.ending ?? ''))
            return activity;
        const events = eventsOf(session), link = activity.turnStartSeq === null ? undefined :
            events[activity.turnStartSeq]?.data?.nativeInputLink;
        if (!link)
            return activity;
        const diagnostic = readInputDiagnostic?.(session.id, link.refs);
        if (diagnostic?.sourceKind !== 'story')
            return activity;
        // /send already owns a durable player row. Asking for another submission
        // would put two independent messages into both Story and memory. Only a
        // pure publication from this branch can offer continuation of its trigger.
        const published = activity.inputRefusedBeforeStep && activity.turnStartSeq !== null
            && activity.turnStartSeq >= (session.inheritedEventCount ?? 0) && link.refs.length > 0
            && link.refs.every(ref => ref.insertSeq === link.refs[0].insertSeq && events[ref.insertSeq]?.data?.publishedInput);
        // Native's durable refusal can precede Core's deferred diagnostic write.
        // No guest error is invented, and only Native can authorize a new attempt.
        const interrupted = published && !diagnostic.stop?.code && diagnostic.status !== 'active';
        const code = diagnostic.stop?.code ?? (interrupted ? 'INPUT_PREPARATION_FAILED' : undefined);
        const memoryRefused = interrupted || activity.inputRefusedBeforeStep && code === 'STORY_MEMORY_PREPARATION_FAILED';
        const previousError = activity.failedBeforeStep && diagnostic.status === 'created';
        const requiresFork = previousError && diagnostic.completedWorkRequired;
        const archive = (memoryRefused || previousError && !requiresFork) && activity.turnStartSeq !== null
            ? interruptedArchive(session, events, activity.turnStartSeq) : undefined;
        if (!previousError && !interrupted && !['unknown', 'stopped'].includes(diagnostic.status))
            return activity;
        const incompleteTurn = requiresFork || diagnostic.completedWorkRequired && diagnostic.status === 'unknown'
            && (missingStory || activity.inputRefusedAfterStep || activity.ending === 'error' && code === 'INPUT_COMPLETION_TURN_NOT_COMPLETED');
        if (missingStory && !incompleteTurn)
            return activity;
        const readerRequired = code === 'BROWSER_GENERATION_READER_REQUIRED';
        const presetRefusal = code === 'COMMUNITY_PRESET_STOP_UNSUPPORTED';
        const inputFailure = previousError && !requiresFork ? 'INPUT_PREPARATION_FAILED' : activity.inputRefusedBeforeStep && code;
        const extension = code?.startsWith('TEMPLATE_') || code?.startsWith('LORE_') ? 'ejs'
            : code?.startsWith('SCHEMA_') || code?.startsWith('MVU_') ? 'mvu'
                : code?.startsWith('RUBY_') ? 'ruby'
                    : code?.startsWith('AUTHOR_') || code?.startsWith('BROWSER_') ? 'author-script' : undefined;
        if (extension && !readerRequired && !incompleteTurn) {
            activity.extensionFailures = [...activity.extensionFailures, {
                    schemaVersion: 1, sessionId: session.id, id: `${diagnostic.preparationId}:${diagnostic.attemptGeneration}:${code}`,
                    extension, code: code, phase: 'input-preparation', sourceRevision: diagnostic.sourceSha256,
                    impact: 'story-paused',
                }];
            // Keep the extension diagnostic and the original inbox input together.
            // Only a refusal before the first step proves the input was never sent.
            if (!inputFailure)
                return activity;
        }
        // Only a captured provider rejection offers the channel-switch card.
        const providerFailure = activity.providerRoleRejection;
        if (!archive && !readerRequired && !presetRefusal && !providerFailure && !incompleteTurn && !inputFailure)
            return activity;
        const messages = published ? [] : linkedPlayerMessages(events, link);
        const pendingPlayer = messages.length ? { messageId: messages.map(message => message.id).join(':'),
            text: messages.map(message => textOf(message.content)).filter(Boolean).join('\n\n'),
            attachmentCount: messages.reduce((total, message) => total + (message.content ?? [])
                .filter(block => block.type === 'image' || block.type === 'file').length, 0),
            time: events[link.refs[0].insertSeq]?.time } : activity.pendingPlayer;
        // Distinguish an unavailable published floor from ordinary unsent text.
        const paused = { ...activity, stage: 'paused', ...published
                ? { retryPublishedTurn: canRetryPublishedInput?.(session, activity.turnStartSeq) ? activity.turnStartSeq : null,
                    pendingPlayer: null } : { pendingPlayer } };
        if (archive) {
            const job = archive.status === 'failed' ? getMaintenanceJob?.(session.id) : undefined;
            const retry = job?.kind === 'retry-archive' && job.atSeq === archive.turnStartSeq ? job : undefined;
            const progress = retry?.state === 'running' ? { ...archive, status: 'running' }
                : retry?.state === 'failed' ? { ...archive, error: '整理未完成，原输入已保留。可以重试或检查记忆设置。' } : archive;
            return { ...paused,
                inputFailure: { code: 'STORY_ARCHIVE_INTERRUPTED', requestDispatched: false, archive: progress } };
        }
        if (readerRequired)
            return { ...paused, readerRequired: true };
        if (presetRefusal)
            return { ...paused, presetFailure: { code, requestDispatched: false } };
        if (inputFailure)
            return { ...paused, inputFailure: { code: inputFailure, requestDispatched: false } };
        const attemptId = `${diagnostic.preparationId}:${diagnostic.attemptGeneration}`;
        if (providerFailure)
            return { ...activity, stage: 'paused', pendingPlayer,
                protocolFailure: { ...providerFailure, requestDispatched: true, recovery: 'clean-worldline', attemptId } };
        return { ...activity, stage: 'paused', pendingPlayer,
            incompleteTurnRecovery: { code: code ?? 'INPUT_COMPLETION_TURN_NOT_COMPLETED', attemptId } };
    };
    const readRoleplayState = async (session, view = 'full') => {
        await awaitImportBarrier(session.id);
        await ensureBranch(session);
        // 截断子分支停在删除点：补回边界的决策卡与状态栏（程序完成，0 次模型调用）。
        // 补回只是读取期的修复：失败时退回“这张卡暂时读不到”，不能让整次状态读取倒下。
        try {
            await carryTruncationBoundary(session);
        }
        catch (error) {
            ctx.logger?.warn?.(`roleplay: failed to carry the truncation boundary for ${session.id}: ${String(error instanceof Error ? error.message : error)}`);
        }
        let forkLookup = { groups: [] };
        await reconcileCanonicalPlayerVariants(session, forkLookup);
        if (!statusRecoveredSessions.has(session.id)) {
            statusRecoveredSessions.add(session.id);
            recoverStatusObligations(session, 'session-resume');
        }
        const branchGroupsByMessageId = await nativeBranchGroupsFor(session, forkLookup);
        const { interruptedBranchLinks, inheritedAssistantMessageIds = [] } = forkLookup;
        const userActionsBySeq = await nativePlayerGroupsFor(session, branchGroupsByMessageId, forkLookup);
        const failedTurnRecoveryByTurn = {}, failedTurnBranchGroupByTurn = {}, assistantActionAnchorsByTurn = {};
        const internalMessages = internalTaskSeqs(session);
        const internalAssistantMessageIds = [];
        const endedTurns = new Map();
        let canonicalByTurn = canonicalAssistantByTurn(session);
        const events = eventsOf(session);
        const activeOpening = inputState.captureClosedHistoricalFacts(session.id, 'state-opening', () => activeOpeningSource(T.branch, session.id)).data;
        const importPrelude = provenImportPreludeAssistants(session, activeOpening);
        const firstVisible = activeOpening ? surfaceEntries(session).find(entry => entry.kind === 'assistant' && !importPrelude.has(entry.seq)) : undefined;
        const selected = createSelectedHistoryReader(events, session.surface?.nodes ?? [], seq => archivedMessage?.(session, seq));
        let opening, emptyTurn;
        let generated;
        const activeImport = T.branch.get(importActiveKey(session.id)) ?? null;
        const readerTranscript = internalMessages.size && !activeImport && !canonicalByTurn.size
            && session.header?.origin !== 'subagent' ? createReaderTranscript(session, internalMessages) : undefined;
        for (const event of events) {
            readerTranscript?.observe(event);
            if (event.type === 'turn/start')
                emptyTurn = Number(event.data?.turn);
            if (event.type === 'user/message' && event.data?.source?.kind === 'user')
                emptyTurn = undefined;
            if (event.type === 'turn/end') {
                endedTurns.set(Number(event.data?.turn), isCompletedTurnEnd(event));
                emptyTurn = undefined;
            }
            if (event.type === 'opening/generated-receipt') {
                generated = event.data;
                if (opening && generated.requestedOutput.messageId === opening.messageId) {
                    if (selected(generated.terminalOutput.eventRef.seq))
                        opening.displayMessageId = generated.terminalOutput.messageId;
                    else
                        opening = undefined;
                }
            }
            if (event.type !== 'assistant/message')
                continue;
            if (internalMessages.has(event.seq)) {
                const id = assistantMessageId(event);
                if (id)
                    internalAssistantMessageIds.push(id);
                continue;
            }
            // Earlier Chat turns remain browsable after a checkpoint replaces the
            // model window. Navigation belongs to the requested output, not a later
            // terminal message. Reuse the current group projection for generated IDs.
            if (opening || !activeOpening || event.data?.interrupted || firstVisible && event.seq > firstVisible.seq
                || !emptyTurn || event.data?.turn !== emptyTurn)
                continue;
            const messageId = assistantMessageId(event), source = event.data.message?.source;
            if (!messageId)
                continue;
            if (source?.kind === 'programmatic' && source.schemaVersion === 1 && source.producer === 'dsh-nexttavern'
                && source.origin === 'card-opening:' + activeOpening.importId && typeof source.operationId === 'string'
                && source.operationId && selected(event.seq)) {
                opening = { messageId, seq: event.seq, turn: emptyTurn };
            }
            else if (source?.kind === 'model') {
                const pager = branchGroupsByMessageId[messageId];
                if (!pager)
                    continue;
                const group = forkLookup.groups.find(group => group.groupId === pager.groupId && group.anchor?.openingOnly);
                const original = group?.anchor.openingSource;
                const owner = pager.members[pager.currentOrdinal - 1]?.sessionId;
                if (original && owner && original.importId === activeOpening.importId && original.normalizedSha256 === activeOpening.normalizedSha256
                    && original.transactionId === activeOpening.transactionId && group.members.some(member => !member.deleted
                    && member.sessionId === owner && member.assistantMessageId === messageId && member.assistantSeq === event.seq))
                    opening = { messageId, seq: event.seq, turn: emptyTurn, ...owner !== session.id ? { inheritedFrom: owner } : {} };
            }
        }
        for (const turn of endedTurns.keys()) {
            const canonical = canonicalByTurn.get(turn);
            const messageId = canonical && assistantMessageId(canonical);
            if (messageId)
                assistantActionAnchorsByTurn[String(turn)] = { seq: Number(canonical.seq), messageId };
        }
        const programmaticOpeningActionAnchor = opening && endedTurns.get(opening.turn) ? opening : null;
        // The preamble can remain on the surface after the final prose has
        // entered a checkpoint. Keep its display address for Chat navigation.
        // Native message edits may only target a current surface node.
        if (programmaticOpeningActionAnchor && generated && generated.requestedOutput.messageId === programmaticOpeningActionAnchor.messageId) {
            const key = String(programmaticOpeningActionAnchor.turn), { messageId, eventRef } = generated.terminalOutput;
            if (assistantActionAnchorsByTurn[key]?.messageId !== messageId)
                assistantActionAnchorsByTurn[key] = { messageId, seq: eventRef.seq, archived: true };
        }
        const maintenanceTurns = new Set(), playerTurns = new Set();
        let activeTurn = null;
        for (const event of eventsOf(session)) {
            if (event?.type === 'turn/start')
                activeTurn = Number(event.data?.turn);
            if (event?.type === 'user/message' && event.data?.source?.kind === 'roleplay-tasks' && Number.isSafeInteger(activeTurn))
                maintenanceTurns.add(activeTurn);
            if (event?.type === 'user/message' && event.data?.source?.kind === 'user' && Number.isSafeInteger(activeTurn)) {
                playerTurns.add(activeTurn);
                try {
                    // Completed turns outside the window cannot be failed inputs.
                    if (endedTurns.get(activeTurn) === false && !(canonicalByTurn ??= canonicalAssistantByTurn(session)).has(activeTurn)) {
                        const context = userForkContext(session, Number(event.seq));
                        const recovery = locatePlayerRecoveryTarget(session, Number(context.event.seq), context);
                        if (!recovery)
                            continue;
                        failedTurnRecoveryByTurn[String(activeTurn)] = Number(context.event.seq);
                        const userAction = userActionsBySeq[String(context.event.seq)];
                        if (userAction)
                            userAction.canTruncate = true;
                        let membership = failedForkMembership(session, context.event, forkLookup);
                        // A historical child can belong to a recovery group whose anchor
                        // points at its failed root.  Repair that root, rather than
                        // treating the child as a new source with a different anchor.
                        const repairAnchor = membership?.group?.anchor?.recoveryOnly === true
                            ? membership.group.anchor
                            : recovery;
                        const hasOrigin = membership?.group?.members.some(member => isRecoverySourceMember(member, repairAnchor));
                        if (repairAnchor && !hasOrigin) {
                            // Backfill awaits storage; a later user iteration must observe any intervening story edit.
                            canonicalByTurn = undefined;
                            if (await backfillRecoverySourceMember(repairAnchor)) {
                                forkLookup = buildForkLookupIndex(session);
                                membership = failedForkMembership(session, context.event, forkLookup);
                            }
                        }
                        const group = membership?.group;
                        if (group) {
                            const current = membership.member;
                            // Legacy failure cleanup marked empty failed members deleted.
                            // Restore navigation for this proven current failed request only;
                            // explicit deletion of completed prose is never revived.
                            const members = group.members.filter(member => member.playerVariantId === current.playerVariantId &&
                                (!member.deleted || member === current && member.failed && !member.assistantMessageId && member.failureReason !== '客户端放弃等待'));
                            if (members.includes(current))
                                failedTurnBranchGroupByTurn[String(activeTurn)] = {
                                    groupId: group.groupId, currentOrdinal: members.indexOf(current) + 1, total: members.length,
                                    members: members.map((member, index) => ({ sessionId: member.sessionId, ordinal: index + 1, sourceOrdinal: member.ordinal, kind: member.kind, pending: member.pending === true, failed: member.failed === true })),
                                };
                        }
                    }
                }
                catch { }
            }
        }
        const importSourceSessionId = activeImport?.sourceRecordSessionId ?? session.id;
        const importKey = activeImport?.importId ? importRecordKey(importSourceSessionId, activeImport.importId) : undefined;
        const versions = T.branch.get(keyOf(session.id, 'versions')) ?? { anchors: {} };
        const flatVersions = [];
        for (const [anchor, group] of Object.entries(versions.anchors ?? {})) {
            for (const [i, e] of (group.entries ?? []).entries()) {
                flatVersions.push({
                    anchorSeq: Number(anchor),
                    turn: Number(e.turn),
                    seq: Number(e.seq),
                    ordinal: i + 1,
                    total: group.entries.length,
                });
            }
        }
        const numericalObservation = await numericalState?.(session.id) ?? null, userinfo = userValues(session.id), deletedBranchMessageIds = deletedBranchMessageIdsFor(session, forkLookup);
        // A tombstone belongs to the requested branch address. Hide its separate
        // terminal body too, but preserve valid child-local edits to inherited prose.
        if (generated && generated.requestedOutput.messageId !== generated.terminalOutput.messageId
            && deletedBranchMessageIds.includes(generated.requestedOutput.messageId))
            deletedBranchMessageIds.push(generated.terminalOutput.messageId);
        // These projections share the observed Story cut before origin admission
        // yields. Their owners retain unavailable context as an explicit result.
        const { memory, directorNotes, displayContext, schemaStory } = contextProjection(session, numericalObservation, !deletedBranchMessageIds.length);
        // Read the rules and their existing owner digest in one synchronous cut.
        // Origin admission may yield; its response still carries this exact Source.
        const { cards, worldbook, recordVersions, currentRules, settings } = collectBranchRecords(session), activeSourceRecord = importKey ? inputState.captureClosedHistoricalFacts(session.id, 'state-import', () => readImportDisplay(importKey, currentRules), undefined, importKey + ':' + recordVersions.rules).data : undefined, authorCoreData = activeSourceRecord?.authorCoreData, beautyJavascript = String(currentRules?.beauty?.js ?? ''), nativeBeauty = readerBeauty && beautyJavascript.trim() ? await readerBeauty({ schemaVersion: 1,
            encoding: 'reader-native-beauty-source-v1', sessionId: session.id, rulesRecordSha256: recordVersions.rules,
            javascript: beautyJavascript }) : undefined;
        for (const anchor of Object.values(assistantActionAnchorsByTurn)) {
            if (anchor.archived)
                continue;
            const artifact = taskArtifact?.(session.id, anchor.seq);
            if (artifact)
                anchor.taskArtifact = artifact;
        }
        const statusEvent = latestStatusEvent(session);
        return {
            ok: true,
            preset: 'roleplay',
            sessionId: session.id,
            activity: readActivity(session),
            // The state endpoint is also consumed by the Reader UI.  It must expose
            // the same branch-filtered ledger used for prompt assembly; returning the
            // raw head here leaked post-fork parent facts into an unselected child.
            memory,
            directorNotes,
            contextWindow: cloneContextWindow(contextWindowFor(session)),
            cards,
            // The Reader uses the same record versions, including edits to the
            // worldbook. Only its entry bodies are exclusive to the author panels.
            worldbook: view === 'display' ? undefined : worldbook,
            scene: T.scene.get(keyOf(session.id, 'current')) ?? null,
            settings: settings ?? null,
            statusSpec: T.status.get(keyOf(session.id, 'spec')) ?? null,
            statusPanel: selectedStatusRecord(session, statusEvent),
            statusGeneration: selectedStatusGeneration(session, statusEvent),
            numericalState: numericalObservation,
            readerDisplay: { enabled: (activeSourceRecord?.hasRegex ?? false)
                    || numericalObservation?.kind === 'schema-ready' && numericalObservation.hasFinalizedMessages === true,
                ...schemaStory ? { schemaStory: true } : {} },
            ...nativeBeauty ? { readerBeauty: nativeBeauty } : {},
            communityPresets: communityPresets?.(session.id) ?? null,
            rules: currentRules ? { ...currentRules, ...authorCoreData
                    ? { core: authorCoreData.text, coreOrigin: authorCoreData.kind } : {} } : null,
            opening: T.opening.get(keyOf(session.id, 'scene')) ?? null,
            openingSource: activeOpening && activeSourceRecord ? { importId: activeOpening.importId,
                rawSha256: activeSourceRecord.rawSha256, transactionId: activeOpening.transactionId } : null,
            cardImport: activeSourceRecord
                ? { ...activeSourceRecord.summary, sourceRecordSessionId: importSourceSessionId,
                    ...chatImportProjection?.(session, activeSourceRecord) }
                : activeImport ?? { originalSourceKind: 'authored-document' },
            drafts: sessionRows(T.drafts, `${session.id}__draft__`).map(([, v]) => ({ draft_id: v?.id,
                idea: String(v?.idea ?? '').slice(0, 80), modules: Object.keys(v?.modules ?? {}), updatedAt: v?.updatedAt })),
            versions: flatVersions,
            branchGroupsByMessageId,
            userActionsBySeq,
            failedTurnRecoveryByTurn,
            failedTurnBranchGroupByTurn,
            interruptedBranchLinks,
            assistantActionAnchorsByTurn,
            programmaticOpeningActionAnchor,
            internalAssistantMessageIds,
            internalMaintenanceTurns: [...maintenanceTurns].filter(turn => endedTurns.has(turn) && !playerTurns.has(turn) && !assistantActionAnchorsByTurn[String(turn)]),
            deletedBranchMessageIds,
            inheritedAssistantMessageIds,
            // The append-only audit log can contain regenerated/deleted siblings.
            // Reader and memory consumers must address only these authoritative
            // nodes, which are exactly what the next model request sees.
            recordVersions: { ...recordVersions, readerDisplaySource: recordSha256({ pointer: activeImport,
                    rawSha256: activeSourceRecord?.rawSha256 ?? null, normalizedSha256: activeSourceRecord?.normalizedSha256 ?? null,
                    transactionId: activeSourceRecord?.activation?.transactionId ?? null, userinfo,
                    // Deleted audit views do not open a live Reader observation.
                    displayContext }) },
            surfaceNodes: surfaceEntries(session).map((entry) => ({
                seq: entry.seq,
                kind: entry.kind,
                messageId: entry.messageId,
                turn: entry.turn,
                step: entry.step,
                time: entry.time,
            })),
            ...(!cards.length && !worldbook.length && readerTranscript?.replies.length ? { readerTranscript: readerTranscript.replies } : {}),
            decision: normalizeDecisionRecord(T.decision.get(keyOf(session.id, 'current'))),
            userinfo,
            lineage: svc.branchLineage(session),
        };
    };
    ctx.effect(() => ctx.connection.fetch.register({ requestBody: 'buffered',
        path: '/api/roleplay/state',
        methods: ['GET', 'POST'],
        fetch: async (request) => {
            try {
                if (request.method === 'POST') {
                    let body;
                    try {
                        body = await request.json();
                    }
                    catch {
                        return jsonResponse(400, { ok: false, code: 'READER_DISPLAY_REQUEST_INVALID', error: '请求体必须是 JSON' });
                    }
                    if (body?.action === 'reader-render-html') {
                        if (!readerRenderHtml)
                            return jsonResponse(503, { ok: false, code: 'READER_RENDER_HTML_UNAVAILABLE' });
                        const result = await readerRenderHtml(body, request.signal);
                        return jsonResponse(200, { ...result, display: readerPayload(result.display, body.readerRefsV1) });
                    }
                    if (body?.action === 'reader-release-phase') {
                        if (!readerReleasePhase)
                            return jsonResponse(503, { ok: false, code: 'READER_RENDER_HTML_UNAVAILABLE' });
                        await readerReleasePhase(body.binding);
                        return jsonResponse(200, { ok: true });
                    }
                    if (body?.action !== 'reader-display') {
                        if (!readerDocument)
                            return jsonResponse(503, { ok: false, code: 'READER_DOCUMENT_UNAVAILABLE' });
                        const result = await readerDocument(body, request.signal);
                        if (result.ok && result.kind === 'reader-worldbook-read' && body.readerRefsV1)
                            return jsonResponse(200, { ...result, book: sdkWorldbookRead(result.book) });
                        return jsonResponse(!result.ok && result.code === 'READER_DOCUMENT_REQUEST_INVALID' ? 400 : 200, result);
                    }
                    if (!Array.isArray(body.messages)
                        || body.messages.some(ref => !ref || typeof ref !== 'object' || !Number.isSafeInteger(ref.seq)
                            || ref.seq < 0 || typeof ref.messageId !== 'string' || !ref.messageId))
                        return jsonResponse(400, { ok: false, code: 'READER_DISPLAY_REQUEST_INVALID', error: 'Reader 消息引用无效' });
                    const session = await resolveRoleplaySession(body.sessionId ?? null);
                    if (!session)
                        return jsonResponse(404, { ok: false, error: 'roleplay 会话不存在、无法恢复或并非角色扮演会话' });
                    if (!readerDisplay)
                        return jsonResponse(503, { ok: false, code: 'READER_DISPLAY_UNAVAILABLE', error: 'Reader 显示接口不可用' });
                    await awaitImportBarrier(session.id);
                    await ensureBranch(session);
                    const display = await readerDisplay(session, body.messages, request.signal);
                    return jsonResponse(200, readerPayload(display, body.readerRefsV1));
                }
                const url = new URL(request.url);
                const session = await resolveRoleplaySession(url.searchParams.get('sessionId'));
                if (!session)
                    return jsonResponse(404, { ok: false, error: 'roleplay 会话不存在、无法恢复或并非角色扮演会话' });
                const view = url.searchParams.get('view') === 'display' ? 'display' : 'full';
                return jsonResponse(200, await readRoleplayState(session, view));
            }
            catch (error) {
                const code = String(error?.message ?? error);
                return jsonResponse(request.method === 'POST' ? 409 : 500, { ok: false,
                    ...(request.method === 'POST' ? { code } : {}), error: code });
            }
        },
    }), 'roleplay: route state');
    ctx.effect(() => ctx.connection.fetch.register({ requestBody: 'buffered', path: '/api/roleplay/activity', methods: ['GET', 'POST'], fetch: async (request) => {
            if (request.method === 'POST') {
                const body = await request.json().catch(() => null);
                if (body?.action !== 'retry-published-input' || !Number.isSafeInteger(body.turnStartSeq))
                    return jsonResponse(400, { ok: false, error: '请从当前会话的失败提示继续。' });
                const session = await resolveRoleplaySession(body.sessionId ?? null);
                if (!session)
                    return jsonResponse(404, { ok: false, error: '角色扮演会话不存在' });
                const state = readActivity(session);
                const archive = 'inputFailure' in state && state.inputFailure && 'archive' in state.inputFailure
                    ? state.inputFailure.archive : undefined;
                if (!('retryPublishedTurn' in state) || state.retryPublishedTurn !== body.turnStartSeq
                    || archive && archive.status !== 'completed')
                    return jsonResponse(409, { ok: false, error: '这条输入的状态已变化，请查看当前会话。' });
                try {
                    const result = await retryPublishedInput?.(session, body.turnStartSeq, request.signal);
                    if (result?.kind === 'triggered' && result.wake.kind === 'started')
                        return jsonResponse(200, { ok: true });
                    const code = result?.code;
                    const error = code === 'PUBLISHED_TRIGGER_FLUSH_UNCONFIRMED' ? '原消息已保留，保存结果尚未确认。请稍后再试。'
                        : code === 'INPUT_STOPPED_REFS' || code === 'PUBLISHED_TRIGGER_STOPPED_OR_BUSY' ? '操作已停止或有任务正在进行，请检查当前会话。'
                            : '未确认剧情已启动。请检查当前世界线和任务状态，原消息仍在会话中。';
                    return jsonResponse(409, { ok: false, code, error });
                }
                catch {
                    return jsonResponse(409, { ok: false, error: '当前世界线已切换或操作中断，请查看原会话。' });
                }
            }
            const session = await resolveRoleplaySession(new URL(request.url).searchParams.get('sessionId'));
            if (!session)
                return jsonResponse(404, { ok: false, error: '角色扮演会话不存在' });
            // The host streams Fetch bodies. Without a length even a small progress
            // reply queues gzip work behind synchronous cold /state recovery. Let the
            // host apply its own threshold, including for larger pending player input.
            const body = JSON.stringify({ ok: true, ...readActivity(session) });
            return new Response(body, { headers: { ...jsonHeaders, 'content-length': String(Buffer.byteLength(body)) } });
        } }), 'roleplay: lightweight activity and deferred player echo');
    function retryableArchiveTurn(session) {
        const state = readActivity(session);
        const archive = 'inputFailure' in state && state.inputFailure && 'archive' in state.inputFailure
            ? state.inputFailure.archive : undefined;
        return archive?.status === 'failed' ? archive.turnStartSeq : undefined;
    }
    return { collectBranchRecords, recordVersionsFor, readRoleplayState, retryableArchiveTurn };
}
