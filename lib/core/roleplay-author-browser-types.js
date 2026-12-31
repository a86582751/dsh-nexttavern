// Generated from runtime/alpha3/src/core/roleplay-author-browser-types.ts; edit the TypeScript source.
/** Both endpoints deliver the same profile owner's current packet. Only the
 * HTTP copy may refer to a packet held by the requesting Reader. */
export function encodeCharacterLibrary(packet, offer) {
    if (!packet)
        return {};
    if (packet.epoch === offer.characterEpoch)
        return { retainedCharacterEpoch: packet.epoch };
    const { profileId, epoch, entriesEpoch, catalog } = packet;
    if (entriesEpoch && entriesEpoch === offer.characterEntriesEpoch)
        return { characterLibraryCatalog: { profileId, epoch, entriesEpoch, catalog } };
    if (offer.characterRuleRefsV1) {
        const entries = indexCharacterText(packet.entries);
        if (entries !== packet.entries)
            return { indexedCharacterLibraryV1: { ...packet, entries } };
    }
    return { characterLibrary: packet };
}
export function decodeCharacterLibrary(data, retained) {
    if (data.characterLibrary)
        return data.characterLibrary;
    const packet = data.indexedCharacterLibraryV1;
    if (packet)
        return { ...packet, entries: mapCharacterText(packet.entries, restoreText()) };
    if (retained && data.retainedCharacterEpoch === retained.epoch)
        return retained;
    const catalog = data.characterLibraryCatalog;
    if (retained?.entriesEpoch && catalog?.entriesEpoch === retained.entriesEpoch && catalog.profileId === retained.profileId)
        return { ...catalog, entries: retained.entries };
}
// Process-local HTTP identities only. They never enter an author command,
// a persisted record or the checks that admit a read or a write.
const presetEpochs = new WeakMap();
function presetEpoch(owner) {
    let epoch = presetEpochs.get(owner);
    if (!epoch) {
        epoch = globalThis.crypto.randomUUID();
        presetEpochs.set(owner, epoch);
    }
    return epoch;
}
// A matching id locates the template only. Share individual columns solely
// by the owner's frozen identity, e.g. a prompt edit can keep large extensions.
function encodeDraft({ presets, current }) {
    const entry = presets.findIndex(row => row.presetId === current.presetId);
    if (entry < 0)
        return current;
    const saved = presets[entry].data;
    if (saved === current.data)
        return { entry };
    const edits = { ...current.data };
    for (const key of Object.keys(edits)) {
        if (edits[key] === saved[key])
            delete edits[key];
    }
    return { entry, edits };
}
// Only the HTTP view is shortened. Core has already bound the complete
// library to its read owner. Keep the sampling-limited settings separate.
export function encodePresetDelivery(view, offer) {
    const { presetLibrary: library, snapshot } = view, prior = offer.presetRefsV1;
    if (!prior || !library)
        return view;
    const epochs = { catalog: presetEpoch(library), entries: presetEpoch(library.presets) };
    let catalog;
    if (prior.catalog !== epochs.catalog) {
        // Keep the key in place when referencing an offered list so its
        // position also survives JSON serialization and restoration.
        catalog = { ...library, current: encodeDraft(library), presets: prior.entries === epochs.entries ? null : library.presets };
    }
    const value = snapshot?.readonlyPreset, data = library.current.data;
    if (value?.kind === 'available' && value.preset.prompts === data.prompts
        && value.preset.prompts_unused === data.prompts_unused && value.preset.extensions === data.extensions) {
        const { preset, ...metadata } = value;
        return { ...view, presetLibrary: undefined, snapshot: { ...snapshot, readonlyPreset: undefined },
            presetRefsV1: { epochs, catalog, read: { ...metadata, settings: preset.settings } } };
    }
    return { ...view, presetLibrary: undefined, presetRefsV1: { epochs, catalog } };
}
export function decodePresetDelivery(view, offer) {
    if (!view.presetRefsV1)
        return view;
    const { presetRefsV1: packet, ...rest } = view;
    const { epochs, catalog, read } = packet;
    // Absence refers to the packet captured before this fetch. A later tab
    // switch may already have replaced the next offer.
    const retained = offer.presets?.catalog;
    let presetLibrary = retained;
    if (catalog) {
        const presets = catalog.presets ?? retained.presets;
        let current = catalog.current;
        if ('entry' in current) {
            const { presetId, data } = presets[current.entry];
            current = { presetId, data: current.edits ? { ...data, ...current.edits } : data };
        }
        presetLibrary = { ...catalog, presets, current };
    }
    offer.retainPresets({ epochs, catalog: presetLibrary });
    if (!read)
        return { ...rest, presetLibrary };
    const { settings, ...metadata } = read;
    const { prompts, prompts_unused, extensions } = presetLibrary.current.data;
    const readonlyPreset = { ...metadata, preset: { settings, prompts, prompts_unused, extensions } };
    return { ...rest, presetLibrary, snapshot: { ...view.snapshot, readonlyPreset } };
}
export const AUTHOR_BROWSER_SNAPSHOT_HEADER = 'x-nexttavern-snapshot-v1';
// Only long strings are worth indexing. The position, never a script name or
// a digest, refers to the exact string within this one immutable HTTP reply.
const MIN_INDEXED_TEXT = 256;
function indexText(texts) {
    const seen = new Map();
    for (const [index, text] of texts.entries())
        if (typeof text === 'string' && text.length >= MIN_INDEXED_TEXT)
            seen.set(text, index);
    return seen;
}
function referenceText(rules = []) {
    const seen = indexText(rules);
    let next = rules.length;
    return (text) => {
        if (text.length >= MIN_INDEXED_TEXT) {
            const index = seen.get(text);
            if (index !== undefined)
                return index;
            seen.set(text, next++);
        }
        return text;
    };
}
function restoreText(texts = []) {
    return (text) => {
        if (typeof text === 'number')
            return texts[text];
        if (text.length >= MIN_INDEXED_TEXT)
            texts.push(text);
        return text;
    };
}
// Rules are normalized DTOs. Share only exact replacement strings, never
// a character identity, flags, registration, mutation head or write address.
function mapCharacterText(entries, project) {
    let edited;
    entries.forEach((entry, index) => {
        const rules = entry.regex.rules;
        let changed;
        rules.forEach((rule, i) => {
            const text = rule.replace_string;
            const next = project(text);
            if (text === next)
                return;
            changed ??= rules.slice();
            changed[i] = { ...rule, replace_string: next };
        });
        if (!changed)
            return;
        edited ??= entries.slice();
        edited[index] = { ...entry, regex: { ...entry.regex, rules: changed } };
    });
    return edited ?? entries;
}
// Initial Reader and Helper calls run concurrently. Both may need this
// publication before either can offer its epoch. Reuse the immutable view.
const indexedLibraries = new WeakMap();
function indexCharacterText(entries) {
    let indexed = indexedLibraries.get(entries);
    if (!indexed) {
        const reference = referenceText();
        indexed = mapCharacterText(entries, t => typeof t === 'string' ? reference(t) : t);
        indexedLibraries.set(entries, indexed);
    }
    return indexed;
}
export function encodeSnapshotRefs(snapshot, characterAvatarSha256, library) {
    const { avatarPaths, formatter } = snapshot;
    if (!avatarPaths || !formatter)
        return undefined;
    let referenced = false, reuseCharacter = false;
    const dynamic = formatter.macros.dynamic.map(binding => {
        const path = binding.key === 'userAvatarPath' ? 'user' : binding.key === 'charAvatarPath' ? 'character' : undefined;
        if (path === undefined || binding.value !== avatarPaths[path] || !binding.value?.startsWith('data:'))
            return binding;
        const { value: _, ...read } = binding;
        referenced = true;
        // The formatter owner already hashed this exact, currently admitted path.
        if (path === 'character' && characterAvatarSha256 !== undefined && characterAvatarSha256 === binding.valueSha256)
            reuseCharacter = true;
        return { ...read, valueFromAvatarPath: path };
    });
    const character = snapshot.tavernRegexes?.character;
    const replacements = character && indexText(character.rules.map(rule => rule.replace_string));
    const rules = !replacements?.size ? formatter.rules : formatter.rules.map(rule => {
        if (rule.replaceString.length < MIN_INDEXED_TEXT)
            return rule;
        const index = replacements.get(rule.replaceString);
        if (index === undefined)
            return rule;
        referenced = true;
        return { ...rule, replaceString: index };
    });
    // Name only selects a candidate. The open character can be a different
    // import or an edited branch. Never inherit an ID, flag or revision from it.
    let column;
    if (replacements?.size && character && library) {
        const index = library.entries.findIndex(entry => entry.descriptor.name === character.name);
        const source = library.entries[index]?.regex.rules;
        if (source?.length === character.rules.length && character.rules.every((rule, i) => typeof rule.replace_string === 'string' && rule.replace_string === source[i].replace_string)) {
            column = { characterTextSource: index, tavernRegexes: { ...snapshot.tavernRegexes, character: { ...character,
                        rules: character.rules.map(rule => ({ ...rule, replace_string: null })) } } };
        }
    }
    if (referenced || column)
        return { ...snapshot, ...column, avatarPaths: reuseCharacter ? { user: avatarPaths.user } : avatarPaths,
            formatter: { ...formatter, rules, macros: { ...formatter.macros, dynamic } } };
}
function restoreCharacterText(snapshot, library) {
    if ('characterTextSource' in snapshot && snapshot.characterTextSource !== undefined) {
        const { characterTextSource, ...base } = snapshot;
        const source = library.entries[characterTextSource].regex.rules, character = base.tavernRegexes.character;
        const rules = character.rules.map((rule, i) => ({ ...rule, replace_string: source[i].replace_string }));
        return { ...base, tavernRegexes: { ...base.tavernRegexes, character: { ...character, rules } } };
    }
    return snapshot;
}
export function decodeSnapshotRefs(snapshot, offer, library) {
    const { avatarPaths, formatter } = snapshot;
    if (!avatarPaths || !formatter)
        return snapshot;
    // An absent character path references the exact image offered with this
    // request. An explicit null is a current avatar removal.
    const reused = avatarPaths.character === undefined;
    const paths = { user: avatarPaths.user, character: reused ? offer.characterAvatar.value : avatarPaths.character };
    let next = reused ? offer.characterAvatar : undefined;
    const dynamic = formatter.macros.dynamic.map(binding => {
        if (!reused && binding.key === 'charAvatarPath' && paths.character?.startsWith('data:') && binding.valueSha256
            && ('valueFromAvatarPath' in binding ? binding.valueFromAvatarPath === 'character' : binding.value === paths.character))
            next = { value: paths.character, sha256: binding.valueSha256 };
        if (!('valueFromAvatarPath' in binding))
            return binding;
        const { valueFromAvatarPath, ...read } = binding;
        return { ...read, value: paths[valueFromAvatarPath] };
    });
    // Formatter references resolve against the restored character, then
    // Reader fragment references resolve against that formatter.
    const current = restoreCharacterText(snapshot, library);
    const rules = formatter.rules.map(rule => typeof rule.replaceString === 'string' ? rule :
        { ...rule, replaceString: current.tavernRegexes.character.rules[rule.replaceString].replace_string });
    offer?.retainAvatar?.(next);
    return { ...current, avatarPaths: paths, formatter: { ...formatter, rules, macros: { ...formatter.macros, dynamic } } };
}
// A text reference is local to one response. The formatter comes first,
// then document HTML and fragment parts in wire order. A reference never
// replaces a document's origin, write permission, plan hash or attribute data.
function mapReaderFragments(fragments, project) {
    return fragments.map(fragment => fragment.kind === 'text' ? fragment : { ...fragment, parts: fragment.parts.map(project) });
}
function* displaySegments(fragments) {
    for (const fragment of fragments) {
        if (fragment.kind === 'text')
            yield fragment.text;
        // Worldbook pages wrap the message. Only regex replacements belong to
        // the display string, including the results of macros and captures.
        else if ('ruleId' in fragment.origin)
            for (const part of fragment.parts)
                yield part.text;
    }
}
function matchesDisplay({ displayText, fragments, rawText }) {
    if (!fragments)
        return displayText === rawText;
    let offset = 0;
    for (const text of displaySegments(fragments)) {
        if (!displayText.startsWith(text, offset))
            return false;
        offset += text.length;
    }
    return offset === displayText.length;
}
export function encodeReaderContent(rows, { snapshot, program }) {
    const reference = referenceText(snapshot.formatter?.rules.map(rule => rule.replaceString));
    const documents = program.documents.map(document => {
        const html = reference(document.html);
        return typeof html === 'string' ? document : { ...document, html };
    });
    const encoded = rows.map(row => {
        const { rawText, displayText, fragments } = row;
        // Depth is a hint, not an identity. Hidden messages and openings can
        // shift positions. Keep the literal on a miss without scanning history.
        const index = snapshot.messages.length - 1 - row.depth;
        return { ...row,
            rawText: rawText.length >= MIN_INDEXED_TEXT && snapshot.messages[index]?.message === rawText ? index : rawText,
            displayText: displayText.length >= MIN_INDEXED_TEXT && matchesDisplay(row) ? null : displayText,
            ...fragments ? { fragments: mapReaderFragments(fragments, part => {
                    const text = reference(part.text);
                    return typeof text === 'string' ? part : { ...part, text };
                }) } : {} };
    });
    return { rows: encoded, program: { ...program, documents } };
}
function referencedPart(part) {
    return typeof part.text === 'number';
}
export function decodeReaderContent(rows, program, snapshot) {
    const resolve = restoreText(snapshot.formatter?.rules.map(rule => rule.replaceString));
    const documents = program.documents.map(document => ({ ...document, html: resolve(document.html) }));
    const decoded = rows.map(row => {
        const rawText = typeof row.rawText === 'string' ? row.rawText : snapshot.messages[row.rawText].message;
        const { fragments, ...fields } = row;
        if (!fragments)
            return { ...fields, rawText, displayText: row.displayText ?? rawText };
        const restored = mapReaderFragments(fragments, part => {
            if (referencedPart(part))
                return { ...part, text: resolve(part.text) };
            resolve(part.text);
            return part;
        });
        return { ...fields, rawText, fragments: restored, displayText: row.displayText ?? [...displaySegments(restored)].join('') };
    });
    return { rows: decoded, program: { ...program, documents } };
}
/** The four reply envelopes can carry the same snapshot. Map it at the HTTP
 * boundary only, leaving operations, receipts and Source data untouched. */
export function mapBrowserSnapshot(reply, map) {
    if (reply.kind === 'attached')
        return { ...reply, attachment: { ...reply.attachment, snapshot: map(reply.attachment.snapshot) } };
    if (reply.kind === 'generation-invocation') {
        const { invocation } = reply;
        if ('snapshot' in invocation && invocation.snapshot)
            return { ...reply, invocation: { ...invocation, snapshot: map(invocation.snapshot) } };
    }
    else if ('snapshot' in reply && reply.snapshot)
        return { ...reply, snapshot: map(reply.snapshot) };
    else if ('reply' in reply && 'snapshot' in reply.reply && reply.reply.snapshot)
        return { ...reply, reply: { ...reply.reply, snapshot: map(reply.reply.snapshot) } };
    return reply;
}
