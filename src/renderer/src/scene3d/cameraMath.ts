import { nanoid } from 'nanoid'
import type { RawDirectorScript, RawDirectorStep } from '../../../shared/ipc-channels'
import type {
  ArchProjectFile,
  Camera3DState,
  DirectorStep,
  PresentationRenderMode,
  PresentationScript
} from '../../../shared/schema'
import { computeAssetTrace } from '../utils/traceGraph'
import { computeOverviewCamera, computeSceneLayout3D, type NodeLayout3D } from './layout3d'

function round3(value: number): number {
  return Number(value.toFixed(3))
}

function roundCamera(cam: Camera3DState): Camera3DState {
  return {
    position: [round3(cam.position[0]), round3(cam.position[1]), round3(cam.position[2])],
    target: [round3(cam.target[0]), round3(cam.target[1]), round3(cam.target[2])]
  }
}

export function resolveMetricCamera(
  project: ArchProjectFile,
  canvasId: string,
  mode: PresentationRenderMode,
  assetIds: string[]
): Camera3DState | undefined {
  const layout = computeSceneLayout3D(project.canvases[canvasId], project.assets)
  const nodes = layout.nodes.filter((node) => assetIds.includes(node.assetId))
  if (!nodes.length) return undefined

  const minX = Math.min(...nodes.map((node) => node.x - node.footprint.width / 2))
  const maxX = Math.max(...nodes.map((node) => node.x + node.footprint.width / 2))
  const minZ = Math.min(...nodes.map((node) => node.z - node.footprint.depth / 2))
  const maxZ = Math.max(...nodes.map((node) => node.z + node.footprint.depth / 2))
  const heights = nodes.map((node) => getNodeY(node, mode))
  const minY = Math.min(...heights)
  const maxY = Math.max(...heights)
  const x = (minX + maxX) / 2
  const z = (minZ + maxZ) / 2
  const y = (minY + maxY) / 2 + 0.8
  const distance = Math.max(6.4, Math.hypot(maxX - minX, maxZ - minZ, maxY - minY) * 1.45)
  return roundCamera({
    target: [x, y, z],
    position: [x + distance * 0.78, y + distance * 0.62, z + distance * 0.86]
  })
}

function getNodeY(node: NodeLayout3D, mode: PresentationRenderMode): number {
  return mode === '3d-sandbox' ? node.sandboxY : node.layeredY
}

export function resolveDirectorStepCamera(
  project: ArchProjectFile,
  step: RawDirectorStep
): Camera3DState {
  const canvas = project.canvases[step.canvasId] ?? project.canvases[project.rootCanvasId]
  const layout = computeSceneLayout3D(canvas, project.assets)
  const effectiveMode: PresentationRenderMode =
    step.cameraIntent === 'sandbox_hero'
      ? '3d-sandbox'
      : step.renderMode === '3d-sandbox'
        ? '3d-sandbox'
        : '3d-layered'

  if (layout.nodes.length === 0) {
    return roundCamera(computeOverviewCamera(layout.bounds, effectiveMode))
  }

  if (step.cameraIntent === 'focus_asset' && step.focusedAssetId) {
    const node = layout.nodes.find((item) => item.assetId === step.focusedAssetId)
    if (node) {
      const y = getNodeY(node, effectiveMode) + (node.isContainer ? 0.55 : 0.85)
      const dist = Math.max(6.4, Math.max(node.footprint.width, node.footprint.depth) * 2.15)
      // 偏移 30° 俯拍，避免正侧/正顶遮挡节点铭牌
      return roundCamera({
        target: [node.x, y, node.z],
        position: [node.x + dist * 0.54, y + dist * 0.56, node.z + dist * 0.78]
      })
    }
  }

  if (step.cameraIntent === 'trace_bounds') {
    const anchorId = step.traceHighlightAssetId ?? step.focusedAssetId
    if (anchorId && project.assets[anchorId]) {
      const trace = computeAssetTrace(project, anchorId)
      const matched = layout.nodes.filter((item) => trace.highlightedAssetIds.has(item.assetId))
      if (matched.length > 0) {
        let minX = Infinity
        let maxX = -Infinity
        let minY = Infinity
        let maxY = -Infinity
        let minZ = Infinity
        let maxZ = -Infinity

        for (const n of matched) {
          const y = getNodeY(n, effectiveMode)
          minX = Math.min(minX, n.x - n.footprint.width / 2)
          maxX = Math.max(maxX, n.x + n.footprint.width / 2)
          minZ = Math.min(minZ, n.z - n.footprint.depth / 2)
          maxZ = Math.max(maxZ, n.z + n.footprint.depth / 2)
          minY = Math.min(minY, y)
          maxY = Math.max(maxY, y + 1.5)
        }

        const cx = (minX + maxX) / 2
        const cy = (minY + maxY) / 2
        const cz = (minZ + maxZ) / 2
        const spanX = Math.max(4, maxX - minX)
        const spanZ = Math.max(4, maxZ - minZ)
        const spanY = Math.max(2, maxY - minY)
        const dist = Math.max(spanX, spanZ, spanY * 1.45, 7.2) * 0.96 + 4.2

        return roundCamera({
          target: [cx, cy, cz],
          position: [cx + dist * 0.64, cy + dist * 0.58, cz + dist * 0.78]
        })
      }
    }
  }

  if (step.cameraIntent === 'layer_focus') {
    const targetLayer =
      step.targetLayer ??
      (step.focusedAssetId ? project.assets[step.focusedAssetId]?.layer : undefined)
    const plate =
      (targetLayer ? layout.plates.find((p) => p.layer === targetLayer) : undefined) ??
      layout.plates[0]
    if (plate) {
      const maxSpan = Math.max(plate.width, plate.depth, 10)
      const dist = maxSpan * 0.88 + 3.2
      return roundCamera({
        target: [plate.centerX, plate.y + 0.65, plate.centerZ],
        position: [
          plate.centerX + dist * 0.68,
          plate.y + 3.6 + dist * 0.24,
          plate.centerZ + dist * 0.72
        ]
      })
    }
  }

  if (step.cameraIntent === 'sandbox_hero') {
    const maxSpan = Math.max(layout.bounds.spanX, layout.bounds.spanZ, 12)
    const dist = maxSpan * 0.78 + 4.8
    return roundCamera({
      target: [layout.bounds.centerX, 0.75, layout.bounds.centerZ],
      position: [
        layout.bounds.centerX + dist * 0.76,
        Math.max(4.8, dist * 0.42),
        layout.bounds.centerZ + dist * 0.64
      ]
    })
  }

  return roundCamera(computeOverviewCamera(layout.bounds, effectiveMode))
}

export function buildPresentationScriptFromRaw(
  project: ArchProjectFile,
  raw: RawDirectorScript
): PresentationScript {
  const now = new Date().toISOString()
  const steps: DirectorStep[] = raw.steps.map((item, idx) => ({
    id: nanoid(),
    order: idx + 1,
    title: item.title,
    canvasId: item.canvasId,
    renderMode: item.renderMode,
    durationSec: item.durationSec,
    camera3d: resolveDirectorStepCamera(project, item),
    focusedAssetId: item.focusedAssetId,
    focusedRelationId: item.focusedRelationId,
    traceHighlightAssetId: item.traceHighlightAssetId,
    highlightPropertyKeys: item.highlightPropertyKeys,
    narration: item.narration,
    architectureVariant: item.architectureVariant,
    drillId: item.drillId,
    autoCompareResult: item.autoCompareResult
  }))

  return {
    id: nanoid(),
    name: raw.name,
    promptSummary: raw.promptSummary,
    steps,
    createdAt: now,
    updatedAt: now
  }
}
