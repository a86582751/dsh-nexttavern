// Generated from runtime/alpha3/src/core/tavern-task-types.ts; edit the TypeScript source.
import { decodeTaskRecord } from './tavern-task-primitives.js';
/** The locator only narrows a query. Task ownership and activity always come
 * from the exact authoritative job body. */
export function taskRecordOwner(value) {
    const row = taskObject(value), owner = row?.sessionId ?? row?.branchId;
    return typeof owner === 'string' && owner ? owner : undefined;
}
export function taskLocatorChildren(value) {
    const row = taskObject(value);
    return row?.schemaVersion === 1 && row.encoding === 'tavern-task-locator-v1' && Array.isArray(row.children)
        ? row.children.filter((child) => typeof child === 'string' && child.length > 0) : [];
}
export const taskObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value) ? value : undefined;
export function isTelemetryJob(value) {
    const row = taskObject(value);
    if (!row || !['id', 'kind', 'status'].every(key => typeof row[key] === 'string')
        || typeof row.createdAt !== 'number' || !Number.isFinite(row.createdAt))
        return false;
    if (['sessionId', 'branchId', 'childSessionId', 'generation'].some(key => row[key] !== undefined && typeof row[key] !== 'string')
        || ['startedAt', 'completedAt', 'failedAt'].some(key => row[key] != null && (typeof row[key] !== 'number' || !Number.isFinite(row[key]))))
        return false;
    if (row.childSessionIds !== undefined
        && (!Array.isArray(row.childSessionIds) || !row.childSessionIds.every(id => typeof id === 'string')))
        return false;
    if (row.input !== undefined) {
        const input = taskObject(row.input);
        if (!input)
            return false;
        if (input.character !== undefined) {
            const character = taskObject(input.character);
            if (!character || ['name', 'id'].some(key => character[key] !== undefined && typeof character[key] !== 'string'))
                return false;
        }
    }
    if (row.actualRoute !== undefined && !taskObject(row.actualRoute))
        return false;
    if (row.fallback !== undefined) {
        const fallback = taskObject(row.fallback);
        if (!fallback || ['from', 'to', 'failure'].some(key => fallback[key] !== undefined && !taskObject(fallback[key]))
            || fallback.reason !== undefined && typeof fallback.reason !== 'string')
            return false;
        const failure = taskObject(fallback.failure);
        if (failure?.category !== undefined && typeof failure.category !== 'string')
            return false;
    }
    return true;
}
const isRoute = (value) => {
    const route = taskObject(value);
    return !!route && typeof route.provider === 'string' && typeof route.model === 'string';
};
export function storedTask(value) {
    const record = decodeTaskRecord(value);
    if (!record)
        return null;
    for (const key of ['generation', 'sourceHash'])
        if (record[key] !== undefined && typeof record[key] !== 'string')
            return null;
    for (const key of ['createdAt', 'updatedAt', 'validationFailures'])
        if (record[key] !== undefined && typeof record[key] !== 'number')
            return null;
    if (record.error != null && typeof record.error !== 'string')
        return null;
    if (record.background !== undefined && typeof record.background !== 'boolean')
        return null;
    if (record.validationFailurePolicy !== undefined && record.validationFailurePolicy !== 'terminal')
        return null;
    if (record.fallbackToMain !== undefined && record.fallbackToMain !== false)
        return null;
    if (record.input !== undefined && !taskObject(record.input))
        return null;
    for (const key of ['main', 'actualRoute'])
        if (record[key] !== undefined && !isRoute(record[key]))
            return null;
    if (record.allowedTools !== undefined && (!Array.isArray(record.allowedTools) || !record.allowedTools.every(value => typeof value === 'string')))
        return null;
    if (record.generationOptions !== undefined) {
        const options = taskObject(record.generationOptions);
        if (!options || (options.maxTokens !== undefined && typeof options.maxTokens !== 'number'))
            return null;
    }
    if (record.execution !== undefined && record.execution !== 'inline' && record.execution !== 'spawn')
        return null;
    return record;
}
export function executableTask(value) {
    const record = storedTask(value);
    return record && typeof record.generation === 'string' && record.execution !== undefined && record.main && record.actualRoute && record.input ? record : null;
}
