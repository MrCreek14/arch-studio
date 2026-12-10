import { Link2, Search, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { ARCH_LAYER_META } from '../../lib/archMeta'
import { useProjectStore } from '../../store/projectStore'
import { useTemplateStore } from '../../store/templateStore'
import { useUiStore } from '../../store/uiStore'

export function LinkTemplateModal(): React.JSX.Element | null {
  const assetId = useUiStore((state) => state.linkTemplateAssetId)
  const closeModal = useUiStore((state) => state.closeLinkTemplateModal)
  const showToast = useUiStore((state) => state.showToast)

  const resources = useTemplateStore((state) => state.resources)
  const groups = useTemplateStore((state) => state.groups)
  const asset = useProjectStore((state) => (assetId ? state.project.assets[assetId] : undefined))
  const linkAssetToTemplate = useProjectStore((state) => state.linkAssetToTemplate)

  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [mode, setMode] = useState<'provenance-only' | 'fill-missing'>('fill-missing')

  const groupMap = useMemo(() => new Map(groups.map((group) => [group.id, group.name])), [groups])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return resources
    return resources.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        (groupMap.get(item.groupId) ?? '').toLowerCase().includes(q)
    )
  }, [resources, query, groupMap])

  if (!assetId || !asset) return null

  const activeTemplate = filtered.find((item) => item.id === selectedId) ?? filtered[0] ?? null

  const handleConfirm = (): void => {
    if (!activeTemplate) return
    linkAssetToTemplate(asset.id, activeTemplate, mode)
    closeModal()
    showToast(`已关联模板「${activeTemplate.name}」`)
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="关联已有模板"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4"
    >
      <div className="flex max-h-[82vh] w-full max-w-lg flex-col overflow-hidden rounded-xl border border-line bg-panel shadow-xl">
        <header className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Link2 size={16} className="text-accent" aria-hidden="true" />
            <h2 className="text-[15px] font-semibold">关联已有模板</h2>
          </div>
          <button
            type="button"
            aria-label="关闭"
            className="rounded p-1 text-muted hover:bg-workspace hover:text-ink"
            onClick={closeModal}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </header>

        <div className="flex min-h-0 flex-1 flex-col gap-3 p-5">
          <p className="text-xs text-muted">
            为「<span className="font-medium text-ink">{asset.name}</span>」选择参考模板：
          </p>

          <div className="relative">
            <Search
              size={14}
              className="pointer-events-none absolute left-2.5 top-2.5 text-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索模板名称、分组或说明..."
              className="h-8 w-full rounded-md border border-line bg-workspace pl-8 pr-3 text-xs"
            />
          </div>

          <div className="min-h-[180px] flex-1 overflow-auto rounded-lg border border-line">
            {filtered.length === 0 ? (
              <p className="p-6 text-center text-xs text-muted">暂无匹配的模板</p>
            ) : (
              <ul className="divide-y divide-line">
                {filtered.map((item) => {
                  const isSelected = activeTemplate?.id === item.id
                  const meta = ARCH_LAYER_META[item.layer]
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        className={`flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-xs ${
                          isSelected ? 'bg-accent-soft text-accent' : 'hover:bg-workspace'
                        }`}
                        onClick={() => setSelectedId(item.id)}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className={`size-2 shrink-0 rounded-full ${meta.dotClass}`} />
                            <span className="truncate font-medium text-ink">{item.name}</span>
                          </div>
                          {item.summary && (
                            <p className="mt-0.5 truncate pl-4 text-[11px] text-muted">
                              {item.summary}
                            </p>
                          )}
                        </div>
                        <span className="shrink-0 text-[11px] text-muted">
                          {groupMap.get(item.groupId) ?? meta.shortLabel}
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>

          <div className="space-y-1.5 rounded-lg border border-line bg-workspace p-3 text-xs">
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="radio"
                name="link-mode"
                checked={mode === 'fill-missing'}
                onChange={() => setMode('fill-missing')}
                className="accent-blue-600"
              />
              <span>补全模板缺失字段（保留当前已有字段值，仅追加缺失属性）</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="radio"
                name="link-mode"
                checked={mode === 'provenance-only'}
                onChange={() => setMode('provenance-only')}
                className="accent-blue-600"
              />
              <span>仅记录模板来源（保持当前属性列表完全不变）</span>
            </label>
          </div>
        </div>

        <footer className="flex items-center justify-end gap-2 border-t border-line px-5 py-3">
          <button
            type="button"
            className="h-8 rounded-md border border-line px-3.5 text-xs font-medium hover:bg-workspace"
            onClick={closeModal}
          >
            取消
          </button>
          <button
            type="button"
            disabled={!activeTemplate}
            className="h-8 rounded-md bg-accent px-4 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
            onClick={handleConfirm}
          >
            确认关联
          </button>
        </footer>
      </div>
    </div>
  )
}
