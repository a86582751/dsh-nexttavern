// Generated from runtime/alpha3/compat/ui-chat/src/client/chat/AssistantNodeView.tsx; edit the TypeScript source.
import { jsx as _jsx } from "react/jsx-runtime";
import { memo, useCallback, useMemo } from 'react';
import { AssistantMarkdown } from "./AssistantMarkdown.js";
/** Streaming, settled, and interrupted Assistant states share one keyed renderer instance. */
export const AssistantNodeView = memo(function AssistantNodeView({ node, groupPart, useDisclosure, useTurnData, turnProcess, openFile, loadImage, renderSlot, fileMentions, usePresentation, t, }) {
    const data = node.data;
    const turn = node.location.kind === 'turn' || node.location.kind === 'step'
        ? node.location.turn
        : undefined;
    const tail = useTurnData('turn-tail');
    const owner = useMemo(() => {
        if (turn?.status !== 'closed' || data.finalNode === undefined)
            return undefined;
        if (tail?.closing?.finalNode.seq !== data.finalNode.seq)
            return undefined;
        return { turn, seq: data.finalNode.seq, openFile };
    }, [data.finalNode, openFile, tail, turn]);
    const mentions = useMemo(() => owner === undefined ? undefined : fileMentions(owner), [fileMentions, owner]);
    const reasoningHidden = turnProcess !== undefined
        && turnProcess.foldable
        && turnProcess.spec.answerStep === data.step
        && turnProcess.spec.inlineReasoning
        && !turnProcess.open;
    const revealProcess = useCallback(() => { turnProcess?.setOpen(true); }, [turnProcess]);
    return (_jsx(AssistantMarkdown, { blocks: data.blocks, groupPart: groupPart, useDisclosure: useDisclosure, streaming: data.status === 'running', interrupted: data.status === 'interrupted', loadImage: loadImage, renderSlot: renderSlot, reasoningHidden: reasoningHidden, usePresentation: usePresentation, revealProcess: revealProcess, mentions: mentions, t: t }));
});
