import type { AssetEntity, ViewNode } from '../../../shared/schema'
import { getNodeAbsolutePosition, getNodeSize } from './canvasGeometry'

export type AlignMode = 'left' | 'centerX' | 'right' | 'top' | 'centerY' | 'bottom'
export type DistributeMode = 'horizontal' | 'vertical'

export interface SnapGuidesResult {
  snappedPosition: { x: number; y: number }
  verticalGuides: number[]
  horizontalGuides: number[]
}

export function computeSnapGuides(
  draggedNodeId: string,
  candidatePos: { x: number; y: number },
  allNodes: ViewNode[],
  assets: Record<string, AssetEntity>,
  threshold = 6
): SnapGuidesResult {
  const nodeMap = new Map(allNodes.map((item) => [item.id, item]))
  const dragged = nodeMap.get(draggedNodeId)
  if (!dragged) {
    return { snappedPosition: candidatePos, verticalGuides: [], horizontalGuides: [] }
  }

  const draggedSize = getNodeSize(dragged, assets[dragged.assetId])
  const parentAbs = dragged.parentViewNodeId
    ? getNodeAbsolutePosition(dragged.parentViewNodeId, nodeMap)
    : { x: 0, y: 0 }

  const absX = parentAbs.x + candidatePos.x
  const absY = parentAbs.y + candidatePos.y

  const dragEdgesX = [absX, absX + draggedSize.width / 2, absX + draggedSize.width]
  const dragEdgesY = [absY, absY + draggedSize.height / 2, absY + draggedSize.height]

  let bestDx = 0
  let minAbsDx = threshold + 1
  let bestGuideX: number | null = null

  let bestDy = 0
  let minAbsDy = threshold + 1
  let bestGuideY: number | null = null

  for (const other of allNodes) {
    if (other.id === draggedNodeId) continue
    if (other.parentViewNodeId !== dragged.parentViewNodeId) continue
    const otherAbs = getNodeAbsolutePosition(other.id, nodeMap)
    const otherSize = getNodeSize(other, assets[other.assetId])

    const otherEdgesX = [otherAbs.x, otherAbs.x + otherSize.width / 2, otherAbs.x + otherSize.width]
    const otherEdgesY = [
      otherAbs.y,
      otherAbs.y + otherSize.height / 2,
      otherAbs.y + otherSize.height
    ]

    for (const dxPoint of dragEdgesX) {
      for (const oxPoint of otherEdgesX) {
        const diff = oxPoint - dxPoint
        if (Math.abs(diff) <= threshold && Math.abs(diff) < minAbsDx) {
          minAbsDx = Math.abs(diff)
          bestDx = diff
          bestGuideX = oxPoint
        }
      }
    }

    for (const dyPoint of dragEdgesY) {
      for (const oyPoint of otherEdgesY) {
        const diff = oyPoint - dyPoint
        if (Math.abs(diff) <= threshold && Math.abs(diff) < minAbsDy) {
          minAbsDy = Math.abs(diff)
          bestDy = diff
          bestGuideY = oyPoint
        }
      }
    }
  }

  return {
    snappedPosition: {
      x: candidatePos.x + bestDx,
      y: candidatePos.y + bestDy
    },
    verticalGuides: bestGuideX !== null ? [bestGuideX] : [],
    horizontalGuides: bestGuideY !== null ? [bestGuideY] : []
  }
}

export function computeAlignUpdates(
  selectedIds: string[],
  mode: AlignMode,
  allNodes: ViewNode[],
  assets: Record<string, AssetEntity>
): Array<{ id: string; position: { x: number; y: number } }> {
  const nodeMap = new Map(allNodes.map((n) => [n.id, n]))
  const targets = selectedIds
    .map((id) => nodeMap.get(id))
    .filter((item): item is ViewNode => Boolean(item))
  if (targets.length < 2) return []

  const rects = targets.map((node) => {
    const abs = getNodeAbsolutePosition(node.id, nodeMap)
    const size = getNodeSize(node, assets[node.assetId])
    const parentAbs = node.parentViewNodeId
      ? getNodeAbsolutePosition(node.parentViewNodeId, nodeMap)
      : { x: 0, y: 0 }
    return {
      node,
      parentAbs,
      left: abs.x,
      right: abs.x + size.width,
      centerX: abs.x + size.width / 2,
      top: abs.y,
      bottom: abs.y + size.height,
      centerY: abs.y + size.height / 2,
      width: size.width,
      height: size.height
    }
  })

  const minLeft = Math.min(...rects.map((r) => r.left))
  const maxRight = Math.max(...rects.map((r) => r.right))
  const midX = (minLeft + maxRight) / 2
  const minTop = Math.min(...rects.map((r) => r.top))
  const maxBottom = Math.max(...rects.map((r) => r.bottom))
  const midY = (minTop + maxBottom) / 2

  return rects.map((r) => {
    let nextAbsX = r.left
    let nextAbsY = r.top
    switch (mode) {
      case 'left':
        nextAbsX = minLeft
        break
      case 'centerX':
        nextAbsX = midX - r.width / 2
        break
      case 'right':
        nextAbsX = maxRight - r.width
        break
      case 'top':
        nextAbsY = minTop
        break
      case 'centerY':
        nextAbsY = midY - r.height / 2
        break
      case 'bottom':
        nextAbsY = maxBottom - r.height
        break
    }
    return {
      id: r.node.id,
      position: {
        x: Math.round(nextAbsX - r.parentAbs.x),
        y: Math.round(nextAbsY - r.parentAbs.y)
      }
    }
  })
}

export function computeDistributeUpdates(
  selectedIds: string[],
  mode: DistributeMode,
  allNodes: ViewNode[],
  assets: Record<string, AssetEntity>
): Array<{ id: string; position: { x: number; y: number } }> {
  const nodeMap = new Map(allNodes.map((n) => [n.id, n]))
  const targets = selectedIds
    .map((id) => nodeMap.get(id))
    .filter((item): item is ViewNode => Boolean(item))
  if (targets.length < 3) return []

  const rects = targets.map((node) => {
    const abs = getNodeAbsolutePosition(node.id, nodeMap)
    const size = getNodeSize(node, assets[node.assetId])
    const parentAbs = node.parentViewNodeId
      ? getNodeAbsolutePosition(node.parentViewNodeId, nodeMap)
      : { x: 0, y: 0 }
    return { node, parentAbs, x: abs.x, y: abs.y, width: size.width, height: size.height }
  })

  if (mode === 'horizontal') {
    rects.sort((a, b) => a.x - b.x)
    const first = rects[0]
    const last = rects[rects.length - 1]
    const totalW = rects.reduce((acc, r) => acc + r.width, 0)
    const span = last.x + last.width - first.x
    const gap = Math.max(24, (span - totalW) / (rects.length - 1))
    let cursorX = first.x
    return rects.map((r) => {
      const update = {
        id: r.node.id,
        position: {
          x: Math.round(cursorX - r.parentAbs.x),
          y: r.node.position.y
        }
      }
      cursorX += r.width + gap
      return update
    })
  }

  rects.sort((a, b) => a.y - b.y)
  const first = rects[0]
  const last = rects[rects.length - 1]
  const totalH = rects.reduce((acc, r) => acc + r.height, 0)
  const span = last.y + last.height - first.y
  const gap = Math.max(24, (span - totalH) / (rects.length - 1))
  let cursorY = first.y
  return rects.map((r) => {
    const update = {
      id: r.node.id,
      position: {
        x: r.node.position.x,
        y: Math.round(cursorY - r.parentAbs.y)
      }
    }
    cursorY += r.height + gap
    return update
  })
}
