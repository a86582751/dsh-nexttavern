// Generated from runtime/alpha3/src/core/roleplay-typescript-assets.ts; edit the TypeScript source.
var __rewriteRelativeImportExtension = (this && this.__rewriteRelativeImportExtension) || function (path, preserveJsx) {
    if (typeof path === "string" && /^\.\.?\//.test(path)) {
        return path.replace(/\.(tsx)$|((?:\.d)?)((?:\.[^./]+?)?)\.([cm]?)ts$/i, function (m, tsx, d, ext, cm) {
            return tsx ? preserveJsx ? ".jsx" : ".js" : d && (!ext || !cm) ? m : (d + ext + "." + cm.toLowerCase() + "js");
        });
    }
    return path;
};
/** One lazy admission owns the shared compiler for the Core lifecycle. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { TYPESCRIPT_RUNTIME_NAME, TYPESCRIPT_RUNTIME_VERSION } from './tavern-typescript-runtime-descriptor.mjs';
export function createRoleplayTypeScriptAssetOwner(profileContext) {
    let closed = false;
    const runtimes = new Map();
    const current = () => { if (closed)
        throw Error('TYPESCRIPT_RUNTIME_DISPOSED'); };
    let product;
    async function loadProduct() {
        let root;
        for (const relative of ['../../', '../../../']) {
            const candidate = fs.realpathSync(fileURLToPath(new URL(relative, import.meta.url)));
            const metadata = path.join(candidate, 'package.json');
            if (!fs.existsSync(metadata))
                continue;
            const value = JSON.parse(fs.readFileSync(metadata, 'utf8'));
            if (value.name === 'dsh-nexttavern' && value.dependencies?.[TYPESCRIPT_RUNTIME_NAME] === TYPESCRIPT_RUNTIME_VERSION) {
                root = candidate;
                break;
            }
        }
        if (!root)
            throw Error('TYPESCRIPT_RUNTIME_PRODUCT_OWNER_UNAVAILABLE');
        const bootstrap = await import(__rewriteRelativeImportExtension(pathToFileURL(path.join(root, 'lib/operations/bundled-package-bootstrap.mjs')).href));
        current();
        const assets = bootstrap.bundledRuntimeAssets(profileContext, root);
        if (assets.identity.productRoot !== root)
            throw Error('TYPESCRIPT_RUNTIME_INVENTORY_OWNER_CHANGED');
        return assets;
    }
    const productAssets = () => product ??= loadProduct().catch(error => { product = undefined; throw error; });
    async function load({ require, identity, verify }, selected) {
        const spec = identity.component(selected);
        if (spec?.factory !== 'typescript-v1')
            throw Error('TYPESCRIPT_RUNTIME_INVENTORY_OWNER_CHANGED');
        const owned = fs.realpathSync(spec.source), historical = spec.path !== undefined;
        if (!historical && fs.realpathSync(require.resolve(TYPESCRIPT_RUNTIME_NAME + '/package.json')) !== path.join(owned, 'package.json'))
            throw Error('TYPESCRIPT_RUNTIME_PACKAGE_OWNER_CHANGED');
        const entry = fs.realpathSync(historical ? path.join(owned, 'lib/index.js') : require.resolve(TYPESCRIPT_RUNTIME_NAME)), relative = path.relative(owned, entry);
        if (path.isAbsolute(relative) || relative === '..' || relative.startsWith('..' + path.sep))
            throw Error('TYPESCRIPT_RUNTIME_ENTRY_OWNER_CHANGED');
        verify(spec, owned);
        current();
        const factory = await import(__rewriteRelativeImportExtension(pathToFileURL(entry).href));
        current();
        return factory.createAdmittedTypeScript({ name: spec.name, version: spec.version, generation: spec.generation,
            files: structuredClone(spec.files) }, current);
    }
    return {
        async get(ref) {
            current();
            const assets = await productAssets();
            current();
            const selected = ref ?? assets.identity.currentRuntime?.roles.typescript;
            if (!selected)
                throw Error('TYPESCRIPT_RUNTIME_INVENTORY_OWNER_CHANGED');
            const key = selected.name + '\0' + selected.generation + '\0' + (selected.context ?? '');
            let pending = runtimes.get(key);
            if (!pending) {
                pending = load(assets, selected).catch(error => { runtimes.delete(key); throw error; });
                runtimes.set(key, pending);
            }
            const actual = await pending;
            current();
            actual.checkCurrent();
            return actual;
        },
        dispose() { closed = true; },
    };
}
