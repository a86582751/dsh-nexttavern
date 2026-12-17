// Generated from runtime/alpha3/src/operations/bundled-library-assembly.mts; edit the TypeScript source.
/** Carry a locked SDK dependency closure without installing or executing it. */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
/** Actual materialized roots, including installed optional peers. Nested
 * placements remain owned by their root package and are not promoted. */
export function topLevelBundledLibraryVersions(packages) {
    return Object.fromEntries(packages.filter(row => !row.path.includes('/node_modules/')).map(row => [
        row.path, row.path === row.name ? row.version : `npm:${row.name}@${row.version}`
    ]));
}
/** Directory installers follow dependency metadata when collecting nested
 * bundles. The owned carrier must explicitly retain every delivered root. */
export function normalizeBundledLibraryMetadata(metadata, modules) {
    return { ...metadata, dependencies: { ...metadata.dependencies, ...modules },
        bundleDependencies: [...new Set([...(metadata.bundleDependencies ?? []), ...Object.keys(modules)])] };
}
export function createBundledLibraryAssemblyContext() {
    return { inputs: new Map() };
}
const NAME = /^(?:@[a-z0-9._-]+\/)?[a-z0-9._-]+$/;
const LICENSE = /^(?:licen[sc]e|copying|notice)(?:[._-].*)?$/i;
const slash = (value) => value.replaceAll('\\', '/');
const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const stable = (value) => {
    if (Array.isArray(value))
        return JSON.stringify(value.map(item => JSON.parse(stable(item))));
    if (value !== null && typeof value === 'object') {
        return JSON.stringify(Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b))
            .map(([key, item]) => [key, JSON.parse(stable(item))])));
    }
    return JSON.stringify(value ?? null);
};
function relativeFile(value) {
    if (!value || value.includes('\\') || path.isAbsolute(value) || /^[A-Za-z]:/.test(value)
        || value.split('/').some(part => part === '..' || part === '.' || !part)) {
        throw Error('Unsafe bundled library path: ' + value);
    }
    return value;
}
/** Reject child links as well as lexical traversal: npm must not resolve off-tree. */
function contained(root, relative) {
    relativeFile(relative);
    const target = path.resolve(root, relative);
    if (!target.startsWith(root + path.sep))
        throw Error('Bundled library source escape: ' + relative);
    let cursor = root;
    if (fs.lstatSync(cursor, { throwIfNoEntry: false })?.isSymbolicLink())
        throw Error('Linked bundled library root');
    for (const part of relative.split('/')) {
        cursor = path.join(cursor, part);
        if (fs.lstatSync(cursor, { throwIfNoEntry: false })?.isSymbolicLink()) {
            throw Error('Linked bundled library path: ' + relative);
        }
    }
    return target;
}
function outputRoot(value) {
    let cursor = path.resolve(value);
    const missing = [];
    while (!fs.existsSync(cursor)) {
        if (fs.lstatSync(cursor, { throwIfNoEntry: false })?.isSymbolicLink())
            throw Error('Linked bundled output root');
        missing.unshift(path.basename(cursor));
        cursor = path.dirname(cursor);
    }
    // An existing output or ancestor must not redirect writes into another tree.
    for (let ancestor = cursor;; ancestor = path.dirname(ancestor)) {
        if (fs.lstatSync(ancestor).isSymbolicLink())
            throw Error('Linked bundled output root');
        if (path.dirname(ancestor) === ancestor)
            break;
    }
    return path.join(fs.realpathSync(cursor), ...missing);
}
function dependencyName(name) {
    if (!NAME.test(name) || name.startsWith('@deepseek-ai/')) {
        throw Error('Host or invalid bundled library dependency: ' + name);
    }
}
/** Node placement, shared by lock planning and actual source admission. */
function dependencyLocations(owner, name) {
    const found = [];
    let directory = owner;
    while (directory && directory !== '.') {
        if (path.posix.basename(directory) !== 'node_modules')
            found.push(path.posix.join(directory, 'node_modules', name));
        directory = path.posix.dirname(directory);
    }
    found.push(name);
    return [...new Set(found)];
}
/** Only rows reachable from these pins affect this closure's development key.
 * This consumes the lock, never package directories or SDK file contents. */
export function bundledLibraryLockFingerprint(options) {
    const locked = options.lock.packages;
    if (options.lock.lockfileVersion !== 3 || !locked)
        throw Error('Bundled libraries require an npm v3 package lock');
    const rows = new Map();
    const visit = (relative) => {
        const key = 'node_modules/' + relative;
        if (rows.has(key))
            return;
        const row = locked[key];
        rows.set(key, row ?? null);
        if (!row)
            return;
        const dependencies = { ...row.dependencies, ...row.optionalDependencies, ...row.peerDependencies };
        for (const name of Object.keys(dependencies).sort()) {
            dependencyName(name);
            const candidates = dependencyLocations(relative, name);
            visit(candidates.find(candidate => Object.hasOwn(locked, 'node_modules/' + candidate)) ?? candidates[0]);
        }
    };
    for (const name of Object.keys(options.libraries).sort()) {
        dependencyName(name);
        visit(name);
    }
    return createHash('sha256').update(stable({ libraries: options.libraries,
        rows: [...rows].sort(([a], [b]) => a.localeCompare(b)) })).digest('hex');
}
function npmCli() {
    const configured = process.env.NEXTTAVERN_NPM_CLI;
    const adjacent = path.dirname(process.execPath);
    const candidates = configured ? [configured] : [
        path.join(adjacent, 'node_modules/npm/bin/npm-cli.js'),
        path.join(adjacent, '../lib/node_modules/npm/bin/npm-cli.js'),
    ];
    const selected = candidates.find(file => path.isAbsolute(file) && fs.existsSync(file));
    if (!selected)
        throw Error('Set NEXTTAVERN_NPM_CLI to an existing npm JavaScript CLI');
    return selected;
}
function publishedFiles(sources) {
    if (!sources.length)
        return [];
    // npm pack --dry-run still creates, compresses and inspects every tarball.
    // One worker runs its official file-list step while this API stays synchronous.
    const output = execFileSync(process.execPath, [fileURLToPath(import.meta.url), '--npm-published-files', npmCli()], {
        input: JSON.stringify(sources), encoding: 'utf8', timeout: 120_000, maxBuffer: 16 * 1024 * 1024,
        stdio: ['pipe', 'pipe', 'pipe'],
    });
    // packlist can retain a root ./ on explicit files, while npm's tar receipt
    // removes it. Normalize that prefix before applying the contained-path gate.
    return JSON.parse(output).map(row => ({ ...row,
        files: [...new Set(row.files.map(file => relativeFile(slash(file).replace(/^\.\//, ''))))].sort() }));
}
function excludesPlatform(entry) {
    const excluded = (values, current) => {
        if (!Array.isArray(values) || !values.length || values.some(value => typeof value !== 'string'))
            return false;
        const positive = values.filter(value => !value.startsWith('!'));
        return values.includes('!' + current) || (positive.length > 0 && !positive.includes(current) && !positive.includes('any'));
    };
    return excluded(entry.os, process.platform) || excluded(entry.cpu, process.arch);
}
function declaredEntries(metadata) {
    const exact = new Set();
    const patterns = [];
    const collect = (value) => {
        if (typeof value === 'string') {
            const target = value.replace(/^\.\//, '');
            if (target.includes('*')) {
                const parts = target.split('*').map(part => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
                patterns.push(new RegExp('^' + parts.join('.*') + '$'));
            }
            else
                exact.add(target);
        }
        else if (value !== null && typeof value === 'object') {
            for (const child of Object.values(value))
                collect(child);
        }
    };
    for (const value of [metadata.main, metadata.module, metadata.types, metadata.typings,
        metadata.exports, metadata.bin])
        collect(value);
    return (file) => exact.has(file) || patterns.some(pattern => pattern.test(file));
}
// Test suites and editor snapshots can appear alongside compiled outputs.
// Limit release notes to the package root. Declared entries and notices win.
const DEVELOPMENT_DIRECTORY = /(?:^|\/)(?:tests?|browser-test|system-test|__tests__|__mocks__|benchmarks|examples?|\.history)\//;
const DEVELOPMENT_FILE = /^(?:CHANGELOG|HISTORY)\.md$|\.(?:test|spec|bench)\.(?:d\.)?[cm]?[jt]sx?$|\.tsbuildinfo$/;
export function bundledLibraryFilePolicy(metadata, runtimeFiles) {
    let isEntry;
    const omitSource = runtimeFiles?.omitSourceTrees.includes(metadata.name);
    function mandatory(file) {
        return file === 'package.json' || LICENSE.test(path.posix.basename(file)) || (isEntry ??= declaredEntries(metadata))(file);
    }
    function omit(file) {
        const drop = DEVELOPMENT_DIRECTORY.test(file) || DEVELOPMENT_FILE.test(file)
            || (runtimeFiles?.omitSourceMaps && /\.[cm]?[jt]s\.map$/.test(file))
            || (omitSource && file.startsWith('src/'));
        return drop && !mandatory(file);
    }
    return { mandatory, omit };
}
/** Only the direct ESM import/default export map is packed. One graph is
 * required for package-level state shared by different public entries. */
function bundlePublishedEsModules(item, lockFile, lock, admit) {
    const metadata = item.metadata;
    const unsupported = () => Error('Unsupported bundled ESM exports: ' + item.relative);
    if (metadata.type !== 'module' || !metadata.exports || typeof metadata.exports !== 'object'
        || Array.isArray(metadata.exports) || metadata.bin !== undefined || !Object.hasOwn(metadata.exports, '.')) {
        throw unsupported();
    }
    const entries = new Set();
    for (const [name, conditions] of Object.entries(metadata.exports)) {
        if ((name !== '.' && !name.startsWith('./')) || name.includes('*') || !conditions
            || typeof conditions !== 'object' || Object.keys(conditions).length !== 2
            || !('import' in conditions) || !('default' in conditions)
            || typeof conditions.import !== 'string' || conditions.default !== conditions.import
            || !conditions.import.startsWith('./') || !conditions.import.endsWith('.mjs') || conditions.import.includes('*')) {
            throw unsupported();
        }
        entries.add(relativeFile(conditions.import.slice(2)));
    }
    if ([metadata.main, metadata.module].some(file => file && !entries.has(file.replace(/^\.\//, '')))) {
        throw unsupported();
    }
    const original = new Map(item.files.map(file => [file.path, file]));
    for (const entry of entries) {
        if (!original.has(entry))
            throw Error('Bundled ESM entry was not admitted: ' + item.relative + '/' + entry);
    }
    const esbuild = createRequire(lockFile)('esbuild');
    if (esbuild.version !== '0.24.2' || lock.packages?.['node_modules/esbuild']?.version !== esbuild.version) {
        throw Error('Bundled ESM compiler differs from its pinned lock');
    }
    const outdir = path.join(item.source, '_nexttavern_esm_output');
    const bundle = esbuild.buildSync({
        absWorkingDir: item.source, entryPoints: [...entries].map(file => './' + file), outbase: item.source, outdir,
        bundle: true, splitting: true, format: 'esm', platform: 'neutral', packages: 'external',
        write: false, metafile: true, tsconfigRaw: { compilerOptions: {} },
        minifyWhitespace: true, legalComments: 'none',
        outExtension: { '.js': '.mjs' }, chunkNames: '_chunks/[name]-[hash]',
        logOverride: { 'unsupported-dynamic-import': 'error', 'unsupported-require-call': 'error' },
    });
    if (Object.values(bundle.metafile.outputs).some(output => output.imports.some(edge => edge.external))) {
        throw Error('Bundled ESM graph has an external import: ' + item.relative);
    }
    for (const source of Object.keys(bundle.metafile.inputs)) {
        const file = relativeFile(slash(source));
        if (!file.endsWith('.mjs') || !original.delete(file)) {
            throw Error('Bundled ESM input was not admitted: ' + item.relative + '/' + file);
        }
    }
    for (const output of bundle.outputFiles) {
        const file = relativeFile(slash(path.relative(outdir, output.path)));
        const bytes = Buffer.from(output.contents);
        if (original.has(file) || !admit(file, bytes)) {
            throw Error('Bundled ESM output was not admitted: ' + item.relative + '/' + file);
        }
        original.set(file, { path: file, bytes, sha256: digest(bytes) });
    }
    for (const entry of entries) {
        if (!original.has(entry))
            throw Error('Bundled ESM output lost its entry path: ' + item.relative + '/' + entry);
    }
    return [...original.values()].sort((left, right) => left.path < right.path ? -1 : left.path > right.path ? 1 : 0);
}
/**
 * All graph/file/target checks finish before copying. The caller owns candidate
 * cleanup if a filesystem write fails; source and lock are never modified.
 * No LLM calls, network requests, dependency installs or lifecycle scripts.
 */
export function materializeBundledLibraries(options) {
    const libraryRoot = fs.realpathSync(options.libraryRoot);
    const moduleRoot = outputRoot(options.moduleRoot);
    if (moduleRoot === libraryRoot || moduleRoot.startsWith(libraryRoot + path.sep)
        || libraryRoot.startsWith(moduleRoot + path.sep))
        throw Error('Bundled source and output must not overlap');
    const lockFile = fs.realpathSync(options.lockFile);
    const inputKey = JSON.stringify([libraryRoot, lockFile]);
    const previousInputs = options.context?.inputs.get(inputKey);
    const inputs = previousInputs ?? { lock: read(lockFile), packages: new Map() };
    if (!previousInputs)
        options.context?.inputs.set(inputKey, inputs);
    const lock = inputs.lock;
    if (lock.lockfileVersion !== 3 || !lock.packages)
        throw Error('Bundled libraries require an npm v3 package lock');
    const locked = lock.packages;
    // npm already depends on semver. Use that CLI's own resolver, matching the
    // publisher's range semantics without adding a public build-tools dependency.
    const semver = createRequire(npmCli())('semver');
    const planned = new Map();
    const lockKey = (source) => 'node_modules/' + slash(path.relative(libraryRoot, source));
    const validateLock = (key, name, range) => {
        const row = locked[key];
        if (!row || row.link || !row.version || !row.resolved || !row.integrity) {
            throw Error('Missing or non-registry bundled library lock row: ' + key);
        }
        let resolved;
        try {
            resolved = new URL(row.resolved);
        }
        catch {
            throw Error('Invalid bundled library lock source: ' + name);
        }
        if (resolved.protocol !== 'https:' || resolved.username || resolved.password
            || !/^sha(?:256|384|512)-[A-Za-z0-9+/=]+$/.test(row.integrity)) {
            throw Error('Invalid bundled library lock source: ' + name);
        }
        if (!semver.valid(row.version) || !semver.validRange(range) || !semver.satisfies(row.version, range)) {
            throw Error('Bundled library version differs from lock or requirement: ' + name);
        }
        return row;
    };
    const validate = (source, name, range) => {
        const row = validateLock(lockKey(source), name, range);
        const previous = inputs.packages.get(source);
        const metadataBytes = previous?.metadataBytes ?? fs.readFileSync(contained(source, 'package.json'));
        const metadata = previous?.metadata ?? JSON.parse(metadataBytes.toString('utf8'));
        if (metadata.name !== (row.name ?? name) || metadata.version !== row.version) {
            throw Error('Bundled library version differs from manifest, lock or requirement: ' + name);
        }
        if (!previous) {
            for (const key of ['dependencies', 'optionalDependencies', 'peerDependencies', 'peerDependenciesMeta', 'os', 'cpu']) {
                if (stable(metadata[key] ?? (key === 'os' || key === 'cpu' ? [] : {}))
                    !== stable(row[key] ?? (key === 'os' || key === 'cpu' ? [] : {}))) {
                    throw Error('Bundled library source metadata differs from lock: ' + name + '.' + key);
                }
            }
            inputs.packages.set(source, { metadata, metadataBytes, files: new Map(), admitted: new Map() });
        }
        return metadata;
    };
    const locations = (owner, name) => dependencyLocations(slash(path.relative(libraryRoot, owner)), name);
    const visit = (source, name, range) => {
        dependencyName(name);
        // Validate every incoming constraint even for an already-seen cycle node.
        // Its metadata/lock identity was admitted on the first incoming edge.
        const previous = planned.get(source);
        if (previous) {
            if (previous.name !== name || !semver.validRange(range)
                || !semver.satisfies(previous.metadata.version, range)) {
                throw Error('Bundled library version differs from lock or requirement: ' + name);
            }
            return;
        }
        const metadata = validate(source, name, range);
        const relative = slash(path.relative(libraryRoot, source));
        planned.set(source, { source, relative, name, metadata, files: [] });
        const follow = (dependency, requirement, kind) => {
            dependencyName(dependency);
            if (typeof requirement !== 'string' || !semver.validRange(requirement)) {
                throw Error('Unsupported bundled library requirement: ' + name + ' -> ' + dependency);
            }
            if (kind === 'optional-peer' && options.runtimeFiles?.omitOptionalPeers?.some(edge => edge.package === metadata.name && edge.peer === dependency))
                return;
            const candidates = locations(source, dependency);
            for (const candidate of candidates) {
                const directory = contained(libraryRoot, candidate);
                if (fs.existsSync(directory)) {
                    visit(directory, dependency, requirement);
                    return;
                }
            }
            if (kind === 'optional-peer')
                return;
            const missingKey = candidates.map(candidate => 'node_modules/' + candidate).find(key => locked[key]);
            const missing = missingKey ? locked[missingKey] : undefined;
            if (kind === 'optional' && missing?.optional === true && excludesPlatform(missing)) {
                validateLock(missingKey, dependency, requirement);
                return;
            }
            throw Error('Missing bundled library dependency: ' + name + ' -> ' + dependency);
        };
        const optional = metadata.optionalDependencies ?? {};
        for (const [dependency, requirement] of Object.entries(metadata.dependencies ?? {})) {
            if (!Object.hasOwn(optional, dependency))
                follow(dependency, requirement, 'required');
        }
        for (const [dependency, requirement] of Object.entries(optional))
            follow(dependency, requirement, 'optional');
        for (const [dependency, requirement] of Object.entries(metadata.peerDependencies ?? {})) {
            follow(dependency, requirement, metadata.peerDependenciesMeta?.[dependency]?.optional === true ? 'optional-peer' : 'required');
        }
    };
    for (const [name, version] of Object.entries(options.libraries).sort(([a], [b]) => a.localeCompare(b))) {
        dependencyName(name);
        if (semver.valid(version) !== version)
            throw Error('Bundled root library must have an exact version: ' + name);
        visit(contained(libraryRoot, name), name, version);
    }
    const bundledChild = (owner, file) => {
        const parts = file.split('/');
        let cursor = owner.source;
        let offset = 0;
        while (parts[offset] === 'node_modules') {
            offset += 1;
            const first = parts[offset++];
            if (!first)
                throw Error('Invalid npm bundled child path: ' + file);
            const name = first.startsWith('@') ? first + '/' + parts[offset++] : first;
            dependencyName(name);
            const found = locations(cursor, name).map(candidate => contained(libraryRoot, candidate))
                .find(candidate => fs.existsSync(candidate));
            if (!found || !planned.has(found)) {
                throw Error('npm bundled child is outside the locked runtime closure: ' + owner.relative + '/' + file);
            }
            cursor = found;
        }
        const childFile = relativeFile(parts.slice(offset).join('/'));
        if (!fs.lstatSync(contained(cursor, childFile), { throwIfNoEntry: false })?.isFile()) {
            throw Error('npm bundled child file differs from source placement: ' + file);
        }
        // This child's own npm file list and admission gate generate its separate
        // receipt. Never count the same nested bytes in the parent's file list.
    };
    // Nested placements always stay private to their owner. Receipts describe
    // physical output only, even when an optional peer resolves at the root.
    const packages = [...planned.values()].filter(item => item.relative !== item.name || !options.shared?.(item.name, item.metadata.version));
    const unpublished = packages.filter(item => !inputs.packages.get(item.source).published);
    const fileLists = publishedFiles(unpublished.map(item => item.source));
    for (const [index, item] of unpublished.entries())
        inputs.packages.get(item.source).published = fileLists[index];
    for (const item of packages) {
        const input = inputs.packages.get(item.source), published = input.published;
        const runtimeFiles = options.runtimeFiles;
        const policy = bundledLibraryFilePolicy(item.metadata, runtimeFiles);
        let admissions = input.admitted.get(options.admit);
        if (!admissions)
            input.admitted.set(options.admit, admissions = new Map());
        const files = [];
        for (const file of published.files) {
            // Child placement belongs to this graph even when bytes are shared.
            if (file.startsWith('node_modules/')) {
                bundledChild(item, file);
                continue;
            }
            // Project before reading bytes. A later full closure can still request
            // a skipped file, so only actual admission decisions are shared.
            if (runtimeFiles && policy.omit(file))
                continue;
            const previous = admissions.get(file);
            if (previous !== undefined) {
                if (previous)
                    files.push(previous);
                continue;
            }
            let original = input.files.get(file);
            if (!original) {
                const from = contained(item.source, file);
                if (!fs.lstatSync(from).isFile())
                    throw Error('Bundled published file is not regular: ' + item.relative + '/' + file);
                let bytes = file === 'package.json' ? input.metadataBytes : fs.readFileSync(from);
                if (file === 'package.json' && typeof item.metadata.bin === 'string') {
                    // Normalize before caching, hashing or admission: pnpm needs npm's
                    // bin map, while lock identity still uses the original metadata.
                    bytes = Buffer.from(JSON.stringify({ ...input.metadata, bin: published.normalizedBin }, null, 2) + '\n');
                }
                original = { bytes };
                input.files.set(file, original);
            }
            if (!options.admit(file, original.bytes)) {
                if (policy.mandatory(file))
                    throw Error('Bundled mandatory file rejected: ' + item.relative + '/' + file);
                admissions.set(file, null);
                continue;
            }
            const admitted = { path: file, bytes: original.bytes, sha256: original.sha256 ??= digest(original.bytes) };
            admissions.set(file, admitted);
            files.push(admitted);
        }
        item.files = files;
        if (runtimeFiles?.bundleEsModules?.includes(item.metadata.name)) {
            item.files = bundlePublishedEsModules(item, lockFile, lock, options.admit);
        }
        if (!item.files.some(file => file.path === 'package.json'))
            throw Error('Bundled package metadata was not published: ' + item.relative);
        const target = contained(moduleRoot, item.relative);
        for (const file of item.files) {
            const destination = contained(target, file.path);
            if (fs.existsSync(destination) && (!fs.lstatSync(destination).isFile()
                || !fs.readFileSync(destination).equals(file.bytes)))
                throw Error('Bundled library output conflict: ' + item.relative + '/' + file.path);
        }
    }
    for (const item of packages) {
        const target = contained(moduleRoot, item.relative);
        for (const file of item.files) {
            const destination = contained(target, file.path);
            fs.mkdirSync(path.dirname(destination), { recursive: true });
            fs.writeFileSync(destination, file.bytes);
        }
    }
    return { packages: packages.sort((a, b) => a.relative.localeCompare(b.relative)).map(item => ({
            name: item.metadata.name, version: item.metadata.version, path: item.relative,
            files: item.files.map(({ path: file, sha256 }) => ({ path: file, sha256 })),
        })) };
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
    && process.argv[2] === '--npm-published-files') {
    const requireNpm = createRequire(process.argv[3]);
    const Arborist = requireNpm('@npmcli/arborist');
    const packlist = requireNpm('npm-packlist');
    const sources = JSON.parse(fs.readFileSync(0, 'utf8'));
    const files = [];
    for (const source of sources) {
        // Match pacote's directory fetcher before tar creation. A direct package
        // pack has no workspace selection, so prefix has no ignore-rule effect.
        const tree = await new Arborist({ path: source }).loadActual();
        files.push({ files: await packlist(tree, { path: source }),
            ...(tree.package.bin === undefined ? {} : { normalizedBin: tree.package.bin }) });
    }
    process.stdout.write(JSON.stringify(files));
}
