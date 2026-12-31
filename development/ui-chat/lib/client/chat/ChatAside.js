// Generated from runtime/alpha3/compat/ui-chat/src/client/chat/ChatAside.tsx; edit the TypeScript source.
import { jsx as _jsx } from "react/jsx-runtime";
/** The Chat View's aside layer: one Session-level occupant beside the transcript, which the layer's stylesheet tells the end gutter. */
import { memo } from 'react';
import css from './ChatView.module.css';
/**
 * Render the aside layer with its occupant. The Chat View's `renderSlot` is
 * stable per registration, so the layer renders once and transcript updates
 * do not re-render it; its geometry is CSS only.
 * @param props - the Chat View's slot renderer.
 * @returns the zero-height aside layer.
 */
export const ChatAside = memo(function ChatAside({ renderSlot }) {
    return _jsx("div", { className: css.asideSlot, "data-chat-aside": "", children: renderSlot('conversation.chat.aside', {}) });
});
