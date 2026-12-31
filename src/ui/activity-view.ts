import type * as ReactAPI from 'react'
import { fetchRoleplayText, startActivityPolling } from './panel-state.js'
import { readerMessageId } from './reader-model.js'
import type {RoleplayExtensionFailureV1} from '../core/roleplay-extension-types.js'
import type {StateInvalidationScope} from './state-store.js'

export const ACTIVITY_CSS = `
.rp-activity{display:flex;align-items:center;gap:12px;margin:20px auto;padding:14px 18px;max-width:var(--dsh-chat-content-width,900px);box-sizing:border-box;border:1px solid var(--dsw-alias-border-l2,#ddd);border-radius:14px;background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-primary,#333);font:inherit;box-shadow:var(--dsw-shadow-lv1,0 2px 8px #00000006)}
.rp-activity strong{font-weight:500}.rp-activity small{display:block;font-size:12px;color:var(--dsw-alias-label-caption,#888);margin-top:4px}.rp-activity time{margin-left:auto;font-variant-numeric:tabular-nums;white-space:nowrap;color:var(--dsw-alias-label-caption,#888)}.rp-activity-whale{font-size:24px;animation:rp-whale-breathe 2.4s ease-in-out infinite}
.rp-pending-player{width:fit-content;max-width:85%;margin:16px 0 16px auto;padding:12px 18px;border-radius:14px;background:var(--dsw-alias-interactive-bg-hover-solid,#efede8);color:var(--dsw-alias-label-primary,#333);white-space:pre-wrap;overflow-wrap:anywhere;font:inherit}.rp-pending-player small{display:block;margin-top:6px;font-size:12px;color:var(--dsw-alias-label-caption,#888)}
.rp-authored-card{flex-wrap:wrap;overflow-wrap:anywhere}
.rp-authored-card>div{flex:1 1 17em;line-height:1.6}
.rp-authored-card .dsh-rp-btn{display:inline-flex;align-items:center;min-height:40px;white-space:nowrap}
.rp-protocol-failure{display:block}.rp-protocol-failure p{margin:8px 0;line-height:1.7}.rp-protocol-failure-actions{display:flex;gap:8px;flex-wrap:wrap}
.rp-protocol-failure-actions .dsh-rp-btn{font-size:13px;min-height:44px;padding:8px 12px;white-space:normal;text-align:start}
@keyframes rp-whale-breathe{50%{transform:translateY(-3px)}}@media(prefers-reduced-motion:reduce){.rp-activity-whale{animation:none}}
`

export interface BackgroundJob extends Record<string, unknown> {
  kind?: unknown
  status?: unknown
  createdAt?: unknown
}

export interface PendingPlayer extends Record<string, unknown> {
  messageId?: unknown
  text?: string
  attachmentCount?: number
}

export interface ActivityState extends Record<string, unknown> {
  running?: unknown
  stage?: unknown
  elapsedMs?: unknown
  observedAt?: unknown
  sessionId?: unknown
  backgroundJobs?: unknown
  pendingPlayer?: unknown
  readerRequired?: boolean
  retryPublishedTurn?:number|null
  emptyStory?:boolean
  savedCard?:{resourceId:string;name:string}
  presetFailure?: {code:'COMMUNITY_PRESET_STOP_UNSUPPORTED';requestDispatched:false}
  inputFailure?: {code:string;requestDispatched:false;archive?:{
    status:'failed'|'running'|'completed';turnStartSeq:number;error?:string
  }}
  protocolFailure?: {code:string;requestDispatched:boolean;recovery:string;reason?:string;attemptId?:string}
  incompleteTurnRecovery?: {code:string;attemptId:string}
  extensionFailures?:readonly RoleplayExtensionFailureV1[]
}

/** The first observation accompanies the mounted view's initial state read.
 * Within a running turn, a stage label can change before any new Story body. */
export function roleplayActivityInvalidation(previous:ActivityState|null,current:ActivityState)
  :StateInvalidationScope|undefined {
  if(!previous||previous.sessionId!==current.sessionId)return undefined
  if(previous.storySeq!==current.storySeq||previous.running!==current.running
    ||previous.turnStartSeq!==current.turnStartSeq||previous.ending!==current.ending)return 'full'
  if(current.inputFailure?.archive?.status==='completed'&&previous.inputFailure?.archive?.status!=='completed')return 'full'
  if(previous.stage===current.stage)return undefined
  return current.running===true&&previous.phaseSeq===current.phaseSeq
    &&previous.stage!=='paused'&&current.stage!=='paused'?'display':'full'
}

export interface ActivityPresentation {
  label: string
  text: string
  seconds: number
}

export interface BackgroundNotesPresentation {
  label: string
  detail: string
  seconds: number | null
  stale: boolean
  running: boolean
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)

const readCollectionValue = (value: unknown, key: unknown): unknown => {
  if (!isRecord(value) || typeof value.get !== 'function') return undefined
  return value.get(key)
}

const activityOf = (value: unknown): ActivityState | null => isRecord(value) ? value : null

const ACTIVITY_STALE_MS = 15000

export function tavernActivityPresentation(activity: ActivityState | null | undefined, now = Date.now()): ActivityPresentation | null {
  if (!activity || (!activity.running && activity.stage !== 'paused')) return null
  const phrases: Record<string, string[]> = {
    prepare: ['导演正在赶来的路上…', '场景组正在摆放道具…'],
    story: ['小鲸鱼正在疯狂码字…', '下一幕正在冒出墨香…', '故事的小引擎正在开足马力…'],
    memory: ['导演正抱着笔记赶来…', '正在把伏笔收进小抽屉…'],
    status: ['场记正在清点背包…', '正在核对这一幕的变化…'],
    decision: ['岔路口的路牌正在立起来…', '正在寻找下一步的灵感…'],
    management: ['幕后小组正在收尾…', '故事档案正在归位…'],
    paused: ['幕后工作已暂停，可在日志中查看原因'],
  }
  const labels: Record<string, string> = {
    prepare: '准备场景', story: '正文生成', memory: '记忆更新', status: '状态栏更新',
    decision: '决策建议', management: '后台整理', paused: '已暂停',
  }
  const confirmed = Math.max(0, Number(activity.elapsedMs) || 0)
  const age = activity.running ? Math.max(0, now - (Number(activity.observedAt) || now)) : 0
  const stage = String(activity.stage ?? '')
  const label = labels[stage] ?? labels.management ?? ''
  if (age > ACTIVITY_STALE_MS) {
    return {label: '上次确认 · ' + label, text: '正在重新确认剧情进度…', seconds: Math.floor(confirmed / 1000)}
  }
  const elapsed = confirmed + age
  const choices = phrases[stage] ?? phrases.management ?? []
  return { label, text: choices[Math.floor(elapsed / 8000) % choices.length] ?? '', seconds: Math.floor(elapsed / 1000) }
}

const activeNote = (job: unknown): job is BackgroundJob =>
  isRecord(job) && job.kind === 'memory' && (job.status === 'queued' || job.status === 'running')

export function backgroundNotesPresentation(activity: ActivityState | null | undefined, sessionId: string | null | undefined, now = Date.now()): BackgroundNotesPresentation | null {
  if (!sessionId || activity?.sessionId !== sessionId) return null
  const jobs = Array.isArray(activity.backgroundJobs) ? activity.backgroundJobs.filter(activeNote) : []
  if (!jobs.length) return null
  const startedAt = Math.min(...jobs.map(job => Number(job.createdAt)).filter(time => Number.isFinite(time) && time > 0))
  const stale = now - Number(activity.observedAt ?? 0) > ACTIVITY_STALE_MS
  const running = jobs.some(job => job.status === 'running')
  return {
    label: stale ? '正在重新确认后台进度' : running ? '导演正在整理笔记' : '导演笔记已进入后台队列',
    detail: '可继续阅读和发送 · 故事不会在这里停下',
    seconds: Number.isFinite(startedAt) ? Math.max(0, Math.floor(((stale ? Number(activity.observedAt) : now) - startedAt) / 1000)) : null,
    stale,
    running,
  }
}

export const BACKGROUND_NOTES_CSS = `
.rp-background-notes{position:fixed;z-index:700;top:calc(70px + env(safe-area-inset-top,0px));left:50%;transform:translateX(-50%);width:max-content;max-width:calc(100vw - 28px);box-sizing:border-box;display:flex;align-items:center;gap:12px;padding:12px 18px 13px 12px;border:1px solid color-mix(in srgb,var(--dsw-alias-label-primary,#24334a) 14%,transparent);border-radius:16px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-1,#fffdf8) 95%,transparent);color:var(--dsw-alias-label-primary,#24334a);box-shadow:0 8px 28px #152b481c,0 1px 4px #152b4808;backdrop-filter:blur(14px);pointer-events:none;font:inherit;overflow:hidden}
.rp-background-notes::after{content:'';position:absolute;bottom:0;left:0;width:38%;height:2px;background:linear-gradient(90deg,transparent,#5cc4d0,#3977d6,transparent);animation:rp-notes-ink 3s ease-in-out infinite}
.rp-background-notes[data-stale=true]::after{animation:none;opacity:.35}
.rp-background-notes-icon{flex:none;display:grid;place-items:center;width:36px;height:36px;border-radius:11px;color:#428baf;background:color-mix(in srgb,#58b7c9 12%,transparent)}
.rp-background-notes strong{display:block;font-size:13px;line-height:1.6;font-weight:600;letter-spacing:.03em}
.rp-background-notes small{display:block;font-size:11px;line-height:1.7;color:var(--dsw-alias-label-caption,#778293)}
.rp-background-notes time{margin-left:12px;padding-left:14px;border-left:1px solid color-mix(in srgb,currentColor 12%,transparent);font-size:12px;font-variant-numeric:tabular-nums;white-space:nowrap;color:var(--dsw-alias-label-caption,#778293)}
@keyframes rp-notes-ink{0%,100%{transform:translateX(-100%)}65%{transform:translateX(280%)}}
@media(max-width:540px){.rp-background-notes{top:calc(62px + env(safe-area-inset-top,0px));gap:9px;padding:9px 12px 10px 9px;border-radius:13px}.rp-background-notes time{margin-left:0;padding-left:9px}.rp-background-notes small{font-size:10px}}
@media(prefers-reduced-motion:reduce){.rp-background-notes::after{animation:none;width:100%;opacity:.5}}
`

interface ActivitySnapshot extends Record<string, unknown> {
  activity?: unknown
}

interface ChatNode extends Record<string, unknown> {
  kind?: unknown
}

interface ChatSnapshot extends Record<string, unknown> {
  order?: unknown
  nodes?: unknown
}

interface DeferredPlayerProps {
  sessionId: string
  hasNativePending?: boolean
  openView?(view: string, focus: {kind: 'author-source'}): void
  useChat?: (selector: (state: ChatSnapshot | null | undefined) => ChatSnapshot | null | undefined) => ChatSnapshot | null | undefined
}

export interface ActivityComponentDependencies {
  React: typeof ReactAPI
  isRoleplaySession: (sessionId: string) => boolean
  peekState: (sessionId: string) => ActivitySnapshot | null | undefined
  prepareCleanWorldline?(sessionId:string,recoveryKey:string):Promise<{childSessionId:string;refreshWarning?:string}>
  retryStoryArchive?(sessionId:string,turnStartSeq:number):Promise<void>
  retryPublishedInput?(sessionId:string,turnStartSeq:number):Promise<void>
  readCleanWorldline?(sessionId:string):Promise<{childSessionId?:string;error?:string}|null>
  openPreparedWorldline?(childSessionId:string,sourceSessionId:string):Promise<void>
  invalidateState?(sessionId: string, scope: StateInvalidationScope, cause: 'activity'): void
  replaceActivityFailures?(sessionId:string,failures:readonly RoleplayExtensionFailureV1[],inlineCode?:string):void
}

/** Reader's jump control and the failure card share the same activity decision.
 * Only the card reads or prepares the child worldline. */
export function turnRecovery(activity?:ActivityState|null,awaitingActivity=false) {
  if(typeof activity?.sessionId!=='string'||activity.running)return null
  const protocol=activity.protocolFailure
  const failure=protocol?.requestDispatched&&protocol.recovery==='clean-worldline'?protocol:null
  const recovery=failure??activity.incompleteTurnRecovery
  // A queued input cannot start while the preceding Story is unsettled.
  const blocked=activity.ending==='completed'&&!!activity.incompleteTurnRecovery
  return recovery?{sessionId:activity.sessionId,failure,recovery,
    visible:(blocked||!awaitingActivity)&&!activity.presetFailure&&!activity.inputFailure&&!activity.readerRequired}:null
}

export interface ActivityComponents {
  useTavernActivity: (sessionId: string | null | undefined, seed?: ActivityState | null, nativeBusy?: boolean) => ActivityState | null
  ActivityBanner: (props: { activity?: ActivityState | null; awaitingActivity?: boolean
    recoveryState?:ReturnType<typeof turnRecovery>; openReader?():void }) => ReactAPI.ReactNode
  BackgroundNotesBanner: (props: { activity?: ActivityState | null; sessionId?: string | null }) => ReactAPI.ReactNode
  pendingPlayerBubble: (activity?: ActivityState | null, nodes?: readonly ChatNode[], hasNativePending?: boolean) => ReactAPI.ReactNode
  DeferredPlayerInput: (props: DeferredPlayerProps) => ReactAPI.ReactNode
}

export function createActivityComponents({ React, isRoleplaySession, peekState, prepareCleanWorldline, readCleanWorldline, openPreparedWorldline,
  replaceActivityFailures, invalidateState, retryStoryArchive, retryPublishedInput }: ActivityComponentDependencies): ActivityComponents {
  // Reader, the status overlay and the deferred input bubble can be mounted
  // together. They must present one observation of a turn, including failures.
  const sessions = new Map<string, ReturnType<typeof watchActivity>>()
  function watchActivity(sessionId: string) {
    const listeners = new Map<() => void, { readonly current: boolean }>()
    let current: ActivityState | null = null
    let fast = false
    const polling = startActivityPolling<ActivityState | null>({
      eligible: () => isRoleplaySession(sessionId),
      read: async () => {
        const { response, raw } = await fetchRoleplayText('/api/roleplay/activity?sessionId=' + encodeURIComponent(sessionId), 5000)
        const data: unknown = JSON.parse(raw)
        return response.ok && isRecord(data) && data.sessionId === sessionId && data.schemaVersion === 1 ? data : null
      },
      receive,
      schedule: read => setInterval(read, fast ? 3000 : 30000),
    })
    // /state also publishes this same observation. It can finish out of
    // order with a poll, e.g. while a turn finishes during a cold read.
    function receive(data: ActivityState | null, seed = false) {
      if (!data || data === current) return
      if (current) {
        const delta = Number(data.observedAt) - Number(current.observedAt)
        if (delta < 0 || (seed && delta === 0)) return
      }
      // Publish one state transition per session, even if Reader and status
      // render in different React roots and accept the observation in turn.
      const scope = roleplayActivityInvalidation(current, data)
      current = data
      updatePace(false)
      if (scope) invalidateState?.(sessionId, scope, 'activity')
      replaceActivityFailures?.(sessionId, data.extensionFailures ?? [], data.inputFailure?.code)
      for (const notify of listeners.keys()) notify()
    }
    function updatePace(nativeChange: boolean) {
      const notes = current?.backgroundJobs
      const next = !!current?.running || current?.inputFailure?.archive?.status==='running'
        || (Array.isArray(notes) && notes.some(activeNote))
        || [...listeners.values()].some(busy => busy.current)
      if (next === fast) return
      fast = next
      // A Native submission can arrive between slow polls. The response that
      // changes the cadence already includes the latest server observation.
      polling.reschedule(nativeChange)
    }
    function subscribe(notify: () => void, busy: { readonly current: boolean }) {
      listeners.set(notify, busy)
      updatePace(listeners.size > 1)
      return () => {
        listeners.delete(notify)
        if (listeners.size) updatePace(true)
        else {
          polling()
          sessions.delete(sessionId)
        }
      }
    }
    return { subscribe, receive, updatePace, refresh:()=>polling.reschedule(true), snapshot: () => current }
  }
  const useTavernActivity: ActivityComponents['useTavernActivity'] = (sessionId, seed = null, nativeBusy = false) => {
    // Changing Native activity must not unsubscribe the only Reader, lose
    // its last progress, or discard an in-flight response for this session.
    const busy = React.useRef(nativeBusy)
    React.useEffect(() => {
      busy.current = nativeBusy
      if (sessionId) sessions.get(sessionId)?.updatePace(true)
    }, [sessionId, nativeBusy])
    const subscribe = React.useCallback((notify: () => void) => {
      if (!sessionId) return () => {}
      let session = sessions.get(sessionId)
      if (!session) {
        session = watchActivity(sessionId)
        sessions.set(sessionId, session)
      }
      return session.subscribe(notify, busy)
    }, [sessionId])
    const activity = React.useSyncExternalStore(subscribe, () => sessionId ? sessions.get(sessionId)?.snapshot() ?? null : null)
    const initial = seed?.sessionId === sessionId ? seed : null
    React.useEffect(() => {
      if (sessionId && initial) sessions.get(sessionId)?.receive(initial, true)
    }, [sessionId, initial])
    return activity ?? initial
  }

  const ActivityBanner:ActivityComponents['ActivityBanner'] = ({
    activity, awaitingActivity, openReader, recoveryState=turnRecovery(activity,awaitingActivity),
  }) => {
    const [now, setNow] = React.useState(Date.now())
    const [copyResult, setCopyResult] = React.useState('')
    const [retryAction,setRetryAction]=React.useState<{key:string;error?:string}|null>(null)
    const [preparation, setPreparation] = React.useState<{
      key:string;status:'preparing'|'ready'|'opening'|'failed'|'unknown';error?:string
      childSessionId?:string;refreshWarning?:string
    }|null>(null)
    React.useEffect(() => {
      if (!activity?.running) return
      const timer = setInterval(() => setNow(Date.now()), 1000)
      return () => clearInterval(timer)
    }, [activity?.running])
    const pending=isRecord(activity?.pendingPlayer)?activity.pendingPlayer as PendingPlayer:null
    React.useEffect(()=>setCopyResult(''),[activity?.sessionId,pending?.text])
    const copy=async()=>{
      if(!pending?.text)return
      try {await navigator.clipboard.writeText(pending.text);setCopyResult('文字输入已复制')}
      catch {setCopyResult('复制失败，请手动复制上方保留的输入')}
    }
    const copyButton=pending?.text?React.createElement('button',{type:'button',className:'dsh-rp-btn',onClick:copy},'复制保留的文字输入'):null
    const recoverySession=recoveryState?.sessionId
    const key=`${recoverySession}:${recoveryState?.recovery.attemptId??pending?.messageId??''}`
    React.useEffect(()=>{
      if(!recoverySession||!readCleanWorldline)return
      let cancelled=false
      void readCleanWorldline(recoverySession).then(result=>{
        if(!cancelled&&result)setPreparation(value=>value?.key===key?value:
          {key,status:result.childSessionId?'ready':'unknown',...result})
      }).catch(()=>{})
      return ()=>{cancelled=true}
    },[recoverySession,key])
    const configure=(action:string)=>window.dispatchEvent(new CustomEvent('dsh-roleplay-needs-config',{
      detail:{sessionId:activity?.sessionId,action},
    }))
    const turn=activity?.retryPublishedTurn
    const unavailable='原消息已在对话中，当前无法从这条消息继续。请检查所在世界线和消息状态。'
    const retryKey=turn!=null?String(activity?.sessionId)+':published:'+turn:undefined
    const published=retryKey&&retryAction?.key===retryKey?retryAction:null
    const retryButton=retryKey&&turn!=null&&retryPublishedInput?React.createElement('button',{
      type:'button',className:'dsh-rp-btn',disabled:!!published&&!published.error,onClick:async()=>{
        const sid=activity?.sessionId
        if(typeof sid!=='string'||published&&!published.error)return
        setRetryAction({key:retryKey})
        try {
          await retryPublishedInput(sid,turn)
          setRetryAction(value=>value?.key===retryKey?null:value)
        }
        catch(error){
          setRetryAction({key:retryKey,error:error instanceof Error?error.message:'请先查看原消息的处理状态。'})
        }finally {sessions.get(sid)?.refresh()}
      }},published&&!published.error?'正在继续…':'用原消息继续生成'):null
    const retryError=published?.error?React.createElement('p',{role:'alert'},published.error):null
    const refusal=activity?.presetFailure??activity?.inputFailure
    if(refusal&&!activity?.running&&!awaitingActivity) {
      const stop=!!activity?.presetFailure,limit=refusal.code==='PROMPT_TRANSFORM_LIMIT'
      const missingRuntime=refusal.code==='AUTHOR_HOST_HISTORY_UNAVAILABLE'
      let title='主剧情准备失败',detail='本轮主剧情请求尚未发出。请先保留输入，解决问题后再手动发送。'
      const archive=activity?.inputFailure?.archive
      const archiveKey=archive?String(activity?.sessionId)+':'+archive.turnStartSeq:undefined
      const action=archiveKey&&retryAction?.key===archiveKey?retryAction:null
      const busy=archive?.status==='running'||!!action&&!action.error
      const archiveError=action?.error??archive?.error
      if(archive){
        title=archive.status==='completed'?'剧情归档已完成':busy?'正在整理剧情记忆':'剧情归档未完成'
        detail='本轮主剧情请求尚未发出。'+(archive.status==='completed'?'请检查保留的输入，确认后手动发送。'
          :busy?'请等待归档完成，原输入会继续保留。'
          :'请先重试剧情归档。有可用笔记时直接复用，否则可能调用一次记忆模型。完成后需手动发送原输入。')
      }else if(missingRuntime){
        title='无法加载旧剧情所需的作者执行环境'
        detail='本轮主剧情请求尚未发出。仍可查看旧剧情。请用支持这份存档的酒馆版本重新打开，再手动发送保留的输入。'
      }else if(refusal.code==='STORY_MEMORY_PREPARATION_FAILED'){
        title='剧情记忆准备失败'
        detail='本轮主剧情请求尚未发出。请检查记忆设置和正在进行的整理任务，再手动发送保留的输入。'
      }else if(stop){
        title='当前渠道不支持预设指定的停止串'
        detail='本轮主剧情请求尚未发出。可以切换渠道，或在预设中关闭“应用预设采样参数”，再手动发送。'
      }else if(limit){
        title='提示词处理超出限制'
        detail='本轮主剧情请求尚未发出。请检查预设和角色卡中的正则替换，或缩短输入后手动重发。'
      }
      const canResume=turn!=null&&(!archive||archive.status==='completed')
      if(turn===null)detail=unavailable
      else if(turn!==undefined&&archive&&!canResume){
        detail=busy?'正在整理剧情记忆，原消息已保留。':'请先重试剧情归档，完成后可用原消息继续。整理可能调用一次记忆模型。'
      }else if(canResume){
        const next=stop?'请先切换渠道或关闭预设采样。':limit?'请先检查预设和角色卡的正则替换。'
          :missingRuntime?'请用支持这份存档的酒馆版本重新打开。'
          :refusal.code==='STORY_MEMORY_PREPARATION_FAILED'?'请先检查记忆设置和整理进度。':''
        detail='本轮主剧情请求尚未发出。'+next+'原消息已在对话中，无需重发。点击继续会重新准备剧情，生成回复可能计费。'
      }
      return React.createElement('div',{className:'rp-activity rp-protocol-failure',role:'alert'},
        React.createElement('strong',null,title),React.createElement('p',null,detail),
        stop||archive?null:React.createElement('small',null,'错误码 '+refusal.code),
        archive?.status==='failed'&&archiveError?React.createElement('p',{role:'alert'},archiveError):null,
        retryError,
        pending?.attachmentCount?React.createElement('p',null,'请在重新发送前添加附件。'):null,
        React.createElement('div',{className:'rp-protocol-failure-actions'},
          archive&&archive.status!=='completed'&&archiveKey&&retryStoryArchive?React.createElement('button',{
            type:'button',className:'dsh-rp-btn',disabled:busy,onClick:async()=>{
              const sid=activity?.sessionId
              if(busy||typeof sid!=='string')return
              setRetryAction({key:archiveKey})
              try{
                await retryStoryArchive(sid,archive.turnStartSeq)
                setRetryAction(null)
              }catch(error){
                setRetryAction({key:archiveKey,error:error instanceof Error?error.message:String(error)})
              }finally{sessions.get(sid)?.refresh()}
            }},busy?'归档中…':'重试剧情归档'):null,
          canResume?retryButton:null,
          stop||limit?React.createElement('button',{type:'button',className:'dsh-rp-btn',
            onClick:()=>configure('configure-community-preset')},'打开预设'):null,
          stop?React.createElement('button',{type:'button',className:'dsh-rp-btn',
            onClick:()=>configure('configure-story-model')},'切换主模型渠道'):null,copyButton),
        copyResult?React.createElement('small',{role:'status'},copyResult):null)
    }
    if(activity?.readerRequired&&!activity.running&&!awaitingActivity) {
      return React.createElement('div',{className:'rp-activity rp-protocol-failure',role:'status'},
        React.createElement('strong',null,'请在酒馆继续剧情'),
        React.createElement('p',null,'这张卡需要酒馆的作者脚本才能准备剧情。这次准备尚未发出剧情请求。'),
        turn!==undefined?React.createElement('p',null,turn===null?unavailable:
          '原消息已在对话中。请等酒馆作者界面就绪后用原消息继续，生成回复可能计费。')
          :pending?.text?React.createElement('p',null,'可以先复制保留的文字。打开酒馆并等作者界面就绪后，粘贴并手动发送。'):null,
        retryError,
        pending?.attachmentCount?React.createElement('p',null,'请在酒馆重新添加附件后手动发送。'):null,
        React.createElement('div',{className:'rp-protocol-failure-actions'},
          openReader?React.createElement('button',{type:'button',className:'dsh-rp-btn',onClick:openReader},'打开酒馆'):null,
          openReader?null:retryButton,copyButton),
        copyResult?React.createElement('small',{role:'status'},copyResult):null)
    }
    if(recoveryState?.visible) {
      const {sessionId,failure,recovery}=recoveryState
      const current=preparation?.key===key?preparation:null
      const prepared=Boolean(current?.childSessionId)
      const partial=!failure&&activity?.storySeq!=null
      const protocolNextStep=prepared
        ?'切换后可粘贴保留的文字并发送，附件需重新添加。'
        :'点“切换主模型渠道”打开模型面板。选好渠道，点“切换当前对话主模型”。切换成功后再点“准备干净世界线”。'
      const open=async()=>{
        if(!openPreparedWorldline||!current?.childSessionId||current.status!=='ready')return
        setPreparation({...current,status:'opening',error:undefined})
        try {
          await openPreparedWorldline(current.childSessionId,sessionId)
          setPreparation(value=>value?.key===key?{...value,status:'ready'}:value)
        } catch(error) {
          const message=error instanceof Error?error.message:String(error)
          setPreparation(value=>value?.key===key?{...value,status:'ready',error:message}:value)
        }
      }
      return React.createElement('div',{className:'rp-activity rp-protocol-failure',role:'alert'},
        React.createElement('strong',null,failure
          ?'上次使用的渠道拒绝了剧情所需的消息角色或插入位置。'
          :partial?'正文已保留，回合未完整结算'
          :activity?.ending==='completed'?'上一回合没有生成可用的剧情正文':'上一回合未完整结束'),
        partial?React.createElement('p',null,'回合结算结果尚未确认。在新世界线手动重发会重新生成正文。')
          :!failure&&activity?.ending==='completed'?React.createElement('p',null,'回合结算结果尚未确认。'):null,
        !failure?React.createElement('p',null,'如果还有排队的输入，它们会留在原世界线，不会自动发到新世界线。'):null,
        failure?.reason?React.createElement('p',null,failure.reason):null,
        React.createElement('p',null,failure
          ?'输入和原世界线已保留。切换渠道后可以手动继续。'
          :'可以从上一个已结算的回合开一条新世界线。原世界线和输入已保留，切换时不会自动重发。'),
        React.createElement('p',null,failure
          ?protocolNextStep
          :pending?.text?'切换到新世界线后，可粘贴保留的文字，重新添加所需附件，再手动发送。'
          :'切换到新世界线后，可手动发送下一条消息。'),
        React.createElement('div',{className:'rp-protocol-failure-actions'},
          failure?React.createElement('button',{type:'button',className:'dsh-rp-btn',
            onClick:()=>configure('configure-story-model')},'切换主模型渠道'):null,
          prepareCleanWorldline?React.createElement('button',{type:'button',className:'dsh-rp-btn',
            disabled:current?.status==='preparing'||prepared,onClick:async()=>{
              if(current?.status==='preparing'||prepared)return
              setPreparation({key,status:'preparing'})
              await copy()
              try {
                const result=await prepareCleanWorldline(sessionId,key)
                setPreparation({key,status:'ready',...result})
              }catch(error) {
                setPreparation({key,status:(error as {operationStateUnknown?:boolean})?.operationStateUnknown?'unknown':'failed',
                  error:error instanceof Error?error.message:String(error)})
              }
            }},current?.status==='preparing'?'正在准备…':current?.status==='unknown'?'重试同一准备操作':'准备干净世界线'):null,
          copyButton,
          prepared&&openPreparedWorldline?React.createElement('button',{type:'button',className:'dsh-rp-btn',
            disabled:current?.status==='opening',onClick:open},current?.status==='opening'?'正在切换…':'切换到新世界线'):null),
        prepared?React.createElement('p',{role:'status'},'干净世界线已准备，尚未发送模型请求。'):null,
        current?.status==='ready'&&current.error?React.createElement('p',{role:'alert'},'切换失败，可重试切换。'+current.error):null,
        current?.refreshWarning?React.createElement('p',{role:'alert'},current.refreshWarning):null,
        current?.status==='failed'?React.createElement('p',{role:'alert'},'准备未完成，原输入仍保留：'+current.error):null,
        current?.status==='unknown'?React.createElement('p',{role:'alert'},current.error):null,
        copyResult?React.createElement('small',{role:'status'},copyResult):null,
        React.createElement('small',null,recovery.code))
    }
    if(activity?.savedCard&&!activity.running&&!awaitingActivity){
      const {name,resourceId}=activity.savedCard
      const query=new URLSearchParams({sessionId:String(activity.sessionId),resourceId})
      return React.createElement('div',{className:'rp-activity rp-authored-card',role:'status'},
        React.createElement('div',null,
          React.createElement('strong',null,name+' 已存入资源库'),
          React.createElement('div',null,'当前故事可以继续。在同一工作区新建会话，打开酒馆管理 → 资源库，找到这张卡并点「载入当前」。')),
        React.createElement('a',{className:'dsh-rp-btn',href:'/api/roleplay/download?'+query,download:name},'下载成稿'))
    }
    if(activity?.emptyStory&&!activity.running&&!awaitingActivity) {
      return React.createElement('div',{className:'rp-activity rp-protocol-failure',role:'alert'},
        React.createElement('strong',null,'模型只返回了推理内容，没有生成剧情正文。'),
        React.createElement('p',null,'你可以在上一条输入旁点击「恢复失败轮次并生成 Agent 回复」，也可以直接发送下一条消息。'))
    }
    const waiting = awaitingActivity && !activity?.running
    const value = waiting ? { text: '正在准备剧情…', label: '已提交输入', seconds: null }
      : tavernActivityPresentation(activity, now)
    return value ? React.createElement('div', { className: 'rp-activity', role: 'status', 'aria-live': 'polite' },
      React.createElement('span', { className: 'rp-activity-whale', 'aria-hidden': true }, '🐋'),
      React.createElement('span', null, React.createElement('strong', null, value.text), React.createElement('small', null, value.label)),
      value.seconds !== null ? React.createElement('time', { 'aria-hidden': true }, `${value.seconds}s`) : null) : null
  }

  const BackgroundNotesBanner = ({ activity, sessionId }: { activity?: ActivityState | null; sessionId?: string | null }): ReactAPI.ReactNode => {
    const [now, setNow] = React.useState(Date.now())
    const active = Boolean(backgroundNotesPresentation(activity, sessionId))
    React.useEffect(() => {
      if (!active) return
      setNow(Date.now())
      const timer = setInterval(() => setNow(Date.now()), 1000)
      return () => clearInterval(timer)
    }, [active, sessionId])
    const value = backgroundNotesPresentation(activity, sessionId, now)
    if (!value) return null
    return React.createElement(React.Fragment, null, React.createElement('style', null, BACKGROUND_NOTES_CSS),
      React.createElement('aside', { className: 'rp-background-notes', 'data-stale': value.stale, 'data-session-id': sessionId, role: 'status', 'aria-live': 'polite' },
        React.createElement('span', { className: 'rp-background-notes-icon', 'aria-hidden': true }, React.createElement('svg', { width: 21, height: 21, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' }, React.createElement('path', { d: 'M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8M8 8h3M8 12h2M8 16h7m0-8 5-5 2 2-5 5-3 1z' }))),
        React.createElement('span', null, React.createElement('strong', null, value.label), React.createElement('small', null, value.detail)),
        value.seconds !== null ? React.createElement('time', { 'aria-hidden': true }, `${value.seconds}s`) : null))
  }

  const pendingPlayerBubble = (activity?: ActivityState | null, nodes: readonly ChatNode[] = [], hasNativePending = false): ReactAPI.ReactNode => {
    const pending = activityOf(activity)?.pendingPlayer
    const pendingRecord = isRecord(pending) ? pending as PendingPlayer : null
    if (!pendingRecord || hasNativePending || nodes.some(node => node.kind === 'user' && readerMessageId(node) === pendingRecord.messageId)) return null
    const manual=activity?.inputFailure||activity?.presetFailure
    const status=activity?.stage==='paused'?'消息已保留 · 等待继续':'已发送 · 正在准备场景'
    const archive=activity?.inputFailure?.archive
    const ready=!archive||archive.status==='completed'
    return React.createElement('div', { className: 'rp-pending-player', 'data-roleplay-pending-player': pendingRecord.messageId },
      React.createElement('div', null, pendingRecord.text || (manual?'附件需重新添加':'已发送附件')),
      React.createElement('small', null, ready&&manual?'请手动重新发送':status))
  }

  function DeferredPlayerInput(props: DeferredPlayerProps): ReactAPI.ReactNode {
    const activity = useTavernActivity(props.sessionId, peekState(props.sessionId)?.activity as ActivityState | null | undefined)
    const useChat = typeof props.useChat === 'function' ? props.useChat : (() => null)
    const chat = useChat(state => state)
    const nodes: ChatNode[] = chat?.nodes && Array.isArray(chat.order) && isRecord(chat.nodes)
      ? chat.order.map(key => readCollectionValue(chat.nodes, key)).filter(isRecord)
      : []
    return React.createElement(React.Fragment, null, React.createElement('style', null, ACTIVITY_CSS),
      pendingPlayerBubble(activity, nodes, props.hasNativePending),
      activity?.savedCard||activity?.protocolFailure||activity?.incompleteTurnRecovery||activity?.readerRequired||activity?.presetFailure||activity?.inputFailure
        ?React.createElement(ActivityBanner,{activity,
          openReader:props.openView?()=>props.openView?.('roleplay-reader', {kind: 'author-source'}):undefined}):null)
  }

  return { useTavernActivity, ActivityBanner, BackgroundNotesBanner, pendingPlayerBubble, DeferredPlayerInput }
}
