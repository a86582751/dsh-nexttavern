// Generated from runtime/alpha3/src/core/roleplay-state.ts; edit the TypeScript source.
import { keyOf, recordSha256, textOf } from './roleplay-data.js';
import { publishedRecordSha256 } from './roleplay-input-state.js';
import { eventsOf, canonicalAssistantByTurn, finalAssistantProse, isCompletedTurnEnd, readRoleplayActivity, surfaceEntries } from './roleplay-context.js';
import { internalTaskSeqs } from './tavern-tasks.js';
import { importActiveKey, activeOpeningSource } from './roleplay-import.js';
import { provenImportPreludeAssistants } from './tavern-task-retirement.js';
export const jsonResponse = (status, value) => new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
});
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
    return {
        ...captureRoleplaySourceRecordVersionsV1(T, sessionId, observe),
        memory: recordSha256(T.memory.get(keyOf(sessionId, 'head'))),
        status: recordSha256(T.status.get(keyOf(sessionId, 'spec'))),
        opening: recordSha256(T.opening.get(keyOf(sessionId, 'scene'))),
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
export function createRoleplayState({ ctx, T, awaitImportBarrier, ensureBranch, carryTruncationBoundary, buildForkLookupIndex, reconcileCanonicalPlayerVariants, statusRecoveredSessions, recoverStatusObligations, nativeBranchGroupsFor, nativePlayerGroupsFor, assistantMessageId, userForkContext, locatePlayerRecoveryTarget, failedForkMembership, isRecoverySourceMember, backfillRecoverySourceMember, importRecordKey, preparationRecordKey, tavernTasks, contextProjection, cloneContextWindow, contextWindowFor, selectedStatusRecord, selectedStatusGeneration, latestStatusEvent, importSummary, chatImportProjection, numericalState, taskArtifact, readerDisplay, readerDocument, readerBeauty, readerRenderHtml, readerReleasePhase, communityPresets, readInputDiagnostic, extensionFailures, deletedBranchMessageIdsFor, inheritedAssistantMessageIdsFor, normalizeDecisionRecord, userValues, svc, resolveRoleplaySession }) {
    const collectBranchRecords = (session) => {
        const cards = [], worldbookRows = [];
        // Return the records used for the editor's revisions. Numerical recovery may
        // yield before this read, allowing another editor to publish a new row.
        const recordVersions = captureRoleplayRecordVersionsV1(T, session.id, (table, key, value) => {
            if (!value)
                return;
            if (table === 'cards')
                cards.push(value);
            else if (table === 'worldbook')
                worldbookRows.push([key, value]);
        });
        // JSON cold loading can change Map insertion order; public lists use stable table-key order.
        const worldbook = worldbookRows
            .sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0)
            .map(([, value]) => value);
        return { cards, worldbook, recordVersions };
    };
    const recordVersionsFor = (session) => captureRoleplayRecordVersionsV1(T, session.id);
    const readActivity = (session) => {
        const activity = { ...readRoleplayActivity(session, T.branch.get(preparationRecordKey(session.id)), tavernTasks.activity(session)),
            extensionFailures: extensionFailures?.(session) ?? [] };
        if (activity.running || !['aborted', 'error'].includes(activity.ending ?? ''))
            return activity;
        const events = eventsOf(session), link = activity.turnStartSeq === null ? undefined :
            events[activity.turnStartSeq]?.data?.nativeInputLink;
        if (!link)
            return activity;
        const diagnostic = readInputDiagnostic?.(session.id, link.refs);
        if (diagnostic?.sourceKind !== 'story' || !['unknown', 'stopped'].includes(diagnostic.status))
            return activity;
        const code = diagnostic?.stop?.code;
        const readerRequired = code === 'BROWSER_GENERATION_READER_REQUIRED';
        const extension = code?.startsWith('TEMPLATE_') || code?.startsWith('LORE_') ? 'ejs'
            : code?.startsWith('SCHEMA_') || code?.startsWith('MVU_') ? 'mvu'
                : code?.startsWith('RUBY_') ? 'ruby'
                    : code?.startsWith('AUTHOR_') || code?.startsWith('BROWSER_') ? 'author-script' : undefined;
        if (extension && !readerRequired) {
            return { ...activity, extensionFailures: [...activity.extensionFailures, {
                        schemaVersion: 1, sessionId: session.id, id: `${diagnostic.preparationId}:${diagnostic.attemptGeneration}:${code}`,
                        extension, code: code, phase: 'input-preparation', sourceRevision: diagnostic.sourceSha256,
                        impact: 'story-paused',
                    }] };
        }
        // Only a captured provider rejection offers the channel-switch card.
        const providerFailure = activity.providerRoleRejection;
        const incompleteTurn = activity.ending === 'error' && diagnostic.completedWorkRequired
            && diagnostic.status === 'unknown' && code === 'INPUT_COMPLETION_TURN_NOT_COMPLETED';
        if (!readerRequired && !providerFailure && !incompleteTurn)
            return activity;
        // These refs already belong to the current refused work. Read only their
        // exact inbox insertions: a before-first-step refusal has no user/message.
        const messages = link.refs.flatMap(ref => {
            const inserted = events[ref.insertSeq]?.data?.inserted;
            return inserted?.filter(message => message.id === ref.messageId && message.source?.kind === 'user') ?? [];
        });
        const pendingPlayer = messages.length ? { messageId: messages.map(message => message.id).join(':'),
            text: messages.map(message => textOf(message.content)).filter(Boolean).join('\n\n'),
            attachmentCount: messages.reduce((total, message) => total + (message.content ?? [])
                .filter(block => block.type === 'image' || block.type === 'file').length, 0),
            time: events[link.refs[0].insertSeq]?.time } : activity.pendingPlayer;
        if (readerRequired)
            return { ...activity, stage: 'paused', pendingPlayer, readerRequired: true };
        const attemptId = `${diagnostic.preparationId}:${diagnostic.attemptGeneration}`;
        if (providerFailure)
            return { ...activity, stage: 'paused', pendingPlayer,
                protocolFailure: { ...providerFailure, requestDispatched: true, recovery: 'clean-worldline', attemptId } };
        return { ...activity, stage: 'paused', pendingPlayer, incompleteTurnRecovery: { code, attemptId } };
    };
    const readRoleplayState = async (session) => {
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
        const userActionsBySeq = await nativePlayerGroupsFor(session, branchGroupsByMessageId, forkLookup);
        const failedTurnRecoveryByTurn = {}, failedTurnBranchGroupByTurn = {}, assistantActionAnchorsByTurn = {};
        const internalMessages = internalTaskSeqs(session);
        const internalAssistantMessageIds = [];
        const endedTurns = new Set();
        let canonicalByTurn = canonicalAssistantByTurn(session);
        const activeImport = T.branch.get(importActiveKey(session.id)) ?? null;
        const readerTranscript = internalMessages.size && !activeImport && !canonicalByTurn.size
            && session.header?.origin !== 'subagent' ? createReaderTranscript(session, internalMessages) : undefined;
        for (const event of eventsOf(session)) {
            readerTranscript?.observe(event);
            if (event.type === 'assistant/message' && internalMessages.has(event.seq)) {
                const id = assistantMessageId(event);
                if (id)
                    internalAssistantMessageIds.push(id);
            }
            if (event.type === 'turn/end')
                endedTurns.add(Number(event.data?.turn));
        }
        for (const turn of endedTurns) {
            const canonical = canonicalByTurn.get(turn);
            const messageId = canonical && assistantMessageId(canonical);
            if (messageId)
                assistantActionAnchorsByTurn[String(turn)] = { seq: Number(canonical.seq), messageId };
        }
        const activeOpening = activeOpeningSource(T.branch, session.id);
        const importPrelude = provenImportPreludeAssistants(session, activeOpening);
        const firstStoryAssistant = surfaceEntries(session).find(entry => entry.kind === 'assistant'
            && !importPrelude.has(entry.seq));
        const openingEvent = firstStoryAssistant
            ? eventsOf(session).find(event => event.type === 'assistant/message'
                && Number(event.seq) === Number(firstStoryAssistant.seq)) : null;
        const openingSource = openingEvent?.data?.message?.source;
        const openingSeq = Number(openingEvent?.seq);
        const openingMessageId = openingEvent ? assistantMessageId(openingEvent) : '';
        const openingProjection = openingMessageId ? branchGroupsByMessageId[openingMessageId] : null;
        const openingGroup = openingProjection?.groupId
            ? T.branch.get(`fork-group-${openingProjection.groupId}`) : null;
        const generatedOpening = openingSource?.kind === 'model' && openingGroup?.anchor?.openingOnly === true
            && openingGroup.members?.some(member => !member.deleted && member.sessionId === session.id
                && member.assistantMessageId === openingMessageId && Number(member.assistantSeq) === openingSeq);
        const originalOpening = openingSource?.kind === 'programmatic' && openingSource.schemaVersion === 1
            && openingSource.producer === 'dsh-nexttavern' && typeof openingSource.origin === 'string'
            && /^card-opening:[a-zA-Z0-9_-]{1,64}$/.test(openingSource.origin)
            && typeof openingSource.operationId === 'string' && !!openingSource.operationId;
        const inheritedOpening = generatedOpening ? openingGroup?.anchor?.openingSource : undefined;
        const openingSourceValid = !!activeOpening && (originalOpening
            ? openingSource?.origin === `card-opening:${activeOpening.importId}`
            : generatedOpening && inheritedOpening?.importId === activeOpening.importId
                && inheritedOpening.normalizedSha256 === activeOpening.normalizedSha256
                && inheritedOpening.transactionId === activeOpening.transactionId);
        const openingTurn = Number(openingEvent?.data?.turn);
        const openingTurnStart = eventsOf(session).findLast(event => event.type === 'turn/start'
            && Number(event.seq) < openingSeq && Number(event.data?.turn) === openingTurn);
        const programmaticOpeningActionAnchor = openingEvent && openingTurnStart
            && Number.isSafeInteger(openingTurn) && openingTurn > 0
            && (originalOpening || generatedOpening) && openingSourceValid
            && !surfaceEntries(session).some(entry => entry.kind === 'assistant'
                && Number(entry.seq) < openingSeq && !importPrelude.has(entry.seq))
            && !eventsOf(session).some(event => event.type === 'user/message' && event.data?.source?.kind === 'user'
                && Number(event.seq) > Number(openingTurnStart?.seq) && Number(event.seq) <= openingSeq)
            && eventsOf(session).some(event => event.type === 'turn/end' && Number(event.data?.turn) === openingTurn
                && event.data?.reason?.kind === 'completed')
            && surfaceEntries(session).some(entry => Number(entry.seq) === openingSeq)
            ? { messageId: openingMessageId, seq: openingSeq, turn: openingTurn } : null;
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
                    if (endedTurns.has(activeTurn) && !(canonicalByTurn ??= canonicalAssistantByTurn(session)).has(activeTurn)) {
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
        const activeImportRecord = activeImport?.importId
            ? T.branch.get(importRecordKey(importSourceSessionId, activeImport.importId))
            : null;
        const activeSourceRecord = activeImportRecord;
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
        // These projections share the observed Story cut before origin admission
        // yields. Their owners retain unavailable context as an explicit result.
        const { memory, directorNotes, displayContext, schemaStory } = contextProjection(session, numericalObservation, !deletedBranchMessageIds.length);
        // Read the rules and their existing owner digest in one synchronous cut.
        // Origin admission may yield; its response still carries this exact Source.
        const currentRules = T.rules.get(keyOf(session.id, 'spec')), { cards, worldbook, recordVersions } = collectBranchRecords(session), summary = activeImportRecord ? importSummary(activeImportRecord, currentRules ?? undefined) : null, { authorCoreData, ...cardSummary } = summary ?? {}, beautyJavascript = String(currentRules?.beauty?.js ?? ''), nativeBeauty = readerBeauty && beautyJavascript.trim() ? await readerBeauty({ schemaVersion: 1,
            encoding: 'reader-native-beauty-source-v1', sessionId: session.id, rulesRecordSha256: recordVersions.rules,
            javascript: beautyJavascript }) : undefined;
        for (const anchor of Object.values(assistantActionAnchorsByTurn)) {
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
            worldbook,
            scene: T.scene.get(keyOf(session.id, 'current')) ?? null,
            settings: T.branch.get(keyOf(session.id, 'settings')) ?? null,
            statusSpec: T.status.get(keyOf(session.id, 'spec')) ?? null,
            statusPanel: selectedStatusRecord(session, statusEvent),
            statusGeneration: selectedStatusGeneration(session, statusEvent),
            numericalState: numericalObservation,
            readerDisplay: { enabled: (activeSourceRecord?.extensionInventory?.entries
                    .some(entry => entry.key === 'regex_scripts' && entry.valueType === 'array') ?? false)
                    || numericalObservation?.kind === 'schema-ready' && numericalObservation.hasFinalizedMessages === true,
                ...schemaStory ? { schemaStory: true } : {} },
            ...nativeBeauty ? { readerBeauty: nativeBeauty } : {},
            communityPresets: communityPresets?.(session.id) ?? null,
            rules: currentRules ? { ...currentRules, ...authorCoreData
                    ? { core: authorCoreData.text, coreOrigin: authorCoreData.kind } : {} } : null,
            opening: T.opening.get(keyOf(session.id, 'scene')) ?? null,
            openingSource: activeOpening && activeSourceRecord ? { importId: activeOpening.importId,
                rawSha256: activeSourceRecord.rawSha256, transactionId: activeOpening.transactionId } : null,
            cardImport: activeImportRecord
                ? { ...cardSummary, sourceRecordSessionId: importSourceSessionId,
                    ...chatImportProjection?.(session, activeImportRecord) }
                : activeImport ?? { originalSourceKind: 'authored-document' },
            drafts: sessionRows(T.drafts, `${session.id}__draft__`).map(([, v]) => ({ draft_id: v?.id,
                idea: String(v?.idea ?? '').slice(0, 80), modules: Object.keys(v?.modules ?? {}), updatedAt: v?.updatedAt })),
            versions: flatVersions,
            branchGroupsByMessageId,
            userActionsBySeq,
            failedTurnRecoveryByTurn,
            failedTurnBranchGroupByTurn,
            assistantActionAnchorsByTurn,
            programmaticOpeningActionAnchor,
            internalAssistantMessageIds,
            internalMaintenanceTurns: [...maintenanceTurns].filter(turn => endedTurns.has(turn) && !playerTurns.has(turn) && !assistantActionAnchorsByTurn[String(turn)]),
            deletedBranchMessageIds,
            inheritedAssistantMessageIds: inheritedAssistantMessageIdsFor(session, forkLookup),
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
                        return jsonResponse(200, await readerRenderHtml(body, request.signal));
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
                    return jsonResponse(200, await readerDisplay(session, body.messages, request.signal));
                }
                const url = new URL(request.url);
                const session = await resolveRoleplaySession(url.searchParams.get('sessionId'));
                if (!session)
                    return jsonResponse(404, { ok: false, error: 'roleplay 会话不存在、无法恢复或并非角色扮演会话' });
                return jsonResponse(200, await readRoleplayState(session));
            }
            catch (error) {
                const code = String(error?.message ?? error);
                return jsonResponse(request.method === 'POST' ? 409 : 500, { ok: false,
                    ...(request.method === 'POST' ? { code } : {}), error: code });
            }
        },
    }), 'roleplay: route state');
    ctx.effect(() => ctx.connection.fetch.register({ requestBody: 'buffered', path: '/api/roleplay/activity', methods: ['GET'], fetch: async (request) => {
            const session = await resolveRoleplaySession(new URL(request.url).searchParams.get('sessionId'));
            if (!session)
                return jsonResponse(404, { ok: false, error: '角色扮演会话不存在' });
            return jsonResponse(200, { ok: true, ...readActivity(session) });
        } }), 'roleplay: lightweight activity and deferred player echo');
    return { collectBranchRecords, recordVersionsFor, readRoleplayState };
}
