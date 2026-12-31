// Generated from runtime/alpha3/src/memory/memory-local-runtime.ts; edit the TypeScript source.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LOCAL_RUNTIME_VERSION } from './memory-local-catalog.js';
export const runtimeTemplates = fileURLToPath(new URL('../../memory/embedding-runtime/', import.meta.url));
// rc.1 and rc.2 shipped the same LF-normalized lock. Only reuse a completed
// installation. There is no legacy dependency template or legacy installer.
const releasedVersion = 'transformers-3.8.1/onnxruntime-1.29.0';
const releasedLock = 'c771b89911d9070e91178aaa2ce8181e7d0b4e8354c32feb3d44296c64d8e14b';
function installation(home, version, lockHash) {
    const root = join(home, 'runtimes', lockHash.slice(0, 16));
    const marker = join(root, 'installed.json');
    const identity = { schemaVersion: 2, lockHash, version };
    function ready() {
        try {
            const saved = JSON.parse(readFileSync(marker, 'utf8'));
            return saved.schemaVersion === identity.schemaVersion && saved.lockHash === lockHash && saved.version === version
                && ['@huggingface/transformers', 'onnxruntime-node'].every(pkg => existsSync(join(root, 'node_modules', pkg, 'package.json')));
        }
        catch {
            return false;
        }
    }
    return { root, marker, identity, ready };
}
// The vector worker pins the selected version for its lifetime. Replacement
// encoders must never switch the recipe of an already-open vector space.
export function localRuntime(home, pinnedVersion) {
    if (pinnedVersion === releasedVersion)
        return installation(home, releasedVersion, releasedLock);
    const lock = readFileSync(join(runtimeTemplates, 'package-lock.json'), 'utf8').replace(/\r\n/g, '\n');
    const current = installation(home, LOCAL_RUNTIME_VERSION, createHash('sha256').update(lock).digest('hex'));
    if (pinnedVersion || current.ready())
        return current;
    const released = installation(home, releasedVersion, releasedLock);
    return released.ready() ? released : current;
}
