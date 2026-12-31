import {createPublicKey} from 'node:crypto'
import type {KeyObject,webcrypto} from 'node:crypto'
import type {IncomingMessage,ServerResponse} from 'node:http'
import type {Duplex} from 'node:stream'
import {WebServer} from '@deepseek-ai/dsh-host-webserver'
import type {Config as WebServerConfig} from '@deepseek-ai/dsh-host-webserver'
import type {AuthenticationProvider,ConnectionTrustRequest,HostConnectionHandle,PeerScope} from '@deepseek-ai/dsh-client-connection'
import {Service,type Context} from '@deepseek-ai/cordis'
import jwt from 'jsonwebtoken'

declare module '@deepseek-ai/cordis' {
  interface Context {connection:HostConnectionHandle}
}

interface AuthConfig extends WebServerConfig {
  teamDomain:string
  audience:string
  allowedEmail:string
  publicHost:string
  clockToleranceSeconds?:number
}
interface AuthorizationOk {ok:true;accessAuthenticated?:boolean;expiresAt?:number}
interface AuthorizationFailure {ok:false;status:401|403|503;message:string}
type AuthorizationResult=AuthorizationOk|AuthorizationFailure
type HeaderSource=ConnectionTrustRequest['headers']

const LOOPBACK_HOSTS=new Set(['127.0.0.1','localhost','[::1]'])
const JWKS_TIMEOUT_MS=5000
const JWKS_CACHE_MS=10*60*1000
const JWKS_COOLDOWN_MS=30*1000
const JWKS_REFRESH_LEAD_MS=30*1000
const ACCESS_AUTHENTICATED=Symbol.for('@isund/dsh-auth-webserver/verified-access')

export function markAccessAuthenticated(request:IncomingMessage):void {
  Reflect.set(request,ACCESS_AUTHENTICATED,true)
}

function header(headers:HeaderSource,name:string):string|undefined {
  if (headers instanceof Headers) return headers.get(name) ?? undefined
  const value=headers[name.toLowerCase()]
  if (typeof value==='string' || value===undefined) return value
  return value.length===1 ? value[0] : undefined
}

function hostname(host:string|undefined):string|undefined {
  if (host===undefined) return undefined
  try {
    const url=new URL(`http://${host}`)
    if (url.username || url.password || url.pathname!=='/' || url.search || url.hash) return undefined
    return url.hostname.toLowerCase()
  } catch {
    return undefined
  }
}

function writeHttpError(response:ServerResponse,status:number,message:string):void {
  response.writeHead(status,{
    'cache-control':'no-store',
    'content-type':'text/plain; charset=utf-8',
  })
  response.end(message)
}

function rejectUpgrade(socket:Duplex,status:401|403|503,message:string):void {
  const reason=status===401 ? 'Unauthorized' : status===403 ? 'Forbidden' : 'Service Unavailable'
  const body=`${message}\n`
  socket.end(
    `HTTP/1.1 ${status} ${reason}\r\n`
    +'Connection: close\r\n'
    +'Cache-Control: no-store\r\n'
    +'Content-Type: text/plain; charset=utf-8\r\n'
    +`Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`,
  )
}

function closeResponseAtExpiry(response:ServerResponse,expiresAt:number):void {
  let timer:ReturnType<typeof setTimeout>|undefined
  const clear=():void => { if (timer!==undefined) clearTimeout(timer) }
  const expire=():void => {
    const remaining=expiresAt-Date.now()
    if (remaining<=0) {
      if (!response.destroyed && !response.writableEnded) response.end()
      return
    }
    timer=setTimeout(expire,Math.min(remaining,2**31-1))
    timer.unref()
  }
  response.once('close',clear)
  response.once('finish',clear)
  expire()
}

function closeSocketAtExpiry(socket:Duplex,expiresAt:number):void {
  let timer:ReturnType<typeof setTimeout>|undefined
  const clear=():void => { if (timer!==undefined) clearTimeout(timer) }
  const expire=():void => {
    const remaining=expiresAt-Date.now()
    if (remaining<=0) socket.destroy()
    else {
      timer=setTimeout(expire,Math.min(remaining,2**31-1))
      timer.unref()
    }
  }
  socket.once('close',clear)
  expire()
}

function normalizeTeamDomain(value:string):string {
  const raw=value.trim().replace(/\/$/u,'')
  const url=new URL(raw.includes('://') ? raw : `https://${raw}`)
  if (url.protocol!=='https:' || url.username || url.password || url.port || url.pathname!=='/' || url.search!=='' || url.hash!=='') {
    throw new Error('auth-webserver: teamDomain must be a bare HTTPS authority')
  }
  return url.origin
}

function isRecord(value:unknown):value is Record<string,unknown> {
  return typeof value==='object' && value!==null && !Array.isArray(value)
}

function errorCode(error:unknown):string {
  if (error instanceof Error && 'code' in error && typeof error.code==='string') return error.code
  if (error instanceof Error) return error.name
  return 'unknown'
}

export default class AuthWebServer extends WebServer {
  declare issuer:string
  declare audience:string
  declare allowedEmail:string
  declare publicHost:string
  declare clockToleranceSeconds:number
  private readonly jwksUrl:URL
  private accessKeys=new Map<string,KeyObject>()
  private cacheExpiresAt=0
  private lastRefreshStartedAt=0
  private refresh:Promise<void>|undefined
  private refreshAbort:AbortController|undefined
  private readonly verifiedHeaders=new WeakMap<object,AuthorizationOk>()

  constructor(ctx:Context,config:AuthConfig) {
    for (const key of ['teamDomain','audience','allowedEmail','publicHost'] as const) {
      if (typeof config[key]!=='string' || config[key].trim()==='') {
        throw new Error(`auth-webserver: ${key} is required`)
      }
    }
    if (config.host!=='127.0.0.1') throw new Error('auth-webserver: public deployments must bind 127.0.0.1')
    if (!/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i.test(config.publicHost.trim())) {
      throw new Error('auth-webserver: publicHost must be a DNS hostname without a scheme, path or port')
    }
    super(ctx,config)
    this.issuer=normalizeTeamDomain(config.teamDomain)
    this.audience=config.audience.trim()
    this.allowedEmail=config.allowedEmail.trim().toLowerCase()
    this.publicHost=config.publicHost.trim().toLowerCase()
    this.clockToleranceSeconds=config.clockToleranceSeconds ?? 15
    this.jwksUrl=new URL(`${this.issuer}/cdn-cgi/access/certs`)

    ctx.effect(() => this.startJwksLifecycle(),'auth-webserver: Cloudflare Access JWKS')
    ctx.inject(['connection'],connectionCtx => {
      const connection=connectionCtx.connection
      const peer=connection.createPeer({principal:{kind:'owner'}})
      const provider:AuthenticationProvider={
        authenticate:request => this.authenticatePeer(request,peer),
      }
      connectionCtx.effect(
        () => connection.authentication.register(provider),
        'auth-webserver: Cloudflare Access provider',
      )
    })

    ctx.on('webserver/request',async (request,response,next) => {
      const result=await this.authorizeRequest(request.headers,'wait')
      if (!result.ok) {
        writeHttpError(response,result.status,result.message)
        return
      }
      if (result.accessAuthenticated===true) markAccessAuthenticated(request)
      if (result.expiresAt!==undefined) closeResponseAtExpiry(response,result.expiresAt)
      if (response.destroyed || response.writableEnded) return
      await next()
    }, {prepend: true})
    ctx.on('webserver/upgrade',async (request,socket,_head,_peer,next) => {
      const result=await this.authorizeRequest(request.headers,'wait')
      if (!result.ok) {
        rejectUpgrade(socket,result.status,result.message)
        return
      }
      if (result.accessAuthenticated===true) markAccessAuthenticated(request)
      if (result.expiresAt!==undefined) closeSocketAtExpiry(socket,result.expiresAt)
      if (socket.destroyed) return
      await next()
    }, {prepend: true})
  }

  override async [Service.init]():Promise<void> {
    // The first WebSocket handshake cannot wait inside synchronous admission.
    // Join the existing bounded warm-up once. On failure loopback can still
    // start while public authentication stays unavailable until a retry.
    const lifecycle=this.refreshAbort
    await this.refresh?.catch(() => {})
    if (lifecycle?.signal.aborted) return
    await super[Service.init]()
  }

  // HTTP reaches the waterfall before Peer admission. An upgrade must already
  // have passed synchronous admission before its waterfall can run.
  authorizeRequest(headers:HeaderSource,mode:'wait'):AuthorizationResult|Promise<AuthorizationResult>
  authorizeRequest(headers:HeaderSource):AuthorizationResult
  authorizeRequest(headers:HeaderSource,mode?:'wait'):AuthorizationResult|Promise<AuthorizationResult> {
    const requestHost=header(headers,'host')
    const requestHostname=hostname(requestHost)
    if (requestHostname===undefined) return {ok:false,status:403,message:'forbidden'}

    if (LOOPBACK_HOSTS.has(requestHostname)) {
      const origin=header(headers,'origin')
      if (origin!==undefined) {
        try {
          const parsed=new URL(origin)
          if (!['http:','https:'].includes(parsed.protocol) || parsed.username || parsed.password || !LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase())) {
            return {ok:false,status:403,message:'forbidden'}
          }
        } catch {
          return {ok:false,status:403,message:'forbidden'}
        }
      }
      return {ok:true}
    }

    if (requestHost?.toLowerCase()!==this.publicHost) return {ok:false,status:403,message:'forbidden'}
    const origin=header(headers,'origin')
    if (origin!==undefined) {
      try {
        const parsed=new URL(origin)
        if (parsed.username || parsed.password || parsed.origin!==`https://${this.publicHost}`) {
          return {ok:false,status:403,message:'forbidden'}
        }
      } catch {
        return {ok:false,status:403,message:'forbidden'}
      }
    }

    const cached=this.verifiedHeaders.get(headers as object)
    if (cached!==undefined) return cached

    const assertion=header(headers,'cf-access-jwt-assertion')
    if (assertion===undefined || assertion==='') {
      return {ok:false,status:401,message:'Cloudflare Access authentication required'}
    }

    const decoded=jwt.decode(assertion,{complete:true})
    if (decoded===null || decoded.header.alg!=='RS256' || typeof decoded.header.kid!=='string' || decoded.header.kid==='') {
      return {ok:false,status:401,message:'invalid Cloudflare Access assertion'}
    }
    if (decoded.header.crit!==undefined && (!Array.isArray(decoded.header.crit) || decoded.header.crit.length>0)) {
      return {ok:false,status:401,message:'invalid Cloudflare Access assertion'}
    }

    const kid=decoded.header.kid
    const keyResult=this.accessKey(kid)
    if (keyResult.ok) return this.verifyAssertion(headers,assertion,keyResult.key)

    // Always join a refresh already in flight, even inside the cooldown.
    // Only a well-formed Access assertion can request an early key rotation.
    const refresh=this.refresh ?? (Date.now()-this.lastRefreshStartedAt>=JWKS_COOLDOWN_MS ? this.refreshJwks() : undefined)
    if (refresh===undefined) return keyResult
    if (mode!=='wait') {
      void refresh.catch(() => {})
      return keyResult
    }
    return refresh.then(() => {
      const updated=this.accessKey(kid)
      return updated.ok ? this.verifyAssertion(headers,assertion,updated.key) : updated
    },():AuthorizationFailure => ({ok:false,status:503,message:'authentication service unavailable'}))
  }

  private verifyAssertion(headers:HeaderSource,assertion:string,key:KeyObject):AuthorizationResult {
    try {
      const payload=jwt.verify(assertion,key,{
        algorithms:['RS256'],
        issuer:this.issuer,
        audience:this.audience,
        clockTolerance:this.clockToleranceSeconds,
      })
      if (!isRecord(payload)) return {ok:false,status:403,message:'forbidden'}
      const email=typeof payload.email==='string' ? payload.email.toLowerCase() : undefined
      if (
        payload.type!=='app'
        || email!==this.allowedEmail
        || typeof payload.sub!=='string'
        || payload.sub===''
        || typeof payload.exp!=='number'
        || !Number.isFinite(payload.exp)
      ) {
        return {ok:false,status:403,message:'forbidden'}
      }
      const result:AuthorizationOk={
        ok:true,
        accessAuthenticated:true,
        expiresAt:payload.exp*1000,
      }
      this.verifiedHeaders.set(headers as object,result)
      return result
    } catch (error) {
      this.ctx.logger.warn(`Cloudflare Access JWT verification failed (${errorCode(error)})`)
      return {ok:false,status:401,message:'invalid Cloudflare Access assertion'}
    }
  }

  private authenticatePeer(request:ConnectionTrustRequest,peer:PeerScope):PeerScope|undefined {
    const result=this.authorizeRequest(request.headers)
    if (result.ok && result.accessAuthenticated===true) return peer
    if (!result.ok && result.status===503) throw new Error('Cloudflare Access JWKS is unavailable')
    return undefined
  }

  private accessKey(kid:string):{ok:true;key:KeyObject}|AuthorizationFailure {
    if (Date.now()>=this.cacheExpiresAt) {
      return {ok:false,status:503,message:'authentication service unavailable'}
    }
    const key=this.accessKeys.get(kid)
    if (key!==undefined) return {ok:true,key}
    return {ok:false,status:401,message:'invalid Cloudflare Access assertion'}
  }

  private startJwksLifecycle():()=>void {
    const controller=new AbortController()
    this.refreshAbort=controller
    let timer:ReturnType<typeof setTimeout>|undefined
    const schedule=():void => {
      if (controller.signal.aborted) return
      // Refresh before expiry for synchronous Peers. A rotation may have
      // moved the deadline since this timer was armed.
      const delay=Math.max(this.cacheExpiresAt-JWKS_REFRESH_LEAD_MS,
        this.lastRefreshStartedAt+JWKS_COOLDOWN_MS)-Date.now()
      if (delay>0) {
        timer=setTimeout(schedule,delay)
        timer.unref()
      } else {
        void this.refreshJwks().then(schedule,schedule)
      }
    }
    void this.refreshJwks().then(schedule,schedule)
    return () => {
      if (timer!==undefined) clearTimeout(timer)
      controller.abort()
      this.accessKeys.clear()
      this.cacheExpiresAt=0
      this.refreshAbort=undefined
    }
  }

  private refreshJwks():Promise<void> {
    if (this.refresh!==undefined) return this.refresh
    const controller=this.refreshAbort
    if (controller===undefined || controller.signal.aborted) return Promise.reject(new Error('Cloudflare Access JWKS lifecycle is stopped'))
    this.lastRefreshStartedAt=Date.now()
    const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(JWKS_TIMEOUT_MS)])
    const task=fetch(this.jwksUrl,{headers:{accept:'application/json'},signal})
      .then(async response => {
        if (!response.ok) throw new Error(`Cloudflare Access JWKS returned HTTP ${response.status}`)
        const document=await response.json() as unknown
        this.accessKeys=this.parseJwks(document)
        this.cacheExpiresAt=Date.now()+JWKS_CACHE_MS
      })
      .catch(error => {
        this.ctx.logger.warn(`Cloudflare Access JWKS refresh failed (${errorCode(error)})`)
        throw error
      })
      .finally(() => { this.refresh=undefined })
    this.refresh=task
    return task
  }

  private parseJwks(document:unknown):Map<string,KeyObject> {
    if (!isRecord(document) || !Array.isArray(document.keys)) throw new Error('Cloudflare Access returned an invalid JWKS')
    const keys=new Map<string,KeyObject>()
    for (const candidate of document.keys) {
      if (!isRecord(candidate)) continue
      const kid=candidate.kid
      if (
        typeof kid!=='string'
        || kid===''
        || candidate.kty!=='RSA'
        || candidate.use!==undefined && candidate.use!=='sig'
        || candidate.alg!==undefined && candidate.alg!=='RS256'
        || candidate.key_ops!==undefined && (!Array.isArray(candidate.key_ops) || !candidate.key_ops.includes('verify'))
      ) continue
      if (keys.has(kid)) throw new Error('Cloudflare Access returned duplicate JWKS key identifiers')
      try {
        const input={key:candidate as unknown as webcrypto.JsonWebKey,format:'jwk'} as Parameters<typeof createPublicKey>[0]
        const key=createPublicKey(input)
        if (key.asymmetricKeyType==='rsa') keys.set(kid,key)
      } catch {}
    }
    if (keys.size===0) throw new Error('Cloudflare Access returned no supported RS256 keys')
    return keys
  }
}
