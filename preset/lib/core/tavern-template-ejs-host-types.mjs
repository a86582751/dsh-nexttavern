// Generated from runtime/alpha3/src/core/tavern-template-ejs-host-types.mts; edit the TypeScript source.
/** A loreKey include has no separate literal body. The v3 host binds the
 * digest and source pointer to snapshot.lore and resolves the entry before
 * macro projection. A projected render body has its own text and no loreKey. */
export function tavernSourceLoreIncludesV1(lore) {
    return lore.map(({ key, sourcePointer, sourceSnapshotSha256, contentSha256 }) => ({
        id: key, loreKey: key, sourcePointer, sourceSnapshotSha256, contentSha256, text: ''
    }));
}
