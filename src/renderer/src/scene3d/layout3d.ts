import type {
  ArchLayer,
  AssetEntity,
  Camera3DState,
  CanvasView,
  PresentationRenderMode,
  ViewNode
} from '../../../shared/schema'
import { getNodeAbsolutePosition, getNodeDepth, getNodeSize } from '../utils/canvasGeometry'

export const PIXEL_TO_3D = 0.018

export const LAYER_Y_MAP: Record<ArchLayer, number> = {
  physical: 0,
  network: 4,
  middleware: 8,
  application: 12,
  code: 16,
  custom: 12
}

export const LAYER_ACCENT_HEX: Record<ArchLayer, string> = {
  physical: '#64748b',
  network: '#0284c7',
  middleware: '#d97706',
  application: '#2563eb',
  code: '#059669',
  custom: '#7c3aed'
}

export const LAYER_LABEL_ZH: Record<ArchLayer, string> = {
  physical: '物理基础设施层',
  network: '网络与安全层',
  middleware: '中间件与存储层',
  application: '应用与服务层',
  code: '代码与模块层',
  custom: '自定义扩展层'
}

export interface NodeLayout3D {
  viewNodeId: string
  assetId: string
  layer: ArchLayer
  isContainer: boolean
  depth: number
  x: number
  z: number
  layeredY: number
  sandboxY: number
  footprint: { width: number; depth: number }
}

export interface LayerPlateLayout {
  layer: ArchLayer
  label: string
  accentColor: string
  y: number
  centerX: number
  centerZ: number
  width: number
  depth: number
}

export interface SceneBounds3D {
  centerX: number
  centerZ: number
  minY: number
  maxY: number
  spanX: number
  spanZ: number
}

export interface SceneLayout3D {
  nodes: NodeLayout3D[]
  nodeById: Record<string, NodeLayout3D>
  plates: LayerPlateLayout[]
  bounds: SceneBounds3D
}

export function computeSceneLayout3D(
  canvas: CanvasView | undefined,
  assets: Record<string, AssetEntity>
): SceneLayout3D {
  if (!canvas || canvas.nodes.length === 0) {
    const fallbackLayers: ArchLayer[] = ['physical', 'network', 'middleware', 'application']
    return {
      nodes: [],
      nodeById: {},
      plates: fallbackLayers.map((layer) => ({
        layer,
        label: LAYER_LABEL_ZH[layer],
        accentColor: LAYER_ACCENT_HEX[layer],
        y: LAYER_Y_MAP[layer],
        centerX: 0,
        centerZ: 0,
        width: 14,
        depth: 10
      })),
      bounds: { centerX: 0, centerZ: 0, minY: 0, maxY: 12, spanX: 14, spanZ: 10 }
    }
  }

  const nodeMap = new Map<string, ViewNode>(canvas.nodes.map((node) => [node.id, node]))

  let minPxX = Infinity
  let minPxY = Infinity
  let maxPxX = -Infinity
  let maxPxY = -Infinity

  const rawEntries = canvas.nodes.map((viewNode) => {
    const asset = assets[viewNode.assetId]
    const abs = getNodeAbsolutePosition(viewNode.id, nodeMap)
    const size = getNodeSize(viewNode, asset)
    const centerPxX = abs.x + size.width / 2
    const centerPxY = abs.y + size.height / 2

    minPxX = Math.min(minPxX, abs.x)
    minPxY = Math.min(minPxY, abs.y)
    maxPxX = Math.max(maxPxX, abs.x + size.width)
    maxPxY = Math.max(maxPxY, abs.y + size.height)

    return { viewNode, asset, size, centerPxX, centerPxY }
  })

  const originPxX = (minPxX + maxPxX) / 2
  const originPxY = (minPxY + maxPxY) / 2

  const nodes: NodeLayout3D[] = []
  const nodeById: Record<string, NodeLayout3D> = {}
  const presentLayers = new Set<ArchLayer>()

  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  let minY = Infinity
  let maxY = -Infinity

  for (const entry of rawEntries) {
    const { viewNode, asset, size, centerPxX, centerPxY } = entry
    const layer: ArchLayer = asset?.layer ?? 'application'
    const isContainer = Boolean(asset?.isContainer)
    const depth = getNodeDepth(viewNode.id, nodeMap)
    const x = (centerPxX - originPxX) * PIXEL_TO_3D
    const z = (centerPxY - originPxY) * PIXEL_TO_3D

    const baseLayerY = LAYER_Y_MAP[layer]
    let parentSameLayerOffset = 0
    if (viewNode.parentViewNodeId) {
      const parentNode = nodeMap.get(viewNode.parentViewNodeId)
      const parentLayer = parentNode ? assets[parentNode.assetId]?.layer : undefined
      if (!parentLayer || parentLayer === layer) {
        parentSameLayerOffset = 0.34 * Math.max(1, depth)
      }
    }

    const layeredY = baseLayerY + parentSameLayerOffset
    const sandboxY = depth > 0 ? 0.34 * depth : 0

    const footprint = isContainer
      ? {
          width: Math.max(3.2, size.width * PIXEL_TO_3D),
          depth: Math.max(2.4, size.height * PIXEL_TO_3D)
        }
      : { width: 2.1, depth: 1.5 }

    const item: NodeLayout3D = {
      viewNodeId: viewNode.id,
      assetId: viewNode.assetId,
      layer,
      isContainer,
      depth,
      x,
      z,
      layeredY,
      sandboxY,
      footprint
    }

    nodes.push(item)
    nodeById[viewNode.id] = item
    presentLayers.add(layer)

    minX = Math.min(minX, x - footprint.width / 2)
    maxX = Math.max(maxX, x + footprint.width / 2)
    minZ = Math.min(minZ, z - footprint.depth / 2)
    maxZ = Math.max(maxZ, z + footprint.depth / 2)
    minY = Math.min(minY, layeredY)
    maxY = Math.max(maxY, layeredY)
  }

  const centerX = (minX + maxX) / 2
  const centerZ = (minZ + maxZ) / 2
  const plateWidth = Math.max(12, maxX - minX + 4.4)
  const plateDepth = Math.max(8, maxZ - minZ + 3.6)

  const orderedLayers: ArchLayer[] = ['physical', 'network', 'middleware', 'application', 'code']
  const plates: LayerPlateLayout[] = []
  const usedY = new Set<number>()

  for (const layer of orderedLayers) {
    if (!presentLayers.has(layer)) continue
    usedY.add(LAYER_Y_MAP[layer])
    plates.push({
      layer,
      label: LAYER_LABEL_ZH[layer],
      accentColor: LAYER_ACCENT_HEX[layer],
      y: LAYER_Y_MAP[layer],
      centerX,
      centerZ,
      width: plateWidth,
      depth: plateDepth
    })
  }

  if (presentLayers.has('custom') && !usedY.has(LAYER_Y_MAP.custom)) {
    plates.push({
      layer: 'custom',
      label: LAYER_LABEL_ZH.custom,
      accentColor: LAYER_ACCENT_HEX.custom,
      y: LAYER_Y_MAP.custom,
      centerX,
      centerZ,
      width: plateWidth,
      depth: plateDepth
    })
  }

  return {
    nodes,
    nodeById,
    plates,
    bounds: {
      centerX,
      centerZ,
      minY: Number.isFinite(minY) ? minY : 0,
      maxY: Number.isFinite(maxY) ? maxY : 12,
      spanX: plateWidth,
      spanZ: plateDepth
    }
  }
}

export function computeOverviewCamera(
  bounds: SceneBounds3D,
  renderMode: PresentationRenderMode
): Camera3DState {
  const maxSpan = Math.max(bounds.spanX, bounds.spanZ, 12)
  if (renderMode === '3d-sandbox') {
    const dist = maxSpan * 0.92 + 6
    return {
      position: [bounds.centerX + dist * 0.62, dist * 0.68, bounds.centerZ + dist * 0.78],
      target: [bounds.centerX, 0.8, bounds.centerZ]
    }
  }

  const midY = (bounds.minY + bounds.maxY) / 2
  const verticalSpan = Math.max(bounds.maxY - bounds.minY, 8)
  const dist = Math.max(maxSpan * 0.95, verticalSpan * 1.45) + 5
  return {
    position: [bounds.centerX + dist * 0.72, midY + dist * 0.56, bounds.centerZ + dist * 0.78],
    target: [bounds.centerX, midY, bounds.centerZ]
  }
}
