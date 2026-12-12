import { useCallback, useEffect, useRef, useState } from 'react'
import type {
  ArchProjectFile,
  ArchitectureVariant,
  DirectorStep,
  ResilienceDrill
} from '../../../../shared/schema'
import {
  DRILL_MITIGATION_MS,
  DRILL_RESULT_MS,
  DRILL_SETTLE_MS,
  type DrillPhase
} from '../../../../shared/resilience'

export const VARIANT_LABELS = { basic: '精简基础版', ha: '本高可用方案' } as const
export const OUTCOME_FIELDS = {
  rtoLabel: '恢复耗时',
  businessImpact: '业务中断',
  dataLoss: '数据安全',
  summary: '结论'
} as const

export interface DrillRun {
  drill: ResilienceDrill
  phase: DrillPhase
  compare: boolean
  startedAt: number
}

interface ResiliencePresentationState {
  variant: ArchitectureVariant
  restoredAt: number
  run: DrillRun | null
  focusedIds: string[]
  setFocusedIds: (ids: string[]) => void
  clear: () => void
  changeVariant: (variant: ArchitectureVariant) => void
  selectVariant: (variant: ArchitectureVariant) => void
  applyStep: (step: DirectorStep, drills?: ResilienceDrill[]) => (() => void) | undefined
  play: (drill: ResilienceDrill, compare?: boolean) => void
  setCompare: (compare: boolean) => void
}

export function useResiliencePresentation(): ResiliencePresentationState {
  const [variant, setVariant] = useState<ArchitectureVariant>('ha')
  const variantRef = useRef<ArchitectureVariant>('ha')
  const [restoredAt, setRestoredAt] = useState(0)
  const [run, setRun] = useState<DrillRun | null>(null)
  const [focusedIds, setFocusedIds] = useState<string[]>([])
  const timers = useRef<number[]>([])
  const revision = useRef(0)

  const cancel = useCallback(() => {
    revision.current += 1
    timers.current.forEach((timer) => window.clearTimeout(timer))
    timers.current = []
  }, [])
  useEffect(() => cancel, [cancel])
  useEffect(() => {
    if (!restoredAt) return
    const timer = window.setTimeout(() => setRestoredAt(0), 950)
    return () => window.clearTimeout(timer)
  }, [restoredAt])

  const clear = useCallback(() => {
    cancel()
    setRun(null)
    setFocusedIds([])
  }, [cancel])

  const changeVariant = useCallback((next: ArchitectureVariant) => {
    if (variantRef.current === 'basic' && next === 'ha') setRestoredAt(performance.now())
    if (next === 'basic') setRestoredAt(0)
    variantRef.current = next
    setVariant(next)
  }, [])

  const play = useCallback(
    (drill: ResilienceDrill, compare = false) => {
      clear()
      setRun({ drill, phase: 'impact', compare, startedAt: performance.now() })
      timers.current = [
        window.setTimeout(
          () => setRun((current) => current && { ...current, phase: 'mitigation' }),
          DRILL_MITIGATION_MS
        ),
        window.setTimeout(
          () => setRun((current) => current && { ...current, phase: 'result' }),
          DRILL_RESULT_MS
        )
      ]
    },
    [clear]
  )

  const applyStep = useCallback(
    (step: DirectorStep, drills?: ResilienceDrill[]) => {
      clear()
      if (step.architectureVariant) changeVariant(step.architectureVariant)
      const drill = drills?.find((item) => item.id === step.drillId)
      if (!drill || step.renderMode === '2d' || (step.slideKind ?? 'scene') !== 'scene')
        return undefined
      const expected = revision.current
      return () => {
        if (revision.current === expected) play(drill, step.autoCompareResult)
      }
    },
    [changeVariant, clear, play]
  )

  const selectVariant = (next: ArchitectureVariant): void => {
    changeVariant(next)
    if (run && next !== variant) play(run.drill, run.compare)
    else if (!run) clear()
  }

  const setCompare = (compare: boolean): void => {
    setRun((current) => current && { ...current, compare })
  }

  return {
    variant,
    restoredAt,
    run,
    focusedIds,
    setFocusedIds,
    clear,
    changeVariant,
    selectVariant,
    applyStep,
    play,
    setCompare
  }
}

export function directorStepDelay(
  project: ArchProjectFile,
  step: DirectorStep,
  cameraMs = 910
): number {
  const duration = Math.max(2, step.durationSec) * 1000
  return step.renderMode !== '2d' &&
    (step.slideKind ?? 'scene') === 'scene' &&
    project.drills?.some((item) => item.id === step.drillId)
    ? Math.max(duration, DRILL_SETTLE_MS + (step.camera3d ? cameraMs : 90))
    : duration
}
