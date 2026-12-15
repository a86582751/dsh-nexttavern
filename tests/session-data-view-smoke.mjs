import assert from 'node:assert/strict'
import {registerHooks, Module} from 'node:module'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'

// node tests/session-data-view-smoke.mjs <extracted dsh root>
const [hostPath] = process.argv.slice(2)
assert(hostPath, 'Pass an extracted Harness runtime directory containing package.json and node_modules')
const host = pathToFileURL(resolve(hostPath, 'package.json')).href
process.env.NODE_PATH = resolve(hostPath, 'node_modules')
Module._initPaths()
registerHooks({resolve(specifier, context, next) {
  if (specifier === 'dsh-nexttavern-native-llm')
    return next(new URL('../development/llm/lib/index.js', import.meta.url).href, context)
  if (specifier.startsWith('@deepseek-ai/')) return next(specifier, {...context, parentURL: host})
  return next(specifier, context)
}})
const {Context} = await import('@deepseek-ai/cordis')
const {SessionDataService} = await import('@deepseek-ai/dsh-session-data')
const {default: Store} = await import('../development/session/lib/index.js')
const ctx = new Context()
await ctx.plugin(SessionDataService)
await ctx.plugin(Store)
await ctx.sessionData.register({key:'selection', init:()=>null,
  apply:(previous, event)=>event.type==='model/selection'?event.data.model:previous})
const session = ctx.sessions.create('session-test')
const view = session.readonlyView()
assert.equal(view, session.readonlyView())
assert.equal(view.append, undefined)
const first = await session.readEvents()
for (const model of ['one', 'two']) {
  session.append('model/selection', {model, provider:'test'})
  assert.equal(view.getState('selection').value, model)
  assert.equal(view.seq, session.seq)
}
assert.equal(first.length, 0)
assert.equal((await view.readEvents(1,2))[0].data.model,'two')
const restored = ctx.sessions.create('session-restore',{seed:await session.readEvents()})
assert.equal(restored.readonlyView().getState('selection').value,'two')
assert.equal(restored.readonlyView().getStates().asOfSeq, restored.seq-1)
console.log('Session view and model selection replay passed')
