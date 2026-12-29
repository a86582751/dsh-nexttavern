// Generated from runtime/alpha3/src/core/tavern-task-worldbook.ts; edit the TypeScript source.
/** Prepare the single reference document for inline numerical maintenance.
 * Only the caller's transport copy is edited. Reads, recovery and standalone
 * work keep the complete job. All text and offsets come from the current turn. */
import { fenceCardContent } from './tavern-card.js';
export const MAINTENANCE_BOOK_MIN_CHARS = 2048;
const communityHeading = '本轮维护资料。communityPreset 是预设底稿。如待办有 insert，将其 text 插入底稿的 offsetUTF16 位置一次。'
    + 'beforeFinalLore 如有值，是紧随该段的 finalLore 下标。worldbook 按下标引用，顺序和身份以待办为准。\n';
const loreHeading = '本轮维护资料。以下 worldbook 按下标供待办引用，条目顺序和身份以待办的 finalLore 为准。\n';
const presetReference = '本轮维护资料 communityPreset';
const rangeRef = (name, start, end) => ({ currentContextRef: name + ' 中的 UTF-16 区间 [' + start + ',' + end + ')' });
const refCost = '{"currentContextRef":""}'.length;
/** Keep local references available for a changed preset or a tight budget.
 * A short literal usually costs less than its reference. Its location still
 * matters when the literal is the only addition to a previously sent book. */
function locateSection(groups, lore, recurring, previousBook) {
    if (!Array.isArray(groups))
        return;
    const index = groups.findIndex(group => group.id === 'roleplay:community-preset');
    const group = groups[index], section = group?.text;
    if (typeof section !== 'string' || !section)
        return;
    const local = `本任务 authorGroups[${index}].text`;
    const previous = !recurring && section.length >= MAINTENANCE_BOOK_MIN_CHARS ? previousBook?.() : undefined;
    const compare = previous?.startsWith(communityHeading);
    const ranges = new Map();
    let linked = false;
    for (const [i, entry] of lore.entries()) {
        const text = entry.text;
        if (typeof text !== 'string' || !text || (!recurring && !compare && text.length < 256))
            continue;
        const start = section.indexOf(text);
        if (start < 0)
            continue;
        const end = start + text.length, ref = rangeRef(recurring ? presetReference : local, start, end);
        if (text.length <= ref.currentContextRef.length + refCost) {
            if (recurring || compare)
                ranges.set(i, { start, end, short: true });
            continue;
        }
        entry.text = ref;
        linked = true;
        if (recurring || compare)
            ranges.set(i, { start, end });
    }
    if (linked && ranges.size)
        return { group, section, local, ranges, previous };
}
function separator(text, start, direction) {
    if (text[start] !== '\n')
        return 0;
    return text[start + direction] === '\n' ? 2 : 1;
}
/** Entries in one lore slot use LF. Separate system prompts can use two.
 * Remove the narrower adjacent separator once. Leave ambiguous edits local
 * unless the resulting whole document matches the last actual publication. */
function communityBase({ section, ranges }) {
    let extra;
    for (const range of ranges.values()) {
        if (range.fixed)
            continue;
        if (extra)
            return;
        extra = range;
    }
    if (!extra)
        return { section };
    const left = separator(section, extra.start - 1, -1), right = separator(section, extra.end, 1);
    if (!left && !right)
        return;
    const takeRight = right && (!left || right <= left);
    const start = takeRight ? extra.start : extra.start - left, end = takeRight ? extra.end + right : extra.end;
    let beforeFinalLore;
    for (const [index, range] of ranges) {
        if (range === extra)
            continue;
        if (range.start < end && range.end > start)
            return;
        if (range.start === extra.end + right)
            beforeFinalLore = index;
    }
    return { section: section.slice(0, start) + section.slice(end),
        insert: { offsetUTF16: start, text: section.slice(start, end), beforeFinalLore } };
}
function linkSection({ group, local, previous, ranges }, lore, insert) {
    group.text = { currentContextRef: presetReference, ...insert ? { insert } : {} };
    if (!previous && !insert)
        return;
    for (const [index, { start, end, short }] of ranges) {
        let offset = 0, name = presetReference;
        if (insert && start >= insert.offsetUTF16) {
            if (start < insert.offsetUTF16 + insert.text.length) {
                name = local + '.insert.text';
                offset = insert.offsetUTF16;
            }
            else
                offset = insert.text.length;
        }
        if (!short || name !== presetReference)
            lore[index].text = rangeRef(name, start - offset, end - offset);
    }
}
function restoreSection({ group, section, local, ranges }, lore) {
    group.text = section;
    for (const [index, { start, end, short }] of ranges) {
        lore[index].text = short ? section.slice(start, end) : rangeRef(local, start, end);
    }
}
export function prepareMaintenanceWorldbook(context, indices, recurringCommunity, previousBook) {
    const lore = context?.finalLore;
    if (!Array.isArray(lore))
        return;
    const section = locateSection(context?.authorGroups, lore, !!(indices && recurringCommunity), indices ? previousBook : undefined);
    if (!indices)
        return;
    const texts = [], slots = [];
    let netChars = 0;
    for (const index of indices) {
        const range = section?.ranges.get(index);
        if (range) {
            range.fixed = true;
            continue;
        }
        const text = lore[index]?.text;
        if (typeof text !== 'string')
            continue;
        const currentContextRef = `本轮维护资料 worldbook[${texts.length}]`;
        const saved = text.length - currentContextRef.length - refCost;
        if (saved <= 0)
            continue;
        texts.push(text);
        slots.push({ index, currentContextRef });
        netChars += saved;
    }
    let text;
    if (section) {
        const base = communityBase(section);
        const render = (communityPreset) => communityHeading +
            fenceCardContent(JSON.stringify({ worldbook: texts, communityPreset }), 'worldbook', { stable: true });
        // A conditional entry can remain active long enough to make the full
        // preset appear stable. Prefer an established base across that transition.
        const previous = section.previous ?? (base?.insert ? previousBook?.() : undefined);
        if (previous && base && previous === render(base.section)) {
            linkSection(section, lore, base.insert);
            text = previous;
        }
        else if (recurringCommunity) {
            linkSection(section, lore);
            text = render(section.section);
        }
    }
    // A changed community section cannot displace an independently useful
    // book. Only the section stays in the task when the combined form misses.
    if (!text) {
        if (netChars < MAINTENANCE_BOOK_MIN_CHARS)
            return;
        text = loreHeading + fenceCardContent(JSON.stringify({ worldbook: texts }), 'worldbook', { stable: true });
    }
    for (const { index, currentContextRef } of slots)
        lore[index].text = { currentContextRef };
    return { text, restore() {
            if (section)
                restoreSection(section, lore);
            for (const [slot, { index }] of slots.entries())
                lore[index].text = texts[slot];
        } };
}
