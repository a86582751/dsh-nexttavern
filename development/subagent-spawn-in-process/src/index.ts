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
  ContinuableCreateSpec,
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

/**
 * The spawn provider. Supports every start-time capability: `depthLimit` (it
 * constructs the child, so it can enforce a recursion cap), `outputSchema`
 * (the scoped structured runtime), `agentOptions` (merged over the parent
 * route), and `toolFilter`/`persona` (scoped `restrict()` and a scoped
 * shadowing persona section, applied in the child's creation window).
 */
class SpawnInProcessProvider implements OwnedSubagentProvider {
  readonly capabilities: OwnedSubagentProvider['capabilities'] = {
    agentOptions: true,
    outputSchema: true,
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
  // The host admits a provider that either implements `start` or declares
  // continuable creation. This one contributes a continuable creation spec, so
  // the declaration is the truth the registry reads; a Harness before 0.3 read
  // the same fact from `prepareContinuable` being present.
  readonly continuable = true

  constructor(readonly name: string) {}

  startOwned(request: ResolvedSubagentStartRequest) {
    // Fresh child: no seed. The shared driver mints ids, stamps cwd/lineage/
    // depth, drives the one-shot (including the structured capture when the
    // request carries an outputSchema), and maps the result.
    return startInProcessRun(request, {rubyOwner:request.rubyOwner})
  }

  prepareContinuable(): Promise<ContinuableCreateSpec> {
    // A spawned child starts fresh, so it contributes no seed; the continuation
    // manager owns every later operation on it.
    return Promise.resolve({})
  }
}

export function apply(ctx: Context, config: Config): void {
  ctx.subagents.registerProvider(new SpawnInProcessProvider(config.providerName))
}
