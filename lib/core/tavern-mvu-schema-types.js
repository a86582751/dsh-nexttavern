// Generated from runtime/alpha3/src/core/tavern-mvu-schema-types.ts; edit the TypeScript source.
export const MVU_SCHEMA_BOUNDS = Object.freeze({ sourceBytes: 1048576, programBytes: 4194304, scripts: 64,
    syntaxTokens: 64000, syntaxDepth: 128, inputBytes: 8388608, outputBytes: 2097152,
    valuesBytes: 1048576, dataNodes: 32000, dataDepth: 32, arrayLength: 4096,
    evaluationNodes: 131072, evaluationDepth: 66, traceSteps: 64,
    vmMemoryBytes: 134217728, vmStackBytes: 1048576, vmDeadlineMs: 2000, parentDeadlineMs: 5000 });
export const MVU_SCHEMA_LIBRARY_PINS = Object.freeze({
    zod: { packageName: 'zod', version: '4.4.3', globalName: 'z' },
    lodash: { packageName: 'lodash', version: '4.18.1', globalName: '_' },
    'mvu-201': { packageName: 'nexttavern-mvu-201-core', version: '0.201.0-008f1551', globalName: 'NextTavernMvu201' },
    'mvu-196': { packageName: 'nexttavern-mvu-196-core', version: '0.196.0-d03b7dc8', globalName: 'NextTavernMvu196' },
});
/** The two computational guests occupy the same slot. Only zod and
 * lodash can be bound as named imports in an author program. */
export function schemaLibrarySlot({ kind }) {
    return kind === 'mvu-196' || kind === 'mvu-201' ? 'mvu' : kind;
}
export function mvuSchemaGuest(libraries) {
    const kind = libraries.find(library => schemaLibrarySlot(library) === 'mvu')?.kind;
    if (kind !== 'mvu-196' && kind !== 'mvu-201')
        throw Error('SCHEMA_LIBRARY_UNAVAILABLE');
    return kind;
}
