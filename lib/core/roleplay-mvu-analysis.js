// Generated from runtime/alpha3/src/core/roleplay-mvu-analysis.ts; edit the TypeScript source.
import { withTavernLock } from './tavern-task-support.js';
export const mvuAnalysisStoryText = (text) => text.replace(/<UpdateVariable>[\s\S]*?<\/UpdateVariable>/gi, '');
const updateLabel = /\[mvu_update\]/i, plotLabel = /\[mvu_plot\]/i;
function primaryBook(captured, catalog) {
    const plan = catalog.plan, primaryAddress = captured.bookContext?.primary?.address.bookId;
    return plan.boundBooks
        ? plan.boundBooks.find(book => book.plan.source.encoding === 'author-worldbook-source-reference-v1'
            && book.plan.source.bookId === primaryAddress)?.plan.bookId
        : captured.source.original.primary.binding === 'proven-absence' ? undefined : plan.bookId;
}
const entryComment = ({ raw }) => typeof raw?.comment === 'string' ? raw.comment : '';
/** Only a tagged entry in the current primary book establishes capability.
 * Enabled and lookup state remain the lore evaluator's responsibility. */
export function hasMvuAnalysisLore(captured, catalog) {
    const primary = primaryBook(captured, catalog);
    return primary !== undefined && catalog.entries.some(row => {
        if (row.bookId !== primary)
            return false;
        const comment = entryComment(row);
        return updateLabel.test(comment) || plotLabel.test(comment);
    });
}
export function mvuAnalysisLorePartition(captured, catalog) {
    const primary = primaryBook(captured, catalog);
    if (primary === undefined)
        return;
    const supported = new Set(), byEntry = catalog.entries.map(row => {
        const { entry, bookId } = row, comment = entryComment(row);
        const update = updateLabel.test(comment), plot = plotLabel.test(comment);
        if (update || plot)
            supported.add(bookId);
        return { id: entry.entryId, bookId, update, plot };
    });
    if (!supported.has(primary))
        return;
    return {
        narrativeExcluded: byEntry.filter(entry => entry.update && !entry.plot).map(entry => entry.id),
        analysisExcluded: byEntry.filter(entry => !supported.has(entry.bookId) || entry.plot && !entry.update).map(entry => entry.id),
    };
}
const defaultRecord = Object.freeze({ schemaVersion: 1, revision: 0, mode: 'inline' });
function isMode(value) {
    return value === 'inline' || value === 'extra';
}
/** Conversation preferences apply when the next player work is admitted. */
export function createRoleplayMvuAnalysis({ table, rootOf, availability }) {
    const key = (sessionId) => `${rootOf(sessionId)}__mvu-analysis`;
    function record(address) {
        const value = table.get(address);
        if (value === undefined)
            return defaultRecord;
        if (value?.schemaVersion !== 1 || !Number.isSafeInteger(value.revision) || value.revision < 1 || !isMode(value.mode))
            throw Error('MVU 解析设置损坏');
        return value;
    }
    return {
        mode(sessionId) { return record(key(sessionId)).mode; },
        async read(sessionId) {
            const capability = await availability(sessionId).catch(() => ({
                available: false, reason: '当前卡片的 MVU 来源暂时不可用'
            }));
            const { mode, revision } = record(key(sessionId));
            return { ok: true, mode, revision, ...capability };
        },
        async save(sessionId, mode, expectedRevision) {
            if (!isMode(mode) || !Number.isSafeInteger(expectedRevision))
                throw Error('请指定 MVU 解析方式和设置版本');
            const address = key(sessionId);
            await withTavernLock(table, address, async () => {
                const prior = record(address);
                if (prior.revision !== expectedRevision)
                    throw Error('MVU 解析设置已更新，请刷新后重试');
                if (prior.mode !== mode)
                    await table.put(address, { schemaVersion: 1, revision: prior.revision + 1, mode });
            });
        },
    };
}
