import { Clapperboard } from 'lucide-react'
import type { ReactNode } from 'react'
import type { DirectorStep } from '../../../../shared/schema'
import { NarrationSubtitle } from './ScriptPlayerBar'

interface PresentationDockProps {
  panel?: ReactNode
  controls?: ReactNode
  auxiliaryControls?: ReactNode
  panelAtBottom?: boolean
  collapsed?: boolean
  progress?: string
  onExpand?: () => void
}

export function PresentationDock({
  panel,
  controls,
  auxiliaryControls,
  panelAtBottom = false,
  collapsed = false,
  progress,
  onExpand
}: PresentationDockProps): React.JSX.Element | null {
  if (!panel && !controls && !auxiliaryControls) return null

  return (
    <div
      data-presentation-dock
      className="pointer-events-none absolute bottom-0 right-0 top-12 z-20 flex w-[calc(min(360px,42vw)+2rem)] flex-col gap-2.5 overflow-y-auto p-4"
    >
      <div
        className={`flex flex-1 flex-col ${panel ? 'min-h-48' : 'min-h-0'} ${panelAtBottom ? 'justify-end' : 'justify-start'}`}
      >
        {panel}
      </div>
      {auxiliaryControls}
      {controls &&
        (collapsed ? (
          <button
            type="button"
            className="presentation-pill presentation-pill-button pointer-events-auto ml-auto shrink-0 text-ink hover:border-accent hover:text-accent"
            onClick={onExpand}
          >
            <Clapperboard size={13} className="text-accent" aria-hidden="true" />
            <span>演播控制</span>
            {progress && (
              <span className="rounded-full bg-workspace px-1.5 py-0.2 font-mono text-[10px] text-muted">
                {progress}
              </span>
            )}
          </button>
        ) : (
          <div
            className={`flex min-h-0 shrink-0 flex-col gap-2 ${panel ? 'max-h-[44%]' : 'max-h-[78%]'}`}
          >
            {controls}
          </div>
        ))}
    </div>
  )
}

export function PresentationLeftRail({
  detail,
  result,
  footer
}: {
  detail?: ReactNode
  result?: ReactNode
  footer: ReactNode
}): React.JSX.Element {
  return (
    <div className="pointer-events-none absolute bottom-4 left-4 top-16 z-20 flex w-[min(360px,calc(50%-1.5rem))] flex-col gap-2.5 max-md:top-24 max-[480px]:top-36">
      {detail && (
        <div className="flex min-h-0 flex-col max-xl:pt-20 max-md:pt-28">
          {detail}
        </div>
      )}
      <div className="mt-auto flex min-h-0 max-h-[60%] flex-col">{result}</div>
      <div className="flex shrink-0 flex-col items-start gap-2">{footer}</div>
    </div>
  )
}

export function PresentationNarration({
  step,
  stepIndex,
  totalSteps,
  dockOpen
}: {
  step: DirectorStep | null
  stepIndex: number
  totalSteps: number
  dockOpen: boolean
}): React.JSX.Element | null {
  if (!step?.narration.trim() || step.slideKind === 'cover' || step.slideKind === 'section') {
    return null
  }

  return (
    <div
      className={`pointer-events-none absolute inset-x-0 bottom-4 z-20 flex justify-center px-4 ${
        dockOpen ? 'max-lg:right-[min(384px,calc(42vw+1.5rem))]' : ''
      }`}
    >
      <NarrationSubtitle
        step={step}
        stepIndex={stepIndex}
        totalSteps={totalSteps}
        className={
          dockOpen ? 'max-w-[min(760px,max(320px,calc(100vw-784px)))]' : 'max-w-[min(82vw,760px)]'
        }
      />
    </div>
  )
}
