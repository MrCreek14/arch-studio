import {
  Background,
  BackgroundVariant,
  BaseEdge,
  ConnectionMode,
  Controls,
  EdgeLabelRenderer,
  Handle,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps
} from '@xyflow/react'
import { CornerDownRight, Shield, StickyNote } from 'lucide-react'
import {
  createContext,
  forwardRef,
  memo,
  useContext,
  useEffect,
  useImperativeHandle,
  useMemo
} from 'react'
import type {
  ArchLayer,
  ArchProjectFile,
  CanvasAnnotation,
  RelationCategory
} from '../../../../shared/schema'
import { ARCH_LAYER_META, countAssetUsage, RELATION_CATEGORY_META } from '../../lib/archMeta'
import {
  getNodeAbsolutePosition,
  getNodeDepth,
  getNodeSize,
  sortViewNodesParentsFirst
} from '../../utils/canvasGeometry'
import { computeRoutedEdgePath, getRelationRouteType } from '../../utils/edgeRouting'
import type { AssetTraceResult } from '../../utils/traceGraph'

interface ReadonlyCtxValue {
  project: ArchProjectFile
  canvasId: string
  traceHighlight: AssetTraceResult | null
  onSelectRelation: (relationId: string) => void
}

const ReadonlyCtx = createContext<ReadonlyCtxValue | null>(null)

type RoNodeData = { assetId: string }
type RoAnnData = { annotation: CanvasAnnotation }
type RoAssetNode = Node<RoNodeData, 'roAsset'>
type RoContainerNode = Node<RoNodeData, 'roContainer'>
type RoZoneNode = Node<RoAnnData, 'roZone'>
type RoNoteNode = Node<RoAnnData, 'roNote'>
type RoAnyNode = RoAssetNode | RoContainerNode | RoZoneNode | RoNoteNode
type RoEdge = Edge<{ relationId: string }, 'roRelation'>

const RoAssetNodeComp = memo(function RoAssetNodeComp({
  data,
  selected
}: NodeProps<RoAssetNode>): React.JSX.Element | null {
  const ctx = useContext(ReadonlyCtx)
  const asset = ctx?.project.assets[data.assetId]
  if (!ctx || !asset) return null

  const meta = ARCH_LAYER_META[asset.layer]
  const LayerIcon = meta.icon
  const usageCount = countAssetUsage(ctx.project, asset.id)
  const traceState = !ctx.traceHighlight
    ? 'idle'
    : ctx.traceHighlight.highlightedAssetIds.has(asset.id)
      ? 'highlighted'
      : 'dimmed'

  const propMap = new Map(asset.properties.map((item) => [item.key, item.value]))
  const visibleFields = asset.visibleKeys.slice(0, 3).map((key) => ({
    key,
    value: propMap.get(key) ?? ''
  }))

  return (
    <div
      className={`relative w-[232px] rounded-lg border bg-panel text-ink shadow-sm transition-all duration-150 ${
        selected || traceState === 'highlighted'
          ? 'border-accent ring-2 ring-accent/25 shadow-md'
          : 'border-line'
      } ${traceState === 'dimmed' ? 'opacity-[0.18]' : 'opacity-100'}`}
    >
      <Handle
        type="source"
        position={Position.Top}
        id="top"
        className="!pointer-events-none !opacity-0"
      />
      <Handle
        type="source"
        position={Position.Bottom}
        id="bottom"
        className="!pointer-events-none !opacity-0"
      />
      <Handle
        type="source"
        position={Position.Left}
        id="left-t"
        className="!pointer-events-none !opacity-0"
      />
      <Handle
        type="source"
        position={Position.Right}
        id="right-s"
        className="!pointer-events-none !opacity-0"
      />

      <div className="relative overflow-hidden rounded-[7px]">
        <div className={`absolute inset-y-0 left-0 w-[3px] ${meta.stripeClass}`} />

        <div className="px-3.5 py-2.5 pl-4">
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="grid size-6 shrink-0 place-items-center rounded-md bg-workspace text-muted">
                <LayerIcon size={14} aria-hidden="true" />
              </span>
              <span className="truncate text-[13px] font-semibold leading-5">{asset.name}</span>
            </div>
            {usageCount > 1 && (
              <span className="shrink-0 rounded bg-workspace px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted">
                ×{usageCount}
              </span>
            )}
          </div>

          {asset.summary && (
            <p className="mt-1 line-clamp-2 text-[11px] leading-4 text-muted">{asset.summary}</p>
          )}

          {visibleFields.length > 0 && (
            <dl className="mt-2 space-y-1 border-t border-line/70 pt-2">
              {visibleFields.map(({ key, value }) => (
                <div key={key} className="flex items-baseline justify-between gap-2 text-[11px]">
                  <dt className="shrink-0 text-muted">{key}</dt>
                  <dd className="min-w-0 truncate font-mono text-[11px] text-ink">
                    {value || '—'}
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </div>

        {asset.childCanvasId && (
          <span title="双击进入内部子画布" className="absolute bottom-1.5 right-1.5 text-muted/80">
            <CornerDownRight size={12} aria-hidden="true" />
          </span>
        )}
      </div>
    </div>
  )
})

const RoContainerNodeComp = memo(function RoContainerNodeComp({
  data,
  selected
}: NodeProps<RoContainerNode>): React.JSX.Element | null {
  const ctx = useContext(ReadonlyCtx)
  const asset = ctx?.project.assets[data.assetId]
  if (!ctx || !asset) return null

  const meta = ARCH_LAYER_META[asset.layer]
  const LayerIcon = meta.icon
  const usageCount = countAssetUsage(ctx.project, asset.id)
  const traceState = !ctx.traceHighlight
    ? 'idle'
    : ctx.traceHighlight.highlightedAssetIds.has(asset.id)
      ? 'highlighted'
      : 'dimmed'

  const propMap = new Map(asset.properties.map((item) => [item.key, item.value]))
  const visibleFields = asset.visibleKeys.slice(0, 3).map((key) => ({
    key,
    value: propMap.get(key) ?? ''
  }))

  return (
    <div
      className={`relative h-full w-full rounded-xl border-2 border-dashed bg-panel/70 text-ink shadow-xs transition-opacity duration-150 ${
        selected || traceState === 'highlighted'
          ? 'border-accent ring-2 ring-accent/20'
          : 'border-slate-300/90'
      } ${traceState === 'dimmed' ? 'opacity-[0.18]' : 'opacity-100'}`}
    >
      <Handle type="source" position={Position.Top} id="top" className="!opacity-0" />
      <Handle type="source" position={Position.Bottom} id="bottom" className="!opacity-0" />
      <Handle type="source" position={Position.Left} id="left-t" className="!opacity-0" />
      <Handle type="source" position={Position.Right} id="right-s" className="!opacity-0" />

      <div className="relative flex items-center justify-between gap-2 overflow-hidden rounded-t-[10px] border-b border-line/80 bg-workspace/80 px-3.5 py-2 pl-4">
        <div className={`absolute inset-y-0 left-0 w-[3px] ${meta.stripeClass}`} />
        <div className="flex min-w-0 items-center gap-2">
          <span className="grid size-6 shrink-0 place-items-center rounded-md bg-panel text-muted shadow-2xs">
            <LayerIcon size={14} aria-hidden="true" />
          </span>
          <span className="truncate text-[13px] font-semibold">{asset.name}</span>
          {usageCount > 1 && (
            <span className="shrink-0 rounded bg-panel px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted">
              ×{usageCount}
            </span>
          )}
        </div>
        {visibleFields.length > 0 && (
          <div className="flex min-w-0 items-center gap-1.5 overflow-hidden">
            {visibleFields.map(({ key, value }) => (
              <span
                key={key}
                className="inline-flex max-w-[140px] items-center gap-1 truncate rounded border border-line bg-panel px-1.5 py-0.5 text-[10px]"
              >
                <span className="text-muted">{key}</span>
                <span className="truncate font-mono text-ink">{value || '—'}</span>
              </span>
            ))}
          </div>
        )}
      </div>

      {asset.childCanvasId && (
        <span title="双击进入内部子画布" className="absolute bottom-2 right-2 text-muted/80">
          <CornerDownRight size={13} aria-hidden="true" />
        </span>
      )}
    </div>
  )
})

const RoZoneNodeComp = memo(function RoZoneNodeComp({
  data
}: NodeProps<RoZoneNode>): React.JSX.Element {
  const ann = data.annotation
  const color = ann.color ?? '#2563eb'
  return (
    <div
      style={{ borderColor: `${color}80`, backgroundColor: `${color}0d` }}
      className="h-full w-full rounded-2xl border-2 border-dashed px-3 py-2"
    >
      <div className="flex items-center gap-1.5">
        <span
          style={{ backgroundColor: `${color}22`, color }}
          className="grid size-5 shrink-0 place-items-center rounded"
        >
          <Shield size={12} aria-hidden="true" />
        </span>
        <span className="truncate text-xs font-semibold text-ink">{ann.title}</span>
      </div>
    </div>
  )
})

const RoNoteNodeComp = memo(function RoNoteNodeComp({
  data
}: NodeProps<RoNoteNode>): React.JSX.Element {
  const ann = data.annotation
  const color = ann.color ?? '#d97706'
  return (
    <div
      style={{ borderColor: `${color}66`, backgroundColor: `${color}12` }}
      className="flex h-full w-full flex-col rounded-xl border bg-panel/95 shadow-sm"
    >
      <div className="flex items-center gap-1.5 border-b border-line/60 px-2.5 py-1.5">
        <StickyNote size={12} style={{ color }} className="shrink-0" aria-hidden="true" />
        <span className="truncate text-[11px] font-semibold text-ink">{ann.title}</span>
      </div>
      {ann.content && (
        <div className="min-h-0 flex-1 overflow-auto whitespace-pre-wrap p-2.5 text-[11px] leading-4 text-ink">
          {ann.content}
        </div>
      )}
    </div>
  )
})

const RoEdgeComp = memo(function RoEdgeComp({
  id,
  source,
  target,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
  selected
}: EdgeProps<RoEdge>): React.JSX.Element | null {
  const ctx = useContext(ReadonlyCtx)
  const relation = data?.relationId ? ctx?.project.relations[data.relationId] : undefined

  const parallelInfo = useMemo(() => {
    const canvas = ctx?.project.canvases[ctx.canvasId]
    if (!canvas) return { index: 0, total: 1 }
    const siblings = canvas.edges.filter(
      (edge) =>
        (edge.sourceViewNodeId === source && edge.targetViewNodeId === target) ||
        (edge.sourceViewNodeId === target && edge.targetViewNodeId === source)
    )
    const idx = siblings.findIndex((edge) => edge.id === id)
    return { index: idx >= 0 ? idx : 0, total: Math.max(1, siblings.length) }
  }, [ctx, id, source, target])

  if (!ctx || !relation) return null

  const traceState = !ctx.traceHighlight
    ? 'idle'
    : ctx.traceHighlight.highlightedRelationIds.has(relation.id)
      ? 'highlighted'
      : 'dimmed'

  const parallelOffset =
    parallelInfo.total > 1 ? (parallelInfo.index - (parallelInfo.total - 1) / 2) * 26 : 0
  const [edgePath, labelX, labelY] = computeRoutedEdgePath({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
    routeType: getRelationRouteType(relation.routeType),
    parallelOffset,
    controlOffset: relation.controlOffset
  })

  const meta = RELATION_CATEGORY_META[relation.category]
  const strokeColor = selected ? '#2563eb' : (relation.color ?? meta.defaultColor)
  const strokeDasharray =
    traceState === 'highlighted'
      ? undefined
      : relation.lineStyle === 'dashed'
        ? '6 4'
        : relation.lineStyle === 'dotted'
          ? '2 4'
          : undefined

  const endMarkerId = `ro-end-${id}`
  const startMarkerId = `ro-start-${id}`

  return (
    <>
      <defs>
        <marker
          id={endMarkerId}
          viewBox="0 0 10 10"
          refX="8.5"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
        >
          <path d="M 1 1.5 L 9 5 L 1 8.5 z" fill={strokeColor} />
        </marker>
        {relation.direction === 'bidirectional' && (
          <marker
            id={startMarkerId}
            viewBox="0 0 10 10"
            refX="1.5"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto"
          >
            <path d="M 9 1.5 L 1 5 L 9 8.5 z" fill={strokeColor} />
          </marker>
        )}
      </defs>

      <BaseEdge
        id={id}
        path={edgePath}
        markerEnd={`url(#${endMarkerId})`}
        markerStart={relation.direction === 'bidirectional' ? `url(#${startMarkerId})` : undefined}
        className={`${traceState === 'highlighted' ? 'arch-edge-flow' : ''} ${
          traceState === 'dimmed' ? 'opacity-[0.18]' : 'opacity-100'
        } transition-opacity duration-150`}
        style={{
          stroke: strokeColor,
          strokeWidth: selected || traceState === 'highlighted' ? 2.4 : 1.7,
          strokeDasharray
        }}
      />

      {relation.shortLabel && (
        <EdgeLabelRenderer>
          <button
            type="button"
            style={{
              transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
              pointerEvents: 'all'
            }}
            onClick={(event) => {
              event.stopPropagation()
              ctx.onSelectRelation(relation.id)
            }}
            className={`nodrag nopan absolute rounded-full border px-2 py-0.5 font-mono text-[10px] font-medium shadow-2xs transition-all duration-150 ${
              selected || traceState === 'highlighted'
                ? 'border-accent bg-accent-soft text-accent'
                : 'border-line bg-panel text-ink hover:border-accent'
            } ${traceState === 'dimmed' ? 'opacity-[0.18]' : 'opacity-100'}`}
          >
            {relation.shortLabel}
          </button>
        </EdgeLabelRenderer>
      )}
    </>
  )
})

const nodeTypes = {
  roAsset: RoAssetNodeComp,
  roContainer: RoContainerNodeComp,
  roZone: RoZoneNodeComp,
  roNote: RoNoteNodeComp
}

const edgeTypes = {
  roRelation: RoEdgeComp
}

export interface ReadonlyCanvas2DHandle {
  getViewport: () => { x: number; y: number; zoom: number }
  setViewport: (vp: { x: number; y: number; zoom: number }) => void
  fitView: (duration?: number) => Promise<boolean>
  focusAsset: (assetId: string, duration?: number) => Promise<void>
}

export interface ReadonlyCanvas2DProps {
  project: ArchProjectFile
  canvasId: string
  selectedAssetId?: string | null
  selectedRelationId?: string | null
  traceHighlight?: AssetTraceResult | null
  visibleLayers?: ArchLayer[] | null
  visibleRelationCategories?: RelationCategory[] | null
  initialViewport?: { x: number; y: number; zoom: number }
  onSelectAsset?: (assetId: string) => void
  onSelectRelation?: (relationId: string) => void
  onClearSelection?: () => void
  onDrillDown?: (assetId: string) => void
}

const ReadonlyCanvasInner = forwardRef<ReadonlyCanvas2DHandle, ReadonlyCanvas2DProps>(
  function ReadonlyCanvasInner(
    {
      project,
      canvasId,
      selectedAssetId = null,
      selectedRelationId = null,
      traceHighlight = null,
      visibleLayers = null,
      visibleRelationCategories = null,
      initialViewport,
      onSelectAsset,
      onSelectRelation,
      onClearSelection,
      onDrillDown
    },
    ref
  ) {
    const { getViewport, setViewport, fitView, setCenter } = useReactFlow<RoAnyNode, RoEdge>()
    const activeCanvas = project.canvases[canvasId]

    const visibleLayerSet = useMemo(
      () => (visibleLayers ? new Set(visibleLayers) : null),
      [visibleLayers]
    )
    const visibleRelationSet = useMemo(
      () => (visibleRelationCategories ? new Set(visibleRelationCategories) : null),
      [visibleRelationCategories]
    )

    const orderedViewNodes = useMemo(() => {
      if (!activeCanvas) return []
      return sortViewNodesParentsFirst(activeCanvas.nodes, project.assets)
    }, [activeCanvas, project.assets])

    const visibleNodeIds = useMemo(() => {
      const set = new Set<string>()
      for (const viewNode of orderedViewNodes) {
        const asset = project.assets[viewNode.assetId]
        if (!asset) continue
        if (!visibleLayerSet || visibleLayerSet.has(asset.layer)) {
          set.add(viewNode.id)
        }
      }
      return set
    }, [orderedViewNodes, project.assets, visibleLayerSet])

    const nodes = useMemo<RoAnyNode[]>(() => {
      const nodeMap = new Map(orderedViewNodes.map((item) => [item.id, item]))
      const assetNodes: RoAnyNode[] = orderedViewNodes
        .filter((viewNode) => visibleNodeIds.has(viewNode.id))
        .map((viewNode) => {
          const asset = project.assets[viewNode.assetId]
          const isContainer = Boolean(asset?.isContainer)
          const depth = getNodeDepth(viewNode.id, nodeMap)
          const size = getNodeSize(viewNode, asset)
          const validParentId =
            viewNode.parentViewNodeId && visibleNodeIds.has(viewNode.parentViewNodeId)
              ? viewNode.parentViewNodeId
              : undefined
          const abs =
            viewNode.parentViewNodeId && !validParentId
              ? getNodeAbsolutePosition(viewNode.id, nodeMap)
              : viewNode.position
          if (isContainer) {
            return {
              id: viewNode.id,
              type: 'roContainer',
              position: abs,
              parentId: validParentId,
              style: { width: size.width, height: size.height },
              zIndex: depth * 2,
              data: { assetId: viewNode.assetId },
              selected: viewNode.assetId === selectedAssetId
            }
          }
          return {
            id: viewNode.id,
            type: 'roAsset',
            position: abs,
            parentId: validParentId,
            zIndex: 10 + depth * 2,
            data: { assetId: viewNode.assetId },
            selected: viewNode.assetId === selectedAssetId
          }
        })

      const annotationNodes: RoAnyNode[] = (activeCanvas?.annotations ?? []).map((ann) => ({
        id: `ann-${ann.id}`,
        type: ann.kind === 'zone' ? 'roZone' : 'roNote',
        position: ann.position,
        style: { width: ann.size.width, height: ann.size.height },
        zIndex: ann.kind === 'zone' ? -10 : 40,
        selectable: false,
        data: { annotation: ann }
      }))

      return [
        ...annotationNodes.filter((n) => n.type === 'roZone'),
        ...assetNodes,
        ...annotationNodes.filter((n) => n.type === 'roNote')
      ]
    }, [
      activeCanvas?.annotations,
      orderedViewNodes,
      project.assets,
      selectedAssetId,
      visibleNodeIds
    ])

    const edges = useMemo<RoEdge[]>(() => {
      if (!activeCanvas) return []
      return activeCanvas.edges
        .filter((e) => {
          const rel = project.relations[e.relationId]
          if (!rel) return false
          if (!visibleNodeIds.has(e.sourceViewNodeId) || !visibleNodeIds.has(e.targetViewNodeId)) {
            return false
          }
          if (visibleRelationSet && !visibleRelationSet.has(rel.category)) return false
          return true
        })
        .map((e) => ({
          id: e.id,
          type: 'roRelation',
          source: e.sourceViewNodeId,
          target: e.targetViewNodeId,
          sourceHandle: e.sourceHandle ?? 'bottom',
          targetHandle: e.targetHandle ?? 'top',
          data: { relationId: e.relationId },
          selected: e.relationId === selectedRelationId
        }))
    }, [activeCanvas, project.relations, selectedRelationId, visibleNodeIds, visibleRelationSet])

    useEffect(() => {
      if (initialViewport) {
        void setViewport(initialViewport, { duration: 240 })
        return
      }
      const timer = window.setTimeout(() => {
        void fitView({ padding: 0.16, duration: 220 })
      }, 60)
      return () => window.clearTimeout(timer)
    }, [canvasId, initialViewport, fitView, setViewport])

    useImperativeHandle(ref, () => ({
      getViewport: () => getViewport(),
      setViewport: (vp) => {
        void setViewport(vp, { duration: 260 })
      },
      fitView: (duration = 260) => fitView({ padding: 0.16, duration }),
      focusAsset: async (assetId, duration = 280) => {
        if (!activeCanvas) return
        const target = activeCanvas.nodes.find((n) => n.assetId === assetId)
        if (!target) return
        const nodeMap = new Map(activeCanvas.nodes.map((n) => [n.id, n]))
        const abs = getNodeAbsolutePosition(target.id, nodeMap)
        const size = getNodeSize(target, project.assets[target.assetId])
        await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()))
        await setCenter(abs.x + size.width / 2, abs.y + size.height / 2, { zoom: 1, duration })
      }
    }))

    const ctxValue = useMemo<ReadonlyCtxValue>(
      () => ({
        project,
        canvasId,
        traceHighlight,
        onSelectRelation: (relationId) => onSelectRelation?.(relationId)
      }),
      [project, canvasId, traceHighlight, onSelectRelation]
    )

    return (
      <ReadonlyCtx.Provider value={ctxValue}>
        <div className="canvas h-full w-full">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            connectionMode={ConnectionMode.Loose}
            nodesDraggable={false}
            nodesConnectable={false}
            elementsSelectable
            deleteKeyCode={null}
            fitView={false}
            onNodeClick={(_e, node) => {
              if ('assetId' in node.data) onSelectAsset?.(node.data.assetId)
            }}
            onNodeDoubleClick={(_e, node) => {
              if ('assetId' in node.data && project.assets[node.data.assetId]?.childCanvasId) {
                onDrillDown?.(node.data.assetId)
              }
            }}
            onEdgeClick={(_e, edge) => {
              if (edge.data?.relationId) {
                onSelectRelation?.(edge.data.relationId)
              }
            }}
            onPaneClick={() => onClearSelection?.()}
            proOptions={{ hideAttribution: true }}
          >
            <Background
              variant={BackgroundVariant.Dots}
              gap={24}
              size={1}
              color="var(--grid-dot)"
            />
            <Controls showInteractive={false} position="bottom-left" />
          </ReactFlow>
        </div>
      </ReadonlyCtx.Provider>
    )
  }
)

export const ReadonlyCanvas2D = forwardRef<ReadonlyCanvas2DHandle, ReadonlyCanvas2DProps>(
  function ReadonlyCanvas2D(props, ref) {
    return (
      <ReactFlowProvider>
        <ReadonlyCanvasInner {...props} ref={ref} />
      </ReactFlowProvider>
    )
  }
)
