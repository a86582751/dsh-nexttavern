// Generated from runtime/alpha3/src/core/roleplay-author-worldbook-catalog.ts; edit the TypeScript source.
/** Profile book identities, unique names and the sole current content history
 * after an import's immutable membership cut has been adopted. */
import { randomUUID } from 'node:crypto';
import { recordSha256 } from './roleplay-data.js';
import { authorWorldbookCatalogDirectoryKeyV1, createAuthorWorldbookJournalV1, freezeAuthorWorldbookDataV1, sameAuthorWorldbookRefV1 } from './roleplay-author-worldbook-journal.js';
import { authorWorldbookBindingBookIdsV1 } from './roleplay-author-worldbook-bindings.js';
import { AUTHOR_WORLDBOOK_EVENT_PREFIX, AUTHOR_WORLDBOOK_HEAD_PREFIX, tavernSourcePreparedKeyV1 } from './roleplay-storage.js';
import { planAuthorCatalogWorldbookMutationV1, createdAuthorCatalogWorldbookEntriesV1 } from './roleplay-author-worldbook-planner.js';
import { allocateAuthorWorldbookUidV1, authorWorldbookHelperEntriesV1, authorWorldbookHelperCaptureV1 } from './roleplay-author-worldbook-data.js';
import { parseAuthorWorldbookFileV1 } from './roleplay-worldbook-file.js';
import { applyTavernLoreMembershipMutationV1, applyTavernLoreMemberFieldsV1, originalTavernLoreMembershipV1, tavernLoreMemberIdentitySha256V1 } from './roleplay-tavern-lore-membership.js';
import { nativeNamedWorldbookEntryToWireV1 } from './tavern-named-worldbook-data.js';
import { validateTavernLoreCurrentNativeFieldsV1 } from './tavern-lore-compiler.mjs';
const empty = () => originalTavernLoreMembershipV1([]);
function contentState(membership, bookData = {}, preparedEntries) {
    if (preparedEntries)
        authorWorldbookHelperEntriesV1(membership, preparedEntries);
    return { membership, bookData };
}
function applyContent(state, payload, ref) {
    if (payload.mutation.kind !== 'update-entries')
        return applyTavernLoreMembershipMutationV1(state, payload.mutation, ref);
    if (!payload.mutation.entries.length)
        return state;
    const replacements = new Map(payload.mutation.entries.map(member => [tavernLoreMemberIdentitySha256V1(member.identity), member]));
    return { ...state, members: state.members.map(member => replacements.get(tavernLoreMemberIdentitySha256V1(member.identity)) ?? member) };
}
function checkedName(name) {
    if (typeof name !== 'string' || !name.length)
        throw Error('AUTHOR_WORLDBOOK_NAME_REQUIRED');
    return name;
}
function originKey(locator) {
    const { ownerSessionId, sourceRecordSessionId, importId, transactionId, bookPointer } = locator;
    return recordSha256({ ownerSessionId, sourceRecordSessionId, importId, transactionId, bookPointer });
}
function importedName(name, bookId, names) {
    if (!names.has(name))
        return name;
    const suffix = bookId.replace(/-/g, '');
    for (let length = 8; length <= suffix.length; length += 4) {
        const candidate = `${name} (${suffix.slice(0, length)})`;
        if (!names.has(candidate))
            return candidate;
    }
    let ordinal = 1;
    while (names.has(`${name} (${suffix}-${ordinal})`))
        ordinal++;
    return `${name} (${suffix}-${ordinal})`;
}
export function createRoleplayAuthorWorldbookCatalogV1(deps) {
    if (!deps.completionWriter)
        throw Error('AUTHOR_WORLDBOOK_DOMAIN_OWNER_REQUIRED');
    const profileId = deps.profile.profileId, catalogOwner = { kind: 'catalog', profileId };
    const catalog = createAuthorWorldbookJournalV1(deps, catalogOwner, () => ({ books: new Map(), names: new Map(), deleted: new Map(), origins: new Map() }), (state, payload, ref) => {
        if (payload.kind === 'reuse-imported' || payload.kind === 'retire-adopted')
            return state;
        const books = new Map(state.books), names = new Map(state.names), existing = books.get(payload.bookId);
        if (payload.kind === 'delete') {
            if (!existing)
                throw Error('AUTHOR_WORLDBOOK_NOT_FOUND');
            books.delete(payload.bookId);
            names.delete(existing.name);
            const deleted = new Map(state.deleted);
            deleted.set(payload.bookId, existing);
            return { books, names, deleted, origins: state.origins };
        }
        const conflict = names.get(payload.name);
        if (conflict && conflict !== payload.bookId)
            throw Error('AUTHOR_WORLDBOOK_NAME_CONFLICT');
        let origins = state.origins;
        if (payload.kind === 'create' || payload.kind === 'import-file' || payload.kind === 'adopt-imported') {
            if (existing)
                throw Error('AUTHOR_WORLDBOOK_ID_CONFLICT');
            books.set(payload.bookId, { address: { profileId, bookId: payload.bookId }, name: payload.name, origin: payload.origin,
                initialContent: ref, metadata: ref });
            if (payload.kind === 'adopt-imported') {
                if (payload.origin.kind !== 'adopted-import')
                    throw Error('AUTHOR_WORLDBOOK_ORIGIN_INVALID');
                origins = new Map(origins).set(originKey(payload.origin.locator), payload.bookId);
            }
        }
        else {
            if (!existing)
                throw Error('AUTHOR_WORLDBOOK_NOT_FOUND');
            names.delete(existing.name);
            books.set(payload.bookId, { ...existing, name: payload.name, metadata: ref });
        }
        names.set(payload.name, payload.bookId);
        return { books, names, deleted: state.deleted, origins };
    }, undefined, deps.completionWriter, payload => payload.kind === 'retire-adopted' ? undefined : payload.bookId, payload => {
        const { kind } = payload;
        if (kind === 'create' || kind === 'import-file' || kind === 'adopt-imported') {
            const { bookId, name, origin } = payload;
            return { kind, bookId, name, origin };
        }
    });
    const contents = new Map();
    const captured = new Map();
    const descriptorReaders = new Map();
    let catalogData;
    function descriptor(bookId, includeDeleted = false) {
        const key = (includeDeleted ? 'retained:' : 'current:') + bookId;
        let read = descriptorReaders.get(key);
        if (!read) {
            read = () => {
                const state = catalog.capture().state;
                return state.books.get(bookId) ?? (includeDeleted ? state.deleted.get(bookId) : undefined);
            };
            // Repeated Source DATA refreshes consume the same selected fact. They
            // must not add another lasting identity subscription for this book.
            descriptorReaders.set(key, read);
        }
        const selected = deps.readSelectedData ? deps.readSelectedData(read) : read();
        if (!selected)
            throw Error('AUTHOR_WORLDBOOK_NOT_FOUND');
        return selected;
    }
    function makeContent(book, preparedEntries) {
        return createAuthorWorldbookJournalV1(deps, { kind: 'book', address: book.address }, () => {
            const event = catalog.eventAt(book.initialContent);
            const payload = event.payload;
            if ((payload.kind !== 'create' && payload.kind !== 'import-file' && payload.kind !== 'adopt-imported') || payload.bookId !== book.address.bookId)
                throw Error('AUTHOR_WORLDBOOK_HISTORY_INVALID');
            if (payload.kind === 'create')
                return contentState(applyContent(empty(), payload.content, book.initialContent));
            if (payload.kind === 'import-file') {
                const state = contentState(applyContent(empty(), payload.content, book.initialContent), payload.bookData, preparedEntries);
                preparedEntries = undefined;
                return state;
            }
            if (payload.seed.kind === 'membership')
                return contentState(payload.seed.membership, payload.seed.bookData);
            const parent = payload.seed.parent;
            if (parent.address.profileId !== profileId)
                throw Error('AUTHOR_WORLDBOOK_PROFILE_MISMATCH');
            return content(parent).resolve(sameAuthorWorldbookRefV1(payload.seed.content, parent.initialContent)
                ? null : payload.seed.content).state;
        }, (state, payload, ref) => contentState(applyContent(state.membership, payload, ref), state.bookData), async () => {
            // Content -> catalog remains the only lock order. An accepted deletion
            // finishes before this content owner can publish another revision.
            await catalog.finishPending();
            if (!catalog.capture().state.books.has(book.address.bookId))
                throw Error('AUTHOR_WORLDBOOK_NOT_FOUND');
        });
    }
    function content(book) {
        let result = contents.get(book.address.bookId);
        if (!result) {
            result = makeContent(book);
            contents.set(book.address.bookId, result);
        }
        return result;
    }
    function captureCatalog() {
        const current = catalog.capture();
        if (catalogData && sameAuthorWorldbookRefV1(catalogData.head, current.head))
            return catalogData.data;
        const data = freezeAuthorWorldbookDataV1({ schemaVersion: 1, authority: 'consumer-data-only',
            profileId, head: current.head, revision: current.revision, books: [...current.state.books.values()] });
        catalogData = { head: current.head, data };
        return data;
    }
    function captureBook(bookId) {
        const book = descriptor(bookId), state = content(book).capture(), contentRef = state.head ?? book.initialContent, previous = captured.get(bookId);
        if (previous && sameAuthorWorldbookRefV1(previous.content, contentRef)
            && sameAuthorWorldbookRefV1(previous.metadata, book.metadata))
            return previous;
        const result = freezeAuthorWorldbookDataV1({ schemaVersion: 1, authority: 'consumer-data-only',
            address: book.address, name: book.name, origin: book.origin, content: contentRef, metadata: book.metadata,
            revision: state.revision, ...state.state });
        captured.set(bookId, result);
        return result;
    }
    function readAfterCommit(read) {
        try {
            return { book: read() };
        }
        catch (error) {
            return { readError: { code: error instanceof Error ? error.message : 'AUTHOR_WORLDBOOK_READ_UNKNOWN' } };
        }
    }
    function resolveName(name) { return catalog.capture().state.names.get(name); }
    function resolveOrigin(locator) {
        return catalog.capture().state.origins.get(originKey(locator));
    }
    async function adoptImportedBook(actualSeed, operationId, writer) {
        const { ownerSessionId, sourceRecordSessionId, importId, transactionId, bookPointer } = actualSeed.locator;
        const locator = { ownerSessionId, sourceRecordSessionId, importId, transactionId, bookPointer };
        // This is import-owner registration, planned against current state inside
        // the catalog lock. CRUD callers continue supplying their expected heads.
        const result = await catalog.commit({ operationId, input: { kind: 'adopt-imported', locator }, plan: state => {
                const existing = state.origins.get(originKey(locator));
                if (existing)
                    return { kind: 'reuse-imported', bookId: existing };
                const originalName = checkedName(actualSeed.name), bookId = randomUUID();
                const origin = { kind: 'adopted-import', locator, originalName,
                    ...actualSeed.effectiveCutRef ? { effectiveCutRef: actualSeed.effectiveCutRef } : {},
                    ...actualSeed.seed.kind === 'fork' ? { originBookId: actualSeed.seed.parent.address.bookId,
                        parentContentRef: actualSeed.seed.content } : {} };
                return { kind: 'adopt-imported', bookId, name: importedName(originalName, bookId, state.names), origin, seed: actualSeed.seed };
            } }, writer);
        if (result.event.payload.kind !== 'adopt-imported' && result.event.payload.kind !== 'reuse-imported')
            throw Error('AUTHOR_WORLDBOOK_OPERATION_CONFLICT');
        const registered = descriptor(result.event.payload.bookId, true);
        const deleted = !catalog.capture().state.books.has(registered.address.bookId);
        const book = deleted ? resolveBook(registered, content(registered).capture().head ?? registered.initialContent)
            : captureBook(registered.address.bookId);
        return { receipt: result.receipt, registration: registered.initialContent, book, deleted };
    }
    async function createBook(input, operationId, writer) {
        const name = checkedName(input.name), origin = input.origin ?? { kind: 'library' };
        let preparedEntries;
        let createdEntries;
        const result = await catalog.commit({ expectedHead: input.expectedHead, operationId, input: { kind: 'create', ...input, origin },
            plan: state => {
                if (state.names.has(name))
                    throw Error('AUTHOR_WORLDBOOK_NAME_CONFLICT');
                return { kind: 'create', bookId: randomUUID(), name, origin,
                    content: planAuthorCatalogWorldbookMutationV1(empty(), operationId, { kind: 'create-entries', entries: input.entries }, (entries, created) => { preparedEntries = entries; createdEntries = created; }) };
            } }, writer);
        if (result.event.payload.kind !== 'create')
            throw Error('AUTHOR_WORLDBOOK_OPERATION_CONFLICT');
        const payload = result.event.payload;
        const read = readAfterCommit(() => {
            const book = captureBook(payload.bookId);
            if (preparedEntries && sameAuthorWorldbookRefV1(book.content, result.receipt.event))
                authorWorldbookHelperCaptureV1(book, preparedEntries);
            return book;
        });
        return { receipt: result.receipt, ...read, createdUids: payload.content.createdUids,
            createdEntries: createdEntries ?? createdAuthorCatalogWorldbookEntriesV1(payload.content),
            deletedEntries: payload.content.deletedEntries };
    }
    async function importBook(input, operationId, writer) {
        let preparedEntries;
        const result = await catalog.commit({ expectedHead: input.expectedHead, operationId, input: { kind: 'import-file', ...input },
            plan: state => {
                const parsed = parseAuthorWorldbookFileV1(input), originalName = checkedName(parsed.name), bookId = randomUUID(), used = new Set(), createdUids = [];
                preparedEntries = new Map();
                const entries = parsed.members.map((member, ordinal) => {
                    const uid = allocateAuthorWorldbookUidV1(member.desiredUid, used, operationId, ordinal);
                    try {
                        preparedEntries.set(uid, nativeNamedWorldbookEntryToWireV1(member.rawEntry, { uid }));
                    }
                    catch (cause) {
                        throw Error('AUTHOR_WORLDBOOK_FILE_ENTRY_INVALID', { cause });
                    }
                    createdUids.push(uid);
                    return { uid, displayIndex: member.displayIndex, rawEntry: member.rawEntry };
                });
                return { kind: 'import-file', bookId, name: importedName(originalName, bookId, state.names),
                    origin: { kind: 'uploaded-library', fileName: input.fileName, rawSha256: parsed.rawSha256 },
                    fileName: input.fileName, json: input.json, rawSha256: parsed.rawSha256, bookData: parsed.bookData,
                    content: { mutation: { kind: 'append', entries }, createdUids, deletedEntries: [] } };
            } }, writer);
        if (result.event.payload.kind !== 'import-file')
            throw Error('AUTHOR_WORLDBOOK_OPERATION_CONFLICT');
        const { bookId } = result.event.payload, read = readAfterCommit(() => {
            const registered = descriptor(bookId, true);
            // New import validation already produced these DTOs. Membership is built
            // only now, using the accepted event's real introduced identity.
            if (preparedEntries) {
                contents.set(bookId, makeContent(registered, preparedEntries));
                preparedEntries = undefined;
            }
            return catalog.capture().state.books.has(bookId) ? captureBook(bookId) : resolveBook(registered, registered.initialContent);
        });
        return { receipt: result.receipt, bookId, ...read };
    }
    async function mutateBook(basis, mutation, operationId, writer) {
        if (basis.address.profileId !== profileId)
            throw Error('AUTHOR_WORLDBOOK_PROFILE_MISMATCH');
        const book = descriptor(basis.address.bookId), journal = content(book);
        let preparedEntries;
        let createdEntries;
        const result = await journal.commit({ expectedHead: sameAuthorWorldbookRefV1(basis.content, book.initialContent) ? null : basis.content,
            operationId, input: { kind: 'content', bookId: book.address.bookId, expectedContent: basis.content, expectedMetadata: basis.metadata, mutation },
            plan: state => ({ ...planAuthorCatalogWorldbookMutationV1(state.membership, operationId, mutation, (entries, created) => { preparedEntries = entries; createdEntries = created; }),
                expectedMetadata: basis.metadata }) }, contentWriter(basis, writer));
        const read = readAfterCommit(() => {
            const captured = captureBook(book.address.bookId);
            if (preparedEntries && captured.membership === result.index.state.membership)
                authorWorldbookHelperCaptureV1(captured, preparedEntries);
            return captured;
        });
        return { receipt: result.receipt, ...read, createdUids: result.event.payload.createdUids,
            createdEntries: createdEntries ?? createdAuthorCatalogWorldbookEntriesV1(result.event.payload),
            deletedEntries: result.event.payload.deletedEntries };
    }
    function contentWriter(basis, writer) {
        return { owns: owner => writer.owns(owner), isCurrent: () => writer.isCurrent(), beforeWrite: row => {
                const actual = catalog.capture().state.books.get(basis.address.bookId);
                if (!actual)
                    throw Error('AUTHOR_WORLDBOOK_NOT_FOUND');
                if (!sameAuthorWorldbookRefV1(actual.metadata, basis.metadata))
                    throw Error('AUTHOR_WORLDBOOK_HEAD_CHANGED');
                return writer.beforeWrite?.(row) ?? (() => { });
            } };
    }
    async function renameBook(basis, name, operationId, writer) {
        if (basis.address.profileId !== profileId)
            throw Error('AUTHOR_WORLDBOOK_PROFILE_MISMATCH');
        checkedName(name);
        const current = catalog.capture();
        const result = await catalog.commit({ expectedHead: current.head, operationId,
            input: { kind: 'rename', bookId: basis.address.bookId, expectedMetadata: basis.metadata, name }, plan: state => {
                const actual = state.books.get(basis.address.bookId);
                if (!actual)
                    throw Error('AUTHOR_WORLDBOOK_NOT_FOUND');
                if (!sameAuthorWorldbookRefV1(actual.metadata, basis.metadata))
                    throw Error('AUTHOR_WORLDBOOK_HEAD_CHANGED');
                const conflict = state.names.get(name);
                if (conflict && conflict !== basis.address.bookId)
                    throw Error('AUTHOR_WORLDBOOK_NAME_CONFLICT');
                return { kind: 'rename', bookId: basis.address.bookId, name };
            } }, writer);
        return { receipt: result.receipt, ...readAfterCommit(() => captureBook(basis.address.bookId)) };
    }
    async function mutateMemberFields(basis, target, fields, operationId, writer) {
        if (basis.address.profileId !== profileId)
            throw Error('AUTHOR_WORLDBOOK_PROFILE_MISMATCH');
        validateTavernLoreCurrentNativeFieldsV1(fields);
        const book = descriptor(basis.address.bookId), journal = content(book), mutation = { kind: 'fields', target, fields };
        const result = await journal.commit({ expectedHead: sameAuthorWorldbookRefV1(basis.content, book.initialContent) ? null : basis.content,
            operationId, input: { kind: 'member-fields', bookId: book.address.bookId, expectedContent: basis.content,
                expectedMetadata: basis.metadata, mutation }, plan: state => {
                const changed = applyTavernLoreMemberFieldsV1(state.membership, target, fields);
                return { mutation: { kind: 'update-entries',
                        entries: changed.members.filter((member, index) => member !== state.membership.members[index]) },
                    createdUids: [], deletedEntries: [], expectedMetadata: basis.metadata };
            } }, contentWriter(basis, writer));
        return { receipt: result.receipt };
    }
    async function retryCatalog(operationId, writer) {
        const event = catalog.operation(operationId);
        if (event.payload.kind === 'retire-adopted')
            throw Error('AUTHOR_WORLDBOOK_OPERATION_NOT_RECORDED');
        if (event.payload.kind === 'delete') {
            const payload = event.payload, bookJournal = content(descriptor(payload.bookId, true));
            return bookJournal.withLock(async () => {
                const current = catalog.capture().state.books.get(payload.bookId);
                if (current && !sameAuthorWorldbookRefV1(bookJournal.capture().head ?? current.initialContent, payload.expectedContent))
                    throw Error('AUTHOR_WORLDBOOK_HEAD_CHANGED');
                const result = await catalog.retry(operationId, writer);
                return { receipt: result.receipt, deletedBookId: payload.bookId };
            });
        }
        const result = await catalog.retry(operationId, writer);
        const payload = result.event.payload;
        if (payload.kind === 'delete')
            return { receipt: result.receipt, deletedBookId: payload.bookId };
        if (payload.kind === 'retire-adopted')
            throw Error('AUTHOR_WORLDBOOK_OPERATION_NOT_RECORDED');
        return { receipt: result.receipt, ...readAfterCommit(() => {
                const book = descriptor(payload.bookId, true);
                return catalog.capture().state.books.has(book.address.bookId)
                    ? captureBook(book.address.bookId) : resolveBook(book, content(book).capture().head ?? book.initialContent);
            }) };
    }
    async function deleteBook(basis, operationId, writer) {
        if (basis.address.profileId !== profileId)
            throw Error('AUTHOR_WORLDBOOK_PROFILE_MISMATCH');
        // Content -> catalog is the only multi-owner lock order. A deletion cannot
        // race an in-flight content write past the caller's captured content head.
        const bookJournal = content(descriptor(basis.address.bookId, true));
        return bookJournal.withLock(async () => {
            const state = catalog.capture();
            const actual = state.state.books.get(basis.address.bookId);
            if (actual && (!sameAuthorWorldbookRefV1(actual.metadata, basis.metadata)
                || !sameAuthorWorldbookRefV1(bookJournal.capture().head ?? actual.initialContent, basis.content)))
                throw Error('AUTHOR_WORLDBOOK_HEAD_CHANGED');
            const result = await catalog.commit({ expectedHead: state.head, operationId,
                input: { kind: 'delete', bookId: basis.address.bookId, expectedContent: basis.content, expectedMetadata: basis.metadata },
                plan: current => {
                    if (!current.books.has(basis.address.bookId))
                        throw Error('AUTHOR_WORLDBOOK_NOT_FOUND');
                    return { kind: 'delete', bookId: basis.address.bookId, expectedContent: basis.content };
                } }, writer);
            return { receipt: result.receipt, deletedBookId: basis.address.bookId };
        });
    }
    async function retryBook(bookId, operationId, writer) {
        const book = descriptor(bookId, true), journal = content(book), event = journal.operation(operationId), result = await journal.retry(operationId, contentWriter({ address: book.address,
            metadata: event.payload.expectedMetadata }, writer));
        return { receipt: result.receipt, ...readAfterCommit(() => catalog.capture().state.books.has(bookId) ? captureBook(bookId)
                : resolveBook(book, journal.capture().head ?? book.initialContent)), createdUids: result.event.payload.createdUids,
            deletedEntries: result.event.payload.deletedEntries };
    }
    function resolveBook(book, requestedRef) {
        if (book.address.profileId !== profileId)
            throw Error('AUTHOR_WORLDBOOK_PROFILE_MISMATCH');
        const registered = 'initialContent' in book ? book : descriptor(book.address.bookId, true);
        const ref = requestedRef ?? ('content' in book ? book.content : registered.initialContent);
        const state = content(registered).resolve(sameAuthorWorldbookRefV1(ref, registered.initialContent) ? null : ref);
        return freezeAuthorWorldbookDataV1({ schemaVersion: 1, authority: 'consumer-data-only', address: book.address,
            name: book.name, origin: book.origin, content: ref, metadata: book.metadata, revision: state.revision, ...state.state });
    }
    function resolveBookRefs(bookId, contentRef, metadataRef) {
        const registered = descriptor(bookId, true), event = catalog.eventAt(metadataRef), payload = event.payload;
        if ((payload.kind !== 'create' && payload.kind !== 'import-file' && payload.kind !== 'adopt-imported' && payload.kind !== 'rename') || payload.bookId !== bookId)
            throw Error('AUTHOR_WORLDBOOK_METADATA_REF_INVALID');
        return resolveBook({ ...registered, name: payload.name, metadata: metadataRef }, contentRef);
    }
    function retiredKeys(event) {
        if (event.payload.kind !== 'retire-adopted' || !event.retirement)
            throw Error('AUTHOR_WORLDBOOK_OPERATION_CONFLICT');
        for (const id of event.payload.bookIds) {
            contents.delete(id);
            captured.delete(id);
            descriptorReaders.delete('current:' + id);
            descriptorReaders.delete('retained:' + id);
        }
        return { bookIds: event.payload.bookIds,
            keys: [...event.retirement.links.flatMap(({ ref }) => [ref.key, authorWorldbookCatalogDirectoryKeyV1(ref.key)]),
                ...event.payload.contentKeys] };
    }
    /** Publish a recoverable cleanup plan while book writers and new bindings are excluded. */
    async function retireArchivedAdoptions(input) {
        const operationId = input.operationId;
        try {
            catalog.operation(operationId);
            const repeated = await catalog.retry(operationId, deps.completionWriter);
            return retiredKeys(repeated.event);
        }
        catch (error) {
            if (!(error instanceof Error) || error.message !== 'AUTHOR_WORLDBOOK_OPERATION_NOT_RECORDED')
                throw error;
        }
        await catalog.finishPending();
        const current = catalog.capture();
        const books = new Map([...current.state.books, ...current.state.deleted]), candidates = new Set();
        for (const [id, book] of books)
            if (book.origin.kind === 'adopted-import' &&
                input.sessionIds.has(book.origin.locator.ownerSessionId))
                candidates.add(id);
        if (!candidates.size)
            return { bookIds: [], keys: [] };
        const retained = (explicit) => {
            const reachable = new Set([...books.keys()].filter(id => !candidates.has(id) || explicit.has(id)));
            for (const id of reachable) {
                const origin = books.get(id)?.origin;
                if (origin?.kind === 'adopted-import' && origin.originBookId)
                    reachable.add(origin.originBookId);
            }
            return reachable;
        };
        const referenced = retained(input.retainedBooks(candidates)), bookIds = [...candidates].filter(id => !referenced.has(id)).sort();
        if (!bookIds.length)
            return { bookIds: [], keys: [] };
        const selected = new Set(bookIds), links = catalog.publishedLinks(selected);
        const publish = () => catalog.commit({ expectedHead: current.head, operationId, input: { kind: 'retire-adopted', bookIds },
            retire: links, plan: () => {
                // This runs under the catalog head lock, after any competing binding published.
                const currentReferences = retained(input.retainedBooks(candidates));
                if (bookIds.some(id => currentReferences.has(id)))
                    throw Error('AUTHOR_WORLDBOOK_ARCHIVE_REFERENCE_CHANGED');
                return { kind: 'retire-adopted', bookIds, contentKeys: input.contentKeys(selected) };
            } }, deps.completionWriter);
        // Content always precedes the catalog. Sort to give simultaneous purges the same lock order.
        const withContentLocks = (index) => index === bookIds.length ? publish() :
            content(books.get(bookIds[index])).withLock(() => withContentLocks(index + 1));
        return retiredKeys((await withContentLocks(0)).event);
    }
    return { captureCatalog, captureBook, resolveName, resolveOrigin, adoptImportedBook, createBook, importBook, mutateBook, mutateMemberFields, renameBook,
        deleteBook, retryCatalog, retryBook, resolveBook, resolveBookRefs, retireArchivedAdoptions, finishPending: catalog.finishPending };
}
/** Only explicit archive maintenance walks the shared worldbook journals. */
export function retireRoleplayArchiveWorldbooks(table, catalog, scope) {
    const profileId = catalog.captureCatalog().profileId;
    const preparedSuffix = tavernSourcePreparedKeyV1('');
    return catalog.retireArchivedAdoptions({
        operationId: 'archive-adopted-worldbooks-' + recordSha256(scope.root), sessionIds: scope.sessionIds,
        retainedBooks(candidates) {
            const retained = new Set(), visited = new Set();
            const protect = (bookId) => { if (bookId && candidates.has(bookId))
                retained.add(bookId); };
            for (const key of table.keys()) {
                if (key.startsWith(AUTHOR_WORLDBOOK_HEAD_PREFIX)) {
                    const head = table.get(key);
                    const owner = head?.owner;
                    if (owner?.kind !== 'bindings' || owner.profileId !== profileId || scope.discardsBinding(owner))
                        continue;
                    // Older selections are possible frozen inputs of this surviving owner.
                    // Ignore orphan operations that never acquired a published binding head.
                    for (let ref = head?.event; ref && !visited.has(ref.key);) {
                        const event = table.get(ref.key);
                        if (event?.encoding !== 'author-worldbook-event-v1' || event.sha256 !== ref.sha256)
                            throw Error('AUTHOR_WORLDBOOK_BINDING_HISTORY_UNAVAILABLE');
                        visited.add(ref.key);
                        for (const bookId of authorWorldbookBindingBookIdsV1(event.payload))
                            protect(bookId);
                        ref = event.previous ?? undefined;
                    }
                }
                else if (key.endsWith(preparedSuffix) && !scope.sessionIds.has(key.slice(0, -preparedSuffix.length))) {
                    const packet = table.get(key);
                    if (packet?.encoding !== 'native-tavern-source-inheritance-prepared-v1')
                        continue;
                    const frozen = packet.authorContextForkV1;
                    protect(frozen?.primary?.descriptor.address.bookId);
                    for (const bookId of frozen?.additional ?? [])
                        protect(bookId);
                    protect(frozen?.chatBookId);
                }
            }
            return retained;
        }, contentKeys(books) {
            const keys = [];
            for (const key of table.keys()) {
                if (!key.startsWith(AUTHOR_WORLDBOOK_HEAD_PREFIX) && !key.startsWith(AUTHOR_WORLDBOOK_EVENT_PREFIX))
                    continue;
                const owner = table.get(key)?.owner;
                if (owner?.kind === 'book' && owner.address.profileId === profileId && books.has(owner.address.bookId))
                    keys.push(key);
            }
            return keys;
        },
    });
}
