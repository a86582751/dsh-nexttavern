// Generated from runtime/alpha3/src/core/roleplay-input-material.ts; edit the TypeScript source.
/** Hot material data belongs to one existing Core input binding. Persisted
 * records can explain a request; they cannot recreate this owner after resume. */
import { nativeInputSha256, projectNativeMaterialTextOutputsV1 } from 'dsh-nexttavern-native-agent-loop';
import { recordSha256, keyOf } from './roleplay-data.js';
import { publishedRecordSha256 } from './roleplay-input-state.js';
export const roleplayStorySnapshotBodyKeyV1 = (snapshotKey) => snapshotKey + '-body';
export function roleplayStorySnapshotBodyRefV1(snapshotKey, value) {
    const ref = value.snapshotBody;
    if (ref === undefined)
        return;
    if (!ref || ref.key !== roleplayStorySnapshotBodyKeyV1(snapshotKey) || !/^[a-f0-9]{64}$/.test(ref.sha256)
        || !Array.isArray(ref.payloadOrder) || ref.payloadOrder.some(field => typeof field !== 'string'))
        fail('INPUT_MATERIAL_SNAPSHOT_BODY_INVALID');
    return ref;
}
export function readRoleplayStorySnapshotBodyV1(table, key, owner, sha256) {
    const body = table.get(key);
    if (body?.schemaVersion !== 1 || body.encoding !== 'core-input-material-payload-v1' || !body.payload
        || recordSha256(body.owner) !== recordSha256(owner))
        fail('INPUT_MATERIAL_SNAPSHOT_BODY_INVALID');
    const digest = publishedRecordSha256(body, table.versionOf?.(key, body));
    if (sha256 !== undefined && digest !== sha256)
        fail('INPUT_MATERIAL_SNAPSHOT_BODY_CHANGED');
    return { key, sha256: digest, value: body };
}
export function restoreRoleplayStorySnapshotV1(table, key, row) {
    const ref = roleplayStorySnapshotBodyRefV1(key, row);
    if (!ref)
        return row;
    const { snapshotBody: _body, payload, ...basis } = row, body = readRoleplayStorySnapshotBodyV1(table, ref.key, roleplayMaterialPreparationJournalOwnerV1(row), ref.sha256).value, light = payload;
    return Object.freeze({ ...basis, payload: Object.freeze(Object.fromEntries(ref.payloadOrder.map(field => [field, Object.hasOwn(light, field) ? light[field] : body.payload[field]]))) });
}
function sealStorySnapshot(key, snapshot, prior) {
    const { payload, ...basis } = snapshot;
    // A prepared V1 snapshot remains the pending writer's original contract.
    if ((payload.encoding !== 'native-tavern-prompt-capture-v1' && payload.encoding !== 'native-tavern-prompt-capture-v2')
        || prior && !prior.snapshotBody) {
        return { value: snapshot, ref: { key, sha256: recordSha256(snapshot) }, body: undefined };
    }
    const { injections, extensionFailures, ...large } = payload, value = Object.freeze({ schemaVersion: 1, encoding: 'core-input-material-payload-v1',
        owner: roleplayMaterialPreparationJournalOwnerV1(snapshot), payload: Object.freeze(large) }), body = { key: roleplayStorySnapshotBodyKeyV1(key), sha256: recordSha256(value), value };
    // Do not add optional keys that would disappear on a JSON round trip.
    const envelope = Object.freeze({ ...basis, payload: Object.freeze({
            ...injections !== undefined ? { injections } : {}, ...extensionFailures !== undefined ? { extensionFailures } : {}
        }),
        snapshotBody: Object.freeze({ key: body.key, sha256: body.sha256, payloadOrder: Object.freeze(Object.keys(payload)) }) });
    return { value: envelope, ref: { key, sha256: recordSha256(envelope) }, body };
}
function candidateTransform(row) {
    return { kind: 'transform', ...row.material.messageTextProjections ? {
            schemaVersion: 2, encoding: 'native-request-material-owner-transform-v2',
            messageTextProjections: row.material.messageTextProjections
        } : {
            schemaVersion: 1, encoding: 'native-request-material-owner-transform-v1'
        },
        ...row.refs, captureSha256: row.captureSha256, expectedAssemblySha256: row.initial.assemblySha256,
        expectedSelectedBaseSha256: row.initial.selected.sha256, requiredSections: row.material.requiredSections,
        sections: row.material.sections, insertions: row.material.insertions,
        ...row.material.finalTextProjection ? { finalTextProjection: row.material.finalTextProjection } : {},
        ...row.material.anchoredInsertions ? { anchoredInsertions: row.material.anchoredInsertions } : {},
        ...row.material.messageProjection ? { messageProjection: row.material.messageProjection } : {},
        ...row.material.requestTool ? { requestTool: row.material.requestTool } : {},
        ...row.material.story ? { story: row.material.story } : {} };
}
function checkpointForPreview(candidate, basis, preview) {
    const measurement = preview.measurement;
    if (!measurement || measurement.capacity.status === 'unknown' || measurement.capacity.excess <= 0)
        return candidate.needsCheckpoint ? {} : undefined;
    if (!candidate.windowEnabled)
        fail('INPUT_REQUEST_CONTEXT_WINDOW_DISABLED');
    const storyRefs = new Map(candidate.storyMessages.map(row => [row.id, row.eventSeq])), costs = new Map(preview.messageCosts.map(row => [row.id, row]));
    let storyTokens = 0;
    for (const row of basis.selected.messages) {
        if (row.eventSeq === null || storyRefs.get(row.id) !== row.eventSeq)
            continue;
        const cost = costs.get(row.id);
        if (!cost || cost.eventSeq !== row.eventSeq)
            fail('INPUT_REQUEST_STORY_COST_UNKNOWN');
        storyTokens += cost.tokens;
    }
    const requiredTokens = measurement.estimate.inputTokens - storyTokens, available = measurement.capacity.availableInput;
    if (requiredTokens > available)
        fail('INPUT_REQUEST_REQUIRED_CONTEXT_EXCEEDS_CAPACITY');
    return { options: { fullRequestAllowance: Math.max(0, available - requiredTokens), messageCosts: preview.messageCosts } };
}
function fail(code) { throw Error(code); }
const codeOf = (error) => error instanceof Error && /^[A-Z][A-Z0-9_]{0,95}$/.test(error.message)
    ? error.message : 'INPUT_MATERIAL_PREPARATION_REFUSED';
function freeze(value) {
    if (value && typeof value === 'object') {
        for (const child of Object.values(value))
            freeze(child);
        Object.freeze(value);
    }
    return value;
}
export function roleplayMaterialPreparationJournalKeyV1(snapshotKey, operationId) {
    if (typeof operationId !== 'string' || !operationId.length)
        fail('MATERIAL_PREPARATION_JOURNAL_OPERATION_INVALID');
    return `${snapshotKey}-journal-${recordSha256(operationId)}`;
}
/** Project the existing material envelope's owner fields. Envelope validity
 * remains with the live writer or the actual Native-bound cold reader. */
export function roleplayMaterialPreparationJournalOwnerV1(basis) {
    const common = { sessionId: basis['sessionId'], turn: basis['turn'], step: basis['step'] };
    if (basis['encoding'] === 'core-input-material-record-v1')
        return { kind: 'input', ...common,
            branchId: basis['branchId'], preparation: basis['preparation'], currency: basis['currency'],
            originalInputRefs: basis['originalInputRefs'] };
    if (basis['encoding'] === 'core-program-opening-material-record-v1')
        return { kind: 'opening', ...common,
            identity: basis['identity'], seedRef: basis['seedRef'], inputRef: basis['inputRef'], nativeOwner: basis['nativeOwner'] };
    return fail('MATERIAL_PREPARATION_JOURNAL_OWNER_INVALID');
}
/** The caller supplies the actual material scope/Native identity. This checks
 * only explanatory DATA association and cannot restore an execution owner. */
export function readRoleplayMaterialPreparationJournalRowV1(value, expected) {
    const row = value;
    if (!row || row.schemaVersion !== 1 || row.encoding !== 'core-material-preparation-journal-v1'
        || row.authority !== 'consumer-data-only' || Object.keys(row).length !== 6
        || typeof row.operationId !== 'string' || !row.operationId.length
        || !row.payload || typeof row.payload !== 'object' || Array.isArray(row.payload)
        || recordSha256(row.owner) !== recordSha256(expected.owner)
        || expected.key !== roleplayMaterialPreparationJournalKeyV1(expected.snapshotKey, row.operationId)) {
        fail('MATERIAL_PREPARATION_JOURNAL_INVALID');
    }
    return row;
}
/** Shared persistence contract for the two real material writers. Only their
 * live, source-free lifecycle guard admits reads and append confirmations. */
export function createRoleplayMaterialPreparationJournalV1(options) {
    const binding = freeze(structuredClone(options.owner)), refs = new Map();
    const inspect = (operationId) => {
        options.assertOwnerFactsCurrent();
        const key = roleplayMaterialPreparationJournalKeyV1(options.snapshotKey, operationId), value = options.table.get(key);
        if (value === undefined || value === null)
            return undefined;
        const row = readRoleplayMaterialPreparationJournalRowV1(value, { key, snapshotKey: options.snapshotKey, owner: binding }), ref = Object.freeze({ key, sha256: recordSha256(row) });
        options.register({ ...ref, value: row }, 'writing');
        options.register({ ...ref, value: row }, 'written');
        options.assertOwnerFactsCurrent();
        refs.set(key, ref);
        return { row, ref };
    };
    const journal = {
        read(operationId) { return inspect(operationId)?.row.payload; },
        append(operationId, payload, beforeWrite) {
            return options.enqueue(async () => {
                const existing = inspect(operationId), key = roleplayMaterialPreparationJournalKeyV1(options.snapshotKey, operationId), value = freeze({ schemaVersion: 1, encoding: 'core-material-preparation-journal-v1',
                    authority: 'consumer-data-only', owner: binding, operationId, payload: structuredClone(payload) }), ref = Object.freeze({ key, sha256: recordSha256(value) });
                if (existing) {
                    if (existing.ref.sha256 !== ref.sha256)
                        fail('MATERIAL_PREPARATION_JOURNAL_CONFLICT');
                    return existing.ref;
                }
                options.register({ ...ref, value }, 'writing');
                let failure;
                const release = beforeWrite?.({ key, value });
                try {
                    await options.table.put(key, value);
                }
                catch (error) {
                    failure = { error };
                }
                finally {
                    release?.();
                }
                // A lost put ACK can be confirmed from the same durable operation.
                // No canonical consumer may run until this exact pending append ACKs.
                if (recordSha256(options.table.get(key)) !== ref.sha256) {
                    if (failure)
                        throw failure.error;
                    fail('MATERIAL_PREPARATION_JOURNAL_WRITE_UNCONFIRMED');
                }
                options.register({ ...ref, value }, 'written');
                options.assertOwnerFactsCurrent();
                refs.set(key, ref);
                return ref;
            });
        },
    };
    return { journal, references: () => Object.freeze([...refs.values()]) };
}
/** This factory is invoked only inside the original Core bind closure. The
 * scope callback refuses before revealing a reconstructed or foreign step. */
export function createRoleplayInputMaterialOwnerV1(deps, owner) {
    const disposal = new AbortController();
    const controllers = new Set();
    const preparations = new Set();
    let ready;
    const outside = new WeakSet();
    function clearReady() {
        const previous = ready;
        ready = undefined;
        previous?.checks.release();
    }
    function current(row) {
        if (disposal.signal.aborted)
            fail('INPUT_MATERIAL_OWNER_DISPOSED');
        row.checks.assertCurrent();
        // Domain keeps these stored DATA objects immutable. A replaced record is
        // a different observation; its full hash was checked once after writing.
        if (owner.table.get(row.snapshot.key) !== row.records.snapshot || owner.table.get(row.plan.key) !== row.records.plan
            || row.snapshotBody && owner.table.get(row.snapshotBody.key) !== row.snapshotBody.value)
            fail('INPUT_MATERIAL_RECORD_CHANGED');
    }
    const requestMaterial = { schemaVersion: 1, sectionNames: deps.sectionNames,
        story: { schemaVersion: 2,
            normalizeText: text => ready?.responseHooks?.normalizeText?.(text) ?? text,
            recoverText: blocks => ready?.responseHooks?.recoverText?.(blocks),
            createTextTransform: () => ready?.responseHooks?.createTextTransform?.() ?? { push: text => text, finish: () => '' },
            async finalizeText(input) {
                const hooks = ready?.responseHooks;
                return hooks?.schemaVersion === 2 ? hooks.finalizeText(input) : undefined;
            } },
        prepare(input) {
            const controller = new AbortController();
            controllers.add(controller);
            const operation = (async () => {
                let releaseBuild;
                try {
                    const original = owner.scope(input, true);
                    if (disposal.signal.aborted)
                        fail('INPUT_MATERIAL_OWNER_DISPOSED');
                    if (ready?.token === original.stepToken) {
                        current(ready);
                        if (nativeInputSha256(input.selected) !== nativeInputSha256(ready.initial.selected)
                            || input.assemblySha256 !== ready.initial.assemblySha256)
                            fail('INPUT_MATERIAL_PREPARATION_CHANGED');
                        return { kind: 'prepared' };
                    }
                    clearReady();
                    const signal = AbortSignal.any([input.signal, disposal.signal, controller.signal]);
                    const sourceDataSuccessor = Symbol('source-data-successor');
                    const planCandidate = async (original) => {
                        const prefix = keyOf(original.session.id, `tavern-prompt-v1-${original.currency.preparationId}-${original.currency.attemptGeneration}-${original.step}`);
                        const scope = { ...original, signal: AbortSignal.any([original.signal, signal]),
                            outputRows: [...original.outputRows ?? [], { table: 'branch', key: prefix + '-snapshot' }, { table: 'branch', key: prefix + '-plan' },
                                { table: 'branch', key: roleplayStorySnapshotBodyKeyV1(prefix + '-snapshot') }],
                            assertCurrent() {
                                signal.throwIfAborted();
                                // The scope proves the live input binder. Package byte verification
                                // belongs to the outer material checkpoint, not every scope read.
                                original.assertCurrent();
                            }, assertOwnerFactsCurrent() {
                                // Facts obey the same Native cancellation and owner revocation.
                                // They cannot publish ready or bypass the Native/material gate.
                                signal.throwIfAborted();
                                original.assertOwnerFactsCurrent();
                            } };
                        const construct = async (initial, preparedRoute) => {
                            const data = await deps.prepare(initial, scope);
                            // The trusted owner has already replaced this opaque step and Phase A.
                            // No checkpoint of the retired scope can follow this result.
                            if (data.kind === 'source-data-successor')
                                throw sourceDataSuccessor;
                            if (data.kind === 'prepared-data' || data.kind === 'text-draft')
                                releaseBuild = data.release.bind(data);
                            scope.signal.throwIfAborted();
                            scope.assertOwnerFactsCurrent();
                            if (data.kind !== 'prepared-data' && data.kind !== 'text-draft')
                                return data;
                            const checks = { assertCurrent: data.assertCurrent.bind(data), assertSelected: data.assertSelected.bind(data),
                                release: data.release.bind(data) };
                            checks.assertSelected(initial.selected, true);
                            // The recorded plan and the live transform must use the same detached,
                            // frozen values. A producer's later array mutation cannot alter wire
                            // content while the persisted explanatory record remains unchanged.
                            // Layout owns the valid wire data; this publisher only detaches the
                            // transform so its record and live request retain the same values.
                            const structure = freeze(structuredClone({ requiredSections: data.requiredSections,
                                sections: data.sections, insertions: data.insertions,
                                ...data.anchoredInsertions ? { anchoredInsertions: data.anchoredInsertions } : {},
                                ...data.messageTextProjections ? { messageTextProjections: data.messageTextProjections } : {},
                                ...data.messageProjection ? { messageProjection: data.messageProjection } : {},
                                ...data.requestTool ? { requestTool: data.requestTool } : {}, ...data.story ? { story: data.story } : {} }));
                            const basis = { schemaVersion: 1, encoding: 'core-input-material-record-v1',
                                authority: 'consumer-data-only', sessionId: scope.session.id, branchId: scope.session.id,
                                preparation: scope.preparation, currency: scope.phaseA?.current().reference
                                    ? { ...scope.currency, snapshot: scope.phaseA.current().reference } : scope.currency,
                                originalInputRefs: scope.originalInputRefs,
                                turn: scope.turn, step: scope.step };
                            const seal = (payload, finalTextProjection) => {
                                const material = Object.freeze({ ...structure, ...finalTextProjection ? { finalTextProjection } : {} }), materialSha256 = nativeInputSha256(material);
                                const snapshot = Object.freeze({ ...basis, kind: 'snapshot', payload: payload.snapshot });
                                const plan = Object.freeze({ ...basis, kind: 'plan', payload: Object.freeze({ promptPlan: payload.plan,
                                        nativeTransform: material, nativeTransformSha256: materialSha256 }) });
                                const snapshotKey = prefix + '-snapshot', storedSnapshot = sealStorySnapshot(snapshotKey, snapshot, owner.table.get(snapshotKey)), refs = { snapshot: storedSnapshot.ref,
                                    plan: { key: prefix + '-plan', sha256: recordSha256(plan) } };
                                return { kind: 'material-candidate', initial, scope, checks, material, responseHooks: data.responseHooks,
                                    ...payload.finalize ? { finalize: payload.finalize } : {},
                                    ...data.renderedAuthorMaterial ? { renderedAuthorMaterial: data.renderedAuthorMaterial } : {},
                                    materialSha256, snapshot, storedSnapshot, plan, refs,
                                    ...(preparedRoute ? { routeSha256: nativeInputSha256(preparedRoute) } : {}),
                                    captureSha256: recordSha256({ schemaVersion: 1, encoding: 'core-input-material-capture-v1',
                                        ...refs, nativeSelectedSha256: initial.selected.sha256, assemblySha256: initial.assemblySha256 }) };
                            };
                            if (data.kind === 'prepared-data')
                                return seal({ ...data, ...data.finalize ? { finalize: data.finalize.bind(data) } : {} });
                            return { kind: 'material-text-draft', native: { ...structure,
                                    ...structure.messageTextProjections ? { schemaVersion: 2,
                                        encoding: 'native-request-material-owner-transform-v2',
                                        messageTextProjections: structure.messageTextProjections } : { schemaVersion: 1,
                                        encoding: 'native-request-material-owner-transform-v1' },
                                    expectedAssemblySha256: initial.assemblySha256, expectedSelectedBaseSha256: initial.selected.sha256 },
                                async finish(surface) {
                                    checks.assertCurrent();
                                    const output = await data.finishRequestText(surface);
                                    checks.assertCurrent();
                                    // Native's producer compares actual slots once. Share its sparse
                                    // immutable result with this plan and Native's final seal.
                                    return seal(output, projectNativeMaterialTextOutputsV1(surface, output.textOutputs));
                                } };
                        };
                        let chosen;
                        if (input.candidate) {
                            let selectedBasis;
                            // Tool continuation steps retain their completed Phase A snapshot.
                            // Native still previews final text against this step's admission messages.
                            const preview = async () => input.candidate.preview(scope.phaseA ? scope.phaseA.messages() : input.admission.messages, async (basis) => {
                                selectedBasis = basis;
                                const built = await construct({ ...input, selected: basis.selected,
                                    selectedCaptureV2: basis.selectedCaptureV2, finalAssembly: basis.finalAssembly,
                                    assemblySha256: basis.assemblySha256 }, basis.preparedRoute);
                                if (built.kind === 'material-text-draft')
                                    return { kind: 'text-draft', structure: built.native,
                                        async finalize(surface) {
                                            const finalized = await built.finish(surface);
                                            chosen = finalized;
                                            return { ...finalized.refs, captureSha256: finalized.captureSha256,
                                                ...finalized.material.finalTextProjection ? { finalTextProjection: finalized.material.finalTextProjection } : {} };
                                        } };
                                chosen = built;
                                if (chosen.kind === 'refused')
                                    fail(chosen.code);
                                return chosen.kind === 'outside-declared-domain' ? { kind: 'unchanged' } : candidateTransform(chosen);
                            });
                            const first = await preview();
                            signal.throwIfAborted();
                            if (scope.phaseA) {
                                const checkpoint = checkpointForPreview(scope.phaseA.current(), selectedBasis, first);
                                if (checkpoint) {
                                    // The existing notes-save owner keeps its own signal/deadline.
                                    // Releasing the old DATA baseline makes its writes visible to the
                                    // next capture without replaying author generation callbacks.
                                    releaseBuild?.();
                                    releaseBuild = undefined;
                                    await scope.phaseA.checkpoint(checkpoint.options);
                                    signal.throwIfAborted();
                                    const final = await preview();
                                    if (final.measurement?.capacity.status === 'known' && final.measurement.capacity.excess > 0)
                                        fail('INPUT_REQUEST_CONTEXT_TOO_LARGE_AFTER_CHECKPOINT');
                                }
                                await scope.phaseA.commit();
                            }
                        }
                        else {
                            if (scope.phaseA) {
                                if (scope.phaseA.current().needsCheckpoint) {
                                    await scope.phaseA.checkpoint();
                                    signal.throwIfAborted();
                                }
                                await scope.phaseA.commit();
                            }
                            const built = await construct(input);
                            if (built.kind === 'material-text-draft')
                                fail('INPUT_MATERIAL_FINAL_TEXT_CANDIDATE_REQUIRED');
                            chosen = built;
                        }
                        if (!chosen)
                            fail('INPUT_MATERIAL_PREPARATION_MISSING');
                        return { chosen, scope };
                    };
                    let planning;
                    let nextScope = original;
                    for (;;) {
                        try {
                            planning = await planCandidate(nextScope);
                            break;
                        }
                        catch (error) {
                            if (error !== sourceDataSuccessor)
                                throw error;
                            releaseBuild?.();
                            releaseBuild = undefined;
                            signal.throwIfAborted();
                            // The same Native invocation gets fresh Phase A and selected DATA
                            // from the original input owner.
                            nextScope = owner.scope(input, true);
                        }
                    }
                    const scope = planning.scope;
                    let chosen = planning.chosen;
                    if (chosen.kind === 'refused')
                        return { kind: 'blocked', code: chosen.code };
                    if (chosen.kind === 'outside-declared-domain') {
                        outside.add(scope.stepToken);
                        return { kind: 'unchanged' };
                    }
                    const publishedScope = owner.scope(input);
                    if (chosen.finalize) {
                        const persistence = createRoleplayMaterialPreparationJournalV1({ snapshotKey: chosen.refs.snapshot.key,
                            owner: roleplayMaterialPreparationJournalOwnerV1(chosen.snapshot),
                            table: owner.table, enqueue: owner.enqueue,
                            assertOwnerFactsCurrent() { signal.throwIfAborted(); publishedScope.assertOwnerFactsCurrent(); },
                            register(row, phase) {
                                owner.registerNonNumericalBranchRow?.(input, publishedScope, { ...row, kind: 'input-material-journal', phase });
                            } });
                        const additions = await chosen.finalize(persistence.journal), journalRefs = persistence.references();
                        signal.throwIfAborted();
                        publishedScope.assertOwnerFactsCurrent();
                        if (journalRefs.length || Object.keys(additions?.snapshot ?? {}).length || Object.keys(additions?.plan ?? {}).length) {
                            const snapshot = Object.freeze({ ...chosen.snapshot, payload: Object.freeze({ ...chosen.snapshot.payload,
                                    ...additions?.snapshot, ...journalRefs.length ? { materialPreparationJournalRefs: journalRefs } : {} }) }), plan = Object.freeze({ ...chosen.plan, payload: Object.freeze({ ...chosen.plan.payload,
                                    promptPlan: Object.freeze({ ...chosen.plan.payload['promptPlan'],
                                        ...additions?.plan }) }) }), storedSnapshot = sealStorySnapshot(chosen.refs.snapshot.key, snapshot, owner.table.get(chosen.refs.snapshot.key)), refs = { snapshot: storedSnapshot.ref,
                                plan: { key: chosen.refs.plan.key, sha256: recordSha256(plan) } }, changed = refs.snapshot.sha256 !== chosen.refs.snapshot.sha256 || refs.plan.sha256 !== chosen.refs.plan.sha256;
                            chosen = { ...chosen, snapshot, storedSnapshot, plan, refs, captureSha256: recordSha256({ schemaVersion: 1,
                                    encoding: 'core-input-material-capture-v1', ...refs, nativeSelectedSha256: chosen.initial.selected.sha256,
                                    assemblySha256: chosen.initial.assemblySha256 }) };
                            if (changed && input.candidate) {
                                // Finalized DATA refs affect Native material identities. Refresh
                                // only Native planning; the selected guest build stays intact.
                                const finalized = chosen;
                                const preview = await input.candidate.preview(scope.phaseA ? scope.phaseA.messages() : input.admission.messages, async (basis) => {
                                    if (basis.selected.sha256 !== finalized.initial.selected.sha256
                                        || basis.assemblySha256 !== finalized.initial.assemblySha256
                                        || nativeInputSha256(basis.preparedRoute) !== finalized.routeSha256)
                                        fail('INPUT_MATERIAL_FINALIZED_BASIS_CHANGED');
                                    return candidateTransform(finalized);
                                });
                                if (preview.measurement?.capacity.status === 'known' && preview.measurement.capacity.excess > 0) {
                                    fail('INPUT_REQUEST_CONTEXT_TOO_LARGE_AFTER_FINALIZATION');
                                }
                            }
                        }
                    }
                    const { checks, material, materialSha256, storedSnapshot, plan, refs, captureSha256 } = chosen;
                    const records = {};
                    await owner.enqueue(async () => {
                        checks.assertCurrent();
                        const { body } = storedSnapshot;
                        const rows = [...body ? [{ kind: 'body', value: body.value, ref: body }] : [],
                            { kind: 'snapshot', value: storedSnapshot.value, ref: refs.snapshot },
                            { kind: 'plan', value: plan, ref: refs.plan }];
                        for (const { kind, value: record, ref } of rows) {
                            const old = owner.table.get(ref.key);
                            const differs = old != null && publishedRecordSha256(old, owner.table.versionOf?.(ref.key, old)) !== ref.sha256, replace = differs && kind === 'body' && owner.table.get(refs.snapshot.key) == null;
                            // An orphaned draft has no envelope or Native identity. The same
                            // ordered writer may replace it before the envelope becomes visible.
                            if (differs && !replace)
                                fail('INPUT_MATERIAL_RECORD_CONFLICT');
                            const fact = { key: ref.key, value: record, sha256: ref.sha256,
                                kind: kind === 'plan' ? 'input-material-plan' : 'input-material-snapshot' };
                            // Only this original writer registers the explanatory output. A
                            // thrown put leaves writing data and never becomes Ready.
                            owner.registerNonNumericalBranchRow?.(input, publishedScope, { ...fact, phase: 'writing' });
                            let bodyFailure;
                            if (old == null || replace)
                                try {
                                    await owner.table.put(ref.key, record);
                                }
                                catch (error) {
                                    if (kind !== 'body')
                                        throw error;
                                    bodyFailure = error;
                                }
                            const readback = owner.table.get(ref.key);
                            // The writer sealed this immutable record before handing it to
                            // Domain. A distinct readback still needs exact digest equality.
                            const committedDigest = publishedRecordSha256(readback, owner.table.versionOf?.(ref.key, readback), readback === record ? ref.sha256 : undefined);
                            if (committedDigest !== ref.sha256) {
                                if (bodyFailure !== undefined)
                                    throw bodyFailure;
                                fail('INPUT_MATERIAL_WRITE_UNCONFIRMED');
                            }
                            records[kind] = readback;
                            owner.registerNonNumericalBranchRow?.(input, publishedScope, { ...fact, phase: 'written' });
                            // Readback precedes the cheap owner checkpoint. Both rows must
                            // complete before any Ready object can reach Native.
                            checks.assertCurrent();
                        }
                    });
                    const row = { token: scope.stepToken, scope: publishedScope, initial: chosen.initial, checks, material, materialSha256, ...refs,
                        responseHooks: chosen.responseHooks,
                        ...chosen.renderedAuthorMaterial ? { renderedAuthorMaterial: chosen.renderedAuthorMaterial } : {},
                        records: { snapshot: records.snapshot, plan: records.plan },
                        ...storedSnapshot.body ? { snapshotBody: { key: storedSnapshot.body.key, value: records.body } } : {},
                        captureSha256, ...chosen.routeSha256 ? { routeSha256: chosen.routeSha256,
                            transformed: { decisionSha256: nativeInputSha256(candidateTransform(chosen)) } } : {} };
                    current(row);
                    ready = row;
                    releaseBuild = undefined;
                    return { kind: 'prepared' };
                }
                catch (error) {
                    releaseBuild?.();
                    return { kind: 'blocked', code: codeOf(error) };
                }
            })();
            preparations.add(operation);
            const settled = () => { controllers.delete(controller); preparations.delete(operation); };
            void operation.then(settled, settled);
            return operation;
        },
        transform(input) {
            try {
                const scope = owner.scope(input);
                if (outside.has(scope.stepToken))
                    return { kind: 'unchanged' };
                const row = ready;
                if (!row || row.token !== scope.stepToken)
                    fail('INPUT_MATERIAL_PREPARATION_MISSING');
                current(row);
                if (input.turn !== scope.turn || input.step !== scope.step || input.signal !== row.initial.signal
                    || input.assemblySha256 !== row.initial.assemblySha256)
                    fail('INPUT_MATERIAL_STEP_CHANGED');
                row.checks.assertSelected(input.selected, input.firstAttempt);
                const route = nativeInputSha256(input.preparedRoute);
                if (row.routeSha256 !== undefined && row.routeSha256 !== route)
                    fail('INPUT_MATERIAL_ROUTE_CHANGED');
                row.routeSha256 = route;
                const decision = { kind: 'transform',
                    ...row.material.messageTextProjections ? { schemaVersion: 2,
                        encoding: 'native-request-material-owner-transform-v2',
                        messageTextProjections: row.material.messageTextProjections } : { schemaVersion: 1,
                        encoding: 'native-request-material-owner-transform-v1' }, snapshot: row.snapshot, plan: row.plan,
                    captureSha256: row.captureSha256, expectedAssemblySha256: input.assemblySha256,
                    expectedSelectedBaseSha256: input.selected.sha256, requiredSections: row.material.requiredSections,
                    sections: row.material.sections, insertions: row.material.insertions,
                    ...row.material.finalTextProjection ? { finalTextProjection: row.material.finalTextProjection } : {},
                    ...row.material.anchoredInsertions ? { anchoredInsertions: row.material.anchoredInsertions } : {},
                    ...row.material.messageProjection ? { messageProjection: row.material.messageProjection } : {},
                    ...row.material.requestTool ? { requestTool: row.material.requestTool } : {},
                    ...row.material.story ? { story: row.material.story } : {} };
                row.transformed = { decisionSha256: nativeInputSha256(decision) };
                return decision;
            }
            catch (error) {
                return { kind: 'blocked', code: codeOf(error) };
            }
        },
        check(input) {
            try {
                const scope = owner.scope(input), row = ready;
                if (!row || row.token !== scope.stepToken || !row.transformed)
                    fail('INPUT_MATERIAL_PLAN_CHANGED');
                // Native's decoder owns this deeply frozen plan. Later observer checks
                // still test Source currency, without rehashing the same decoded DATA.
                if (row.transformed.decision !== input.decision) {
                    if (nativeInputSha256(input.decision) !== row.transformed.decisionSha256)
                        fail('INPUT_MATERIAL_PLAN_CHANGED');
                    row.transformed.decision = input.decision;
                }
                current(row);
                if (!input.selected)
                    fail('INPUT_MATERIAL_NATIVE_SELECTED_MISSING');
                row.checks.assertSelected(input.selected, input.selected.messages.some(message => message.origin === 'pending-decision'));
                if (input.materialRef) {
                    const previous = row.transformed.materialRef;
                    if (previous && nativeInputSha256(previous) !== nativeInputSha256(input.materialRef))
                        fail('INPUT_MATERIAL_NATIVE_REF_CHANGED');
                    if (!previous) {
                        const event = scope.session.snapshotEvents().find(item => Number(item.seq) === input.materialRef.seq);
                        if (event?.type !== 'request/material' || nativeInputSha256(event) !== input.materialRef.sha256
                            || event.data.turn !== scope.turn || event.data.step !== scope.step
                            || nativeInputSha256(event.data.snapshot) !== nativeInputSha256(row.snapshot)
                            || nativeInputSha256(event.data.plan) !== nativeInputSha256(row.plan))
                            fail('INPUT_MATERIAL_NATIVE_RECORD_UNPROVEN');
                    }
                    row.transformed.materialRef = input.materialRef;
                }
                else if (row.transformed.materialRef)
                    fail('INPUT_MATERIAL_NATIVE_REF_MISSING');
                return { kind: 'allow' };
            }
            catch (error) {
                return { kind: 'blocked', code: codeOf(error) };
            }
        },
    };
    function revoke() {
        clearReady();
        for (const controller of controllers)
            controller.abort('Core material preparation revoked');
    }
    return { requestMaterial,
        /** Tools run after this step's dispatch and before the binder selects its
         * successor. Require its actual opaque token and committed material; an
         * earlier turn's retained row or a preparation without dispatch is absent. */
        withCurrent(step, read) {
            const row = ready;
            if (!row || row.token !== step || !row.transformed?.materialRef || !row.renderedAuthorMaterial)
                return undefined;
            current(row);
            return read(row.renderedAuthorMaterial);
        },
        /** The actual Session publisher supplies step/end. Normal completion does
         * not abort its signal, so retire its hot read at that existing boundary. */
        releaseStep(turn, step) {
            if (ready?.scope.turn === turn && ready.scope.step === step)
                clearReady();
        },
        async stop() {
            revoke();
            // This wait stays outside the input record FIFO. Preparation may itself
            // own a queued write; waiting from that FIFO would deadlock its cleanup.
            await Promise.allSettled([...preparations]);
        },
        dispose() { disposal.abort('Core material owner disposed'); revoke(); }, };
}
