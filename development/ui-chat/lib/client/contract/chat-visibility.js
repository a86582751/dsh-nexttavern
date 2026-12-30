// Generated from runtime/alpha3/compat/ui-chat/src/client/contract/chat-visibility.ts; edit the TypeScript source.
/**
 * Exclude complete system prompts, permission commands, and normal Team toggle receipts.
 * Section-attributed in-history system prompt updates and failed Team toggles remain visible.
 * @param node - projected Chat node.
 * @returns whether the node contributes a visible Chat row.
 */
export function isVisibleChatNode(node) {
    if (node.kind === 'command') {
        if (node.data.name === 'permission')
            return false;
        if (node.data.name === 'team' && node.data.outcome?.kind !== 'error') {
            const selection = node.data.args?.trim();
            if (selection === 'on' || selection === 'off')
                return false;
        }
    }
    return node.visibility === 'visible'
        && (node.kind !== 'system-prompt' || node.data.message !== undefined);
}
