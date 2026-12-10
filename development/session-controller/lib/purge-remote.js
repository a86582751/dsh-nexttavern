// Generated from runtime/alpha3/compat/session-controller/src/purge-remote.ts; edit the TypeScript source.
import { z } from 'zod';
import { createTypertRemoteInfo } from '@deepseek-ai/dsh-typert-protocol/remote-info';
const request = {
    mode: 'strict',
    typeSymbol: 'dsh-nexttavern-session-controller/types#SessionPurgeArchivedConversationRequest',
    create: () => z.strictObject({ sessionId: z.string().min(1) }),
};
export const archivedConversationPurgeRemote = createTypertRemoteInfo({
    package: 'dsh-nexttavern-session-controller',
    methods: {
        'session/purgeArchivedConversation': {
            service: 'sessionController',
            invocation: { kind: 'direct' },
            parameters: [{ name: 'request', source: 'json', codec: request, strictCodec: request }],
            result: {
                mode: 'strict',
                typeSymbol: 'dsh-nexttavern-session-controller/types#SessionPurgeArchivedConversationValue',
                create: () => z.strictObject({ ok: z.literal(true) }),
            },
        },
    },
}, z);
