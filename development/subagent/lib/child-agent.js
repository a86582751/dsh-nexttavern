// Generated from runtime/alpha3/compat/subagent/src/child-agent.ts; edit the TypeScript source.
import { applyChildComposition as composeHostChild } from '@deepseek-ai/dsh-subagent';
export function applyChildComposition(childCtx, parent, composition) {
    // Without an independent preset the host joins the creator synchronously.
    composeHostChild(childCtx, parent, {
        persona: composition.isolatedSystem === undefined ? composition.persona : undefined,
        toolFilter: composition.toolFilter,
    });
    if (composition.isolatedSystem !== undefined) {
        childCtx.systemPrompt.section({
            name: 'deployment:persona-prefix',
            order: childCtx.systemPrompt.getSectionOrder('DEPLOYMENT_PERSONA_PREFIX'),
            text: composition.isolatedSystem,
            interpolate: false,
            complete: true,
        });
        childCtx.systemPrompt.suppressRuntimeContext();
    }
}
