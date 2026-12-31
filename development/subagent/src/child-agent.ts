/** Private one-shot children inherit the host composition, policy and cwd.
 * An isolated task replaces the whole system prompt with its owned text. */
import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { applyChildComposition as composeHostChild, type ChildComposition as HostComposition } from '@deepseek-ai/dsh-subagent'
import type {} from '@deepseek-ai/dsh-system-prompt'

export interface ChildComposition extends Omit<HostComposition,'agentPreset'> {
  readonly isolatedSystem?: string
}

export function applyChildComposition(childCtx: Context, parent: Agent, composition: ChildComposition): void {
  // Without an independent preset the host joins the creator synchronously.
  composeHostChild(childCtx, parent, {
    persona: composition.isolatedSystem === undefined ? composition.persona : undefined,
    toolFilter: composition.toolFilter,
  })
  if (composition.isolatedSystem !== undefined) {
    childCtx.systemPrompt.section({
      name: 'deployment:persona-prefix',
      order: childCtx.systemPrompt.getSectionOrder('DEPLOYMENT_PERSONA_PREFIX'),
      text: composition.isolatedSystem,
      interpolate: false,
      complete: true,
    })
    childCtx.systemPrompt.suppressRuntimeContext()
  }
}
