// Generated from runtime/alpha3/compat/session/src/known-event-types.ts; edit the TypeScript source.
/**
 * Maintained Session fork vocabulary. The original list came from upstream's
 * gen-persistence-catalog.ts; the maintained TypeScript definitions and this
 * catalog now include required Native request material and opening lifecycle. Keep additions paired
 * with SessionEventMap and persistence compatibility checks.
 * @module @deepseek-ai/dsh-session/known-event-types
 */
/**
 * Every `SessionEventMap` member declared in this repository — the event
 * vocabulary this build understands. The persistence read path refuses to
 * interpret a log containing a type outside this set unless the event
 * carries the envelope's `ignorable` marker (see `SessionEvent.ignorable`
 * in `./types.ts`): such a log was likely written by a newer harness, and
 * silently skipping a required event would reconstruct a wrong session.
 * Downstream (out-of-repo) plugin events are outside this list by
 * construction. The persisted `SessionEvent.ignorable` marker is the
 * compatibility mechanism; event-name registration was rejected because
 * it does not classify omission safety and would make reads
 * composition-dependent. The rationale is in
 * `.agents/notes/implemented/architecture/2026-08-30-retain-ignorable-external-session-events.md`.
 */
export const KNOWN_SESSION_EVENT_TYPES = new Set([
    'action-cards/decision',
    'agent-preset/selected',
    'agent/inbox/spliced',
    'approval/asked',
    'approval/decided',
    'approval/policy',
    'assistant/attempt',
    'assistant/message',
    'command/done',
    'command/run',
    'compaction/end',
    'compaction/prune',
    'compaction/start',
    'compaction/summary',
    'deliverables/presented',
    'developer/message',
    'environment/change',
    'feedback/message-delete',
    'feedback/message-put',
    'feedback/record',
    'goal/change',
    'hook/invoked',
    'hook/result',
    'image/offload',
    'job/registered',
    'job/settled',
    'llm/retry',
    'llm/retry-started',
    'model/selection',
    'opening/invocation',
    'opening/request-attempt',
    'opening/generated-receipt',
    'opening/closing-ack',
    'permission/preset',
    'plan/mode',
    'request/context',
    'request/header',
    'request/material',
    'roleplay/author-dialog-activation',
    'roleplay/ruby-task-activation',
    'sandbox/mode',
    'schedule/change',
    'session-log-deepseek/delivery-accepted',
    'session/end-seed',
    'session/title',
    'session/title-llm-request',
    'step/end',
    'step/start',
    'subagent/catalog',
    'subagent/descriptor',
    'subagent/model-selection-policy',
    'system/message',
    'team/member',
    'team/message/delivered',
    'team/message/queued',
    'team/mode',
    'team/task',
    'todo/write',
    'tool-workflow/agent-end',
    'tool-workflow/agent-start',
    'tool-workflow/run-end',
    'tool-workflow/run-start',
    'tool/call',
    'tool/ptc-dispatch',
    'tool/ptc-dispatch-start',
    'tool/result',
    'turn/end',
    'turn/start',
    'user/message',
    'web/deepseek-search-llm-request',
    'working-directory/change',
    'workspace-root/change',
    'workspace/changes',
]);
/** Event types whose model-visible effects require an explicit pure interpreter. */
export const MESSAGE_PROJECTION_EVENT_TYPES = new Set([
    'image/offload',
]);
