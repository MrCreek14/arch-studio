import { Bookmark, ChevronLeft, ChevronRight, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import type { CameraBookmark, PresentationRenderMode } from '../../../../shared/schema'

const MODE_BADGE: Record<PresentationRenderMode, string> = {
  '2d': '2D',
  '3d-layered': '分层',
  '3d-sandbox': '沙盘'
}

interface BookmarkBarProps {
  bookmarks: CameraBookmark[]
  activeBookmarkId: string | null
  editable?: boolean
  inDock?: boolean
  onSelectBookmark: (bookmark: CameraBookmark) => void
  onPrev: () => void
  onNext: () => void
  onAddCurrent?: () => void
  onRename?: (id: string, title: string) => void
  onDelete?: (id: string) => void
  onMove?: (id: string, direction: -1 | 1) => void
}

export function BookmarkBar({
  bookmarks,
  activeBookmarkId,
  editable = false,
  inDock = false,
  onSelectBookmark,
  onPrev,
  onNext,
  onAddCurrent,
  onRename,
  onDelete,
  onMove
}: BookmarkBarProps): React.JSX.Element {
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draftTitle, setDraftTitle] = useState('')

  const commitRename = (id: string): void => {
    const trimmed = draftTitle.trim()
    setEditingId(null)
    if (trimmed && onRename) {
      onRename(id, trimmed)
    }
  }

  return (
    <div
      className={`pointer-events-auto flex items-center gap-1.5 px-3 py-1.5 text-xs ${
        inDock
          ? 'min-w-0 flex-1'
          : 'max-w-[92vw] rounded-full border border-line bg-panel/90 shadow-lg backdrop-blur-md'
      }`}
    >
      <div className="flex shrink-0 items-center gap-1 pr-1 text-muted">
        <Bookmark size={13} aria-hidden="true" />
        <span className={`text-[11px] font-medium ${inDock ? 'sr-only' : 'hidden sm:inline'}`}>
          视角书签
        </span>
      </div>

      <button
        type="button"
        title="上一个视角 (←)"
        aria-label="上一个视角"
        disabled={bookmarks.length === 0}
        className="grid size-7 shrink-0 place-items-center rounded-full border border-line bg-workspace text-ink hover:border-accent hover:text-accent disabled:opacity-40"
        onClick={onPrev}
      >
        <ChevronLeft size={14} aria-hidden="true" />
      </button>

      <div className="flex min-w-0 max-w-[58vw] items-center gap-1.5 overflow-x-auto px-0.5">
        {bookmarks.length === 0 ? (
          <span className="px-2 text-[11px] text-muted">
            {editable ? '调整好画布或 3D 机位后，点击右侧保存视角书签' : '暂无视角书签'}
          </span>
        ) : (
          bookmarks.map((bm, index) => {
            const isActive = bm.id === activeBookmarkId
            const isEditing = editingId === bm.id
            return (
              <div
                key={bm.id}
                className={`group flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 transition-colors ${
                  isActive
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-line bg-workspace/70 text-ink hover:border-accent/60'
                }`}
              >
                {isEditing ? (
                  <input
                    type="text"
                    value={draftTitle}
                    onChange={(e) => setDraftTitle(e.target.value)}
                    onBlur={() => commitRename(bm.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commitRename(bm.id)
                      if (e.key === 'Escape') setEditingId(null)
                    }}
                    className="h-5 w-28 rounded border border-accent bg-panel px-1.5 text-xs text-ink"
                    autoFocus
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => onSelectBookmark(bm)}
                    onDoubleClick={() => {
                      if (!editable || !onRename) return
                      setDraftTitle(bm.title)
                      setEditingId(bm.id)
                    }}
                    title={editable ? '点击运镜跳转，双击重命名' : bm.title}
                    className="flex items-center gap-1.5 text-left"
                  >
                    <span className="rounded bg-panel px-1 py-0.2 text-[10px] font-medium text-muted">
                      {MODE_BADGE[bm.renderMode]}
                    </span>
                    <span className="max-w-[140px] truncate font-medium">{bm.title}</span>
                  </button>
                )}

                {editable && !isEditing && (
                  <div className="hidden items-center gap-0.5 pl-0.5 group-hover:flex">
                    {onMove && index > 0 && (
                      <button
                        type="button"
                        title="前移"
                        className="rounded p-0.5 text-muted hover:text-ink"
                        onClick={() => onMove(bm.id, -1)}
                      >
                        <ChevronLeft size={11} aria-hidden="true" />
                      </button>
                    )}
                    {onMove && index < bookmarks.length - 1 && (
                      <button
                        type="button"
                        title="后移"
                        className="rounded p-0.5 text-muted hover:text-ink"
                        onClick={() => onMove(bm.id, 1)}
                      >
                        <ChevronRight size={11} aria-hidden="true" />
                      </button>
                    )}
                    {onDelete && (
                      <button
                        type="button"
                        title="删除书签"
                        className="rounded p-0.5 text-muted hover:text-rose-600"
                        onClick={() => onDelete(bm.id)}
                      >
                        <Trash2 size={11} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            )
          })
        )}
      </div>

      <button
        type="button"
        title="下一个视角 (→)"
        aria-label="下一个视角"
        disabled={bookmarks.length === 0}
        className="grid size-7 shrink-0 place-items-center rounded-full border border-line bg-workspace text-ink hover:border-accent hover:text-accent disabled:opacity-40"
        onClick={onNext}
      >
        <ChevronRight size={14} aria-hidden="true" />
      </button>

      {editable && onAddCurrent && (
        <button
          type="button"
          className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full bg-accent px-2.5 text-xs font-medium text-white hover:opacity-90"
          onClick={onAddCurrent}
        >
          <Plus size={13} aria-hidden="true" />
          保存当前视角
        </button>
      )}
    </div>
  )
}
