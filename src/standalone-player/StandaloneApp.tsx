import {
  Briefcase,
  ChevronRight,
  GitBranch,
  Maximize2,
  Minimize2,
  Moon,
  PanelRightClose,
  RotateCcw,
  Search,
  Sun,
  X
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BookmarkBar } from '../renderer/src/components/presentation/BookmarkBar'
import { LayerLegendControl } from '../renderer/src/components/presentation/LayerLegendControl'
import {
  ReadonlyCanvas2D,
  type ReadonlyCanvas2DHandle
} from '../renderer/src/components/presentation/ReadonlyCanvas2D'
import { ReadonlyDetailCard } from '../renderer/src/components/presentation/ReadonlyDetailCard'
import {
  PresentationDock,
  PresentationLeftRail,
  PresentationNarration
} from '../renderer/src/components/presentation/PresentationDock'
import {
  DrillResult,
  ExecutiveStatus,
  ResilienceDock
} from '../renderer/src/components/presentation/ResiliencePresentation'
import {
  directorStepDelay,
  useResiliencePresentation
} from '../renderer/src/components/presentation/useResiliencePresentation'
import { ScriptPlayerBar } from '../renderer/src/components/presentation/ScriptPlayerBar'
import { SlideOverlayCard } from '../renderer/src/components/presentation/SlideOverlayCard'
import { ARCH_LAYER_META, RELATION_CATEGORY_META } from '../renderer/src/lib/archMeta'
import { ArchScene3D } from '../renderer/src/scene3d/ArchScene3D'
import { resolveMetricCamera } from '../renderer/src/scene3d/cameraMath'
import type { CameraRigHandle } from '../renderer/src/scene3d/CameraRig'
import { findCanvasPath } from '../renderer/src/utils/canvasGeometry'
import { canOrbitDirectorStep } from '../renderer/src/utils/directorStep'
import { computeAssetTrace } from '../renderer/src/utils/traceGraph'
import type {
  ArchLayer,
  ArchProjectFile,
  CameraBookmark,
  DirectorStep,
  ResilienceDrill,
  PresentationRenderMode
} from '../shared/schema'
import { findResilienceCanvas } from '../shared/resilience'
import { MOCK_STANDALONE_PROJECT } from './mockProject'

export interface StandalonePayload {
  project: ArchProjectFile
  defaultRenderMode?: PresentationRenderMode
  title?: string
  defaultToScript?: boolean
  theme?: 'light' | 'dark'
  executiveMode?: boolean
  brandWatermark?: 'minimal' | 'custom' | 'hidden'
  customBrandText?: string
}

declare global {
  interface Window {
    __ARCH_PAYLOAD__?: StandalonePayload | ArchProjectFile | null
  }
}

function resolvePayload(): {
  project: ArchProjectFile
  defaultMode: PresentationRenderMode
  defaultToScript: boolean
  theme: 'light' | 'dark'
  executiveMode: boolean
  brandWatermark: 'minimal' | 'custom' | 'hidden'
  customBrandText?: string
} {
  const raw = window.__ARCH_PAYLOAD__
  if (!raw) {
    return {
      project: MOCK_STANDALONE_PROJECT,
      defaultMode: '3d-layered',
      defaultToScript: MOCK_STANDALONE_PROJECT.scripts.length > 0,
      theme: 'light',
      executiveMode: false,
      brandWatermark: 'minimal'
    }
  }
  if ('project' in raw && raw.project) {
    const hasScripts = Array.isArray(raw.project.scripts) && raw.project.scripts.length > 0
    return {
      project: raw.project,
      defaultMode: raw.defaultRenderMode ?? '3d-layered',
      defaultToScript: Boolean(raw.defaultToScript && hasScripts),
      theme: raw.theme === 'dark' ? 'dark' : 'light',
      executiveMode: Boolean(raw.executiveMode),
      brandWatermark: raw.brandWatermark ?? 'minimal',
      customBrandText: raw.customBrandText
    }
  }
  const plainProject = raw as ArchProjectFile
  return {
    project: plainProject,
    defaultMode: '3d-layered',
    defaultToScript: false,
    theme: 'light',
    executiveMode: false,
    brandWatermark: 'minimal'
  }
}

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
  onComplete?: () => void
}

export function StandaloneApp(): React.JSX.Element {
  const initial = useMemo(() => resolvePayload(), [])
  const project = initial.project
  const hasScripts = project.scripts.length > 0
  const startsWithScript = hasScripts && (initial.defaultToScript || project.bookmarks.length === 0)
  const [initialStep] = useState(() =>
    initial.defaultToScript ? project.scripts[0]?.steps[0] : undefined
  )
  const initialCanvasId =
    initialStep && project.canvases[initialStep.canvasId]
      ? initialStep.canvasId
      : project.rootCanvasId

  const cameraRigRef = useRef<CameraRigHandle>(null)
  const canvas2dRef = useRef<ReadonlyCanvas2DHandle>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const pendingCameraRef = useRef<PendingCameraApply | null>(
    initialStep?.renderMode === '2d' && !initialStep.viewport2d && initialStep.focusedAssetId
      ? { renderMode: '2d', focusedAssetId: initialStep.focusedAssetId, durationMs: 0 }
      : null
  )

  const [dockTab, setDockTab] = useState<'bookmarks' | 'scripts'>(
    startsWithScript ? 'scripts' : 'bookmarks'
  )
  const [dockCollapsed, setDockCollapsed] = useState(false)
  const [activeScriptId, setActiveScriptId] = useState<string | null>(
    () => project.scripts[0]?.id ?? null
  )
  const [activeStepIndex, setActiveStepIndex] = useState(0)
  const [hasAppliedStep, setHasAppliedStep] = useState(Boolean(initialStep))
  const [isPlayingScript, setIsPlayingScript] = useState(false)
  const resilience = useResiliencePresentation()
  const { applyStep: applyResilienceStep, clear: clearDrill, changeVariant } = resilience
  const hasExecutiveData = Boolean(
    project.executiveOverview ||
    project.drills?.length ||
    Object.values(project.assets).some((asset) => asset.businessRole || asset.resiliencePromise)
  )
  const [visibleLayers, setVisibleLayers] = useState<ArchLayer[] | null>(null)
  const [executiveMode, setExecutiveMode] = useState(initial.executiveMode)

  const [canvasNavStack, setCanvasNavStack] = useState(() =>
    findCanvasPath(project, initialCanvasId)
  )
  const [renderMode, setRenderMode] = useState(initialStep?.renderMode ?? initial.defaultMode)
  const [activeBookmarkId, setActiveBookmarkId] = useState<string | null>(null)
  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(
    initialStep?.focusedAssetId ?? null
  )
  const [selectedRelationId, setSelectedRelationId] = useState<string | null>(
    initialStep?.focusedAssetId ? null : (initialStep?.focusedRelationId ?? null)
  )
  const [traceAnchorAssetId, setTraceAnchorAssetId] = useState<string | null>(
    initialStep?.traceHighlightAssetId ?? null
  )
  const [theme, setTheme] = useState(initial.theme)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')

  const activeCanvasId = canvasNavStack[canvasNavStack.length - 1] ?? project.rootCanvasId

  const activeScript = useMemo(() => {
    if (!hasScripts) return null
    return project.scripts.find((s) => s.id === activeScriptId) ?? project.scripts[0]
  }, [activeScriptId, hasScripts, project.scripts])

  const clampedStepIndex = useMemo(() => {
    if (!activeScript || activeScript.steps.length === 0) return 0
    return Math.min(activeStepIndex, activeScript.steps.length - 1)
  }, [activeScript, activeStepIndex])

  const currentStep = useMemo(() => {
    if (dockTab !== 'scripts' || !activeScript || activeScript.steps.length === 0) return null
    return activeScript.steps[clampedStepIndex] ?? null
  }, [activeScript, clampedStepIndex, dockTab])
  const displayedStep = hasAppliedStep ? currentStep : null

  const traceHighlight = useMemo(() => {
    if (!traceAnchorAssetId) return null
    return computeAssetTrace(project, traceAnchorAssetId)
  }, [project, traceAnchorAssetId])

  const breadcrumbs = canvasNavStack
    .map((id) => project.canvases[id])
    .filter((item): item is NonNullable<typeof item> => Boolean(item))

  const applyBookmark = useCallback(
    (bm: CameraBookmark) => {
      if (!project.canvases[bm.canvasId]) return
      setIsPlayingScript(false)
      clearDrill()
      changeVariant('ha')
      setActiveBookmarkId(bm.id)
      setCanvasNavStack(findCanvasPath(project, bm.canvasId))

      pendingCameraRef.current = null
      if (bm.renderMode !== renderMode || bm.canvasId !== activeCanvasId) {
        pendingCameraRef.current = {
          renderMode: bm.renderMode,
          viewport2d: bm.viewport2d,
          camera3d: bm.camera3d,
          durationMs: 680
        }
        setRenderMode(bm.renderMode)
      } else if (bm.renderMode === '2d') {
        if (bm.viewport2d) {
          canvas2dRef.current?.setViewport(bm.viewport2d)
        } else {
          canvas2dRef.current?.fitView()
        }
      } else if (bm.camera3d) {
        cameraRigRef.current?.flyTo(bm.camera3d, 680)
      }

      if (bm.focusedAssetId && project.assets[bm.focusedAssetId]) {
        setSelectedAssetId(bm.focusedAssetId)
        setSelectedRelationId(null)
      } else {
        setSelectedAssetId(null)
        setSelectedRelationId(null)
      }

      if (bm.traceHighlightAssetId && project.assets[bm.traceHighlightAssetId]) {
        setTraceAnchorAssetId(bm.traceHighlightAssetId)
      } else {
        setTraceAnchorAssetId(null)
      }
    },
    [activeCanvasId, changeVariant, clearDrill, project, renderMode]
  )

  const applyDirectorStep = useCallback(
    (step: DirectorStep) => {
      const onComplete = applyResilienceStep(step, project.drills)
      const targetCanvasId = project.canvases[step.canvasId] ? step.canvasId : project.rootCanvasId
      setHasAppliedStep(true)
      setCanvasNavStack(findCanvasPath(project, targetCanvasId))

      pendingCameraRef.current = null
      if (step.renderMode !== renderMode || targetCanvasId !== activeCanvasId) {
        pendingCameraRef.current = {
          renderMode: step.renderMode,
          viewport2d: step.viewport2d,
          focusedAssetId: step.focusedAssetId,
          camera3d: step.camera3d,
          durationMs: 820,
          onComplete
        }
        setRenderMode(step.renderMode)
      } else if (step.renderMode === '2d') {
        if (step.viewport2d) {
          canvas2dRef.current?.setViewport(step.viewport2d)
        } else if (step.focusedAssetId) {
          void canvas2dRef.current?.focusAsset(step.focusedAssetId)
        } else {
          canvas2dRef.current?.fitView()
        }
      } else if (step.camera3d) {
        cameraRigRef.current?.flyTo(step.camera3d, 820, onComplete)
      } else {
        onComplete?.()
      }

      if (step.focusedAssetId && project.assets[step.focusedAssetId]) {
        setSelectedAssetId(step.focusedAssetId)
        setSelectedRelationId(null)
      } else if (step.focusedRelationId && project.relations[step.focusedRelationId]) {
        setSelectedRelationId(step.focusedRelationId)
        setSelectedAssetId(null)
      } else {
        setSelectedAssetId(null)
        setSelectedRelationId(null)
      }

      if (step.traceHighlightAssetId && project.assets[step.traceHighlightAssetId]) {
        setTraceAnchorAssetId(step.traceHighlightAssetId)
      } else {
        setTraceAnchorAssetId(null)
      }
    },
    [activeCanvasId, applyResilienceStep, project, renderMode]
  )

  useEffect(() => {
    const pending = pendingCameraRef.current
    if (!pending) return
    const timer = window.setTimeout(() => {
      if (pendingCameraRef.current !== pending) return
      pendingCameraRef.current = null
      if (pending.renderMode === '2d') {
        if (pending.viewport2d) {
          canvas2dRef.current?.setViewport(pending.viewport2d)
        } else if (pending.focusedAssetId) {
          void canvas2dRef.current?.focusAsset(pending.focusedAssetId)
        } else {
          canvas2dRef.current?.fitView()
        }
      } else if (pending.camera3d) {
        cameraRigRef.current?.flyTo(pending.camera3d, pending.durationMs, pending.onComplete)
      } else {
        pending.onComplete?.()
      }
    }, 90)
    return () => window.clearTimeout(timer)
  }, [renderMode, activeCanvasId])

  useEffect(() => {
    if (!initialStep) return
    applyResilienceStep(initialStep, project.drills)?.()
  }, [applyResilienceStep, initialStep, project.drills])

  const selectScriptStep = useCallback(
    (index: number) => {
      if (!activeScript || activeScript.steps.length === 0) return
      const safeIndex =
        ((index % activeScript.steps.length) + activeScript.steps.length) %
        activeScript.steps.length
      setActiveStepIndex(safeIndex)
      applyDirectorStep(activeScript.steps[safeIndex])
    },
    [activeScript, applyDirectorStep]
  )

  useEffect(() => {
    if (!isPlayingScript || dockTab !== 'scripts' || !activeScript) return
    const step = activeScript.steps[clampedStepIndex]
    if (!step) return

    const timer = window.setTimeout(
      () => {
        if (clampedStepIndex + 1 >= activeScript.steps.length) {
          setIsPlayingScript(false)
          return
        }
        selectScriptStep(clampedStepIndex + 1)
      },
      directorStepDelay(project, step)
    )

    return () => window.clearTimeout(timer)
  }, [activeScript, clampedStepIndex, dockTab, isPlayingScript, project, selectScriptStep])

  const toggleScriptPlayback = useCallback(() => {
    if (!currentStep) return
    if (!isPlayingScript) applyDirectorStep(currentStep)
    setIsPlayingScript(!isPlayingScript)
  }, [applyDirectorStep, currentStep, isPlayingScript])

  const stepBookmark = useCallback(
    (delta: -1 | 1) => {
      const list = project.bookmarks
      if (list.length === 0) return
      const idx = list.findIndex((b) => b.id === activeBookmarkId)
      const nextIdx =
        idx < 0 ? (delta > 0 ? 0 : list.length - 1) : (idx + delta + list.length) % list.length
      applyBookmark(list[nextIdx])
    },
    [activeBookmarkId, applyBookmark, project.bookmarks]
  )

  useEffect(() => {
    const onFsChange = (): void => setIsFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', onFsChange)
    return () => document.removeEventListener('fullscreenchange', onFsChange)
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setSearchOpen((v) => !v)
        return
      }
      if (searchOpen) {
        if (event.key === 'Escape') {
          event.preventDefault()
          setSearchOpen(false)
        }
        return
      }
      if (event.target instanceof HTMLButtonElement && event.key === ' ') return
      if (event.key === 'ArrowLeft') {
        event.preventDefault()
        if (dockTab === 'scripts' && activeScript && activeScript.steps.length > 0) {
          setIsPlayingScript(false)
          selectScriptStep(clampedStepIndex - 1)
        } else {
          stepBookmark(-1)
        }
      } else if (event.key === 'ArrowRight') {
        event.preventDefault()
        if (dockTab === 'scripts' && activeScript && activeScript.steps.length > 0) {
          setIsPlayingScript(false)
          selectScriptStep(clampedStepIndex + 1)
        } else {
          stepBookmark(1)
        }
      } else if (event.key === ' ') {
        if (currentStep) {
          event.preventDefault()
          toggleScriptPlayback()
        }
      } else if (event.key === 'Escape') {
        setIsPlayingScript(false)
        clearDrill()
        setTraceAnchorAssetId(null)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    activeScript,
    clampedStepIndex,
    clearDrill,
    currentStep,
    dockTab,
    searchOpen,
    selectScriptStep,
    stepBookmark,
    toggleScriptPlayback
  ])

  const searchHits = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    const items: Array<{
      id: string
      kind: 'asset' | 'relation'
      title: string
      subtitle: string
      snippet?: string
      canvasId?: string
      canvasName: string
      assetId?: string
      relationId?: string
    }> = []

    for (const asset of Object.values(project.assets)) {
      const prop = q
        ? asset.properties.find(
            (p) => p.key.toLowerCase().includes(q) || p.value.toLowerCase().includes(q)
          )
        : asset.properties[0]
      if (
        q &&
        !asset.name.toLowerCase().includes(q) &&
        !asset.summary.toLowerCase().includes(q) &&
        !prop
      ) {
        continue
      }
      const loc = project.canvases[activeCanvasId]?.nodes.some((n) => n.assetId === asset.id)
        ? project.canvases[activeCanvasId]
        : Object.values(project.canvases).find((c) => c.nodes.some((n) => n.assetId === asset.id))
      items.push({
        id: `a:${asset.id}`,
        kind: 'asset',
        title: asset.name,
        subtitle: ARCH_LAYER_META[asset.layer].label,
        snippet: prop ? `${prop.key}: ${prop.value}` : asset.summary,
        canvasId: loc?.id,
        canvasName: loc?.name ?? '未放置',
        assetId: asset.id
      })
    }

    for (const rel of Object.values(project.relations)) {
      const srcName = project.assets[rel.sourceAssetId]?.name ?? rel.sourceAssetId
      const dstName = project.assets[rel.targetAssetId]?.name ?? rel.targetAssetId
      const prop = q
        ? rel.properties.find(
            (p) => p.key.toLowerCase().includes(q) || p.value.toLowerCase().includes(q)
          )
        : rel.properties[0]
      if (
        q &&
        !rel.shortLabel.toLowerCase().includes(q) &&
        !srcName.toLowerCase().includes(q) &&
        !dstName.toLowerCase().includes(q) &&
        !prop
      ) {
        continue
      }
      const loc = Object.values(project.canvases).find((c) =>
        c.edges.some((e) => e.relationId === rel.id)
      )
      items.push({
        id: `r:${rel.id}`,
        kind: 'relation',
        title: `${srcName} → ${dstName}`,
        subtitle: `${RELATION_CATEGORY_META[rel.category].label}${rel.shortLabel ? ` · ${rel.shortLabel}` : ''}`,
        snippet: prop ? `${prop.key}: ${prop.value}` : undefined,
        canvasId: loc?.id,
        canvasName: loc?.name ?? '连线',
        relationId: rel.id
      })
    }
    return items.slice(0, 30)
  }, [activeCanvasId, project, searchQuery])

  const handleDrillDown = (assetId: string): void => {
    const childId = project.assets[assetId]?.childCanvasId
    if (!childId || !project.canvases[childId]) return
    setIsPlayingScript(false)
    clearDrill()
    setCanvasNavStack((prev) => {
      const idx = prev.indexOf(childId)
      return idx >= 0 ? prev.slice(0, idx + 1) : [...prev, childId]
    })
    setSelectedAssetId(null)
    setSelectedRelationId(null)
  }

  const playManualDrill = (drill: ResilienceDrill): void => {
    setIsPlayingScript(false)
    pendingCameraRef.current = null
    const canvasId = findResilienceCanvas(project, activeCanvasId, drill.targetAssetIds)
    if (canvasId !== activeCanvasId) setCanvasNavStack(findCanvasPath(project, canvasId))
    resilience.play(drill)
  }

  const toggleTheme = (): void => {
    setTheme((current) => (current === 'light' ? 'dark' : 'light'))
  }

  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  const toggleFullscreen = (): void => {
    if (!document.fullscreenElement) {
      void rootRef.current?.requestFullscreen().catch(() => undefined)
    } else {
      void document.exitFullscreen().catch(() => undefined)
    }
  }

  const traceName = traceAnchorAssetId ? project.assets[traceAnchorAssetId]?.name : undefined
  const showDock = hasScripts || project.bookmarks.length > 0
  const showDetail = Boolean(
    (selectedAssetId && project.assets[selectedAssetId]) ||
    (selectedRelationId && project.relations[selectedRelationId])
  )

  return (
    <div
      ref={rootRef}
      className="relative flex h-dvh w-screen flex-col overflow-hidden bg-workspace text-ink"
    >
      <div className="relative min-h-0 flex-1">
        {renderMode === '2d' ? (
          <ReadonlyCanvas2D
            ref={canvas2dRef}
            initialViewport={
              initialStep?.canvasId === activeCanvasId ? initialStep.viewport2d : undefined
            }
            project={project}
            canvasId={activeCanvasId}
            selectedAssetId={selectedAssetId}
            selectedRelationId={selectedRelationId}
            traceHighlight={traceHighlight}
            visibleLayers={visibleLayers}
            onSelectAsset={(assetId) => {
              setIsPlayingScript(false)
              setSelectedAssetId(assetId)
              setSelectedRelationId(null)
            }}
            onSelectRelation={(relationId) => {
              setIsPlayingScript(false)
              setSelectedRelationId(relationId)
              setSelectedAssetId(null)
            }}
            onClearSelection={() => {
              setIsPlayingScript(false)
              setSelectedAssetId(null)
              setSelectedRelationId(null)
              setTraceAnchorAssetId(null)
            }}
            onDrillDown={handleDrillDown}
          />
        ) : (
          <ArchScene3D
            ref={cameraRigRef}
            initialCamera={
              displayedStep?.renderMode === renderMode ? displayedStep.camera3d : undefined
            }
            project={project}
            canvasId={activeCanvasId}
            renderMode={renderMode}
            selectedAssetId={selectedAssetId}
            selectedRelationId={selectedRelationId}
            traceHighlight={traceHighlight}
            executiveMode={executiveMode && hasExecutiveData}
            architectureVariant={resilience.variant}
            restoredAt={resilience.restoredAt}
            drillRun={resilience.run}
            metricAssetIds={resilience.focusedIds}
            visibleLayers={visibleLayers}
            theme={theme}
            autoRotate={canOrbitDirectorStep(displayedStep) && displayedStep?.autoRotate === true}
            onSelectAsset={(assetId) => {
              setIsPlayingScript(false)
              setSelectedAssetId(assetId)
              setSelectedRelationId(null)
            }}
            onSelectRelation={(relationId) => {
              setIsPlayingScript(false)
              setSelectedRelationId(relationId)
              setSelectedAssetId(null)
            }}
            onClearSelection={() => {
              setIsPlayingScript(false)
              setSelectedAssetId(null)
              setSelectedRelationId(null)
              setTraceAnchorAssetId(null)
            }}
            onDrillDown={handleDrillDown}
            onUserInteract={() => setIsPlayingScript(false)}
          />
        )}

        {/* 顶部悬浮控制胶囊 */}
        <div className="pointer-events-none absolute inset-x-4 top-4 z-20 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
          <nav
            aria-label="演示面包屑"
            className="pointer-events-auto flex min-w-0 max-w-full items-center gap-1 justify-self-start overflow-hidden presentation-pill px-3.5 py-1.5"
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
                        setIsPlayingScript(false)
                        clearDrill()
                        setCanvasNavStack((prev) => prev.slice(0, idx + 1))
                        setSelectedAssetId(null)
                        setSelectedRelationId(null)
                      }}
                    >
                      {crumb.name}
                    </button>
                  )}
                </span>
              )
            })}
          </nav>

          <div
            role="group"
            aria-label="视图模式"
            className="pointer-events-auto flex items-center gap-1 whitespace-nowrap presentation-pill p-1 max-md:col-span-2 max-md:row-start-2 max-md:justify-self-center"
          >
            {MODE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setIsPlayingScript(false)
                  clearDrill()
                  setRenderMode(opt.id)
                }}
                aria-pressed={renderMode === opt.id}
                className="presentation-segment"
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="pointer-events-auto col-start-2 row-start-1 flex min-w-0 items-center justify-end gap-1.5 md:col-start-3">
            <button
              type="button"
              title="切换业务视角（优先展示业务价值与术语解释，收起底层端口参数）"
              aria-pressed={executiveMode}
              className={`presentation-pill presentation-pill-button transition-colors ${
                executiveMode
                  ? 'border-accent bg-accent text-white'
                  : 'text-ink hover:border-accent hover:text-accent'
              }`}
              onClick={() => setExecutiveMode((v) => !v)}
            >
              <Briefcase size={13} aria-hidden="true" />
              <span className="hidden md:inline">业务视角</span>
            </button>

            <button
              type="button"
              title="搜索资产、IP 或端口 (Ctrl+K)"
              className="presentation-pill presentation-pill-button text-ink hover:border-accent hover:text-accent"
              onClick={() => setSearchOpen(true)}
            >
              <Search size={13} aria-hidden="true" />
              <span className="hidden md:inline">搜索</span>
            </button>

            <button
              type="button"
              title="重置镜头"
              className="presentation-pill grid size-8 place-items-center text-ink hover:border-accent hover:text-accent"
              onClick={() => {
                setIsPlayingScript(false)
                if (renderMode === '2d') {
                  canvas2dRef.current?.fitView()
                } else {
                  cameraRigRef.current?.resetView()
                }
              }}
            >
              <RotateCcw size={13} aria-hidden="true" />
            </button>

            <button
              type="button"
              title="切换浅色/深色外观"
              className="presentation-pill grid size-8 place-items-center text-ink hover:border-accent hover:text-accent"
              onClick={toggleTheme}
            >
              {theme === 'light' ? <Moon size={13} /> : <Sun size={13} />}
            </button>

            <button
              type="button"
              title={isFullscreen ? '退出全屏' : '全屏演示'}
              className="presentation-pill grid size-8 place-items-center text-ink hover:border-accent hover:text-accent"
              onClick={toggleFullscreen}
            >
              {isFullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
            </button>
          </div>
          <div className="col-span-full flex min-w-0 flex-col items-center gap-2 empty:hidden">
            {traceName && (
              <div className="pointer-events-auto flex max-w-full items-center gap-2 rounded-full border border-accent/40 bg-panel/95 px-3.5 py-1 text-xs shadow-md">
                <GitBranch size={13} className="text-accent" aria-hidden="true" />
                <span>
                  正在溯源：<strong className="font-medium">{traceName}</strong>
                </span>
                <button
                  type="button"
                  className="inline-flex items-center gap-1 rounded-full bg-workspace px-2 py-0.5 text-[11px] text-muted hover:text-ink"
                  onClick={() => setTraceAnchorAssetId(null)}
                >
                  <X size={11} aria-hidden="true" />
                  退出
                </button>
              </div>
            )}
            {renderMode !== '2d' && (
              <ExecutiveStatus
                project={project}
                state={resilience}
                theme={theme}
                onFocus={(ids) => {
                  const canvasId = findResilienceCanvas(project, activeCanvasId, ids)
                  const camera = resolveMetricCamera(project, canvasId, renderMode, ids)
                  if (!camera) return
                  setIsPlayingScript(false)
                  resilience.setFocusedIds(ids)
                  if (canvasId === activeCanvasId) cameraRigRef.current?.flyTo(camera)
                  else {
                    pendingCameraRef.current = { renderMode, camera3d: camera, durationMs: 680 }
                    setCanvasNavStack(findCanvasPath(project, canvasId))
                  }
                }}
              />
            )}
          </div>
        </div>

        <SlideOverlayCard
          project={project}
          step={resilience.run ? null : displayedStep}
          stepIndex={clampedStepIndex}
          totalSteps={activeScript?.steps.length ?? 0}
        />

        <PresentationNarration
          step={
            resilience.run && displayedStep?.drillId !== resilience.run.drill.id ? null : displayedStep
          }
          stepIndex={clampedStepIndex}
          totalSteps={activeScript?.steps.length ?? 0}
          dockOpen={showDock && !dockCollapsed}
        />
        <PresentationLeftRail
          detail={
            showDetail && resilience.run?.phase !== 'result' && (
              <ReadonlyDetailCard
                className="max-h-full w-full"
                project={project}
                selectedAssetId={selectedAssetId}
                selectedRelationId={selectedRelationId}
                traceAnchorAssetId={traceAnchorAssetId}
                highlightPropertyKeys={displayedStep?.highlightPropertyKeys}
                executiveMode={executiveMode}
                onClose={() => {
                  setSelectedAssetId(null)
                  setSelectedRelationId(null)
                }}
                onToggleTrace={(assetId) =>
                  setTraceAnchorAssetId((prev) => (prev === assetId ? null : assetId))
                }
                onDrillDown={handleDrillDown}
                onSelectAsset={(assetId) => {
                  setIsPlayingScript(false)
                  setSelectedAssetId(assetId)
                  setSelectedRelationId(null)
                }}
              />
            )
          }
          result={
            renderMode !== '2d' && resilience.run?.phase === 'result' && (
              <DrillResult
                key={resilience.run.startedAt}
                variant={resilience.variant}
                run={resilience.run}
                onCompare={(compare) => {
                  setIsPlayingScript(false)
                  resilience.setCompare(compare)
                }}
              />
            )
          }
          footer={
            <>
              <LayerLegendControl
                project={project}
                canvasId={activeCanvasId}
                visibleLayers={visibleLayers}
                onChangeVisibleLayers={setVisibleLayers}
              />
              {initial.brandWatermark !== 'hidden' && (
                <div className="text-[11px] tracking-wide text-muted/75 select-none">
                  {initial.brandWatermark === 'custom' && initial.customBrandText
                    ? initial.customBrandText
                    : '层构 Stratum'}
                </div>
              )}
            </>
          }
        />

        <PresentationDock
          auxiliaryControls={
            renderMode !== '2d' && (
              <ResilienceDock
                project={project}
                state={resilience}
                pause={() => setIsPlayingScript(false)}
                onPlay={playManualDrill}
              />
            )
          }
          collapsed={dockCollapsed}
          progress={
            currentStep ? `${clampedStepIndex + 1}/${activeScript?.steps.length}` : undefined
          }
          onExpand={() => setDockCollapsed(false)}
          controls={
            showDock && (
              <>
                {hasScripts && project.bookmarks.length > 0 && (
                  <div
                    role="tablist"
                    aria-label="演播控制栏切换"
                    className="pointer-events-auto flex shrink-0 items-center gap-0.5 self-end rounded-full border border-line bg-panel/90 p-1 text-xs shadow-lg backdrop-blur-md"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={dockTab === 'scripts'}
                      onClick={() => {
                        setDockTab('scripts')
                        if (activeScript?.steps[clampedStepIndex]) {
                          applyDirectorStep(activeScript.steps[clampedStepIndex])
                        }
                      }}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        dockTab === 'scripts'
                          ? 'bg-accent text-white shadow-2xs'
                          : 'text-muted hover:text-ink'
                      }`}
                    >
                      演播剧本
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={dockTab === 'bookmarks'}
                      onClick={() => {
                        setIsPlayingScript(false)
                        clearDrill()
                        changeVariant('ha')
                        setDockTab('bookmarks')
                      }}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        dockTab === 'bookmarks'
                          ? 'bg-accent text-white shadow-2xs'
                          : 'text-muted hover:text-ink'
                      }`}
                    >
                      书签 ({project.bookmarks.length})
                    </button>
                  </div>
                )}

                {dockTab === 'scripts' && hasScripts ? (
                  <ScriptPlayerBar
                    layout="sidebar"
                    onCollapse={() => setDockCollapsed(true)}
                    scripts={project.scripts}
                    activeScriptId={activeScript?.id ?? null}
                    activeStepIndex={clampedStepIndex}
                    isPlaying={isPlayingScript}
                    editable={false}
                    onSelectScript={(id) => {
                      setIsPlayingScript(false)
                      clearDrill()
                      changeVariant('ha')
                      setActiveScriptId(id)
                      setActiveStepIndex(0)
                      const target = project.scripts.find((s) => s.id === id)
                      if (target?.steps[0]) {
                        applyDirectorStep(target.steps[0])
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
                  />
                ) : (
                  <div className="pointer-events-auto flex min-w-0 items-center gap-1 rounded-2xl border border-line bg-panel/95 p-1 text-xs shadow-xl backdrop-blur-md">
                    <BookmarkBar
                      bookmarks={project.bookmarks}
                      activeBookmarkId={activeBookmarkId}
                      editable={false}
                      onSelectBookmark={applyBookmark}
                      onPrev={() => stepBookmark(-1)}
                      onNext={() => stepBookmark(1)}
                      inDock
                    />
                    <button
                      type="button"
                      title="收起演播控制栏"
                      aria-label="收起演播控制栏"
                      className="shrink-0 rounded p-1 text-muted hover:bg-workspace hover:text-ink"
                      onClick={() => setDockCollapsed(true)}
                    >
                      <PanelRightClose size={14} aria-hidden="true" />
                    </button>
                  </div>
                )}
              </>
            )
          }
        />
      </div>

      {searchOpen && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setSearchOpen(false)}
          className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/35 px-4 pt-20"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex w-full max-w-xl flex-col overflow-hidden rounded-xl border border-line bg-panel shadow-2xl"
          >
            <div className="flex items-center gap-2 border-b border-line px-4 py-3">
              <Search size={15} className="text-muted" aria-hidden="true" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="搜资产名称、IP、端口或连线属性..."
                className="min-w-0 flex-1 bg-transparent text-sm outline-none"
                autoFocus
              />
              <button
                type="button"
                className="rounded p-1 text-muted hover:bg-workspace"
                onClick={() => setSearchOpen(false)}
              >
                <X size={14} aria-hidden="true" />
              </button>
            </div>

            <div className="max-h-[55vh] overflow-auto p-2">
              {searchHits.length === 0 ? (
                <p className="py-8 text-center text-xs text-muted">无匹配结果</p>
              ) : (
                <ul className="space-y-1">
                  {searchHits.map((hit) => (
                    <li key={hit.id}>
                      <button
                        type="button"
                        className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-xs hover:bg-accent-soft"
                        onClick={() => {
                          setIsPlayingScript(false)
                          if (hit.canvasId && hit.canvasId !== activeCanvasId) {
                            clearDrill()
                            setCanvasNavStack(findCanvasPath(project, hit.canvasId))
                          }
                          if (hit.assetId) {
                            setSelectedAssetId(hit.assetId)
                            setSelectedRelationId(null)
                            if (renderMode === '2d') {
                              window.setTimeout(() => {
                                canvas2dRef.current?.focusAsset(hit.assetId!)
                              }, 80)
                            }
                          } else if (hit.relationId) {
                            setSelectedRelationId(hit.relationId)
                            setSelectedAssetId(null)
                          }
                          setSearchOpen(false)
                        }}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="truncate font-medium text-ink">{hit.title}</span>
                            <span className="rounded bg-workspace px-1.5 py-0.5 text-[10px] text-muted">
                              {hit.subtitle}
                            </span>
                          </div>
                          {hit.snippet && (
                            <p className="mt-0.5 truncate font-mono text-[11px] text-muted">
                              {hit.snippet}
                            </p>
                          )}
                        </div>
                        <span className="shrink-0 text-[11px] text-muted">{hit.canvasName}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
