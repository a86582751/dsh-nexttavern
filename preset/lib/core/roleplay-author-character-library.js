// Generated from runtime/alpha3/src/core/roleplay-author-character-library.ts; edit the TypeScript source.
/** Process-local attachment DATA rebuilt from the canonical directory and its
 * actual published owners. Source, book bodies and execution state stay out. */
import { randomUUID } from 'node:crypto';
import { freezeAuthorWorldbookDataV1, sameAuthorWorldbookRefV1 } from './roleplay-author-worldbook-journal.js';
function sameDescriptor(left, right) {
    const a = left.locator, b = right.locator;
    return left.characterId === right.characterId && left.name === right.name && left.avatar === right.avatar
        && left.ordinal === right.ordinal && a.ownerSessionId === b.ownerSessionId
        && a.sourceRecordSessionId === b.sourceRecordSessionId && a.importId === b.importId
        && a.transactionId === b.transactionId && a.bookPointer === b.bookPointer;
}
function sameRegex(left, right) {
    return left === right || left.identitySha256 === right.identitySha256
        && left.revision === right.revision && left.headRef.exists === right.headRef.exists
        && sameAuthorWorldbookRefV1(left.headRef, right.headRef);
}
export function createRoleplayAuthorCharacterLibraryV1(deps) {
    const lifetime = randomUUID(), dirtyBindings = new Set();
    let entries = new Map(), dirtySources = new Set(), checkedOwners = new Set(), checkingOwners, descriptors = [], directoryDirty = true, catalogDirty = true, sequence = 0, packet, catalog, preparing;
    const bindingKey = (owner) => owner.characterId + '\u0000' + (owner.sourceBranchId ?? '');
    const dirty = () => directoryDirty || catalogDirty || dirtySources.size > 0 || dirtyBindings.size > 0;
    function dirtyDirectory() { directoryDirty = true; }
    function dirtySource(ownerSessionId) { dirtySources.add(ownerSessionId); }
    function activePointerChanged(ownerSessionId) {
        // An unavailable earlier candidate can reclaim its alias after rollback.
        // A candidate shadowed by earlier entries cannot affect the current packet.
        if (checkedOwners.has(ownerSessionId) || checkingOwners?.has(ownerSessionId))
            dirtySource(ownerSessionId);
    }
    function dirtyWorldbooks(address) {
        const profileId = address.kind === 'book' ? address.address.profileId : address.profileId;
        if (profileId !== deps.profileId)
            return;
        if (address.kind === 'bindings') {
            if (address.owner.kind === 'character')
                dirtyBindings.add(bindingKey(address.owner));
        }
        else
            catalogDirty = true;
    }
    function current(value) {
        return value === packet && !dirty() && deps.profileCurrent();
    }
    function capture() {
        if (!packet || !current(packet))
            throw Error('AUTHOR_CHARACTER_LIBRARY_NOT_READY');
        return packet;
    }
    async function readEntry(descriptor, previous) {
        const actual = await deps.captureEntry(descriptor);
        if (!actual)
            return;
        if (!actual.current())
            throw Error('AUTHOR_CHARACTER_LIBRARY_CHANGED');
        const binding = deps.captureBindings(actual.registration.characterBinding);
        if (previous && sameDescriptor(previous.descriptor, descriptor) && previous.registration.sha256 === actual.registration.sha256
            && sameRegex(previous.regex, actual.regex) && sameAuthorWorldbookRefV1(previous.binding.head, binding.head))
            return previous;
        return freezeAuthorWorldbookDataV1({ descriptor, registration: actual.registration, regex: actual.regex, binding });
    }
    async function refreshNamedEntries() {
        if (directoryDirty) {
            directoryDirty = false;
            try {
                await deps.readyDirectory();
                descriptors = deps.characters();
            }
            catch (error) {
                directoryDirty = true;
                throw error;
            }
        }
        const changed = dirtySources, next = new Map(), aliases = new Set(), checked = new Set();
        checkingOwners = checked;
        dirtySources = new Set();
        try {
            for (const descriptor of descriptors) {
                const name = descriptor.name.toLowerCase(), avatar = descriptor.avatar?.toLowerCase();
                // Named helpers resolve the first available name or avatar in directory order.
                // Claim both only after capture succeeds so a missing source still falls through.
                if (aliases.has(name) && (avatar === undefined || aliases.has(avatar)))
                    continue;
                const owner = descriptor.locator.ownerSessionId, previous = entries.get(owner);
                checked.add(owner);
                const entry = previous && !changed.has(owner) && sameDescriptor(previous.descriptor, descriptor)
                    ? previous : await readEntry(descriptor, previous);
                if (!entry)
                    continue;
                next.set(owner, entry);
                aliases.add(name);
                if (avatar !== undefined)
                    aliases.add(avatar);
            }
            entries = next;
            checkedOwners = checked;
        }
        catch (error) {
            for (const owner of changed)
                dirtySources.add(owner);
            directoryDirty = true;
            throw error;
        }
        finally {
            checkingOwners = undefined;
        }
    }
    async function refresh() {
        while (dirty()) {
            if (!deps.profileCurrent())
                throw Error('AUTHOR_CHARACTER_LIBRARY_CHANGED');
            if (directoryDirty || dirtySources.size)
                await refreshNamedEntries();
            for (const key of [...dirtyBindings]) {
                dirtyBindings.delete(key);
                for (const [owner, entry] of entries)
                    if (bindingKey(entry.registration.characterBinding) === key) {
                        try {
                            const binding = deps.captureBindings(entry.registration.characterBinding);
                            if (!sameAuthorWorldbookRefV1(entry.binding.head, binding.head))
                                entries.set(owner, freezeAuthorWorldbookDataV1({ ...entry, binding }));
                        }
                        catch (error) {
                            dirtyBindings.add(key);
                            throw error;
                        }
                    }
            }
            if (catalogDirty) {
                catalogDirty = false;
                try {
                    const actual = deps.captureCatalog();
                    if (!catalog || !sameAuthorWorldbookRefV1(catalog.head, actual.head))
                        catalog = freezeAuthorWorldbookDataV1({ head: actual.head, revision: actual.revision,
                            names: actual.books.map(book => ({ bookId: book.address.bookId, name: book.name })) });
                }
                catch (error) {
                    catalogDirty = true;
                    throw error;
                }
            }
        }
        if (!deps.profileCurrent())
            throw Error('AUTHOR_CHARACTER_LIBRARY_CHANGED');
        const ordered = [...entries.values()];
        const previous = packet;
        const unchangedEntries = previous?.entries.length === ordered.length
            && previous.entries.every((entry, index) => entry === ordered[index]);
        if (unchangedEntries && previous.catalog === catalog)
            return;
        const epoch = lifetime + ':' + (++sequence);
        packet = freezeAuthorWorldbookDataV1({ profileId: deps.profileId, epoch,
            entriesEpoch: unchangedEntries ? previous.entriesEpoch : epoch,
            entries: unchangedEntries ? previous.entries : ordered, catalog: catalog });
    }
    async function prepare() {
        if (preparing)
            return preparing;
        if (packet && !dirty()) {
            if (!deps.profileCurrent())
                throw Error('AUTHOR_CHARACTER_LIBRARY_CHANGED');
            return;
        }
        const work = refresh();
        preparing = work;
        try {
            await work;
        }
        finally {
            if (preparing === work)
                preparing = undefined;
        }
    }
    function resolve(name, value = capture()) {
        const key = name.toLowerCase();
        return value.entries.find(entry => entry.descriptor.name.toLowerCase() === key
            || entry.descriptor.avatar?.toLowerCase() === key);
    }
    return { ready: prepare, prepare, capture, current, resolve, dirtyDirectory, dirtySource, activePointerChanged, dirtyWorldbooks };
}
