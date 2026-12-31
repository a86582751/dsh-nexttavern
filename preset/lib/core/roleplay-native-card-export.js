// Generated from runtime/alpha3/src/core/roleplay-native-card-export.ts; edit the TypeScript source.
/** Freeze portable author DATA, never old import/job/Native execution rights. */
import { keyOf, cloneRecord, recordSha256 } from './roleplay-data.js';
import { compileTavernOpeningCandidates } from './tavern-card.js';
import { findArchivedImportRecord, readStructuredImportDataV1, textImportFormat } from './roleplay-import-record.js';
import { recordsAtPrefix } from './roleplay-storage.js';
import { portableNextTavernAuthorFields, isNextTavernCardDocument, nextTavernCardSourceIdV1, NEXTTAVERN_ST_MACRO_FIELDS, isNativeTavernCardDocument, readNativeNextTavernAuthorExtensionV1, readTavernCardArchiveV1, mergeNativeTavernCardExportV1 } from './nexttavern-card.js';
import { materializeTavernEffectiveBookV1, materializeTavernMembershipBookV1 } from './roleplay-tavern-lore-edits-data.js';
import { materializeAuthorWorldbookCaptureV1 } from './roleplay-author-source-context.js';
import { materializeAuthorMetadataExtensionsV1 } from './roleplay-tavern-source-author-metadata.js';
import { projectAuthorScriptButtonExtensions } from './roleplay-author-script-buttons-core.js';
import { readCapturedTavernCoverV1 } from './roleplay-tavern-lore-source.js';
import { projectCapturedStRuleTextV1, projectCapturedStOpeningTextV1 } from './community-preset-card-material.js';
const object = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const authorFields = (value) => object(value) ? portableNextTavernAuthorFields(value) : {};
/** Import adds runtime defaults around portable fields. Equal implicit defaults
 * are not new author input; explicit fields and real edits stay in the export. */
function preserveNativeAuthorPresence(fields, original, defaults) {
    for (const [field, value] of Object.entries(defaults))
        if (!Object.hasOwn(original, field)
            && Object.hasOwn(fields, field) && recordSha256(fields[field]) === recordSha256(value))
            delete fields[field];
    return fields;
}
const stRuleFields = [['core', 'scenario', 'core-setting'], ['style', 'mes_example', 'rule-style'],
    ['narrative', 'system_prompt', 'rule-narrative'], ['reply', 'post_history_instructions', 'rule-reply']];
function extraAuthorData(data, avatarBase64, native = false) {
    const metadata = { ...data };
    const projected = ['name', 'character_book', 'cards', 'worldbook', 'rules', 'status', 'opening', 'settings'];
    // ST prose is projected into canonical author rows. Native's open metadata
    // has no such projection and must survive current-card export verbatim.
    if (!native)
        projected.push('description', 'personality', 'scenario', 'mes_example', 'system_prompt', 'post_history_instructions', 'first_mes', 'alternate_greetings');
    // Copy only the open metadata. Source owns a separate projection of the book and prose.
    for (const field of projected)
        delete metadata[field];
    const extra = cloneRecord(metadata);
    // The PNG container is no longer present after portable JSON conversion.
    // Its metadata-free cover joins the same asset list used by media owners.
    if (avatarBase64)
        extra.assets = [...(extra.assets ?? []),
            { type: 'icon', name: 'avatar', purpose: 'card-cover', uri: 'data:image/png;base64,' + avatarBase64, ext: 'png' }];
    return extra;
}
const stMacroFields = (data) => Object.fromEntries(NEXTTAVERN_ST_MACRO_FIELDS.filter(field => typeof data[field] === 'string').map(field => [field, data[field]]));
/** Pristine community-source projection uses the same field ownership as
 * current export. Each author field keeps its physical bytes and grouping;
 * the runtime's edit/journal composition remains with the capture below. */
export function projectTavernCardAuthorDataV1(decoded) {
    const source = decoded.data, extra = extraAuthorData(source, decoded.avatarBase64), rules = {};
    for (const [rule, field] of stRuleFields)
        if (typeof source[field] === 'string')
            rules[rule] = source[field];
    const cards = [];
    for (const field of ['description', 'personality'])
        if (typeof source[field] === 'string') {
            cards.push({ name: source.name, kind: 'npc', sourceField: field, content: source[field] });
        }
    // Native text owns opening zero; catalog contains only alternate openings.
    const catalog = compileTavernOpeningCandidates(decoded).filter(candidate => candidate.index > 0).map(candidate => ({ label: candidate.label,
        rawText: candidate.rawText, sourcePointer: candidate.sourcePointer }));
    return { ...extra, name: source.name, cards, worldbook: [], rules,
        compatibility: { ...object(extra.compatibility) ? extra.compatibility : {}, sillytavernMacroFields: stMacroFields(source) },
        ...source.character_book !== undefined ? { character_book: cloneRecord(source.character_book) } : {},
        ...source.first_mes !== undefined || catalog.length ? { opening: { text: String(source.first_mes ?? ''),
                materialization: 'template', catalog } } : {} };
}
function readOutsideImport(branch, id) {
    const pointer = branch.get(keyOf(id, 'import-active'));
    const original = pointer?.importId ? branch.get(keyOf(pointer.sourceRecordSessionId ?? id, 'import-' + pointer.importId)) : undefined;
    const decoded = original?.sourceEnvelope ? readStructuredImportDataV1(original).decoded : undefined;
    return { original, decoded };
}
/** Current author DATA has one composition owner. Media discovery uses this
 * read without export transport, archive traversal or selected-opening rights. */
export function captureNextTavernAuthorDataV1(deps, id) {
    const { tables: T } = deps, prefix = id + '__', captured = deps.source.capture(id);
    if (captured.kind === 'refused')
        throw Error(captured.diagnostics[0]?.code ?? 'CARD_EXPORT_SOURCE_FAILED');
    if (captured.kind === 'outside-declared-domain'
        && !['ACTIVE_SOURCE_MISSING', 'LEGACY_SOURCE_OUTSIDE_DOMAIN', 'MERGE_PROVENANCE_UNPROVEN'].includes(captured.code))
        throw Error(captured.code);
    // Source already owns the selected import and decoded document. Only a full
    // export needs the transport at its physical address.
    const origin = captured.kind === 'captured-data'
        ? { original: captured.contributionInput.activeImport, decoded: captured.contributionInput.rawDecoded,
            archiveKey: captured.source.original.importRecordRef.key }
        : readOutsideImport(T.branch, id);
    const { original, decoded } = origin;
    const native = decoded && isNextTavernCardDocument(decoded.document) ? decoded.document : undefined;
    // Keep open author fields in DATA while runtime text has one canonical home.
    const extra = extraAuthorData(decoded?.data ?? {}, readCapturedTavernCoverV1(captured)?.base64 ?? decoded?.avatarBase64, !!native);
    const authorCoordinates = [];
    const skip = new Set();
    let book = (captured.kind === 'captured-data' ? undefined : cloneRecord(decoded?.data.character_book));
    const ruleRow = T.rules.get(keyOf(id, 'spec'));
    let rules = authorFields(ruleRow);
    let journalDataSha256;
    if (captured.kind === 'captured-data') {
        const { observed, legacy } = deps.edits.observeJournalDataWithLegacyData(captured, { suppressBookConstants: true });
        if (observed.kind === 'refused')
            throw Error(observed.diagnostics[0]?.detail ?? observed.diagnostics[0]?.code);
        journalDataSha256 = observed.data.dataSha256;
        if (observed.data.authorMetadataOverlay) {
            extra.extensions = cloneRecord(materializeAuthorMetadataExtensionsV1(decoded?.data.extensions, observed.data.authorMetadataOverlay));
        }
        const scriptButtons = deps.scriptButtons?.(captured.source);
        if (scriptButtons)
            extra.extensions = cloneRecord(projectAuthorScriptButtonExtensions(extra.extensions, scriptButtons));
        rules.core = legacy.contributions.coreData.text;
        if (legacy.contributions.coreData.kind === 'legacy-edited-unsplit')
            rules.coreOrigin = 'legacy-edited-unsplit';
        if (!native && decoded && original) {
            // Legacy spans include normalized line separators. Unchanged ST fields
            // retain their physical author bytes in portable DATA; current edits keep
            // their literal text. Explicit core ownership also preserves same-value edits.
            if (legacy.contributions.coreData.kind === 'legacy-projection')
                rules.core = String(decoded.data.scenario ?? '');
            for (const [rule] of stRuleFields) {
                if (rule === 'core' || rules[rule] === undefined)
                    continue; // Core's independent/legacy ownership was settled above.
                rules[rule] = projectCapturedStRuleTextV1(original, decoded.data, ruleRow, rule);
            }
        }
        for (const key of legacy.linkedRowKeys)
            skip.add(key);
        const catalog = deps.books?.capture(captured.source);
        if (catalog) {
            const { primary, registration } = catalog;
            const originalBook = captured.source.original.primary;
            if (primary && registration.primaryBookId === primary.address.bookId && object(originalBook.value?.entries)) {
                // Classification and author pointers use the original JSON keys. Only
                // this import's own book can still own them. The current catalog owns its name.
                book = materializeTavernMembershipBookV1(originalBook, primary.membership, primary.bookData);
                book.name = primary.name;
            }
            else
                book = primary ? materializeAuthorWorldbookCaptureV1(primary) : undefined;
            journalDataSha256 = recordSha256({ metadata: journalDataSha256,
                primary: primary ? { bookId: primary.address.bookId, contentRef: primary.content, metadataRef: primary.metadata } : null });
        }
        else
            book = materializeTavernEffectiveBookV1(captured.source, observed.data, legacy.overlay);
    }
    const cardId = native ? nextTavernCardSourceIdV1(native) : undefined;
    const rows = (table, target) => {
        // DATA includes empty bodies, which have no source-span assignment. User
        // cards use their one actual runtime key rather than the generated ordinal.
        const originalRows = native ? native.data[target === 'card' ? 'cards' : 'worldbook'] : [];
        const ranks = new Map(originalRows.map((row, index) => [
            keyOf(id, target === 'card' && row.kind === 'user' ? 'user' : `${cardId}-${target}-${index}`), index
        ]));
        return [...recordsAtPrefix(table, prefix)].filter(([key, value]) => object(value) && !skip.has(key))
            .sort(([left], [right]) => {
            const a = ranks.get(left), b = ranks.get(right);
            if (a !== undefined && b !== undefined)
                return a - b;
            if (a !== undefined)
                return -1;
            if (b !== undefined)
                return 1;
            return left.localeCompare(right, 'en');
        }).map(([key, value], index) => {
            authorCoordinates.push({ table: target === 'card' ? 'cards' : 'worldbook', key, field: 'content',
                pointer: target === 'card' ? `/data/cards/${index}/content`
                    : `/data/worldbook/${index}/content` });
            const fields = authorFields(value), rank = ranks.get(key), original = rank === undefined ? undefined : originalRows[rank];
            if (original)
                preserveNativeAuthorPresence(fields, original, {
                    name: original.content ? native.data.name : key.slice(prefix.length),
                    kind: target === 'card' ? 'npc' : 'term', locked: false,
                    ...target === 'worldbook' ? { aliases: [], keywords: [], triggers: [], priority: 0, tokenBudget: 400, alwaysOn: false } : {},
                });
            return fields;
        });
    };
    const cards = rows(T.cards, 'card'), worldbook = rows(T.worldbook, 'worldbook');
    if (native)
        rules = preserveNativeAuthorPresence(rules, native.data.rules, {
            core: '', plot: '', narrative: '', reply: '', style: '', beauty: { regexRules: [], css: '', js: '' },
        });
    for (const field of ['core', 'plot', 'narrative', 'reply', 'style'])
        if (rules[field] !== undefined) {
            authorCoordinates.push({ table: 'rules', key: keyOf(id, 'spec'), field,
                pointer: `/data/rules/${field}` });
        }
    const currentOpening = T.opening.get(keyOf(id, 'scene')) ?? native?.data.opening;
    // Community imports materialize only the active scene into the table. The
    // other authored greetings still belong to the live Source media catalog.
    const authorOpening = !native && decoded ? { ...authorFields(currentOpening),
        text: object(currentOpening) ? String(currentOpening.text ?? '') : String(decoded.data.first_mes ?? ''),
        catalog: compileTavernOpeningCandidates(decoded).filter(candidate => candidate.index > 0)
            .map(candidate => ({ label: candidate.label, rawText: candidate.rawText, sourcePointer: candidate.sourcePointer })) }
        : currentOpening;
    const status = T.status.get(keyOf(id, 'spec')), settings = T.branch.get(keyOf(id, 'settings'));
    const data = { ...extra, name: native ? native.data.name
            : String(cards.find(card => card.kind !== 'user')?.name ?? decoded?.data.name ?? '角色卡'),
        ...!native && decoded ? { compatibility: { ...object(extra.compatibility) ? extra.compatibility : {},
                sillytavernMacroFields: stMacroFields(decoded.data) } } : {},
        cards, worldbook, rules, ...book !== undefined ? { character_book: book } : {},
        ...authorOpening !== undefined ? { opening: authorFields(authorOpening) } : {},
        ...status !== undefined ? { status: authorFields(status) } : {},
        ...settings !== undefined ? { settings: authorFields(settings) } : {} };
    // Media selection reuses Source/journal currency. Full export and semantic
    // classification each bind their own captured input at the workflow boundary.
    const sourceHash = captured.kind === 'captured-data'
        ? recordSha256([captured.currentIdentitySha256, journalDataSha256])
        : undefined;
    return { captured, ...origin, native, data, sourceHash, authorCoordinates };
}
function captureCurrentDocument(deps, id) {
    const { tables: T } = deps, prefix = id + '__';
    const author = captureNextTavernAuthorDataV1(deps, id);
    const { captured, decoded, native, data: authorData } = author;
    const original = 'archiveKey' in author ? T.branch.get(author.archiveKey) : author.original;
    const transport = original?.sourceEnvelope?.schemaVersion === 2 ? deps.readTransport(original) : decoded?.document;
    const selected = deps.readOpening(captured);
    if (selected.kind === 'blocked')
        throw Error(selected.code);
    const scene = T.opening.get(keyOf(id, 'scene'));
    const candidates = decoded ? compileTavernOpeningCandidates(decoded) : undefined;
    const nativeCatalog = native?.data.opening?.catalog;
    let catalog = nativeCatalog !== undefined
        ? cloneRecord(nativeCatalog)
        : candidates ? candidates.filter(candidate => candidate.index > 0).map(candidate => ({ label: candidate.label,
            rawText: candidate.rawText, sourcePointer: candidate.sourcePointer })) : undefined;
    let selectedAuthorOpening;
    let currentTemplate = String(object(scene)
        ? scene.text ?? native?.data.opening?.text ?? '' : native?.data.opening?.text ?? '');
    if (!native && decoded && original && object(scene))
        currentTemplate = projectCapturedStOpeningTextV1(original, decoded.data, scene);
    // Retain all other author choices by identity:
    // two deliberately identical options are still two different choices. A
    // later author edit must not be removed as though it were the old selection.
    if (selected.kind === 'ready' && candidates) {
        const choice = selected.source.selected;
        const chosen = candidates.find(candidate => candidate.index === choice.index
            && candidate.sourcePointer === choice.sourcePointer && candidate.sourceSha256 === choice.sourceSha256);
        catalog = candidates.filter(candidate => candidate !== chosen)
            .map(candidate => native && candidate.index > 0 ? cloneRecord(nativeCatalog[candidate.index - 1])
            : { label: candidate.label, rawText: candidate.rawText, sourcePointer: candidate.sourcePointer });
        // An unchanged author copy still owns its template and initialization.
        // Edited or generated prose owns only its displayed bytes. The opening
        // read already supplies both hashes from the actual Native message.
        if (selected.source.production === 'selected-card-copy'
            && selected.source.currentTextSha256 === selected.source.originalTextSha256)
            selectedAuthorOpening = chosen;
    }
    const openingText = selected.kind === 'ready' ? selectedAuthorOpening?.rawText ?? selected.text : currentTemplate;
    const materialization = selectedAuthorOpening ? selectedAuthorOpening.materialization ?? 'template'
        : selected.kind === 'ready' ? 'materialized' : native?.data.opening?.materialization
            ?? (object(scene) ? scene.materialization : undefined) ?? (original && textImportFormat(original) ? 'materialized' : 'template');
    const opening = scene === undefined && selected.kind === 'none' ? undefined : { ...authorFields(scene),
        text: openingText, materialization,
        ...(catalog !== undefined ? { catalog } : {}),
        ...(selected.kind === 'ready' ? { selection: { production: selected.source.production,
                authorSelection: cloneRecord(selected.source.selected) } } : {}) };
    const { opening: _authorOpening, status, settings, ...base } = authorData;
    const data = { ...base, ...status !== undefined ? { status } : {},
        ...opening ? { opening } : {}, ...settings !== undefined ? { settings } : {} };
    const archive = cloneRecord(native && transport ? readTavernCardArchiveV1(transport) : native?.archive ?? {});
    const documents = archive.documents ?? [], classifiedSources = archive.classifiedSources ?? [];
    const records = new Map(original ? [[original.importId, original]] : []);
    const collectSources = (value) => {
        if (Array.isArray(value)) {
            for (const item of value)
                collectSources(item);
            return;
        }
        if (!object(value))
            return;
        if (typeof value.importId === 'string' && typeof value.normalizedSourceSha256 === 'string') {
            const record = records.get(value.importId)
                ?? findArchivedImportRecord(T.branch, value.importId, value.normalizedSourceSha256);
            if (!record)
                throw Error('CARD_EXPORT_ARCHIVE_SOURCE_MISSING');
            records.set(record.importId, record);
        }
        for (const item of Object.values(value))
            collectSources(item);
    };
    for (const table of [T.cards, T.worldbook, T.rules, T.status, T.opening])
        for (const [, value] of recordsAtPrefix(table, prefix))
            if (object(value))
                collectSources(value.sources);
    for (const record of records.values()) {
        if (record.sourceEnvelope) {
            const document = record === original && transport ? transport : record.sourceEnvelope.schemaVersion === 2
                ? deps.readTransport(record) : readStructuredImportDataV1(record).decoded.document;
            // Historical native sources retain one complete inert document, including
            // open archive metadata. The current native archive remains authoritative;
            // reimporting this single export therefore does not add another wrapper.
            if (record !== original || !isNextTavernCardDocument(document) && !readNativeNextTavernAuthorExtensionV1(document)) {
                documents.push({ document, source: { extension: record.sourceEnvelope.extension,
                        format: record.sourceEnvelope.schemaVersion === 2 && isNativeTavernCardDocument(document)
                            ? document.spec === 'chara_card_v2' ? 'json-v2' : 'json-v3' : record.sourceEnvelope.format,
                        sha256: record.rawSha256 } });
            }
        }
        else
            classifiedSources.push({ normalizer: record.normalizer, rawSource: record.rawSource,
                normalizedSource: record.normalizedSource, assignments: record.assignments.map(assignment => {
                    const { materializedSha256: _materialized, ...portable } = assignment;
                    return portable;
                }) });
    }
    const unique = (values) => values.length < 2 ? values : [...new Map(values.map(value => [recordSha256(value), value])).values()];
    const document = { ...native ?? {}, spec: 'nexttavern_card', spec_version: '1.2', data,
        archive: { ...archive, ...documents.length || archive.documents !== undefined ? { documents: unique(documents) } : {},
            ...classifiedSources.length || archive.classifiedSources !== undefined ? { classifiedSources: unique(classifiedSources) } : {} } };
    return { document, transport };
}
/** Shared current-author document capture for manual conversion and export.
 * It reads only: it does not classify, activate, create jobs or write tables. */
export function captureNextTavernCardDocumentV1(deps, id) {
    return captureCurrentDocument(deps, id).document;
}
/** Preserve the existing transport-format wrapper for established exporters. */
export function captureNextTavernCardExportV1(deps, id) {
    const { document, transport } = captureCurrentDocument(deps, id);
    return isNativeTavernCardDocument(transport) ? mergeNativeTavernCardExportV1(transport, document) : document;
}
