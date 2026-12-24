// Generated from runtime/alpha3/compat/session-controller/src/purge-remote.ts; edit the TypeScript source.
import { literal, strictObject, string, union } from 'zod';
import { createTypertRemoteInfo } from '@deepseek-ai/dsh-typert-protocol/remote-info';
const request = {
    mode: 'strict',
    typeSymbol: 'dsh-nexttavern-session-controller/types#SessionPurgeArchivedConversationRequest',
    create: () => strictObject({ sessionId: string().min(1) }),
};
// The pinned Typert NamedInput takes the whole Zod namespace in its signature
// but only calls strictObject to wrap the supplied codecs. Passing the namespace
// would pull every locale and unrelated codec into the browser.
const namedInputSchema = { strictObject };
const migrationRequest = {
    mode: 'strict',
    typeSymbol: 'dsh-nexttavern-session-controller/types#SessionMigrateLegacySessionRequest',
    create: () => strictObject({ sessionId: string().min(1), expectedRevision: string().min(1).optional() }),
};
export const archivedConversationPurgeRemote = createTypertRemoteInfo({
    package: 'dsh-nexttavern-session-controller',
    methods: {
        'session/migrateLegacySession': {
            service: 'sessionController',
            invocation: { kind: 'direct' },
            cancellation: { parameter: 'signal' },
            parameters: [{ name: 'request', source: 'json', codec: migrationRequest, strictCodec: migrationRequest }],
            result: {
                mode: 'strict',
                typeSymbol: 'dsh-nexttavern-session-controller/types#SessionMigrateLegacySessionValue',
                create: () => union([
                    strictObject({ status: literal('current') }),
                    strictObject({ status: literal('migration-required'), revision: string().min(1) }),
                ]),
            },
        },
        'session/purgeArchivedConversation': {
            service: 'sessionController',
            invocation: { kind: 'direct' },
            parameters: [{ name: 'request', source: 'json', codec: request, strictCodec: request }],
            result: {
                mode: 'strict',
                typeSymbol: 'dsh-nexttavern-session-controller/types#SessionPurgeArchivedConversationValue',
                create: () => strictObject({ ok: literal(true) }),
            },
        },
    },
}, namedInputSchema);
