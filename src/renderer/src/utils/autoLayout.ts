import ELK, { type ElkNode } from 'elkjs/lib/elk.bundled.js'
import type { ArchLayer, AssetEntity, CanvasView, ViewNode } from '../../../shared/schema'
import {
  CONTAINER_MIN_SIZE,
  DEFAULT_NODE_SIZE,
  getNodeSize,
  sortViewNodesParentsFirst
} from './canvasGeometry'

const elk = new ELK()

const LAYER_RANK: Record<ArchLayer, number> = {
  application: 0,
  code: 1,
  middleware: 2,
  network: 3,
  physical: 4,
  custom: 5
}

export interface LayoutNodeUpdate {
  id: string
  position: { x: number; y: number }
  size?: { width: number; height: number }
}

function buildElkChildren(
  parentId: string | undefined,
  childrenMap: Map<string | undefined, ViewNode[]>,
  assets: Record<string, AssetEntity>
): ElkNode[] {
  const siblings = [...(childrenMap.get(parentId) ?? [])]
  siblings.sort((a, b) => {
    const rankA = LAYER_RANK[assets[a.assetId]?.layer ?? 'custom']
    const rankB = LAYER_RANK[assets[b.assetId]?.layer ?? 'custom']
    if (rankA !== rankB) return rankA - rankB
    return (assets[a.assetId]?.name ?? '').localeCompare(assets[b.assetId]?.name ?? '', 'zh-CN')
  })

  return siblings.map((viewNode) => {
    const asset = assets[viewNode.assetId]
    const nested = buildElkChildren(viewNode.id, childrenMap, assets)
    const size = getNodeSize(viewNode, asset)

    if (nested.length > 0 || asset?.isContainer) {
      return {
        id: viewNode.id,
        width: Math.max(size.width, CONTAINER_MIN_SIZE.width),
        height: Math.max(size.height, CONTAINER_MIN_SIZE.height),
        children: nested,
        layoutOptions: {
          'elk.padding': '[top=64,left=24,bottom=24,right=24]',
          'elk.spacing.nodeNode': '28',
          'elk.layered.spacing.nodeNodeBetweenLayers': '40',
          'elk.nodeSize.constraints': 'MINIMUM_SIZE',
          'elk.nodeSize.minimum': `(${CONTAINER_MIN_SIZE.width},${CONTAINER_MIN_SIZE.height})`
        }
      }
    }

    return {
      id: viewNode.id,
      width: viewNode.size?.width ?? DEFAULT_NODE_SIZE.width,
      height: viewNode.size?.height ?? DEFAULT_NODE_SIZE.height
    }
  })
}

export async function computeAutoLayout(
  canvas: CanvasView,
  assets: Record<string, AssetEntity>
): Promise<LayoutNodeUpdate[]> {
  if (canvas.nodes.length === 0) return []

  const ordered = sortViewNodesParentsFirst(canvas.nodes, assets)
  const validNodeIds = new Set(ordered.map((node) => node.id))
  const childrenMap = new Map<string | undefined, ViewNode[]>()

  for (const node of ordered) {
    const parentKey =
      node.parentViewNodeId && validNodeIds.has(node.parentViewNodeId)
        ? node.parentViewNodeId
        : undefined
    const list = childrenMap.get(parentKey) ?? []
    list.push(node)
    childrenMap.set(parentKey, list)
  }

  const edges = canvas.edges
    .filter(
      (edge) =>
        edge.sourceViewNodeId !== edge.targetViewNodeId &&
        validNodeIds.has(edge.sourceViewNodeId) &&
        validNodeIds.has(edge.targetViewNodeId)
    )
    .map((edge) => ({
      id: edge.id,
      sources: [edge.sourceViewNodeId],
      targets: [edge.targetViewNodeId]
    }))

  const graph: ElkNode = {
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': 'DOWN',
      'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
      'elk.spacing.nodeNode': '48',
      'elk.layered.spacing.nodeNodeBetweenLayers': '72',
      'elk.edgeRouting': 'ORTHOGONAL',
      'elk.padding': '[top=36,left=36,bottom=36,right=36]'
    },
    children: buildElkChildren(undefined, childrenMap, assets),
    edges
  }

  const laidOut = await elk.layout(graph)
  const updates: LayoutNodeUpdate[] = []

  const collect = (elkNode: ElkNode): void => {
    if (elkNode.id !== 'root') {
      const original = ordered.find((item) => item.id === elkNode.id)
      const isContainer = original ? Boolean(assets[original.assetId]?.isContainer) : false
      updates.push({
        id: elkNode.id,
        position: {
          x: Math.round(elkNode.x ?? 0),
          y: Math.round(elkNode.y ?? 0)
        },
        size:
          isContainer && elkNode.width && elkNode.height
            ? {
                width: Math.max(Math.round(elkNode.width), CONTAINER_MIN_SIZE.width),
                height: Math.max(Math.round(elkNode.height), CONTAINER_MIN_SIZE.height)
              }
            : undefined
      })
    }
    if (elkNode.children) {
      for (const child of elkNode.children) {
        collect(child)
      }
    }
  }

  collect(laidOut)
  return updates
}
