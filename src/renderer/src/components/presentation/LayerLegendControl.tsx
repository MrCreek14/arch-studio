import { ChevronDown, ChevronUp, Layers } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { ArchLayer, ArchProjectFile } from '../../../../shared/schema'
import { ARCH_LAYERS, ARCH_LAYER_META } from '../../lib/archMeta'

interface LayerLegendControlProps {
  project: ArchProjectFile
  canvasId: string
  visibleLayers: ArchLayer[] | null
  onChangeVisibleLayers: (layers: ArchLayer[] | null) => void
}

export function LayerLegendControl({
  project,
  canvasId,
  visibleLayers,
  onChangeVisibleLayers
}: LayerLegendControlProps): React.JSX.Element | null {
  const [expanded, setExpanded] = useState(false)

  const presentLayers = useMemo(() => {
    const canvas = project.canvases[canvasId]
    if (!canvas) return []
    const counts = new Map<ArchLayer, number>()
    for (const node of canvas.nodes) {
      const layer = project.assets[node.assetId]?.layer
      if (!layer) continue
      counts.set(layer, (counts.get(layer) ?? 0) + 1)
    }
    return ARCH_LAYERS.filter((meta) => (counts.get(meta.layer) ?? 0) > 0).map((meta) => ({
      ...meta,
      count: counts.get(meta.layer) ?? 0
    }))
  }, [canvasId, project.assets, project.canvases])

  if (presentLayers.length <= 1) return null

  const activeSet = new Set(visibleLayers ?? presentLayers.map((item) => item.layer))
  const isFiltered = visibleLayers !== null

  const handleToggleLayer = (layer: ArchLayer): void => {
    const next = new Set(activeSet)
    if (next.has(layer)) {
      if (next.size <= 1) return
      next.delete(layer)
    } else {
      next.add(layer)
    }
    if (next.size >= presentLayers.length) {
      onChangeVisibleLayers(null)
    } else {
      onChangeVisibleLayers(Array.from(next))
    }
  }

  return (
    <div className="pointer-events-auto flex flex-col items-start gap-1.5">
      {expanded && (
        <div className="w-56 rounded-xl border border-line bg-panel/94 p-2.5 text-xs shadow-xl backdrop-blur-md">
          <div className="mb-2 flex items-center justify-between px-1">
            <span className="font-semibold text-ink">架构层级过滤</span>
            {isFiltered && (
              <button
                type="button"
                className="text-[11px] font-medium text-accent hover:underline"
                onClick={() => onChangeVisibleLayers(null)}
              >
                全部显示
              </button>
            )}
          </div>
          <ul className="space-y-1">
            {presentLayers.map((meta) => {
              const visible = activeSet.has(meta.layer)
              const isolated = visibleLayers?.length === 1 && visibleLayers[0] === meta.layer
              return (
                <li
                  key={meta.layer}
                  className={`flex items-center justify-between gap-1.5 rounded-lg px-2 py-1 transition-colors ${
                    visible ? 'bg-workspace/70 text-ink' : 'text-muted opacity-55'
                  }`}
                >
                  <button
                    type="button"
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    onClick={() => handleToggleLayer(meta.layer)}
                  >
                    <span className={`size-2 shrink-0 rounded-full ${meta.dotClass}`} />
                    <span className="truncate font-medium">{meta.shortLabel}</span>
                    <span className="font-mono text-[10px] text-muted">{meta.count}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeVisibleLayers(isolated ? null : [meta.layer])}
                    className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                      isolated ? 'bg-accent text-white' : 'bg-panel text-muted hover:text-accent'
                    }`}
                  >
                    {isolated ? '恢复' : '仅看'}
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      )}

      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium shadow-md backdrop-blur-md transition-colors ${
          isFiltered
            ? 'border-accent/50 bg-accent-soft text-accent'
            : 'border-line bg-panel/90 text-ink hover:border-accent hover:text-accent'
        }`}
      >
        <Layers size={13} aria-hidden="true" />
        <span>
          {isFiltered && visibleLayers
            ? `已过滤 ${visibleLayers.map((l) => ARCH_LAYER_META[l].shortLabel).join('/')}`
            : '层级图例'}
        </span>
        {expanded ? <ChevronDown size={12} /> : <ChevronUp size={12} />}
      </button>
    </div>
  )
}
