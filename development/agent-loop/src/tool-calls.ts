/** Accept committed tool results from the selected Harness executor. */
import type { Context } from '@deepseek-ai/cordis'
import type { Agent, ModelSelection } from '@deepseek-ai/dsh-agent'
import type { PromptAssembly } from '@deepseek-ai/dsh-system-prompt'
import type { ToolCallBlock } from 'dsh-nexttavern-native-llm'
import type { UserMessage } from 'dsh-nexttavern-native-session'
import { ToolBatchExecutionError, type ResolvedToolSet, type ToolDefinition } from '@deepseek-ai/dsh-tools'

type Definitions = ReadonlyMap<string, ToolDefinition>
type HostToolStep = { readonly declarations: readonly ToolDefinition[] }
type HostToolStepConstructor = {
  new(agent: Agent, declarations: readonly ToolDefinition[]): HostToolStep
  capture(tools: object, agent: Agent): HostToolStep
}
type HostRegistry = {
  names(agent: Agent): {known: ReadonlySet<string>}
  registered(name: string, agent: Agent): ToolDefinition | undefined
  restrict(filter: {deny: string[]}): () => void
}

export type StepTools = ResolvedToolSet & {
  step?: HostToolStep
  projectAssembly?(assembly: PromptAssembly): PromptAssembly
}

/** Bind the projected capabilities to the same model step the host executes. */
export async function admitStepTools(
  ctx: Context, agent: Agent, modelSelection: ModelSelection, signal: AbortSignal,
  project: (definitions: Definitions) => Definitions,
): Promise<StepTools> {
  const registry = ctx.tools
  if (typeof registry.resolve === 'function') {
    const admitted = await registry.resolve({agent, modelSelection, signal})
    try {
      const initial = admitted.view(agent)
      const selected = project(initial)
      return selected === initial ? admitted : {
        dispose: () => admitted.dispose(),
        view: scope => {
          const current = admitted.view(scope)
          return new Map([...selected].filter(([name]) => current.has(name)))
        },
      }
    } catch (error) {
      admitted.dispose()
      throw error
    }
  }

  // Harness rc.2 captures exact declaration identities. Schema edits must
  // therefore be applied to the assembled descriptions, never those entries.
  const pipeline = await import('@deepseek-ai/dsh-tools/pipeline')
  const ToolStep = Reflect.get(pipeline, 'ToolStep') as HostToolStepConstructor
  signal.throwIfAborted()
  const captured = ToolStep.capture(registry, agent)
  const initial = new Map(captured.declarations.map(definition => [definition.name, definition]))
  const programTransport = initial.get('run_code')
  if (programTransport) {
    const host = registry as unknown as HostRegistry
    for (const name of host.names(agent).known) {
      const definition = host.registered(name, agent)
      if (definition) initial.set(name, definition)
    }
  }
  const selected = project(initial)
  const denied = [...initial.keys()].filter(name => name !== 'run_code' && !selected.has(name))
  const step = selected === initial ? captured : new ToolStep(agent, captured.declarations.filter(
    definition => selected.has(definition.name) || definition === programTransport,
  ))
  // With a PTC root, the SDK snapshots the registered bindings while the
  // prompt is assembled. Keep their scoped restriction alive through dispatch.
  const release = programTransport && denied.length
    ? (agent.ctx.tools as unknown as HostRegistry).restrict({deny: denied})
    : undefined
  return {
    step,
    dispose: () => release?.(),
    view: () => selected,
    projectAssembly: assembly => ({
      ...assembly,
      tools: assembly.tools.map(schema => {
        const definition = selected.get(schema.name)
        return definition && definition !== initial.get(schema.name)
          ? {...schema, description: definition.description, parameters: definition.parameters}
          : schema
      }),
    }),
  }
}

export async function executeToolCalls(
  ctx: Context,
  agent: Agent,
  turn: number,
  step: number,
  calls: readonly ToolCallBlock[],
  signal: AbortSignal,
  toolSet: StepTools,
  acceptContext: (context: UserMessage) => void,
): Promise<{concluded: boolean}> {
  const maxParallelToolCalls = ctx.agentLoop.config.maxParallelToolCalls.get()
  try {
    const result = await ctx.tools.execute({
      agent, log: {turn, step}, calls, signal, maxParallelToolCalls,
      ...(toolSet.step ? {toolStep: toolSet.step} : {toolSet}),
    })
    for (const context of result.additionalContexts) acceptContext(context)
    return {concluded: result.concluded}
  } catch (error) {
    if (!(error instanceof ToolBatchExecutionError)) throw error
    for (const context of error.partial.additionalContexts) acceptContext(context)
    throw error.cause
  }
}
