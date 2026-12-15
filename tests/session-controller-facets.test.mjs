import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

test('browser session controller retains conversation only for live views', () => {
  const bundle = readFileSync(new URL('../development/session-controller/lib/client.js', import.meta.url), 'utf8')
  const start = bundle.indexOf('function freezeRetainedBy(')
  const end = bundle.indexOf('\n};', bundle.indexOf('var ClientSessions = class'))
  assert.ok(start >= 0 && end > start)
  const sessions = vm.runInNewContext(bundle.slice(start, end + 3) +
    '\nObject.create(ClientSessions.prototype)', { AbortController, AbortSignal })
  Object.assign(sessions, {
    scopes: new Map(),
    manager: { resolveTarget: id => id, get: () => ({ open: async () => {} }) },
    list: { getSnapshot: () => ({ byId: { a: {}, b: {} } }) },
    materializeScope(id) {
      const record = { live: true, retention: this.retentionSnapshot(id) }
      this.scopes.set(id, record)
      return record
    },
    publishRetention() {},
    retireScope(id, record) { record.live = false; this.scopes.delete(id) },
  })
  const views = id => sessions.retentionSnapshot(id).retainedFacets?.conversation
  const reader = sessions.retain('a', { source: 'nexttavernReader' })
  assert.equal(views('a'), undefined)
  const main = sessions.retain('a', { source: 'mainView' })
  const side = sessions.retain('a', { source: 'nexttavernSideChat' })
  const other = sessions.retain('b', { source: 'extension', facets: { conversation: true } })
  assert.equal(views('a'), 2)
  main.release()
  main.release()
  assert.equal(views('a'), 1)
  side.release()
  assert.equal(views('a'), undefined)
  assert.equal(sessions.retentionSnapshot('a').referenceCount, 1)
  assert.equal(views('b'), 1)
  reader.release()
  other.release()
  assert.equal(sessions.scopes.size, 0)
})
