// Generated from runtime/alpha3/src/core/roleplay-task-host.ts; edit the TypeScript source.
var __addDisposableResource = (this && this.__addDisposableResource) || function (env, value, async) {
    if (value !== null && value !== void 0) {
        if (typeof value !== "object" && typeof value !== "function") throw new TypeError("Object expected.");
        var dispose, inner;
        if (async) {
            if (!Symbol.asyncDispose) throw new TypeError("Symbol.asyncDispose is not defined.");
            dispose = value[Symbol.asyncDispose];
        }
        if (dispose === void 0) {
            if (!Symbol.dispose) throw new TypeError("Symbol.dispose is not defined.");
            dispose = value[Symbol.dispose];
            if (async) inner = dispose;
        }
        if (typeof dispose !== "function") throw new TypeError("Object not disposable.");
        if (inner) dispose = function() { try { inner.call(this); } catch (e) { return Promise.reject(e); } };
        env.stack.push({ value: value, dispose: dispose, async: async });
    }
    else if (async) {
        env.stack.push({ async: true });
    }
    return value;
};
var __disposeResources = (this && this.__disposeResources) || (function (SuppressedError) {
    return function (env) {
        function fail(e) {
            env.error = env.hasError ? new SuppressedError(e, env.error, "An error was suppressed during disposal.") : e;
            env.hasError = true;
        }
        var r, s = 0;
        function next() {
            while (r = env.stack.pop()) {
                try {
                    if (!r.async && s === 1) return s = 0, env.stack.push(r), Promise.resolve().then(next);
                    if (r.dispose) {
                        var result = r.dispose.call(r.value);
                        if (r.async) return s |= 2, Promise.resolve(result).then(next, function(e) { fail(e); return next(); });
                    }
                    else s |= 1;
                }
                catch (e) {
                    fail(e);
                }
            }
            if (s === 1) return env.hasError ? Promise.reject(env.error) : Promise.resolve();
            if (env.hasError) throw env.error;
        }
        return next();
    };
})(typeof SuppressedError === "function" ? SuppressedError : function (error, suppressed, message) {
    var e = new Error(message);
    return e.name = "SuppressedError", e.error = error, e.suppressed = suppressed, e;
});
import { keyOf, sha256, recordSha256 } from './roleplay-data.js';
import { recordsAtPrefix } from './roleplay-storage.js';
import { eventsOf, surfaceEvents, surfaceEntries } from './roleplay-context.js';
import { createCharacterCluster } from './character-cluster.js';
import { createModelPolicy, createTavernTasks, selectedMainRoute, isInlinePending, StoppedStatusTask, taskPhaseMessage, taskHash, taskRequestUser } from './tavern-tasks.js';
import { taskObject } from './tavern-task-types.js';
export function createRoleplayTaskHost({ T, ctx, config, taskAgents, storyBranchIsActive, statusFixedContext, taskDependenciesCurrent, taskInstruction, getMaintenanceJob, runStatusObligation, STATUS_SYSTEM, DECISION_SYSTEM, ORGANIZE_WORKER_SYSTEM, inputCurrency, inputCurrencyCurrent, inputHistoricalCurrencyCurrent, inputTaskRecoveryBlockCode, currentTaskClaim, assertCardWorkflow, advancedCard, advancedCardReady, parentPublication, observeRecords, recoverTaskLocator, taskTable = T.branch, storyEntryReader, characterPrivate, auxiliaryInstructions, }) {
    const continuationTimers = new Set();
    const rebuilds = new WeakMap();
    const authorDialogOwners = new Map();
    let disposed = false;
    const rubyOwners = new Map();
    const characterBackgroundOwners = new Map();
    const characterBackgroundLifetime = new AbortController();
    ctx.effect(() => () => {
        disposed = true;
        for (const timer of continuationTimers)
            clearTimeout(timer);
        continuationTimers.clear();
        authorDialogOwners.clear();
        rubyOwners.clear();
        characterBackgroundOwners.clear();
        characterBackgroundLifetime.abort(Error('角色后台任务宿主已释放'));
    }, 'roleplay: task host continuation lifetime');
    const sameModelRoute = (a, b) => Boolean(a?.provider && a?.model && a.provider === b?.provider && a.model === b?.model);
    const canonicalModelRoute = async (selection) => {
        if (!ctx.llm?.resolveModelInfo)
            return selection;
        const info = await ctx.llm.resolveModelInfo(selection.provider, selection.model);
        return { ...selection, provider: info.provider, model: info.id };
    };
    const executedMainRoute = (session, agent) => canonicalModelRoute(selectedMainRoute({ id: session.id, events: eventsOf(session).filter(e => e.type === 'request/header') }, agent, ctx.agentDefaultModel.currentSelection()));
    const modelPolicy = createModelPolicy({ table: T.branch,
        session: id => ctx.sessions.get(id),
        legacy: config.workerProvider && config.workerModel ? { provider: config.workerProvider, model: config.workerModel } : undefined,
        main: (session, agent) => selectedMainRoute(session, agent ?? taskAgents.get(session.id), ctx.agentDefaultModel.currentSelection()),
        canonicalize: canonicalModelRoute,
    });
    function sessionCompaction(session, agent = taskAgents.get(session.id)) {
        // A resumed preset can own the only copy of archived story evidence.
        // A previous Agent with the same id cannot supply this Session's archive.
        return (agent?.session === session ? agent.ctx?.get?.('compaction') : undefined) ?? ctx.get('compaction');
    }
    function taskStoryRows(session, seqs) {
        const compaction = sessionCompaction(session);
        let wanted;
        const includes = (row) => (wanted ??= new Set(seqs)).has(row.seq);
        const archived = seqs
            ? compaction?.storyEvidenceAt?.(session, seqs) ?? compaction?.storyEvidence?.(session).filter(includes)
            : compaction?.storyEvidence?.(session);
        const selected = seqs
            ? storyEntryReader?.surfaceEntriesAt(session, seqs) ?? surfaceEntries(session).filter(includes)
            : surfaceEntries(session);
        // Both admission and result delivery use the same text. A visible edit
        // supersedes the archived version of that exact message.
        const bySeq = new Map();
        for (const entry of archived ?? [])
            bySeq.set(entry.seq, entry);
        for (const entry of selected)
            bySeq.set(entry.seq, entry);
        return bySeq;
    }
    const taskStory = (session) => [...taskStoryRows(session).values()];
    function taskEvents(session, seqs) {
        const rows = taskStoryRows(session, seqs);
        // The writer supplies only the finished batch. A new open input is not
        // part of the paid task, even when it is already visible on the surface.
        return Array.from(seqs ?? rows.keys(), seq => {
            const entry = rows.get(seq);
            if (!entry)
                throw Error('笔记所引用的剧情已不在当前分支');
            return { seq, hash: sha256(entry.text) };
        });
    }
    const cluster = createCharacterCluster({ table: taskTable, subagents: ctx.subagents,
        privateMemory: characterPrivate,
        rootOf: session => ctx.get('tavernConversations')?.rootOf(session.id) ?? session.id,
        main: (session, agent) => selectedMainRoute(session, agent, ctx.agentDefaultModel.currentSelection()),
        isCurrent: (session, job) => storyBranchIsActive(session)
            && Number(eventsOf(session).findLast(e => e.type === 'turn/start')?.data?.turn) === Number(job.source.turn)
            && (!job.input?.character || characterRoster(session).some(character => character.id === job.input.character.id
                && character.content === job.input.character.content)),
    });
    const characterCluster = { ...cluster, readSettings: cluster.read, run: async (input) => {
            if (characterPrivate?.enabled(input.session))
                await characterPrivate.beforeCast(input.session, input.characters.map(character => character.id));
            return cluster.run(input);
        }, read: (session) => {
            const settings = cluster.read(session);
            return { ...settings, enabled: settings.enabled && (advancedCardReady
                    ? advancedCardReady(session) : !advancedCard || advancedCard(session).state === 'ready'),
                privateMemoryEnabled: characterPrivate?.enabled(session) === true };
        } };
    const characterRoster = (session) => {
        // Static advanced text is not the private cast catalog. Dynamic Source
        // members can be known before their trusted persona becomes playable.
        if (characterPrivate?.enabled(session))
            return characterPrivate.catalog(session).map(character => ({ ...character, content: '' }));
        return advancedCard ? advancedCard(session).characters
            : [...recordsAtPrefix(T.cards, `${session.id}__`)].filter(([, c]) => c?.kind !== 'user' && c?.id !== 'user' && c?.enabled !== false)
                .map(([, c]) => ({ id: c.id, name: c.name ?? c.id, content: c.content ?? '' }));
    };
    const clusterLoreVisible = (session, record, before = Infinity) => record.schemaVersion === 1 && surfaceEvents(session).some(e => e.type === 'tool/result' && e.seq < before && !e.data?.error
        && record.callId && (e.data?.message?.source?.callId ?? e.data?.callId) === record.callId);
    const clusterPhase = (session) => {
        const events = eventsOf(session);
        for (let index = events.length - 1; index >= 0; index--) {
            const e = events[index];
            if (e.type === 'turn/start' || e.type === 'turn/end')
                return null;
            if (e.type === 'user/message' && e.data?.source?.kind === 'roleplay-tasks' && e.data.source.form === 'phase')
                return e.data.source;
        }
        return null;
    };
    const clusterJob = (agent) => {
        if (!(Number(agent?.options?.subagentDepth) > 0) && agent?.session?.header?.origin !== 'subagent')
            return null;
        const descriptor = eventsOf(agent.session).findLast(e => e.type === 'subagent/descriptor' && e.seq >= Number(agent.session.inheritedEventCount ?? 0));
        const id = agent.options?.tavernTaskId ?? /^Tavern:([a-f0-9]{64}):/.exec(descriptor?.data?.label ?? '')?.[1];
        const job = id ? T.branch.get(`tavern_job__${id}`) : null;
        return job?.kind === 'character' ? job : null;
    };
    function taskSourceCurrent(session, job, historical = false) {
        if (disposed || ctx.sessions.get(session.id) !== session)
            return false;
        const source = job.source;
        if (job.kind === 'character-perception' || job.kind === 'character-offscreen') {
            const owner = characterBackgroundOwners.get(job.id);
            return !!owner && owner.session === session && characterPrivate?.enabled(session) === true
                && owner.current() && characterPrivate.taskCurrent(session, job);
        }
        if (job.kind === 'author-dialog') {
            const owner = authorDialogOwners.get(job.id), declared = source.authorDialog;
            return !!owner && owner.session === session && taskAgents.get(session.id) === owner.agent
                && declared?.operationId === owner.prompt.operationId
                && job.input?.authorDialog?.promptSha256 === owner.prompt.promptSha256
                && recordSha256(declared.binding) === recordSha256(owner.prompt.binding) && owner.current();
        }
        if (job.kind === 'ruby-analysis') {
            const owner = rubyOwners.get(job.id), declared = source.rubyAnalysis;
            return !!owner && owner.session === session && taskAgents.get(session.id) === owner.agent
                && declared?.sourceIdentitySha256 === owner.prompt.sourceIdentitySha256
                && declared.promptPlanSha256 === owner.prompt.promptPlanSha256 && owner.current();
        }
        const currencyCurrent = historical ? inputHistoricalCurrencyCurrent : inputCurrencyCurrent;
        // Reject stale prepared work before projecting the active branch's
        // history; cold task polling must not spend that scan on expired currency.
        if (source.inputPreparation && currencyCurrent?.(session, source.inputPreparation) !== true)
            return false;
        if (!storyBranchIsActive(session))
            return false;
        if (historical && (!source.inputPreparation || source.preparationId
            && source.preparationId !== source.inputPreparation.preparationId))
            return false;
        if (!historical && source.preparationId && T.branch.get(keyOf(session.id, 'task-preparation'))?.id !== source.preparationId)
            return false;
        const hash = source.hashKind === 'taskHash' ? (value) => recordSha256(value) : sha256;
        const live = source.events?.length ? taskStoryRows(session, source.events.map(e => e.seq)) : undefined;
        if (source.workflowId) {
            const workflow = T.branch.get(`${source.workflowType === 'card' ? 'tavern_cardjob__' : 'tavern_novel__'}${source.workflowId}`);
            if (!workflow || workflow.generation !== source.generation || ['cancelled', 'stale'].includes(workflow.status))
                return false;
            if (job.executionPolicy === 'independent' && (workflow.executionPolicy !== 'independent' || workflow.status === 'failed'))
                return false;
        }
        return (source.events ?? []).every(e => {
            const row = live.get(e.seq);
            return row !== undefined && hash(row.text) === e.hash;
        })
            && (!source.fixedHash || source.fixedHash === recordSha256(statusFixedContext(session)))
            && taskDependenciesCurrent(T, session.id, source.dependencies);
    }
    const tavernTasks = createTavernTasks({ table: taskTable, policy: modelPolicy,
        subagents: { start: (mode, request) => ctx.subagents.start(mode, request, parentPublication) },
        recoverTaskLocator,
        auxiliaryInstructions,
        async inspectAuthorGeneration(job) {
            if (typeof job.childSessionId !== 'string' || !job.authorExecution)
                return undefined;
            const { inspectNativeAuthorGenerationV1, inspectNativeAuthorGenerationTerminalV1 } = await import('dsh-nexttavern-native-agent-loop'), prompt = job.input.authorDialog, execution = job.authorExecution;
            const identity = { kind: 'author-generation', taskId: job.id, generation: job.generation,
                operationId: prompt.operationId, generationId: prompt.generationId, rootSessionId: job.sessionId,
                childSessionId: execution.childSessionId, messageId: execution.messageId, planSha256: prompt.promptSha256 };
            if (ctx.sessionQuery) {
                const env_1 = { stack: [], error: void 0, hasError: false };
                try {
                    const observation = __addDisposableResource(env_1, await ctx.sessionQuery.observeSession(job.childSessionId, { projectionMode: 'none' }), false);
                    return { completion: job.authorNativeResult ?? inspectNativeAuthorGenerationV1(identity, observation.events, ctx.sessions.messageProjections ?? []),
                        terminal: job.authorNativeTerminal ?? inspectNativeAuthorGenerationTerminalV1(identity, observation.events) };
                }
                catch (e_1) {
                    env_1.error = e_1;
                    env_1.hasError = true;
                }
                finally {
                    __disposeResources(env_1);
                }
            }
            const session = ctx.sessions.get(job.childSessionId);
            if (!session)
                return undefined;
            const events = eventsOf(session);
            return { completion: job.authorNativeResult ?? inspectNativeAuthorGenerationV1(identity, events, ctx.sessions.messageProjections ?? []),
                terminal: job.authorNativeTerminal ?? inspectNativeAuthorGenerationTerminalV1(identity, events) };
        },
        observeRecords,
        isCurrent: (session, job) => taskSourceCurrent(session, job),
        isHistoricalResultCurrent: (session, job) => taskSourceCurrent(session, job, true),
        canPublishResult: (session, job, fromNativeResult) => {
            const source = job.source;
            if (job.executionPolicy === 'independent')
                return taskSourceCurrent(session, job);
            if (job.kind === 'author-dialog' || job.kind === 'ruby-analysis')
                return taskSourceCurrent(session, job);
            if (!source.inputPreparation)
                return true;
            return taskSourceCurrent(session, job) || (job.status === 'completed' || fromNativeResult && job.background === true
                && job.kind === 'memory' && job.input?.taskStage === 'background-notes') && taskSourceCurrent(session, job, true);
        },
    });
    ctx.effect(() => () => tavernTasks.dispose(), 'roleplay: task record index lifetime');
    async function requestCharacterBackground(input) {
        const session = input.session, signal = AbortSignal.any([
            characterBackgroundLifetime.signal, ...(input.signal ? [input.signal] : [])
        ]);
        signal?.throwIfAborted();
        const current = () => !disposed && ctx.sessions.get(session.id) === session
            && characterPrivate?.enabled(session) === true && input.current();
        if (!current())
            throw Error('CHARACTER_BACKGROUND_OWNER_CHANGED');
        // Capture once before resolving the Native Agent. The existing task hash
        // binds this frozen semantic input and both prompt strings to its source.
        const captured = structuredClone({ sourceKey: input.sourceKey, input: input.input, system: input.system, user: input.user,
            format: input.format ?? 'json' }), source = { characterBackground: { sourceKey: captured.sourceKey } }, requestKey = { input: captured.input, system: captured.system, user: captured.user, format: captured.format }, id = taskHash({ sessionId: session.id, kind: input.kind, source, input: requestKey });
        let main = input.agent ?? taskAgents.get(session.id);
        if (!main)
            main = (await ctx.sessionController.resolveAgent?.(session.id))?.agent;
        signal?.throwIfAborted();
        if (!main || main.session !== session || !current())
            throw Error('CHARACTER_BACKGROUND_OWNER_CHANGED');
        taskAgents.set(session.id, main);
        let selection = input.selection;
        if (!selection) {
            const primary = await executedMainRoute(session, main), override = cluster.read(session).defaultRoute, requested = override && 'main' in override
                ? { ...primary, ...(override.reasoningEffort ? { reasoningEffort: override.reasoningEffort } : {}) }
                : override ?? primary;
            selection = { execution: 'spawn', main: primary, actualRoute: await canonicalModelRoute(requested) };
        }
        const owner = { session, current };
        characterBackgroundOwners.set(id, owner);
        let completed;
        try {
            const result = await tavernTasks.request({ session, agent: main, kind: input.kind, source, requestKey,
                input: { taskStage: input.kind, ...captured }, executionPolicy: 'independent', background: true,
                format: captured.format, tools: [], signal, selection,
                timeoutMs: input.timeoutMs, maxTokens: input.maxTokens, validationFailurePolicy: 'terminal',
                validate: input.validate, onResult: job => { completed = job; },
                onAdmission: job => input.onPrepared?.({ kind: input.kind, taskId: job.id, generation: job.generation,
                    ...(typeof job.childSessionId === 'string' ? { childSessionId: job.childSessionId } : {}) }) });
            signal?.throwIfAborted();
            if (!completed?.generation || typeof completed.resultHash !== 'string')
                throw Error('CHARACTER_BACKGROUND_COMPLETED_TASK_MISSING');
            return { kind: input.kind, result: result, taskId: completed.id, generation: completed.generation,
                resultSha256: completed.resultHash,
                ...(typeof completed.childSessionId === 'string' ? { childSessionId: completed.childSessionId } : {}) };
        }
        finally {
            if (characterBackgroundOwners.get(id) === owner)
                characterBackgroundOwners.delete(id);
        }
    }
    /** Completed DATA can be recovered without a live request owner. The
     * private coordinator separately owns permission to publish that result. */
    function readCompletedCharacterBackground(session, reference) {
        if (disposed || ctx.sessions.get(session.id) !== session)
            return undefined;
        const job = T.branch.get('tavern_job__' + reference.taskId);
        if (job?.sessionId !== session.id || job.id !== reference.taskId || job.kind !== reference.kind
            || job.status !== 'completed' || job.generation !== reference.generation || typeof job.resultHash !== 'string'
            || reference.resultSha256 !== undefined && job.resultHash !== reference.resultSha256
            || reference.childSessionId !== undefined && job.childSessionId !== reference.childSessionId)
            return undefined;
        return { kind: reference.kind, taskId: job.id, generation: reference.generation, resultSha256: job.resultHash,
            ...(typeof job.childSessionId === 'string' ? { childSessionId: job.childSessionId } : {}), result: structuredClone(job.result) };
    }
    async function requestRubyAnalysis(input) {
        const { session, prompt, signal } = input;
        signal?.throwIfAborted();
        if (disposed || ctx.sessions.get(session.id) !== session || prompt.sessionId !== session.id || !input.current())
            throw Error('RUBY_SOURCE_OWNER_CHANGED');
        let main = input.agent ?? taskAgents.get(session.id);
        if (!main)
            main = (await ctx.sessionController.resolveAgent?.(session.id))?.agent;
        signal?.throwIfAborted();
        if (!main || disposed || ctx.sessions.get(session.id) !== session || !input.current())
            throw Error('RUBY_SOURCE_OWNER_CHANGED');
        taskAgents.set(session.id, main);
        const source = { rubyAnalysis: { sourceIdentitySha256: prompt.sourceIdentitySha256,
                promptPlanSha256: prompt.promptPlanSha256 } }, requestKey = { promptPlanSha256: prompt.promptPlanSha256 }, id = taskHash({ sessionId: session.id, kind: 'ruby-analysis', source, input: requestKey }), owner = { session, agent: main, prompt, current: input.current };
        rubyOwners.set(id, owner);
        let completed;
        try {
            // Owner input can be durable before the Native job is created. An
            // explicit retry of that gap creates its first job from the frozen plan.
            if (input.retry && T.branch.get('tavern_job__' + id))
                await tavernTasks.retry(session, id);
            const text = await tavernTasks.request({ session, agent: main, kind: 'ruby-analysis', source, requestKey,
                input: { taskStage: 'ruby-analysis', rubyTask: prompt }, background: true, format: 'text', tools: [], signal,
                timeoutMs: input.timeoutMs, maxTokens: prompt.generation?.maxTokens ?? input.maxTokens,
                rubyTask: { promptPlanSha256: prompt.promptPlanSha256, orderedMessages: prompt.orderedMessages,
                    ...prompt.generation,
                    ...(prompt.mainInputMessageIndex === undefined ? {} : { mainInputMessageIndex: prompt.mainInputMessageIndex }),
                    createOwner: input.createOwner },
                validate: value => {
                    if (typeof value !== 'string' || value.trim().length < 2)
                        throw Error('RUBY_ANALYSIS_RESULT_TOO_SHORT');
                    return value;
                }, onResult: job => { completed = job; },
            });
            signal?.throwIfAborted();
            // The task owner produced this proof after actual Native completion and
            // its durable ACK. Current/cached tasks use the same producer contract.
            if (typeof text !== 'string' || !completed?.rubyTaskCompletion)
                throw Error('RUBY_NATIVE_COMPLETED_TASK_MISSING');
            return { schemaVersion: 1, encoding: 'native-ruby-analysis-result-v1', authority: 'consumer-data-only',
                promptPlanSha256: prompt.promptPlanSha256, text, completion: completed.rubyTaskCompletion };
        }
        catch (error) {
            if (error instanceof Error)
                Object.assign(error, { rubyTaskId: id });
            throw error;
        }
        finally {
            if (rubyOwners.get(id) === owner)
                rubyOwners.delete(id);
        }
    }
    async function prepareAuthorDialogRoute(input) {
        const { sessionId, binding, operationId, signal } = input, session = ctx.sessions.get(sessionId);
        signal.throwIfAborted();
        if (disposed || !session || binding.namespace.sessionId !== sessionId || !input.current())
            throw Error('AUTHOR_DIALOG_OWNER_CHANGED');
        let agent = taskAgents.get(sessionId);
        if (!agent)
            agent = (await ctx.sessionController.resolveAgent?.(sessionId))?.agent;
        signal.throwIfAborted();
        if (!agent || disposed || ctx.sessions.get(sessionId) !== session || !input.current())
            throw Error('AUTHOR_DIALOG_OWNER_CHANGED');
        taskAgents.set(sessionId, agent);
        const source = { authorDialog: { binding, operationId } }, id = taskHash({ sessionId, kind: 'author-dialog', source, input: { operationId } }), existing = T.branch.get('tavern_job__' + id);
        if (existing)
            return structuredClone({ execution: existing.execution, main: existing.main, actualRoute: existing.actualRoute,
                ...existing.policyRevision === undefined ? {} : { policyRevision: existing.policyRevision } });
        const selection = await modelPolicy.resolve(session, 'author-dialog', agent);
        signal.throwIfAborted();
        if (disposed || ctx.sessions.get(sessionId) !== session || !input.current())
            throw Error('AUTHOR_DIALOG_OWNER_CHANGED');
        return { ...selection, execution: 'spawn' };
    }
    async function requestAuthorDialog(input) {
        const { session, prompt, signal } = input;
        signal?.throwIfAborted();
        if (disposed || ctx.sessions.get(session.id) !== session || prompt.binding.namespace.sessionId !== session.id || !input.current())
            throw Error('AUTHOR_DIALOG_OWNER_CHANGED');
        let main = input.agent ?? taskAgents.get(session.id);
        if (!main)
            main = (await ctx.sessionController.resolveAgent?.(session.id))?.agent;
        signal?.throwIfAborted();
        if (!main || disposed || ctx.sessions.get(session.id) !== session || !input.current())
            throw Error('AUTHOR_DIALOG_OWNER_CHANGED');
        taskAgents.set(session.id, main);
        const source = { authorDialog: { binding: prompt.binding, operationId: prompt.operationId } }, requestKey = { operationId: prompt.operationId }, id = taskHash({ sessionId: session.id, kind: 'author-dialog', source, input: requestKey }), owner = { session, agent: main, prompt, current: input.current };
        const existing = T.branch.get('tavern_job__' + id);
        if (existing && existing.input?.authorDialog?.promptSha256 !== prompt.promptSha256)
            throw Error('AUTHOR_DIALOG_OPERATION_CHANGED');
        authorDialogOwners.set(id, owner);
        let completed;
        try {
            const native = await tavernTasks.request({ session, agent: main, kind: 'author-dialog', source,
                input: { taskStage: 'author-dialog-submit', authorDialog: prompt }, authorDialog: prompt, requestKey,
                selection: prompt.selection,
                background: true, format: 'text', tools: [], signal, timeoutMs: input.timeoutMs, maxTokens: input.maxTokens,
                authorOwner: { current: input.current, checkpoint: checkpoint => input.onCheckpoint?.(checkpoint) ?? Promise.resolve(),
                    terminal: (terminal, terminalSignal) => input.onTerminal?.(terminal, terminalSignal) ?? Promise.resolve(), stream: input.onStream },
                onAdmission: job => input.onAdmission?.({ taskId: job.id, generation: job.generation,
                    cancel: async () => { await tavernTasks.cancel(session, job.id); } }),
                validate: value => {
                    if (!value || typeof value !== 'object' || !('message' in value) || !('finishReason' in value))
                        throw Error('AUTHOR_DIALOG_NATIVE_RESULT_REQUIRED');
                    return value;
                }, onResult: job => { completed = job; },
            });
            signal?.throwIfAborted();
            if (!native || !completed?.generation || typeof completed.resultHash !== 'string')
                throw Error('AUTHOR_DIALOG_COMPLETED_TASK_MISSING');
            const result = readCompletedAuthorDialog(session, prompt.binding, { taskId: completed.id,
                generation: completed.generation, resultSha256: completed.resultHash });
            if (!result)
                throw Error('AUTHOR_DIALOG_COMPLETED_TASK_MISSING');
            return result;
        }
        finally {
            if (authorDialogOwners.get(id) === owner)
                authorDialogOwners.delete(id);
        }
    }
    function readAuthorDialogOperation(session, binding, operationId) {
        if (disposed || ctx.sessions.get(session.id) !== session || binding.namespace.sessionId !== session.id)
            return undefined;
        const source = { authorDialog: { binding, operationId } }, requestKey = { operationId }, id = taskHash({ sessionId: session.id, kind: 'author-dialog', source, input: requestKey }), job = T.branch.get('tavern_job__' + id);
        if (!job)
            return undefined;
        const prompt = job.input?.authorDialog, result = job.status === 'completed' ? readCompletedAuthorDialog(session, binding, {
            taskId: id, generation: job.generation, resultSha256: String(job.resultHash)
        }) : undefined;
        return { taskId: id, status: job.status, prompt, ...result ? { result } : {}, error: job.error };
    }
    function completedRubyResult(job) {
        const completion = job?.rubyTaskCompletion;
        if (!job || job.kind !== 'ruby-analysis' || job.status !== 'completed'
            || typeof job.result !== 'string' || !completion
            || completion.generation !== job.generation || completion.taskId !== job.id
            || completion.childSessionId !== job.childSessionId || completion.resultSha256 !== job.resultHash)
            return undefined;
        return { schemaVersion: 1, encoding: 'native-ruby-analysis-result-v1', authority: 'consumer-data-only',
            promptPlanSha256: completion.promptPlanSha256, text: job.result, completion };
    }
    function readCompletedRubyAnalysis(reference) {
        const result = completedRubyResult(T.branch.get('tavern_job__' + reference.taskId));
        if (!result || result.completion.generation !== reference.generation
            || result.completion.resultSha256 !== reference.resultSha256
            || recordSha256(result.completion.nativeCompletedWork) !== reference.completedWorkSha256)
            return undefined;
        return result;
    }
    /** Recover an accepted completion whose Ruby publication ACK was lost.
     * This only looks up the TaskHost's existing deterministic job identity; it
     * never schedules, retries or creates a generation. */
    function recoverCompletedRubyAnalysis(sessionId, sourceIdentitySha256, promptPlanSha256) {
        const source = { rubyAnalysis: { sourceIdentitySha256, promptPlanSha256 } }, id = taskHash({ sessionId, kind: 'ruby-analysis', source, input: { promptPlanSha256 } }), job = T.branch.get('tavern_job__' + id);
        if (job?.sessionId !== sessionId)
            return undefined;
        const result = completedRubyResult(job);
        return result?.promptPlanSha256 === promptPlanSha256 ? result : undefined;
    }
    function readCompletedAuthorDialog(session, binding, reference) {
        if (disposed || ctx.sessions.get(session.id) !== session || binding.namespace.sessionId !== session.id)
            return undefined;
        const job = T.branch.get('tavern_job__' + reference.taskId), completion = job?.authorDialogCompletion, source = job?.source?.authorDialog, frozenPrompt = job?.input?.authorDialog;
        if (job?.sessionId !== session.id || job.id !== reference.taskId || job.kind !== 'author-dialog'
            || job.status !== 'completed' || job.generation !== reference.generation || job.resultHash !== reference.resultSha256
            || !job.authorNativeResult || !completion || completion.schemaVersion !== 1
            || completion.encoding !== 'native-author-dialog-completion-v1' || completion.taskId !== job.id
            || completion.generation !== job.generation || completion.childSessionId !== job.childSessionId
            || completion.resultSha256 !== job.resultHash
            || !source || recordSha256(source.binding) !== recordSha256(binding)
            || !frozenPrompt || frozenPrompt.promptSha256 !== completion.promptPlanSha256)
            return undefined;
        const replay = job.authorNativeResult.message.source.kind === 'model'
            ? job.authorNativeResult.message.source.replayState : undefined;
        return { schemaVersion: 1, encoding: 'native-author-dialog-result-v1', authority: 'consumer-data-only',
            binding, root: frozenPrompt.root, operationId: source.operationId,
            promptSha256: frozenPrompt.promptSha256, task: reference,
            text: job.authorNativeResult.message.content.filter(block => block.type === 'text').map(block => block.text).join(''),
            message: job.authorNativeResult.message, finishReason: job.authorNativeResult.finishReason, native: job.authorNativeResult,
            ...replay?.details ? { details: replay.details } : {} };
    }
    function resolveCurrentCardImport(session, exec) {
        const actual = exec.agent;
        if (!actual?.session)
            return undefined;
        exec.signal?.throwIfAborted();
        const child = Number(actual.options?.subagentDepth) > 0 || actual.session.header?.origin === 'subagent';
        let reference;
        if (child) {
            const descriptor = eventsOf(actual.session).findLast(event => event.type === 'subagent/descriptor'
                && event.seq >= Number(actual.session.inheritedEventCount ?? 0)), match = /^Tavern:([a-f0-9]{64}):([a-f0-9-]{36})$/.exec(String(descriptor?.data?.label ?? ''));
            if (!match)
                return undefined;
            reference = { taskId: match[1], generation: match[2], childSessionId: actual.session.id };
        }
        else {
            const claim = currentTaskClaim?.(actual);
            if (!claim)
                return undefined;
            reference = claim;
        }
        const main = taskAgents.get(session.id);
        if (disposed || ctx.sessions.get(session.id) !== session || ctx.sessions.get(actual.session.id) !== actual.session
            || !main || !child && main !== actual)
            throw Error('CARD_IMPORT_TASK_SESSION_CHANGED');
        const registered = tavernTasks.resolveRegisteredCardImport(session, main, reference), source = registered.task.source, job = T.branch.get('tavern_cardjob__' + source.workflowId);
        if (!job || job.kind !== 'card-import')
            throw Error('CARD_IMPORT_WORKFLOW_OWNER_CHANGED');
        assertCardWorkflow(session, { workflowId: source.workflowId, workflowGeneration: source.generation,
            rawSha256: job.source.sha256 });
        const assertCurrent = () => {
            exec.signal?.throwIfAborted();
            if (disposed || ctx.sessions.get(session.id) !== session || ctx.sessions.get(actual.session.id) !== actual.session
                || taskAgents.get(session.id) !== main)
                throw Error('CARD_IMPORT_TASK_SESSION_CHANGED');
            registered.assertCurrent();
        };
        return { session, job, assertCurrent };
    }
    async function nativeTask({ session, agent, system, renderSystem, user, promptContext, format = 'json', kind, signal, timeoutMs, maxTokens, validate, source: providedSource, sourceSeqs, selection, generationKey, statusFixedHash, statusResultOnly, tools: allowedTools, taskStage, background = false, executionPolicy, onResult, onAdmission, validationFailurePolicy, fallbackToMain, retryCompaction, retryBackground, }) {
        if (!session)
            throw new Error('酒馆任务缺少所属会话');
        const independent = executionPolicy === 'independent';
        if (independent) {
            const workflow = providedSource?.workflowType === 'card' && providedSource.workflowId
                ? T.branch.get(`tavern_cardjob__${providedSource.workflowId}`) : undefined;
            if (!workflow || workflow.schemaVersion !== 3 || workflow.executionPolicy !== 'independent'
                || workflow.sessionId !== session.id || workflow.generation !== providedSource?.generation
                || !['card-export', 'card-convert'].includes(String(workflow.kind))
                || !['queued', 'running'].includes(String(workflow.status)) || kind !== 'card-export')
                throw Error('INDEPENDENT_CARD_WORKFLOW_REQUIRED');
            const owner = taskAgents.get(session.id) ?? (await ctx.sessionController.resolveAgent?.(session.id))?.agent;
            if (!owner || owner.session !== session || agent && agent !== owner)
                throw Error('INDEPENDENT_CARD_MAIN_OWNER_REQUIRED');
            agent = owner;
        }
        if (!agent && !taskAgents.has(session.id)) {
            const found = await ctx.sessionController.resolveAgent?.(session.id);
            if (found?.agent)
                agent = found.agent;
        }
        if (agent)
            taskAgents.set(session.id, agent);
        const main = agent ?? taskAgents.get(session.id);
        const assertIdleRecovery = () => {
            // Running Phase B owns its still-pending terminal. Only a new idle
            // recovery must respect the predecessor's durable refusal before writes.
            const code = main?.status === 'idle' ? inputTaskRecoveryBlockCode?.(session) : undefined;
            if (code)
                throw Error(code);
        };
        if (!independent)
            assertIdleRecovery();
        kind = kind ?? (system === STATUS_SYSTEM ? 'status' : system === DECISION_SYSTEM ? 'decision' : system === ORGANIZE_WORKER_SYSTEM ? 'novel-export' : 'memory');
        const compaction = kind === 'memory' && taskStage === 'compaction';
        // Nonces protect prompt boundaries, but are not a changing task input.
        const requestKey = { system, user: taskRequestUser(user), generationKey };
        // Only completed results may bring back their historical association.
        // request() still checks the current publication and source contracts.
        const fixedHash = kind === 'status' && !providedSource
            ? statusFixedHash ?? recordSha256(statusFixedContext(session)) : undefined;
        const recovered = fixedHash === undefined ? undefined : tavernTasks.recoverStatusSource(session, requestKey, fixedHash);
        // Stop may arrive between a successful tool call and the publication
        // step. Reuse only its completed input, never create another request.
        if (statusResultOnly && recovered === undefined)
            throw new StoppedStatusTask('已提交的状态与当前剧情不匹配，请手动刷新');
        const source = recovered ?? (() => {
            // Notes own completed history; a newer foreground MVU head cannot
            // revoke that history. Explicit status rebuilds own their generation.
            const historyNotes = kind === 'memory' && (taskStage === 'notes' || taskStage === 'background-notes');
            const preparation = independent || historyNotes ? undefined : T.branch.get(keyOf(session.id, 'task-preparation')), currency = independent || historyNotes || compaction || kind === 'status' && generationKey !== undefined || taskStage === 'native-card-conversion'
                ? undefined : inputCurrency?.(session);
            return { ...(providedSource ?? { events: taskEvents(session, background && historyNotes ? sourceSeqs : undefined),
                    ...(fixedHash === undefined ? {} : { fixedHash }),
                    ...(!background && !compaction && preparation?.sessionId === session.id && preparation.status === 'preparing'
                        ? { preparationId: preparation.id } : {}) }), ...(currency ? { inputPreparation: currency } : {}) };
        })();
        // Frozen compaction input survives a new hot preparation. Its later
        // checkpoint transaction, not a completed summary alone, closes recovery.
        const consumeResult = async (job) => {
            if (compaction) {
                const key = keyOf(session.id, 'task-memory-resume'), record = T.branch.get(key);
                if (record?.status === 'pending' && record.taskStage === 'compaction')
                    await T.branch.put(key, { ...record, source: { taskId: job.id }, updatedAt: Date.now() });
            }
            await onResult?.(job);
        };
        try {
            return await tavernTasks.request({
                session, agent: main, kind, source, input: { system, user, format, taskStage }, promptContext, requestKey, renderSystem,
                format, signal, timeoutMs, maxTokens, selection, background, executionPolicy, tools: allowedTools,
                onResult: consumeResult, onAdmission, validationFailurePolicy, fallbackToMain, retryCompaction, retryBackground,
                validate: validate ?? (value => {
                    if (format === 'text') {
                        if (typeof value !== 'string' || !value.trim())
                            throw new Error('任务文本为空');
                        return value;
                    }
                    if (!value || typeof value !== 'object' || Array.isArray(value))
                        throw new Error('任务需要 JSON 对象');
                    return value;
                }),
            });
        }
        catch (error) {
            if (independent || !isInlinePending(error))
                throw error;
            assertIdleRecovery();
            const taskId = error.jobId;
            if (kind === 'status' && typeof generationKey === 'string') {
                const job = getMaintenanceJob?.(session.id);
                if (job?.kind === 'status-rebuild' && job.state === 'running')
                    rebuilds.set(job, { taskId, generationKey });
            }
            if (kind === 'memory' && format === 'text')
                await T.branch.put(keyOf(session.id, 'task-memory-resume'), {
                    schemaVersion: 1, sessionId: session.id, status: 'pending', taskStage: taskStage ?? 'notes', source: { taskId }, updatedAt: Date.now(),
                });
            if (!disposed && !signal?.aborted && main?.status === 'idle' && typeof main.steer === 'function') {
                const timer = setTimeout(() => {
                    continuationTimers.delete(timer);
                    try {
                        const current = () => !disposed && !signal?.aborted && ctx.sessions.get(session.id) === session
                            && main.session === session && taskAgents.get(session.id) === main && main.status === 'idle';
                        // A timer can outlive Native idle and Session replacement. Keep
                        // old instances out of each reader and the final steer boundary.
                        if (!current() || !tavernTasks.pending(session).length)
                            return;
                        if (!current())
                            return;
                        const message = taskPhaseMessage('management', taskInstruction(session));
                        if (!current())
                            return;
                        // A stopped or unresolved predecessor can become known after this
                        // timer was queued. Preserve the pending job and end this wake.
                        if (inputTaskRecoveryBlockCode?.(session))
                            return;
                        main.steer(message);
                    }
                    catch (steeringError) {
                        reportSteeringError(steeringError);
                    }
                }, 0);
                continuationTimers.add(timer);
                timer.unref?.();
            }
            throw error;
        }
    }
    function reportSteeringError(error) {
        try {
            ctx.logger?.warn?.(`roleplay: task continuation steering failed: ${String(error)}`);
        }
        catch { /* Reporting failures must not escape a deferred continuation. */ }
    }
    async function deferJobWake(session, main, message, isCurrent) {
        try {
            // Native compares the proposed inbox again after asynchronous admission.
            // A second steer in that window would invalidate the first claim as well.
            do {
                await main.whenIdle();
                if (disposed || ctx.sessions.get(session.id) !== session || main.session !== session || taskAgents.get(session.id) !== main)
                    return;
            } while (main.status === 'running');
            if (isCurrent() && !inputTaskRecoveryBlockCode?.(session))
                main.steer(message);
        }
        catch (error) {
            reportSteeringError(error);
        }
    }
    const workflowNotes = new WeakMap();
    async function resumeMemoryWork(session, agent, signal, workflowTurn) {
        const key = keyOf(session.id, 'task-memory-resume'), record = T.branch.get(key);
        if (record?.sessionId !== session.id || record.status !== 'pending')
            return;
        if (workflowTurn !== undefined && record.taskStage !== 'notes')
            return;
        const engine = sessionCompaction(session, agent);
        if (typeof engine?.resumeTask !== 'function')
            return;
        const taskId = record.source?.taskId;
        // Only a new claim, task or committed notes checkpoint needs the
        // writer to resolve the source again. Never retain the story or Agent.
        if (workflowTurn !== undefined && taskId && T.memory) {
            const generation = taskObject(T.memory.get(keyOf(session.id, 'head'))?.directorNotes)?.generationId;
            const checked = workflowNotes.get(session);
            if (checked?.turn === workflowTurn && checked.taskId === taskId && checked.generation === generation)
                return;
            workflowNotes.set(session, { turn: workflowTurn, taskId, generation });
        }
        let committed = false;
        if (record.taskStage === 'compaction' && taskId) {
            const events = eventsOf(session);
            const summary = events.findLast(event => event.type === 'compaction/summary'
                && event.data?.taskReceipt?.schemaVersion === 1 && event.data.taskReceipt.taskId === taskId);
            committed = !!summary && events.some(event => event.type === 'compaction/end'
                && event.data?.compactionId === summary.data?.compactionId && !event.data?.error);
        }
        // Only the notes job that handed this work to the main loop can take
        // its result. A compaction receipt cannot complete a pending notes request.
        const maintenance = record.taskStage === 'notes' ? getMaintenanceJob(session.id) : undefined;
        const result = committed ? undefined : await engine.resumeTask(agent, signal, record.taskStage);
        // A manual save can cover this exact task while its management wake
        // waits in the Native inbox. Retire the work before acknowledging it.
        let retired;
        if (record.taskStage === 'notes' && taskId && taskObject(result)?.changed === false) {
            const job = tavernTasks.contextJob(session, taskId);
            if (job?.kind === 'memory' && job.input?.taskStage === 'notes' && job.execution === 'inline'
                && (job.status === 'queued' || job.status === 'running')) {
                await tavernTasks.cancel(session, taskId, 'superseded');
                retired = taskId;
            }
        }
        await T.branch.put(key, { ...T.branch.get(key), status: 'completed', completedAt: Date.now() });
        if (maintenance?.kind === 'notes' && maintenance.state === 'waiting-main') {
            maintenance.result = result;
            maintenance.state = 'completed';
            maintenance.error = null;
            maintenance.finishedAt = Date.now();
        }
        return retired;
    }
    async function resumeStatusMaintenance(session, agent, ended) {
        const job = getMaintenanceJob(session.id);
        if (job?.kind !== 'status-rebuild' || job.state !== 'waiting-main')
            return;
        let endedRebuild;
        if (ended) {
            const rebuild = rebuilds.get(job);
            if (!rebuild || disposed || ctx.sessions.get(session.id) !== session)
                return;
            const task = ended.find(t => t.id === rebuild.taskId);
            if (!task)
                return;
            const outcome = await tavernTasks.fail(session, task.id, '本次刷新未提交状态栏结果', task.generation);
            if (outcome.generation !== task.generation && outcome.status !== 'cancelled' && outcome.status !== 'stale')
                return;
            endedRebuild = { generationKey: rebuild.generationKey, submitted: outcome.status === 'completed' };
        }
        const event = eventsOf(session).findLast(e => e.seq === job.atSeq);
        const result = await runStatusObligation(session, event, 'maintenance-resume', { agent, endedRebuild });
        if (!endedRebuild && result?.state === 'waiting-main')
            throw Object.assign(new Error('状态生成等待主循环'), { code: 'TAVERN_INLINE_PENDING' });
        if (result?.state === 'completed' && result.publicationState === 'published') {
            job.state = 'completed';
            job.error = null;
        }
        else {
            job.state = 'failed';
            job.error = '状态结果尚未发布，可重试';
        }
        job.finishedAt = Date.now();
    }
    return { sameModelRoute, canonicalModelRoute, executedMainRoute, modelPolicy, taskStory, characterCluster, characterRoster,
        clusterLoreVisible, clusterPhase, clusterJob, tavernTasks, resolveCurrentCardImport, nativeTask, deferJobWake,
        prepareAuthorDialogRoute, requestAuthorDialog, readAuthorDialogOperation, readCompletedAuthorDialog,
        recordAuthorGenerationEffects: tavernTasks.recordAuthorGenerationEffects,
        requestRubyAnalysis, readCompletedRubyAnalysis, recoverCompletedRubyAnalysis,
        requestCharacterBackground, readCompletedCharacterBackground, resumeMemoryWork, resumeStatusMaintenance };
}
