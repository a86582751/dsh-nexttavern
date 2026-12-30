/** The retained projection already prices every replacement. Keep only
 * the upstream compaction owner's adjacent-range contract here. */
import { isSurfaceEvent, SessionSeq } from 'dsh-nexttavern-native-session'
import type { SessionEvent } from 'dsh-nexttavern-native-session'
// Type-only: the `compaction/*` SessionEventMap merges (shadow-price events).
import type {} from '@deepseek-ai/dsh-compaction'

/** Range declared by the immediately preceding compaction event. */
export interface ShadowPriceClaim {
  /** Declared inclusive first surface-node seq of the priced range. */
  start: SessionSeq
  /** Declared inclusive last surface-node seq of the priced range. */
  end: SessionSeq
}

/** A claim is valid for exactly the next event. Edits without one are
 * priced from the retained nodes, just like pre-claim replacements. */
export function nextShadowPriceClaim(
  claim: ShadowPriceClaim | undefined,
  event: SessionEvent,
): ShadowPriceClaim | undefined {
  if (event.type === 'compaction/summary' || event.type === 'compaction/prune') {
    const { shadowedRange } = event.data
    return {
      start: SessionSeq(shadowedRange.start),
      end: SessionSeq(shadowedRange.end),
    }
  }
  if (!claim || !isSurfaceEvent(event) || event.surfaceOp === 'append') return
  const op = event.surfaceOp
  if (claim.start !== op.startSeq || claim.end !== op.endSeq) {
    throw new Error(
      `token surface: replace at seq ${event.seq} over range ${op.startSeq}-${op.endSeq} has no adjacent shadow price`
      + ` (armed claim covers ${claim.start}-${claim.end})`,
    )
  }
}
