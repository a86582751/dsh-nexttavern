// Generated from runtime/alpha3/compat/ui-chat/src/client/chat/use-chat-scroll.ts; edit the TypeScript source.
/** Composes viewport operations, reading policy, and history navigation for Chat. */
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useChatNavigation } from "./use-chat-navigation.js";
import { useChatReading } from "./use-chat-reading.js";
import { useChatViewport } from "./use-chat-viewport.js";
/**
 * Coordinate scroll policy after Chat content commits. Initial history must be available
 * before automatic scroll or resize handling can initialize reading state and fold motion.
 * New submitted input supersedes pending reader sampling.
 * @param input - current Chat content, scroll memory, and history operations.
 * @returns element refs, visible reading state, and navigation callbacks.
 */
export function useChatScroll(input) {
    const { isOpen, order, firstSeq, lastKey, lastIsUser, steeringId, submissionId, submissionSteers, running, deferCompletedTurns, loadedTurns, chatScroll, hasMore, loadingOlder, historyLoadStatus, loadOlder, consumeOlder, loadThrough, transcriptView, } = input;
    const { viewport, listRef, columnRef } = useChatViewport();
    const [historyInputHeld, setHistoryInputHeld] = useState(false);
    const { reading, state } = useChatReading(viewport, chatScroll, loadedTurns.at(-1)?.turn ?? null);
    // A Conversation scrollport reads these marks on itself; Chat's own list has its own rules.
    useLayoutEffect(() => {
        const { scroller } = viewport;
        scroller?.setAttribute('data-conversation-overscroll', 'none');
        return () => { scroller?.removeAttribute('data-conversation-overscroll'); };
    }, [viewport]);
    useLayoutEffect(() => {
        if (!state.followingTail)
            return;
        const { scroller } = viewport;
        scroller?.setAttribute('data-conversation-scroll-anchor', 'none');
        return () => { scroller?.removeAttribute('data-conversation-scroll-anchor'); };
    }, [viewport, state.followingTail]);
    const navigationInput = useMemo(() => ({
        firstSeq, loadingOlder, hasMore, historyLoadStatus, isOpen, loadOlder, consumeOlder, loadThrough,
    }), [firstSeq, loadingOlder, hasMore, historyLoadStatus, isOpen, loadOlder, consumeOlder, loadThrough]);
    const { navigation, busyTurn, historyPending, historyProcessing } = useChatNavigation(viewport, reading, navigationInput);
    const content = useRef({
        input, applied: null, opened: false,
    });
    // A fold batch owns layout and scrolling until it lands: at the tail for own input or a following
    // reader, otherwise with the reader's content still. Growth consumes any room the landing installed.
    const cancelPendingFollow = useCallback(() => { viewport.motion.cancelInput(); }, [viewport]);
    const processContent = useCallback(() => {
        const current = content.current.input;
        if (!current.isOpen && !content.current.opened)
            return;
        const previous = content.current.applied;
        const steeringInput = current.steeringId !== null && current.steeringId !== previous?.steeringId
            && current.steeringId !== previous?.submissionId;
        const submissionInput = current.submissionId !== null && current.submissionId !== previous?.submissionId
            && current.submissionId !== previous?.steeringId;
        const ownInput = (current.lastIsUser && current.lastKey !== previous?.lastKey) || steeringInput || submissionInput;
        if (reading.pending && !ownInput)
            return;
        content.current.applied = current;
        if (current.isOpen && !content.current.opened) {
            content.current.opened = true;
            navigation.reset();
            reading.restore();
            return;
        }
        if (ownInput) {
            navigation.cancel();
            if (current.deferCompletedTurns && reading.followInputFold(true))
                return;
            // Steering lands at once: the running Turn keeps streaming above its echo, and that growth would push
            // the echo down under a native animation.
            const steering = steeringInput || (submissionInput && current.submissionSteers);
            reading.followTail(current.deferCompletedTurns && !steering ? 'smooth' : 'instant');
            return;
        }
        if (navigation.contentCommitted()) {
            navigation.reconcile();
            return;
        }
        const tipChanged = previous === null || current.isOpen !== previous.isOpen
            || current.firstSeq !== previous.firstSeq || current.lastKey !== previous.lastKey
            || current.order.length !== previous.order.length || current.running !== previous.running
            || current.steeringId !== previous.steeringId || current.submissionId !== previous.submissionId;
        if (tipChanged && reading.followingTail) {
            navigation.cancel();
            if (current.deferCompletedTurns && reading.followInputFold(false))
                return;
            reading.followTail();
        }
        else
            navigation.reconcile();
    }, [reading, navigation]);
    useLayoutEffect(() => {
        const disconnectViewport = viewport.connect({
            scroll: (event) => {
                if (!content.current.opened)
                    return;
                if (!event.movedByReader && viewport.motion.foldActive())
                    return;
                reading.onScroll(event);
            },
            scrollEnd: (outer) => {
                reading.onScrollEnd(outer);
                navigation.requestHistoryCheck();
            },
            interact: () => { navigation.readerInteracted(); },
            history: () => {
                setHistoryInputHeld(viewport.historyInputHeld);
                if (content.current.opened)
                    navigation.requestHistoryCheck();
            },
            intent: () => { cancelPendingFollow(); reading.interruptFollow(); },
            resize: () => {
                if (!content.current.opened)
                    return;
                navigation.requestHistoryCheck();
                if (navigation.contentCommitted()) {
                    navigation.reconcile();
                    return;
                }
                if (!content.current.input.deferCompletedTurns || !viewport.motion.foldActive())
                    reading.onResize();
                navigation.reconcile();
            },
        });
        const disconnectReading = reading.connect((sample) => {
            navigation.readerSampled(sample);
            processContent();
            navigation.requestHistoryCheck();
        });
        return () => {
            disconnectViewport();
            disconnectReading();
            content.current.opened = false;
            content.current.applied = null;
        };
    }, [viewport, reading, navigation, processContent, cancelPendingFollow]);
    useLayoutEffect(() => {
        const previous = content.current.input;
        content.current.input = {
            order, lastKey, lastIsUser, steeringId, submissionId, submissionSteers, running, loadedTurns,
            chatScroll, deferCompletedTurns, transcriptView, ...navigationInput,
        };
        if (!deferCompletedTurns) {
            cancelPendingFollow();
            reading.interruptFollow();
        }
        viewport.updateTurns(loadedTurns);
        const layoutChanged = previous.order !== order || previous.isOpen !== isOpen;
        const historyConsumed = previous.historyLoadStatus === 'pendingConsumption' && historyLoadStatus === 'idle';
        if (!isOpen || historyLoadStatus === 'error')
            viewport.cancelHistoryPrepend();
        else if (layoutChanged || historyConsumed) {
            const landing = viewport.finishHistoryPrepend();
            if (landing !== null)
                reading.preservePosition(landing);
        }
        if (layoutChanged)
            viewport.invalidate();
        viewport.reclaimBelow();
        processContent();
        if (layoutChanged && content.current.opened)
            reading.refreshActiveTurn();
        if (content.current.opened)
            navigation.requestHistoryCheck();
    }, [
        viewport, reading, processContent, navigationInput, isOpen, order, lastKey, lastIsUser,
        steeringId, submissionId, submissionSteers, running, loadedTurns, chatScroll, deferCompletedTurns, transcriptView,
        cancelPendingFollow,
    ]);
    const previousView = useRef(transcriptView);
    useLayoutEffect(() => {
        if (previousView.current === transcriptView)
            return;
        previousView.current = transcriptView;
        cancelPendingFollow();
        reading.interruptFollow();
        return viewport.motion.onFoldIdle(() => {
            viewport.resetBelow();
            if (content.current.opened)
                reading.onResize();
        });
    }, [transcriptView, viewport, reading, cancelPendingFollow]);
    const returnToBottom = useCallback(() => {
        cancelPendingFollow();
        navigation.cancel();
        reading.followTail();
    }, [navigation, reading, cancelPendingFollow]);
    return {
        listRef, columnRef, ...state, busyTurn, motion: viewport.motion,
        navigateToTurn: navigation.navigateToTurn,
        loadEarlier: navigation.loadEarlier,
        historyPending,
        historyProcessing,
        historyInputHeld,
        historyEdgeRef: viewport.setHistoryEdge,
        returnToBottom,
    };
}
