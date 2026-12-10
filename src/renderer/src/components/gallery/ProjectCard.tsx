import {
  Copy,
  Download,
  FolderInput,
  MoreHorizontal,
  Pencil,
  Play,
  Star,
  Trash2
} from 'lucide-react'
import { useState } from 'react'
import { createPortal } from 'react-dom'
import type { ProjectCategory, ProjectSummaryMeta } from '../../../../shared/schema'
import type { GalleryLayoutMode } from '../../store/workspaceStore'
import { DND_PROJECT_ID } from './CategorySidebar'

interface ProjectCardProps {
  project: ProjectSummaryMeta
  category: ProjectCategory | null
  categories: ProjectCategory[]
  layoutMode: GalleryLayoutMode
  onOpenEditor: (id: string) => void
  onQuickPresent: (id: string) => void
  onToggleStar: (project: ProjectSummaryMeta) => void
  onRename: (id: string, name: string) => void
  onMoveCategory: (id: string, categoryId: string | null) => void
  onDuplicate: (id: string) => void
  onExportArchx: (project: ProjectSummaryMeta) => void
  onDelete: (project: ProjectSummaryMeta) => void
}

function formatRelativeTime(iso: string): string {
  const ts = Date.parse(iso)
  if (!Number.isFinite(ts)) return '刚刚'
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000))
  if (diffSec < 60) return '刚刚'
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin} 分钟前`
  const diffHour = Math.floor(diffMin / 60)
  if (diffHour < 24) return `${diffHour} 小时前`
  const diffDay = Math.floor(diffHour / 24)
  if (diffDay < 30) return `${diffDay} 天前`
  return new Date(ts).toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit' })
}

function EmptyIsometricPlaceholder(): React.JSX.Element {
  return (
    <svg
      width="88"
      height="64"
      viewBox="0 0 88 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="opacity-70"
    >
      <path
        d="M44 38L70 50L44 62L18 50L44 38Z"
        stroke="#CBD5E1"
        strokeWidth="1.4"
        strokeDasharray="3 2"
        strokeLinejoin="round"
      />
      <path
        d="M44 21L70 33L44 45L18 33L44 21Z"
        fill="#FFFFFF"
        fillOpacity="0.65"
        stroke="#94A3B8"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path
        d="M44 4L70 16L44 28L18 16L44 4Z"
        fill="#EFF6FF"
        fillOpacity="0.7"
        stroke="#93C5FD"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function ProjectCard({
  project,
  category,
  categories,
  layoutMode,
  onOpenEditor,
  onQuickPresent,
  onToggleStar,
  onRename,
  onMoveCategory,
  onDuplicate,
  onExportArchx,
  onDelete
}: ProjectCardProps): React.JSX.Element {
  const [menuAnchor, setMenuAnchor] = useState<DOMRect | null>(null)
  const [renaming, setRenaming] = useState(false)
  const [draftName, setDraftName] = useState(project.name)

  const commitRename = (): void => {
    const trimmed = draftName.trim()
    setRenaming(false)
    if (trimmed && trimmed !== project.name) {
      onRename(project.id, trimmed)
    }
  }

  const renderContextMenu = (anchor: DOMRect): React.JSX.Element => (
    <>
      <div
        className="fixed inset-0 z-20"
        onClick={(e) => {
          e.stopPropagation()
          setMenuAnchor(null)
        }}
      />
      <div
        ref={(menu) => {
          if (!menu) return
          const spaceAbove = anchor.top - 8
          const spaceBelow = window.innerHeight - anchor.bottom - 8
          menu.style.maxHeight = `${Math.max(spaceAbove, spaceBelow)}px`
          menu.style.top = `${
            menu.offsetHeight > spaceBelow ? anchor.top - menu.offsetHeight - 4 : anchor.bottom + 4
          }px`
        }}
        style={{ right: window.innerWidth - anchor.right }}
        onClick={(e) => e.stopPropagation()}
        className="fixed z-30 w-44 overflow-y-auto rounded-lg border border-line bg-panel p-1.5 text-xs shadow-xl"
      >
        <button
          type="button"
          onClick={() => {
            setMenuAnchor(null)
            setDraftName(project.name)
            setRenaming(true)
          }}
          className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-ink hover:bg-workspace"
        >
          <Pencil size={12} className="text-muted" aria-hidden="true" />
          重命名
        </button>

        <div className="my-1 border-t border-line pt-1">
          <div className="flex items-center gap-1.5 px-2 py-1 text-[10px] text-muted">
            <FolderInput size={11} aria-hidden="true" />
            <span>移动至分类</span>
          </div>
          <div className="max-h-32 overflow-y-auto">
            <button
              type="button"
              onClick={() => {
                setMenuAnchor(null)
                onMoveCategory(project.id, null)
              }}
              className={`flex w-full items-center gap-2 rounded-md px-2 py-1 text-left hover:bg-workspace ${
                project.categoryId === null ? 'font-medium text-accent' : 'text-ink'
              }`}
            >
              <span className="size-1.5 rounded-full bg-slate-300" />
              未分类
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  setMenuAnchor(null)
                  onMoveCategory(project.id, cat.id)
                }}
                className={`flex w-full items-center gap-2 rounded-md px-2 py-1 text-left hover:bg-workspace ${
                  project.categoryId === cat.id ? 'font-medium text-accent' : 'text-ink'
                }`}
              >
                <span className="size-1.5 rounded-full" style={{ backgroundColor: cat.color }} />
                <span className="truncate">{cat.name}</span>
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setMenuAnchor(null)
            onDuplicate(project.id)
          }}
          className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-ink hover:bg-workspace"
        >
          <Copy size={12} className="text-muted" aria-hidden="true" />
          复制副本
        </button>

        <button
          type="button"
          onClick={() => {
            setMenuAnchor(null)
            onExportArchx(project)
          }}
          className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-ink hover:bg-workspace"
        >
          <Download size={12} className="text-muted" aria-hidden="true" />
          导出 .archx
        </button>

        <div className="my-1 border-t border-line" />

        <button
          type="button"
          onClick={() => {
            setMenuAnchor(null)
            onDelete(project)
          }}
          className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-rose-600 hover:bg-rose-50"
        >
          <Trash2 size={12} aria-hidden="true" />
          删除方案
        </button>
      </div>
    </>
  )

  if (layoutMode === 'list') {
    return (
      <div
        draggable={!renaming}
        onDragStart={(e) => {
          e.dataTransfer.setData(DND_PROJECT_ID, project.id)
          e.dataTransfer.effectAllowed = 'move'
        }}
        onClick={() => {
          if (!renaming) onOpenEditor(project.id)
        }}
        className="group relative flex cursor-pointer items-center justify-between gap-4 rounded-lg border border-line bg-panel px-3 py-2 transition-all hover:border-accent/45 hover:shadow-sm"
      >
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <div className="gallery-blueprint-bg grid h-10 w-16 shrink-0 place-items-center overflow-hidden rounded border border-line">
            {project.thumbnailDataUrl ? (
              <img
                src={project.thumbnailDataUrl}
                alt={project.name}
                className="h-full w-full object-cover"
              />
            ) : (
              <EmptyIsometricPlaceholder />
            )}
          </div>

          <div className="min-w-0 flex-1">
            {renaming ? (
              <input
                type="text"
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                onClick={(e) => e.stopPropagation()}
                onBlur={commitRename}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitRename()
                  if (e.key === 'Escape') setRenaming(false)
                }}
                className="h-6 w-60 rounded border border-accent bg-panel px-2 text-xs font-medium"
                autoFocus
              />
            ) : (
              <div className="truncate text-[13px] font-semibold text-ink">{project.name}</div>
            )}
            <div className="mt-0.5 flex items-center gap-2 text-[11px] text-muted">
              {category ? (
                <span className="inline-flex items-center gap-1">
                  <span
                    className="size-1.5 rounded-full"
                    style={{ backgroundColor: category.color }}
                  />
                  <span>{category.name}</span>
                </span>
              ) : (
                <span>未分类</span>
              )}
            </div>
          </div>
        </div>

        <div className="hidden shrink-0 font-mono text-[11px] text-muted sm:block">
          {project.assetCount} 资产 · {project.canvasCount} 画布 ·{' '}
          {formatRelativeTime(project.updatedAt)}
        </div>

        <div className="flex shrink-0 items-center gap-1" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => onQuickPresent(project.id)}
            className="inline-flex h-7 items-center gap-1 rounded-md border border-line bg-workspace px-2.5 text-[11px] font-medium text-ink opacity-0 transition-opacity hover:border-accent hover:text-accent group-hover:opacity-100"
          >
            <Play size={11} aria-hidden="true" />
            直接演示
          </button>

          <button
            type="button"
            title={project.isStarred ? '取消星标' : '星标置顶'}
            aria-label={project.isStarred ? '取消星标' : '星标置顶'}
            onClick={() => onToggleStar(project)}
            className={`grid size-7 place-items-center rounded-md transition-colors hover:bg-workspace ${
              project.isStarred ? 'text-amber-500' : 'text-muted opacity-0 group-hover:opacity-100'
            }`}
          >
            <Star size={14} fill={project.isStarred ? 'currentColor' : 'none'} aria-hidden="true" />
          </button>

          <div className="relative">
            <button
              type="button"
              title="更多操作"
              aria-label="更多操作"
              onClick={(e) =>
                setMenuAnchor(menuAnchor ? null : e.currentTarget.getBoundingClientRect())
              }
              className="grid size-7 place-items-center rounded-md text-muted hover:bg-workspace hover:text-ink"
            >
              <MoreHorizontal size={14} aria-hidden="true" />
            </button>
            {menuAnchor && createPortal(renderContextMenu(menuAnchor), document.body)}
          </div>
        </div>
      </div>
    )
  }

  return (
    <article
      draggable={!renaming}
      onDragStart={(e) => {
        e.dataTransfer.setData(DND_PROJECT_ID, project.id)
        e.dataTransfer.effectAllowed = 'move'
      }}
      onClick={() => {
        if (!renaming) onOpenEditor(project.id)
      }}
      className="group relative flex cursor-pointer flex-col overflow-hidden rounded-xl border border-line bg-panel transition-all duration-150 hover:-translate-y-0.5 hover:border-accent/45 hover:shadow-md"
    >
      {/* 上半部：16:10 工程点阵底纹封面 */}
      <div className="gallery-blueprint-bg relative aspect-[16/10] w-full overflow-hidden border-b border-line">
        {project.thumbnailDataUrl ? (
          <img
            src={project.thumbnailDataUrl}
            alt={project.name}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="grid h-full w-full place-items-center">
            <EmptyIsometricPlaceholder />
          </div>
        )}

        {/* 右上角星标与菜单 */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute right-2 top-2 flex items-center gap-1"
        >
          <button
            type="button"
            title={project.isStarred ? '取消星标' : '星标置顶'}
            aria-label={project.isStarred ? '取消星标' : '星标置顶'}
            onClick={() => onToggleStar(project)}
            className={`grid size-7 place-items-center rounded-md border border-line/80 bg-panel/90 shadow-2xs backdrop-blur-xs transition-opacity hover:border-accent ${
              project.isStarred
                ? 'text-amber-500 opacity-100'
                : 'text-muted opacity-0 group-hover:opacity-100'
            }`}
          >
            <Star size={13} fill={project.isStarred ? 'currentColor' : 'none'} aria-hidden="true" />
          </button>

          <div className="relative">
            <button
              type="button"
              title="更多操作"
              aria-label="更多操作"
              onClick={(e) =>
                setMenuAnchor(menuAnchor ? null : e.currentTarget.getBoundingClientRect())
              }
              className={`grid size-7 place-items-center rounded-md border border-line/80 bg-panel/90 text-muted shadow-2xs backdrop-blur-xs transition-opacity hover:border-accent hover:text-ink ${
                menuAnchor ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
              }`}
            >
              <MoreHorizontal size={13} aria-hidden="true" />
            </button>
            {menuAnchor && createPortal(renderContextMenu(menuAnchor), document.body)}
          </div>
        </div>

        {/* 悬停浮现快捷操作条 */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-end bg-gradient-to-t from-slate-900/20 via-slate-900/5 to-transparent p-2.5 opacity-0 transition-opacity duration-150 group-hover:opacity-100"
        >
          <button
            type="button"
            onClick={() => onQuickPresent(project.id)}
            className="pointer-events-auto inline-flex h-7 items-center gap-1.5 rounded-md bg-panel/95 px-2.5 text-[11px] font-medium text-ink shadow-sm backdrop-blur-xs transition-colors hover:bg-accent hover:text-white"
          >
            <Play size={11} aria-hidden="true" />
            直接演示
          </button>
        </div>
      </div>

      {/* 下半部：名称 + 分类色点 + 等宽元数据 */}
      <div className="flex flex-col gap-1.5 p-3">
        <div className="flex items-center justify-between gap-2">
          {renaming ? (
            <input
              type="text"
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              onClick={(e) => e.stopPropagation()}
              onBlur={commitRename}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitRename()
                if (e.key === 'Escape') setRenaming(false)
              }}
              className="h-6 w-full rounded border border-accent bg-panel px-1.5 text-[13px] font-semibold"
              autoFocus
            />
          ) : (
            <h3 className="truncate text-[13px] font-semibold text-ink">{project.name}</h3>
          )}

          {category && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-workspace px-2 py-0.5 text-[10px] font-medium text-muted">
              <span
                className="size-1.5 rounded-full"
                style={{ backgroundColor: category.color }}
                aria-hidden="true"
              />
              <span className="max-w-[72px] truncate">{category.name}</span>
            </span>
          )}
        </div>

        <div className="font-mono text-[11px] text-muted">
          {project.assetCount} 资产 · {project.canvasCount} 画布 ·{' '}
          {formatRelativeTime(project.updatedAt)}
        </div>
      </div>
    </article>
  )
}
