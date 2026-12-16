// Generated from runtime/alpha3/compat/agent-loop/src/tool-calls.ts; edit the TypeScript source.
import { ToolBatchExecutionError } from '@deepseek-ai/dsh-tools';
/** Bind the projected capabilities to the same model step the host executes. */
export async function admitStepTools(ctx, agent, modelSelection, signal, project) {
    const registry = ctx.tools;
    if (typeof registry.resolve === 'function') {
        const admitted = await registry.resolve({ agent, modelSelection, signal });
        try {
            const initial = admitted.view(agent);
            const selected = project(initial);
            return selected === initial ? admitted : {
                dispose: () => admitted.dispose(),
                view: scope => {
                    const current = admitted.view(scope);
                    return new Map([...selected].filter(([name]) => current.has(name)));
                },
            };
        }
        catch (error) {
            admitted.dispose();
            throw error;
        }
    }
    // Harness rc.2 captures exact declaration identities. Schema edits must
    // therefore be applied to the assembled descriptions, never those entries.
    const pipeline = await import('@deepseek-ai/dsh-tools/pipeline');
    const ToolStep = Reflect.get(pipeline, 'ToolStep');
    signal.throwIfAborted();
    const captured = ToolStep.capture(registry, agent);
    const initial = new Map(captured.declarations.map(definition => [definition.name, definition]));
    const programTransport = initial.get('run_code');
    if (programTransport) {
        const host = registry;
        for (const name of host.names(agent).known) {
            const definition = host.registered(name, agent);
            if (definition)
                initial.set(name, definition);
        }
    }
    const selected = project(initial);
    const denied = [...initial.keys()].filter(name => name !== 'run_code' && !selected.has(name));
    const step = selected === initial ? captured : new ToolStep(agent, captured.declarations.filter(definition => selected.has(definition.name) || definition === programTransport));
    // With a PTC root, the SDK snapshots the registered bindings while the
    // prompt is assembled. Keep their scoped restriction alive through dispatch.
    const release = programTransport && denied.length
        ? agent.ctx.tools.restrict({ deny: denied })
        : undefined;
    return {
        step,
        dispose: () => release?.(),
        view: () => selected,
        projectAssembly: assembly => ({
            ...assembly,
            tools: assembly.tools.map(schema => {
                const definition = selected.get(schema.name);
                return definition && definition !== initial.get(schema.name)
                    ? { ...schema, description: definition.description, parameters: definition.parameters }
                    : schema;
            }),
        }),
    };
}
export async function executeToolCalls(ctx, agent, turn, step, calls, signal, toolSet, acceptContext) {
    const maxParallelToolCalls = ctx.agentLoop.config.maxParallelToolCalls.get();
    try {
        const result = await ctx.tools.execute({
            agent, log: { turn, step }, calls, signal, maxParallelToolCalls,
            ...(toolSet.step ? { toolStep: toolSet.step } : { toolSet }),
        });
        for (const context of result.additionalContexts)
            acceptContext(context);
        return { concluded: result.concluded };
    }
    catch (error) {
        if (!(error instanceof ToolBatchExecutionError))
            throw error;
        for (const context of error.partial.additionalContexts)
            acceptContext(context);
        throw error.cause;
    }
}
