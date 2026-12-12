import { Environment, Lightformer } from '@react-three/drei'
import { Canvas } from '@react-three/fiber'
import { forwardRef, useMemo, useRef } from 'react'
import * as THREE from 'three'
import type {
  ArchLayer,
  ArchitectureVariant,
  ResilienceDrill,
  ArchProjectFile,
  Camera3DState,
  PresentationRenderMode,
  RelationCategory
} from '../../../shared/schema'
import { describeDrill, isHaRelation, type DrillPhase } from '../../../shared/resilience'
import type { AssetTraceResult } from '../utils/traceGraph'
import { CameraRig, type CameraRigHandle } from './CameraRig'
import { FlowingEdge3D } from './FlowingEdge3D'
import { LayerPlates } from './LayerPlates'
import { computeSceneLayout3D } from './layout3d'
import { ModelAssetSlot } from './ModelAssetSlot'

export interface ArchScene3DProps {
  project: ArchProjectFile
  canvasId: string
  renderMode: PresentationRenderMode
  selectedAssetId?: string | null
  selectedRelationId?: string | null
  traceHighlight?: AssetTraceResult | null
  initialCamera?: Camera3DState
  theme?: 'light' | 'dark'
  fontRevision?: number
  customGlbByAssetId?: Record<string, { url?: string; base64?: string }>
  visibleLayers?: ArchLayer[] | null
  visibleRelationCategories?: RelationCategory[] | null
  executiveMode?: boolean
  architectureVariant?: ArchitectureVariant
  restoredAt?: number
  drillRun?: { drill: ResilienceDrill; phase: DrillPhase; startedAt: number } | null
  metricAssetIds?: string[]
  autoRotate?: boolean
  autoRotateSpeed?: number
  onSelectAsset?: (assetId: string, viewNodeId: string) => void
  onSelectRelation?: (relationId: string, viewEdgeId: string) => void
  onClearSelection?: () => void
  onDrillDown?: (assetId: string) => void
  onUserInteract?: () => void
}

export const ArchScene3D = forwardRef<CameraRigHandle, ArchScene3DProps>(function ArchScene3D(
  {
    project,
    canvasId,
    renderMode,
    selectedAssetId = null,
    selectedRelationId = null,
    traceHighlight = null,
    initialCamera,
    theme = 'light',
    fontRevision = 0,
    customGlbByAssetId,
    visibleLayers = null,
    visibleRelationCategories = null,
    executiveMode = false,
    architectureVariant = 'ha',
    restoredAt = 0,
    drillRun,
    metricAssetIds,
    autoRotate = false,
    autoRotateSpeed = 0.75,
    onSelectAsset,
    onSelectRelation,
    onClearSelection,
    onDrillDown,
    onUserInteract
  },
  ref
) {
  const activeCanvas = project.canvases[canvasId]
  const livePositionsRef = useRef<Map<string, THREE.Vector3>>(new Map())

  const layout = useMemo(
    () => computeSceneLayout3D(activeCanvas, project.assets),
    [activeCanvas, project.assets]
  )

  const visibleLayerSet = useMemo(
    () => (visibleLayers ? new Set(visibleLayers) : null),
    [visibleLayers]
  )
  const visibleRelationSet = useMemo(
    () => (visibleRelationCategories ? new Set(visibleRelationCategories) : null),
    [visibleRelationCategories]
  )
  const visiblePlates = useMemo(
    () =>
      visibleLayerSet
        ? layout.plates.filter((plate) => visibleLayerSet.has(plate.layer))
        : layout.plates,
    [layout.plates, visibleLayerSet]
  )

  const effectiveMode: PresentationRenderMode =
    renderMode === '3d-sandbox' ? '3d-sandbox' : '3d-layered'
  const drill = useMemo(
    () =>
      drillRun &&
      describeDrill(project, canvasId, drillRun.drill, architectureVariant, drillRun.phase),
    [project, canvasId, drillRun, architectureVariant]
  )
  const basic = architectureVariant === 'basic'
  const bgColor = theme === 'dark' ? '#0f172a' : '#f1f5f9'

  return (
    <div data-arch-webgl-host="true" className="relative h-full w-full overflow-hidden">
      <Canvas
        shadows
        dpr={[1, 2]}
        gl={{ preserveDrawingBuffer: true, antialias: true }}
        camera={{ fov: 42, near: 0.1, far: 300, position: [18, 18, 22] }}
        onPointerMissed={() => onClearSelection?.()}
      >
        <color attach="background" args={[bgColor]} />
        <fog attach="fog" args={[bgColor, 38, 105]} />

        <hemisphereLight
          intensity={theme === 'dark' ? 0.65 : 0.95}
          color={theme === 'dark' ? '#cbd5e1' : '#ffffff'}
          groundColor={theme === 'dark' ? '#1e293b' : '#cbd5e1'}
        />
        <directionalLight
          position={[18, 32, 20]}
          intensity={theme === 'dark' ? 1.15 : 1.35}
          castShadow
          shadow-mapSize-width={1024}
          shadow-mapSize-height={1024}
          shadow-camera-near={1}
          shadow-camera-far={100}
          shadow-camera-left={-28}
          shadow-camera-right={28}
          shadow-camera-top={28}
          shadow-camera-bottom={-28}
          shadow-bias={-0.0005}
        />
        <directionalLight position={[-16, 14, -14]} intensity={0.42} color="#e0f2fe" />

        {/* 纯本地程序化棚拍环境反射，严禁联网预设 */}
        <Environment resolution={256} frames={1}>
          <Lightformer
            form="rect"
            intensity={1.6}
            color="#ffffff"
            scale={[18, 8, 1]}
            position={[0, 14, 0]}
            rotation={[Math.PI / 2, 0, 0]}
          />
          <Lightformer
            form="rect"
            intensity={0.9}
            color="#e2e8f0"
            scale={[14, 6, 1]}
            position={[12, 6, 12]}
            rotation={[0, -Math.PI / 4, 0]}
          />
        </Environment>

        <CameraRig
          ref={ref}
          bounds={layout.bounds}
          renderMode={effectiveMode}
          initialCamera={initialCamera}
          autoRotate={autoRotate}
          autoRotateSpeed={autoRotateSpeed}
          onUserInteract={onUserInteract}
        />

        <LayerPlates
          plates={visiblePlates}
          bounds={layout.bounds}
          renderMode={effectiveMode}
          theme={theme}
          fontRevision={fontRevision}
        />

        {layout.nodes.map((nodeLayout) => {
          const asset = project.assets[nodeLayout.assetId]
          if (!asset) return null
          if (visibleLayerSet && !visibleLayerSet.has(asset.layer)) return null
          const traceState = !traceHighlight
            ? 'idle'
            : traceHighlight.highlightedAssetIds.has(asset.id)
              ? 'highlighted'
              : 'dimmed'
          const ghost = basic && asset.tier === 'ha_addon'
          const warning = drill?.warningAssets.has(asset.id)
          const backup = drill?.backupAssets.has(asset.id)
          const metric = metricAssetIds?.includes(asset.id)
          const signal = warning ? '#e11d48' : backup ? '#0d9488' : metric ? '#2563eb' : undefined
          const glbOverride = customGlbByAssetId?.[asset.id]

          return (
            <ModelAssetSlot
              key={nodeLayout.viewNodeId}
              nodeLayout={nodeLayout}
              asset={asset}
              renderMode={effectiveMode}
              selected={selectedAssetId === asset.id}
              traceState={traceState}
              theme={theme}
              fontRevision={fontRevision}
              livePositionsRef={livePositionsRef}
              executiveMode={executiveMode}
              ghost={ghost}
              drillDimmed={Boolean(drill && !signal)}
              signal={signal}
              signalDelayMs={(drill?.assetDepths.get(asset.id) ?? 0) * 170}
              drillStartedAt={drillRun?.startedAt}
              pulse={drillRun?.phase !== 'result' && Boolean(warning || backup)}
              restoredAt={asset.tier === 'ha_addon' ? restoredAt : undefined}
              customGlbUrl={glbOverride?.url}
              base64Glb={glbOverride?.base64 ?? asset.customGlbBase64}
              onSelect={onSelectAsset}
              onDrillDown={onDrillDown}
            />
          )
        })}

        {activeCanvas?.edges.map((viewEdge) => {
          const relation = project.relations[viewEdge.relationId]
          const srcLayout = layout.nodeById[viewEdge.sourceViewNodeId]
          const dstLayout = layout.nodeById[viewEdge.targetViewNodeId]
          if (!relation || !srcLayout || !dstLayout) return null
          const srcAsset = project.assets[srcLayout.assetId]
          const dstAsset = project.assets[dstLayout.assetId]
          if (
            visibleLayerSet &&
            (!srcAsset ||
              !dstAsset ||
              !visibleLayerSet.has(srcAsset.layer) ||
              !visibleLayerSet.has(dstAsset.layer))
          ) {
            return null
          }
          if (visibleRelationSet && !visibleRelationSet.has(relation.category)) return null
          const traceState = !traceHighlight
            ? 'idle'
            : traceHighlight.highlightedRelationIds.has(relation.id)
              ? 'highlighted'
              : 'dimmed'

          return (
            <FlowingEdge3D
              key={viewEdge.id}
              viewEdge={viewEdge}
              relation={relation}
              sourceLayout={srcLayout}
              targetLayout={dstLayout}
              livePositionsRef={livePositionsRef}
              selected={selectedRelationId === relation.id}
              traceState={traceState}
              theme={theme}
              fontRevision={fontRevision}
              ghost={basic && isHaRelation(project, relation)}
              broken={drill?.brokenRelations.has(relation.id)}
              drillFlow={
                drill?.rerouteRelations.has(relation.id)
                  ? 'reroute'
                  : drill?.warningRelations.has(relation.id)
                    ? 'warning'
                    : undefined
              }
              drillDimmed={Boolean(drill)}
              signalDelayMs={(drill?.relationDepths.get(relation.id) ?? 0) * 170}
              drillStartedAt={drillRun?.startedAt}
              restoredAt={isHaRelation(project, relation) ? restoredAt : undefined}
              onSelect={onSelectRelation}
            />
          )
        })}
      </Canvas>
    </div>
  )
})
