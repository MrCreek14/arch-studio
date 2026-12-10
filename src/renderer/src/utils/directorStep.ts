import type { DirectorStep } from '../../../shared/schema'

export function canOrbitDirectorStep(step: DirectorStep | null): boolean {
  return Boolean(step && step.renderMode !== '2d' && (step.slideKind ?? 'scene') === 'scene')
}
