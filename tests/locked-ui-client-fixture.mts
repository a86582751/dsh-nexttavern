/** Execute the pinned host's single-entry UI registrations in the caller's realm. */
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'

const pinned = createRequire(new URL('../build-tools/package.json', import.meta.url))

export function loadLockedUiClient(name: 'slots' | 'conversation' | 'approval',
  peers: Record<string, unknown> = {}, require = pinned) {
  const entry = require.resolve('@deepseek-ai/dsh-client-ui-' + name + '/client')
  let client: any
  new Function('window', readFileSync(entry, 'utf8'))({__ModuleLoader__: {
    load(row: any) {
      client = row.factory((specifier: string) => peers[specifier] ?? require(specifier))
    },
  }})
  return client
}
