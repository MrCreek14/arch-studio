import { useReactFlow } from '@xyflow/react'
import { ArrowRight, GitCommitHorizontal, Search, X } from 'lucide-react'
import { Fragment, useMemo, useState, type ReactNode } from 'react'
import { ARCH_LAYER_META, RELATION_CATEGORY_META } from '../../lib/archMeta'
import { useProjectStore } from '../../store/projectStore'
import { useUiStore } from '../../store/uiStore'
import { findCanvasPath } from '../../utils/canvasGeometry'

function renderHighlighted(text: string, rawQuery: string): ReactNode {
  const q = rawQuery.trim()
  if (!q) return text
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const regex = new RegExp(`(${escaped})`, 'gi')
  const parts = text.split(regex)
  if (parts.length <= 1) return text
  return parts.map((part, idx) =>
    idx % 2 === 1 ? (
      <mark key={idx} className="rounded bg-amber-200/80 px-0.5 text-ink">
        {part}
      </mark>
    ) : (
      <Fragment key={idx}>{part}</Fragment>
    )
  )
}

interface SearchHit {
  id: string
  kind: 'asset' | 'relation'
  title: string
  subtitle: string
  matchSnippet?: string
  canvasId?: string
  canvasName: string
  assetId?: string
  viewEdgeId?: string
  relationId?: string
}

export function GlobalSearchPalette(): React.JSX.Element | null {
  const open = useUiStore((state) => state.searchPaletteOpen)
  const close = useUiStore((state) => state.closeSearchPalette)
  const jumpToCanvasPath = useUiStore((state) => state.jumpToCanvasPath)
  const requestFocus = useUiStore((state) => state.requestFocus)
  const requestFocusEdge = useUiStore((state) => state.requestFocusEdge)

  const project = useProjectStore((state) => state.project)
  const activeCanvasId = useProjectStore((state) => state.activeCanvasId)
  const setCanvasViewport = useProjectStore((state) => state.setCanvasViewport)
  const { getViewport } = useReactFlow()

  const [query, setQuery] = useState('')
  const [selectedIndex, setSelectedIndex] = useState(0)

  const hits = useMemo<SearchHit[]>(() => {
    const q = query.trim().toLowerCase()
    const results: SearchHit[] = []

    const findCanvasForAsset = (assetId: string): { id?: string; name: string } => {
      const current = project.canvases[activeCanvasId]
      if (current?.nodes.some((n) => n.assetId === assetId)) {
        return { id: current.id, name: current.name }
      }
      for (const c of Object.values(project.canvases)) {
        if (c.nodes.some((n) => n.assetId === assetId)) {
          return { id: c.id, name: c.name }
        }
      }
      return { name: '未放置到画布' }
    }

    for (const asset of Object.values(project.assets)) {
      const matchedProp = q
        ? asset.properties.find(
            (prop) => prop.key.toLowerCase().includes(q) || prop.value.toLowerCase().includes(q)
          )
        : asset.properties[0]

      const matched =
        !q ||
        asset.name.toLowerCase().includes(q) ||
        asset.summary.toLowerCase().includes(q) ||
        Boolean(matchedProp)

      if (!matched) continue
      const loc = findCanvasForAsset(asset.id)
      results.push({
        id: `asset:${asset.id}`,
        kind: 'asset',
        title: asset.name,
        subtitle: ARCH_LAYER_META[asset.layer].label,
        matchSnippet: matchedProp ? `${matchedProp.key}: ${matchedProp.value}` : asset.summary,
        canvasId: loc.id,
        canvasName: loc.name,
        assetId: asset.id
      })
    }

    for (const rel of Object.values(project.relations)) {
      const srcName = project.assets[rel.sourceAssetId]?.name ?? rel.sourceAssetId
      const dstName = project.assets[rel.targetAssetId]?.name ?? rel.targetAssetId
      const matchedProp = q
        ? rel.properties.find(
            (prop) => prop.key.toLowerCase().includes(q) || prop.value.toLowerCase().includes(q)
          )
        : rel.properties[0]

      const matched =
        !q ||
        rel.shortLabel.toLowerCase().includes(q) ||
        srcName.toLowerCase().includes(q) ||
        dstName.toLowerCase().includes(q) ||
        Boolean(matchedProp)

      if (!matched) continue

      let edgeCanvasId: string | undefined
      let edgeViewId: string | undefined
      let edgeCanvasName = '连线关系'
      for (const canvas of Object.values(project.canvases)) {
        const foundEdge = canvas.edges.find((e) => e.relationId === rel.id)
        if (foundEdge) {
          edgeCanvasId = canvas.id
          edgeViewId = foundEdge.id
          edgeCanvasName = canvas.name
          break
        }
      }

      results.push({
        id: `rel:${rel.id}`,
        kind: 'relation',
        title: `${srcName} → ${dstName}`,
        subtitle: `${RELATION_CATEGORY_META[rel.category].label}${rel.shortLabel ? ` · ${rel.shortLabel}` : ''}`,
        matchSnippet: matchedProp ? `${matchedProp.key}: ${matchedProp.value}` : undefined,
        canvasId: edgeCanvasId,
        canvasName: edgeCanvasName,
        viewEdgeId: edgeViewId,
        relationId: rel.id
      })
    }

    return results.slice(0, 40)
  }, [activeCanvasId, project.assets, project.canvases, project.relations, query])

  if (!open) return null

  const clampedIndex = hits.length > 0 ? Math.min(selectedIndex, hits.length - 1) : 0

  const handlePick = (hit: SearchHit): void => {
    if (hit.canvasId && hit.canvasId !== activeCanvasId) {
      setCanvasViewport(activeCanvasId, getViewport())
      jumpToCanvasPath(findCanvasPath(project, hit.canvasId))
    }
    if (hit.kind === 'asset' && hit.assetId) {
      requestFocus(hit.assetId)
    } else if (hit.kind === 'relation' && hit.viewEdgeId && hit.relationId) {
      requestFocusEdge(hit.viewEdgeId, hit.relationId)
    }
    setQuery('')
    close()
  }

  const handleKeyDown = (event: React.KeyboardEvent): void => {
    if (event.key === 'Escape') {
      event.preventDefault()
      setQuery('')
      close()
    } else if (event.key === 'ArrowDown') {
      event.preventDefault()
      setSelectedIndex((prev) => (hits.length > 0 ? (prev + 1) % hits.length : 0))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setSelectedIndex((prev) => (hits.length > 0 ? (prev - 1 + hits.length) % hits.length : 0))
    } else if (event.key === 'Enter' && hits[clampedIndex]) {
      event.preventDefault()
      handlePick(hits[clampedIndex])
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="全局属性搜索"
      onClick={() => {
        setQuery('')
        close()
      }}
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/35 pt-20 px-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
        className="flex w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-line bg-panel shadow-2xl"
      >
        <div className="flex items-center gap-2.5 border-b border-line px-4 py-3">
          <Search size={16} className="shrink-0 text-muted" aria-hidden="true" />
          <input
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setSelectedIndex(0)
            }}
            placeholder="输入资源名称、IP 地址、端口、协议或任意属性字段..."
            className="min-w-0 flex-1 bg-transparent text-sm outline-none"
            autoFocus
          />
          <button
            type="button"
            aria-label="关闭搜索"
            className="rounded p-1 text-muted hover:bg-workspace hover:text-ink"
            onClick={() => {
              setQuery('')
              close()
            }}
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>

        <div className="max-h-[56vh] overflow-auto p-2">
          {hits.length === 0 ? (
            <p className="py-10 text-center text-xs text-muted">未找到匹配的资产、IP 或连线</p>
          ) : (
            <ul className="space-y-1">
              {hits.map((hit, idx) => {
                const active = idx === clampedIndex
                return (
                  <li key={hit.id}>
                    <button
                      type="button"
                      onMouseEnter={() => setSelectedIndex(idx)}
                      onClick={() => handlePick(hit)}
                      className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-xs ${
                        active ? 'bg-accent-soft text-accent' : 'hover:bg-workspace'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          {hit.kind === 'relation' && (
                            <GitCommitHorizontal
                              size={13}
                              className="shrink-0 text-muted"
                              aria-hidden="true"
                            />
                          )}
                          <span className="truncate font-medium text-ink">
                            {renderHighlighted(hit.title, query)}
                          </span>
                          <span className="shrink-0 rounded bg-workspace px-1.5 py-0.5 text-[10px] text-muted">
                            {hit.subtitle}
                          </span>
                        </div>
                        {hit.matchSnippet && (
                          <p className="mt-0.5 truncate font-mono text-[11px] text-muted">
                            {renderHighlighted(hit.matchSnippet, query)}
                          </p>
                        )}
                      </div>
                      <span className="flex shrink-0 items-center gap-1 text-[11px] text-muted">
                        {hit.canvasName}
                        <ArrowRight size={12} aria-hidden="true" />
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>

        <footer className="flex items-center justify-between border-t border-line bg-workspace/60 px-4 py-2 text-[11px] text-muted">
          <span>支持跨画布直跳定位</span>
          <span>↑↓ 选择 · Enter 跳转 · Esc 关闭</span>
        </footer>
      </div>
    </div>
  )
}
