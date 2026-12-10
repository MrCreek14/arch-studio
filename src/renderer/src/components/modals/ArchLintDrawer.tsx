import { useReactFlow } from '@xyflow/react'
import { AlertCircle, AlertTriangle, CheckCircle2, Info, ShieldCheck, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useProjectStore } from '../../store/projectStore'
import { useUiStore } from '../../store/uiStore'
import { lintArchitecture, type LintSeverity } from '../../utils/archLinter'
import { findCanvasPath } from '../../utils/canvasGeometry'

export function ArchLintDrawer(): React.JSX.Element | null {
  const { getViewport } = useReactFlow()
  const open = useUiStore((state) => state.lintDrawerOpen)
  const closeDrawer = useUiStore((state) => state.closeLintDrawer)
  const jumpToCanvasPath = useUiStore((state) => state.jumpToCanvasPath)
  const requestFocus = useUiStore((state) => state.requestFocus)
  const selectEdge = useUiStore((state) => state.selectEdge)
  const setRenderMode = useUiStore((state) => state.setRenderMode)
  const renderMode = useUiStore((state) => state.renderMode)

  const project = useProjectStore((state) => state.project)
  const activeCanvasId = useProjectStore((state) => state.activeCanvasId)
  const setCanvasViewport = useProjectStore((state) => state.setCanvasViewport)

  const [filter, setFilter] = useState<'all' | LintSeverity>('all')

  const issues = useMemo(() => (open ? lintArchitecture(project) : []), [open, project])
  const filteredIssues = useMemo(
    () => (filter === 'all' ? issues : issues.filter((item) => item.severity === filter)),
    [filter, issues]
  )

  if (!open) return null

  const errorCount = issues.filter((i) => i.severity === 'error').length
  const warningCount = issues.filter((i) => i.severity === 'warning').length
  const infoCount = issues.filter((i) => i.severity === 'info').length

  const handleLocate = (issue: (typeof issues)[number]): void => {
    const targetCanvasId = issue.canvasId ?? project.rootCanvasId
    if (targetCanvasId !== activeCanvasId) {
      if (renderMode === '2d') {
        setCanvasViewport(activeCanvasId, getViewport())
      }
      jumpToCanvasPath(findCanvasPath(project, targetCanvasId))
    }
    if (renderMode !== '2d') {
      setRenderMode('2d')
    }
    if (issue.relationId) {
      const canvas = project.canvases[targetCanvasId]
      const viewEdge = canvas?.edges.find((e) => e.relationId === issue.relationId)
      if (viewEdge) {
        selectEdge(viewEdge.id, issue.relationId)
        return
      }
    }
    if (issue.assetId) {
      requestFocus(issue.assetId)
    }
  }

  return (
    <div
      role="dialog"
      aria-label="架构健康度体检"
      className="fixed inset-y-10 right-0 z-40 flex w-[min(92vw,390px)] flex-col border-l border-line bg-panel shadow-2xl"
    >
      <header className="flex items-center justify-between border-b border-line px-4 py-3">
        <div className="flex items-center gap-2">
          <ShieldCheck size={16} className="text-accent" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-ink">架构健康度体检</h2>
        </div>
        <button
          type="button"
          aria-label="关闭体检面板"
          className="rounded p-1 text-muted hover:bg-workspace hover:text-ink"
          onClick={closeDrawer}
        >
          <X size={15} aria-hidden="true" />
        </button>
      </header>

      <div className="grid grid-cols-4 gap-1.5 border-b border-line bg-workspace/50 p-3 text-[11px]">
        <button
          type="button"
          onClick={() => setFilter('all')}
          className={`rounded-md border px-2 py-1.5 text-center font-medium ${
            filter === 'all'
              ? 'border-accent bg-accent-soft text-accent'
              : 'border-line bg-panel text-ink'
          }`}
        >
          全部 ({issues.length})
        </button>
        <button
          type="button"
          onClick={() => setFilter('error')}
          className={`rounded-md border px-2 py-1.5 text-center font-medium ${
            filter === 'error'
              ? 'border-rose-400 bg-rose-50 text-rose-700'
              : 'border-line bg-panel text-rose-600'
          }`}
        >
          冲突 ({errorCount})
        </button>
        <button
          type="button"
          onClick={() => setFilter('warning')}
          className={`rounded-md border px-2 py-1.5 text-center font-medium ${
            filter === 'warning'
              ? 'border-amber-400 bg-amber-50 text-amber-700'
              : 'border-line bg-panel text-amber-600'
          }`}
        >
          隐患 ({warningCount})
        </button>
        <button
          type="button"
          onClick={() => setFilter('info')}
          className={`rounded-md border px-2 py-1.5 text-center font-medium ${
            filter === 'info'
              ? 'border-sky-400 bg-sky-50 text-sky-700'
              : 'border-line bg-panel text-muted'
          }`}
        >
          建议 ({infoCount})
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-3 text-xs">
        {filteredIssues.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-line py-12 text-center">
            <CheckCircle2 size={28} className="text-emerald-500" aria-hidden="true" />
            <p className="mt-2 font-medium text-ink">未发现架构规范隐患</p>
            <p className="mt-1 text-[11px] text-muted">
              当前资源连接、IP 分配与关键层冗余标识均处于良好状态
            </p>
          </div>
        ) : (
          <ul className="space-y-2">
            {filteredIssues.map((issue) => (
              <li key={issue.id}>
                <button
                  type="button"
                  onClick={() => handleLocate(issue)}
                  className="w-full rounded-lg border border-line bg-workspace/40 p-3 text-left transition-colors hover:border-accent hover:bg-accent-soft/40"
                >
                  <div className="flex items-start gap-2">
                    {issue.severity === 'error' ? (
                      <AlertCircle size={14} className="mt-0.5 shrink-0 text-rose-600" />
                    ) : issue.severity === 'warning' ? (
                      <AlertTriangle size={14} className="mt-0.5 shrink-0 text-amber-600" />
                    ) : (
                      <Info size={14} className="mt-0.5 shrink-0 text-sky-600" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-ink">{issue.title}</div>
                      <p className="mt-1 text-[11px] leading-4 text-muted">{issue.detail}</p>
                      <span className="mt-1.5 inline-block text-[10px] font-medium text-accent">
                        点击定位到画布 →
                      </span>
                    </div>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
