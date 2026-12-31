/** Real product Loader + owned storage/controller/meter, without a Harness install. */
import assert from 'node:assert/strict'
import {test} from 'node:test'
import fs from 'node:fs'
import path from 'node:path'
import {createRequire} from 'node:module'
import {fileURLToPath, pathToFileURL} from 'node:url'
import {fixture, nativeCase, causedBy} from './plugin-product-entry-fixture.mts'
import {prepareControllerHost} from './plugin-fork-controller-fixture.mts'
import {mountMaintainedPeer} from './plugin-owned-packages-fixture.mts'

const require=createRequire(new URL('../build-tools/package.json',import.meta.url))
const upstream=(name: string)=>pathToFileURL(require.resolve('@deepseek-ai/'+name)).href
async function sessionsFixture(formatMode: 'delayed' | 'failed' | 'missing' | 'disabled' = 'delayed',
  restoredNative?: string[]) {
  const entered=Promise.withResolvers<void>()
  const release=Promise.withResolvers<void>()
  const published: string[]=[]
  let host: any
  let directory=''
  let Format: any
  const pending=fixture({prepareProvider:async (product,profile)=>{
    const modules=path.join(product,'node_modules')
    for(const unit of ['session-format','session-persistence-jsonl','session-data-persisted','session-controller','token-meter','agent-loop']) {
      await mountMaintainedPeer({directory:product}, unit)
    }
    for(const peer of ['zod','mime-types','koffi']) {
      fs.symlinkSync(fileURLToPath(new URL('../build-tools/node_modules/'+peer,import.meta.url)),path.join(modules,peer),'junction')
    }
    const load=createRequire(path.join(product,'package.json'))
    // Preload real modules, then hold only the format activation. Providers
    // must remain inactive until Cordis sees their required edit service.
    Format=await import(pathToFileURL(load.resolve('dsh-nexttavern-session-format')).href)
    await import(pathToFileURL(load.resolve('dsh-nexttavern-session-controller')).href)
    await import(pathToFileURL(load.resolve('dsh-nexttavern-session-persistence-jsonl')).href)
    const delayed=path.join(product,'delayed-format.mjs')
    fs.writeFileSync(delayed, `import * as Format from 'dsh-nexttavern-session-format';
      export const inject=['sessions'];
      export async function apply(ctx) {
        ctx.productSessionProbe.enter(); await ctx.productSessionProbe.wait;
        if (${formatMode==='failed'}) throw Error('format activation failed');
        await ctx.plugin(Format);
      }`)
    directory=path.join(profile,'session-fixture')
    return {id:'session-persistence-jsonl',original:upstream('dsh-session-persistence-jsonl'),
      replacement:'dsh-nexttavern-session-persistence-jsonl',config:{root:path.join(directory,'logs'),compression:'none'},
      additional:[
        {id:'session-data-persisted',original:upstream('dsh-session-data-persisted'),replacement:'dsh-nexttavern-session-data-persisted',config:{}},
        {id:'token-meter',original:upstream('dsh-token-meter'),replacement:'dsh-nexttavern-token-meter',config:{}},
        {id:'session-controller',original:upstream('dsh-api-session-controller'),replacement:'dsh-nexttavern-session-controller',config:{}},
        {id:'session',original:upstream('dsh-session-store'),replacement:'dsh-nexttavern-native-session',config:{}},
        {id:'agent-loop',original:upstream('dsh-agent-loop'),replacement:'dsh-nexttavern-native-agent-loop',config:{agents:[]}},
      ],
      addons:formatMode==='missing'?[]:[{id:'nexttavern-message-edits',name:pathToFileURL(delayed).href,
        disabled:formatMode==='disabled'}],
      async initialize(ctx) {
        host=ctx
        await prepareControllerHost(ctx,{directory,deferSessionProviders:true})
        // The pinned Host Controller needs the Gateway when the product is disabled.
        const {default: Gateway} = await import(upstream('dsh-api-gateway'))
        await ctx.plugin(Gateway)
        const originals = {
          sessions: (await import(upstream('dsh-session-store'))).SessionStore,
          sessionData: (await import(upstream('dsh-session-data-persisted'))).PersistedSessionDataService,
          sessionPersistence: (await import(upstream('dsh-session-persistence-jsonl'))).JsonlSessionPersistence,
          sessionController: (await import(upstream('dsh-api-session-controller'))).SessionController,
        }
        ctx.provide('productSessionProbe',{enter:()=>entered.resolve(),wait:release.promise})
        ctx.on('internal/service',(name: string,value: unknown)=>{
          if(value&&['nexttavernMessageEdits','sessionPersistence','sessionController'].includes(name))published.push(name)
          // Take one snapshot while the restored controller is live, before
          // a rejected boot tears down the profile and its services.
          if(restoredNative && name==='sessionController' && ctx.get(name) instanceof originals.sessionController) {
            restoredNative.length=0
            for(const [service,provider] of Object.entries(originals)) {
              if(ctx.get(service) instanceof provider)restoredNative.push(service)
            }
          }
        })
      },
    }
  }})
  // A failed initial import must reject rather than leave this test waiting on
  // an addon which will never run; always release our own gate on failure.
  try {
    if(formatMode==='missing'||formatMode==='disabled') {
      await pending
      throw Error('missing edit interpreter was accepted')
    }
    await Promise.race([entered.promise,pending.then(()=>{throw Error('format gate was bypassed')})])
    await new Promise<void>(resolve=>setImmediate(resolve))
    assert.equal(host.get('sessionPersistence'),undefined)
    assert.equal(host.get('sessionController'),undefined)
    release.resolve()
    return {...await pending,Format,directory,published}
  } catch(error) {
    release.resolve()
    const started=await pending.catch(()=>undefined)
    if(started)await started.close()
    throw error
  }
}

test('product storage and Controller wait for edit interpretation, restore cold prose, and return to native on disable', async t=>{
  if(await nativeCase(t.name,import.meta.url))return
  const f=await sessionsFixture()
  try {
    assert.equal(f.published[0],'nexttavernMessageEdits')
    assert.ok(f.published.includes('sessionPersistence'))
    assert.ok(f.published.includes('sessionController'))
    assert.equal(typeof f.ctx.sessionController.forkPrepared,'function')
    const handle=await f.ctx.agents.create({sessionId:'product-story',meta:{cwd:f.directory,agentPreset:'probe'},
      setup:async (scope: any)=>{await f.ctx.agentPresets.mount(scope,'probe')}})
    const session=handle.agent.session
    session.append('turn/start',{turn:1})
    const message=session.append('user/message',{id:'player',role:'user',content:[{type:'text',text:'Original prompt'}],
      source:{kind:'user'}},{surfaceOp:'append'})
    f.Format.appendMessageEdit(session,message.seq,{role:'user',messageId:'player'},'Edited prompt')
    session.append('turn/end',{turn:1,reason:{kind:'completed'}})
    await f.ctx.sessions.flush(session)
    await handle.dispose()
    {
      using observation=await f.ctx.sessionQuery.observeSession('product-story')
      assert.equal(observation.events.filter((event: any)=>event.type==='roleplay/message-edit').length,1)
    }
    const restored=await f.ctx.sessionController.resolveAgent('product-story')
    assert.ok(restored.agent,restored.error?.message)
    assert.equal(restored.agent.session.deriveEventMessage(restored.agent.session.eventAt(message.seq)).content[0].text,'Edited prompt')
    const before=fs.readFileSync(f.ctx.sessionPersistence.locate(restored.agent.session.header).path)
    const previousView=restored.agent.session.readonlyView()
    const pendingMessage=restored.agent.session.append('user/message',{id:'pending-player',role:'user',
      content:[{type:'text',text:'Persist during disable'}],source:{kind:'user'}},{surfaceOp:'append'})
    await f.update([{id:'nexttavern',disabled:true}])
    assert.equal(f.ctx.get('nexttavernMessageEdits'),undefined)
    assert.equal(f.ctx.agents.get('product-story'),undefined,'owned Controller retires its restored Agent')
    assert.equal(f.ctx.sessionController.forkPrepared,undefined)
    await assert.rejects(previousView.fork('expired-view-child',{at:message.seq}),{code:'SESSION_DATA_SERVICE_UNAVAILABLE'})
    const after=fs.readFileSync(f.ctx.sessionPersistence.locate(restored.agent.session.header).path)
    assert.deepEqual(after.subarray(0,before.length),before,'shutdown preserves the accepted log prefix')
    const normal=await f.ctx.agents.create({sessionId:'native-story',meta:{cwd:f.directory,agentPreset:'probe'},
      setup:async (scope: any)=>{await f.ctx.agentPresets.mount(scope,'probe')}})
    await normal.dispose()
    await f.update([])
    const reopened=await f.ctx.sessionController.resolveAgent('product-story')
    assert.ok(reopened.agent,reopened.error?.message)
    assert.equal(reopened.agent.session.deriveEventMessage(reopened.agent.session.eventAt(message.seq)).content[0].text,'Edited prompt')
    assert.equal(reopened.agent.session.eventAt(pendingMessage.seq).data.content[0].text,'Persist during disable')
  } finally {await f.close()}
})

for(const mode of ['failed','missing','disabled'] as const) {
  test(`product refuses a ${mode} edit addon and restores native providers`, {timeout:10000}, async t=>{
    if(await nativeCase(t.name,import.meta.url))return
    const native:string[]=[]
    const reason=mode==='failed'?'format activation failed':'enabled entry is not active'
    await assert.rejects(sessionsFixture(mode,native),causedBy(reason))
    assert.deepEqual(native,['sessions','sessionData','sessionPersistence','sessionController'])
  })
}
