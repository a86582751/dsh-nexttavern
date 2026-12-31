// Generated from runtime/alpha3/src/operations/quality-actions.mts; edit the TypeScript source.
var __rewriteRelativeImportExtension = (this && this.__rewriteRelativeImportExtension) || function (path, preserveJsx) {
    if (typeof path === "string" && /^\.\.?\//.test(path)) {
        return path.replace(/\.(tsx)$|((?:\.d)?)((?:\.[^./]+?)?)\.([cm]?)ts$/i, function (m, tsx, d, ext, cm) {
            return tsx ? preserveJsx ? ".jsx" : ".js" : d && (!ext || !cm) ? m : (d + ext + "." + cm.toLowerCase() + "js");
        });
    }
    return path;
};
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { artifactFile } from './quality-context.mjs';
import { runProcess } from './quality-process.mjs';
import { resolvePython, requirePwsh } from './tool-resolution.mjs';
const passed = () => ({ status: 0, timedOut: false, interrupted: false });
// Skills and release guides can live in a different directory after projection.
// Resolve only missing relative links, using the writer's actual checkout exclusions.
async function publishedLinks(context) {
    const producer = artifactFile(context, 'inventory-release-public-package-projection-mjs');
    const { publicSourceTargets } = await import(__rewriteRelativeImportExtension(pathToFileURL(producer).href));
    const origins = new Map(), sources = new Map();
    for (const { target, inputs } of publicSourceTargets(context.mapping)) {
        sources.set(target, inputs);
        for (const source of inputs) {
            if (!/\.(md|txt)$/.test(source))
                continue;
            const paths = origins.get(source);
            if (paths)
                paths.push(target);
            else
                origins.set(source, [target]);
        }
    }
    return (relative, link) => origins.get(relative)?.some(origin => sources.get(path.posix.join(path.posix.dirname(origin), link))?.every(file => fs.existsSync(path.join(context.root, file))));
}
async function checkDocumentation(context, files) {
    let published;
    let external = 0;
    for (const relative of files.filter(file => /\.(md|txt)$/.test(file))) {
        const file = path.join(context.root, relative);
        if (!fs.existsSync(file))
            continue; // deleted files have no outgoing links
        const lines = fs.readFileSync(file, 'utf8').split('\n');
        for (const local of documentLinks(lines)) {
            const archive = /^(?:docs\/archive|manifests)\//.test(relative);
            const drive = /^[a-z]:[\\/]/i.test(local);
            if (context.audience === 'maintenance' &&
                ((archive && (drive || /(?:^|\/)(?:local|artifacts)\//.test(local))) || (drive && relative === 'AGENTS.md'))) {
                external++;
                continue;
            }
            if (!drive && fs.existsSync(path.resolve(path.dirname(file), local)))
                continue;
            if (context.audience === 'maintenance' && !drive) {
                if (relative.startsWith('docs/references/') && relative.includes('/upstream/')) {
                    external++;
                    continue;
                }
                if (context.artifactPaths.has('inventory-release-public-package-projection-mjs')) {
                    published ??= await publishedLinks(context);
                    if (published(relative, local))
                        continue;
                }
            }
            throw Error('Broken local link: ' + relative + ' -> ' + local);
        }
        const wide = lines.filter(line => line.length > 160).length;
        if (wide)
            console.log('review signal: ' + relative + ' has ' + wide + ' long lines; review content and structure manually');
    }
    if (external)
        console.log('NOT RUN: ' + external + ' links in pinned excerpts or outside the checkout');
    return passed();
}
// A fenced snapshot quotes old relative links in their original directory.
// Inline code in examples is not a link in the containing document either.
function* documentLinks(lines) {
    let fence = '';
    for (const line of lines) {
        const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
        if (fence) {
            if (marker?.startsWith(fence) && line.trim() === marker)
                fence = '';
            continue;
        }
        if (marker && (marker[0] === '~' || !line.trimStart().slice(marker.length).includes('`'))) {
            fence = marker;
            continue;
        }
        if (!line.includes(']('))
            continue;
        const prose = line.replace(/(`+).*?\1/g, '');
        for (const match of prose.matchAll(/\]\(\s*(?:<([^>]+)>|([^\s)]+))(?:\s+["'][^"']*["'])?\s*\)/g)) {
            const target = (match[1] ?? match[2]).split('#')[0];
            if (target && !/^(?:https?:|mailto:|app:|codex:)/.test(target))
                yield decodeURIComponent(target);
        }
    }
}
export async function executeTask(context, plan, task, options) {
    const env = { ...process.env, TEMP: options.temporary, TMP: options.temporary,
        TMPDIR: options.temporary, DSH_TEST_TMPDIR: options.temporary, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' };
    const run = (command, args) => runProcess(command, args, {
        cwd: context.root, env, signal: options.signal, timeoutMs: task.timeoutMs ?? 180_000,
    });
    const node = (file, args = []) => run(process.execPath, [file, ...args]);
    const request = plan.request;
    const mapped = (suffix) => {
        const artifact = context.mapping.artifacts.find(item => item.source.endsWith(suffix));
        if (!artifact)
            throw Error('Not available in this package: ' + suffix);
        return artifactFile(context, artifact.id);
    };
    if (task.action === 'test' || task.action === 'inventory') {
        const file = artifactFile(context, task.artifact);
        return file.endsWith('.py') ? run(resolvePython(), [file, ...(task.args ?? [])])
            : run(process.execPath, [...task.nodeArgs ?? [], file, ...task.args ?? []]);
    }
    if (task.action === 'types' || task.action === 'generated') {
        const file = context.audience === 'public' ? path.join(context.root, 'tools/build-modules.mjs')
            : path.join(context.root, context.mapping.typeScript.checker);
        return node(file, [task.action === 'types' ? '--types' : '--check']);
    }
    if (task.action === 'development') {
        const producer = await import(__rewriteRelativeImportExtension(pathToFileURL(artifactFile(context, 'development-package')).href));
        const built = await producer.buildDevelopmentPackage({ root: context.root,
            out: path.resolve(context.root, request.output),
            ...(request.inputs ? { inputs: path.resolve(context.root, request.inputs) } : {}) });
        const development = { ...built, updated: built.updated.length, removed: built.removed.length };
        console.log(JSON.stringify(development));
        return { ...passed(), development };
    }
    const buildTools = context.audience === 'maintenance' ? 'runtime/alpha3/build-tools' : 'build-tools';
    const require = createRequire(path.join(context.root, buildTools, 'package.json'));
    if (task.action === 'syntax') {
        const ts = require('typescript');
        for (const relative of (plan.syntaxFiles ?? plan.files).filter(file => !/\.(?:md|txt)$/.test(file))) {
            const file = path.join(context.root, relative);
            if (!fs.existsSync(file))
                throw Error('Cannot syntax-check missing/deleted file: ' + relative);
            const text = fs.readFileSync(file, 'utf8');
            if (/\.(?:[cm]?ts|tsx)$/.test(file)) {
                const parsed = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
                if (parsed.parseDiagnostics.length)
                    throw Error(ts.formatDiagnostics(parsed.parseDiagnostics, {
                        getCurrentDirectory: () => context.root, getCanonicalFileName: file => file, getNewLine: () => '\n',
                    }));
            }
            else if (/\.[cm]?js$/.test(file)) {
                const result = await node('--check', [file]);
                if (result.status)
                    return result;
            }
            else if (file.endsWith('.json'))
                JSON.parse(text);
            else if (/\.ya?ml$/.test(file))
                require('yaml').parse(text);
            else if (file.endsWith('.py')) {
                const result = await run(resolvePython(), ['-c',
                    "import ast,pathlib,sys; ast.parse(pathlib.Path(sys.argv[1]).read_text(encoding='utf-8-sig'))", file]);
                if (result.status)
                    return result;
            }
            else if (file.endsWith('.ps1')) {
                env.NEXTTAVERN_SYNTAX_FILE = file;
                const result = await run(requirePwsh(), ['-NoLogo', '-NoProfile', '-Command',
                    '$tokens=$null; $errors=$null; [void][System.Management.Automation.Language.Parser]::ParseFile($env:NEXTTAVERN_SYNTAX_FILE, [ref]$tokens, [ref]$errors); if ($errors.Count) { $errors | Out-String | Write-Error; exit 1 }']);
                if (result.status)
                    return result;
            }
            else
                throw Error('No syntax checker for ' + relative + '; choose its feature checks');
        }
        return passed();
    }
    if (task.action === 'docs')
        return checkDocumentation(context, plan.files);
    if (task.action === 'bundle') {
        // Unkinded recipes use the browser builder; TypeScript uses its own owner.
        const recipes = context.mapping.builds.filter(build => build.kind === undefined
            && (!task.artifact || build.artifact === task.artifact));
        if (!recipes.length)
            throw Error('No browser bundle mapping');
        for (const recipe of recipes) {
            const output = path.join(options.temporary, recipe.id + '.js');
            const moduleId = recipe.browser?.moduleId ?? (context.audience === 'public'
                ? JSON.parse(fs.readFileSync(path.join(context.root, 'package.json'), 'utf8')).name : 'dsh-roleplay-ui');
            const args = [path.join(context.root, recipe.entry), output, moduleId];
            if (recipe.browser)
                args.push('--recipe', recipe.id);
            const result = await node(path.join(context.root, recipe.builder), args);
            if (result.status)
                return result;
            const expected = fs.readFileSync(artifactFile(context, recipe.artifact), 'utf8').replaceAll('\r\n', '\n');
            if (fs.readFileSync(output, 'utf8').replaceAll('\r\n', '\n') !== expected) {
                throw Error('Stale browser bundle ' + recipe.id + '; run the documented bundle build explicitly');
            }
        }
        return passed();
    }
    if (task.action === 'candidate') {
        const args = ['--out', path.resolve(context.root, request.output), '--skip-installers'];
        if (request.refreshFrom)
            args.push('--refresh-from', path.resolve(context.root, request.refreshFrom));
        if (request.inputs)
            args.push('--inputs', path.resolve(context.root, request.inputs));
        // `private` is the maintainer's own deployment build: it keeps the first
        // preset section's content policy text that a published package must not
        // carry. Public stays the default so no other caller can select it by accident.
        if (request.foundation)
            args.push('--foundation', request.foundation);
        return node(mapped('release/build-public-from-pins.mjs'), args);
    }
    if (task.action === 'archive' || task.action === 'install') {
        const bundle = path.resolve(context.root, request.bundle);
        const args = ['--bundle', bundle];
        if (fs.existsSync(path.join(bundle, 'package/provenance.json')))
            args.push('--public');
        if (task.action === 'install' && request.upgradeFrom) {
            if (!request.upgradeSha256)
                throw Error('--upgrade-from requires --upgrade-sha256');
            args.push('--upgrade-from', path.resolve(context.root, request.upgradeFrom), '--upgrade-sha256', request.upgradeSha256);
        }
        return node(mapped(task.action === 'archive' ? 'release/verify-release.mjs' : 'release/verify-install.mjs'), args);
    }
    if (task.action === 'installer') {
        const windows = task.id.endsWith('windows');
        const args = [...(windows ? ['--out'] : []), path.resolve(context.root, request.output), '--candidate-bundle', path.resolve(context.root, request.bundle)];
        if (windows)
            args.push('--native');
        return node(mapped(windows ? 'release/build-windows-setup.mjs' : 'release/build-linux-setup.mjs'), args);
    }
    if (task.action === 'harness')
        return node(artifactFile(context, task.artifact), [path.resolve(context.root, request.bundle)]);
    throw Error('Unsupported check action: ' + task.action);
}
