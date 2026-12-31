// Generated from runtime/alpha3/src/core/tavern-template-ejs-runtime-worker.mts; edit the TypeScript source.
var __rewriteRelativeImportExtension = (this && this.__rewriteRelativeImportExtension) || function (path, preserveJsx) {
    if (typeof path === "string" && /^\.\.?\//.test(path)) {
        return path.replace(/\.(tsx)$|((?:\.d)?)((?:\.[^./]+?)?)\.([cm]?)ts$/i, function (m, tsx, d, ext, cm) {
            return tsx ? preserveJsx ? ".jsx" : ".js" : d && (!ext || !cm) ? m : (d + ext + "." + cm.toLowerCase() + "js");
        });
    }
    return path;
};
import { parentPort, workerData, receiveMessageOnPort } from 'node:worker_threads';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { startTavernEjsWorkerProgram } from './tavern-template-ejs-replay.mjs';
import { evaluateCommunityProfileModuleV1, evaluateCommunityPresetConditionsV1 } from './community-preset-profile-runtime.mjs';
// One module instance serves isolated runtimes/contexts. The actor processes
// each command synchronously, preserving every resident's live closure cells.
const root = new URL('../', import.meta.url), require = createRequire(new URL('package.json', root));
// Resolve the admitted package's CJS entry, without searching ancestor dependencies.
const compiler = require('./node_modules/ejs');
const core = await import(__rewriteRelativeImportExtension(new URL('node_modules/quickjs-emscripten-core/dist/index.mjs', root).href));
const variant = await import(__rewriteRelativeImportExtension(new URL('node_modules/@jitl/quickjs-wasmfile-release-sync/dist/index.mjs', root).href));
const quickjs = await core.newQuickJSWASMModuleFromVariant(variant.default);
let currentRead;
let parkedMs = 0;
const start = workerData, dependencies = { quickjs, compiler,
    readCaptured: (request) => {
        if (!currentRead)
            throw Error('TEMPLATE_CAPTURED_READ_UNAVAILABLE');
        return currentRead(request);
    }, parkedMs: () => parkedMs,
    // Trusted dependency bytes are read once per actor; each isolated VM loads
    // them only when an executable preset helper needs its real merge semantics.
    lodashGuestSource: readFileSync(require.resolve('nexttavern-mvu-lodash/lodash.min.js'), 'utf8') };
const programs = new Map();
const post = (reply) => start.completionPort.postMessage({
    completedAt: performance.now(), reply,
});
parentPort.on('message', (command) => {
    let ordinal = 0;
    parkedMs = 0;
    function read(request) {
        const sequence = ++ordinal, control = new Int32Array(command.readControl);
        command.readPort.postMessage({ ordinal: sequence, request });
        const started = performance.now();
        for (let completed = Atomics.load(control, 0); completed !== sequence; completed = Atomics.load(control, 0))
            Atomics.wait(control, 0, completed);
        parkedMs += performance.now() - started;
        const response = receiveMessageOnPort(command.readPort)?.message;
        if (!response || response.ordinal !== sequence)
            throw Error('TEMPLATE_CAPTURED_READ_PROTOCOL');
        if (response.kind === 'failed')
            throw Error(response.code);
        return response.result;
    }
    currentRead = read;
    let session = programs.get(command.programId);
    const response = { id: command.id, programId: command.programId };
    try {
        if (command.kind === 'profile-configuration') {
            post({ ...response, kind: 'profile-configuration', output: evaluateCommunityProfileModuleV1(quickjs, command.input) });
        }
        else if (command.kind === 'preset-conditions') {
            post({ ...response, kind: 'preset-conditions', output: evaluateCommunityPresetConditionsV1(quickjs, command.input, () => read({ kind: 'preset-chat' })) });
        }
        else if (command.kind === 'prepare' || command.kind === 'restore') {
            session = startTavernEjsWorkerProgram(dependencies, start.identity, command);
            programs.set(command.programId, session);
            post({ ...response, kind: 'created', creation: session.prepare(), creationReads: session.creationReads() });
        }
        else if (command.kind === 'dispose') {
            session?.dispose();
            programs.delete(command.programId);
            post({ ...response, kind: 'disposed' });
        }
        else {
            if (!session)
                throw Error('TEMPLATE_EJS_PROGRAM_RETIRED');
            if (command.kind === 'checkpoint')
                post({ ...response, kind: 'checkpoint', record: session.record() });
            else {
                const result = session.invoke(command.operationId, command.action, command.capture);
                post({ ...response, kind: 'invoked', output: { result, delta: session.delta(command.operationId) } });
            }
        }
    }
    catch (error) {
        session?.dispose();
        programs.delete(command.programId);
        post({ ...response, kind: 'failed', code: error instanceof Error ? error.message : 'TEMPLATE_EJS_WORKER_FAILED' });
    }
    finally {
        currentRead = undefined;
        command.readPort.close();
    }
});
parentPort.on('close', () => { for (const session of programs.values())
    session.dispose(); programs.clear(); });
post({ id: 0, kind: 'ready' });
