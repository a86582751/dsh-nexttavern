/** pi-ai model helpers assembled from public narrow entry points. */

import type { Api, Model, ModelThinkingLevel } from 'dsh-nexttavern-pi-ai'
import { THINKING_LEVELS } from './catalog.js'

export { createModels, createProvider } from 'dsh-nexttavern-pi-ai/models'

/**
 * Resolve selectable reasoning levels from pi-ai's public model metadata.
 * @param model - model descriptor carrying reasoning support and wire mappings.
 * @returns supported levels in pi-ai's escalation order.
 */
export function getSupportedThinkingLevels(model: Model<Api>): ModelThinkingLevel[] {
  if (!model.reasoning) return ['off']
  return THINKING_LEVELS.filter((level) => {
    const mapped = model.thinkingLevelMap?.[level]
    if (mapped === null) return false
    if (level === 'xhigh' || level === 'max') return mapped !== undefined
    return true
  })
}
