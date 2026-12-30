// Generated from runtime/alpha3/src/core/tavern-conversations.ts; edit the TypeScript source.
const kinds = new Set(['regenerate', 'player-edit', 'player-edit-send', 'edit', 'delete-user', 'prepare-clean-branch', 'opening-variant',
    'text-only-continuation']);
const copy = (value) => structuredClone(value);
const id = (value) => {
    if (typeof value !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,199}$/.test(value) || ['__proto__', 'constructor', 'prototype'].includes(value))
        throw new Error('会话或操作标识无效');
    return value;
};
/** Conversation membership and settings scope share the saved parent chain.
 * Native Session owns execution, memory and authoritative seq. Writes commit
 * before any snapshot changes. */
export function createConversationCatalog({ read, write }) {
    const loaded = read();
    if (loaded && (typeof loaded !== 'object' || !('schemaVersion' in loaded) || loaded.schemaVersion !== 1 || !('worldlines' in loaded) || !loaded.worldlines || !('conversations' in loaded) || !loaded.conversations))
        throw new Error('酒馆会话目录版本损坏，未覆盖原记录');
    let state = loaded ? copy(loaded) : { schemaVersion: 1, revision: 0, worldlines: {}, conversations: {} };
    for (const book of Object.values(state.conversations))
        if (book?.selectionRevision !== undefined && (!Number.isSafeInteger(book.selectionRevision) || book.selectionRevision < 0))
            throw Error('世界线选择版本损坏，未覆盖原记录');
    const childrenBySource = new Map();
    const legacyForkOperations = new Map();
    function addAddress(index, subject, address) {
        let addresses = index.get(subject);
        if (!addresses) {
            addresses = new Set();
            index.set(subject, addresses);
        }
        addresses.add(address);
    }
    for (const member of Object.values(state.worldlines))
        if (member)
            addAddress(childrenBySource, member.sourceSessionId, member.sessionId);
    function forkOperationsForSubjects(subjects) {
        const result = new Set(), visited = new Set();
        const ancestors = [...subjects];
        for (const subject of subjects) {
            for (const child of childrenBySource.get(subject) ?? []) {
                const operationId = state.worldlines[child]?.operationId;
                if (operationId)
                    result.add(operationId);
            }
            for (const operation of legacyForkOperations.get(subject)?.keys() ?? [])
                result.add(operation);
        }
        // A cold child can still need its original group's operation before
        // the parent Agent is resident and before this child has an ACK.
        while (ancestors.length) {
            const sid = ancestors.pop();
            if (visited.has(sid))
                continue;
            visited.add(sid);
            const member = state.worldlines[sid];
            if (member) {
                result.add(member.operationId);
                ancestors.push(member.sourceSessionId);
            }
            for (const address of legacyForkOperations.get(sid)?.values() ?? [])
                if (address.child === sid) {
                    result.add(address.operationId);
                    ancestors.push(address.source);
                }
        }
        return [...result];
    }
    function rememberLegacyForkAddresses(operations) {
        // The Host already supplies old operation records. A reservation
        // without an ACK may locate a group without owning a catalog entry.
        for (const op of operations) {
            const operationId = op?.operationId, source = op?.anchor?.sourceSessionId, target = op?.reservedChildSessionId ?? op?.childSessionId;
            if (typeof operationId === 'string' && typeof source === 'string' && typeof target === 'string'
                && state.worldlines[target]?.operationId !== operationId) {
                const address = { operationId, source, child: target };
                for (const sid of [source, target]) {
                    let records = legacyForkOperations.get(sid);
                    if (!records) {
                        records = new Map();
                        legacyForkOperations.set(sid, records);
                    }
                    records.set(operationId, address);
                }
            }
        }
    }
    let chain = Promise.resolve();
    const rootOf = (sessionId, snapshot = state) => snapshot.worldlines[id(sessionId)]?.conversationId ?? sessionId;
    const pendingPurgeFor = (sessionId, snapshot = state) => {
        const root = rootOf(sessionId, snapshot);
        return snapshot.pendingPurges?.[root] ?? Object.values(snapshot.pendingPurges ?? {})
            .find(purge => purge?.sessionIds.includes(sessionId));
    };
    const assertAvailable = (sessionId, snapshot = state) => {
        if (pendingPurgeFor(sessionId, snapshot) || snapshot.purgedConversations?.[rootOf(sessionId, snapshot)])
            throw Object.assign(new Error('该会话正在永久删除或已删除'), { code: 'session/not-found', httpStatus: 404 });
        const address = `${sessionId.toLowerCase()}__`;
        if (Object.values(snapshot.pendingPurges ?? {}).some(purge => purge?.sessionIds.some(member => {
            const pending = `${member.toLowerCase()}__`;
            return address.startsWith(pending) || pending.startsWith(address);
        })))
            throw new Error('该会话与正在永久删除的对话共享记录地址');
    };
    const settingsScopeOf = (sessionId) => {
        const conversationId = rootOf(sessionId);
        let member = state.worldlines[sessionId];
        // A continuation starts an isolated settings scope inside its conversation.
        // Later worldlines retain that scope through the catalog's durable lineage.
        while (member) {
            if (member.kind === 'text-only-continuation')
                return member.sessionId;
            member = state.worldlines[member.sourceSessionId];
        }
        return conversationId;
    };
    const mutate = (work, callerCurrent) => {
        const job = chain.catch(() => { }).then(async () => {
            const next = copy(state), membership = [];
            const changed = await work(next, sid => membership.push(sid));
            if (changed !== false) {
                callerCurrent?.();
                next.revision = state.revision + 1;
                next.updatedAt = Date.now();
                await write(next);
                for (const sid of membership) {
                    const previous = state.worldlines[sid], member = next.worldlines[sid];
                    if (previous) {
                        const children = childrenBySource.get(previous.sourceSessionId);
                        children?.delete(sid);
                        if (!children?.size)
                            childrenBySource.delete(previous.sourceSessionId);
                    }
                    if (member)
                        addAddress(childrenBySource, member.sourceSessionId, sid);
                    else
                        legacyForkOperations.delete(sid);
                }
                state = next;
            }
            return copy(state);
        });
        chain = job;
        return job;
    };
    function reserve(next, { sourceSessionId, childSessionId, operationId, kind }, migration = false) {
        for (const value of [sourceSessionId, childSessionId, operationId])
            id(value);
        if (!kinds.has(kind))
            throw new Error('世界线来源证据无效');
        const conversationId = rootOf(sourceSessionId, next);
        assertAvailable(sourceSessionId, next);
        assertAvailable(childSessionId, next);
        if (childSessionId === sourceSessionId || childSessionId === conversationId)
            throw new Error('世界线不能指向自身');
        const previous = next.worldlines[childSessionId];
        if (previous) {
            if (previous.conversationId !== conversationId || previous.operationId !== operationId || previous.sourceSessionId !== sourceSessionId)
                throw new Error('世界线已绑定其他会话归属');
            return false;
        }
        next.worldlines[childSessionId] = { schemaVersion: 1, sessionId: childSessionId, conversationId, sourceSessionId, operationId, kind,
            status: migration ? 'ready' : 'reserved', createdAt: Date.now(),
            source: { kind: migration ? 'registered-fork-migration' : 'fork-reservation' } };
        next.conversations[conversationId] ??= { schemaVersion: 1, conversationId, activeSessionId: conversationId, updatedAt: Date.now() };
        return true;
    }
    return {
        snapshot: () => copy(state), rootOf, settingsScopeOf, forkOperationsForSubjects,
        ownsSession: (sessionId) => Object.hasOwn(state.conversations, sessionId) || Object.hasOwn(state.worldlines, sessionId),
        ownsReservation(childSessionId, sourceSessionId, operationId) {
            const member = state.worldlines[childSessionId];
            if (!member)
                return undefined;
            return member.sourceSessionId === sourceSessionId && member.operationId === operationId && member.status !== 'failed';
        },
        assertAvailable, pendingPurgeFor,
        pendingPurges: () => Object.values(state.pendingPurges ?? {}).filter((purge) => Boolean(purge)),
        async beginPurge(sessionId, admit) {
            let result;
            await mutate(async (next) => {
                const root = rootOf(sessionId, next);
                result = pendingPurgeFor(sessionId, next);
                if (result || next.purgedConversations?.[root])
                    return false;
                const ownedIds = [root, ...Object.values(next.worldlines).flatMap(row => row?.conversationId === root ? [row.sessionId] : [])];
                const admission = await admit(root, ownedIds);
                const sessionIds = [...new Set([...ownedIds, ...admission.sessionIds].map(id))];
                for (const member of sessionIds) {
                    assertAvailable(member, next);
                    const foreignRoot = next.worldlines[member]?.conversationId;
                    if (foreignRoot && foreignRoot !== root)
                        throw Error('会话包含另一条独立对话的会话标识');
                }
                result = { schemaVersion: 1, root, sessionIds, ...admission.storyCwd ? { storyCwd: admission.storyCwd } : {} };
                (next.pendingPurges ??= {})[root] = result;
            });
            return result ? copy(result) : undefined;
        },
        finishPurge: (intent) => mutate((next, touchMembership) => {
            if (next.purgedConversations?.[intent.root])
                return false;
            const pending = next.pendingPurges?.[intent.root];
            if (!pending || pending.sessionIds.length !== intent.sessionIds.length
                || pending.sessionIds.some((sessionId, index) => sessionId !== intent.sessionIds[index]))
                throw new Error('永久删除会话归属已变化');
            for (const sessionId of pending.sessionIds) {
                delete next.worldlines[sessionId];
                touchMembership(sessionId);
            }
            delete next.conversations[intent.root];
            delete next.pendingPurges[intent.root];
            (next.purgedConversations ??= {})[intent.root] = true;
        }),
        kindOf: (sessionId) => state.worldlines[id(sessionId)]?.kind,
        parentOf(sessionId) {
            const member = state.worldlines[id(sessionId)];
            return member?.status === 'ready' ? member.sourceSessionId : undefined;
        },
        operationOf: (sessionId) => state.worldlines[id(sessionId)]?.operationId,
        findChildOperation: (sourceSessionId, kind, matches) => Object.values(state.worldlines).find(member => member?.sourceSessionId === sourceSessionId
            && member.kind === kind && member.status !== 'failed' && matches(member.operationId))?.operationId,
        selectionOf: (sessionId) => {
            const root = rootOf(sessionId), book = state.conversations[root];
            return { root, activeSessionId: book?.activeSessionId ?? root, revision: book?.selectionRevision ?? 0 };
        },
        reserve: (reservation, callerCurrent) => mutate((next, touchMembership) => {
            if (!reserve(next, reservation))
                return false;
            touchMembership(reservation.childSessionId);
            return true;
        }, callerCurrent),
        markReady: (sessionId, callerCurrent) => mutate(next => {
            assertAvailable(sessionId, next);
            const member = next.worldlines[id(sessionId)];
            if (!member)
                throw new Error('世界线尚未登记');
            if (member.status === 'failed')
                throw new Error('世界线已失效，请重新发起');
            if (member.status === 'ready')
                return false;
            member.status = 'ready';
        }, callerCurrent),
        fail: (sessionId, operationId) => mutate(next => {
            const member = next.worldlines[id(sessionId)];
            if (!member)
                return false;
            if (operationId && member.operationId !== operationId)
                throw new Error('世界线失败操作归属不匹配');
            let changed = member.status !== 'failed';
            member.status = 'failed';
            const book = next.conversations[member.conversationId];
            // Compare-and-swap rollback: a late failure cannot steal a newer choice.
            if (book?.activeSessionId === sessionId) {
                const parent = next.worldlines[member.sourceSessionId];
                book.activeSessionId = !parent || parent.status === 'ready' ? member.sourceSessionId : member.conversationId;
                book.updatedAt = Date.now();
                book.selectionRevision = (book.selectionRevision ?? 0) + 1;
                changed = true;
            }
            return changed;
        }),
        activate: (sessionId) => mutate(next => {
            id(sessionId);
            assertAvailable(sessionId, next);
            const conversationId = rootOf(sessionId, next), member = next.worldlines[sessionId];
            if (member && member.status !== 'ready')
                throw new Error('世界线尚未就绪或已失效');
            const previous = next.conversations[conversationId];
            if (previous?.activeSessionId === sessionId && (!member || state.worldlines[sessionId]?.status === 'ready'))
                return false;
            next.conversations[conversationId] = { schemaVersion: 1, conversationId, activeSessionId: sessionId, selectionRevision: (previous?.selectionRevision ?? 0) + 1, updatedAt: Date.now() };
        }),
        migrate(operations) {
            rememberLegacyForkAddresses(operations);
            return mutate((next, touchMembership) => {
                let recovered = false;
                for (const op of operations) {
                    if (!op || !['failed', 'aborted'].includes(op.state ?? '') && !op.abortedAt)
                        continue;
                    const childId = op.reservedChildSessionId ?? op.childSessionId, member = childId === undefined ? undefined : next.worldlines[childId];
                    if (!member || member.operationId !== op.operationId)
                        continue;
                    if (member.status !== 'failed') {
                        member.status = 'failed';
                        recovered = true;
                    }
                    const book = next.conversations[member.conversationId];
                    if (book && book.activeSessionId === childId) {
                        book.activeSessionId = member.conversationId;
                        book.updatedAt = Date.now();
                        book.selectionRevision = (book.selectionRevision ?? 0) + 1;
                        recovered = true;
                    }
                }
                const eligible = (op) => Boolean(op
                    && (op.groupId || op.registration?.truncated === true) && op.childSessionId && op.anchor?.sourceSessionId && op.kind && kinds.has(op.kind)
                    && !['failed', 'aborted'].includes(op.state ?? '') && !op.abortedAt
                    && (op.consumed === true || op.state === 'registered' || Number(op.registeredAt) > 0));
                const pending = new Map(operations.filter(eligible).filter(op => !pendingPurgeFor(op.anchor.sourceSessionId, next)
                    && !next.purgedConversations?.[rootOf(op.anchor.sourceSessionId, next)]).map(op => [op.childSessionId, op]));
                let changed = recovered, progress = true;
                while (pending.size && progress) {
                    progress = false;
                    for (const [child, op] of pending) {
                        if (pending.has(op.anchor.sourceSessionId) && !next.worldlines[op.anchor.sourceSessionId])
                            continue;
                        if (reserve(next, { sourceSessionId: op.anchor.sourceSessionId, childSessionId: child, operationId: id(op.operationId),
                            kind: op.kind }, true)) {
                            touchMembership(child);
                            changed = true;
                        }
                        pending.delete(child);
                        progress = true;
                    }
                }
                // Cyclic/unregistered legacy records cannot establish ownership. Leave
                // those Sessions independent instead of guessing from parentSession.
                return changed;
            });
        },
    };
}
export function createArchivedConversationPurge(deps) {
    const running = new Map(), releasing = new Set(), forks = new Map();
    function withForkSource(sessionId, work) {
        const root = deps.catalog.rootOf(sessionId);
        deps.catalog.assertAvailable(sessionId);
        if (running.has(root))
            throw Error('会话正在永久删除');
        const pending = Promise.resolve().then(work), active = forks.get(sessionId) ?? new Set();
        active.add(pending);
        forks.set(sessionId, active);
        return pending.finally(() => {
            active.delete(pending);
            if (!active.size)
                forks.delete(sessionId);
        });
    }
    function purge(sessionId) {
        const root = deps.catalog.rootOf(sessionId), old = running.get(root);
        if (old)
            return old;
        const pending = Promise.resolve().then(async () => {
            // A previously admitted Native fork can publish an independent child.
            // Collect durable references after it settles and block new admission.
            await Promise.allSettled([...forks].flatMap(([source, active]) => deps.catalog.rootOf(source) === root ? [...active] : []));
            const intent = await deps.catalog.beginPurge(sessionId, deps.admit);
            if (!intent)
                return;
            // Stop every writer before deleting any member. A failed purge retains
            // the frozen conversation membership for retry across a restart.
            for (const id of intent.sessionIds)
                await deps.closeSession(id);
            for (const id of [...intent.sessionIds].reverse())
                await deps.purgeNative(id);
            await deps.purgeRoleplay(intent);
            for (const id of intent.sessionIds) {
                releasing.add(id);
                try {
                    await deps.releaseArchive(id);
                }
                finally {
                    releasing.delete(id);
                }
            }
            await deps.catalog.finishPurge(intent);
        }).finally(() => running.delete(root));
        running.set(root, pending);
        return pending;
    }
    return { purge, withForkSource, assertAvailable: deps.catalog.assertAvailable, checkUnarchive(sessionId) {
            if (!releasing.has(sessionId) && (running.has(deps.catalog.rootOf(sessionId)) || deps.catalog.pendingPurgeFor(sessionId)))
                throw Error('会话正在永久删除');
        } };
}
