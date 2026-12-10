import { Handle, Position, type Node, type NodeProps } from '@xyflow/react'
import { CornerDownRight } from 'lucide-react'
import { memo, useMemo } from 'react'
import { ARCH_LAYER_META, countAssetUsage } from '../../lib/archMeta'
import { useProjectStore } from '../../store/projectStore'
import { useUiStore } from '../../store/uiStore'
import { computeAssetTrace } from '../../utils/traceGraph'

export type ArchNodeData = {
  assetId: string
}

export type ArchFlowNode = Node<ArchNodeData, 'archAsset'>

const handleClass =
  '!z-10 !h-2.5 !w-2.5 !rounded-full !border-[1.5px] !border-white !bg-slate-400 !opacity-0 transition-opacity group-hover:!opacity-100 hover:!bg-blue-600'

function ArchAssetNodeComponent({
  id,
  data,
  selected
}: NodeProps<ArchFlowNode>): React.JSX.Element | null {
  const project = useProjectStore((state) => state.project)
  const asset = project.assets[data.assetId]
  const traceAnchorAssetId = useUiStore((state) => state.traceAnchorAssetId)
  const flashViewNodeId = useUiStore((state) => state.flashViewNodeId)
  const cardDensity = useUiStore((state) => state.cardDensity)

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
    if (!asset || cardDensity === 'compact') return []
    if (cardDensity === 'detailed') {
      return asset.properties
        .filter((item) => item.key.trim() && item.value.trim())
        .slice(0, 8)
        .map((item) => ({ key: item.key, value: item.value }))
    }
    const propMap = new Map(asset.properties.map((item) => [item.key, item.value]))
    return asset.visibleKeys.slice(0, 3).map((key) => ({
      key,
      value: propMap.get(key) ?? ''
    }))
  }, [asset, cardDensity])

  if (!asset) return null

  const meta = ARCH_LAYER_META[asset.layer]
  const LayerIcon = meta.icon
  const isFlashing = flashViewNodeId === id

  return (
    <div
      className={`group relative w-[232px] rounded-lg border bg-panel text-ink shadow-sm transition-all duration-150 ${
        selected || traceState === 'highlighted'
          ? 'border-accent ring-2 ring-accent/25 shadow-md'
          : 'border-line hover:border-slate-300 hover:shadow'
      } ${traceState === 'dimmed' ? 'opacity-[0.18]' : 'opacity-100'} ${
        isFlashing ? 'arch-node-flash' : ''
      }`}
    >
      <Handle type="source" position={Position.Top} id="top" className={handleClass} />
      <Handle type="source" position={Position.Bottom} id="bottom" className={handleClass} />
      <Handle type="source" position={Position.Left} id="left-t" className={handleClass} />
      <Handle type="source" position={Position.Right} id="right-s" className={handleClass} />

      <div className="relative overflow-hidden rounded-[7px]">
        <div
          className={`absolute inset-y-0 left-0 w-[3px] ${asset.tagColor ? '' : meta.stripeClass}`}
          style={asset.tagColor ? { backgroundColor: asset.tagColor } : undefined}
        />

        <div className={cardDensity === 'compact' ? 'px-3 py-2 pl-3.5' : 'px-3.5 py-2.5 pl-4'}>
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="grid size-6 shrink-0 place-items-center rounded-md bg-workspace text-muted">
                <LayerIcon size={14} aria-hidden="true" />
              </span>
              <span className="font-display truncate text-[13px] font-semibold leading-5">
                {asset.name}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {asset.tagLabel && (
                <span
                  style={{
                    color: asset.tagColor ?? '#2563eb',
                    borderColor: `${asset.tagColor ?? '#2563eb'}55`,
                    backgroundColor: `${asset.tagColor ?? '#2563eb'}14`
                  }}
                  className="rounded border px-1.5 py-0.5 text-[10px] font-medium leading-none"
                >
                  {asset.tagLabel}
                </span>
              )}
              {usageCount > 1 && (
                <span
                  title={`该资源在当前方案中共出现 ${usageCount} 次`}
                  className="rounded bg-workspace px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted"
                >
                  ×{usageCount}
                </span>
              )}
            </div>
          </div>

          {cardDensity !== 'compact' && asset.summary && (
            <p className="mt-1 line-clamp-2 text-[11px] leading-4 text-muted">{asset.summary}</p>
          )}

          {cardDensity === 'detailed' && asset.businessSummary && (
            <p className="mt-1 rounded bg-workspace/70 px-2 py-1 text-[10.5px] leading-4 text-ink">
              {asset.businessSummary}
            </p>
          )}

          {visibleFields.length > 0 && (
            <dl className="mt-2 space-y-1 border-t border-line/70 pt-2">
              {visibleFields.map(({ key, value }) => (
                <div key={key} className="flex items-baseline justify-between gap-2 text-[11px]">
                  <dt className="shrink-0 text-muted">{key}</dt>
                  <dd
                    className="min-w-0 truncate font-mono text-[11px] text-ink"
                    title={value || '—'}
                  >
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
}

export const ArchAssetNode = memo(ArchAssetNodeComponent)
