import { FileSpreadsheet, Plus, Search, Trash2, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { ARCH_LAYER_META } from '../../lib/archMeta'
import { useTemplateStore } from '../../store/templateStore'
import { useUiStore } from '../../store/uiStore'
import { StratumLogo } from '../brand/StratumLogo'

export function TemplateManagerModal(): React.JSX.Element | null {
  const open = useUiStore((state) => state.templateManagerOpen)
  const closeModal = useUiStore((state) => state.closeTemplateManager)
  const openExcelModal = useUiStore((state) => state.openExcelModal)
  const openTemplateModal = useUiStore((state) => state.openTemplateModal)
  const showToast = useUiStore((state) => state.showToast)

  const groups = useTemplateStore((state) => state.groups)
  const resources = useTemplateStore((state) => state.resources)
  const deleteResource = useTemplateStore((state) => state.deleteResource)
  const deleteGroup = useTemplateStore((state) => state.deleteGroup)

  const [query, setQuery] = useState('')

  const grouped = useMemo(() => {
    const q = query.trim().toLowerCase()
    const byGroup = new Map<string, typeof resources>()
    for (const item of resources) {
      const list = byGroup.get(item.groupId) ?? []
      list.push(item)
      byGroup.set(item.groupId, list)
    }

    return groups
      .map((group) => {
        const items = (byGroup.get(group.id) ?? []).filter((tpl) => {
          if (!q) return true
          return (
            tpl.name.toLowerCase().includes(q) ||
            tpl.summary.toLowerCase().includes(q) ||
            group.name.toLowerCase().includes(q)
          )
        })
        return { group, items }
      })
      .filter((entry) => !q || entry.items.length > 0)
  }, [groups, query, resources])

  if (!open) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="全局模板库管理"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4"
    >
      <div className="flex h-[76vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-line bg-panel shadow-2xl">
        <header className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <StratumLogo size={20} />
            <div>
              <h2 className="text-[15px] font-semibold text-ink">全局模板库管理</h2>
              <p className="text-[11px] text-muted">
                共 {groups.length} 个分组 · {resources.length} 个资源模板（独立存储于本地 SQLite）
              </p>
            </div>
          </div>

          <button
            type="button"
            aria-label="关闭"
            onClick={closeModal}
            className="rounded p-1 text-muted hover:bg-workspace hover:text-ink"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </header>

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-workspace/60 px-5 py-3">
          <div className="relative flex-1">
            <Search
              size={13}
              className="pointer-events-none absolute left-2.5 top-2.5 text-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索模板名、分组或摘要..."
              className="h-8 w-full max-w-xs rounded-md border border-line bg-panel pl-8 pr-3 text-xs"
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={openExcelModal}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line bg-panel px-3 text-xs font-medium text-ink hover:border-accent hover:text-accent"
            >
              <FileSpreadsheet size={13} aria-hidden="true" />
              导入 Excel 台账
            </button>
            <button
              type="button"
              onClick={() => openTemplateModal()}
              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-accent px-3 text-xs font-medium text-white hover:opacity-90"
            >
              <Plus size={13} aria-hidden="true" />
              新建模板
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          {grouped.length === 0 ? (
            <div className="mt-10 rounded-xl border border-dashed border-line p-8 text-center text-xs text-muted">
              {resources.length === 0
                ? '暂无模板，点击右上角「导入 Excel 台账」或「新建模板」开始沉淀。'
                : '没有匹配的模板。'}
            </div>
          ) : (
            <div className="space-y-4">
              {grouped.map(({ group, items }) => (
                <section
                  key={group.id}
                  className="overflow-hidden rounded-lg border border-line bg-workspace/35"
                >
                  <div className="flex items-center justify-between border-b border-line bg-panel px-3.5 py-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-ink">
                      <span>{group.name}</span>
                      <span className="font-mono text-[11px] font-normal text-muted">
                        ({items.length})
                      </span>
                    </div>
                    {items.length === 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          void deleteGroup(group.id)
                            .then(() => showToast(`已删除空分组「${group.name}」`))
                            .catch((err) =>
                              showToast(err instanceof Error ? err.message : '删除分组失败')
                            )
                        }}
                        className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] text-rose-600 hover:bg-rose-50"
                      >
                        <Trash2 size={11} aria-hidden="true" />
                        删除空分组
                      </button>
                    )}
                  </div>

                  {items.length > 0 && (
                    <ul className="divide-y divide-line">
                      {items.map((tpl) => {
                        const meta = ARCH_LAYER_META[tpl.layer]
                        return (
                          <li
                            key={tpl.id}
                            className="flex items-center justify-between gap-3 bg-panel px-3.5 py-2 text-xs"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <span
                                  className={`size-1.5 shrink-0 rounded-full ${meta.dotClass}`}
                                />
                                <span className="truncate font-medium text-ink">{tpl.name}</span>
                                <span className="rounded bg-workspace px-1.5 py-0.5 text-[10px] text-muted">
                                  {meta.label}
                                </span>
                              </div>
                              {tpl.summary && (
                                <p className="mt-0.5 truncate pl-3.5 text-[11px] text-muted">
                                  {tpl.summary}
                                </p>
                              )}
                            </div>

                            <button
                              type="button"
                              title="删除模板"
                              onClick={() => {
                                void deleteResource(tpl.id)
                                  .then(() => showToast(`已删除模板「${tpl.name}」`))
                                  .catch((err) =>
                                    showToast(err instanceof Error ? err.message : '删除模板失败')
                                  )
                              }}
                              className="rounded p-1.5 text-muted hover:bg-rose-50 hover:text-rose-600"
                            >
                              <Trash2 size={13} aria-hidden="true" />
                            </button>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </section>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
