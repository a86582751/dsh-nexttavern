// Generated from runtime/alpha3/compat/llm-deepseek/src/adapter.ts; edit the TypeScript source.
/** Direct Messages transport with one cancellable lifecycle per model request. */
var __addDisposableResource = (this && this.__addDisposableResource) || function (env, value, async) {
    if (value !== null && value !== void 0) {
        if (typeof value !== "object" && typeof value !== "function") throw new TypeError("Object expected.");
        var dispose, inner;
        if (async) {
            if (!Symbol.asyncDispose) throw new TypeError("Symbol.asyncDispose is not defined.");
            dispose = value[Symbol.asyncDispose];
        }
        if (dispose === void 0) {
            if (!Symbol.dispose) throw new TypeError("Symbol.dispose is not defined.");
            dispose = value[Symbol.dispose];
            if (async) inner = dispose;
        }
        if (typeof dispose !== "function") throw new TypeError("Object not disposable.");
        if (inner) dispose = function() { try { inner.call(this); } catch (e) { return Promise.reject(e); } };
        env.stack.push({ value: value, dispose: dispose, async: async });
    }
    else if (async) {
        env.stack.push({ async: true });
    }
    return value;
};
var __disposeResources = (this && this.__disposeResources) || (function (SuppressedError) {
    return function (env) {
        function fail(e) {
            env.error = env.hasError ? new SuppressedError(e, env.error, "An error was suppressed during disposal.") : e;
            env.hasError = true;
        }
        var r, s = 0;
        function next() {
            while (r = env.stack.pop()) {
                try {
                    if (!r.async && s === 1) return s = 0, env.stack.push(r), Promise.resolve().then(next);
                    if (r.dispose) {
                        var result = r.dispose.call(r.value);
                        if (r.async) return s |= 2, Promise.resolve(result).then(next, function(e) { fail(e); return next(); });
                    }
                    else s |= 1;
                }
                catch (e) {
                    fail(e);
                }
            }
            if (s === 1) return env.hasError ? Promise.reject(env.error) : Promise.resolve();
            if (env.hasError) throw env.error;
        }
        return next();
    };
})(typeof SuppressedError === "function" ? SuppressedError : function (error, suppressed, message) {
    var e = new Error(message);
    return e.name = "SuppressedError", e.error = error, e.suppressed = suppressed, e;
});
import { assertAgentLoopRequestCurrent, isRequestMaterialRoleRejection, REQUEST_MATERIAL_ROLE_POSITION_REJECTED, attributionHeaders, LlmAdapter, LlmError } from 'dsh-nexttavern-native-llm';
import { idleWatchdog, timeoutOf } from '@deepseek-ai/dsh-timeout';
import { modelInfo } from './model-info.js';
import { DeepSeekFileStore } from '@deepseek-ai/dsh-llm-deepseek';
import { MESSAGES_FILES_BETA, MESSAGES_TOOL_CHANGES_BETA, messagesApiRoot } from './messages-api.js';
import { FileResolutionFailure, RequestFiles } from './request-files.js';
import { prepareRequestExtensions } from './request-extensions.js';
import { imagePricing, inlineImages, prepareFileIds, prepareImages } from './images.js';
import { serialize } from './serialize.js';
import { parseSse } from './sse.js';
import { translate } from './translate.js';
import { providerError, providerErrorDetail, responseIdentity, retryAfterMs } from './transport.js';
import { resolveRequestImageTarget } from '@deepseek-ai/dsh-llm-deepseek';
/** DeepSeek provider using Messages content and native thinking replay. */
export class DeepSeekAdapter extends LlmAdapter {
    dependencies;
    files;
    imageAccess = (ref) => {
        const attachments = this.dependencies.resolveAttachments?.();
        return attachments === undefined ? undefined : this.dependencies.resolveImageAccess?.(attachments, ref);
    };
    constructor(dependencies) {
        super();
        this.dependencies = dependencies;
        this.files = dependencies.resolveFiles?.() ?? new DeepSeekFileStore({ fetch: dependencies.fetch });
    }
    providerInfo(provider) { return { id: provider, name: this.dependencies.providerName ?? 'DeepSeek' }; }
    providerRetryPolicy(_provider) { return this.dependencies.options().retryPolicy; }
    async listModels(provider) {
        return this.dependencies.discoverModels?.(provider) ?? [];
    }
    async resolveModel(provider, model, signal) {
        return modelInfo(await this.connection(signal), provider, model);
    }
    imageRequestPricing(_provider, model) {
        return imagePricing(this.dependencies.options(), model, this.imageAccess);
    }
    imageRequestTarget(_provider, model, image) {
        const entry = this.dependencies.options().models.find(entry => entry.id === model);
        if (entry === undefined)
            throw new LlmError(`DeepSeek model "${model}" has no declared image projection`, 'UNKNOWN_MODEL');
        return resolveRequestImageTarget(entry, image);
    }
    async prepareCall(provider, model, signal) {
        const connection = await this.connection(signal);
        this.dependencies.admit?.(connection, model);
        return { model: modelInfo(connection, provider, model), stream: options => this.generate(options, connection) };
    }
    stream(options) {
        const connection = this.dependencies.options();
        this.dependencies.admit?.(connection, options.model);
        return this.generate(options, connection);
    }
    connection(signal) {
        return this.dependencies.connect?.(signal) ?? Promise.resolve(this.dependencies.options());
    }
    missingCredential(connection, provider) {
        return this.dependencies.missingCredential?.(connection, provider)
            ?? new LlmError(`llm-deepseek: no credential for provider route "${provider}"`, 'MISSING_CREDENTIAL');
    }
    async *generate(options, connection) {
        const env_1 = { stack: [], error: void 0, hasError: false };
        try {
            const consumer = new AbortController();
            const signal = options.signal === undefined ? consumer.signal : AbortSignal.any([consumer.signal, options.signal]);
            const watchdog = __addDisposableResource(env_1, idleWatchdog(signal, connection.streamIdleTimeoutMs, 'MESSAGES_IDLE'), false);
            const reading = { identity: {} };
            const iterator = this.request(options, connection, watchdog.signal, () => { watchdog.pulse(); }, reading);
            try {
                while (true) {
                    const next = await watchdog.next(iterator);
                    if (next.done)
                        return;
                    yield next.value;
                }
            }
            catch (error) {
                const { identity } = reading;
                const facts = { cause: error, ...identity };
                if (timeoutOf(watchdog.signal, 'MESSAGES_IDLE') !== undefined)
                    throw new LlmError('DeepSeek Messages stream idle timeout', 'TIMEOUT', facts);
                if (options.signal?.aborted)
                    throw new LlmError('DeepSeek Messages request aborted', 'ABORTED', facts);
                if (!(error instanceof LlmError))
                    throw new LlmError('DeepSeek Messages transport failed', 'TRANSPORT', facts);
                const failure = { ...identity, ...error.failure };
                if (failure.requestId === error.failure.requestId && failure.traceId === error.failure.traceId)
                    throw error;
                throw LlmError.fromFailure(failure, { cause: error });
            }
            finally {
                consumer.abort();
                // The abort above owns the socket teardown. A demand the deadline abandoned
                // can stay pending forever, and this generator queues its own return behind
                // that demand, so awaiting the drain would re-hang the settled outcome.
                /* v8 ignore next -- the detached drain only rejects while unwinding an abandoned request. */
                void iterator.return(undefined).catch(() => { });
            }
        }
        catch (e_1) {
            env_1.error = e_1;
            env_1.hasError = true;
        }
        finally {
            __disposeResources(env_1);
        }
    }
    async *request(options, connection, signal, activity, reading) {
        signal.throwIfAborted();
        const { messages, versions } = await prepareImages(options.messages, connection, options.model, this.dependencies.resolveAttachments?.(), this.imageAccess, signal);
        const auth = await this.dependencies.resolveAuth(connection, connection.baseURL);
        if (auth === undefined)
            throw this.missingCredential(connection, options.provider);
        // The request ends with its credential: a withdrawal closes the upstream response as the caller's cancellation does.
        const live = auth.revoked === undefined ? signal : AbortSignal.any([signal, auth.revoked]);
        try {
            const files = new RequestFiles(this.files, {
                baseURL: connection.baseURL, headers: auth.headers, credentialHeaders: auth.credentialHeaders,
            }, connection.filePolicy, live, activity);
            let inline = false;
            while (true) {
                live.throwIfAborted();
                files.beginAttempt();
                let fileIds;
                if (!inline) {
                    try {
                        fileIds = await prepareFileIds(messages, versions, files);
                    }
                    catch (error) {
                        if (!(error instanceof FileResolutionFailure))
                            throw error;
                        inline = true;
                        continue;
                    }
                }
                const history = inline ? inlineImages(messages, versions, connection) : messages;
                const body = serialize(options, connection, history, versions, this.imageAccess, (reason) => {
                    this.dependencies.onReplayDegrade?.({ provider: options.provider, model: options.model, reason });
                }, fileIds);
                const messagesURL = `${messagesApiRoot(connection.baseURL)}/messages`;
                const requestIdentity = {
                    signal: live,
                    ...options.sessionId === undefined ? {} : { sessionId: String(options.sessionId) },
                    ...options.purpose === undefined ? {} : { purpose: options.purpose },
                };
                const extensions = await prepareRequestExtensions(body, { ...requestIdentity, hostname: new URL(messagesURL).hostname }, this.dependencies.prepareExtensions, (fields, error) => {
                    this.dependencies.onExtensionsOmitted?.({ provider: options.provider, model: options.model, fields, error });
                }, (error) => {
                    this.dependencies.onExtensionsUnaccepted?.({ provider: options.provider, model: options.model, error });
                });
                live.throwIfAborted();
                const betas = [
                    ...fileIds !== undefined && fileIds.size > 0 ? [MESSAGES_FILES_BETA] : [],
                    ...body.messages.some(message => message.content.some(block => block.type === 'tool_addition' || block.type === 'tool_removal'))
                        ? [MESSAGES_TOOL_CHANGES_BETA]
                        : [],
                ];
                // Preparation can cross an ownership change before a real transport attempt.
                assertAgentLoopRequestCurrent(options);
                const response = await (this.dependencies.fetch ?? globalThis.fetch)(messagesURL, {
                    method: 'POST', signal: live, body: extensions.payload, redirect: 'error',
                    headers: {
                        ...attributionHeaders(),
                        'content-type': 'application/json', 'accept': 'text/event-stream',
                        'anthropic-version': '2023-06-01',
                        ...betas.length === 0 ? {} : { 'anthropic-beta': betas.join(',') },
                        'x-deepseek-harness-user-id': this.dependencies.resolveUserId(),
                        ...options.sessionId === undefined ? {} : { 'x-deepseek-harness-session-id': String(options.sessionId) },
                        ...this.dependencies.resolveHeaders?.(requestIdentity),
                        ...auth.headers,
                        ...requestIdentity.purpose === 'compaction' ? { 'x-deepseek-harness-compact': '1' } : {},
                    },
                });
                const identity = responseIdentity(response.headers);
                reading.identity = identity;
                if (!response.ok) {
                    const text = await response.text();
                    let raw;
                    try {
                        raw = JSON.parse(text);
                    }
                    catch (_nonJsonGatewayError) {
                        // HTTP status is authoritative when a gateway does not return JSON.
                    }
                    const detail = providerErrorDetail(raw);
                    // File recovery may replace the response. Its own failures have no Messages response.
                    reading.identity = {};
                    if (await files.retry(detail))
                        continue;
                    reading.identity = identity;
                    const delay = retryAfterMs(response.headers);
                    const failure = providerError(raw, response.status, {
                        ...identity,
                        ...delay === undefined ? {} : { providerRetryAfterMs: delay },
                    });
                    const message = files.errorMessage(response.status, failure.message, detail);
                    // A request-only assistant entry has no model thinking to replay.
                    // Keep the authored role intact and offer recovery only after a real rejection.
                    const needsThinking = (response.status === 400 || response.status === 422)
                        && body.thinking.type === 'enabled'
                        && /content\[\]\.thinking[^\r\n]*must be passed back/i.test(detail || message)
                        && history.some(item => item.role === 'assistant' && item.source?.kind === 'request-material');
                    const rejected = needsThinking || isRequestMaterialRoleRejection(response.status, detail || message)
                        && history.some(item => item.source?.kind === 'request-material');
                    const reason = needsThinking
                        ? 'DeepSeek Messages 要求回传助手消息的思考内容。预设或角色卡插入的助手文本没有这段记录。可尝试切换到使用 OpenAI Chat Completions 协议的渠道。'
                        : message;
                    throw new LlmError(reason, rejected ? REQUEST_MATERIAL_ROLE_POSITION_REJECTED : failure.code, { ...failure.failure, cause: new Error(text) });
                }
                await extensions.accept();
                if (response.body === null)
                    throw new LlmError('DeepSeek Messages returned no response body', 'EMPTY_RESPONSE');
                yield* translate(parseSse(response.body, activity), options.model, identity);
                return;
            }
        }
        catch (error) {
            if (auth.onRequestError !== undefined) {
                let mapped;
                try {
                    mapped = await auth.onRequestError(error);
                }
                catch (_credentialUpdateFailed) {
                    throw error;
                }
                throw mapped;
            }
            throw error;
        }
    }
}
