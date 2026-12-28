// Generated from runtime/alpha3/src/operations/quality-projection.mts; edit the TypeScript source.
import path from 'node:path';
// The registry owns selection; the existing source manifest owns every path.
// No second hand-maintained public suite list or source/output mapping lives here.
export function projectChecks(plan, registry) {
    const paths = new Map();
    const aliases = new Map();
    const deliver = (artifact, target) => {
        if (!paths.has(artifact))
            paths.set(artifact, target);
        else if (paths.get(artifact) !== target) {
            if (!aliases.has(artifact))
                aliases.set(artifact, new Set());
            aliases.get(artifact).add(target);
        }
    };
    for (const artifact of plan.artifacts)
        if (artifact.public?.path)
            paths.set(artifact.id, artifact.public.path);
    for (const delivery of plan.deliveries) {
        const base = plan.publicRelease.layoutPaths[delivery.layout];
        if (base === undefined)
            continue;
        const target = path.posix.join(base, delivery.path);
        deliver(delivery.artifact, target);
    }
    // Resource copies retain the canonical artifact's feature owner. The same
    // package resources drive the public writer; do not invent another file list.
    for (const package_ of plan.product?.packages ?? []) {
        const metadata = paths.get(package_.packageArtifact);
        if (!metadata)
            continue;
        for (const resource of package_.resources ?? [])
            deliver(resource.artifact, path.posix.join(path.posix.dirname(metadata), resource.path));
    }
    for (const test of plan.publicRelease.publicTests)
        paths.set(test.artifact, test.path);
    // Locked browser inputs are reconstructed by npm ci, not copied into public
    // source control. Keep their exact byte pins and package-relative locations.
    for (const directory of plan.typeScript?.declarationPackages ?? []) {
        const metadata = plan.artifacts.find(artifact => artifact.source === directory + '/package.json');
        const target = metadata && paths.get(metadata.id);
        if (!target)
            throw Error('Public check missing declaration package: ' + directory);
        for (const artifact of plan.artifacts)
            if (artifact.sha256 && artifact.source.startsWith(directory + '/node_modules/')) {
                paths.set(artifact.id, path.posix.dirname(target) + artifact.source.slice(directory.length));
            }
    }
    const sourcePaths = new Map();
    for (const artifact of plan.artifacts)
        if (paths.has(artifact.id) && !sourcePaths.has(artifact.source)) {
            sourcePaths.set(artifact.source, paths.get(artifact.id));
        }
    const mapping = {
        artifacts: plan.artifacts.filter(artifact => paths.has(artifact.id)).map(artifact => ({
            id: artifact.id, source: paths.get(artifact.id), ...(artifact.sha256 ? { sha256: artifact.sha256 } : {}),
            ...(aliases.has(artifact.id) ? { aliases: [...aliases.get(artifact.id)] } : {}),
        })),
        builds: plan.builds.filter(build => paths.has(build.artifact) && sourcePaths.has(build.entry)).map(build => ({
            ...build, entry: sourcePaths.get(build.entry),
            builder: build.kind === 'typescript-module' ? 'tools/build-modules.mjs' : sourcePaths.get(build.builder),
            inputs: build.inputs.map(input => sourcePaths.get(input)).filter((input) => !!input),
        })),
        typeScript: { config: 'build-tools/tsconfig.json', checker: 'tools/build-modules.mjs',
            declarationPackages: (plan.typeScript?.declarationPackages ?? []).map(directory => {
                const target = sourcePaths.get(directory + '/package.json');
                if (!target)
                    throw Error('Public check missing declaration package: ' + directory);
                return path.posix.dirname(target);
            }) },
    };
    mapping.artifacts.push({ id: 'quality-registry', source: 'tools/check-registry.json' }, { id: 'quality-public-map', source: 'tools/check-map.json' }, { id: 'quality-public-build-map', source: 'tools/build-map.json' }, { id: 'quality-source-provenance', source: 'SOURCE-PROVENANCE.json' });
    const tasks = registry.tasks.filter(task => {
        const unsupported = task.requires?.includes('maintenance') || (task.artifact && !paths.has(task.artifact));
        return !unsupported && !task.unavailable;
    }).map(task => ({ ...task, inputs: task.inputs?.filter(id => paths.has(id)) }));
    // A public task cannot consume a prerequisite omitted from this delivery.
    // Remove dependent tasks too, rather than publishing dangling task IDs.
    let available = new Set(tasks.map(task => task.id));
    while (true) {
        const next = new Set(tasks.filter(task => available.has(task.id)
            && (task.depends ?? []).every(id => available.has(id))).map(task => task.id));
        if (next.size === available.size)
            break;
        available = next;
    }
    const modules = registry.modules.map(module => ({ ...module, patterns: [...new Set(module.patterns.flatMap(pattern => {
                if (!pattern.includes('/'))
                    return [pattern];
                const expression = new RegExp('^' + pattern.split('*')
                    .map(part => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$');
                return [...sourcePaths].filter(([source]) => expression.test(source)).map(([source, target]) => {
                    // Preserve directory globs when projection only relocates their prefix.
                    // Individual aliases remain exact paths when their layout really differs.
                    if (pattern.endsWith('*') && pattern.indexOf('*') === pattern.length - 1) {
                        const suffix = source.slice(pattern.length - 1);
                        // A target at the package root has no common directory prefix.
                        // Turning that case into '*' would assign every feature to this module.
                        if (suffix && target.length > suffix.length && target.endsWith(suffix))
                            return target.slice(0, -suffix.length) + '*';
                    }
                    return target;
                });
            }))] }));
    return { registry: { ...registry, modules, tasks: tasks.filter(task => available.has(task.id)) }, mapping };
}
