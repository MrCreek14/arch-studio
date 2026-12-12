import { nanoid } from 'nanoid'
import { create } from 'zustand'
import type {
  AppViewMode,
  ArchLayer,
  PresentationRenderMode,
  RelationCategory,
  ResourceTemplate
} from '../../../shared/schema'
import { applyFontPreset, readStoredFontPreset, type FontPresetId } from '../lib/fontPresets'
import { useProjectStore } from './projectStore'

export type LeftSidebarTab = 'templates' | 'assets' | 'outline'
export type CardDensity = 'compact' | 'standard' | 'detailed'
export type CanvasInteractionMode = 'pan' | 'select'

export interface ToastAction {
  label: string
  onClick: () => void
  variant?: 'primary' | 'danger'
}

export interface ToastState {
  id: string
  message: string
  actions?: ToastAction[]
  durationMs?: number
}

export interface PendingVideoExport {
  scriptId: string
  resolution: '1080p' | '720p'
  format: 'mp4' | 'webm'
  showSubtitles: boolean
  showDetailCard: boolean
}

export interface TemplateModalState {
  open: boolean
  initial?: Partial<ResourceTemplate>
  sourceAssetId?: string
}

interface UiState {
  leftTab: LeftSidebarTab
  canvasNavStack: string[]
  selectedViewNodeId: string | null
  selectedViewNodeIds: string[]
  selectedAssetId: string | null
  selectedViewEdgeId: string | null
  selectedRelationId: string | null
  traceAnchorAssetId: string | null
  flashViewNodeId: string | null
  canvasInteractionMode: CanvasInteractionMode
  cardDensity: CardDensity
  copiedViewNodes: Array<{ assetId: string; x: number; y: number }>
  activeLayerFilter: ArchLayer[] | null
  activeRelationFilter: RelationCategory[] | null
  activePerspectiveId: string | null
  excelModalOpen: boolean
  templateModalState: TemplateModalState | null
  linkTemplateAssetId: string | null
  searchPaletteOpen: boolean
  exportModalOpen: boolean
  aiConfigModalOpen: boolean
  aiArchModalOpen: boolean
  aiArchInitialTab: 'ai' | 'config'
  lintDrawerOpen: boolean
  focusRequest: {
    assetId?: string
    viewNodeId?: string
    viewEdgeId?: string
    relationId?: string
    nonce: number
  } | null
  toast: ToastState | null
  theme: 'light' | 'dark'
  fontPreset: FontPresetId
  fontRevision: number
  currentView: AppViewMode
  splashDone: boolean
  templateManagerOpen: boolean
  presentationReturnView: AppViewMode
  isPresenting: boolean
  renderMode: PresentationRenderMode
  activeBookmarkId: string | null
  activeScriptId: string | null
  pendingVideoExport: PendingVideoExport | null

  setLeftTab: (tab: LeftSidebarTab) => void
  resetNavigation: (rootCanvasId: string) => void
  enterSubCanvas: (canvasId: string) => void
  navigateBreadcrumb: (index: number) => void
  jumpToCanvasPath: (path: string[]) => void

  selectNode: (viewNodeId: string | null, assetId: string | null) => void
  setSelectedViewNodeIds: (viewNodeIds: string[], primaryAssetId?: string | null) => void
  selectAssetOnly: (assetId: string | null) => void
  selectEdge: (viewEdgeId: string | null, relationId: string | null) => void
  clearSelection: () => void
  setCanvasInteractionMode: (mode: CanvasInteractionMode) => void
  setCardDensity: (density: CardDensity) => void
  setCopiedViewNodes: (items: Array<{ assetId: string; x: number; y: number }>) => void
  setLayerFilter: (layers: ArchLayer[] | null) => void
  setRelationFilter: (categories: RelationCategory[] | null) => void
  applyPerspectiveFilter: (
    perspectiveId: string | null,
    layers: ArchLayer[] | null,
    categories: RelationCategory[] | null
  ) => void
  clearPerspectiveFilter: () => void

  toggleTrace: (assetId: string) => void
  clearTrace: () => void
  triggerFlashNode: (viewNodeId: string) => void

  requestFocus: (assetId: string, viewNodeId?: string) => void
  requestFocusEdge: (viewEdgeId: string, relationId: string) => void

  openExcelModal: () => void
  closeExcelModal: () => void
  openTemplateModal: (options?: {
    initial?: Partial<ResourceTemplate>
    sourceAssetId?: string
  }) => void
  closeTemplateModal: () => void
  openLinkTemplateModal: (assetId: string) => void
  closeLinkTemplateModal: () => void
  openSearchPalette: () => void
  closeSearchPalette: () => void
  openExportModal: () => void
  closeExportModal: () => void
  openAIConfigModal: () => void
  closeAIConfigModal: () => void
  openAIArchModal: (initialTab?: 'ai' | 'config') => void
  closeAIArchModal: () => void
  openLintDrawer: () => void
  closeLintDrawer: () => void
  showToast: (message: string, options?: { actions?: ToastAction[]; durationMs?: number }) => void
  dismissToast: () => void
  toggleTheme: () => void
  setFontPreset: (preset: FontPresetId) => void
  setCurrentView: (view: AppViewMode) => void
  setSplashDone: (done: boolean) => void
  openTemplateManager: () => void
  closeTemplateManager: () => void
  enterPresentation: (mode?: PresentationRenderMode, returnView?: AppViewMode) => void
  exitPresentation: () => void
  setRenderMode: (mode: PresentationRenderMode) => void
  setActiveBookmarkId: (id: string | null) => void
  setActiveScriptId: (id: string | null) => void
  requestVideoExport: (payload: PendingVideoExport) => void
  clearPendingVideoExport: () => void
}

const initialRootId = useProjectStore.getState().project.rootCanvasId
let flashTimer: number | undefined

export const useUiStore = create<UiState>((set, get) => ({
  leftTab: 'templates',
  canvasNavStack: [initialRootId],
  selectedViewNodeId: null,
  selectedViewNodeIds: [],
  selectedAssetId: null,
  selectedViewEdgeId: null,
  selectedRelationId: null,
  traceAnchorAssetId: null,
  flashViewNodeId: null,
  canvasInteractionMode: 'pan',
  cardDensity: 'standard',
  copiedViewNodes: [],
  activeLayerFilter: null,
  activeRelationFilter: null,
  activePerspectiveId: null,
  excelModalOpen: false,
  templateModalState: null,
  linkTemplateAssetId: null,
  searchPaletteOpen: false,
  exportModalOpen: false,
  aiConfigModalOpen: false,
  aiArchModalOpen: false,
  aiArchInitialTab: 'ai',
  lintDrawerOpen: false,
  focusRequest: null,
  toast: null,
  theme: 'light',
  fontPreset: readStoredFontPreset(),
  fontRevision: 0,
  currentView: 'gallery',
  splashDone: false,
  templateManagerOpen: false,
  presentationReturnView: 'editor',
  isPresenting: false,
  renderMode: '2d',
  activeBookmarkId: null,
  activeScriptId: null,
  pendingVideoExport: null,

  setLeftTab: (leftTab) => set({ leftTab }),

  resetNavigation: (rootCanvasId) => {
    useProjectStore.getState().setActiveCanvasId(rootCanvasId)
    set({
      canvasNavStack: [rootCanvasId],
      selectedViewNodeId: null,
      selectedViewNodeIds: [],
      selectedAssetId: null,
      selectedViewEdgeId: null,
      selectedRelationId: null,
      traceAnchorAssetId: null,
      flashViewNodeId: null,
      activeBookmarkId: null,
      activeScriptId: null,
      activeLayerFilter: null,
      activeRelationFilter: null,
      activePerspectiveId: null
    })
  },

  enterSubCanvas: (canvasId) => {
    const projectState = useProjectStore.getState()
    if (!projectState.project.canvases[canvasId]) return
    const currentStack = get().canvasNavStack
    const existingIndex = currentStack.indexOf(canvasId)
    const nextStack =
      existingIndex >= 0 ? currentStack.slice(0, existingIndex + 1) : [...currentStack, canvasId]
    projectState.setActiveCanvasId(canvasId)
    set({
      canvasNavStack: nextStack,
      selectedViewNodeId: null,
      selectedAssetId: null,
      selectedViewEdgeId: null,
      selectedRelationId: null
    })
  },

  navigateBreadcrumb: (index) => {
    const stack = get().canvasNavStack
    if (index < 0 || index >= stack.length) return
    const targetCanvasId = stack[index]
    useProjectStore.getState().setActiveCanvasId(targetCanvasId)
    set({
      canvasNavStack: stack.slice(0, index + 1),
      selectedViewNodeId: null,
      selectedAssetId: null,
      selectedViewEdgeId: null,
      selectedRelationId: null
    })
  },

  jumpToCanvasPath: (path) => {
    if (path.length === 0) return
    const projectState = useProjectStore.getState()
    const validPath = path.filter((id) => Boolean(projectState.project.canvases[id]))
    if (validPath.length === 0) return
    const targetCanvasId = validPath[validPath.length - 1]
    projectState.setActiveCanvasId(targetCanvasId)
    set({
      canvasNavStack: validPath,
      selectedViewNodeId: null,
      selectedAssetId: null,
      selectedViewEdgeId: null,
      selectedRelationId: null
    })
  },

  selectNode: (selectedViewNodeId, selectedAssetId) =>
    set({
      selectedViewNodeId,
      selectedViewNodeIds: selectedViewNodeId ? [selectedViewNodeId] : [],
      selectedAssetId,
      selectedViewEdgeId: null,
      selectedRelationId: null
    }),

  setSelectedViewNodeIds: (selectedViewNodeIds, primaryAssetId) =>
    set({
      selectedViewNodeIds,
      selectedViewNodeId: selectedViewNodeIds.length === 1 ? selectedViewNodeIds[0] : null,
      selectedAssetId: selectedViewNodeIds.length === 1 ? (primaryAssetId ?? null) : null,
      selectedViewEdgeId: null,
      selectedRelationId: null
    }),

  selectAssetOnly: (selectedAssetId) =>
    set({
      selectedViewNodeId: null,
      selectedViewNodeIds: [],
      selectedAssetId,
      selectedViewEdgeId: null,
      selectedRelationId: null
    }),

  selectEdge: (selectedViewEdgeId, selectedRelationId) =>
    set({
      selectedViewEdgeId,
      selectedRelationId,
      selectedViewNodeId: null,
      selectedViewNodeIds: [],
      selectedAssetId: null
    }),

  clearSelection: () =>
    set({
      selectedViewNodeId: null,
      selectedViewNodeIds: [],
      selectedAssetId: null,
      selectedViewEdgeId: null,
      selectedRelationId: null
    }),

  setCanvasInteractionMode: (canvasInteractionMode) => set({ canvasInteractionMode }),
  setCardDensity: (cardDensity) => set({ cardDensity }),
  setCopiedViewNodes: (copiedViewNodes) => set({ copiedViewNodes }),
  setLayerFilter: (activeLayerFilter) => set({ activeLayerFilter, activePerspectiveId: null }),
  setRelationFilter: (activeRelationFilter) =>
    set({ activeRelationFilter, activePerspectiveId: null }),
  applyPerspectiveFilter: (activePerspectiveId, activeLayerFilter, activeRelationFilter) =>
    set({ activePerspectiveId, activeLayerFilter, activeRelationFilter }),
  clearPerspectiveFilter: () =>
    set({ activePerspectiveId: null, activeLayerFilter: null, activeRelationFilter: null }),

  toggleTrace: (assetId) =>
    set((state) => ({
      traceAnchorAssetId: state.traceAnchorAssetId === assetId ? null : assetId
    })),

  clearTrace: () => set({ traceAnchorAssetId: null }),

  triggerFlashNode: (viewNodeId) => {
    if (flashTimer !== undefined) {
      window.clearTimeout(flashTimer)
    }
    set({ flashViewNodeId: viewNodeId })
    flashTimer = window.setTimeout(() => {
      set((state) => (state.flashViewNodeId === viewNodeId ? { flashViewNodeId: null } : state))
    }, 1400)
  },

  requestFocus: (assetId, viewNodeId) =>
    set((state) => ({
      focusRequest: { assetId, viewNodeId, nonce: (state.focusRequest?.nonce ?? 0) + 1 }
    })),

  requestFocusEdge: (viewEdgeId, relationId) =>
    set((state) => ({
      focusRequest: { viewEdgeId, relationId, nonce: (state.focusRequest?.nonce ?? 0) + 1 }
    })),

  openExcelModal: () => set({ excelModalOpen: true }),
  closeExcelModal: () => set({ excelModalOpen: false }),
  openTemplateModal: (options) =>
    set({
      templateModalState: {
        open: true,
        initial: options?.initial,
        sourceAssetId: options?.sourceAssetId
      }
    }),
  closeTemplateModal: () => set({ templateModalState: null }),
  openLinkTemplateModal: (linkTemplateAssetId) => set({ linkTemplateAssetId }),
  closeLinkTemplateModal: () => set({ linkTemplateAssetId: null }),
  openSearchPalette: () => set({ searchPaletteOpen: true }),
  closeSearchPalette: () => set({ searchPaletteOpen: false }),
  openExportModal: () => set({ exportModalOpen: true }),
  closeExportModal: () => set({ exportModalOpen: false }),
  openAIConfigModal: () => set({ aiConfigModalOpen: true }),
  closeAIConfigModal: () => set({ aiConfigModalOpen: false }),
  openAIArchModal: (aiArchInitialTab = 'ai') => set({ aiArchModalOpen: true, aiArchInitialTab }),
  closeAIArchModal: () => set({ aiArchModalOpen: false }),
  openLintDrawer: () => set({ lintDrawerOpen: true }),
  closeLintDrawer: () => set({ lintDrawerOpen: false }),

  showToast: (message, options) =>
    set({
      toast: {
        id: nanoid(),
        message,
        actions: options?.actions,
        durationMs: options?.durationMs ?? (options?.actions?.length ? 6500 : 3200)
      }
    }),
  dismissToast: () => set({ toast: null }),
  toggleTheme: () =>
    set((state) => {
      const next = state.theme === 'light' ? 'dark' : 'light'
      document.documentElement.dataset.theme = next
      return { theme: next }
    }),
  setFontPreset: (preset) => {
    set({ fontPreset: preset })
    void applyFontPreset(preset).then(() => {
      if (get().fontPreset === preset) {
        set((state) => ({ fontRevision: state.fontRevision + 1 }))
      }
    })
  },
  setCurrentView: (currentView) => set({ currentView }),
  setSplashDone: (splashDone) => set({ splashDone }),
  openTemplateManager: () => set({ templateManagerOpen: true }),
  closeTemplateManager: () => set({ templateManagerOpen: false }),
  enterPresentation: (mode, returnView) => {
    void window.archAPI.window.setFullScreen(true)
    set((state) => ({
      isPresenting: true,
      presentationReturnView: returnView ?? state.currentView,
      renderMode: mode ?? (state.renderMode === '2d' ? '3d-layered' : state.renderMode)
    }))
  },
  exitPresentation: () => {
    void window.archAPI.window.setFullScreen(false)
    set((state) => ({
      isPresenting: false,
      activeBookmarkId: null,
      currentView: state.presentationReturnView
    }))
  },
  setRenderMode: (renderMode) => set({ renderMode }),
  setActiveBookmarkId: (activeBookmarkId) => set({ activeBookmarkId }),
  setActiveScriptId: (activeScriptId) => set({ activeScriptId }),
  requestVideoExport: (pendingVideoExport) => set({ pendingVideoExport }),
  clearPendingVideoExport: () => set({ pendingVideoExport: null })
}))
