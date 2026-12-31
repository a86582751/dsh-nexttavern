// Generated from runtime/alpha3/src/ui/session-actions.ts; edit the TypeScript source.
const errorDetails = (value) => value && typeof value === 'object' ? value : {};
const branchAlreadyEnded = (error) => errorDetails(error).payload?.code === 'BRANCH_ALREADY_ENDED';
export function createRoleplayActions({ sessionsService, openSession, workspacesService, remoteSession, resolveActiveSessionId, isRoleplaySession, wakeSessionForState, invalidateState, acceptConversations, loadConversations, readerHandoff, startPendingOpeningSource, toast, fetch = globalThis.fetch, storage, now = Date.now, wait = ms => new Promise(resolve => setTimeout(resolve, ms)) }) {
    // Resolve storage lazily: browser privacy settings may throw on access.
    const localStorage = {
        getItem: (key) => (storage ?? globalThis.localStorage).getItem(key),
        setItem: (key, value) => (storage ?? globalThis.localStorage).setItem(key, value),
        removeItem: (key) => {
            if (storage)
                storage.removeItem?.(key);
            else
                globalThis.localStorage.removeItem(key);
        },
        key: (index) => (storage ?? globalThis.localStorage).key(index),
        get length() { return (storage ?? globalThis.localStorage).length; },
    };
    const saveState = async (body, view = 'full') => {
        const res = await fetch('/api/roleplay/set', {
            method: 'POST',
            headers: { 'content-type': 'application/json', ...(view === 'display' ? { 'x-nexttavern-state-view': view } : {}) },
            body: JSON.stringify(body),
        });
        const data = await res.json();
        if (!data.ok)
            throw new Error(data.error ?? '保存失败');
        return data;
    };
    const branchRequest = async (body, beforeCatalog, onCurrentSaved) => {
        const wakeTarget = String(body?.childSessionId ?? body?.sessionId ?? resolveActiveSessionId() ?? '');
        for (let attempt = 0; attempt < 2; attempt += 1) {
            const res = await fetch('/api/roleplay/branch', {
                method: 'POST',
                headers: { 'content-type': 'application/json', ...(onCurrentSaved ? { 'x-nexttavern-save-progress': 'current' } : {}) },
                body: JSON.stringify(body),
            });
            const progress = res.status === 202 && onCurrentSaved ? Number(res.headers.get('x-nexttavern-save-targets')) : 0;
            if (progress > 1)
                onCurrentSaved?.(progress);
            const raw = await res.text();
            let data = null;
            try {
                data = raw ? JSON.parse(raw) : null;
            }
            catch { }
            // Retry only a route-level/plain-text 404. A JSON 404 is a durable
            // business result (missing operation/member) and must be shown as-is.
            if (res.status === 404 && data === null && attempt === 0 && wakeTarget) {
                await wakeSessionForState(wakeTarget);
                await wait(220);
                continue;
            }
            if (!res.ok || !data?.ok) {
                if (progress && !data)
                    throw new Error('当前世界线已保存，未收到其余世界线的保存结果');
                const detail = data?.error ?? raw.trim().replace(/\s+/g, ' ').slice(0, 160);
                const error = new Error(detail || `分支请求失败（HTTP ${res.status}）`);
                error.status = progress && data?.httpStatus ? data.httpStatus : res.status;
                error.payload = data;
                throw error;
            }
            beforeCatalog?.();
            if (data.conversations)
                acceptConversations(data.conversations);
            return data;
        }
        throw new Error('分支接口在唤醒会话后仍不可用');
    };
    const delay = wait;
    const runMaintenance = async (sessionId, action, turnStartSeq) => {
        const request = async (nextAction) => {
            const response = await fetch('/api/roleplay/maintenance', {
                method: 'POST', headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ sessionId, action: nextAction, ...nextAction === 'retry-archive' ? { turnStartSeq } : {} }),
            });
            const data = await response.json();
            if (!response.ok || !data.ok)
                throw new Error(data.error || `HTTP ${response.status}`);
            return data.job;
        };
        let job = await request(action);
        // The route returns the active job for this session, even for a different action.
        if (job && job.kind !== action) {
            if (job.kind === 'retry-archive')
                throw new Error('正在整理剧情记忆，请稍后再试');
            throw new Error(job.kind === 'notes' ? '正在整理导演笔记，请稍后再试' : '正在重建状态栏，请稍后再试');
        }
        // Both Reader and chat already share the activity poll. Let it follow
        // this job through publication, including across page changes.
        if (action === 'retry-archive' && job)
            return job;
        const jobId = job?.id;
        const deadline = now() + 15 * 60 * 1000;
        while (['running', 'waiting-main'].some(state => state === job?.state) && now() < deadline) {
            await delay(1200);
            job = await request('status');
            if (!job || job.id !== jobId)
                throw new Error('维护任务状态已变化，请刷新检查');
        }
        if (job?.state !== 'completed')
            throw new Error(job?.error || '后台整理仍在进行，请稍后刷新');
        invalidateState(sessionId);
        return job;
    };
    const registerBranchOperation = async (payload, onRegistered) => {
        let lastError = null;
        for (let attempt = 0; attempt < 5; attempt += 1) {
            try {
                return await branchRequest({ action: 'register', ...payload }, onRegistered);
            }
            catch (error) {
                lastError = error;
                // Identity/validation conflicts are durable business failures. Network
                // errors and 5xx responses may merely mean the committed response was
                // lost, so retry the exact operationId+requestId idempotently.
                if (Number.isFinite(errorDetails(error).status) && Number(errorDetails(error).status) < 500)
                    throw error;
                await delay(250 * (attempt + 1));
            }
        }
        let status;
        try {
            status = await branchRequest({ action: 'operation-status', operationId: payload.operationId });
        }
        catch (statusError) {
            if (Number.isFinite(errorDetails(statusError).status) && Number(errorDetails(statusError).status) < 500)
                throw statusError;
        }
        if (status?.status === 'completed' || (status?.status === 'pending' && status.registered === true)) {
            onRegistered?.();
            return { ok: true, recovered: true, ...status };
        }
        if (status?.status === 'failed')
            throw new Error(status.error || '分支登记失败');
        const error = (lastError ?? new Error('无法确认分支登记状态'));
        error.operationStateUnknown = true;
        throw error;
    };
    const retryBranchMutation = async (body, attempts = 4, onCurrentSaved) => {
        let lastError = null;
        for (let attempt = 0; attempt < attempts; attempt += 1) {
            try {
                return await branchRequest(body, undefined, onCurrentSaved);
            }
            catch (error) {
                lastError = error;
                if (Number.isFinite(errorDetails(error).status) && Number(errorDetails(error).status) < 500)
                    throw error;
                if (attempt + 1 < attempts)
                    await delay(250 * (attempt + 1));
            }
        }
        throw lastError ?? new Error('分支操作失败');
    };
    const remoteFailure = (label, result) => {
        const code = result?.error?.code ? `${result.error.code}: ` : '';
        return new Error(label + '：' + code + String(result?.error?.message ?? '未知远端错误'));
    };
    // Each asynchronous action owns its exact generation until settlement.
    // A navigation change must not dispose the source or child mid-submission.
    const withSession = (sessionId, operation) => sessionsService.using(sessionId, { source: 'nexttavernAction' }, reference => operation(reference.binding));
    // Keep an unresolved write's identity across button retries. A lost response
    // must never be interpreted as permission to reserve another child.
    const cleanPreparations = new Map();
    const rememberCleanPreparation = (recoveryKey, status) => {
        if (status.status === 'prepared' && status.operationId && status.expectedRevision)
            cleanPreparations.set(recoveryKey, { operationId: status.operationId, revision: status.expectedRevision });
    };
    const retryStoryArchive = (sessionId, turnStartSeq) => withSession(sessionId, async () => {
        await runMaintenance(sessionId, 'retry-archive', turnStartSeq);
    });
    const retryPublishedInput = (sessionId, turnStartSeq) => withSession(sessionId, async () => {
        const response = await fetch('/api/roleplay/activity', {
            method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ action: 'retry-published-input', sessionId, turnStartSeq }),
        });
        const result = await response.json();
        if (!response.ok || !result.ok)
            throw Error(result.error ?? '请先查看会话中原消息的处理状态。');
    });
    const readCleanWorldline = async (sessionId) => {
        const status = await branchRequest({ action: 'current-clean-branch-status', sessionId });
        if (status.status === 'ready' && status.childSessionId)
            return { childSessionId: status.childSessionId };
        if (status.status === 'prepared')
            return { error: status.error ?? '干净世界线尚未就绪，原输入仍保留。' };
        return null;
    };
    const prepareCleanWorldline = (sessionId, recoveryKey = sessionId) => withSession(sessionId, async () => {
        let inspection = cleanPreparations.get(recoveryKey);
        if (!inspection) {
            try {
                const observed = await branchRequest({ action: 'inspect-clean-branch', sessionId });
                inspection = { operationId: observed.operationId, revision: observed.revision };
            }
            catch (error) {
                if (error instanceof Error && error.message === 'CLEAN_BRANCH_COMPLETED_BOUNDARY_MISSING')
                    throw new Error('当前世界线尚无已完成回合。请保留输入，新建对话并重新载入角色卡。');
                throw error;
            }
            cleanPreparations.set(recoveryKey, inspection);
        }
        // The server owns diagnosis, source capture and child reservation. Retrying
        // a lost response keeps this operation identity; it never replays the input.
        let prepared;
        try {
            prepared = await retryBranchMutation({ action: 'prepare-clean-branch', sessionId,
                operationId: inspection.operationId, expectedRevision: inspection.revision });
        }
        catch (error) {
            if (errorDetails(error).message === 'CLEAN_BRANCH_INPUT_CHANGED') {
                cleanPreparations.delete(recoveryKey);
                throw new Error('失败回合已变化。请从当前恢复卡重新准备。');
            }
            // The read can recover a ready child even when every write response was
            // lost. A business failure can also leave a reserved child to resume.
            try {
                prepared = await branchRequest({ action: 'clean-branch-status', sessionId, operationId: inspection.operationId });
            }
            catch (statusError) {
                prepared = errorDetails(statusError).payload ?? {};
                if (prepared.error === 'CLEAN_BRANCH_OPERATION_UNAVAILABLE') {
                    const current = await branchRequest({ action: 'current-clean-branch-status', sessionId }).catch(() => null);
                    if (current?.status === 'ready' || current?.status === 'prepared')
                        prepared = current;
                    else if (current && Number(errorDetails(error).status) < 500) {
                        cleanPreparations.delete(recoveryKey);
                        throw error;
                    }
                }
            }
            if (prepared.status === 'failed') {
                cleanPreparations.delete(recoveryKey);
                throw new Error(prepared.error ?? '干净世界线准备已失败。原输入仍保留，可以重新准备。');
            }
            if (prepared.status !== 'ready') {
                rememberCleanPreparation(recoveryKey, prepared);
                const unknown = new Error('准备结果尚未确认。可点击重试同一操作，原输入仍保留：' + String(errorDetails(error).message ?? error));
                unknown.operationStateUnknown = true;
                throw unknown;
            }
        }
        if (prepared.status !== 'ready' || !prepared.childSessionId)
            throw new Error(prepared.error ?? '干净世界线尚未就绪。原输入仍保留，请稍后重试。');
        cleanPreparations.delete(recoveryKey);
        let refreshWarning;
        try {
            await sessionsService.refresh();
            await loadConversations();
        }
        catch {
            refreshWarning = '干净世界线已准备，世界线列表刷新失败。仍可直接切换。';
        }
        invalidateState(sessionId);
        invalidateState(prepared.childSessionId);
        return { childSessionId: prepared.childSessionId, ...refreshWarning ? { refreshWarning } : {} };
    });
    const repairActiveConversationDraft = () => {
        const sessionId = resolveActiveSessionId();
        const keys = new Set();
        if (sessionId && isRoleplaySession(sessionId))
            keys.add(`dsh.conversation.${sessionId}`);
        // The catalog can arrive after the native shell reads persisted state.
        // Repair our old view-only records before that read, retaining every valid
        // draft and touching only the conversation persistence namespace.
        try {
            for (let i = 0; i < localStorage.length; i++) {
                const key = localStorage.key(i);
                if (key?.startsWith('dsh.conversation.'))
                    keys.add(key);
            }
        }
        catch { }
        for (const key of keys) {
            try {
                const value = JSON.parse(localStorage.getItem(key) ?? 'null');
                if (value && typeof value.view === 'string' && typeof value.draft !== 'string') {
                    localStorage.setItem(key, JSON.stringify({ ...value, draft: '' }));
                }
            }
            catch { }
        }
    };
    repairActiveConversationDraft();
    const savedViewPreference = (sessionId) => {
        try {
            const value = JSON.parse(localStorage.getItem(`dsh.conversation.${sessionId}`) ?? 'null');
            return typeof value?.view === 'string' ? value.view : undefined;
        }
        catch {
            return undefined;
        }
    };
    const copyViewPreference = (targetSessionId, sourceSessionId, selectedView = savedViewPreference(sourceSessionId)) => {
        // View preference is persisted per Session. Copy only the selected view so
        // branch navigation from Reader remains in Reader without copying drafts.
        if (sourceSessionId && targetSessionId && sourceSessionId !== targetSessionId) {
            try {
                const targetKey = `dsh.conversation.${targetSessionId}`;
                if (selectedView !== undefined) {
                    const target = JSON.parse(localStorage.getItem(targetKey) ?? '{}');
                    localStorage.setItem(targetKey, JSON.stringify({ ...target,
                        draft: typeof target?.draft === 'string' ? target.draft : '',
                        view: selectedView, viewRequest: null }));
                }
            }
            catch { }
        }
    };
    const selectAndOpenSession = async (targetSessionId, beforeOpen, beforeCatalog) => {
        await branchRequest({ action: 'select-worldline', sessionId: targetSessionId }, beforeCatalog);
        beforeOpen?.();
        openSession(targetSessionId);
    };
    const openSessionPreservingView = async (targetSessionId, sourceSessionId = resolveActiveSessionId(), assertCurrent) => {
        copyViewPreference(targetSessionId, sourceSessionId);
        // The sidebar can follow an accepted catalog before the explicit open.
        // A dock click owns both effects only while its original visit is active.
        await selectAndOpenSession(targetSessionId, assertCurrent, assertCurrent);
    };
    const workspaceIdForSession = (sessionId) => {
        try {
            const items = workspacesService?.list?.getSnapshot?.()?.items ?? [];
            return items.find((workspace) => Array.isArray(workspace?.sessionIds) && workspace.sessionIds.includes(sessionId))?.workspaceId;
        }
        catch {
            return undefined;
        }
    };
    const copyModelSelection = async (sourceBinding, childId) => {
        try {
            const projected = sourceBinding?.session?.projections?.faceOf?.('modelSelection')?.getSnapshot?.();
            const selection = projected?.next ?? projected?.selected ?? projected;
            if (!selection?.provider || !selection?.model)
                return;
            await wakeSessionForState(childId);
            const response = await fetch('/api/roleplay/model-selection', {
                method: 'POST', headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ sessionId: childId, selection: { provider: selection.provider, model: selection.model,
                        ...(selection.reasoningEffort ? { reasoningEffort: selection.reasoningEffort } : {}) } }),
            });
            const result = await response.json();
            if (!response.ok || !result.ok)
                throw new Error(result.error ?? `HTTP ${response.status}`);
        }
        catch (error) {
            toast('新分支已创建，但模型选择未能继承：' + String(errorDetails(error).message ?? error));
        }
    };
    const createFirstTurnBranch = async (sourceSessionId) => withSession(sourceSessionId, async (sourceBinding) => {
        if (!remoteSession?.create)
            throw new Error('会话创建服务尚未就绪');
        const sourceRow = sessionsService?.list?.getSnapshot?.()?.byId?.[sourceSessionId];
        const workspaceId = workspaceIdForSession(sourceSessionId);
        const request = workspaceId
            ? { workspaceId, agentPreset: 'roleplay' }
            : { ...(sourceRow?.cwd ? { cwd: sourceRow.cwd } : {}), agentPreset: 'roleplay' };
        const created = await remoteSession.create(request);
        if (!created?.ok)
            throw remoteFailure('创建首轮分支失败', created);
        if (created.value?.agentPreset && created.value.agentPreset !== 'roleplay') {
            throw new Error(`新分支 preset 异常：${created.value.agentPreset}`);
        }
        const childId = created.value.sessionId;
        await sessionsService?.refresh?.();
        await copyModelSelection(sourceBinding, childId);
        return { childId };
    });
    const waitForBranchOperation = async (operationId, timeoutMs = 15 * 60 * 1000, options = {}) => {
        const deadline = now() + timeoutMs;
        let transientFailures = 0;
        let notAcceptedSince = null;
        let lastOpeningRetryAt = -Infinity;
        while (now() < deadline) {
            let result;
            try {
                result = await branchRequest({ action: 'operation-status', operationId });
                transientFailures = 0;
            }
            catch (error) {
                // A short reconnect must not turn a successfully admitted generation into a
                // deleted branch. Only surface the error after several consecutive polls.
                transientFailures += 1;
                if (transientFailures >= 5)
                    throw error;
            }
            if (result?.status === 'completed')
                return result;
            if (result?.status === 'failed')
                throw new Error(result.error || '分支生成失败');
            // Only the successful prompt ACK proves that this registration reached
            // Native. A missing transport reply still follows admission recovery.
            if (options.promptAcknowledged && result?.status === 'pending' && result.registered && result.requestAccepted === false)
                throw Error('输入已不在新分支队列中，已停止等待。分支已保留，可返回原世界线。');
            if (result?.preTurnRefusal) {
                const error = new Error(`新分支的剧情准备已停止（${result.preTurnRefusal}）。输入保留在新分支队列中。`);
                error.preTurnRefusal = result.preTurnRefusal;
                throw error;
            }
            if (options.openingRetryChildId && result?.status === 'pending'
                && result.operationState === 'waiting-agent'
                && result.registered === true && result.requestAccepted === false
                && result.childSessionId === options.openingRetryChildId
                && now() - lastOpeningRetryAt >= 3000) {
                // The server has durably registered this exact child, but the Agent did
                // not accept a model request. Reuse the same operation; never retry an
                // unknown, generating, or already accepted request.
                lastOpeningRetryAt = now();
                try {
                    const retried = await branchRequest({ action: 'generate-opening', operationId,
                        childSessionId: options.openingRetryChildId });
                    if (retried.status === 'completed')
                        return retried;
                }
                catch (error) {
                    if (Number.isFinite(errorDetails(error).status)
                        && Number(errorDetails(error).status) < 500)
                        throw error;
                }
            }
            if (options.requireRequestAdmission && result?.registered === true && result?.requestAccepted === false) {
                if (notAcceptedSince === null)
                    notAcceptedSince = now();
                if (now() - notAcceptedSince >= Number(options.admissionGraceMs ?? 15000)) {
                    const error = new Error('发送请求未进入新分支；已安全停止等待');
                    error.safeToAbort = true;
                    throw error;
                }
            }
            else {
                notAcceptedSince = null;
            }
            await delay(900);
        }
        throw new Error('等待分支生成完成超时；分支仍保留为待处理状态，可稍后切换回来查看');
    };
    const readAssistantEditText = async (sessionId, messageId, seq) => {
        const result = await branchRequest({ action: 'read-assistant-edit-text', sessionId, messageId, seq });
        return String(result.text ?? '');
    };
    const replaceMessage = async ({ sessionId, role, seq, messageId, text, schemaTaskEdit, onCurrentSaved }) => {
        let currentSaved = false;
        const notify = onCurrentSaved && ((total) => {
            if (currentSaved)
                return;
            currentSaved = true;
            invalidateState(sessionId);
            onCurrentSaved(total);
        });
        try {
            const result = await retryBranchMutation({
                action: 'replace-message', sessionId, role, seq, messageId, text,
                ...(schemaTaskEdit ? { schemaTaskEdit: { ...schemaTaskEdit, operationId: globalThis.crypto.randomUUID() } } : {}),
            }, 4, notify);
            if (!currentSaved)
                invalidateState(sessionId);
            return result;
        }
        catch (error) {
            if (currentSaved && !errorDetails(error).payload)
                throw Error('未能确认其他世界线的同步结果。');
            throw error;
        }
    };
    const branchRequiresReader = async (sessionId) => {
        const response = await fetch('/api/roleplay/author-browser', {
            method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ action: 'generation-requirement', sessionId }),
        });
        const data = JSON.parse(await response.text());
        if (!response.ok || !data.ok || data.kind !== 'generation-requirement')
            throw Error(data.ok ? '酒馆作者交互要求尚未确认。' : data.code);
        return data.requiresReader !== false;
    };
    const forkAndPrompt = async ({ sourceSessionId, sourceView = 'chat', messageId, userSeq, kind, editedText }) => {
        const fromReader = sourceView === 'roleplay-reader';
        const ticket = readerHandoff?.capture(sourceSessionId, { sourceReader: fromReader, requireWaiting: true });
        if (fromReader && !ticket)
            throw Error('酒馆阅读视图尚未就绪，请打开后再操作。');
        let operationId, dispatchedChildId;
        try {
            const prepared = await branchRequest({
                action: 'prepare', sessionId: sourceSessionId, messageId, userSeq, kind,
            });
            operationId = prepared.operationId;
            let promptText = prepared.promptText;
            if (kind === 'player-edit') {
                promptText = editedText;
                if (promptText === null || promptText === undefined)
                    return null;
                promptText = String(promptText).trim();
                if (!promptText)
                    throw new Error('消息不能为空');
            }
            return await withSession(sourceSessionId, async (sourceBinding) => {
                if (sourceBinding?.session?.getSnapshot?.()?.running)
                    throw new Error('请等待当前一轮完成后再创建分支');
                const created = await branchRequest({ action: 'create-worldline', operationId: prepared.operationId, sessionId: sourceSessionId });
                const childId = created.childSessionId;
                ticket?.arm(childId);
                // The Native list normally learns about the new child from session/added.
                // Pull the list only when the exact child still needs to be discovered.
                copyViewPreference(childId, sourceSessionId, sourceView);
                if (!isRoleplaySession(childId))
                    await sessionsService.refresh();
                return withSession(childId, async (childBinding) => {
                    await copyModelSelection(sourceBinding, childId);
                    ticket?.assertActive();
                    const submission = childBinding.session.beginSubmission({ mode: 'queue', text: promptText, attachments: [] });
                    try {
                        await registerBranchOperation({
                            operationId: prepared.operationId,
                            childSessionId: childId,
                            requestId: submission.requestId,
                            promptText,
                        }, ticket?.markChildRegistered);
                    }
                    catch (error) {
                        submission.abandon();
                        throw error;
                    }
                    let requiresReader;
                    try {
                        ticket?.assertActive();
                        requiresReader = await branchRequiresReader(childId);
                        ticket?.assertActive();
                        if (requiresReader) {
                            if (!ticket)
                                throw Error('酒馆阅读视图尚未就绪，请打开后再操作。');
                            if (!fromReader)
                                copyViewPreference(childId, sourceSessionId, 'roleplay-reader');
                        }
                        ticket?.resolveAuthorRequirement(requiresReader);
                        await selectAndOpenSession(childId, ticket?.assertActive);
                        if (requiresReader)
                            await ticket.wait();
                    }
                    catch (error) {
                        submission.abandon();
                        throw error;
                    }
                    const abortAfterDispatch = async (failure, abandon) => {
                        let aborted;
                        try {
                            aborted = await branchRequest({ action: 'abort', operationId: prepared.operationId });
                        }
                        catch (abortError) {
                            await openSessionPreservingView(sourceSessionId, childId);
                            if (branchAlreadyEnded(abortError))
                                throw abortError;
                            throw Error('暂时无法确认分支接纳或撤销结果。请稍后查看原分支。');
                        }
                        if (aborted.alreadyAccepted) {
                            try {
                                await waitForBranchOperation(prepared.operationId);
                                invalidateState(sourceSessionId);
                                invalidateState(childId);
                                return childId;
                            }
                            catch (acceptedError) {
                                await openSessionPreservingView(sourceSessionId, childId);
                                throw Error('发送已被服务器接纳，但未能确认最终结果：' + String(errorDetails(acceptedError).message ?? acceptedError));
                            }
                        }
                        if (abandon)
                            submission.abandon();
                        await openSessionPreservingView(sourceSessionId, childId);
                        throw failure;
                    };
                    let result;
                    try {
                        const dispatch = () => {
                            dispatchedChildId = childId;
                            return childBinding.session.prompt([{ type: 'text', text: promptText }], 'queue', undefined, submission.requestId);
                        };
                        result = await (ticket ? ticket.consume(dispatch, requiresReader) : dispatch());
                    }
                    catch (error) {
                        if (!dispatchedChildId) {
                            submission.abandon();
                            throw error;
                        }
                        // A transport exception does not prove commands/prompt was rejected: the
                        // server may already be generating. Observe the durable requestId-linked
                        // operation first; only an explicit no-admission timeout is safe to abort.
                        try {
                            await waitForBranchOperation(prepared.operationId, 15 * 60 * 1000, {
                                requireRequestAdmission: true,
                                admissionGraceMs: 15000,
                            });
                            invalidateState(sourceSessionId);
                            invalidateState(childId);
                            return childId;
                        }
                        catch (observedError) {
                            if (errorDetails(observedError).preTurnRefusal)
                                throw observedError;
                            if (errorDetails(observedError).safeToAbort)
                                return abortAfterDispatch(observedError, true);
                            await openSessionPreservingView(sourceSessionId, childId);
                            throw new Error(`${String(errorDetails(error).message ?? error)}；且未能确认分支最终状态：${String(errorDetails(observedError).message ?? observedError)}`);
                        }
                    }
                    if (!result?.ok) {
                        return abortAfterDispatch(remoteFailure(kind === 'player-edit' ? '修改后发送失败' : '重新生成失败', result), false);
                    }
                    try {
                        await waitForBranchOperation(prepared.operationId, undefined, { promptAcknowledged: true });
                    }
                    finally {
                        invalidateState(sourceSessionId);
                        invalidateState(childId);
                    }
                    return childId;
                });
            });
        }
        catch (error) {
            if (errorDetails(error).preTurnRefusal && dispatchedChildId && resolveActiveSessionId() === dispatchedChildId) {
                try {
                    await openSessionPreservingView(sourceSessionId, dispatchedChildId, () => {
                        const active = resolveActiveSessionId();
                        if (active !== dispatchedChildId && active !== sourceSessionId)
                            throw Error('已切换到其他世界线');
                    });
                }
                catch {
                    throw Error(`${String(errorDetails(error).message ?? error)} 可手动切回原世界线。`);
                }
            }
            // The operation ID owns rollback. Lost registration may already have
            // committed, so keep its recovery record and never submit a new request.
            if (!dispatchedChildId && operationId && !errorDetails(error).operationStateUnknown) {
                let aborted;
                try {
                    aborted = await branchRequest({ action: 'abort', operationId, sessionId: sourceSessionId });
                }
                catch (abortError) {
                    if (branchAlreadyEnded(abortError))
                        throw abortError;
                    throw Error(String(errorDetails(error).message ?? error) + '；分支清理结果未确认，原操作已保留。');
                }
                finally {
                    // A failed selection can leave the source mounted. Refresh its
                    // branch pager after recovery without waking it on successful handoff.
                    invalidateState(sourceSessionId);
                }
                if (aborted.alreadyAccepted)
                    throw Error('原请求已被接纳，已保留其分支和执行结果。');
            }
            throw error;
        }
        finally {
            ticket?.close();
        }
    };
    const regenerateProgrammaticOpening = async ({ sourceSessionId, messageId, seq }) => withSession(sourceSessionId, async (sourceBinding) => {
        if (sourceBinding.session.getSnapshot?.()?.running)
            throw new Error('请等待当前一轮完成后再重新生成开场');
        // Keep only the operation identity, never the card or generated text. A
        // reload must consult the durable server operation before issuing a new one.
        const key = `dsh.nexttavern.opening-regenerate.v1.${encodeURIComponent(JSON.stringify([sourceSessionId, messageId, seq]))}`;
        const clearIndex = () => {
            try {
                localStorage.removeItem(key);
            }
            catch { }
        };
        let index = null;
        let saved;
        try {
            saved = localStorage.getItem(key);
        }
        catch {
            // An unreadable index may still refer to an admitted generation. Never
            // interpret a storage error as absence and prepare another operation.
            throw new Error('无法读取开场操作恢复标识；为避免重复生成，已停止提交。请检查浏览器站点存储后重试');
        }
        if (saved) {
            try {
                const parsed = JSON.parse(saved);
                if (parsed && typeof parsed === 'object') {
                    const record = parsed;
                    if (record.schemaVersion === 1 && record.sourceSessionId === sourceSessionId
                        && record.messageId === messageId && record.seq === seq
                        && typeof record.operationId === 'string' && record.operationId.length > 0
                        && typeof record.createdAt === 'number' && Number.isFinite(record.createdAt)
                        && (record.childSessionId === undefined || typeof record.childSessionId === 'string')) {
                        index = record;
                    }
                }
            }
            catch { }
            if (!index)
                clearIndex();
        }
        let observed = null;
        if (index) {
            observed = await branchRequest({ action: 'operation-status', operationId: index.operationId });
            if (observed.operationId && observed.operationId !== index.operationId) {
                throw new Error('开场操作标识与服务端回执不一致；已停止提交');
            }
            if (index.childSessionId && observed.childSessionId
                && index.childSessionId !== observed.childSessionId) {
                throw new Error('开场操作的会话标识已变化；已停止提交，请核对操作状态');
            }
            if (observed.status === 'failed') {
                clearIndex();
                throw new Error(observed.error || '上一次开场生成失败；请再次点击创建新分支');
            }
            if (observed.status === 'prepared' && now() - index.createdAt > 15 * 60 * 1000) {
                clearIndex();
                throw new Error('上一次开场操作已过期；请再次点击创建新分支');
            }
            if (!['prepared', 'pending', 'completed'].includes(String(observed.status))) {
                throw new Error('开场操作状态无法确认；已停止提交，请稍后重试');
            }
        }
        else {
            const prepared = await branchRequest({
                action: 'prepare', kind: 'opening-regenerate', sessionId: sourceSessionId, messageId, seq,
            });
            index = { schemaVersion: 1, sourceSessionId, messageId, seq,
                operationId: prepared.operationId, createdAt: now() };
            // If the identity cannot be persisted, do not start a model request that
            // the next page load cannot safely find again.
            try {
                localStorage.setItem(key, JSON.stringify(index));
            }
            catch {
                throw new Error(`无法保存开场操作恢复标识；尚未提交模型请求。请检查浏览器站点存储后重试（操作 ${prepared.operationId}）`);
            }
        }
        const operationId = index.operationId;
        const assertOpeningChild = (reply, childId) => {
            if (reply.operationId && reply.operationId !== operationId) {
                throw new Error('开场操作标识与服务端回执不一致；已停止提交');
            }
            if (reply.childSessionId && reply.childSessionId !== childId) {
                throw new Error('开场操作的会话标识已变化；已停止提交，请核对操作状态');
            }
        };
        if (observed?.status === 'pending' || observed?.status === 'completed') {
            const childId = observed.childSessionId;
            if (!childId)
                throw new Error('开场操作缺少会话标识；已停止提交，请核对操作状态');
            if (observed.status === 'pending') {
                const sourceHost = startPendingOpeningSource?.({ sourceSessionId, childSessionId: childId, operationId });
                try {
                    const settled = await waitForBranchOperation(operationId, 15 * 60 * 1000, { openingRetryChildId: childId });
                    assertOpeningChild(settled, childId);
                }
                finally {
                    sourceHost?.dispose();
                }
            }
            invalidateState(sourceSessionId);
            invalidateState(childId);
            await openSessionPreservingView(childId, sourceSessionId);
            clearIndex();
            return childId;
        }
        const created = await retryBranchMutation({
            action: 'create-worldline', operationId, sessionId: sourceSessionId,
        });
        const childId = created.childSessionId;
        if (!childId)
            throw new Error('开场新分支缺少会话标识；请核对操作状态');
        assertOpeningChild(created, childId);
        if (index.childSessionId && index.childSessionId !== childId) {
            throw new Error('开场操作的会话标识已变化；已停止提交，请核对操作状态');
        }
        index.childSessionId = childId;
        try {
            localStorage.setItem(key, JSON.stringify(index));
        }
        catch { }
        if (!isRoleplaySession(childId))
            await sessionsService.refresh();
        if (!created.conversations)
            await loadConversations();
        await copyModelSelection(sourceBinding, childId);
        // Once the server may have admitted generation, a lost response is not
        // permission to submit another model request or delete the reserved child.
        const sourceHost = startPendingOpeningSource?.({ sourceSessionId, childSessionId: childId, operationId });
        try {
            let generated = null;
            try {
                generated = await branchRequest({
                    action: 'generate-opening', operationId, childSessionId: childId,
                });
            }
            catch (error) {
                if (Number.isFinite(errorDetails(error).status) && Number(errorDetails(error).status) < 500) {
                    await openSessionPreservingView(sourceSessionId, childId);
                    throw error;
                }
            }
            if (generated)
                assertOpeningChild(generated, childId);
            try {
                if (generated?.status !== 'completed') {
                    const settled = await waitForBranchOperation(operationId, 15 * 60 * 1000, { openingRetryChildId: childId });
                    assertOpeningChild(settled, childId);
                }
                invalidateState(sourceSessionId);
                invalidateState(childId);
                await openSessionPreservingView(childId, sourceSessionId);
                clearIndex();
                return childId;
            }
            catch (error) {
                await openSessionPreservingView(sourceSessionId, childId);
                throw error;
            }
        }
        finally {
            sourceHost?.dispose();
        }
    });
    const forkWithoutUserTurn = async ({ sourceSessionId, userSeq }) => {
        const prepared = await branchRequest({
            action: 'prepare', sessionId: sourceSessionId, userSeq, kind: 'delete-user',
        });
        const created = await branchRequest({ action: 'create-worldline', operationId: prepared.operationId, sessionId: sourceSessionId });
        const childId = created.childSessionId;
        if (!isRoleplaySession(childId))
            await sessionsService.refresh();
        await registerBranchOperation({
            operationId: prepared.operationId,
            childSessionId: childId,
            promptText: '',
        });
        invalidateState(sourceSessionId);
        invalidateState(childId);
        await openSessionPreservingView(childId, sourceSessionId);
        return childId;
    };
    const openNativeBranch = async (member, assertCurrent) => {
        if (!member?.sessionId)
            return;
        if (member.draftText) {
            try {
                const key = `dsh.conversation.${member.sessionId}`, saved = JSON.parse(localStorage.getItem(key) ?? '{}');
                if (!saved.draft)
                    localStorage.setItem(key, JSON.stringify({ ...saved, draft: member.draftText }));
            }
            catch {
                toast('草稿暂时未能填入。可返回原世界线的故障记录再次恢复。');
            }
        }
        await openSessionPreservingView(member.sessionId, undefined, assertCurrent);
    };
    return { saveState,
        branchRequest,
        runMaintenance,
        registerBranchOperation,
        retryBranchMutation,
        prepareCleanWorldline,
        retryStoryArchive,
        retryPublishedInput,
        readCleanWorldline,
        repairActiveConversationDraft,
        openSessionPreservingView,
        createFirstTurnBranch,
        waitForBranchOperation,
        replaceMessage,
        readAssistantEditText,
        forkAndPrompt,
        regenerateProgrammaticOpening,
        forkWithoutUserTurn,
        openNativeBranch };
}
