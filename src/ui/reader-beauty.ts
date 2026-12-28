import { renderReaderNarrative, renderReaderNarrativeAsync, projectReaderNarrativeDisplay,
    sanitizeReaderNarrativeHtml } from './reader-rendering.js';
import type { ReaderMvuDisplayScope } from './reader-rendering.js';
import { isMvuDisplayProtocol, isMvuStructuredProtocol, type MvuAcceptedDisplayUpdate, type MvuStructuredProtocol } from '../core/roleplay-mvu-display-facts.js';
import { createReaderMvuDisplayScope,projectPendingReaderUpdates } from '../core/roleplay-reader-narrative-display.js';
import type { ReaderDisplayMessageRef, ReaderDisplayResponse,ReaderDisplayExecution,
    ReaderRenderHtmlRequestV1,ReaderRenderHtmlReplyV1,ReaderRenderPhaseBindingV1 } from '../core/roleplay-reader-display.js';
import { runReaderRegex } from './reader-regex.js';
import type { ReaderRule, SourceTask, FallbackTask, SourceResult, FallbackResult } from './reader-regex.js';
import {prepareStaticAuthorDocument, type AuthorFrameFragment} from './author-runtime.js';
import type {ReaderRegexDocumentRenderFragmentV1}
    from '../core/reader-regex-document-types.mjs';
import type {RoleplayExtensionFailureV1} from '../core/roleplay-extension-types.js';

interface BeautyRendering {
    reportExtensionFailure?(failure:RoleplayExtensionFailureV1):unknown;
    renderAsync?: typeof renderReaderNarrativeAsync;
    renderSync?: typeof renderReaderNarrative;
}

export type FetchReaderDisplay = (sessionId: string, messages: readonly ReaderDisplayMessageRef[]) => Promise<ReaderDisplayResponse>;
export type FetchReaderRenderHtml=(request:ReaderRenderHtmlRequestV1)=>Promise<ReaderRenderHtmlReplyV1>;
export type ReleaseReaderPhase=(binding:ReaderRenderPhaseBindingV1)=>Promise<void>;
interface ReaderDisplayRead {
    readonly sessionId: string;
    readonly read: FetchReaderDisplay;
    readonly renderHtml?:FetchReaderRenderHtml;
    readonly releasePhase?:ReleaseReaderPhase;
    readonly releaseBinding?:(binding:NonNullable<ReaderDisplayExecution['binding']>)=>Promise<void>;
}

export type ReaderBeautyTask = string | {
    readonly text: string;
    readonly canonicalText?:string;
    readonly seq?: number;
    readonly messageId?: string;
    readonly displayUpdate?: MvuAcceptedDisplayUpdate;
    readonly schemaOwned?:boolean;
    readonly displayProtocol?:MvuStructuredProtocol;
};
const rawText = (task: ReaderBeautyTask) => typeof task === 'string' ? task : task.text;
const taskKey = (task: ReaderBeautyTask) => typeof task === 'string' ? JSON.stringify([task])
    : JSON.stringify([task.text,task.canonicalText??null, task.seq, task.messageId, task.displayUpdate ?? null,task.schemaOwned??false, task.displayProtocol??null]);
const displayRef = (task: ReaderBeautyTask): ReaderDisplayMessageRef | undefined =>
    typeof task !== 'string' && Number.isSafeInteger(task.seq) && Number(task.seq) >= 0 && task.messageId
        ? {seq: task.seq!, messageId: task.messageId} : undefined;
const pendingDisplayText = '正在读取显示内容…';
const pendingDisplayHtml = '<p role="status">' + pendingDisplayText + '</p>';

async function acceptedDisplayScope(task: ReaderBeautyTask): Promise<ReaderMvuDisplayScope | undefined> {
    if (typeof task === 'string' || task.text.length > 1_048_576) return;
    const update = task.displayUpdate, canonical = update?.canonical;
    if (!update || update.schemaVersion !== 1 || update.encoding !== 'native-mvu-accepted-display-update-v1'
        || !canonical || !Number.isSafeInteger(canonical.seq) || canonical.seq < 0
        || canonical.seq !== task.seq || !canonical.messageId || canonical.messageId !== task.messageId
        || !/^[a-f0-9]{64}$/.test(canonical.versionSha256) || !/^[a-f0-9]{64}$/.test(canonical.narrativeSha256)
        || !isMvuDisplayProtocol(update.protocol)) return;
    const canonicalText=task.canonicalText??task.text;
    if (!globalThis.crypto?.subtle) return;
    // A state response can lag a Native edit. Bind the displayed body before
    // minting a range; absence/failure keeps the complete original visible.
    const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonicalText));
    const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
    if (hash !== canonical.narrativeSha256) return;
    return createReaderMvuDisplayScope(canonicalText, update.protocol, task.text);
}

/** Committed-text rendering owns its scope, cancellation fence and bounded cache together. */
export function createReaderBeautyCache({
renderAsync = renderReaderNarrativeAsync, renderSync = renderReaderNarrative,
reportExtensionFailure,
}: BeautyRendering = {}) {
    const cache = new Map<string, {html: string;text: string;css?: string;error?: string;compilerError?:string;
        fragments?: readonly AuthorFrameFragment[];
        readerFragments?: readonly ReaderRegexDocumentRenderFragmentV1[];}>();
    type Fallback = {schemaOwned:boolean;protocol?:MvuStructuredProtocol;text:string;html?:string;};
    const fallbackRows = new Map<string,Fallback>();
    let streamFallback: {raw:string;value:Fallback;}|undefined;
    let execution: ReaderDisplayExecution | undefined;
    let executionWindowKey: string | undefined;
    let currentScope = '';
    let cancelActive: (() => void) | undefined;
    let forceRead=false;
    let diagnosticScope='';
    const diagnosticReleases=new Map<string,()=>void>();
    const clearDiagnostics=()=>{for(const release of diagnosticReleases.values())release();diagnosticReleases.clear();};

    function selectScope(scope: string) {
        if (currentScope !== scope) {
            cancelActive?.();
            cache.clear();
            fallbackRows.clear();
            streamFallback=undefined;
            execution = undefined;
            executionWindowKey = undefined;
            currentScope = scope;
            forceRead=false;
        }
    }

    function fallbackFor(task:ReaderBeautyTask):Fallback {
        if(typeof task==='string')return {schemaOwned:false,text:task};
        const {text,schemaOwned=false}=task,committed=displayRef(task)!==undefined;
        const previous=committed?fallbackRows.get(text):streamFallback?.raw===text?streamFallback.value:undefined;
        const protocol=isMvuStructuredProtocol(task.displayUpdate?.protocol)?task.displayUpdate.protocol:task.displayProtocol;
        const value=previous?.schemaOwned===schemaOwned&&previous.protocol===protocol?previous:{schemaOwned,protocol,
            text:schemaOwned?projectPendingReaderUpdates(text,protocol):text};
        if(committed) {
            fallbackRows.delete(text);
            fallbackRows.set(text,value);
            while(fallbackRows.size>500)fallbackRows.delete(fallbackRows.keys().next().value!);
        } else {
            // The active stream replaces its prefix. Reuse its projection within
            // one render without retaining every prefix in the history cache.
            streamFallback={raw:text,value};
        }
        return value;
    }

    function run(scope: string, inputs: readonly ReaderBeautyTask[], rules: ReaderRule[], changed: () => void,
        display?: ReaderDisplayRead) {
        cancelActive?.();
        if(diagnosticScope!==scope){clearDiagnostics();diagnosticScope=scope;}
        // A compiled Reader program owns this complete visible window. Paging
        // must not mix old document plans with a program for only new rows.
        const messages = display ? inputs.flatMap(task => {
            const ref = displayRef(task);
            return ref ? [ref] : [];
        }) : [];
        const windowKey = display && messages.length ? JSON.stringify(messages) : undefined;
        // Leaving this window retires its frame and binding, even if the next
        // read is cancelled. Keep the prose, but recapture on a quick return.
        if (execution && windowKey !== executionWindowKey) {
            execution = undefined;
            executionWindowKey = undefined;
        }
        const retry=forceRead;forceRead=false;
        // With no Source or rules, only the accepted messages can change the
        // Markdown already visible. A single update must not rerun every row.
        const tasks=messages.length||rules.length?inputs:inputs.filter(task=>typeof task!=='string'&&task.displayUpdate);
        if(!tasks.length||(!retry&&windowKey===executionWindowKey&&tasks.every(task=>cache.has(taskKey(task)))))return;
        const controller = new AbortController();
        let preview: ReturnType<typeof setTimeout> | undefined;
        const cancel = () => {
            clearTimeout(preview);
            controller.abort();
        };
        cancelActive = cancel;
        const stale = () => controller.signal.aborted || currentScope !== scope;
        // A worker finishes rows separately, but a refresh lays out the whole
        // page. Let slow batches show progress without repainting every row.
        const publishPreview = () => {
            preview = undefined;
            if (!stale()) changed();
        };
        function runBeautyRegex(task: SourceTask): Promise<SourceResult>;
        function runBeautyRegex(task: FallbackTask): Promise<FallbackResult>;
        function runBeautyRegex(task: SourceTask | FallbackTask): Promise<SourceResult | FallbackResult>;
        function runBeautyRegex(task: SourceTask | FallbackTask): Promise<SourceResult | FallbackResult> {
            if (stale()) throw new Error('cancelled');
            return runReaderRegex(task, controller.signal);
        }

        void (async () => {
            if (stale()) return;
            let response: ReaderDisplayResponse | undefined, displayError: unknown;
            let phase:ReaderRenderPhaseBindingV1|undefined;
            let unclaimedBinding:ReaderDisplayExecution['binding'];
            const completedHtml=new Map<string,{whole?:string;slots:string[]}>();
            async function readAndRender(owner:ReaderDisplayRead):Promise<ReaderDisplayResponse|undefined> {
                // Once dispatched, drain the reply: a Host binding can already
                // exist before the browser receives its handle. The local fence
                // still prevents a discarded reply from reaching the Reader.
                const captured=await owner.read(owner.sessionId,messages);
                phase=captured.phase;
                unclaimedBinding=captured.execution?.binding;
                if(stale())return;
                if(!phase)return captured;
                if(!owner.renderHtml)throw Error('READER_HTML_PHASE_TRANSPORT_UNAVAILABLE');
                const rows:ReaderRenderHtmlRequestV1['rows'][number][]=[];
                for(const row of captured.rows){
                    const task=tasks.find(task=>typeof task!=='string'&&task.seq===row.seq&&task.messageId===row.messageId);
                    if(!task||row.rawText!==(typeof task==='string'?task:task.canonicalText??task.text)) {
                        throw Error('READER_REGEX_TARGET_CHANGED');
                    }
                    const narrative:{fragmentIndex:number|null;html:string}[]=[];
                    if(row.fragments){
                        for(const [fragmentIndex,fragment] of row.fragments.entries())if(fragment.kind==='text') {
                            narrative.push({fragmentIndex,html:await renderAsync(fragment.text,rules,runBeautyRegex)});
                        }
                    }else narrative.push({fragmentIndex:null,html:await renderAsync(row.displayText,rules,runBeautyRegex)});
                    if(stale())return;
                    rows.push({seq:row.seq,messageId:row.messageId,messageVersionSha256:row.messageVersionSha256,narrative});
                }
                const result=await owner.renderHtml({binding:phase,rows});
                // Successful renderHtml consumes the Host phase before it
                // replies. Only an unconfirmed handoff still needs cleanup.
                phase=undefined;
                unclaimedBinding=result.display.execution?.binding;
                if(stale())return;
                for(const [index,row] of captured.rows.entries()){
                    const slots=result.narrative.filter(slot=>slot.row===index),narrativeHtml:string[]=[];
                    let whole:string|undefined;
                    for(const slot of slots){
                        const html=sanitizeReaderNarrativeHtml(slot.html);
                        if(slot.fragmentIndex===null)whole=html;
                        // Worldbook AFTER documents can add final fragments to a whole-row response.
                        // Keep its completed HTML in text-slot order for that final layout.
                        narrativeHtml.push(html);
                    }
                    completedHtml.set(row.seq+':'+row.messageId,{whole,slots:narrativeHtml});
                }
                return result.display;
            }
            try {
            if(display&&messages.length)for(let attempt=0;attempt<2&&!stale();attempt++) {
                try {response=await readAndRender(display);break;}
                catch(error) {
                    const code=error instanceof Error?error.message:undefined;
                    const changed=code==='READER_REGEX_PHASE_CHANGED'||code==='READER_WORLDBOOK_SCOPE_CHANGED'
                        ||code==='READER_REGEX_DOCUMENT_SCOPE_CHANGED'||code==='INPUT_STATE_CAPTURE_CHANGED';
                    if(attempt!==0||stale()||!changed){displayError=error;break;}
                    // A read phase can expire when the turn commits. Its binding cannot be reused.
                    if(phase)await display.releasePhase?.(phase).catch(()=>{});
                    phase=undefined;
                }
            }
            if(stale())return;
            // Intern only this visible read batch, preferring an unchanged row's
            // existing sheet. Row/scope ownership still lives in the cache.
            const cssPool = new Map<string, string>();
            const projections = new Map(tasks.flatMap(task => {
                const ref = displayRef(task);
                const row = response && response.sessionId === display?.sessionId && ref
                    ? response.rows.find(row => row.seq === ref.seq && row.messageId === ref.messageId
                        && row.rawText === (typeof task === 'string' ? task : task.canonicalText ?? task.text)) : undefined;
                if (!row) return [];
                const key = taskKey(task), priorCss = cache.get(key)?.css;
                if (row.css && priorCss === row.css) cssPool.set(row.css, priorCss);
                return [[key, row] as const];
            }));
            const acceptedExecution = projections.size === messages.length ? response?.execution : undefined;
            const compilerError=response?.compilerDiagnostics?.map(row=>row.code).join(', ');
            if(response&&display){
                clearDiagnostics();
                const sourceRevision=response.execution?.program.programSha256??response.contextRevision;
                const report=(phase:string,diagnostics:NonNullable<ReaderDisplayResponse['documentDiagnostics']>,messageId?:string)=>{
                    for(const diagnostic of diagnostics){
                        const detail=diagnostic as typeof diagnostic&{helper?:string;reason?:string};
                        const id=[phase,messageId??'',diagnostic.scriptIdentity??diagnostic.pointer??diagnostic.ordinal??'',diagnostic.code].join(':');
                        if(diagnosticReleases.has(id))continue;
                        const release=reportExtensionFailure?.({schemaVersion:1,sessionId:display.sessionId,id,
                            extension:diagnostic.code.includes('EJS')?'ejs':'reader',code:diagnostic.code,phase,sourceRevision,impact:'partial',
                            sourcePointer:diagnostic.pointer,scriptIdentity:diagnostic.scriptIdentity,line:diagnostic.line,
                            column:diagnostic.column,helper:detail.helper,messageId,reason:detail.reason??diagnostic.code});
                        if(typeof release==='function')diagnosticReleases.set(id,()=>{release();});
                    }
                };
                report('compile',response.compilerDiagnostics??[]);
                report('document',response.documentDiagnostics??[]);
                for(const row of response.rows)report('render',row.renderDiagnostics??[],row.messageId);
            }
            for (const task of tasks) {
                if (stale()) break;
                const key = taskKey(task);
                const ref = displayRef(task);
                const projection = projections.get(key);
                const cached = cache.get(key);
                const retryFailedRow = retry && cached?.error;
                if (cached && !retryFailedRow && !projection && !(displayError && ref)) continue;
                let css = projection?.css;
                if (css) {css = cssPool.get(css) ?? css;cssPool.set(css, css);}
                let displayScope: ReaderMvuDisplayScope | undefined;
                // Core has already applied the accepted MVU projection before ST.
                // Its rewritten text must never receive offsets from the raw body.
                if (!projection && typeof task !== 'string' && task.displayUpdate) {
                    try { displayScope = await acceptedDisplayScope(task); } catch { }
                }
                if (stale()) break;
                const text=projection?projection.displayText:displayScope
                    ?projectReaderNarrativeDisplay(rawText(task),displayScope):fallbackFor(task).text;
                // A successful read after paging can replace a cached fallback.
                // Reuse rendered output only while its display input is unchanged.
                const previousDisplay = projection && !retryFailedRow && cached?.text === text ? cached : undefined;
                const completed=ref?completedHtml.get(ref.seq+':'+ref.messageId):undefined;
                let value;
                try {
                    // Static and executable documents have their own containers.
                    const useFragments=projection?.fragments&&(acceptedExecution||!compilerError
                        &&projection.fragments.some(fragment=>fragment.kind==='author-document'
                            &&!fragment.documentPending&&!fragment.documentDiagnostics?.length));
                    value = { text, html: useFragments ? ''
                        : completed?.whole??previousDisplay?.html ?? await renderAsync(text, rules, runBeautyRegex),
                        css };
                    if (projection?.fragments) {
                        const fragments: AuthorFrameFragment[] = [];
                        const readerFragments: ReaderRegexDocumentRenderFragmentV1[] = [];
                        const narrativeHtml: string[] = [];
                        const previousFragments = previousDisplay?.readerFragments ?? previousDisplay?.fragments;
                        let documents = 0, readerDocuments = 0;
                        let narrativeIndex=0;
                        for (const [index, fragment] of projection.fragments.entries()) {
                            const previous = previousFragments?.[index];
                            if(fragment.kind==='author-document'&&fragment.documentPending){
                                const html=previous?.kind==='pending-document'?previous.html
                                    :prepareStaticAuthorDocument(document,fragment.parts)??'';
                                readerFragments.push({kind:'pending-document',code:
                                    fragment.documentDiagnostics?.map(row=>row.code).join(', ')
                                    ??compilerError??'READER_DOCUMENT_RUNTIME_UNAVAILABLE',html});
                                readerDocuments++;continue;
                            }
                            if (fragment.kind === 'author-document' && fragment.documentDiagnostics?.length) {
                                const html = previous?.kind === 'failed-document' ? previous.html
                                    : prepareStaticAuthorDocument(document, fragment.parts) ?? '';
                                readerFragments.push({kind: 'failed-document',
                                    code: fragment.documentDiagnostics.map(row=>row.code).join(', '), html});
                                readerDocuments++;continue;
                            }
                            if (fragment.kind === 'author-document' && fragment.documentPlanSha256 && acceptedExecution) {
                                readerFragments.push({kind: 'reader-document', documentPlanSha256: fragment.documentPlanSha256});
                                readerDocuments++;continue;
                            }
                            const html = fragment.kind === 'author-document'
                                ? previous?.kind === 'static-document' ? previous.html
                                    : prepareStaticAuthorDocument(document, fragment.parts) : undefined;
                            if (html !== undefined) {
                                fragments.push({kind: 'author-document', html});documents++;
                                readerFragments.push({kind: 'static-document', html});
                            } else {
                                const raw = fragment.kind === 'text' ? fragment.text : fragment.parts.map(part => part.text).join('');
                                const html = fragment.kind==='text'&&completed
                                    ?completed.slots[narrativeIndex++]??''
                                    :previous?.kind === 'text' ? previous.html:await renderAsync(raw, rules, runBeautyRegex);
                                fragments.push({kind: 'text', html});readerFragments.push({kind: 'text', html});
                                narrativeHtml.push(html);
                            }
                        }
                        if (documents) value = {...value, fragments};
                        if (readerDocuments || documents) value = {...value, readerFragments};
                        if(useFragments)value.html=narrativeHtml.join('\n');
                    }
                } catch (error) {
                    value = {
                        text, html: renderSync(text, []),
                        css,

                        error: String(error && typeof error === 'object' && 'message' in error ? error.message : error),
                    };
                }
                if(projection?.renderDiagnostics?.length)value={...value,
                    error:projection.renderDiagnostics.map(diagnostic=>diagnostic.code).join(', ')};
                if (displayError && ref) value = {...value,
                    error: String(displayError && typeof displayError === 'object' && 'message' in displayError
                        ? displayError.message : displayError)};
                if (response?.documentDiagnostics?.length) value = {...value,
                    error: response.documentDiagnostics.map(row => row.code).join(', ')};
                if(compilerError)value={...value,compilerError};
                // Scope can change during an await before effect cleanup runs. Both fences are required.
                if (stale()) break;
                cache.set(key, value);
                while (cache.size > 500) cache.delete(cache.keys().next().value!);
                if (tasks.length > 1) preview ??= setTimeout(publishPreview, 100);
            }
            // Publish only after every plan has its actual visible container.
            // Earlier text rendering may complete while this batch is awaiting.
            if (!stale()) {
                execution = acceptedExecution;
                if(execution?.binding===unclaimedBinding)unclaimedBinding=undefined;
                // A refusal completes this window with readable fallback text.
                // Paging, a new input or an explicit retry can replace it.
                // A Source preview still needs a complete execution on reselect.
                executionWindowKey = response?.sourceOnly || compilerError && !acceptedExecution ? undefined : windowKey;
                clearTimeout(preview);
                changed();
            }
            }finally{
                // Cleanup is independent of the cancelled render's signal.
                if(unclaimedBinding)await display?.releaseBinding?.(unclaimedBinding).catch(()=>{});
                if(phase)await display?.releasePhase?.(phase).catch(()=>{});
            }
        })().finally(() => { if (cancelActive === cancel) cancelActive = undefined; });
        return cancel;
    }

    const fallbackHtmlFor = (task: ReaderBeautyTask) => {
        const fallback=fallbackFor(task);
        return fallback.html??=renderSync(fallback.text,[]);
    };
    const htmlFor = (task: ReaderBeautyTask, displayEnabled = false) => {
        const rendered = cache.get(taskKey(task))?.html;
        if (rendered !== undefined) return rendered;
        // The same eligibility used by run owns this asynchronous Source read.
        // Its first render cannot display raw Native text before that read settles.
        if (displayEnabled && displayRef(task)) return pendingDisplayHtml;
        return fallbackHtmlFor(task);
    };
    const textFor = (task: ReaderBeautyTask, displayEnabled = false) => cache.get(taskKey(task))?.text
        ?? (displayEnabled && displayRef(task) ? pendingDisplayText : fallbackFor(task).text);
    // Read each committed task once. The key includes the entire message and
    // settlement, so rendering, errors and styles share this window lookup.
    function pageFor(tasks:readonly ReaderBeautyTask[]) {
        const sheets=new Set<string>(),errors=new Set<string>(),compilerErrors=new Set<string>();
        const entries=new Map(tasks.map(task=>{
            const value=cache.get(taskKey(task));
            if(value?.css){sheets.delete(value.css);sheets.add(value.css);}
            if(value?.error)errors.add(value.error);
            if(value?.compilerError)compilerErrors.add(value.compilerError);
            return [task,value] as const;
        }));
        return {entries,execution:executionFor(tasks),css:[...sheets].join('\n'),
            errors:[...errors].join(', '),compilerError:[...compilerErrors].join(', ')};
    }
    const errors=(tasks:readonly ReaderBeautyTask[])=>pageFor(tasks).errors;
    const failed=(tasks:readonly ReaderBeautyTask[])=>!!errors(tasks);
    const compilerError=(tasks:readonly ReaderBeautyTask[])=>pageFor(tasks).compilerError;
    const fragmentsFor = (task: ReaderBeautyTask) => cache.get(taskKey(task))?.fragments;
    const readerFragmentsFor = (task: ReaderBeautyTask) => cache.get(taskKey(task))?.readerFragments;
    const cssFor=(tasks:readonly ReaderBeautyTask[])=>pageFor(tasks).css;
    const hasDocuments = () => Array.from(cache.values()).some(value => value.fragments?.some(fragment => fragment.kind === 'author-document'));
    function executionFor(tasks?: readonly ReaderBeautyTask[]) {
        if (!tasks) return execution;
        const messages = tasks.flatMap(task => {
            const ref = displayRef(task);return ref ? [ref] : [];
        });
        return executionWindowKey === JSON.stringify(messages) ? execution : undefined;
    }
    return { selectScope, run, htmlFor, fallbackHtmlFor, textFor, cssFor, failed, errors, compilerError,fragmentsFor, hasDocuments, readerFragmentsFor,
        pageFor,
        dispose(){cancelActive?.();clearDiagnostics();},
        retryCompilation(){forceRead=true;},
        execution: executionFor };
}
