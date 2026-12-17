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
    return { characterLibrary: packet };
}
export function decodeCharacterLibrary(data, retained) {
    if (data.characterLibrary)
        return data.characterLibrary;
    if (retained && data.retainedCharacterEpoch === retained.epoch)
        return retained;
    const catalog = data.characterLibraryCatalog;
    if (retained?.entriesEpoch && catalog?.entriesEpoch === retained.entriesEpoch && catalog.profileId === retained.profileId)
        return { ...catalog, entries: retained.entries };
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
    const rules = snapshot.formatter?.rules.map(rule => rule.replaceString) ?? [];
    const seen = indexText(rules);
    let next = rules.length;
    function reference(text) {
        if (text.length >= MIN_INDEXED_TEXT) {
            const index = seen.get(text);
            if (index !== undefined)
                return index;
            seen.set(text, next++);
        }
        return text;
    }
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
    const texts = snapshot.formatter?.rules.map(rule => rule.replaceString) ?? [];
    function resolve(text) {
        if (typeof text === 'number')
            return texts[text];
        if (text.length >= MIN_INDEXED_TEXT)
            texts.push(text);
        return text;
    }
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
