import { getSmoothStepPath, getStraightPath, type Position } from '@xyflow/react'
import type { RelationEntity } from '../../../shared/schema'

type EdgeRouteType = Exclude<RelationEntity['routeType'], 'bezier' | undefined>

export function getRelationRouteType(routeType: RelationEntity['routeType']): EdgeRouteType {
  // 旧项目用 bezier 保存原来的「平滑曲线」，默认画成直线。
  return routeType === 'bezier' ? 'straight' : (routeType ?? 'smoothstep')
}

export function computeRoutedEdgePath(params: {
  sourceX: number
  sourceY: number
  targetX: number
  targetY: number
  sourcePosition: Position
  targetPosition: Position
  routeType: EdgeRouteType
  parallelOffset: number
  controlOffset?: RelationEntity['controlOffset']
}): [string, number, number] {
  const {
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
    routeType,
    parallelOffset,
    controlOffset
  } = params

  if (routeType === 'straight') {
    const [path, labelX, labelY] = getStraightPath(params)
    return [path, labelX, labelY]
  }

  const cxOffset = controlOffset?.x ?? 0
  const cyOffset = controlOffset?.y ?? 0
  const hasCustomOffset = Math.abs(cxOffset) > 1 || Math.abs(cyOffset) > 1
  const isBezier = routeType === 'bezier-curve'

  if (routeType === 'orthogonal' && parallelOffset !== 0 && !hasCustomOffset) {
    const [path, labelX, labelY] = getSmoothStepPath({
      ...params,
      borderRadius: 0,
      offset: 20 + Math.abs(parallelOffset) * 0.65
    })
    return [path, labelX, labelY]
  }

  if (isBezier || parallelOffset !== 0 || hasCustomOffset) {
    const dx = targetX - sourceX
    const dy = targetY - sourceY
    const len = Math.hypot(dx, dy) || 1
    const nx = -dy / len
    const ny = dx / len
    let curveShift = parallelOffset
    if (isBezier) {
      curveShift = controlOffset
        ? 0
        : parallelOffset + Math.sign(parallelOffset || 1) * Math.min(len * 0.2, 64)
    }
    const xOffset = nx * curveShift + cxOffset
    const yOffset = ny * curveShift + cyOffset
    const midX = (sourceX + targetX) / 2
    const midY = (sourceY + targetY) / 2
    const ctrlX = midX + xOffset * 2
    const ctrlY = midY + yOffset * 2
    const path = `M ${sourceX},${sourceY} Q ${ctrlX},${ctrlY} ${targetX},${targetY}`
    return [path, midX + xOffset, midY + yOffset]
  }

  const [path, labelX, labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    borderRadius: routeType === 'orthogonal' ? 0 : 8
  })
  return [path, labelX, labelY]
}
