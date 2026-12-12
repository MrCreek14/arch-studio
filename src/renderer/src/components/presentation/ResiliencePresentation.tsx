import { Activity, ChevronDown, Columns2, PencilLine, RotateCcw } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import type {
  ArchProjectFile,
  ArchitectureVariant,
  ResilienceDrill
} from '../../../../shared/schema'
import {
  OUTCOME_FIELDS,
  VARIANT_LABELS,
  type DrillRun,
  type useResiliencePresentation
} from './useResiliencePresentation'

export function ResilienceDock({
  project,
  state,
  pause,
  onPlay,
  showDrills = true,
  editorOpen = false,
  onConfigure
}: {
  project: ArchProjectFile
  state: ReturnType<typeof useResiliencePresentation>
  pause: () => void
  onPlay: (drill: ResilienceDrill) => void
  showDrills?: boolean
  editorOpen?: boolean
  onConfigure?: () => void
}): React.JSX.Element | null {
  const [open, setOpen] = useState(false)
  const drills = project.drills ?? []
  const hasDrillControls =
    showDrills && (drills.length > 0 || Object.values(project.assets).some((asset) => asset.tier === 'ha_addon'))
  if (!hasDrillControls && !onConfigure) return null

  return (
    <div className="pointer-events-auto max-w-full shrink-0 self-end presentation-card p-1.5 shadow-lg">
      <div className="flex flex-wrap items-center justify-end gap-1">
        {hasDrillControls && (
          <button
            type="button"
            className="presentation-action"
            aria-expanded={open}
            onClick={() => {
              pause()
              setOpen(!open)
            }}
          >
            <Activity size={14} className="text-accent" aria-hidden="true" /> 情景演练
            <ChevronDown size={13} aria-hidden="true" className={open ? 'rotate-180' : ''} />
          </button>
        )}
        {onConfigure && (
          <button
            type="button"
            className="presentation-action"
            aria-pressed={editorOpen}
            onClick={onConfigure}
          >
            <PencilLine size={13} aria-hidden="true" /> 演示配置
          </button>
        )}
      </div>
      {hasDrillControls && open && (
        <div className="mt-2 max-h-[32vh] space-y-2 overflow-y-auto">
          <div className="flex flex-wrap gap-1" aria-label="架构版本">
            {(['basic', 'ha'] as const).map((variant) => (
              <button
                key={variant}
                type="button"
                aria-pressed={state.variant === variant}
                className="presentation-action"
                onClick={() => {
                  pause()
                  state.selectVariant(variant)
                }}
              >
                {VARIANT_LABELS[variant]}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1">
            {drills.map((drill) => (
              <button
                key={drill.id}
                type="button"
                className="presentation-action"
                onClick={() => onPlay(drill)}
              >
                {drill.name || '未命名演练'}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1">
            <button
              type="button"
              className="presentation-action"
              onClick={() => {
                pause()
                state.clear()
              }}
            >
              <RotateCcw size={13} aria-hidden="true" /> 恢复常态
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

export function ExecutiveStatus({
  project,
  state,
  theme,
  onFocus
}: {
  theme: 'light' | 'dark'
  project: ArchProjectFile
  state: ReturnType<typeof useResiliencePresentation>
  onFocus: (ids: string[]) => void
}): React.JSX.Element | null {
  const run = state.run
  const overview = project.executiveOverview
  const placedAssetIds = useMemo(
    () => new Set(Object.values(project.canvases).flatMap((canvas) => canvas.nodes.map((node) => node.assetId))),
    [project.canvases]
  )
  const metrics =
    overview?.slaMetrics
      .filter((metric) => metric.label.trim() || metric.value.trim())
      .slice(0, 4) ?? []
  const [timerDisplay, setTimerDisplay] = useState<{ startedAt: number; elapsed: number }>()
  const startedAt = run?.startedAt
  const timing = startedAt !== undefined && run?.phase !== 'result'
  const elapsed = timerDisplay && timerDisplay.startedAt === startedAt ? timerDisplay.elapsed : 0

  useEffect(() => {
    if (!timing || startedAt === undefined) return
    const timer = window.setInterval(
      () => setTimerDisplay({ startedAt, elapsed: (performance.now() - startedAt) / 1000 }),
      100
    )
    return () => window.clearInterval(timer)
  }, [startedAt, timing])

  if (!metrics.length && !overview?.headline) return null
  const interrupted = Boolean(run && run.phase !== 'impact' && state.variant === 'basic')
  const emphasis = interrupted
    ? theme === 'dark'
      ? 'border-rose-500 text-rose-300'
      : 'border-rose-500 text-rose-700'
    : run?.phase === 'impact'
      ? theme === 'dark'
        ? 'border-amber-500 text-amber-300'
        : 'border-amber-500 text-amber-700'
      : 'text-ink'

  return (
    <div aria-label="演示提示" className="flex min-w-0 flex-col items-center gap-1.5 text-center">
      {overview?.headline && (
        <h2 className="presentation-pill max-w-full break-words px-3.5 py-1.5 font-semibold text-ink">
          {overview.headline}
        </h2>
      )}
      <div className="flex max-w-full flex-wrap items-center justify-center gap-2">
        {metrics.map((metric) => {
          const ids = (metric.linkedAssetIds ?? []).filter(
            (id) => project.assets[id] && placedAssetIds.has(id)
          )
          return (
            <button
              type="button"
              key={metric.id}
              disabled={!ids.length}
              onClick={() => onFocus(ids)}
              className={`presentation-pill pointer-events-auto max-w-full break-words px-3.5 py-1.5 disabled:pointer-events-none ${emphasis}`}
            >
              <span className="mr-2 text-muted">{metric.label}</span>
              <strong>{metric.value}</strong>
            </button>
          )
        })}
        {run && (timing || interrupted) && (
          <span
            role="status"
            className={`presentation-pill px-3.5 py-1.5 font-semibold ${emphasis}`}
          >
            {interrupted ? '业务中断风险' : '恢复计时'}
            {timing && ` · ${elapsed.toFixed(1)} 秒`}
          </span>
        )}
      </div>
    </div>
  )
}

export function DrillResult({
  run,
  variant,
  onCompare
}: {
  run: DrillRun
  variant: ArchitectureVariant
  onCompare: (compare: boolean) => void
}): React.JSX.Element {
  const compare = run.compare
  const variants: ArchitectureVariant[] = compare ? ['basic', 'ha'] : [variant]
  return (
    <aside
      aria-label="演练结果"
      className="pointer-events-auto flex max-h-full flex-col presentation-card shadow-xl"
    >
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-1 border-b border-line px-3 py-2.5">
        <div className="text-sm font-semibold text-ink">演练结果</div>
        <button
          type="button"
          aria-pressed={compare}
          className="presentation-action"
          onClick={() => onCompare(!compare)}
        >
          <Columns2 size={13} aria-hidden="true" /> 两版风险对比
        </button>
      </header>
      <div className="min-h-0 overflow-y-auto p-3">
        <h3 className="mb-2 text-sm text-muted">{run.drill.name}</h3>
        <div className={compare ? 'grid grid-cols-2 gap-2' : ''}>
          {variants.map((item) => {
            const outcome = item === 'basic' ? run.drill.basicOutcome : run.drill.haOutcome
            return (
              <section
                key={item}
                className="min-w-0 rounded-lg border border-line bg-workspace/70 p-2.5"
              >
                <h4 className="mb-2 text-xs font-semibold text-accent">{VARIANT_LABELS[item]}</h4>
                <dl className="space-y-2">
                  {(Object.keys(OUTCOME_FIELDS) as Array<keyof typeof OUTCOME_FIELDS>)
                    .filter((key) => !compare || key !== 'summary')
                    .map((key) => (
                      <div key={key}>
                        <dt className="text-xs text-muted">{OUTCOME_FIELDS[key]}</dt>
                        <dd className="break-words text-sm font-medium text-ink">
                          {outcome[key] || '—'}
                        </dd>
                      </div>
                    ))}
                </dl>
              </section>
            )
          })}
        </div>
      </div>
    </aside>
  )
}
