// Generated from runtime/alpha3/src/core/roleplay-record-json.ts; edit the TypeScript source.
// Persisted record hashes use UTF-16 key order, omit undefined object fields and
// encode undefined array values as null. Do not replace this with export JSON's
// locale-aware ordering: that would invalidate existing record CAS hashes.
export function appendStableJson(item, write, objectField = false, writeEncoded) {
    if (item === undefined) {
        write('null');
        return;
    }
    if (item === null || typeof item !== 'object') {
        const scalar = JSON.stringify(item);
        write(scalar === undefined ? (objectField ? 'undefined' : '') : scalar);
        return;
    }
    if (writeEncoded?.(item))
        return;
    if (Array.isArray(item)) {
        write('[');
        const length = item.length;
        for (let index = 0; index < length; index++) {
            if (index)
                write(',');
            // map/join leaves holes empty, but explicit undefined becomes null.
            if (index in item)
                appendStableJson(item[index], write, false, writeEncoded);
        }
        write(']');
        return;
    }
    const record = item;
    const keys = Object.keys(record);
    // Most persisted rows have only a handful of fields. Order those keys
    // in place without allocating a sort buffer for every nested object.
    if (keys.length > 32)
        keys.sort();
    else
        for (let index = 1; index < keys.length; index++) {
            const key = keys[index];
            let slot = index;
            while (slot && keys[slot - 1] > key) {
                keys[slot] = keys[slot - 1];
                slot--;
            }
            keys[slot] = key;
        }
    write('{');
    let first = true;
    for (const key of keys) {
        const value = record[key];
        if (value === undefined)
            continue;
        if (!first)
            write(',');
        first = false;
        write(JSON.stringify(key));
        write(':');
        appendStableJson(value, write, true, writeEncoded);
    }
    write('}');
}
export function stableJson(value) {
    if (value === undefined)
        return 'null';
    if (value === null || typeof value !== 'object')
        return JSON.stringify(value);
    const chunks = [];
    // Join once so nested records do not copy their descendants at every level.
    appendStableJson(value, fragment => { chunks.push(fragment); });
    return chunks.join('');
}
