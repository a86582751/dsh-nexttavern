// Generated from runtime/alpha3/compat/token-meter/src/surface-projection.ts; edit the TypeScript source.
/** The retained projection already prices every replacement. Keep only
 * the upstream compaction owner's adjacent-range contract here. */
import { isSurfaceEvent, SessionSeq } from 'dsh-nexttavern-native-session';
/** A claim is valid for exactly the next event. Edits without one are
 * priced from the retained nodes, just like pre-claim replacements. */
export function nextShadowPriceClaim(claim, event) {
    if (event.type === 'compaction/summary' || event.type === 'compaction/prune') {
        const { shadowedRange } = event.data;
        return {
            start: SessionSeq(shadowedRange.start),
            end: SessionSeq(shadowedRange.end),
        };
    }
    if (!claim || !isSurfaceEvent(event) || event.surfaceOp === 'append')
        return;
    const op = event.surfaceOp;
    if (claim.start !== op.startSeq || claim.end !== op.endSeq) {
        throw new Error(`token surface: replace at seq ${event.seq} over range ${op.startSeq}-${op.endSeq} has no adjacent shadow price`
            + ` (armed claim covers ${claim.start}-${claim.end})`);
    }
}
