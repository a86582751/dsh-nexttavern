// Generated from runtime/alpha3/src/core/card-adaptation-context.ts; edit the TypeScript source.
import { sessionEvents } from './session-history.js';
import { createHash, randomUUID } from 'node:crypto';
import { adaptationToolResult, adaptationProof, isAuthoredActivation } from '../memory/memory-provenance.js';
import { readCardSource } from './tavern-card.js';
function activationIdentity(proof) {
    if (proof.ok === true && proof.coverage === 1 && typeof proof.activatedAt === 'number'
        && Number.isFinite(proof.activatedAt) && proof.activatedAt > 0 && typeof proof.importId === 'string'
        && typeof proof.normalizedSha256 === 'string' && /^[a-f0-9]{64}$/.test(proof.normalizedSha256)) {
        return { importId: proof.importId, normalizedSha256: proof.normalizedSha256 };
    }
}
// Both retirement ranges start at an explicit author action. Read each
// lifecycle receipt once and close both ranges before normal play resumes.
const authoringHistory = {};
function createAuthoringHistory() {
    const calls = new Map(), ended = new Set();
    const drafts = new Set(), spans = new Set();
    const workTurns = new Set();
    let turn = -1, draftStart = null;
    let research;
    let staged;
    function close() {
        draftStart = null;
        research = staged = undefined;
    }
    function finishedRange(end) {
        return research?.finished && end >= research.start ? { start: research.start, end, sourceId: research.sourceId } : undefined;
    }
    const beginResearch = (proof, { callSeq, resultSeq }) => {
        if (typeof proof.sourceId !== 'string')
            return;
        // A nested result can supersede a source, but cannot own its mixed batch.
        if (callSeq === undefined) {
            close();
            return;
        }
        // The source is already selected when mode choice fails. The reading
        // panel can resume it without a second tool call. Keep the notice visible.
        const blocked = proof.ok === false;
        if (blocked)
            workTurns.delete(turn);
        else
            workTurns.add(turn);
        const start = blocked ? resultSeq + 1 : callSeq;
        if (research?.sourceId !== proof.sourceId)
            draftStart = start;
        research = { start: research?.sourceId === proof.sourceId ? research.start : start, sourceId: proof.sourceId, finished: false };
        staged = undefined;
    };
    const attachResearch = (proof, position) => {
        if (proof.attached === true)
            beginResearch(proof, position);
    };
    const receipts = new Map([
        ['rp_source_begin', beginResearch],
        ['rp_source_library', attachResearch],
        ['rp_source_finish', (proof, { callSeq }) => {
                if (callSeq === undefined || !research)
                    return;
                const coarse = proof.research;
                if (proof.ok === true && proof.sourceId === research.sourceId && proof.status === 'finished'
                    && Number.isSafeInteger(proof.segments) && Number(proof.segments) > 0
                    && ((proof.reviewed === proof.segments && proof.read === proof.segments)
                        || (proof.readingMode === 'coarse' && [1, 2].includes(Number(coarse?.schemaVersion))
                            && coarse?.mode === 'coarse' && coarse.status === 'finished' && coarse.coverage?.ready === true))) {
                    research.finished = true;
                    workTurns.add(turn);
                }
            }],
        ['rp_source_close', proof => { if (proof.ok === true && (proof.mode === 'authoring' || proof.mode === 'roleplay'))
                close(); }],
        ['rp_card_draft_check', (proof, { callSeq }) => {
                if (callSeq === undefined || proof.ok !== true)
                    return;
                workTurns.add(turn);
                if (proof.mode === 'authoring')
                    draftStart ??= callSeq;
                if (draftStart !== null && proof.schemaVersion === 1 && typeof proof.sourcePath === 'string'
                    && typeof proof.sha256 === 'string' && /^[a-f0-9]{64}$/.test(proof.sha256)
                    && proof.statusRendering?.renderable === true
                    && Array.isArray(proof.errors) && !proof.errors.length) {
                    drafts.add({ start: draftStart, end: callSeq - 1, turn, path: proof.sourcePath, sha256: proof.sha256 });
                }
            }],
        ['rp_card_import_begin', (proof, { callSeq }) => {
                if (proof.ok !== true)
                    return;
                // Finalize can confirm this research range. Later play cannot extend it.
                const range = callSeq === undefined ? undefined : finishedRange(callSeq - 1);
                close();
                if (range && typeof proof.importId === 'string' && typeof proof.normalizedSha256 === 'string'
                    && /^[a-f0-9]{64}$/.test(proof.normalizedSha256))
                    staged = { range, importId: proof.importId, normalizedSha256: proof.normalizedSha256 };
            }],
        ['rp_card_import_finalize', (proof, { callSeq, resultSeq }) => {
                const activation = activationIdentity(proof);
                if (!activation || !staged || staged.importId !== activation.importId
                    || staged.normalizedSha256 !== activation.normalizedSha256)
                    return;
                if (callSeq !== undefined)
                    spans.add({ ...staged.range, ...activation, turn, activationSeq: resultSeq });
                close();
            }],
        ['rp_commit_card', (proof, { callSeq, resultSeq }) => {
                if (proof.ok !== true)
                    return;
                // A nested receipt ends research. Only a direct result can bound its
                // retirement because the enclosing run_code can have other work.
                const range = callSeq === undefined ? undefined : finishedRange(resultSeq);
                const activation = range && isAuthoredActivation(proof) ? activationIdentity(proof) : undefined;
                if (range && activation) {
                    workTurns.add(turn);
                    spans.add({ ...range, ...activation, turn, activationSeq: resultSeq });
                }
                close();
            }],
    ]);
    function remember(id, name, seq) {
        // Outside an open study only the lifecycle receipts above own a turn.
        // Standalone lookups may accompany ordinary prose.
        const handle = receipts.get(name);
        if (handle && !calls.has(id))
            calls.set(id, { handle, seq });
    }
    return { data: { drafts, spans, ended, workTurns }, advance(event) {
            const { type, data, seq } = event;
            if (type === 'turn/start') {
                turn = Number(data?.turn);
                // A study can span several requests. Finish ends ownership even if
                // the player keeps the source selected before activating the draft.
                if (research && !research.finished)
                    workTurns.add(turn);
            }
            if (type === 'turn/end' && data?.reason?.kind === 'completed')
                ended.add(turn);
            if (type === 'assistant/message') {
                for (const block of data?.message?.content ?? []) {
                    if (block.type === 'tool-call' && block.id && block.name)
                        remember(block.id, block.name, seq);
                }
            }
            if (type === 'tool/call') {
                const id = data?.callId ?? data?.id;
                if (typeof id === 'string' && data?.name)
                    remember(id, data.name, seq);
            }
            const id = type === 'tool/result' ? data?.message?.source?.callId : undefined;
            const call = id ? calls.get(id) : undefined;
            if (id)
                calls.delete(id);
            const handle = type === 'tool/ptc-dispatch' ? receipts.get(data?.name ?? '') : call?.handle;
            if (!handle)
                return;
            const proof = adaptationProof(event);
            if (proof)
                handle(proof, { callSeq: call?.seq, resultSeq: seq });
            // A thrown selection error leaves the previous study open.
            else if (handle === beginResearch || handle === attachResearch)
                workTurns.delete(turn);
        } };
}
function authoringFacts(native, events) {
    if (native)
        return native.foldNative(authoringHistory, createAuthoringHistory);
    const fold = createAuthoringHistory();
    for (const event of events)
        fold.advance(event);
    return fold.data;
}
// A completed draft does not own a conversation between two research turns.
// Both consumers replace only contiguous visible groups on the same branch.
function authoringGroups(session, current, lookup, workTurns, { start, end }) {
    const nodes = current ? current.range(start, end) : session.surface?.nodes ?? [];
    const groups = [];
    let group = [];
    const flush = () => { if (group.length)
        groups.push(group); group = []; };
    for (const seq of nodes) {
        const event = lookup.get(seq), source = event?.data?.source;
        const owner = event?.data?.turn ?? current?.owner.get(seq);
        const owned = event && seq >= start && seq <= end && (owner === undefined || workTurns.has(owner)) && (event.type === 'assistant/message'
            || event.type === 'tool/result'
            || event.type === 'user/message' && ['roleplay-tasks', 'roleplay-context'].includes(source?.kind ?? ''));
        if (!owned) {
            flush();
            continue;
        }
        if (current && group.length && current.next(group.at(-1)) !== seq)
            flush();
        group.push(seq);
    }
    flush();
    return groups;
}
/** A delivered, checked JSON or legacy MD is the research/authoring checkpoint. */
export function retireDeliveredDraft(session, currentTurn, readHistory) {
    if (!session.append)
        return 0;
    const native = readHistory?.(session), events = native ? undefined : sessionEvents(session), lookup = native?.lookup ?? new Map(events.map(e => [e.seq, e]));
    const { drafts, ended, workTurns } = authoringFacts(native, events);
    let retired = 0;
    for (const draft of [...drafts].reverse()) {
        if (draft.turn === currentTurn || !ended.has(draft.turn))
            continue;
        const current = readHistory?.(session);
        if (current && !current.hasRange(draft.start, draft.end)) {
            drafts.delete(draft);
            continue;
        }
        const groups = authoringGroups(session, current, lookup, workTurns, draft);
        if (!groups.length) {
            if (native)
                drafts.delete(draft);
            continue;
        }
        try {
            const source = readCardSource(session.header?.cwd ?? '', draft.path);
            if (createHash('sha256').update(source.bytes.toString('utf8')).digest('hex') !== draft.sha256)
                continue;
        }
        catch {
            continue;
        }
        for (const selected of groups) {
            const first = selected[0], last = selected.at(-1);
            session.append('user/message', { id: randomUUID(), role: 'user', source: { schemaVersion: 1, kind: 'roleplay-tasks', form: 'management-receipt', jobKind: 'card-authoring', sessionId: session.id, sourceTurn: draft.turn, sourcePath: draft.path, sha256: draft.sha256, sourceSha256: createHash('sha256').update(JSON.stringify(selected.map(seq => lookup.get(seq)))).digest('hex') },
                content: [{ type: 'text', text: `写卡阶段已交付并通过草稿检查：${draft.path}（SHA-256 ${draft.sha256}）。玩家确认的要求与最终交付消息保留；研究和写卡过程在历史 seq ${first}–${last} 可追溯。原著与阅读笔记仍保留，已退出研究时请先重新关联来源再查询。角色卡是否激活或另存，以实际定稿回执为准。` }] }, { surfaceOp: { op: 'replace', startSeq: first, endSeq: last }, sourceEventSeqs: selected });
            retired += selected.length;
        }
        if (native)
            drafts.delete(draft);
    }
    return retired;
}
/** A successfully activated card closes the explicit research workflow. Unlike
 * in-progress read retirement, this can release failed and mixed tool attempts:
 * the authoritative card has committed and the entire raw audit remains. */
export function retireFinishedAdaptation(session, currentTurn, activeImport, readHistory) {
    if (!session.append)
        return 0;
    const native = readHistory?.(session), events = native ? undefined : sessionEvents(session), lookup = native?.lookup ?? new Map(events.map(e => [e.seq, e]));
    const { spans, ended, workTurns } = authoringFacts(native, events);
    let retired = 0;
    for (const span of spans) {
        const current = readHistory?.(session);
        if (current && !current.hasRange(span.start, span.end)) {
            spans.delete(span);
            continue;
        }
        if (span.turn === currentTurn) {
            // The native pre-step supplies the active table pointer only after the
            // import transaction committed. Research no longer serves the opening.
            if (activeImport?.importId !== span.importId || activeImport.normalizedSha256 !== span.normalizedSha256
                || (current ? !current.visible(span.activationSeq) : !session.surface?.nodes?.includes(span.activationSeq)))
                continue;
        }
        else if (!ended.has(span.turn))
            continue;
        for (const selected of authoringGroups(session, current, lookup, workTurns, span)) {
            const start = selected[0], end = selected.at(-1);
            session.append('user/message', { id: randomUUID(), role: 'user', source: { schemaVersion: 1, kind: 'roleplay-tasks', form: 'management-receipt',
                    sessionId: session.id, jobKind: 'card-adaptation', sourceId: span.sourceId, importId: span.importId, start, end,
                    sourceSha256: createHash('sha256').update(JSON.stringify(selected.map(seq => lookup.get(seq)))).digest('hex') },
                content: [{ type: 'text', text: `原著研究已结束，角色卡已完整激活，当前设定由酒馆栏目提供。研究材料与旧工具尝试保留于历史 seq ${start}–${end}；需要核对原著时，先重新关联来源 ${span.sourceId}，再查询阅读笔记或原文。` }] }, { surfaceOp: { op: 'replace', startSeq: start, endSeq: end }, sourceEventSeqs: selected });
            retired += selected.length;
        }
        if (native)
            spans.delete(span);
    }
    return retired;
}
function researchEnvelope(value, owner) {
    if (!value || typeof value !== 'object')
        return null;
    const v = value;
    return v.schemaVersion === 1 && v.owner === owner && typeof v.sourceId === 'string' && !!v.sourceId
        && /^[a-f0-9]{64}$/.test(v.textSha256) && typeof v.generation === 'string' && !!v.generation
        && Array.isArray(v.packetIds) && v.packetIds.length > 0 && v.packetIds.every(p => typeof p === 'string' && p.length > 0)
        ? v : null;
}
const researchIdentity = (v) => JSON.stringify([v.owner, v.sourceId, v.textSha256, v.generation]);
function createCoarseResearchHistory(owner) {
    const calls = new Map(), confirmed = new Map();
    const deliveries = new Map(), published = new Map();
    return { data: { calls, confirmed, deliveries, published }, advance(e) {
            if (e.type === 'assistant/message')
                for (const b of e.data?.message?.content ?? []) {
                    if (b.type !== 'tool-call' || b.name !== 'rp_source_research' || !b.id)
                        continue;
                    try {
                        const args = typeof b.arguments === 'string' ? JSON.parse(b.arguments) : b.arguments;
                        if (typeof args?.action === 'string' && typeof args?.source_id === 'string')
                            calls.set(b.id, { action: args.action, sourceId: args.source_id });
                    }
                    catch { }
                }
            if (e.type !== 'tool/result')
                return;
            const call = calls.get(e.data?.message?.source?.callId ?? ''), decoded = adaptationToolResult(e.data?.message);
            if (!call || !decoded || decoded.failed)
                return;
            let proof;
            try {
                proof = JSON.parse(decoded.text);
            }
            catch {
                return;
            }
            if (!proof || typeof proof !== 'object' || proof.sourceId !== call.sourceId)
                return;
            if (['query', 'read'].includes(call.action)) {
                const v = researchEnvelope(proof.researchDelivery, owner);
                if (v && v.sourceId === call.sourceId) {
                    deliveries.set(e.seq, v);
                    const key = researchIdentity(v), packets = published.get(key) ?? new Map();
                    for (const id of v.packetIds)
                        packets.set(id, Math.min(e.seq, packets.get(id) ?? Infinity));
                    published.set(key, packets);
                }
            }
            if (['save', 'append'].includes(call.action)) {
                const v = researchEnvelope(proof.researchCheckpoint, owner);
                if (!v || v.sourceId !== call.sourceId || !Number.isSafeInteger(v.revision) || Number(v.revision) < 0)
                    return;
                const key = researchIdentity(v), packets = confirmed.get(key) ?? new Map();
                for (const id of v.packetIds)
                    packets.set(id, Math.max(e.seq, packets.get(id) ?? -1));
                confirmed.set(key, packets);
            }
        } };
}
export function retireCoarseResearchReads(session, owner, readHistory) {
    if (!session.append)
        return 0;
    const native = readHistory?.(session), events = native ? undefined : sessionEvents(session), bySeq = native?.lookup ?? new Map(events.map(e => [e.seq, e])), nodes = native ? native.selected('research-proof') : [...(session.surface?.nodes ?? [])], positions = native ? undefined : new Map(nodes.map((seq, index) => [seq, index])), next = (seq) => native ? native.next(seq) : nodes[positions.get(seq) + 1];
    let facts;
    if (native)
        facts = native.foldVisible('coarse-research\0' + owner, 'research-proof', () => createCoarseResearchHistory(owner));
    else {
        const fold = createCoarseResearchHistory(owner);
        for (const seq of nodes) {
            const event = bySeq.get(seq);
            if (event)
                fold.advance(event);
        }
        facts = fold.data;
    }
    const { calls, confirmed, deliveries, published } = facts;
    let retired = 0;
    for (let i = 0; i < nodes.length; i++) {
        const e = bySeq.get(nodes[i]);
        if (e?.type !== 'assistant/message')
            continue;
        const blocks = (e.data?.message?.content ?? []).filter(b => b.type !== 'reasoning' && !(b.type === 'text' && !String(b.text ?? '').trim()));
        if (!blocks.length || blocks.some(b => b.type !== 'tool-call' || b.name !== 'rp_source_research' || !b.id || !['query', 'read'].includes(calls.get(b.id)?.action ?? '')))
            continue;
        const pending = new Set(blocks.map(b => b.id));
        if (pending.size !== blocks.length)
            continue;
        const selected = [e.seq];
        let following = next(e.seq);
        while (following !== undefined && pending.size) {
            const result = bySeq.get(following), id = result?.data?.message?.source?.callId, v = result ? deliveries.get(result.seq) : null;
            if (result?.type !== 'tool/result' || !id || !pending.has(id) || !v)
                break;
            const saved = confirmed.get(researchIdentity(v));
            if (!saved || v.packetIds.some(packet => (saved.get(packet) ?? -1) <= result.seq))
                break;
            selected.push(result.seq);
            pending.delete(id);
            following = next(following);
        }
        if (pending.size)
            continue;
        const start = selected[0], end = selected.at(-1);
        session.append('user/message', { id: randomUUID(), role: 'user', source: { schemaVersion: 1, kind: 'roleplay-tasks', form: 'adaptation-receipt', owner: session.id, researchOwner: owner,
                sourceSha256: createHash('sha256').update(JSON.stringify(selected.map(seq => bySeq.get(seq)))).digest('hex') },
            content: [{ type: 'text', text: `这批粗颗粒度原文已整理到阅读笔记，长工具结果移出请求，原始证据保留于历史 seq ${start}–${end}。用 rp_source_research(entries) 查笔记；确需重新核实时才定向 read。继续下一批关系检索，勿重复注入已读原文；原著事实不是当前世界线剧情。` }] }, { surfaceOp: { op: 'replace', startSeq: start, endSeq: end }, sourceEventSeqs: selected });
        retired += selected.length;
    }
    // Large batches use the native deferred-context channel so generic tool
    // result pruning cannot silently discard original evidence. Its provenance
    // must still trace to a successful visible tool delivery before this node.
    for (const seq of native ? native.selected('coarse-evidence') : nodes) {
        const e = bySeq.get(seq), source = e?.data?.source;
        if (e?.type !== 'user/message' || source?.kind !== 'roleplay-tasks' || source.form !== 'coarse-research-evidence')
            continue;
        const v = researchEnvelope(source, owner);
        if (!v)
            continue;
        const saved = confirmed.get(researchIdentity(v));
        if (!saved || v.packetIds.some(id => (saved.get(id) ?? -1) <= seq))
            continue;
        const delivered = published.get(researchIdentity(v));
        if (v.packetIds.some(id => (delivered?.get(id) ?? Infinity) >= seq))
            continue;
        session.append('user/message', { id: randomUUID(), role: 'user', source: { schemaVersion: 1, kind: 'roleplay-tasks', form: 'adaptation-receipt', owner: session.id, researchOwner: owner,
                sourceSha256: createHash('sha256').update(JSON.stringify(e)).digest('hex') },
            content: [{ type: 'text', text: `这批原文已确认整理到粗颗粒度阅读笔记。证据原文保留于历史 seq ${seq}；需要细节时按 sourceId ${v.sourceId} 查询 entries 或定向 read，不把原著当作当前剧情。` }] }, { surfaceOp: { op: 'replace', startSeq: seq, endSeq: seq }, sourceEventSeqs: [seq] });
        retired++;
    }
    return retired;
}
const adaptationReadHistory = {};
function createAdaptationReadHistory(researchCalls = new Set()) {
    const data = { checkpoint: -1 };
    return { data, advance(event) {
            if (event.type === 'assistant/message')
                for (const block of event.data?.message?.content ?? [])
                    if (block.type === 'tool-call' && /^rp_source_/.test(block.name ?? '') && block.id)
                        researchCalls.add(block.id);
            if (event.type === 'tool/result' && researchCalls.has(event.data?.message?.source?.callId ?? '')) {
                const result = adaptationToolResult(event.data?.message);
                if (result !== null && !result.failed)
                    data.checkpoint = Math.max(data.checkpoint, event.seq);
            }
        } };
}
export function retireAdaptationReads(session, notes, readHistory) {
    if (!session.append || !notes.length)
        return 0;
    const native = readHistory?.(session), events = native ? undefined : sessionEvents(session), lookup = native?.lookup ?? new Map(events.map(e => [e.seq, e])), nodes = native ? native.selected('research-read') : [...(session.surface?.nodes ?? [])], positions = native ? undefined : new Map(nodes.map((seq, index) => [seq, index])), next = (seq) => native ? native.next(seq) : nodes[positions.get(seq) + 1];
    let facts;
    if (native)
        facts = native.foldNative(adaptationReadHistory, createAdaptationReadHistory);
    else {
        // The loaded API historically collects call IDs before testing results.
        // Keep that order for caller-supplied arrays, including mutable old data.
        const researchCalls = new Set();
        for (const event of events)
            if (event.type === 'assistant/message')
                for (const block of event.data?.message?.content ?? [])
                    if (block.type === 'tool-call' && /^rp_source_/.test(block.name ?? '') && block.id)
                        researchCalls.add(block.id);
        const fold = createAdaptationReadHistory(researchCalls);
        for (const event of events)
            fold.advance(event);
        facts = fold.data;
    }
    const successful = (e) => { const result = adaptationToolResult(e.data?.message); return result !== null && !result.failed; };
    const checkpoint = Math.max(facts.checkpoint, ...notes.map(n => n.seq));
    const progress = [...new Map(notes.flatMap(n => n.progress ? [[n.sourceId, n.progress]] : [])).values()];
    const resume = progress.length ? `程序核对的当前阅读进度：${JSON.stringify(progress)}。按当前改编 sourceId 选择进度；requiresReregister=true 的旧资料须先用原文件 begin 重新登记，不能沿用其已读标记。其他资料的 nextSegment 是下一批需要读取并保存笔记的编号。indexPolicy=running 仅表示已请求后台索引，不代表编码完成；不要重复提交 index 或轮询等待，先继续 read/note。读完后、需要语义查询时再检查一次索引进度。` : '按已保存笔记继续当前研究任务；索引在后台运行时不要反复提交或轮询等待。';
    let retired = 0;
    for (let i = 0; i < nodes.length; i++) {
        const event = lookup.get(nodes[i]);
        if (!event || event.seq >= checkpoint || event.type !== 'assistant/message')
            continue;
        // Native providers may attach hidden reasoning and an empty trailing text block to pure calls.
        // These are not story content; preserve them in append-only history while retiring the group.
        const blocks = (event.data?.message?.content ?? []).filter(b => b.type !== 'reasoning' && !(b.type === 'text' && !String(b.text ?? '').trim()));
        if (!blocks.length || blocks.some(b => b.type !== 'tool-call' || !/^rp_source_(read|search|notes|note|status|index)$/.test(b.name ?? '') || !b.id))
            continue;
        // Status/index acknowledgements can use the latest progress receipt, but retrieved
        // facts must survive until a subsequent durable note for that source saves them.
        // A pre-existing note must not erase an explicit reread during later fact checking.
        let groupCheckpoint = checkpoint;
        for (const block of blocks) {
            if (!/^rp_source_(read|search|notes)$/.test(block.name ?? ''))
                continue;
            try {
                const args = (typeof block.arguments === 'string' ? JSON.parse(block.arguments) : block.arguments);
                const saved = notes.filter(n => n.sourceId === args?.source_id && (block.name !== 'rp_source_read' || n.segment === args?.segment));
                groupCheckpoint = Math.min(groupCheckpoint, Math.max(-1, ...saved.map(n => n.seq)));
            }
            catch {
                groupCheckpoint = -1;
            }
        }
        if (event.seq >= groupCheckpoint)
            continue;
        const pending = new Set(blocks.map(b => b.id)), selected = [event.seq];
        let following = next(event.seq);
        while (following !== undefined && pending.size) {
            const result = lookup.get(following), message = result?.data?.message, callId = message?.source?.callId;
            if (!result || result.seq >= groupCheckpoint || result.type !== 'tool/result' || !callId || !pending.has(callId))
                break;
            if (!successful(result)) {
                const block = blocks.find(b => b.id === callId), decoded = adaptationToolResult(message);
                if (!decoded?.failed || !/^rp_source_(read|search|notes)$/.test(block?.name ?? ''))
                    break;
                // The group checkpoint above requires the same source (and segment
                // for reads). An unrelated successful tool cannot settle this failure.
            }
            pending.delete(callId);
            selected.push(result.seq);
            following = next(following);
        }
        if (pending.size)
            continue;
        const start = selected[0], end = selected.at(-1);
        session.append('user/message', { id: randomUUID(), role: 'user', source: { schemaVersion: 1, kind: 'roleplay-tasks', form: 'adaptation-receipt', owner: session.id, checkpointSeq: groupCheckpoint,
                sourceSha256: createHash('sha256').update(JSON.stringify(selected.map(seq => lookup.get(seq)))).digest('hex') },
            content: [{ type: 'text', text: `改编研究资料已保存笔记。原始工具记录保留于 seq ${start}–${end}；需要细节才调用 rp_source_notes / rp_source_read。${resume}原著与改编设想均不是已发生的扮演剧情。` }] }, { surfaceOp: { op: 'replace', startSeq: start, endSeq: end }, sourceEventSeqs: selected });
        retired += selected.length;
    }
    // Keep adjacent receipts bounded too; their nested sourceEventSeqs retain the full append-only audit chain.
    const currentNative = readHistory?.(session), current = currentNative ? undefined : sessionEvents(session), bySeq = currentNative?.lookup ?? new Map(current.map(e => [e.seq, e])), visible = currentNative ? currentNative.selected('adaptation-receipt') : [...(session.surface?.nodes ?? [])], groups = [];
    let adjacent = [];
    const flush = () => { if (adjacent.length)
        groups.push(adjacent); adjacent = []; };
    for (const seq of visible) {
        const event = bySeq.get(seq), source = event?.data?.source;
        if (event?.type !== 'user/message' || source?.form !== 'adaptation-receipt' || source.owner !== session.id) {
            flush();
            continue;
        }
        if (currentNative && adjacent.length && currentNative.next(adjacent.at(-1)) !== seq)
            flush();
        adjacent.push(seq);
    }
    flush();
    for (const group of groups) {
        if (group.length < 2)
            continue;
        const start = group[0], end = group.at(-1);
        session.append('user/message', { id: randomUUID(), role: 'user', source: { schemaVersion: 1, kind: 'roleplay-tasks', form: 'adaptation-receipt', owner: session.id, checkpointSeq: checkpoint,
                sourceSha256: createHash('sha256').update(JSON.stringify(group.map(seq => bySeq.get(seq)))).digest('hex') },
            content: [{ type: 'text', text: `先前小说阅读已保存独立研究笔记，原始调用和回执均保留在追加历史中。${resume}需要细节才用 rp_source_notes 或 rp_source_read/search；这些资料不是扮演正史。` }] }, { surfaceOp: { op: 'replace', startSeq: start, endSeq: end }, sourceEventSeqs: group });
    }
    return retired;
}
