// Generated from runtime/alpha3/src/ui/chat-opening-card.ts; edit the TypeScript source.
import { createOpeningPanel } from './opening-panel.js';
export function createChatOpeningCard({ React, jsonFetch, toast, invalidateState, prepareSource }) {
    const Opening = createOpeningPanel({ React, jsonFetch, toast, prepareSource });
    return function ChatOpeningCard({ sessionId, openingSource, refreshToken }) {
        const [dismissed, setDismissed] = React.useState('');
        React.useEffect(() => {
            setDismissed('');
            const restore = () => setDismissed('');
            window.addEventListener('dsh-roleplay-view-activated', restore);
            return () => window.removeEventListener('dsh-roleplay-view-activated', restore);
        }, [sessionId]);
        if (!sessionId || !openingSource)
            return null;
        const key = JSON.stringify([sessionId, openingSource.importId, openingSource.rawSha256, openingSource.transactionId]);
        if (dismissed === key)
            return null;
        return React.createElement('div', { className: 'dsh-rp-chat-opening-window' }, React.createElement(Opening, { key, sessionId, refreshToken,
            presentation: 'card', expectedSource: openingSource, onDismiss: () => setDismissed(key),
            onCompleted: () => { setDismissed(key); invalidateState(sessionId); } }));
    };
}
