import type {
  ArchProjectFile,
  AssetEntity,
  CanvasAnnotation,
  ViewNode
} from '../../../shared/schema'

export const DEFAULT_NODE_SIZE = { width: 232, height: 112 }
export const DEFAULT_CONTAINER_SIZE = { width: 420, height: 280 }
export const CONTAINER_MIN_SIZE = { width: 280, height: 180 }
export const CONTAINER_HEADER_OFFSET = 52

export function getNodeSize(
  viewNode: ViewNode,
  asset?: AssetEntity
): { width: number; height: number } {
  if (viewNode.size) {
    return viewNode.size
  }
  return asset?.isContainer ? DEFAULT_CONTAINER_SIZE : DEFAULT_NODE_SIZE
}

export function assignNodeToZone(
  node: ViewNode,
  annotations: CanvasAnnotation[] | undefined,
  size: NonNullable<ViewNode['size']>
): ViewNode {
  let target: CanvasAnnotation | undefined
  if (!node.parentViewNodeId) {
    const { x, y } = node.position
    for (const zone of annotations ?? []) {
      if (zone.kind !== 'zone' || !zone.groupsNodes) continue
      if (
        x < zone.position.x ||
        y < zone.position.y ||
        x + size.width > zone.position.x + zone.size.width ||
        y + size.height > zone.position.y + zone.size.height
      ) {
        continue
      }
      if (zone.id === node.zoneAnnotationId) return node
      if (!target || zone.size.width * zone.size.height <= target.size.width * target.size.height) {
        target = zone
      }
    }
  }
  return target?.id === node.zoneAnnotationId ? node : { ...node, zoneAnnotationId: target?.id }
}

export function getNodeAbsolutePosition(
  nodeId: string,
  nodeMap: Map<string, ViewNode>
): { x: number; y: number } {
  let x = 0
  let y = 0
  const visited = new Set<string>()
  let current = nodeMap.get(nodeId)
  while (current && !visited.has(current.id)) {
    visited.add(current.id)
    x += current.position.x
    y += current.position.y
    current = current.parentViewNodeId ? nodeMap.get(current.parentViewNodeId) : undefined
  }
  return { x, y }
}

export function isDescendantNode(
  candidateId: string,
  ancestorId: string,
  nodeMap: Map<string, ViewNode>
): boolean {
  const visited = new Set<string>()
  let current = nodeMap.get(candidateId)
  while (current?.parentViewNodeId && !visited.has(current.id)) {
    if (current.parentViewNodeId === ancestorId) return true
    visited.add(current.id)
    current = nodeMap.get(current.parentViewNodeId)
  }
  return false
}

export function getNodeDepth(nodeId: string, nodeMap: Map<string, ViewNode>): number {
  let depth = 0
  const visited = new Set<string>()
  let current = nodeMap.get(nodeId)
  while (current?.parentViewNodeId && !visited.has(current.id)) {
    const parent = nodeMap.get(current.parentViewNodeId)
    if (!parent) break
    visited.add(current.id)
    depth += 1
    current = parent
  }
  return depth
}

/**
 * React Flow v12 Sub-Flow 硬规则：父容器节点必须严格排在所有子节点之前，且剔除无效/成环的 parentViewNodeId。
 */
export function sortViewNodesParentsFirst(
  nodes: ViewNode[],
  assets: Record<string, AssetEntity>
): ViewNode[] {
  const rawMap = new Map(nodes.map((node) => [node.id, node]))
  const sanitized = nodes.map((node) => {
    if (!node.parentViewNodeId) return node
    const parent = rawMap.get(node.parentViewNodeId)
    const parentAsset = parent ? assets[parent.assetId] : undefined
    if (!parent || !parentAsset?.isContainer || parent.id === node.id) {
      return { ...node, parentViewNodeId: undefined }
    }
    return node
  })

  const nodeMap = new Map(sanitized.map((node) => [node.id, node]))
  const childrenMap = new Map<string, ViewNode[]>()
  const roots: ViewNode[] = []

  for (const node of sanitized) {
    if (node.parentViewNodeId && !isDescendantNode(node.parentViewNodeId, node.id, nodeMap)) {
      const list = childrenMap.get(node.parentViewNodeId) ?? []
      list.push(node)
      childrenMap.set(node.parentViewNodeId, list)
    } else {
      roots.push(node.parentViewNodeId ? { ...node, parentViewNodeId: undefined } : node)
    }
  }

  const ordered: ViewNode[] = []
  const visited = new Set<string>()
  const visit = (node: ViewNode): void => {
    if (visited.has(node.id)) return
    visited.add(node.id)
    ordered.push(node)
    const children = childrenMap.get(node.id)
    if (children) {
      for (const child of children) {
        visit(child)
      }
    }
  }

  for (const root of roots) {
    visit(root)
  }
  for (const node of sanitized) {
    if (!visited.has(node.id)) {
      visit({ ...node, parentViewNodeId: undefined })
    }
  }

  return ordered
}

export type ContainerDropResolution =
  | { kind: 'unchanged' }
  | {
      kind: 'attach'
      parentViewNodeId: string
      parentAssetId: string
      relativePosition: { x: number; y: number }
      expandedParentSize?: { width: number; height: number }
    }
  | {
      kind: 'detach'
      oldParentAssetId?: string
      absolutePosition: { x: number; y: number }
    }

export function resolveContainerDrop(
  draggedNodeId: string,
  nodes: ViewNode[],
  assets: Record<string, AssetEntity>
): ContainerDropResolution {
  const nodeMap = new Map(nodes.map((item) => [item.id, item]))
  const dragged = nodeMap.get(draggedNodeId)
  if (!dragged) return { kind: 'unchanged' }

  const draggedAsset = assets[dragged.assetId]
  const draggedAbs = getNodeAbsolutePosition(dragged.id, nodeMap)
  const draggedSize = getNodeSize(dragged, draggedAsset)
  const centerX = draggedAbs.x + draggedSize.width / 2
  const centerY = draggedAbs.y + draggedSize.height / 2

  const candidates = nodes
    .filter((candidate) => {
      if (candidate.id === dragged.id) return false
      if (!assets[candidate.assetId]?.isContainer) return false
      if (isDescendantNode(candidate.id, dragged.id, nodeMap)) return false
      const abs = getNodeAbsolutePosition(candidate.id, nodeMap)
      const size = getNodeSize(candidate, assets[candidate.assetId])
      return (
        centerX >= abs.x &&
        centerX <= abs.x + size.width &&
        centerY >= abs.y &&
        centerY <= abs.y + size.height
      )
    })
    .map((candidate) => {
      const size = getNodeSize(candidate, assets[candidate.assetId])
      return {
        node: candidate,
        depth: getNodeDepth(candidate.id, nodeMap),
        area: size.width * size.height
      }
    })
    .sort((a, b) => (b.depth !== a.depth ? b.depth - a.depth : a.area - b.area))

  const targetContainer = candidates[0]?.node

  if (!targetContainer) {
    if (!dragged.parentViewNodeId) return { kind: 'unchanged' }
    const oldParent = nodeMap.get(dragged.parentViewNodeId)
    return {
      kind: 'detach',
      oldParentAssetId: oldParent?.assetId,
      absolutePosition: {
        x: Math.round(draggedAbs.x),
        y: Math.round(draggedAbs.y)
      }
    }
  }

  const parentAbs = getNodeAbsolutePosition(targetContainer.id, nodeMap)
  const parentSize = getNodeSize(targetContainer, assets[targetContainer.assetId])
  const relX = Math.max(12, Math.round(draggedAbs.x - parentAbs.x))
  const relY = Math.max(CONTAINER_HEADER_OFFSET, Math.round(draggedAbs.y - parentAbs.y))

  const requiredWidth = Math.max(parentSize.width, relX + draggedSize.width + 20)
  const requiredHeight = Math.max(parentSize.height, relY + draggedSize.height + 20)
  const expandedParentSize =
    requiredWidth > parentSize.width || requiredHeight > parentSize.height
      ? { width: Math.round(requiredWidth), height: Math.round(requiredHeight) }
      : undefined

  if (
    dragged.parentViewNodeId === targetContainer.id &&
    dragged.position.x === relX &&
    dragged.position.y === relY &&
    !expandedParentSize
  ) {
    return { kind: 'unchanged' }
  }

  return {
    kind: 'attach',
    parentViewNodeId: targetContainer.id,
    parentAssetId: targetContainer.assetId,
    relativePosition: { x: relX, y: relY },
    expandedParentSize
  }
}

export interface OutlineNodeItem {
  viewNodeId: string
  assetId: string
  name: string
  layer: AssetEntity['layer']
  isContainer?: boolean
  childCanvasTree?: OutlineCanvasNode
}

export interface OutlineCanvasNode {
  canvasId: string
  canvasName: string
  path: string[]
  items: OutlineNodeItem[]
}

export function buildOutlineTree(project: ArchProjectFile): OutlineCanvasNode | null {
  const rootCanvas = project.canvases[project.rootCanvasId]
  if (!rootCanvas) return null

  const visitCanvas = (
    canvasId: string,
    path: string[],
    visitedCanvasIds: Set<string>
  ): OutlineCanvasNode | null => {
    if (visitedCanvasIds.has(canvasId)) return null
    const canvas = project.canvases[canvasId]
    if (!canvas) return null

    const nextVisited = new Set(visitedCanvasIds)
    nextVisited.add(canvasId)

    const items: OutlineNodeItem[] = []
    for (const viewNode of canvas.nodes) {
      const asset = project.assets[viewNode.assetId]
      if (!asset) continue
      const childCanvasTree =
        asset.childCanvasId && !nextVisited.has(asset.childCanvasId)
          ? (visitCanvas(asset.childCanvasId, [...path, asset.childCanvasId], nextVisited) ??
            undefined)
          : undefined
      items.push({
        viewNodeId: viewNode.id,
        assetId: asset.id,
        name: asset.name,
        layer: asset.layer,
        isContainer: asset.isContainer,
        childCanvasTree
      })
    }

    return {
      canvasId: canvas.id,
      canvasName: canvas.name,
      path,
      items
    }
  }

  return visitCanvas(rootCanvas.id, [rootCanvas.id], new Set<string>())
}

export function findCanvasPath(project: ArchProjectFile, targetCanvasId: string): string[] {
  if (!project.rootCanvasId) return [targetCanvasId]
  if (targetCanvasId === project.rootCanvasId) return [project.rootCanvasId]

  const queue: Array<{ canvasId: string; path: string[] }> = [
    { canvasId: project.rootCanvasId, path: [project.rootCanvasId] }
  ]
  const visited = new Set<string>([project.rootCanvasId])

  while (queue.length > 0) {
    const current = queue.shift()!
    const canvas = project.canvases[current.canvasId]
    if (!canvas) continue

    for (const viewNode of canvas.nodes) {
      const asset = project.assets[viewNode.assetId]
      const childCanvasId = asset?.childCanvasId
      if (!childCanvasId || visited.has(childCanvasId)) continue
      const nextPath = [...current.path, childCanvasId]
      if (childCanvasId === targetCanvasId) {
        return nextPath
      }
      visited.add(childCanvasId)
      queue.push({ canvasId: childCanvasId, path: nextPath })
    }
  }

  return [project.rootCanvasId, targetCanvasId]
}
