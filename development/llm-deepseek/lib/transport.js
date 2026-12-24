// Generated from runtime/alpha3/compat/llm-deepseek/src/transport.ts; edit the TypeScript source.
/** Normalize HTTP and in-band Messages errors into provider-neutral failures. */
import { brandString } from '@deepseek-ai/dsh-brand';
import { isContextWindowExceededError, isQuotaExceededError, LlmError } from 'dsh-nexttavern-native-llm';
/** Read only provider error fields used by bounded Files recovery.
 * @param raw - decoded HTTP error response.
 * @returns code, type, and message text, without unrelated response fields.
 */
export function providerErrorDetail(raw) {
    const error = typeof raw === 'object' && raw !== null && 'error' in raw ? raw.error : undefined;
    if (typeof error !== 'object' || error === null)
        return '';
    const fields = error;
    return [fields.code, fields.type, fields.message].filter((value) => typeof value === 'string').join(' ');
}
/** Provider-requested wait, in milliseconds, for an HTTP retry.
 * @param headers - headers from the rejected response.
 * @returns a positive delay for a numeric or HTTP-date Retry-After.
 */
export function retryAfterMs(headers) {
    const retry = headers?.get('retry-after');
    const delay = retry == null ? NaN : /^\d+(?:\.\d+)?$/u.test(retry) ? Number(retry) * 1000 : Date.parse(retry) - Date.now();
    return Number.isFinite(delay) && delay > 0 ? delay : undefined;
}
/** Classify a provider error without trusting arbitrary response fields.
 * @param raw - decoded response or in-band error event.
 * @param status - HTTP status when the error preceded streaming.
 * @param headers - response headers for retry delay and request identity.
 * @returns a stable error consumed by LlmRuntime and llm-retry.
 */
export function providerError(raw, status, headers) {
    const envelope = typeof raw === 'object' && raw !== null ? raw : {};
    const error = typeof envelope.error === 'object' && envelope.error !== null ? envelope.error : {};
    const message = typeof error.message === 'string' ? error.message : `DeepSeek Messages request failed (${status ?? 'stream error'})`;
    const type = typeof error.type === 'string' ? error.type : '';
    const detail = `${type} ${typeof error.code === 'string' ? error.code : ''} ${message}`;
    let code;
    if (status === 401 || status === 403 || ['authentication_error', 'permission_error'].includes(type))
        code = 'AUTH';
    else if (isQuotaExceededError(detail) || status === 402)
        code = 'QUOTA';
    else if (status === 429 || type === 'rate_limit_error')
        code = 'RATE_LIMIT';
    else if (isContextWindowExceededError(detail))
        code = 'CONTEXT_WINDOW_EXCEEDED';
    else if (status === 400 || status === 413 || type === 'invalid_request_error')
        code = 'INVALID_REQUEST';
    else if ((status !== undefined && status >= 500) || ['api_error', 'overloaded_error'].includes(type))
        code = 'SERVER';
    else
        code = status === undefined ? 'SERVER' : `HTTP_${status}`;
    const delay = retryAfterMs(headers);
    const id = headers?.get('request-id') ?? headers?.get('x-request-id') ?? headers?.get('x-deepseek-request-id');
    return new LlmError(message, code, {
        ...status === undefined ? {} : { status },
        ...id ? { requestId: brandString(id) } : {},
        ...delay !== undefined ? { providerRetryAfterMs: delay } : {},
    });
}
