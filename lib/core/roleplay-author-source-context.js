// Generated from runtime/alpha3/src/core/roleplay-author-source-context.ts; edit the TypeScript source.
/** Source registers its character and primary book once. Current consumers
 * capture the real binding/content owners, while frozen consumers keep refs. */
import { randomUUID } from 'node:crypto';
import { authorNativeCharacterAvatar } from './author-native-origin.js';
import { recordSha256 } from './roleplay-data.js';
import { withTavernLock } from './tavern-task-support.js';
import { readAuthorProfileIdentityV1 } from './roleplay-author-profile.js';
import { resolveAuthorWorldbookBindingsV1 } from './roleplay-author-worldbook-bindings.js';
import { freezeAuthorWorldbookDataV1 } from './roleplay-author-worldbook-journal.js';
import { tavernLoreEditIdentityV1 } from './roleplay-tavern-lore-edits-data.js';
import { compileAuthorWorldbookV1, composeAuthorWorldbooksV1 } from './tavern-lore-compiler.mjs';
const sourceLocator = (source) => ({
    ownerSessionId: source.sessionId, sourceRecordSessionId: source.sourceRecordSessionId,
    importId: source.original.activePointer.importId, transactionId: source.original.activePointer.transactionId,
    bookPointer: source.original.primary.bookPointer
});
const registrationKey = (profileId, locator) => 'author-source-context-v1-' + recordSha256({ profileId, locator });
const characterOrigin = (locator) => ({ sourceRecordSessionId: locator.sourceRecordSessionId,
    importId: locator.importId, transactionId: locator.transactionId });
function sameCharacterLocator(left, right) {
    return left.ownerSessionId === right.ownerSessionId && left.sourceRecordSessionId === right.sourceRecordSessionId
        && left.importId === right.importId && left.transactionId === right.transactionId && left.bookPointer === right.bookPointer;
}
function matchesCharacterRegistration(entry, registration) {
    return entry?.characterId === registration.characterId && sameCharacterLocator(entry.locator, registration.locator);
}
function characterAliases(captured) {
    const data = captured.contributionInput.rawDecoded.data;
    return { name: String(data.name), ...typeof data.avatar === 'string' ? { avatar: data.avatar } : {} };
}
const characterIdentityPrefix = 'author-character-v1-';
const characterKey = (profileId, locator) => characterIdentityPrefix + recordSha256({ profileId, ...characterOrigin(locator) });
const characterMetadataKey = (locator) => `${locator.ownerSessionId}__author-character-source-metadata-v1-${locator.importId}`;
const registrationRef = (key, row) => ({ key, sha256: row.sha256 });
function regexBaseExtensions(value) {
    if (value === undefined)
        return undefined;
    const isRecord = (input) => !!input && typeof input === 'object' && !Array.isArray(input);
    if (!isRecord(value))
        return null;
    // The real overlay accepts fields on an absent or object extension. Keep
    // those distinctions without retaining unrelated extension contents.
    return Object.fromEntries(Object.entries(value).flatMap(([key, entry]) => key === 'regex_scripts' ? [[key, entry]] : isRecord(entry) ? [] : [[key, null]]));
}
export function createAuthorCharacterSourceMetadataV1(locator, normalizedSha256, original, extensions) {
    const identity = tavernLoreEditIdentityV1({ sessionId: locator.ownerSessionId, sourceRecordSessionId: locator.sourceRecordSessionId,
        importId: locator.importId, transactionId: locator.transactionId, bookPointer: locator.bookPointer,
        rawSha256: original.rawSha256, documentSha256: original.documentSha256, bookSha256: original.bookSha256 });
    const base = regexBaseExtensions(extensions);
    return freezeAuthorWorldbookDataV1({ schemaVersion: 1, encoding: 'author-character-source-metadata-v1', normalizedSha256, identity,
        ...base === undefined ? {} : { regexBaseExtensions: base } });
}
const materializedBooks = new WeakMap();
/** Owner DATA is already immutable. Reuse unchanged entry objects in each
 * required complete book output without a second wire-format round trip. */
export function materializeAuthorWorldbookCaptureV1(book) {
    let result = materializedBooks.get(book);
    if (result)
        return result;
    const entries = [...book.membership.members].sort((left, right) => left.displayIndex - right.displayIndex)
        .map((member, index) => {
        const extensions = member.rawEntry.extensions, rawDisplay = extensions && typeof extensions === 'object' && !Array.isArray(extensions) ? extensions.display_index : undefined, displayChanged = (rawDisplay ?? index) !== member.displayIndex;
        if (Object.hasOwn(member.rawEntry, 'id') && !displayChanged)
            return member.rawEntry;
        return { ...member.rawEntry, ...Object.hasOwn(member.rawEntry, 'id') ? {} : { id: member.uid },
            ...displayChanged ? { extensions: { ...extensions, display_index: member.displayIndex } } : {} };
    });
    result = freezeAuthorWorldbookDataV1({ ...book.bookData, name: book.name, entries });
    materializedBooks.set(book, result);
    return result;
}
export function createRoleplayAuthorContextV1(deps) {
    const { profile, catalog, bindings, table } = deps, parsed = new WeakSet();
    const currentCaptures = new Map();
    const compilations = new WeakMap();
    const mvuBookData = new WeakMap();
    const extensionKey = 'author-extension-namespaces-v1-' + profile.profileId;
    const characterDirectoryKey = 'author-character-directory-v1-' + profile.profileId;
    // Only the current profile directory needs an index. Keep its source
    // alive with the index so a GC between two Reader switches does not evict it.
    let characterOwners;
    let characterDirectoryReady, characterDirectoryWriting;
    const profileCurrent = () => readAuthorProfileIdentityV1(table)?.profileId === profile.profileId;
    function readRegistration(locator) {
        const key = registrationKey(profile.profileId, locator), raw = table.get(key);
        if (raw === undefined)
            return;
        const row = raw;
        if (!parsed.has(row)) {
            const { sha256, ...body } = row;
            if (row.schemaVersion !== 1 || row.encoding !== 'author-source-context-registration-v1'
                || row.profileId !== profile.profileId || recordSha256(row.locator) !== recordSha256(locator)
                || !row.characterId || row.characterBinding.characterId !== row.characterId || recordSha256(body) !== sha256)
                throw Error('AUTHOR_SOURCE_CONTEXT_INVALID');
            parsed.add(row);
        }
        return { registration: row, ref: registrationRef(key, row) };
    }
    async function putExact(key, value, current, replace = false) {
        if (!profileCurrent() || !current())
            throw Error('AUTHOR_SOURCE_CONTEXT_CHANGED');
        const previous = table.get(key), expectedSha256 = recordSha256(value);
        if (previous !== undefined) {
            if (recordSha256(previous) === expectedSha256)
                return;
            if (!replace)
                throw Error('AUTHOR_SOURCE_CONTEXT_CONFLICT');
        }
        try {
            await table.put(key, value);
        }
        catch (error) {
            if (recordSha256(table.get(key)) !== expectedSha256)
                throw error;
            return;
        }
        if (recordSha256(table.get(key)) !== expectedSha256)
            throw Error('AUTHOR_SOURCE_CONTEXT_WRITE_UNKNOWN');
    }
    function readCharacterDirectory() {
        const row = table.get(characterDirectoryKey);
        if (row === undefined)
            return;
        if (!parsed.has(row)) {
            if (row.schemaVersion !== 1 || row.encoding !== 'author-character-directory-v1' || row.profileId !== profile.profileId
                || !Array.isArray(row.entries) || !Number.isSafeInteger(row.nextOrdinal) || row.nextOrdinal < 0)
                throw Error('AUTHOR_CHARACTER_DIRECTORY_INVALID');
            freezeAuthorWorldbookDataV1(row);
            parsed.add(row);
        }
        return row;
    }
    async function initializeCharacterDirectory(current) {
        if (!profileCurrent() || !current())
            throw Error('AUTHOR_SOURCE_CONTEXT_CHANGED');
        // A dirty named reader can arrive before the directory write is visible.
        // Wait for the same FIFO to settle before reusing its initialization.
        if (characterDirectoryWriting) {
            do {
                await characterDirectoryWriting;
            } while (characterDirectoryWriting);
            if (!profileCurrent() || !current())
                throw Error('AUTHOR_SOURCE_CONTEXT_CHANGED');
        }
        if (characterDirectoryReady)
            return characterDirectoryReady;
        const ready = withTavernLock(table, characterDirectoryKey, async () => {
            if (!profileCurrent() || !current())
                throw Error('AUTHOR_SOURCE_CONTEXT_CHANGED');
            const previous = readCharacterDirectory(), knownIdentities = new Set(), byOwner = new Map(previous?.entries.map(entry => [entry.locator.ownerSessionId, entry]));
            let nextOrdinal = previous?.nextOrdinal ?? 0;
            for (const entry of byOwner.values())
                knownIdentities.add(characterKey(profile.profileId, entry.locator));
            // A crash can leave a registration without its directory entry. One identity
            // covers the original import and every fork that shares its character.
            // An existing candidate keeps its ordinal even while its Source is unavailable.
            for (const key of deps.characterIdentityKeys?.(characterIdentityPrefix) ?? []) {
                if (knownIdentities.has(key))
                    continue;
                const identity = table.get(key);
                if (identity?.encoding !== 'author-character-identity-v1' || identity.profileId !== profile.profileId)
                    continue;
                const locator = { ...identity.origin, ownerSessionId: identity.origin.sourceRecordSessionId, bookPointer: '/data/character_book' };
                const registration = readRegistration(locator)?.registration;
                if (!registration || identity.characterId !== registration.characterId)
                    continue;
                const data = deps.readCharacterSource?.(locator);
                if (!data)
                    continue;
                if (data.metadata) {
                    const live = () => current() && deps.characterSourceCurrent?.(locator) !== false;
                    await recoverCharacterMetadata(registration, data.metadata, live);
                    // A reimport can win while compact metadata is being published.
                    if (!live())
                        continue;
                }
                byOwner.set(locator.ownerSessionId, { characterId: registration.characterId, name: data.name,
                    ...data.avatar !== undefined ? { avatar: data.avatar } : {}, locator, origin: characterOrigin(locator),
                    ordinal: byOwner.get(locator.ownerSessionId)?.ordinal ?? nextOrdinal++ });
            }
            const entries = [...byOwner.values()].sort((left, right) => left.ordinal - right.ordinal);
            if (previous && entries.length === previous.entries.length && entries.every((entry, i) => entry === previous.entries[i]))
                return;
            const directory = freezeAuthorWorldbookDataV1({ schemaVersion: 1, encoding: 'author-character-directory-v1',
                profileId: profile.profileId, nextOrdinal, entries });
            // The same profile lock owns cold replacement and incremental upserts.
            deps.characterDirectoryChanging?.();
            await putExact(characterDirectoryKey, directory, current, true);
        });
        characterDirectoryReady = ready;
        try {
            await ready;
        }
        catch (error) {
            if (characterDirectoryReady === ready)
                characterDirectoryReady = undefined;
            throw error;
        }
    }
    function characterCandidates() {
        return characterIndex()?.candidates ?? [];
    }
    const characterCurrent = (entry) => deps.characterSourceCurrent?.(entry.locator) !== false;
    function characters() {
        return characterCandidates().filter(characterCurrent);
    }
    function characterIndex() {
        const directory = readCharacterDirectory();
        if (!directory) {
            characterOwners = undefined;
            return;
        }
        if (characterOwners?.directory !== directory) {
            // Keep stored aliases intact. Project the browser's identifier before
            // the library selects the first available name or avatar in order.
            const byOwner = new Map();
            const candidates = directory.entries.map(entry => {
                const avatar = authorNativeCharacterAvatar(entry.avatar, entry.locator.importId);
                const candidate = avatar === entry.avatar ? entry : Object.freeze({ ...entry, avatar });
                byOwner.set(entry.locator.ownerSessionId, candidate);
                return candidate;
            });
            characterOwners = { directory, byOwner, candidates: Object.freeze(candidates) };
        }
        return characterOwners;
    }
    function hasCharacterRegistration(registration) {
        const locator = registration.locator;
        if (locator.ownerSessionId !== locator.sourceRecordSessionId)
            return true;
        return matchesCharacterRegistration(characterIndex()?.byOwner.get(locator.ownerSessionId), registration);
    }
    function readCharacterMetadata(locator, normalizedSha256) {
        if (locator.ownerSessionId !== locator.sourceRecordSessionId)
            return;
        const row = table.get(characterMetadataKey(locator));
        if (row?.schemaVersion !== 1 || row.encoding !== 'author-character-source-metadata-v1'
            || row.normalizedSha256 !== normalizedSha256)
            return;
        const { identity } = row;
        if (identity?.sessionId !== locator.ownerSessionId || identity.sourceRecordSessionId !== locator.sourceRecordSessionId
            || identity.importId !== locator.importId || identity.transactionId !== locator.transactionId
            || identity.bookPointer !== locator.bookPointer)
            return;
        return row;
    }
    async function writeCharacterMetadata(locator, metadata, current) {
        const key = characterMetadataKey(locator);
        await withTavernLock(table, key, async () => {
            if (readCharacterMetadata(locator, metadata.normalizedSha256))
                return;
            await putExact(key, metadata, current);
        });
    }
    async function recoverCharacterMetadata(registration, metadata, current) {
        const { locator } = registration;
        // Compatibility reads already have their result. Until this optional
        // publication succeeds, another cold reader can use the original Source.
        try {
            await deps.withLegacyCharacterSource?.(locator.ownerSessionId, () => writeCharacterMetadata(locator, metadata, () => current() && readRegistration(locator)?.registration.sha256 === registration.sha256));
        }
        catch { }
    }
    async function captureCharacterMetadata(registration, normalizedSha256, current, readLegacy) {
        const saved = readCharacterMetadata(registration.locator, normalizedSha256);
        if (saved)
            return saved;
        const restored = readLegacy();
        if (restored)
            await recoverCharacterMetadata(registration, restored, current);
        return restored;
    }
    async function publishCharacterMetadata(captured, current) {
        const { source } = captured, { original } = source, locator = sourceLocator(source);
        if (locator.ownerSessionId !== locator.sourceRecordSessionId || source.inheritance || source.legacyInheritance
            || readCharacterMetadata(locator, original.normalizedSha256))
            return;
        const metadata = createAuthorCharacterSourceMetadataV1(locator, original.normalizedSha256, { rawSha256: original.rawSha256, documentSha256: original.documentSha256, bookSha256: original.primary.bookSha256 }, captured.contributionInput.rawDecoded.data.extensions);
        await writeCharacterMetadata(locator, metadata, current);
    }
    function resolveCharacter(name) {
        const key = name.toLowerCase();
        return characterCandidates().find(entry => (entry.name.toLowerCase() === key || entry.avatar?.toLowerCase() === key) && characterCurrent(entry));
    }
    /** The caller owns this captured Source and its registration. The directory
     * only indexes the canonical import owner; a fork keeps its own Source. */
    async function refreshCharacter(captured, registration, current) {
        const locator = registration.locator;
        if (locator.ownerSessionId !== locator.sourceRecordSessionId)
            return;
        const data = characterAliases(captured);
        const upsert = withTavernLock(table, characterDirectoryKey, async () => {
            try {
                if (!profileCurrent() || !current())
                    throw Error('AUTHOR_SOURCE_CONTEXT_CHANGED');
                const previous = readCharacterDirectory(), { name, avatar } = data, stored = previous?.entries ?? [], nextOrdinal = previous?.nextOrdinal ?? 0, index = stored.findIndex(entry => entry.locator.ownerSessionId === locator.ownerSessionId), existing = stored[index];
                // Source recapture and metadata edits commonly keep these aliases. Only
                // the changed descriptor should rewrite the profile's complete index.
                if (matchesCharacterRegistration(existing, registration) && existing.name === name && existing.avatar === avatar)
                    return;
                const entries = [...stored], entry = { characterId: registration.characterId, name,
                    ...avatar !== undefined ? { avatar } : {}, locator, origin: characterOrigin(locator),
                    ordinal: existing?.ordinal ?? nextOrdinal };
                if (index < 0)
                    entries.push(entry);
                else
                    entries[index] = entry;
                const directory = freezeAuthorWorldbookDataV1({ schemaVersion: 1, encoding: 'author-character-directory-v1',
                    profileId: profile.profileId, entries, nextOrdinal: nextOrdinal + (index < 0 ? 1 : 0) });
                deps.characterDirectoryChanging?.();
                await putExact(characterDirectoryKey, directory, current, true);
            }
            catch (error) {
                // Registration was published first. Let the next reader recover it
                // from the canonical records even if this Source is never reopened.
                characterDirectoryReady = undefined;
                deps.characterDirectoryChanging?.();
                throw error;
            }
        });
        const settled = upsert.catch(() => { }).finally(() => {
            if (characterDirectoryWriting === settled)
                characterDirectoryWriting = undefined;
        });
        characterDirectoryWriting = settled;
        await upsert;
    }
    async function characterIdentity(locator, current) {
        const key = characterKey(profile.profileId, locator);
        return withTavernLock(table, key, async () => {
            const previous = table.get(key);
            if (previous) {
                if (previous.schemaVersion !== 1 || previous.encoding !== 'author-character-identity-v1'
                    || previous.profileId !== profile.profileId || !previous.characterId
                    || recordSha256(previous.origin) !== recordSha256(characterOrigin(locator)))
                    throw Error('AUTHOR_CHARACTER_IDENTITY_INVALID');
                return previous.characterId;
            }
            const value = { schemaVersion: 1, encoding: 'author-character-identity-v1',
                profileId: profile.profileId, origin: characterOrigin(locator), characterId: randomUUID() };
            await putExact(key, value, current);
            return value.characterId;
        });
    }
    async function seedCharacterVariables(captured, locator, characterId, current) {
        const address = { schemaVersion: 1, profileId: profile.profileId, scope: 'character', characterId };
        if (deps.scopes.captureRoot(address).head)
            return;
        const extensions = captured.contributionInput.rawDecoded.data.extensions, helper = extensions?.tavern_helper, settings = Array.isArray(helper) ? Object.fromEntries(helper) : helper, raw = settings && typeof settings === 'object' ? settings.variables : undefined, values = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
        // The immutable import and stable character identity keep a partial seed's
        // input unchanged across Source recapture. An empty seed still owns a head.
        await deps.scopes.replace({ expectedRoot: { address, head: null }, operationId: characterId, values,
            cause: { schemaVersion: 1, encoding: 'author-character-variables-seed-v1', origin: characterOrigin(locator),
                importRecordRef: { ...captured.source.original.importRecordRef } } }, {
            owns: target => target.profileId === address.profileId && target.scope === 'character' && target.characterId === characterId,
            isCurrent: () => profileCurrent() && current()
        });
    }
    function registeredExtensions() {
        const row = table.get(extensionKey);
        if (row === undefined)
            return [];
        if (row.schemaVersion !== 1 || row.encoding !== 'author-extension-namespaces-v1' || row.profileId !== profile.profileId)
            throw Error('AUTHOR_EXTENSION_NAMESPACES_INVALID');
        return row.ids;
    }
    async function registerExtensions(ids, current) {
        return withTavernLock(table, extensionKey, async () => {
            const previous = registeredExtensions(), known = new Set(previous), added = ids.filter(id => id.length && !known.has(id));
            if (!added.length)
                return;
            if (!profileCurrent() || !current())
                throw Error('AUTHOR_SOURCE_CONTEXT_CHANGED');
            const value = { schemaVersion: 1, encoding: 'author-extension-namespaces-v1', profileId: profile.profileId,
                ids: [...new Set([...previous, ...added])] };
            try {
                await table.put(extensionKey, value);
            }
            catch (error) {
                if (recordSha256(table.get(extensionKey)) !== recordSha256(value))
                    throw error;
            }
            if (recordSha256(table.get(extensionKey)) !== recordSha256(value))
                throw Error('AUTHOR_SOURCE_CONTEXT_WRITE_UNKNOWN');
        });
    }
    /** The metadata journal already proved publication. This derived profile
     * registration uses its live Domain owner even after that Source retired. */
    function registerMetadataExtension(event, current) {
        if (event.request.mutation.kind !== 'extension-fields')
            return;
        return registerExtensions([event.request.mutation.extension], current);
    }
    function writerFor(current) {
        return { owns: owner => owner.kind === 'book' ? owner.address.profileId === profile.profileId : owner.profileId === profile.profileId,
            isCurrent: () => profileCurrent() && current() };
    }
    async function publishRegistration(locator, characterId, characterBinding, primaryBookId, adoption, additional, operationId, current) {
        const writer = writerFor(current), selection = { kind: 'character', primary: primaryBookId, additional };
        let bound;
        try {
            bound = await bindings.retryBindings(characterBinding, operationId, writer);
        }
        catch (error) {
            if (!(error instanceof Error) || error.message !== 'AUTHOR_WORLDBOOK_OPERATION_NOT_RECORDED')
                throw error;
            bound = await bindings.bindBooks(bindings.captureBindings(characterBinding), selection, operationId, writer);
        }
        if (!bound.bindings.head)
            throw Error('AUTHOR_SOURCE_CONTEXT_BINDING_UNCONFIRMED');
        const body = { schemaVersion: 1, encoding: 'author-source-context-registration-v1',
            profileId: profile.profileId, locator, characterId, characterBinding, primaryBookId, adoption, binding: bound.bindings.head }, row = freezeAuthorWorldbookDataV1({ ...body, sha256: recordSha256(body) }), key = registrationKey(profile.profileId, locator);
        await putExact(key, row, current);
        return readRegistration(locator);
    }
    /** Core holds the real Source FIFO. An unfinished adoption must finish this
     * registration before any old editor or current material can proceed. */
    async function ensureSource(captured, current, sourceCurrent = () => deps.current(captured.source)) {
        const source = captured.source, locator = sourceLocator(source), existing = readRegistration(locator);
        const live = () => current() && sourceCurrent();
        await publishCharacterMetadata(captured, live);
        if (existing) {
            await refreshCharacter(captured, existing.registration, live);
            return existing;
        }
        await registerExtensions(Object.keys(captured.contributionInput.rawDecoded.data.extensions ?? {}), live);
        const characterId = await characterIdentity(locator, live);
        await seedCharacterVariables(captured, locator, characterId, live);
        const characterBinding = { kind: 'character', characterId,
            ...source.sessionId !== source.sourceRecordSessionId || source.inheritance ? { sourceBranchId: source.sessionId } : {} }, seed = deps.captureImportSeed(captured), operationId = 'author-source-adopt-' + recordSha256(locator);
        const adopted = seed ? await catalog.adoptImportedBook({ ...seed, locator }, operationId, writerFor(live)) : undefined;
        const installed = await publishRegistration(locator, characterId, characterBinding, adopted && !adopted.deleted ? adopted.book.address.bookId : null, adopted?.registration ?? null, [], operationId, live);
        await refreshCharacter(captured, installed.registration, live);
        return installed;
    }
    function captureBindings(source) {
        const stored = readRegistration(sourceLocator(source));
        if (!stored)
            throw Error('AUTHOR_SOURCE_CONTEXT_NOT_READY');
        const { registration } = stored, profileBinding = bindings.captureBindings({ kind: 'profile', profileId: profile.profileId }), characterBinding = bindings.captureBindings(registration.characterBinding), chatBinding = bindings.captureBindings({ kind: 'chat', namespace: deps.namespace(source) }), ordered = [profileBinding, characterBinding, chatBinding];
        return { registration, registrationRef: stored.ref, bindings: ordered };
    }
    function capture(source) {
        const basis = captureBindings(source), { registration, bindings: ordered } = basis, previous = currentCaptures.get(source.sessionId), resolved = previous && previous.registration.sha256 === registration.sha256
            && ordered.every((binding, index) => binding === previous.bindings[index]) ? previous : resolveAuthorWorldbookBindingsV1(ordered), books = resolved.bookIds.flatMap(bookId => {
            try {
                return [catalog.captureBook(bookId)];
            }
            catch (error) {
                if (error instanceof Error && error.message === 'AUTHOR_WORLDBOOK_NOT_FOUND')
                    return [];
                throw error;
            }
        }), selection = ordered[1].selection;
        if (selection.kind !== 'character')
            throw Error('AUTHOR_SOURCE_CONTEXT_BINDING_INVALID');
        const primary = selection.primary === null ? undefined : books.find(book => book.address.bookId === selection.primary);
        if (previous && previous.registration.sha256 === registration.sha256
            && ordered.every((binding, index) => binding === previous.bindings[index])
            && books.length === previous.books.length && books.every((book, index) => book === previous.books[index]))
            return previous;
        const result = freezeAuthorWorldbookDataV1({ registration, registrationRef: basis.registrationRef,
            bindings: ordered, books, bookIds: resolved.bookIds, provenance: resolved.provenance, primary });
        currentCaptures.set(source.sessionId, result);
        return result;
    }
    function captureCompilation(source) {
        const context = capture(source), previous = compilations.get(context);
        if (previous?.sourceSha256 === source.sourceSha256)
            return { context, compilation: previous.compilation };
        const original = source.original, primary = original.primary, consumerSource = { schemaVersion: 1,
            encoding: 'st-character-book-source-reference-v1', ownerSessionId: source.sessionId,
            sourceRecordSessionId: source.sourceRecordSessionId, importId: original.activePointer.importId,
            rawSourceSha256: original.rawSha256, importRecordSha256: original.importRecordRef.sha256,
            sourceSnapshotSha256: source.sourceSha256, documentSha256: original.documentSha256,
            bookPointer: primary.bookPointer, bookValueSha256: primary.bookSha256,
            sourceFormat: original.decodedFormat === 'json-nexttavern-v1' ? 'nexttavern-character-book'
                : original.decodedFormat.endsWith('v3') ? 'ccv3-character-book' : 'ccv2-character-book',
            ...source.inheritance ? { inheritance: source.inheritance } : {},
            ...source.legacyInheritance ? { legacyInheritance: source.legacyInheritance } : {},
            ...primary.binding === 'proven-absence' ? { bookPresence: 'proven-absence', absenceProof: primary.absenceProof } : {} }, plans = previous?.plans ?? context.books.map(compileAuthorWorldbookV1), compilation = composeAuthorWorldbooksV1(consumerSource, context.bindings, plans);
        compilations.set(context, { sourceSha256: source.sourceSha256, plans, compilation });
        return { context, compilation };
    }
    function captureAuthorData(captured) {
        const context = capture(captured.source);
        let data = mvuBookData.get(context);
        if (data)
            return { captured, ...data };
        const primaryBookId = context.primary?.address.bookId ?? null, firstBindings = new Map(context.provenance.toReversed().map(row => [row.bookId, row.binding.owner])), books = context.books.map(book => {
            const owner = firstBindings.get(book.address.bookId);
            return { book, binding: book.address.bookId === primaryBookId ? 'primary'
                    : owner.kind === 'profile' ? 'global' : owner.kind === 'chat' ? 'chat' : 'additional' };
        }), effectiveLore = freezeAuthorWorldbookDataV1({ schemaVersion: 1,
            encoding: 'native-mvu-effective-lore-source-v1', kind: 'catalog-collection',
            originalDocumentSha256: captured.source.original.documentSha256, profileId: profile.profileId, primaryBookId,
            books: books.map(({ book, binding }) => ({ bookId: book.address.bookId, metadataRef: book.metadata, contentRef: book.content, binding })),
            bindings: context.bindings });
        data = { book: context.primary ? materializeAuthorWorldbookCaptureV1(context.primary) : undefined, books, effectiveLore };
        mvuBookData.set(context, data);
        return { captured, ...data };
    }
    function resolveFrozenBook(ref) {
        return catalog.resolveBookRefs(ref.bookId, ref.contentRef, ref.metadataRef);
    }
    function forkBookId(prepared, parentBookId) {
        const parent = prepared.authorContextForkV1?.primary;
        if (!parent || parent.bookId !== parentBookId)
            return parentBookId;
        if (parent.descriptor.origin.kind !== 'adopted-import' && parent.descriptor.origin.kind !== 'fork-copy')
            return parentBookId;
        const original = prepared.originalBinding, stored = readRegistration({ ownerSessionId: prepared.childSessionId,
            sourceRecordSessionId: original.sourceRecordSessionId, importId: original.importId,
            transactionId: original.transactionId, bookPointer: '/data/character_book' });
        if (!stored?.registration.primaryBookId)
            throw Error('AUTHOR_SOURCE_CONTEXT_FORK_BOOK_UNAVAILABLE');
        return stored.registration.primaryBookId;
    }
    function freezeFork(source) {
        const context = capture(source), character = context.bindings[1].selection, chat = context.bindings[2].selection, primary = context.primary, catalogue = catalog.captureCatalog();
        if (character.kind !== 'character' || chat.kind !== 'chat')
            throw Error('AUTHOR_SOURCE_CONTEXT_BINDING_INVALID');
        return freezeAuthorWorldbookDataV1({ schemaVersion: 1, encoding: 'author-context-fork-v1',
            characterId: context.registration.characterId, primary: primary ? { bookId: primary.address.bookId,
                metadataRef: primary.metadata, contentRef: primary.content,
                descriptor: catalogue.books.find(book => book.address.bookId === primary.address.bookId) } : null,
            additional: character.additional, chatBookId: chat.bookId });
    }
    async function installFork(input, operationId, current) {
        const locator = { ownerSessionId: input.childSessionId,
            sourceRecordSessionId: input.sourceRecordSessionId, importId: input.importId,
            transactionId: input.transactionId, bookPointer: input.bookPointer }, existing = readRegistration(locator);
        if (existing)
            return existing;
        const { frozen } = input, parent = frozen.primary, isolated = parent?.descriptor.origin.kind === 'adopted-import' || parent?.descriptor.origin.kind === 'fork-copy', adopted = parent && isolated ? await catalog.adoptImportedBook({ name: parent.descriptor.name, locator,
            seed: { kind: 'fork', parent: parent.descriptor, content: parent.contentRef } }, operationId, writerFor(current)) : undefined, primary = adopted ? adopted.deleted ? null : adopted.book.address.bookId : parent?.bookId ?? null, characterBinding = { kind: 'character',
            characterId: frozen.characterId, sourceBranchId: input.childSessionId };
        const writer = writerFor(current), chatOwner = { kind: 'chat', namespace: input.childNamespace }, chatOperation = 'author-source-chat-' + operationId;
        try {
            await bindings.retryBindings(chatOwner, chatOperation, writer);
        }
        catch (error) {
            if (!(error instanceof Error) || error.message !== 'AUTHOR_WORLDBOOK_OPERATION_NOT_RECORDED')
                throw error;
            await bindings.bindBooks(bindings.captureBindings(chatOwner), { kind: 'chat', bookId: frozen.chatBookId }, chatOperation, writer);
        }
        return publishRegistration(locator, frozen.characterId, characterBinding, primary, adopted?.registration ?? null, frozen.additional, operationId, current);
    }
    return { ensureSource, capture, captureBindings, captureCompilation, captureAuthorData, resolveFrozenBook, forkBookId, freezeFork, installFork,
        releaseSession: (sessionId) => { currentCaptures.delete(sessionId); },
        readyCharacters: (current) => initializeCharacterDirectory(current),
        characterCandidates, characters, resolveCharacter, refreshCharacter, hasCharacterRegistration,
        readCharacterMetadata, captureCharacterMetadata,
        registeredExtensions, registerExtensions, registerMetadataExtension,
        readRegisteredOrigin: readRegistration,
        readRegistration: (source) => readRegistration(sourceLocator(source)) };
}
