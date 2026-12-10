import { FolderUp, LayoutGrid, List, Plus, Search, Sparkles } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { ProjectSummaryMeta } from '../../../../shared/schema'
import type { StarterBlueprintMeta } from '../../lib/starterBlueprints'
import { useUiStore } from '../../store/uiStore'
import { useWorkspaceStore, type GallerySortBy } from '../../store/workspaceStore'
import { StratumLogo } from '../brand/StratumLogo'
import { Select } from '../ui/Select'
import { BlueprintPickerModal } from './BlueprintPickerModal'
import { CategorySidebar } from './CategorySidebar'
import { ProjectCard } from './ProjectCard'

interface WorkspaceGalleryProps {
  onOpenProjectEditor: (projectId: string) => Promise<void>
  onQuickPresent: (projectId: string) => Promise<void>
  onCreateProject: () => Promise<void>
  onCreateFromBlueprint: (blueprint: StarterBlueprintMeta) => Promise<void>
  onImportArchx: () => Promise<void>
}

function isRecentWithinDays(iso: string, days: number): boolean {
  const ts = Date.parse(iso)
  if (!Number.isFinite(ts)) return false
  return Date.now() - ts <= days * 24 * 60 * 60 * 1000
}

export function WorkspaceGallery({
  onOpenProjectEditor,
  onQuickPresent,
  onCreateProject,
  onCreateFromBlueprint,
  onImportArchx
}: WorkspaceGalleryProps): React.JSX.Element {
  const [blueprintOpen, setBlueprintOpen] = useState(false)
  const categories = useWorkspaceStore((state) => state.categories)
  const projects = useWorkspaceStore((state) => state.projects)
  const loading = useWorkspaceStore((state) => state.loading)
  const error = useWorkspaceStore((state) => state.error)
  const selectedFilter = useWorkspaceStore((state) => state.selectedFilter)
  const searchQuery = useWorkspaceStore((state) => state.searchQuery)
  const sortBy = useWorkspaceStore((state) => state.sortBy)
  const layoutMode = useWorkspaceStore((state) => state.layoutMode)
  const setSearchQuery = useWorkspaceStore((state) => state.setSearchQuery)
  const setSortBy = useWorkspaceStore((state) => state.setSortBy)
  const setLayoutMode = useWorkspaceStore((state) => state.setLayoutMode)
  const updateProjectMeta = useWorkspaceStore((state) => state.updateProjectMeta)
  const duplicateProject = useWorkspaceStore((state) => state.duplicateProject)
  const deleteProject = useWorkspaceStore((state) => state.deleteProject)
  const initWorkspace = useWorkspaceStore((state) => state.initWorkspace)

  const showToast = useUiStore((state) => state.showToast)

  const categoryMap = useMemo(() => new Map(categories.map((cat) => [cat.id, cat])), [categories])

  const activeCategory =
    selectedFilter !== 'all' && selectedFilter !== 'recent' && selectedFilter !== 'starred'
      ? (categoryMap.get(selectedFilter) ?? null)
      : null

  const headerTitle =
    selectedFilter === 'all'
      ? '全部架构'
      : selectedFilter === 'recent'
        ? '最近编辑'
        : selectedFilter === 'starred'
          ? '星标置顶'
          : (activeCategory?.name ?? '全部架构')

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    const list = projects.filter((item) => {
      if (selectedFilter === 'recent' && !isRecentWithinDays(item.updatedAt, 7)) return false
      if (selectedFilter === 'starred' && !item.isStarred) return false
      if (
        selectedFilter !== 'all' &&
        selectedFilter !== 'recent' &&
        selectedFilter !== 'starred' &&
        item.categoryId !== selectedFilter
      ) {
        return false
      }
      if (!q) return true
      return (
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        (item.categoryId
          ? (categoryMap.get(item.categoryId)?.name.toLowerCase().includes(q) ?? false)
          : false)
      )
    })

    return [...list].sort((a, b) => {
      if (a.isStarred !== b.isStarred) {
        return a.isStarred ? -1 : 1
      }
      if (sortBy === 'name') {
        return a.name.localeCompare(b.name, 'zh-CN')
      }
      return b.updatedAt.localeCompare(a.updatedAt)
    })
  }, [categoryMap, projects, searchQuery, selectedFilter, sortBy])

  const handleToggleStar = async (item: ProjectSummaryMeta): Promise<void> => {
    try {
      const nextStarred = !item.isStarred
      await updateProjectMeta(item.id, { isStarred: nextStarred })
      showToast(nextStarred ? `已星标置顶「${item.name}」` : `已取消星标「${item.name}」`)
    } catch (err) {
      showToast(err instanceof Error ? err.message : '更新星标失败')
    }
  }

  const handleRename = async (id: string, name: string): Promise<void> => {
    try {
      await updateProjectMeta(id, { name })
      showToast(`已重命名为「${name}」`)
    } catch (err) {
      showToast(err instanceof Error ? err.message : '重命名失败')
    }
  }

  const handleMoveCategory = async (id: string, categoryId: string | null): Promise<void> => {
    try {
      await updateProjectMeta(id, { categoryId })
      const targetName = categoryId ? categoryMap.get(categoryId)?.name : null
      showToast(targetName ? `已移至「${targetName}」` : '已设为未分类')
    } catch (err) {
      showToast(err instanceof Error ? err.message : '移动分类失败')
    }
  }

  const handleDuplicate = async (id: string): Promise<void> => {
    try {
      const cloned = await duplicateProject(id)
      showToast(`已复制「${cloned.name}」`)
    } catch (err) {
      showToast(err instanceof Error ? err.message : '复制副本失败')
    }
  }

  const handleExportArchx = async (item: ProjectSummaryMeta): Promise<void> => {
    try {
      let targetPath = await window.archAPI.files.choose('project-save', `${item.name}.archx`)
      if (!targetPath) return
      if (!/\.archx$/i.test(targetPath)) {
        targetPath = `${targetPath}.archx`
      }
      await window.archAPI.project.exportArchx({ projectId: item.id }, targetPath)
      showToast('已导出 .archx 工程包', {
        actions: [
          {
            label: '在文件夹中打开',
            onClick: () => void window.archAPI.shell.showInFolder(targetPath)
          }
        ]
      })
    } catch (err) {
      showToast(err instanceof Error ? err.message : '导出 .archx 失败')
    }
  }

  const handleDeleteProject = async (item: ProjectSummaryMeta): Promise<void> => {
    try {
      await deleteProject(item.id)
      showToast(`已删除「${item.name}」`)
    } catch (err) {
      showToast(err instanceof Error ? err.message : '删除方案失败')
    }
  }

  return (
    <div className="flex min-h-0 flex-1 overflow-hidden bg-workspace">
      <CategorySidebar />

      <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* 顶部动作栏 */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-line bg-workspace px-6 py-4">
          <div className="flex items-center gap-2.5">
            {activeCategory && (
              <span
                className="size-2.5 rounded-full"
                style={{ backgroundColor: activeCategory.color }}
                aria-hidden="true"
              />
            )}
            <h1 className="text-[17px] font-semibold tracking-tight text-ink">{headerTitle}</h1>
            <span className="rounded-full border border-line bg-panel px-2 py-0.5 font-mono text-[11px] text-muted">
              {filteredProjects.length}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search
                size={13}
                className="pointer-events-none absolute left-2.5 top-2.5 text-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="搜索架构名或分类..."
                className="h-8 w-48 rounded-lg border border-line bg-panel pl-8 pr-3 text-xs text-ink placeholder:text-muted sm:w-56"
              />
            </div>

            <Select
              ariaLabel="排序方式"
              value={sortBy}
              onChange={(val) => setSortBy(val as GallerySortBy)}
              options={[
                { value: 'updatedAt', label: '最近更新' },
                { value: 'name', label: '名称排序' }
              ]}
              className="w-28 rounded-lg"
            />

            <div
              role="group"
              aria-label="布局切换"
              className="flex items-center rounded-lg border border-line bg-panel p-0.5"
            >
              <button
                type="button"
                aria-label="网格视图"
                title="网格视图"
                onClick={() => setLayoutMode('grid')}
                className={`rounded-md p-1.5 transition-colors ${
                  layoutMode === 'grid' ? 'bg-accent-soft text-accent' : 'text-muted hover:text-ink'
                }`}
              >
                <LayoutGrid size={13} aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="列表视图"
                title="列表视图"
                onClick={() => setLayoutMode('list')}
                className={`rounded-md p-1.5 transition-colors ${
                  layoutMode === 'list' ? 'bg-accent-soft text-accent' : 'text-muted hover:text-ink'
                }`}
              >
                <List size={13} aria-hidden="true" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => void onImportArchx()}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-panel px-3 text-xs font-medium text-ink transition-colors hover:border-accent hover:text-accent"
            >
              <FolderUp size={13} aria-hidden="true" />
              导入 .archx
            </button>

            <button
              type="button"
              onClick={() => setBlueprintOpen(true)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-panel px-3 text-xs font-medium text-ink transition-colors hover:border-accent hover:text-accent"
            >
              <Sparkles size={13} className="text-accent" aria-hidden="true" />
              行业蓝图
            </button>

            <button
              type="button"
              onClick={() => void onCreateProject()}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-accent px-3.5 text-xs font-medium text-white shadow-2xs transition-opacity hover:opacity-90"
            >
              <Plus size={14} aria-hidden="true" />
              新建架构
            </button>
          </div>
        </div>

        {/* 主画廊内容区 */}
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          {error ? (
            <div className="mx-auto mt-16 max-w-md rounded-xl border border-line bg-panel p-6 text-center text-xs">
              <p className="font-medium text-ink">{error}</p>
              <button
                type="button"
                onClick={() => void initWorkspace()}
                className="mt-3 rounded-md bg-accent px-3 py-1.5 text-white hover:opacity-90"
              >
                重新加载
              </button>
            </div>
          ) : loading && projects.length === 0 ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="aspect-[16/12] animate-pulse rounded-xl border border-line bg-panel"
                />
              ))}
            </div>
          ) : filteredProjects.length === 0 ? (
            <div className="mx-auto mt-14 flex max-w-md flex-col items-center rounded-2xl border border-dashed border-line bg-panel/75 px-8 py-12 text-center">
              <StratumLogo size={44} />
              <h2 className="mt-4 text-sm font-semibold text-ink">
                {projects.length === 0 ? '开启第一张全栈架构图' : '当前筛选下暂无架构方案'}
              </h2>
              <p className="mt-1.5 text-xs text-muted">
                {projects.length === 0
                  ? '编辑过程自动保存至本地方案库，支持 2D 设计与 3D 演播无缝切换。'
                  : '尝试更换关键词，或直接在此分类下新建一张架构图。'}
              </p>
              <div className="mt-5 flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => void onCreateProject()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-accent px-4 text-xs font-medium text-white hover:opacity-90"
                >
                  <Plus size={14} aria-hidden="true" />
                  {projects.length === 0 ? '创建第一个架构' : '新建架构'}
                </button>
                <button
                  type="button"
                  onClick={() => setBlueprintOpen(true)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-panel px-3.5 text-xs font-medium text-ink hover:border-accent hover:text-accent"
                >
                  <Sparkles size={13} className="text-accent" aria-hidden="true" />
                  从行业蓝图创建
                </button>
                <button
                  type="button"
                  onClick={() => void onImportArchx()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-panel px-3.5 text-xs font-medium text-ink hover:border-accent hover:text-accent"
                >
                  <FolderUp size={13} aria-hidden="true" />
                  导入 .archx
                </button>
              </div>
            </div>
          ) : layoutMode === 'grid' ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {filteredProjects.map((item) => (
                <ProjectCard
                  key={item.id}
                  project={item}
                  category={item.categoryId ? (categoryMap.get(item.categoryId) ?? null) : null}
                  categories={categories}
                  layoutMode="grid"
                  onOpenEditor={(id) => void onOpenProjectEditor(id)}
                  onQuickPresent={(id) => void onQuickPresent(id)}
                  onToggleStar={(p) => void handleToggleStar(p)}
                  onRename={(id, name) => void handleRename(id, name)}
                  onMoveCategory={(id, cid) => void handleMoveCategory(id, cid)}
                  onDuplicate={(id) => void handleDuplicate(id)}
                  onExportArchx={(p) => void handleExportArchx(p)}
                  onDelete={(p) => void handleDeleteProject(p)}
                />
              ))}
            </div>
          ) : (
            <div className="space-y-2">
              {filteredProjects.map((item) => (
                <ProjectCard
                  key={item.id}
                  project={item}
                  category={item.categoryId ? (categoryMap.get(item.categoryId) ?? null) : null}
                  categories={categories}
                  layoutMode="list"
                  onOpenEditor={(id) => void onOpenProjectEditor(id)}
                  onQuickPresent={(id) => void onQuickPresent(id)}
                  onToggleStar={(p) => void handleToggleStar(p)}
                  onRename={(id, name) => void handleRename(id, name)}
                  onMoveCategory={(id, cid) => void handleMoveCategory(id, cid)}
                  onDuplicate={(id) => void handleDuplicate(id)}
                  onExportArchx={(p) => void handleExportArchx(p)}
                  onDelete={(p) => void handleDeleteProject(p)}
                />
              ))}
            </div>
          )}
        </div>
      </main>

      <BlueprintPickerModal
        open={blueprintOpen}
        onClose={() => setBlueprintOpen(false)}
        onSelectBlueprint={(bp) => {
          setBlueprintOpen(false)
          void onCreateFromBlueprint(bp)
        }}
      />
    </div>
  )
}
