import { useReactFlow } from '@xyflow/react'
import { toBlob } from 'html-to-image'
import {
  Camera,
  ChevronRight,
  Download,
  LayoutGrid,
  Play,
  Redo2,
  Search,
  ShieldCheck,
  Sparkles,
  Undo2
} from 'lucide-react'
import { useMemo, useState } from 'react'
import type { PresentationRenderMode } from '../../../../shared/schema'
import { useProjectStore } from '../../store/projectStore'
import { useUiStore } from '../../store/uiStore'
import { lintArchitecture } from '../../utils/archLinter'
import { computeAutoLayout } from '../../utils/autoLayout'
import { PerspectivePopover } from './PerspectivePopover'

const actionBtnClass =
  'inline-flex h-7 items-center gap-1.5 rounded-md border border-line bg-panel px-2.5 text-xs font-medium text-ink transition-colors hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-line disabled:hover:text-ink'
const dividerClass = 'h-5 w-px shrink-0 bg-line'

export function EditorToolbar(): React.JSX.Element {
  const { fitView, getViewport } = useReactFlow()

  const project = useProjectStore((state) => state.project)
  const projectName = project.name
  const canvases = project.canvases
  const assets = project.assets
  const activeCanvasId = useProjectStore((state) => state.activeCanvasId)
  const isDirty = useProjectStore((state) => state.isDirty)
  const isSaving = useProjectStore((state) => state.isSaving)
  const canUndo = useProjectStore((state) => state.past.length > 0)
  const canRedo = useProjectStore((state) => state.future.length > 0)
  const renameProject = useProjectStore((state) => state.renameProject)
  const setCanvasViewport = useProjectStore((state) => state.setCanvasViewport)
  const applyCanvasLayout = useProjectStore((state) => state.applyCanvasLayout)
  const undo = useProjectStore((state) => state.undo)
  const redo = useProjectStore((state) => state.redo)

  const canvasNavStack = useUiStore((state) => state.canvasNavStack)
  const navigateBreadcrumb = useUiStore((state) => state.navigateBreadcrumb)
  const openSearchPalette = useUiStore((state) => state.openSearchPalette)
  const openExportModal = useUiStore((state) => state.openExportModal)
  const openAIArchModal = useUiStore((state) => state.openAIArchModal)
  const openLintDrawer = useUiStore((state) => state.openLintDrawer)
  const showToast = useUiStore((state) => state.showToast)
  const renderMode = useUiStore((state) => state.renderMode)
  const setRenderMode = useUiStore((state) => state.setRenderMode)
  const cardDensity = useUiStore((state) => state.cardDensity)
  const setCardDensity = useUiStore((state) => state.setCardDensity)
  const enterPresentation = useUiStore((state) => state.enterPresentation)

  const [editingName, setEditingName] = useState(false)
  const [draftName, setDraftName] = useState(projectName)
  const [layingOut, setLayingOut] = useState(false)

  const lintBadge = useMemo(() => {
    const issues = lintArchitecture(project)
    const errors = issues.filter((i) => i.severity === 'error').length
    const warnings = issues.filter((i) => i.severity === 'warning').length
    return { errors, warnings, total: issues.length }
  }, [project])

  const handleCopyPngToClipboard = async (): Promise<void> => {
    try {
      let blob: Blob | null = null
      if (renderMode === '2d') {
        const viewportEl = document.getElementById('arch-canvas-viewport')
        if (!viewportEl) throw new Error('未找到 2D 画布')
        blob = await toBlob(viewportEl, {
          pixelRatio: 2,
          filter: (domNode) => {
            if (!(domNode instanceof HTMLElement)) return true
            if (domNode.dataset.exportIgnore === 'true') return false
            if (domNode.classList.contains('react-flow__controls')) return false
            return true
          }
        })
      } else {
        const glCanvas = document.querySelector<HTMLCanvasElement>(
          '[data-arch-webgl-host="true"] canvas'
        )
        if (!glCanvas) throw new Error('未找到 3D 视图')
        blob = await new Promise<Blob | null>((resolve) => glCanvas.toBlob(resolve, 'image/png'))
      }
      if (!blob) throw new Error('生成 PNG 图像失败')
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
      showToast('已复制透明高清 PNG 到剪贴板，可直接 Ctrl+V 粘贴到文档')
    } catch (err) {
      showToast(err instanceof Error ? err.message : '复制图像失败')
    }
  }

  const commitName = (): void => {
    setEditingName(false)
    const trimmed = draftName.trim()
    if (trimmed && trimmed !== projectName) {
      renameProject(trimmed)
      showToast(`已重命名为「${trimmed}」`)
    }
  }

  const handleAutoLayout = async (): Promise<void> => {
    const activeCanvas = canvases[activeCanvasId]
    if (!activeCanvas || activeCanvas.nodes.length === 0 || layingOut) return
    setLayingOut(true)
    try {
      const updates = await computeAutoLayout(activeCanvas, assets)
      applyCanvasLayout(activeCanvasId, updates)
      window.requestAnimationFrame(() => {
        void fitView({ padding: 0.16, duration: 240 })
      })
      showToast('已按层级自动整理布局')
    } catch (err) {
      showToast(err instanceof Error ? err.message : '自动排版失败')
    } finally {
      setLayingOut(false)
    }
  }

  const breadcrumbs = canvasNavStack
    .map((id) => canvases[id])
    .filter((item): item is NonNullable<typeof item> => Boolean(item))

  return (
    <div className="flex h-10 shrink-0 items-center justify-between gap-3 border-b border-line bg-panel px-3.5">
      {/* 左侧：方案名称编辑 + 层级面包屑 + 静默自动保存指示点 */}
      <nav aria-label="面包屑" className="flex min-w-0 items-center gap-1 text-xs">
        {editingName ? (
          <input
            type="text"
            value={draftName}
            onChange={(e) => setDraftName(e.target.value)}
            onBlur={commitName}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitName()
              if (e.key === 'Escape') setEditingName(false)
            }}
            className="h-7 w-40 rounded border border-accent bg-panel px-2 text-xs font-medium"
            autoFocus
          />
        ) : (
          <button
            type="button"
            title="点击重命名方案"
            className="flex min-w-0 items-center gap-1.5 rounded px-1.5 py-1 text-ink hover:bg-workspace"
            onClick={() => {
              setDraftName(projectName)
              setEditingName(true)
            }}
          >
            <span className="max-w-[160px] truncate text-[13px] font-semibold">{projectName}</span>
          </button>
        )}

        {breadcrumbs.map((crumb, index) => {
          const isCurrent = index === breadcrumbs.length - 1
          return (
            <span key={crumb.id} className="hidden min-w-0 items-center gap-1 sm:flex">
              <ChevronRight className="shrink-0 text-muted" size={13} aria-hidden="true" />
              {isCurrent ? (
                <span
                  className="max-w-[150px] truncate text-xs font-medium text-ink"
                  aria-current="page"
                >
                  {crumb.name}
                </span>
              ) : (
                <button
                  type="button"
                  className="max-w-[130px] truncate rounded px-1.5 py-0.5 text-xs text-muted hover:bg-workspace hover:text-ink"
                  onClick={() => {
                    setCanvasViewport(activeCanvasId, getViewport())
                    navigateBreadcrumb(index)
                  }}
                >
                  {crumb.name}
                </button>
              )}
            </span>
          )
        })}

        {(isDirty || isSaving) && (
          <span
            title={isSaving ? '正在自动保存...' : '有改动待自动保存'}
            aria-label={isSaving ? '正在自动保存' : '有改动待自动保存'}
            className={`ml-1.5 size-1.5 shrink-0 rounded-full transition-colors ${
              isSaving ? 'animate-pulse bg-accent' : 'bg-slate-400'
            }`}
          />
        )}
      </nav>

      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          title="全局搜索资产、IP、端口 (Ctrl+K)"
          className="inline-flex h-7 w-24 items-center gap-1.5 rounded-md border border-line bg-workspace px-2.5 text-xs text-muted transition-colors hover:border-accent hover:text-ink lg:w-40 xl:w-52 2xl:w-60"
          onClick={openSearchPalette}
        >
          <Search size={12} className="shrink-0" aria-hidden="true" />
          <span className="hidden truncate lg:inline">搜资产 / IP / 端口</span>
          <kbd className="ml-auto shrink-0 rounded border border-line bg-panel px-1 font-mono text-[10px]">
            Ctrl+K
          </kbd>
        </button>

        <span role="separator" aria-orientation="vertical" className={dividerClass} />

        <div
          role="group"
          aria-label="视图模式"
          className="flex items-center rounded-md border border-line bg-workspace p-0.5 text-xs"
        >
          {(
            [
              { id: '2d', label: '2D' },
              { id: '3d-layered', label: '3D分层' },
              { id: '3d-sandbox', label: '3D沙盘' }
            ] as Array<{ id: PresentationRenderMode; label: string }>
          ).map((mode) => (
            <button
              key={mode.id}
              type="button"
              onClick={() => setRenderMode(mode.id)}
              className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors ${
                renderMode === mode.id
                  ? 'bg-panel text-accent shadow-2xs'
                  : 'text-muted hover:text-ink'
              }`}
            >
              {mode.label}
            </button>
          ))}
        </div>

        {renderMode === '2d' && (
          <div
            role="group"
            aria-label="卡片信息密度"
            title="切换 2D 节点卡片信息密度"
            className="hidden items-center rounded-md border border-line bg-workspace p-0.5 text-[11px] xl:flex"
          >
            {(
              [
                { id: 'compact', label: '紧凑' },
                { id: 'standard', label: '标准' },
                { id: 'detailed', label: '详尽' }
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setCardDensity(item.id)}
                className={`rounded px-1.5 py-0.5 font-medium transition-colors ${
                  cardDensity === item.id
                    ? 'bg-panel text-accent shadow-2xs'
                    : 'text-muted hover:text-ink'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}

        <button
          type="button"
          title="按层级自动整理画布布局"
          disabled={
            renderMode !== '2d' || layingOut || (canvases[activeCanvasId]?.nodes.length ?? 0) === 0
          }
          className={actionBtnClass}
          onClick={() => void handleAutoLayout()}
        >
          <LayoutGrid size={13} aria-hidden="true" />
          <span className="hidden md:inline">自动整理</span>
        </button>

        <span role="separator" aria-orientation="vertical" className={dividerClass} />

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            title="撤销 (Ctrl+Z)"
            aria-label="撤销"
            disabled={!canUndo}
            className="inline-flex size-7 items-center justify-center rounded text-ink hover:bg-workspace hover:text-accent disabled:cursor-not-allowed disabled:opacity-35"
            onClick={undo}
          >
            <Undo2 size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            title="重做 (Ctrl+Y)"
            aria-label="重做"
            disabled={!canRedo}
            className="inline-flex size-7 items-center justify-center rounded text-ink hover:bg-workspace hover:text-accent disabled:cursor-not-allowed disabled:opacity-35"
            onClick={redo}
          >
            <Redo2 size={14} aria-hidden="true" />
          </button>
        </div>

        <span role="separator" aria-orientation="vertical" className={dividerClass} />

        <button
          type="button"
          title="AI 文生架构或配置文件反解建图"
          className={actionBtnClass}
          onClick={() => openAIArchModal('ai')}
        >
          <Sparkles size={13} className="text-accent" aria-hidden="true" />
          <span className="hidden lg:inline">AI 建图</span>
        </button>

        <PerspectivePopover />

        <button
          type="button"
          title="架构健康度与规范自动体检"
          className={actionBtnClass}
          onClick={openLintDrawer}
        >
          <ShieldCheck size={13} aria-hidden="true" />
          <span className="hidden lg:inline">体检</span>
          {lintBadge.errors > 0 ? (
            <span className="size-1.5 rounded-full bg-rose-500" />
          ) : lintBadge.warnings > 0 ? (
            <span className="size-1.5 rounded-full bg-amber-500" />
          ) : null}
        </button>

        <span role="separator" aria-orientation="vertical" className={dividerClass} />

        <button
          type="button"
          title="复制当前画布透明高清 PNG 到剪贴板"
          className="inline-flex size-7 items-center justify-center rounded-md border border-line bg-panel text-muted hover:border-accent hover:text-accent"
          onClick={() => void handleCopyPngToClipboard()}
        >
          <Camera size={13} aria-hidden="true" />
        </button>

        <button type="button" className={actionBtnClass} onClick={openExportModal}>
          <Download size={13} aria-hidden="true" />
          <span>导出方案</span>
        </button>

        <button
          type="button"
          className="inline-flex h-7 items-center gap-1.5 rounded-md bg-accent px-3 text-xs font-medium text-white shadow-2xs transition-opacity hover:opacity-90"
          onClick={() => enterPresentation(renderMode === '2d' ? '3d-layered' : renderMode)}
        >
          <Play size={12} aria-hidden="true" />
          开始演示
        </button>
      </div>
    </div>
  )
}
