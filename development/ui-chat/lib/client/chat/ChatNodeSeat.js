// Generated from runtime/alpha3/compat/ui-chat/src/client/chat/ChatNodeSeat.tsx; edit the TypeScript source.
import { jsx as _jsx } from "react/jsx-runtime";
import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { JsonBlock } from '@deepseek-ai/dsh-client-ui-primitives/client';
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store';
import { hasAssistantReplyContent } from "../contract/assistant-content.js";
import { isAtOrOutside } from "../contract/group-tree.js";
import { isTurnMaintenance, turnProcessAlwaysOpen, turnProcessMember } from "../contract/turn-process.js";
import { turnProcessOpen } from "../stores.js";
import { hiddenOrCollapsing } from "./flow-motion.js";
import { stepRunsGrouped } from "./step-process.js";
import css from './ChatView.module.css';
function turnDataOf(node) {
    const location = node?.location;
    return location?.kind === 'turn' || location?.kind === 'step' ? location.turn.data : undefined;
}
function turnOf(node) {
    const location = node?.location;
    return location?.kind === 'turn' || location?.kind === 'step' ? location.turn.turn : undefined;
}
/**
 * Subscribe, apply Turn-process visibility, and dispatch one stable Context key.
 * Policy reads select this seat's own conclusion, so a mode change re-renders
 * only seats whose visibility actually changes.
 */
export const ChatNodeSeat = memo(function ChatNodeSeat({ nodeKey, groupPart, useChatNode, useChatNodeProcess, usePresentation, cwd, openFile, inspectCall, inspectRequest, forkAt, loadImage, useStore, actions, renderSlot, t, useChatNodeBottom, deferCollapse, useGroupAction, }) {
    const bottom = useChatNodeBottom(nodeKey);
    const node = useChatNode(nodeKey);
    const routedNode = node;
    const turn = turnOf(routedNode);
    const processPresentation = useChatNodeProcess(nodeKey);
    const processSpec = processPresentation?.spec;
    const storedOpen = useStore(state => processSpec !== undefined
        && turnProcessOpen(state, processSpec, bottom === true && deferCollapse));
    const liveProcess = processPresentation !== undefined && !processPresentation.turnClosed;
    const interleavedInput = processPresentation?.hasInterleavedInput === true;
    const alwaysOpen = liveProcess || interleavedInput || turnProcessAlwaysOpen(routedNode);
    const processOpen = alwaysOpen || storedOpen;
    const setOpen = useCallback((open) => {
        if (processSpec !== undefined && !alwaysOpen) {
            actions.setTurnProcessOpen(processSpec.turn, processSpec.answerStep ?? 0, open);
        }
    }, [actions, processSpec, alwaysOpen]);
    const foldCompleted = usePresentation(policy => policy.foldCompletedTurns);
    const keepReplies = usePresentation(policy => policy.foldedReplies === 'all');
    // A loaded end makes a partial historical Turn eligible without its start.
    const processWindowReady = processSpec !== undefined
        && processPresentation !== undefined
        && foldCompleted
        && processPresentation.turn === processSpec.turn
        && (processPresentation.turnStarted || processPresentation.turnClosed);
    // With every reply kept, an Assistant reply stays outside whole-Turn folding; its reasoning remains process content.
    const replyRow = keepReplies
        && routedNode?.kind === 'assistant-step'
        && (processSpec === undefined || !isTurnMaintenance(routedNode, processSpec))
        && groupPart !== 'reasoning'
        && hasAssistantReplyContent(routedNode.data.blocks);
    const processMember = routedNode !== undefined
        && processWindowReady
        && !replyRow
        && (turnProcessMember(routedNode, processSpec)
            || (liveProcess && !isAtOrOutside(routedNode, 'turn') && routedNode.anchorSeq >= processSpec.processStartSeq)
            || (groupPart === 'reasoning' && routedNode.kind === 'assistant-step' && routedNode.data.step === processSpec.answerStep));
    const processAnswer = routedNode !== undefined
        && processWindowReady
        && !liveProcess
        && groupPart !== 'reasoning'
        && routedNode.kind === 'assistant-step'
        && routedNode.data.step === processSpec.answerStep;
    const ownsDisclosure = routedNode?.kind === 'turn-process' || processAnswer || replyRow;
    const foldable = processWindowReady
        && (liveProcess || processMember || ownsDisclosure);
    const turnProcess = useMemo(() => processSpec === undefined
        ? undefined
        : {
            spec: processSpec,
            foldable,
            hasContent: !interleavedInput && (processSpec.inlineReasoning || (keepReplies
                ? processPresentation?.hasNonReplyProcess === true
                : processPresentation?.hasExternalProcess === true)),
            open: processOpen,
            setOpen,
        }, [
        foldable, interleavedInput, keepReplies, processOpen, processSpec,
        processPresentation?.hasExternalProcess, processPresentation?.hasNonReplyProcess, setOpen,
    ]);
    const controllerInactive = routedNode?.kind === 'turn-process'
        && foldCompleted && !foldable;
    const processHidden = controllerInactive || (foldable && processMember && !processOpen);
    const revealProcess = useCallback(() => {
        if (processMember)
            setOpen(true);
    }, [processMember, setOpen]);
    const truncatedLabel = useCallback((total) => t('json.truncated', { total }), [t]);
    const wrapperRef = useGroupAction(processHidden, revealProcess);
    const [disclosureReset] = useState(() => createSnapshotStore(0));
    const turnData = turnDataOf(routedNode);
    const hookContext = useMemo(() => ({ turnData, disclosureReset, useGroupAction, usePresentation }), [turnData, disclosureReset, useGroupAction, usePresentation]);
    useEffect(() => {
        if (processMember && processHidden && wrapperRef.current !== null && hiddenOrCollapsing(wrapperRef.current)) {
            disclosureReset.set(disclosureReset.getSnapshot() + 1);
        }
    }, [processMember, processHidden, wrapperRef, disclosureReset]);
    const turnStatus = routedNode?.location.kind === 'turn' || routedNode?.location.kind === 'step'
        ? routedNode.location.turn.status
        : undefined;
    const stepRunsGroupedHere = usePresentation(policy => stepRunsGrouped(policy.stepGrouping, turnStatus === 'open', bottom === true && deferCollapse));
    const owner = useMemo(() => node === undefined
        ? null
        : {
            ...groupPart === undefined ? {} : { groupPart },
            cwd,
            openFile,
            inspectCall,
            inspectRequest,
            forkAt,
            loadImage,
            turnProcess,
            stepRunsGrouped: stepRunsGroupedHere,
        }, [
        node, groupPart, cwd, openFile, inspectCall, inspectRequest, forkAt,
        loadImage, turnProcess, stepRunsGroupedHere,
    ]);
    if (routedNode === undefined || owner === null)
        return null;
    // Runtime dispatch owns the correlation: every Node's discriminant is the
    // keyed-slot entry passed alongside that same Node. TypeScript does not
    // distribute an object containing a union into a union of objects itself.
    const routedOwner = { ...owner, node: routedNode };
    // TurnProcessNodeView shows nothing until the Turn ends, and an empty row takes no spacing.
    const empty = routedNode.kind === 'turn-process' && turnStatus !== 'closed';
    // Messages of earlier exchanges show their actions on hover or focus.
    const earlierInput = (routedNode.kind === 'user' || routedNode.kind === 'steering') && bottom !== true;
    const flowKey = groupPart === undefined || groupPart === 'response' ? routedNode.key : JSON.stringify([routedNode.key, groupPart]);
    return (_jsx("div", { ref: wrapperRef, className: css.flowItem, "data-chat-anchor-key": flowKey, "data-chat-flow-key": flowKey, "data-chat-paging-anchor": routedNode.kind !== 'turn-process' || undefined, "data-chat-node-key": routedNode.key, "data-chat-group-part": groupPart, "data-chat-flow-kind": routedNode.kind, "data-chat-empty": empty || undefined, "data-chat-steering-batch": routedNode.kind === 'steering' && routedNode.data.batchStart === true ? 'start' : undefined, "data-actions-reveal": earlierInput ? 'hover' : undefined, "data-chat-turn": turn, "data-turn-process-member": processMember || undefined, "data-turn-process-hidden": processHidden || undefined, children: renderSlot('conversation.chat.node', routedOwner, {
            entryKey: routedNode.kind,
            hookContext,
            fallback: (_jsx(JsonBlock, { label: t('message.unknownSurface', { type: routedNode.kind }), payload: routedNode.data, truncatedLabel: truncatedLabel })),
        }) }));
});
