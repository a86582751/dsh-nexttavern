// Generated from runtime/alpha3/compat/session-controller/src/client/transport.ts; edit the TypeScript source.
/** Session-specific adapters for Gateway-owned Remote stream lifecycles. */
import { RemoteError } from '@deepseek-ai/dsh-typert-protocol';
import { RemoteJournalStream, RemoteSnapshotStream, RemoteStreamCarrierError, } from '@deepseek-ai/dsh-api-gateway/client';
import { tailPageStart } from './sessions/buffered-pages.js';
import { historyEntries, historyRecordFirstSeq, historyRecordLastSeq, historyRecords, } from './sessions/history-records.js';
import { assertSessionWireEvent } from './session-wire-event.js';
export { SESSION_SEARCH_RESULT_LIMIT, } from '../types.js';
function toSessionJournalChange(change) {
    switch (change.type) {
        case 'replace':
        case 'prepend':
            return { ...change, entries: historyEntries(change.entries) };
        case 'append': {
            return {
                type: 'append',
                entry: change.entry,
            };
        }
        case 'notification':
            return { type: 'assistant-stream', frame: change.notification };
    }
}
/**
 * Create the Host-wide Session control snapshot stream.
 * @param remote - generated Session namespace and Gateway stream factory.
 * @param options - Session state destinations.
 * @returns an unstarted stream owned by the Client Session runtime.
 */
export function createSessionControlStream(remote, options) {
    const stream = remote.$stream({
        name: 'session control stream',
        open: signal => remote.session.control(signal),
        ended: accepted => accepted
            ? new RemoteStreamCarrierError('session control stream ended without a terminal result')
            : new Error('session control stream ended before its opening snapshot'),
        ...(options.carrierFailed === undefined ? {} : { carrierFailed: options.carrierFailed }),
    });
    return new RemoteSnapshotStream(stream, {
        name: 'session control stream',
        isSnapshot: (frame) => frame.type === 'baseline',
        replace: options.accept,
        update: options.accept,
        failed: options.failed,
    });
}
/**
 * Gateway-owned event journal bound to one ordinary or direct-subagent Session address. Pages before the published
 * window come from buffered records first and from the Host after they run out; a replaced window drops the buffer.
 */
export class SessionEventStream extends RemoteJournalStream {
    remote;
    address;
    /**
     * @param remote - generated Session namespace and Gateway stream factory.
     * @param address - durable ordinary-Session or direct-subagent address.
     * @param options - Session event-window destinations.
     */
    constructor(remote, address, options) {
        const buffered = { records: [], hostHasMore: false };
        super(remote, {
            name: 'session event stream',
            emptyCursor: -1,
            entries: page => page.records,
            hasMore: page => page.hasMore,
            first: historyRecordFirstSeq,
            last: historyRecordLastSeq,
            compare: (left, right) => left - right,
            follows: (left, right) => right === left + 1,
            publish: (change) => {
                if (change.type === 'replace')
                    buffered.records = [];
                options.publish(toSessionJournalChange(change));
            },
            ...(options.carrierFailed === undefined
                ? {}
                : { carrierFailed: options.carrierFailed }),
            failed: options.failed,
        });
        this.remote = remote;
        this.address = address;
        this.buffered = buffered;
    }
    buffered;
    /**
     * Release the start of the published window into memory; later pages before the window return it without a
     * request.
     * @param entries - durable entries at the window's start, oldest first, that the window no longer shows.
     * @param firstSeq - seq of the first entry the window still shows.
     * @param hostHasMore - whether the Host has history before `entries`; ignored while older entries are buffered.
     */
    bufferOlder(entries, firstSeq, hostHasMore) {
        if (this.buffered.records.length === 0)
            this.buffered.hostHasMore = hostHasMore;
        this.buffered.records = [...this.buffered.records, ...historyRecords(entries)];
        this.releaseBefore(firstSeq);
    }
    /** @inheritdoc */
    async *follow(request, signal) {
        let assistantRevision;
        for await (const frame of this.remote.session.follow({
            address: this.address,
            activate: true,
            assistantStream: true,
            ...this.repairRequest(request),
        }, signal)) {
            if (frame.type === 'snapshot') {
                for (const record of frame.records)
                    assertSessionWireEvent(record.event);
                if (frame.assistantStream === undefined) {
                    throw new RemoteError('gateway/internal', 'session assistant stream omitted its opted-in opening baseline', {});
                }
                assistantRevision = frame.assistantStream.revision;
                yield {
                    type: 'opened',
                    cursor: frame.cursor,
                    page: {
                        header: frame.header,
                        records: frame.records,
                        hasMore: frame.hasMore,
                        projections: frame.projections,
                        assistantStream: frame.assistantStream,
                    },
                };
                continue;
            }
            if (frame.type === 'assistant-stream') {
                const expected = (assistantRevision ?? 0) + 1;
                if (frame.frame.revision !== expected) {
                    throw new RemoteStreamCarrierError(`session assistant stream skipped revision ${String(expected)}`);
                }
                assistantRevision = frame.frame.revision;
                yield { type: 'notification', notification: frame.frame };
                continue;
            }
            assertSessionWireEvent(frame.event);
            yield { type: 'entry', entry: frame };
        }
    }
    /** @inheritdoc */
    async readPage(request, throughSeq, signal) {
        const buffered = this.buffered.records;
        // Only a page before the window reads the buffer; a gap repair without beforeSeq reads the Host.
        if (request.beforeSeq !== undefined && buffered.length > 0) {
            const start = tailPageStart(buffered, request.turnWindow);
            this.buffered.records = buffered.slice(0, start);
            return { records: buffered.slice(start), hasMore: start > 0 || this.buffered.hostHasMore };
        }
        const result = await this.remote.session.events({ address: this.address, throughSeq, ...request }, signal);
        if (!result.ok)
            throw result.error;
        for (const record of result.value.records)
            assertSessionWireEvent(record.event);
        return result.value;
    }
    /** @inheritdoc */
    repairRequest(request) {
        return {
            ...(request.maxMessages === undefined ? {} : { maxMessages: request.maxMessages }),
            ...(request.turnWindow === undefined ? {} : { turnWindow: request.turnWindow }),
        };
    }
}
