// Generated from runtime/alpha3/src/core/roleplay-character-private.ts; edit the TypeScript source.
import { randomUUID } from 'node:crypto';
import { recordSha256 } from './roleplay-data.js';
import { createCharacterOffscreen, OFFSCREEN_PERSONA } from './character-cluster-offscreen.js';
import { createCharacterPrivateMemory, characterPrivatePrompt, CharacterPrivateConflict } from '../memory/character-private-memory.js';
const settled = (job) => job.status === 'failed' || job.status === 'interrupted' || job.status === 'completed';
const referenceOf = ({ result: _result, ...reference }) => reference;
const materialSourceKey = (value) => {
    const key = value?.sourceKey;
    return typeof key === 'string' ? key : undefined;
};
const scope = (branchId, characterId) => ({ branchId, characterId });
const identity = ({ branchId, characterId, revision, boundaryId, materialId }) => ({ branchId, characterId, revision, boundaryId, materialId });
const same = (a, b) => a.branchId === b.branchId && a.characterId === b.characterId
    && a.revision === b.revision && a.boundaryId === b.boundaryId && a.materialId === b.materialId;
const headKey = (branch) => `character_private_service__${branch}`;
const runKey = (id) => `character_private_perception__${recordSha256(id)}`;
const scopeKey = (branch, id) => recordSha256([branch, id]);
const offscreenKey = (task) => `character_private_offscreen__${recordSha256([task.member.taskId, task.member.generation])}`;
const errorText = (error) => error instanceof Error ? error.message : String(error);
const PERCEPTION_SYSTEM = `你是受信任的角色知情材料提取器。作者归属全文仅供你判断，不等于该角色本人知情。
一次为输入清单中的每个人返回 {characters:[{id,ready,persona?,personaSourceKeys?,presence?,records:[]}]}。
persona必须是可扮演的本人私有人格，排除本人不知道的秘密。没有可靠材料时ready=false，不能用作者全文兜底。
已可靠且没有变化的人物返回ready=true,records=[]，不重复旧知识。若未改变私有人格，省略persona。
每条records包括category(experience/hearsay/belief/emotion/relationship/goal/state)、text、certainty(confirmed/unconfirmed/intention)、sourceKeys，evidenceSeq可选。
保留误解、传闻、意向与未知；不把推演当世界事实。sourceKeys及personaSourceKeys只能引用该人物输入allowedSourceKeys。
personSourceKeys不是新的权限；更改persona时用personaSourceKeys明确引用已给来源。presence仅present/absent/unknown。
只返回JSON，不新增人物，不提出工具或模型请求。`;
/** Source owns material currency, TavernTasks owns Native execution, and the
 * memory owner alone publishes private records. Network work holds no Source lock. */
export function createRoleplayCharacterPrivate(deps) {
    const memory = createCharacterPrivateMemory(deps.memoryTable), loaded = new Set();
    const boundaries = new Map(), sourceVersions = new Map(), queues = new Map();
    const fresh = new Set(), generated = new Map(), controllers = new Map();
    const inputStates = new Map();
    let disposed = false;
    const enabled = (branch) => !disposed && deps.active(branch) && deps.settings(branch).enabled;
    const roster = (branch) => deps.characters(branch).filter(row => !row.player);
    const head = (branch) => deps.branchTable.get(headKey(branch)) ?? { schemaVersion: 1, pending: [] };
    const run = (id) => deps.branchTable.get(runKey(id));
    const material = (branch, id) => roster(branch).find(row => row.id === id);
    const locked = (branch, work) => deps.withSourceLock(branch, work);
    const states = (branch) => {
        let value = inputStates.get(branch);
        if (!value)
            inputStates.set(branch, value = new Map());
        return value;
    };
    function inputBarrier(branch, characterId) {
        return (head(branch).inputIntents ?? []).find(intent => (characterId === undefined || intent.members.some(member => member.id === characterId))
            && inputStates.get(branch)?.get(intent.inputId)?.kind !== 'pending');
    }
    const sourceVersion = (row) => `${row.identity}:${row.available}`;
    async function synchronize(branch) {
        for (const row of roster(branch)) {
            const key = scopeKey(branch, row.id), version = sourceVersion(row);
            if (sourceVersions.get(key) === version)
                continue;
            const boundaryId = row.identity;
            await memory.synchronize(scope(branch, row.id), { identity: boundaryId, materialId: row.materialId,
                playablePersona: '', sourceKeys: row.sourceKeys, ready: row.available });
            boundaries.set(key, boundaryId);
            sourceVersions.set(key, version);
        }
    }
    function memberCurrent(branch, member) {
        const row = material(branch, member.id);
        return !!row?.available && row.identity === member.identity && row.materialId === member.materialId
            && same(memory.view(scope(branch, member.id)), member.view);
    }
    // Earlier heads kept partial completions only in latest. Carry that anchor
    // forward on the next write, without replaying the branch's Run history.
    function perceptions(value) {
        const jobs = value.pending.map(id => run(id));
        const latest = value.latest ? run(value.latest) : undefined;
        if (latest?.status === 'completed' && !value.pending.includes(latest.id) && latest.members.some(member => member.status === 'stale'))
            jobs.push(latest);
        return { jobs, latest };
    }
    function retryMember(job, member, row) {
        if (member.status === 'published' || !row?.available || member.identity !== row.identity || member.materialId !== row.materialId)
            return;
        const target = scope(job.branchId, row.id);
        // A later body can already have supplied an absent initial persona.
        if (!job.canonical)
            return !row.requiresPublishedMaterial && !memory.view(target).ready ? member : undefined;
        const key = materialSourceKey(job.authorMaterial);
        if (row.requiresPublishedMaterial && !key)
            return;
        if (memory.acceptsSources(target, key ? [job.canonical.key, key] : [job.canonical.key]))
            return member;
    }
    function memberState(job, member, row, latest) {
        if (member.status === 'published')
            return;
        if (!settled(job))
            return 'pending';
        if (retryMember(job, member, row))
            return 'retry';
        if (job.id !== latest?.id || member.status !== 'stale')
            return;
        // Prior persona remains inspectable, but cannot stand in for a missing
        // dynamic author publication on this body. An obsolete source is retired.
        if (!memory.view(scope(job.branchId, row.id)).ready || row.requiresPublishedMaterial && member.identity === row.identity
            && !materialSourceKey(job.authorMaterial))
            return 'unavailable';
    }
    function pendingFor({ jobs, latest }, row, failuresOnly = false) {
        for (const job of jobs) {
            if (failuresOnly && !settled(job))
                continue;
            const member = job.members.find(item => item.id === row.id);
            if (member && memberState(job, member, row, latest))
                return { job, member };
        }
    }
    function panelQueue(branch) {
        const { jobs, latest } = perceptions(head(branch)), characters = roster(branch);
        const pending = new Map();
        let retry;
        if (jobs.length) {
            const rosterById = new Map(characters.map(row => [row.id, row]));
            const idle = !queues.has(branch) && !inputBarrier(branch);
            for (const job of jobs) {
                for (const member of job.members) {
                    const row = rosterById.get(member.id);
                    if (!row)
                        continue;
                    const state = memberState(job, member, row, latest);
                    if (!state)
                        continue;
                    if (!pending.has(row.id))
                        pending.set(row.id, job);
                    if (idle && (state === 'retry' || job.status === 'queued' && !job.task)) {
                        retry ??= { job, rows: [] };
                        if (retry.job === job)
                            retry.rows.push(row);
                    }
                }
            }
        }
        return { jobs, latest, characters, pending, retry };
    }
    function parseResult(value, job) {
        const parsed = typeof value === 'string' ? JSON.parse(value) : value;
        const rows = parsed?.characters, members = job.members.filter(member => member.status === 'pending');
        if (!Array.isArray(rows) || rows.length !== members.length)
            throw Error('角色感知结果缺少人物或包含未知人物');
        const ids = new Set();
        for (const row of rows) {
            if (!row || ids.has(row.id) || !members.some(member => member.id === row.id)
                || typeof row.ready !== 'boolean' || !Array.isArray(row.records))
                throw Error('角色感知人物结果无效');
            ids.add(row.id);
            if (row.persona !== undefined && (typeof row.persona !== 'string' || !row.persona.trim()
                || !Array.isArray(row.personaSourceKeys)))
                throw Error('角色私有人格缺少可靠来源');
            if (row.presence !== undefined && !['present', 'absent', 'unknown'].includes(row.presence))
                throw Error('人物在场状态无效');
            for (const record of row.records)
                if (!record || typeof record.text !== 'string' || !record.text.trim()
                    || !['experience', 'hearsay', 'belief', 'emotion', 'relationship', 'goal', 'state'].includes(record.category)
                    || !['confirmed', 'unconfirmed', 'intention'].includes(record.certainty) || !Array.isArray(record.sourceKeys)
                    || record.sourceKeys.some(key => typeof key !== 'string'))
                    throw Error('角色感知记录无效');
        }
        return structuredClone(rows);
    }
    async function saveRun(job) { await deps.branchTable.put(runKey(job.id), job); }
    async function restoreRun(job) {
        if (job.status === 'queued' && !job.task) {
            // Native dispatch waits for onPrepared to persist its real task ref.
            // A queued row without that ref has never spent its first request.
            fresh.add(job.id);
            return;
        }
        if (job.status !== 'queued' && job.status !== 'running')
            return;
        const completed = job.task && deps.readCompleted(job.branchId, job.task);
        if (completed) {
            job.task = referenceOf(completed);
            job.result = parseResult(completed.result, job);
            job.status = 'generated';
        }
        else {
            job.status = 'interrupted';
            job.reason = '进程中断；未自动再次请求模型';
        }
        await saveRun(job);
    }
    async function publishLocked(job) {
        await synchronize(job.branchId);
        const failures = [];
        for (const member of job.members) {
            if (member.status !== 'pending')
                continue;
            const output = job.result.find(row => row.id === member.id), row = material(job.branchId, member.id);
            const publication = `${job.task.taskId}:${job.task.generation}:${member.id}`;
            // One owner publication atomically includes the persona and records.
            // Its durable receipt survives a failed service progress ACK.
            if (memory.generatedReceipt(scope(job.branchId, member.id), publication)) {
                member.status = 'published';
                await saveRun(job);
                continue;
            }
            if (!enabled(job.branchId) || !row?.available || row.identity !== member.identity || row.materialId !== member.materialId
                || !memberCurrent(job.branchId, member)) {
                member.status = 'stale';
                member.reason = '人物资料、私有修订或来源已变化';
                await saveRun(job);
                continue;
            }
            if (member.sourceKeys) {
                const supplied = new Set([...member.sourceKeys, ...member.input?.sourceKeys ?? []]);
                if ([...(output.personaSourceKeys ?? []), ...output.records.flatMap(record => record.sourceKeys)]
                    .some(key => !supplied.has(key))) {
                    member.status = 'stale';
                    member.reason = '感知引用本次未提供的来源';
                    await saveRun(job);
                    continue;
                }
            }
            if (!output.ready) {
                member.status = 'stale';
                member.reason = '缺少可靠私有人格或知情材料';
                await saveRun(job);
                continue;
            }
            if (row.requiresPublishedMaterial && output.persona
                && !output.personaSourceKeys?.includes(materialSourceKey(job.authorMaterial) ?? '')) {
                member.status = 'stale';
                member.reason = '动态私有人格没有引用本轮实际发表材料';
                await saveRun(job);
                continue;
            }
            const currentPersona = memory.persona(scope(job.branchId, member.id));
            if (!currentPersona && !output.persona) {
                member.status = 'stale';
                member.reason = '首次感知没有提供可靠私有人格';
                await saveRun(job);
                continue;
            }
            const changedText = output.persona !== undefined && (output.persona !== currentPersona?.text || !currentPersona);
            const changedPresence = currentPersona && output.presence !== undefined && output.presence !== currentPersona.presence;
            const persona = changedText || changedPresence
                ? { id: `${publication}:persona`,
                    materialId: row.materialId, text: changedText ? output.persona : currentPersona.text,
                    sourceKeys: changedText ? output.personaSourceKeys : currentPersona.sourceKeys,
                    publicationId: `${publication}:persona`, presence: output.presence ?? currentPersona?.presence ?? 'unknown' }
                : undefined;
            const records = output.records.map((record, index) => ({ ...record, schemaVersion: 1,
                id: `${publication}:${index}`, kind: 'perceived', materialId: row.materialId, consumedRevision: member.view.revision,
                evidenceSeq: job.canonical && record.sourceKeys.includes(job.canonical.key) ? job.canonical.seq : undefined,
                triggerInputId: job.inputId, taskId: job.task.taskId, generation: job.task.generation,
                publicationId: `${publication}:${index}`, publicationBranchId: job.branchId }));
            if (!member.input) {
                member.status = 'stale';
                member.reason = '已生成结果缺少原消费依赖，保留结果供检查';
                await saveRun(job);
                continue;
            }
            try {
                await memory.publishGenerated(scope(job.branchId, member.id), member.view, { id: publication, input: member.input, ...persona ? { persona } : {}, records });
            }
            catch (error) {
                if (error instanceof CharacterPrivateConflict) {
                    member.status = 'stale';
                    member.reason = error.message;
                    await saveRun(job);
                }
                else
                    failures.push(error);
                continue;
            }
            member.status = 'published';
            await saveRun(job);
        }
        if (failures.length)
            throw new AggregateError(failures, '部分角色记忆发布失败，已生成结果保留供恢复');
        await saveRun({ ...job, status: 'completed' });
        generated.delete(job.id);
    }
    async function load(branch) {
        await synchronize(branch);
        if (loaded.has(branch))
            return;
        for (const id of head(branch).pending) {
            const stored = run(id);
            if (!stored)
                throw Error('角色感知待处理记录缺失');
            if (!settled(stored))
                await restoreRun(structuredClone(stored));
        }
        loaded.add(branch);
    }
    async function route(branch) {
        const selected = deps.settings(branch).defaultRoute;
        if (selected && !('main' in selected))
            return { ...selected };
        return { ...await deps.mainRoute(branch), ...(selected?.reasoningEffort ? { reasoningEffort: selected.reasoningEffort } : {}) };
    }
    async function execute(job) {
        if (job.status === 'queued') {
            if (!fresh.delete(job.id)) {
                job.status = 'interrupted';
                job.reason = '准备记录未获确认；未自动再次请求模型';
                await locked(job.branchId, () => saveRun(job));
                return;
            }
            const controller = new AbortController();
            controllers.set(job.branchId, controller);
            const current = () => enabled(job.branchId) && job.members.some(member => member.status === 'pending' && memberCurrent(job.branchId, member));
            try {
                const input = await locked(job.branchId, async () => {
                    await synchronize(job.branchId);
                    for (const member of job.members) {
                        const row = material(job.branchId, member.id);
                        if (!row?.available || row.identity !== member.identity || row.materialId !== member.materialId) {
                            member.status = 'stale';
                            member.reason = '原输入人物来源已变化，感知不可用';
                        }
                        else
                            member.view = identity(memory.view(scope(job.branchId, member.id)));
                    }
                    if (!job.members.some(member => member.status === 'pending')) {
                        job.status = 'completed';
                        await saveRun(job);
                        return undefined;
                    }
                    if (!current())
                        throw Error('角色感知来源已失效');
                    const input = { canonical: job.canonical, authorMaterial: job.authorMaterial,
                        characters: job.members.filter(member => member.status === 'pending').map(member => {
                            const row = material(job.branchId, member.id), view = memory.view(scope(job.branchId, member.id));
                            const privateView = view.ready ? characterPrivatePrompt(view) : null;
                            member.input = memory.captureInput(scope(job.branchId, member.id), privateView?.memories.map(record => record.id) ?? [], { sourceKeys: [...job.canonical ? [job.canonical.key] : [],
                                    ...materialSourceKey(job.authorMaterial) ? [materialSourceKey(job.authorMaterial)] : []],
                                ...(job.canonical ? { originCut: job.canonical.seq + 1 } : {}), consumePersona: privateView !== null });
                            return { id: row.id, name: row.name, authorText: row.authorText,
                                allowedSourceKeys: [...new Set([...member.sourceKeys ?? row.sourceKeys, ...member.input.sourceKeys])], privateView };
                        }) };
                    job.status = 'running';
                    await saveRun(job);
                    return input;
                });
                if (!input)
                    return;
                const result = await deps.request({ branchId: job.branchId, kind: 'character-perception', sourceKey: job.id,
                    input, system: PERCEPTION_SYSTEM, user: JSON.stringify(input), route: await route(job.branchId), signal: controller.signal, current,
                    onPrepared: reference => locked(job.branchId, async () => { job.task = reference; await saveRun(job); }) });
                job.task = referenceOf(result);
                job.result = parseResult(result.result, job);
                job.status = 'generated';
                generated.set(job.id, job);
                await locked(job.branchId, () => saveRun(job));
            }
            catch (error) {
                if (job.status !== 'generated') {
                    job.status = 'failed';
                    job.reason = errorText(error);
                    await locked(job.branchId, () => saveRun(job));
                }
                throw error;
            }
            finally {
                if (controllers.get(job.branchId) === controller)
                    controllers.delete(job.branchId);
            }
        }
        if (job.status === 'generated')
            await locked(job.branchId, () => publishLocked(job));
    }
    async function retireLocked(branch) {
        const value = head(branch);
        let rows;
        const pending = value.pending.filter(id => {
            const job = run(id);
            return !settled(job) || job.members.some(member => {
                if (member.status === 'published')
                    return false;
                rows ??= new Map(roster(branch).map(row => [row.id, row]));
                return !!retryMember(job, member, rows.get(member.id));
            });
        });
        if (pending.length !== value.pending.length)
            await deps.branchTable.put(headKey(branch), { ...value, pending });
    }
    function kick(branch, onlyId) {
        const previous = queues.get(branch) ?? Promise.resolve();
        const next = previous.catch(() => { }).then(async () => {
            if (disposed || !enabled(branch))
                return;
            const ids = await locked(branch, async () => { await load(branch); return [...head(branch).pending]; });
            if (inputBarrier(branch))
                return;
            try {
                for (const id of ids) {
                    if (onlyId && id !== onlyId)
                        continue;
                    const stored = run(id);
                    if (!stored || settled(stored))
                        continue;
                    await execute(generated.get(id) ?? structuredClone(stored));
                }
            }
            finally {
                // A later failed request must not retain previously completed work.
                if (ids.length)
                    await locked(branch, () => retireLocked(branch));
                await offscreen.flush(branch);
            }
        });
        queues.set(branch, next);
        void next.finally(() => { if (queues.get(branch) === next)
            queues.delete(branch); }).catch(() => { });
        return next;
    }
    async function registerLocked({ branch, id, inputId, canonical, authorMaterial, retry, intent, ordinal }) {
        if (!intent && !enabled(branch))
            return;
        const prior = run(id), value = head(branch);
        const consumed = intent ? { inputIntents: value.inputIntents.filter(item => item.inputId !== intent.inputId) } : {};
        // A repeated observer notification cannot revive a settled Run after
        // its obligation has been handed to a retry or its source was retired.
        // A Run born completed without a task may still need its first Head ACK.
        const bornCompleted = intent && prior?.status === 'completed' && !prior.task;
        if (prior && settled(prior) && !bornCompleted) {
            if (intent) {
                await deps.branchTable.put(headKey(branch), { ...value, ...consumed });
                states(branch).delete(intent.inputId);
            }
            return;
        }
        let job = prior && structuredClone(prior);
        if (!job) {
            const publishedMaterial = materialSourceKey(authorMaterial);
            const candidates = intent?.members ?? (retry?.rows ?? roster(branch).filter(row => row.available
                && (!row.requiresPublishedMaterial || !!canonical && !!publishedMaterial)))
                .map(row => ({ id: row.id, identity: row.identity, materialId: row.materialId,
                sourceKeys: [...row.authorSourceKeys ?? row.sourceKeys], view: identity(memory.view(scope(branch, row.id))) }));
            const members = candidates.map(captured => {
                const row = material(branch, captured.id), sameSource = row?.available && row.identity === captured.identity
                    && row.materialId === captured.materialId;
                const missingMaterial = row?.requiresPublishedMaterial && (!canonical || !publishedMaterial), valid = sameSource && !missingMaterial;
                return { ...captured, sourceKeys: [...captured.sourceKeys],
                    view: valid ? identity(memory.view(scope(branch, captured.id))) : captured.view,
                    status: valid ? 'pending' : 'stale', ...valid ? {} : { reason: missingMaterial
                            ? '动态人物尚无本轮实际发表材料' : '原输入人物来源已变化，感知不可用' } };
            });
            const acceptedOrdinal = intent?.ordinal ?? ordinal;
            job = { schemaVersion: 1, id, branchId: branch, inputId, members,
                ...(acceptedOrdinal === undefined ? {} : { ordinal: acceptedOrdinal }),
                status: members.some(member => member.status === 'pending') ? 'queued' : 'completed',
                ...(canonical ? { canonical: structuredClone(canonical) } : {}), ...(authorMaterial === undefined ? {} : { authorMaterial: structuredClone(authorMaterial) }) };
            if (!members.length && !intent)
                return;
            const additional = [...canonical ? [canonical.key] : [], ...materialSourceKey(authorMaterial) ? [materialSourceKey(authorMaterial)] : []];
            if (additional.length)
                for (const member of members)
                    if (member.status === 'pending')
                        await memory.extendSources(scope(branch, member.id), additional);
            await saveRun(job);
        }
        else if (!value.pending.includes(id))
            await restoreRun(job);
        if (!prior || intent || job.status !== 'completed' && !value.pending.includes(id)) {
            const jobs = perceptions(value).jobs.filter(item => item.id !== retry?.job.id && item.id !== id);
            if (job.status !== 'completed')
                jobs.push(job);
            const pending = jobs.sort((left, right) => (left.ordinal ?? -1) - (right.ordinal ?? -1)).map(item => item.id);
            // Transfer the intent or failed Run in one Head write. Until it lands
            // the old anchor is authoritative and the new Run cannot dispatch.
            await deps.branchTable.put(headKey(branch), { ...value, schemaVersion: 1, pending, latest: id, ...consumed });
        }
        if (job.status === 'queued' && !job.task)
            fresh.add(id);
        if (intent)
            states(branch).delete(intent.inputId);
    }
    async function register(branch, id, inputId, canonical, authorMaterial, ordinal) {
        await locked(branch, async () => {
            await load(branch);
            const intent = (head(branch).inputIntents ?? []).find(item => item.inputId === inputId);
            await registerLocked({ branch, id, inputId, canonical, authorMaterial, intent, ordinal });
        });
    }
    async function recoverInputs(branch) {
        const intents = await locked(branch, async () => [...head(branch).inputIntents ?? []]
            .sort((left, right) => left.ordinal - right.ordinal));
        for (const intent of intents) {
            const observed = states(branch);
            if (!observed.has(intent.inputId))
                observed.set(intent.inputId, { kind: 'unavailable', reason: '等待原输入的持久完成事实' });
            let completed = observed.get(intent.inputId);
            if (completed.kind !== 'completed') {
                try {
                    completed = await deps.readCompletedInput?.(branch, intent)
                        ?? { kind: 'unavailable', reason: '原输入持久完成读取服务不可用' };
                }
                catch (error) {
                    observed.set(intent.inputId, { kind: 'unavailable', reason: errorText(error) });
                    throw error;
                }
            }
            await locked(branch, async () => {
                const value = head(branch), currentIntent = value.inputIntents?.find(item => item.inputId === intent.inputId);
                if (!currentIntent) {
                    observed.delete(intent.inputId);
                    return;
                }
                const notified = observed.get(intent.inputId);
                if (completed.kind === 'pending' && notified?.kind === 'completed')
                    completed = notified;
                observed.set(intent.inputId, completed);
                if (completed.kind === 'pending' || completed.kind === 'unavailable')
                    return;
                if (completed.kind === 'interrupted') {
                    await deps.branchTable.put(headKey(branch), { ...value,
                        inputIntents: value.inputIntents.filter(item => item.inputId !== intent.inputId) });
                    observed.delete(intent.inputId);
                    return;
                }
                const id = `body:${recordSha256({ branch, key: completed.canonical.key })}`;
                await registerLocked({ branch, id, inputId: intent.inputId, canonical: completed.canonical,
                    authorMaterial: completed.authorMaterial, intent: currentIntent, ordinal: intent.ordinal });
            });
        }
    }
    async function initialize(branch) {
        const needed = await locked(branch, async () => {
            await load(branch);
            return roster(branch).some(row => row.available && !row.requiresPublishedMaterial && !memory.view(scope(branch, row.id)).ready);
        });
        if (!needed)
            return;
        const id = `init:${recordSha256({ branch, materials: roster(branch).map(row => [row.id, row.identity, row.materialId]) })}`;
        await register(branch, id, 'initialization');
        await kick(branch);
    }
    async function ready(branch) {
        await locked(branch, () => load(branch));
        await recoverInputs(branch);
        await kick(branch);
    }
    // A panel read can finish a durable transfer or publish an existing result.
    // It must never join the model queue or dispatch the unstarted Run.
    async function readPanel(branch) {
        await locked(branch, () => load(branch));
        if (!enabled(branch) || queues.has(branch))
            return;
        if (head(branch).inputIntents?.length)
            await recoverInputs(branch);
        if (inputBarrier(branch))
            return;
        if (head(branch).pending.length)
            await locked(branch, async () => {
                if (queues.has(branch) || !enabled(branch))
                    return;
                let published = false;
                for (const id of head(branch).pending) {
                    const job = generated.get(id) ?? run(id);
                    if (job?.status !== 'generated')
                        continue;
                    await publishLocked(generated.get(id) ?? structuredClone(job));
                    published = true;
                }
                if (published)
                    await retireLocked(branch);
            });
        await offscreen.recover(branch);
    }
    function current(view) {
        const row = material(view.branchId, view.characterId);
        return enabled(view.branchId) && !!row?.available && boundaries.get(scopeKey(view.branchId, view.characterId)) === view.boundaryId
            && sourceVersions.get(scopeKey(view.branchId, view.characterId)) === sourceVersion(row)
            && !inputBarrier(view.branchId, view.characterId) && !pendingFor(perceptions(head(view.branchId)), row, true)
            && memory.current(view);
    }
    async function prepare(branch, id, signal) {
        signal?.throwIfAborted();
        if (!enabled(branch))
            throw Error('角色集群未启用');
        await ready(branch);
        const unresolved = inputBarrier(branch, id);
        if (unresolved)
            throw Error(inputStates.get(branch)?.get(unresolved.inputId)?.kind === 'unavailable'
                ? inputStates.get(branch).get(unresolved.inputId).reason : '原输入正文感知登记尚未完成');
        const row = material(branch, id), pending = row && pendingFor(perceptions(head(branch)), row);
        if (pending)
            throw Error(`${pending.job.reason ?? pending.member.reason ?? '角色材料尚未准备'}，建议暂不可用`);
        if (row?.requiresPublishedMaterial && !memory.view(scope(branch, id)).ready)
            throw Error('动态人物尚未取得实际发表材料，建议暂不可用');
        if (!memory.view(scope(branch, id)).ready)
            await initialize(branch);
        signal?.throwIfAborted();
        const view = memory.view(scope(branch, id));
        if (!current(view))
            throw Error('角色感知尚未完成，建议暂不可用');
        return view;
    }
    const offscreen = createCharacterOffscreen({ table: deps.branchTable, settings: deps.settings, main: deps.mainRoute,
        budget: (branch, selected) => deps.budget?.(branch, selected) ?? deps.settings(branch).offscreen?.maxCharacters ?? 2,
        candidates: branch => roster(branch).map(row => {
            const view = memory.view(scope(branch, row.id));
            return { characterId: row.id, player: false, presence: view.presence ?? row.presence ?? 'unknown',
                ready: current(view), priority: 0, relevance: 0, activeGoals: view.entries.filter(entry => entry.category === 'goal').length,
                lastAdvancedOrdinal: 0, view };
        }),
        execute: async (task, signal) => {
            const view = task.member.view, key = offscreenKey(task);
            const { input, consumed } = await locked(task.branchId, async () => {
                const input = characterPrivatePrompt(view);
                const consumed = memory.captureInput(scope(task.branchId, task.member.characterId), input.memories.map(record => record.id), { sourceKeys: [], originCut: task.ordinal + 1 });
                return { input, consumed };
            });
            const result = await deps.request({ branchId: task.branchId, kind: 'character-offscreen', sourceKey: key, input,
                system: OFFSCREEN_PERSONA, user: JSON.stringify(input), route: task.route, signal, current: () => current(view),
                onPrepared: reference => locked(task.branchId, async () => {
                    await deps.branchTable.put(key, { schemaVersion: 1, task: reference, text: '', input: consumed });
                }) });
            if (typeof result.result !== 'string' || !result.result.trim())
                throw Error('场外角色返回空结果');
            const text = result.result;
            await locked(task.branchId, async () => {
                await deps.branchTable.put(key, { schemaVersion: 1, task: referenceOf(result), text, input: consumed });
            });
            return text;
        },
        recoverResult: async (batch, member) => {
            const key = offscreenKey({ ...batch, member }), stored = deps.branchTable.get(key);
            if (!stored)
                return undefined;
            if (stored.text)
                return stored.text;
            const completed = deps.readCompleted(batch.branchId, stored.task);
            if (typeof completed?.result !== 'string' || !completed.result.trim())
                return undefined;
            await locked(batch.branchId, async () => {
                await deps.branchTable.put(key, { ...stored, schemaVersion: 1, task: referenceOf(completed), text: completed.result });
            });
            return completed.result;
        },
        publish: async (batch, member) => locked(batch.branchId, async () => {
            await synchronize(batch.branchId);
            const view = member.view;
            const task = { ...batch, member }, stored = deps.branchTable.get(offscreenKey(task));
            if (!stored?.task)
                throw Error('场外 Native 任务身份缺失');
            const publicationId = `${stored.task.taskId}:${stored.task.generation}:${member.characterId}`;
            if (memory.generatedReceipt(scope(batch.branchId, member.characterId), publicationId))
                return { status: 'published', publicationId };
            const row = material(batch.branchId, member.characterId);
            if (inputBarrier(batch.branchId, member.characterId) || row && pendingFor(perceptions(head(batch.branchId)), row))
                return { status: 'pending', reason: '等待本人感知完成' };
            if (!current(view))
                return { status: 'stale', reason: '本人人格、记忆或来源已变化' };
            if (!stored.input)
                return { status: 'stale', reason: '已生成结果缺少原消费依赖，保留结果供检查' };
            await memory.publishGenerated(scope(batch.branchId, member.characterId), view, { id: publicationId, input: stored.input, records: [{
                        schemaVersion: 1, id: publicationId,
                        kind: 'offscreen-generated', category: 'state', certainty: 'unconfirmed', text: stored.text, sourceKeys: [],
                        materialId: view.materialId, consumedRevision: view.revision, triggerInputId: batch.inputId,
                        taskId: stored.task.taskId, generation: stored.task.generation, publicationId, publicationBranchId: batch.branchId
                    }] });
            return { status: 'published', publicationId };
        }) });
    return {
        enabled, prepare, current, initialize, ready,
        async acceptCanonical(input) {
            if (input.kind === 'management')
                return;
            const intent = head(input.branchId).inputIntents?.find(item => item.inputId === input.inputId);
            if (!enabled(input.branchId) && !intent)
                return;
            if (intent)
                states(input.branchId).set(input.inputId, { kind: 'completed', canonical: input.canonical,
                    ...(input.authorMaterial === undefined ? {} : { authorMaterial: input.authorMaterial }) });
            await locked(input.branchId, () => load(input.branchId));
            await recoverInputs(input.branchId);
            const id = `body:${recordSha256({ branch: input.branchId, key: input.canonical.key })}`;
            await register(input.branchId, id, input.inputId, input.canonical, input.authorMaterial, input.ordinal);
            void kick(input.branchId).catch(() => { });
        },
        async acceptedInput(input) {
            await locked(input.branchId, async () => {
                await load(input.branchId);
                if (!input.checkpoint || input.kind === 'management' || !enabled(input.branchId))
                    return;
                const value = head(input.branchId);
                if (value.inputIntents?.some(intent => intent.inputId === input.inputId))
                    return;
                const intent = { branchId: input.branchId, inputId: input.inputId, ordinal: input.ordinal,
                    checkpoint: structuredClone(input.checkpoint), ...(input.completedWorkRequired ? { completedWorkRequired: true } : {}),
                    members: roster(input.branchId).filter(row => row.available).map(row => ({ id: row.id, identity: row.identity,
                        materialId: row.materialId, sourceKeys: [...row.authorSourceKeys ?? row.sourceKeys],
                        view: identity(memory.view(scope(input.branchId, row.id))) })) };
                // Native awaits this write before its first provider request. An open
                // input is not an accepted-body barrier for this turn's foreground cast.
                await deps.branchTable.put(headKey(input.branchId), { ...value, inputIntents: [...value.inputIntents ?? [], intent] });
                states(input.branchId).set(input.inputId, { kind: 'pending', reason: '原生输入仍在进行中' });
            });
            if (input.checkpoint)
                await recoverInputs(input.branchId);
            return offscreen.accepted(input);
        },
        async retryPerception(branch) {
            await readPanel(branch);
            const selected = await locked(branch, async () => {
                if (!enabled(branch))
                    throw Error('角色集群未启用');
                const { latest, jobs, retry } = panelQueue(branch);
                if (!retry) {
                    if (!latest)
                        throw Error('没有可重试的感知任务');
                    // Cleanup retires invalidated failures from pending. An already
                    // open panel can still be asking to retry that last failure.
                    if (jobs.some(settled) || latest.status === 'failed' || latest.status === 'interrupted')
                        throw Error('原感知来源已失效，请使用当前正文的感知任务');
                    throw Error('当前感知任务不需要重新请求');
                }
                const { id, inputId, canonical, authorMaterial, ordinal } = retry.job;
                if (retry.job.status === 'queued')
                    return id;
                const nextId = `${id}:retry:${randomUUID()}`;
                await registerLocked({ branch, id: nextId, inputId, canonical, authorMaterial, ordinal, retry });
                return nextId;
            });
            await kick(branch, selected);
        },
        beforeCast: (branch, ids) => offscreen.cancel(branch, '前台选角抢占', ids),
        async cancel(branch) { controllers.get(branch)?.abort(Error('角色功能关闭或世界线离开')); await offscreen.cancel(branch, '角色功能关闭或世界线离开'); },
        async list(branch) {
            await readPanel(branch);
            const { characters, pending, retry, latest } = panelQueue(branch), perception = retry?.job ?? latest;
            return { enabled: enabled(branch), ...perception ? { perception: { status: perception.status,
                        reason: retry?.job.status === 'queued' ? '已有正文等待感知，尚未发送模型请求。'
                            : perception.reason ?? perception.members.find(member => member.status === 'stale')?.reason,
                        retryable: !!retry } } : {}, characters: characters.map(row => {
                    const view = memory.view(scope(branch, row.id));
                    const job = pending.get(row.id);
                    const unresolved = inputBarrier(branch, row.id), unavailable = unresolved
                        && inputStates.get(branch)?.get(unresolved.inputId)?.kind === 'unavailable';
                    return { id: row.id, name: row.name, state: unresolved ? unavailable ? 'error' : 'pending'
                            : job ? settled(job) ? 'error' : 'pending' : view.ready ? 'ready' : 'unavailable' };
                }) };
        },
        async detail(branch, id, offset = 0) {
            await readPanel(branch);
            const view = memory.view(scope(branch, id)), history = memory.history(scope(branch, id), offset, 20);
            return { view: { ...identity(view), persona: view.persona, ready: view.ready }, history: history.entries, nextOffset: history.nextOffset };
        },
        async correct(input) {
            return locked(input.target.branchId, async () => {
                await load(input.target.branchId);
                const currentView = memory.view(input.target);
                const id = `correction:${randomUUID()}`;
                await memory.publish(input.target, input.target, { schemaVersion: 1, id, kind: 'user-correction',
                    category: input.category, text: input.text, certainty: input.certainty, sourceKeys: [],
                    materialId: currentView.materialId, consumedRevision: input.target.revision, triggerInputId: id,
                    taskId: id, generation: id, publicationId: id, publicationBranchId: input.target.branchId, ...input.recordId ? { replaces: input.recordId } : {} });
                const receipt = memory.publicationReceipt(input.target, id);
                return { view: identity(receipt.view), recordId: id, historyOffset: Math.floor(receipt.historyIndex / 20) * 20 };
            });
        },
        async setActive(target, recordId, active) {
            return locked(target.branchId, async () => { await load(target.branchId); await memory.setActive(target, target, recordId, active, randomUUID()); });
        },
        /** Caller holds the parent's existing Source FIFO through prepared capture. */
        async freezeFork(branch, seedSourceKeys, seedLength) {
            await load(branch);
            return { schemaVersion: 1, parentBranchId: branch, characters: roster(branch).map(row => ({ id: row.id,
                    snapshot: memory.freezeFork(scope(branch, row.id), seedSourceKeys, seedLength) })) };
        },
        /** Source holds the child transaction before commit/ready. Install frozen
         * DATA only; the first later load binds it to the actual committed Source. */
        async installFork(branch, forkId, frozen) {
            for (const row of frozen.characters) {
                await memory.installFork(scope(branch, row.id), forkId, row.snapshot);
                boundaries.delete(scopeKey(branch, row.id));
                sourceVersions.delete(scopeKey(branch, row.id));
            }
            loaded.delete(branch);
        },
        offscreenStatus: offscreen.status, offscreenHistory: offscreen.history,
        async recover(branch) { await ready(branch); await offscreen.recover(branch); },
        async dispose() {
            disposed = true;
            for (const controller of controllers.values())
                controller.abort(Error('角色服务已释放'));
            await offscreen.dispose();
            await Promise.allSettled([...queues.values()]);
            await memory.dispose();
            loaded.clear();
            boundaries.clear();
            sourceVersions.clear();
            generated.clear();
            inputStates.clear();
        },
    };
}
