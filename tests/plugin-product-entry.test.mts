/** Product entry lifecycle against actual alpha.7 libraries. */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
import {test} from 'node:test'
import {fixture, nativeCase, causedBy} from './plugin-product-entry-fixture.mts'

test('root inventory admission is read-only while the official profile lock is held',async t=>{
  if(await nativeCase(t.name,import.meta.url))return
  const f=await fixture({inventory:'valid'})
  try {
    const require=createRequire(new URL('../build-tools/package.json',import.meta.url))
    const {withFileLock}=await import(pathToFileURL(require.resolve('@deepseek-ai/dsh-atomic-write')).href)
    await withFileLock(f.profileManifest,async()=>{
      await f.update([{id:'meter',config:{service:'entryProbe',value:'locked-update'}}])
      assert.equal(f.ctx.get('entryProbe').value,'locked-update')
      const manifest=JSON.parse(fs.readFileSync(f.profileManifest,'utf8'))
      assert.equal(manifest.dependencies,undefined,'admission does not prepare profile references inside reload')
    })
  } finally {await f.close()}
})

test('root rejects mismatched inventories and restores native after a corrupted hot update',async t=>{
  if(await nativeCase(t.name,import.meta.url))return
  await assert.rejects(fixture({inventory:'mismatch'}),causedBy('inventory does not match'))
  const f=await fixture({inventory:'valid'})
  try {
    const inventory=path.join(f.productDir,'nexttavern.dependencies.json')
    const accepted=fs.readFileSync(inventory)
    fs.writeFileSync(inventory,JSON.stringify({schemaVersion:1,productVersion:'wrong-version',packages:[]}))
    await assert.rejects(f.update([{id:'meter',config:{service:'entryProbe',value:'must-not-load'}}]),
      causedBy('inventory does not match'))
    assert.equal(f.active.get('entryProbe'),'official')
    assert.equal(f.ctx.get('entryProbe').value,'original')
    assert.equal(f.attempts.some(attempt=>attempt.owner==='owned'&&attempt.value==='must-not-load'),false)
    fs.writeFileSync(inventory,accepted)
    await f.update([{id:'meter',config:{service:'entryProbe',value:'recovered'}}])
    assert.equal(f.ctx.get('entryProbe').value,'recovered')

    const member=path.join(f.productDir,'node_modules/dsh-nexttavern-fixture-provider/index.mjs')
    const bytes=fs.readFileSync(member)
    try {
      fs.appendFileSync(member,'\n// corrupted member\n')
      await assert.rejects(f.update([{id:'meter',config:{service:'entryProbe',value:'bad-member'}}]),
        causedBy('Protected package hash differs'))
      assert.equal(f.active.get('entryProbe'),'official')
      assert.equal(f.ctx.get('entryProbe').value,'recovered')
      assert.equal(f.attempts.some(attempt=>attempt.owner==='owned'&&attempt.value==='bad-member'),false)
    } finally {fs.writeFileSync(member,bytes)}
    await f.update([{id:'meter',config:{service:'entryProbe',value:'repaired'}}])
    assert.equal(f.active.get('entryProbe'),'owned')
    assert.equal(f.ctx.get('entryProbe').value,'repaired')
  } finally {await f.close()}
})

test('product host routes share one browser source and drain before provider restoration', async t => {
  if (await nativeCase(t.name, import.meta.url)) return
  const f = await fixture({hostMode:'active'})
  try {
    assert.deepEqual(f.graph().sort(), ['dsh-nexttavern','fixture-owned-provider'])
    assert.ok([...f.ctx.loader.entries()].some((entry:any)=>
      entry.options.name==='fixture-owned-provider'&&entry.fiber?.state===2),
    'the active replacement exposes its package name to plugin-market discovery')
    assert.equal(f.active.get('hostRoutes'),'host')
    await f.update([{id:'nexttavern',disabled:true}])
    assert.equal(f.active.has('hostRoutes'),false)
    assert.deepEqual(f.graph(),['fixture-official-provider'])
    assert.deepEqual(f.changes,['start:owned','start:host','stop:host','stop:owned','start:official'])
    await f.update([])
    assert.equal(f.active.get('hostRoutes'),'host')
    assert.deepEqual(f.graph().sort(),['dsh-nexttavern','fixture-owned-provider'])
  } finally {await f.close()}
})

for(const hostMode of ['failed','pending'] as const) {
  test(`product refuses ${hostMode} host routes and releases its providers`, async t => {
    if (await nativeCase(t.name, import.meta.url)) return
    await assert.rejects(fixture({hostMode}),causedBy(hostMode==='failed'
      ? 'host registration failed' : 'host routes are not active'))
  })
}

test('an active addon tree with a pending nested dependency cannot complete takeover', async t => {
  if (await nativeCase(t.name, import.meta.url)) return
  await assert.rejects(fixture({pendingNestedAddon:true}),causedBy('enabled entry is not active'))
})

test('product waits for native async services awakened by its replacement provider', async t => {
  if (await nativeCase(t.name, import.meta.url)) return
  const f = await fixture({lateNativeDependency:true})
  try {
    assert.equal(f.ctx.get('lateConsumer').ready,true)
    assert.equal(f.ctx.get('entryProbe').owner,'owned')
    await f.update([{id:'nexttavern',disabled:true}])
    assert.equal(f.ctx.get('lateConsumer'),undefined)
    assert.equal(f.ctx.get('entryProbe').owner,'official')
  } finally {await f.close()}
})

test('product waits for a required native sibling still being imported by Loader',async t=>{
  if(await nativeCase(t.name,import.meta.url))return
  const f=await fixture({lateNativeDependency:'import'})
  try {
    assert.equal(f.ctx.get('lateConsumer')?.ready,true)
  } finally {await f.close()}
})

test('product entry mounts real child entries and restores original provider on disable', async t => {
  if (await nativeCase(t.name, import.meta.url)) return
  const f = await fixture()
  try {
    assert.equal(f.active.get('entryProbe'), 'owned')
    assert.deepEqual(f.graph(), ['fixture-owned-provider'])
    assert.deepEqual(f.ctx.get('entryProbe'), {owner:'owned',value:'original'})
    await f.update([{id:'nexttavern',disabled:true}])
    assert.equal(f.active.get('entryProbe'), 'official')
    assert.deepEqual(f.graph(), ['fixture-official-provider'])
    await f.update([])
    assert.equal(f.active.get('entryProbe'), 'owned')
    assert.deepEqual(f.graph(), ['fixture-owned-provider'])
    assert.deepEqual(f.changes, ['start:owned','stop:owned','start:official','stop:official','start:owned'])
  } finally {await f.close()}
})

test('product entry respects an original disabled provider across disable and uninstall', async t => {
  if (await nativeCase(t.name, import.meta.url)) return
  const f = await fixture({disabled:true})
  try {
    assert.equal(f.active.size, 0)
    assert.deepEqual(f.graph(), [])
    await f.update([{id:'nexttavern',disabled:true}])
    assert.equal(f.active.size, 0)
    await f.update([], false)
    assert.equal(f.active.size, 0)
  } finally {await f.close()}
})

test('product removal drains owned children before Include restarts originals', async t => {
  if (await nativeCase(t.name, import.meta.url)) return
  const f = await fixture()
  try {
    await f.update([], false)
    assert.equal(f.active.get('entryProbe'), 'official')
    assert.deepEqual(f.graph(), ['fixture-official-provider'])
    assert.deepEqual(f.changes, ['start:owned','stop:owned','start:official'])
  } finally {await f.close()}
})

test('product reconfiguration preserves native config through replacement', async t => {
  if (await nativeCase(t.name, import.meta.url)) return
  const f = await fixture()
  try {
    await f.update([{id:'meter',config:{service:'entryProbe',value:'updated'}}])
    assert.deepEqual(f.ctx.get('entryProbe'), {owner:'owned',value:'updated'})
    await f.update([{id:'meter',config:{service:'entryProbe',value:'updated'}},{id:'nexttavern',disabled:true}])
    assert.deepEqual(f.ctx.get('entryProbe'), {owner:'official',value:'updated'})
  } finally {await f.close()}
})

test('unrelated native settings updates retain product providers and browser ownership', async t => {
  if (await nativeCase(t.name, import.meta.url)) return
  const f = await fixture()
  try {
    f.ctx.loader.builtins.unrelated = (ctx: any, config: {value:number}) => {
      ctx.provide('unrelatedSettings', {value:config.value})
    }
    const provider = f.ctx.get('entryProbe')
    for (const value of [1, 2]) {
      await f.update([{insert:[{id:'unrelated',name:'cordis:unrelated',config:{value}}]}])
      assert.equal(f.ctx.get('unrelatedSettings').value, value)
      assert.equal(f.ctx.get('entryProbe'), provider)
      assert.deepEqual(f.changes, ['start:owned'])
      assert.deepEqual(f.graph(), ['fixture-owned-provider'])
    }
  } finally {await f.close()}
})

test('a replaced provider keeps an official settings namespace and its own profile row', async t => {
  if (await nativeCase(t.name, import.meta.url)) return
  const f = await fixture({settings:true})
  const settle = async () => {for (let round = 0; round < 4; round += 1) {
    await f.ctx.loader.await(); await new Promise(resolve => setImmediate(resolve))
  }}
  try {
    const namespaces = () => (f.ctx.settings.describe() as {ns: string}[]).map(row => row.ns)
    assert.ok(namespaces().includes('meter'), 'the rehomed provider publishes its settings namespace')
    const addressed = (f.ctx.configEditor.entries() as {options: {id: string; name: string}}[])
      .find(entry => entry.options.id === 'meter')
    assert.ok(addressed, 'the addressable set carries the mounted replacement')
    const mounted = addressed.options.name
    assert.notEqual(mounted, f.original, 'the addressable row is the replacement, not the disabled profile row')
    await f.ctx.settings.replace('meter', {value: 'from-settings'})
    await settle()
    assert.ok(namespaces().includes('meter'), 'the namespace survives its own write')
    const document = fs.readFileSync(f.patchPath, 'utf8')
    assert.match(document, /id: meter/)
    assert.equal(document.includes(mounted), false,
      'the profile keeps the declared specifier instead of pinning this install path')
    assert.ok(document.includes(f.original), 'the profile row still names the declared module')
    assert.deepEqual({...f.ctx.get('entryProbe')}, {owner:'owned', value:'from-settings'})
    assert.equal([...f.ctx.loader.entries()].find(entry => entry.options.id === 'nexttavern')?.fiber?.state, 2,
      'the written generation still admits the product')
    // The official manager rewrites the document row list, never the rows the
    // settings write already persisted there: keep them and add the switch.
    await f.update([...f.profileRows(), {id:'nexttavern',disabled:true}])
    assert.deepEqual({...f.ctx.get('entryProbe')}, {owner:'official', value:'from-settings'},
      'the same profile row feeds the native provider when the product stands down')
  } finally {await f.close()}
})

test('saving a replaced provider through Settings preserves the running host and provider',async t=>{
  if(await nativeCase(t.name,import.meta.url))return
  const f=await fixture({settings:true,hostMode:'active'})
  try {
    const namespace=()=>f.ctx.settings.describe().find((row:{ns:string})=>row.ns==='meter')
    const graph=f.graph(), provider=f.ctx.get('entryProbe'), host=f.ctx.get('hostRoutes')
    const before=f.changes.slice()
    await f.ctx.settings.mutate('meter',[{op:'set',path:['value'],value:'saved-live'}],namespace().revision)
    await f.ctx.loader.await()
    assert.equal(f.ctx.get('entryProbe'),provider,'a settings save must not unmount the running provider')
    assert.equal(f.ctx.get('hostRoutes'),host,'a settings save must not revoke the running host')
    assert.equal(provider.value,'saved-live')
    const entry=f.ctx.configEditor.entries().find((row:{options:{id:string}})=>row.options.id==='meter')
    assert.ok(entry,'the mounted replacement must be addressable through the real ConfigEditor')
    const update=entry.update.bind(entry)
    let boundaryChecks=0
    entry.update=async (options: {config?: {routes?: Record<string, unknown>}}, ...args: unknown[])=>{
      if(options.config?.routes?.fixture) {
        boundaryChecks++
        assert.equal(Object.isFrozen(options.config.routes),false,'Loader must receive a mutable routes dictionary')
      }
      return update(options,...args)
    }
    const routes=f.ctx.get('entryProbeRoutes')
    assert.deepEqual({...routes()},{})
    await f.ctx.settings.mutate('meter',[{op:'set',path:['routes','fixture'],value:{models:[{id:'first-model',contextWindow:65536}]}}],namespace().revision)
    assert.deepEqual({...routes()},{fixture:{models:[{id:'first-model',contextWindow:65536}]}},'nested normalization reaches the live volatile dictionary')
    await f.ctx.settings.mutate('meter',[{op:'set',path:['routes','fixture'],value:{models:[{id:'edited-model',contextWindow:65536}]}}],namespace().revision)
    assert.deepEqual({...routes()},{fixture:{models:[{id:'edited-model',contextWindow:65536}]}})
    assert.equal(boundaryChecks,2,'both provider updates traverse the Loader boundary')
    await f.ctx.settings.mutate('meter',[{op:'unset',path:['routes','fixture']}],namespace().revision)
    assert.deepEqual({...routes()},{})
    assert.deepEqual(f.changes,before,'a settings save must not restart any product component')
    assert.deepEqual(f.graph(),graph)
    const persisted=f.profileRows()
    await assert.rejects(f.ctx.settings.mutate('meter',[{op:'set',path:['value'],value:[] }],namespace().revision))
    assert.equal(provider.value,'saved-live')
    assert.deepEqual(f.profileRows(),persisted)
    assert.deepEqual(f.changes,before,'a refused save must preserve the accepted running graph')
  }finally{await f.close()}
})

test('an ordinary provider edit reloads the replacement module',async t=>{
  if(await nativeCase(t.name,import.meta.url))return
  const f=await fixture({settings:true})
  try {
    const entry=f.ctx.configEditor.entries().find((row:any)=>row.options.id==='meter')
    const replacement=entry.options.name
    const update=entry.update.bind(entry)
    entry.update=(proposal:any)=>{
      assert.equal(entry.options.name,replacement,'Loader must use the mounted module identity during an ordinary edit')
      return update(proposal)
    }
    await f.ctx.configEditor.edit(entry,(config:any)=>({...config,service:'ordinaryProbe'}))
    await f.ctx.loader.await()
    assert.deepEqual({...f.ctx.get('ordinaryProbe')},{owner:'owned',value:'original'})
    assert.equal(entry.options.name,replacement)
    assert.deepEqual(f.changes,['start:owned','stop:owned','start:owned'])
    assert.deepEqual(f.graph(),['fixture-owned-provider'])
  }finally{await f.close()}
})

test('a provider update failure rolls back the accepted profile and live configuration',async t=>{
  if(await nativeCase(t.name,import.meta.url))return
  const f=await fixture({settings:true,hostMode:'active'})
  try {
    const namespace=()=>f.ctx.settings.describe().find((row:{ns:string})=>row.ns==='meter')
    await f.ctx.settings.mutate('meter',[{op:'set',path:['value'],value:'accepted'}],namespace().revision)
    const graph=f.graph(), persisted=f.profileRows()
    const entry=f.ctx.configEditor.entries().find((row:any)=>row.options.id==='meter')
    const update=entry.update.bind(entry)
    let applied=false
    entry.update=async (proposal:any)=>{
      await update(proposal)
      if(proposal.config?.value==='cannot-complete') {
        assert.equal(f.ctx.get('entryProbe').value,'cannot-complete')
        applied=true
        throw Error('provider update could not complete')
      }
    }
    await assert.rejects(f.ctx.settings.mutate('meter',[{op:'set',path:['value'],value:'cannot-complete'}],namespace().revision),
      causedBy('provider update could not complete'))
    assert.equal(applied,true,'the failure takes place after the provider accepted the new volatile value')
    assert.deepEqual(f.profileRows(),persisted)
    assert.deepEqual({...f.ctx.get('entryProbe')},{owner:'owned',value:'accepted'})
    assert.deepEqual(f.graph(),graph)
    await f.ctx.settings.mutate('meter',[{op:'set',path:['value'],value:'next-save'}],namespace().revision)
    assert.equal(f.ctx.get('entryProbe').value,'next-save')
  }finally{await f.close()}
})

test('product activation failure releases resources and fails startup explicitly', async t => {
  if (await nativeCase(t.name, import.meta.url)) return
  await assert.rejects(fixture({fail:true}), causedBy('owned provider failed'))
})

test('failed product reconfiguration restores native and permits a later valid update', async t => {
  if (await nativeCase(t.name, import.meta.url)) return
  const f = await fixture()
  try {
    await assert.rejects(f.update([{id:'meter',config:{service:'entryProbe',value:'reject'}}]), causedBy('owned provider failed'))
    assert.equal(f.active.get('entryProbe'), 'official')
    assert.deepEqual(f.ctx.get('entryProbe'), {owner:'official',value:'original'},
      'failed proposal must not become the native fallback configuration')
    assert.deepEqual(f.graph(), ['fixture-official-provider'])
    await f.update([{id:'meter',config:{service:'entryProbe',value:'recovered'}}])
    assert.deepEqual(f.ctx.get('entryProbe'), {owner:'owned',value:'recovered'})
    assert.deepEqual(f.graph(), ['fixture-owned-provider'])
  } finally {await f.close()}
})

test('addon failure after provider startup leaves no owned resource', async t => {
  if (await nativeCase(t.name, import.meta.url)) return
  await assert.rejects(fixture({failingAddon:true}), causedBy('addon failed'))
})

test('failed generations retry once, preserve accepted config, and respect a later disable', async t => {
  if (await nativeCase(t.name, import.meta.url)) return
  const f = await fixture()
  const failedAttempts = () => f.attempts.filter(attempt => attempt.owner === 'owned' && attempt.value === 'reject').length
  const rejected = (revision: number) => [{id:'meter',config:{service:'entryProbe',value:'reject',revision}}]
  try {
    await assert.rejects(f.update(rejected(1)), causedBy('owned provider failed'))
    assert.equal(failedAttempts(), 1)
    await f.update(rejected(1))
    assert.equal(failedAttempts(), 1, 'unchanged failed generation must not retry')
    await assert.rejects(f.update(rejected(2)), causedBy('owned provider failed'))
    assert.equal(failedAttempts(), 2, 'new generation gets one attempt')
    assert.deepEqual(f.ctx.get('entryProbe'), {owner:'official',value:'original'})
    await f.update([...rejected(3), {id:'nexttavern',disabled:true}])
    assert.equal(failedAttempts(), 2, 'disabled product must not retry')
    assert.deepEqual(f.graph(), ['fixture-official-provider'])
    await f.update([{id:'meter',config:{service:'entryProbe',value:'recovered'}}])
    assert.deepEqual(f.ctx.get('entryProbe'), {owner:'owned',value:'recovered'})
    assert.equal(f.attempts.filter(attempt => attempt.owner === 'owned' && attempt.value === 'recovered').length, 1)
  } finally {await f.close()}
})

test('uninstall waits for the owned disposer before starting the original provider', async t => {
  if (await nativeCase(t.name, import.meta.url)) return
  const f = await fixture({slowRelease:true})
  try {
    const removal = f.update([], false)
    await f.releaseEntered.promise
    assert.equal(f.active.get('entryProbe'), 'owned')
    assert.equal(f.changes.includes('start:official'), false)
    f.releaseGate.resolve()
    await removal
    assert.equal(f.active.get('entryProbe'), 'official')
    assert.deepEqual(f.graph(), ['fixture-official-provider'])
  } finally {await f.close()}
})

test('overlapping profile generations reject stale work and recover without dual providers', async t => {
  if (await nativeCase(t.name, import.meta.url)) return
  const f = await fixture()
  try {
    const first = f.update([{id:'meter',config:{service:'entryProbe',value:'first'}}])
    const second = f.update([{id:'meter',config:{service:'entryProbe',value:'second'}}])
    const outcomes = await Promise.allSettled([first,second])
    assert.ok(outcomes.some(outcome=>outcome.status === 'rejected'), 'stale generation must not be accepted')
    await f.update([{id:'meter',config:{service:'entryProbe',value:'confirmed'}}])
    assert.deepEqual(f.ctx.get('entryProbe'), {owner:'owned',value:'confirmed'})
    assert.equal(f.active.size, 1)
  } finally {await f.close()}
})

test('a missing private dependency never falls back to the users same-name package', async t => {
  if (await nativeCase(t.name, import.meta.url)) return
  await assert.rejects(fixture({missingOwned:true}), causedBy('resolved outside its product bundle'))
})
