// Generated from runtime/alpha3/src/core/roleplay-reader-worldbook.ts; edit the TypeScript source.
/** Reader lifecycle orchestration over one captured Source and visible Native
 * surface. The ordinary display pipeline stays between the two render phases. */
import { tavernEntryRendersInPhaseV1 } from './roleplay-tavern-prompt-variables-data.js';
import { projectTavernSourceRenderLoreV1 } from './tavern-source-render-catalog.mjs';
import { applyTavernPromptTransformsV1, selectTavernPlacementRulesV1 } from './tavern-prompt-transform.mjs';
import { createReaderWorldbookTargetCaptureV1, createReaderWorldbookSharedCaptureV1 } from './roleplay-reader-worldbook-context.js';
import { selectReaderWorldbookEntriesV1 } from './roleplay-reader-worldbook-entries.js';
import { renderReaderWorldbookPhaseV1 } from './tavern-reader-worldbook-render.mjs';
import { createRoleplayTavernInjectionRegistryV1 } from './roleplay-tavern-injections.js';
import { materializeTavernEjsJournal } from './roleplay-tavern-ejs-programs.js';
import { EJS_RUNTIME_POLICY } from './tavern-template-ejs-runtime-types.mjs';
import { bindReaderWorldbookDocumentsV1 } from './reader-source-document-data.mjs';
export async function prepareReaderWorldbookV1(deps) {
    const { catalog, signal } = deps;
    const hasRenderEntries = catalog.entries.some(({ formal, raw }) => formal.enabled && ['before', 'after'].some(phase => tavernEntryRendersInPhaseV1(typeof raw.comment === 'string' ? raw.comment : '', formal.names, phase)));
    if (!hasRenderEntries && !deps.regexInputs?.basisSha256)
        return;
    const diagnostics = new Map();
    const diagnose = (row, code, pointer) => {
        let list = diagnostics.get(row);
        if (!list) {
            list = [];
            diagnostics.set(row, list);
        }
        list.push({ code, ...pointer ? { pointer } : {} });
    };
    const facts = await deps.facts();
    deps.assertCurrent();
    if (!facts) {
        for (const [index] of deps.rows.entries())
            diagnose(index, 'READER_WORLDBOOK_SCOPE_UNAVAILABLE');
        return { before: [], diagnostics, after: async (_rows) => [], dynamic: undefined,
            dispose: async () => { } };
    }
    const openingSeq = facts.data.messages[0]?.nativeSeq;
    if (openingSeq != null && deps.rows.every(row => row.seq < openingSeq))
        return;
    // Reader's captured surface contains visible canonical messages. It has no
    // injected director-note message, so note-relative ordering uses that actual
    // no-note surface instead of borrowing a Main preparation's note position.
    const authorsNoteDepth = 0;
    const { lore, worldInfo } = await projectTavernSourceRenderLoreV1({ catalog, authorsNoteDepth, macros: deps.macros,
        async transform(entries, macros) {
            const result = await applyTavernPromptTransformsV1({ schemaVersion: 1, encoding: 'owned-tavern-prompt-transform-v1',
                authority: 'consumer-data-only', sourceSnapshotSha256: catalog.source.sourceSha256, regexDisabled: false,
                entries, macros, rules: selectTavernPlacementRulesV1(deps.rules, 'source', 5), ...deps.scriptOrder ? { scriptOrder: deps.scriptOrder } : {} }, { assertCurrent: deps.assertCurrent, signal });
            deps.assertCurrent();
            if (result.kind !== 'transformed')
                throw Error(result.diagnostics[0]?.code ?? 'READER_WORLDBOOK_CATALOG_UNAVAILABLE');
            return result.output;
        } });
    const { worldInfoSettings } = deps, currentCharacterReference = deps.currentCharacterReference, shared = createReaderWorldbookSharedCaptureV1({ source: catalog.source, snapshot: facts.data, lore, macros: deps.macros,
        rules: deps.helperRules, scriptOrder: deps.scriptOrder }), targets = deps.rows.map((row, index) => {
        // An import instruction can remain visible before opening zero. It has
        // no target in this Source's author chat and keeps its ordinary display.
        if (openingSeq != null && row.seq < openingSeq)
            return undefined;
        const target = createReaderWorldbookTargetCaptureV1({ source: catalog.source, snapshot: facts.data, row,
            clockEpochMs: deps.clockEpochMs(row), lore, worldInfo, worldInfoSettings,
            macros: deps.macros, presetCatalog: facts.presetCatalog, rules: deps.helperRules, scriptOrder: deps.scriptOrder,
            currentCharacterReference, generationModel: deps.generationModel, shared });
        if (target.kind === 'unsupported')
            diagnose(index, target.code);
        return target;
    });
    const dynamic = deps.regexInputs && (deps.regexInputs.basisSha256 !== null || catalog.entries.some(({ formal, raw }) => formal.enabled && /<%/.test(typeof raw.content === 'string' ? raw.content : '')
        && ['before', 'after'].some(phase => tavernEntryRendersInPhaseV1(typeof raw.comment === 'string' ? raw.comment : '', formal.names, phase)))) ? deps.regexInputs : undefined;
    const programs = new Map();
    let closed = false, readerProgramOrdinal = 0;
    const assertCurrent = () => {
        signal.throwIfAborted();
        deps.assertCurrent();
        if (closed || !facts.current() || dynamic && !dynamic.current())
            throw Error('READER_REGEX_PHASE_CHANGED');
    };
    const dispose = async () => {
        if (closed)
            return;
        closed = true;
        const owned = [...programs.values()];
        programs.clear();
        await Promise.allSettled(owned.map(program => program.dispose()));
    };
    // This is the same registry's provisional copy. Its journals and runtime
    // handles belong only to this Reader owner; no transaction is published.
    const registry = dynamic ? createRoleplayTavernInjectionRegistryV1({ sessionId: catalog.source.sessionId,
        turn: dynamic.turn, step: dynamic.step, attemptId: deps.phaseId, history: dynamic.history,
        definitions: dynamic.definitions, ejs: true, assertCurrent, signal,
        retireEjs(id) { const program = programs.get(id); programs.delete(id); void program?.dispose().catch(() => { }); },
        async invokeEjs(input) {
            assertCurrent();
            let program = programs.get(input.programInstanceId);
            if (!program) {
                const runtime = await deps.runtime(input.creation.engine);
                assertCurrent();
                program = await runtime.restore(materializeTavernEjsJournal(input.creation, input.journalCut), signal);
                programs.set(input.programInstanceId, program);
            }
            const invocations = [];
            // Historical accepted retirement is replayed under the original policy.
            // Its DATA stays local; it never calls a live Native/Main disposer.
            for (const disposal of input.nativeDisposals)
                invocations.push(await program.invoke(disposal.operationId, { kind: 'dispose', batchOrdinal: disposal.batchOrdinal }, undefined, signal));
            const target = targets.find(row => row?.kind === 'captured' && row.capture.snapshot === input.snapshot);
            if (!target || target.kind !== 'captured')
                throw Error('READER_REGEX_TARGET_CHANGED');
            // Like Main, a live callback keeps its original lexical context.
            // Send only its current helper inputs across the Worker boundary.
            const { context: _context, generationModel: _model, ...phase } = target.capture;
            invocations.push(await program.invoke(input.operationId, { ...input.action,
                ...input.action.kind === 'regex' ? { consumer: 'reader-regex-phase-v1' } : {} }, phase, signal, deps.readCaptured?.(target.capture)));
            assertCurrent();
            return { invocations };
        } }) : undefined;
    let runtime;
    async function render(phase, rows) {
        const projections = [];
        const batch = [];
        // Selection may dispatch a bounded regex worker. Keep that lane serial.
        // Only independent EJS realms share the existing actor budget.
        for (const [index, target] of targets.entries()) {
            if (target?.kind !== 'captured')
                continue;
            deps.assertCurrent();
            if (!facts.current())
                throw Error('READER_WORLDBOOK_SCOPE_CHANGED');
            const displayText = phase === 'after' ? rows[index].displayText : undefined, selected = await selectReaderWorldbookEntriesV1({ catalog, target: target.target, capture: target.capture,
                phase, displayText, authorsNoteDepth });
            for (const unsupported of selected.unsupported)
                diagnose(index, unsupported.code, unsupported.sourcePointer);
            if (!selected.entries.length)
                continue;
            batch.push({ index, reads: selected.reads, input: { capture: target.capture, target: target.target,
                    entries: selected.entries, phase, displayText } });
            if (batch.length === EJS_RUNTIME_POLICY.maxActors)
                await flush();
        }
        if (batch.length)
            await flush();
        return projections;
        function publish(input, engine, { program, input: creation }) {
            if (!dynamic?.definitionFor)
                throw Error('READER_REGEX_DEFINITION_UNAVAILABLE');
            const definition = dynamic.definitionFor({ phase, target: input.target, entries: input.entries, program: creation.resource }), id = deps.phaseId + ':wi:' + readerProgramOrdinal++, record = { schemaVersion: 1,
                encoding: 'ejs-host-full-replay-v1', consumer: creation.consumer, engine,
                capture: creation.capture, resource: creation.resource, creation: program.creation, phases: [],
                ...program.creationReads ? { creationReads: program.creationReads } : {} };
            const registered = registry.acceptEjsCreation(id, record, definition, phase === 'before' ? 'initial' : 'late-author');
            // HTML is the last callback consumer. Plain output and AFTER
            // programs can release their realms with the rest of the batch.
            if (!registered || phase === 'after')
                return false;
            programs.set(id, program);
            return true;
        }
        async function flush() {
            const producer = await (runtime ??= deps.runtime());
            const pending = new Map();
            // All realms must finish handing off ownership even if an earlier row
            // failed. Only this ordered fold may publish callbacks to the phase.
            try {
                const results = await Promise.allSettled(batch.map(async ({ index, input }) => renderReaderWorldbookPhaseV1(producer, input, signal, registry ? {
                    consumer: 'reader-regex-phase-v1',
                    retain(program, input) { pending.set(index, { program, input }); },
                } : undefined, deps.readCaptured?.(input.capture))));
                deps.assertCurrent();
                if (!facts.current())
                    throw Error('READER_WORLDBOOK_SCOPE_CHANGED');
                for (const [ordinal, outcome] of results.entries()) {
                    if (outcome.status === 'rejected')
                        throw outcome.reason;
                    const { index, input, reads } = batch[ordinal], result = outcome.value;
                    if (result.kind === 'refused') {
                        if (registry)
                            throw Error(result.diagnostic.code);
                        diagnose(index, result.diagnostic.code, result.diagnostic.sourcePointer);
                    }
                    else if (result.kind === 'rendered') {
                        if (registry && publish(input, producer.identity, pending.get(index)))
                            pending.delete(index);
                        projections.push({ row: index, result: { ...result,
                                output: { ...result.output, reads: [...reads, ...result.output.reads] } } });
                    }
                }
            }
            finally {
                if (pending.size)
                    await Promise.allSettled([...pending.values()].map(({ program }) => program.dispose()));
                batch.length = 0;
            }
        }
    }
    async function apply(phase, row, text, fragmentIndex) {
        if (!registry)
            return text;
        assertCurrent();
        const target = targets[row];
        // Pre-Source history can share the page with current messages. Its text
        // stays readable without a callback borrowing the selected Source's facts.
        if (target?.kind !== 'captured')
            return text;
        const { role, depth, index, swipeId, isLast } = target.target, result = await registry.applyRegexBatch({ phase, phaseId: deps.phaseId + ':' + phase + ':' + row + ':' + fragmentIndex,
            snapshot: target.capture.snapshot, pieces: [{ id: 'narrative', text, role, depth, env: {
                        message_id: index, swipe_id: swipeId, is_user: role === 'user', is_system: role === 'system', is_last: isLast
                    } }] });
        assertCurrent();
        return result.pieces[0].text;
    }
    try {
        return { before: await render('before'), diagnostics, dispose,
            after: (rows) => render('after', rows),
            dynamic: registry ? {
                basisSha256: dynamic.basisSha256,
                before: async (rows) => {
                    const output = [];
                    for (const [index, text] of rows.entries())
                        output.push(await apply('message-before', index, text, null));
                    return output;
                },
                html: async (slots) => {
                    const output = [];
                    for (const slot of slots)
                        output.push({ ...slot, html: await apply('message-html', slot.row, slot.html, slot.fragmentIndex) });
                    return output;
                },
            } : undefined };
    }
    catch (error) {
        await dispose();
        throw error;
    }
}
/** Derived EJS HTML keeps its producer origin. Its pages join the same Reader
 * program as regex documents, without acquiring a regex mutation grant. */
export function projectReaderWorldbookDocumentsV1(input) {
    const bound = bindReaderWorldbookDocumentsV1(input.source, input.projections.map(projection => ({
        result: projection.result, isEdit: input.rows[projection.row].isEdit
    })));
    const locations = input.projections.flatMap(projection => projection.result.fragments.map(() => ({
        row: projection.row, phase: projection.result.phase
    }))), fragments = bound.documents.map(document => ({ kind: 'author-document', origin: document.origin,
        parts: [{ kind: 'literal', text: document.html }] }));
    return { bound, fragments, append(rows) {
            const before = new Map(), after = new Map();
            for (const [index, fragment] of fragments.entries()) {
                const location = locations[index], side = location.phase === 'before' ? before : after, list = side.get(location.row);
                if (list)
                    list.push(fragment);
                else
                    side.set(location.row, [fragment]);
            }
            return rows.map((row, index) => {
                if (!before.has(index) && !after.has(index))
                    return row;
                return { ...row, fragments: [...before.get(index) ?? [], ...row.fragments ?? [{ kind: 'text', text: row.displayText }],
                        ...after.get(index) ?? []] };
            });
        } };
}
