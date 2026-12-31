import type * as ReactAPI from 'react'

type Mode = 'inline' | 'extra'
type AnalysisMode = {mode: Mode; revision: number; available: boolean; reason?: string}
type Dependencies = {
  React: typeof ReactAPI
  jsonFetch<T>(url: string, init?: RequestInit): Promise<T>
  renderModelSettings(sessionId: string): ReactAPI.ReactNode
  invalidateState?(sessionId: string): void
}

const endpoint = '/api/roleplay/mvu-analysis'
const labels: Record<Mode, string> = {inline: '随 AI 输出', extra: '额外模型解析'}
const descriptions: Record<Mode, string> = {
  inline: '从剧情回复中解析变量更新。',
  extra: '剧情生成后，独立请求所选模型解析变量。',
}
const errorMessage = (error: unknown) => error instanceof Error ? error.message : String(error)

export function createMvuAnalysisPanel({React, jsonFetch, renderModelSettings, invalidateState}: Dependencies) {
  const h = React.createElement
  return function MvuAnalysisPanel({sessionId}: {sessionId: string}) {
    const id = React.useId()
    const [saved, setSaved] = React.useState<AnalysisMode | null>(null)
    const [draft, setDraft] = React.useState<Mode | null>(null)
    const [reload, setReload] = React.useState(0)
    const [loading, setLoading] = React.useState(true)
    const [saving, setSaving] = React.useState(false)
    const [error, setError] = React.useState('')
    const [status, setStatus] = React.useState('')

    React.useEffect(() => {
      const controller = new AbortController()
      setLoading(true)
      setError('')
      setStatus('')
      void jsonFetch<AnalysisMode>(`${endpoint}?sessionId=${encodeURIComponent(sessionId)}`, {signal: controller.signal})
        .then(value => {if (!controller.signal.aborted) setSaved(value)})
        .catch(error => {if (!controller.signal.aborted) setError(`读取失败。${errorMessage(error)}`)})
        .finally(() => {if (!controller.signal.aborted) setLoading(false)})
      return () => controller.abort()
    }, [sessionId, reload])

    const selected = draft ?? saved?.mode
    const save = async (event: ReactAPI.FormEvent<HTMLFormElement>) => {
      event.preventDefault()
      if (!saved || !draft || draft === saved.mode || loading || saving) return
      setSaving(true)
      setError('')
      setStatus('')
      try {
        const value = await jsonFetch<AnalysisMode>(endpoint, {
          method: 'POST', headers: {'content-type': 'application/json'},
          body: JSON.stringify({sessionId, mode: draft, expectedRevision: saved.revision}),
        })
        setSaved(value)
        setDraft(null)
        setStatus('解析方式已保存。')
        invalidateState?.(sessionId)
      } catch (error) {
        setError(`保存失败，已保留所选方式。${errorMessage(error)}`)
      } finally {
        setSaving(false)
      }
    }

    return h('div', {className: 'dsh-rp-panel dsh-rp-management-page'},
      h('h3', {className: 'dsh-rp-management-title'}, 'MVU 解析'),
      h('form', {onSubmit: save},
        h('fieldset', {className: 'dsh-rp-mvu-fieldset', disabled: loading || saving || !saved, 'aria-describedby': `${id}-timing`},
        h('legend', {className: 'dsh-rp-item-title'}, '解析方式'),
        h('div', {className: 'dsh-rp-mvu-options'},
        (['inline', 'extra'] as const).map(mode => h('label', {key: mode, className: 'dsh-rp-item dsh-rp-mvu-option'},
          h('input', {type: 'radio', name: id, value: mode, checked: selected === mode,
            'aria-labelledby': `${id}-${mode}`, 'aria-describedby': `${id}-${mode}-details`,
            onChange: () => {setDraft(mode); setStatus('')}}),
          h('span', null, h('strong', {id: `${id}-${mode}`}, labels[mode]),
            h('span', {id: `${id}-${mode}-details`, className: 'dsh-rp-muted'}, descriptions[mode]))))),
        h('p', {id: `${id}-timing`, className: 'dsh-rp-muted'},
          '保存后仅影响后续符合条件的回合。'),
        h('div', {className: 'dsh-rp-row'},
          h('button', {type: 'submit', className: 'dsh-rp-btn dsh-rp-primary',
            disabled: !draft || draft === saved?.mode}, saving ? '保存中…' : '保存解析方式'))),
        h('div', {role: 'status', className: 'dsh-rp-muted'},
          loading ? '正在读取 MVU 解析设置…' : saved
            ? `${status}当前已保存「${labels[saved.mode]}」。${saved.available
              ? '当前卡片支持额外模型解析。'
              : `${saved.reason || '当前卡片尚不支持额外模型解析。'}${saved.mode === 'extra' ? ' 当前将随 AI 输出。' : ''}`}`
            : null),
        error ? h('div', {className: 'dsh-rp-row'},
          h('p', {className: 'dsh-rp-error', role: 'alert'}, error),
          h('button', {type: 'button', className: 'dsh-rp-btn', disabled: loading || saving,
            onClick: () => setReload(attempt => attempt + 1)}, '重新读取')) : null),
      selected === 'extra' ? renderModelSettings(sessionId) : null)
  }
}
