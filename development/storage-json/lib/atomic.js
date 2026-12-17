// Generated from runtime/alpha3/compat/storage-json/src/atomic.ts; edit the TypeScript source.
/**
 * Atomic whole-file replacement for the JSON backend.
 *
 * Publish protocol: write a same-directory temp file, fsync it, then
 * `rename()` over the target. Rename is an atomic replace on POSIX and on
 * Windows (libuv maps it to `MoveFileExW(..., MOVEFILE_REPLACE_EXISTING)`),
 * and replacement is the intended semantic here — unlike the session-log
 * backend's link()+unlink() no-clobber protocol, a unit file has exactly one
 * writer per process and last-write-wins is correct. After the rename the
 * parent directory is fsynced on POSIX so the new entry is crash-durable.
 * @module @deepseek-ai/dsh-storage-json/src/atomic
 */
import { mkdir, open, rename, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { StorageError } from '@deepseek-ai/dsh-storage';
/**
 * Durably replace `path` with `data`.
 * @param path - Absolute target file path.
 * @param data - Full new file content.
 * @param createParent - Per-record directories are materialized on their first write.
 * @returns resolution after the replacement is crash-durable.
 */
export async function writeAtomic(path, data, createParent = false) {
    const parent = dirname(path);
    const tmp = join(parent, `.${randomUUID()}.tmp`);
    // Create a missing table on demand. Opening the staging file already
    // resolves its directory, so established tables need no extra mkdir.
    let handle;
    try {
        handle = await open(tmp, 'wx', 0o600);
    }
    catch (error) {
        if (!createParent || error.code !== 'ENOENT')
            throw error;
        await mkdir(parent, { recursive: true, mode: 0o700 });
        handle = await open(tmp, 'wx', 0o600);
    }
    try {
        try {
            await handle.writeFile(data, 'utf8');
            await handle.sync();
        }
        finally {
            await handle.close();
        }
        await rename(tmp, path);
    }
    catch (error) {
        await rm(tmp, { force: true });
        throw error;
    }
    // After rename the new value is visible. An ordinary failure here would
    // let the domain keep serving (and later republish) the previous value.
    try {
        await fsyncDirectory(parent);
    }
    catch (cause) {
        throw new StorageError('unknown-state', 'JSON replacement is visible but directory sync failed. Reopen storage to recover the saved state.', { cause });
    }
}
/** fsync a POSIX directory so a just-renamed entry is crash-durable. */
/* v8 ignore start -- Windows rejects O_RDONLY directory opens; POSIX coverage exercises this. */
export async function fsyncDirectory(path) {
    if (process.platform === 'win32')
        return;
    const handle = await open(path, 'r');
    try {
        await handle.sync();
    }
    finally {
        await handle.close();
    }
}
/* v8 ignore stop */
