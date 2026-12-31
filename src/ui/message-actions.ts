import type * as ReactAPI from 'react';
import type { createRoleplayActions, MessageActionView, SchemaTaskEditMode } from './session-actions.js';
import type { StateChangeListener, StateReply } from './state-store.js';
interface BranchGroup {
    currentOrdinal?: number;
    members?: {
        sessionId: string;
    }[];
}
interface TaskArtifactSummary {
    sha256: string;
    kind: 'patch' | 'unchanged' | 'cleared';
    operationCount: number;
}
function messageActionError(error: unknown, currentSaved = false): string {
    const message = String(error && typeof error === 'object' && 'message' in error ? error.message : error);
    if (message === 'AUTHOR_HOST_HISTORY_UNAVAILABLE') {
        const reason = '暂时无法加载这段剧情的历史作者执行环境。';
        if (currentSaved) return reason + '请刷新查看其余世界线的同步结果。';
        const payload = error && typeof error === 'object' && 'payload' in error ? error.payload : null;
        const progress = payload && typeof payload === 'object' && 'sharedSaveProgress' in payload
            ? payload.sharedSaveProgress : undefined;
        if (progress === 'unpublished') return reason + '本次修改尚未发布到关联世界线。';
        if (progress === 'published') return reason + '共享版本已发布，请刷新核对各世界线的同步结果。';
        if (progress === 'partial') return reason + '部分世界线已保存，请刷新核对其余世界线。';
        return reason + '请刷新核对保存结果。';
    }
    const editErrors: Record<string, string> = {
        SCHEMA_TASK_EDIT_ARTIFACT_CHANGED: '状态更新已在其他窗口改变，请关闭后重新打开编辑。',
        SCHEMA_TASK_EDIT_TARGET_REQUIRED: '这条回复已有附属状态更新，请重新打开编辑后选择保存方式。',
        SCHEMA_TASK_EDIT_PENDING: '前一次编辑尚未完成，请稍后重试。',
        SCHEMA_TASK_EDIT_BASIS_CHANGED: '会话在保存期间发生变化，请核对草稿后重新保存。',
        SCHEMA_TASK_EDIT_NOT_APPLIED: '此世界线未完成上次保存，草稿已保留，请重新保存。',
        SCHEMA_TASK_EDIT_OPERATION_CONFLICT: '该编辑已被更新，请保留草稿并重新打开当前版本。',
        SCHEMA_MAINTENANCE_REVISION_REQUIRED: '这段剧情已有状态更新，请重新打开编辑器选择更新处理方式，或重新生成该回复。',
        NUMERICAL_EDIT_BEFORE_BASIS: '这段开场决定了初始数值，不能直接改写。草稿已保留，可以从原开场重新生成。',
        SCHEMA_TASK_EDIT_FANOUT_BASIS_UNAVAILABLE: '关联世界线暂不可用，请刷新分支后重新保存。',
        SCHEMA_TASK_EDIT_FANOUT_TARGET_UNPROVEN: '关联世界线的玩家消息暂不可用，请刷新分支后重新保存。',
        SCHEMA_TASK_EDIT_FANOUT_PENDING: '关联世界线仍在生成，请等待完成后再保存。',
    };
    return editErrors[message] ?? message;
}
export interface MessageActionState extends StateReply {
    programmaticOpeningActionAnchor?: {
        messageId: string;
        displayMessageId?: string;
        inheritedFrom?: string;
        seq: number;
        turn: number;
    } | null;
    userActionsBySeq?: Record<string, {
        assistantMessageId?: string;
        canTruncate?: boolean;
        group?: BranchGroup;
        editConflict?: {
            operationId: string;
            requestedText: string;
            reason: 'native-cut-changed' | 'source-changed';
        };
    }>;
    deletedBranchMessageIds?: string[];
    assistantActionAnchorsByTurn?: Record<string, {
        messageId: string;
        seq: number;
        archived?: true;
        taskArtifact?: TaskArtifactSummary;
    }>;
    numericalState?: {lastTaskResultCanonicalSeq?: number};
    internalAssistantMessageIds?: string[];
    internalMaintenanceTurns?: number[];
    failedTurnRecoveryByTurn?: Record<string, unknown>;
    failedTurnBranchGroupByTurn?: Record<string, BranchGroup>;
    branchGroupsByMessageId?: Record<string, BranchGroup>;
    inheritedAssistantMessageIds?: string[];
}
type Actions = ReturnType<typeof createRoleplayActions>;
interface ComponentDependencies extends Pick<Actions, 'replaceMessage' | 'readAssistantEditText' | 'forkAndPrompt' |
    'forkWithoutUserTurn' | 'openNativeBranch' | 'retryBranchMutation'> {
    regenerateProgrammaticOpening?: (input: {sourceSessionId: string; messageId: string; seq: number}) => Promise<unknown>;
    React: typeof ReactAPI;
    isRoleplaySession(id: string): boolean;
    fetchState(id: string, force?: boolean): Promise<MessageActionState>;
    subscribeState(id: string, listener: StateChangeListener): () => void;
    invalidateState(id: string): void;
    applyImmersive(on: boolean): void;
    readImmersive(): boolean;
    toast(message: string): void;
    confirmWithDialog(document: Document, message: string, options?: {
        title?: string;
        confirmLabel?: string;
        cancelLabel?: string;
    }): Promise<boolean>;
    runCommand(id: string, command: string): unknown | PromiseLike<unknown>;
}
type EditorProps = {
    title: string;
    initialText: string;
    busy?: boolean;
    taskArtifact?: TaskArtifactSummary;
    suffixHint?: string;
    onClose(): void;
    onSave(text: string, mode?: SchemaTaskEditMode): unknown;
} & ({
    allowSend: true;
    onSend(text: string): unknown;
} | {
    allowSend?: false;
    onSend?: never;
});
interface UserActionProps {
    sessionId: string;
    sourceView?: MessageActionView;
    seq?: number | string;
    text?: string;
}
interface AssistantActionProps {
    sessionId: string;
    sourceView?: MessageActionView;
    turn?: number;
    messageId?: string;
    text?: string;
}
export function isProgrammaticOpeningAction(state: MessageActionState | null, turn: number | undefined, messageId: string) {
    const anchor = state?.programmaticOpeningActionAnchor;
    return !!anchor && !!messageId && (messageId === anchor.messageId || messageId === anchor.displayMessageId)
        && Number.isSafeInteger(anchor.seq) && anchor.seq >= 0
        && Number.isSafeInteger(anchor.turn) && anchor.turn >= 0 && turn === anchor.turn;
}
export function createMessageActionComponents({
    React,
    isRoleplaySession,
    fetchState,
    subscribeState,
    invalidateState,
    applyImmersive,
    readImmersive,
    toast,
    confirmWithDialog,
    runCommand,
    replaceMessage,
    readAssistantEditText,
    forkAndPrompt,
    regenerateProgrammaticOpening,
    forkWithoutUserTurn,
    openNativeBranch,
    retryBranchMutation
}: ComponentDependencies) {
    const ICONS = {
        regenerate: React.createElement('svg', {
            width: 14,
            height: 14,
            viewBox: '0 0 24 24',
            fill: 'none',
            stroke: 'currentColor',
            strokeWidth: 2,
            strokeLinecap: 'round',
            strokeLinejoin: 'round'
        }, React.createElement('path', {
            d: 'M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8'
        }), React.createElement('path', {
            d: 'M21 3v5h-5'
        })),
        download: React.createElement('svg', {
            width: 14,
            height: 14,
            viewBox: '0 0 24 24',
            fill: 'none',
            stroke: 'currentColor',
            strokeWidth: 2,
            strokeLinecap: 'round',
            strokeLinejoin: 'round'
        }, React.createElement('path', {
            d: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4'
        }), React.createElement('polyline', {
            points: '7 10 12 15 17 10'
        }), React.createElement('line', {
            x1: 12, y1: 15, x2: 12, y2: 3
        })),
        edit: React.createElement('svg', {
            width: 14,
            height: 14,
            viewBox: '0 0 24 24',
            fill: 'none',
            stroke: 'currentColor',
            strokeWidth: 2,
            strokeLinecap: 'round',
            strokeLinejoin: 'round'
        }, React.createElement('path', {
            d: 'M12 20h9'
        }), React.createElement('path', {
            d: 'M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z'
        })),
        trash: React.createElement('svg', {
            width: 14,
            height: 14,
            viewBox: '0 0 24 24',
            fill: 'none',
            stroke: 'currentColor',
            strokeWidth: 2,
            strokeLinecap: 'round',
            strokeLinejoin: 'round'
        }, React.createElement('path', {
            d: 'M3 6h18'
        }), React.createElement('path', {
            d: 'M8 6V4h8v2'
        }), React.createElement('path', {
            d: 'M19 6l-1 14H6L5 6'
        }), React.createElement('path', {
            d: 'M10 11v5M14 11v5'
        })),
        removeTurn: React.createElement('svg', {
            width: 14,
            height: 14,
            viewBox: '0 0 24 24',
            fill: 'none',
            stroke: 'currentColor',
            strokeWidth: 2,
            strokeLinecap: 'round',
            strokeLinejoin: 'round'
        }, React.createElement('path', {
            d: 'M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h7'
        }), React.createElement('path', {
            d: 'm16 5 5 5M21 5l-5 5'
        })),
        chevronLeft: React.createElement('svg', {
            width: 12,
            height: 12,
            viewBox: '0 0 24 24',
            fill: 'none',
            stroke: 'currentColor',
            strokeWidth: 2,
            strokeLinecap: 'round',
            strokeLinejoin: 'round'
        }, React.createElement('polyline', {
            points: '15 18 9 12 15 6'
        })),
        chevronRight: React.createElement('svg', {
            width: 12,
            height: 12,
            viewBox: '0 0 24 24',
            fill: 'none',
            stroke: 'currentColor',
            strokeWidth: 2,
            strokeLinecap: 'round',
            strokeLinejoin: 'round'
        }, React.createElement('polyline', {
            points: '9 18 15 12 9 6'
        })),
        copy: React.createElement('svg', {
            width: 14,
            height: 14,
            viewBox: '0 0 24 24',
            fill: 'none',
            stroke: 'currentColor',
            strokeWidth: 2,
            strokeLinecap: 'round',
            strokeLinejoin: 'round'
        }, React.createElement('rect', {
            x: 9, y: 9, width: 11, height: 11, rx: 2
        }), React.createElement('path', {
            d: 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1'
        })),
    };
    const actionIconButton = (
        title: string,
        icon: ReactAPI.ReactNode,
        onClick: ReactAPI.MouseEventHandler<HTMLButtonElement>,
        extra: ReactAPI.ButtonHTMLAttributes<HTMLButtonElement> & {
        key?: string;
        } = {}
    ) => React.createElement('button', {
        type: 'button', className: 'dsh-rp-icon-btn', title, 'aria-label': title, onClick, ...extra
    }, icon);
    function MessageEditor({
        title, initialText, allowSend = false, busy = false, taskArtifact, suffixHint, onClose, onSave, onSend
    }: EditorProps) {
        const [text, setText] = React.useState(String(initialText ?? ''));
        const [editMode, setEditMode] = React.useState<SchemaTaskEditMode>('retain');
        const dialogRef = React.useRef<HTMLDialogElement>(null);
        React.useEffect(() => {
            setText(String(initialText ?? ''));
            setEditMode('retain');
        }, [initialText]);
        React.useLayoutEffect(() => {
            // Native conversation ancestors establish their own stacking context.
            // Enter the browser top layer so author status overlays cannot intercept
            // editing, saving or sending; native modality also contains keyboard focus.
            const dialog = dialogRef.current;
            if (dialog && !dialog.open)
                dialog.showModal();
            return () => {
                if (dialog?.open)
                    dialog.close();
            };
        }, []);
        const ready = text.trim().length > 0 && !busy;
        const save = () => onSave(text, taskArtifact ? editMode : undefined);
        return React.createElement('dialog', {
            className: 'dsh-rp-edit-backdrop',
            ref: dialogRef,
            role: 'dialog',
            'aria-modal': 'true',
            'aria-label': title,
            onCancel: (event: ReactAPI.SyntheticEvent<HTMLDialogElement>) => {
                event.preventDefault();
                if (!busy)
                    onClose();
            },
            onMouseDown: (event) => {
                if (event.target === event.currentTarget && !busy)
                    onClose();
            },
        }, React.createElement('div', {
            className: 'dsh-rp-edit-card'
        }, React.createElement('div', {
            className: 'dsh-rp-edit-title'
        }, title), taskArtifact ? React.createElement('label', {
            className: 'dsh-rp-edit-state-mode'
        }, '本条回复的状态更新', React.createElement('select', {
            value: editMode, disabled: busy, 'aria-label': '本条回复的状态更新方式',
            onChange: (event: ReactAPI.ChangeEvent<HTMLSelectElement>) => setEditMode(event.target.value as SchemaTaskEditMode),
        }, React.createElement('option', {value: 'retain'}, '只改正文，保留原更新操作'),
        React.createElement('option', {value: 'replace'}, '用正文中的更新块替换原操作'),
        React.createElement('option', {value: 'clear'}, '清除本条回复的原更新操作')),
        React.createElement('span', {className: 'dsh-rp-edit-state-note'}, editMode === 'retain'
            ? `保留原有 ${taskArtifact.operationCount} 项操作，在新状态上重新执行；正文不能包含新的更新块。`
            : editMode === 'replace'
                ? '请在正文中写入合法更新块；保存时用它替换原操作，格式错误会阻止保存。'
                : '明确清除本条附属操作；请同时移除正文中的更新块。')) : null,
        suffixHint ? React.createElement('p', {className: 'dsh-rp-edit-state-note'}, suffixHint) : null,
        React.createElement('textarea', {
            className: 'dsh-rp-edit-textarea',
            'aria-label': '消息正文',
            value: text,
            autoFocus: true,
            disabled: busy,
            onChange: (event: ReactAPI.ChangeEvent<HTMLTextAreaElement>) => setText(event.target.value),
            onKeyDown: (event: ReactAPI.KeyboardEvent<HTMLTextAreaElement>) => {
                if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && ready)
                    save();
            },
        }), React.createElement('div', {
            className: 'dsh-rp-edit-buttons'
        }, React.createElement('span', {
            className: 'dsh-rp-edit-hint'
        }, allowSend
            ? '保存：原地修改；发送：新建玩家分支并生成剧情'
            : taskArtifact || suffixHint ? '保存按上述选择重新结算，不调用模型'
                : '保存只修改当前 Agent 回复，不调用模型'), React.createElement('button', {
            type: 'button', className: 'dsh-rp-edit-action', disabled: busy, onClick: onClose
        }, '取消'), React.createElement('button', {
            type: 'button', className: 'dsh-rp-edit-action', disabled: !ready, onClick: save
        }, '保存'), allowSend
            ? React.createElement('button', {
                type: 'button',
                className: 'dsh-rp-edit-action',
                'data-primary': 'true',
                disabled: !ready,
                onClick: () => onSend!(text)
            }, '发送')
            : null)));
    }
    function useRoleplayState(sessionId: string) {
        const [state, setState] = React.useState<MessageActionState | null>(() => isRoleplaySession(sessionId) ? null : {
            preset: 'other'
        });
        const [revision, setRevision] = React.useState(0);
        const reload = React.useCallback(async () => {
            if (!isRoleplaySession(sessionId))
                return {
                    preset: 'other'
                };
            const data = await fetchState(sessionId, true);
            setState(data);
            return data;
        }, [sessionId]);
        React.useEffect(() => {
            if (!sessionId || !isRoleplaySession(sessionId)) {
                setState({
                    preset: 'other'
                });
                return;
            }
            let alive = true;
            fetchState(sessionId).then((data) => {
                if (!alive)
                    return;
                if (data?.preset === 'roleplay')
                    applyImmersive(readImmersive());
                setState(data);
            }).catch(() => {
                if (alive)
                    setState({
                        preset: 'other'
                    });
            });
            const unsubscribe = subscribeState(sessionId, scope => {
                // A display-only change keeps the branch and recovery anchors.
                if (alive && scope !== 'display')
                    setRevision((value) => value + 1);
            });
            return () => {
                alive = false;
                unsubscribe();
            };
        }, [sessionId]);
        React.useEffect(() => {
            if (!sessionId || !isRoleplaySession(sessionId) || revision === 0)
                return;
            let alive = true;
            fetchState(sessionId, true).then((data) => {
                if (alive)
                    setState(data);
            }).catch(() => {
            });
            return () => {
                alive = false;
            };
        }, [sessionId, revision]);
        return [state, reload] as const;
    }
    function UserActions(props: UserActionProps) {
        const sessionId = props.sessionId;
        const seq = Number(props.seq);
        const initialText = String(props.text ?? '');
        const [state, reload] = useRoleplayState(sessionId);
        const [busy, setBusy] = React.useState(false);
        const [editDraft, setEditDraft] = React.useState<{text: string; conflict: boolean} | null>(null);
        const [syncingTargets,setSyncingTargets] = React.useState(0);
        if (state === null || state?.preset !== 'roleplay')
            return React.createElement('span');
        const info = state?.userActionsBySeq?.[String(seq)] ?? null;
        const outsideWindow = !!state.userActionsBySeq && !info;
        const deleted = Array.isArray(state?.deletedBranchMessageIds)
            &&
                state.deletedBranchMessageIds.includes(String(info?.assistantMessageId ?? ''));
        if (deleted)
            return React.createElement('span', {
                className: 'dsh-rp-deleted'
            }, '此剧情版本已删除（只读）');
        const group = info?.group ?? null;
        const members = Array.isArray(group?.members) ? group.members : [];
        const currentIndex = group ? Math.max(0, Number(group.currentOrdinal) - 1) : -1;
        const perform = async (operation: () => unknown | PromiseLike<unknown>) => {
            if (busy)
                return;
            setBusy(true);
            try {
                await operation();
            }
            catch (error) {
                toast(messageActionError(error));
            }
            finally {
                setBusy(false);
            }
        };
        const editor = editDraft ? React.createElement(MessageEditor, {
            title: '修改玩家消息',
            initialText: editDraft.text,
            allowSend: true,
            suffixHint: (editDraft.conflict ? '上次保存尚未应用到本世界线，已恢复待保存草稿；请重新保存。' : '')
                + '保存应用到同一玩家消息版本的全部关联世界线；后续附属更新操作保留，并按各自的新状态重新执行，不调用模型。',
            busy,
            onClose: () => {
                if (!busy)
                    setEditDraft(null);
            },
            onSave: (text) => perform(async () => {
                let savedHere = false;
                try {
                    await replaceMessage({
                        sessionId, role: 'user', seq, text,
                        schemaTaskEdit: {schemaVersion: 1, suffix: 'retain'},
                        onCurrentSaved: total => {
                            savedHere = true;
                            setEditDraft(null);
                            setSyncingTargets(total);
                        },
                    });
                } catch (error) {
                    if (savedHere) throw Error('当前世界线已保存。' + messageActionError(error, true));
                    throw error;
                } finally {
                    setSyncingTargets(0);
                }
                setEditDraft(null);
                await reload();
                toast('玩家消息已保存到全部关联世界线');
            }),
            onSend: (text) => perform(async () => {
                await forkAndPrompt({
                    sourceSessionId: sessionId,
                    sourceView: props.sourceView ?? 'chat',
                    userSeq: seq,
                    kind: 'player-edit',
                    editedText: text,
                });
                setEditDraft(null);
            }),
        }) : null;
        return React.createElement(React.Fragment, null, React.createElement('span', {
            className: 'dsh-rp-actions'
        }, group && members.length > 0 ? [
            actionIconButton('上一个玩家消息分支', ICONS.chevronLeft, () => perform(() => openNativeBranch(members[currentIndex - 1])), {
                key: 'upl', disabled: busy || currentIndex <= 0
            }),
            React.createElement('span', {
                key: 'upp', className: 'dsh-rp-pager', title: '玩家消息分支'
            }, `${currentIndex + 1}/${members.length}`),
            actionIconButton('下一个玩家消息分支', ICONS.chevronRight, () => perform(() => openNativeBranch(members[currentIndex + 1])), {
                key: 'upr', disabled: busy || currentIndex < 0 || currentIndex >= members.length - 1
            }),
        ] : null, actionIconButton(outsideWindow ? '这条玩家消息已移出剧情窗口，只能查看'
            : info?.editConflict ? '上次保存未应用，打开草稿重新保存' : '修改玩家消息',
            info?.editConflict ? React.createElement('span', {'aria-hidden': true}, '!') : ICONS.edit,
            () => setEditDraft({text: info?.editConflict?.requestedText ?? initialText, conflict: !!info?.editConflict}), {
            disabled: busy || outsideWindow || !Number.isSafeInteger(seq)
        }), actionIconButton('删除这条玩家消息及其全部后续内容', ICONS.removeTurn, () => perform(async () => {
            if (!await confirmWithDialog(document, '从这里截断当前剧情？这条玩家消息及全部后续内容不会进入新分支；原始审计日志仍可恢复。', {
                title: '截断当前剧情', confirmLabel: '确认截断'
            }))
                return;
            await forkWithoutUserTurn({
                sourceSessionId: sessionId, userSeq: seq
            });
        }), {
            disabled: busy || (!info?.assistantMessageId && !info?.canTruncate)
        })), syncingTargets > 0 ? React.createElement('span', {role:'status', className:'dsh-rp-save-status'},
            `当前世界线已保存，正在同步关联世界线（共 ${syncingTargets} 条）`) : null, editor);
    }
    function AssistantActions(props: AssistantActionProps) {
        const sessionId = props.sessionId;
        const [state, reload] = useRoleplayState(sessionId);
        // Official error tails lack a closing message. A completed story before
        // failed maintenance still owns its ordinary regenerate/version actions.
        const anchor = state?.assistantActionAnchorsByTurn?.[String(props.turn)];
        const renderedMessageId = String(props.messageId ?? '');
        const messageId = String(anchor?.messageId || renderedMessageId);
        const taskArtifact = anchor?.messageId === messageId ? anchor.taskArtifact : undefined;
        const lastTaskSeq = state?.numericalState?.lastTaskResultCanonicalSeq;
        const affectedSuffix = !!taskArtifact || (anchor?.messageId === messageId
            && lastTaskSeq !== undefined && anchor.seq <= lastTaskSeq);
        const programmaticOpening = isProgrammaticOpeningAction(state, props.turn, messageId);
        // Branch navigation owns the requested opening. Edits still target
        // the displayed terminal prose, which may be a later model step.
        const branchMessageId = programmaticOpening ? state!.programmaticOpeningActionAnchor!.messageId : messageId;
        const openingOwner = programmaticOpening ? state?.programmaticOpeningActionAnchor?.inheritedFrom : undefined;
        const initialText = props.messageId === messageId ? String(props.text ?? '') : '';
        const [busy, setBusy] = React.useState(false);
        const [editDraft, setEditDraft] = React.useState<{
            messageId: string; text: string; taskArtifact?: TaskArtifactSummary; affectedSuffix: boolean;
        } | null>(null);
        // 非 roleplay 会话：不渲染任何按钮（普通模式保持原版外观）
        if (state === null || state?.preset !== 'roleplay') {
            return React.createElement('span');
        }
        if (state?.internalAssistantMessageIds?.includes(renderedMessageId)
            || state?.internalMaintenanceTurns?.includes(Number(props.turn)))
            return React.createElement('span');
        const validRecoverySeq = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
        const stateRecoverySeq = state?.failedTurnRecoveryByTurn?.[String(props.turn)];
        const recoverySeq = validRecoverySeq(stateRecoverySeq) ? stateRecoverySeq : null;
        const recoveryAvailable = recoverySeq !== null;
        const failureGroup = recoveryAvailable ? state?.failedTurnBranchGroupByTurn?.[String(props.turn)] ?? null : null;
        const group = failureGroup ?? state?.branchGroupsByMessageId?.[branchMessageId] ?? null;
        const deleted = !recoveryAvailable && Array.isArray(state?.deletedBranchMessageIds)
            && (state.deletedBranchMessageIds.includes(renderedMessageId) || state.deletedBranchMessageIds.includes(messageId));
        if (deleted)
            return React.createElement('span', {
                className: 'dsh-rp-deleted'
            }, '此回复版本已删除（只读）');
        const inheritedIds = state.inheritedAssistantMessageIds;
        const inherited = inheritedIds?.includes(messageId) || (!programmaticOpening && inheritedIds?.includes(renderedMessageId));
        const inheritedVersion = inherited || !!openingOwner;
        const outsideWindow = !recoveryAvailable && !!state.assistantActionAnchorsByTurn && (!anchor || !!anchor.archived);
        const editTitle = outsideWindow ? '这条回复已移出剧情窗口，只能查看原文或重新生成'
            : inherited ? '请先切换到该版本所属会话再编辑' : '直接修改当前 Agent 回复';
        const members = Array.isArray(group?.members) ? group.members : [];
        const currentIndex = group ? Math.max(0, Number(group.currentOrdinal) - 1) : -1;
        const perform = async (operation: () => unknown | PromiseLike<unknown>) => {
            if (busy)
                return;
            setBusy(true);
            try {
                await operation();
            }
            catch (error) {
                toast(messageActionError(error));
            }
            finally {
                setBusy(false);
            }
        };
        const editor = editDraft ? React.createElement(MessageEditor, {
            title: '直接修改当前 Agent 回复',
            initialText: editDraft.text,
            taskArtifact: editDraft.taskArtifact,
            suffixHint: editDraft.affectedSuffix
                ? '后续回复的附属更新操作保留，并按编辑后的新状态重新执行；增量保持原增量，绝对赋值保持原值，不调用模型。'
                : undefined,
            busy,
            onClose: () => {
                if (!busy)
                    setEditDraft(null);
            },
            onSave: (text, mode) => perform(async () => {
                await replaceMessage({
                    sessionId, role: 'assistant', messageId: editDraft.messageId, text,
                    schemaTaskEdit: {schemaVersion: 1, suffix: 'retain',
                        ...(editDraft.taskArtifact ? {target: {
                            expectedArtifactSha256: editDraft.taskArtifact.sha256, mode: mode ?? 'retain'
                        }} : {})},
                });
                setEditDraft(null);
                await reload();
                toast('已保存当前 Agent 回复，不调用模型');
            }),
        }) : null;
        return React.createElement(React.Fragment, null, React.createElement('span', {
            className: 'dsh-rp-actions'
        }, group && members.length > 0
            ? [
                actionIconButton('上一版 Agent 回复', ICONS.chevronLeft, () => perform(() => openNativeBranch(members[currentIndex - 1])), {
                    key: 'previous', disabled: busy || currentIndex <= 0
                }),
                React.createElement('span', {
                    key: 'p', className: 'dsh-rp-pager'
                }, `${currentIndex + 1}/${members.length}`),
                actionIconButton('下一版 Agent 回复', ICONS.chevronRight, () => perform(() => openNativeBranch(members[currentIndex + 1])), {
                    key: 'next', disabled: busy || currentIndex < 0 || currentIndex >= members.length - 1
                }),
            ]
            : null, openingOwner
            ? actionIconButton('切换到开场所属世界线', ICONS.chevronLeft,
                () => perform(() => openNativeBranch({sessionId: openingOwner})), {disabled: busy})
            : actionIconButton(recoveryAvailable ? '恢复失败轮次并生成 Agent 回复' : '重新生成 Agent 回复', ICONS.regenerate, () => {
            perform(() => programmaticOpening ? regenerateProgrammaticOpening!({
                sourceSessionId: sessionId,
                messageId: branchMessageId,
                seq: state!.programmaticOpeningActionAnchor!.seq
            }) : forkAndPrompt({
                sourceSessionId: sessionId,
                sourceView: props.sourceView ?? 'chat',
                messageId: recoveryAvailable ? undefined : messageId || undefined,
                userSeq: recoveryAvailable ? recoverySeq : undefined,
                kind: 'regenerate'
            }));
        }, {
            disabled: busy || (!messageId && !recoveryAvailable) || (programmaticOpening && !regenerateProgrammaticOpening)
        // Polling can change attached operations without changing the prose.
        // Keep the user's opening snapshot so a concurrent edit is reported.
        }), actionIconButton(editTitle, ICONS.edit, () => perform(async () => {
            const text = initialText || (anchor ? await readAssistantEditText(sessionId, messageId, anchor.seq) : '');
            setEditDraft({messageId,text,taskArtifact:taskArtifact ? {...taskArtifact} : undefined,affectedSuffix});
        }), {
            disabled: busy || recoveryAvailable || inherited || outsideWindow || !messageId || (!initialText && !anchor)
        }), actionIconButton(group && members.length > 1 ? '删除当前回复分支' : '至少生成两个版本后才能删除', ICONS.trash, () => {
            perform(async () => {
                if (recoveryAvailable || !group || members.length <= 1)
                    return;
                if (!await confirmWithDialog(document, `删除当前第 ${currentIndex + 1}/${members.length} 个回复分支？原始审计日志仍会保留。`, {
                    title: '删除回复分支', confirmLabel: '确认删除'
                }))
                    return;
                const result = await retryBranchMutation({
                    action: 'delete', sessionId, messageId: branchMessageId
                });
                invalidateState(sessionId);
                await openNativeBranch({
                    sessionId: result.nextSessionId
                });
            });
        }, {
            disabled: busy || recoveryAvailable || inheritedVersion || !group || members.length <= 1
        }), actionIconButton('导出小说稿', ICONS.download, () => runCommand(sessionId, '/export-novel'))), editor);
    }
    return {
        ICONS, actionIconButton, MessageEditor, useRoleplayState, UserActions, AssistantActions
    };
}
export function createToastController(documentRef: Document) {
    let timer: ReturnType<typeof setTimeout> | null = null;
    let current: HTMLDivElement | null = null;
    const dismiss = () => {
        if (timer !== null) {
            clearTimeout(timer);
            timer = null;
        }
        current?.remove?.();
        current = null;
    };
    const managerHost = () => {
        const dialogs = [...documentRef.querySelectorAll?.<HTMLDialogElement>('dialog[open]') ?? []];
        return dialogs.findLast?.(dialog => {
            try {
                return dialog.matches?.(':modal');
            }
            catch {
                return false;
            }
        }) ?? dialogs.at(-1) ?? documentRef.body;
    };
    const toast = (text: unknown) => {
        if (!documentRef?.body)
            return;
        dismiss();
        const el = documentRef.createElement('div');
        el.className = 'dsh-rp-toast';
        el.setAttribute('role', 'status');
        el.setAttribute('aria-live', 'polite');
        el.textContent = String(text ?? '');
        managerHost().appendChild(el);
        current = el;
        timer = setTimeout(dismiss, 2600);
    };
    toast.dismiss = dismiss;
    return toast;
}
export function confirmWithDialog(documentRef: Document, message: unknown, { title = '请确认', confirmLabel = '确认', cancelLabel = '取消' } = {}): Promise<boolean> {
    return new Promise(resolve => {
        const dialog = documentRef.createElement('dialog');
        dialog.className = 'dsh-rp-confirm-dialog';
        dialog.setAttribute('role', 'dialog');
        dialog.setAttribute('aria-modal', 'true');
        dialog.setAttribute('aria-label', title);
        const heading = documentRef.createElement('strong');
        heading.textContent = title;
        const content = documentRef.createElement('p');
        content.textContent = String(message ?? '');
        const actions = documentRef.createElement('div');
        actions.className = 'dsh-rp-confirm-actions';
        const cancel = documentRef.createElement('button');
        cancel.type = 'button';
        cancel.className = 'dsh-rp-btn';
        cancel.textContent = cancelLabel;
        const confirm = documentRef.createElement('button');
        confirm.type = 'button';
        confirm.className = 'dsh-rp-btn dsh-rp-primary';
        confirm.dataset.confirm = 'true';
        confirm.textContent = confirmLabel;
        actions.append(cancel, confirm);
        dialog.append(heading, content, actions);
        documentRef.body.appendChild(dialog);
        let settled = false;
        const finish = (value: boolean) => {
            if (settled)
                return;
            settled = true;
            dialog.removeEventListener('cancel', onCancel);
            dialog.removeEventListener('close', onClose);
            if (dialog.open && typeof dialog.close === 'function')
                dialog.close();
            dialog.remove();
            resolve(value);
        };
        const onCancel = (event: Event) => {
            event.preventDefault();
            finish(false);
        };
        const onClose = () => finish(dialog.returnValue === 'confirm');
        dialog.addEventListener('cancel', onCancel);
        dialog.addEventListener('close', onClose);
        cancel.addEventListener('click', () => finish(false));
        confirm.addEventListener('click', () => finish(true));
        if (typeof dialog.showModal === 'function')
            dialog.showModal();
        else {
            dialog.open = true;
            dialog.setAttribute('open', '');
        }
    });
}
