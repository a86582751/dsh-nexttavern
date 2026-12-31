// Generated from runtime/alpha3/compat/agent-loop/src/published-input.ts; edit the TypeScript source.
import { snapshotJsonValue } from '@deepseek-ai/dsh-util-values';
import { readNativeAuthorMessageDataV1, readNativeAuthorPublicationV1, readNativePublishedTriggerV1 } from 'dsh-nexttavern-native-session/types';
export function createNativePublishedInputHistory(sessionId, inheritedBoundary, hash) {
    const batches = new Map(), bySeq = new Map(), byId = new Map();
    const triggers = new Map(), retries = new Set();
    const pendingBatches = new Map(), incompleteBatches = new Set();
    function associated(ref) {
        const user = byId.get(ref.messageId);
        if (!user || ref.sessionId !== sessionId || user.ref.messageSha256 !== ref.messageSha256)
            return;
        const trigger = user.trigger?.insertSeq === ref.insertSeq ? user.trigger : user.earlierTriggers?.get(ref.insertSeq);
        if (trigger)
            return { user, trigger };
    }
    function append(event, messageDigests, verifyRetry) {
        if (event.type === 'user/message') {
            const publication = readNativeAuthorPublicationV1(event.data.source);
            if (!publication)
                return;
            if (event.surfaceOp !== 'append')
                throw Error('PUBLISHED_INPUT_REPLACEMENT_UNSUPPORTED');
            let batch = batches.get(publication.operationId);
            if (!batch) {
                batch = { publication, users: [] };
                batches.set(publication.operationId, batch);
                if (event.seq >= inheritedBoundary)
                    incompleteBatches.add(publication.operationId);
            }
            const identity = batch.publication;
            if (identity.count !== publication.count || identity.batchSha256 !== publication.batchSha256
                || identity.producer !== publication.producer || identity.origin !== publication.origin
                || batch.users.length !== publication.index || byId.has(event.data.id))
                throw Error('PUBLISHED_INPUT_HISTORY_CONFLICT');
            const user = { ref: Object.freeze({ userSeq: Number(event.seq), messageId: String(event.data.id),
                    messageSha256: messageDigests?.[0] ?? hash(event.data) }), message: event.data, publication, inherited: event.seq < inheritedBoundary };
            batch.users.push(user);
            bySeq.set(event.seq, user);
            byId.set(event.data.id, user);
            if (batch.users.length === publication.count) {
                incompleteBatches.delete(publication.operationId);
                if (!user.inherited)
                    pendingBatches.set(publication.operationId, batch);
            }
        }
        else if (event.type === 'agent/inbox/spliced') {
            const marker = readNativePublishedTriggerV1(event.data);
            if (!marker)
                return;
            // Parent publications stay readable, but their original inbox trigger
            // never becomes a child publication capability.
            if (event.seq < inheritedBoundary)
                return;
            if (event.data.target !== 'next-step' || event.data.removedCount
                || event.data.inserted.length !== marker.users.length || triggers.has(marker.operationId))
                throw Error('PUBLISHED_TRIGGER_HISTORY_CONFLICT');
            const retryStart = marker.retryTurnStartSeq;
            const users = marker.users.map((ref, index) => {
                const actual = bySeq.get(ref.userSeq), message = event.data.inserted[index];
                if (!actual || actual.inherited || ref.messageId !== actual.ref.messageId
                    || ref.messageSha256 !== actual.ref.messageSha256 || !message
                    || (messageDigests?.[index] ?? hash(message)) !== actual.ref.messageSha256)
                    throw Error('PUBLISHED_TRIGGER_USER_UNPROVEN');
                return actual;
            });
            if (retryStart === undefined) {
                const selected = new Set(users);
                if (selected.size !== users.length || users.some(user => user.trigger))
                    throw Error('PUBLISHED_TRIGGER_USER_UNPROVEN');
                for (const operationId of new Set(users.map(user => user.publication.operationId))) {
                    const batch = batches.get(operationId);
                    if (batch.users.length !== batch.publication.count || batch.users.some(row => !selected.has(row)))
                        throw Error('PUBLISHED_TRIGGER_BATCH_INCOMPLETE');
                }
                for (const user of users)
                    pendingBatches.delete(user.publication.operationId);
            }
            else {
                const previous = users[0]?.trigger;
                if (retryStart >= event.seq || retries.has(retryStart) || !previous || previous.users.length !== users.length
                    || users.some((user, index) => previous.users[index] !== user || user.trigger !== previous))
                    throw Error('PUBLISHED_TRIGGER_RETRY_UNPROVEN');
                if (!verifyRetry)
                    throw Error('PUBLISHED_TRIGGER_RETRY_UNPROVEN');
                verifyRetry(retryStart, previous.users);
                retries.add(retryStart);
            }
            const trigger = Object.freeze({ operationId: marker.operationId, insertSeq: Number(event.seq), users,
                refs: Object.freeze(users.map(user => Object.freeze({ sessionId, insertSeq: Number(event.seq),
                    messageId: user.ref.messageId, messageSha256: user.ref.messageSha256 }))),
                ...retryStart === undefined ? {} : { retryTurnStartSeq: retryStart } });
            for (const user of users) {
                // Historical receipt ownership continues to address the old insertion.
                if (user.trigger)
                    (user.earlierTriggers ??= new Map()).set(user.trigger.insertSeq, user.trigger);
                user.trigger = trigger;
            }
            triggers.set(marker.operationId, trigger);
        }
    }
    const pending = () => [...pendingBatches.values()].flatMap(batch => batch.users).sort((left, right) => left.ref.userSeq - right.ref.userSeq);
    function pendingNumericalSeed(users = pending()) {
        for (let index = users.length - 1; index >= 0; index--) {
            const { ref, publication } = users[index];
            const { operationId, messageData } = publication;
            if (messageData && Object.hasOwn(messageData.values, 'stat_data'))
                return { ref, operationId, messageData };
        }
    }
    return { append, batch: (operationId) => batches.get(operationId), trigger: (operationId) => triggers.get(operationId),
        hasUser: (userSeq) => bySeq.has(userSeq),
        hasIncomplete: () => incompleteBatches.size > 0,
        hasPending: () => pendingBatches.size > 0,
        pending, pendingNumericalSeed,
        pendingRetry(refs) {
            if (!retries.size)
                return;
            for (const ref of refs) {
                const trigger = associated(ref)?.trigger;
                if (trigger?.retryTurnStartSeq !== undefined)
                    return trigger;
            }
        },
        retryUsers(startSeq, refs) {
            if (retries.has(startSeq))
                return;
            const previous = refs[0] && associated(refs[0])?.trigger;
            if (previous && previous.users.length === refs.length && refs.every((ref, index) => ref.insertSeq === previous.insertSeq && associated(ref)?.user === previous.users[index]
                && previous.users[index].trigger === previous))
                return previous.users;
        },
        association(ref) {
            const match = associated(ref);
            if (!match)
                return;
            const { user, trigger } = match;
            return Object.freeze({ schemaVersion: 1, publicationOperationId: user.publication.operationId,
                triggerOperationId: trigger.operationId, userSeq: user.ref.userSeq, insertSeq: trigger.insertSeq });
        }, isPublished(message, digest) {
            const user = byId.get(message.id);
            return !!user && !user.inherited && user.trigger !== undefined && user.ref.messageSha256 === digest;
        } };
}
/** The caller already holds Native maintenance. A lost ACK retries the same
 * accepted prefix; cancellation never removes an irreversible user event. */
export async function appendNativePublishedUserInput(options) {
    const { session, input, hash, signal } = options;
    const { operationId, producer, origin, assertCurrent } = input;
    if (!operationId || !producer || !origin || !Array.isArray(input.messages) || !input.messages.length
        || input.messages.some(message => message.role !== 'user' || message.source.kind !== 'user'
            || Object.keys(message.source).some(key => key !== 'kind')
            || message.content.some((block) => block.type !== 'text')))
        return { kind: 'blocked', code: 'PUBLISHED_INPUT_UNSUPPORTED' };
    if (new Set(input.messages.map(message => message.id)).size !== input.messages.length)
        return { kind: 'blocked', code: 'PUBLISHED_INPUT_DUPLICATE_MESSAGE' };
    let messageData;
    if (input.messageData !== undefined) {
        if (input.messages.length !== 1)
            return { kind: 'blocked', code: 'PUBLISHED_INPUT_MESSAGE_DATA_INVALID' };
        try {
            messageData = readNativeAuthorMessageDataV1(snapshotJsonValue(input.messageData));
        }
        catch {
            return { kind: 'blocked', code: 'PUBLISHED_INPUT_MESSAGE_DATA_INVALID' };
        }
    }
    // New input is detached once. Canonical source attribution is owned here,
    // rather than accepting a user RPC id or a caller-issued publication marker.
    const messages = structuredClone(input.messages), batchSha256 = hash(messageData ? { messages, messageData } : messages);
    const existing = options.history().batch(operationId), replayed = existing !== undefined;
    if (existing && (existing.publication.batchSha256 !== batchSha256 || existing.publication.producer !== producer
        || existing.publication.origin !== origin || existing.publication.count !== messages.length
        || existing.users.some(user => user.inherited)))
        return { kind: 'blocked', code: 'PUBLISHED_INPUT_OPERATION_CONFLICT' };
    try {
        // A fully accepted retry has no append iteration. Its historical receipt
        // still cannot replace the caller's current Source permission or Stop.
        if (existing?.users.length === messages.length) {
            signal.throwIfAborted();
            assertCurrent();
        }
        for (let index = existing?.users.length ?? 0; index < messages.length; index++) {
            signal.throwIfAborted();
            assertCurrent();
            const publication = { schemaVersion: 1, encoding: 'native-author-publication-v1',
                operationId, producer, origin, index, count: messages.length, batchSha256, ...messageData ? { messageData } : {} };
            session.append('user/message', { ...messages[index], source: { kind: 'user', authorPublication: publication } }, { surfaceOp: 'append' });
        }
        if (!await options.flush())
            return { kind: 'unknown', code: 'PUBLISHED_INPUT_FLUSH_UNCONFIRMED' };
        const batch = options.history().batch(operationId);
        if (!batch || batch.users.length !== messages.length)
            return { kind: 'unknown', code: 'PUBLISHED_INPUT_APPEND_UNKNOWN' };
        return { kind: 'published', replayed, receipt: Object.freeze({ schemaVersion: 1, sessionId: String(session.id),
                operationId, producer, origin, batchSha256,
                users: Object.freeze(batch.users.map(user => user.ref)), flushed: true }) };
    }
    catch {
        return { kind: 'unknown', code: 'PUBLISHED_INPUT_APPEND_OR_FLUSH_FAILED' };
    }
}
export function nativePublishedTriggerReceipt(sessionId, trigger) {
    return Object.freeze({ schemaVersion: 1, sessionId, operationId: trigger.operationId, insertSeq: trigger.insertSeq,
        users: Object.freeze(trigger.users.map(user => user.ref)), refs: trigger.refs, flushed: true });
}
