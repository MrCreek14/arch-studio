import { toCanvas } from 'html-to-image'
import {
  ChevronRight,
  Eye,
  GitBranch,
  LogOut,
  PencilLine,
  RefreshCw,
  RotateCcw,
  Square,
  Video,
  X
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type {
  ArchLayer,
  CameraBookmark,
  DirectorStep,
  PresentationRenderMode,
  PresentationScript
} from '../../../../shared/schema'
import { ArchScene3D } from '../../scene3d/ArchScene3D'
import type { CameraRigHandle } from '../../scene3d/CameraRig'
import { useProjectStore } from '../../store/projectStore'
import { useUiStore } from '../../store/uiStore'
import { findCanvasPath } from '../../utils/canvasGeometry'
import { canOrbitDirectorStep } from '../../utils/directorStep'
import { computeAssetTrace } from '../../utils/traceGraph'
import {
  createScriptVideoRecorder,
  type ScriptVideoRecorderHandle,
  type VideoFrameOverlayState,
  type VideoRecordOptions
} from '../../utils/videoRecorder'
import { AIDirectorPanel } from './AIDirectorPanel'
import { LayerLegendControl } from './LayerLegendControl'
import { PresentationDock, PresentationNarration } from './PresentationDock'
import { ReadonlyCanvas2D, type ReadonlyCanvas2DHandle } from './ReadonlyCanvas2D'
import { ReadonlyDetailCard } from './ReadonlyDetailCard'
import { ScriptPlayerBar, StepEditorPanel } from './ScriptPlayerBar'
import { SlideOverlayCard } from './SlideOverlayCard'
import { VideoExportConfigFields } from './VideoExportConfigFields'

const MODE_OPTIONS: Array<{ id: PresentationRenderMode; label: string }> = [
  { id: '2d', label: '2D 平面' },
  { id: '3d-layered', label: '3D 分层' },
  { id: '3d-sandbox', label: '3D 沙盘' }
]

interface PendingCameraApply {
  renderMode: PresentationRenderMode
  viewport2d?: { x: number; y: number; zoom: number }
  focusedAssetId?: string
  camera3d?: CameraBookmark['camera3d']
  durationMs: number
}

interface RecordingProgressState {
  phase: 'recording' | 'transcoding'
  stepIndex: number
  totalSteps: number
}

type ActiveToolPanel =
  { type: 'ai' } | { type: 'video' } | { type: 'edit-step'; stepId: string } | null

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms))
}

export function PresentationMode(): React.JSX.Element {
  const sceneRef = useRef<HTMLDivElement>(null)
  const cameraRigRef = useRef<CameraRigHandle>(null)
  const canvas2dRef = useRef<ReadonlyCanvas2DHandle>(null)
  const initializedRef = useRef(false)
  const pendingCameraRef = useRef<PendingCameraApply | null>(null)
  const recorderRef = useRef<ScriptVideoRecorderHandle | null>(null)
  const recordingCancelRef = useRef(false)
  const overlayRef = useRef<VideoFrameOverlayState | null>(null)

  const project = useProjectStore((state) => state.project)
  const activeCanvasId = useProjectStore((state) => state.activeCanvasId)
  const createManualScript = useProjectStore((state) => state.createManualScript)
  const appendDirectorStep = useProjectStore((state) => state.appendDirectorStep)
  const convertBookmarksToScript = useProjectStore((state) => state.convertBookmarksToScript)
  const updateDirectorStep = useProjectStore((state) => state.updateDirectorStep)
  const deleteDirectorStep = useProjectStore((state) => state.deleteDirectorStep)
  const reorderDirectorSteps = useProjectStore((state) => state.reorderDirectorSteps)

  const canvasNavStack = useUiStore((state) => state.canvasNavStack)
  const renderMode = useUiStore((state) => state.renderMode)
  const presentationReturnView = useUiStore((state) => state.presentationReturnView)
  const activeScriptId = useUiStore((state) => state.activeScriptId)
  const selectedAssetId = useUiStore((state) => state.selectedAssetId)
  const selectedRelationId = useUiStore((state) => state.selectedRelationId)
  const traceAnchorAssetId = useUiStore((state) => state.traceAnchorAssetId)
  const theme = useUiStore((state) => state.theme)
  const fontRevision = useUiStore((state) => state.fontRevision)
  const pendingVideoExport = useUiStore((state) => state.pendingVideoExport)

  const exitPresentation = useUiStore((state) => state.exitPresentation)
  const setRenderMode = useUiStore((state) => state.setRenderMode)
  const setActiveScriptId = useUiStore((state) => state.setActiveScriptId)
  const clearPendingVideoExport = useUiStore((state) => state.clearPendingVideoExport)
  const navigateBreadcrumb = useUiStore((state) => state.navigateBreadcrumb)
  const enterSubCanvas = useUiStore((state) => state.enterSubCanvas)
  const jumpToCanvasPath = useUiStore((state) => state.jumpToCanvasPath)
  const selectAssetOnly = useUiStore((state) => state.selectAssetOnly)
  const selectEdge = useUiStore((state) => state.selectEdge)
  const clearSelection = useUiStore((state) => state.clearSelection)
  const toggleTrace = useUiStore((state) => state.toggleTrace)
  const clearTrace = useUiStore((state) => state.clearTrace)
  const showToast = useUiStore((state) => state.showToast)

  const [presentMode, setPresentMode] = useState<'rehearse' | 'clean'>(() =>
    presentationReturnView === 'gallery' && project.scripts.length > 0 ? 'clean' : 'rehearse'
  )
  const [waitingOrbit, setWaitingOrbit] = useState(false)
  const [visibleLayers, setVisibleLayers] = useState<ArchLayer[] | null>(null)
  const [activeToolPanel, setActiveToolPanel] = useState<ActiveToolPanel>(null)
  const [dockCollapsed, setDockCollapsed] = useState(false)
  const [activeStepIndex, setActiveStepIndex] = useState(0)
  const [isPlayingScript, setIsPlayingScript] = useState(false)
  const [hasStartedScript, setHasStartedScript] = useState(false)
  const [videoOptions, setVideoOptions] = useState<VideoRecordOptions>({
    resolution: '1080p',
    format: 'mp4',
    showSubtitles: true,
    showDetailCard: true
  })
  const [recordingProgress, setRecordingProgress] = useState<RecordingProgressState | null>(null)

  const activeScript: PresentationScript | null = useMemo(() => {
    if (project.scripts.length === 0) return null
    return project.scripts.find((s) => s.id === activeScriptId) ?? project.scripts[0]
  }, [activeScriptId, project.scripts])
  const [initialStep] = useState(() => (pendingVideoExport ? undefined : activeScript?.steps[0]))

  const clampedStepIndex = useMemo(() => {
    if (!activeScript || activeScript.steps.length === 0) return 0
    return Math.min(activeStepIndex, activeScript.steps.length - 1)
  }, [activeScript, activeStepIndex])

  const currentStep: DirectorStep | null = useMemo(() => {
    if (!activeScript || activeScript.steps.length === 0) return null
    return activeScript.steps[clampedStepIndex] ?? null
  }, [activeScript, clampedStepIndex])

  const traceHighlight = useMemo(() => {
    if (!traceAnchorAssetId) return null
    return computeAssetTrace(project, traceAnchorAssetId)
  }, [project, traceAnchorAssetId])

  const breadcrumbs = useMemo(
    () =>
      canvasNavStack
        .map((id) => project.canvases[id])
        .filter((item): item is NonNullable<typeof item> => Boolean(item)),
    [canvasNavStack, project.canvases]
  )

  // 同步当前视频叠加层快照（供离屏 30fps 合成引擎读取，避免闭包过期）
  useEffect(() => {
    if (!currentStep || !activeScript) {
      overlayRef.current = null
      return
    }
    overlayRef.current = {
      projectName: project.name,
      breadcrumbs: breadcrumbs.map((c) => c.name),
      stepIndex: clampedStepIndex,
      totalSteps: activeScript.steps.length,
      step: currentStep,
      focusedAsset: currentStep.focusedAssetId
        ? project.assets[currentStep.focusedAssetId]
        : undefined,
      focusedRelation: currentStep.focusedRelationId
        ? project.relations[currentStep.focusedRelationId]
        : undefined,
      theme
    }
  }, [
    activeScript,
    breadcrumbs,
    clampedStepIndex,
    currentStep,
    project.assets,
    project.name,
    project.relations,
    theme
  ])

  const applyDirectorStep = useCallback(
    (step: DirectorStep, durationMs = 820) => {
      const targetCanvasId = project.canvases[step.canvasId] ? step.canvasId : project.rootCanvasId
      const canvasChanged = targetCanvasId !== useProjectStore.getState().activeCanvasId
      const modeChanged = step.renderMode !== useUiStore.getState().renderMode

      if (canvasChanged) {
        jumpToCanvasPath(findCanvasPath(project, targetCanvasId))
      }

      if (modeChanged || canvasChanged) {
        pendingCameraRef.current = {
          renderMode: step.renderMode,
          viewport2d: step.viewport2d,
          focusedAssetId: step.focusedAssetId,
          camera3d: step.camera3d,
          durationMs
        }
        if (modeChanged) setRenderMode(step.renderMode)
      } else if (step.renderMode === '2d') {
        if (step.viewport2d) {
          canvas2dRef.current?.setViewport(step.viewport2d)
        } else if (step.focusedAssetId) {
          canvas2dRef.current?.focusAsset(step.focusedAssetId)
        } else {
          canvas2dRef.current?.fitView()
        }
      } else if (step.camera3d) {
        cameraRigRef.current?.flyTo(step.camera3d, durationMs)
      }

      if (step.focusedAssetId && project.assets[step.focusedAssetId]) {
        selectAssetOnly(step.focusedAssetId)
      } else if (step.focusedRelationId && project.relations[step.focusedRelationId]) {
        selectEdge(`ro:${step.focusedRelationId}`, step.focusedRelationId)
      } else {
        clearSelection()
      }

      if (step.traceHighlightAssetId && project.assets[step.traceHighlightAssetId]) {
        if (useUiStore.getState().traceAnchorAssetId !== step.traceHighlightAssetId) {
          clearTrace()
          toggleTrace(step.traceHighlightAssetId)
        }
      } else {
        clearTrace()
      }
    },
    [
      clearSelection,
      clearTrace,
      jumpToCanvasPath,
      project,
      selectAssetOnly,
      selectEdge,
      setRenderMode,
      toggleTrace
    ]
  )

  // 当书签或演播步骤触发了 2D/3D 模式切换并完成组件挂载后，执行对应相机运镜或 2D 视口恢复
  useEffect(() => {
    const pending = pendingCameraRef.current
    if (!pending) return
    pendingCameraRef.current = null
    const timer = window.setTimeout(() => {
      if (pending.renderMode === '2d') {
        if (pending.viewport2d) {
          canvas2dRef.current?.setViewport(pending.viewport2d)
        } else if (pending.focusedAssetId) {
          canvas2dRef.current?.focusAsset(pending.focusedAssetId)
        } else {
          canvas2dRef.current?.fitView()
        }
      } else if (pending.camera3d) {
        cameraRigRef.current?.flyTo(pending.camera3d, pending.durationMs)
      }
    }, 90)
    return () => window.clearTimeout(timer)
  }, [renderMode, activeCanvasId])

  const selectScriptStep = useCallback(
    (index: number) => {
      if (!activeScript || activeScript.steps.length === 0) return
      const safeIndex =
        ((index % activeScript.steps.length) + activeScript.steps.length) %
        activeScript.steps.length
      setHasStartedScript(true)
      setActiveStepIndex(safeIndex)
      applyDirectorStep(activeScript.steps[safeIndex])
    },
    [activeScript, applyDirectorStep]
  )

  useEffect(() => {
    if (initializedRef.current) return
    initializedRef.current = true
    if (initialStep) applyDirectorStep(initialStep)
  }, [applyDirectorStep, initialStep])

  // 自动演播定时推进
  useEffect(() => {
    if (!isPlayingScript || recordingProgress !== null) return
    if (!activeScript || activeScript.steps.length === 0) return

    const step = activeScript.steps[clampedStepIndex]
    if (!step) return

    const timer = window.setTimeout(
      () => {
        if (clampedStepIndex + 1 >= activeScript.steps.length) {
          setIsPlayingScript(false)
          showToast('剧本自动演播已完成')
          return
        }
        selectScriptStep(clampedStepIndex + 1)
      },
      Math.max(2, step.durationSec) * 1000
    )

    return () => window.clearTimeout(timer)
  }, [
    activeScript,
    clampedStepIndex,
    isPlayingScript,
    recordingProgress,
    selectScriptStep,
    showToast
  ])

  const pauseIfPlaying = useCallback(() => {
    if (recordingProgress) return
    setIsPlayingScript(false)
  }, [recordingProgress])

  const toggleScriptPlayback = useCallback(() => {
    if (!currentStep) return
    if (isPlayingScript) {
      setIsPlayingScript(false)
      return
    }
    setHasStartedScript(true)
    applyDirectorStep(currentStep)
    setIsPlayingScript(true)
  }, [applyDirectorStep, currentStep, isPlayingScript])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (recordingProgress) return
      const { aiConfigModalOpen, closeAIConfigModal } = useUiStore.getState()
      if (aiConfigModalOpen) {
        if (event.key === 'Escape') {
          event.preventDefault()
          closeAIConfigModal()
        }
        return
      }
      const target = event.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return
      }
      if (event.key === 'ArrowLeft') {
        event.preventDefault()
        if (activeScript && activeScript.steps.length > 0) {
          setIsPlayingScript(false)
          selectScriptStep(clampedStepIndex - 1)
        }
      } else if (event.key === 'ArrowRight') {
        event.preventDefault()
        if (activeScript && activeScript.steps.length > 0) {
          setIsPlayingScript(false)
          selectScriptStep(clampedStepIndex + 1)
        }
      } else if (event.key.toLowerCase() === 'h') {
        event.preventDefault()
        setPresentMode((prev) => {
          const next = prev === 'clean' ? 'rehearse' : 'clean'
          if (next === 'clean') {
            setActiveToolPanel(null)
          }
          return next
        })
      } else if (event.key === ' ') {
        if (currentStep) {
          event.preventDefault()
          toggleScriptPlayback()
        }
      } else if (event.key === 'Escape') {
        event.preventDefault()
        if (activeToolPanel !== null) {
          setActiveToolPanel(null)
        } else if (isPlayingScript) {
          setIsPlayingScript(false)
        } else if (useUiStore.getState().traceAnchorAssetId) {
          clearTrace()
        } else {
          exitPresentation()
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    activeScript,
    activeToolPanel,
    clampedStepIndex,
    clearTrace,
    currentStep,
    exitPresentation,
    isPlayingScript,
    recordingProgress,
    selectScriptStep,
    toggleScriptPlayback
  ])

  const startScriptVideoRecording = useCallback(
    async (script: PresentationScript, options: VideoRecordOptions) => {
      if (recordingProgress || script.steps.length === 0) return

      const defaultExt = options.format
      const defaultName = `${project.name || '架构方案'}-${script.name || '演播视频'}.${defaultExt}`
      let targetPath: string | null
      try {
        targetPath = await window.archAPI.files.choose(
          options.format === 'mp4' ? 'export-mp4' : 'export-webm',
          defaultName
        )
      } catch (err) {
        showToast(err instanceof Error ? err.message : '打开保存对话框失败')
        return
      }
      if (!targetPath) return
      const extRegex = options.format === 'mp4' ? /\.mp4$/i : /\.webm$/i
      if (!extRegex.test(targetPath)) {
        targetPath = `${targetPath}.${defaultExt}`
      }

      setVideoOptions(options)
      setActiveToolPanel(null)
      setActiveScriptId(script.id)
      setIsPlayingScript(false)
      setHasStartedScript(true)
      recordingCancelRef.current = false

      const firstStep = script.steps[0]
      setActiveStepIndex(0)
      applyDirectorStep(firstStep, 450)
      setRecordingProgress({
        phase: 'recording',
        stepIndex: 0,
        totalSteps: script.steps.length
      })

      const scene = sceneRef.current!
      let canvas2dFrame: HTMLCanvasElement | null = null
      try {
        const handle = createScriptVideoRecorder(
          options,
          () =>
            useUiStore.getState().renderMode === '2d'
              ? canvas2dFrame
              : scene.querySelector<HTMLCanvasElement>('[data-arch-webgl-host="true"] canvas'),
          () => overlayRef.current
        )
        recorderRef.current = handle
        for (let i = 0; i < script.steps.length; i += 1) {
          if (recordingCancelRef.current) break

          const step = script.steps[i]
          setRecordingProgress({
            phase: 'recording',
            stepIndex: i,
            totalSteps: script.steps.length
          })
          if (i > 0) {
            setActiveStepIndex(i)
            applyDirectorStep(step, 820)
          }

          if (step.renderMode === '2d') {
            await waitMs(420)
            if (recordingCancelRef.current) break
            if (canvas2dRef.current) {
              await canvas2dRef.current.fitView(0)
              if (step.focusedAssetId) await canvas2dRef.current.focusAsset(step.focusedAssetId, 0)
            }
            await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()))
            const rfElement = scene.querySelector<HTMLElement>('.react-flow')
            if (rfElement) {
              canvas2dFrame = await toCanvas(rfElement, {
                pixelRatio: 1,
                filter: (node) =>
                  !(node instanceof Element) || !node.classList.contains('react-flow__controls')
              })
            }
          } else if (i === 0) {
            await waitMs(380)
          }
          if (recordingCancelRef.current) break
          if (i === 0) handle.start()

          const totalWaitMs = Math.max(2, step.durationSec) * 1000
          const sliceMs = 150
          let waited = 0
          while (waited < totalWaitMs) {
            if (recordingCancelRef.current) break
            await waitMs(Math.min(sliceMs, totalWaitMs - waited))
            waited += sliceMs
          }
        }

        if (recordingCancelRef.current) {
          handle.cancel()
          recorderRef.current = null
          setRecordingProgress(null)
          showToast('已取消视频录制')
          return
        }

        setRecordingProgress({
          phase: 'transcoding',
          stepIndex: script.steps.length - 1,
          totalSteps: script.steps.length
        })
        const webmBlob = await handle.stop()
        recorderRef.current = null
        const buffer = new Uint8Array(await webmBlob.arrayBuffer())
        await window.archAPI.export.video(targetPath, {
          format: options.format,
          data: buffer
        })

        setRecordingProgress(null)
        const finalPath = targetPath
        showToast(`已导出高清演播视频（${options.format.toUpperCase()}）`, {
          actions: [
            {
              label: '立即播放',
              variant: 'primary',
              onClick: () => void window.archAPI.shell.openPath(finalPath)
            },
            {
              label: '在文件夹中打开',
              onClick: () => void window.archAPI.shell.showInFolder(finalPath)
            }
          ]
        })
      } catch (err) {
        recorderRef.current?.cancel()
        recorderRef.current = null
        setRecordingProgress(null)
        showToast(err instanceof Error ? err.message : '录制或转码视频失败')
      }
    },
    [applyDirectorStep, project.name, recordingProgress, setActiveScriptId, showToast]
  )

  // 从导出中心发起的视频录制任务自动衔接
  useEffect(() => {
    if (!pendingVideoExport) return
    const payload = pendingVideoExport
    clearPendingVideoExport()
    const targetScript =
      project.scripts.find((s) => s.id === payload.scriptId) ?? project.scripts[0]
    if (!targetScript || targetScript.steps.length === 0) {
      showToast('当前剧本没有可录制的演播步骤')
      return
    }
    const nextOptions: VideoRecordOptions = {
      resolution: payload.resolution,
      format: payload.format,
      showSubtitles: payload.showSubtitles,
      showDetailCard: payload.showDetailCard
    }
    queueMicrotask(() => {
      void startScriptVideoRecording(targetScript, nextOptions)
    })
  }, [
    clearPendingVideoExport,
    pendingVideoExport,
    project.scripts,
    showToast,
    startScriptVideoRecording
  ])

  const handleCreateManualScript = (): void => {
    const created = createManualScript()
    setActiveScriptId(created.id)
    setActiveStepIndex(0)
    setHasStartedScript(false)
    showToast(`已新建空白剧本「${created.name}」，可点击「+ 镜头」逐步编排`)
  }

  const handleAddCurrentStep = (): void => {
    let scriptId = activeScript?.id
    if (!scriptId) {
      const created = createManualScript()
      scriptId = created.id
      setActiveScriptId(created.id)
    }
    const canvasName = project.canvases[activeCanvasId]?.name ?? '全栈视角'
    const selectedName = selectedAssetId ? project.assets[selectedAssetId]?.name : undefined
    const targetScript =
      useProjectStore.getState().project.scripts.find((s) => s.id === scriptId) ?? null
    const stepNum = (targetScript?.steps.length ?? 0) + 1
    const createdStep = appendDirectorStep(scriptId, {
      title: selectedName ? `聚焦 ${selectedName}` : `${canvasName} 视角`,
      canvasId: activeCanvasId,
      renderMode,
      durationSec: 6,
      viewport2d: renderMode === '2d' ? canvas2dRef.current?.getViewport() : undefined,
      camera3d: renderMode !== '2d' ? cameraRigRef.current?.getCurrentCameraState() : undefined,
      focusedAssetId: selectedAssetId ?? undefined,
      focusedRelationId: selectedRelationId ?? undefined,
      traceHighlightAssetId: traceAnchorAssetId ?? undefined,
      narration: selectedName
        ? `重点解读「${selectedName}」的核心职责、规格参数与上下游关联。`
        : `展示「${canvasName}」的整体拓扑布局与关键通信链路。`
    })
    if (createdStep) {
      setActiveStepIndex(stepNum - 1)
      showToast(`已捕获第 ${stepNum} 幕镜头`)
    }
  }

  const handleAddSlideStep = (kind: 'cover' | 'section'): void => {
    let scriptId = activeScript?.id
    if (!scriptId) {
      const created = createManualScript()
      scriptId = created.id
      setActiveScriptId(created.id)
    }
    const targetScript =
      useProjectStore.getState().project.scripts.find((s) => s.id === scriptId) ?? null
    const stepNum = (targetScript?.steps.length ?? 0) + 1
    const createdStep = appendDirectorStep(scriptId, {
      title: kind === 'cover' ? project.name : `第 ${stepNum} 部分 · 章节过场`,
      slideKind: kind,
      slideSubtitle:
        kind === 'cover'
          ? project.description || '全栈系统架构设计与演播汇报'
          : '核心业务模块与基础设施纵深拆解',
      canvasId: activeCanvasId,
      renderMode,
      durationSec: 4,
      narration:
        kind === 'cover'
          ? `欢迎来到「${project.name}」架构演播汇报。`
          : '接下来进入下一阶段的架构重点解析。'
    })
    if (createdStep) {
      setActiveStepIndex(stepNum - 1)
      showToast(kind === 'cover' ? '已插入汇报封面页' : '已插入章节过场页')
    }
  }

  const handleConvertBookmarks = (): void => {
    const converted = convertBookmarksToScript()
    if (!converted) return
    setActiveScriptId(converted.id)
    setActiveStepIndex(0)
    setHasStartedScript(false)
    if (converted.steps[0]) applyDirectorStep(converted.steps[0])
    showToast(`已将 ${converted.steps.length} 个旧视角书签升格为分镜剧本`)
  }

  const handleDrillDown = (assetId: string): void => {
    const childId = project.assets[assetId]?.childCanvasId
    if (!childId || !project.canvases[childId]) return
    pauseIfPlaying()
    enterSubCanvas(childId)
  }

  const handleResetView = (): void => {
    pauseIfPlaying()
    if (renderMode === '2d') {
      canvas2dRef.current?.fitView()
    } else {
      cameraRigRef.current?.resetView()
    }
  }

  const traceName = traceAnchorAssetId ? project.assets[traceAnchorAssetId]?.name : undefined
  const isRecording = recordingProgress !== null
  const isWaiting = presentMode === 'rehearse' && !hasStartedScript && !isRecording
  const autoRotate = isWaiting
    ? waitingOrbit
    : canOrbitDirectorStep(currentStep) && currentStep?.autoRotate === true
  const directorOpen = activeToolPanel?.type === 'ai'
  const videoConfigOpen = activeToolPanel?.type === 'video'
  const editingStepId = activeToolPanel?.type === 'edit-step' ? activeToolPanel.stepId : null
  const editingStep =
    activeScript && editingStepId
      ? (activeScript.steps.find((step) => step.id === editingStepId) ?? null)
      : null
  const showScriptDock = !isRecording && (presentMode === 'rehearse' || Boolean(activeScript))
  const showToolPanel =
    !isRecording &&
    presentMode === 'rehearse' &&
    !dockCollapsed &&
    (directorOpen ||
      (videoConfigOpen && Boolean(activeScript)) ||
      (Boolean(editingStep) && Boolean(activeScript)))
  const hasDetailCard = Boolean(
    (selectedAssetId && project.assets[selectedAssetId]) ||
    (selectedRelationId && project.relations[selectedRelationId])
  )
  const rightDockVisible = showScriptDock && !dockCollapsed

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-workspace text-ink">
      <div ref={sceneRef} className="relative min-h-0 flex-1">
        {renderMode === '2d' && (
          <ReadonlyCanvas2D
            ref={canvas2dRef}
            project={project}
            canvasId={activeCanvasId}
            initialViewport={
              initialStep?.canvasId === activeCanvasId ? initialStep.viewport2d : undefined
            }
            selectedAssetId={selectedAssetId}
            selectedRelationId={selectedRelationId}
            traceHighlight={traceHighlight}
            visibleLayers={visibleLayers}
            onSelectAsset={(assetId) => {
              pauseIfPlaying()
              selectAssetOnly(assetId)
            }}
            onSelectRelation={(relationId) => {
              pauseIfPlaying()
              selectEdge(`ro:${relationId}`, relationId)
            }}
            onClearSelection={() => {
              pauseIfPlaying()
              clearSelection()
              clearTrace()
            }}
            onDrillDown={handleDrillDown}
          />
        )}
        {(renderMode !== '2d' || isRecording) && (
          <div className={renderMode === '2d' ? 'invisible absolute inset-0' : 'h-full'}>
            <ArchScene3D
              ref={cameraRigRef}
              project={project}
              canvasId={activeCanvasId}
              renderMode={renderMode}
              initialCamera={
                currentStep?.renderMode === renderMode ? currentStep.camera3d : undefined
              }
              selectedAssetId={selectedAssetId}
              selectedRelationId={selectedRelationId}
              traceHighlight={traceHighlight}
              visibleLayers={visibleLayers}
              theme={theme}
              fontRevision={fontRevision}
              autoRotate={autoRotate}
              onSelectAsset={(assetId) => {
                pauseIfPlaying()
                selectAssetOnly(assetId)
              }}
              onSelectRelation={(relationId) => {
                pauseIfPlaying()
                selectEdge(`ro:${relationId}`, relationId)
              }}
              onClearSelection={() => {
                pauseIfPlaying()
                clearSelection()
                clearTrace()
              }}
              onDrillDown={handleDrillDown}
              onUserInteract={pauseIfPlaying}
            />
          </div>
        )}

        {/* 录制期间阻止误触底图交互 */}
        {isRecording && <div className="absolute inset-0 z-30 cursor-wait bg-transparent" />}

        {isRecording && (
          <div className="pointer-events-none absolute inset-x-0 top-4 z-40 flex justify-center">
            <div className="pointer-events-auto flex items-center gap-3 rounded-full border border-rose-300 bg-panel/95 px-4 py-1.5 text-xs shadow-xl backdrop-blur-md">
              <span className="size-2.5 animate-pulse rounded-full bg-rose-500" />
              <span className="font-medium text-ink">
                {recordingProgress.phase === 'transcoding'
                  ? '正在转码封装 MP4 视频，请稍候...'
                  : `正在录制第 ${recordingProgress.stepIndex + 1}/${recordingProgress.totalSteps} 步（${videoOptions.resolution.toUpperCase()}）`}
              </span>
              {recordingProgress.phase === 'recording' && (
                <button
                  type="button"
                  className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[11px] font-medium text-rose-600 hover:bg-rose-100"
                  onClick={() => {
                    recordingCancelRef.current = true
                  }}
                >
                  <Square size={10} aria-hidden="true" />
                  取消录制
                </button>
              )}
            </div>
          </div>
        )}

        {!isRecording && (
          <SlideOverlayCard
            project={project}
            step={currentStep}
            stepIndex={clampedStepIndex}
            totalSteps={activeScript?.steps.length ?? 0}
          />
        )}

        {/* 顶部悬浮极简半透明控制胶囊 */}
        {!isRecording && (
          <div className="pointer-events-none absolute inset-x-4 top-4 z-20 flex items-center justify-between gap-3">
            <nav
              aria-label="演示面包屑"
              className="pointer-events-auto flex max-w-[36vw] items-center gap-1 overflow-hidden rounded-full border border-line bg-panel/90 px-3.5 py-1.5 text-xs shadow-md backdrop-blur-md"
            >
              <span className="truncate font-semibold text-ink">{project.name}</span>
              {breadcrumbs.map((crumb, idx) => {
                const isCurrent = idx === breadcrumbs.length - 1
                return (
                  <span key={crumb.id} className="flex min-w-0 items-center gap-1">
                    <ChevronRight size={12} className="shrink-0 text-muted" aria-hidden="true" />
                    {isCurrent ? (
                      <span className="truncate font-medium text-accent">{crumb.name}</span>
                    ) : (
                      <button
                        type="button"
                        className="truncate rounded px-1 py-0.5 text-muted hover:text-ink"
                        onClick={() => {
                          pauseIfPlaying()
                          navigateBreadcrumb(idx)
                        }}
                      >
                        {crumb.name}
                      </button>
                    )}
                  </span>
                )
              })}
            </nav>

            <div className="pointer-events-auto flex items-center gap-1 rounded-full border border-line bg-panel/90 p-1 text-xs shadow-md backdrop-blur-md">
              {MODE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    pauseIfPlaying()
                    setRenderMode(opt.id)
                  }}
                  className={`rounded-full px-3 py-1 font-medium transition-colors ${
                    renderMode === opt.id
                      ? 'bg-accent text-white shadow-2xs'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="pointer-events-auto flex items-center gap-1.5">
              {renderMode !== '2d' && isWaiting && (
                <button
                  type="button"
                  title="3D 候场匀速环绕展示"
                  aria-pressed={waitingOrbit}
                  onClick={() => setWaitingOrbit((v) => !v)}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium shadow-md backdrop-blur-md transition-colors ${
                    waitingOrbit
                      ? 'border-accent bg-accent text-white'
                      : 'border-line bg-panel/90 text-ink hover:border-accent hover:text-accent'
                  }`}
                >
                  <RefreshCw
                    size={13}
                    className={waitingOrbit ? 'animate-spin' : ''}
                    aria-hidden="true"
                  />
                  <span className="hidden md:inline">候场环绕</span>
                </button>
              )}

              <button
                type="button"
                title="切换导演排练态 / 纯净放映态 (快捷键 H)"
                onClick={() => {
                  setPresentMode((prev) => {
                    const next = prev === 'clean' ? 'rehearse' : 'clean'
                    if (next === 'clean') {
                      setActiveToolPanel(null)
                    }
                    return next
                  })
                }}
                className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium shadow-md backdrop-blur-md transition-colors ${
                  presentMode === 'clean'
                    ? 'border-accent/40 bg-accent-soft text-accent'
                    : 'border-line bg-panel/90 text-ink hover:border-accent hover:text-accent'
                }`}
              >
                {presentMode === 'clean' ? (
                  <Eye size={13} aria-hidden="true" />
                ) : (
                  <PencilLine size={13} aria-hidden="true" />
                )}
                <span>{presentMode === 'clean' ? '纯净放映' : '导演排练'}</span>
              </button>

              <button
                type="button"
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line bg-panel/90 px-3 text-xs font-medium text-ink shadow-md backdrop-blur-md hover:border-accent hover:text-accent"
                onClick={handleResetView}
              >
                <RotateCcw size={13} aria-hidden="true" />
                <span className="hidden sm:inline">重置镜头</span>
              </button>
              <button
                type="button"
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line bg-panel/90 px-3 text-xs font-medium text-ink shadow-md backdrop-blur-md hover:border-rose-400 hover:text-rose-600"
                onClick={() => {
                  setIsPlayingScript(false)
                  exitPresentation()
                }}
              >
                <LogOut size={13} aria-hidden="true" />
                退出演播
              </button>
            </div>
          </div>
        )}

        {traceName && !isRecording && (
          <div className="pointer-events-none absolute inset-x-0 top-16 z-20 flex justify-center">
            <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-accent/40 bg-panel/95 px-3.5 py-1 text-xs shadow-md">
              <GitBranch size={13} className="text-accent" aria-hidden="true" />
              <span>
                正在溯源：<strong className="font-medium">{traceName}</strong>
              </span>
              <button
                type="button"
                className="inline-flex items-center gap-1 rounded-full bg-workspace px-2 py-0.5 text-[11px] text-muted hover:text-ink"
                onClick={clearTrace}
              >
                <X size={11} aria-hidden="true" />
                退出 Esc
              </button>
            </div>
          </div>
        )}

        {!isRecording && (
          <div className="pointer-events-none absolute bottom-4 left-4 z-20">
            <LayerLegendControl
              project={project}
              canvasId={activeCanvasId}
              visibleLayers={visibleLayers}
              onChangeVisibleLayers={setVisibleLayers}
            />
          </div>
        )}

        <PresentationNarration
          step={currentStep}
          stepIndex={clampedStepIndex}
          totalSteps={activeScript?.steps.length ?? 0}
          dockOpen={rightDockVisible}
        />

        <PresentationDock
          panelAtBottom={showToolPanel}
          collapsed={dockCollapsed}
          progress={
            activeScript?.steps.length
              ? `${clampedStepIndex + 1}/${activeScript.steps.length}`
              : undefined
          }
          onExpand={() => setDockCollapsed(false)}
          panel={
            showToolPanel ? (
              <>
                {directorOpen && (
                  <AIDirectorPanel
                    open={directorOpen}
                    className="max-h-full w-full"
                    onClose={() => setActiveToolPanel(null)}
                    onScriptCreated={(created) => {
                      setActiveScriptId(created.id)
                      setActiveStepIndex(0)
                      setHasStartedScript(false)
                      if (created.steps[0]) {
                        applyDirectorStep(created.steps[0])
                      }
                      setIsPlayingScript(false)
                    }}
                  />
                )}

                {videoConfigOpen && activeScript && (
                  <div
                    role="dialog"
                    aria-label="录制高清演播视频"
                    className="pointer-events-auto flex max-h-full w-full flex-col overflow-hidden rounded-2xl border border-line bg-panel/95 text-xs shadow-2xl backdrop-blur-md"
                  >
                    <div className="flex shrink-0 items-center justify-between border-b border-line px-4 py-3">
                      <div className="flex min-w-0 items-center gap-2 font-semibold text-ink">
                        <Video size={14} className="shrink-0 text-accent" aria-hidden="true" />
                        <span className="truncate">录制演播视频：{activeScript.name}</span>
                      </div>
                      <button
                        type="button"
                        aria-label="关闭录制弹窗"
                        className="shrink-0 rounded p-1 text-muted hover:bg-workspace hover:text-ink"
                        onClick={() => setActiveToolPanel(null)}
                      >
                        <X size={14} aria-hidden="true" />
                      </button>
                    </div>

                    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
                      <VideoExportConfigFields
                        compact
                        resolution={videoOptions.resolution}
                        format={videoOptions.format}
                        showSubtitles={videoOptions.showSubtitles}
                        showDetailCard={videoOptions.showDetailCard}
                        onChangeResolution={(val) =>
                          setVideoOptions((prev) => ({ ...prev, resolution: val }))
                        }
                        onChangeFormat={(val) =>
                          setVideoOptions((prev) => ({ ...prev, format: val }))
                        }
                        onChangeShowSubtitles={(val) =>
                          setVideoOptions((prev) => ({ ...prev, showSubtitles: val }))
                        }
                        onChangeShowDetailCard={(val) =>
                          setVideoOptions((prev) => ({ ...prev, showDetailCard: val }))
                        }
                      />
                    </div>

                    <div className="flex shrink-0 items-center justify-end gap-2 border-t border-line bg-workspace/40 px-4 py-2.5">
                      <button
                        type="button"
                        className="h-8 rounded-lg border border-line px-3 text-xs font-medium hover:bg-workspace"
                        onClick={() => setActiveToolPanel(null)}
                      >
                        取消
                      </button>
                      <button
                        type="button"
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-accent px-4 text-xs font-medium text-white hover:opacity-90"
                        onClick={() => void startScriptVideoRecording(activeScript, videoOptions)}
                      >
                        <Video size={13} aria-hidden="true" />
                        开始自动录制
                      </button>
                    </div>
                  </div>
                )}

                {editingStep && activeScript && (
                  <StepEditorPanel
                    script={activeScript}
                    step={editingStep}
                    className="max-h-full w-full"
                    onClose={() => setActiveToolPanel(null)}
                    onUpdateStep={updateDirectorStep}
                    onDeleteStep={(scriptId, stepId) => {
                      setIsPlayingScript(false)
                      deleteDirectorStep(scriptId, stepId)
                      setActiveToolPanel(null)
                    }}
                    onCaptureCurrentCamera={(scriptId, stepId) => {
                      if (renderMode === '2d') {
                        const vp = canvas2dRef.current?.getViewport()
                        updateDirectorStep(scriptId, stepId, { viewport2d: vp, renderMode: '2d' })
                        showToast('已将该步更新为当前 2D 视口')
                        return
                      }
                      const cam = cameraRigRef.current?.getCurrentCameraState()
                      if (!cam) return
                      updateDirectorStep(scriptId, stepId, { camera3d: cam, renderMode })
                      showToast('已将该步镜头角度更新为当前 3D 视角')
                    }}
                  />
                )}
              </>
            ) : (
              hasDetailCard && (
                <ReadonlyDetailCard
                  project={project}
                  selectedAssetId={selectedAssetId}
                  selectedRelationId={selectedRelationId}
                  traceAnchorAssetId={traceAnchorAssetId}
                  highlightPropertyKeys={currentStep?.highlightPropertyKeys}
                  className="max-h-full w-full"
                  onClose={() => {
                    pauseIfPlaying()
                    clearSelection()
                  }}
                  onToggleTrace={(assetId) => {
                    pauseIfPlaying()
                    toggleTrace(assetId)
                  }}
                  onDrillDown={handleDrillDown}
                  onSelectAsset={(assetId) => {
                    pauseIfPlaying()
                    selectAssetOnly(assetId)
                  }}
                />
              )
            )
          }
          controls={
            showScriptDock && (
              <ScriptPlayerBar
                layout="sidebar"
                hideInlineEditor
                scripts={project.scripts}
                activeScriptId={activeScript?.id ?? null}
                activeStepIndex={clampedStepIndex}
                isPlaying={isPlayingScript}
                editable={presentMode === 'rehearse'}
                editingStepId={editingStepId}
                directorOpen={directorOpen}
                videoConfigOpen={videoConfigOpen}
                legacyBookmarkCount={project.bookmarks.length}
                onCollapse={() => setDockCollapsed(true)}
                onEditingStepChange={(stepId) => {
                  setDockCollapsed(false)
                  setActiveToolPanel(stepId ? { type: 'edit-step', stepId } : null)
                }}
                onSelectScript={(id) => {
                  setIsPlayingScript(false)
                  setActiveScriptId(id)
                  setActiveStepIndex(0)
                  setHasStartedScript(false)
                  if (activeToolPanel?.type === 'edit-step') {
                    setActiveToolPanel(null)
                  }
                  const nextScript = project.scripts.find((s) => s.id === id)
                  if (nextScript?.steps[0]) {
                    applyDirectorStep(nextScript.steps[0])
                  }
                }}
                onSelectStep={(idx) => {
                  setIsPlayingScript(false)
                  selectScriptStep(idx)
                }}
                onTogglePlay={toggleScriptPlayback}
                onPrevStep={() => {
                  setIsPlayingScript(false)
                  selectScriptStep(clampedStepIndex - 1)
                }}
                onNextStep={() => {
                  setIsPlayingScript(false)
                  selectScriptStep(clampedStepIndex + 1)
                }}
                onOpenAIDirector={() => {
                  setDockCollapsed(false)
                  setActiveToolPanel((prev) => (prev?.type === 'ai' ? null : { type: 'ai' }))
                }}
                onOpenVideoExport={() => {
                  setIsPlayingScript(false)
                  setDockCollapsed(false)
                  setActiveToolPanel((prev) => (prev?.type === 'video' ? null : { type: 'video' }))
                }}
                onCreateManualScript={handleCreateManualScript}
                onAddCurrentStep={handleAddCurrentStep}
                onAddSlideStep={handleAddSlideStep}
                onConvertBookmarks={handleConvertBookmarks}
                onUpdateStep={updateDirectorStep}
                onDeleteStep={(scriptId, stepId) => {
                  setIsPlayingScript(false)
                  deleteDirectorStep(scriptId, stepId)
                  if (activeToolPanel?.type === 'edit-step' && activeToolPanel.stepId === stepId) {
                    setActiveToolPanel(null)
                  }
                }}
                onReorderSteps={reorderDirectorSteps}
                onCaptureCurrentCamera={(scriptId, stepId) => {
                  if (renderMode === '2d') {
                    const vp = canvas2dRef.current?.getViewport()
                    updateDirectorStep(scriptId, stepId, { viewport2d: vp, renderMode: '2d' })
                    showToast('已将该步更新为当前 2D 视口')
                    return
                  }
                  const cam = cameraRigRef.current?.getCurrentCameraState()
                  if (!cam) return
                  updateDirectorStep(scriptId, stepId, { camera3d: cam, renderMode })
                  showToast('已将该步镜头角度更新为当前 3D 视角')
                }}
              />
            )
          }
        />
      </div>
    </div>
  )
}
