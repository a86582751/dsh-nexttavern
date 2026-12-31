import assert from 'node:assert/strict'
import {generateKeyPairSync} from 'node:crypto'
import {EventEmitter} from 'node:events'
import {mock} from 'node:test'
import type {IncomingMessage,ServerResponse} from 'node:http'
import type {KeyObject} from 'node:crypto'
import type {AuthenticationProvider,HostConnectionHandle,PeerScope} from '@deepseek-ai/dsh-client-connection'
import {Service,type Context} from '@deepseek-ai/cordis'
import type {Algorithm} from 'jsonwebtoken'
import jwt from 'jsonwebtoken'
import AuthWebServer from './lib/index.js'

const TEAM='https://team.cloudflareaccess.com'
const AUDIENCE='aud-test'
const EMAIL='allowed@example.com'
const HOST='harness.example.com'
const KID='fixture-key'
const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048})
const publicJwk={...publicKey.export({format:'jwk'}),kid:KID,use:'sig',alg:'RS256'}

interface Hook {handler:(...args:any[])=>unknown;prepend:boolean}
interface Fixture {
  server:AuthWebServer
  hooks:Map<string,Hook>
  injections:Array<(context:unknown)=>void>
  effects:Map<string,()=>unknown>
  providers:AuthenticationProvider[]
  peer:PeerScope
}

function fixture(cold=false):Fixture {
  const hooks=new Map<string,Hook>()
  const injections:Array<(context:unknown)=>void>=[]
  const effects=new Map<string,()=>unknown>()
  const providers:AuthenticationProvider[]=[]
  const peer={principal:{kind:'owner'},signal:new AbortController().signal} as PeerScope
  const context={
    reflect:{provide(){}},
    logger:{warn(){}},
    on(name:string,handler:(...args:any[])=>unknown,options?:{prepend?:boolean}) {
      hooks.set(name,{handler,prepend:options?.prepend===true})
      return () => true
    },
    effect(execute:()=>unknown,label:string) {
      effects.set(label,execute)
      return async () => {}
    },
    inject(_dependencies:readonly string[],callback:(context:unknown)=>void) {
      injections.push(callback)
      return {}
    },
  } as unknown as Context
  const server=new AuthWebServer(context,{
    host:'127.0.0.1',
    port:0,
    teamDomain:TEAM,
    audience:AUDIENCE,
    allowedEmail:EMAIL,
    publicHost:HOST,
  })
  const state=server as unknown as {
    accessKeys:Map<string,KeyObject>
    cacheExpiresAt:number
    lastRefreshStartedAt:number
  }
  if (!cold) {
    state.accessKeys.set(KID,publicKey)
    state.cacheExpiresAt=Date.now()+10*60*1000
    state.lastRefreshStartedAt=Date.now()
  }
  const connection={
    createPeer(options:{principal:{kind:string}}) {
      assert.deepEqual(options.principal,{kind:'owner'})
      return peer
    },
    authentication:{
      register(provider:AuthenticationProvider) {
        providers.push(provider)
        return async () => {}
      },
    },
  } as unknown as HostConnectionHandle
  injections[0]?.({
    connection,
    effect(execute:()=>unknown) { return execute() },
  })
  return {server,hooks,injections,effects,providers,peer}
}

function assertion(options:{
  algorithm?:Algorithm
  audience?:string
  email?:string
  exp?:number
  issuer?:string
  kid?:string
  nbf?:number
  noExpiry?:boolean
  payloadType?:string
  signingKey?:KeyObject
  subject?:string|null
}={}):string {
  const payload:Record<string,unknown>={
    type:options.payloadType ?? 'app',
    email:options.email ?? EMAIL,
    ...(options.noExpiry===true ? {} : {exp:options.exp ?? Math.floor(Date.now()/1000)+300}),
    ...(options.nbf===undefined ? {} : {nbf:options.nbf}),
  }
  const subject=options.subject===null ? {} : {subject:options.subject ?? 'subject-1'}
  return jwt.sign(payload,options.signingKey ?? privateKey,{
    algorithm:options.algorithm ?? 'RS256',
    keyid:options.kid ?? KID,
    issuer:options.issuer ?? TEAM,
    audience:options.audience ?? AUDIENCE,
    ...subject,
  })
}

function request(host:string,token?:string,origin?:string):IncomingMessage {
  return {
    headers:{
      host,
      ...(token===undefined ? {} : {'cf-access-jwt-assertion':token}),
      ...(origin===undefined ? {} : {origin}),
    },
  } as unknown as IncomingMessage
}

function status(result:ReturnType<AuthWebServer['authorizeRequest']>):number|undefined {
  return result.ok ? undefined : result.status
}

class FixtureResponse extends EventEmitter {
  status:number|undefined
  headers:Record<string,string>|undefined
  body:string|undefined
  destroyed=false
  writableEnded=false

  writeHead(status:number,headers:Record<string,string>):this {
    this.status=status
    this.headers=headers
    return this
  }

  end(body?:string):this {
    this.body=body
    this.writableEnded=true
    this.emit('finish')
    return this
  }
}

class FixtureSocket extends EventEmitter {
  destroyed=false
  response:string|undefined

  end(response?:string):this {
    this.response=response
    this.emit('close')
    return this
  }

  destroy():this {
    this.destroyed=true
    this.emit('close')
    return this
  }
}

const context=fixture()
assert.throws(() => new AuthWebServer({} as Context,{...{
  host:'127.0.0.1',port:0,teamDomain:TEAM,audience:'',allowedEmail:EMAIL,publicHost:HOST,
}}),/audience is required/)
assert.throws(() => new AuthWebServer({} as Context,{
  host:'0.0.0.0',port:0,teamDomain:TEAM,audience:AUDIENCE,allowedEmail:EMAIL,publicHost:HOST,
}),/bind 127\.0\.0\.1/)
assert.throws(() => new AuthWebServer({} as Context,{
  host:'127.0.0.1',port:0,teamDomain:TEAM,audience:AUDIENCE,allowedEmail:EMAIL,publicHost:'https://harness.example.com',
}),/DNS hostname/)

const valid=assertion()
assert.deepEqual(context.server.authorizeRequest(request('127.0.0.1:3081').headers),{ok:true})
assert.equal(status(context.server.authorizeRequest(request('127.0.0.1:3081',undefined,'https://evil.example').headers)),403)
assert.equal(status(context.server.authorizeRequest(request('evil.example').headers)),403)
assert.equal(status(context.server.authorizeRequest(request(`${HOST}:8443`,valid).headers)),403)
assert.equal(status(context.server.authorizeRequest(request(HOST).headers)),401)
assert.equal(context.server.authorizeRequest(request(HOST,valid).headers).ok,true)
assert.equal(status(context.server.authorizeRequest(request(HOST,assertion({payloadType:'org'})).headers)),403)
assert.equal(status(context.server.authorizeRequest(request(HOST,assertion({noExpiry:true})).headers)),403)
assert.equal(status(context.server.authorizeRequest(request(HOST,assertion({email:'other@example.com'})).headers)),403)
assert.equal(status(context.server.authorizeRequest(request(HOST,assertion({audience:'wrong'})).headers)),401)
assert.equal(status(context.server.authorizeRequest(request(HOST,assertion({exp:Math.floor(Date.now()/1000)-60})).headers)),401)
assert.equal(status(context.server.authorizeRequest(request(HOST,assertion({issuer:'https://wrong.example'})).headers)),401)
assert.equal(status(context.server.authorizeRequest(request(HOST,assertion({subject:''})).headers)),403)
assert.equal(status(context.server.authorizeRequest(request(HOST,assertion({subject:null})).headers)),403)
assert.equal(status(context.server.authorizeRequest(request(HOST,assertion({nbf:Math.floor(Date.now()/1000)+300})).headers)),401)
assert.equal(status(context.server.authorizeRequest(request(HOST,valid,'https://evil.example').headers)),403)
assert.equal(status(context.server.authorizeRequest(request(HOST,valid,'http://harness.example.com').headers)),403)
assert.equal(context.server.authorizeRequest(request(HOST,valid,`https://${HOST}`).headers).ok,true)
assert.equal(status(context.server.authorizeRequest(request('user@harness.example.com',valid).headers)),403)
assert.equal(status(context.server.authorizeRequest(request(HOST,assertion({algorithm:'RS512'})).headers)),401)

const {privateKey:forgedPrivateKey,publicKey:rotatedPublicKey}=generateKeyPairSync('rsa',{modulusLength:2048})
assert.equal(status(context.server.authorizeRequest(request(HOST,assertion({signingKey:forgedPrivateKey})).headers)),401)
assert.equal(context.providers.length,1)
assert.equal(context.providers[0]?.authenticate({headers:request(HOST,valid).headers}),context.peer)
assert.equal(context.providers[0]?.authenticate({headers:request('127.0.0.1:3081').headers}),undefined)

const requestHook=context.hooks.get('webserver/request')
const upgradeHook=context.hooks.get('webserver/upgrade')
assert.ok(requestHook?.prepend,'Access request guard is prepended to the request waterfall')
assert.ok(upgradeHook?.prepend,'Access upgrade guard is prepended to the upgrade waterfall')
assert.ok(requestHook)
assert.ok(upgradeHook)
let handled=0
const deniedResponse=new FixtureResponse()
await requestHook.handler(request(HOST),deniedResponse,async () => {handled++})
assert.equal(deniedResponse.status,401)
assert.equal(handled,0,'missing Access is rejected even when a route could otherwise be anonymous or another provider admitted it')

const acceptedRequest=request(HOST,valid)
const acceptedResponse=new FixtureResponse()
await requestHook.handler(acceptedRequest,acceptedResponse,async () => {
  handled++
  acceptedResponse.end()
})
assert.equal(handled,1)
assert.equal(Reflect.get(acceptedRequest,Symbol.for('@isund/dsh-auth-webserver/verified-access')),true)

const localRequest=request('127.0.0.1:3081')
const localResponse=new FixtureResponse()
await requestHook.handler(localRequest,localResponse,async () => {
  handled++
  localResponse.end()
})
assert.equal(handled,2)
assert.equal(Reflect.get(localRequest,Symbol.for('@isund/dsh-auth-webserver/verified-access')),undefined)

const deniedSocket=new FixtureSocket()
await upgradeHook.handler(request(HOST),deniedSocket,Buffer.alloc(0),undefined,async () => {handled++})
assert.match(deniedSocket.response ?? '',/401 Unauthorized/u)
assert.equal(handled,2)

const acceptedSocket=new FixtureSocket()
const acceptedUpgrade=request(HOST,valid)
await upgradeHook.handler(acceptedUpgrade,acceptedSocket,Buffer.alloc(0),context.peer,async () => {
  handled++
  acceptedSocket.emit('close')
})
assert.equal(handled,3)
assert.equal(Reflect.get(acceptedUpgrade,Symbol.for('@isund/dsh-auth-webserver/verified-access')),true)

const originalAuthorize=context.server.authorizeRequest
context.server.authorizeRequest=() => ({ok:true,accessAuthenticated:true,expiresAt:Date.now()+25})
const expiringResponse=new FixtureResponse()
await requestHook.handler(request(HOST),expiringResponse,async () => {handled++})
await new Promise(resolve => setTimeout(resolve,40))
assert.equal(expiringResponse.writableEnded,true,'an admitted event stream ends when its Access assertion expires')
const expiringSocket=new FixtureSocket()
await upgradeHook.handler(request(HOST),expiringSocket,Buffer.alloc(0),context.peer,async () => {handled++})
await new Promise(resolve => setTimeout(resolve,40))
assert.equal(expiringSocket.destroyed,true,'an admitted WebSocket closes when its Access assertion expires')
context.server.authorizeRequest=originalAuthorize

const unavailable=fixture()
const unavailableState=unavailable.server as unknown as {cacheExpiresAt:number;lastRefreshStartedAt:number}
unavailableState.cacheExpiresAt=0
unavailableState.lastRefreshStartedAt=Date.now()
assert.equal(status(unavailable.server.authorizeRequest(request(HOST,valid).headers)),503)

// Run the adapter's real init and cleanup. The fixture collects the Host's
// listen effect without opening a socket, and fetch never leaves the process.
function startAdapter() {
  const adapter=fixture(true)
  const activate=adapter.effects.get('auth-webserver: Cloudflare Access JWKS')
  assert.ok(activate)
  const stop=activate() as ()=>void
  const ready=adapter.server[Service.init]()
  return {adapter,stop,ready}
}

async function httpStatus(adapter:Fixture,req:IncomingMessage):Promise<number|undefined> {
  const response=new FixtureResponse()
  const hook=adapter.hooks.get('webserver/request')
  assert.ok(hook)
  await hook.handler(req,response,async () => {
    // The official HTTP route sees the same headers after the waterfall.
    assert.equal(adapter.providers[0]?.authenticate({headers:req.headers}),adapter.peer)
    response.writeHead(200,{}).end()
  })
  return response.status
}

const rotatedJwk={...publicJwk,...rotatedPublicKey.export({format:'jwk'}),kid:'next-key'}
const rotated=()=>assertion({kid:rotatedJwk.kid,signingKey:forgedPrivateKey})
const requests:Array<{respond:(response:Response)=>void;signal:AbortSignal}>=[]
const oldFetch=globalThis.fetch
mock.timers.enable({apis:['Date','setTimeout'],now:Date.now()})
globalThis.fetch=async (input,options) => {
  assert.equal(String(input),`${TEAM}/cdn-cgi/access/certs`)
  const signal=options?.signal
  assert.ok(signal)
  return new Promise<Response>((respond,reject) => {
    requests.push({respond,signal})
    signal.addEventListener('abort',() => reject(signal.reason),{once:true})
  })
}
try {
  const {adapter,stop,ready}=startAdapter()
  try {
    const firstCalls=[httpStatus(adapter,request(HOST,valid)),httpStatus(adapter,request(HOST,valid))]
    assert.equal(await httpStatus(adapter,request(HOST)),401)
    assert.equal(await httpStatus(adapter,request(HOST,valid,'https://evil.example')),403)
    assert.equal(adapter.effects.has('webServer.listen'),false,'the socket must wait for the existing warm-up')
    assert.equal(requests.length,1,'concurrent cold requests share the initial JWKS request')
    requests[0]!.respond(Response.json({keys:[publicJwk]}))
    await ready
    assert.equal(adapter.effects.has('webServer.listen'),true)
    assert.deepEqual(await Promise.all(firstCalls),[200,200])
    assert.equal(adapter.providers[0]?.authenticate({headers:request(HOST,valid).headers}),adapter.peer)

    mock.timers.tick(31_000)
    const rotatedCalls=[httpStatus(adapter,request(HOST,rotated())),httpStatus(adapter,request(HOST,rotated()))]
    assert.equal(adapter.providers[0]?.authenticate({headers:request(HOST,rotated()).headers}),undefined,
      'a required WebSocket cannot receive a Peer before verification')
    assert.equal(await httpStatus(adapter,request(HOST,valid)),200,'a still-fresh known key remains usable during rotation')
    assert.equal(requests.length,2,'simultaneous rotation misses join one refresh')
    requests[1]!.respond(Response.json({keys:[rotatedJwk]}))
    assert.deepEqual(await Promise.all(rotatedCalls),[200,200])
    assert.equal(adapter.providers[0]?.authenticate({headers:request(HOST,rotated()).headers}),adapter.peer)
    assert.equal(await httpStatus(adapter,request(HOST,valid)),401,'the replaced key no longer grants access')
    assert.equal(requests.length,2,'an unknown key within cooldown does not trigger another fetch')

    // Simulate a suspended process waking up after cache expiry, before
    // the scheduled refresh callback gets another turn.
    mock.timers.setTime(Date.now()+601_000)
    const expired=httpStatus(adapter,request(HOST,rotated()))
    requests[2]!.respond(new Response(null,{status:503}))
    assert.equal(await expired,503)
    assert.equal(await httpStatus(adapter,request(HOST,rotated())),503,'expired keys stay unusable after failure')
    mock.timers.setTime(Date.now()+31_000)
    const retry=httpStatus(adapter,request(HOST,rotated()))
    requests[3]!.respond(Response.json({keys:[rotatedJwk]}))
    assert.equal(await retry,200)
  } finally {
    stop()
  }

  const unavailableBoot=startAdapter()
  try {
    requests[4]!.respond(new Response(null,{status:503}))
    await unavailableBoot.ready
    assert.equal(unavailableBoot.adapter.effects.has('webServer.listen'),true,'loopback can start even when Access is offline')
    assert.deepEqual(unavailableBoot.adapter.server.authorizeRequest(request('127.0.0.1:3081').headers),{ok:true})
    assert.equal(await httpStatus(unavailableBoot.adapter,request(HOST,rotated())),503)
  } finally {
    unavailableBoot.stop()
  }

  const cancelled=startAdapter()
  cancelled.stop()
  await cancelled.ready
  assert.equal(requests[5]!.signal.aborted,true)
  assert.equal(cancelled.adapter.effects.has('webServer.listen'),false,'stopping during warm-up never starts a late listener')

  const proactive=startAdapter()
  try {
    requests[6]!.respond(Response.json({keys:[publicJwk]}))
    await proactive.ready
    mock.timers.tick(570_000)
    assert.equal(requests.length,8,'the active adapter prefetches before expiry and disposed adapters stay stopped')
    const provider=proactive.adapter.providers[0]!
    assert.equal(provider.authenticate({headers:request(HOST,assertion()).headers}),proactive.adapter.peer,
      'a synchronous Peer can use a valid key during the scheduled refresh')
    const joining=httpStatus(proactive.adapter,request(HOST,rotated()))
    requests[7]!.respond(Response.json({keys:[rotatedJwk]}))
    assert.equal(await joining,200)
    assert.equal(provider.authenticate({headers:request(HOST,rotated()).headers}),proactive.adapter.peer)
  } finally {
    proactive.stop()
  }
} finally {
  globalThis.fetch=oldFetch
  mock.timers.reset()
}

console.log('auth-webserver 0.3 authorization contract tests passed')
