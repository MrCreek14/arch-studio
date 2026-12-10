import { Filter, Plus, Trash2 } from 'lucide-react'
import { nanoid } from 'nanoid'
import { useEffect, useRef, useState } from 'react'
import type { ArchLayer, RelationCategory } from '../../../../shared/schema'
import { ARCH_LAYERS, RELATION_CATEGORIES } from '../../lib/archMeta'
import { useProjectStore } from '../../store/projectStore'
import { useUiStore } from '../../store/uiStore'

export function PerspectivePopover(): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const [draftName, setDraftName] = useState('')
  const containerRef = useRef<HTMLDivElement>(null)

  const perspectives = useProjectStore((state) => state.project.perspectives) ?? []
  const savePerspective = useProjectStore((state) => state.savePerspective)
  const deletePerspective = useProjectStore((state) => state.deletePerspective)

  const activeLayerFilter = useUiStore((state) => state.activeLayerFilter)
  const activeRelationFilter = useUiStore((state) => state.activeRelationFilter)
  const activePerspectiveId = useUiStore((state) => state.activePerspectiveId)
  const setLayerFilter = useUiStore((state) => state.setLayerFilter)
  const setRelationFilter = useUiStore((state) => state.setRelationFilter)
  const applyPerspectiveFilter = useUiStore((state) => state.applyPerspectiveFilter)
  const clearPerspectiveFilter = useUiStore((state) => state.clearPerspectiveFilter)
  const showToast = useUiStore((state) => state.showToast)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent): void => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    const onEsc = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onEsc)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onEsc)
    }
  }, [open])

  const allLayers = ARCH_LAYERS.map((m) => m.layer)
  const allRelations = RELATION_CATEGORIES.map((m) => m.category)
  const currentLayers = activeLayerFilter ?? allLayers
  const currentRelations = activeRelationFilter ?? allRelations
  const isFiltered = Boolean(activeLayerFilter || activeRelationFilter)

  const toggleLayer = (layer: ArchLayer): void => {
    const exists = currentLayers.includes(layer)
    const next = exists ? currentLayers.filter((item) => item !== layer) : [...currentLayers, layer]
    if (next.length === allLayers.length) {
      setLayerFilter(null)
    } else if (next.length > 0) {
      setLayerFilter(next)
    }
  }

  const toggleRelation = (category: RelationCategory): void => {
    const exists = currentRelations.includes(category)
    const next = exists
      ? currentRelations.filter((item) => item !== category)
      : [...currentRelations, category]
    if (next.length === allRelations.length) {
      setRelationFilter(null)
    } else if (next.length > 0) {
      setRelationFilter(next)
    }
  }

  const handleSavePerspective = (): void => {
    const name = draftName.trim() || `视角 ${perspectives.length + 1}`
    const id = nanoid()
    savePerspective({
      id,
      name,
      visibleLayers: currentLayers,
      visibleRelationCategories: currentRelations,
      createdAt: new Date().toISOString()
    })
    applyPerspectiveFilter(id, activeLayerFilter, activeRelationFilter)
    setDraftName('')
    showToast(`已保存命名视角「${name}」`)
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        title="按架构层级与连线类型过滤，并保存命名视角"
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex h-7 items-center gap-1.5 rounded-md border px-2 text-xs font-medium transition-colors ${
          isFiltered
            ? 'border-accent bg-accent-soft text-accent'
            : 'border-line bg-panel text-ink hover:border-accent hover:text-accent'
        }`}
      >
        <Filter size={12} aria-hidden="true" />
        <span className="hidden lg:inline">视角过滤</span>
      </button>

      {open && (
        <div className="absolute right-0 top-9 z-50 w-80 rounded-xl border border-line bg-panel p-3.5 text-xs shadow-2xl">
          <div className="mb-2.5 flex items-center justify-between">
            <span className="font-semibold text-ink">多视角图层过滤</span>
            {isFiltered && (
              <button
                type="button"
                className="text-[11px] text-accent hover:underline"
                onClick={clearPerspectiveFilter}
              >
                重置全部
              </button>
            )}
          </div>

          <div className="space-y-3">
            <div>
              <div className="mb-1.5 text-[11px] font-medium text-muted">可见架构层级</div>
              <div className="flex flex-wrap gap-1.5">
                {ARCH_LAYERS.map((meta) => {
                  const active = currentLayers.includes(meta.layer)
                  return (
                    <button
                      key={meta.layer}
                      type="button"
                      onClick={() => toggleLayer(meta.layer)}
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] transition-colors ${
                        active
                          ? 'border-accent/50 bg-accent-soft font-medium text-accent'
                          : 'border-line bg-workspace text-muted opacity-70'
                      }`}
                    >
                      <span className={`size-1.5 rounded-full ${meta.dotClass}`} />
                      {meta.shortLabel}
                    </button>
                  )
                })}
              </div>
            </div>

            <div>
              <div className="mb-1.5 text-[11px] font-medium text-muted">可见连线类型</div>
              <div className="flex flex-wrap gap-1.5">
                {RELATION_CATEGORIES.map((meta) => {
                  const active = currentRelations.includes(meta.category)
                  return (
                    <button
                      key={meta.category}
                      type="button"
                      onClick={() => toggleRelation(meta.category)}
                      className={`rounded-md border px-2 py-1 text-[11px] transition-colors ${
                        active
                          ? 'border-accent/50 bg-accent-soft font-medium text-accent'
                          : 'border-line bg-workspace text-muted opacity-70'
                      }`}
                    >
                      {meta.label}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="border-t border-line pt-2.5">
              <div className="mb-1.5 text-[11px] font-medium text-muted">保存为命名视角</div>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  placeholder="如：仅网络与物理拓扑"
                  className="h-7 min-w-0 flex-1 rounded border border-line bg-workspace px-2 text-xs outline-none focus:border-accent"
                />
                <button
                  type="button"
                  onClick={handleSavePerspective}
                  className="inline-flex h-7 shrink-0 items-center gap-1 rounded bg-accent px-2.5 text-[11px] font-medium text-white hover:opacity-90"
                >
                  <Plus size={12} aria-hidden="true" />
                  保存
                </button>
              </div>
            </div>

            {perspectives.length > 0 && (
              <div className="space-y-1 border-t border-line pt-2.5">
                <div className="text-[11px] font-medium text-muted">已保存视角</div>
                <ul className="max-h-32 space-y-1 overflow-auto">
                  {perspectives.map((p) => {
                    const isCurrent = activePerspectiveId === p.id
                    return (
                      <li
                        key={p.id}
                        className={`flex items-center justify-between gap-1 rounded-md border px-2 py-1 ${
                          isCurrent
                            ? 'border-accent bg-accent-soft text-accent'
                            : 'border-line bg-workspace/60 text-ink'
                        }`}
                      >
                        <button
                          type="button"
                          className="min-w-0 flex-1 truncate text-left font-medium"
                          onClick={() => {
                            applyPerspectiveFilter(
                              p.id,
                              p.visibleLayers.length === allLayers.length ? null : p.visibleLayers,
                              p.visibleRelationCategories.length === allRelations.length
                                ? null
                                : p.visibleRelationCategories
                            )
                          }}
                        >
                          {p.name}
                        </button>
                        <button
                          type="button"
                          title="删除视角"
                          className="rounded p-0.5 text-muted hover:text-rose-600"
                          onClick={() => {
                            deletePerspective(p.id)
                            if (isCurrent) clearPerspectiveFilter()
                          }}
                        >
                          <Trash2 size={11} aria-hidden="true" />
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
