/**
 * The in-process SPAWN subagent backend: registers a {@link SubagentProvider} on
 * `ctx.subagents` that runs each child as a fresh child {@link Agent} on the same cordis
 * context (its own session, own system prompt, zero parent context). The cheapest transport,
 * reusing the agent factory's quiescent teardown.
 * @module @deepseek-ai/dsh-subagent-spawn-in-process
 */

import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import type {
  OwnedSubagentProvider,
  ResolvedSubagentStartRequest,
} from 'dsh-nexttavern-native-subagent'
import { startInProcessRun } from 'dsh-nexttavern-native-subagent-in-process-driver'

export const name = 'subagent-spawn-in-process'
// `tools` is deliberately not injected: the child factory already provides it during setup,
// and adding it here would unnecessarily change this provider's apply timing.
export const inject = ['subagents']

/** Config: the registry name to register the provider under. */
export interface Config {
  /** Provider name on `ctx.subagents` (default `spawn`). */
  providerName: string
}

export const Config: z<Config> = z.object({
  providerName: z.string().default('spawn'),
})

/** Standard spawn with an owned, isolated one-shot path for Tavern tasks. */
class SpawnInProcessProvider implements OwnedSubagentProvider {
  readonly capabilities: OwnedSubagentProvider['capabilities'] = {
    agentOptions: true,
    depthLimit: true,
    agentPreset: true,
    toolFilter: true,
    persona: true,
    ownedAuthorDialog:true,
    ownedRubyTask:true,
    isolatedSystem:true,
  }
  // Context contract: a spawned child starts fresh — it never sees the parent conversation.
  readonly inheritsParentContext = false
  readonly continuable = true

  constructor(readonly name: string) {}

  startOwned(request: ResolvedSubagentStartRequest) {
    return startInProcessRun(request, {rubyOwner:request.rubyOwner})
  }
}

export function apply(ctx: Context, config: Config): void {
  ctx.subagents.registerProvider(new SpawnInProcessProvider(config.providerName))
}
