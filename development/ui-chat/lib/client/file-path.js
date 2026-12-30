// Generated from runtime/alpha3/compat/ui-chat/src/client/file-path.ts; edit the TypeScript source.
import { listedWorkingDirectory, resolveWorkspacePath } from '@deepseek-ai/dsh-util-workspace-path';
/**
 * Read the active non-local execution host of one Session from its open binding.
 * @param ctx - Chat plugin context.
 * @param sessionId - Session identity to inspect.
 * @returns Active execution host id and working directory, or `undefined` when local.
 */
export function sessionExecutionHost(ctx, sessionId) {
    return ctx.sessions.binding(sessionId)?.session.projections.faceOf('workingDirectoryHost').getSnapshot() ?? undefined;
}
/**
 * Bind path resolution to the originating Session without capturing its current directory.
 * @param ctx - Chat plugin context.
 * @param sessionId - Original Session identity.
 * @returns Resolver that reads the Session's active execution or local working directory at each call.
 */
export function sessionFilePath(ctx, sessionId) {
    return (path) => {
        const host = sessionExecutionHost(ctx, sessionId);
        const cwd = host?.cwd ?? listedWorkingDirectory(ctx.sessions.list.getSnapshot(), sessionId);
        return resolveWorkspacePath(cwd, path);
    };
}
