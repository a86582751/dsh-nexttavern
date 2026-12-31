// Generated from runtime/alpha3/compat/ui-chat/src/client/stores.ts; edit the TypeScript source.
/** Per-Session Chat view store. */
import { defineStore } from '@deepseek-ai/dsh-client-store';
/**
 * Resolve the manual disclosure choice for one Turn.
 * @param state - Chat store snapshot.
 * @param turn - owning Turn.
 * @returns the Turn's stored entry, when present.
 */
export function storedTurnProcessEntry(state, turn) {
    return state.turnProcesses.find(entry => entry.turn === turn);
}
/**
 * Whether a foldable Turn's process is open: the reader's choice for the current answer generation
 * wins; otherwise the latest completed Turn stays open until the next input, and older Turns fold.
 * @param state - Chat store snapshot.
 * @param spec - the Turn's process specification.
 * @param defaultOpen - whether this Turn is exempt from automatic folding.
 * @returns the effective open state.
 */
export function turnProcessOpen(state, spec, defaultOpen) {
    const stored = storedTurnProcessEntry(state, spec.turn);
    if (stored === undefined || stored.answerStep !== (spec.answerStep ?? 0))
        return defaultOpen;
    return stored.collapsed !== true;
}
/**
 * Create the Chat view store handle.
 * @returns a handle instantiated once per rendered Session scope.
 */
export function createChatStore() {
    return defineStore({
        init: () => ({ turnProcesses: [] }),
        actions: {
            setTurnProcessOpen: (draft, turn, answerStep, open) => {
                const index = draft.turnProcesses.findIndex(entry => entry.turn === turn);
                const next = (open ? { turn, answerStep } : { turn, answerStep, collapsed: true });
                if (index < 0)
                    draft.turnProcesses.push(next);
                else
                    draft.turnProcesses[index] = next;
            },
        },
    });
}
