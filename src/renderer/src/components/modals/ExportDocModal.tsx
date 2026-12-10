import { useReactFlow } from '@xyflow/react'
import { toPng, toSvg } from 'html-to-image'
import {
  Copy,
  FileArchive,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Globe,
  Presentation,
  Video,
  X
} from 'lucide-react'
import { useMemo, useState, type RefObject } from 'react'
import type { CanvasImageCapture, PptxSlideCapture } from '../../../../shared/ipc-channels'
import { exportCanvasToMermaid } from '../../../../shared/mermaidCodec'
import type { CanvasView, PresentationRenderMode } from '../../../../shared/schema'
import type { CameraRigHandle } from '../../scene3d/CameraRig'
import { useProjectStore } from '../../store/projectStore'
import { useUiStore } from '../../store/uiStore'
import { StratumLogo } from '../brand/StratumLogo'
import { VideoExportConfigFields } from '../presentation/VideoExportConfigFields'
import { Select } from '../ui/Select'

function nextAnimationFrame(): Promise<void> {
  return new Promise((resolve) => window.requestAnimationFrame(() => resolve()))
}

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms))
}

export function ExportDocModal({
  cameraRigRef
}: {
  cameraRigRef: RefObject<CameraRigHandle | null>
}): React.JSX.Element | null {
  const open = useUiStore((state) => state.exportModalOpen)
  const closeModal = useUiStore((state) => state.closeExportModal)
  const openAIArchModal = useUiStore((state) => state.openAIArchModal)
  const enterPresentation = useUiStore((state) => state.enterPresentation)
  const setRenderMode = useUiStore((state) => state.setRenderMode)
  const requestVideoExport = useUiStore((state) => state.requestVideoExport)
  const showToast = useUiStore((state) => state.showToast)

  const project = useProjectStore((state) => state.project)
  const activeCanvasId = useProjectStore((state) => state.activeCanvasId)
  const setActiveCanvasId = useProjectStore((state) => state.setActiveCanvasId)
  const setCanvasViewport = useProjectStore((state) => state.setCanvasViewport)
  const { fitView, getViewport, setViewport } = useReactFlow()

  const canvasList = useMemo(() => {
    const rootCanvas = project.canvases[project.rootCanvasId]
    if (!rootCanvas) return Object.values(project.canvases)

    const result: CanvasView[] = []
    const visited = new Set<string>([rootCanvas.id])
    const queue: CanvasView[] = [rootCanvas]

    while (queue.length > 0) {
      const current = queue.shift()!
      result.push(current)
      for (const viewNode of current.nodes) {
        const childId = project.assets[viewNode.assetId]?.childCanvasId
        if (!childId || visited.has(childId)) continue
        const childCanvas = project.canvases[childId]
        if (!childCanvas) continue
        visited.add(childId)
        queue.push(childCanvas)
      }
    }
    return result
  }, [project.assets, project.canvases, project.rootCanvasId])

  const [format, setFormat] = useState<'excel' | 'pdf' | 'html' | 'pptx' | 'video' | 'interop'>(
    'excel'
  )
  const [pptxSource, setPptxSource] = useState<'script' | 'canvases'>('script')
  const [pptxScriptId, setPptxScriptId] = useState('')
  const [deselectedIds, setDeselectedIds] = useState<Record<string, boolean>>({})
  const [htmlDefaultMode, setHtmlDefaultMode] = useState<PresentationRenderMode>('3d-layered')
  const [htmlIncludeSubs, setHtmlIncludeSubs] = useState(true)
  const [htmlDefaultToScript, setHtmlDefaultToScript] = useState(true)
  const [htmlExecutiveMode, setHtmlExecutiveMode] = useState(false)
  const [htmlBrandWatermark, setHtmlBrandWatermark] = useState<'minimal' | 'custom' | 'hidden'>(
    'minimal'
  )
  const [htmlCustomBrandText, setHtmlCustomBrandText] = useState('')
  const [redactSensitive, setRedactSensitive] = useState(false)
  const [videoScriptId, setVideoScriptId] = useState('')
  const [videoResolution, setVideoResolution] = useState<'1080p' | '720p'>('1080p')
  const [videoFormat, setVideoFormat] = useState<'mp4' | 'webm'>('mp4')
  const [videoShowSubtitles, setVideoShowSubtitles] = useState(true)
  const [videoShowDetailCard, setVideoShowDetailCard] = useState(true)
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const mermaidCode = useMemo(
    () => (open && format === 'interop' ? exportCanvasToMermaid(project, activeCanvasId) : ''),
    [activeCanvasId, format, open, project]
  )

  if (!open) return null

  const selectedCanvasIds = canvasList
    .filter((canvas) => !deselectedIds[canvas.id])
    .map((canvas) => canvas.id)

  const resolvedVideoScript =
    project.scripts.find((s) => s.id === videoScriptId) ?? project.scripts[0] ?? null
  const resolvedPptxScript =
    project.scripts.find((s) => s.id === pptxScriptId) ?? project.scripts[0] ?? null

  const handleClose = (): void => {
    if (exporting) return
    setError(null)
    closeModal()
  }

  const handleExportExcel = async (): Promise<void> => {
    setError(null)
    try {
      const defaultName = `${project.name || '架构方案'}-资源与端口清单.xlsx`
      let targetPath = await window.archAPI.files.choose('export-excel', defaultName)
      if (!targetPath) return
      if (!/\.xlsx$/i.test(targetPath)) {
        targetPath = `${targetPath}.xlsx`
      }
      setExporting(true)
      await window.archAPI.export.excel(targetPath, project)
      closeModal()
      showToast('已导出 Excel 落地清单', {
        actions: [
          {
            label: '在文件夹中打开',
            onClick: () => void window.archAPI.shell.showInFolder(targetPath)
          }
        ]
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : '导出 Excel 失败')
    } finally {
      setExporting(false)
    }
  }

  const handleExportPdf = async (): Promise<void> => {
    setError(null)
    try {
      const defaultName = `${project.name || '架构方案'}-方案书.pdf`
      let targetPath = await window.archAPI.files.choose('export-pdf', defaultName)
      if (!targetPath) return
      if (!/\.pdf$/i.test(targetPath)) {
        targetPath = `${targetPath}.pdf`
      }

      setExporting(true)
      const originCanvasId = activeCanvasId
      const originMode = useUiStore.getState().renderMode
      const originViewport = originMode === '2d' ? getViewport() : undefined
      const originCamera = cameraRigRef.current?.getCurrentCameraState()
      if (originViewport) setCanvasViewport(originCanvasId, originViewport)

      const captures: CanvasImageCapture[] = []
      const workspaceBg =
        window.getComputedStyle(document.documentElement).getPropertyValue('--workspace').trim() ||
        '#f8fafc'

      if (selectedCanvasIds.length > 0) {
        try {
          if (originMode !== '2d') {
            setRenderMode('2d')
            await waitMs(120)
          }
          const viewportEl = document.getElementById('arch-canvas-viewport')
          if (!viewportEl) throw new Error('无法采集架构画布')
          for (const cid of selectedCanvasIds) {
            const targetCanvas = project.canvases[cid]
            setActiveCanvasId(cid)
            await waitMs(120)
            await nextAnimationFrame()
            await fitView({ padding: 0.14, duration: 0 })
            await nextAnimationFrame()
            await nextAnimationFrame()

            const dataUrl = await toPng(viewportEl, {
              pixelRatio: 2,
              backgroundColor: workspaceBg,
              filter: (domNode) => {
                if (!(domNode instanceof HTMLElement)) return true
                if (domNode.dataset.exportIgnore === 'true') return false
                if (domNode.classList.contains('react-flow__controls')) return false
                return true
              }
            })
            captures.push({
              canvasId: cid,
              canvasName: targetCanvas.name,
              dataUrl
            })
          }
        } finally {
          setActiveCanvasId(originCanvasId)
          if (originViewport) {
            await nextAnimationFrame()
            await setViewport(originViewport, { duration: 0 })
          } else {
            setRenderMode(originMode)
            if (originCamera) {
              await waitMs(120)
              cameraRigRef.current?.flyTo(originCamera, 0)
            }
          }
        }
      }

      await window.archAPI.export.pdf(targetPath, { project, captures, redactSensitive })
      closeModal()
      showToast('已导出 PDF 方案书', {
        actions: [
          {
            label: '在文件夹中打开',
            onClick: () => void window.archAPI.shell.showInFolder(targetPath)
          }
        ]
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : '导出 PDF 方案书失败')
    } finally {
      setExporting(false)
    }
  }

  const handleExportHtml = async (): Promise<void> => {
    setError(null)
    try {
      const defaultName = `${project.name || '架构方案'}-交互演示.html`
      let targetPath = await window.archAPI.files.choose('export-html', defaultName)
      if (!targetPath) return
      if (!/\.html?$/i.test(targetPath)) {
        targetPath = `${targetPath}.html`
      }
      setExporting(true)
      await window.archAPI.export.html(targetPath, {
        project,
        defaultRenderMode: htmlDefaultMode,
        title: `${project.name || '架构方案'} · 交互演示`,
        includeSubCanvases: htmlIncludeSubs,
        defaultToScript: htmlDefaultToScript && project.scripts.length > 0,
        theme: useUiStore.getState().theme,
        redactSensitive,
        executiveMode: htmlExecutiveMode,
        brandWatermark: htmlBrandWatermark,
        customBrandText: htmlCustomBrandText
      })
      closeModal()
      showToast('已导出离线交互演示 HTML', {
        actions: [
          {
            label: '用默认浏览器预览',
            variant: 'primary',
            onClick: () => void window.archAPI.shell.openPath(targetPath)
          },
          {
            label: '在文件夹中打开',
            onClick: () => void window.archAPI.shell.showInFolder(targetPath)
          }
        ]
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : '导出离线 HTML 失败')
    } finally {
      setExporting(false)
    }
  }

  const handleExportVideo = (): void => {
    if (!resolvedVideoScript || resolvedVideoScript.steps.length === 0) {
      setError('当前方案暂无 AI 演播剧本，请先进入「开始演示」点击「AI 规划流程」生成剧本')
      return
    }
    requestVideoExport({
      scriptId: resolvedVideoScript.id,
      resolution: videoResolution,
      format: videoFormat,
      showSubtitles: videoShowSubtitles,
      showDetailCard: videoShowDetailCard
    })
    closeModal()
    enterPresentation(
      resolvedVideoScript.steps[0]?.renderMode === '3d-sandbox' ? '3d-sandbox' : '3d-layered'
    )
  }

  const handleExportSvg = async (): Promise<void> => {
    setError(null)
    try {
      const defaultName = `${project.name || '架构方案'}.svg`
      let targetPath = await window.archAPI.files.choose('export-svg', defaultName)
      if (!targetPath) return
      if (!/\.svg$/i.test(targetPath)) targetPath = `${targetPath}.svg`
      setExporting(true)

      const originMode = useUiStore.getState().renderMode
      const originViewport = originMode === '2d' ? getViewport() : undefined
      try {
        if (originMode !== '2d') {
          setRenderMode('2d')
          await waitMs(140)
        }
        const viewportEl = document.getElementById('arch-canvas-viewport')
        if (!viewportEl) throw new Error('无法采集 2D 画布 SVG')
        await fitView({ padding: 0.14, duration: 0 })
        await nextAnimationFrame()
        const svgDataUrl = await toSvg(viewportEl, {
          filter: (domNode) => {
            if (!(domNode instanceof HTMLElement)) return true
            if (domNode.dataset.exportIgnore === 'true') return false
            if (domNode.classList.contains('react-flow__controls')) return false
            return true
          }
        })
        const svgText = decodeURIComponent(
          svgDataUrl.replace(/^data:image\/svg\+xml;charset=utf-8,/, '')
        )
        await window.archAPI.export.svg(targetPath, svgText)
        closeModal()
        showToast('已导出矢量 SVG 架构图')
      } finally {
        if (originViewport) {
          await setViewport(originViewport, { duration: 0 })
        } else {
          setRenderMode(originMode)
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '导出 SVG 失败')
    } finally {
      setExporting(false)
    }
  }

  const handleExportPptx = async (): Promise<void> => {
    setError(null)
    try {
      const defaultName = `${project.name || '架构方案'}-架构汇报.pptx`
      let targetPath = await window.archAPI.files.choose('export-pptx', defaultName)
      if (!targetPath) return
      if (!/\.pptx$/i.test(targetPath)) targetPath = `${targetPath}.pptx`

      setExporting(true)
      const originCanvasId = activeCanvasId
      const originMode = useUiStore.getState().renderMode
      const originViewport = originMode === '2d' ? getViewport() : undefined
      const originCamera = cameraRigRef.current?.getCurrentCameraState()
      if (originViewport) setCanvasViewport(originCanvasId, originViewport)

      const workspaceBg =
        window.getComputedStyle(document.documentElement).getPropertyValue('--workspace').trim() ||
        '#f8fafc'

      const captureCanvas2dPng = async (cid: string): Promise<string> => {
        if (useUiStore.getState().renderMode !== '2d') {
          setRenderMode('2d')
          await waitMs(150)
        }
        const viewportEl = document.getElementById('arch-canvas-viewport')
        if (!viewportEl) throw new Error('无法采集 2D 架构视图')
        setActiveCanvasId(cid)
        await waitMs(120)
        await nextAnimationFrame()
        await fitView({ padding: 0.14, duration: 0 })
        await nextAnimationFrame()
        await nextAnimationFrame()
        return toPng(viewportEl, {
          pixelRatio: 2,
          backgroundColor: workspaceBg,
          filter: (domNode) => {
            if (!(domNode instanceof HTMLElement)) return true
            if (domNode.dataset.exportIgnore === 'true') return false
            if (domNode.classList.contains('react-flow__controls')) return false
            return true
          }
        })
      }

      const captureScene3dPng = async (
        cid: string,
        mode: PresentationRenderMode,
        camera3d?: { position: [number, number, number]; target: [number, number, number] }
      ): Promise<string> => {
        setActiveCanvasId(cid)
        if (useUiStore.getState().renderMode !== mode) {
          setRenderMode(mode)
          await waitMs(220)
        } else {
          await waitMs(80)
        }
        if (camera3d) {
          cameraRigRef.current?.flyTo(camera3d, 0)
          await waitMs(180)
        }
        await nextAnimationFrame()
        await nextAnimationFrame()
        const glCanvas = document.querySelector<HTMLCanvasElement>(
          '[data-arch-webgl-host="true"] canvas'
        )
        if (!glCanvas) return captureCanvas2dPng(cid)
        return glCanvas.toDataURL('image/png')
      }

      const slides: PptxSlideCapture[] = []
      try {
        slides.push({
          title: project.name || '系统架构汇报',
          subtitle: project.description || '由 层构 Stratum 生成 · 全栈系统架构与演播汇报',
          notes: `方案共包含 ${Object.keys(project.assets).length} 项资产、${Object.keys(project.relations).length} 条关系链路。`,
          isCover: true
        })

        const useScript =
          pptxSource === 'script' && resolvedPptxScript && resolvedPptxScript.steps.length > 0
        if (useScript && resolvedPptxScript) {
          for (const step of resolvedPptxScript.steps) {
            if (step.slideKind === 'cover' || step.slideKind === 'section') {
              slides.push({
                title: step.title,
                subtitle: step.slideSubtitle,
                notes: step.narration,
                isCover: true
              })
              continue
            }
            const cid = project.canvases[step.canvasId] ? step.canvasId : project.rootCanvasId
            const imageDataUrl =
              step.renderMode === '2d'
                ? await captureCanvas2dPng(cid)
                : await captureScene3dPng(cid, step.renderMode, step.camera3d)
            slides.push({
              title: step.title,
              subtitle: `${project.canvases[cid]?.name ?? '画布'} · ${step.renderMode === '2d' ? '2D 平面' : step.renderMode === '3d-sandbox' ? '3D 沙盘' : '3D 分层'}`,
              notes: step.narration,
              imageDataUrl
            })
          }
        } else {
          for (const cid of selectedCanvasIds) {
            const canvas = project.canvases[cid]
            if (!canvas) continue
            const imageDataUrl = await captureCanvas2dPng(cid)
            slides.push({
              title: canvas.name,
              subtitle: `包含 ${canvas.nodes.length} 个架构节点 · ${canvas.edges.length} 条通信链路`,
              notes: `画布「${canvas.name}」架构视图与节点连接关系。`,
              imageDataUrl
            })
          }
        }
      } finally {
        setActiveCanvasId(originCanvasId)
        if (originViewport) {
          if (useUiStore.getState().renderMode !== '2d') setRenderMode('2d')
          await waitMs(100)
          await setViewport(originViewport, { duration: 0 })
        } else {
          setRenderMode(originMode)
          if (originCamera) {
            await waitMs(120)
            cameraRigRef.current?.flyTo(originCamera, 0)
          }
        }
      }

      await window.archAPI.export.pptx(targetPath, { project, slides })
      closeModal()
      showToast('已导出可编辑 PowerPoint (.pptx) 汇报稿', {
        actions: [
          {
            label: '打开 PPTX',
            variant: 'primary',
            onClick: () => void window.archAPI.shell.openPath(targetPath)
          },
          {
            label: '在文件夹中打开',
            onClick: () => void window.archAPI.shell.showInFolder(targetPath)
          }
        ]
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : '导出 PowerPoint 失败')
    } finally {
      setExporting(false)
    }
  }

  const handleExportArchx = async (): Promise<void> => {
    setError(null)
    try {
      const defaultName = `${project.name || '架构方案'}.archx`
      let targetPath = await window.archAPI.files.choose('project-save', defaultName)
      if (!targetPath) return
      if (!/\.archx$/i.test(targetPath)) {
        targetPath = `${targetPath}.archx`
      }
      setExporting(true)
      await window.archAPI.project.exportArchx({ project }, targetPath)
      closeModal()
      showToast('已导出 .archx 工程包', {
        actions: [
          {
            label: '在文件夹中打开',
            onClick: () => void window.archAPI.shell.showInFolder(targetPath)
          }
        ]
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : '导出 .archx 工程包失败')
    } finally {
      setExporting(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="导出方案文档"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4"
    >
      <div className="flex max-h-[calc(100dvh-2rem)] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-line bg-panel shadow-xl">
        <header className="flex shrink-0 items-center justify-between border-b border-line px-5 py-3.5">
          <div className="flex items-center gap-2">
            <StratumLogo size={18} />
            <h2 className="text-[15px] font-semibold">导出落地文档与演播成果</h2>
          </div>
          <button
            type="button"
            aria-label="关闭"
            className="rounded p-1 text-muted hover:bg-workspace hover:text-ink"
            onClick={handleClose}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </header>

        <div className="min-h-0 flex-1 space-y-4 overflow-auto p-5 text-xs">
          {error && (
            <p role="alert" className="rounded-md bg-rose-50 px-3 py-2 text-rose-600">
              {error}
            </p>
          )}

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <button
              type="button"
              onClick={() => setFormat('excel')}
              className={`flex flex-col items-start gap-1.5 rounded-lg border p-3 text-left transition-colors ${
                format === 'excel'
                  ? 'border-accent bg-accent-soft/60 text-accent'
                  : 'border-line bg-workspace/40 hover:border-slate-300'
              }`}
            >
              <FileSpreadsheet size={18} aria-hidden="true" />
              <div className="font-semibold text-ink">Excel 多表清单</div>
              <p className="text-[11px] text-muted">去重资产与端口矩阵</p>
            </button>

            <button
              type="button"
              onClick={() => setFormat('pdf')}
              className={`flex flex-col items-start gap-1.5 rounded-lg border p-3 text-left transition-colors ${
                format === 'pdf'
                  ? 'border-accent bg-accent-soft/60 text-accent'
                  : 'border-line bg-workspace/40 hover:border-slate-300'
              }`}
            >
              <FileText size={18} aria-hidden="true" />
              <div className="font-semibold text-ink">PDF 架构方案书</div>
              <p className="text-[11px] text-muted">高清视图与明细排版</p>
            </button>

            <button
              type="button"
              onClick={() => setFormat('html')}
              className={`flex flex-col items-start gap-1.5 rounded-lg border p-3 text-left transition-colors ${
                format === 'html'
                  ? 'border-accent bg-accent-soft/60 text-accent'
                  : 'border-line bg-workspace/40 hover:border-slate-300'
              }`}
            >
              <Globe size={18} aria-hidden="true" />
              <div className="font-semibold text-ink">离线交互演示包</div>
              <p className="text-[11px] text-muted">单文件 HTML 含剧本</p>
            </button>

            <button
              type="button"
              onClick={() => setFormat('pptx')}
              className={`flex flex-col items-start gap-1.5 rounded-lg border p-3 text-left transition-colors ${
                format === 'pptx'
                  ? 'border-accent bg-accent-soft/60 text-accent'
                  : 'border-line bg-workspace/40 hover:border-slate-300'
              }`}
            >
              <Presentation size={18} aria-hidden="true" />
              <div className="font-semibold text-ink">PowerPoint 汇报稿</div>
              <p className="text-[11px] text-muted">含 2D/3D 配图与演讲备注</p>
            </button>

            <button
              type="button"
              onClick={() => setFormat('video')}
              className={`flex flex-col items-start gap-1.5 rounded-lg border p-3 text-left transition-colors ${
                format === 'video'
                  ? 'border-accent bg-accent-soft/60 text-accent'
                  : 'border-line bg-workspace/40 hover:border-slate-300'
              }`}
            >
              <Video size={18} aria-hidden="true" />
              <div className="font-semibold text-ink">高清演播视频</div>
              <p className="text-[11px] text-muted">1080P 带字幕 MP4</p>
            </button>

            <button
              type="button"
              onClick={() => setFormat('interop')}
              className={`flex flex-col items-start gap-1.5 rounded-lg border p-3 text-left transition-colors ${
                format === 'interop'
                  ? 'border-accent bg-accent-soft/60 text-accent'
                  : 'border-line bg-workspace/40 hover:border-slate-300'
              }`}
            >
              <FileCode2 size={18} aria-hidden="true" />
              <div className="font-semibold text-ink">SVG / Mermaid</div>
              <p className="text-[11px] text-muted">矢量图与文本互通</p>
            </button>
          </div>

          {format === 'excel' ? (
            <div className="space-y-2 rounded-lg border border-line bg-workspace/50 p-3.5">
              <div className="font-medium text-ink">将导出以下 3 个工作表（已自动去重）：</div>
              <ul className="list-inside list-disc space-y-1 text-muted">
                <li>《全栈资源资产汇总》（含部署宿主机、承载子模块、跨图引用次数及动态属性）</li>
                <li>《网络与防火墙端口矩阵》（自动提取源/目标 IP 及协议端口策略）</li>
                <li>《系统服务调用与依赖清单》（接口调用、数据同步与依赖关系）</li>
              </ul>
            </div>
          ) : format === 'pdf' ? (
            <div className="space-y-2 rounded-lg border border-line bg-workspace/50 p-3.5">
              <div className="font-medium text-ink">
                选择要嵌入 PDF 的架构画布（{selectedCanvasIds.length}/{canvasList.length}）：
              </div>
              <ul className="max-h-40 space-y-1.5 overflow-auto">
                {canvasList.map((canvas) => {
                  const checked = !deselectedIds[canvas.id]
                  return (
                    <li key={canvas.id}>
                      <label className="flex cursor-pointer items-center justify-between gap-2 rounded px-1.5 py-1 hover:bg-panel">
                        <span className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setDeselectedIds((prev) => ({
                                ...prev,
                                [canvas.id]: !e.target.checked
                              }))
                            }
                            className="size-3.5 accent-blue-600"
                          />
                          <span className="font-medium text-ink">{canvas.name}</span>
                        </span>
                        <span className="text-[11px] text-muted">{canvas.nodes.length} 个节点</span>
                      </label>
                    </li>
                  )
                })}
              </ul>
              <label className="flex cursor-pointer items-center justify-between gap-2 rounded-md border border-line bg-panel px-3 py-2">
                <div>
                  <div className="font-medium text-ink">对外脱敏交付模式</div>
                  <div className="text-[11px] text-muted">
                    自动移除敏感锁字段并脱敏内网 IP、域名与凭据信息
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={redactSensitive}
                  onChange={(e) => setRedactSensitive(e.target.checked)}
                  className="size-4 accent-blue-600"
                />
              </label>
            </div>
          ) : format === 'html' ? (
            <div className="space-y-3 rounded-lg border border-line bg-workspace/50 p-3.5">
              <div className="space-y-1.5">
                <div className="font-medium text-ink">浏览时的默认视角</div>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: '3d-layered', label: '3D 悬浮分层' },
                      { id: '3d-sandbox', label: '3D 微缩沙盘' },
                      { id: '2d', label: '2D 平面图' }
                    ] as Array<{ id: PresentationRenderMode; label: string }>
                  ).map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => setHtmlDefaultMode(mode.id)}
                      className={`h-8 rounded-md border px-2 text-xs font-medium ${
                        htmlDefaultMode === mode.id
                          ? 'border-accent bg-accent-soft text-accent'
                          : 'border-line bg-panel text-ink hover:border-slate-300'
                      }`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex cursor-pointer items-center justify-between gap-2 rounded-md border border-line bg-panel px-3 py-2">
                <div>
                  <div className="font-medium text-ink">包含全部下钻子画布</div>
                  <div className="text-[11px] text-muted">
                    关闭后仅保留主画布与视角书签/剧本关联的视图
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={htmlIncludeSubs}
                  onChange={(e) => setHtmlIncludeSubs(e.target.checked)}
                  className="size-4 accent-blue-600"
                />
              </label>

              {project.scripts.length > 0 && (
                <label className="flex cursor-pointer items-center justify-between gap-2 rounded-md border border-line bg-panel px-3 py-2">
                  <div>
                    <div className="font-medium text-ink">打开后默认定位到演播剧本</div>
                    <div className="text-[11px] text-muted">打开时显示剧本第一幕的画布与镜头</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={htmlDefaultToScript}
                    onChange={(e) => setHtmlDefaultToScript(e.target.checked)}
                    className="size-4 accent-blue-600"
                  />
                </label>
              )}

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <label className="flex cursor-pointer items-center justify-between gap-2 rounded-md border border-line bg-panel px-3 py-2">
                  <div>
                    <div className="font-medium text-ink">对外脱敏交付</div>
                    <div className="text-[11px] text-muted">自动隐藏敏感属性与内网 IP</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={redactSensitive}
                    onChange={(e) => setRedactSensitive(e.target.checked)}
                    className="size-4 accent-blue-600"
                  />
                </label>
                <label className="flex cursor-pointer items-center justify-between gap-2 rounded-md border border-line bg-panel px-3 py-2">
                  <div>
                    <div className="font-medium text-ink">默认开启非技术人员视角</div>
                    <div className="text-[11px] text-muted">优先展示业务价值与术语解释</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={htmlExecutiveMode}
                    onChange={(e) => setHtmlExecutiveMode(e.target.checked)}
                    className="size-4 accent-blue-600"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <label className="flex flex-col gap-1">
                  <span className="font-medium text-muted">左下角品牌落款</span>
                  <Select
                    ariaLabel="品牌落款样式"
                    value={htmlBrandWatermark}
                    onChange={(val) =>
                      setHtmlBrandWatermark(val as 'minimal' | 'custom' | 'hidden')
                    }
                    options={[
                      { value: 'minimal', label: '极简水印（不遮挡）' },
                      { value: 'custom', label: '自定义汇报方落款' },
                      { value: 'hidden', label: '完全隐藏落款' }
                    ]}
                  />
                </label>
                {htmlBrandWatermark === 'custom' && (
                  <label className="flex flex-col gap-1">
                    <span className="font-medium text-muted">自定义落款文本</span>
                    <input
                      type="text"
                      value={htmlCustomBrandText}
                      onChange={(e) => setHtmlCustomBrandText(e.target.value)}
                      placeholder="例如：架构研发部 · 方案评审版"
                      className="h-8 rounded-md border border-line bg-panel px-2.5 text-xs"
                    />
                  </label>
                )}
              </div>
            </div>
          ) : format === 'pptx' ? (
            <div className="space-y-3 rounded-lg border border-line bg-workspace/50 p-3.5">
              <div className="font-medium text-ink">选择幻灯片内容来源</div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPptxSource('script')}
                  disabled={project.scripts.length === 0}
                  className={`rounded-md border px-3 py-2 text-left transition-colors disabled:opacity-45 ${
                    pptxSource === 'script' && project.scripts.length > 0
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'border-line bg-panel text-ink'
                  }`}
                >
                  <div className="font-medium">按演播剧本分幕生成</div>
                  <div className="text-[11px] text-muted">
                    自动截取 2D/3D 画面，并将解说词写入演讲者备注栏
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setPptxSource('canvases')}
                  className={`rounded-md border px-3 py-2 text-left transition-colors ${
                    pptxSource === 'canvases' || project.scripts.length === 0
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'border-line bg-panel text-ink'
                  }`}
                >
                  <div className="font-medium">按所有画布层级生成</div>
                  <div className="text-[11px] text-muted">逐页导出主画布及全部子画布高清架构图</div>
                </button>
              </div>
              {pptxSource === 'script' && project.scripts.length > 0 && (
                <label className="flex flex-col gap-1">
                  <span className="font-medium text-muted">选择演播剧本</span>
                  <Select
                    ariaLabel="PPTX 剧本"
                    value={resolvedPptxScript?.id ?? ''}
                    onChange={(val) => setPptxScriptId(val)}
                    options={project.scripts.map((s) => ({
                      value: s.id,
                      label: `${s.name}（${s.steps.length} 幕）`
                    }))}
                  />
                </label>
              )}
            </div>
          ) : format === 'interop' ? (
            <div className="space-y-3 rounded-lg border border-line bg-workspace/50 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="font-medium text-ink">当前画布 Mermaid 流程图源码</div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    className="inline-flex h-7 items-center gap-1 rounded border border-line bg-panel px-2.5 text-[11px] font-medium hover:border-accent hover:text-accent"
                    onClick={() => {
                      void navigator.clipboard.writeText(mermaidCode)
                      showToast('已复制 Mermaid 代码到剪贴板')
                    }}
                  >
                    <Copy size={11} aria-hidden="true" />
                    复制 Mermaid
                  </button>
                  <button
                    type="button"
                    className="inline-flex h-7 items-center gap-1 rounded border border-line bg-panel px-2.5 text-[11px] font-medium text-accent hover:border-accent"
                    onClick={() => {
                      closeModal()
                      openAIArchModal('config')
                    }}
                  >
                    从 Mermaid / 配置导入
                  </button>
                </div>
              </div>
              <pre className="max-h-40 overflow-auto rounded-md border border-line bg-panel p-2.5 font-mono text-[11px] leading-4 text-ink">
                {mermaidCode}
              </pre>
            </div>
          ) : (
            <div className="space-y-3 rounded-lg border border-line bg-workspace/50 p-3.5">
              {project.scripts.length === 0 ? (
                <div className="space-y-2 rounded-md border border-dashed border-line bg-panel p-4 text-center">
                  <p className="font-medium text-ink">当前方案尚无演播剧本</p>
                  <p className="text-[11px] text-muted">
                    请先点击右上角「开始演示」，通过底部「AI
                    规划流程」生成一段多幕剧本，即可一键合成 1080P MP4 演示视频。
                  </p>
                  <button
                    type="button"
                    className="mt-1 inline-flex h-8 items-center rounded-md bg-accent px-3.5 text-xs font-medium text-white hover:opacity-90"
                    onClick={() => {
                      closeModal()
                      enterPresentation('3d-layered')
                    }}
                  >
                    前往演示态规划剧本
                  </button>
                </div>
              ) : (
                <>
                  <label className="flex flex-col gap-1">
                    <span className="font-medium text-muted">录制剧本</span>
                    <Select
                      ariaLabel="录制剧本"
                      value={resolvedVideoScript?.id ?? ''}
                      onChange={(val) => setVideoScriptId(val)}
                      options={project.scripts.map((s) => ({
                        value: s.id,
                        label: `${s.name}（${s.steps.length}幕）`
                      }))}
                    />
                  </label>

                  <VideoExportConfigFields
                    resolution={videoResolution}
                    format={videoFormat}
                    showSubtitles={videoShowSubtitles}
                    showDetailCard={videoShowDetailCard}
                    onChangeResolution={setVideoResolution}
                    onChangeFormat={setVideoFormat}
                    onChangeShowSubtitles={setVideoShowSubtitles}
                    onChangeShowDetailCard={setVideoShowDetailCard}
                  />
                </>
              )}
            </div>
          )}
        </div>

        <footer className="flex shrink-0 items-center justify-between gap-2 border-t border-line px-5 py-3">
          <button
            type="button"
            disabled={exporting}
            onClick={() => void handleExportArchx()}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line bg-workspace px-3 text-xs font-medium text-ink hover:border-accent hover:text-accent disabled:opacity-50"
          >
            <FileArchive size={13} aria-hidden="true" />
            导出 .archx 工程包
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              className="h-8 rounded-md border border-line px-3.5 text-xs font-medium hover:bg-workspace"
              onClick={handleClose}
            >
              取消
            </button>
            <button
              type="button"
              disabled={exporting || (format === 'video' && project.scripts.length === 0)}
              className="h-8 rounded-md bg-accent px-4 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
              onClick={() => {
                if (format === 'excel') void handleExportExcel()
                else if (format === 'pdf') void handleExportPdf()
                else if (format === 'html') void handleExportHtml()
                else if (format === 'pptx') void handleExportPptx()
                else if (format === 'interop') void handleExportSvg()
                else handleExportVideo()
              }}
            >
              {exporting
                ? '正在生成...'
                : format === 'excel'
                  ? '导出 Excel (.xlsx)'
                  : format === 'pdf'
                    ? '导出 PDF (.pdf)'
                    : format === 'html'
                      ? '导出离线 HTML (.html)'
                      : format === 'pptx'
                        ? '导出 PowerPoint (.pptx)'
                        : format === 'interop'
                          ? '导出矢量 SVG (.svg)'
                          : '进入演示并开始录制'}
            </button>
          </div>
        </footer>
      </div>
    </div>
  )
}
