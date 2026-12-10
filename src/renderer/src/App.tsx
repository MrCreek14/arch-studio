import { ReactFlowProvider } from '@xyflow/react'
import { Bookmark, GitBranch, RotateCcw, X } from 'lucide-react'
import { nanoid } from 'nanoid'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CameraBookmark } from '../../shared/schema'
import { SplashScreen } from './components/brand/SplashScreen'
import { ArchCanvas } from './components/canvas2d/ArchCanvas'
import { WorkspaceGallery } from './components/gallery/WorkspaceGallery'
import { EditorToolbar } from './components/layout/EditorToolbar'
import { LeftSidebar } from './components/layout/LeftSidebar'
import { RightInspector } from './components/layout/RightInspector'
import { TitleBar } from './components/layout/TitleBar'
import { ToastHost } from './components/layout/ToastHost'
import { AIArchGeneratorModal } from './components/modals/AIArchGeneratorModal'
import { AIConfigModal } from './components/modals/AIConfigModal'
import { ArchLintDrawer } from './components/modals/ArchLintDrawer'
import { ExcelImportModal } from './components/modals/ExcelImportModal'
import { ExportDocModal } from './components/modals/ExportDocModal'
import { GlobalSearchPalette } from './components/modals/GlobalSearchPalette'
import { LinkTemplateModal } from './components/modals/LinkTemplateModal'
import { TemplateFormModal } from './components/modals/TemplateFormModal'
import { TemplateManagerModal } from './components/modals/TemplateManagerModal'
import { BookmarkBar } from './components/presentation/BookmarkBar'
import { PresentationMode } from './components/presentation/PresentationMode'
import type { StarterBlueprintMeta } from './lib/starterBlueprints'
import { ArchScene3D } from './scene3d/ArchScene3D'
import type { CameraRigHandle } from './scene3d/CameraRig'
import { useProjectStore } from './store/projectStore'
import { useTemplateStore } from './store/templateStore'
import { useUiStore } from './store/uiStore'
import { useWorkspaceStore } from './store/workspaceStore'
import { findCanvasPath } from './utils/canvasGeometry'
import { captureCanvasThumbnail } from './utils/thumbnailCapture'
import { computeAssetTrace } from './utils/traceGraph'

const AUTO_SAVE_DELAY_MS = 1500

export default function App(): React.JSX.Element {
  const cameraRigRef = useRef<CameraRigHandle>(null)
  const autoSaveTimerRef = useRef<number | null>(null)
  const thumbnailDirtyRef = useRef(false)
  const savePromiseRef = useRef<Promise<boolean> | null>(null)
  const [showWorkspaceBookmarks, setShowWorkspaceBookmarks] = useState(false)

  const loadTemplates = useTemplateStore((state) => state.load)
  const initWorkspace = useWorkspaceStore((state) => state.initWorkspace)
  const upsertSummary = useWorkspaceStore((state) => state.upsertSummary)
  const createLibraryProject = useWorkspaceStore((state) => state.createProject)
  const importArchxToLibrary = useWorkspaceStore((state) => state.importArchx)

  const project = useProjectStore((state) => state.project)
  const activeCanvasId = useProjectStore((state) => state.activeCanvasId)
  const currentProjectId = useProjectStore((state) => state.currentProjectId)
  const filePath = useProjectStore((state) => state.filePath)
  const isDirty = useProjectStore((state) => state.isDirty)
  const loadLibraryProject = useProjectStore((state) => state.loadLibraryProject)
  const setSaving = useProjectStore((state) => state.setSaving)
  const markLibrarySaved = useProjectStore((state) => state.markLibrarySaved)
  const addBookmark = useProjectStore((state) => state.addBookmark)
  const updateBookmark = useProjectStore((state) => state.updateBookmark)
  const deleteBookmark = useProjectStore((state) => state.deleteBookmark)
  const reorderBookmarks = useProjectStore((state) => state.reorderBookmarks)
  const undo = useProjectStore((state) => state.undo)
  const redo = useProjectStore((state) => state.redo)

  const currentView = useUiStore((state) => state.currentView)
  const splashDone = useUiStore((state) => state.splashDone)
  const setCurrentView = useUiStore((state) => state.setCurrentView)
  const setSplashDone = useUiStore((state) => state.setSplashDone)
  const resetNavigation = useUiStore((state) => state.resetNavigation)
  const openSearchPalette = useUiStore((state) => state.openSearchPalette)
  const isPresenting = useUiStore((state) => state.isPresenting)
  const renderMode = useUiStore((state) => state.renderMode)
  const setRenderMode = useUiStore((state) => state.setRenderMode)
  const activeBookmarkId = useUiStore((state) => state.activeBookmarkId)
  const setActiveBookmarkId = useUiStore((state) => state.setActiveBookmarkId)
  const selectedAssetId = useUiStore((state) => state.selectedAssetId)
  const selectedRelationId = useUiStore((state) => state.selectedRelationId)
  const traceAnchorAssetId = useUiStore((state) => state.traceAnchorAssetId)
  const theme = useUiStore((state) => state.theme)
  const fontRevision = useUiStore((state) => state.fontRevision)
  const activeLayerFilter = useUiStore((state) => state.activeLayerFilter)
  const activeRelationFilter = useUiStore((state) => state.activeRelationFilter)
  const selectNode = useUiStore((state) => state.selectNode)
  const selectAssetOnly = useUiStore((state) => state.selectAssetOnly)
  const selectEdge = useUiStore((state) => state.selectEdge)
  const clearSelection = useUiStore((state) => state.clearSelection)
  const enterSubCanvas = useUiStore((state) => state.enterSubCanvas)
  const jumpToCanvasPath = useUiStore((state) => state.jumpToCanvasPath)
  const enterPresentation = useUiStore((state) => state.enterPresentation)
  const toggleTrace = useUiStore((state) => state.toggleTrace)
  const clearTrace = useUiStore((state) => state.clearTrace)
  const showToast = useUiStore((state) => state.showToast)

  const traceHighlight = useMemo(() => {
    if (!traceAnchorAssetId) return null
    return computeAssetTrace(project, traceAnchorAssetId)
  }, [project, traceAnchorAssetId])

  // 开屏动画播放期间并行加载 SQLite 模板库与工作区画廊元数据，实现零白屏零转圈衔接
  useEffect(() => {
    void Promise.all([loadTemplates(), initWorkspace()])
  }, [initWorkspace, loadTemplates])

  useEffect(() => {
    if (currentView === 'gallery') {
      document.title = '层构 Stratum'
    } else {
      document.title = `${isDirty ? '● ' : ''}${project.name} - 层构 Stratum`
    }
  }, [currentView, isDirty, project.name])

  // 标记自上次封面截屏后有改动
  useEffect(() => {
    if (isDirty) {
      thumbnailDirtyRef.current = true
    }
  }, [isDirty, project])

  const persistCurrentProject = useCallback(
    (options: { captureThumbnail: boolean; silent?: boolean }): Promise<boolean> => {
      const run = async (): Promise<boolean> => {
        const state = useProjectStore.getState()
        const ui = useUiStore.getState()
        if (!state.currentProjectId || (ui.currentView !== 'editor' && !ui.isPresenting)) {
          return true
        }

        const snapshot = state.project
        const rootCanvas = snapshot.canvases[snapshot.rootCanvasId]
        const isRootCanvas = state.activeCanvasId === snapshot.rootCanvasId
        const hasRootNodes = (rootCanvas?.nodes.length ?? 0) > 0

        setSaving(true)
        try {
          let thumbnailDataUrl: string | null | undefined
          if (options.captureThumbnail) {
            thumbnailDataUrl = await captureCanvasThumbnail({
              isRootCanvas,
              hasRootNodes,
              renderMode: ui.renderMode
            })
          }

          const savedMeta = await window.archAPI.project.save({
            project: snapshot,
            categoryId: state.currentCategoryId,
            thumbnailDataUrl
          })

          upsertSummary(savedMeta)
          if (useProjectStore.getState().project === snapshot) {
            if (thumbnailDataUrl !== undefined) thumbnailDirtyRef.current = false
            markLibrarySaved(savedMeta.updatedAt)
          } else {
            setSaving(false)
          }
          return true
        } catch (err) {
          setSaving(false)
          if (!options.silent) {
            showToast(err instanceof Error ? err.message : '自动保存失败')
          }
          return false
        }
      }

      const promise = (savePromiseRef.current?.then(run) ?? run()).finally(() => {
        if (savePromiseRef.current === promise) {
          savePromiseRef.current = null
        }
      })
      savePromiseRef.current = promise
      return promise
    },
    [markLibrarySaved, setSaving, showToast, upsertSummary]
  )

  const flushSaveAndCapture = useCallback(
    async (captureThumbnail: boolean): Promise<boolean> => {
      if (autoSaveTimerRef.current !== null) {
        window.clearTimeout(autoSaveTimerRef.current)
        autoSaveTimerRef.current = null
      }
      const state = useProjectStore.getState()
      const ui = useUiStore.getState()
      if ((ui.currentView !== 'editor' && !ui.isPresenting) || !state.currentProjectId) {
        return true
      }
      if (!state.isDirty && !(captureThumbnail && thumbnailDirtyRef.current)) return true
      do {
        if (!(await persistCurrentProject({ captureThumbnail }))) return false
      } while (useProjectStore.getState().isDirty)
      return true
    },
    [persistCurrentProject]
  )

  // 1.5s 防抖静默自动保存
  useEffect(() => {
    if ((currentView !== 'editor' && !isPresenting) || !currentProjectId || !isDirty) {
      return
    }
    if (autoSaveTimerRef.current !== null) {
      window.clearTimeout(autoSaveTimerRef.current)
    }
    autoSaveTimerRef.current = window.setTimeout(() => {
      autoSaveTimerRef.current = null
      void persistCurrentProject({
        captureThumbnail: thumbnailDirtyRef.current,
        silent: true
      })
    }, AUTO_SAVE_DELAY_MS)

    return () => {
      if (autoSaveTimerRef.current !== null) {
        window.clearTimeout(autoSaveTimerRef.current)
        autoSaveTimerRef.current = null
      }
    }
  }, [currentProjectId, currentView, isDirty, isPresenting, persistCurrentProject, project])

  useEffect(() => {
    const unsubscribe = window.archAPI.window.onBeforeClose(() => {
      void flushSaveAndCapture(false).then((saved) => {
        if (saved) void window.archAPI.window.confirmClose()
      })
    })
    return unsubscribe
  }, [flushSaveAndCapture])

  const handleBackToGallery = useCallback(async () => {
    if (!(await flushSaveAndCapture(true))) return
    clearSelection()
    clearTrace()
    setShowWorkspaceBookmarks(false)
    setCurrentView('gallery')
  }, [clearSelection, clearTrace, flushSaveAndCapture, setCurrentView])

  const handleOpenProjectInEditor = useCallback(
    async (projectId: string) => {
      try {
        const meta = useWorkspaceStore.getState().projects.find((item) => item.id === projectId)
        const loaded = await window.archAPI.project.getById(projectId)
        thumbnailDirtyRef.current = false
        loadLibraryProject(loaded, meta?.categoryId ?? null)
        resetNavigation(loaded.rootCanvasId)
        setRenderMode('2d')
        setCurrentView('editor')
      } catch (err) {
        showToast(err instanceof Error ? err.message : '打开架构方案失败')
      }
    },
    [loadLibraryProject, resetNavigation, setCurrentView, setRenderMode, showToast]
  )

  const handleQuickPresent = useCallback(
    async (projectId: string) => {
      try {
        const meta = useWorkspaceStore.getState().projects.find((item) => item.id === projectId)
        const loaded = await window.archAPI.project.getById(projectId)
        thumbnailDirtyRef.current = false
        loadLibraryProject(loaded, meta?.categoryId ?? null)
        resetNavigation(loaded.rootCanvasId)
        const defaultMode =
          loaded.scripts[0]?.steps[0]?.renderMode ?? loaded.bookmarks[0]?.renderMode ?? '3d-layered'
        enterPresentation(defaultMode === '2d' ? '3d-layered' : defaultMode, 'gallery')
      } catch (err) {
        showToast(err instanceof Error ? err.message : '启动演示失败')
      }
    },
    [enterPresentation, loadLibraryProject, resetNavigation, showToast]
  )

  const handleCreateProject = useCallback(async () => {
    try {
      const { selectedFilter } = useWorkspaceStore.getState()
      const categoryId =
        selectedFilter !== 'all' && selectedFilter !== 'recent' && selectedFilter !== 'starred'
          ? selectedFilter
          : null
      const result = await createLibraryProject({ categoryId })
      thumbnailDirtyRef.current = false
      loadLibraryProject(result.project, result.meta.categoryId)
      resetNavigation(result.project.rootCanvasId)
      setRenderMode('2d')
      setCurrentView('editor')
      showToast('已新建架构方案')
    } catch (err) {
      showToast(err instanceof Error ? err.message : '新建架构方案失败')
    }
  }, [
    createLibraryProject,
    loadLibraryProject,
    resetNavigation,
    setCurrentView,
    setRenderMode,
    showToast
  ])

  const handleCreateFromBlueprint = useCallback(
    async (blueprint: StarterBlueprintMeta) => {
      try {
        const { selectedFilter } = useWorkspaceStore.getState()
        const categoryId =
          selectedFilter !== 'all' && selectedFilter !== 'recent' && selectedFilter !== 'starred'
            ? selectedFilter
            : null
        const blueprintProject = blueprint.buildProject()
        const created = await createLibraryProject({
          name: blueprintProject.name,
          description: blueprintProject.description,
          categoryId
        })
        const mergedProject = {
          ...blueprintProject,
          projectId: created.project.projectId
        }
        const savedMeta = await window.archAPI.project.save({
          project: mergedProject,
          categoryId: created.meta.categoryId
        })
        upsertSummary(savedMeta)
        thumbnailDirtyRef.current = true
        loadLibraryProject(mergedProject, savedMeta.categoryId)
        resetNavigation(mergedProject.rootCanvasId)
        setRenderMode('2d')
        setCurrentView('editor')
        showToast(`已基于蓝图「${blueprint.name}」创建方案`)
      } catch (err) {
        showToast(err instanceof Error ? err.message : '基于蓝图创建方案失败')
      }
    },
    [
      createLibraryProject,
      loadLibraryProject,
      resetNavigation,
      setCurrentView,
      setRenderMode,
      showToast,
      upsertSummary
    ]
  )

  const handleImportArchx = useCallback(async () => {
    try {
      const chosenPath = await window.archAPI.files.choose('project-open')
      if (!chosenPath) return
      const { selectedFilter } = useWorkspaceStore.getState()
      const categoryId =
        selectedFilter !== 'all' && selectedFilter !== 'recent' && selectedFilter !== 'starred'
          ? selectedFilter
          : null
      const importedMeta = await importArchxToLibrary(chosenPath, categoryId)
      showToast(`已导入「${importedMeta.name}」至方案库`, {
        actions: [
          {
            label: '立即打开',
            variant: 'primary',
            onClick: () => void handleOpenProjectInEditor(importedMeta.id)
          }
        ]
      })
    } catch (err) {
      showToast(err instanceof Error ? err.message : '导入 .archx 失败')
    }
  }, [handleOpenProjectInEditor, importArchxToLibrary, showToast])

  const handleExportArchxFromEditor = useCallback(async () => {
    try {
      const current = useProjectStore.getState().project
      let targetPath = await window.archAPI.files.choose(
        'project-save',
        `${current.name || '未命名方案'}.archx`
      )
      if (!targetPath) return
      if (!/\.archx$/i.test(targetPath)) {
        targetPath = `${targetPath}.archx`
      }
      await window.archAPI.project.exportArchx({ project: current }, targetPath)
      showToast('已导出 .archx 工程包')
    } catch (err) {
      showToast(err instanceof Error ? err.message : '导出 .archx 失败')
    }
  }, [showToast])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      const ui = useUiStore.getState()
      if (ui.currentView !== 'editor' || ui.isPresenting || !ui.splashDone) {
        return
      }

      if (event.key === 'Escape') {
        if (
          !ui.searchPaletteOpen &&
          !ui.excelModalOpen &&
          !ui.exportModalOpen &&
          !ui.aiConfigModalOpen &&
          ui.traceAnchorAssetId
        ) {
          clearTrace()
        }
        return
      }

      const mod = event.ctrlKey || event.metaKey
      if (!mod) return

      const key = event.key.toLowerCase()
      if (key === 'k') {
        event.preventDefault()
        openSearchPalette()
        return
      }
      if (key === 's') {
        event.preventDefault()
        if (event.shiftKey) {
          void handleExportArchxFromEditor()
        } else {
          void persistCurrentProject({ captureThumbnail: true }).then((saved) => {
            if (saved) showToast('已保存至本地方案库')
          })
        }
        return
      }

      const target = event.target as HTMLElement | null
      const inEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      if (inEditable) return

      if (key === 'z' && !event.shiftKey) {
        event.preventDefault()
        undo()
      } else if (key === 'y' || (key === 'z' && event.shiftKey)) {
        event.preventDefault()
        redo()
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    clearTrace,
    handleExportArchxFromEditor,
    openSearchPalette,
    persistCurrentProject,
    redo,
    showToast,
    undo
  ])

  const handleCaptureWorkspaceBookmark = (): void => {
    const canvasName = project.canvases[activeCanvasId]?.name ?? '架构图'
    const idx = project.bookmarks.length + 1
    const bm: CameraBookmark = {
      id: nanoid(),
      title: `${idx}. ${canvasName}`,
      canvasId: activeCanvasId,
      renderMode,
      viewport2d: renderMode === '2d' ? project.canvases[activeCanvasId]?.viewport : undefined,
      camera3d: renderMode !== '2d' ? cameraRigRef.current?.getCurrentCameraState() : undefined,
      focusedAssetId: selectedAssetId ?? undefined,
      traceHighlightAssetId: traceAnchorAssetId ?? undefined
    }
    addBookmark(bm)
    setActiveBookmarkId(bm.id)
    showToast(`已保存视角书签「${bm.title}」`)
  }

  const handleApplyWorkspaceBookmark = (bm: CameraBookmark): void => {
    if (!project.canvases[bm.canvasId]) return
    setActiveBookmarkId(bm.id)
    if (bm.canvasId !== activeCanvasId) {
      jumpToCanvasPath(findCanvasPath(project, bm.canvasId))
    }
    if (bm.renderMode !== renderMode) {
      setRenderMode(bm.renderMode)
    }
    if (bm.renderMode === '2d' && bm.viewport2d) {
      useProjectStore.getState().setCanvasViewport(bm.canvasId, bm.viewport2d)
    }
    if (bm.renderMode !== '2d' && bm.camera3d) {
      window.setTimeout(() => {
        cameraRigRef.current?.flyTo(bm.camera3d!, 650)
      }, 60)
    }
    if (bm.focusedAssetId && project.assets[bm.focusedAssetId]) {
      selectAssetOnly(bm.focusedAssetId)
    }
    if (bm.traceHighlightAssetId && project.assets[bm.traceHighlightAssetId]) {
      if (useUiStore.getState().traceAnchorAssetId !== bm.traceHighlightAssetId) {
        clearTrace()
        toggleTrace(bm.traceHighlightAssetId)
      }
    } else {
      clearTrace()
    }
  }

  const traceAnchorName = traceAnchorAssetId ? project.assets[traceAnchorAssetId]?.name : undefined

  return (
    <ReactFlowProvider>
      <div className="flex h-dvh flex-col bg-workspace text-ink" data-file={filePath ?? ''}>
        <TitleBar onBackToGallery={() => void handleBackToGallery()} />

        {currentView === 'gallery' ? (
          <WorkspaceGallery
            onOpenProjectEditor={handleOpenProjectInEditor}
            onQuickPresent={handleQuickPresent}
            onCreateProject={handleCreateProject}
            onCreateFromBlueprint={handleCreateFromBlueprint}
            onImportArchx={handleImportArchx}
          />
        ) : (
          <>
            <EditorToolbar />
            <div className="flex min-h-0 flex-1 overflow-hidden">
              <LeftSidebar />
              {isPresenting ? null : renderMode === '2d' ? (
                <div className="relative flex min-w-0 flex-1">
                  <ArchCanvas />
                  <div
                    data-export-ignore="true"
                    className="pointer-events-none absolute inset-x-0 bottom-3 z-20 flex flex-col items-center gap-2 px-4"
                  >
                    {showWorkspaceBookmarks && (
                      <BookmarkBar
                        bookmarks={project.bookmarks}
                        activeBookmarkId={activeBookmarkId}
                        editable
                        onSelectBookmark={handleApplyWorkspaceBookmark}
                        onPrev={() => {
                          if (project.bookmarks.length === 0) return
                          const i = project.bookmarks.findIndex((b) => b.id === activeBookmarkId)
                          const next =
                            i <= 0
                              ? project.bookmarks[project.bookmarks.length - 1]
                              : project.bookmarks[i - 1]
                          handleApplyWorkspaceBookmark(next)
                        }}
                        onNext={() => {
                          if (project.bookmarks.length === 0) return
                          const i = project.bookmarks.findIndex((b) => b.id === activeBookmarkId)
                          const next =
                            i < 0 || i >= project.bookmarks.length - 1
                              ? project.bookmarks[0]
                              : project.bookmarks[i + 1]
                          handleApplyWorkspaceBookmark(next)
                        }}
                        onAddCurrent={handleCaptureWorkspaceBookmark}
                        onRename={(id, title) => updateBookmark(id, { title })}
                        onDelete={deleteBookmark}
                        onMove={(id, dir) => {
                          const ids = project.bookmarks.map((b) => b.id)
                          const idx = ids.indexOf(id)
                          const target = idx + dir
                          if (idx < 0 || target < 0 || target >= ids.length) return
                          const nextIds = [...ids]
                          const [moved] = nextIds.splice(idx, 1)
                          nextIds.splice(target, 0, moved)
                          reorderBookmarks(nextIds)
                        }}
                      />
                    )}
                  </div>
                  <button
                    type="button"
                    data-export-ignore="true"
                    className="absolute bottom-3 right-3 z-20 inline-flex h-7 items-center gap-1 rounded-full border border-line bg-panel/90 px-2.5 text-[11px] font-medium text-muted shadow-sm hover:border-accent hover:text-accent"
                    onClick={() => setShowWorkspaceBookmarks((v) => !v)}
                  >
                    <Bookmark size={12} aria-hidden="true" />
                    书签{project.bookmarks.length > 0 ? ` (${project.bookmarks.length})` : ''}
                  </button>
                </div>
              ) : (
                <main className="relative min-w-0 flex-1 overflow-hidden">
                  <ArchScene3D
                    ref={cameraRigRef}
                    project={project}
                    canvasId={activeCanvasId}
                    renderMode={renderMode}
                    selectedAssetId={selectedAssetId}
                    selectedRelationId={selectedRelationId}
                    traceHighlight={traceHighlight}
                    visibleLayers={activeLayerFilter}
                    visibleRelationCategories={activeRelationFilter}
                    theme={theme}
                    fontRevision={fontRevision}
                    onSelectAsset={(assetId, viewNodeId) => selectNode(viewNodeId, assetId)}
                    onSelectRelation={(relationId, viewEdgeId) =>
                      selectEdge(viewEdgeId, relationId)
                    }
                    onClearSelection={() => {
                      clearSelection()
                      clearTrace()
                    }}
                    onDrillDown={(assetId) => {
                      const childId = project.assets[assetId]?.childCanvasId
                      if (childId && project.canvases[childId]) {
                        enterSubCanvas(childId)
                      }
                    }}
                  />

                  {traceAnchorName && (
                    <div className="pointer-events-none absolute inset-x-0 top-4 z-20 flex justify-center">
                      <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-accent/40 bg-panel/95 px-3.5 py-1.5 text-xs shadow-md">
                        <GitBranch size={13} className="text-accent" aria-hidden="true" />
                        <span>
                          正在溯源：
                          <strong className="font-medium text-ink">{traceAnchorName}</strong>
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

                  <button
                    type="button"
                    className="absolute right-4 top-4 z-10 inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-panel/90 px-3 text-xs font-medium text-ink shadow-sm backdrop-blur-sm hover:border-accent hover:text-accent"
                    onClick={() => cameraRigRef.current?.resetView()}
                  >
                    <RotateCcw size={13} aria-hidden="true" />
                    重置全景视角
                  </button>

                  <div className="pointer-events-none absolute inset-x-0 bottom-3 z-20 flex justify-center px-4">
                    <BookmarkBar
                      bookmarks={project.bookmarks}
                      activeBookmarkId={activeBookmarkId}
                      editable
                      onSelectBookmark={handleApplyWorkspaceBookmark}
                      onPrev={() => {
                        if (project.bookmarks.length === 0) return
                        const i = project.bookmarks.findIndex((b) => b.id === activeBookmarkId)
                        const next =
                          i <= 0
                            ? project.bookmarks[project.bookmarks.length - 1]
                            : project.bookmarks[i - 1]
                        handleApplyWorkspaceBookmark(next)
                      }}
                      onNext={() => {
                        if (project.bookmarks.length === 0) return
                        const i = project.bookmarks.findIndex((b) => b.id === activeBookmarkId)
                        const next =
                          i < 0 || i >= project.bookmarks.length - 1
                            ? project.bookmarks[0]
                            : project.bookmarks[i + 1]
                        handleApplyWorkspaceBookmark(next)
                      }}
                      onAddCurrent={handleCaptureWorkspaceBookmark}
                      onRename={(id, title) => updateBookmark(id, { title })}
                      onDelete={deleteBookmark}
                      onMove={(id, dir) => {
                        const ids = project.bookmarks.map((b) => b.id)
                        const idx = ids.indexOf(id)
                        const target = idx + dir
                        if (idx < 0 || target < 0 || target >= ids.length) return
                        const nextIds = [...ids]
                        const [moved] = nextIds.splice(idx, 1)
                        nextIds.splice(target, 0, moved)
                        reorderBookmarks(nextIds)
                      }}
                    />
                  </div>
                </main>
              )}
              <RightInspector />
            </div>
          </>
        )}

        {isPresenting && <PresentationMode />}
        <TemplateManagerModal />
        <AIConfigModal />
        <ExcelImportModal />
        <TemplateFormModal />
        {currentView === 'editor' && (
          <>
            <LinkTemplateModal />
            <GlobalSearchPalette />
            <ExportDocModal cameraRigRef={cameraRigRef} />
            <AIArchGeneratorModal />
            <ArchLintDrawer />
          </>
        )}
        <ToastHost />
        {!splashDone && <SplashScreen onComplete={() => setSplashDone(true)} />}
      </div>
    </ReactFlowProvider>
  )
}
