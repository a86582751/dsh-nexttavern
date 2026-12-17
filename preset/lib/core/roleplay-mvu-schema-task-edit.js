// Generated from runtime/alpha3/src/core/roleplay-mvu-schema-task-edit.ts; edit the TypeScript source.
/** Durable edit intent owns the short Source/Native append boundary. Schema
 * phases remain exclusively owned by the existing Story revision publisher. */
import { recordSha256 } from './roleplay-data.js';
import { schemaTaskEditIntentKey, schemaTaskEditBindingKey, schemaTaskEditActiveKey, schemaTaskEditNativeSlot, validateSchemaTaskEditIntent, validateSchemaTaskEditBindingV1, schemaExistingUserEditRecoveryIntentKey, validateSchemaExistingUserEditRecoveryIntentV1 } from './roleplay-mvu-schema-task-edit-types.js';
import { SchemaTaskEditNotAppliedError } from './roleplay-mvu-schema-task-edit-types.js';
export function createRoleplayMvuSchemaTaskEdits(deps) {
    const activeRef = (sid) => deps.branch.get(schemaTaskEditActiveKey(sid));
    // The exact sealed intent crosses the initial fanout's borrowed Agent
    // lifetimes. A persisted intent read back on retry uses the current owner.
    const runtimeAdmitted = new WeakSet();
    function intentAt(ref) {
        const intent = validateSchemaTaskEditIntent(deps.status.get(ref.key));
        if (recordSha256(intent) !== ref.sha256)
            throw Error('SCHEMA_TASK_EDIT_INTENT_UNPROVEN');
        return intent;
    }
    function bindingFor(intent) {
        const key = schemaTaskEditBindingKey(intent.sessionId, intent.operationId);
        const raw = deps.status.get(key);
        if (raw === undefined)
            return;
        const binding = validateSchemaTaskEditBindingV1(raw);
        if (binding.intent.key !== schemaTaskEditIntentKey(intent.sessionId, intent.operationId)
            || binding.intent.sha256 !== recordSha256(intent))
            throw Error('SCHEMA_TASK_EDIT_BINDING_UNPROVEN');
        return binding;
    }
    function lookupOperationBinding(sid, operationId) {
        const raw = deps.status.get(schemaTaskEditIntentKey(sid, operationId));
        if (raw === undefined)
            return;
        return bindingFor(validateSchemaTaskEditIntent(raw))?.edit;
    }
    function exactEdit(session, intent) {
        if (session.id !== intent.sessionId)
            return;
        const events = deps.events(session), seq = schemaTaskEditNativeSlot(events, intent.basis.nativeCut), event = events[seq];
        if (!event)
            return;
        const { target } = intent;
        if (event.seq !== seq || event.type !== 'roleplay/message-edit'
            || event.data?.targetSeq !== target.seq || event.data.messageId !== target.messageId
            || event.data.role !== target.role || event.data.text !== target.text)
            return;
        return event;
    }
    function notAppliedReason(session, intent) {
        const cut = intent.basis.nativeCut;
        if (session.id !== intent.sessionId)
            return 'native-cut-changed';
        if (session.seq !== cut) {
            // The original Native prefix is append-only. Resume either just added
            // its one marker or reopened with that same marker already at the tail.
            if (session.seq !== cut + 1 || (session.firstLiveSeq !== cut && session.firstLiveSeq !== cut + 1)
                || schemaTaskEditNativeSlot(deps.events(session), cut) !== session.seq)
                return 'native-cut-changed';
        }
        if (deps.sourceSha256(session.id) !== intent.basis.sourceSha256)
            return 'source-changed';
    }
    async function clearOwnActive(sid, intent) {
        const active = activeRef(sid);
        if (active?.key === schemaTaskEditIntentKey(sid, intent.operationId) && active.sha256 === recordSha256(intent))
            await deps.branch.delete(schemaTaskEditActiveKey(sid));
    }
    async function bind(session, intent, event, admit) {
        await deps.flush(session);
        admit?.();
        const body = { schemaVersion: 1, encoding: 'native-mvu-schema-task-edit-binding-v1',
            sessionId: session.id, intent: { key: schemaTaskEditIntentKey(session.id, intent.operationId), sha256: recordSha256(intent) },
            edit: { seq: event.seq, sha256: recordSha256(event) } };
        const binding = validateSchemaTaskEditBindingV1({ ...body, bindingSha256: recordSha256(body) });
        await deps.status.put(schemaTaskEditBindingKey(session.id, intent.operationId), binding);
        return binding;
    }
    async function prepare(session, target, options) {
        const requestSha256 = recordSha256({ target: { role: target.role, seq: target.seq, messageId: target.messageId, text: target.text }, options });
        // A durable active write can lose its response before Native append. Direct
        // saves must retire that expired cut through the same owner as state reads.
        const recovery = activeRef(session.id) ? await recover(session) : undefined;
        const ownRecovery = recovery?.intent.operationId === options.operationId ? recovery : undefined;
        const raw = ownRecovery?.intent ?? deps.status.get(schemaTaskEditIntentKey(session.id, options.operationId));
        if (raw !== undefined) {
            const intent = ownRecovery?.intent ?? validateSchemaTaskEditIntent(raw);
            if (intent.requestSha256 !== requestSha256)
                throw Error('SCHEMA_TASK_EDIT_OPERATION_CONFLICT');
            const applied = ownRecovery
                ? ownRecovery.kind === 'matched' ? ownRecovery.event : undefined
                : exactEdit(session, intent);
            // A bound edit proves the earlier save, not permission to replay its
            // effects over a later edit of this target (including unchanged prose).
            if (applied && deps.currentEditSeq(session, target.seq) !== applied.seq)
                throw Error('SCHEMA_TASK_EDIT_OPERATION_CONFLICT');
            if (!applied) {
                const reason = ownRecovery
                    ? ownRecovery.kind === 'not-applied' ? ownRecovery.reason : undefined
                    : notAppliedReason(session, intent);
                if (reason)
                    throw new SchemaTaskEditNotAppliedError(intent, reason);
                // The intent can outlive an interrupted shared publication. Recheck
                // its executor before handing it back to the group's publisher.
                await deps.requirePreparedSuffixRuntime(intent);
                runtimeAdmitted.add(intent);
            }
            return intent;
        }
        if (activeRef(session.id))
            throw Error('SCHEMA_TASK_EDIT_PENDING');
        // Capture is read-only. Player fanout must finish every target's preflight
        // before creating any intent, active pointer or numerical invalidation.
        const facts = await deps.facts(session.id, target);
        if (facts?.pendingStory)
            throw Error('SCHEMA_TASK_EDIT_FANOUT_PENDING');
        if (!facts)
            return;
        if (!facts.artifacts.length) {
            if (target.role !== 'user')
                return;
            if (options.target)
                throw Error('SCHEMA_TASK_EDIT_ARTIFACT_CHANGED');
            if (!facts.canReviseSettledCanonicalSuffix)
                throw Error('SCHEMA_TASK_EDIT_FANOUT_BASIS_UNAVAILABLE');
            await facts.requireSuffixRuntime?.();
            const body = { schemaVersion: 2, encoding: 'native-mvu-schema-suffix-edit-intent-v2',
                scope: 'settled-canonical-suffix', sessionId: session.id, operationId: options.operationId,
                requestSha256, target: { ...target, role: 'user' }, options, artifacts: [],
                basis: { nativeCut: facts.nativeCut, sourceSha256: facts.sourceSha256, headSha256: facts.headSha256 } };
            const intent = validateSchemaTaskEditIntent({ ...body, intentSha256: recordSha256(body) });
            runtimeAdmitted.add(intent);
            return intent;
        }
        const own = facts.artifacts.find(row => row.canonicalSeq === target.seq);
        if (own && !options.target)
            throw Error('SCHEMA_TASK_EDIT_TARGET_REQUIRED');
        if (options.target && (!own || own.sourceEventRef.sha256 !== options.target.expectedArtifactSha256))
            throw Error('SCHEMA_TASK_EDIT_ARTIFACT_CHANGED');
        await facts.requireSuffixRuntime?.();
        const mode = options.target?.mode ?? 'retain';
        const body = { schemaVersion: 1, encoding: 'native-mvu-schema-task-edit-intent-v1',
            sessionId: session.id, operationId: options.operationId, requestSha256, target, options,
            artifacts: facts.artifacts.map(artifact => ({ canonicalSeq: artifact.canonicalSeq, artifact,
                mode: artifact === own ? mode : 'retain' })),
            basis: { nativeCut: facts.nativeCut, sourceSha256: facts.sourceSha256, headSha256: facts.headSha256 } };
        const intent = validateSchemaTaskEditIntent({ ...body, intentSha256: recordSha256(body) });
        runtimeAdmitted.add(intent);
        return intent;
    }
    async function storeIntent(sid, intent) {
        const key = schemaTaskEditIntentKey(sid, intent.operationId), raw = deps.status.get(key);
        if (raw) {
            if (raw.intentSha256 !== intent.intentSha256)
                throw Error('SCHEMA_TASK_EDIT_OPERATION_CONFLICT');
            return;
        }
        await deps.status.put(key, intent);
    }
    const persistIntent = (intent) => deps.withSourceLock(intent.sessionId, () => storeIntent(intent.sessionId, intent));
    async function activate(session, intent) {
        const key = schemaTaskEditIntentKey(session.id, intent.operationId), active = activeRef(session.id);
        if (active && active.key !== key)
            throw Error('SCHEMA_TASK_EDIT_PENDING');
        if (!active)
            await deps.branch.put(schemaTaskEditActiveKey(session.id), { schemaVersion: 1,
                encoding: 'native-mvu-schema-task-edit-active-v1', key, sha256: recordSha256(intent) });
    }
    async function append(session, intent, append, admit) {
        if (!runtimeAdmitted.has(intent) && !exactEdit(session, intent) && !notAppliedReason(session, intent)) {
            // A published save can resume after an installation change. Its
            // original cut owns the runtime while ordinary reads show it as pending.
            await deps.requirePreparedSuffixRuntime(intent);
        }
        return deps.withSourceLock(session.id, async () => {
            await storeIntent(session.id, intent);
            const binding = bindingFor(intent);
            if (binding) {
                const event = exactEdit(session, intent);
                if (!event || event.seq !== binding.edit.seq || recordSha256(event) !== binding.edit.sha256)
                    throw Error('SCHEMA_TASK_EDIT_BINDING_UNPROVEN');
                // The body receipt can precede a failed numerical write. Only the
                // active intent still owns that work, even for an unchanged message.
                const active = activeRef(session.id);
                return { event, numericalPending: active?.key === binding.intent.key && active.sha256 === binding.intent.sha256 };
            }
            let event = exactEdit(session, intent);
            await activate(session, intent);
            if (!event) {
                const reason = notAppliedReason(session, intent);
                if (reason) {
                    await clearOwnActive(session.id, intent);
                    throw new SchemaTaskEditNotAppliedError(intent, reason);
                }
            }
            // Source permission may change during either storage await. A rejected
            // new edit owns no denial; keep its immutable intent for explanation.
            try {
                admit?.();
            }
            catch (error) {
                if (!event)
                    await clearOwnActive(session.id, intent);
                throw error;
            }
            // Inbox splicing can append during activate's put. Denial and Native
            // append therefore share this final synchronous boundary.
            deps.begin(session.id);
            event ??= append();
            await bind(session, intent, event, admit);
            return { event, numericalPending: true };
        });
    }
    async function recover(session, admit) {
        if (!activeRef(session.id))
            return;
        return deps.withSourceLock(session.id, async () => {
            const ref = activeRef(session.id);
            if (!ref)
                return;
            const intent = intentAt(ref), event = exactEdit(session, intent), binding = bindingFor(intent);
            if (binding && (!event || binding.edit.seq !== event.seq || binding.edit.sha256 !== recordSha256(event)))
                throw Error('SCHEMA_TASK_EDIT_BINDING_UNPROVEN');
            if (event) {
                if (!binding) {
                    admit?.();
                    await bind(session, intent, event, admit);
                }
                return { kind: 'matched', intent, event };
            }
            const reason = notAppliedReason(session, intent);
            if (!reason)
                return { kind: 'pending', intent };
            await clearOwnActive(session.id, intent);
            return { kind: 'not-applied', intent, reason };
        });
    }
    async function complete(sid, editSeq, resolved = true) {
        const ref = activeRef(sid);
        if (!ref)
            return;
        const intent = intentAt(ref), binding = bindingFor(intent);
        if (binding?.edit.seq !== editSeq)
            return;
        // This is the revision owner's existing fold result. The intent owner
        // consumes it before acknowledging the save; it does not replay History.
        if (!resolved) {
            if (intent.schemaVersion === 2)
                throw Error('SCHEMA_SUFFIX_EDIT_UNRESOLVED');
            return;
        }
        await deps.branch.delete(schemaTaskEditActiveKey(sid));
    }
    async function prepareExistingUserEditRecovery(session, request, authorize) {
        return deps.withSourceLock(session.id, async () => {
            if (activeRef(session.id))
                throw Error('SCHEMA_TASK_EDIT_PENDING');
            const key = schemaExistingUserEditRecoveryIntentKey(session.id, request.recoveryOperationId), raw = deps.status.get(key), stored = raw === undefined ? undefined : validateSchemaExistingUserEditRecoveryIntentV1(raw);
            if (stored && (stored.sessionId !== session.id || stored.save.key !== request.oldSaveRef.key
                || stored.save.sha256 !== request.oldSaveRef.sha256 || stored.edit.seq !== request.editRef.seq
                || stored.edit.sha256 !== request.editRef.sha256))
                throw Error('SCHEMA_USER_EDIT_RECOVERY_OPERATION_CONFLICT');
            // A prior flush error can leave an exact live edit without a durable
            // anchor. The Native writer owns this barrier before the new DATA ref.
            await deps.flush(session);
            const events = deps.events(session), edit = events[request.editRef.seq];
            if (edit?.type !== 'roleplay/message-edit' || edit.seq !== request.editRef.seq || edit.data?.role !== 'user'
                || recordSha256(edit) !== request.editRef.sha256
                || deps.currentEditSeq(session, Number(edit.data.targetSeq)) !== edit.seq)
                throw Error('SCHEMA_USER_EDIT_RECOVERY_TARGET_UNPROVEN');
            const origin = authorize(edit, stored?.requestOrigin);
            if (stored) {
                if (origin.sessionId !== stored.requestOrigin.sessionId || origin.seq !== stored.requestOrigin.seq
                    || origin.messageId !== stored.requestOrigin.messageId)
                    throw Error('SCHEMA_USER_EDIT_RECOVERY_OPERATION_CONFLICT');
                return { intent: stored, ref: { key, sha256: recordSha256(stored) } };
            }
            const body = { schemaVersion: 1, encoding: 'native-mvu-user-edit-recovery-intent-v1',
                operationId: request.recoveryOperationId, sessionId: session.id, save: request.oldSaveRef, requestOrigin: origin,
                edit: request.editRef, fence: { nativeCut: events.length, sourceSha256: deps.sourceSha256(session.id) } }, intent = validateSchemaExistingUserEditRecoveryIntentV1({ ...body, intentSha256: recordSha256(body) });
            await deps.status.put(key, intent);
            return { intent, ref: { key, sha256: recordSha256(intent) } };
        });
    }
    return { prepare, persistIntent, append, recover, complete, bindingFor, lookupOperationBinding, prepareExistingUserEditRecovery };
}
