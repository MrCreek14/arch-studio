import {
  Clock,
  Folder,
  Layers,
  Library,
  MoreHorizontal,
  Palette,
  Pencil,
  Plus,
  Sparkles,
  Star,
  Trash2
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import type { ProjectCategory } from '../../../../shared/schema'
import { useUiStore } from '../../store/uiStore'
import { useWorkspaceStore } from '../../store/workspaceStore'

const CATEGORY_COLORS = ['#2563EB', '#0D9488', '#D97706', '#475569', '#0284C7', '#7C3AED'] as const

export const DND_PROJECT_ID = 'application/x-stratum-project-id'

function isRecentWithinDays(iso: string, days: number): boolean {
  const ts = Date.parse(iso)
  if (!Number.isFinite(ts)) return false
  return Date.now() - ts <= days * 24 * 60 * 60 * 1000
}

export function CategorySidebar(): React.JSX.Element {
  const categories = useWorkspaceStore((state) => state.categories)
  const projects = useWorkspaceStore((state) => state.projects)
  const selectedFilter = useWorkspaceStore((state) => state.selectedFilter)
  const setSelectedFilter = useWorkspaceStore((state) => state.setSelectedFilter)
  const createCategory = useWorkspaceStore((state) => state.createCategory)
  const updateCategory = useWorkspaceStore((state) => state.updateCategory)
  const deleteCategory = useWorkspaceStore((state) => state.deleteCategory)
  const updateProjectMeta = useWorkspaceStore((state) => state.updateProjectMeta)

  const openTemplateManager = useUiStore((state) => state.openTemplateManager)
  const openAIConfigModal = useUiStore((state) => state.openAIConfigModal)
  const showToast = useUiStore((state) => state.showToast)

  const [creating, setCreating] = useState(false)
  const [newName, setNewName] = useState('')
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameDraft, setRenameDraft] = useState('')
  const [categoryMenu, setCategoryMenu] = useState<{ id: string; anchor: DOMRect } | null>(null)
  const [dragOverTarget, setDragOverTarget] = useState<string | null>(null)

  const counts = useMemo(() => {
    const byCategory: Record<string, number> = {}
    let recent = 0
    let starred = 0
    for (const p of projects) {
      if (p.categoryId) {
        byCategory[p.categoryId] = (byCategory[p.categoryId] ?? 0) + 1
      }
      if (p.isStarred) starred += 1
      if (isRecentWithinDays(p.updatedAt, 7)) recent += 1
    }
    return {
      all: projects.length,
      recent,
      starred,
      byCategory
    }
  }, [projects])

  const handleCreateCategory = async (): Promise<void> => {
    const trimmed = newName.trim()
    setCreating(false)
    setNewName('')
    if (!trimmed) return
    try {
      const created = await createCategory({ name: trimmed })
      setSelectedFilter(created.id)
      showToast(`已创建分类「${created.name}」`)
    } catch (err) {
      showToast(err instanceof Error ? err.message : '创建分类失败')
    }
  }

  const handleCommitRename = async (category: ProjectCategory): Promise<void> => {
    const trimmed = renameDraft.trim()
    setRenamingId(null)
    if (!trimmed || trimmed === category.name) return
    try {
      await updateCategory(category.id, { name: trimmed })
      showToast(`已重命名为「${trimmed}」`)
    } catch (err) {
      showToast(err instanceof Error ? err.message : '重命名分类失败')
    }
  }

  const handleDeleteCategory = async (category: ProjectCategory): Promise<void> => {
    setCategoryMenu(null)
    try {
      await deleteCategory(category.id)
      showToast(`已删除分类「${category.name}」，其中架构已保留在「全部架构」`)
    } catch (err) {
      showToast(err instanceof Error ? err.message : '删除分类失败')
    }
  }

  const handleDropToTarget = async (
    event: React.DragEvent,
    target: { kind: 'category'; category: ProjectCategory } | { kind: 'all' } | { kind: 'starred' }
  ): Promise<void> => {
    event.preventDefault()
    setDragOverTarget(null)
    const projectId = event.dataTransfer.getData(DND_PROJECT_ID)
    if (!projectId) return

    const existing = projects.find((item) => item.id === projectId)
    if (!existing) return

    try {
      if (target.kind === 'category') {
        if (existing.categoryId === target.category.id) return
        const prevCategoryId = existing.categoryId
        await updateProjectMeta(projectId, { categoryId: target.category.id })
        showToast(`已移至「${target.category.name}」`, {
          actions: [
            {
              label: '撤销',
              onClick: () => {
                void updateProjectMeta(projectId, { categoryId: prevCategoryId })
              }
            }
          ]
        })
      } else if (target.kind === 'all') {
        if (existing.categoryId === null) return
        const prevCategoryId = existing.categoryId
        await updateProjectMeta(projectId, { categoryId: null })
        showToast('已移出分类', {
          actions: [
            {
              label: '撤销',
              onClick: () => {
                void updateProjectMeta(projectId, { categoryId: prevCategoryId })
              }
            }
          ]
        })
      } else if (target.kind === 'starred') {
        if (existing.isStarred) return
        await updateProjectMeta(projectId, { isStarred: true })
        showToast(`已星标置顶「${existing.name}」`)
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : '更新分类失败')
    }
  }

  const canAcceptProjectDrag = (event: React.DragEvent): boolean =>
    event.dataTransfer.types.includes(DND_PROJECT_ID)

  return (
    <aside
      aria-label="方案分类"
      className="flex w-[220px] shrink-0 flex-col border-r border-line bg-panel"
    >
      <div className="flex-1 overflow-y-auto px-3 py-3">
        {/* 顶部固定视图 */}
        <div className="space-y-0.5">
          {[
            {
              id: 'all',
              label: '全部架构',
              count: counts.all,
              icon: Layers,
              dropKind: 'all' as const
            },
            {
              id: 'recent',
              label: '最近编辑',
              count: counts.recent,
              icon: Clock,
              dropKind: null
            },
            {
              id: 'starred',
              label: '星标置顶',
              count: counts.starred,
              icon: Star,
              dropKind: 'starred' as const
            }
          ].map((item) => {
            const Icon = item.icon
            const isActive = selectedFilter === item.id
            const isDropActive = dragOverTarget === item.id

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelectedFilter(item.id)}
                onDragOver={(e) => {
                  if (!item.dropKind || !canAcceptProjectDrag(e)) return
                  e.preventDefault()
                  setDragOverTarget(item.id)
                }}
                onDragLeave={() => {
                  if (dragOverTarget === item.id) setDragOverTarget(null)
                }}
                onDrop={(e) => {
                  if (item.dropKind === 'all') {
                    void handleDropToTarget(e, { kind: 'all' })
                  } else if (item.dropKind === 'starred') {
                    void handleDropToTarget(e, { kind: 'starred' })
                  }
                }}
                className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-2 text-left text-xs transition-colors ${
                  isDropActive
                    ? 'border-accent bg-accent-soft/80 text-accent'
                    : isActive
                      ? 'border-transparent bg-accent-soft font-medium text-accent'
                      : 'border-transparent text-ink hover:bg-workspace'
                }`}
              >
                <span className="flex items-center gap-2">
                  <Icon
                    size={14}
                    className={isActive || isDropActive ? 'text-accent' : 'text-muted'}
                    aria-hidden="true"
                  />
                  <span>{item.label}</span>
                </span>
                <span className="font-mono text-[11px] text-muted">{item.count}</span>
              </button>
            )
          })}
        </div>

        {/* 中部扁平一级分类 */}
        <div className="mt-5">
          <div className="mb-1.5 flex items-center justify-between px-2">
            <span className="text-[11px] font-medium text-muted">分类</span>
            <button
              type="button"
              title="新建分类"
              aria-label="新建分类"
              onClick={() => {
                setCreating(true)
                setNewName('')
              }}
              className="rounded p-0.5 text-muted transition-colors hover:bg-workspace hover:text-accent"
            >
              <Plus size={13} aria-hidden="true" />
            </button>
          </div>

          {creating && (
            <div className="mb-1.5 px-1">
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onBlur={() => void handleCreateCategory()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleCreateCategory()
                  if (e.key === 'Escape') {
                    setCreating(false)
                    setNewName('')
                  }
                }}
                placeholder="输入分类名称..."
                className="h-7 w-full rounded-md border border-accent bg-panel px-2 text-xs"
                autoFocus
              />
            </div>
          )}

          {categories.length === 0 ? (
            <p className="px-2.5 py-2 text-[11px] text-muted">暂无分类，点击右上角 + 创建</p>
          ) : (
            <ul className="space-y-0.5">
              {categories.map((cat) => {
                const isActive = selectedFilter === cat.id
                const isDropActive = dragOverTarget === cat.id
                const menuAnchor = categoryMenu?.id === cat.id ? categoryMenu.anchor : null
                const isRenaming = renamingId === cat.id
                const count = counts.byCategory[cat.id] ?? 0

                return (
                  <li key={cat.id} className="relative">
                    <div
                      onDragOver={(e) => {
                        if (!canAcceptProjectDrag(e)) return
                        e.preventDefault()
                        setDragOverTarget(cat.id)
                      }}
                      onDragLeave={() => {
                        if (dragOverTarget === cat.id) setDragOverTarget(null)
                      }}
                      onDrop={(e) =>
                        void handleDropToTarget(e, { kind: 'category', category: cat })
                      }
                      className={`group flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs transition-colors ${
                        isDropActive
                          ? 'border-accent bg-accent-soft/80 text-accent'
                          : isActive
                            ? 'border-transparent bg-accent-soft font-medium text-accent'
                            : 'border-transparent text-ink hover:bg-workspace'
                      }`}
                    >
                      {isRenaming ? (
                        <input
                          type="text"
                          value={renameDraft}
                          onChange={(e) => setRenameDraft(e.target.value)}
                          onBlur={() => void handleCommitRename(cat)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void handleCommitRename(cat)
                            if (e.key === 'Escape') setRenamingId(null)
                          }}
                          className="h-6 min-w-0 flex-1 rounded border border-accent bg-panel px-1.5 text-xs"
                          autoFocus
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() => setSelectedFilter(cat.id)}
                          onDoubleClick={() => {
                            setRenamingId(cat.id)
                            setRenameDraft(cat.name)
                          }}
                          className="flex min-w-0 flex-1 items-center gap-2 text-left"
                        >
                          <span
                            className="size-2 shrink-0 rounded-full"
                            style={{ backgroundColor: cat.color }}
                            aria-hidden="true"
                          />
                          <span className="truncate">{cat.name}</span>
                        </button>
                      )}

                      <div className="flex shrink-0 items-center gap-1">
                        <span className="font-mono text-[11px] text-muted group-hover:hidden">
                          {count}
                        </span>
                        <button
                          type="button"
                          title="分类操作"
                          aria-label={`操作分类 ${cat.name}`}
                          onClick={(e) => {
                            e.stopPropagation()
                            setCategoryMenu(
                              menuAnchor
                                ? null
                                : { id: cat.id, anchor: e.currentTarget.getBoundingClientRect() }
                            )
                          }}
                          className="hidden rounded p-0.5 text-muted hover:bg-panel hover:text-ink group-hover:inline-flex"
                        >
                          <MoreHorizontal size={13} aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {menuAnchor &&
                      createPortal(
                        <>
                          <div
                            className="fixed inset-0 z-20"
                            onClick={() => setCategoryMenu(null)}
                          />
                          <div
                            ref={(menu) => {
                              if (!menu) return
                              const spaceAbove = menuAnchor.top - 8
                              const spaceBelow = window.innerHeight - menuAnchor.bottom - 8
                              menu.style.maxHeight = `${Math.max(spaceAbove, spaceBelow)}px`
                              menu.style.top = `${
                                menu.offsetHeight > spaceBelow
                                  ? menuAnchor.top - menu.offsetHeight - 4
                                  : menuAnchor.bottom + 4
                              }px`
                            }}
                            style={{ right: window.innerWidth - menuAnchor.right }}
                            className="fixed z-30 w-40 overflow-y-auto rounded-lg border border-line bg-panel p-1.5 shadow-lg"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setCategoryMenu(null)
                                setRenamingId(cat.id)
                                setRenameDraft(cat.name)
                              }}
                              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-ink hover:bg-workspace"
                            >
                              <Pencil size={12} className="text-muted" aria-hidden="true" />
                              重命名
                            </button>

                            <div className="my-1 border-t border-line pt-1">
                              <div className="flex items-center gap-1 px-2 py-1 text-[10px] text-muted">
                                <Palette size={11} aria-hidden="true" />
                                <span>色点</span>
                              </div>
                              <div className="flex items-center gap-1.5 px-2 py-1">
                                {CATEGORY_COLORS.map((hex) => (
                                  <button
                                    key={hex}
                                    type="button"
                                    aria-label={`切换颜色 ${hex}`}
                                    onClick={() => {
                                      setCategoryMenu(null)
                                      void updateCategory(cat.id, { color: hex })
                                        .then(() => showToast('已更新分类颜色'))
                                        .catch((err) =>
                                          showToast(
                                            err instanceof Error ? err.message : '更新分类颜色失败'
                                          )
                                        )
                                    }}
                                    className={`size-4 rounded-full transition-transform hover:scale-110 ${
                                      cat.color === hex ? 'ring-2 ring-accent ring-offset-1' : ''
                                    }`}
                                    style={{ backgroundColor: hex }}
                                  />
                                ))}
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => void handleDeleteCategory(cat)}
                              className="mt-0.5 flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-rose-600 hover:bg-rose-50"
                            >
                              <Trash2 size={12} aria-hidden="true" />
                              删除分类
                            </button>
                          </div>
                        </>,
                        document.body
                      )}
                  </li>
                )
              })}
            </ul>
          )}

          <p className="mt-2.5 flex items-center gap-1.5 px-2 text-[10px] text-muted">
            <Folder size={11} aria-hidden="true" />
            <span>支持拖放架构卡片至分类</span>
          </p>
        </div>
      </div>

      {/* 底部轻量系统入口 */}
      <div className="space-y-0.5 border-t border-line px-3 py-2.5">
        <button
          type="button"
          onClick={openTemplateManager}
          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-ink transition-colors hover:bg-workspace"
        >
          <Library size={14} className="text-muted" aria-hidden="true" />
          <span>全局模板库管理</span>
        </button>

        <button
          type="button"
          onClick={openAIConfigModal}
          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-ink transition-colors hover:bg-workspace"
        >
          <Sparkles size={14} className="text-muted" aria-hidden="true" />
          <span>DeepSeek AI 配置</span>
        </button>
      </div>
    </aside>
  )
}
