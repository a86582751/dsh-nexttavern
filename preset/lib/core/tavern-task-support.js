// Generated from runtime/alpha3/src/core/tavern-task-support.ts; edit the TypeScript source.
const copy = (value) => value == null ? value : structuredClone(value);
export function isTaskRequestRejection(failure) {
    return failure.code === 'INVALID_REQUEST' || failure.category === 'invalid-request';
}
export function ownerRetryHint(job) {
    if (job.kind === 'schema-maintenance')
        return '此任务不能单独重试。请重新生成该回复，生成新剧情并重新维护变量。';
    // Only narrative panels have a fixed author context and a separate
    // publisher. Ordinary inline tasks keep their original retry validator.
    if (job.kind === 'status' && (job.status === 'failed' || job.status === 'cancelled')
        && job.source?.fixedHash)
        return '请在对应世界线的状态栏选择「刷新状态栏」重试，按最新正文重新计算。';
    if (job.status !== 'failed' || job.execution !== 'inline' || !job.failure
        || !isTaskRequestRejection(job.failure))
        return;
    if (job.kind === 'status')
        return '请在调整模型或设定后，使用状态栏的「刷新状态栏」重试。';
    if (job.kind === 'memory')
        return '请在调整模型或设定后，重新运行导演笔记或对应的记忆操作。';
    return '请在调整模型或设定后，重新执行产生此任务的操作。';
}
export class TaskValidationError extends Error {
    code;
    failure;
    constructor(message, issues = [], code = 'TASK_RESULT_INVALID') {
        super(message);
        this.code = code;
        this.failure = { schemaVersion: 1, category: 'validation', label: FAILURE_LABELS.validation, stage: 'validate', code, status: null, issues: copy(issues) };
    }
}
export function remainingValidationAttempts(job, failures = job.validationFailures ?? 0) {
    return Math.max(0, (job.validationFailurePolicy === 'terminal' ? 1 : 3) - failures);
}
export function taskValidationFailure(job) {
    const failure = job.failure;
    if (failure?.schemaVersion === 1 && failure.category === 'validation')
        return copy(failure);
    // Legacy jobs retained this local message but had no structured failure.
    if (job.error === '状态结果没有保留作者模板')
        return new TaskValidationError(job.error, [{ path: 'html', rule: 'author-template', expected: 'author-template', actual: 'mismatch' }], 'STATUS_TEMPLATE_MISMATCH').failure;
    return null;
}
export const FAILURE_LABELS = Object.freeze({
    'completion-unknown': '任务中断，结果未知，原请求可能已收费',
    timeout: '任务超时', truncated: '输出达到上限，结果被截断', 'empty-response': '模型返回空结果',
    'invalid-json': '模型返回的 JSON 格式有误', validation: '任务结果校验失败',
    authentication: '认证失败', permission: '访问被拒绝', balance: '余额不足', quota: '配额不足',
    'rate-limit': '请求限流', 'request-header': '请求头错误', 'invalid-request': '请求参数错误',
    overloaded: '模型服务繁忙', upstream: '服务端错误', cancelled: '请求已取消', unknown: '原因未提供',
});
// A saved result already has a local classification. Live provider errors
// can also carry a "category" field, but it has no authority over retries.
export function storedTaskFailure(job) {
    const failure = job.failure;
    if (!failure || !Object.hasOwn(FAILURE_LABELS, failure.category))
        return taskFailureDetails(failure ?? job.error);
    const category = failure.category;
    return { category, label: FAILURE_LABELS[category], code: failure.code ?? null, status: failure.status ?? null };
}
// Classify locally; never persist provider response bodies or request headers.
export function taskFailureDetails(raw) {
    if (raw instanceof TaskValidationError)
        return copy(raw.failure);
    let f = raw ?? {};
    const seen = new Set();
    for (let depth = 0; depth < 8 && f && typeof f === 'object' && !seen.has(f); depth++) {
        seen.add(f);
        const data = f;
        const nested = data.failure ?? data.error ?? data.cause;
        if (!nested)
            break;
        f = typeof nested === 'string' ? { ...data, message: nested } : nested;
    }
    if (typeof f === 'string')
        f = { message: f };
    const data = Object(f);
    const candidate = String(data.code ?? '');
    const code = /^[a-zA-Z][a-zA-Z0-9_.-]{0,63}$/.test(candidate) ? candidate : null;
    const rawStatus = data.status ?? data.statusCode;
    const status = typeof rawStatus === 'number' && Number.isInteger(rawStatus) ? rawStatus : null;
    const hint = `${code ?? ''} ${data.kind ?? ''} ${typeof data.message === 'string' ? data.message : ''}`.toLowerCase();
    const category = code === 'TASK_COMPLETION_UNKNOWN' ? 'completion-unknown'
        : /timeout|timed.out|超时/.test(hint) ? 'timeout' : /insufficient.*(?:balance|fund)|余额不足/.test(hint) || status === 402 ? 'balance'
            : /max[-_ ]?tokens|truncat/.test(hint) ? 'truncated'
                : /^EMPTY_(?:TASK_RESULT|RESPONSE)$/.test(code ?? '') ? 'empty-response'
                    : code === 'INVALID_TASK_JSON' ? 'invalid-json'
                        : /insufficient.quota|quota.exceeded|配额/.test(hint) ? 'quota'
                            : /invalid.*header|header.*invalid|请求头/.test(hint) ? 'request-header'
                                : status === 401 || /auth|invalid.api.key/.test(hint) ? 'authentication' : status === 403 ? 'permission' : status === 429 ? 'rate-limit'
                                    : /overloaded|over.capacity|server.{0,40}busy|服务.{0,8}繁忙/.test(hint) ? 'overloaded'
                                        : code === 'INVALID_REQUEST' || status === 400 || status === 422 ? 'invalid-request'
                                            : (status ?? 0) >= 500 ? 'upstream' : data.kind === 'aborted' ? 'cancelled' : 'unknown';
    return { category, label: FAILURE_LABELS[category], code, status };
}
const tableLocks = new WeakMap();
export async function withTavernLock(table, key, work) {
    let locks = tableLocks.get(table);
    if (!locks) {
        locks = new Map();
        tableLocks.set(table, locks);
    }
    const previous = locks.get(key) ?? Promise.resolve(), next = previous.catch(() => { }).then(work);
    locks.set(key, next);
    try {
        return await next;
    }
    finally {
        if (locks.get(key) === next)
            locks.delete(key);
    }
}
export function nativeTaskOutputBudget(route, budget) {
    // Gemini's observed reasoning output can exhaust the small result-oriented
    // task cap before producing JSON. Preserve the selected effort and reserve
    // total output headroom; this is a ceiling, not a requested output length.
    return budget && route?.provider === 'google' && /^gemini-/.test(route.model ?? '') && route.reasoningEffort !== 'off' && route.reasoningEffort !== 'minimal'
        ? Math.max(budget, 16384) : budget;
}
