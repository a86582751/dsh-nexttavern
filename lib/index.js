// Generated from runtime/alpha3/src/core/host-index.ts; edit the TypeScript source.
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
var __rewriteRelativeImportExtension = (this && this.__rewriteRelativeImportExtension) || function (path, preserveJsx) {
    if (typeof path === "string" && /^\.\.?\//.test(path)) {
        return path.replace(/\.(tsx)$|((?:\.d)?)((?:\.[^./]+?)?)\.([cm]?)ts$/i, function (m, tsx, d, ext, cm) {
            return tsx ? preserveJsx ? ".jsx" : ".js" : d && (!ext || !cm) ? m : (d + ext + "." + cm.toLowerCase() + "js");
        });
    }
    return path;
};
import { Context } from '@deepseek-ai/cordis';
// Host-wide routes exist before any roleplay Agent has been mounted.
// Userinfo shares the preset's roleplay-userinfo.json storage.
import { join } from 'node:path';
import { pendingRoleplayOwnedWork, stopRoleplayOwnedWork } from './roleplay-owned-work.js';
import { homedir } from 'node:os';
import { readFileSync, writeFileSync, mkdirSync, readdirSync, renameSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { createArchivedConversationPurge, createConversationCatalog } from './tavern-conversations.js';
import { assertRoleplayConversationPurgeNamespaces, deleteRoleplayConversationRecords, onRoleplayArchiveOwnerReady, readRoleplayArchiveOwner, retainRoleplayArchiveSourceRecords, roleplayConversationSourceReferences, roleplayRecordTables, tavernSourcePreparedKeyV1 } from './roleplay-storage.js';
import { keyOf, passthroughSchema, recordSha256 } from './roleplay-data.js';
import { readEffectiveUserInfo, readNativePersonas, mutateNativePersona, retryNativePersona, readNativePersonaAvatar, writeUserInfo } from './roleplay-userinfo.js';
import { receiveSideChatBridge, readSideChatBinding, sideChatBindingKey, SIDE_CHAT_BINDING_PREFIX } from './roleplay-side-chat-bridge.js';
const archivedRecordUpdater = (table) => async (key, change) => {
    if (table.get(key) === undefined)
        await table.put(key, change(undefined));
    else
        await table.update(key, change);
};
// The public host entry is projected to lib/index.js; its cold readers live
// with the same canonical Core modules used by the mounted Roleplay service.
const archiveCoreUrl = new URL(import.meta.url.endsWith('/lib/index.js') ? './core/' : './', import.meta.url);
function registerArchivedConversationPurge(ctx, catalog, ready, sideChatSessionIds) {
    ctx.inject?.(['workspaceRegistry', 'sessionPersistence', 'storage', 'storageDomain'], scope => {
        const registry = scope.get?.('workspaceRegistry'), persistence = scope.get?.('sessionPersistence'), storage = scope.get?.('storage'), storageDomain = scope.get?.('storageDomain');
        async function readRoleplay(work) {
            const backend = storage.backend.get('json');
            const scoped = await backend?.getScopedDomain?.('roleplay');
            const active = storageDomain.get('roleplay') ?? (scoped?.readUnleased ? scoped : undefined);
            if (active) {
                const table = active.table('branch');
                const owner = readRoleplayArchiveOwner(active);
                return work(active, async (key) => table.get(key), owner?.updateArchivedRecord ?? archivedRecordUpdater(table), owner ?? {});
            }
            if (!backend?.openScopedDomain)
                throw Error('当前宿主无法安全打开酒馆记录');
            const domain = await backend.openScopedDomain({ name: 'roleplay', version: 1, readUnleased: true,
                tables: Object.fromEntries(roleplayRecordTables.map(name => [name, { valueSchema: passthroughSchema() }])) }, () => { });
            try {
                const table = domain.table('branch');
                const retireArchivedWorldbooks = async (archived) => {
                    const { readAuthorProfileIdentityV1 } = await import(__rewriteRelativeImportExtension(new URL('roleplay-author-profile.js', archiveCoreUrl).href));
                    const profile = readAuthorProfileIdentityV1(table);
                    if (!profile)
                        return { bookIds: [], keys: [] };
                    const { createRoleplayAuthorWorldbookCatalogV1, retireRoleplayArchiveWorldbooks } = await import(__rewriteRelativeImportExtension(new URL('roleplay-author-worldbook-catalog.js', archiveCoreUrl).href));
                    const coldCatalog = createRoleplayAuthorWorldbookCatalogV1({ table, profile, completionWriter: {
                            owns: owner => owner.kind === 'catalog' && owner.profileId === profile.profileId,
                            isCurrent: () => readAuthorProfileIdentityV1(table)?.profileId === profile.profileId
                        } });
                    return retireRoleplayArchiveWorldbooks(table, coldCatalog, archived);
                };
                const purgeArchiveVectorRecords = async (ids, books, story) => {
                    const { purgeArchivedConversation } = await import(__rewriteRelativeImportExtension(new URL('../memory/memory-retrieval.js', archiveCoreUrl).href));
                    await purgeArchivedConversation(ids, books, story, { table });
                };
                return await work(domain, async (key) => table.get(key), archivedRecordUpdater(table), { retireArchivedWorldbooks, purgeArchiveVectorRecords });
            }
            finally {
                await domain.close();
            }
        }
        const service = createArchivedConversationPurge({ catalog,
            async admit(root, ownedIds) {
                const archived = () => registry.archivedSessionIds.includes(root);
                if (!archived())
                    throw Error('ARCHIVE_PURGE_NOT_ARCHIVED');
                if (typeof persistence.purgeArchivedConversation !== 'function' || !scope.sessionController.closeForArchivedPurge)
                    throw Error('ARCHIVE_PURGE_UNAVAILABLE');
                const members = new Set(ownedIds);
                await readRoleplay(async (_domain, readBranch) => {
                    for (const id of ownedIds) {
                        const binding = readSideChatBinding(await readBranch(sideChatBindingKey(id)));
                        if (binding?.sideSessionId)
                            members.add(binding.sideSessionId);
                        for (const side of binding?.retiredSideSessionIds ?? [])
                            members.add(side);
                    }
                });
                const native = await persistence.list();
                let added = true;
                while (added) {
                    added = false;
                    for (const { header } of native)
                        if (header.origin === 'subagent' && header.parentSession && members.has(header.parentSession)
                            && !members.has(header.id)) {
                            members.add(header.id);
                            added = true;
                        }
                }
                const durableIds = new Set(native.map(({ header }) => header.id));
                assertRoleplayConversationPurgeNamespaces([...members], durableIds);
                const foreign = await readRoleplay(async (domain, readBranch, updateBranch, owner) => {
                    const externalSources = new Set(), survivingSeeds = new Set();
                    for await (const ref of roleplayConversationSourceReferences(domain, [...members], readBranch, durableIds)) {
                        externalSources.add(ref.sessionId);
                        survivingSeeds.add(ref.sessionId);
                    }
                    for (const { header } of native) {
                        const parent = header.parentSession;
                        if (!parent || !members.has(parent) || members.has(header.id))
                            continue;
                        if (await readBranch(keyOf(parent, 'meta')) === undefined)
                            continue;
                        const child = await readBranch(keyOf(header.id, 'meta'));
                        if (child?.inheritanceState !== 'ready' || child.inheritedFrom !== parent)
                            return true;
                        if (header.isSeeded)
                            survivingSeeds.add(header.id);
                    }
                    if (!owner.retireArchivedWorldbooks || !owner.purgeArchiveVectorRecords)
                        throw Error('ARCHIVE_PURGE_ROLEPLAY_OWNER_NOT_READY');
                    if (survivingSeeds.size) {
                        const { createRoleplayMvuAncestry, nativeArchiveAncestryKey } = await import(__rewriteRelativeImportExtension(new URL('roleplay-mvu-ancestry.js', archiveCoreUrl).href));
                        const { nativeInputSha256 } = await import('dsh-nexttavern-native-agent-loop');
                        const ancestry = createRoleplayMvuAncestry({ live: () => undefined,
                            observe: id => scope.sessionQuery.observeSession(id, { projectionMode: 'none' }), nativePrefixSha256: nativeInputSha256,
                            readArchive: id => readBranch(nativeArchiveAncestryKey(id)) });
                        const sourceReader = (await import(__rewriteRelativeImportExtension(new URL('roleplay-tavern-source-inheritance-storage.js', archiveCoreUrl).href))).readTavernSourceArchiveSurvivor;
                        const branch = domain.table('branch'), status = domain.table('status'), prepared = [];
                        for (const id of survivingSeeds) {
                            const key = tavernSourcePreparedKeyV1(id);
                            const hasSource = externalSources.has(id) || (branch.keysPrefix
                                ? [...branch.keysPrefix(key)].includes(key) : branch.get(key) !== undefined);
                            let sourceCut;
                            const saved = await ancestry.captureArchive(id, hasSource ? observation => {
                                const parentSession = observation.header.parentSession, cut = observation.inheritedEventCount;
                                if (typeof parentSession !== 'string')
                                    throw Error('ARCHIVE_PURGE_EXTERNAL_SOURCE');
                                sourceCut = { parentSession, inheritedEventCount: cut, prefixSha256: recordSha256(observation.events.slice(0, cut)) };
                            } : undefined);
                            const sourceRecords = sourceCut && await sourceReader({ branch, status }, id, sourceCut);
                            prepared.push({ id, saved, sourceRecords });
                        }
                        for (const { id, saved, sourceRecords } of prepared) {
                            if (sourceRecords)
                                await retainRoleplayArchiveSourceRecords(id, sourceRecords, readBranch, updateBranch);
                            const key = nativeArchiveAncestryKey(id);
                            // Publication precedes the purge intent. A lost acknowledgement can
                            // be accepted only when the survivor actually owns these exact facts.
                            try {
                                await updateBranch(key, () => saved);
                            }
                            catch (error) {
                                if (recordSha256(await readBranch(key)) !== recordSha256(saved))
                                    throw error;
                            }
                        }
                    }
                    return false;
                });
                if (foreign)
                    throw Error('ARCHIVE_PURGE_EXTERNAL_SOURCE');
                if (!archived())
                    throw Error('ARCHIVE_PURGE_NOT_ARCHIVED');
                const storyCwd = native.find(({ header }) => header.id === root)?.header.cwd;
                return { sessionIds: [...members], storyCwd };
            },
            async closeSession(id) {
                if (!scope.sessionController.closeForArchivedPurge)
                    throw Error('ARCHIVE_PURGE_UNAVAILABLE');
                await scope.sessionController.closeForArchivedPurge(id);
            },
            async purgeNative(id) {
                await persistence.purgeArchivedConversation(id);
                scope.sessionController.publishArchivedPurgeRemoval?.(id);
            },
            async purgeRoleplay(intent) {
                const durableIds = new Set((await persistence.list()).map(({ header }) => header.id));
                assertRoleplayConversationPurgeNamespaces(intent.sessionIds, durableIds);
                await readRoleplay((domain, readBranch, updateBranch, owner) => {
                    const { retireArchivedWorldbooks, purgeArchiveVectorRecords } = owner;
                    if (!retireArchivedWorldbooks || !purgeArchiveVectorRecords)
                        throw Error('ARCHIVE_PURGE_ROLEPLAY_OWNER_NOT_READY');
                    const story = intent.storyCwd ? { rootSessionId: intent.root, cwd: intent.storyCwd } : undefined;
                    return deleteRoleplayConversationRecords(domain, intent.sessionIds, readBranch, updateBranch, {
                        root: intent.root, durableIds, retireWorldbooks: retireArchivedWorldbooks,
                        purgeVectors: bookIds => purgeArchiveVectorRecords(intent.sessionIds, bookIds, story)
                    });
                });
            },
            releaseArchive: id => registry.unarchiveSession(id), });
        scope.on('workspace/session-unarchiving', ({ sessionId }) => service.checkUnarchive(sessionId));
        scope.on('agent/pre-step', ({ agent }, next) => {
            try {
                service.assertAvailable(agent.session.id);
            }
            catch {
                return Promise.resolve({ kind: 'reject' });
            }
            return next();
        });
        scope.provide?.('tavernArchivePurge', { assertAvailable: service.assertAvailable, withForkSource: service.withForkSource,
            // Workspace removal only owns Native directories. Reject the reservation
            // before it can separate a Tavern story from its branches and side data.
            async assertNativeDeletionAllowed(id) {
                await ready;
                if (sideChatSessionIds.has(id) || catalog.ownsSession(id) || catalog.pendingPurgeFor(id)
                    || await readRoleplay(async (_domain, read) => await read(keyOf(id, 'meta')) !== undefined)) {
                    throw Error('请先归档酒馆会话，再从已归档会话中永久删除整段对话。');
                }
            },
            async purge(id) { await ready; return service.purge(id); } });
        const resumePending = () => ready.then(async () => {
            for (const intent of catalog.pendingPurges())
                await service.purge(intent.root).catch(error => scope.logger?.warn?.('roleplay: archived conversation cleanup pending: ' + errorText(error)));
        }, () => { });
        void resumePending();
        scope.effect(() => onRoleplayArchiveOwnerReady(() => { void resumePending(); }), 'roleplay: archive cleanup recovery');
    });
}
// HTTP clients expect an object even before a user profile exists.
const readUserInfo = () => {
    // The legacy endpoint retains its best-effort read contract. Persona DATA
    // and all writes use the owner's strict read, so corrupt bytes are retained.
    try {
        return readEffectiveUserInfo();
    }
    catch {
        return {};
    }
};
const jsonResponse = (status, value) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json; charset=utf-8' } });
const requestBody = (value) => value && typeof value === 'object' ? value : {};
const errorText = (error) => String(error !== null && typeof error === 'object' && 'message' in error ? error.message ?? error : error);
/** The host manager owns profile persistence and reports whether a live change applied. */
export function createSkinRoute(managerOf) {
    const findSkin = async (manager) => (await manager.listPlugins())
        .find(row => row.patchId === 'ui-skin-nexttavern' || row.moduleName === 'dsh-nexttavern-amber');
    const snapshot = (row) => ({
        available: row !== undefined && row.readOnlyReason === undefined,
        enabled: row?.enabled ?? null,
        phase: row?.fiberPhase ?? null,
        reason: !row ? '此 profile 尚未安装内置皮肤'
            : row.readOnlyReason ? `宿主不允许修改此皮肤：${row.readOnlyReason}` : undefined,
    });
    return { requestBody: 'buffered', path: '/api/roleplay/skin', methods: ['GET', 'POST'], fetch: async (request) => {
            try {
                const manager = managerOf();
                if (!manager)
                    return jsonResponse(503, {
                        ok: false, skin: { available: false, enabled: null, reason: '当前宿主不提供插件管理' },
                    });
                const row = await findSkin(manager);
                if (request.method === 'GET')
                    return jsonResponse(200, { ok: true, skin: snapshot(row) });
                const body = requestBody(await request.json().catch(() => null));
                if (typeof body.enabled !== 'boolean')
                    return jsonResponse(400, { ok: false, error: 'enabled 必须是布尔值' });
                if (!row || row.readOnlyReason)
                    return jsonResponse(409, { ok: false, skin: snapshot(row) });
                const result = await manager.setPluginEnabled(row.entryId, body.enabled);
                // Re-read after the mutation: a higher-priority layer can keep the opposite selection.
                const skin = snapshot(await findSkin(manager));
                const ok = result.application === 'applied' || result.application === 'restart-required';
                return jsonResponse(ok ? 200 : 409, { ok, skin, result });
            }
            catch (error) {
                return jsonResponse(500, { ok: false, error: errorText(error) });
            }
        } };
}
export const name = 'dsh-roleplay-ui';
export const inject = ['connection', 'sessionController', 'sessionQuery', 'sessions', 'agents', 'systemPrompt'];
export function apply(ctx) {
    const sideChatSessionIds = new Set();
    ctx.effect(() => receiveSideChatBridge(bridge => {
        const registrations = new Map();
        const detach = (agent) => {
            for (const dispose of registrations.get(agent) ?? [])
                dispose();
            registrations.delete(agent);
        };
        const attach = (agent) => {
            if (!bridge.owns(agent.session.id) || registrations.has(agent))
                return;
            registrations.set(agent, bridge.toolsFor(agent.session.id).map(tool => agent.ctx.tools.register(tool)));
        };
        for (const agent of ctx.agents.list())
            attach(agent);
        const disposeCreated = ctx.on('agent/created', ({ agent }) => attach(agent), { global: true });
        const disposeDisposed = ctx.on('agent/disposed', ({ agent }) => detach(agent), { global: true });
        const disposeTools = bridge.onToolsChanged(id => {
            const agent = ctx.agents.get(id);
            if (agent) {
                detach(agent);
                attach(agent);
            }
        });
        // Native idle follows the complete inbox drain, so capabilities remain
        // available across every tool continuation of the current task.
        const disposeIdle = ctx.on('agent/status', ({ agent, status }) => {
            if (status === 'idle' && bridge.owns(agent.session.id))
                bridge.finishTools(agent.session.id);
        }, { global: true });
        // Session creation announces the Agent before Core can publish its durable
        // side binding. This single-target notification closes that ordering gap.
        const disposeBinding = bridge.onBinding(({ oldSideSessionId, newSideSessionId }) => {
            if (oldSideSessionId)
                sideChatSessionIds.add(oldSideSessionId);
            sideChatSessionIds.add(newSideSessionId);
            for (const agent of registrations.keys())
                if (agent.session.id === oldSideSessionId)
                    detach(agent);
            const agent = ctx.agents.get(newSideSessionId);
            if (agent)
                attach(agent);
        });
        const disposePrompt = ctx.systemPrompt.section({ name: 'roleplay:side-chat-host', order: 149,
            text: ({ agent }) => bridge.prompt(agent) });
        return () => {
            disposeBinding();
            disposeCreated();
            disposeDisposed();
            disposePrompt();
            disposeTools();
            disposeIdle();
            for (const agent of registrations.keys())
                detach(agent);
        };
    }), 'roleplay-ui: side chat native host tools');
    ctx.effect(() => ctx.connection.fetch.register(createSkinRoute(() => ctx.get?.('pluginManager'))), 'roleplay-ui: built-in skin control');
    const home = process.env.DSH_HOME ?? join(process.env.HOME ?? '.', '.dsh');
    const catalogPath = process.env.DSH_ROLEPLAY_CONVERSATIONS_PATH ?? join(home, 'roleplay-conversations.json');
    const catalog = createConversationCatalog({
        read: () => {
            try {
                return JSON.parse(readFileSync(catalogPath, 'utf8'));
            }
            catch (error) {
                if (error instanceof Error && 'code' in error && error.code === 'ENOENT')
                    return null;
                throw error;
            }
        },
        write: (record) => {
            mkdirSync(join(catalogPath, '..'), { recursive: true });
            const temporary = `${catalogPath}.${randomUUID()}.tmp`;
            writeFileSync(temporary, JSON.stringify(record), 'utf8');
            renameSync(temporary, catalogPath);
        },
    });
    // Only registered RP operations establish ownership, never Session archives
    // or native parentSession links. Catalog migration validates durable IDs.
    const branchDirectory = join(home, 'storages', 'roleplay', 'branch');
    // Read side bindings from the Host's physical data root. Existing catalog
    // and legacy fork migration locations belong to the profile that created them.
    const sideHome = process.env.DSH_HOME?.trim() ? process.env.DSH_HOME : join(homedir(), '.dsh');
    const sideBranchDirectory = join(sideHome, 'storages', 'roleplay', 'branch');
    const legacy = [];
    for (const directory of new Set([branchDirectory, sideBranchDirectory]))
        try {
            for (const filename of readdirSync(directory)) {
                if (directory === branchDirectory && /^fork-op-[a-zA-Z0-9-]+\.json$/.test(filename)) {
                    try {
                        const value = JSON.parse(readFileSync(join(directory, filename), 'utf8'));
                        if (value === null)
                            throw new Error('Null legacy worldline operation');
                        const record = requestBody(value).record;
                        // Preserve the legacy envelope/anchor bytes. The catalog applies its
                        // eligibility and durable identity checks before any ownership write.
                        legacy.push((record ?? value));
                    }
                    catch {
                        ctx.logger?.warn?.('roleplay: invalid legacy worldline operation was not migrated');
                    }
                }
                else if (directory === sideBranchDirectory && filename.startsWith(SIDE_CHAT_BINDING_PREFIX) && filename.endsWith('.json')) {
                    // The mounted Core owns the Domain. On cold startup the sidebar needs
                    // only the IDs from the committed per-record side bindings.
                    try {
                        const document = requestBody(JSON.parse(readFileSync(join(directory, filename), 'utf8')));
                        const binding = document.version === 1 ? readSideChatBinding(document.record) : undefined;
                        if (binding && filename === `${sideChatBindingKey(binding.conversationId)}.json`) {
                            if (typeof binding.sideSessionId === 'string')
                                sideChatSessionIds.add(binding.sideSessionId);
                            const retired = Array.isArray(binding.retiredSideSessionIds) ? binding.retiredSideSessionIds : [];
                            for (const id of retired) {
                                if (typeof id === 'string')
                                    sideChatSessionIds.add(id);
                            }
                        }
                    }
                    catch {
                        ctx.logger?.warn?.('roleplay: side-chat binding unavailable for sidebar grouping');
                    }
                }
            }
        }
        catch (error) {
            if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT'))
                throw error;
        }
    const ready = catalog.migrate(legacy);
    // Retain rejection for request-time 503 without an unhandled startup error.
    void ready.catch(() => ctx.logger?.warn?.('roleplay: worldline catalog migration failed; original records retained'));
    ctx.provide?.('tavernConversations', { ...catalog, ready,
        pendingOwnedWork: () => pendingRoleplayOwnedWork(ctx[Context.root]),
        stopOwnedWork: () => stopRoleplayOwnedWork(ctx[Context.root]) });
    registerArchivedConversationPurge(ctx, catalog, ready, sideChatSessionIds);
    ctx.effect(() => ctx.connection.fetch.register({ requestBody: 'buffered', path: '/api/roleplay/conversations', methods: ['GET'], fetch: async () => {
            try {
                await ready;
                return jsonResponse(200, { ok: true, ...catalog.snapshot(), sideChatSessionIds: [...sideChatSessionIds] });
            }
            catch {
                return jsonResponse(503, { ok: false, error: '酒馆会话目录未就绪，原有记录未改写' });
            }
        } }), 'roleplay-ui: durable book/worldline catalog');
    ctx.effect(() => ctx.connection.fetch.register({ requestBody: 'buffered', path: '/api/roleplay/userinfo', methods: ['GET', 'POST'], fetch: async (request) => {
            try {
                if (request.method === 'GET')
                    return jsonResponse(200, { ok: true, userinfo: readUserInfo() });
                const body = requestBody(await request.json().catch(() => null));
                const next = { ...(body.name !== undefined ? { name: String(body.name).slice(0, 60) } : {}),
                    ...(body.gender !== undefined ? { gender: String(body.gender).slice(0, 30) } : {}) };
                writeUserInfo(next);
                return jsonResponse(200, { ok: true, userinfo: readUserInfo() });
            }
            catch (error) {
                return jsonResponse(500, { ok: false, error: errorText(error) });
            }
        } }), 'roleplay-ui: userinfo route');
    ctx.effect(() => ctx.connection.fetch.register({ requestBody: 'buffered', path: '/api/roleplay/personas',
        methods: ['GET', 'POST'], fetch: async (request) => {
            try {
                if (request.method === 'GET')
                    return jsonResponse(200, { ok: true, data: readNativePersonas(), userinfo: readEffectiveUserInfo() });
                const body = requestBody(await request.json());
                const result = body.action === 'retry'
                    ? retryNativePersona(String(body.operationId ?? ''))
                    : mutateNativePersona(body);
                return jsonResponse(result.kind === 'committed' ? 200 : 409, { ok: result.kind === 'committed', result });
            }
            catch (error) {
                return jsonResponse(500, { ok: false, error: errorText(error) });
            }
        } }), 'roleplay-ui: Native account personas');
    ctx.effect(() => ctx.connection.fetch.register({ requestBody: 'buffered', path: '/api/roleplay/persona-avatar',
        methods: ['GET'], fetch: async (request) => {
            try {
                const svg = readNativePersonaAvatar(new URL(request.url).searchParams.get('id') ?? '');
                return svg === null ? jsonResponse(404, { ok: false, error: 'Persona avatar unavailable' })
                    : new Response(svg, { status: 200, headers: { 'content-type': 'image/svg+xml; charset=utf-8', 'cache-control': 'no-cache' } });
            }
            catch (error) {
                return jsonResponse(500, { ok: false, error: errorText(error) });
            }
        } }), 'roleplay-ui: owned persona avatar');
    // Resume only the selected Session after a Host restart. No prompt or sibling
    // wake is issued; agent-owned routes become available through native resume.
    ctx.effect(() => ctx.connection.fetch.register({ requestBody: 'buffered', path: '/api/roleplay/wake', methods: ['POST'], fetch: async (request) => {
            try {
                const env_1 = { stack: [], error: void 0, hasError: false };
                try {
                    const body = requestBody(await request.json().catch(() => null));
                    const sessionId = String(body.sessionId ?? '').trim();
                    if (!sessionId || sessionId.length > 200 || /[\u0000-\u001f]/.test(sessionId))
                        return jsonResponse(400, { ok: false, error: 'sessionId 无效' });
                    const found = await ctx.sessionController.resolveAgent(sessionId);
                    if (!found || 'error' in found || !found.agent?.session)
                        return jsonResponse(404, { ok: false, error: '会话不存在或无法恢复' });
                    const session = found.agent.session;
                    if (ctx.sessions.get(sessionId) !== session)
                        return jsonResponse(404, { ok: false, error: '会话不存在或无法恢复' });
                    let preset = session.header?.agentPreset;
                    const observation = __addDisposableResource(env_1, await ctx.sessionQuery.observeSession(sessionId, { projectionMode: 'none' }), false);
                    if (ctx.sessions.get(sessionId) !== session)
                        return jsonResponse(404, { ok: false, error: '会话不存在或无法恢复' });
                    const events = observation.events;
                    for (let index = events.length - 1; index >= 0; index -= 1) {
                        const event = events[index];
                        if (event?.type === 'agent-preset/selected' && event.data?.agentPreset) {
                            preset = event.data.agentPreset;
                            break;
                        }
                    }
                    if (preset !== 'roleplay')
                        return jsonResponse(409, { ok: false, error: '目标不是角色扮演会话' });
                    return jsonResponse(200, { ok: true, sessionId: session.id, preset: 'roleplay' });
                }
                catch (e_1) {
                    env_1.error = e_1;
                    env_1.hasError = true;
                }
                finally {
                    __disposeResources(env_1);
                }
            }
            catch (error) {
                return jsonResponse(500, { ok: false, error: errorText(error) });
            }
        } }), 'roleplay-ui: cold Session wake route');
}
