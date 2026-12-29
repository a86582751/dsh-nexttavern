// Generated from runtime/alpha3/src/core/roleplay-tavern-layout.ts; edit the TypeScript source.
/** Native layout data comes from actual author/Phase-A producers. This module
 * checks complete section preimages and expresses chat anchors; only Native
 * resolves those anchors against its real envelope/Session preview. */
import { nativeInputSha256 } from 'dsh-nexttavern-native-agent-loop';
import { recordSha256, sha256 } from './roleplay-data.js';
import { createStableRoleplayFence } from './roleplay-context.js';
export const TAVERN_NATIVE_LAYOUT_SLOTS_V1 = Object.freeze([
    Object.freeze({ name: 'roleplay:lore-before-character', order: 149 }),
    Object.freeze({ name: 'roleplay:lore-after-character', order: 151 }),
    Object.freeze({ name: 'roleplay:lore-before-examples', order: 163 }),
    Object.freeze({ name: 'roleplay:examples', order: 164 }),
    Object.freeze({ name: 'roleplay:lore-after-examples', order: 165 }),
]);
export const TAVERN_NATIVE_AUTHOR_SECTION_ORDERS_V1 = Object.freeze({ 'roleplay:cards': 150, 'roleplay:rules': 160 });
const sectionOrders = Object.freeze({ ...TAVERN_NATIVE_AUTHOR_SECTION_ORDERS_V1,
    ...Object.fromEntries(TAVERN_NATIVE_LAYOUT_SLOTS_V1.map(({ name, order }) => [name, order])) });
export const TAVERN_NATIVE_OWNED_SECTION_NAMES_V1 = Object.freeze([
    'roleplay:lore-before-character', 'roleplay:cards', 'roleplay:lore-after-character', 'roleplay:rules',
    'roleplay:lore-before-examples', 'roleplay:examples', 'roleplay:lore-after-examples',
]);
export const TAVERN_NATIVE_LAYOUT_POLICY_V1 = Object.freeze({ schemaVersion: 1,
    encoding: 'roleplay-tavern-native-layout-policy-v1',
    system: 'exact-owned-section-preimage-and-final-assembly-order',
    examples: 'native-author-samples-group; field-producer-residual; material-only-split',
    authorsNote: 'native-director-notes-anchor-v1; exact-current-phase-a-produced-user-message',
    authorsNoteConfiguration: 'explicit-owned-native-layout-adaptation; no-claim-of-captured-st-user-an-settings',
    chat: 'native-preview-resolved-selected-anchor-or-canonical-depth',
    namedOutlet: 'explicit-macro-consumption-only; never-automatic-append',
    persistentNative: 'resolved-numeric-v1; original-versioned-intent-retained-in-bound-core-plan',
});
export const TAVERN_NATIVE_LAYOUT_POLICY_SHA256 = recordSha256(TAVERN_NATIVE_LAYOUT_POLICY_V1);
const slotFor = Object.freeze({ 'before-character': 'roleplay:lore-before-character',
    'after-character': 'roleplay:lore-after-character', 'before-examples': 'roleplay:lore-before-examples',
    'after-examples': 'roleplay:lore-after-examples' });
function fail(code) { throw Error(code); }
const freeze = (value) => {
    if (value && typeof value === 'object') {
        for (const child of Object.values(value))
            freeze(child);
        Object.freeze(value);
    }
    return value;
};
export const MAINTENANCE_WORLDBOOK = 'maintenance-worldbook';
/** Keep the original pending phase complete for retries and recovery. Only
 * Native moves its separate reference document, using the exact selected
 * message as both the projection target and the source of the moved bytes.
 * A reminder still refers to a complete earlier phase of this turn. */
export function layoutMaintenanceWorldbook(selected, turn, previousTarget) {
    // A partial submit may leave only unrelated jobs in the newest phase.
    // Stop at the player: no document from an older turn is a candidate.
    let phaseIndex = selected.messages.length;
    while (phaseIndex > 0) {
        const row = selected.messages[--phaseIndex];
        if (row.role !== 'user')
            continue;
        const source = row.message.source;
        if (source?.kind === 'user')
            return;
        if (source?.kind === 'roleplay-tasks' && source.stage === 'after-story' && source.turn === turn
            && source.worldbookBlock === 0)
            break;
    }
    if (!phaseIndex)
        return;
    const phase = selected.messages[phaseIndex];
    const block = phase.message.content[0];
    if (block?.type !== 'text')
        return;
    // Reuse an exact, still visible placement. At the opening, put the book
    // after the Story phase marker so retiring the first numerical snapshot
    // does not invalidate the whole book. Later changes stay by a recent player.
    const target = previousTarget(block.text);
    let latest, previous, opening;
    const phases = [phase];
    for (let i = phaseIndex - 1; i >= 0; i--) {
        const row = selected.messages[i];
        // A chat import can leave its own user input before the opening.
        // It is not a player turn on which to hang the current reference.
        if (opening && !previous && row.role === 'assistant' && row.message.source?.kind === 'programmatic')
            break;
        if (row.role !== 'user')
            continue;
        const source = row.message.source;
        // A partial submission or a failed operation can require new instructions.
        // Keep every dispatch visible, but move identical copies of this turn's
        // document together. Other jobs may carry a different reference table.
        if (!latest && source?.kind === 'roleplay-tasks' && source.stage === 'after-story'
            && source.turn === turn && source.worldbookBlock === 0) {
            const earlier = row.message.content[0];
            if (earlier?.type === 'text' && earlier.text === block.text)
                phases.push(row);
            continue;
        }
        // Casting announces Story only after its tool result. The stable
        // boundary is the leading phase before the player in either mode.
        const leadingPhase = latest && source?.kind === 'roleplay-tasks'
            && (source.stage === 'story' || source.stage === 'character-cast');
        if (!leadingPhase && source?.kind !== 'user')
            continue;
        if (target && row.eventSeq === target.seq && row.id === target.id && row.messageSha256 === target.messageSha256) {
            previous = row;
            break;
        }
        if (leadingPhase) {
            if (!previous && !opening)
                opening = row;
        }
        else if (!latest)
            latest = row;
        else if (!previous) {
            previous = row;
            if (!target)
                break;
        }
    }
    const placement = previous ?? opening ?? latest;
    if (!placement)
        return;
    const insertion = {
        contributionRef: MAINTENANCE_WORLDBOOK, sourceSha256: phase.messageSha256,
        renderedText: block.text, renderedSha256: sha256(block.text), stableOrder: 0, requestedRole: 'user',
        anchor: { schemaVersion: 1, encoding: 'native-selected-message-anchor-v1', side: 'after',
            target: { id: placement.id, role: 'user', messageSha256: placement.messageSha256 } }
    };
    return { insertion, phases };
}
function currentAuthorsNote(selected, witness, sessionId, turn) {
    if (!witness || witness.schemaVersion !== 1 || witness.encoding !== 'roleplay-context-produced-message-refs-v1'
        || witness.sessionId !== sessionId || witness.turn !== turn)
        fail('INPUT_MATERIAL_AN_PRODUCER_UNPROVEN');
    const refs = witness.refs.filter(row => row.form === 'director-notes');
    if (refs.length !== 1)
        fail('INPUT_MATERIAL_AN_PRODUCER_UNPROVEN');
    const ref = refs[0], matches = selected.messages.filter(row => row.id === ref.id && row.role === 'user'
        && row.messageSha256 === ref.messageSha256);
    if (matches.length !== 1)
        fail('INPUT_MATERIAL_AN_SELECTED_UNPROVEN');
    const row = matches[0], source = row.message.source;
    if (!source || source.kind !== 'roleplay-context' || source.form !== 'director-notes' || source.schemaVersion !== 1
        || source.branchId !== sessionId || nativeInputSha256(source) !== ref.sourceSha256) {
        fail('INPUT_MATERIAL_AN_SOURCE_UNPROVEN');
    }
    return { id: row.id, role: 'user', messageSha256: row.messageSha256 };
}
export function produceRoleplayTavernLayoutV1(input) {
    const { native, original, residual, evaluation } = input, sessionId = original.sessionId;
    if (sessionId !== residual.sessionId || sessionId !== evaluation.sessionId || sessionId !== evaluation.branchId
        || original.includeCardStyle !== residual.includeCardStyle
        || recordSha256(original.rows) !== recordSha256(residual.rows)
        || nativeInputSha256(native.finalAssembly) !== native.assemblySha256)
        fail('INPUT_MATERIAL_LAYOUT_SOURCE_CHANGED');
    const originalFence = createStableRoleplayFence(), fence = createStableRoleplayFence({ interpolate: false });
    const originalTexts = {
        'roleplay:cards': original.cardsText.trim() ? originalFence(original.cardsText, 'card') : '',
        'roleplay:rules': original.rulesText ? originalFence(original.rulesText, 'rules') : '',
    };
    const requiredSections = [];
    const sectionHashes = new Map(), positions = [];
    for (const name of TAVERN_NATIVE_OWNED_SECTION_NAMES_V1) {
        const matches = native.finalAssembly.sections.map((section, index) => ({ section, index })).filter(row => row.section.name === name);
        if (matches.length !== 1)
            fail('INPUT_MATERIAL_LAYOUT_SECTION_MISSING');
        const { section, index } = matches[0], empty = Object.hasOwn(originalTexts, name) === false;
        const expected = { name, order: sectionOrders[name], text: empty ? '' : originalTexts[name], ...empty ? { interpolate: false } : {} };
        const hash = nativeInputSha256(section);
        if (hash !== nativeInputSha256(expected))
            fail('INPUT_MATERIAL_LAYOUT_SECTION_PREIMAGE');
        positions.push(index);
        sectionHashes.set(name, hash);
        requiredSections.push({ name, sha256: hash });
    }
    if (positions.some((value, index) => index > 0 && value <= positions[index - 1]))
        fail('INPUT_MATERIAL_LAYOUT_ORDER_CHANGED');
    const byId = new Map(input.finalLore.map(row => [row.entryId, row]));
    if (byId.size !== input.finalLore.length || byId.size !== evaluation.placements.length)
        fail('INPUT_MATERIAL_LAYOUT_RENDER_SET');
    const slotTexts = new Map(), outlets = new Map();
    const insertions = [];
    const anchoredInsertions = [];
    let authorsNote;
    for (const [stableOrder, placement] of evaluation.placements.entries()) {
        const rendered = byId.get(placement.entryId);
        if (!rendered || rendered.inputSha256 !== placement.effectiveContentSha256
            || sha256(rendered.text) !== rendered.outputSha256)
            fail('INPUT_MATERIAL_LAYOUT_RENDER_CHANGED');
        if (!rendered.text)
            continue;
        if (placement.position === 'named-outlet') {
            const texts = outlets.get(placement.outletName) ?? [];
            texts.push(rendered);
            outlets.set(placement.outletName, texts);
            continue;
        }
        if (Object.hasOwn(slotFor, placement.position)) {
            const name = slotFor[placement.position];
            const texts = slotTexts.get(name) ?? [];
            texts.push(rendered);
            slotTexts.set(name, texts);
            continue;
        }
        // A template can render only separators. Preserve its author evidence,
        // but leave the empty standalone message out of the Native request.
        if (!rendered.text.trim())
            continue;
        const common = { contributionRef: `lore-${placement.entryId}`, sourceSha256: placement.sourceContentSha256,
            renderedText: rendered.text, renderedSha256: rendered.outputSha256, stableOrder };
        if (placement.position === 'at-chat-depth') {
            insertions.push({ ...common, requestedRole: placement.role, requestedDepth: placement.depth });
        }
        else if (placement.position === 'before-authors-note' || placement.position === 'after-authors-note') {
            // AN's role follows the actual Native user-note destination. The ST role
            // control applies only to at-chat-depth, as the compiler profile records.
            authorsNote ??= currentAuthorsNote(native.selected, input.phaseASnapshot, sessionId, native.turn);
            anchoredInsertions.push({ ...common, requestedRole: 'user', anchor: { schemaVersion: 1,
                    encoding: 'native-selected-message-anchor-v1', side: placement.position === 'before-authors-note' ? 'before' : 'after',
                    target: authorsNote } });
        }
        else
            fail('INPUT_MATERIAL_LAYOUT_POSITION_UNSUPPORTED');
    }
    for (const [index, injected] of (input.injected ?? []).entries()) {
        if (sha256(injected.renderedText) !== injected.renderedSha256)
            fail('INPUT_MATERIAL_INJECTION_RENDER_CHANGED');
        if (injected.renderedText.trim())
            insertions.push({ ...injected, stableOrder: evaluation.placements.length + index });
    }
    const body = input.renderedAuthor;
    const replacementTexts = {
        'roleplay:cards': body.cardsText.trim() ? fence(body.cardsText, 'card') : '',
        'roleplay:rules': body.rulesText ? fence(body.rulesText, 'rules') : '',
        'roleplay:examples': body.examplesText ? fence(body.examplesText, 'examples') : '',
        ...Object.fromEntries([...slotTexts].map(([name, rows]) => [name, rows.map(row => row.text).join('\n')])),
    };
    const sections = TAVERN_NATIVE_OWNED_SECTION_NAMES_V1.map(name => ({ name, expectedSectionSha256: sectionHashes.get(name),
        replacementText: replacementTexts[name] ?? '', interpolate: false }));
    return freeze({ requiredSections, sections, insertions, anchoredInsertions,
        loreSections: [...slotTexts].map(([name, rows]) => ({ name, entryIds: rows.map(row => row.entryId) })),
        loreOutlets: [...outlets].map(([name, rows]) => ({ name, entryIds: rows.map(row => row.entryId) })),
        layout: { schemaVersion: 1, encoding: 'roleplay-tavern-native-layout-data-v1', authority: 'consumer-data-only',
            policySha256: TAVERN_NATIVE_LAYOUT_POLICY_SHA256, assemblySha256: native.assemblySha256,
            originalAuthorSha256: original.dataSha256, residualAuthorSha256: residual.dataSha256,
            sectionPositions: TAVERN_NATIVE_OWNED_SECTION_NAMES_V1.map((name, index) => ({ name, index: positions[index] })),
            authorsNote: authorsNote ?? null, outlets: [...outlets].map(([name, rows]) => ({ name, text: rows.map(row => row.text).join('\n') })) } });
}
