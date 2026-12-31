// Generated from runtime/alpha3/src/core/roleplay-mvu-display-facts.ts; edit the TypeScript source.
export const mvuStructuredProtocol = (kind) => kind === 'mvu-201' ? 'mvu-201-008f' : 'mvu-196-d03';
export const isMvuStructuredProtocol = (value) => value === 'mvu-201-008f' || value === 'mvu-196-d03';
export const isMvuDisplayProtocol = (value) => value === 'native-jsonpatch-v1' || value === 'native-mvu-update-v2' || isMvuStructuredProtocol(value);
const identifier = (value) => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(value);
const hash = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
export function acceptedMvuDisplayUpdate(ownerSessionId, canonical, protocol) {
    if (!identifier(ownerSessionId) || !identifier(canonical.messageId)
        || !Number.isSafeInteger(canonical.seq) || canonical.seq < 0
        || !hash(canonical.versionSha256) || !hash(canonical.narrativeSha256)
        || !isMvuDisplayProtocol(protocol))
        return undefined;
    return Object.freeze({ schemaVersion: 1, encoding: 'native-mvu-accepted-display-update-v1',
        ownerSessionId, canonical: Object.freeze({ seq: canonical.seq, messageId: canonical.messageId,
            versionSha256: canonical.versionSha256, narrativeSha256: canonical.narrativeSha256 }), protocol });
}
export function indexMvuDisplayUpdates(updates) {
    const bySeq = new Map();
    for (const update of updates) {
        const seq = update.canonical.seq;
        const related = bySeq.get(seq);
        if (related)
            related.push(update);
        else
            bySeq.set(seq, [update]);
    }
    return bySeq;
}
export function matchMvuDisplayUpdate(updates, target) {
    let match;
    for (const update of updates) {
        const item = update.canonical;
        if (item.seq !== target.seq || item.messageId !== target.messageId)
            continue;
        if (match || item.versionSha256 !== target.versionSha256 || item.narrativeSha256 !== target.narrativeSha256)
            return;
        match = update;
    }
    return match;
}
/** Ambiguous identities omit hints; display formatting can never make the
 * original authority/fork/recovery contract fail or select a guessed version. */
export function formatMvuDisplayUpdates(inputs) {
    const updates = new Map(), conflicts = new Set();
    for (const input of inputs) {
        if (input.schemaVersion !== 1 || input.encoding !== 'native-mvu-accepted-display-update-v1')
            continue;
        const item = acceptedMvuDisplayUpdate(input.ownerSessionId, input.canonical, input.protocol);
        if (!item)
            continue;
        const key = `${item.ownerSessionId}:${item.canonical.seq}:${item.canonical.messageId}`;
        const previous = updates.get(key);
        if (previous && (previous.protocol !== item.protocol
            || previous.canonical.versionSha256 !== item.canonical.versionSha256
            || previous.canonical.narrativeSha256 !== item.canonical.narrativeSha256))
            conflicts.add(key);
        else
            updates.set(key, item);
    }
    return Object.freeze([...updates].filter(([key]) => !conflicts.has(key)).map(([, item]) => item));
}
