import { BaseEdge, EdgeLabelRenderer, useReactFlow, type Edge, type EdgeProps } from '@xyflow/react'
import { memo, useMemo } from 'react'
import { RELATION_CATEGORY_META } from '../../lib/archMeta'
import { useProjectStore } from '../../store/projectStore'
import { useUiStore } from '../../store/uiStore'
import { computeRoutedEdgePath, getRelationRouteType } from '../../utils/edgeRouting'
import { computeAssetTrace } from '../../utils/traceGraph'

export type ArchEdgeData = {
  relationId: string
}

export type ArchFlowEdge = Edge<ArchEdgeData, 'archRelation'>

function ArchRelationEdgeComponent({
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
}: EdgeProps<ArchFlowEdge>): React.JSX.Element | null {
  const { screenToFlowPosition } = useReactFlow()
  const project = useProjectStore((state) => state.project)
  const activeCanvasId = useProjectStore((state) => state.activeCanvasId)
  const updateRelation = useProjectStore((state) => state.updateRelation)
  const traceAnchorAssetId = useUiStore((state) => state.traceAnchorAssetId)
  const selectEdge = useUiStore((state) => state.selectEdge)

  const relation = data?.relationId ? project.relations[data.relationId] : undefined

  const parallelInfo = useMemo(() => {
    const canvas = project.canvases[activeCanvasId]
    if (!canvas) return { index: 0, total: 1 }
    const siblings = canvas.edges.filter(
      (edge) =>
        (edge.sourceViewNodeId === source && edge.targetViewNodeId === target) ||
        (edge.sourceViewNodeId === target && edge.targetViewNodeId === source)
    )
    const idx = siblings.findIndex((edge) => edge.id === id)
    return {
      index: idx >= 0 ? idx : 0,
      total: Math.max(1, siblings.length)
    }
  }, [activeCanvasId, id, project.canvases, source, target])

  const traceState = useMemo(() => {
    if (!traceAnchorAssetId || !relation) return 'idle'
    const trace = computeAssetTrace(project, traceAnchorAssetId)
    return trace.highlightedRelationIds.has(relation.id) ? 'highlighted' : 'dimmed'
  }, [traceAnchorAssetId, project, relation])

  const parallelOffset =
    parallelInfo.total > 1 ? (parallelInfo.index - (parallelInfo.total - 1) / 2) * 26 : 0

  const routeType = getRelationRouteType(relation?.routeType)
  const [edgePath, labelX, labelY] = computeRoutedEdgePath({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
    routeType,
    parallelOffset,
    controlOffset: relation?.controlOffset
  })

  if (!relation) return null

  const showControl = selected && routeType !== 'straight'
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

  const endMarkerId = `arch-arrow-end-${id}`
  const startMarkerId = `arch-arrow-start-${id}`

  const handleControlDrag = (downEvent: React.PointerEvent<HTMLButtonElement>): void => {
    downEvent.stopPropagation()
    downEvent.preventDefault()
    const baseMidX = (sourceX + targetX) / 2
    const baseMidY = (sourceY + targetY) / 2

    const onMove = (moveEvent: PointerEvent): void => {
      const flowPt = screenToFlowPosition({ x: moveEvent.clientX, y: moveEvent.clientY })
      updateRelation(
        relation.id,
        {
          controlOffset: {
            x: Math.round(flowPt.x - baseMidX),
            y: Math.round(flowPt.y - baseMidY)
          }
        },
        { recordHistory: false }
      )
    }

    const onUp = (upEvent: PointerEvent): void => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      const flowPt = screenToFlowPosition({ x: upEvent.clientX, y: upEvent.clientY })
      updateRelation(relation.id, {
        controlOffset: {
          x: Math.round(flowPt.x - baseMidX),
          y: Math.round(flowPt.y - baseMidY)
        }
      })
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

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

      {(relation.shortLabel || showControl) && (
        <EdgeLabelRenderer>
          <div
            style={{
              transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
              pointerEvents: 'all',
              zIndex: selected ? 2000 : undefined
            }}
            className="nodrag nopan absolute flex items-center gap-1"
          >
            {relation.shortLabel && (
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation()
                  selectEdge(id, relation.id)
                }}
                className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-medium shadow-2xs transition-all duration-150 ${
                  selected || traceState === 'highlighted'
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-line bg-panel text-ink hover:border-accent'
                } ${traceState === 'dimmed' ? 'opacity-[0.18]' : 'opacity-100'}`}
              >
                {relation.shortLabel}
              </button>
            )}
            {showControl && (
              <button
                type="button"
                title="拖拽调整连线拐点弯曲度"
                aria-label="调整连线拐点"
                onPointerDown={handleControlDrag}
                className="size-3.5 cursor-grab rounded-full border-2 border-white bg-accent shadow active:cursor-grabbing"
              />
            )}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  )
}

export const ArchRelationEdge = memo(ArchRelationEdgeComponent)
