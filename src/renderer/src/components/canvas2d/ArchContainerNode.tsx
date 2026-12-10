import { Handle, NodeResizer, Position, type Node, type NodeProps } from '@xyflow/react'
import { CornerDownRight } from 'lucide-react'
import { memo, useMemo } from 'react'
import { ARCH_LAYER_META, countAssetUsage } from '../../lib/archMeta'
import { useProjectStore } from '../../store/projectStore'
import { useUiStore } from '../../store/uiStore'
import { CONTAINER_MIN_SIZE } from '../../utils/canvasGeometry'
import { computeAssetTrace } from '../../utils/traceGraph'
import type { ArchNodeData } from './ArchAssetNode'

export type ArchContainerFlowNode = Node<ArchNodeData, 'archContainer'>

const handleClass =
  '!z-10 !h-2.5 !w-2.5 !rounded-full !border-[1.5px] !border-white !bg-slate-400 !opacity-0 transition-opacity group-hover:!opacity-100 hover:!bg-blue-600'

function ArchContainerNodeComponent({
  id,
  data,
  selected
}: NodeProps<ArchContainerFlowNode>): React.JSX.Element | null {
  const project = useProjectStore((state) => state.project)
  const beginNodeDrag = useProjectStore((state) => state.beginNodeDrag)
  const resizeViewNode = useProjectStore((state) => state.resizeViewNode)

  const traceAnchorAssetId = useUiStore((state) => state.traceAnchorAssetId)
  const flashViewNodeId = useUiStore((state) => state.flashViewNodeId)

  const asset = project.assets[data.assetId]
  const usageCount = useMemo(
    () => (asset ? countAssetUsage(project, asset.id) : 0),
    [project, asset]
  )

  const traceState = useMemo(() => {
    if (!traceAnchorAssetId || !asset) return 'idle'
    const trace = computeAssetTrace(project, traceAnchorAssetId)
    return trace.highlightedAssetIds.has(asset.id) ? 'highlighted' : 'dimmed'
  }, [traceAnchorAssetId, project, asset])

  const visibleFields = useMemo(() => {
    if (!asset) return []
    const propMap = new Map(asset.properties.map((item) => [item.key, item.value]))
    return asset.visibleKeys.slice(0, 3).map((key) => ({
      key,
      value: propMap.get(key) ?? ''
    }))
  }, [asset])

  if (!asset) return null

  const meta = ARCH_LAYER_META[asset.layer]
  const LayerIcon = meta.icon
  const isFlashing = flashViewNodeId === id

  return (
    <div
      className={`group relative h-full w-full rounded-xl border-2 border-dashed bg-panel/70 text-ink shadow-xs transition-opacity duration-150 ${
        selected || traceState === 'highlighted'
          ? 'border-accent ring-2 ring-accent/20'
          : 'border-slate-300/90 hover:border-slate-400'
      } ${traceState === 'dimmed' ? 'opacity-[0.18]' : 'opacity-100'} ${
        isFlashing ? 'arch-node-flash' : ''
      }`}
    >
      <NodeResizer
        isVisible={Boolean(selected)}
        minWidth={CONTAINER_MIN_SIZE.width}
        minHeight={CONTAINER_MIN_SIZE.height}
        lineClassName="!border-accent"
        handleClassName="!size-2.5 !rounded-sm !border !border-panel !bg-accent"
        onResizeStart={() => beginNodeDrag()}
        onResize={(_event, params) => {
          resizeViewNode(id, {
            x: params.x,
            y: params.y,
            width: params.width,
            height: params.height
          })
        }}
        onResizeEnd={(_event, params) => {
          resizeViewNode(
            id,
            {
              x: params.x,
              y: params.y,
              width: params.width,
              height: params.height
            },
            true
          )
        }}
      />

      <Handle type="source" position={Position.Top} id="top" className={handleClass} />
      <Handle type="source" position={Position.Bottom} id="bottom" className={handleClass} />
      <Handle type="source" position={Position.Left} id="left-t" className={handleClass} />
      <Handle type="source" position={Position.Right} id="right-s" className={handleClass} />

      <div className="relative flex items-center justify-between gap-2 overflow-hidden rounded-t-[10px] border-b border-line/80 bg-workspace/80 px-3.5 py-2 pl-4">
        <div className={`absolute inset-y-0 left-0 w-[3px] ${meta.stripeClass}`} />
        <div className="flex min-w-0 items-center gap-2">
          <span className="grid size-6 shrink-0 place-items-center rounded-md bg-panel text-muted shadow-2xs">
            <LayerIcon size={14} aria-hidden="true" />
          </span>
          <span className="font-display truncate text-[13px] font-semibold">{asset.name}</span>
          {usageCount > 1 && (
            <span
              title={`该资源在当前方案中共出现 ${usageCount} 次`}
              className="shrink-0 rounded bg-panel px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted"
            >
              ×{usageCount}
            </span>
          )}
        </div>

        {visibleFields.length > 0 && (
          <div className="flex min-w-0 items-center gap-1.5 overflow-hidden">
            {visibleFields.map(({ key, value }) => (
              <span
                key={key}
                title={`${key}: ${value || '—'}`}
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
}

export const ArchContainerNode = memo(ArchContainerNodeComponent)
