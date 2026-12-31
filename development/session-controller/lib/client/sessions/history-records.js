// Generated from runtime/alpha3/compat/session-controller/src/client/sessions/history-records.ts; edit the TypeScript source.
/** Client range access and type narrowing for aligned Session history records. */
/**
 * Narrow aligned wire records to their Client event types without allocation.
 * @param records - validated history transport records.
 * @returns the same record array with typed inner events.
 */
export function historyEntries(records) {
    // Both views share the same validated objects.
    const aligned = records;
    return aligned;
}
/**
 * View durable window entries, which the Client received as validated wire records, as those records again.
 * @param entries - durable entries taken from the event window.
 * @returns the same array typed as history transport records.
 */
export function historyRecords(entries) {
    const aligned = entries;
    return aligned;
}
/**
 * Read the first logical sequence represented by one wire record.
 * @param record - validated Session event.
 * @returns inclusive first Session sequence.
 */
export function historyRecordFirstSeq(record) {
    return record.event.seq;
}
/**
 * Read the final logical sequence represented by one wire record.
 * @param record - validated Session event.
 * @returns inclusive final Session sequence.
 */
export function historyRecordLastSeq(record) {
    return record.event.seq;
}
