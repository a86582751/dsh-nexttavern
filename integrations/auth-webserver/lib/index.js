// Generated from runtime/alpha3/auth/src/index.ts; edit the TypeScript source.
import { createPublicKey } from 'node:crypto';
import { WebServer } from '@deepseek-ai/dsh-host-webserver';
import { Service } from '@deepseek-ai/cordis';
import jwt from 'jsonwebtoken';
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);
const JWKS_TIMEOUT_MS = 5000;
const JWKS_CACHE_MS = 10 * 60 * 1000;
const JWKS_COOLDOWN_MS = 30 * 1000;
const JWKS_REFRESH_LEAD_MS = 30 * 1000;
const ACCESS_AUTHENTICATED = Symbol.for('@isund/dsh-auth-webserver/verified-access');
export function markAccessAuthenticated(request) {
    Reflect.set(request, ACCESS_AUTHENTICATED, true);
}
function header(headers, name) {
    if (headers instanceof Headers)
        return headers.get(name) ?? undefined;
    const value = headers[name.toLowerCase()];
    if (typeof value === 'string' || value === undefined)
        return value;
    return value.length === 1 ? value[0] : undefined;
}
function hostname(host) {
    if (host === undefined)
        return undefined;
    try {
        const url = new URL(`http://${host}`);
        if (url.username || url.password || url.pathname !== '/' || url.search || url.hash)
            return undefined;
        return url.hostname.toLowerCase();
    }
    catch {
        return undefined;
    }
}
function writeHttpError(response, status, message) {
    response.writeHead(status, {
        'cache-control': 'no-store',
        'content-type': 'text/plain; charset=utf-8',
    });
    response.end(message);
}
function rejectUpgrade(socket, status, message) {
    const reason = status === 401 ? 'Unauthorized' : status === 403 ? 'Forbidden' : 'Service Unavailable';
    const body = `${message}\n`;
    socket.end(`HTTP/1.1 ${status} ${reason}\r\n`
        + 'Connection: close\r\n'
        + 'Cache-Control: no-store\r\n'
        + 'Content-Type: text/plain; charset=utf-8\r\n'
        + `Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`);
}
function closeResponseAtExpiry(response, expiresAt) {
    let timer;
    const clear = () => { if (timer !== undefined)
        clearTimeout(timer); };
    const expire = () => {
        const remaining = expiresAt - Date.now();
        if (remaining <= 0) {
            if (!response.destroyed && !response.writableEnded)
                response.end();
            return;
        }
        timer = setTimeout(expire, Math.min(remaining, 2 ** 31 - 1));
        timer.unref();
    };
    response.once('close', clear);
    response.once('finish', clear);
    expire();
}
function closeSocketAtExpiry(socket, expiresAt) {
    let timer;
    const clear = () => { if (timer !== undefined)
        clearTimeout(timer); };
    const expire = () => {
        const remaining = expiresAt - Date.now();
        if (remaining <= 0)
            socket.destroy();
        else {
            timer = setTimeout(expire, Math.min(remaining, 2 ** 31 - 1));
            timer.unref();
        }
    };
    socket.once('close', clear);
    expire();
}
function normalizeTeamDomain(value) {
    const raw = value.trim().replace(/\/$/u, '');
    const url = new URL(raw.includes('://') ? raw : `https://${raw}`);
    if (url.protocol !== 'https:' || url.username || url.password || url.port || url.pathname !== '/' || url.search !== '' || url.hash !== '') {
        throw new Error('auth-webserver: teamDomain must be a bare HTTPS authority');
    }
    return url.origin;
}
function isRecord(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function errorCode(error) {
    if (error instanceof Error && 'code' in error && typeof error.code === 'string')
        return error.code;
    if (error instanceof Error)
        return error.name;
    return 'unknown';
}
export default class AuthWebServer extends WebServer {
    jwksUrl;
    accessKeys = new Map();
    cacheExpiresAt = 0;
    lastRefreshStartedAt = 0;
    refresh;
    refreshAbort;
    verifiedHeaders = new WeakMap();
    constructor(ctx, config) {
        for (const key of ['teamDomain', 'audience', 'allowedEmail', 'publicHost']) {
            if (typeof config[key] !== 'string' || config[key].trim() === '') {
                throw new Error(`auth-webserver: ${key} is required`);
            }
        }
        if (config.host !== '127.0.0.1')
            throw new Error('auth-webserver: public deployments must bind 127.0.0.1');
        if (!/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i.test(config.publicHost.trim())) {
            throw new Error('auth-webserver: publicHost must be a DNS hostname without a scheme, path or port');
        }
        super(ctx, config);
        this.issuer = normalizeTeamDomain(config.teamDomain);
        this.audience = config.audience.trim();
        this.allowedEmail = config.allowedEmail.trim().toLowerCase();
        this.publicHost = config.publicHost.trim().toLowerCase();
        this.clockToleranceSeconds = config.clockToleranceSeconds ?? 15;
        this.jwksUrl = new URL(`${this.issuer}/cdn-cgi/access/certs`);
        ctx.effect(() => this.startJwksLifecycle(), 'auth-webserver: Cloudflare Access JWKS');
        ctx.inject(['connection'], connectionCtx => {
            const connection = connectionCtx.connection;
            const peer = connection.createPeer({ principal: { kind: 'owner' } });
            const provider = {
                authenticate: request => this.authenticatePeer(request, peer),
            };
            connectionCtx.effect(() => connection.authentication.register(provider), 'auth-webserver: Cloudflare Access provider');
        });
        ctx.on('webserver/request', async (request, response, next) => {
            const result = await this.authorizeRequest(request.headers, 'wait');
            if (!result.ok) {
                writeHttpError(response, result.status, result.message);
                return;
            }
            if (result.accessAuthenticated === true)
                markAccessAuthenticated(request);
            if (result.expiresAt !== undefined)
                closeResponseAtExpiry(response, result.expiresAt);
            if (response.destroyed || response.writableEnded)
                return;
            await next();
        }, { prepend: true });
        ctx.on('webserver/upgrade', async (request, socket, _head, _peer, next) => {
            const result = await this.authorizeRequest(request.headers, 'wait');
            if (!result.ok) {
                rejectUpgrade(socket, result.status, result.message);
                return;
            }
            if (result.accessAuthenticated === true)
                markAccessAuthenticated(request);
            if (result.expiresAt !== undefined)
                closeSocketAtExpiry(socket, result.expiresAt);
            if (socket.destroyed)
                return;
            await next();
        }, { prepend: true });
    }
    async [Service.init]() {
        // The first WebSocket handshake cannot wait inside synchronous admission.
        // Join the existing bounded warm-up once. On failure loopback can still
        // start while public authentication stays unavailable until a retry.
        const lifecycle = this.refreshAbort;
        await this.refresh?.catch(() => { });
        if (lifecycle?.signal.aborted)
            return;
        await super[Service.init]();
    }
    authorizeRequest(headers, mode) {
        const requestHost = header(headers, 'host');
        const requestHostname = hostname(requestHost);
        if (requestHostname === undefined)
            return { ok: false, status: 403, message: 'forbidden' };
        if (LOOPBACK_HOSTS.has(requestHostname)) {
            const origin = header(headers, 'origin');
            if (origin !== undefined) {
                try {
                    const parsed = new URL(origin);
                    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password || !LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase())) {
                        return { ok: false, status: 403, message: 'forbidden' };
                    }
                }
                catch {
                    return { ok: false, status: 403, message: 'forbidden' };
                }
            }
            return { ok: true };
        }
        if (requestHost?.toLowerCase() !== this.publicHost)
            return { ok: false, status: 403, message: 'forbidden' };
        const origin = header(headers, 'origin');
        if (origin !== undefined) {
            try {
                const parsed = new URL(origin);
                if (parsed.username || parsed.password || parsed.origin !== `https://${this.publicHost}`) {
                    return { ok: false, status: 403, message: 'forbidden' };
                }
            }
            catch {
                return { ok: false, status: 403, message: 'forbidden' };
            }
        }
        const cached = this.verifiedHeaders.get(headers);
        if (cached !== undefined)
            return cached;
        const assertion = header(headers, 'cf-access-jwt-assertion');
        if (assertion === undefined || assertion === '') {
            return { ok: false, status: 401, message: 'Cloudflare Access authentication required' };
        }
        const decoded = jwt.decode(assertion, { complete: true });
        if (decoded === null || decoded.header.alg !== 'RS256' || typeof decoded.header.kid !== 'string' || decoded.header.kid === '') {
            return { ok: false, status: 401, message: 'invalid Cloudflare Access assertion' };
        }
        if (decoded.header.crit !== undefined && (!Array.isArray(decoded.header.crit) || decoded.header.crit.length > 0)) {
            return { ok: false, status: 401, message: 'invalid Cloudflare Access assertion' };
        }
        const kid = decoded.header.kid;
        const keyResult = this.accessKey(kid);
        if (keyResult.ok)
            return this.verifyAssertion(headers, assertion, keyResult.key);
        // Always join a refresh already in flight, even inside the cooldown.
        // Only a well-formed Access assertion can request an early key rotation.
        const refresh = this.refresh ?? (Date.now() - this.lastRefreshStartedAt >= JWKS_COOLDOWN_MS ? this.refreshJwks() : undefined);
        if (refresh === undefined)
            return keyResult;
        if (mode !== 'wait') {
            void refresh.catch(() => { });
            return keyResult;
        }
        return refresh.then(() => {
            const updated = this.accessKey(kid);
            return updated.ok ? this.verifyAssertion(headers, assertion, updated.key) : updated;
        }, () => ({ ok: false, status: 503, message: 'authentication service unavailable' }));
    }
    verifyAssertion(headers, assertion, key) {
        try {
            const payload = jwt.verify(assertion, key, {
                algorithms: ['RS256'],
                issuer: this.issuer,
                audience: this.audience,
                clockTolerance: this.clockToleranceSeconds,
            });
            if (!isRecord(payload))
                return { ok: false, status: 403, message: 'forbidden' };
            const email = typeof payload.email === 'string' ? payload.email.toLowerCase() : undefined;
            if (payload.type !== 'app'
                || email !== this.allowedEmail
                || typeof payload.sub !== 'string'
                || payload.sub === ''
                || typeof payload.exp !== 'number'
                || !Number.isFinite(payload.exp)) {
                return { ok: false, status: 403, message: 'forbidden' };
            }
            const result = {
                ok: true,
                accessAuthenticated: true,
                expiresAt: payload.exp * 1000,
            };
            this.verifiedHeaders.set(headers, result);
            return result;
        }
        catch (error) {
            this.ctx.logger.warn(`Cloudflare Access JWT verification failed (${errorCode(error)})`);
            return { ok: false, status: 401, message: 'invalid Cloudflare Access assertion' };
        }
    }
    authenticatePeer(request, peer) {
        const result = this.authorizeRequest(request.headers);
        if (result.ok && result.accessAuthenticated === true)
            return peer;
        if (!result.ok && result.status === 503)
            throw new Error('Cloudflare Access JWKS is unavailable');
        return undefined;
    }
    accessKey(kid) {
        if (Date.now() >= this.cacheExpiresAt) {
            return { ok: false, status: 503, message: 'authentication service unavailable' };
        }
        const key = this.accessKeys.get(kid);
        if (key !== undefined)
            return { ok: true, key };
        return { ok: false, status: 401, message: 'invalid Cloudflare Access assertion' };
    }
    startJwksLifecycle() {
        const controller = new AbortController();
        this.refreshAbort = controller;
        let timer;
        const schedule = () => {
            if (controller.signal.aborted)
                return;
            // Refresh before expiry for synchronous Peers. A rotation may have
            // moved the deadline since this timer was armed.
            const delay = Math.max(this.cacheExpiresAt - JWKS_REFRESH_LEAD_MS, this.lastRefreshStartedAt + JWKS_COOLDOWN_MS) - Date.now();
            if (delay > 0) {
                timer = setTimeout(schedule, delay);
                timer.unref();
            }
            else {
                void this.refreshJwks().then(schedule, schedule);
            }
        };
        void this.refreshJwks().then(schedule, schedule);
        return () => {
            if (timer !== undefined)
                clearTimeout(timer);
            controller.abort();
            this.accessKeys.clear();
            this.cacheExpiresAt = 0;
            this.refreshAbort = undefined;
        };
    }
    refreshJwks() {
        if (this.refresh !== undefined)
            return this.refresh;
        const controller = this.refreshAbort;
        if (controller === undefined || controller.signal.aborted)
            return Promise.reject(new Error('Cloudflare Access JWKS lifecycle is stopped'));
        this.lastRefreshStartedAt = Date.now();
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(JWKS_TIMEOUT_MS)]);
        const task = fetch(this.jwksUrl, { headers: { accept: 'application/json' }, signal })
            .then(async (response) => {
            if (!response.ok)
                throw new Error(`Cloudflare Access JWKS returned HTTP ${response.status}`);
            const document = await response.json();
            this.accessKeys = this.parseJwks(document);
            this.cacheExpiresAt = Date.now() + JWKS_CACHE_MS;
        })
            .catch(error => {
            this.ctx.logger.warn(`Cloudflare Access JWKS refresh failed (${errorCode(error)})`);
            throw error;
        })
            .finally(() => { this.refresh = undefined; });
        this.refresh = task;
        return task;
    }
    parseJwks(document) {
        if (!isRecord(document) || !Array.isArray(document.keys))
            throw new Error('Cloudflare Access returned an invalid JWKS');
        const keys = new Map();
        for (const candidate of document.keys) {
            if (!isRecord(candidate))
                continue;
            const kid = candidate.kid;
            if (typeof kid !== 'string'
                || kid === ''
                || candidate.kty !== 'RSA'
                || candidate.use !== undefined && candidate.use !== 'sig'
                || candidate.alg !== undefined && candidate.alg !== 'RS256'
                || candidate.key_ops !== undefined && (!Array.isArray(candidate.key_ops) || !candidate.key_ops.includes('verify')))
                continue;
            if (keys.has(kid))
                throw new Error('Cloudflare Access returned duplicate JWKS key identifiers');
            try {
                const input = { key: candidate, format: 'jwk' };
                const key = createPublicKey(input);
                if (key.asymmetricKeyType === 'rsa')
                    keys.set(kid, key);
            }
            catch { }
        }
        if (keys.size === 0)
            throw new Error('Cloudflare Access returned no supported RS256 keys');
        return keys;
    }
}
