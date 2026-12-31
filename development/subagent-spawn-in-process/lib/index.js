// Generated from runtime/alpha3/compat/subagent-spawn-in-process/src/index.ts; edit the TypeScript source.
/**
 * The in-process SPAWN subagent backend: registers a {@link SubagentProvider} on
 * `ctx.subagents` that runs each child as a fresh child {@link Agent} on the same cordis
 * context (its own session, own system prompt, zero parent context). The cheapest transport,
 * reusing the agent factory's quiescent teardown.
 * @module @deepseek-ai/dsh-subagent-spawn-in-process
 */
import z from '@deepseek-ai/schemastery';
import { startInProcessRun } from 'dsh-nexttavern-native-subagent-in-process-driver';
export const name = 'subagent-spawn-in-process';
// `tools` is deliberately not injected: the child factory already provides it during setup,
// and adding it here would unnecessarily change this provider's apply timing.
export const inject = ['subagents'];
export const Config = z.object({
    providerName: z.string().default('spawn'),
});
/** Standard spawn with an owned, isolated one-shot path for Tavern tasks. */
class SpawnInProcessProvider {
    name;
    capabilities = {
        agentOptions: true,
        depthLimit: true,
        agentPreset: true,
        toolFilter: true,
        persona: true,
        ownedAuthorDialog: true,
        ownedRubyTask: true,
        isolatedSystem: true,
    };
    // Context contract: a spawned child starts fresh — it never sees the parent conversation.
    inheritsParentContext = false;
    continuable = true;
    constructor(name) {
        this.name = name;
    }
    startOwned(request) {
        return startInProcessRun(request, { rubyOwner: request.rubyOwner });
    }
}
export function apply(ctx, config) {
    ctx.subagents.registerProvider(new SpawnInProcessProvider(config.providerName));
}
