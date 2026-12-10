// Generated from runtime/alpha3/src/core/roleplay-worldline-player-save.ts; edit the TypeScript source.
/** Shared player choice identity is independent of Native edit completion. */
import { recordSha256, safeId } from './roleplay-data.js';
export const legacyWorldlinePlayerSaveIntentKey = (groupId, playerVariantId, operationId) => `fork-player-save-${recordSha256({ groupId, playerVariantId, operationId })}`;
export function worldlinePlayerSaveGroupPrefix(groupId) {
    const id = safeId(groupId);
    return `fork-player-save-v1-${id.length}-${id}-`;
}
export const worldlinePlayerSaveIntentKey = (groupId, playerVariantId, operationId) => worldlinePlayerSaveGroupPrefix(groupId) + recordSha256({ playerVariantId, operationId });
export const isLegacyWorldlinePlayerSaveIntentKey = (key) => /^fork-player-save-[a-f0-9]{64}$/.test(key);
function hasWorldlinePlayerSaveAddress(save) {
    return save?.schemaVersion === 1 && save.encoding === 'nexttavern-worldline-player-save-intent-v1'
        && typeof save.groupId === 'string' && typeof save.playerVariantId === 'string' && typeof save.operationId === 'string';
}
export function ownsLegacyWorldlinePlayerSaveIntent(groups, key, row) {
    const save = row;
    return hasWorldlinePlayerSaveAddress(save) && groups.has(save.groupId)
        && key === legacyWorldlinePlayerSaveIntentKey(save.groupId, save.playerVariantId, save.operationId);
}
export function readWorldlinePlayerSaveIntent(branch, ref) {
    const save = branch.get(ref.key);
    if (!hasWorldlinePlayerSaveAddress(save)
        || !Array.isArray(save.targetSessionIds) || save.targetSessionIds.some(id => typeof id !== 'string')
        || ref.key !== worldlinePlayerSaveIntentKey(save.groupId, save.playerVariantId, save.operationId)
            && ref.key !== legacyWorldlinePlayerSaveIntentKey(save.groupId, save.playerVariantId, save.operationId)
        || recordSha256(save) !== ref.sha256)
        throw Error('SCHEMA_USER_EDIT_RECOVERY_SAVE_UNPROVEN');
    return save;
}
export function assertWorldlinePlayerSaveRequest(save, sessionId, origin, text) {
    const request = { senderSessionId: origin.sessionId, target: origin, text,
        options: { schemaVersion: 1, operationId: save.operationId, suffix: 'retain' } };
    if (!save.targetSessionIds.includes(sessionId) || !save.targetSessionIds.includes(origin.sessionId)
        || recordSha256(request) !== save.requestSha256)
        throw Error('SCHEMA_USER_EDIT_RECOVERY_REQUEST_UNPROVEN');
}
const sameRef = (a, b) => a?.key === b.key && a.sha256 === b.sha256;
/** The failed reservation is kept for navigation. It never published a target
 * for shared player text, even if Native retained the failed turn's input. */
export function isUnpublishedFailedPlayerReservation(member) {
    return member.failed === true && !member.pending && !member.userMessageId && member.userSeq == null
        && !member.assistantMessageId && member.assistantSeq == null;
}
function baseline(variant) {
    return variant.currentSaveRef ? { currentSaveRef: variant.currentSaveRef } : { legacy: {
            textSha256: recordSha256(variant.text), revision: variant.revision,
            ...(variant.schemaTaskEdit ? { schemaTaskEditOperationId: variant.schemaTaskEdit.options.operationId } : {})
        } };
}
function isBase(variant, base) {
    if ('currentSaveRef' in base)
        return sameRef(variant.currentSaveRef, base.currentSaveRef);
    return !variant.currentSaveRef && variant.revision === base.legacy.revision
        && variant.schemaTaskEdit?.options.operationId === base.legacy.schemaTaskEditOperationId
        && recordSha256(variant.text) === base.legacy.textSha256;
}
export function createWorldlinePlayerSaves(branch) {
    // The Surface owns the fork lock and publication. This owner writes only the
    // immutable admission record; a failed group put leaves its exact base current.
    function prepare(groupId, playerVariantId, variant, request) {
        const operationId = request.options.operationId, key = worldlinePlayerSaveIntentKey(groupId, playerVariantId, operationId), requestSha256 = recordSha256(request);
        let storedKey = key, stored = branch.get(key);
        if (!stored) {
            // The old operation can have a durable intent even before group publication.
            storedKey = legacyWorldlinePlayerSaveIntentKey(groupId, playerVariantId, operationId);
            stored = branch.get(storedKey);
        }
        if (stored && stored.requestSha256 !== requestSha256)
            throw Error('SCHEMA_TASK_EDIT_OPERATION_CONFLICT');
        const storedRef = stored ? { key: storedKey, sha256: recordSha256(stored) } : undefined, current = !!storedRef && sameRef(variant.currentSaveRef, storedRef);
        if (stored && !current && !isBase(variant, stored.base))
            throw Error('SCHEMA_TASK_EDIT_OPERATION_CONFLICT');
        return { current, targetSessionIds: stored?.targetSessionIds, async persist(targetSessionIds) {
                if (storedRef)
                    return storedRef;
                // Membership is sealed only after Surface resolves every actual Native
                // target. Publication retries retain that cohort, including before group.put.
                const intent = { schemaVersion: 1,
                    encoding: 'nexttavern-worldline-player-save-intent-v1', groupId, playerVariantId, operationId,
                    requestSha256, base: baseline(variant), targetSessionIds: [...targetSessionIds] };
                const ref = { key, sha256: recordSha256(intent) };
                await branch.put(key, intent);
                return ref;
            } };
    }
    return { prepare };
}
