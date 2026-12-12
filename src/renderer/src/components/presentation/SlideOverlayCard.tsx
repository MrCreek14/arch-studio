import type { ArchProjectFile, DirectorStep } from '../../../../shared/schema'
import { StratumLogo } from '../brand/StratumLogo'

const overlayClass =
  'pointer-events-none absolute inset-0 z-15 flex items-center justify-center px-6'

interface SlideOverlayCardProps {
  project: ArchProjectFile
  step: DirectorStep | null
  stepIndex: number
  totalSteps: number
}

export function SlideOverlayCard({
  project,
  step,
  stepIndex,
  totalSteps
}: SlideOverlayCardProps): React.JSX.Element | null {
  if (!step || (step.slideKind !== 'cover' && step.slideKind !== 'section')) {
    return null
  }

  const assetCount = Object.keys(project.assets).length
  const relationCount = Object.keys(project.relations).length
  const canvasCount = Object.keys(project.canvases).length

  if (step.slideKind === 'cover') {
    return (
      <div className={`${overlayClass} bg-slate-950/28 backdrop-blur-[3px]`}>
        <div className="w-full max-w-2xl rounded-2xl border border-line/80 bg-panel/92 p-5 text-center shadow-2xl backdrop-blur-md sm:p-8">
          <div className="mx-auto mb-4 inline-flex items-center gap-2.5 rounded-full border border-line bg-workspace/90 px-3.5 py-1.5 text-xs font-medium text-muted">
            <StratumLogo size={18} />
            <span>层构 Stratum · 系统架构演播</span>
          </div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            {step.title || project.name}
          </h1>
          {(step.slideSubtitle || project.description) && (
            <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-muted">
              {step.slideSubtitle || project.description}
            </p>
          )}
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3 text-xs">
            <span className="rounded-lg border border-line bg-workspace px-3 py-1.5 font-medium text-ink">
              架构资产 <strong className="font-mono text-accent">{assetCount}</strong> 项
            </span>
            <span className="rounded-lg border border-line bg-workspace px-3 py-1.5 font-medium text-ink">
              链路关系 <strong className="font-mono text-accent">{relationCount}</strong> 条
            </span>
            <span className="rounded-lg border border-line bg-workspace px-3 py-1.5 font-medium text-ink">
              层级视图 <strong className="font-mono text-accent">{canvasCount}</strong> 张
            </span>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className={`${overlayClass} bg-slate-950/22 backdrop-blur-[2px]`}>
      <div className="w-full max-w-xl rounded-2xl border border-line/80 bg-panel/92 p-5 text-center shadow-2xl backdrop-blur-md sm:p-7">
        <div className="flex items-center justify-center gap-2 text-xs font-semibold tracking-wider text-accent">
          <span className="rounded-full bg-accent-soft px-2.5 py-0.5 font-mono">
            {String(stepIndex + 1).padStart(2, '0')} / {String(totalSteps).padStart(2, '0')}
          </span>
          <span>章节导览</span>
        </div>
        <h2 className="font-display mt-3 text-xl font-bold tracking-tight text-ink sm:text-2xl">
          {step.title}
        </h2>
        {step.slideSubtitle && (
          <p className="mt-2 text-sm font-medium text-ink/80">{step.slideSubtitle}</p>
        )}
        {step.narration && (
          <p className="mt-3 border-t border-line pt-3 text-xs leading-5 text-muted">
            {step.narration}
          </p>
        )}
      </div>
    </div>
  )
}
