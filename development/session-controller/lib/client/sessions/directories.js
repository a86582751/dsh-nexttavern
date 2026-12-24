// Generated from runtime/alpha3/compat/session-controller/src/client/sessions/directories.ts; edit the TypeScript source.
/** A projected string value by key, from a values object whose keys the Client compilation does not declare. */
function projectedString(values, key) {
    if (values === undefined)
        return undefined;
    const value = Reflect.get(values, key);
    return typeof value === 'string' ? value : undefined;
}
/**
 * Select a Session's directory from a list snapshot, for `useSessions` selectors. File views, address
 * bases, and relative paths all use it; the header directory stays the original project.
 * @param state - the sessions list snapshot.
 * @param sessionId - the Session whose directory is selected.
 * @returns the projected `workingDirectory`, else the header directory, else undefined for an unknown row.
 */
export function selectSessionDirectory(state, sessionId) {
    return projectedString(state.projectionsBySession[sessionId]?.values, 'workingDirectory')
        ?? projectedString(state.byId[sessionId]?.projectionValues, 'workingDirectory')
        ?? state.byId[sessionId]?.cwd;
}
/**
 * Read a Session's directory at gesture time: the connected Session's projection face first, then the list snapshot.
 * @param sessions - the sessions service.
 * @param sessionId - the Session whose directory is read.
 * @returns the directory, or undefined when unknown.
 */
export function sessionDirectory(sessions, sessionId) {
    const live = sessions.binding(sessionId)?.session.projections.faceOf('workingDirectory').getSnapshot();
    return (typeof live === 'string' ? live : undefined) ?? selectSessionDirectory(sessions.list.getSnapshot(), sessionId);
}
