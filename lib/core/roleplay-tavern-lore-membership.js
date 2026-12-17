// Generated from runtime/alpha3/src/core/roleplay-tavern-lore-membership.ts; edit the TypeScript source.
/** Pure fold for the existing lore journal's published membership mutations.
 * The journal owns admission, publication and recovery; this DATA creates no
 * second head and never follows a parent's current entries after a fork. */
import { materializeTavernLoreEntryFieldsV1, validateTavernLoreCurrentNativeFieldsV1 } from './tavern-lore-compiler.mjs';
// This is a transient membership key. Digests have a fixed width and the
// free-form pointer or event key is always last. UIDs can be reused.
export function tavernLoreMemberKeyV1(identity) {
    return identity.kind === 'original' ? `o:${identity.rawEntrySha256}:${identity.rawEntryPointer}`
        : `i:${identity.ordinal}:${identity.eventRef.sha256}:${identity.eventRef.key}`;
}
/** Source has already admitted the original pointers, raw DATA and importer
 * identities. Their captured order is retained until an explicit mutation. */
export function originalTavernLoreMembershipV1(members) {
    return { schemaVersion: 1, encoding: 'tavern-lore-membership-data-v1', members: [...members], tombstones: [] };
}
export function originalTavernLoreMembershipFromSourceV1(source) {
    // Helper's DTO uses numeric UIDs while Source may retain textual native ids.
    // Reserve every explicit numeric value before assigning ordinal fallbacks so
    // reading another original entry cannot later rename a fallback member.
    const explicit = source.original.primary.entries.map(entry => {
        const id = entry.value.id;
        const numeric = typeof id === 'number' ? id : typeof id === 'string' && id.trim() ? Number(id) : undefined;
        return Number.isSafeInteger(numeric) ? numeric : undefined;
    });
    const used = new Set(explicit.filter((uid) => uid !== undefined));
    return originalTavernLoreMembershipV1(source.original.primary.entries.map((entry, ordinal) => {
        const raw = entry.value, extensions = raw.extensions;
        let uid = explicit[ordinal];
        if (uid === undefined) {
            uid = ordinal;
            while (used.has(uid))
                uid++;
            used.add(uid);
        }
        return { identity: { kind: 'original', rawEntryPointer: entry.ref.entryPointer, rawEntrySha256: entry.ref.entrySha256 },
            uid,
            displayIndex: (extensions && typeof extensions === 'object' && !Array.isArray(extensions)
                ? extensions.display_index ?? ordinal : ordinal), rawEntry: raw };
    }));
}
/** Only actual published events enter this fold. The caller supplies the real
 * immutable event reference; planning never embeds a self-referential hash. */
export function applyTavernLoreMembershipMutationV1(data, mutation, eventRef) {
    const introduce = (entry, ordinal) => ({
        ...entry, identity: { kind: 'introduced', eventRef, ordinal }
    });
    if (mutation.kind === 'append')
        return { ...data, members: [...data.members, ...mutation.entries.map(introduce)] };
    const members = new Map(data.members.map(member => [tavernLoreMemberKeyV1(member.identity), member]));
    const tombstones = [...data.tombstones];
    if (mutation.kind === 'remove') {
        for (const identity of mutation.targets) {
            const key = tavernLoreMemberKeyV1(identity), member = members.get(key);
            if (!member)
                throw Error('TAVERN_LORE_MEMBER_TARGET_MISSING');
            members.delete(key);
            tombstones.push({ identity: member.identity, eventRef });
        }
        return { ...data, members: [...members.values()], tombstones };
    }
    // Each surviving incarnation is consumed once. The remaining entries were
    // omitted from the replacement and become tombstones in their original order.
    const replacement = mutation.entries.map((entry, ordinal) => {
        if (!entry.identity)
            return introduce(entry, ordinal);
        if (!members.delete(tavernLoreMemberKeyV1(entry.identity)))
            throw Error('TAVERN_LORE_MEMBER_TARGET_MISSING');
        return { ...entry, identity: entry.identity };
    });
    for (const member of members.values())
        tombstones.push({ identity: member.identity, eventRef });
    return { ...data, members: replacement, tombstones };
}
/** V1 edits continue to identify their original entry. A later entry with the
 * same numeric UID cannot inherit or receive those historical field edits. */
export function applyTavernLoreMemberFieldsV1(data, identity, fields) {
    const key = tavernLoreMemberKeyV1(identity);
    let found = false;
    const members = data.members.map(member => {
        if (tavernLoreMemberKeyV1(member.identity) !== key)
            return member;
        found = true;
        return { ...member, displayIndex: fields.displayIndex ?? member.displayIndex,
            rawEntry: materializeTavernLoreEntryFieldsV1(member.rawEntry, fields) };
    });
    if (!found)
        throw Error('TAVERN_LORE_MEMBER_TARGET_MISSING');
    return { ...data, members };
}
/** Fold the actual frozen ancestor layers and local publication sequence over
 * the unchanged original archive. No ancestor's mutable head is consulted. */
export function foldTavernLorePublishedMembershipV2(source, rows, legacy, includeUnchanged = false) {
    if (!includeUnchanged && !rows.some(row => 'mutation' in row.request))
        return undefined;
    let data = originalTavernLoreMembershipFromSourceV1(source);
    for (const entry of legacy?.entries ?? [])
        data = applyTavernLoreMemberFieldsV1(data, { kind: 'original', rawEntryPointer: entry.rawEntryPointer, rawEntrySha256: entry.rawEntrySha256 }, entry.fields);
    for (const { request, eventRef } of rows) {
        if (!('mutation' in request)) {
            data = applyTavernLoreMemberFieldsV1(data, { kind: 'original', rawEntryPointer: request.rawEntryPointer,
                rawEntrySha256: request.rawEntrySha256 }, request.fields);
            continue;
        }
        const mutation = request.mutation;
        if (mutation.kind === 'fields') {
            validateTavernLoreCurrentNativeFieldsV1(mutation.fields);
            data = applyTavernLoreMemberFieldsV1(data, mutation.target, mutation.fields);
            continue;
        }
        if (mutation.kind === 'append' || mutation.kind === 'replace') {
            const uids = new Set(mutation.kind === 'append' ? data.members.map(member => member.uid) : []), identities = new Set();
            for (const entry of mutation.entries) {
                if (uids.has(entry.uid))
                    throw Error('TAVERN_LORE_MEMBER_UID_CONFLICT');
                uids.add(entry.uid);
                if ('identity' in entry && entry.identity) {
                    const key = tavernLoreMemberKeyV1(entry.identity);
                    if (identities.has(key))
                        throw Error('TAVERN_LORE_MEMBER_IDENTITY_CONFLICT');
                    identities.add(key);
                }
            }
        }
        data = applyTavernLoreMembershipMutationV1(data, mutation, eventRef);
    }
    return data;
}
